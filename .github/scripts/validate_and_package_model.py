#!/usr/bin/env python3
"""Validates and packages firmware binaries (.bin, .itb, .ubi) for a specific router model.
Verifies extensions, minimum sizes, magic bytes, and SHA-256 checksums.
"""
import hashlib
import os
import re
import shutil
import sys

ALIAS_FALLBACK = {
    "jidu6601": "jidu6j01",
    "jidu6701": "jidu6j01",
    "jidu6201": "jidu6j01",
}

MIN_SYSUPGRADE_BYTES = 10 * 1024 * 1024  # 10 MiB
MIN_INITRAMFS_BYTES = 4 * 1024 * 1024    # 4 MiB
MIN_FACTORY_BYTES = 10 * 1024 * 1024     # 10 MiB
FIT_MAGIC = b"\xd0\x0d\xfe\xed"
UBI_MAGIC = b"UBI#"


def calc_sha256(filepath):
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


def check_magic(filepath, expected_magic, label):
    with open(filepath, "rb") as f:
        head = f.read(len(expected_magic))
    if head != expected_magic:
        print(f"Error: {label} magic mismatch in {filepath} (got {head!r}, expected {expected_magic!r})")
        sys.exit(1)


def find_artifact(raw_bin_dir, kind_regex, num_suffixes, prefer_ext=None):
    candidates = []
    for root, _, files in os.walk(raw_bin_dir):
        for fname in sorted(files):
            lower = fname.lower()
            if re.search(kind_regex, lower):
                candidates.append((os.path.join(root, fname), fname, lower))

    for suffix in num_suffixes:
        sfx_pat = re.compile(rf"(jidu6j11[-_]{re.escape(suffix)}|jio[-_]jidu{re.escape(suffix)}|jidu{re.escape(suffix)}|[-_]{re.escape(suffix)})(?=[^0-9a-z]|$)")
        matched = [c for c in candidates if sfx_pat.search(c[2])]
        if not matched:
            continue
        if prefer_ext:
            ext_matched = [c for c in matched if c[2].endswith(prefer_ext)]
            if ext_matched:
                matched = ext_matched
        preferred = [c for c in matched if "jio_jidu" in c[2]]
        return (preferred[0] if preferred else matched[0])[0]
    return None


def main():
    if len(sys.argv) < 6:
        print("Usage: validate_and_package_model.py <model_id> <raw_bin_dir> <out_dir> <tag_name> <channel> [build_num]")
        sys.exit(1)

    model_id = sys.argv[1].lower().strip()
    raw_bin_dir = sys.argv[2]
    out_dir = sys.argv[3]
    tag_name = sys.argv[4]
    channel = sys.argv[5].lower().strip()
    build_num = int(sys.argv[6]) if len(sys.argv) > 6 else 1

    os.makedirs(out_dir, exist_ok=True)

    asset_model = ALIAS_FALLBACK.get(model_id, model_id)
    suffixes = []
    for m in (model_id, asset_model):
        s = re.sub(r"^jidu", "", m)
        if s and s not in suffixes:
            suffixes.append(s)

    # 1. Required sysupgrade (.bin only)
    found_bin = find_artifact(raw_bin_dir, r"sysupgrade.*\.bin$", suffixes)
    if not found_bin:
        print(f"Error: Required sysupgrade.bin missing for model {model_id} (suffixes={suffixes}) in {raw_bin_dir}")
        sys.exit(1)
    canonical_name = f"maxnet-{model_id}-sysupgrade.bin"
    out_file = os.path.join(out_dir, canonical_name)
    shutil.copy2(found_bin, out_file)
    file_size = os.path.getsize(out_file)
    if file_size < MIN_SYSUPGRADE_BYTES:
        print(f"Error: Generated image {out_file} is suspiciously small ({file_size} bytes)")
        sys.exit(1)
    print(f"Successfully packaged {canonical_name}: {file_size} bytes, SHA256={calc_sha256(out_file)} (channel={channel}, tag={tag_name}, build={build_num})")

    # 2. Required initramfs (.itb preferred; OpenWrt MTK initramfs-kernel.bin verified as FIT/DTB)
    found_itb = find_artifact(raw_bin_dir, r"initramfs.*\.(itb|bin)$", suffixes, prefer_ext=".itb")
    if not found_itb:
        print(f"Error: Required initramfs (.itb) binary missing for model {model_id} (suffixes={suffixes}) in {raw_bin_dir}")
        sys.exit(1)
    itb_size = os.path.getsize(found_itb)
    if itb_size < MIN_INITRAMFS_BYTES:
        print(f"Error: initramfs image {found_itb} is suspiciously small ({itb_size} bytes)")
        sys.exit(1)
    check_magic(found_itb, FIT_MAGIC, "FIT/initramfs")
    itb_out = os.path.join(out_dir, f"maxnet-{model_id}-initramfs.itb")
    shutil.copy2(found_itb, itb_out)
    print(f"Packaged initramfs: {itb_out} ({itb_size} bytes, SHA256={calc_sha256(itb_out)})")

    # 3. Required factory image (.ubi only, verified UBI# magic)
    found_factory = find_artifact(raw_bin_dir, r"factory\.ubi$", suffixes)
    if not found_factory:
        print(f"Error: Required factory.ubi image missing for model {model_id} (suffixes={suffixes}) in {raw_bin_dir}")
        sys.exit(1)
    factory_size = os.path.getsize(found_factory)
    if factory_size < MIN_FACTORY_BYTES:
        print(f"Error: factory.ubi image {found_factory} is suspiciously small ({factory_size} bytes)")
        sys.exit(1)
    check_magic(found_factory, UBI_MAGIC, "UBI factory")
    factory_out = os.path.join(out_dir, f"maxnet-{model_id}-factory.ubi")
    shutil.copy2(found_factory, factory_out)
    print(f"Packaged factory image: {factory_out} ({factory_size} bytes, SHA256={calc_sha256(factory_out)})")


if __name__ == "__main__":
    main()
