<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maxnet-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/maxnet-logo-light.svg">
  <img src="docs/images/maxnet-logo-dark.svg" alt="MaxNet" width="420">
</picture>

<br>

<a href="https://ohhmax.github.io/maxnet">
  <img src="https://img.shields.io/badge/OPEN%20PORTAL-ohhmax.github.io-18181B?style=for-the-badge&logo=googlechrome&logoColor=white" alt="MaxNet Portal">
</a>
<a href="https://t.me/the_max_lab">
  <img src="https://img.shields.io/badge/TELEGRAM-%40the__max__lab-27272A?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram">
</a>

<br>

<img src="https://img.shields.io/badge/STABLE-v3.7.72-059669?style=flat-square&labelColor=09090B" alt="Stable v3.7.72">
<img src="https://img.shields.io/badge/OPENWRT-Linux%206.18-27272A?style=flat-square&labelColor=09090B" alt="OpenWrt Linux 6.18">

</div>

<br>

### What is MaxNet?

A fast, clean community firmware built on OpenWrt (`Linux 6.18`) for Qualcomm and MediaTek Jio AirFiber IDU routers. Designed for speed, simplicity, and full control from both mobile and desktop.

### Highlights

- **Modern Dashboard:** Adaptive Dark & Light UI with a live network topology map and custom widgets
- **Speed & Low Latency:** Pre-tuned BBR, CAKE QoS, and built-in online/offline Speed Test
- **USB Multi-WAN:** Plug-and-play phone tethering with failover and load balancing
- **Phone Integration:** Live battery, 5G signal, SMS/OTP viewer, and LAN ADB tools
- **Privacy & VPNs:** Built-in Ad Blocker, Encrypted DNS, Tailscale, Cloudflare Tunnel, and V2Ray
- **Mesh & Modes:** Router, Mesh Node, AP, Repeater, Bridge, and WISP in a few taps
- **USB Storage:** Turn any USB drive into a web cloud and Samba 4 share
- **Smart Updates:** One-click OTA updates with backups and automatic recovery guard

### Live Benchmarks

Real measurements recorded on `10.0.0.1`.

<details open>
<summary><b><code>JIDU6801</code> &middot; MediaTek MT7986A</b></summary>
<br>

- **1-Stream `iperf3`:** `931.06` DL / `935.52` UL Mbps
- **4-Stream `iperf3`:** `937.27` DL / `943.96` UL Mbps
- **60s Soak (4P):** `924.84` DL / `936.10` UL Mbps
- **Gateway Ping / Jitter:** `0.55 ms` / `0.10 ms`
- **DNS Cached / Cold:** `0.20 ms` / `67.60 ms` (`15/15` OK)
- **Thermals / Avail RAM:** `34.53°C` avg / `278.3 MB` avg

</details>

<details>
<summary><b><code>JIDU6911</code> &middot; Qualcomm IPQ9574</b></summary>
<br>

- **Ethernet Ceiling:** `939-942 Mbps`
- **Routed Phone (USB):** `891.44 Mbps` (1P) / `887.43` DL, `452.65` UL (4P)
- **5 GHz Wi-Fi (`HE80`, `Mi A3`):** `433 Mbps`, `0%` loss, `8.2 ms` avg
- **Live Jio 5G Speed Test:** FAST `200.67 / 18.96` &middot; DEEP `292.25 / 21.29 Mbps`

</details>

### Preview (Dark & Light)

<details>
<summary><b>Core Screens (Topology, Settings, Speed Test, QoS, Ad Blocker, About)</b></summary>
<br>

<p align="center"><b>Topology</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/desktop_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/desktop_light.png">
  <img src="docs/images/desktop_dark.png" alt="Topology" width="100%">
</picture>

<p align="center"><b>Settings Hub</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/settings_hub_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/settings_hub_light.png">
  <img src="docs/images/settings_hub_dark.png" alt="Settings Hub" width="100%">
</picture>

<p align="center"><b>Speed Test</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/speed_test_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/speed_test_light.png">
  <img src="docs/images/speed_test_dark.png" alt="Speed Test" width="100%">
</picture>

<p align="center"><b>Gaming &amp; QoS</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/gaming_qos_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/gaming_qos_light.png">
  <img src="docs/images/gaming_qos_dark.png" alt="Gaming and QoS" width="100%">
</picture>

<p align="center"><b>Ad Blocker</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/adblock_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/adblock_light.png">
  <img src="docs/images/adblock_dark.png" alt="Ad Blocker" width="100%">
</picture>

<p align="center"><b>About</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/about_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/about_light.png">
  <img src="docs/images/about_dark.png" alt="About MaxNet" width="100%">
</picture>

</details>

<details>
<summary><b>More Screens (Traffic Rules, Activity Log, USB WAN, ADB, Wi-Fi, VPN, Storage, Terminal)</b></summary>
<br>

<p align="center"><b>Traffic Rules</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/daypart_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/daypart_light.png">
  <img src="docs/images/daypart_dark.png" alt="Traffic Rules" width="100%">
</picture>

<p align="center"><b>Activity Log</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/activity_log_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/activity_log_light.png">
  <img src="docs/images/activity_log_dark.png" alt="Activity Log" width="100%">
</picture>

<p align="center"><b>USB Multi-WAN</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/usb_wan_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/usb_wan_light.png">
  <img src="docs/images/usb_wan_dark.png" alt="USB Multi-WAN" width="100%">
</picture>

<p align="center"><b>ADB Devices</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/adb_device_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/adb_device_light.png">
  <img src="docs/images/adb_device_dark.png" alt="ADB Devices" width="100%">
</picture>

<p align="center"><b>Wi-Fi Settings</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/wifi_settings_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/wifi_settings_light.png">
  <img src="docs/images/wifi_settings_dark.png" alt="Wi-Fi Settings" width="100%">
</picture>

<p align="center"><b>Tailscale</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/tailscale_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/tailscale_light.png">
  <img src="docs/images/tailscale_dark.png" alt="Tailscale" width="100%">
</picture>

<p align="center"><b>USB Storage</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/smb_storage_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/smb_storage_light.png">
  <img src="docs/images/smb_storage_dark.png" alt="USB Storage" width="100%">
</picture>

<p align="center"><b>Web Terminal</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/terminal_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/terminal_light.png">
  <img src="docs/images/terminal_dark.png" alt="Web Terminal" width="100%">
</picture>

<p align="center"><b>Update</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/firmware_upgrade_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/firmware_upgrade_light.png">
  <img src="docs/images/firmware_upgrade_dark.png" alt="Update" width="100%">
</picture>

<p align="center"><b>Hardware &amp; LEDs</b></p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hardware_gestures_dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/hardware_gestures_light.png">
  <img src="docs/images/hardware_gestures_dark.png" alt="Hardware and LEDs" width="100%">
</picture>

</details>

### Quick Info

<details>
<summary><b>Supported Models (13)</b></summary>
<br>

- **Qualcomm:** `JIDU6911`, `JIDU6811`, `JIDU6711`, `JIDU6611`, `JIDU6411`, `JIDU6111`
- **MediaTek:** `JIDU6801`, `JIDU6401`, `JIDU6101`, `JIDU6J01` (`6601` / `6701` / `6201`)

</details>

<details>
<summary><b>Settings Groups (10)</b></summary>
<br>

1. **Home Screen** &middot; Topology, Widgets, `Mbps` / `MB/s` toggle
2. **Network & Internet** &middot; Modes, LAN/WAN, DNS, USB Tethering, PPPoE, QoS
3. **Wireless & Devices** &middot; Wi-Fi 6, Device Manager, ADB Devices
4. **Monitoring** &middot; Live Traffic, Thermals, Perf Monitor, LEDs &amp; Buttons
5. **VPN & Remote** &middot; Tailscale, Cloudflare, V2Ray
6. **Security & Controls** &middot; Password, HTTPS, Firewall, Ad Blocker, Traffic Rules, Activity Log
7. **Storage & Software** &middot; USB Storage, Services, Packages
8. **Alerts & Theme** &middot; Notifications, Webhooks, Triggers, Dark/Light/Lite UI
9. **System** &middot; Time, Diagnostics, Logs, Terminal, Update, Backup, Help, About
10. **Session** &middot; Active logins &amp; Sign out

</details>

<details>
<summary><b>Getting Started</b></summary>
<br>

1. Pick your exact router model on the MaxNet Portal
2. Connect via LAN or Wi-Fi (`MAXNET-<MAC4>`) and open `https://10.0.0.1`
3. Set your admin password and WPA2/WPA3 Wi-Fi security
4. Stay current with one-click stable updates (`v3.7.72`)

</details>

<details>
<summary><b>Credits &amp; License</b></summary>
<br>

MaxNet is an independent community project based on OpenWrt, not affiliated with Jio, Reliance, or OpenWrt. Original MaxNet work &copy; 2026 Mahendra Mali (Max) under MIT; OpenWrt and kernel components follow upstream licenses (GPL-2.0 / upstream).

</details>

### Help &amp; Support

MaxNet is built and maintained independently on real test routers. If it powers your network or saves you time, your contribution directly funds testing hardware, server costs, and future releases.

**UPI** (tap to copy)

```text
9824584454@ybl
```

- **Community &amp; Help:** [Telegram `@the_max_lab`](https://t.me/the_max_lab)
- **Portal &amp; Guides:** [ohhmax.github.io/maxnet](https://ohhmax.github.io/maxnet)

---

<div align="center">
  <sub>Made by <b>Mahendra Mali (Max)</b> &middot; MaxNet</sub>
</div>
