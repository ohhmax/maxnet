// MAXNET Router OS — Frontend Multi-Developer Architecture Guide
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

# MAXNET Frontend Architecture

A modular, multi-developer Vite 8 + TypeScript + vanilla ES-module frontend engineered for zero-regression maintainability on low-RAM OpenWrt routers (`<=512 MB` RAM).

## Directory Structure

```text
frontend/src/
├── main.ts                       # Slim boot entry (CSS, templates, MAXNET_UI, engine)
├── app/
│   ├── store.js                  # Shared mutable runtime state (S.*)
│   └── registry.js               # Canonical action registration helper
├── core/
│   ├── ui/primitives.ts          # Single reusable UI component kit (window.MAXNET_UI)
│   ├── maxnet-engine.js          # Barrel orchestrator (boots 25 feature modules in order)
│   ├── maxnet-bridge.js          # Legacy compatibility shim (re-exports)
│   ├── custom-widgets.js         # Custom Home Widget canvas
│   ├── config.js                 # Global constants
│   ├── obs-globe.js              # 3D canvas world globe
│   ├── obs-icons.js              # App/flag/device SVG icons
│   ├── qr.js                     # Pure JS QR generator
│   ├── topo-world-map.js         # 2D topology map projection
│   └── world-map-data.js         # Delta-encoded country polygons (Natural Earth / SoI)
├── features/                     # 25 developer-owned vertical modules
│   ├── 01-core-auth.js           # Auth, RSA-OAEP login, apiFetch, theme, accents
│   ├── 02-settings-shell.js      # SETTINGS_PAGES_META, accordion shell, live validation
│   ├── 03-usb-wan.js             # USB WAN modems, pinning, load balancing, VBUS
│   ├── 04-navigation-search.js   # Popstate back-guard, search, sparklines, fleet matrix
│   ├── 05-topology.js            # Interactive SVG topology, zoom/pan, USB BW SVG
│   ├── 06-clients-dhcp.js        # LAN/DHCP clients, detail views, static leases
│   ├── 07-topology-layers.js     # Recursive tree editor, layer import/export
│   ├── 08-adb-devices.js         # ADB phone telemetry, keys, SMS, calls, apps, files
│   ├── 09-settings-modals.js     # Shared edit/save modal logic & IP/DNS/MAC validators
│   ├── 10-security-sessions.js   # Security policy, firewall, IPv6 P2P, active sessions
│   ├── 11-diagnostics-bench.js   # Ping/route/DNS/whois + 4-phase local speed bench
│   ├── 12-network-pppoe-gaming.js# LAN/WAN interfaces, PPPoE client/server, QoS/gaming
│   ├── 13-storage-dufs-smb.js    # Storage, Dufs WebDAV, Samba SMB
│   ├── 14-notifications-webhooks.js # Alerts center, triggers, webhooks
│   ├── 15-logs-services-packages.js # Syslog/kernel/boot logs, services, package store
│   ├── 16-terminal-cli.js        # Native WebSocket root PTY terminal
│   ├── 17-vpn-suite.js           # Cloudflare Tunnel, V2Ray/Xray, Tailscale/Funnel
│   ├── 18-firmware-backup.js     # Confirm/prompt/toast modals, backup/restore, sysupgrade
│   ├── 19-wifi-repeater.js       # Wi-Fi radios, HE160, repeater, max-10 hotspots
│   ├── 20-edns-hardware-kernel.js# Encrypted DNS (DoT/DoH), LED, GPIO, kernel tuning
│   ├── 21-wifi-radar-webui.js    # Wi-Fi Radar/Universe, copy/timer/escapeHtml, WebUI prefs
│   ├── 22-device-info-health.js  # Device info, 7-day health history, thermals
│   ├── 23-opmode-mesh.js         # 6 router roles, mode switch popup, mesh remote APs
│   ├── 24-daypart-adblock.js     # Main page mode, Daypart scheduler, Ad Blocker
│   └── 25-observatory-monitor.js # Observatory sub-views & live monitor pollers
├── templates/
│   ├── index.ts                  # Deterministic template assembler
│   ├── shell.html                # Login screen, overview/observatory, settings home
│   ├── panels/01..43-*.html      # 43 individual #acc-* settings panels
│   ├── shell-footer.html         # Staged-changes & sticky LAN save bars
│   └── modals/global-modals.html # Shared modal overlays
└── styles/
    ├── index.css                 # Ordered @import master entry (preserves cascade)
    └── 00..10-*.css              # 11 sequential CSS modules (brace-depth verified)
```

## Reusable UI Component Rule (`window.MAXNET_UI`)

Always build new switches, buttons, pills, surface groups, radio rows, segmented tabs, and empty states using **`frontend/src/core/ui/primitives.ts`** (`MAXNET_UI`) instead of hand-coding duplicate markup:

- `MAXNET_UI.renderToggleRow({ id, label, sub, checked, onChange, icon })`
- `MAXNET_UI.renderActionButton({ id, label, variant, size, onClick })`
- `MAXNET_UI.renderStatusPill({ label, tone, mono })`
- `MAXNET_UI.renderSurfaceGroup({ title, rightLabel, content })`
- `MAXNET_UI.renderRadioRow({ id, label, sub, selected, onClick, badge })`
- `MAXNET_UI.renderSegmentedTabs({ id, tabs, activeId, onSelect })`
- `MAXNET_UI.renderEmptyState({ title, sub, icon, actionHtml })`

## Ownership Headers & Verification Commands

Every source file must carry the `MAXNET Router OS` / `Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.` header.

```bash
cd frontend
npm run verify         # Checks duplicate IDs, inline on* exports, Object.assign keys, .map files
npm run check:headers  # Checks copyright headers, sourcemap=false, stripped Go binaries
npm run build          # Type-checks (tsc -b), builds minified + copyright-bannered + .gz bundles
```
