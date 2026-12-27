#!/usr/bin/env python3
"""Appends and patches MediaTek Filogic (MT7986A) JioRouter AX6000 device profiles
and OpenWrt Filogic target support files (board.d, wifi MAC hotplug, sysupgrade, uboot-envtools).

Supports all hardware variants:
- Separate builds: JIDU6801, JIDU6401, JIDU6101, JIDU6J01
- Board aliases mapping to JIDU6J01: JIDU6601, JIDU6701, JIDU6201
"""
from pathlib import Path
import re
import sys

DEVICE_BLOCKS = {
    "jiorouter_ax6000-jidu6101": """
define Device/jiorouter_ax6000-jidu6101
  DEVICE_VENDOR := JioRouter
  DEVICE_MODEL := AX6000
  DEVICE_VARIANT := JIDU6101
  DEVICE_DTS := mt7986a-jiorouter-ax6000-jidu6101
  DEVICE_DTS_DIR := ../dts
  DEVICE_PACKAGES := kmod-usb3 kmod-mt7915e kmod-mt7986-firmware mt7986-wo-firmware
  UBINIZE_OPTS := -E 5
  UBOOTENV_IN_UBI :=
  KERNEL_IN_UBI := 1
  BLOCKSIZE := 128k
  PAGESIZE := 2048
  IMAGES += factory.ubi
  IMAGE/factory.ubi := append-ubi
  IMAGE/sysupgrade.bin := sysupgrade-tar | append-metadata
  SUPPORTED_DEVICES := jiorouter,ax6000-jidu6101 jio,jidu6101
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6101
""".strip(),
    "jiorouter_ax6000-jidu6j01": """
define Device/jiorouter_ax6000-jidu6j01
  $(call Device/jiorouter_ax6000-jidu6101)
  DEVICE_VARIANT := JIDU6J01
  DEVICE_DTS := mt7986a-jiorouter-ax6000-jidu6j01
  DEVICE_DTS_DIR := ../dts
  SUPPORTED_DEVICES := jiorouter,ax6000-jidu6j01 jiorouter,ax6000-jidu6601 jio,jidu6601 jiorouter,ax6000-jidu6701 jio,jidu6701 jiorouter,ax6000-jidu6201 jio,jidu6201
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6j01
""".strip(),
    "jiorouter_ax6000-jidu6801": """
define Device/jiorouter_ax6000-jidu6801
  $(call Device/jiorouter_ax6000-jidu6101)
  DEVICE_VARIANT := JIDU6801
  DEVICE_DTS := mt7986a-jiorouter-ax6000-jidu6801
  DEVICE_DTS_DIR := ../dts
  SUPPORTED_DEVICES := jiorouter,ax6000-jidu6801 jio,jidu6801
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6801
""".strip(),
    "jiorouter_ax6000-jidu6401": """
define Device/jiorouter_ax6000-jidu6401
  $(call Device/jiorouter_ax6000-jidu6101)
  DEVICE_VARIANT := JIDU6401
  DEVICE_DTS := mt7986a-jiorouter-ax6000-jidu6401
  DEVICE_DTS_DIR := ../dts
  SUPPORTED_DEVICES := jiorouter,ax6000-jidu6401 jio,jidu6401
endef
TARGET_DEVICES += jiorouter_ax6000-jidu6401
""".strip(),
}

JIDU6J01_SUPPORTED = (
    "SUPPORTED_DEVICES := jiorouter,ax6000-jidu6j01 "
    "jiorouter,ax6000-jidu6601 jio,jidu6601 "
    "jiorouter,ax6000-jidu6701 jio,jidu6701 "
    "jiorouter,ax6000-jidu6201 jio,jidu6201"
)

ALL_FILOGIC_CASES = (
    "\tjiorouter,ax6000-jidu6801|\\\n"
    "\tjiorouter,ax6000-jidu6401|\\\n"
    "\tjiorouter,ax6000-jidu6j01)"
)

UPGRADE_ALL_CASES = (
    "\tjiorouter,ax6000-jidu6101|\\\n"
    "\tjiorouter,ax6000-jidu6401|\\\n"
    "\tjiorouter,ax6000-jidu6801|\\\n"
    "\tjiorouter,ax6000-jidu6j01)"
)

ENVTOOLS_ALL_CASES = (
    "jiorouter,ax6000-jidu6101|\\\n"
    "jiorouter,ax6000-jidu6401|\\\n"
    "jiorouter,ax6000-jidu6801|\\\n"
    "jiorouter,ax6000-jidu6j01)"
)


def _update_file(path: Path, transform) -> bool:
    """Apply transform(text) -> new_text to path if it exists; return True if modified."""
    if not path.is_file():
        return False
    original = path.read_text()
    updated = transform(original)
    if updated == original:
        return False
    path.write_text(updated)
    return True


def _upsert_supported_devices(content: str, dev_id: str, required_token: str, supported_line: str) -> str:
    """Update SUPPORTED_DEVICES strictly inside define Device/<dev_id> ... endef."""
    pattern = re.compile(rf"(define Device/{re.escape(dev_id)}\b[^\n]*\n)(.*?)(\nendef\b)", re.DOTALL)

    def repl(match):
        header, body, footer = match.group(1), match.group(2), match.group(3)
        if required_token in body:
            return match.group(0)
        if re.search(r"^[ \t]*SUPPORTED_DEVICES\s*:?=[^\n]*$", body, flags=re.MULTILINE):
            new_body = re.sub(
                r"^[ \t]*SUPPORTED_DEVICES\s*:?=[^\n]*$",
                f"  {supported_line}",
                body,
                count=1,
                flags=re.MULTILINE,
            )
        else:
            new_body = f"{body.rstrip()}\n  {supported_line}"
        return f"{header}{new_body}{footer}"

    return pattern.sub(repl, content, count=1)


def _strip_make_comments(text: str) -> str:
    return "\n".join(line.split("#", 1)[0] for line in text.splitlines())


def _ensure_factory_ubi(content: str, dev_id: str) -> str:
    """Ensure MTK NAND device block emits factory.ubi alongside sysupgrade.bin and initramfs.itb."""
    pattern = re.compile(rf"(define Device/{re.escape(dev_id)}\b[^\n]*\n)(.*?)(\nendef\b)", re.DOTALL)

    def repl(match):
        header, body, footer = match.group(1), match.group(2), match.group(3)
        code = _strip_make_comments(body)
        # Skip blocks inheriting jidu6101 (already defines KERNEL_IN_UBI, factory.ubi, and clears UBOOTENV_IN_UBI)
        if dev_id != "jiorouter_ax6000-jidu6101" and "$(call Device/jiorouter_ax6000-jidu6101)" in code:
            return match.group(0)

        new_body = body
        # Upstream sets UBOOTENV_IN_UBI := 1 (creates ubootenv/ubootenv2 instead of u-boot-env expected by platform.sh)
        if re.search(r"^[ \t]*UBOOTENV_IN_UBI\s*:?=[ \t]*1\b", new_body, flags=re.MULTILINE):
            new_body = re.sub(
                r"^[ \t]*UBOOTENV_IN_UBI\s*:?=[ \t]*1[^\n]*$",
                "  UBOOTENV_IN_UBI :=",
                new_body,
                flags=re.MULTILINE,
            )

        code = _strip_make_comments(new_body)
        add_lines = []
        if not re.search(r"^[ \t]*UBOOTENV_IN_UBI\s*:?=", code, flags=re.MULTILINE):
            add_lines.append("  UBOOTENV_IN_UBI :=")
        if not re.search(r"^[ \t]*KERNEL_IN_UBI\s*:?=[ \t]*1\b", code, flags=re.MULTILINE):
            add_lines.append("  KERNEL_IN_UBI := 1")
        if not re.search(r"^[ \t]*IMAGES\s*\+?:?=.*\bfactory\.ubi\b", code, flags=re.MULTILINE):
            add_lines.append("  IMAGES += factory.ubi")
        if not re.search(r"^[ \t]*IMAGE/factory\.ubi\s*:?=", code, flags=re.MULTILINE):
            add_lines.append("  IMAGE/factory.ubi := append-ubi")
        if add_lines:
            new_body = f"{new_body.rstrip()}\n" + "\n".join(add_lines)
        return f"{header}{new_body}{footer}"

    return pattern.sub(repl, content, count=1)


def patch_filogic_mk(mk_path: Path) -> bool:
    def transform(content: str) -> str:
        # Ensure jidu6j01 lists 6601/6701/6201 aliases strictly within its own Device block
        if "define Device/jiorouter_ax6000-jidu6j01" in content:
            content = _upsert_supported_devices(
                content,
                "jiorouter_ax6000-jidu6j01",
                "jiorouter,ax6000-jidu6601",
                JIDU6J01_SUPPORTED,
            )

        # Ensure 6101 supports jio,jidu6101 strictly within its own Device block
        if "define Device/jiorouter_ax6000-jidu6101" in content:
            content = _upsert_supported_devices(
                content,
                "jiorouter_ax6000-jidu6101",
                "jio,jidu6101",
                "SUPPORTED_DEVICES := jiorouter,ax6000-jidu6101 jio,jidu6101",
            )

        # Append each missing Device profile independently (upstream already defines jidu6101/jidu6j01)
        for dev_id, block in DEVICE_BLOCKS.items():
            if not re.search(rf"^define Device/{re.escape(dev_id)}(?:\s|$)", content, flags=re.MULTILINE):
                content = content.rstrip() + "\n\n" + block + "\n"

        # Guarantee factory.ubi generation on all Filogic JioRouter profiles (upstream or appended)
        for dev_id in DEVICE_BLOCKS:
            if re.search(rf"^define Device/{re.escape(dev_id)}(?:\s|$)", content, flags=re.MULTILINE):
                content = _ensure_factory_ubi(content, dev_id)
        return content

    return _update_file(mk_path, transform)


def _find_openwrt_root(mk_path: Path):
    for parent in mk_path.resolve().parents:
        if (parent / "target" / "linux" / "mediatek" / "filogic" / "base-files").is_dir():
            return parent
    return None


def _patch_jiorouter_mfg_mac_script(path: Path) -> bool:
    """Extend 02_network / 11_fix_wifi_mac jidu6j01 arm to also handle jidu6801 and jidu6401."""
    def transform(content: str) -> str:
        if "jiorouter,ax6000-jidu6801" not in content:
            content, n = re.subn(
                r"^[ \t]*jiorouter,ax6000-jidu6j01\)",
                ALL_FILOGIC_CASES,
                content,
                count=1,
                flags=re.MULTILINE,
            )
            if n == 0:
                raise RuntimeError(f"Expected jiorouter,ax6000-jidu6j01 anchor not found in {path}")
        if "[ -z \"$model\" ] && [ \"$board\" = \"jiorouter,ax6000-jidu6401\" ]" not in content:
            content = content.replace(
                "\t\tmodel=$(dd if=\"$mfg_dev\" bs=1024 count=1 2>/dev/null | strings | grep -o -m1 'JIDU[0-9A-Z][0-9A-Z]*')",
                "\t\tmodel=$(dd if=\"$mfg_dev\" bs=1024 count=1 2>/dev/null | strings | grep -o -m1 'JIDU[0-9A-Z][0-9A-Z]*')\n"
                "\t\t[ -z \"$model\" ] && [ \"$board\" = \"jiorouter,ax6000-jidu6401\" ] && model=\"JIDU6401\"",
                1,
            )
        if "JIDU6801|*)" not in content:
            content = re.sub(
                r"(\t+JIDU6701\)\n\t+\s*label_mac=[^\n]+\n\t+;;\n\t+)\*\)",
                r"\1JIDU6801|*)",
                content,
                count=1,
            )
        return content

    return _update_file(path, transform)


def _patch_platform_sh(path: Path) -> bool:
    def transform(content: str) -> str:
        # 1. Extend platform_do_upgrade and platform_pre_upgrade case arms to cover 6401 and 6801
        if "jiorouter,ax6000-jidu6801" not in content:
            content, n = re.subn(
                r"\tjiorouter,ax6000-jidu6101\|\\\n\tjiorouter,ax6000-jidu6j01\)",
                UPGRADE_ALL_CASES,
                content,
            )
            if n < 2:
                raise RuntimeError(f"Expected 2 jiorouter case arms in {path}, patched {n}")

        # 2. Protect Telpa U-Boot bootcmd with .flags=bootcmd:so so stock U-Boot cannot overwrite it with mtkboardboot
        if "fw_setenv .flags 'bootcmd:so'" not in content:
            target = (
                "\tfw_setenv bootcmd 'ubi read 46000000 kernel;fdt addr $(fdtcontroladdr);fdt rm /signature;bootm 0x46000000'\n"
                "\tfw_setenv bootdelay 0\n"
                "\tfw_setenv ipaddr ''"
            )
            replacement = (
                "\tfw_setenv .flags '' 2>/dev/null || true\n"
                "\tfw_setenv bootcmd 'ubi read 46000000 kernel;fdt addr $(fdtcontroladdr);fdt rm /signature;bootm 0x46000000'\n"
                "\tfw_setenv bootdelay 1\n"
                "\tfw_setenv ipaddr ''\n"
                "\tlocal eth_mac=\"$(cat /sys/class/net/wan/address 2>/dev/null)\"\n"
                "\tcase \"$eth_mac\" in [0-9a-f][0-9a-f]:*) fw_setenv ethaddr \"$eth_mac\" 2>/dev/null || true ;; esac\n"
                "\tfw_setenv .flags 'bootcmd:so'"
            )
            if target not in content:
                raise RuntimeError(f"Expected jiorouter_initial_setup fw_setenv block not found in {path}")
            content = content.replace(target, replacement, 1)

        return content

    return _update_file(path, transform)


def _patch_uboot_envtools(path: Path) -> bool:
    def transform(content: str) -> str:
        old_block = (
            "jiorouter,ax6000-jidu6101|\\\n"
            "jiorouter,ax6000-jidu6j01)\n"
            "\t. /lib/upgrade/nand.sh\n"
            "\tenvubi=$(nand_find_ubi ubi)\n"
            "\tenvdev=/dev/$(nand_find_volume \"$envubi\" u-boot-env)\n"
            "\tubootenv_add_uci_config \"$envdev\" \"0x0\" \"0x80000\" \"0x1f000\" \"5\"\n"
            "\t;;"
        )
        new_block = (
            f"{ENVTOOLS_ALL_CASES}\n"
            "\t. /lib/upgrade/nand.sh\n"
            "\tenvubi=$(nand_find_ubi ubi)\n"
            "\t[ -z \"$envubi\" ] && envubi=$(nand_find_ubi ubi2)\n"
            "\tif [ -n \"$envubi\" ]; then\n"
            "\t\tenvvol=$(nand_find_volume \"$envubi\" u-boot-env)\n"
            "\t\t[ -n \"$envvol\" ] && ubootenv_add_uci_config \"/dev/$envvol\" \"0x0\" \"0x80000\" \"0x1f000\" \"5\"\n"
            "\tfi\n"
            "\t;;"
        )
        if old_block in content:
            content = content.replace(old_block, new_block, 1)
        elif "jiorouter,ax6000-jidu6801" not in content:
            raise RuntimeError(f"Expected jiorouter uboot-envtools block not found in {path}")
        return content

    return _update_file(path, transform)


def main() -> int:
    if len(sys.argv) < 2:
        print(f"Usage: {sys.argv[0]} <path/to/filogic.mk>", file=sys.stderr)
        return 1

    mk_path = Path(sys.argv[1])
    changed_files = []
    if patch_filogic_mk(mk_path):
        changed_files.append(str(mk_path))

    openwrt_root = _find_openwrt_root(mk_path)
    if openwrt_root is not None:
        filogic_base = openwrt_root / "target" / "linux" / "mediatek" / "filogic" / "base-files"
        targets = [
            (filogic_base / "etc" / "board.d" / "02_network", _patch_jiorouter_mfg_mac_script),
            (filogic_base / "etc" / "hotplug.d" / "ieee80211" / "11_fix_wifi_mac", _patch_jiorouter_mfg_mac_script),
            (filogic_base / "lib" / "upgrade" / "platform.sh", _patch_platform_sh),
            (openwrt_root / "package" / "boot" / "uboot-tools" / "uboot-envtools" / "files" / "mediatek_filogic", _patch_uboot_envtools),
        ]
        for file_path, patcher in targets:
            if patcher(file_path):
                changed_files.append(str(file_path))

    if changed_files:
        print("MediaTek Filogic patches applied:", ", ".join(changed_files))
    else:
        print("MediaTek Filogic profiles and support files already up to date.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
