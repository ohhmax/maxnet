<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maxnet-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/maxnet-logo-light.svg">
  <img src="docs/images/maxnet-logo-dark.svg" alt="MaxNet" width="300">
</picture>

**Fast, clean, community OpenWrt firmware for Jio AirFiber IDU routers.**

<p>
  <a href="https://ohhmax.github.io/maxnet"><img src="https://img.shields.io/badge/PORTAL-MAXNET-18181B?style=for-the-badge&logo=googlechrome&logoColor=white" alt="MaxNet Portal"></a>
  <a href="https://github.com/ohhmax/maxnet/releases"><img src="https://img.shields.io/badge/RELEASES-DOWNLOAD-27272A?style=for-the-badge&logo=github&logoColor=white" alt="Releases"></a>
</p>

<p>
  <img src="https://img.shields.io/badge/STABLE-v2.2.70-059669?style=flat-square&labelColor=09090B" alt="Stable v2.2.70">
  <img src="https://img.shields.io/badge/BETA-v3.7.72-D97706?style=flat-square&labelColor=09090B" alt="Beta v3.7.72">
  <img src="https://img.shields.io/badge/BASE-OpenWrt%206.18-27272A?style=flat-square&labelColor=09090B" alt="OpenWrt Linux 6.18">
  <img src="https://img.shields.io/badge/MODELS-13-27272A?style=flat-square&labelColor=09090B" alt="13 Models">
</p>

</div>

---

> [!CAUTION]
> Always match your exact router model (`JIDUxxxx`) before flashing. Use at your own risk.

## What is MaxNet?

**MaxNet** is an unofficial community firmware built on OpenWrt (`Linux 6.18`) for Qualcomm and MediaTek Jio AirFiber IDU routers. It unlocks full control, a modern Dark/Light web dashboard, multi-WAN USB tethering, Android phone integration, mesh/repeater modes, VPNs, and ad blocking without vendor limits.

## Why MaxNet is Different

| Feature | Stock Firmware | Vanilla OpenWrt | MaxNet |
| :--- | :--- | :--- | :--- |
| **Interface** | Basic vendor page | Standard LuCI | Modern Dark/Light UI + live topology |
| **Speed & Latency** | Default settings | Manual tuning | Pre-tuned BBR, low-latency QoS & Speed Test |
| **USB & Multi-WAN** | Basic | Manual setup | Plug-and-play phone tethering, failover & load balancing |
| **Phone Control** | None | None | Live battery, 5G signal, SMS/OTP & remote ADB tools |
| **Modes & Privacy** | Limited | Manual setup | Router, Mesh, Repeater, Ad Blocker, Tailscale, Cloudflare, V2Ray |
| **Updates & Safety** | Forced vendor push | Manual flash | One-click OTA, config backup & auto-restore guard |

## Live Benchmarks

Measured directly on real routers (`10.0.0.1`).

| Router | Test | Result |
| :--- | :--- | :--- |
| **`JIDU6801`** (MediaTek) | Gateway Ping / Jitter | `0.55 ms` / `0.10 ms` |
| **`JIDU6801`** (MediaTek) | DNS Cached / Cold | `0.20 ms` / `67.60 ms` (15/15 OK) |
| **`JIDU6801`** (MediaTek) | `iperf3` 1-Stream (DL / UL) | `931.06` / `935.52 Mbps` |
| **`JIDU6801`** (MediaTek) | `iperf3` 4-Stream (DL / UL) | `937.27` / `943.96 Mbps` |
| **`JIDU6801`** (MediaTek) | 60s Sustained Soak (DL / UL) | `924.84` / `936.10 Mbps` |
| **`JIDU6801`** (MediaTek) | Temp / Available RAM | `34.53°C` / `278.3 MB` |
| **`JIDU6911`** (Qualcomm) | Ethernet Ceiling | `939-942 Mbps` |
| **`JIDU6911`** (Qualcomm) | Routed Phone Path (USB) | `891.44 Mbps` (1P) / `887.43` DL, `452.65` UL (4P) |
| **`JIDU6911`** (Qualcomm) | 5 GHz Wi-Fi (`HE80`, `Mi A3`) | `433 Mbps`, `0%` loss, `8.2 ms` |
| **`JIDU6911`** (Qualcomm) | Live Jio 5G Speed Test | FAST `200.67 / 18.96` · DEEP `292.25 / 21.29 Mbps` |

---

<details>
<summary><b>Screenshots (Dark & Light)</b></summary>
<br>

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
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/tailscale_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/tailscale_light.png"><img src="docs/images/tailscale_dark.png" alt="Tailscale"></picture><br><b>Tailscale</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/smb_storage_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/smb_storage_light.png"><img src="docs/images/smb_storage_dark.png" alt="Storage"></picture><br><b>USB Storage</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/terminal_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/terminal_light.png"><img src="docs/images/terminal_dark.png" alt="Terminal"></picture><br><b>Web Terminal</b></td>
    <td width="50%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/hardware_gestures_dark.png"><source media="(prefers-color-scheme: light)" srcset="docs/images/hardware_gestures_light.png"><img src="docs/images/hardware_gestures_dark.png" alt="Hardware"></picture><br><b>Hardware &amp; LEDs</b></td>
  </tr>
</table>

</details>

<details>
<summary><b>Settings Guide (10 Groups)</b></summary>
<br>

| Group | What You Can Control |
| :--- | :--- |
| **Home Screen** | Switch between Live Topology and Custom Widgets; toggle `Mbps` / `MB/s` and layers |
| **Network & Internet** | Operation Mode (Router, Mesh, AP, Repeater, Bridge, WISP), LAN/WAN, Encrypted DNS, USB Tethering, PPPoE, Gaming QoS |
| **Wireless & Devices** | Dual-band Wi-Fi 6 settings, Connected Device Manager, Android ADB phone dashboard |
| **Monitoring** | Live internet traffic analytics, Device thermals, Performance monitor, LED quiet hours & button gestures |
| **VPN & Remote** | Tailscale (+ Funnel), Cloudflare Tunnel, V2Ray proxy & subscriptions |
| **Security & Controls** | Admin password, HTTPS, Firewall, Ad Blocker, Traffic Rules (quotas & schedules), Activity Log (off by default) |
| **Storage & Software** | USB NAS (Web Cloud + Samba 4), Service Manager, Package Manager |
| **Alerts & Theme** | In-app inbox, Telegram / Discord / `ntfy` webhooks, Event triggers, Dark/Light/Lite UI options |
| **System** | Time & NTP, Speed Test & Diagnostics, Logs, Web Terminal, Updates, Backup/Reset, Help, About |
| **Session** | View and revoke active logins, Sign out |

</details>

<details>
<summary><b>Supported Models</b></summary>
<br>

| Status | Models | Platform |
| :--- | :--- | :--- |
| **Tested** | `JIDU6911` | Qualcomm `IPQ95xx` |
| **Tested** | `JIDU6801` | MediaTek `MT7986A` |
| **Community Profiles** | `JIDU6811`, `6711`, `6611`, `6411`, `6111` | Qualcomm `IPQ95xx` |
| **Community Profiles** | `JIDU6101`, `6401`, `6J01` (`6601/6701/6201`) | MediaTek `MT7986A` |

> Always test community profiles via RAM boot before permanent flashing.

</details>

<details>
<summary><b>First Setup &amp; Updates</b></summary>
<br>

- **Open WebUI:** Connect via LAN or default Wi-Fi (`MAXNET-<MAC4>`) and visit `https://10.0.0.1`.
- **Secure immediately:** Set a strong admin password and enable WPA2/WPA3 on both Wi-Fi bands.
- **Stable vs Beta:** Public stable is `v2.2.70`. Beta builds (`v3.7.72`) are opt-in for testers only.
- **Flashing & Rollback:** Download the exact image and follow the model guide on the MaxNet Portal. Back up your config before upgrading or downgrading.

</details>

<details>
<summary><b>Disclaimer &amp; Credits</b></summary>
<br>

MaxNet is an independent community project based on OpenWrt. It is **not affiliated with, endorsed by, or supported by Jio, Reliance, or OpenWrt**. Flashing custom firmware carries risk of data loss, bricking, or voided warranty. Use at your own risk.

Original MaxNet work © 2026 Mahendra Mali (Max) under MIT; OpenWrt/kernel components keep their respective upstream licenses (GPL-2.0 / upstream).

</details>

---

<div align="center">
  <sub>MaxNet · Community Firmware · <code>ohhmax/maxnet</code> · <code>@the_max_lab</code></sub>
</div>
