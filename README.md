<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maxnet-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/maxnet-logo-light.svg">
  <img src="docs/images/maxnet-logo-dark.svg" alt="MaxNet" width="260">
</picture>

<br>

**Modern OpenWrt firmware for Jio AirFiber IDU routers.**

<br>

<a href="https://ohhmax.github.io/maxnet">
  <img src="https://img.shields.io/badge/OPEN%20PORTAL-ohhmax.github.io-18181B?style=for-the-badge&logo=googlechrome&logoColor=white" alt="MaxNet Portal">
</a>

<br>

<img src="https://img.shields.io/badge/STABLE-v2.2.70-059669?style=flat-square&labelColor=09090B" alt="Stable v2.2.70">
<img src="https://img.shields.io/badge/BETA-v3.7.72-D97706?style=flat-square&labelColor=09090B" alt="Beta v3.7.72">
<img src="https://img.shields.io/badge/OPENWRT-Linux%206.18-27272A?style=flat-square&labelColor=09090B" alt="OpenWrt Linux 6.18">

</div>

<br>

> [!CAUTION]
> Always match your exact `JIDUxxxx` model before flashing. Custom firmware can damage hardware or void warranty. Use at your own risk.

### What is MaxNet?

An unofficial community firmware based on OpenWrt (`Linux 6.18`) for Qualcomm and MediaTek Jio AirFiber IDU routers. Clean, fast, and built to replace locked vendor software.

### What Makes It Different

- **Modern Dashboard:** Adaptive Dark & Light UI with a live network topology map and custom widgets
- **Faster & Smoother:** Pre-tuned BBR, low-latency QoS, CAKE shaping, and built-in online/offline Speed Test
- **USB Multi-WAN:** Plug-and-play phone tethering with failover and load balancing
- **Phone Integration:** Live battery, 5G signal, SMS/OTP viewer, and LAN ADB tools
- **Privacy & VPNs:** Built-in Ad Blocker, Encrypted DNS, Tailscale, Cloudflare Tunnel, and V2Ray
- **Mesh & Modes:** Router, Mesh Node, AP, Repeater, Bridge, and WISP in a few taps
- **USB Storage:** Turn any USB drive into a web cloud and Samba 4 share
- **Safer Updates:** Signed OTA updates, backups, and automatic recovery guard

### Live Benchmarks

Real measurements recorded on `10.0.0.1` (no simulated charts).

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

- **Tested (Qualcomm):** `JIDU6911`
- **Tested (MediaTek):** `JIDU6801`
- **Community (Qualcomm):** `JIDU6811`, `6711`, `6611`, `6411`, `6111`
- **Community (MediaTek):** `JIDU6101`, `6401`, `6J01` (`6601` / `6701` / `6201`)

<sub>Always RAM-boot community profiles before permanent flashing.</sub>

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
<summary><b>First Setup</b></summary>
<br>

1. Connect to LAN or default Wi-Fi (`MAXNET-<MAC4>`)
2. Open `https://10.0.0.1`
3. Set a strong admin password and turn on WPA2/WPA3 right away
4. Public stable is `v2.2.70`; `v3.7.72` is opt-in beta for testers

</details>

<details>
<summary><b>Disclaimer &amp; License</b></summary>
<br>

MaxNet is an independent community project based on OpenWrt. Not affiliated with, endorsed by, or supported by Jio, Reliance, or OpenWrt. Original MaxNet work &copy; 2026 Mahendra Mali (Max) under MIT; OpenWrt and kernel components keep upstream licenses (GPL-2.0 / upstream).

</details>

---

<div align="center">
  <sub>Made by <b>Mahendra Mali (Max)</b> &middot; Community: <code>@the_max_lab</code></sub>
</div>
