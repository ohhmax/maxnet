<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maxnet-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/maxnet-logo-light.svg">
  <img src="docs/images/maxnet-logo-dark.svg" alt="MaxNet" width="380">
</picture>

### Community firmware for Jio AirFiber IDU routers

**An OpenWrt-based firmware (Linux 6.18) with a zero-framework ES module WebUI, Go WebSocket/HTTPS daemon (`maxnet_wsd`), kernel/driver tuning, USB multi-WAN, 464XLAT, ADB integration, and mesh/repeater recovery.**

<p>
  <a href="https://ohhmax.github.io/maxnet"><img src="https://img.shields.io/badge/Website-MaxNet%20Portal-0F766E?style=for-the-badge&logo=googlechrome&logoColor=white" alt="MaxNet Portal"></a>
  <a href="https://github.com/ohhmax/maxnet"><img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub Repository"></a>
</p>

<p>
  <img src="https://img.shields.io/badge/STABLE-v2.2.70-059669?style=flat-square&labelColor=0F172A" alt="Stable v2.2.70">
  <img src="https://img.shields.io/badge/BETA-v3.7.72--b78-EA580C?style=flat-square&labelColor=0F172A" alt="Beta v3.7.72-b78">
  <img src="https://img.shields.io/badge/KERNEL-Linux%206.18-0284C7?style=flat-square&labelColor=0F172A" alt="Linux kernel 6.18">
  <img src="https://img.shields.io/badge/PLATFORMS-IPQ95xx%20%7C%20MT7986A-475569?style=flat-square&labelColor=0F172A" alt="Supported platforms">
  <img src="https://img.shields.io/badge/MODELS-13%20Profiles-7C3AED?style=flat-square&labelColor=0F172A" alt="13 Device Profiles">
  <img src="https://img.shields.io/badge/LICENSE-MIT%20%2B%20GPL--2.0%20%2B%20upstream-334155?style=flat-square&labelColor=0F172A" alt="Licensing">
</p>

</div>

---

> [!CAUTION]
> **Read before flashing:** Installing custom firmware can permanently damage your router, erase its configuration, or void its warranty. Always identify your exact hardware model (`JIDUxxxx`), back up vendor partitions, and RAM-boot the matching `initramfs.itb` before permanent flashing.

> [!IMPORTANT]
> **Release track status**
> - **Current public stable:** `v2.2.70-b70` (`tested: true, push_update: true`)
> - **Latest tester build:** `v3.7.72-b78` (`beta: true, tested: false, push_update: false`, 64 `usign`-signed assets)
> - **Already on MaxNet?** Update via **WebUI → System & Hardware → Update**.
> - **Coming from vendor firmware?** Follow the model-specific guide on the [MaxNet Portal](https://ohhmax.github.io/maxnet).

## Navigation

- [Overview](#-overview)
- [MaxNet vs Stock vs Vanilla OpenWrt](#-maxnet-vs-stock-jio-vs-vanilla-openwrt)
- [Performance & Benchmarks](#-performance--benchmarks)
- [Kernel & Silicon Architecture](#-kernel--silicon-architecture)
- [What's New (`v2.2.70 → v3.7.72-b78`)](#-whats-new-v2270--v3772-b78)
- [WebUI Preview (Dark & Light)](#-webui-preview-dark--light)
- [Complete Settings & Deep Menu Guide](#-complete-settings--deep-menu-guide)
- [Device Compatibility](#-device-compatibility)
- [Installation Guide](#-installation-guide)
- [Upgrade, Beta & Rollback Guide](#-upgrade-beta--rollback-guide)
- [First-Time Setup](#-first-time-setup)
- [Security Checklist](#-security-checklist)
- [API, WebSocket & CGI Reference](#-api-websocket--cgi-reference)
- [Known Limitations](#-known-limitations)
- [Build from Source](#-build-from-source)
- [Contributing](#-contributing)
- [Licenses](#-licenses)
- [Disclaimer](#-disclaimer)

---

## 🌐 Overview

**MaxNet** is an **unofficial, community-developed firmware based on [OpenWrt](https://github.com/openwrt/openwrt) (Linux 6.18 AArch64)** for Jio AirFiber IDU routers on **Qualcomm IPQ95xx** (`IPQ9574`/`IPQ9554`) and **MediaTek Filogic 830 (`MT7986A`)** hardware.

It replaces the locked vendor firmware with a **zero-framework ES module WebUI** (25 vertical feature modules, 11 CSS modules, 49 HTML templates, Vite 8 + TypeScript), a **Go WebSocket/HTTPS daemon (`maxnet_wsd`, 82 HTTP/WS handlers)**, **37 CGI endpoints**, **39 platform/kernel/`ath11k` patches**, multi-USB tethering + 464XLAT, ADB LAN multiplexing, Mesh/Repeater recovery, and `usign`-signed OTA updates.

| Layer | Implementation |
| :--- | :--- |
| **OS Base** | OpenWrt Master |
| **Kernel** | Linux 6.18 (AArch64) with `22` QCOM + `14` MTK + `3` `ath11k` patches |
| **Web Frontend** | Zero-framework ES module SPA (`frontend/`), Vite 8 + TypeScript (adaptive dark/light, no Preact/Tailwind) |
| **Backend Daemon** | Go `maxnet_wsd` (`82` HTTP/WS handlers, dual-stack HTTPS/WSS, PTY `/ws/terminal`) |
| **CGI API Layer** | `37` endpoints under `files/www/cgi-bin/` (incl. compact 8-field pre-auth `/cgi-bin/health`) |
| **OTA & Signing** | Per-model `updates/<model>.json`, CI `usign` `.sig` signing, `maxnet_ota_guard` auto-restore |
| **Models** | `13` configured profiles (`6` Qualcomm + `7` MediaTek; `10` canonical hardware image sets) |

---

## ⚔️ MaxNet vs Stock Jio vs Vanilla OpenWrt

| Dimension | Stock Jio AirFiber FW | Vanilla OpenWrt (6.18) | MaxNet (`v3.7.72-b78`) |
| :--- | :--- | :--- | :--- |
| **Root / SSH / Shell** | Locked vendor UI (no root shell) | Full root SSH + `uci` | Full root SSH (LAN-only default) + authenticated PTY WS (`/ws/terminal`) |
| **Hardware Support** | Proprietary Linux 5.4.225 (QCOM) / Telpa U-Boot | Upstream `JIDU6101` (+ partial base); missing IPQ9574 PCIe RX eq, `aggr_noc`, `Q6V5_WCSS` | `13` profiles (6 QCOM + 7 MTK), IPQ9574 PCIe `0010-0012`, `Q6V5_WCSS` `0040-0042`, `ath11k` `960-962`, MTK `factory.ubi` + `.flags=bootcmd:so` |
| **Wi-Fi Stack** | Closed vendor driver | `wpad-basic`, stock `ath11k` rings (`page_frag` pinning + CE RMW race) | `wpad-mbedtls` (802.11r/k/v), `ath11k` low-RAM rings + `kmalloc` RX + CE spinlock (`960-962`), `mt7915e` WED + `implicit_txbf`/`napi_threaded`, `HE80` zero-wait / `HE160` opt-in |
| **Flow Offload** | Vendor NSS/PPE | Off by default / manual | MTK: HW PPE + WED (`0080` fast-bind `30→10 pkt/s`, `0081` 2K RX ring); QCOM: SW `nf_flow_table` + EDMA `0900-0902` (`25µs` TX timer, 5-tuple hash, 1K rings); `fw4_usb_flow_guard.sh` preserves cellular TTL/MSS |
| **TCP / Bufferbloat / SQM** | Vendor defaults | `cubic`, `fq_codel` 5ms/10240 pkts, BQL uncapped, no CAKE | `bbr`, `fq_codel` 2.5ms/ECN/2048 pkts, BQL `128 KB`, `cake` + `sqm-scripts` + DSCP gaming table (`maxnet_gaming`) |
| **USB Tethering & 464XLAT** | Basic / none | Manual packages, stock LPM/RNDIS/NCM | `RNDIS`/`CDC-NCM`/`CDC-Ether`/`QMI`/`MBIM`/`RMNET`, `0050-0054` agg/no-LPM/DWC3 AXI, `kmod-nat46`/`464xlat`, `multilinkd.sh` (up to 6 USB + WAN + WWAN), `TTL/HopLimit=65`, MSS `1340`/`1220` |
| **Android ADB Integration** | None | Manual `adb` | Virtual IP DNAT (`10.200.0.1–64` → `:15600`), `maxnet_wsd` proxy, `phone_telemetry_poller.sh`, MTK `GPIO_10` USB VBUS control |
| **Memory (512 MB RAM)** | Vendor bloat | No ZRAM by default; `watermark_boost=15000`, `max_rshare=32MB` | `256 MB` `zstd` ZRAM, `watermark_boost=0`, `max_rshare=8MB`, `tcp_*mem` `4 MB` cap, `conntrack=32768`, shrunk EDMA/`ath11k` rings |
| **WebUI & Analytics** | Basic Jio web page | LuCI (`uhttpd` + `rpcd`) | ES module SPA + Go `maxnet_wsd` (`82` handlers) + `37` CGIs, live Topology, Unified Speed Test, Observatory 3D globe, Adblock, Traffic Rules, RAM-only Activity Log |
| **OTA & Rollback** | Silent vendor push | Manual `sysupgrade` | `usign`-signed releases (`updates/<model>.json`), HTTPS/SHA-256/`sysupgrade -T`, anti-rollback, prebackup + `maxnet_ota_guard` auto-restore |
| **VPN / Storage / Mesh** | Locked | Manual install | Tailscale + Funnel, Cloudflare Tunnel, V2Ray, Samba 4 + DuFS `0.47.0`, Router/Mesh/AP/Bridge/Repeater/WISP with `relayd` + `wwan6` NDP recovery |

---

## 📊 Performance & Benchmarks

All numbers below come strictly from real logged tests in this repository and development sessions (no synthetic claims).

### Honest 15-Run Soak: `JIDU6101` — MaxNet vs OpenWrt `25.12.6`

<p align="center">
  <img src="docs/images/maxnet_vs_openwrt_6101_soak.jpg" alt="Side-by-Side 15-Run Soak Comparison (JIDU6101): MaxNet OS vs OpenWrt 25.12.6" width="680">
</p>

| Metric | `JIDU6101` MaxNet | `JIDU6101` OpenWrt `25.12.6` | Winner |
| :--- | :--- | :--- | :--- |
| **DNS (Cached)** | `2.83 ms` avg / `2.40 ms` med | `3.16 ms` avg / `3.00 ms` med | **MaxNet** (~0.6 ms faster) |
| **`iperf3` 1-Stream (DL / UL)** | **`825.9` / `901.3 Mbps`** | `772.4` / `819.9 Mbps` | **MaxNet** (`+53 / +81 Mbps`) |
| **`iperf3` 4-Stream (DL / UL)** | `824.2` / **`921.7 Mbps`** | **`860.7`** / `870.4 Mbps` | Split (OWrt DL, MaxNet UL) |
| **60s Sustained Soak (4P)** | **`799 DL / 929 UL Mbps`** | `445 DL / 642 UL Mbps` | **MaxNet** (held steady) |
| **CAKE SQM `pk_delay`** | **`35–81 µs`** (1 spike `335 µs`) | `39–233 µs` (`75–134 µs` typ.) | **MaxNet** (tighter queue delay) |
| **Gateway Ping / Jitter (med)** | `2.47 ms` / `0.54 ms` | `2.41 ms` / `0.45 ms` | OpenWrt |
| **WAN Ping / Jitter (`1.1.1.1`)** | `17.86 ms` / `0.70 ms` | `17.65 ms` / `0.49 ms` | OpenWrt |
| **ISP DL / UL (`networkQuality`)** | `150.24` / `146.18 Mbps` | `173.26` / `160.68 Mbps` | OpenWrt |
| **CPU Temp / Free RAM (avg)** | `58.17°C` / `260.5 MB` | `51.76°C` / `267.5 MB` | OpenWrt |

> *Note:* That earlier `JIDU6101` soak showed MaxNet winning sustained throughput, single-stream `iperf3`, cached DNS, and CAKE `pk_delay`, while highlighting cold DNS and average temperature gaps. Subsequent `v3.7.72` builds updated `dnsmasq` caching (`cachesize=8192`, `use_stale_cache=3600`, removed `allservers=1` DNS64 race), shrunk EDMA/`ath11k` rings, and switched `packet_steering=0` with explicit IRQ pinning.

### Verified Live Measurements (`JIDU6911` `10.0.0.1` Test Bench)

| Test | Measured Result | Context |
| :--- | :--- | :--- |
| **Router ↔ Phone Ceiling** | `~917 Mbps` DL / `498.86 Mbps` UL | Multi-stream LAN test |
| **Laptop ↔ Router (`1000baseT/Full`)** | `939–942 Mbps` | Wired Ethernet ceiling |
| **Laptop ↔ Phone via Router** | `891.44 Mbps` (1P) / `887.43 Mbps` (4P) DL, `452.65 Mbps` (4P) UL | Routed path |
| **USB `cdc_ncm` Netdev Link** | `3750 Mbps` | Reported real netdev link speed (`usb0`) |
| **5 GHz `IN` `HE80` Ch 149 (`Mi A3`)** | `433 Mbps`, `0%` loss, `8.2 ms` avg (`-33 → -26 dBm` at `24 → 30 dBm`) | Zero-wait non-DFS |
| **5 GHz `IN` `HE160` Ch 100 (`Mi A3`)** | `433 Mbps`, `0%` loss, `36.9 ms` avg (60s DFS CAC) | 1x1 client link cap |
| **Cloudflare Speed Test (`Router`)** | `FAST_DL 200.67 Mbps`, `DEEP_DL 292.25 Mbps`, `FAST_UL 18.96 Mbps`, `DEEP_UL 21.29 Mbps` | Cellular Jio 5G `usb0` |
| **Cloudflare Speed Test (`This Device`)** | `↓263.3 ↑38.4 Mbps`, `MOS 4.36`, `72.2 ms`, bloat `B` (`+51 ms`), score `83` | Live browser run |
| **`v3.7.72-b78 → v2.2.70-b70` Downgrade** | `~83s` back online (both `JIDU6911` + `JIDU6801` repeaters) | `sysupgrade` keeping config |
| **Build & Test Suite** | `go test ./...` `0.804s`, Vite build `2.24s` (`3.03 MB` / `698.7 kB` gzip) | CI + local verified |

---

## 🧠 Kernel & Silicon Architecture

### Qualcomm `IPQ95xx` (`target/linux/qualcommbe/patches-6.18/` — 22 patches + `ath11k` 3 patches)
- **PCIe / `QCN9074` Gen3 (`0010–0012`):** `GEN3_RELATED_OFF_GEN3_ZRXDC_NONCOMPL`, 100ms PERST# settle, full RC+PHY BCR reset retry (`Gen3→Gen2→Gen1`), fixed `ipq9574_pcie_rx_tbl[]` offsets (`0x110/0x114` matching stock Jio 5.4.225), `aggr_noc` `0x200`, `PARF_SLV_ADDR_SPACE_SIZE_V2 = 0x08000000`, `PARF_AXI_MSTR_WR_ADDR_HALT_V2 = 0x1e`.
- **WCSS 2.4 GHz Bring-Up (`0040–0042`):** IPQ9574 WCSS Q6 clocks & `q6v5-wcss` remoteproc support (`CONFIG_QCOM_Q6V5_WCSS=y` enforced by `build_firmware.sh` & CI), raised `SSCAON_STATUS` poll timeout.
- **EDMA / PPE Ethernet (`0900–0902`):** Fixes ignored mitigation timer params, lowers TX timer `250µs → 25µs`, RX NAPI work `128 → 256`, 5-tuple `netdev_pick_tx()`/`skb_get_hash()` TX queue selection, fixes `txcmpl_ring->id` wake index, halves RX/TX rings `2048 → 1024` (~12–15 MiB RAM saved).
- **`ath11k` Backports (`package/kernel/mac80211/patches/ath11k/960–962`):** Low-RAM DP rings (`TX_COMP 32768→8192`, `REO_DST 2048→1024`), `alloc_skb(..., GFP_ATOMIC)` RX/CE allocations (stops 32 KiB `page_frag` pinning), and `ce_irq_lock` spinlock fixing CE3 WMI IRQ loss / `rtnl_lock` deadlock on AHB.
- **Pstore / Ramoops:** `reserved-memory` `ramoops@4df00000` (64 KiB) with deflate console/pmsg crash persistence.

### MediaTek `MT7986A` Filogic 830 (`target/linux/mediatek/patches-6.18/` — 14 patches)
- **Hardware PPE & RX Ring (`0080–0081`):** `MTK_PPE_BIND_RATE_BIND` `30 → 10 pkt/s`, delta aging tuned (`UDP 12→20`, `TCP 7→15`), PDMA RX ring doubled `1K → 2K`.
- **Wi-Fi Offload:** `mt7915e` `wed_enable=Y`, `implicit_txbf=1`, `napi_threaded=1`, `vow_atf=0`.
- **USB VBUS Control:** `usb_vbus_pins` (`GPIO_10`, pull-down, `output-low`) + `usbcore.autosuspend=-1` in `mt7986a-jiorouter-common.dtsi` (pending full physical cold-reboot validation on `b78`).

### Shared USB, Network & Memory Tuning
- **USB Tethering (`0050–0054`):** `rndis_host` RX `62 KiB` & TX agg (runtime clamped `16 pkts / 15360 B / 15 µs`, ACK bypass `≤128B`), `usbnet` SS queue floors (`rx≥16 / tx≥32`) & compact SKB copy, U1/U2 LPM disable strictly for `COMM`/`WIRELESS`/`MISC 02/01`, `dwc3-qcom` INCR16 + `PIPETRANSLIMIT=0xf` + `1µs` IMOD, `cdc_ncm` `32 KiB` NTB + `125µs` timer.
- **Effective Boot `sysctl.conf`:** `min_free_kbytes=8192`, `swappiness=40`, `watermark_boost_factor=0`, `watermark_scale_factor=20`, `extfrag_threshold=100`, `compaction_proactiveness=0`, `netdev_max_backlog=4096`, `netdev_budget=300`, `tcp_congestion_control=bbr`, `default_qdisc=fq_codel` (`2.5ms`, ECN, `limit 2048`, BQL `128 KB`), `tcp_rmem/wmem` max `4 MB`, `nf_conntrack_max=32768`, `fib_multipath_hash_policy=0` (L3), `nf_flowtable_tcp_timeout=300`, `nf_flowtable_udp_timeout=60`.
- **Cellular Flow Guard (`fw4_usb_flow_guard.sh`):** Excludes `usb*`, `ncm*`, `rndis*`, `wwan*`, `464-*`, and live STA interfaces from `@ft` so `10-carrier-ttl-mss.nft` (`TTL/HopLimit=65`, MSS `1340`/`1220`) stays enforced.
- **IRQ Pinning & OOM Guard (`maxnet-tune`, `rc.local`):** QCOM spreads `rxdesc/txcmpl` (`1 2 4 8`), `DP_EXT_IRQ` (`2 4 8`), pins `xhci` to CPU3; MTK isolates `mt7915e` on CPU3, eth/WED on CPU1/2, `xhci` on CPU0. OOM protection keeps core daemons safe (`-500` core, `-200` dnsmasq/dropbear/relayd, `-100` uhttpd/`maxnet_wsd`).

---

## 🆕 What's New (`v2.2.70 → v3.7.72-b78`)

Between `f1a36dc` (`v2.2.70` era) and `e67071f` (`v3.7.72-b78`): **29 commits, 446 files changed (`+174,023 / -81,768`)**.

<details open>
<summary><b><code>v3.7.72-b78</code> (2026-12-30, Beta / Tester Build — 64 signed assets)</b></summary>

- **CLAT / 464XLAT Live Speed Fix:** `detectActiveUplinkIface()` & `/proc/net/route` helpers require `0.0.0.0/0` mask and skip `/32` CLAT stub routes (`464-wan_usb6_4`), restoring live WebSocket uplink speed.
- **Topology Upgrades:** Auto `Kbps`/`Mbps`/`Gbps` & `KB/s`/`MB/s`/`GB/s` unit toggle (`÷8`), load-dynamic wire thickness (`1.35–4.2px`) & flow duration (`4.60–0.58s`), zoom/pan preservation, USB WAN card speed visibility, live `Connected | Ping` color updates, `_topoGeoSig` ping tracking, no fake first-sample client rates.
- **Activity Log (Security & Controls):** RAM-only ring buffer (`64 KB` / `300` events, `0 B` flash writes), secret query redaction, **default OFF**, enable confirm popup, 3-dot track toggle, `20`-row scroll pagination, search-first Back navigation, formula-safe CSV export.
- **Unified Speed Test (Network Diagnostics):** Merged Online (real-internet) & Offline (router/LAN), Router vs This Device, Fast vs Deep, Cloudflare allowlisted `25M`/`50M` sizes + `proof.ovh.net` fallback, timeout-safe `rc=28` byte counting, live XHR upload progress.
- **About Page & Original Animated Logo:** Dedicated `About` panel (`MAXNET` group header, `MAXNET ROUTER OS`, neutral muted version/meta labels), authentic monochrome Router-M SVG with traveling `fiber-flow` pulse (`stroke-dashoffset: 304 → 0`).
- **Pre-auth `/cgi-bin/health` & 403/404 Pages:** Compact exact 8-field JSON with `JIDU`/`JCOW`/`JCR` model extraction; simplified dark/light accent-matched `403`/`404` pages blocking `/cgi-bin/` directory listing; stale `.gz` mtime guard in `web_proxy.go`.
- **Fallback Drift & MTK VBUS DTS:** Updated `v3.7.71` fallback strings to `v3.7.72`; added MTK `GPIO_10` `usb_vbus_pins` + `usbcore.autosuspend=-1` (`mt7986a-jiorouter-common.dtsi`).

</details>

<details>
<summary><b><code>v3.7.72-b77</code> (2026-12-28) &amp; <code>v3.7.71-b74</code> (2026-12-27)</b></summary>

- **Packages & Kernel:** Added `kmod-nat46` + `464xlat`, `usign`, `CONFIG_QCOM_Q6V5_WCSS=y` (2.4 GHz), `pstore/ramoops`, `ath11k` `960–962`, QCOM PCIe `0010–0012`, EDMA `0900–0902`, `jidu6711` & `jidu6201` (now `13` models).
- **Networking & Stability:** `35-usb-ipv6` DNS64 flap fix (`404s` UP, `0` flaps), `31-lan-subnet-guard` + live `network.lan.ipaddr` preservation (no `10.0.0.1` clobber on mode flip), repeater auto-mirror & atomic rollback, `IN` 25-ch `HE160`/`VHT160` + DFS/NOP guards, `36-stubby-wan`, `38-tailscale-wan`, `38-maxnet-gaming`, `maxnet_hotspot_failover`.
- **Security & OTA:** Rotated `usign` release key (`c96e12cc5657678b → f1524a45cec5d0d9`) with `/rom/etc/maxnet_release.pub` priority + manual Force Continue override, `checkpass.c` PIE/RELRO/constant-time compare, `HttpOnly; SameSite=Strict` (+`Secure`) cookies, CSRF & `:7682` gating, HSTS/CSP & spoofed-header stripping, `check_headers.py`.
- **Frontend Overhaul:** Migrated away from Preact/Tailwind to zero-framework ES modules (`25` feature + `11` CSS + `49` templates) + `npm run verify`; added Adblock, Traffic Rules (Daypart), Widget Library, Observatory 3D globe, Live Traffic, Perf Monitor, Light-mode widget contrast fix.
- **CI/CD:** `330m` timeout, `openwrt-dl` + `ccache` caching, `release-from-build.yml`, `TESTER BUILD ONLY` release banner.

</details>

<details>
<summary><b><code>v2.2.70-b70</code> (2026-12-17 — Current Public Stable)</b></summary>

- Universal Package & Service Manager, dual-channel OTA guard (`stable` vs opt-in `beta`), WAN/LAN port remapping, initial repeater/security hardening, SHA-256 verified OTA (`updates/<model>.json`), and MediaTek `JIDU6801`/`6401`/`6101`/`6j01` support.

</details>

---

## 🖥️ WebUI Preview (Dark & Light)

Rendered from the exact `v3.7.72-b78` production bundle with sanitized sample telemetry (`1280×760` desktop, adaptive Dark & Light themes).

<details open>
<summary><b>Core Dashboards (Topology, Settings Hub, About, Speed Test, Activity Log)</b></summary>

<table>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/desktop_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/desktop_light.png">
        <img src="docs/images/desktop_dark.png" alt="Interactive network topology">
      </picture>
      <br><b>Interactive Topology</b> (Mbps / MB/s, live links)
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/settings_hub_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/settings_hub_light.png">
        <img src="docs/images/settings_hub_dark.png" alt="Settings hub">
      </picture>
      <br><b>Settings Hub</b> (Instant search, 10 groups)
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/speed_test_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/speed_test_light.png">
        <img src="docs/images/speed_test_dark.png" alt="Unified speed test">
      </picture>
      <br><b>Unified Speed Test</b> (Online / Offline, Fast / Deep)
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/activity_log_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/activity_log_light.png">
        <img src="docs/images/activity_log_dark.png" alt="Activity log">
      </picture>
      <br><b>Activity Log</b> (RAM-only, default OFF, CSV export)
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/about_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/about_light.png">
        <img src="docs/images/about_dark.png" alt="About MaxNet">
      </picture>
      <br><b>About</b> (Animated Router-M logo, system metadata)
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/firmware_upgrade_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/firmware_upgrade_light.png">
        <img src="docs/images/firmware_upgrade_dark.png" alt="Firmware updates">
      </picture>
      <br><b>Update</b> (`usign` `.sig` optional / Force Continue)
    </td>
  </tr>
</table>
</details>

<details>
<summary><b>More Panels (Gaming &amp; QoS, Ad Blocker, Traffic Rules, USB WAN, ADB, Wi-Fi, Tailscale, Storage, Terminal)</b></summary>

<table>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/gaming_qos_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/gaming_qos_light.png">
        <img src="docs/images/gaming_qos_dark.png" alt="Gaming and QoS">
      </picture>
      <br><b>Gaming &amp; Streaming QoS</b> (CAKE, `fq_codel`, DSCP)
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/adblock_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/adblock_light.png">
        <img src="docs/images/adblock_dark.png" alt="Ad Blocker">
      </picture>
      <br><b>Ad Blocker</b> (Categories &amp; custom domain blocklist)
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/daypart_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/daypart_light.png">
        <img src="docs/images/daypart_dark.png" alt="Traffic Rules">
      </picture>
      <br><b>Traffic Rules</b> (Speed caps, quotas, schedules)
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/usb_wan_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/usb_wan_light.png">
        <img src="docs/images/usb_wan_dark.png" alt="USB multi-WAN">
      </picture>
      <br><b>USB Tethering / Multi-WAN</b>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/adb_device_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/adb_device_light.png">
        <img src="docs/images/adb_device_dark.png" alt="ADB device console">
      </picture>
      <br><b>ADB Devices</b>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/wifi_settings_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/wifi_settings_light.png">
        <img src="docs/images/wifi_settings_dark.png" alt="Wi-Fi settings">
      </picture>
      <br><b>Wi-Fi Settings</b>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/tailscale_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/tailscale_light.png">
        <img src="docs/images/tailscale_dark.png" alt="Tailscale and Funnel">
      </picture>
      <br><b>Tailscale &amp; Funnel</b>
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/smb_storage_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/smb_storage_light.png">
        <img src="docs/images/smb_storage_dark.png" alt="USB Storage">
      </picture>
      <br><b>Storage Manager</b> (DuFS + Samba 4)
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/terminal_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/terminal_light.png">
        <img src="docs/images/terminal_dark.png" alt="Root Terminal">
      </picture>
      <br><b>Root Web Terminal</b> (`/ws/terminal`)
    </td>
    <td width="50%" align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/hardware_gestures_dark.png">
        <source media="(prefers-color-scheme: light)" srcset="docs/images/hardware_gestures_light.png">
        <img src="docs/images/hardware_gestures_dark.png" alt="Device and Hardware">
      </picture>
      <br><b>Device &amp; Hardware</b> (LEDs, Buttons, USB VBUS)
    </td>
  </tr>
</table>
</details>

---

## 📖 Complete Settings & Deep Menu Guide

Every menu in **Settings** (`≡` button or desktop drawer) is documented below by exact group, panel path, key options, and recommended usage.

### 1. Home Screen
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Home Screen** (`acc-home-view`) | Default mode (`Topology` vs `Custom Widgets`); **Topology Settings** (`acc-topo-layers`): Layers & Visibility (`WAN`, `Map`, `Wi-Fi Clients`, `2.4G/5G Band Split`, `Node Telemetry`, `Services Rail`, `Firewall`, `AdBlock`, `Connected/Offline`), **Speed Unit** (`Mbps` bits vs `MB/s` bytes `÷8`), **Quality / Flow Speed / Animation / Conduit Glow**, Canvas & Style, Share & Backup; **Widget Library** (`acc-widget-library`) | Keep `Topology` for live visual routing & link diagnostics; switch `Speed Unit` to `MB/s` if you prefer download-manager units. Enable `Lite` or `Eco` quality on older phones. |

### 2. Network & Internet
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Operation Mode** (`acc-operation-mode`) | **Main Router**, **Mesh Node**, **Access Point**, **Wi-Fi Repeater**, **Bridge**, **WISP Router**; Connected Source Wi-Fi scanner; **Saved Hotspots** (`0/10` failover list) | Use `Main Router` on the gateway with internet. Use `Wi-Fi Repeater` to extend another router wirelessly (auto-mirrors main Wi-Fi SSID/password with rollback protection). Add backup hotspots in `Saved Hotspots`. |
| **Mesh Nodes** (`acc-mesh-network`) | `Sync All`, Node Status (CPU/RAM/Temp/Clients/Firmware/Backhaul/Roaming), Wi-Fi & SSID Sync (2.4G/5G enable, SSID, security, password, channel, width, hide), Node Identity & IP, Node Actions | Pair secondary MaxNet routers from the main gateway. Use `Sync All` after changing Wi-Fi name/password so repeaters & mesh nodes stay aligned automatically. |
| **LAN & WAN** (`acc-network`) | **WAN IPv4** (`DHCP`, `Static`, `PPPoE`), **LAN Addressing** (Router IP, Subnet, Gateway), **DHCP Server** (Auto IP, range, **Static Reservations** `acc-static-leases`, history retention), **IPv6 Control** (WAN/LAN SLAAC/DHCPv6/ULA), **Identity & MAC**, **Ports & Packet Size** (WAN-as-LAN 5th port, MTU), **DNS Settings** → **Encrypted DNS** (`acc-encrypted-dns`: Off, **DoH** `https-dns-proxy`, **DoT** `stubby`, Cloudflare/Quad9/Google/AdGuard/NextDNS/Custom, Force Clients, Fallback), **Speed & Acceleration** | Customize LAN subnet safely (e.g. `192.168.101.1/24`); MaxNet preserves your live `network.lan.ipaddr` across WAN flips. For privacy, enable DoT/DoH with `Fallback` on so ISP blips never kill DNS. |
| **USB Tethering** (`acc-usb-wan`) | Available Tethering Devices, **Protocol Mode** (`Auto`, `CDC-NCM`, `RNDIS`, `CDC-ECM`), DNS Servers, **Multi-WAN Strategy** (`Active Failover`, `Balanced Split IPs`, `Broadcast Duplication`), WAN Priority Order, Manual Device WAN Assignment, Health Check Ping Hosts/Interval/Timers, Auto-Reconnect, Watchdog, **Topbar 3-dot → USB Power (VBUS)** toggle | Plug Android phone/modem into USB, enable tethering. Keep `Protocol = Auto` (picks fastest `CDC-NCM`/`RNDIS`). Use **USB Power (VBUS)** toggle on `JIDU6801` to power-cycle stuck phones remotely. |
| **PPPoE Broadband** (`acc-pppoe`) | **Client (ISP Dialer)**: ISP port, username/password, Service/AC, MAC clone, MTU; **Server (Access Concentrator)**: status, listen ports, IP pool, **Subscriber Accounts & CHAP Secrets** (`acc-pppoe-users`) | Choose `Client` for fiber/ONT broadband logins. Use `Server` only when creating an ISP-style local PPPoE lab/subscriber network. |
| **Gaming & Streaming** (`acc-gaming`) | **Active Profile** (`Balanced`, `Online Gaming`, `Live Streaming`, `Video Streaming`, `Voice & Video Calls`), **Gaming & Streaming Mode**, **Bufferbloat Guard (`fq_codel`)**, **CAKE Bandwidth Shaper**, **Real-Time DSCP Priority** (`EF`/`CS5`/`AF41`), **UDP Session Keep-Alive**, **BBR**, **TCP FastOpen**, **ECN**, **Multi-Core RPS Steering** | Turn on `Online Gaming` or `Calls` for lowest jitter. Enable `CAKE Bandwidth Shaper` and set upload cap slightly (~85–90%) below real ISP speed to fix lag spikes during uploads. |

### 3. Wireless & Devices
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Wi-Fi** (`acc-wifi`) | **WiFi Universe** (radar visualization), Master Control, **2.4 GHz** & **5 GHz** radios (SSID, WPA2/WPA3, channel, `HE20`/`HE40`/`HE80`/`HE160`/`VHT160`, TX power, DFS/NOP status, hide SSID), Guest / Multi-SSID, Connected Stations (kick/block/RSSI) | Keep 5 GHz on `HE80` auto (zero-wait non-DFS) for fastest reconnect. Only pick `HE160`/DFS channels after accepting the regulatory notice (expect 60s CAC wait). |
| **Device Manager** (`acc-lan-clients`) | Live & offline DHCP/ARP clients, IP/MAC/port/band, live RX/TX, hostname rename, block/unblock, static IP lease shortcut, **Traffic Rules profile assignment** | Best place to see every device on LAN/Wi-Fi, block unknown devices, assign fixed IPs, or attach a speed/quota/schedule rule from `Traffic Rules`. |
| **ADB Devices** (`acc-adb-device`) | Authorization status, Device Overview (battery, temp, carrier, 5G/LTE band, RSRP/SINR), USB & ADB link + virtual LAN IP (`10.200.0.1–64:15600`), **Data & Manager** (Messages/OTP, Calls, Contacts, Apps, Files), Network & Radio toggles (USB Tethering, Airplane Mode IP renew), Hardware (Flashlight, Screen, Volume), Wireless ADB, Screenshot, Reboot Handset | Enable USB Debugging on tethered Android phone and authorize once. Access ADB from any LAN PC via the shown virtual IP without rooting the phone. |

### 4. Monitoring & Analytics
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Internet Traffic** (`acc-live-traffic`) | **Traffic History**, **Usage Ranking** (Group by Domain toggle), **Country Analytics**, **Export Records**; **Observatory 3D Globe** | Track which devices, apps, and domains consume daily/monthly data and export CSV/JSON summaries. |
| **Device & Hardware** (`acc-sys-info`) | **Overview** + **Perf Monitor** (`acc-perf-monitor`: CPU breakdown, Memory/ZRAM, Storage & Limits, live telemetry graph), Thermal Sensors, Network Ports (tap to copy), Power Outage History, Voltage/Current graphs, **Intelligent Status LED Policy** & Quiet Hours, **USB Port Power (VBUS)** & power cycle, **Physical Button Gestures** (1x/2x/3x/6x/25s long press), GPIO Pin mapping | Check thermals/RAM pressure, dim bright LEDs at night with Quiet Hours, map physical reset button taps (e.g. double-tap to reset USB power), and inspect outage logs. |

### 5. VPN & Remote Access
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Tailscale** (`acc-tailscale`) | Service toggle, Auto-Boot, Web Browser Login / Auth Key, Tailnet domain & IPv4/IPv6, Relay/DERP status, **Exit Node / Subnet Routes**, **Tailscale Funnel** (public link, custom subdomain, exposure mode) | Best zero-port-forward remote access to your home LAN and router WebUI. Use `Funnel` only if you intentionally want a public HTTPS endpoint. |
| **Cloudflare** (`acc-cloudflare`) | Tunnel Service, Auto-Boot, Tunnel Token, Transport Protocol, Edge IP Version, Local Target, Quick URL, Tunnel State/ID | Expose selected local services safely via Cloudflare Zero Trust without public IPv4 or open router ports. |
| **V2Ray** (`acc-v2ray`) | Engine toggle, Auto-Boot, Client/Server mode, Import Link/QR/**Subscriptions** (`acc-v2ray-sub`), Active Server, Auto-Failover & IP Rotation, **Safety & Leak Protection** (Route All LAN, Kill Switch, DNS/IPv6/QUIC/WebRTC leak block), Local Proxy Ports | Use for encrypted proxy routing or censorship circumvention; turn on `Kill Switch` + `DNS Leak Protection` to prevent direct ISP fallback. |

### 6. Security & Controls
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Security** (`acc-security`) | **Admin Password**, **HTTPS Secure Access** (self-signed cert / CA export), **SSH Access** (`Dropbear` port 22, LAN-only default), **Auto Sign-Out** | First place to visit after clean install! Set a strong password immediately and download the root CA only on trusted devices. |
| **Firewall** (`acc-firewall`) | **Direct IPv6 P2P (No NAT66)**, Allow Public IPv6 to LAN / Ping / Cloud Storage, **SPI Firewall**, **SYN Flood Protection**, **Block WAN IPv4 Ping**, **Brute-Force SSH Guard**, **Fast Firewall Flow Offloading**, Tailscale Mesh fallback | Leave SPI, SYN Flood, and SSH Guard **ON**. Toggle Flow Offloading carefully if debugging custom QoS/accounting rules. |
| **Ad Blocker** (`acc-adblock`) | Enable Ad Blocker, Filter Lists Update, Categories (**Ads & Popups**, **Trackers & Telemetry**, **Malware & Scams**, **Social & Short Video**, **Custom Restricted List**), Custom Blocked Websites | Turn on Ads/Trackers/Malware for clean DNS-level blocking across all LAN phones/TVs. Add problem domains to allow/block list anytime. |
| **Traffic Rules** (`acc-daypart`) | **Overview**, **Profiles**, **Attempts** (blocked tries log, 256 KB cap); reusable speed limits, data quotas, day-part schedules, website blocking, custom block message | Create reusable profiles (e.g. `Kids-Night`, `Guest-10Mbps`), then assign them to specific devices in **Device Manager**. |
| **Activity Log** (`acc-activity-log`) | **Default OFF** (prompts Enable on open), **3-dot Menu** (`Track Activity` toggle, `Refresh`, `Show/Hide Polling`, `Export CSV`, `Clear Logs`), top search + sort bar (Back folds search first), `20`-row scroll pagination (`RAM-only`, `64 KB` / `300` entries, `0 B` flash writes) | Turn ON temporarily when auditing which LAN IPs call router URLs/APIs (`200`/`403`/`404`). Turn back OFF from the 3-dot menu after debugging to save overhead. |

### 7. Storage & Software
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Storage Manager** (`acc-smb-storage`) | Connected USB drives (`ext4`/`NTFS`/`exFAT`/`FAT32`, mount/unmount), **Personal Cloud (`DuFS 0.47.0`)** + Quick Access link, **Samba 4** share, Access Permissions, Guest Anonymous toggle, Storage Credentials | Plug SSD/pendrive for instant LAN NAS + browser file manager. Keep `Guest Anonymous` **OFF** on shared networks and change default storage password. |
| **Service Manager** (`acc-services`) | View/start/stop/enable/disable background daemons & installed apps, live CPU/RAM/ZRAM usage per service | Stop unused heavy services (like Samba/Tailscale) to free RAM on 512 MB routers. |
| **Package Manager** (`acc-packages`) | Available flash space, Install New Packages, Installed Packages, Package Update & Upgrade (`opkg`/repo) | Install lightweight tools only after checking free overlay space. Avoid huge blind `upgrade` across kernel modules. |

### 8. Alerts & Notifications
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Notifications** (`acc-notifications`) | In-app notification inbox (failovers, CPU spikes, new devices, PPPoE/DHCP, firmware alerts, mark read/clear) | Check history of outages, high-temp events, or new unknown LAN joins. |
| **Webhooks** (`acc-webhooks`) | Master Forwarding toggle, **Telegram Bot** (Token + Chat ID), **Discord Webhook**, **ntfy.sh** Mobile Push | Get real-time alerts and optional SMS/OTP forwarding on your phone even away from home. |
| **Event Triggers** (`acc-event-triggers`) | Thresholds (Data Quota alert %, Watchdog Target IP), per-event routing rules (System/Webhook/Cloudflare/V2Ray) | Choose which events trigger Telegram/Discord/ntfy so you never get spam alerts. |
| **Interface** (`acc-webui`) | **Theme** (`Dark`/`Light`/`Auto`), **Accent Color**, **Lite Performance Mode**, Live Auto-Refresh, Conduit Flow Animations, Compact Dense Mode, Haptic Feedback, Custom Cursor, Hide Scrollbars | Enable `Lite Performance Mode` on low-end phones to cut animations and WebSocket load. |

### 9. System & Hardware
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Date & Time** (`acc-system-time`) | Automatic Time Sync (NTP), manual Date/Time, Timezone (default `Asia/Kolkata` `IST-5:30`), NTP Servers | Keep NTP **ON** so HTTPS certificates, Adblock/Traffic Rule schedules, and logs stay accurate. |
| **Network Diagnostics** (`acc-diagnostics` / `acc-diag-output`) | **Speed Test** (`Online` real-internet / `Offline` router-LAN, `Router` / `This Device`, `Fast` / `Deep`, live multi-series graph + 8 tiles + score ring + app ratings), **`iperf3` Server** (`TCP 5201`), **Diagnostic Suite** (`Ping`, `Traceroute`, `Port Audit`, `Whois`, `DNS Lookup` + DNSSEC, IPv6 toggles) | Use `Offline` + `iperf3` to test raw Wi-Fi/LAN speed without ISP limits; use `Online` + `Router` to check real ISP throughput & bufferbloat. |
| **System Logs** (`acc-logs`) | Real-time searchable `logread` & kernel `dmesg` ring buffer viewer | Essential for checking Wi-Fi disconnects, USB enumeration, DHCP, or driver messages. |
| **Terminal** (`acc-terminal-cli`) | Authenticated full root PTY shell via `maxnet_wsd` (`/ws/terminal`, ANSI colors, clipboard copy/paste) | Run `uci`, `logread`, `iw dev`, `ip route`, or scripts right in browser without installing SSH apps. |
| **Update** (`acc-firmware`) | **Auto Update** toggle, **Firmware Update** check & flash, **Choose Firmware** (`.bin`), **Choose Signature (`.sig`)** (optional; skip or Force Continue for cross-key upgrades/downgrades; `sysupgrade -T` always runs); opt-in **Beta Tester** mode (unlocked via 7-tap on topbar **Update** title with tester gate) | Keep `Auto Update` ON on stable channel for signed tested releases. Manual uploads warn on missing/mismatched `.sig` so you explicitly decide before flashing. |
| **Maintenance** (`acc-maintenance`) | **Scheduled Auto Reboot** (+ time), **Reboot**, **Restart Network**, **Flush DNS & Conntrack**, **Backup Configuration**, **Restore Configuration**, **Factory Reset** (countdown protected) | Always download a **Backup** before big topology/subnet changes or firmware downgrades. |
| **Help & Support** (`acc-device-info`) | Expanded **Report a Problem** form (captures sanitized diagnostic bundle), Project Website, Telegram, Bug Report, Security Advisory, Source Code | Attach the generated sanitized report when filing GitHub issues. |
| **About** (`acc-about`) | Animated monochrome Router-M logo, **`MAXNET ROUTER OS`**, Firmware Version/Tag/Channel/Build Date/OpenWrt Base/Kernel/Uptime, Router Model/SoC/Arch/Board/Hostname/Base MAC, Developer Profile, Credits & Licenses, **Copy System Info** | One-click copy of exact hardware & firmware identity when asking for support. |

### 10. Session
| Menu Path | Sub-sections & Key Options | How & When to Use |
| :--- | :--- | :--- |
| **Active Sessions** (`acc-sessions`) | Live logged-in browsers/devices, IP, last active, battery % (if reported), hashed `token_id`, revoke individual session; **Log Out** (`card-logout`) | Revoke forgotten browser logins immediately (changing root password also invalidates all other sessions). |

---

## 📦 Device Compatibility

**Only flash firmware built for your exact hardware model.**

### Hardware-tested devices

| Router model | SoC | Hardware details | Test status |
| :--- | :--- | :--- | :--- |
| `JIDU6911` | Qualcomm `IPQ9574` / `IPQ9554` | 5× 1 GbE (`QCA8075`), USB 3.0 (`dwc3-qcom`), WCSS 2.4G + PCIe `QCN9074` 5G, 512 MB RAM | **Hardware tested** |
| `JIDU6801` | MediaTek `MT7986A` | 5× 1 GbE (`MT7531`), USB 2.0, integrated 2.4G + 5G (`mt7915e` WED), 512 MB RAM | **Hardware tested** (Telpa U-Boot) |

### Additional CI/DTS profiles (RAM-boot first before permanent flash)

| Router model | SoC | Notes |
| :--- | :--- | :--- |
| `JIDU6811`, `JIDU6711`, `JIDU6611`, `JIDU6411`, `JIDU6111` | Qualcomm `IPQ9574` / `IPQ9554` | Profiles & DTS present; `jidu6711` added in `v3.7.72` (no `v2.2.70` image) |
| `JIDU6101`, `JIDU6401`, `JIDU6J01` (`6601`/`6701`/`6201` aliases) | MediaTek `MT7986A` | `JIDU6101` derives from upstream OpenWrt with swapped chassis LAN labels |
| `ipq9570-kiwi-dvk` | Qualcomm `IPQ9570` | DTS exists; unregistered in `add_device.py` |

For model-specific downloads and guides, visit the **[MaxNet Portal](https://ohhmax.github.io/maxnet)**.

---

## 🚀 Installation Guide

1. **Tools:** 3.3 V USB-to-UART adapter (`115200 8N1`, no flow control), `minicom`, local TFTP server (`tftpd-hpa`), PC Ethernet set to `192.168.1.2/24`.
2. **Back up vendor MTD partitions first** (Qualcomm: `0:ART`/`ART`, `0:APPSBL`, `MFG`; MediaTek: `BL2`, `Factory`/`mtd2`, `FIP`/`mtd3`, `MFG`/`mtd6`). Unlock credentials may be exposed by vendor commands (`gm_factory_init.sh get uboot_passwd` or `/usr/bin/jioMfgData get ubootPasswd`).
3. **RAM-boot matching `initramfs.itb`:**

<details>
<summary><b>MediaTek MT7986A (<code>MT7986&gt;</code> — never use Telpa HTTP failsafe)</b></summary>

```bash
setenv ipaddr 192.168.1.10
setenv serverip 192.168.1.2
tftpboot 0x46000000 initramfs.itb
fdt addr $(fdtcontroladdr)
fdt rm /signature
bootm 0x46000000
```

</details>

<details>
<summary><b>Qualcomm IPQ9574 (<code>IPQ9574#</code>)</b></summary>

```bash
setenv ipaddr 192.168.1.10
setenv serverip 192.168.1.2
dcache off
icache off
setenv fdt_high
setenv initrd_high
setenv bootargs "console=ttyMSM0,115200n8 earlycon"
tftpboot 0x46000000 initramfs.itb
bootm 0x46000000
```

</details>

4. **Permanent flash from RAM-booted system** (`ssh root@10.0.0.1`, upload matching image to `/tmp/sysupgrade.bin`):
   - **MediaTek MT7986A:** `sysupgrade -v -n /tmp/sysupgrade.bin` (writes `u-boot-env`, `bootcmd`, `.flags=bootcmd:so` automatically).
   - **Qualcomm IPQ9574:** `sysupgrade -F -v -n /tmp/sysupgrade.bin` (after verifying exact model & image!), then configure U-Boot:
     ```bash
     setenv bootcmd "ubi part ubi; ubi read 0x44000000 kernel; bootm 0x44000000"
     setenv fdt_high
     setenv initrd_high
     saveenv
     reset
     ```
5. **Recovery:** Reconnect UART → interrupt U-Boot → TFTP RAM-boot `initramfs.itb` → restore vendor partition backups or clean `sysupgrade -n` with a verified image.

---

## 🔄 Upgrade, Beta & Rollback Guide

| Path | What Happens | Action Required |
| :--- | :--- | :--- |
| **`v2.2.70 → v3.7.72-b78`** | `v2.2.70` has no `usign` gate (checks SHA-256 only). | Currently `b78` is `beta: true`. Opt-in Beta testers get it automatically; stable users wait until `tested: true, push_update: true`. |
| **`v3.7.71-b74 → v3.7.72-b78`** | Old `/overlay/upper/etc/maxnet_release.pub` (`c96e12cc5657678b`) can mask `/rom` key (`f1524a45cec5d0d9`). | Use WebUI **Force Continue** (manual override; `sysupgrade -T` still runs). `b78` refreshes the key from `/rom` automatically. |
| **`v3.7.72-b78 → Future (`b79+`)`** | New key `f1524a45cec5d0d9` + optional `.sig`/Force Continue already installed. | Smooth one-click OTA update. |
| **Rollback (`v3.7.72-b78 → v2.2.70-b70`)** | Upload matching `maxnet-<model>-sysupgrade.bin` via WebUI (**Force Continue**) or detached BusyBox CLI. | Verified on both `JIDU6911` (`10.0.0.188`) and `JIDU6801` (`10.0.0.228`), back online in `~83s`. |

- **Automatic safety net:** `maxnet_ota_worker.sh` saves `/etc/maxnet_ota_prebackup.tar.gz`, verifies `sha256sums` + `usign` (mandatory in auto mode), runs `sysupgrade -T`, and `maxnet_ota_guard` auto-restores config if LAN/WebUI fails post-OTA boot checks.
- **Note on BusyBox:** BusyBox has no `nohup`; for detached CLI flashes use:
  ```sh
  (trap "" HUP; sleep 2; exec /sbin/sysupgrade /tmp/fw.bin) </dev/null >/tmp/su.log 2>&1 &
  ```

---

## 🧭 First-Time Setup

1. Connect to `lan1`–`lan4`, or default mode-aware Wi-Fi (`MAXNET-<MAC4>` / `MAXNET-<MAC4>_5G`, tagged `MS`/`AP`/`RP`/`BR`/`WS` by role).
2. Open **`https://10.0.0.1`** (`force_https=true`; accept initial self-signed cert warning).
3. Sign in as `root` (empty password on clean install).
4. **Immediately** set a strong root password (**Security** or `passwd root`) and enable WPA2/WPA3 on both Wi-Fi radios.
5. Verify regulatory country code (defaults to **`IN`** if unset).
6. Pick your **Operation Mode** and uplink (`WAN`, `USB Tethering`, or `Wi-Fi Repeater`).

---

## 🔐 Security Checklist

| Priority | Component | Current Behavior | Required Action |
| :--- | :--- | :--- | :--- |
| **Critical** | Root account | Clean install starts with empty password (`checkpass.c` fails closed on locked/short hashes; PIE/RELRO/`ct_streq`) | Set a strong password immediately |
| **Critical** | Wi-Fi | Default `MAXNET-<MAC4>` / `MAXNET-<MAC4>_5G` start open | Enable WPA2/WPA3 + strong passphrases |
| **High** | SSH (`Dropbear`) | Port `22`, binds to `lan` in router mode (all interfaces in repeater mode) | Strong password + SSH keys |
| **High** | Web Terminal | `ttyd` is **disabled & stopped** at boot (`enable='0'`, `loopback`); authenticated PTY runs via `maxnet_wsd` (`/ws/terminal`) | Keep `ttyd` disabled; protect admin password |
| **High** | Storage (`DuFS`/`Samba4`) | Random secret generated from `/dev/urandom` (`0600`); Samba shares support optional guest mode | Keep guest OFF on untrusted LANs; rotate password |
| **High** | ADB Keys | Authenticated `export_keys` can export `/root/.android/adbkey` | Restrict admin access |
| **Medium** | TLS / Cookies / Headers | Self-signed RSA-2048 cert; `maxnet_token` & `maxnet_files_sid` use **`HttpOnly; SameSite=Strict`** (+ `; Secure` over HTTPS); HSTS/CSP/CSRF guard + `:7682` non-`/mesh/*` gate + spoofed-header stripping | Access via trusted LAN/VPN only |
| **High** | OTA Verification | CI signs every release asset with `usign` (`.sig`); auto-update enforces `usign` + HTTPS allowlist + `sha256sums.sig` + `sysupgrade -T`; manual WebUI upload allows Force Continue override | Independently verify SHA-256 & `.sig` before manual flashing |

---

## 🔌 API, WebSocket & CGI Reference

### Pre-Auth Health Endpoint (`GET /cgi-bin/health`)
Returns **exactly 8 JSON fields** (no sensitive state, no root access):

```json
{
  "brand": "MAXNET",
  "firmware": "v3.7.72",
  "model": "JIDU6911",
  "soc": "Qualcomm IPQ9574",
  "hostname": "maxnet-f16b",
  "mac4": "f16a",
  "role": "router",
  "uptime_seconds": 59052
}
```

### Daemon & CGI Groups
- **Go `maxnet_wsd` (`82` registered handlers):** `/ws` (1s real-time telemetry, 30s topology sync), `/ws/terminal` (authenticated root PTY), `/api/observatory/*`, `/api/bench/*`, `/api/adblock`, `/api/daypart`, `/api/device-*`, `/api/health-history*`, `/api/sessions/activity` (RAM-only audit, default OFF), `/files/*` (DuFS proxy), `/mesh/*` (`:7682` LAN peer RPC).
- **CGI Layer (`37` scripts in `files/www/cgi-bin/`):** `auth`, `status`, `network`, `wifi`, `wifi_connect`, `wifi_hotspots`, `usb_wan`, `pppoe`, `gaming`, `encrypted_dns`, `cloudflare`, `v2ray`, `tailscale`, `adb_files`, `operation_mode`, `device`, `device_info`, `health`, `home_view`, `kernel_tuning`, `observatory`, `hardware_gestures`, `packages`, `backup`, `restore`, `ssl`, `update`, etc.
- **Directory Protection:** `/cgi-bin`, `/cgi-bin/`, and `/cgi-bin/index.html` return MaxNet-themed HTTP `403`; unknown routes return HTTP `404`.

---

## ⚠️ Known Limitations

1. **Beta build gating:** `v3.7.72-b78` is currently gated as `beta: true, tested: false, push_update: false`; `v2.2.70-b70` remains the public stable release until beta testing completes.
2. **MTK `GPIO_10` VBUS cold-boot check:** Added in `v3.7.72-b78` (`mt7986a-jiorouter-common.dtsi`); physical phone USB OFF/ON + cold reboot verification on `JIDU6801` is pending.
3. **Hardware coverage:** Physically tested on `JIDU6911` and `JIDU6801`; the other 11 profiles are CI/DTS-configured (always RAM-boot first). `jidu6711` has no `v2.2.70-b70` image.
4. **Initial onboarding defaults:** Clean installs boot with an empty root password and open `MAXNET-<MAC4>` Wi-Fi until changed.
5. **Minor comment/fallback drift:** A few kernel patch header comments (`0020`/`0050`/`0054`/`0072`/`0075`) and `99-network-scan.conf` differ slightly from the stricter runtime values enforced by `sysctl.conf` / `maxnet-tune`.
6. **Committed build outputs:** Compiled binaries (`dufs`, `maxnet_wsd`, `checkpass`) and compiled WebUI assets (`files/www/`) are committed to git (`files/www/dist/` is gitignored).

---

## 🛠️ Build from Source

Requirements: Ubuntu 22.04+, standard OpenWrt build deps, Node.js 20+, Go 1.22+.

```bash
# 1. Proprietary header / source-map / IP hygiene check
python3 scripts/check_headers.py

# 2. Verify & build frontend (zero-framework ES SPA)
cd frontend && npm ci && npm run verify && npm run build && cd ..

# 3. Test & build ARM64 Go daemon
cd tools/maxnet_wsd && go test ./... && GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o ../../files/usr/bin/maxnet_wsd . && cd ../..

# 4. Build firmware image
./build_firmware.sh qualcommbe   # or: ./build_firmware.sh mediatek
```

CI workflows (`.github/workflows/maxnet.yml`, `build-model.yml`, `release-from-build.yml`) use `330m` timeouts, `openwrt-dl` + `ccache` caching, pinned `usign` artifact signing, and `TESTER BUILD ONLY` release banners.

---

## 🤝 Contributing

1. State router model (`JIDUxxxx`), SoC platform, `/etc/maxnet_version`, and operation mode.
2. Run `python3 scripts/check_headers.py`, `cd tools/maxnet_wsd && go test ./...`, and `cd frontend && npm run verify && npm run build`.
3. Sanitize all logs (strip passwords, tokens, private keys, serial numbers).
4. Report vulnerabilities privately via [GitHub Security Advisories](https://github.com/ohhmax/maxnet/security/advisories/new).

---

## 📄 Licenses

| Component | License |
| :--- | :--- |
| Linux 6.18 kernel patches (`target/linux/*/patches-6.18/`, `package/kernel/mac80211/patches/ath11k/`) | GPL-2.0 (or later where upstream specifies) |
| OpenWrt-derived scripts & base components | GPL-2.0 (or upstream license) |
| Device-tree files (`target/linux/*/dts/`) | Per-file SPDX header (GPL-2.0 OR MIT / BSD-3-Clause) |
| Original MaxNet code (`frontend/`, `tools/maxnet_wsd/`, `checkpass.c`, `.github/scripts/`, `scripts/`) | MIT |
| Third-party binaries (`dufs 0.47.0`, etc.) & packages | Respective upstream licenses |

Original MaxNet code is copyright **© 2026 Mahendra Mali - Max**.

---

## ⚖️ Disclaimer

MaxNet is an independent community project. It is **not affiliated with, endorsed by, or supported by Jio, Reliance, or the OpenWrt project**. Flashing custom firmware may brick your device, erase data, or void your warranty. **Use MaxNet at your own risk.**

---

<div align="center">

**MaxNet · Community firmware for Jio AirFiber IDU routers**

[Website](https://ohhmax.github.io/maxnet) · [GitHub](https://github.com/ohhmax/maxnet) · [Telegram](https://t.me/the_max_lab)

</div>
