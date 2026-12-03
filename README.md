<div align="center">

# MAXNET Router OS

**High-Performance OpenWrt (Linux 6.18 AArch64) Distribution for JioRouter AX6000 & AirFiber IDU**  
*Qualcomm IPQ95xx (IPQ9554 / IPQ9574) & MediaTek Filogic 830 (MT7986A)*

[![Build Status](https://github.com/ohhmax/maxnet/actions/workflows/maxnet.yml/badge.svg)](https://github.com/ohhmax/maxnet/actions/workflows/maxnet.yml)
[![Release](https://img.shields.io/github/v/release/ohhmax/maxnet?color=blue&label=release)](https://github.com/ohhmax/maxnet/releases/latest)
[![Docs](https://img.shields.io/badge/Docs-%2Fdocs%20Web%20Portal-0ea5e9)](https://ohhmax.github.io/maxnet/)

[Live Documentation & Screenshot Gallery](https://ohhmax.github.io/maxnet/) | [Local Web Docs](docs/index.html) | [System Audit Report](docs/audit_reports/2026-11-17_system_audit.md)

</div>

---

## Hardware Support Matrix

| Feature | Qualcomm IPQ95xx Family | MediaTek Filogic 830 Family |
| :--- | :--- | :--- |
| **Models** | `JIDU6111`, `JIDU6411`, `JIDU6611`, `JIDU6811`, `JIDU6911` (`jio,jidu6811`/`6911`) | `JIDU6101`, `JIDU6401`, `JIDU6601`, `JIDU6801`, `JIDU6J01` |
| **SoC / CPU** | Quad-core ARM Cortex-A73 @ 1.488 GHz (`IPQ9554` / `IPQ9574`) | Quad-core ARM Cortex-A53 @ 2.0 GHz (`MT7986A`) |
| **Memory / Flash** | 512 MB DDR4 (`# CONFIG_KERNEL_CMA is not set`, ZRAM `zstd`) / 256 MB SPI-NAND | 512 MB DDR4 (ZRAM `zstd`) / 128 MB SPI-NAND |
| **Ethernet** | 5x 1 GbE RJ45 (`QCA8075` via `PSGMII`: `wan` + `lan1..lan4`) | 5x 1 GbE RJ45 (`MT7531`: `wan` + `lan1..lan4`) |
| **Wi-Fi 6** | AX6000 (`WCSS` 2.4G + `QCN9074` PCIe 5G 160 MHz, `ath11k frame_mode=2`) | AX6000 (`MT7986` integrated 2.4G + 5G 160 MHz, `mt7915e wed_enable=Y`) |
| **Packet Offload** | `nf_flow_table` Software Flow Offload + BBR + `fq_codel`/CAKE | Hardware PPE + Wireless Ethernet Dispatch (WED) + `bridger` + BBR |
| **USB Interface** | SuperSpeed USB 3.0 (`dwc3-qcom`, Hub multi-device support) | High-Speed USB 2.0 Host (Hub multi-device support) |

---

## Key Features

- **500+ Node Scale-Ready Mesh & Topology:** Fast Avahi mDNS (`.local`), `dnsmasq` `.lan` resolution, NetBIOS/mDNS/HTTP hostname discovery, automated non-overlapping Wi-Fi channel selection, and live 500+ node canvas WebUI.
- **Multi-USB Hub Virtual IP & All-Port ADB/Tether Engine:**
  - Every tethered phone, 5G dongle (`RNDIS`, `CDC-NCM`, `CDC-Ether`, `QMI`, `MBIM`, `RMNET`), or ADB device plugged into a USB Hub receives a unique routed Virtual IP (`10.200.0.1`..`10.200.0.64`) and DNS name (`adb-<slot>.lan` / `usbN-<model>.lan`) without polluting `10.0.0.0/24` LAN scans.
  - All TCP/UDP ports (`1-65535`) are reachable from any LAN/Wi-Fi device via per-link `nftables` `1:1 DNAT` + `fwmark` policy routing (`usb0..usb5`) and the built-in Go transparent ADB TCP multiplexer (`maxnet_wsd` `:15600` -> `adb connect 10.200.0.x:5555`).
- **Dual-Stack IPv4/IPv6 & Live Traffic Telemetry:** Accurate `nf_conntrack` bandwidth/30-day persistence (`trafficd`), ECMP multi-WAN balancing (`multilinkd`), Samba4 + optional DUFS file sharing (`\\10.0.0.1\Pendrive`).
- **Thermal & Silicon Stability:** Fixed-voltage OPP scaling with 90C passive thermal trips (`cpu0_alert`..`cpu3_alert`), 30s hardware watchdog, hardware TRNG, and `min_free_kbytes=16384` / bounded `nf_conntrack_max=65536`.

> [!NOTE]
> All WebUI screenshots (dark/light desktop, mobile, ADB controls, SMB/DUFS storage, and upgrade flows) live in the [docs/](docs/index.html) web portal and [docs/images/](docs/images/).

---

## Default Access & Security Advisory

| Service / Parameter | Default Value | Notes |
| :--- | :--- | :--- |
| **Router WebUI / IP** | `http://10.0.0.1` (`/24`) | Hostnames: `MAXNET.lan`, `MAXNET.local` (`10.0.0.100-249` DHCP pool) |
| **USB/ADB Virtual Subnet** | `10.200.0.1`..`10.200.0.64` | Routed via `10.0.0.1`; e.g., `adb connect 10.200.0.1:5555` |
| **Wi-Fi SSIDs** | `MAXNET` (2.4G) / `MAXNET-5G` (5G) | Open (`encryption=none`) out of the box for instant provisioning |
| **Web Terminal (`ttyd`)** | `http://10.0.0.1:7681` | Bound strictly to LAN (`@lan`); passwordless initial root shell until locked |
| **SSH Access** | `ssh root@10.0.0.1` | Bound strictly to LAN interface (`dropbear`) |
| **USB Storage Share** | `\\10.0.0.1\Pendrive` | Auto-mounts EXT4/F2FS/exFAT/NTFS/FAT32 drives (`smb.lan`, `disk.lan`) |

> [!WARNING]
> **Provisioning Security:** For friction-free initial bench setup, Wi-Fi defaults to open (`none`) and initial LAN root/terminal sessions allow login without a preset password. Always set a strong root password and WPA2/WPA3 passphrase immediately after first boot before deploying on shared or production networks.

---

## Flashing & Local Build

### Pre-Built Images (`validated_binaries/`)
- **Qualcomm IPQ95xx:** `validated_binaries/qualcommbe/maxnet-jidu{6111,6411,6611,6811,6911}-sysupgrade.bin` and `maxnet-jidu6911-initramfs-uImage.itb`
- **MediaTek Filogic:** `validated_binaries/mediatek/maxnet-jidu{6101,6401,6801,6j01}-sysupgrade.bin` and `maxnet-jidu6801-initramfs-kernel.bin`

### Quick Flash (OpenWrt Already Running)
```sh
scp -O validated_binaries/qualcommbe/maxnet-jidu6911-sysupgrade.bin root@10.0.0.1:/tmp/fw.bin
ssh root@10.0.0.1 "sysupgrade -n /tmp/fw.bin"
```
Use Web Failsafe (`192.168.1.1`) with the corresponding `initramfs` image first when migrating from stock OEM firmware.

### Local Build
```bash
# 1. Build WebUI bundle + Qualcomm IPQ95xx images
./build_firmware.sh qualcommbe

# 2. Build MediaTek Filogic images
./build_firmware.sh mediatek
```
Built images are copied to `validated_binaries/<arch>/` when assembled into release artifacts (see `.github/workflows/` and `.github/scripts/write_config.py`).

---

## Author

Developed and maintained by **Mahendra Mali (Max)** - Support UPI: `9824584454@ybl`
