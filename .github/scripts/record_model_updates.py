#!/usr/bin/env python3
"""Records new GitHub CI build entries into each updates/jidu<model>.json manifest.

Safe dual-channel release model for 11k+ production routers:
  - Every CI build defaults to:
      beta: True, tested: False, push_update: False, yanked: False, rollout_pct: 100
  - Opted-in Beta Testers automatically see and test new builds immediately without editing JSON.
  - Public Stable users (11k+) NEVER receive an unverified build until `push_update` (or `tested`) is set True
    for the verified router model(s).
"""
import os
import sys
import json
import hashlib
import glob
import shutil
import subprocess

MODELS = [
    "jidu6911", "jidu6811", "jidu6711", "jidu6611", "jidu6411", "jidu6111",
    "jidu6801", "jidu6401", "jidu6601", "jidu6701", "jidu6201", "jidu6101", "jidu6j01"
]
MAX_VERSIONS = 8


def calc_sha256(filepath):
    if not os.path.isfile(filepath):
        return ""
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def verify_sig_if_present(usign_bin, pubkey, msg_path, sig_path, required, label):
    if not sig_path or not os.path.isfile(sig_path):
        if required:
            print(f"Error: Missing required usign signature for {label}", file=sys.stderr)
            sys.exit(1)
        return False
    if not usign_bin or not pubkey or not os.path.isfile(pubkey):
        if required:
            print(f"Error: usign verifier or pubkey missing; cannot verify {label}", file=sys.stderr)
            sys.exit(1)
        return False
    rv = subprocess.run([usign_bin, "-V", "-q", "-p", pubkey, "-m", msg_path, "-x", sig_path], text=True, capture_output=True)
    if rv.returncode != 0:
        print(f"Error: Invalid usign signature for {label}", file=sys.stderr)
        sys.exit(1)
    return True


def main():
    args = sys.argv[1:]
    require_models = []
    require_signatures = False
    pubkey = "files/etc/maxnet_release.pub"
    usign_explicit = None
    if "--require-models" in args:
        idx = args.index("--require-models")
        if idx + 1 >= len(args):
            print("Error: --require-models expects a comma-separated list or 'all'", file=sys.stderr)
            sys.exit(1)
        raw_req = args[idx + 1].strip().lower()
        require_models = list(MODELS) if raw_req == "all" else [m.strip() for m in raw_req.split(",") if m.strip()]
        del args[idx:idx + 2]
    if "--require-signatures" in args:
        require_signatures = True
        args.remove("--require-signatures")
    if "--pubkey" in args:
        idx = args.index("--pubkey")
        if idx + 1 >= len(args):
            print("Error: --pubkey expects a file path", file=sys.stderr)
            sys.exit(1)
        pubkey = args[idx + 1]
        del args[idx:idx + 2]
    if "--usign" in args:
        idx = args.index("--usign")
        if idx + 1 >= len(args):
            print("Error: --usign expects an executable path", file=sys.stderr)
            sys.exit(1)
        usign_explicit = args[idx + 1]
        del args[idx:idx + 2]

    if len(args) < 5:
        print("Usage: record_model_updates.py <release_files_dir> <tag_name> <build_num> <version> <updates_dir> [repo] [--require-models <csv|all>] [--require-signatures] [--pubkey <path>] [--usign <path>]")
        sys.exit(1)

    usign_bin = usign_explicit or shutil.which("usign")
    sig_key_fp = ""
    if usign_bin and pubkey and os.path.isfile(pubkey):
        rfp = subprocess.run([usign_bin, "-F", "-p", pubkey], text=True, capture_output=True)
        if rfp.returncode == 0:
            sig_key_fp = rfp.stdout.strip().lower()
    elif require_signatures:
        print("Error: --require-signatures requires both usign and a valid --pubkey", file=sys.stderr)
        sys.exit(1)

    release_dir = args[0]
    tag_name = args[1]
    build_num = int(args[2])
    raw_version = args[3]
    updates_dir = args[4]
    repo = args[5] if len(args) > 5 else os.environ.get("GITHUB_REPOSITORY", "ohhmax/maxnet")
    channel = (os.environ.get("MAXNET_CHANNEL", "beta") or "beta").strip().lower()

    clean_version = raw_version.lstrip("vV")
    os.makedirs(updates_dir, exist_ok=True)

    print(f"[*] Recording build #{build_num} (version {clean_version}) into {updates_dir}...")

    alias_fallback = {
        "jidu6601": "jidu6j01",
        "jidu6701": "jidu6j01",
        "jidu6201": "jidu6j01",
    }

    def find_file(name):
        direct = os.path.join(release_dir, name)
        if os.path.isfile(direct):
            return direct
        matches = glob.glob(f"{glob.escape(release_dir)}/**/{glob.escape(name)}", recursive=True)
        return matches[0] if matches else ""

    recorded_complete = set()

    for model in MODELS:
        asset_model = model
        json_path = os.path.join(updates_dir, f"{model}.json")
        bin_name = f"maxnet-{asset_model}-sysupgrade.bin"
        bin_path = find_file(bin_name)

        if not bin_path and model in alias_fallback:
            asset_model = alias_fallback[model]
            bin_name = f"maxnet-{asset_model}-sysupgrade.bin"
            bin_path = find_file(bin_name)

        if not bin_path:
            print(f"  [-] Skipping {model}: no sysupgrade.bin found in {release_dir}")
            continue

        file_sha = calc_sha256(bin_path)
        file_size = os.path.getsize(bin_path)
        download_url = f"https://github.com/{repo}/releases/download/{tag_name}/{bin_name}"
        bin_sig_path = find_file(bin_name + ".sig")
        bin_sig_ok = verify_sig_if_present(usign_bin, pubkey, bin_path, bin_sig_path, require_signatures, bin_name)
        sig_url = f"{download_url}.sig" if bin_sig_ok else None

        itb_name = f"maxnet-{asset_model}-initramfs.itb"
        itb_path = find_file(itb_name)
        itb_url = f"https://github.com/{repo}/releases/download/{tag_name}/{itb_name}" if itb_path else None
        itb_sha = calc_sha256(itb_path) if itb_path else None
        itb_sig_ok = verify_sig_if_present(usign_bin, pubkey, itb_path, find_file(itb_name + ".sig"), require_signatures, itb_name) if itb_path else False
        itb_sig_url = f"{itb_url}.sig" if itb_sig_ok else None

        factory_name = f"maxnet-{asset_model}-factory.ubi"
        factory_path = find_file(factory_name)
        factory_url = f"https://github.com/{repo}/releases/download/{tag_name}/{factory_name}" if factory_path else None
        factory_sha = calc_sha256(factory_path) if factory_path else None
        factory_sig_ok = verify_sig_if_present(usign_bin, pubkey, factory_path, find_file(factory_name + ".sig"), require_signatures, factory_name) if factory_path else False
        factory_sig_url = f"{factory_url}.sig" if factory_sig_ok else None

        sums_path = find_file("sha256sums")
        sums_sig_ok = verify_sig_if_present(usign_bin, pubkey, sums_path, find_file("sha256sums.sig"), require_signatures, "sha256sums") if sums_path else False
        sums_url = f"https://github.com/{repo}/releases/download/{tag_name}/sha256sums" if sums_path else None
        sums_sig_url = f"{sums_url}.sig" if sums_sig_ok else None

        manifest_path = find_file("manifest.json")
        manifest_sig_ok = verify_sig_if_present(usign_bin, pubkey, manifest_path, find_file("manifest.json.sig"), False, "manifest.json") if manifest_path else False
        manifest_url = f"https://github.com/{repo}/releases/download/{tag_name}/manifest.json" if manifest_path else None
        manifest_sig_url = f"{manifest_url}.sig" if manifest_sig_ok else None

        if bin_path and itb_path and factory_path:
            recorded_complete.add(model)

        new_entry = {
            "build": build_num,
            "version": clean_version,
            "channel": channel,
            "beta": True,
            "tested": False,
            "push_update": False,
            "yanked": False,
            "rollout_pct": 100,
            "title": f"MAXNET | V{clean_version}",
            "description": "Early build available to Beta Testers before public rollout.",
            "url": download_url,
            "sha256": file_sha,
            "size": file_size
        }
        if sig_url:
            new_entry["sig_url"] = sig_url
            if sig_key_fp:
                new_entry["sig_key_fp"] = sig_key_fp
        if itb_url:
            new_entry["itb_url"] = itb_url
            new_entry["itb_sha256"] = itb_sha
            if itb_sig_url:
                new_entry["itb_sig_url"] = itb_sig_url
        if factory_url:
            new_entry["factory_url"] = factory_url
            new_entry["factory_sha256"] = factory_sha
            if factory_sig_url:
                new_entry["factory_sig_url"] = factory_sig_url
        if sums_url and sums_sig_url:
            new_entry["sums_url"] = sums_url
            new_entry["sums_sig_url"] = sums_sig_url
        if manifest_url and manifest_sig_url:
            new_entry["manifest_url"] = manifest_url
            new_entry["manifest_sig_url"] = manifest_sig_url

        existing_data = {"versions": []}
        if os.path.isfile(json_path):
            with open(json_path, "r", encoding="utf-8") as f:
                loaded = json.load(f)
            if not isinstance(loaded, dict) or not isinstance(loaded.get("versions"), list):
                print(f"Error: Malformed manifest JSON in {json_path}; refusing to overwrite.", file=sys.stderr)
                sys.exit(1)
            existing_data = loaded

        versions = existing_data.get("versions", [])
        updated = False
        for item in versions:
            if item.get("build") == build_num:
                old_sha = str(item.get("sha256") or "").strip().lower()
                hash_changed = (
                    not old_sha
                    or (bool(file_sha) and old_sha != file_sha.lower())
                    or (bool(itb_sha) and str(item.get("itb_sha256") or "").strip().lower() != itb_sha.lower())
                    or (bool(factory_sha) and str(item.get("factory_sha256") or "").strip().lower() != factory_sha.lower())
                )
                item["version"] = clean_version
                item["url"] = download_url
                if file_sha:
                    item["sha256"] = file_sha
                if file_size:
                    item["size"] = file_size
                if sig_url:
                    item["sig_url"] = sig_url
                    if sig_key_fp:
                        item["sig_key_fp"] = sig_key_fp
                if itb_url:
                    item["itb_url"] = itb_url
                    item["itb_sha256"] = itb_sha
                    if itb_sig_url:
                        item["itb_sig_url"] = itb_sig_url
                if factory_url:
                    item["factory_url"] = factory_url
                    item["factory_sha256"] = factory_sha
                    if factory_sig_url:
                        item["factory_sig_url"] = factory_sig_url
                if sums_url and sums_sig_url:
                    item["sums_url"] = sums_url
                    item["sums_sig_url"] = sums_sig_url
                if manifest_url and manifest_sig_url:
                    item["manifest_url"] = manifest_url
                    item["manifest_sig_url"] = manifest_sig_url
                # Never preserve tested/push_update trust across a replaced binary digest
                if hash_changed:
                    if not sig_url:
                        item.pop("sig_url", None)
                        item.pop("sig_key_fp", None)
                    item["channel"] = channel
                    item["beta"] = True
                    item["tested"] = False
                    item["push_update"] = False
                    item["yanked"] = False
                updated = True
                break

        if not updated:
            versions.insert(0, new_entry)

        # Always keep the newest entries AND preserve the newest pushed stable release so rollback-free stable stays intact
        versions.sort(key=lambda x: int(x.get("build", 0)), reverse=True)
        stable_pinned = [v for v in versions if (v.get("push_update") or v.get("tested")) and not v.get("yanked")]
        kept = versions[:MAX_VERSIONS]
        if stable_pinned:
            top_stable = stable_pinned[0]
            if all(v.get("build") != top_stable.get("build") for v in kept):
                kept = kept[:-1] + [top_stable]
        existing_data["versions"] = kept

        tmp_path = f"{json_path}.tmp.{os.getpid()}"
        try:
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(existing_data, f, indent=2)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp_path, json_path)
        except Exception:
            try:
                if os.path.exists(tmp_path):
                    os.unlink(tmp_path)
            except OSError:
                pass
            raise

        print(f"  [+] Updated {model}.json: build {build_num}, size={file_size}, sha256={file_sha[:12] if file_sha else 'pending'}...")

    if require_models:
        missing = [m for m in require_models if m not in recorded_complete]
        if missing:
            print(f"Error: Missing complete (.bin + .itb + .ubi) artifact set for required model(s): {', '.join(missing)}", file=sys.stderr)
            sys.exit(1)

    print("[*] All model manifests updated successfully.")


if __name__ == "__main__":
    main()
