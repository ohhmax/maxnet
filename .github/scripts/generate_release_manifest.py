#!/usr/bin/env python3
"""Generates unified manifest.json and verified canonical binaries (.bin, .itb, .ubi)
for all 13 JioRouter AX6000 models (6 Qualcomm IPQ95xx + 7 MediaTek MT7986A).
"""
import os
import sys
import json
import hashlib
import shutil
import re

DEVICE_REGISTRY = {
    # Qualcomm Family (qualcommbe/ipq95xx)
    "jiorouter,ax6000-jidu6j11-6811": {
        "model": "JioRouter AX6000 JIDU6J11-6811",
        "aliases": ["jio,jidu6811", "jio_jidu6811", "JIDU6811", "jidu6811"],
        "target": "qualcommbe/ipq95xx",
        "soc": "Qualcomm IPQ9574",
        "canonical_name": "maxnet-jidu6811-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6811-initramfs.itb",
        "canonical_factory": "maxnet-jidu6811-factory.ubi",
        "pattern": r"(jidu6j11[-_]6811|jio[-_]jidu6811|[-_]6811).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6j11[-_]6811|jio[-_]jidu6811|[-_]6811).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6j11[-_]6811|jio[-_]jidu6811|[-_]6811).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6j11-6911": {
        "model": "JioRouter AX6000 JIDU6J11-6911",
        "aliases": ["jio,jidu6911", "jio_jidu6911", "JIDU6911", "jidu6911"],
        "target": "qualcommbe/ipq95xx",
        "soc": "Qualcomm IPQ9574",
        "canonical_name": "maxnet-jidu6911-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6911-initramfs.itb",
        "canonical_factory": "maxnet-jidu6911-factory.ubi",
        "pattern": r"(jidu6j11[-_]6911|jio[-_]jidu6911|[-_]6911).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6j11[-_]6911|jio[-_]jidu6911|[-_]6911).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6j11[-_]6911|jio[-_]jidu6911|[-_]6911).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6j11-6711": {
        "model": "JioRouter AX6000 JIDU6J11-6711",
        "aliases": ["jio,jidu6711", "jio_jidu6711", "JIDU6711", "jidu6711"],
        "target": "qualcommbe/ipq95xx",
        "soc": "Qualcomm IPQ9574",
        "canonical_name": "maxnet-jidu6711-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6711-initramfs.itb",
        "canonical_factory": "maxnet-jidu6711-factory.ubi",
        "pattern": r"(jidu6j11[-_]6711|jio[-_]jidu6711|[-_]6711).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6j11[-_]6711|jio[-_]jidu6711|[-_]6711).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6j11[-_]6711|jio[-_]jidu6711|[-_]6711).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6j11-6611": {
        "model": "JioRouter AX6000 JIDU6J11-6611",
        "aliases": ["jio,jidu6611", "jio_jidu6611", "JIDU6611", "jidu6611"],
        "target": "qualcommbe/ipq95xx",
        "soc": "Qualcomm IPQ9574",
        "canonical_name": "maxnet-jidu6611-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6611-initramfs.itb",
        "canonical_factory": "maxnet-jidu6611-factory.ubi",
        "pattern": r"(jidu6j11[-_]6611|jio[-_]jidu6611|[-_]6611).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6j11[-_]6611|jio[-_]jidu6611|[-_]6611).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6j11[-_]6611|jio[-_]jidu6611|[-_]6611).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6j11-6411": {
        "model": "JioRouter AX6000 JIDU6J11-6411",
        "aliases": ["jio,jidu6411", "jio_jidu6411", "JIDU6411", "jidu6411"],
        "target": "qualcommbe/ipq95xx",
        "soc": "Qualcomm IPQ9574",
        "canonical_name": "maxnet-jidu6411-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6411-initramfs.itb",
        "canonical_factory": "maxnet-jidu6411-factory.ubi",
        "pattern": r"(jidu6j11[-_]6411|jio[-_]jidu6411|[-_]6411).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6j11[-_]6411|jio[-_]jidu6411|[-_]6411).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6j11[-_]6411|jio[-_]jidu6411|[-_]6411).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6j11-6111": {
        "model": "JioRouter AX6000 JIDU6J11-6111",
        "aliases": ["jio,jidu6111", "jio_jidu6111", "JIDU6111", "jidu6111"],
        "target": "qualcommbe/ipq95xx",
        "soc": "Qualcomm IPQ9574",
        "canonical_name": "maxnet-jidu6111-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6111-initramfs.itb",
        "canonical_factory": "maxnet-jidu6111-factory.ubi",
        "pattern": r"(jidu6j11[-_]6111|jio[-_]jidu6111|[-_]6111).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6j11[-_]6111|jio[-_]jidu6111|[-_]6111).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6j11[-_]6111|jio[-_]jidu6111|[-_]6111).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    # MediaTek Family (mediatek/filogic)
    "jiorouter,ax6000-jidu6j01": {
        "model": "JioRouter AX6000 JIDU6J01",
        "aliases": [
            "JIDU6J01", "jidu6j01",
            "jidu6601", "JIDU6601", "jio,jidu6601", "jiorouter,ax6000-jidu6601",
            "jidu6701", "JIDU6701", "jio,jidu6701", "jiorouter,ax6000-jidu6701",
            "jidu6201", "JIDU6201", "jio,jidu6201", "jiorouter,ax6000-jidu6201"
        ],
        "target": "mediatek/filogic",
        "soc": "MediaTek MT7986A",
        "canonical_name": "maxnet-jidu6j01-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6j01-initramfs.itb",
        "canonical_factory": "maxnet-jidu6j01-factory.ubi",
        "pattern": r"(jidu6j01|[-_]6j01).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6j01|[-_]6j01).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6j01|[-_]6j01).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6801": {
        "model": "JioRouter AX6000 JIDU6801",
        "aliases": ["jio,jidu6801", "JIDU6801", "jidu6801"],
        "target": "mediatek/filogic",
        "soc": "MediaTek MT7986A",
        "canonical_name": "maxnet-jidu6801-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6801-initramfs.itb",
        "canonical_factory": "maxnet-jidu6801-factory.ubi",
        "pattern": r"(jidu6801|[-_]6801).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6801|[-_]6801).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6801|[-_]6801).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6401": {
        "model": "JioRouter AX6000 JIDU6401",
        "aliases": ["jio,jidu6401", "JIDU6401", "jidu6401"],
        "target": "mediatek/filogic",
        "soc": "MediaTek MT7986A",
        "canonical_name": "maxnet-jidu6401-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6401-initramfs.itb",
        "canonical_factory": "maxnet-jidu6401-factory.ubi",
        "pattern": r"(jidu6401|[-_]6401).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6401|[-_]6401).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6401|[-_]6401).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    },
    "jiorouter,ax6000-jidu6101": {
        "model": "JioRouter AX6000 JIDU6101",
        "aliases": ["jio,jidu6101", "JIDU6101", "jidu6101"],
        "target": "mediatek/filogic",
        "soc": "MediaTek MT7986A",
        "canonical_name": "maxnet-jidu6101-sysupgrade.bin",
        "canonical_initramfs": "maxnet-jidu6101-initramfs.itb",
        "canonical_factory": "maxnet-jidu6101-factory.ubi",
        "pattern": r"(jidu6101|[-_]6101).*sysupgrade.*\.bin$",
        "initramfs_pattern": r"(jidu6101|[-_]6101).*initramfs.*\.(itb|bin)$",
        "factory_pattern": r"(jidu6101|[-_]6101).*factory\.ubi$",
        "factory_required": True,
        "initramfs_required": True
    }
}

def calc_sha256(filepath):
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()

def main():
    if len(sys.argv) < 4:
        print("Usage: generate_release_manifest.py <harvest_bin_dirs> <out_dir> <tag_name> [target_filter]")
        sys.exit(1)

    bin_dirs = [d.strip() for d in sys.argv[1].split(",") if d.strip()]
    out_dir = sys.argv[2]
    tag_name = sys.argv[3]
    target_filter = (sys.argv[4].strip().lower() if len(sys.argv) > 4 else "all") or "all"

    os.makedirs(out_dir, exist_ok=True)
    if not re.fullmatch(r"[A-Za-z0-9._-]+", tag_name):
        print(f"Error: invalid release tag name: {tag_name}", file=sys.stderr)
        sys.exit(1)

    repo_url = os.environ.get("GITHUB_REPOSITORY", "ohhmax/maxnet")
    base_download_url = f"https://github.com/{repo_url}/releases/download/{tag_name}"

    manifest_devices = {}
    sums_lines = []

    # Discovered files across all architecture harvest outputs (sort once)
    discovered_files = []
    for bin_dir in bin_dirs:
        for root, _, files in os.walk(bin_dir):
            for fname in files:
                fpath = os.path.join(root, fname)
                if os.path.isfile(fpath):
                    discovered_files.append((fpath, fname))
    discovered_files.sort(key=lambda item: item[1])

    processed_count = 0
    selected_entries = []
    FIT_MAGIC = b"\xd0\x0d\xfe\xed"
    UBI_MAGIC = b"UBI#"
    MIN_SYS_BYTES = 10 * 1024 * 1024
    MIN_ITB_BYTES = 4 * 1024 * 1024
    MIN_FAC_BYTES = 10 * 1024 * 1024

    def verify_image(path, min_bytes, label, magic=None):
        sz = os.path.getsize(path)
        if sz < min_bytes:
            print(f"Error: {label} image {path} is too small ({sz} bytes < {min_bytes})", file=sys.stderr)
            sys.exit(1)
        if magic is not None:
            with open(path, "rb") as fh:
                head = fh.read(len(magic))
            if head != magic:
                print(f"Error: {label} magic mismatch in {path} (got {head!r}, expected {magic!r})", file=sys.stderr)
                sys.exit(1)

    # Process each registered device model
    for board_key, dev in DEVICE_REGISTRY.items():
        if target_filter != "all" and not dev["target"].startswith(target_filter):
            continue
        processed_count += 1
        selected_entries.append(dev)
        matched_bin = None
        matched_factory = None
        matched_initramfs = None

        is_qcom = "qualcomm" in dev["target"]
        arch_filter = "qualcomm" if is_qcom else "mediatek"

        for fpath, fname in discovered_files:
            if arch_filter not in fpath.lower():
                continue
            fl = fname.lower()
            if re.search(dev["pattern"], fname, re.IGNORECASE):
                # Prefer standalone jio_jidu* profiles when both jio_jidu* and jidu6j11-* exist
                if matched_bin is None or "jio_jidu" in fl:
                    matched_bin = fpath
            if dev.get("factory_pattern") and re.search(dev["factory_pattern"], fname, re.IGNORECASE):
                if matched_factory is None or "jio_jidu" in fl:
                    matched_factory = fpath
            if dev.get("initramfs_pattern") and re.search(dev["initramfs_pattern"], fname, re.IGNORECASE):
                if matched_initramfs is None:
                    matched_initramfs = fpath
                else:
                    prev_l = os.path.basename(matched_initramfs).lower()
                    cur_rank = (1 if "jio_jidu" in fl else 0, 1 if fl.endswith(".itb") else 0)
                    prev_rank = (1 if "jio_jidu" in prev_l else 0, 1 if prev_l.endswith(".itb") else 0)
                    if cur_rank > prev_rank:
                        matched_initramfs = fpath

        # Do not cross-fallback distinct hardware variants (e.g. 6911 -> 6811) when distinct builds exist.
        if not matched_bin:
            print(
                f"Error: Missing model-specific sysupgrade binary for {dev['model']} "
                f"(expected pattern: {dev['pattern']}) in harvested outputs.",
                file=sys.stderr
            )
            sys.exit(1)

        # Fail explicitly if factory image is required and was not built
        if dev.get("factory_required", False):
            if not matched_factory or not os.path.exists(matched_factory):
                print(
                    f"Error: Required factory image not found for {dev['model']} "
                    f"(expected pattern: {dev.get('factory_pattern')}) in harvested outputs.",
                    file=sys.stderr
                )
                sys.exit(1)

        # Fail explicitly if initramfs (.itb) is required and was not built
        if dev.get("initramfs_required", False):
            if not matched_initramfs or not os.path.exists(matched_initramfs):
                print(
                    f"Error: Required initramfs (.itb) image not found for {dev['model']} "
                    f"(expected pattern: {dev.get('initramfs_pattern')}) in harvested outputs.",
                    file=sys.stderr
                )
                sys.exit(1)

        # 1. Copy Sysupgrade Binary (always overwrite to prevent stale reuse)
        verify_image(matched_bin, MIN_SYS_BYTES, "sysupgrade.bin")
        target_filename = dev["canonical_name"]
        target_path = os.path.join(out_dir, target_filename)
        shutil.copy2(matched_bin, target_path)

        c_sum = calc_sha256(target_path)
        f_size = os.path.getsize(target_path)
        sums_lines.append(f"{c_sum}  {target_filename}")

        dev_entry = {
            "model": dev["model"],
            "target": dev["target"],
            "soc": dev["soc"],
            "filename": target_filename,
            "download_url": f"{base_download_url}/{target_filename}",
            "sig_filename": f"{target_filename}.sig",
            "sig_url": f"{base_download_url}/{target_filename}.sig",
            "sha256": c_sum,
            "size": f_size
        }

        # 2. Copy Factory Image (.ubi, verified UBI# magic)
        if matched_factory and os.path.exists(matched_factory):
            verify_image(matched_factory, MIN_FAC_BYTES, "factory.ubi", UBI_MAGIC)
            target_factory_name = dev["canonical_factory"]
            target_factory_path = os.path.join(out_dir, target_factory_name)
            shutil.copy2(matched_factory, target_factory_path)

            factory_sum = calc_sha256(target_factory_path)
            factory_size = os.path.getsize(target_factory_path)
            sums_lines.append(f"{factory_sum}  {target_factory_name}")

            dev_entry["factory_filename"] = target_factory_name
            dev_entry["factory_download_url"] = f"{base_download_url}/{target_factory_name}"
            dev_entry["factory_sig_filename"] = f"{target_factory_name}.sig"
            dev_entry["factory_sig_url"] = f"{base_download_url}/{target_factory_name}.sig"
            dev_entry["factory_sha256"] = factory_sum
            dev_entry["factory_size"] = factory_size

        # 3. Copy Initramfs FIT Image (.itb, verified FIT/DTB magic)
        if matched_initramfs and os.path.exists(matched_initramfs):
            verify_image(matched_initramfs, MIN_ITB_BYTES, "initramfs.itb", FIT_MAGIC)
            target_itb_name = dev["canonical_initramfs"]
            target_itb_path = os.path.join(out_dir, target_itb_name)
            shutil.copy2(matched_initramfs, target_itb_path)

            itb_sum = calc_sha256(target_itb_path)
            itb_size = os.path.getsize(target_itb_path)
            sums_lines.append(f"{itb_sum}  {target_itb_name}")

            dev_entry["initramfs_filename"] = target_itb_name
            dev_entry["initramfs_download_url"] = f"{base_download_url}/{target_itb_name}"
            dev_entry["initramfs_sig_filename"] = f"{target_itb_name}.sig"
            dev_entry["initramfs_sig_url"] = f"{base_download_url}/{target_itb_name}.sig"
            dev_entry["initramfs_sha256"] = itb_sum
            dev_entry["initramfs_size"] = itb_size

        manifest_devices[board_key] = dev_entry
        for alias in dev.get("aliases", []):
            manifest_devices[alias] = dev_entry

    if processed_count == 0:
        print(f"Error: target_filter '{target_filter}' matched 0 registered devices.", file=sys.stderr)
        sys.exit(1)

    # Check for duplicate SHA-256 across distinct models (copies, not separate builds)
    model_hashes = {}
    for dev in selected_entries:
        for key in ("canonical_name", "canonical_factory", "canonical_initramfs"):
            c_name = dev.get(key)
            if not c_name:
                continue
            target_path = os.path.join(out_dir, c_name)
            if os.path.exists(target_path):
                sha = calc_sha256(target_path)
                model_hashes.setdefault((key, sha), []).append((dev["model"], c_name))

    for (key, sha), models in model_hashes.items():
        if len(models) > 1:
            model_names = [f"'{m[0]}' ({m[1]})" for m in models]
            print(
                f"WARNING: Multiple models share identical {key} SHA-256 ({sha}): {', '.join(model_names)}! "
                f"They are copies, not separate builds.",
                file=sys.stderr
            )

    # Remove duplicates from sha256sums
    unique_sums = list(dict.fromkeys(sums_lines))

    manifest = {
        "version": tag_name,
        "tag": tag_name,
        "sums_url": f"{base_download_url}/sha256sums",
        "sums_sig_url": f"{base_download_url}/sha256sums.sig",
        "devices": manifest_devices
    }

    manifest_path = os.path.join(out_dir, "manifest.json")
    with open(manifest_path, 'w') as f:
        json.dump(manifest, f, indent=2)

    sums_path = os.path.join(out_dir, "sha256sums")
    with open(sums_path, 'w') as f:
        f.write('\n'.join(unique_sums) + '\n')

    print(f"Manifest written to {manifest_path} with {len(manifest_devices)} registered device models.")
    print(f"Total checksum entries: {len(unique_sums)}")

if __name__ == "__main__":
    main()
