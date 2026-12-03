<div align="center">

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/maxnet-logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/maxnet-logo-light.svg">
  <img alt="MAXNET" src="docs/images/maxnet-logo-dark.svg" width="440">
</picture>

<br><br>

**OpenWrt Linux 6.18 Router OS for JioRouter AX6000 & AirFiber IDU**  
Unlock full hardware speed, Multi-USB Hub virtual networking, recursive Mesh topology, and zero-telemetry root control.

<br>

[![Release](https://img.shields.io/github/v/release/ohhmax/maxnet?style=flat-square&color=111111&labelColor=000000&label=Release)](https://github.com/ohhmax/maxnet/releases/latest)
[![Kernel](https://img.shields.io/badge/Kernel-Linux%206.18-111111?style=flat-square&labelColor=000000)](https://github.com/ohhmax/maxnet/releases/latest)
[![Wi-Fi](https://img.shields.io/badge/Wireless-Wi--Fi%206%20AX6000-111111?style=flat-square&labelColor=000000)](https://ohhmax.github.io/maxnet/)
[![License](https://img.shields.io/github/license/ohhmax/maxnet?style=flat-square&color=111111&labelColor=000000&label=License)](LICENSE)
[![Stars](https://img.shields.io/github/stars/ohhmax/maxnet?style=flat-square&color=111111&labelColor=000000&label=Stars)](https://github.com/ohhmax/maxnet/stargazers)

<br>

[Web Portal](https://ohhmax.github.io/maxnet/) &nbsp;|&nbsp; [Screenshots Folder](docs/images/) &nbsp;|&nbsp; [Releases](https://github.com/ohhmax/maxnet/releases/latest) &nbsp;|&nbsp; [Flashing Guide](https://ohhmax.github.io/maxnet/#guide)

</div>

---

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Mesh &amp; Live Topology</strong><br>
      <sub>Automatic controller/node Mesh discovery, recursive AP/Wi-Fi vs LAN port client mapping, instant RAM topology caching, and <code>.lan</code> / <code>.local</code> name resolution.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>Multi-USB Hub &amp; ADB Engine</strong><br>
      <sub>Every phone or 5G modem plugged into a USB hub receives a dedicated <code>10.200.0.x</code> virtual IP with full port access and direct <code>adb connect</code> over LAN.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Multi-WAN &amp; Low Latency</strong><br>
      <sub>Sub-second failover across fiber WAN and up to 6 USB cellular links (<code>RNDIS</code>, <code>CDC-NCM</code>, <code>QMI</code>, <code>MBIM</code>) with BBR, <code>fq_codel</code>, and CAKE SQM.</sub>
    </td>
    <td width="50%" valign="top">
      <strong>Clean Root Control</strong><br>
      <sub>Zero carrier telemetry or locked provisioning. Lightweight dark/light WebUI, browser root terminal, Samba 4 USB NAS, Tailscale VPN, and encrypted SSH.</sub>
    </td>
  </tr>
</table>

<br>

<details>
<summary><strong>WebUI Screenshots Gallery &nbsp;(docs/images/)</strong></summary>
<br>

Browse the full light, dark, desktop, and mobile capture archive in the [`docs/images/`](docs/images/) folder or view them interactively in the [Web Portal](https://ohhmax.github.io/maxnet/).

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/images/desktop_dark.png"><img src="docs/images/desktop_dark.png" alt="Live Topology & Telemetry Dock"></a>
      <br><sub><strong>Live Topology &amp; Telemetry Dock</strong></sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/images/settings_hub_dark.png"><img src="docs/images/settings_hub_dark.png" alt="Settings Hub & Search"></a>
      <br><sub><strong>Settings Hub &amp; Search</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/images/adb_device_dark.png"><img src="docs/images/adb_device_dark.png" alt="ADBMAX Phone & SMS Console"></a>
      <br><sub><strong>ADBMAX Phone &amp; SMS Console</strong></sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/images/usb_wan_dark.png"><img src="docs/images/usb_wan_dark.png" alt="USB WAN Multi-Link Failover"></a>
      <br><sub><strong>Multi-USB WAN Failover</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/images/wifi_settings_dark.png"><img src="docs/images/wifi_settings_dark.png" alt="Wi-Fi 6 Radio Management"></a>
      <br><sub><strong>Wi-Fi 6 (160 MHz) &amp; Roaming</strong></sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/images/tailscale_dark.png"><img src="docs/images/tailscale_dark.png" alt="Tailscale Mesh VPN"></a>
      <br><sub><strong>Tailscale WireGuard Mesh VPN</strong></sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/images/smb_storage_dark.png"><img src="docs/images/smb_storage_dark.png" alt="Samba 4 USB Storage"></a>
      <br><sub><strong>Samba 4 Network Storage</strong></sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/images/terminal_dark.png"><img src="docs/images/terminal_dark.png" alt="Embedded Root Web Terminal"></a>
      <br><sub><strong>Embedded Root Web Terminal</strong></sub>
    </td>
  </tr>
</table>

</details>

<details>
<summary><strong>What MAXNET Does &nbsp;(Core Features)</strong></summary>
<br>

1. **Recursive Mesh Topology & Operation Modes**
   - Unifies `Router`, `Mesh Node`, `Access Point`, `Repeater`, and `Bridge` modes with 802.11r/k/v fast roaming.
   - Maps hierarchical Mesh APs and accurately separates Mesh Wi-Fi devices from main router LAN ports.
   - Serves cached topology snapshots directly from RAM for millisecond WebUI loads without CPU spikes.
   - Resolves LAN hosts cleanly over `dnsmasq` (`.lan`) and Avahi mDNS (`.local`).

2. **Multi-USB Hub Virtual IP & ADB Multiplexer**
   - Supports simultaneous Android tethering and 5G dongles (`RNDIS`, `CDC-NCM`, `CDC-Ether`, `QMI`, `MBIM`, `RMNET`) across USB hubs.
   - Assigns each connected USB device a unique virtual IP in `10.200.0.1`..`10.200.0.64` with full TCP/UDP access via `nftables` `1:1 DNAT`.
   - Built-in ADB TCP multiplexer (`:15600`) lets LAN computers run `adb connect 10.200.0.1:5555` directly, alongside handset battery, signal, and SMS tools in the WebUI.

3. **Platform-Tuned Offload, Wi-Fi 6 & SQM**
   - **MediaTek Filogic 830 (`MT7986A`):** Enables hardware PPE flow offload, Wireless Ethernet Dispatch (`WED`), and `bridger` acceleration for gigabit wired/wireless throughput.
   - **Qualcomm IPQ95xx:** Pairs 4x Cortex-A73 cores with `nf_flow_table` + `shortcut-fe` software offload, EDMA interrupt mitigation, and `ath11k frame_mode=2`.
   - **Low-Latency Stack:** Built-in `tcp_bbr`, `fq_codel`, and selectable `CAKE` SQM bufferbloat control plus `256 MB` `zstd` ZRAM for 512 MB stability.

4. **Storage, VPN, Alerts & Hardware Controls**
   - Auto-mounts `EXT4`, `F2FS`, `exFAT`, `NTFS`, and `FAT32` USB drives to `\\10.0.0.1\Pendrive` (`smb.lan`, `disk.lan`) via Samba 4 when enabled.
   - Includes Tailscale subnet router/exit-node support, 30-day traffic accounting, custom physical button gestures, night LED scheduling, and Telegram/Discord/ntfy alerts.

</details>

<details>
<summary><strong>Supported Hardware &amp; Specifications</strong></summary>
<br>

### Qualcomm IPQ95xx Family

| Model | SoC Platform | RAM | Flash | Ethernet | Wireless (Wi-Fi 6 AX6000) | USB | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `JIDU6911` | `IPQ9554` / `qcom,ipq9574` | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075`) | Internal `WCSS` 2.4G + PCIe `QCN9074` 5G | USB 3.0 (`5 Gbps`) | Supported |
| `JIDU6811` | `IPQ9554` / `qcom,ipq9574` | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075`) | Internal `WCSS` 2.4G + PCIe `QCN9074` 5G | USB 3.0 (`5 Gbps`) | Supported |
| `JIDU6611` | `IPQ9554` | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075`) | Internal `WCSS` 2.4G + PCIe `QCN9074` 5G | USB 3.0 (`5 Gbps`) | Supported |
| `JIDU6411` | `IPQ9554` | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075`) | Internal `WCSS` 2.4G + PCIe `QCN9074` 5G | USB 3.0 (`5 Gbps`) | Supported |
| `JIDU6111` | `IPQ9554` | 512 MB DDR4 | 256 MB SPI-NAND | 5x 1 GbE (`QCA8075`) | Internal `WCSS` 2.4G + PCIe `QCN9074` 5G | USB 3.0 (`5 Gbps`) | Supported |

### MediaTek Filogic 830 Family

| Model | SoC Platform | RAM | Flash | USB | Wireless (Wi-Fi 6 AX6000) | Ethernet / Offload | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `JIDU6J01` | `MT7986A` | 512 MB DDR | 256 MB SPI-NAND | USB 2.0 (`480 Mbps`) | Integrated `MT7986` 2.4G + 5G | 5x 1 GbE (`MT7531`), PPE + WED | Supported |
| `JIDU6601` / `6701` / `6201` | `MT7986A` (Unified `jidu6j01`) | 512 MB DDR | 256 MB SPI-NAND | USB 2.0 (`480 Mbps`) | Integrated `MT7986` 2.4G + 5G | 5x 1 GbE (`MT7531`), PPE + WED | Supported |
| `JIDU6401` | `MT7986A` | 512 MB DDR | 256 MB SPI-NAND | USB 2.0 (`480 Mbps`) | Integrated `MT7986` 2.4G + 5G | 5x 1 GbE (`MT7531`), PPE + WED | Supported |
| `JIDU6101` | `MT7986A` | 512 MB DDR | 256 MB SPI-NAND | USB 2.0 (`480 Mbps`) | Integrated `MT7986` 2.4G + 5G | 5x 1 GbE (`MT7531`), PPE + WED | Supported |
| `JIDU6801` | `MT7986A` | 512 MB DDR | 256 MB SPI-NAND | USB 2.0 (`480 Mbps`) | Integrated `MT7986` 2.4G + 5G | 5x 1 GbE (`MT7531`), PPE + WED | Experimental (Telpa U-Boot) |

> [!NOTE]
> **Hardware Truth:** All supported models use `5x 1 GbE` external ports (`wan` + `lan1`..`lan4`). MediaTek boards expose `USB 2.0` (`480 Mbps`) while Qualcomm boards expose `USB 3.0` (`5 Gbps`). On Qualcomm `IPQ95xx` (Linux `6.18`), routing runs with software flow offload (`nf_flow_table` + `shortcut-fe`) and `90C` thermal trips; on `MT7986A`, hardware `PPE` + `WED` handles line-rate switching.

</details>

<details>
<summary><strong>Default Access &amp; Security Hardening</strong></summary>
<br>

| Service / Parameter | Default Setting | Notes |
| :--- | :--- | :--- |
| Router Gateway / WebUI | `http://10.0.0.1` (`/24`) | `MAXNET.lan`, `MAXNET.local` (`10.0.0.100`..`249` DHCP) |
| USB / ADB Virtual Subnet | `10.200.0.1`..`10.200.0.64` | e.g. `adb connect 10.200.0.1:5555` |
| Default Wi-Fi SSIDs | `MAXNET` (2.4 GHz) / `MAXNET-5G` (5 GHz) | Open (`encryption=none`) on clean factory boot |
| SSH Access | `ssh root@10.0.0.1` | Bound strictly to `lan` |
| Web Terminal | `http://10.0.0.1:7681` | Bound strictly to `@lan` |
| USB File Share | `\\10.0.0.1\Pendrive` | `smb.lan` / `disk.lan` (disabled until enabled in UI) |

> [!CAUTION]
> **First-Boot Hardening:** Clean factory installs start with open Wi-Fi and an empty `root` password on LAN for quick bench setup. Lock your router immediately after first boot:
>
> 1. Set root password: `passwd root`
> 2. Disable or secure `ttyd`: `uci set ttyd.@ttyd[0].enable='0' && uci commit ttyd && /etc/init.d/ttyd stop`
> 3. Enable WPA2/WPA3 on both radios:
>    ```bash
>    uci set wireless.default_radio0.encryption='sae-mixed' && uci set wireless.default_radio0.key='StrongPassphraseHere'
>    uci set wireless.default_radio1.encryption='sae-mixed' && uci set wireless.default_radio1.key='StrongPassphraseHere'
>    uci commit wireless && wifi reload
>    ```
> 4. Add SSH keys to `/etc/dropbear/authorized_keys` and disable password SSH if desired.

</details>

<details>
<summary><strong>Installation, RAM Boot &amp; Troubleshooting</strong></summary>
<br>

### Upgrade from OpenWrt / MAXNET
Download the matching `sysupgrade.bin` from [GitHub Releases](https://github.com/ohhmax/maxnet/releases/latest) and verify its SHA-256 checksum against `sha256sums`:

```bash
# Qualcomm example (add -n before /tmp/fw.bin to wipe config)
scp -O maxnet-jidu6911-sysupgrade.bin root@10.0.0.1:/tmp/fw.bin
ssh root@10.0.0.1 "sysupgrade -T /tmp/fw.bin && sysupgrade -v /tmp/fw.bin"
```

```bash
# MediaTek example (add -n before /tmp/fw.bin to wipe config)
scp -O maxnet-jidu6801-sysupgrade.bin root@10.0.0.1:/tmp/fw.bin
ssh root@10.0.0.1 "sysupgrade -T /tmp/fw.bin && sysupgrade -v /tmp/fw.bin"
```

### First-Time Flash from Stock OEM Firmware
* Back up OEM calibration and bootloader partitions (`0:ART` / `MFG` on Qualcomm; `Factory` / `BL2` / `MFG` on MediaTek).
* Test non-destructively in RAM first using `maxnet-jidu6911-initramfs.itb` or `maxnet-jidu6801-initramfs.itb` over UART TFTP (`192.168.1.2` -> `0x46000000`).
* On MediaTek **JIDU6801** (Telpa U-Boot), never use the stock U-Boot HTTP failsafe page (`Synchronous Abort`). Always strip `/signature` during serial TFTP RAM boot and follow the [Interactive Flashing Guide](https://ohhmax.github.io/maxnet/#guide).

### Quick Troubleshooting
* **WebUI unreachable:** Ensure your client is in `10.0.0.0/24` connected to `lan1`..`lan4` or `MAXNET` Wi-Fi (not the `wan` port).
* **USB / ADB missing on `10.200.0.x`:** Confirm USB debugging prompt is accepted on the phone and inspect `dmesg` or the WebUI ADB panel.

</details>

---

<div align="center">

Developed by **Mahendra Mali (Max)** &nbsp;|&nbsp; [Web Portal](https://ohhmax.github.io/maxnet/) &nbsp;|&nbsp; [System Audit](docs/audit_reports/2026-11-17_system_audit.md) &nbsp;|&nbsp; [MIT License](LICENSE)

</div>
