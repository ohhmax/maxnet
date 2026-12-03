<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maxnet-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/maxnet-logo-light.svg">
  <img alt="MAXNET" src="docs/images/maxnet-logo-dark.svg" width="420">
</picture>

**Max out your net.**

Minimal, repo-verified OpenWrt distribution (**Linux 6.18 AArch64**) engineered for Qualcomm IPQ95xx (`JIDU6J11` series) and MediaTek Filogic 830 (`MT7986A` `JIDU6J01` / `6801` / `6401` / `6101` series) routers.

[![Release](https://img.shields.io/github/v/release/ohhmax/maxnet?style=flat-square&color=111111&labelColor=000000&label=Release)](https://github.com/ohhmax/maxnet/releases/latest)
[![Build Status](https://img.shields.io/github/actions/workflow/status/ohhmax/maxnet/maxnet.yml?branch=main&style=flat-square&color=111111&labelColor=000000&label=Build)](https://github.com/ohhmax/maxnet/actions/workflows/maxnet.yml)
[![Kernel](https://img.shields.io/badge/Kernel-Linux%206.18-111111?style=flat-square&labelColor=000000)](https://github.com/ohhmax/maxnet)
[![License](https://img.shields.io/github/license/ohhmax/maxnet?style=flat-square&color=111111&labelColor=000000&label=License)](LICENSE)
[![Stars](https://img.shields.io/github/stars/ohhmax/maxnet?style=flat-square&color=111111&labelColor=000000&label=Stars)](https://github.com/ohhmax/maxnet/stargazers)

[Hardware](#supported-hardware) | [Features](#core-capabilities) | [Limitations](#known-limitations) | [Security](#default-network-and-security) | [Install](#installation-and-recovery) | [Build](#building-from-source) | [Docs](https://ohhmax.github.io/maxnet/)

</div>

---

## Interface Preview

<div align="center">
  <a href="https://ohhmax.github.io/maxnet/">
    <img src="docs/images/desktop_dark.png" alt="MAXNET Live Network Topology and Telemetry Dock" width="840">
  </a>
</div>

<details>
<summary>Additional WebUI captures (Settings Hub and Multi-USB WAN)</summary>
<br>
<table>
  <tr>
    <td width="50%"><img src="docs/images/settings_hub_dark.png" alt="MAXNET Settings Hub"></td>
    <td width="50%"><img src="docs/images/usb_wan_dark.png" alt="MAXNET USB WAN Failover"></td>
  </tr>
</table>
Full light/dark desktop and mobile screenshot galleries are available in the <a href="docs/index.html">local docs portal</a> and <a href="https://ohhmax.github.io/maxnet/">GitHub Pages site</a>.
</details>

---

## Overview

MAXNET replaces locked OEM firmware on JioRouter AX6000 and AirFiber IDU hardware with a stripped, upstream-tracked **OpenWrt Linux 6.18** image tuned for low memory overhead (`512 MB` RAM envelope), multi-modem USB tethering, automated mesh topology mapping, and deterministic local control without carrier telemetry or remote management backdoors.

* **Hardware-Truth Device Trees:** Explicit DTS port mappings (`QCA8075` and `MT7531`), fixed-voltage CPU OPP guardrails, `90C` thermal trip thresholds, and `30s` hardware watchdog integration.
* **Lightweight Frontend Architecture:** Zero-LuCI custom WebUI compiled with Vite (`frontend/src/main.ts`, `maxnet-engine.js`, Tailwind CSS) served over `uhttpd` alongside a Go `1.22` telemetry/mesh daemon (`maxnet_wsd` on `:7682`).
* **Upgrade-Safe Tuning:** Sysctl, module offload options (`ath11k frame_mode=2`, `mt7915e wed_enable=Y`), IRQ affinity, `maxnet-tune`, and per-model OTA manifest verification (`updates/`).
* **Reproducible CI Pipeline:** Dual-target GitHub Actions builds (`qualcommbe/ipq95xx` and `mediatek/filogic`) producing signed/hashed `sysupgrade.bin`, `initramfs.itb`, and Qualcomm `factory.ubi` artifacts.

---

## Supported Hardware

### Qualcomm IPQ95xx (`qualcommbe/ipq95xx`)

| Model | SoC Profile / DTS | RAM | Flash | Ethernet | Wireless (Wi-Fi 6 AX6000) | USB | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `JIDU6911` | `IPQ9554` / `qcom,ipq9574` (`jio,jidu6911`) | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075` `psgmii`) | Internal `WCSS` 2.4 GHz + PCIe `QCN9074` 5 GHz (`ath11k`) | USB 3.0 (`dwc3-qcom`) | Supported |
| `JIDU6811` | `IPQ9554` / `qcom,ipq9574` (`jio,jidu6811`) | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075` `psgmii`) | Internal `WCSS` 2.4 GHz + PCIe `QCN9074` 5 GHz (`ath11k`) | USB 3.0 (`dwc3-qcom`) | Supported |
| `JIDU6611` | `IPQ9554` (`jiorouter,ax6000-jidu6j11-6611`) | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075` `psgmii`) | Internal `WCSS` 2.4 GHz + PCIe `QCN9074` 5 GHz (`ath11k`) | USB 3.0 (`dwc3-qcom`) | Supported |
| `JIDU6411` | `IPQ9554` (`jiorouter,ax6000-jidu6j11-6411`) | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075` `psgmii`) | Internal `WCSS` 2.4 GHz + PCIe `QCN9074` 5 GHz (`ath11k`) | USB 3.0 (`dwc3-qcom`) | Supported |
| `JIDU6111` | `IPQ9554` (`jiorouter,ax6000-jidu6j11-6111`) | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075` `psgmii`) | Internal `WCSS` 2.4 GHz + PCIe `QCN9074` 5 GHz (`ath11k`) | USB 3.0 (`dwc3-qcom`) | Supported |

### MediaTek Filogic 830 (`mediatek/filogic`)

| Model | SoC / DTS | RAM | Flash | USB | Wireless (Wi-Fi 6 AX6000) | Ethernet / Offload | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `JIDU6J01` | `MT7986A` (`jiorouter,ax6000-jidu6j01`) | 512 MB DDR | 256 MB SPI-NAND (`ubi` + `ubi2`) | USB 2.0 (`480 Mbps`) | Integrated `MT7986` DBDC (`mt7915e wed_enable=Y`) | 5x 1 GbE (`MT7531`), PPE + WED + `bridger` | Supported |
| `JIDU6601` / `JIDU6701` / `JIDU6201` | `MT7986A` (Unified `jidu6j01` image) | 512 MB DDR | 256 MB SPI-NAND (`ubi` + `ubi2`) | USB 2.0 (`480 Mbps`) | Integrated `MT7986` DBDC (`mt7915e wed_enable=Y`) | 5x 1 GbE (`MT7531`), PPE + WED + `bridger` | Supported (Alias) |
| `JIDU6401` | `MT7986A` (`jiorouter,ax6000-jidu6401`) | 512 MB DDR | 256 MB SPI-NAND (`ubi` + `ubi2`) | USB 2.0 (`480 Mbps`) | Integrated `MT7986` DBDC (`mt7915e wed_enable=Y`) | 5x 1 GbE (`MT7531`), PPE + WED + `bridger` | Supported |
| `JIDU6101` | `MT7986A` (`jiorouter,ax6000-jidu6101`) | 512 MB DDR | 256 MB SPI-NAND (`ubi` + `ubi2`) | USB 2.0 (`480 Mbps`) | Integrated `MT7986` DBDC (`mt7915e wed_enable=Y`) | 5x 1 GbE (`MT7531`, remapped `lan1..lan4`), PPE + WED | Supported |
| `JIDU6801` | `MT7986A` (`jiorouter,ax6000-jidu6801`) | 512 MB DDR | 256 MB SPI-NAND (`ubi` + `ubi2`) | USB 2.0 (`480 Mbps`) | Integrated `MT7986` DBDC (`mt7915e wed_enable=Y`) | 5x 1 GbE (`MT7531`), PPE + WED + `bridger` | Experimental (Telpa U-Boot) |

> [!IMPORTANT]
> **Image Selection:** `JIDU6601`, `JIDU6701`, and `JIDU6201` use the unified `maxnet-jidu6j01-sysupgrade.bin` image with runtime `MFG` MAC lookup. **JIDU6801** uses Telpa U-Boot where the stock HTTP failsafe page crashes (`Synchronous Abort`); always RAM-boot `maxnet-jidu6801-initramfs.itb` over serial TFTP first and back up NAND partitions before flashing.

---

## Core Capabilities

### WebUI, Live Topology & Mesh Hierarchy
* **Vite Frontend (`frontend/src/`):** Single-bundle dark/light responsive WebUI (`main.ts`, `maxnet-engine.js`, `maxnet-bridge.js`, `templates.raw.html`, Tailwind CSS) served via `uhttpd` on port `80` (TLS certs generated at `/etc/uhttpd.{crt,key}`).
* **Real-Time Telemetry & Topology Daemon (`tools/maxnet_wsd`):** Go `1.22` daemon exposing WebSocket/WSS telemetry (`/ws`, `/health`) on `:7682`, automated Mesh peer discovery (`mesh.go`), `.lan`/`.local` LAN hostname resolution (`lan_names.go` + Avahi mDNS), and recursive Mesh topology snapshots (`topology.go`, cached in `/tmp/topology_tree.json` via `/cgi-bin/topology_layers`).
* **Operation Modes & Access:** Unified Router, Mesh Node (`mesh_node`), Access Point, Bridge, and Repeater controller (`operation_mode.sh`, `802.11r/k/v` via `wpad-mbedtls`), plus browser-based root terminal (`ttyd` on `:7681`, `@lan`).

### Multi-WAN, USB Tethering & ADB Virtual Network
* **Supported Tether & Cellular Stacks:** `RNDIS`, `CDC-NCM` (64K NTB / `tx_max=16384`), `CDC-Ether`, `QMI` (`raw_ip`), `MBIM`, `RMNET`, `uqmi`, and `umbim` across up to 6 concurrent interfaces (`wan_usb`, `wan_usb1`..`wan_usb5`) supervised by `multilinkd.sh`.
* **Virtual IP Engine (`files/etc/nftables.d/20-usb-virtual-dnat.nft`):** Assigns each USB tether or ADB device on a hub an isolated virtual IP in `10.200.0.1..10.200.0.64` with per-link `fwmark` routing and `1:1 DNAT`.
* **Transparent ADB TCP Multiplexer (`usb_adb_proxy.go`):** Listens on `:15600` (`SO_ORIGINAL_DST` redirection via `nftables`) so any LAN workstation can target multi-hub ADB devices over TCP/IP directly:

```bash
adb connect 10.200.0.1:5555
```

### Platform Tuning, Offload & Wi-Fi 6
* **Qualcomm IPQ95xx:** `nf_flow_table` + `kmod-shortcut-fe` software offload, `0900-...` EDMA interrupt mitigation, `dwc3-qcom` host with LPM/autosuspend disabled, `ath11k frame_mode=2`, `pcie_aspm=performance`, safe fixed-voltage (`1.075V`) OPPs (`936` to `1488 MHz`, `1.20 GHz` floor in `maxnet-tune`), and `90C` `cpu0_alert`..`cpu3_alert` passive trips.
* **MediaTek Filogic 830 (`MT7986A`):** Hardware PPE (`flow_offloading_hw=1`), `mt7915e wed_enable=Y`, `mt7986-wo-firmware`, `bridger`, expanded `mt7986` RX ring (`0081`), accelerated PPE bind (`0080`), and `fw_setenv .flags 'bootcmd:so'` U-Boot auto-boot lock during `sysupgrade`.
* **Kernel 6.18 Network & USB Stack:** Out-of-tree patches for `cdc_ncm` SuperSpeed 64K NTB aggregation (`0054`), `rndis_host` aggregation (`0050`), `usbnet` Rx starvation prevention (`0051`), `tcp_bbr`, `fq_codel`/BQL, flowtable tuning, and proactive memory compaction (`0075`).

### Traffic Telemetry, NAS Storage & VPN
* **Persistent Bandwidth Accounting (`trafficd.sh`):** Conntrack-based accounting (`/tmp/traffic_stats.json`, `nf_conntrack_max=65536`) with 30-day device history (`/etc/device_history_30d.json`) and lifetime totals.
* **Storage & Sharing (`maxnet_storage_manager.sh`):** Auto-mounts `EXT4`, `F2FS`, `exFAT`, `NTFS3`/`ntfs-3g`, and `FAT32` USB drives over Samba 4 (`\\10.0.0.1\Pendrive`, `smb.lan`, `disk.lan`); disabled on factory default when unused to conserve RAM.
* **VPN & Notifications:** Integrated `tailscale` WireGuard mesh client, `sqm-scripts` (`sch_cake`), `kernel.panic=5` + `30s` hardware watchdog, button gestures (`/etc/rc.button/reset`), and Telegram/Discord/ntfy webhooks.

---

## Known Limitations

* **1 GbE Wired Ceiling:** All supported Qualcomm (`QCA8075`) and MediaTek (`MT7531`) JIDU variants provide `5x 1 GbE` external RJ45 ports (`wan` + `lan1`..`lan4`). None have 2.5G or 10G physical RJ45 PHYs.
* **MediaTek USB 2.0 Speed:** Although Filogic `MT7986A` integrates an xHCI host node (`&ssusb`), Jio Filogic hardware only wires USB `2.0` (`480 Mbps`). Only Qualcomm `JIDU6J11` exposes USB `3.0` (`5 Gbps`).
* **Qualcomm IPQ95xx Offload Boundary:** IPQ95xx has no UB32 NSS cores (unlike older IPQ807x/IPQ60xx), and upstream Linux `6.18` `qcom-ppe` performs switch/EDMA/MAC initialization without L3 NAT hardware flowtable offload. All Qualcomm NAT routing runs on the 4x Cortex-A73 cores using software flow offload (`nf_flow_table` / `shortcut-fe`). Note also that `flow_offloading` bypasses `CAKE` SQM shaping when enabled on the same flow.
* **512 MB RAM Budget:** Both platforms carry `512 MB` RAM (Qualcomm exposes `~442 MiB` after WCSS/Q6/TZ/SMEM reserved regions). `256 MB` `zstd` ZRAM is active and heavy services (`samba4`, `tailscale`) stay disabled until configured.
* **JIDU6801 Bootloader Risk:** Telpa U-Boot on `JIDU6801` crashes on its stock HTTP failsafe server (`Synchronous Abort`) and protects stock boot args. Do not attempt non-serial flashing on stock `JIDU6801`.

---

## Default Network and Security

| Service / Parameter | Verified Default | Source |
| :--- | :--- | :--- |
| Router LAN IP & Subnet | `10.0.0.1/24` (`10.0.0.100`..`10.0.0.249` DHCP) | `files/etc/config/network`, `files/etc/config/dhcp` |
| IPv6 ULA Prefix | `fd00::/48` (`ip6assign=60`) | `files/etc/config/network` |
| LAN Hostnames & Domains | `MAXNET.lan`, `MAXNET.local`, `smb.lan`, `disk.lan` | `files/etc/hosts`, `files/etc/avahi/services/http.service` |
| USB / ADB Virtual Subnet | `10.200.0.1`..`10.200.0.64` (ADB mux on `:15600`) | `files/etc/nftables.d/20-usb-virtual-dnat.nft` |
| Default Wi-Fi SSIDs | `MAXNET` (2.4 GHz `HE20`), `MAXNET-5G` (5 GHz `HE80`) | `files/usr/lib/maxnet/wifi_defaults.sh` |
| Wi-Fi Encryption | `none` (Open until configured) | `files/usr/lib/maxnet/wifi_defaults.sh` |
| Root Password | Empty / passwordless on clean factory flash | `files/etc/uci-defaults/99-maxnet-setup` |
| WebUI (`uhttpd`) | `http://10.0.0.1` (`:80`), `maxnet_wsd` on `:7682` | `files/etc/config/uhttpd`, `tools/maxnet_wsd/main.go` |
| SSH (`dropbear`) | `ssh root@10.0.0.1` (`:22`, bound to `lan`) | `files/etc/config/dropbear` |
| Web Terminal (`ttyd`) | `http://10.0.0.1:7681` (bound to `@lan`, `/bin/login -f root`) | `files/etc/config/ttyd` |
| Samba Share | `\\10.0.0.1\Pendrive` (guest disabled, `users=root`, off by default) | `files/etc/config/samba4` |

> [!CAUTION]
> **First-Boot Security Posture:** Clean factory installs boot with open Wi-Fi (`encryption=none`), an empty `root` password (`passwd -d root`), passwordless `ttyd` (`:7681` on `@lan`), and passwordless `dropbear` SSH (`:22` on `lan`). Complete the 5-step hardening checklist immediately on first boot:
>
> 1. **Set a root password:** `passwd root`
> 2. **Lock down `ttyd` or bind to localhost:** `uci set ttyd.@ttyd[0].enable='0' && uci commit ttyd && /etc/init.d/ttyd stop` (or set `command='/bin/login'`)
> 3. **Configure WPA2/WPA3 Wi-Fi security:**
>    ```bash
>    uci set wireless.default_radio0.encryption='sae-mixed' && uci set wireless.default_radio0.key='StrongPassphraseHere'
>    uci set wireless.default_radio1.encryption='sae-mixed' && uci set wireless.default_radio1.key='StrongPassphraseHere'
>    uci commit wireless && wifi reload
>    ```
> 4. **Verify firewall WAN input policy remains `REJECT`/`DROP`:** `uci show firewall | grep -E "zone\[1\]|input"`
> 5. **Add an SSH public key to `/etc/dropbear/authorized_keys` and disable password auth if desired:** `uci set dropbear.@dropbear[0].PasswordAuth='off' && uci commit dropbear && /etc/init.d/dropbear restart`

---

## Installation and Recovery

### Upgrading from OpenWrt / MAXNET
Download the matching `sysupgrade.bin` from [GitHub Releases](https://github.com/ohhmax/maxnet/releases/latest), verify its SHA-256 against `sha256sums`, copy it with legacy SCP (`-O`), validate with `sysupgrade -T`, and flash:

```bash
# Example: Qualcomm JIDU6911 (preserve config; add -n for a clean reset)
scp -O maxnet-jidu6911-sysupgrade.bin root@10.0.0.1:/tmp/fw.bin
ssh root@10.0.0.1 "sysupgrade -T /tmp/fw.bin && sysupgrade -v /tmp/fw.bin"
```

```bash
# Example: MediaTek JIDU6801 (preserve config; add -n for a clean reset)
scp -O maxnet-jidu6801-sysupgrade.bin root@10.0.0.1:/tmp/fw.bin
ssh root@10.0.0.1 "sysupgrade -T /tmp/fw.bin && sysupgrade -v /tmp/fw.bin"
```

### First-Time Migration from Stock Firmware & Recovery
1. **Back up OEM partitions first:** On Qualcomm back up `0:ART`, `MFG`, and `0:APPSBLENV`; on MediaTek back up `Factory`, `BL2`, `FIP`, `u-boot-env`, and `MFG`.
2. **Test via non-destructive RAM boot (`initramfs.itb`):** Load `maxnet-jidu6911-initramfs.itb` or `maxnet-jidu6801-initramfs.itb` over UART TFTP (`192.168.1.2` -> `0x46000000`). On MediaTek Telpa U-Boot, strip the OEM signature node in RAM before `bootm`:
   ```text
   tftpboot 0x46000000 initramfs.itb
   fdt addr $(fdtcontroladdr); fdt rm /signature; bootm 0x46000000
   ```
3. **Qualcomm factory flash:** Once verified in RAM, flash `maxnet-jidu6911-sysupgrade.bin` (`sysupgrade -n`), or use `maxnet-jidu6911-factory.ubi` for U-Boot `ubi write` recovery. Step-by-step UART instructions per board are in the [Flashing Guide](https://ohhmax.github.io/maxnet/#guide).

---

## Building from Source

### Local Firmware Build (`build_firmware.sh`)
Clones shallow upstream `openwrt/openwrt`, builds `frontend/`, applies overlay permissions, syncs DTS/patches, configures `.config` via `.github/scripts/write_config.py`, and compiles firmware:

```bash
# Qualcomm IPQ95xx (JIDU6111 / 6411 / 6611 / 6811 / 6911)
./build_firmware.sh qualcommbe

# MediaTek Filogic 830 (JIDU6101 / 6401 / 6801 / 6J01)
./build_firmware.sh mediatek
```

### Frontend WebUI Build
```bash
cd frontend
npm install
npm run build   # runs tsc -b && vite build -> files/www/dist/
```

Hot-syncing compiled frontend assets to a live router uses `./deploy-web.sh` (`ROUTER_PASS="..." ./deploy-web.sh 10.0.0.1`).

### CI/CD & OTA Pipeline
* **Universal CI ([.github/workflows/maxnet.yml](.github/workflows/maxnet.yml)):** Compiles frontend (`Node 20`), builds `qualcommbe` and `mediatek` targets on `ubuntu-22.04`, generates `manifest.json` + `sha256sums`, updates `updates/` and `seen.json` (`[skip ci]`), and publishes GitHub Releases (`v2.2.<run>-b<run>`). Docs/README/manifest edits are ignored via `paths-ignore`.
* **Model-Specific CI ([.github/workflows/build-model.yml](.github/workflows/build-model.yml)):** Manual `workflow_dispatch` build for single-model staging or stable releases.

---

## Tech Stack Summary

| Layer | Verified Components |
| :--- | :--- |
| Kernel & Base | OpenWrt master snapshot, Linux `6.18` (AArch64), custom kernel patches (`patches-6.18/`) |
| Networking & Offload | `firewall4` (`nftables`), `kmod-nft-offload`, `kmod-shortcut-fe`, `kmod-tcp-bbr`, `sch_cake`, `fq_codel`, `bridger` (MTK), `tailscale` |
| Wireless & Mesh | `wpad-mbedtls` (`802.11r/k/v`), `ath11k` + `QCN9074` (Qualcomm), `mt7915e` + WED + `mt7986-wo-firmware` (MediaTek) |
| USB & Mobile WAN | `dwc3-qcom` / `xhci-mtk`, `cdc_ncm`, `rndis_host`, `qmi_wwan`, `cdc_mbim`, `rmnet`, `uqmi`, `umbim`, `adb` |
| Telemetry & Services | `maxnet_wsd` (Go `1.22` `:7682` / ADB mux `:15600`), `uhttpd` (`:80`), `ttyd` (`:7681`), `avahi-daemon`, `dnsmasq`, `samba4-server`, `dropbear` |
| Frontend | Vite `8.x`, TypeScript `~7.0.2`, Tailwind CSS `3.4`, JS engine (`maxnet-engine.js`, `maxnet-bridge.js`), `fflate`, `js-sha256` |

---

<details>
<summary>Repository Structure</summary>

```text
maxnet/
|-- .github/
|   |-- scripts/          # Device profile injectors, write_config.py, manifest & OTA updaters
|   `-- workflows/        # maxnet.yml, build-model.yml, gitlab-mirror.yml
|-- docs/
|   |-- audit_reports/    # Live hardware, kernel, security, and WebUI audit reports
|   |-- assets/           # Web portal CSS, JS (app.js), banner & OG images
|   |-- images/           # SVG dark/light logos + WebUI desktop/mobile screenshots
|   `-- index.html        # GitHub Pages portal (Overview, Firmware, Guide)
|-- files/                # OpenWrt rootfs overlay (UCI defaults, CGI, daemons, nftables, sysctl)
|-- frontend/             # WebUI TypeScript/Vite/Tailwind source -> files/www/dist/
|-- scripts/              # Portal helper scripts
|-- target/linux/
|   |-- mediatek/         # MT7986A JIDU DTS files and 6.18 kernel patches
|   `-- qualcommbe/       # IPQ95xx JIDU DTS files, config-6.18, and 6.18 kernel patches
|-- tools/maxnet_wsd/     # Go 1.22 telemetry, Mesh, mDNS/LAN discovery, topology & ADB mux daemon
|-- updates/              # Per-model OTA JSON manifests (11 models)
|-- build_firmware.sh     # Local OpenWrt multi-architecture firmware builder
|-- deploy-web.sh         # Frontend build + SCP hot-sync script
`-- seen.json             # Latest CI build metadata
```

</details>

<details>
<summary>Troubleshooting</summary>

* **WebUI unreachable at `http://10.0.0.1`:** Confirm client IP is in `10.0.0.0/24`, check `ps w | grep uhttpd`, and inspect `logread -e maxnet`.
* **SSH connection refused:** Dropbear binds strictly to `lan` (`option Interface 'lan'`). Connect over Ethernet LAN ports (`lan1`..`lan4`) or `MAXNET` / `MAXNET-5G` Wi-Fi, never the `wan` port.
* **USB tether or ADB device not appearing on `10.200.0.x`:** Check `dmesg | grep -iE 'usb|cdc_ncm|rndis|qmi'`, verify `pgrep -a maxnet_wsd`, confirm USB debugging authorization on the handset, and inspect `nft list chain inet fw4 dstnat_usb_virtual`.
* **Boot recovery:** Interrupt U-Boot over serial UART (`115200 8N1`), TFTP-boot `maxnet-jidu6911-initramfs.itb` or `maxnet-jidu6801-initramfs.itb` into `0x46000000`, and re-flash `sysupgrade.bin`.

</details>

---

## Documentation and License

* **Web Portal & Full Screenshot Gallery:** [ohhmax.github.io/maxnet](https://ohhmax.github.io/maxnet/) | [docs/index.html](docs/index.html)
* **System Health & Security Audit:** [2026-11-17 System Audit Report](docs/audit_reports/2026-11-17_system_audit.md)
* **Contributing:** Before opening a PR, test DTS/kernel changes via non-destructive RAM boot, include `dmesg` / UART verification logs, and rebuild `frontend/` (`npm run build`) if UI assets change.
* **License:** Released under the [MIT License](LICENSE). Copyright (c) 2026 **Mahendra Mali (Max)** ([ohhmax](https://github.com/ohhmax)).
