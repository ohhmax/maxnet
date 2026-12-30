// MAXNET Router OS — Template Assembler
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import tplPart00 from './shell.html?raw';
import tplPart01 from './panels/01-operation-mode.html?raw';
import tplPart02 from './panels/02-mesh-network.html?raw';
import tplPart03 from './panels/03-network.html?raw';
import tplPart04 from './panels/04-static-leases.html?raw';
import tplPart05 from './panels/05-encrypted-dns.html?raw';
import tplPart06 from './panels/06-usb-wan.html?raw';
import tplPart07 from './panels/07-pppoe.html?raw';
import tplPart08 from './panels/08-pppoe-users.html?raw';
import tplPart09 from './panels/09-wifi.html?raw';
import tplPart10 from './panels/10-notifications.html?raw';
import tplPart11 from './panels/11-webhooks.html?raw';
import tplPart12 from './panels/12-event-triggers.html?raw';
import tplPart13 from './panels/13-topo-layers.html?raw';
import tplPart14 from './panels/14-widget-library.html?raw';
import tplPart15 from './panels/15-lan-clients.html?raw';
import tplPart16 from './panels/16-gaming.html?raw';
import tplPart17 from './panels/17-sys-info.html?raw';
import tplPart18 from './panels/18-device-info.html?raw';
import tplPartAbout from './panels/44-about.html?raw';
import tplPart19 from './panels/19-tailscale.html?raw';
import tplPart20 from './panels/20-cloudflare.html?raw';
import tplPart21 from './panels/21-v2ray.html?raw';
import tplPart22 from './panels/22-v2ray-sub.html?raw';
import tplPart23 from './panels/23-vpn.html?raw';
import tplPart24 from './panels/24-services.html?raw';
import tplPart25 from './panels/25-adb-device.html?raw';
import tplPart26 from './panels/26-smb-storage.html?raw';
import tplPart27 from './panels/27-security.html?raw';
import tplPart28 from './panels/28-firewall.html?raw';
import tplPart29 from './panels/29-diagnostics.html?raw';
import tplPart30 from './panels/30-diag-output.html?raw';
import tplPart32 from './panels/32-firmware.html?raw';
import tplPart33 from './panels/33-maintenance.html?raw';
import tplPart34 from './panels/34-system-time.html?raw';
import tplPart35 from './panels/35-logs.html?raw';
import tplPart36 from './panels/36-sessions.html?raw';
import tplPartActLog from './panels/45-activity-log.html?raw';
import tplPart37 from './panels/37-packages.html?raw';
import tplPart38 from './panels/38-terminal-cli.html?raw';
import tplPart39 from './panels/39-webui.html?raw';
import tplPart40 from './panels/40-adblock.html?raw';
import tplPart41 from './panels/41-daypart.html?raw';
import tplPart42 from './panels/42-live-traffic.html?raw';
import tplPart43 from './panels/43-perf-monitor.html?raw';
import tplPart44 from './shell-footer.html?raw';
import tplPart45 from './modals/global-modals.html?raw';

export const templatesHtml: string = [tplPart00, tplPart01, tplPart02, tplPart03, tplPart04, tplPart05, tplPart06, tplPart07, tplPart08, tplPart09, tplPart10, tplPart11, tplPart12, tplPart13, tplPart14, tplPart15, tplPart16, tplPart17, tplPart18, tplPartAbout, tplPart19, tplPart20, tplPart21, tplPart22, tplPart23, tplPart24, tplPart25, tplPart26, tplPart27, tplPart28, tplPart29, tplPart30, tplPart32, tplPart33, tplPart34, tplPart35, tplPart36, tplPartActLog, tplPart37, tplPart38, tplPart39, tplPart40, tplPart41, tplPart42, tplPart43, tplPart44, tplPart45].join('');
export default templatesHtml;
