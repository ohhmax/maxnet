#!/usr/bin/env python3
"""Signs canonical MAXNET release firmware artifacts with OpenWrt usign.

Supports both:
  - CI protected Environment signing: --secret-env MAXNET_USIGN_SECRET
  - Local offline signing:            --key-file /path/to/maxnet_release.sec

Zero private key material is ever printed, logged, or kept on disk after exit.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile

ALLOWED_MODELS = (
    "jidu6911", "jidu6811", "jidu6711", "jidu6611", "jidu6411", "jidu6111",
    "jidu6801", "jidu6401", "jidu6601", "jidu6701", "jidu6201", "jidu6101", "jidu6j01",
)
CANONICAL_FW_RE = re.compile(
    rf"^maxnet-({'|'.join(ALLOWED_MODELS)})-(sysupgrade\.bin|initramfs\.itb|factory\.ubi)$"
)
FIT_MAGIC = b"\xd0\x0d\xfe\xed"
UBI_MAGIC = b"UBI#"
MIN_BYTES = {
    "sysupgrade.bin": 10 * 1024 * 1024,
    "initramfs.itb": 4 * 1024 * 1024,
    "factory.ubi": 10 * 1024 * 1024,
}


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def find_usign(explicit=None):
    if explicit:
        if not os.path.isfile(explicit) or not os.access(explicit, os.X_OK):
            raise SystemExit(f"Error: usign binary not executable: {explicit}")
        return explicit
    found = shutil.which("usign")
    if found:
        return found
    raise SystemExit("Error: usign binary not found in PATH")


def fingerprint(usign_bin, flag, key_path):
    r = subprocess.run([usign_bin, "-F", flag, key_path], text=True, capture_output=True)
    if r.returncode != 0:
        raise SystemExit(f"Error: failed to read usign fingerprint ({flag}): {r.stderr.strip()}")
    fp = r.stdout.strip().lower()
    if not re.fullmatch(r"[0-9a-f]{16}", fp):
        raise SystemExit(f"Error: unexpected usign fingerprint format for {flag}")
    return fp


def verify_keypair_matches(usign_bin, sec_path, pub_path, tmp_dir):
    sec_fp = fingerprint(usign_bin, "-s", sec_path)
    pub_fp = fingerprint(usign_bin, "-p", pub_path)
    if sec_fp != pub_fp:
        raise SystemExit(f"Error: signing key fingerprint ({sec_fp}) does not match trusted pubkey ({pub_fp})")
    probe_msg = os.path.join(tmp_dir, "probe.msg")
    probe_sig = os.path.join(tmp_dir, "probe.sig")
    with open(probe_msg, "wb") as f:
        f.write(os.urandom(32))
    rs = subprocess.run([usign_bin, "-S", "-m", probe_msg, "-s", sec_path, "-x", probe_sig], text=True, capture_output=True)
    if rs.returncode != 0:
        raise SystemExit("Error: test sign failed with provided signing key")
    rv = subprocess.run([usign_bin, "-V", "-q", "-p", pub_path, "-m", probe_msg, "-x", probe_sig], text=True, capture_output=True)
    if rv.returncode != 0:
        raise SystemExit("Error: test verification failed against trusted pubkey")
    return pub_fp


def validate_firmware_file(path, fname, min_size_override=None):
    m = CANONICAL_FW_RE.match(fname)
    if not m:
        raise SystemExit(f"Error: refusing to sign non-canonical artifact: {fname}")
    if os.path.islink(path) or not os.path.isfile(path):
        raise SystemExit(f"Error: artifact must be a regular file (no symlinks): {fname}")
    suffix = m.group(2)
    min_sz = min_size_override if min_size_override is not None else MIN_BYTES[suffix]
    sz = os.path.getsize(path)
    if sz < min_sz:
        raise SystemExit(f"Error: artifact {fname} too small ({sz} < {min_sz} bytes)")
    with open(path, "rb") as f:
        head = f.read(4)
    if suffix == "initramfs.itb" and head != FIT_MAGIC:
        raise SystemExit(f"Error: invalid FIT magic in {fname}")
    if suffix == "factory.ubi" and head != UBI_MAGIC:
        raise SystemExit(f"Error: invalid UBI magic in {fname}")


def verify_sha256sums(release_dir, fw_files):
    sums_path = os.path.join(release_dir, "sha256sums")
    if not os.path.isfile(sums_path) or os.path.islink(sums_path):
        raise SystemExit("Error: sha256sums missing or is a symlink")
    seen = {}
    with open(sums_path, "r", encoding="utf-8") as f:
        for lineno, raw in enumerate(f, 1):
            line = raw.strip()
            if not line:
                continue
            parts = line.split(None, 1)
            if len(parts) != 2:
                raise SystemExit(f"Error: malformed sha256sums line {lineno}")
            digest, fname = parts[0].lower(), parts[1].strip()
            if fname.startswith("*"):
                fname = fname[1:]
            if not re.fullmatch(r"[0-9a-f]{64}", digest):
                raise SystemExit(f"Error: invalid SHA-256 digest on sha256sums line {lineno}")
            if not CANONICAL_FW_RE.match(fname):
                raise SystemExit(f"Error: disallowed filename in sha256sums line {lineno}: {fname}")
            if fname not in fw_files:
                raise SystemExit(f"Error: sha256sums references missing artifact: {fname}")
            actual = sha256_file(os.path.join(release_dir, fname))
            if actual != digest:
                raise SystemExit(f"Error: SHA-256 mismatch for {fname} in sha256sums")
            seen[fname] = digest
    missing = sorted(set(fw_files) - set(seen.keys()))
    if missing:
        raise SystemExit(f"Error: sha256sums missing entries for: {', '.join(missing)}")
    return seen


def verify_manifest_consistency(release_dir, sums_map):
    manifest_path = os.path.join(release_dir, "manifest.json")
    if not os.path.isfile(manifest_path):
        return False
    if os.path.islink(manifest_path):
        raise SystemExit("Error: manifest.json must not be a symlink")
    with open(manifest_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict) or not isinstance(data.get("devices"), dict):
        raise SystemExit("Error: malformed manifest.json")
    for key, dev in data["devices"].items():
        if not isinstance(dev, dict):
            raise SystemExit(f"Error: malformed device entry in manifest.json: {key}")
        for fn_k, sha_k in (
            ("filename", "sha256"),
            ("factory_filename", "factory_sha256"),
            ("initramfs_filename", "initramfs_sha256"),
        ):
            fn = dev.get(fn_k)
            sh = str(dev.get(sha_k) or "").strip().lower()
            if not fn:
                continue
            if fn not in sums_map or sums_map[fn] != sh:
                raise SystemExit(f"Error: manifest.json hash mismatch for {fn} ({key})")
    return True


def sign_and_verify(usign_bin, sec_path, pub_path, target_path):
    sig_path = target_path + ".sig"
    rs = subprocess.run([usign_bin, "-S", "-m", target_path, "-s", sec_path, "-x", sig_path], text=True, capture_output=True)
    if rs.returncode != 0 or not os.path.isfile(sig_path):
        raise SystemExit(f"Error: usign failed to sign {os.path.basename(target_path)}")
    rv = subprocess.run([usign_bin, "-V", "-q", "-p", pub_path, "-m", target_path, "-x", sig_path], text=True, capture_output=True)
    if rv.returncode != 0:
        os.unlink(sig_path)
        raise SystemExit(f"Error: immediate usign verification failed for {os.path.basename(target_path)}")
    os.chmod(sig_path, 0o644)
    return sig_path


def main():
    p = argparse.ArgumentParser(description="Sign canonical MAXNET release artifacts using OpenWrt usign.")
    p.add_argument("release_dir", help="Directory containing canonical firmware images")
    p.add_argument("--pubkey", default="files/etc/maxnet_release.pub", help="Trusted embedded release public key")
    key_grp = p.add_mutually_exclusive_group(required=True)
    key_grp.add_argument("--secret-env", help="Environment variable holding the usign secret key contents")
    key_grp.add_argument("--key-file", help="Path to offline usign secret key file (local signing)")
    p.add_argument("--usign", default=None, help="Explicit path to usign executable")
    p.add_argument("--build-sums", action="store_true", help="Generate sha256sums before signing if absent")
    p.add_argument("--require-manifest", action="store_true", help="Fail if manifest.json is missing")
    p.add_argument("--min-size-override", type=int, default=None, help=argparse.SUPPRESS)
    args = p.parse_args()

    usign_bin = find_usign(args.usign)
    release_dir = os.path.abspath(args.release_dir)
    if not os.path.isdir(release_dir):
        raise SystemExit(f"Error: release directory not found: {release_dir}")
    if not os.path.isfile(args.pubkey):
        raise SystemExit(f"Error: trusted pubkey not found: {args.pubkey}")

    # Collect and strictly allowlist files in release_dir (refuse unexpected/arbitrary payloads)
    entries = sorted(os.listdir(release_dir))
    fw_files = []
    allowed_meta = {"sha256sums", "manifest.json", "sha256sums.sig", "manifest.json.sig"}
    for fname in entries:
        fpath = os.path.join(release_dir, fname)
        if fname in allowed_meta or fname.endswith(".sig"):
            continue
        if not CANONICAL_FW_RE.match(fname):
            raise SystemExit(f"Error: unexpected file in release directory (refusing to sign): {fname}")
        validate_firmware_file(fpath, fname, min_size_override=args.min_size_override)
        fw_files.append(fname)

    if not fw_files:
        raise SystemExit("Error: no canonical firmware artifacts found to sign")

    sums_path = os.path.join(release_dir, "sha256sums")
    if args.build_sums and not os.path.isfile(sums_path):
        with open(sums_path, "w", encoding="utf-8") as f:
            for fname in fw_files:
                f.write(f"{sha256_file(os.path.join(release_dir, fname))}  {fname}\n")

    sums_map = verify_sha256sums(release_dir, fw_files)
    has_manifest = verify_manifest_consistency(release_dir, sums_map)
    if args.require_manifest and not has_manifest:
        raise SystemExit("Error: manifest.json is required but missing")

    tmp_dir = tempfile.mkdtemp(prefix="maxnet_sign_")
    os.chmod(tmp_dir, 0o700)
    sec_temp = None
    try:
        if args.secret_env:
            secret_val = os.environ.get(args.secret_env, "")
            if not secret_val.strip():
                raise SystemExit(f"Error: signing secret env var {args.secret_env} is empty or unset")
            fd, sec_temp = tempfile.mkstemp(prefix="k_", dir=tmp_dir)
            try:
                os.fchmod(fd, stat.S_IRUSR | stat.S_IWUSR)
                with os.fdopen(fd, "w", encoding="utf-8") as sf:
                    sf.write(secret_val.strip() + "\n")
            except Exception:
                raise
            sec_path = sec_temp
        else:
            sec_path = args.key_file
            if not os.path.isfile(sec_path):
                raise SystemExit(f"Error: secret key file not found: {sec_path}")

        key_fp = verify_keypair_matches(usign_bin, sec_path, args.pubkey, tmp_dir)

        targets = [os.path.join(release_dir, f) for f in fw_files]
        targets.append(sums_path)
        if has_manifest:
            targets.append(os.path.join(release_dir, "manifest.json"))

        for tpath in targets:
            sign_and_verify(usign_bin, sec_path, args.pubkey, tpath)
            print(f"[SIGNED+VERIFIED] {os.path.basename(tpath)}.sig (key_fp={key_fp})")

        print(f"Signed and verified {len(targets)} file(s) successfully with key fingerprint {key_fp}.")
    finally:
        if sec_temp and os.path.exists(sec_temp):
            try:
                sz = os.path.getsize(sec_temp)
                with open(sec_temp, "r+b") as wf:
                    wf.write(b"\x00" * sz)
                    wf.flush()
                    os.fsync(wf.fileno())
            except OSError:
                pass
            try:
                os.unlink(sec_temp)
            except OSError:
                pass
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
