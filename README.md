<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maxnet-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/maxnet-logo-light.svg">
  <img src="docs/images/maxnet-logo-dark.svg" alt="MaxNet" width="320">
</picture>

**Community OpenWrt firmware (`Linux 6.18`) for Jio AirFiber IDU routers.**

<p>
  <a href="https://ohhmax.github.io/maxnet"><img src="https://img.shields.io/badge/PORTAL-MAXNET-18181B?style=for-the-badge&logo=googlechrome&logoColor=white" alt="MaxNet Portal"></a>
  <a href="https://github.com/ohhmax/maxnet/releases"><img src="https://img.shields.io/badge/RELEASES-DOWNLOAD-27272A?style=for-the-badge&logo=github&logoColor=white" alt="Releases"></a>
</p>

<p>
  <img src="https://img.shields.io/badge/STABLE-v2.2.70-059669?style=flat-square&labelColor=09090B" alt="Stable v2.2.70">
  <img src="https://img.shields.io/badge/BETA-v3.7.72--b78-D97706?style=flat-square&labelColor=09090B" alt="Beta v3.7.72-b78">
  <img src="https://img.shields.io/badge/KERNEL-6.18-27272A?style=flat-square&labelColor=09090B" alt="Linux 6.18">
  <img src="https://img.shields.io/badge/SOC-IPQ95xx%20%7C%20MT7986A-27272A?style=flat-square&labelColor=09090B" alt="Platforms">
  <img src="https://img.shields.io/badge/MODELS-13-27272A?style=flat-square&labelColor=09090B" alt="13 Profiles">
</p>

</div>

---

> [!CAUTION]
> Verify your exact board model (`JIDUxxxx`), back up vendor partitions, and RAM-boot `initramfs.itb` before permanent flashing. Custom firmware can brick hardware or void warranty.

> [!NOTE]
> **Tracks:** Public stable is `v2.2.70-b70` (`tested: true`). Latest tester build is `v3.7.72-b78` (`beta: true`, 64 `usign`-signed assets).

## At a Glance

| Layer | Implementation |
| :--- | :--- |
| **Base & Kernel** | OpenWrt Master, Linux `6.18` (AArch64), `22` QCOM + `14` MTK + `3` `ath11k` patches |
| **WebUI** | Zero-framework ES module SPA (`frontend/`), Vite 8 + TypeScript, Dark & Light |
| **Backend** | Go `maxnet_wsd` (`82` HTTP/WS handlers, PTY `/ws/terminal`) + `37` CGIs |
| **Networking** | `bbr`, `fq_codel`, CAKE SQM, multi-USB (`6` uplinks), 464XLAT, ADB `:15600`, Mesh/Repeater |
| **OTA & Signing** | Per-model `updates/<model>.json`, CI `usign` `.sig`, `maxnet_ota_guard` auto-restore |
| **First Boot** | `https://10.0.0.1` (`force_https=true`), `MAXNET-<MAC4>` Wi-Fi (country `IN`), `ttyd` disabled |

## Live Benchmarks

Simple summary from real router test runs (`10.0.0.1`, no simulated charts).

### `JIDU6801` (MediaTek `MT7986A`, post-optimization live run)

| Metric | Avg / Sustained | Median / Peak |
| :--- | :--- | :--- |
| **Gateway Ping / Jitter** | `0.55 ms` / `0.10 ms` | `0.54 ms` / `0.09 ms` |
| **DNS Cached (15/15)** | `0.20 ms` | `0.00 ms` (max `1.00 ms`) |
| **DNS Cold (15/15)** | `67.60 ms` | `35.00 ms` |
| **`iperf3` 1-Stream (DL / UL)** | `931.06` / `935.52 Mbps` | `933.14` / `935.26 Mbps` |
| **`iperf3` 4-Stream (DL / UL)** | `937.27` / `943.96 Mbps` | `937.67` / `943.32 Mbps` |
| **60s Soak 4P (DL / UL)** | `924.84` / `936.10 Mbps` | Stable thermal |
| **WAN Ping (`1.1.1.1`)** | `28.15 ms` | `27.64 ms` (loaded med `33.88 ms`) |
| **Temp / Available RAM** | `34.53°C` / `278.3 MB` | max `34.98°C` / min `273.8 MB` |

### `JIDU6911` (Qualcomm `IPQ9574`, live bench)

| Test | Result | Notes |
| :--- | :--- | :--- |
| **Laptop to Router (`1000baseT`)** | `939-942 Mbps` | Wired Ethernet ceiling |
| **Laptop to Phone via Router** | `891.44 Mbps` (1P) / `887.43` DL, `452.65` UL (4P) | USB `cdc_ncm` (`3750 Mbps` link) |
| **5 GHz `IN` `HE80` Ch 149** | `433 Mbps`, `0%` loss, `8.2 ms` avg | `Mi A3` (non-DFS, zero-wait) |
| **5 GHz `IN` `HE160` Ch 100** | `433 Mbps`, `0%` loss, `36.9 ms` avg | `Mi A3` (60s DFS CAC, 1x1 cap) |
| **Cloudflare Speed Test (Router)** | FAST `200.67 / 18.96` · DEEP `292.25 / 21.29 Mbps` | Live Jio 5G `usb0` |
| **Rollback (`b78 -> v2.2.70-b70`)** | `~83s` back online | Both `JIDU6911` & `JIDU6801` |

---

## Documentation Groups

<details>
<summary><b>MaxNet vs Stock Jio vs Vanilla OpenWrt</b></summary>
<br>

| Area | Stock Jio FW | Vanilla OpenWrt (6.18) | MaxNet (`v3.7.72-b78`) |
| :--- | :--- | :--- | :--- |
| **Root & Shell** | Locked vendor UI | Root SSH + `uci` | Root SSH + PTY `/ws/terminal` (`ttyd` disabled) |
| **Hardware** | Vendor 5.4.225 / Telpa | Upstream `JIDU6101` | `13` profiles, PCIe `0010-0012`, `Q6V5_WCSS`, MTK auto-boot |
| **Wi-Fi** | Closed driver | `wpad-basic`, stock rings | `wpad-mbedtls`, `ath11k` `960-962`, `mt7915e` WED, `HE80`/`HE160` |
| **Offload** | Vendor NSS / PPE | Manual | MTK HW PPE+WED; QCOM SW `nf_flow_table` + EDMA; USB flow guard |
| **QoS & TCP** | Vendor defaults | `cubic`, `fq_codel` 5ms | `bbr`, `fq_codel` 2.5ms/ECN, BQL `128 KB`, CAKE + DSCP |
| **USB & 464XLAT** | Basic / none | Manual | `RNDIS`/`NCM`/`ECM`/`QMI`/`MBIM`/`RMNET`, `kmod-nat46`, TTL=65 |
| **Android ADB** | None | Manual | `10.200.0.1-64:15600` DNAT, telemetry, MTK `GPIO_10` VBUS |
| **Memory (512 MB)** | Vendor bloat | No ZRAM default | `256 MB` `zstd` ZRAM, `conntrack=32768`, shrunk rings |
| **WebUI & OTA** | Basic page / forced push | LuCI / manual | ES SPA + `maxnet_wsd` + `usign` OTA + auto-restore guard |

</details>

<details>
<summary><b>Kernel & Silicon Architecture (39 Patches)</b></summary>
<br>

- **Qualcomm `IPQ95xx` (`22` patches + `3` `ath11k`):**
  - PCIe `0010-0012`: `QCN9074` RX eq offsets (`0x110/0x114`), `aggr_noc` `0x200`, Gen3 to Gen1 reset retry.
  - WCSS `0040-0042`: 2.4 GHz `q6v5-wcss` (`CONFIG_QCOM_Q6V5_WCSS=y` enforced).
  - EDMA `0900-0902`: `25us` TX timer, 5-tuple hashing, RX/TX rings `2048 -> 1024` (~12-15 MiB saved).
  - `ath11k` `960-962`: low-RAM DP rings, `alloc_skb` RX buffers, `ce_irq_lock` spinlock.
- **MediaTek `MT7986A` (`14` patches):**
  - PPE & RX `0080-0081`: bind rate `30 -> 10 pkt/s`, delta aging, PDMA RX ring `1K -> 2K`.
  - `mt7915e` `wed_enable=Y`, `implicit_txbf=1`, `napi_threaded=1`.
  - `GPIO_10` `usb_vbus_pins` + `usbcore.autosuspend=-1` (cold-reboot check pending on `b78`).
- **USB, Flow Guard & Runtime Tuning:**
  - `0050-0054`: `rndis_host` agg (ACK bypass <=128B), no U1/U2 LPM for modems, `dwc3-qcom` INCR16, `cdc_ncm` `32 KiB` NTB.
  - `fw4_usb_flow_guard.sh`: excludes `usb*`, `ncm*`, `rndis*`, `wwan*`, `464-*` from `@ft` to enforce `TTL/HopLimit=65`, MSS `1340/1220`.
  - `sysctl.conf`: `bbr`, `fq_codel` (`2.5ms`, ECN, `limit 2048`, BQL `128 KB`), `tcp_*mem` `4 MB`, `conntrack=32768`, `fib_multipath_hash_policy=0`, `min_free_kbytes=8192`, `watermark_boost_factor=0`.
  - IRQ pinning (`maxnet-tune`) + OOM protection (`-500/-200/-100`).

</details>

<details>
<summary><b>Release Notes (`v2.2.70` to `v3.7.72-b78`)</b></summary>
<br>

- **`v3.7.72-b78` (2026-12-30, Beta, 64 signed assets):**
  - **CLAT Fix:** skips `/32` stub routes (`464-wan_usb6_4`) for live uplink throughput.
  - **Topology:** auto `Kbps/Mbps/Gbps` & `KB/s/MB/s/GB/s` toggle, load-scaled links, zoom persistence, live `Connected | Ping`.
  - **Activity Log:** RAM-only (`64 KB / 300` entries), default OFF, 3-dot toggle, 20-row scroll, search-first Back, CSV export.
  - **Unified Speed Test:** Online & Offline, Router vs This Device, Fast vs Deep, live graph, `proof.ovh.net` fallback.
  - **About, Health & 403/404:** animated Router-M SVG, exact 8-field `/cgi-bin/health`, themed 403/404, `v3.7.71 -> v3.7.72` drift fixes, MTK `GPIO_10` VBUS DTS.
- **`v3.7.72-b77` & `v3.7.71-b74` (2026-12-27 to 28):**
  - `kmod-nat46`, `464xlat`, `usign`, `CONFIG_QCOM_Q6V5_WCSS=y`, `pstore/ramoops`, `ath11k` `960-962`, `jidu6711`, `jidu6201`.
  - DNS64 flap fix, live `network.lan.ipaddr` preservation, repeater auto-mirror & rollback, `IN` 25-ch `HE160/VHT160`.
  - Rotated `usign` key (`f1524a45cec5d0d9`) + Force Continue, `checkpass.c` PIE/RELRO, `HttpOnly; SameSite=Strict` cookies, ES SPA, Adblock, Traffic Rules, Observatory 3D globe.
- **`v2.2.70-b70` (2026-12-17, Public Stable):**
  - Package & Service Manager, dual-channel OTA guard, WAN/LAN remapping, SHA-256 OTA, MediaTek `6801/6401/6101/6j01`.

</details>

<details>
<summary><b>WebUI Screenshots (Dark & Light)</b></summary>
<br>

Captured from the `v3.7.72-b78` production bundle with sanitized sample telemetry (`1280x760`).

<table>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/desktop_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/desktop_light.png"><img src="docs/images/desktop_dark.png" alt="Topology"></picture><br><b>Topology</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/settings_hub_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/settings_hub_light.png"><img src="docs/images/settings_hub_dark.png" alt="Settings Hub"></picture><br><b>Settings Hub</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/speed_test_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/speed_test_light.png"><img src="docs/images/speed_test_dark.png" alt="Speed Test"></picture><br><b>Speed Test</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/activity_log_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/activity_log_light.png"><img src="docs/images/activity_log_dark.png" alt="Activity Log"></picture><br><b>Activity Log</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/about_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/about_light.png"><img src="docs/images/about_dark.png" alt="About"></picture><br><b>About</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/firmware_upgrade_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/firmware_upgrade_light.png"><img src="docs/images/firmware_upgrade_dark.png" alt="Update"></picture><br><b>Update</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/gaming_qos_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/gaming_qos_light.png"><img src="docs/images/gaming_qos_dark.png" alt="Gaming QoS"></picture><br><b>Gaming &amp; QoS</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/adblock_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/adblock_light.png"><img src="docs/images/adblock_dark.png" alt="Ad Blocker"></picture><br><b>Ad Blocker</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/daypart_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/daypart_light.png"><img src="docs/images/daypart_dark.png" alt="Traffic Rules"></picture><br><b>Traffic Rules</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/usb_wan_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/usb_wan_light.png"><img src="docs/images/usb_wan_dark.png" alt="USB WAN"></picture><br><b>USB Multi-WAN</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/adb_device_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/adb_device_light.png"><img src="docs/images/adb_device_dark.png" alt="ADB Devices"></picture><br><b>ADB Devices</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/wifi_settings_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/wifi_settings_light.png"><img src="docs/images/wifi_settings_dark.png" alt="Wi-Fi"></picture><br><b>Wi-Fi Settings</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/tailscale_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/tailscale_light.png"><img src="docs/images/tailscale_dark.png" alt="Tailscale"></picture><br><b>Tailscale &amp; Funnel</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/smb_storage_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/smb_storage_light.png"><img src="docs/images/smb_storage_dark.png" alt="Storage"></picture><br><b>Storage (DuFS + SMB4)</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/terminal_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/terminal_light.png"><img src="docs/images/terminal_dark.png" alt="Terminal"></picture><br><b>Web Terminal</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/hardware_gestures_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/hardware_gestures_light.png"><img src="docs/images/hardware_gestures_dark.png" alt="Hardware"></picture><br><b>Device &amp; Hardware</b></td>
  </tr>
</table>

</details>

<details>
<summary><b>Complete Settings Guide (All 10 Groups)</b></summary>
<br>

| Group | Panel (`id`) | Key Options &amp; Usage |
| :--- | :--- | :--- |
| **1. Home Screen** | `Home Screen` (`acc-home-view`) | Default mode (`Topology` / `Widgets`), `Topology Settings` (`acc-topo-layers`: layers, 2.4G/5G split, `Mbps` vs `MB/s`, quality/glow), `Widget Library` (`acc-widget-library`). |
| **2. Network** | `Operation Mode` (`acc-operation-mode`) | Main Router, Mesh, AP, Repeater (auto-mirror + rollback), Bridge, WISP, Saved Hotspots (`0/10`). |
| | `Mesh Nodes` (`acc-mesh-network`) | `Sync All`, backhaul status, Wi-Fi/SSID sync, identity &amp; node actions. |
| | `LAN & WAN` (`acc-network`) | WAN (`DHCP/Static/PPPoE`), live LAN subnet preservation, DHCP &amp; Static Leases, IPv6, WAN-as-LAN, MTU, Encrypted DNS (`DoH/DoT` + fallback). |
| | `USB Tethering` (`acc-usb-wan`) | `Auto/CDC-NCM/RNDIS/CDC-ECM`, Failover / Split IPs / Broadcast, ping watchdog, **3-dot USB Power (VBUS)** toggle. |
| | `PPPoE Broadband` (`acc-pppoe`) | Client (fiber/ONT dialer) &amp; Server (local concentrator + `acc-pppoe-users`). |
| | `Gaming & Streaming` (`acc-gaming`) | Profiles (Gaming/Live/Video/Calls), `fq_codel`, CAKE shaper (cap ~85-90% UL), DSCP (`EF/CS5/AF41`), BBR, ECN, RPS. |
| **3. Wireless** | `Wi-Fi` (`acc-wifi`) | Radar, 2.4/5 GHz, WPA2/WPA3, `HE20/40/80/160`, TX power, DFS/NOP guard, Guest Multi-SSID, kick/block. |
| | `Device Manager` (`acc-lan-clients`) | Live/offline clients, IP/MAC/RX/TX, rename, block, static lease, attach Traffic Rules profile. |
| | `ADB Devices` (`acc-adb-device`) | Rootless battery/carrier/5G band/RSRP/SINR, virtual LAN IP (`10.200.0.1-64:15600`), SMS/OTP, Airplane Mode IP renew, reboot. |
| **4. Monitoring** | `Internet Traffic` (`acc-live-traffic`) | History, Usage Ranking (domain group), Country Analytics, Export, Observatory 3D Globe. |
| | `Device & Hardware` (`acc-sys-info`) | `Perf Monitor` (`acc-perf-monitor`), thermals, ports, outage/voltage graphs, LED Quiet Hours, USB VBUS, button gestures (`1x/2x/3x/6x/25s`), GPIO map. |
| **5. VPN** | `Tailscale` (`acc-tailscale`) | Auth/Login, Exit Node, Subnet Routes, DERP relays, optional HTTPS Funnel. |
| | `Cloudflare` (`acc-cloudflare`) | Zero Trust tunnel token, auto-boot, protocol, local target, quick URL. |
| | `V2Ray` (`acc-v2ray`) | Client/Server, link/QR/subscriptions (`acc-v2ray-sub`), failover, Kill Switch, DNS/IPv6/QUIC/WebRTC leak block. |
| **6. Security** | `Security` (`acc-security`) | Admin password (set first!), HTTPS/CA export, Dropbear SSH (LAN-only default), Auto Sign-Out. |
| | `Firewall` (`acc-firewall`) | Direct IPv6 P2P, SPI, SYN Flood, WAN ping block, SSH brute-force guard, Flow Offload. |
| | `Ad Blocker` (`acc-adblock`) | Ads/Trackers/Malware/Social categories + custom allow/block domains. |
| | `Traffic Rules` (`acc-daypart`) | Reusable speed caps, quotas, schedules, domain blocks, blocked-attempts log (`256 KB` cap). |
| | `Activity Log` (`acc-activity-log`) | **Default OFF**, 3-dot toggle/refresh/polling/CSV export/clear, search+sort, 20-row scroll, RAM-only (`64 KB / 300` entries). |
| **7. Storage** | `Storage Manager` (`acc-smb-storage`) | USB drives (`ext4/NTFS/exFAT/FAT32`), `DuFS 0.47.0`, `Samba 4` (keep Guest OFF on shared LANs). |
| | `Service Manager` (`acc-services`) | Toggle daemons &amp; inspect live CPU/RAM/ZRAM usage. |
| | `Package Manager` (`acc-packages`) | Overlay free space check + install/update/remove packages. |
| **8. Alerts** | `Notifications` (`acc-notifications`) | In-app alerts for failovers, temps, new devices, firmware. |
| | `Webhooks` (`acc-webhooks`) | Telegram Bot, Discord Webhook, `ntfy.sh` push + optional SMS/OTP forwarding. |
| | `Event Triggers` (`acc-event-triggers`) | Quota %, watchdog IP, per-event routing rules. |
| | `Interface` (`acc-webui`) | Theme (`Dark/Light/Auto`), accent, Lite Mode, animations, compact mode, haptics, cursor. |
| **9. System** | `Date & Time` (`acc-system-time`) | NTP sync, timezone (default `IST-5:30`), servers. |
| | `Network Diagnostics` (`acc-diagnostics`) | Speed Test (`Online/Offline`, `Router/This Device`, `Fast/Deep`), `iperf3` (`5201`), Ping, Traceroute, Port Audit, Whois, DNSSEC. |
| | `System Logs` (`acc-logs`) | Searchable `logread` &amp; `dmesg` ring buffer viewer. |
| | `Terminal` (`acc-terminal-cli`) | Authenticated PTY shell (`/ws/terminal`). |
| | `Update` (`acc-firmware`) | Auto Update, OTA check/flash, manual `.bin` + optional `.sig` (Force Continue), opt-in Beta Tester mode. |
| | `Maintenance` (`acc-maintenance`) | Scheduled reboot, Flush DNS/Conntrack, Backup/Restore, countdown Factory Reset. |
| | `Help & Support` (`acc-device-info`) | Expanded Report a Problem form (sanitized bundle) + project links. |
| | `About` (`acc-about`) | Animated Router-M SVG, `MAXNET ROUTER OS`, firmware/kernel/SoC/MAC info, Copy System Info. |
| **10. Session** | `Active Sessions` (`acc-sessions`) | Live device logins, IP, battery %, hashed `token_id`, revoke session, Log Out. |

</details>

<details>
<summary><b>Device Compatibility (13 Profiles)</b></summary>
<br>

| Status | Models | SoC &amp; Notes |
| :--- | :--- | :--- |
| **Hardware Tested** | `JIDU6911` | Qualcomm `IPQ9574`/`9554`, 5x 1 GbE (`QCA8075`), USB 3.0, WCSS 2.4G + `QCN9074` 5G, 512 MB RAM |
| **Hardware Tested** | `JIDU6801` | MediaTek `MT7986A`, 5x 1 GbE (`MT7531`), USB 2.0, `mt7915e` WED, 512 MB RAM, Telpa U-Boot |
| **Untested (RAM-boot first)** | `JIDU6811`, `6711`, `6611`, `6411`, `6111` | Qualcomm `IPQ95xx` (`jidu6711` added in `v3.7.72`, no `v2.2.70` image) |
| **Untested (RAM-boot first)** | `JIDU6101`, `6401`, `6J01` (`6601/6701/6201`) | MediaTek `MT7986A` (`JIDU6101` has swapped chassis LAN labels) |

</details>

<details>
<summary><b>Installation, Upgrade &amp; Rollback</b></summary>
<br>

**First install (UART `115200 8N1` + TFTP `192.168.1.2/24`):**
Back up vendor MTD partitions first (`ART/APPSBL/MFG` on QCOM; `BL2/Factory/FIP/MFG` on MTK). Never use Telpa HTTP failsafe on `JIDU6801`.

```bash
# MediaTek MT7986A (MT7986>)
setenv ipaddr 192.168.1.10; setenv serverip 192.168.1.2
tftpboot 0x46000000 initramfs.itb
fdt addr $(fdtcontroladdr); fdt rm /signature; bootm 0x46000000
# After SSH into 10.0.0.1:
sysupgrade -v -n /tmp/sysupgrade.bin

# Qualcomm IPQ9574 (IPQ9574#)
setenv ipaddr 192.168.1.10; setenv serverip 192.168.1.2
dcache off; icache off; setenv fdt_high; setenv initrd_high
setenv bootargs "console=ttyMSM0,115200n8 earlycon"
tftpboot 0x46000000 initramfs.itb; bootm 0x46000000
# After SSH into 10.0.0.1 (verify exact model first):
sysupgrade -F -v -n /tmp/sysupgrade.bin
```

| Path | Behavior | Action |
| :--- | :--- | :--- |
| **`v2.2.70 -> b78`** | SHA-256 only on `v2.2.70` | Opt-in Beta testers or wait for stable promotion |
| **`b74 -> b78`** | Old overlay pubkey (`c96e12cc5657678b`) masks rotated key (`f1524a45cec5d0d9`) | WebUI **Force Continue** (`b78` refreshes from `/rom`) |
| **`b78 -> b79+`** | New key + optional `.sig` in place | One-click OTA update |
| **Rollback (`b78 -> v2.2.70`)** | Verified `~83s` on `6911` &amp; `6801` | Upload matching `.bin` (Force Continue) or `trap "" HUP` CLI |

BusyBox detached CLI flash (no `nohup`):
```sh
(trap "" HUP; sleep 2; exec /sbin/sysupgrade /tmp/fw.bin) </dev/null >/tmp/su.log 2>&1 &
```

</details>

<details>
<summary><b>Security Checklist &amp; API Reference</b></summary>
<br>

- **First boot actions:** Set a strong `root` password (**Security** / `passwd root`), enable WPA2/WPA3 on `MAXNET-<MAC4>` / `MAXNET-<MAC4>_5G`, confirm country `IN`, keep Samba Guest OFF.
- **Built-in hardening:** `ttyd` disabled at boot (`enable='0'`), `maxnet_token` uses `HttpOnly; SameSite=Strict` (+ `; Secure`), `checkpass.c` PIE/RELRO/`ct_streq`, HSTS/CSP/CSRF guard, `:7682` peer RPC gate, `/cgi-bin/` returns themed `403`, `maxnet_ota_guard` auto-restore.
- **Surface:** `maxnet_wsd` (`82` handlers: `/ws`, `/ws/terminal`, `/api/observatory/*`, `/api/bench/*`, `/api/adblock`, `/api/daypart`, `/api/sessions/activity`, `/files/*`, `/mesh/*`) + `37` CGIs.
- **Pre-auth health (`GET /cgi-bin/health`, exact 8 fields):**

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

</details>

<details>
<summary><b>Build from Source, Known Limits &amp; Licenses</b></summary>
<br>

```bash
python3 scripts/check_headers.py
cd frontend && npm ci && npm run verify && npm run build && cd ..
cd tools/maxnet_wsd && go test ./... && GOOS=linux GOARCH=arm64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o ../../files/usr/bin/maxnet_wsd . && cd ../..
./build_firmware.sh qualcommbe   # or: mediatek
```

- **Known limits:** `b78` stays beta-gated; `JIDU6801` `GPIO_10` VBUS cold-boot test pending; `11` profiles untested in hand; clean installs start with empty root password &amp; open Wi-Fi.
- **Licenses:** Kernel patches &amp; OpenWrt scripts: **GPL-2.0**. DTS: **GPL-2.0 OR MIT / BSD-3-Clause**. Original MaxNet code (`frontend/`, `tools/maxnet_wsd/`, `checkpass.c`, `scripts/`): **MIT** (`© 2026 Mahendra Mali - Max`). Third-party packages (`dufs`, `samba4`, `tailscale`, `dropbear`, `ttyd`) keep upstream licenses.
- **Disclaimer:** Independent community project. Not affiliated with Jio, Reliance, or OpenWrt. Use at your own risk.

</details>

---

<div align="center">

<sub>MaxNet · Unofficial community firmware · <code>ohhmax/maxnet</code> · <code>@the_max_lab</code></sub>

</div>
