#!/usr/bin/env python3
# ==============================================================================
# MAXNET Router OS — Repository Copyright Header & IP Protection Verifier
# Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
# Proprietary and confidential. Unauthorized copying or redistribution prohibited.
# ==============================================================================
import pathlib
import re
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent

UPSTREAM_ALLOWLIST = {
    'files/etc/init.d/dnsmasq',
    'files/etc/hotplug.d/iface/00-netstate',
}

EXCLUDE_DIRS = {'node_modules', 'dist', '.git', 'target', '__pycache__', 'dufs-assets'}
TEXT_EXTS = {'.ts', '.js', '.mjs', '.cjs', '.css', '.html', '.sh', '.awk', '.uc', '.go', '.c', '.py'}


def is_binary(path: pathlib.Path) -> bool:
    try:
        chunk = path.read_bytes()[:1024]
    except Exception:
        return True
    return chunk.startswith(b'\x7fELF') or b'\x00' in chunk


def collect_targets():
    roots = [
        REPO_ROOT / 'frontend' / 'src',
        REPO_ROOT / 'files' / 'www' / 'cgi-bin',
        REPO_ROOT / 'files' / 'usr' / 'lib' / 'maxnet',
        REPO_ROOT / 'files' / 'usr' / 'bin',
        REPO_ROOT / 'files' / 'etc' / 'init.d',
        REPO_ROOT / 'files' / 'etc' / 'hotplug.d' / 'iface',
        REPO_ROOT / 'tools' / 'maxnet_wsd',
        REPO_ROOT / 'scripts',
    ]
    files = []
    for p in REPO_ROOT.iterdir():
        if p.is_file() and p.suffix in {'.sh', '.py'}:
            files.append(p)
    for root in roots:
        if not root.exists():
            continue
        for p in root.rglob('*'):
            if not p.is_file():
                continue
            if any(part in EXCLUDE_DIRS for part in p.relative_to(REPO_ROOT).parts):
                continue
            if p.name.endswith('.gz') or p.name == 'go.mod' or p.name == 'go.sum':
                continue
            if p.suffix in TEXT_EXTS or (p.suffix == '' and not is_binary(p)):
                if not is_binary(p):
                    files.append(p)
    return sorted(set(files))


def extract_leading_text(path: pathlib.Path) -> str:
    lines = path.read_text(encoding='utf-8', errors='replace').splitlines()[:30]
    return '\n'.join(lines)


def main() -> int:
    warn_only = '--warn-only' in sys.argv
    errors = []
    checked = 0

    for p in collect_targets():
        rel = p.relative_to(REPO_ROOT).as_posix()
        if rel in UPSTREAM_ALLOWLIST:
            continue
        checked += 1
        head = extract_leading_text(p)
        has_maxnet = 'MAXNET' in head
        has_owner = bool(re.search(r'Mahendra Mali\s*-\s*Max', head))
        if not has_maxnet or not has_owner:
            missing = []
            if not has_maxnet:
                missing.append('MAXNET')
            if not has_owner:
                missing.append('Mahendra Mali - Max')
            errors.append(f"{rel}: missing {', '.join(missing)}")

    # Check zero .map files in files/www
    www_dir = REPO_ROOT / 'files' / 'www'
    if www_dir.exists():
        for mp in www_dir.rglob('*.map*'):
            if mp.is_file():
                errors.append(f"{mp.relative_to(REPO_ROOT).as_posix()}: forbidden source map")

    # Check vite.config.ts keeps sourcemap disabled
    vite_cfg = REPO_ROOT / 'frontend' / 'vite.config.ts'
    if vite_cfg.exists():
        vtxt = vite_cfg.read_text(encoding='utf-8', errors='replace')
        if re.search(r"sourcemap\s*:\s*(?:true|'inline'|\"inline\")", vtxt):
            errors.append('frontend/vite.config.ts: sourcemap must remain false')

    # Check stripped ARM64 Go binary if present
    wsd_bin = REPO_ROOT / 'files' / 'usr' / 'bin' / 'maxnet_wsd'
    if wsd_bin.exists():
        hdr = wsd_bin.read_bytes()[:4]
        if hdr != b'\x7fELF':
            errors.append('files/usr/bin/maxnet_wsd: unexpected non-ELF binary')

    if errors:
        prefix = '[WARN]' if warn_only else '[FAIL]'
        print(f"{prefix} Header/IP check found {len(errors)} issue(s) across {checked} file(s):")
        for e in errors[:40]:
            print(f"  - {e}")
        if len(errors) > 40:
            print(f"  ... and {len(errors) - 40} more")
        return 0 if warn_only else 1

    print(f"[OK] Header/IP verification passed: {checked}/{checked} source files carry MAXNET + Mahendra Mali - Max, 0 .map files, sourcemap=false.")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
