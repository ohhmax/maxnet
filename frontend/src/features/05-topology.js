// MAXNET Router OS — Network Topology & USB BW SVG
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { TOPO_MAP_H, TOPO_MAP_W, getTopoWorldSvgData, projectTopoWorld } from '../core/topo-world-map.js';
import { apiFetch, fmtUrlHost, safeHttpUrl } from './01-core-auth.js';
import { getRoleDisplayLabel, openSettingPage, resetSettingsScroll, updateSettingsPageActions } from './02-settings-shell.js';
import { drawTrafficSparkline, fetchData, fmtBytes, getTempColor, getUsageColor, renderFleetMatrix, renderMultiLinkMerger, switchTab, toggleAccordion } from './04-navigation-search.js';
import { openDhcpClientDetail, renderClientsCards } from './06-clients-dhcp.js';
import { fetchTopologyLayers, getTopologyDiscoveryMode, normalizeTopologyTree, renderTopologyLayersUI, renderTopologyPreferencesUI, syncRealClientsToTopology } from './07-topology-layers.js';
import { clearLocalRebootPendingState, updateRebootTopbarBadge, updateStagedChangesTopbar } from './09-settings-modals.js';
import { checkSystemAlerts } from './14-notifications-webhooks.js';
import { fetchSmbConfig } from './17-vpn-suite.js';
import { showToast } from './18-firmware-backup.js';
import { escapeHtml } from './21-wifi-radar-webui.js';
import { computeRgbLedState } from './22-device-info-health.js';
import { formatBackhaulLabel } from './23-opmode-mesh.js';
import { renderTopologyOperationsLegend } from './24-daypart-adblock.js';

export function formatUptimeWithSec(sec) {
      if (sec === undefined || sec === null || isNaN(sec) || sec <= 0) return "--";
      const s = Math.floor(sec);
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sc = s % 60;
      if (d > 0) return `${d}d ${h}h ${m}m ${sc}s`;
      return `${h}h ${m}m ${sc}s`;
    }

export function getLiveMobUptime() {
      if (window._mobUptimeBase && window._mobUptimeTs) {
        const elapsed = Math.floor((Date.now() - window._mobUptimeTs) / 1000);
        return formatUptimeWithSec(window._mobUptimeBase + elapsed);
      }
      const mob = (window._lastDataCache && window._lastDataCache.mobile) || {};
      return mob.uptime || "--";
    }

export function getLiveRtrUptime() {
      if (window._rtrUptimeBase && window._rtrUptimeTs) {
        const elapsed = Math.floor((Date.now() - window._rtrUptimeTs) / 1000);
        return formatUptimeWithSec(window._rtrUptimeBase + elapsed);
      }
      const rtr = (window._lastDataCache && window._lastDataCache.router) || {};
      return rtr.uptime || "--";
    }

export function renderTooltipContent(nodeType, modemIndex) {
      const d = window._lastDataCache || {};
      const tt = document.getElementById('topoHoverTooltip');
      if (!tt) return;

      const lanMacs = {
        1: "22:6b:36:eb:30:fd",
        2: "fe:b9:67:67:68:51",
        3: "f2:fc:8e:af:33:47",
        4: "16:be:81:63:99:91"
      };

      let iconSvg = '';
      let title = '';
      let sub = '';
      let badgeHtml = '';
      let gridHtml = '';
      let isStorageNode = false;
      let isSmbUpNode = false;

      if (nodeType === 'modem') {
        const mob = d.mobile || {};
        const usbDevs = Array.isArray(d.usb_devices) ? d.usb_devices : [];
        const currentLanIp = (d.network && d.network.lan_ip) || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '10.0.0.1';
        const dev = (S.bwLinks && S.bwLinks[modemIndex] && S.bwLinks[modemIndex].deviceData) || usbDevs[modemIndex] || (modemIndex === 0 && mob.connected ? {
          model: mob.model,
          is_wan: true,
          ip: mob.lan_ip || mob.ip || currentLanIp,
          adb_enabled: true,
          has_sim: mob.has_sim !== false,
          battery_pct: (mob.battery && mob.battery.level) || null,
          operator: (mob.cellular && mob.cellular.operator) || '--',
          band: (mob.cellular && mob.cellular.band) || '--',
          rsrp_dbm: (mob.cellular && mob.cellular.rsrp_dbm !== undefined) ? mob.cellular.rsrp_dbm : null,
          standard: 'USB 3.0',
          speed_mbps: 5000,
          port: 3
        } : null);

        const slotNum = (modemIndex !== undefined ? modemIndex : 0) + 1;
        iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="5" y="2" width="14" height="20" rx="3"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>';

        if (dev) {
          const isStorage = (dev.device_type === 'ssd' || dev.device_type === 'pendrive' || dev.device_type === 'storage' || dev.has_storage);
          title = escapeHtml(dev.hostname || dev.model || (isStorage ? 'USB-Storage' : `Modem ${slotNum}`));
          let devTypeLabel = 'Phone';
          if (dev.device_type === 'ssd') devTypeLabel = 'NVMe SSD';
          else if (dev.device_type === 'pendrive' || dev.device_type === 'storage' || dev.has_storage) devTypeLabel = 'USB Flash Drive';
          sub = escapeHtml(dev.model || devTypeLabel);

          if (isStorage) {
            iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><path d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="7" cy="14" r="1"/><line x1="12" y1="14" x2="16" y2="14"/></svg>';
            badgeHtml = '<span style="display:inline-block; padding:2px 6px; font-size:9px; font-weight:700; font-family:var(--font-mono); border-radius:4px; background:rgba(16,185,129,0.12); color:#10b981; border:1px solid rgba(16,185,129,0.3);">HIGH-SPEED SMB</span>';

            const virtIp = dev.virtual_ip || currentLanIp;
            const capStr = (dev.total_space && dev.total_space !== '--') ? `${dev.total_space} (${dev.free_space || '0'} free)` : 'Ready (Standby)';
            const mountStr = dev.mount_point || '/mnt/storage';
            const isSmbUp = dev.smb_running !== false;
            isStorageNode = true;
            isSmbUpNode = isSmbUp;
            const smbStatusText = isSmbUp ? 'Online (io_uring)' : 'Stopped';
            const smbStatusColor = isSmbUp ? '#10b981' : '#71717a';

            gridHtml = `
              <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Hostname</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(dev.hostname || 'storage-Disk-2-0.lan')}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">LAN Access IP</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(virtIp)}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Mount Point</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(mountStr)} (${dev.mounted ? 'Mounted' : 'Standby'})</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Disk Capacity</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(capStr)}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">USB Port & Standard</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">Port ${escapeHtml(String(dev.port || slotNum))} · ${escapeHtml(dev.standard || 'USB 2.0')}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Link Standard</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${dev.standard === 'USB 3.0' ? '5 Gbps (SuperSpeed)' : '480 Mbps (HighSpeed)'}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; grid-column:span 2;">
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div>
                      <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Network Share Path</span>
                      <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">\\\\${escapeHtml(virtIp)}\\${escapeHtml(dev.share_name || 'Pendrive')}</strong>
                    </div>
                    <div style="text-align:right;">
                      <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">SMB Service</span>
                      <strong style="font-size:11px; font-family:var(--font-mono); color:${smbStatusColor}; margin-top:2px; display:block;">${smbStatusText}</strong>
                    </div>
                  </div>
                </div>
              </div>
              <div style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border-sub, rgba(255,255,255,0.06)); display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <button class="mh-btn ${isSmbUp ? 'btn-ghost' : ''}" onclick="toggleSmbService(event)" style="font-size:10px; padding:4px 10px; font-family:var(--font-mono); height:26px; min-height:unset;">
                  ${isSmbUp ? 'STOP SMB' : 'START SMB'}
                </button>
                <button class="mh-btn btn-ghost" onclick="openSmbSettings(event)" style="font-size:10px; padding:4px 10px; font-family:var(--font-mono); height:26px; min-height:unset;">
                  MORE SETTINGS &rarr;
                </button>
              </div>
            `;
          } else {
            const devStatus = dev.status || (dev.is_wan ? 'online' : 'online');
            let statusColor = '#10b981';
            let statusText = 'Online';
            if (devStatus === 'blocked') {
              statusColor = '#ef4444';
              statusText = 'Blocked';
            } else if (devStatus === 'offline') {
              statusColor = '#71717a';
              statusText = 'Offline';
            }

            const hasNet = dev.has_internet !== false;
            const netStatusColor = hasNet ? '#10b981' : '#ef4444';
            const netStatusText = dev.internet_status || (hasNet ? 'Online' : 'No Internet');

            let modes = [];
            if (dev.has_tethering) modes.push('TETHERING');
            if (dev.adb_status === 'unauthorized') {
              modes.push('ADB (UNAUTH)');
            } else if (dev.has_adb || dev.adb_enabled) {
              modes.push('ADB');
            }
            if (dev.has_mtp) modes.push('MTP');
            const modesLabel = modes.length > 0 ? modes.join(' · ') : 'Direct Link';

            badgeHtml = modes.map(m => {
              const isUnauthBadge = m.includes('UNAUTH');
              const bBg = isUnauthBadge ? 'rgba(239,68,68,0.15)' : 'rgba(59,130,246,0.12)';
              const bColor = isUnauthBadge ? '#f87171' : '#38bdf8';
              const bBorder = isUnauthBadge ? 'rgba(239,68,68,0.35)' : 'rgba(59,130,246,0.3)';
              return `<span style="display:inline-block; padding:2px 6px; font-size:9px; font-weight:700; font-family:var(--font-mono); border-radius:4px; background:${bBg}; color:${bColor}; border:1px solid ${bBorder}; margin-right:4px;">${escapeHtml(m)}</span>`;
            }).join('');

            const virtIp = dev.virtual_ip || dev.ip || '--';
            const battLabel = (dev.battery_pct !== null && dev.battery_pct !== undefined) ? `${dev.battery_pct}%` : (dev.adb_status === 'unauthorized' ? 'Unauthorized' : (dev.adb_enabled ? '--' : 'No ADB'));
            const hasSim = dev.has_sim === true && dev.operator !== 'No SIM' && dev.operator !== '--';
            const netLabel = hasSim ? `${dev.operator || 'Cellular'} ${dev.band || ''}`.trim() : 'No SIM';
            const links = (d.multilink && Array.isArray(d.multilink.links)) ? d.multilink.links : [];
            const matchedLink = links.find(l => l.id === dev.net_interface) || {};
            const liveSpeedNum = Number(matchedLink.speed_mbps || 0);
            const liveSpeedStr = liveSpeedNum > 0 ? `${liveSpeedNum.toFixed(1)} Mbps` : '0.0 Mbps';
            const realUsbLinkMbps = Number(dev.link_speed_mbps || (d.router?.usb?.link_speed_mbps) || (d.network?.uplink?.mode === 'usb_tether' ? d.network.uplink.speed_mbps : 0) || 0);
            const usbBusStr = realUsbLinkMbps > 0
              ? (realUsbLinkMbps >= 1000 ? `${+(realUsbLinkMbps / 1000).toFixed(2)} Gbps` : `${Math.round(realUsbLinkMbps)} Mbps`)
              : (dev.standard || 'USB');

            gridHtml = `
              <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Hostname</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(dev.hostname || 'Device')}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Virtual LAN IP ${dev.slot ? `(Slot #${dev.slot})` : ''}</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:#38bdf8; margin-top:2px; display:block;">${escapeHtml(virtIp)}</strong>
                  ${dev.adb_enabled ? `<span style="font-size:9px; color:#10b981; font-family:var(--font-mono); display:block; margin-top:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">adb connect ${escapeHtml(virtIp)}:5555 (All Ports)</span>` : ((dev.dhcp_ip && dev.dhcp_ip !== virtIp && dev.dhcp_ip !== '--' && dev.dhcp_ip !== 'DHCP') ? `<span style="font-size:9px; color:var(--text-dim); font-family:var(--font-mono); display:block; margin-top:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">Device IP: ${escapeHtml(dev.dhcp_ip)}</span>` : '')}
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Internet Status</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:${netStatusColor}; margin-top:2px; display:block;">${escapeHtml(netStatusText)}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Hardware Type</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(devTypeLabel)}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">USB Port & Standard</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">Port ${escapeHtml(String(dev.port || slotNum))} · ${escapeHtml(dev.standard || 'USB 2.0')}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">USB Modes</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(modesLabel)}</strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Live Throughput</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:#38bdf8; margin-top:2px; display:block;">${liveSpeedStr} <span style="font-size:9.5px; color:var(--text-dim); font-weight:400;">(${usbBusStr})</span></strong>
                </div>
                <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
                  <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Battery & SIM</span>
                  <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(battLabel)} · ${escapeHtml(netLabel)}</strong>
                </div>
              </div>
            `;
          }
        } else {
          title = `Hub Port ${slotNum}`;
          sub = 'Standby';
          gridHtml = `
            <div style="padding:9px; text-align:center; color:var(--text-dim); font-size:11px; font-family:var(--font-mono);">
              Standby
            </div>
          `;
        }

      } else if (nodeType === 'wan') {
        const net = d.network || {};
        title = 'WAN';
        sub = escapeHtml(net.wan_ip || '--');
        iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1 4-10z"/></svg>';

        gridHtml = `
          <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">IP</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(net.wan_ip || '--')}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Gateway</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(net.gateway_ip || '--')}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">DNS</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(net.dns_ip || '--')}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Live Throughput</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${((Math.max(0, Number(window._currentRxMbps) || 0) + Math.max(0, Number(window._currentTxMbps) || 0)).toFixed(1))} Mbps</strong>
            </div>
          </div>
        `;

      } else if (nodeType === 'hub') {
        const hub = d.usb_hub || {};
        title = 'USB Hub';
        sub = escapeHtml(hub.model || 'USB Hub');
        iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="2" y="7" width="20" height="10" rx="2"/><circle cx="6" cy="12" r="1.5"/><circle cx="10" cy="12" r="1.5"/><circle cx="14" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/></svg>';

        const mfg = hub.manufacturer || '--';
        const model = hub.model || '--';
        const cap = hub.capacity || '--';
        const totPorts = hub.ports || 4;
        const u3Ports = hub.usb3_ports || 4;
        const u2Ports = hub.usb2_ports || 4;
        const connCount = hub.connected_devices !== undefined ? hub.connected_devices : (Array.isArray(d.usb_devices) ? d.usb_devices.length : 0);
        const uplinkSpd = hub.speed_mbps ? `${hub.speed_mbps} Mbps` : '--';

        gridHtml = `
          <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Company</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(mfg)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Model</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(model)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Capacity</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(cap)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Total Ports</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${totPorts} Ports</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">USB 3.x</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:#00d2ff; margin-top:2px; display:block;">${u3Ports} Ports</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">USB 2.0</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${u2Ports} Ports</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Connected</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--mh-emerald, #10b981); margin-top:2px; display:block;">${connCount} Devices</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Uplink</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(uplinkSpd)}</strong>
            </div>
          </div>
        `;

      } else if (nodeType === 'storage') {
        const stor = d.usb_storage || {};
        const uDev = (d.usb_devices || []).find(u => u.device_type === 'storage' || u.has_storage) || {};
        title = 'USB Storage';
        sub = escapeHtml(uDev.raw_model || uDev.model || stor.name || 'USB storage');
        iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:#c084fc; fill:none; stroke-width:2;"><path d="M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><line x1="10" y1="6" x2="14" y2="6"/><line x1="10" y1="18" x2="14" y2="18"/></svg>';

        const storDev = stor.device || uDev.device || '--';
        const storMount = stor.mount_point || uDev.mount_point || '--';
        const storTotal = stor.total || uDev.total_space || '--';
        const storFree = stor.free || uDev.free_space || '--';
        const storSpd = uDev.speed_mbps ? `${uDev.speed_mbps} Mbps` : '--';
        const storShare = stor.share_path || uDev.share_path || `\\\\${d.network?.lan_ip || '10.0.0.1'}\\Pendrive`;

        gridHtml = `
          <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Device</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(storDev)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Mount Point</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; text-overflow:ellipsis; overflow:hidden; white-space:nowrap;">${escapeHtml(storMount)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Total Capacity</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(storTotal)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Free Space</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--mh-emerald, #10b981); margin-top:2px; display:block;">${escapeHtml(storFree)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Interface Speed</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:#c084fc; margin-top:2px; display:block;">${escapeHtml(storSpd)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">SMB Share</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; text-overflow:ellipsis; overflow:hidden; white-space:nowrap;">${escapeHtml(storShare)}</strong>
            </div>
          </div>
          <div style="display:flex; gap:8px; margin-top:12px; width:100%; box-sizing:border-box;">
            <button type="button" onclick="closeTopoNodeDetail(); openDufsPortal();" class="mh-btn" style="flex:1; text-align:center; display:inline-flex; align-items:center; justify-content:center; gap:6px; font-size:11.5px; font-weight:700; background:rgba(192,132,252,0.15); color:#c084fc; border:1px solid rgba(192,132,252,0.3); border-radius:8px; padding:8px 12px; cursor:pointer;">
              <svg viewBox="0 0 24 24" style="width:14px; height:14px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              <span>Open Port 5000 UI</span>
            </button>
            <button onclick="closeTopoNodeDetail(); openSettingPage('acc-smb-storage');" class="mh-btn" style="flex:1; text-align:center; font-size:11.5px; font-weight:700; background:var(--panel-inner); color:var(--text-main); border:1px solid var(--border-main); border-radius:8px; padding:8px 12px; cursor:pointer;">
              <span>Storage Settings</span>
            </button>
          </div>
        `;

      } else if (nodeType === 'router' || nodeType === 'combined') {
        const net = d.network || {};
        const rtr = d.router || {};
        title = 'Router';
        sub = escapeHtml(rtr.model || 'JioRouter AX6000');
        iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>';

        const cpuVal = (rtr.cpu_pct !== undefined ? rtr.cpu_pct : 5);
        const tempVal = (rtr.temp_c ? ` (${Number(rtr.temp_c).toFixed(1)}°C)` : '');
        const memPct = (rtr.memory && rtr.memory.used_pct !== undefined) ? rtr.memory.used_pct : 32;

        gridHtml = `
          <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">CPU Usage</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">cpu ${cpuVal}%${tempVal}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">RAM Memory</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">ram ${memPct}% use</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Combined Speed</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:#00d2ff; margin-top:2px; display:block;">${S.bwUi.cv ? S.bwUi.cv.textContent : '0'} Mbps</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Router Uptime</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--mh-emerald, #10b981); margin-top:2px; display:block; white-space:nowrap;">${getLiveRtrUptime()}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Gateway IP</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(net.lan_ip || '10.0.0.1')}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Ethernet Ports</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">4 GbE Ports</strong>
            </div>
          </div>
        `;

      } else if (nodeType === 'lan') {
        const portNum = (modemIndex !== undefined && modemIndex >= 1 && modemIndex <= 4) ? modemIndex : 2;
        const portId = 'lan' + portNum;
        const net = d.network || {};
        const ports = net.ports || [];
        const port = ports.find(p => p.id === portId) || { id: portId, speed: 0, status: 'down' };
        const isUp = port.status === 'up';

        const clients = d.clients || [];
        const portClients = clients.filter(c => {
          const cp = (c.port || '').toLowerCase();
          if (cp.includes("lan " + portNum) || cp.includes("lan" + portNum)) return true;
          if (portNum === 3 && (cp.includes("switch") || cp.includes("ap"))) return true;
          if (!cp && portNum === 2) return true;
          return false;
        });

        title = `LAN ${portNum}`;
        sub = isUp ? 'Connected' : 'Disconnected';
        iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="2" y="2" width="20" height="20" rx="3"/><path d="M7 10h10M7 14h10"/></svg>';

        gridHtml = `
          <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Status</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:${isUp ? 'var(--mh-emerald, #10b981)' : 'var(--text-dim)'}; margin-top:2px; display:block;">${isUp ? 'Up' : 'Down'}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Speed</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${isUp ? (port.speed + ' Mbps') : '0 Mbps'}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Devices</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${portClients.length}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">MAC</span>
              <strong style="font-size:10px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(lanMacs[portNum] || '--')}</strong>
            </div>
          </div>
        `;

      } else if (nodeType === 'secondary_router' || nodeType === 'ap') {
        const clients = d.clients || [];
        let client = null;
        let clientIp = '';
        let clientName = 'WiFi AP';
        let clientPort = 'LAN';

        if (modemIndex >= 0 && clients[modemIndex]) {
          client = clients[modemIndex];
          clientIp = client.ip || '';
          clientPort = client.port || 'LAN';
          if (client.name && typeof client.name === 'string') {
            const nm = client.name.trim();
            const low = nm.toLowerCase();
            if (low !== 'device' && low !== 'unknown' && nm !== clientIp && nm !== '') {
              clientName = nm.replace(/\.lan$/i, '').toUpperCase();
            }
          }
        } else {
          const pIdx = modemIndex < -1 ? (-modemIndex - 1) : 2;
          clientPort = 'LAN ' + (pIdx + 1);
          clientName = 'WiFi AP';
        }

        title = escapeHtml(clientName);
        sub = escapeHtml(clientIp || clientPort);
        iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 18h.01M10 18h.01"/><path d="M15 10a4 4 0 0 0-6 0M18 7a8 8 0 0 0-12 0"/></svg>';

        // Count downstream devices on this port
        const portClients = clients.filter(c => c.port && c.port.toLowerCase().includes(clientPort.toLowerCase()) && c.ip !== clientIp);
        const dsCount = portClients.length;

        gridHtml = `
          <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Ping</span>
              <strong id="ttDevPing" style="font-size:12px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${(clientIp && window._lastPingCache && window._lastPingCache[clientIp]) ? escapeHtml(String(window._lastPingCache[clientIp])) : (clientIp ? 'Pinging...' : '< 1 ms')}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Devices</span>
              <strong style="font-size:12px; font-family:var(--font-mono); color:var(--mh-emerald, #10b981); margin-top:2px; display:block;">${dsCount}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Port</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(clientPort)}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Total</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">${escapeHtml(String((client && client.total_mb) ? client.total_mb : '0.00'))} MB</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Down</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">↓ ${escapeHtml(String((client && client.rx_mb) ? client.rx_mb : '0.00'))} MB</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Up</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block;">↑ ${escapeHtml(String((client && client.tx_mb) ? client.tx_mb : '0.00'))} MB</strong>
            </div>
          </div>
        `;

        if (clientIp) {
          fetchRealtimePing(clientIp);
        }

      } else if (nodeType === 'client') {
        const clients = d.clients || [];
        const client = clients[modemIndex] || {};
        const clientIp = client.ip || '';
        let clientDisplayName = clientIp;
        if (client.name && typeof client.name === "string") {
          const nm = client.name.trim();
          const low = nm.toLowerCase();
          if (low !== "device" && low !== "unknown" && nm !== clientIp && nm !== "") {
            clientDisplayName = nm;
          }
        }
        const devClass = (typeof classifyLanDevice === 'function') ? classifyLanDevice(client) : { type: 'client', title: 'LAN Device', icon: 'client', color: '#10b981', badge: 'DEVICE' };
        title = escapeHtml(clientDisplayName);
        sub = escapeHtml(clientIp ? `${clientIp} · ${devClass.title}` : devClass.title);

        if (devClass.type === 'phone') {
          iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="5" y="2" width="14" height="20" rx="3"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>';
        } else if (devClass.type === 'laptop') {
          iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20M12 16v4"/></svg>';
        } else if (devClass.type === 'nas' || devClass.type === 'storage') {
          iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>';
        } else if (devClass.type === 'cctv') {
          iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>';
        } else if (devClass.type === 'router') {
          iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6" y2="14"/><line x1="18" y1="6" x2="18" y2="14"/><circle cx="6" cy="4" r="1"/><circle cx="18" cy="4" r="1"/></svg>';
        } else {
          iconSvg = '<svg viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
        }

        gridHtml = `
          <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:6px; width:100%; box-sizing:border-box;">
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Device Type</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:${escapeHtml(devClass.color)}; margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(devClass.title)} [${escapeHtml(devClass.badge)}]</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Ping Latency</span>
              <strong id="ttDevPing" style="font-size:12px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${(window._lastPingCache && window._lastPingCache[clientIp]) ? escapeHtml(String(window._lastPingCache[clientIp])) : 'Pinging...'}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Physical Port</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(client.port || 'LAN')}</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Total Bandwidth</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(String(client.total_mb || '0.00'))} MB</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">Download</span>
              <strong style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">↓ ${escapeHtml(String(client.rx_mb || '0.00'))} MB</strong>
            </div>
            <div style="padding:7px 9px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; min-width:0; box-sizing:border-box; overflow:hidden;">
              <span style="font-size:9px; font-family:var(--font-mono); color:var(--text-dim); display:block;">MAC Address</span>
              <strong style="font-size:10px; font-family:var(--font-mono); color:var(--text-main); margin-top:2px; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(client.mac || '--')}</strong>
            </div>
          </div>
        `;

        if (clientIp) {
          fetchRealtimePing(clientIp);
        }
      }

      // isStorageNode and isSmbUpNode are set in nodeType === 'modem'

      tt.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:1px solid var(--border-sub, rgba(255,255,255,0.08)); padding-bottom:8px; gap:8px;">
          <div style="display:flex; align-items:center; gap:8px; min-width:0; overflow:hidden;">
            <div style="width:28px; height:28px; min-width:28px; border-radius:6px; background:var(--card-inner, #161822); border:1px solid var(--border-sub, rgba(255,255,255,0.08)); display:flex; align-items:center; justify-content:center; color:var(--text-main); flex-shrink:0;">
              ${iconSvg}
            </div>
            <div style="min-width:0; overflow:hidden;">
              <div style="font-size:12px; font-weight:800; font-family:var(--font-mono); color:var(--text-main); letter-spacing:0.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${title}</div>
              <div style="font-size:10px; color:var(--text-dim); font-family:var(--font-mono); margin-top:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${sub}</div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            ${isStorageNode ? `
              <div style="display:flex; align-items:center; gap:6px;">
                <span style="font-size:9.5px; font-weight:700; color:${isSmbUpNode ? '#10b981' : 'var(--text-dim)'}; font-family:var(--font-mono);">${isSmbUpNode ? 'SMB ON' : 'SMB OFF'}</span>
                <label class="toggle-switch" style="transform:scale(0.8); margin:0;" title="Toggle Samba Server">
                  <input type="checkbox" ${isSmbUpNode ? 'checked' : ''} onchange="toggleSmbService(event)">
                  <span class="toggle-slider"></span>
                </label>
              </div>
            ` : ''}
            <button onclick="hideBadaTooltip(event)" style="background:none; border:none; color:var(--text-dim); font-size:18px; cursor:pointer; padding:0 4px; line-height:1;" title="Close">&times;</button>
          </div>
        </div>
        <div style="min-width:0; overflow:hidden;">${gridHtml}</div>
      `;
    }

export async function fetchRealtimePing(ip) {
      if (!ip) return;
      if (window._lastPingCache[ip]) {
        const el = document.getElementById('ttDevPing');
        if (el) el.textContent = window._lastPingCache[ip];
      }
      try {
        const res = await fetch('/cgi-bin/diagnostics?tool=ping&target=' + encodeURIComponent(ip));
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        const out = json.output || '';
        const mAvg = out.match(/min\/avg\/max\s*=\s*[\d.]+\/([\d.]+)\//);
        const mTime = out.match(/time=([\d.]+)\s*ms/);
        let pingVal = '< 1 ms';
        if (mAvg) {
          const val = parseFloat(mAvg[1]);
          pingVal = val < 1 ? (val.toFixed(2) + ' ms') : (val.toFixed(1) + ' ms');
        } else if (mTime) {
          const val = parseFloat(mTime[1]);
          pingVal = val < 1 ? (val.toFixed(2) + ' ms') : (val.toFixed(1) + ' ms');
        } else if (out.includes('100% packet loss') || out.includes('100.0% packet loss')) {
          pingVal = 'Offline / No reply';
        }
        window._lastPingCache[ip] = pingVal;
        const el = document.getElementById('ttDevPing');
        if (el) el.textContent = pingVal;
      } catch (e) {
        const el = document.getElementById('ttDevPing');
        if (el && (!window._lastPingCache[ip])) el.textContent = '< 1 ms';
      }
    }

export function positionBadaTooltip(e, tt) {
      const target = (e && e.currentTarget) ? e.currentTarget : null;
      const isMobile = window.innerWidth < 768;

      if (isMobile) {
        const ttW = Math.min(330, window.innerWidth - 20);
        tt.style.width = ttW + 'px';
        tt.style.left = '50%';
        tt.style.transform = 'translateX(-50%)';

        let topPos = 80;
        if (target) {
          const r = target.getBoundingClientRect();
          if (r.top > 250) {
            topPos = Math.max(70, r.top - 200);
          } else {
            topPos = Math.min(window.innerHeight - 260, r.bottom + 14);
          }
        } else if (e && e.clientY) {
          topPos = Math.max(70, Math.min(window.innerHeight - 260, e.clientY - 120));
        }
        tt.style.top = topPos + 'px';
      } else {
        tt.style.width = '320px';
        tt.style.transform = 'none';

        let x = 0;
        let y = 0;

        if (target) {
          const r = target.getBoundingClientRect();
          if (r.left < window.innerWidth * 0.45) {
            x = r.right + 16;
            y = r.top - 20;
          } else if (r.left > window.innerWidth * 0.65) {
            x = r.left - 336;
            y = r.top - 20;
          } else {
            x = r.left + r.width / 2 - 160;
            y = (r.top > 240) ? (r.top - 220) : (r.bottom + 16);
          }
        } else if (e && e.clientX) {
          x = e.clientX + 16;
          y = e.clientY - 20;
        }

        const clampedX = Math.max(12, Math.min(window.innerWidth - 334, x));
        const clampedY = Math.max(70, Math.min(window.innerHeight - 260, y));

        tt.style.left = clampedX + 'px';
        tt.style.top = clampedY + 'px';
      }
    }

export function showBadaTooltip(e, nodeType, modemIndex = 0) {
      if (e && e.stopPropagation) e.stopPropagation();
      S._activeTooltipNode = { type: nodeType, index: modemIndex };
      window.showBadaTooltip = showBadaTooltip;

      const tt = document.getElementById('topoHoverTooltip');
      if (!tt) return;

      renderTooltipContent(nodeType, modemIndex);
      positionBadaTooltip(e, tt);

      tt.style.display = 'block';
      requestAnimationFrame(() => tt.classList.add('visible'));

      // Smooth tooltip content refresh from cached state without hammering the network
      if (S._tooltipRefreshTimer) clearInterval(S._tooltipRefreshTimer);
      S._tooltipRefreshTimer = setInterval(() => {
        if (document.hidden) return;
        if (!S._activeTooltipNode) {
          clearInterval(S._tooltipRefreshTimer);
          S._tooltipRefreshTimer = null;
          return;
        }
        if (S._activeTooltipNode) {
          renderTooltipContent(S._activeTooltipNode.type, S._activeTooltipNode.index);
        }
      }, 1500);
    }

export function hideBadaTooltip(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      S._activeTooltipNode = null;

      // STOP data reloading immediately when tooltip is off!
      if (S._tooltipRefreshTimer) {
        clearInterval(S._tooltipRefreshTimer);
        S._tooltipRefreshTimer = null;
      }

      const tt = document.getElementById('topoHoverTooltip');
      if (tt) {
        tt.classList.remove('visible');
        setTimeout(() => {
          if (!S._activeTooltipNode) tt.style.display = 'none';
        }, 150);
      }
    }

export function openSmbSettings(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      hideBadaTooltip(e);
      if (typeof switchTab === 'function') {
        switchTab('settings');
      }
      setTimeout(() => {
        const el = document.getElementById('acc-smb-storage');
        if (el) {
          if (!el.classList.contains('active')) {
            toggleAccordion('acc-smb-storage');
          }
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 100);
    }

export async function toggleSmbServiceLegacy(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const target = e && e.target;
      const isCheckbox = target && target.type === 'checkbox';
      const badge = document.getElementById('badgeSmbMaster');
      let origText = '';
      if (!isCheckbox && target) {
        origText = target.textContent;
        target.textContent = '...';
      }
      try {
        const res = await apiFetch('/cgi-bin/smb_config?action=toggle', { method: 'POST' });
        const data = await res.json();
        const isUp = !!(data && (data.running !== undefined ? data.running : data.smb_running));
        if (badge) {
          if (isUp) {
            badge.className = 'toggle-status-badge on';
            badge.textContent = 'RUNNING';
            if (isCheckbox) target.checked = true;
          } else {
            badge.className = 'toggle-status-badge off';
            badge.textContent = 'STOPPED';
            if (isCheckbox) target.checked = false;
          }
        }
        if (typeof fetchData === 'function') {
          await fetchData();
        }
        if (S._activeTooltipNode) {
          renderTooltipContent(S._activeTooltipNode.type, S._activeTooltipNode.index);
        }
        if (typeof fetchSmbConfig === 'function') {
          fetchSmbConfig();
        }
      } catch (err) {
        console.error('Error toggling SMB:', err);
        if (!isCheckbox && target) target.textContent = origText;
      }
    }

export function attachNodeTooltip(el, nodeKey, subIndex = 0) {
      if (!el) return;
      el.onclick = (e) => {
        e.stopPropagation();
        if (S._activeTooltipNode && S._activeTooltipNode.type === nodeKey && S._activeTooltipNode.index === subIndex) {
          hideBadaTooltip(e);
        } else {
          showBadaTooltip(e, nodeKey, subIndex);
        }
      };
    }

export function zoomTopology(delta) {
      const prev = S._topoZoom;
      S._topoZoom = Math.min(2.5, Math.max(0.5, Math.round((S._topoZoom + delta) * 100) / 100));
      if (prev > 0 && S._topoZoom !== prev) {
        const ratio = S._topoZoom / prev;
        S._topoPanX = Math.round(S._topoPanX * ratio);
        S._topoPanY = Math.round(S._topoPanY * ratio);
        window._topoUserInteracted = true;
      }
      _syncTopoLodAttr(document.getElementById('usbBwSvg'));
      applyTopoTransform(false);
    }

export function resetTopologyZoom() {
      S._topoZoom = 1.0;
      S._topoPanX = 0;
      S._topoPanY = 0;
      window._topoUserInteracted = false;
      applyTopologyZoom();
    }

export function clampTopoPan() {
      const box = document.querySelector('#tabOverview .bw-box');
      const boxW = (box && box.clientWidth) ? box.clientWidth : (window.innerWidth || 900);
      const boxH = (box && box.clientHeight) ? box.clientHeight : (window.innerHeight || 600);
      const scaleFactor = Math.max(1, S._topoZoom);
      const maxX = Math.max(220, boxW * 0.55 * scaleFactor);
      const minY = -Math.max(220, boxH * 0.55 * scaleFactor);
      const maxY = Math.max(220, boxH * 0.55 * scaleFactor);
      S._topoPanX = Math.max(-maxX, Math.min(maxX, S._topoPanX));
      S._topoPanY = Math.max(minY, Math.min(maxY, S._topoPanY));
    }

function _syncTopoLodAttr(svg) {
      if (!svg) return;
      const z = Number(S._topoZoom) || 1;
      svg.setAttribute('data-zoom-lod', z < 0.7 ? 'low' : 'high');
    }

export function applyTopologyZoom() {
      clampTopoPan();
      const svg = document.getElementById('usbBwSvg');
      const btn = document.getElementById('topoZoomResetBtn');
      const resetIconBtn = document.getElementById('btnResetTopoView');
      const pct = Math.round(S._topoZoom * 100);
      if (svg) {
        svg.style.transform = `translate3d(${S._topoPanX}px, ${S._topoPanY}px, 0) scale(${S._topoZoom})`;
        svg.style.transformOrigin = '50% 50%';
        svg.style.transition = S._isTopoDragging ? 'none' : 'transform 0.18s cubic-bezier(0.16, 1, 0.3, 1)';
        _syncTopoLodAttr(svg);
      }
      if (btn) btn.textContent = `${pct}%`;
      if (resetIconBtn) resetIconBtn.title = `Reset View (${pct}%)`;
    }

export function toggleTopologyFullscreen() {
      const container = document.querySelector('.usb-bw-container');
      const icon = document.getElementById('topoFsIcon');
      if (!container) return;

      const isFull = container.classList.toggle('topo-fullpage-mode');
      if (icon) {
        if (isFull) {
          icon.innerHTML = '<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>';
        } else {
          icon.innerHTML = '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>';
        }
      }
      resetTopologyZoom();
      setTimeout(() => {
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      }, 60);
    }

export function setTopologyLayerFilter(layer) {
      window._topoActiveLayer = layer || 'all';
      document.querySelectorAll('.topo-layer-btn').forEach(btn => {
        const isAct = (btn.id === 'topoLayerBtn_' + layer || btn.dataset.layer === layer);
        btn.classList.toggle('active', isAct);
        btn.classList.toggle('is-active', isAct);
      });
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function applyTopoTransform(animate = false) {
      S._topoRafAnimate = animate;
      if (S._topoRafPending && !animate) return;
      S._topoRafPending = true;
      requestAnimationFrame(() => {
        S._topoRafPending = false;
        clampTopoPan();
        const svg = document.getElementById('usbBwSvg');
        if (!svg) return;
        svg.style.transition = S._topoRafAnimate ? 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)' : 'none';
        svg.style.transform = `translate3d(${S._topoPanX}px, ${S._topoPanY}px, 0) scale(${S._topoZoom})`;
        const resetLbl = document.getElementById('topoZoomResetBtn');
        if (resetLbl) resetLbl.textContent = `${Math.round((S._topoZoom || 1) * 100)}%`;
        const resetBtn = document.getElementById('btnResetTopoView');
        if (resetBtn) resetBtn.title = `Reset zoom (${Math.round((S._topoZoom || 1) * 100)}%)`;
        _syncTopoLodAttr(svg);
      });
    }

export function initTopoPanDrag() {
      const box = document.querySelector('#tabOverview .bw-box');
      if (!box || box._panInitialized) return;
      box._panInitialized = true;

      // Mouse drag pan
      box.addEventListener('mousedown', (e) => {
        if (e.target.closest('button') || e.target.closest('.topo-toolbar') || e.target.closest('select') || e.target.closest('.round-action-btn') || e.target.closest('#topoMinimapContainer')) return;
        if (S._inertiaAnimId) { cancelAnimationFrame(S._inertiaAnimId); S._inertiaAnimId = null; }
        S._isTopoDragging = true;
        S._topoHasMoved = false;
        S._dragStartX = e.clientX;
        S._dragStartY = e.clientY;
        S._dragInitPanX = S._topoPanX;
        S._dragInitPanY = S._topoPanY;
        S._lastTouchX = e.clientX;
        S._lastTouchY = e.clientY;
        S._lastTouchTime = performance.now();
        S._touchVelX = 0;
        S._touchVelY = 0;
        box.style.cursor = 'grabbing';
      });

      window.addEventListener('mousemove', (e) => {
        if (!S._isTopoDragging) return;
        const dx = e.clientX - S._dragStartX;
        const dy = e.clientY - S._dragStartY;
        if (!S._topoHasMoved && Math.hypot(dx, dy) > 5) {
          S._topoHasMoved = true;
        }
        const now = performance.now();
        const dt = Math.max(1, now - S._lastTouchTime);
        S._touchVelX = (e.clientX - S._lastTouchX) / dt;
        S._touchVelY = (e.clientY - S._lastTouchY) / dt;
        S._lastTouchX = e.clientX;
        S._lastTouchY = e.clientY;
        S._lastTouchTime = now;
        S._topoPanX = S._dragInitPanX + dx;
        S._topoPanY = S._dragInitPanY + dy;
        if (S._topoHasMoved) window._topoUserInteracted = true;
        applyTopoTransform(false);
      });

      window.addEventListener('mouseup', () => {
        if (S._isTopoDragging) {
          S._isTopoDragging = false;
          if (box) box.style.cursor = '';
          if (S._topoHasMoved) window._topoUserInteracted = true;
          applyTopoTransform(true);
          if (S._topoHasMoved) {
            setTimeout(() => { S._topoHasMoved = false; }, 80);
          }
        }
      });

      // Mobile Touch Gesture Pan, Inertia Physics & 2-Finger Pinch Zoom
      let _touchPinchDist = 0;
      let _touchInitZoom = 1.0;

      box.addEventListener('touchstart', (e) => {
        if (e.target.closest('button') || e.target.closest('.topo-toolbar') || e.target.closest('select') || e.target.closest('.round-action-btn') || e.target.closest('#topoMinimapContainer')) return;
        if (S._inertiaAnimId) { cancelAnimationFrame(S._inertiaAnimId); S._inertiaAnimId = null; }

        if (e.touches.length === 1) {
          S._isTopoDragging = true;
          S._topoHasMoved = false;
          S._dragStartX = e.touches[0].clientX;
          S._dragStartY = e.touches[0].clientY;
          S._dragInitPanX = S._topoPanX;
          S._dragInitPanY = S._topoPanY;
          S._lastTouchX = e.touches[0].clientX;
          S._lastTouchY = e.touches[0].clientY;
          S._lastTouchTime = performance.now();
          S._touchVelX = 0;
          S._touchVelY = 0;
        } else if (e.touches.length === 2) {
          S._isTopoDragging = false;
          _touchPinchDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          _touchInitZoom = S._topoZoom;
        }
      }, { passive: false });

      box.addEventListener('touchmove', (e) => {
        if (e.touches.length === 1 && S._isTopoDragging) {
          e.preventDefault();
          const tX = e.touches[0].clientX;
          const tY = e.touches[0].clientY;
          const dx = tX - S._dragStartX;
          const dy = tY - S._dragStartY;
          if (!S._topoHasMoved && Math.hypot(dx, dy) > 5) {
            S._topoHasMoved = true;
          }
          const now = performance.now();
          const dt = Math.max(1, now - S._lastTouchTime);
          S._touchVelX = (tX - S._lastTouchX) / dt;
          S._touchVelY = (tY - S._lastTouchY) / dt;
          S._lastTouchX = tX;
          S._lastTouchY = tY;
          S._lastTouchTime = now;

          S._topoPanX = S._dragInitPanX + dx;
          S._topoPanY = S._dragInitPanY + dy;
          if (S._topoHasMoved) window._topoUserInteracted = true;
          applyTopoTransform(false);
        } else if (e.touches.length === 2 && _touchPinchDist > 0) {
          e.preventDefault();
          const curDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          const factor = curDist / _touchPinchDist;
          S._topoZoom = Math.min(3.0, Math.max(0.35, Math.round(_touchInitZoom * factor * 100) / 100));
          window._topoUserInteracted = true;
          applyTopoTransform(false);
        }
      }, { passive: false });

      box.addEventListener('touchend', (e) => {
        if (e.touches.length === 0) {
          S._isTopoDragging = false;
          _touchPinchDist = 0;
          if (S._topoHasMoved) {
            setTimeout(() => { S._topoHasMoved = false; }, 80);
          }

          // Double tap to toggle zoom between 1.0 and 1.45
          const now = performance.now();
          if (now - S._lastTapTime < 300) {
            S._lastTapTime = 0;
            if (S._topoZoom > 1.15) {
              fitTopologyToScreen();
            } else {
              S._topoZoom = 1.45;
              window._topoUserInteracted = true;
              applyTopoTransform(true);
            }
            return;
          }
          S._lastTapTime = now;

          // Touch Pan Inertia Physics (smooth deceleration)
          if (Math.hypot(S._touchVelX, S._touchVelY) > 0.15) {
            let vx = S._touchVelX * 16;
            let vy = S._touchVelY * 16;
            const stepInertia = () => {
              vx *= 0.92;
              vy *= 0.92;
              S._topoPanX += vx;
              S._topoPanY += vy;
              applyTopoTransform(false);
              if (Math.hypot(vx, vy) > 0.4) {
                S._inertiaAnimId = requestAnimationFrame(stepInertia);
              } else {
                S._inertiaAnimId = null;
                applyTopoTransform(true);
              }
            };
            S._inertiaAnimId = requestAnimationFrame(stepInertia);
          } else {
            applyTopoTransform(true);
          }
        } else if (e.touches.length === 1) {
          S._isTopoDragging = true;
          S._dragStartX = e.touches[0].clientX;
          S._dragStartY = e.touches[0].clientY;
          S._dragInitPanX = S._topoPanX;
          S._dragInitPanY = S._topoPanY;
          _touchPinchDist = 0;
        }
      });

      // Mouse wheel zoom
      box.addEventListener('wheel', (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.12 : -0.12;
        zoomTopology(delta);
      }, { passive: false });

      // Keyboard navigation (AA accessibility)
      window.addEventListener('keydown', (e) => {
        const tabOv = document.getElementById('tabOverview');
        if (!tabOv || tabOv.style.display === 'none') return;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

        if (e.key === 'ArrowUp') {
          e.preventDefault();
          S._topoPanY += 40;
          window._topoUserInteracted = true;
          applyTopoTransform(true);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          S._topoPanY -= 40;
          window._topoUserInteracted = true;
          applyTopoTransform(true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          S._topoPanX += 40;
          window._topoUserInteracted = true;
          applyTopoTransform(true);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          S._topoPanX -= 40;
          window._topoUserInteracted = true;
          applyTopoTransform(true);
        } else if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          zoomTopology(0.15);
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          zoomTopology(-0.15);
        } else if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          fitTopologyToScreen();
        } else if (e.key === '0') {
          e.preventDefault();
          resetTopologyZoom();
        } else if (e.key === 'Escape') {
          if (typeof closeTopoNodeDetail === 'function') closeTopoNodeDetail();
          if (typeof closeTopoEvidenceModal === 'function') closeTopoEvidenceModal();
        }
      });
    }

export function initTopologyCpuOptimization() {
      if (window._topoCpuOptInit) return;
      const svg = document.getElementById('usbBwSvg');
      const container = document.querySelector('.usb-bw-container');
      if (!svg || !container) return;
      window._topoCpuOptInit = true;

      function updateTopologyState(isDisplaying) {
        const sideOpen = document.body.classList.contains('settings-side-open');
        if (isDisplaying && !document.hidden && !sideOpen) {
          if (typeof svg.unpauseAnimations === 'function') {
            try { svg.unpauseAnimations(); } catch (e) {}
          }
          container.classList.remove('topo-paused');
        } else {
          if (typeof svg.pauseAnimations === 'function') {
            try { svg.pauseAnimations(); } catch (e) {}
          }
          container.classList.add('topo-paused');
        }
      }

      if ('IntersectionObserver' in window) {
        if (window._topoObserver) window._topoObserver.disconnect();
        window._topoObserver = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            const tabOv = document.getElementById('tabOverview');
            const isOv = tabOv && tabOv.style.display !== 'none';
            updateTopologyState(entry.isIntersecting && isOv);
          });
        }, { threshold: 0.05 });
        window._topoObserver.observe(container);
      }

      document.addEventListener('visibilitychange', () => {
        const tabOv = document.getElementById('tabOverview');
        const isOv = tabOv && tabOv.style.display !== 'none';
        updateTopologyState(!document.hidden && isOv);
        if (!document.hidden && window._pendingHiddenSnap) {
          const snap = window._pendingHiddenSnap;
          window._pendingHiddenSnap = null;
          try {
            if (typeof renderData === 'function') renderData(snap);
            if (typeof checkSystemAlerts === 'function') checkSystemAlerts(snap);
          } catch (e) {}
        }
      });
    }

export function renderInfoRow(iconSvg, label, value, copyText, subText, valueColor) {
      if (!value || value === '' || value === '--') return '';
      const copyBtnHtml = copyText ? `
        <button type="button" class="topo-copy-btn" data-copy="${escapeHtml(String(copyText))}" data-label="${escapeHtml(label)}" title="Copy ${escapeHtml(label)}" onclick="navigator.clipboard.writeText(this.dataset.copy||'');this.classList.add('is-copied');setTimeout(()=>this.classList.remove('is-copied'),1100);if(typeof showToast==='function')showToast('Copied '+(this.dataset.label||'value'),'success');">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
        </button>` : '';
      const colorStyle = valueColor ? ` style="color:${valueColor};"` : '';
      const valBlock = subText
        ? `<div class="topo-info-val-stack"><span${colorStyle}>${escapeHtml(String(value))}</span><span class="topo-info-sub">${escapeHtml(String(subText))}</span></div>`
        : `<span${colorStyle}>${escapeHtml(String(value))}</span>`;
      return `
        <div class="topo-info-row">
          <div class="topo-info-label">
            <span class="topo-info-icon-wrap">${iconSvg}</span>
            <span>${escapeHtml(label)}</span>
          </div>
          <div class="topo-info-val">
            ${valBlock}
            ${copyBtnHtml}
          </div>
        </div>
      `;
    }

export function parseLinkRate(rawRate) {
      const s = String(rawRate || '').trim();
      if (!s || /^auto$/i.test(s) || s === '--') return { primary: 'Auto', phy: '' };
      const numMatch = s.match(/([0-9]+(?:\.[0-9]+)?)\s*(gbit\/s|gbps|mbit\/s|mbps|kbit\/s|kbps)/i);
      if (!numMatch) return { primary: s.replace(/MBit\/s/gi, 'Mbps'), phy: '' };
      const val = parseFloat(numMatch[1]);
      const rawUnit = numMatch[2].toLowerCase();
      let unit = 'Mbps';
      let dispNum = Number.isFinite(val) ? Math.round(val) : numMatch[1];
      if (rawUnit.startsWith('g')) {
        unit = 'Gbps';
        dispNum = val % 1 === 0 ? String(Math.round(val)) : val.toFixed(1);
      } else if (rawUnit.startsWith('k')) {
        unit = 'Kbps';
      }
      const primary = `${dispNum} ${unit}`;
      const phyParts = [];
      const bwM = s.match(/(\d+\s*MHz)/i);
      if (bwM) phyParts.push(bwM[1].replace(/\s*/g, '').replace(/mhz/i, ' MHz'));
      const mcsM = s.match(/((?:HE|VHT|HT)?-?MCS\s*\d+)/i);
      if (mcsM) phyParts.push(mcsM[1].replace(/\s+/g, ' ').toUpperCase());
      const nssM = s.match(/((?:HE|VHT|HT)-?NSS\s*\d+)/i);
      if (nssM) phyParts.push(nssM[1].replace(/\s+/g, ' ').toUpperCase());
      return { primary, phy: phyParts.join(' • ') };
    }

export function formatSignalStrength(rawSig) {
      if (rawSig === undefined || rawSig === null || rawSig === '') return null;
      const n = parseFloat(String(rawSig).replace(/[^-\d.]/g, ''));
      if (!Number.isFinite(n) || n >= 0 || n < -120) return null;
      if (n >= -55) return { text: `${Math.round(n)} dBm • Excellent`, color: '#10b981' };
      if (n >= -67) return { text: `${Math.round(n)} dBm • Good`, color: '#38bdf8' };
      if (n >= -78) return { text: `${Math.round(n)} dBm • Fair`, color: '#f59e0b' };
      return { text: `${Math.round(n)} dBm • Weak`, color: '#ef4444' };
    }

export function formatDurationShort(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      if (s <= 0) return '';
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = Math.floor((s % 3600) / 60);
      if (d > 0) return `${d}d ${h}h`;
      if (h > 0) return `${h}h ${m}m`;
      if (m > 0) return `${m}m`;
      return `${s}s`;
    }

export function isTopoEntityOnline(item) {
      if (!item) return false;
      const cache = window._lastDataCache || {};
      const clients = Array.isArray(cache.clients) ? cache.clients : [];
      if (clients.length > 0 && (item.mac || item.ip)) {
        const iMac = String(item.mac || '').toLowerCase();
        const iIp = String(item.ip || '').trim();
        const match = clients.find(c => (iMac && c.mac && c.mac.toLowerCase() === iMac) || (iIp && c.ip === iIp));
        if (match && typeof match.connected === 'boolean') return match.connected === true;
        // Also check online mesh/AP station telemetry
        const nodes = Array.isArray(cache.mesh_nodes) && cache.mesh_nodes.length > 0 ? cache.mesh_nodes : (typeof S._apDevicesCache !== 'undefined' ? S._apDevicesCache : []);
        for (const ap of nodes) {
          if (!ap || !ap.online) continue;
          const apMac = String(ap.device_id || '').toLowerCase();
          const apIp = String(ap.telemetry?.lan_ip || ap.ip || '').trim();
          if ((iMac && apMac === iMac) || (iIp && apIp === iIp)) return true;
          const stHit = (ap.telemetry?.wifi_stations || []).some(st =>
            (iMac && String(st.mac || '').toLowerCase() === iMac) ||
            (iIp && String(st.ip || '').trim() === iIp)
          );
          if (stHit) return true;
        }
        const wClients = Array.isArray(cache.wifi_clients) ? cache.wifi_clients : [];
        if (wClients.some(wc => wc && wc.ap_id && wc.ap_id !== 'root' && ((iMac && String(wc.mac || '').toLowerCase() === iMac) || (iIp && String(wc.ip || '').trim() === iIp)))) {
          return true;
        }
        // Not present in live clients[] nor mesh stations => stale/offline cache entry
        if (!item.manual) return false;
      }
      return item.status !== 'offline';
    }

export function formatRelativeAgo(tsSec) {
      const n = Number(tsSec) || 0;
      if (n <= 0) return '';
      const ms = n > 1e12 ? n : n * 1000;
      const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
      if (diff < 10) return 'just now';
      if (diff < 60) return `${diff}s ago`;
      if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
      return `${Math.floor(diff / 86400)}d ago`;
    }

export function findLiveStationTelemetry(mac, ip) {
      const mLow = String(mac || '').toLowerCase();
      const cache = window._lastDataCache || {};
      const nodes = Array.isArray(cache.mesh_nodes) && cache.mesh_nodes.length > 0 ? cache.mesh_nodes : (typeof S._apDevicesCache !== 'undefined' ? S._apDevicesCache : []);
      for (const ap of nodes) {
        const stList = ap?.telemetry?.wifi_stations || [];
        const hit = stList.find(st => (mLow && String(st.mac || '').toLowerCase() === mLow) || (ip && st.ip === ip));
        if (hit) {
          return {
            apName: ap.telemetry?.hostname || ap.hostname || 'AP',
            band: hit.band || '',
            signal: hit.signal_dbm ?? hit.signal ?? hit.rssi ?? null,
            tx_bitrate: hit.tx_bitrate || hit.rate || '',
            uptime: hit.connected_sec ? formatDurationShort(hit.connected_sec) : (hit.connected_time || hit.uptime || ''),
            rx_bytes: Number(hit.rx_bytes) || 0,
            tx_bytes: Number(hit.tx_bytes) || 0
          };
        }
      }
      return null;
    }

export function getMaxnetModeMeta(rawMode) {
      const key = String(rawMode || '').toLowerCase().trim();
      if (key === 'mesh') return S.MAXNET_MODE_META.mesh_node;
      return S.MAXNET_MODE_META[key] || S.MAXNET_MODE_META.ap;
    }

export function showTopoNodeDetail(target, isPort, e) {
      if (e && e.stopPropagation) e.stopPropagation();
      if (S._topoHasMoved || S._isTopoDragging) return;
      if (!target) return;

      S._activeDetailTarget = target;
      S._activeDetailIsPort = !!isPort;

      const overlay = document.getElementById('topoNodeDetailOverlay');
      if (!overlay) return;
      clearTimeout(window._topoNodeDetailCloseTimer);
      if (overlay.parentElement !== document.body) {
        document.body.appendChild(overlay);
      }

      const titleEl = document.getElementById('topoNodeDetailTitle');
      const subEl = document.getElementById('topoNodeDetailSub');
      const badgeEl = document.getElementById('topoNodeDetailStatusBadge');
      function getInitialGatewayHostIp() {
        return (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip)
          || (window.location && window.location.hostname)
          || '10.0.0.1';
      }
      function formatWanModeLabel(rawMode) {
        const s = String(rawMode || '').trim();
        if (!s) return 'USB 3.0 Tether';
        const upper = s.toUpperCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (upper === 'FAILOVER SINGLE ACTIVE') return 'Failover (Single Active)';
        if (upper === 'AUTO MERGE') return 'Auto Merge';
        if (upper === 'BALANCED' || upper === 'LOAD BALANCE') return 'Load Balance';
        if (upper.includes('USB')) return s;
        return s.replace(/[_-]+/g, ' ').toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase());
      }
      function formatTotalMbToHuman(valStr) {
        const num = parseFloat(valStr);
        if (!Number.isFinite(num) || num <= 0) return '';
        return typeof fmtBytes === 'function' ? fmtBytes(num * 1048576) : `${num.toFixed(1)} MB`;
      }
      function formatUplinkPortLabel(rawPort) {
        const s = String(rawPort || '').trim();
        if (!s) return 'LAN Port';
        const lanMatch = s.match(/^root[-_\s]*lan\s*(\d+)$/i);
        if (lanMatch) return `Main Router · LAN ${lanMatch[1]}`;
        if (/^root[-_\s]*(wifi|wmesh)/i.test(s)) return 'Main Router · Wi-Fi';
        const portLanMatch = s.match(/^lan\s*(\d+)$/i);
        if (portLanMatch) return `LAN ${portLanMatch[1]}`;
        return s;
      }

      const iconBox = document.getElementById('topoNodeDetailIconBox');
      const bodyEl = document.getElementById('topoNodeDetailBody');

      const cache = window._lastDataCache || {};
      const router = cache.router || {};
      const clients = Array.isArray(cache.clients) ? cache.clients : [];
      const net = cache.network || {};
      const usbDev = (Array.isArray(cache.usb_devices) && cache.usb_devices[0]) ? cache.usb_devices[0] : (cache.usb_device || {});
      const mobile = cache.mobile || {};

      let rows = '';
      let title = 'Node Details';
      let sub = '--';
      let statusText = 'ONLINE';
      let badgeClass = 'card-badge emerald';
      let iconSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';

      const iconIp = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
      const iconMac = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/></svg>';
      const iconLink = '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
      const iconSpeed = '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>';
      const iconCpu = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 15h3M1 9h3M1 15h3"/></svg>';
      const iconRam = '<svg viewBox="0 0 24 24"><path d="M6 19v-3M10 19v-3M14 19v-3M18 19v-3"/><rect x="2" y="5" width="20" height="11" rx="2"/></svg>';
      const iconUptime = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
      const iconClients = '<svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>';
      const iconPort = '<svg viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><line x1="8" y1="12" x2="8" y2="16"/><line x1="12" y1="12" x2="12" y2="16"/><line x1="16" y1="12" x2="16" y2="16"/></svg>';
      const iconDrive = '<svg viewBox="0 0 24 24"><path d="M22 12H2M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" y1="16" x2="6.01" y2="16"/><line x1="10" y1="16" x2="10.01" y2="16"/></svg>';
      const iconWifi = '<svg viewBox="0 0 24 24"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>';
      const iconTemp = '<svg viewBox="0 0 24 24"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg>';

      // CASE 1: WAN / Uplink / Mesh Bridge / AP Bridge
      if (target.type === 'wan' || target.type === 'ap_bridge' || target.type === 'mesh_bridge' || (target.type === 'repeater' && !!target.isRepeater)) {
        const isMeshBridge = target.type === 'mesh_bridge';
        const isApBridge = target.type === 'ap_bridge' || isMeshBridge;
        const isRepeater = !isApBridge && (target.type === 'repeater' || target.isRepeater || (cache.repeater && cache.repeater.connected));
        const rep = cache.repeater || {};
        const ml = cache.multilink || {};
        const activeLink = Array.isArray(ml.links) && ml.links.length > 0 ? ml.links[0] : null;
        const meshInfo = cache.mesh || {};

        if (isApBridge) {
          title = target.controllerName || meshInfo.controller_name || 'Main Router';
          sub = isMeshBridge ? 'Mesh Backhaul Uplink' : 'Access Point Bridge Uplink';
          statusText = 'CONNECTED';
          badgeClass = 'card-badge emerald';
          iconSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M10.8 7.2L6.2 15.8M13.2 7.2l4.6 8.6M7.5 18h9"/></svg>';

          const ctrlIp = target.ip || meshInfo.controller_ip || cache.network?.gateway_ip || '--';
          const rawUpSpd = Number(cache.network?.uplink?.speed_mbps || 0);
          const upSpeed = rawUpSpd > 0 ? (rawUpSpd >= 1000 ? `${rawUpSpd % 1000 === 0 ? rawUpSpd / 1000 : (rawUpSpd / 1000).toFixed(1)} Gbps Ethernet` : `${Math.round(rawUpSpd)} Mbps Ethernet`) : 'Ethernet Link';
          rows += renderInfoRow(iconLink, isMeshBridge ? 'Backhaul' : 'Bridge Mode', isMeshBridge ? 'Mesh Node Uplink' : 'Access Point Bridge');
          rows += renderInfoRow(iconIp, 'Main Router IP', ctrlIp, ctrlIp !== '--' ? ctrlIp : null);
          rows += renderInfoRow(iconPort, 'IP Mode', (cache.ap_ip_mode || meshInfo.ap_ip_mode) === 'static' ? 'Static IP' : 'Main Router DHCP');
          rows += renderInfoRow(iconSpeed, 'Uplink Speed', upSpeed);
        } else {
          title = isRepeater ? 'Repeater Uplink' : (activeLink?.model || target.name || 'WAN Uplink');
          sub = isRepeater ? (rep.ssid || 'Wi-Fi Uplink') : (activeLink?.id || (cache.network?.uplink?.mode === 'pppoe' ? 'PPPoE' : 'wan'));
          statusText = 'CONNECTED';
          badgeClass = 'card-badge emerald';
          iconSvg = isRepeater ? iconWifi : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';

          const upModeRaw = String(cache.network?.uplink?.mode || '').toLowerCase();
          const wanIp = isRepeater ? rep.ip : (activeLink?.ip || target.ip || '--');
          const wanGw = isRepeater ? (rep.gateway || '--') : (activeLink?.gw || cache.network?.gateway_ip || '--');
          const wanMode = isRepeater
            ? 'Wireless Bridge'
            : (upModeRaw === 'pppoe' ? 'PPPoE Ethernet' : formatWanModeLabel(ml.mode || upModeRaw || 'WAN'));
          const wanSpeed = target.speed || ((activeLink?.speed_mbps || ml.combined_speed_mbps || 0) + ' Mbps');
          const totalMb = (cache.traffic?.wan_total_mb && formatTotalMbToHuman(cache.traffic.wan_total_mb))
            || (cache.lifetime_traffic?.lifetime_total_gb ? `${parseFloat(cache.lifetime_traffic.lifetime_total_gb).toFixed(2)} GB` : '--');

          rows += renderInfoRow(iconLink, 'Connection Mode', wanMode);
          rows += renderInfoRow(iconIp, 'Uplink IP', wanIp, wanIp !== '--' ? wanIp : null);
          rows += renderInfoRow(iconLink, 'Gateway', wanGw, wanGw !== '--' ? wanGw : null);
          if (target.linkSpeed) {
            const duplexNote = target.duplex ? (/duplex/i.test(target.duplex) ? target.duplex : `${target.duplex} Duplex`) : '';
            rows += renderInfoRow(iconPort, 'Link Speed', target.linkSpeed, null, duplexNote);
          }
          rows += renderInfoRow(iconSpeed, 'Live Speed', wanSpeed);
          rows += renderInfoRow(iconDrive, 'Total Data', totalMb);
        }
      }
      // CASE 2: Main / Root Router / Local Gateway (any operation mode)
      else if (target.id === 'root' || (['router', 'mesh_node', 'ap', 'repeater', 'bridge', 'wisp'].includes(target.type) && !target.uplinkPort)) {
        const detectedMode = cache.operation_mode || target.operation_mode || S._opModeState?.mode || ((cache.repeater && cache.repeater.connected) ? 'repeater' : (target.type === 'mesh_node' ? 'mesh_node' : 'router'));
        title = router.hostname || target.name || 'MAXNET';
        sub = (typeof getRoleDisplayLabel === 'function') ? getRoleDisplayLabel(detectedMode) : 'Main Router';
        statusText = 'ONLINE';
        badgeClass = 'card-badge emerald';
        iconSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>';

        const ip = target.ip || router.ip || getInitialGatewayHostIp();
        const mac = target.mac || router.mac || '--';
        const fw = cache.firmware || window._lastDataCache?.system?.version || S._lastFirmwareUpdateData?.current || 'v3.7.75';
        const uptime = router.uptime || cache.uptime || '--';
        const cpu = (router.cpu_load || cache.system_info?.cpu_usage || '1') + '%';

        const mem = (cache.router && cache.router.memory) ? cache.router.memory : (cache.memory || {});
        const pTot = Number(mem.phys_total_mb) || Number(mem.total_mb) || 0;
        const pUsed = Number(mem.phys_used_mb) || Number(mem.used_mb) || 0;
        let ramPct = mem.phys_used_pct !== undefined ? Math.round(Number(mem.phys_used_pct)) : (pTot > 0 && pUsed > 0 ? Math.round((pUsed * 100) / pTot) : null);
        if (ramPct === null && router.memory_usage) ramPct = Math.round(Number(router.memory_usage));
        if (ramPct === null && mem.used_pct !== undefined) ramPct = Math.round(Number(mem.used_pct));
        const ramStr = ramPct !== null ? (pUsed > 0 && pTot > 0 ? `${ramPct}% (${pUsed} MB / ${pTot} MB)` : (pUsed > 0 ? `${ramPct}% (${pUsed} MB)` : `${ramPct}%`)) : (document.getElementById('topoDockRam')?.textContent || '--');

        const rawTemp = (router.temp_c !== undefined) ? router.temp_c : (cache.temp_c !== undefined ? cache.temp_c : (cache.system_info?.temperature ?? null));
        const tempVal = (rawTemp !== null && rawTemp !== undefined && rawTemp !== '' && Number.isFinite(Number(rawTemp))) ? `${Math.round(Number(rawTemp))}°C` : (document.getElementById('topoDockTemp')?.textContent || '--');

        const activeClientsList = clients.filter(c => c && !c.is_self && c.connected !== false);
        const clientCount = activeClientsList.length + ' Connected';

        rows += renderInfoRow(iconIp, 'Management IP', ip, ip);
        rows += renderInfoRow(iconMac, 'Hardware MAC', mac, mac);
        rows += renderInfoRow(iconSpeed, 'Firmware Version', fw, fw);
        rows += renderInfoRow(iconUptime, 'System Uptime', uptime);
        rows += renderInfoRow(iconCpu, 'CPU Load', cpu);
        rows += renderInfoRow(iconRam, 'RAM Usage', ramStr);
        rows += renderInfoRow(iconTemp, 'Temperature', tempVal);
        rows += renderInfoRow(iconClients, 'Active Clients', clientCount);
      }
      // CASE 3: Subordinate MAXNET Node (Mesh / AP / Repeater / Bridge / WISP) or Router / Switch
      else if (['mesh_node', 'ap', 'repeater', 'bridge', 'wisp'].includes(target.type) || (target.type === 'router' && target.uplinkPort)) {
        const matchedMeshAp = (S._apDevicesCache || []).find(a =>
          (target.mac && a.device_id && a.device_id.toLowerCase() === target.mac.toLowerCase()) ||
          (target.mac && Array.isArray(a.sta_macs) && a.sta_macs.some(m => String(m).toLowerCase() === target.mac.toLowerCase())) ||
          (target.ip && (a.ip === target.ip || a.telemetry?.lan_ip === target.ip))
        );
        const t = matchedMeshAp?.telemetry || {};
        const effMode = target.mode || matchedMeshAp?.mode || (target.type !== 'router' ? target.type : 'router');
        const modeMeta = getMaxnetModeMeta(effMode);
        const isMeshTarget = effMode === 'mesh_node';
        const isMaxnetPeer = !!matchedMeshAp || ['mesh_node', 'repeater', 'bridge', 'wisp'].includes(target.type);
        title = target.name || t.hostname || modeMeta.modelLabel;
        sub = target.model || t.model || (isMaxnetPeer ? modeMeta.modelLabel : (target.type === 'ap' ? 'Standalone Access Point' : 'Network Switch / Router'));
        const isOnline = target.status !== 'offline' && (matchedMeshAp ? matchedMeshAp.online !== false : true);
        statusText = isOnline ? modeMeta.badge : 'OFFLINE';
        badgeClass = isOnline ? 'card-badge emerald' : 'card-badge red';
        iconSvg = isMeshTarget
          ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M10.8 7.2L6.2 15.8M13.2 7.2l4.6 8.6M7.5 18h9"/></svg>'
          : '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/></svg>';

        const ip = target.ip || t.lan_ip || matchedMeshAp?.ip || '--';
        const mac = target.mac || matchedMeshAp?.device_id || '--';
        const uplink = target.uplinkPort ? formatUplinkPortLabel(target.uplinkPort) : ((target.backhaul?.type === 'wifi') ? 'Wi-Fi Uplink' : 'LAN Port');
        const wifi2 = target.wifi?.radio_2g?.ssid || t.wifi?.radio_2g?.ssid || '';
        const wifi5 = target.wifi?.radio_5g?.ssid || t.wifi?.radio_5g?.ssid || '';
        const wifiClientsCnt = (target.wireless_clients || t.wifi_stations || []).length;
        const bhObj = target.backhaul || t.backhaul || matchedMeshAp?.backhaul;
        const roamObj = target.roaming || t.roaming || {};

        rows += renderInfoRow(iconLink, 'Operation Mode', modeMeta.short);
        rows += renderInfoRow(iconIp, 'Node IP', ip, ip !== '--' ? ip : null);
        rows += renderInfoRow(iconMac, 'Node MAC', mac, mac !== '--' ? mac : null);
        rows += renderInfoRow(iconPort, 'Connected From', uplink);
        if (bhObj && bhObj.type && bhObj.type !== 'none') {
          rows += renderInfoRow(iconLink, 'Backhaul', formatBackhaulLabel(bhObj));
        }
        if (isMeshTarget) {
          const rStr = roamObj.enabled === false ? 'Disabled' : `802.11r/k/v (${roamObj.mobility_domain || 'Active'})`;
          rows += renderInfoRow(iconWifi, 'Roaming', rStr);
        }
        if (wifi2 || wifi5) {
          rows += renderInfoRow(iconWifi, 'Wi-Fi Names', [wifi2, wifi5].filter(Boolean).join(' · '));
        }
        if (isMaxnetPeer || target.type === 'ap' || matchedMeshAp) {
          rows += renderInfoRow(iconClients, 'Wi-Fi Clients', `${wifiClientsCnt} Connected`);
          if (t.cpu_pct !== undefined || target.cpu_pct !== undefined) {
            rows += renderInfoRow(iconCpu, 'CPU Load', `${Math.round(Number(t.cpu_pct ?? target.cpu_pct ?? 0))}%`);
          }
          if (t.temp_c || target.temp_c) {
            rows += renderInfoRow(iconTemp, 'Temperature', `${Math.round(Number(t.temp_c || target.temp_c))}°C`);
          }
          if (t.firmware || target.firmware || matchedMeshAp?.firmware) {
            rows += renderInfoRow(iconSpeed, 'Firmware', t.firmware || target.firmware || matchedMeshAp?.firmware);
          }
          if (matchedMeshAp?.paired_to_self && matchedMeshAp?.device_id) {
            rows += `<div style="margin-top:8px;"><button type="button" class="mh-btn" data-ap-id="${escapeHtml(matchedMeshAp.device_id)}" onclick="closeTopoNodeDetail(); openApDetailPage(this.dataset.apId)" style="width:100%; justify-content:center; padding:8px;">OPEN MESH NODE SETTINGS</button></div>`;
          }
        } else {
          const speed = target.wan_speed ? `${target.wan_speed} Mbps` : '--';
          const ports = target.numPorts ? `${target.numPorts} Ports` : '4 Ports';
          rows += renderInfoRow(iconSpeed, 'Link Speed', speed);
          rows += renderInfoRow(iconLink, 'Ethernet Ports', ports);
        }
      }
      // CASE 4: USB Storage
      else if (target.type === 'storage' || target.device_type === 'storage') {
        const stor = cache.usb_storage || {};
        const uDevs = Array.isArray(cache.usb_devices) ? cache.usb_devices : [];
        const matchedStorDev = uDevs.find(u => u && (u.device_type === 'storage' || u.device_type === 'pendrive' || u.device_type === 'ssd' || u.has_storage)) || {};
        title = target.name || matchedStorDev.raw_model || matchedStorDev.model || stor.name || 'USB Storage';
        sub = stor.mount_point || matchedStorDev.mount_point || '/mnt/storage';
        statusText = stor.mounted ? 'MOUNTED' : 'READY';
        badgeClass = stor.mounted ? 'card-badge emerald' : 'card-badge amber';
        iconSvg = iconDrive;

        const cap = (stor.used || '--') + ' / ' + (stor.total || target.size || '--') + (stor.use_pct ? ` (${stor.use_pct}%)` : '');
        const devNode = stor.device || matchedStorDev.device || '/dev/sda1';
        const busSpd = Number(target.speed_mbps || matchedStorDev.speed_mbps || 0);
        const busLabel = busSpd >= 5000 ? 'USB 3.0 (5 Gbps)' : (busSpd > 0 && busSpd < 5000 ? 'USB 2.0 (480 Mbps)' : (matchedStorDev.standard || 'USB Storage'));
        const lanHost = net.lan_ip || window.location.hostname || '10.0.0.1';
        const shareName = stor.share_name || matchedStorDev.share_name || 'Pendrive';
        const share = `\\\\${lanHost}\\${shareName}`;

        rows += renderInfoRow(iconDrive, 'Capacity', cap);
        rows += renderInfoRow(iconPort, 'Storage Device', devNode);
        rows += renderInfoRow(iconSpeed, 'Bus Interface', busLabel);
        rows += renderInfoRow(iconLink, 'Network Share', share, share);
      }
      // CASE 5: USB Hub
      else if (target.type === 'hub') {
        const hub = cache.usb_hub || {};
        title = target.model || hub.model || 'GL3523 USB 3.0 Hub';
        sub = target.manufacturer || hub.manufacturer || 'GenesysLogic';
        statusText = 'ACTIVE';
        badgeClass = 'card-badge emerald';
        iconSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><circle cx="12" cy="6" r="2"/><path d="M12 9v3M6 16l4-2.5M18 16l-4-2.5"/></svg>';

        const totalPorts = (hub.ports || target.ports || 4) + ' Ports';
        const activePorts = (hub.connected_count || target.connected_count || 1) + ' Connected';
        const speed = (hub.speed_mbps || 5000) + ' Mbps (USB 3.0)';

        rows += renderInfoRow(iconPort, 'Total Ports', totalPorts);
        rows += renderInfoRow(iconLink, 'Active Devices', activePorts);
        rows += renderInfoRow(iconSpeed, 'Standard Speed', speed);
      }
      // CASE 6: Physical Switch / Port
      else if (isPort || target.portId || target.label?.startsWith('LAN') || target.label?.startsWith('WAN')) {
        const portName = target.label || target.name || 'Switch Port';
        title = portName;
        sub = target.id || 'Ethernet Port';
        const wanLive = (target.id === 'root-wan' || /^WAN\b/i.test(portName)) ? resolveRootWanPortTelemetry(window._topoTree, cache) : null;
        const portStatusRaw = String(target.status || wanLive?.status || '').toLowerCase();
        const hasChild = !!(target.child || portStatusRaw === 'up' || target.link_up === true || wanLive?.link_up);
        statusText = hasChild ? 'LINK UP' : 'EMPTY';
        badgeClass = hasChild ? 'card-badge emerald' : 'card-badge zinc';
        iconSvg = iconPort;

        const role = target.role ? target.role.toUpperCase() : (hasChild ? 'CONNECTED' : 'STANDBY');
        const uplinkModeLbl = String(target.uplink_mode || wanLive?.uplink_mode || '').toLowerCase();
        const attached = target.child
          ? (target.child.name || target.child.ip || 'Connected Entity')
          : (hasChild && (target.id === 'root-wan' || /^WAN\b/i.test(portName))
            ? (uplinkModeLbl === 'pppoe' ? 'ISP PPPoE' : (uplinkModeLbl ? `WAN (${uplinkModeLbl.toUpperCase()})` : 'WAN Uplink'))
            : 'None');
        const attachedIp = target.child?.ip || (hasChild && (target.id === 'root-wan' || /^WAN\b/i.test(portName)) ? (cache.network?.wan_ip || '--') : '--');

        const portSpdNum = Number(target.speed_mbps || target.speed || wanLive?.speed_mbps || target.child?.speed_mbps || 0);
        const portSpdStr = portSpdNum >= 1000
          ? `${portSpdNum % 1000 === 0 ? portSpdNum / 1000 : (portSpdNum / 1000).toFixed(1)} Gbps`
          : (portSpdNum > 0 ? `${Math.round(portSpdNum)} Mbps` : '');
        const duplexRaw = String(target.duplex || wanLive?.duplex || '').trim();
        const duplexStr = duplexRaw ? (/duplex/i.test(duplexRaw) ? duplexRaw : `${duplexRaw.charAt(0).toUpperCase() + duplexRaw.slice(1)} Duplex`) : '';
        const statusDetail = hasChild ? ([portSpdStr, duplexStr].filter(Boolean).join(' ') || 'Link Up') : 'Link Down';

        rows += renderInfoRow(iconPort, 'Port Status', statusDetail);
        rows += renderInfoRow(iconLink, 'Port Role', role);
        rows += renderInfoRow(iconClients, 'Attached Host', attached);
        if (attachedIp && attachedIp !== '--') {
          rows += renderInfoRow(iconIp, target.child?.ip ? 'Host IP' : 'WAN IP', attachedIp, attachedIp);
        }
      }
      // CASE 7: Connected Client Device
      else {
        const ip = target.ip || '--';
        const mac = target.mac || '--';
        const liveClient = clients.find(c => (ip && c.ip === ip) || (mac && mac !== '--' && c.mac && c.mac.toLowerCase() === mac.toLowerCase()));
        const staInfo = findLiveStationTelemetry(mac, ip);

        title = target.name || liveClient?.name || liveClient?.hostname || 'Client Device';
        sub = ip;
        const isBlocked = !!(target.blocked || liveClient?.blocked || (typeof S.blockedIps !== 'undefined' && S.blockedIps.has(ip)));
        const isOnline = liveClient ? (liveClient.connected !== false) : (target.status !== 'offline');

        statusText = isBlocked ? 'BLOCKED' : (isOnline ? 'ONLINE' : 'OFFLINE');
        badgeClass = isBlocked ? 'card-badge red' : (isOnline ? 'card-badge emerald' : 'card-badge zinc');
        iconSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';

        const isWifi = !!(target.band || staInfo?.band || liveClient?.band || liveClient?.is_wifi || (liveClient?.conn_type && /wifi/i.test(liveClient.conn_type)));
        const parentLbl = target._parentName || liveClient?.ap_name || staInfo?.apName || (router.hostname || 'Home-Gateway');
        const bandLbl = target.band || staInfo?.band || liveClient?.band || '';
        const connVia = isWifi
          ? `${parentLbl} • ${bandLbl && !/^wifi$/i.test(bandLbl) ? `${bandLbl} ` : ''}Wi-Fi`
          : `${parentLbl} • ${liveClient?.port || target._parentPort || 'Ethernet'}`;

        const rawSpeedVal = target.linkSpeed || staInfo?.tx_bitrate || liveClient?.rate || liveClient?.link_speed;
        const parsedRate = parseLinkRate(rawSpeedVal);
        const sigObj = formatSignalStrength(target.signal ?? target.rssi ?? staInfo?.signal ?? liveClient?.signal ?? liveClient?.rssi);

        const rates = (typeof getDeviceRxTxRates === 'function' && ip !== '--') ? getDeviceRxTxRates(ip) : { rx: 0, tx: 0 };
        const rxMb = Number(liveClient?.rx_mb || 0) || (staInfo?.rx_bytes ? staInfo.rx_bytes / 1048576 : 0);
        const txMb = Number(liveClient?.tx_mb || 0) || (staInfo?.tx_bytes ? staInfo.tx_bytes / 1048576 : 0);
        const liveTraf = `↓ ${rates.rx.toFixed(1)} Mbps  ↑ ${rates.tx.toFixed(1)} Mbps`;
        const totSub = (rxMb > 0 || txMb > 0) ? `Total: ↓ ${rxMb.toFixed(1)} MB  ↑ ${txMb.toFixed(1)} MB` : '';

        const leaseTime = liveClient?.lease_expires || liveClient?.lease || '--';
        const seenAgo = liveClient?.last_seen ? formatRelativeAgo(liveClient.last_seen) : '';
        const uptimeStr = staInfo?.uptime || (target.connected_sec ? formatDurationShort(target.connected_sec) : '') || liveClient?.uptime || (isOnline ? (seenAgo === 'just now' ? 'Active now' : (seenAgo ? `Seen ${seenAgo}` : 'Connected')) : (seenAgo ? `Last seen ${seenAgo}` : 'Offline'));

        rows += renderInfoRow(iconLink, 'Connected To', connVia);
        if (sigObj) {
          rows += renderInfoRow(iconWifi, 'Signal Strength', sigObj.text, null, null, sigObj.color);
        }
        rows += renderInfoRow(iconSpeed, 'Link Rate', parsedRate.primary, null, parsedRate.phy);
        rows += renderInfoRow(iconSpeed, 'Live Traffic', liveTraf, null, totSub);
        rows += renderInfoRow(iconUptime, 'Connected / Uptime', uptimeStr);
        rows += renderInfoRow(iconIp, 'IP Address', ip, ip !== '--' ? ip : null);
        rows += renderInfoRow(iconMac, 'MAC Address', mac, mac !== '--' ? mac : null);
        if (leaseTime !== '--') {
          rows += renderInfoRow(iconUptime, 'DHCP Lease', leaseTime);
        }
        const devTopApps = _collectDeviceTopApps(ip !== '--' ? ip : '', mac !== '--' ? mac : '', 7);
        if (devTopApps.length) {
          const chipsHtml = devTopApps.map(a =>
            `<button type="button" onclick="closeTopoNodeDetail();switchTab('settings');openSettingPage('acc-live-traffic')" style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;border:1px solid var(--border-main,#2d3440);background:var(--panel-inner,#15181e);color:var(--text-main,#f3f5f8);font-size:11px;font-weight:600;cursor:pointer;" title="${escapeHtml(a.domain || a.label)}"><span style="width:7px;height:7px;border-radius:999px;background:${escapeHtml(a.badge?.bg || '#38bdf8')};flex-shrink:0;"></span><span>${escapeHtml(a.label)}</span></button>`
          ).join('');
          rows += `<div class="topo-info-row topo-apps-row"><div class="topo-info-label"><span class="topo-info-icon-wrap">${iconLink}</span><span>Active Apps (${devTopApps.length})</span></div><div class="topo-apps-chips">${chipsHtml}</div></div>`;
        }
      }

      const pillCls = badgeClass.includes('red')
        ? 'mn-pill mn-pill-poor'
        : (badgeClass.includes('amber')
          ? 'mn-pill mn-pill-fair'
          : (badgeClass.includes('zinc') ? 'mn-pill mn-pill-neutral' : 'mn-pill mn-pill-good'));

      if (titleEl) titleEl.textContent = title;
      if (subEl) subEl.textContent = sub;
      if (badgeEl) {
        badgeEl.textContent = statusText;
        badgeEl.className = pillCls;
      }
      if (iconBox) iconBox.innerHTML = iconSvg;
      if (bodyEl) {
        bodyEl.innerHTML = `<div class="mn-surface-group topo-info-list">${rows}</div>`;
      }

      const footerEl = document.getElementById('topoNodeDetailFooter');
      if (footerEl) {
        const actions = [];
        const rawPeerIp = (target.ip && target.ip !== '--' && target.ip !== 'Online' && target.ip !== 'Connected')
          ? String(target.ip).split(/[\s,/]+/)[0]
          : '';
        const isLocalRoot = target.id === 'root' || (target.type === 'router' && !target.uplinkPort && !target.is_maxnet_peer && !target.mode);
        const isLocalWan = target.id === 'wan-uplink' || target.type === 'wan' || (target.isRepeater && !target.uplinkPort && !rawPeerIp);
        const isPeerRouter = !isLocalRoot && !isLocalWan && (
          target.type === 'repeater' ||
          target.type === 'ap_bridge' ||
          target.type === 'mesh_bridge' ||
          target.type === 'router' ||
          target.type === 'mesh_node' ||
          target.type === 'ap' ||
          !!target.is_maxnet_peer
        );

        if (isLocalRoot) {
          actions.push(`<button type="button" class="mn-btn" onclick="closeTopoNodeDetail();openSettingPage('acc-sys-info')">Device Info</button>`);
          actions.push(`<button type="button" class="mn-btn mn-btn-primary" onclick="closeTopoNodeDetail();openSettingPage('acc-network')">Network Settings</button>`);
        } else if (isLocalWan) {
          actions.push(`<button type="button" class="mn-btn" onclick="closeTopoNodeDetail();openSettingPage('acc-usb-wan')">USB Tethering</button>`);
          actions.push(`<button type="button" class="mn-btn mn-btn-primary" onclick="closeTopoNodeDetail();openSettingPage('acc-operation-mode')">Operation Mode</button>`);
        } else if (isPeerRouter) {
          const hasPeerMaxnet = !!(target.is_maxnet_peer || target.mode || target.type === 'repeater' || target.type === 'ap_bridge' || target.type === 'mesh_bridge');
          const peerHost = fmtUrlHost(rawPeerIp);
          if (rawPeerIp && hasPeerMaxnet) {
            actions.push(`<a class="mn-btn" href="${escapeHtml(safeHttpUrl(`https://${peerHost}/`))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none; display:inline-flex; align-items:center; justify-content:center;">Router WebUI</a>`);
            actions.push(`<a class="mn-btn mn-btn-primary" href="${escapeHtml(safeHttpUrl(`https://${peerHost}/#setting=acc-operation-mode`))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none; display:inline-flex; align-items:center; justify-content:center;">Operation Mode</a>`);
          } else if (target.type === 'mesh_node' || target.type === 'ap') {
            actions.push(`<button type="button" class="mn-btn" onclick="closeTopoNodeDetail();openSettingPage('acc-mesh-network')">Mesh Network</button>`);
            if (rawPeerIp) {
              actions.push(`<a class="mn-btn mn-btn-primary" href="${escapeHtml(safeHttpUrl(`http://${peerHost}/`))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none; display:inline-flex; align-items:center; justify-content:center;">Open WebUI</a>`);
            }
          } else if (rawPeerIp) {
            actions.push(`<a class="mn-btn mn-btn-primary" href="${escapeHtml(safeHttpUrl(`https://${peerHost}/`))}" target="_blank" rel="noopener noreferrer" style="text-decoration:none; display:inline-flex; align-items:center; justify-content:center;">Router WebUI</a>`);
          }
        } else if (target.type === 'storage' || target.device_type === 'storage') {
          actions.push(`<button type="button" class="mn-btn" onclick="closeTopoNodeDetail(); openDufsPortal();">Port 5000 UI</button>`);
          actions.push(`<button type="button" class="mn-btn mn-btn-primary" onclick="closeTopoNodeDetail();openSettingPage('acc-smb-storage')">Storage Settings</button>`);
        } else if (isPort || target.portId || target.label?.startsWith('LAN') || target.label?.startsWith('WAN')) {
          actions.push(`<button type="button" class="mn-btn mn-btn-primary" onclick="openTopoNodeSettings()">Topology Mapping</button>`);
        } else if (target.ip && target.ip !== '--') {
          actions.push(`<button type="button" class="mn-btn mn-btn-primary" onclick="openTopoNodeClientPage()">Manage Client</button>`);
        }
        if (actions.length > 0) {
          footerEl.innerHTML = actions.join('');
          footerEl.style.display = 'flex';
        } else {
          footerEl.innerHTML = '';
          footerEl.style.display = 'none';
        }
      }

      openModalOverlay(overlay);
    }

export function closeTopoNodeDetail() {
      const overlay = document.getElementById('topoNodeDetailOverlay');
      closeModalOverlay(overlay);
      S._activeDetailTarget = null;
      if (typeof highlightPathToRoot === 'function') {
        highlightPathToRoot(null);
      }
    }

export function openModalOverlay(overlay) {
      if (!overlay) return;
      if (overlay.parentElement !== document.body) {
        document.body.appendChild(overlay);
      }
      clearTimeout(overlay._closeTimer);
      overlay.classList.remove('closing', 'active');
      overlay.style.display = 'flex';
      void overlay.offsetWidth;
      requestAnimationFrame(() => {
        overlay.classList.add('active');
        const card = overlay.querySelector('.android-modal-card, .logout-modal-card');
        if (card && !overlay.contains(document.activeElement)) {
          if (!card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
          try { card.focus({ preventScroll: true }); } catch (e) {}
        }
      });
    }

export function closeModalOverlay(overlay, onAfterClose) {
      if (!overlay) {
        if (typeof onAfterClose === 'function') onAfterClose();
        return;
      }
      clearTimeout(overlay._closeTimer);
      overlay.classList.remove('active');
      overlay.classList.add('closing');
      const animOff = document.body.classList.contains('no-anim') || document.body.classList.contains('lite-mode');
      if (animOff) {
        overlay.style.display = 'none';
        overlay.classList.remove('closing');
        if (typeof onAfterClose === 'function') onAfterClose();
        return;
      }
      overlay._closeTimer = setTimeout(() => {
        if (!overlay.classList.contains('active')) {
          overlay.style.display = 'none';
          overlay.classList.remove('closing');
          if (typeof onAfterClose === 'function') onAfterClose();
        }
      }, 270);
    }

export function syncMobileModalViewport() {
      const viewport = window.visualViewport;
      if (!viewport) return;
      document.documentElement.style.setProperty('--maxnet-modal-vh', `${Math.round(viewport.height)}px`);
      document.documentElement.style.setProperty('--maxnet-modal-top', `${Math.round(viewport.offsetTop)}px`);
      const kbdOpen = viewport.height < (window.innerHeight - 130);
      document.body.classList.toggle('kbd-open', kbdOpen);
    }

export function showTopoEvidenceModal(node, e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const overlay = document.getElementById('topoEvidenceModalOverlay');
      if (!overlay) return;
      if (overlay.parentElement !== document.body) {
        document.body.appendChild(overlay);
      }
      const titleEl = document.getElementById('topoEvidenceModalTitle');
      const subEl = document.getElementById('topoEvidenceModalSub');
      const badgeEl = document.getElementById('topoEvidenceConfidenceBadge');
      const bodyEl = document.getElementById('topoEvidenceModalBody');

      const conf = (node && node.confidence) || ((node && node.evidence && node.evidence.length >= 2) ? 'High' : 'Medium');
      if (titleEl) titleEl.textContent = ((node && (node.name || node.ip)) || 'Network Node') + ' Evidence';
      if (subEl) subEl.textContent = `Role: ${(node && node.type ? node.type : 'device').toUpperCase()} \u2022 IP: ${(node && node.ip) || '--'} \u2022 MAC: ${(node && node.mac) || '--'}`;
      if (badgeEl) {
        badgeEl.textContent = `${conf.toUpperCase()} CONFIDENCE`;
        badgeEl.className = 'card-badge ' + (conf === 'High' ? 'emerald' : (conf === 'Medium' ? 'sky' : 'amber'));
      }

      const evidenceList = (node && Array.isArray(node.evidence) && node.evidence.length > 0) ? node.evidence : [
        (node && node.type === 'router') ? 'Host Gateway configured as primary network router' :
        (node && node.type === 'mesh_node') ? 'Synced MAXNET Mesh Node (802.11r/k/v Roaming)' :
        (node && node.type === 'ap') ? 'Identified as infrastructure node via multi-MAC bridge port' :
        'Direct client connected to local network interface'
      ];

      const metrics = (node && node.metrics) || {};
      let metricsHtml = '';
      if (metrics.ping_avg_ms !== undefined || metrics.vendor || metrics.port_mac_count !== undefined) {
        metricsHtml = `
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:8px; margin-bottom:14px;">
            <div style="background:rgba(255,255,255,0.03); padding:8px 10px; border-radius:6px; border:1px solid rgba(255,255,255,0.06);">
              <div style="color:var(--text-dim); font-size:9.5px;">PING MEDIAN</div>
              <div style="color:${metrics.ping_avg_ms < 5 ? '#10b981' : '#38bdf8'}; font-weight:800; font-family:var(--font-mono); font-size:12px;">${metrics.ping_avg_ms ? metrics.ping_avg_ms + ' ms' : '--'}</div>
            </div>
            <div style="background:rgba(255,255,255,0.03); padding:8px 10px; border-radius:6px; border:1px solid rgba(255,255,255,0.06);">
              <div style="color:var(--text-dim); font-size:9.5px;">PORT MAC COUNT</div>
              <div style="color:var(--text-main); font-weight:800; font-family:var(--font-mono); font-size:12px;">${metrics.port_mac_count !== undefined ? metrics.port_mac_count : '--'}</div>
            </div>
            <div style="background:rgba(255,255,255,0.03); padding:8px 10px; border-radius:6px; border:1px solid rgba(255,255,255,0.06);">
              <div style="color:var(--text-dim); font-size:9.5px;">OUI VENDOR</div>
              <div style="color:var(--text-main); font-weight:700; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(metrics.vendor || '--')}</div>
            </div>
          </div>
        `;
      }

      if (bodyEl) {
        bodyEl.innerHTML = `
          <div style="font-family:var(--font-mono); font-size:11.5px;">
            ${metricsHtml}
            <div style="color:var(--text-dim); font-size:10px; font-weight:800; text-transform:uppercase; margin-bottom:6px; letter-spacing:0.5px;">Verified Signals & Classification Evidence:</div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${evidenceList.map((ev, idx) => `
                <div style="display:flex; align-items:flex-start; gap:8px; background:rgba(255,255,255,0.02); padding:8px 10px; border-radius:6px; border:1px solid rgba(255,255,255,0.04);">
                  <span style="color:#10b981; font-weight:800; font-size:11px;">[0${idx + 1}]</span>
                  <span style="color:var(--text-main); line-height:1.4;">${escapeHtml(ev)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }

      openModalOverlay(overlay);
    }

export function closeTopoEvidenceModal() {
      closeModalOverlay(document.getElementById('topoEvidenceModalOverlay'));
    }

export function fitTopologyToScreen() {
      resetTopologyZoom();
    }

export function openTopologySettingsFromCanvas() {
      if (typeof switchTab === 'function') switchTab('settings');
      if (typeof openSettingPage === 'function') openSettingPage('acc-topo-layers');
    }

export function syncTopoMoreMenuToggles() {
      const p = getTopologyPrefs();
      const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
      setChk('topoMenuShowMap', !!p.showMap);
      setChk('topoMenuShowGlow', p.showGlow !== false);
      setChk('topoMenuShowWifiClients', p.showWifiClients !== false);
      setChk('topoMenuShowWifiBands', !!p.showWifiBands);
      setChk('topoMenuShowFirewall', !!p.showFirewall);
      setChk('topoMenuShowAdblock', !!p.showAdblock);
      setChk('topoMenuShowSpeeds', !!p.showSpeeds);
      setChk('topoMenuShowLatency', !!p.showLatency);
      setChk('topoMenuShowOffline', !!p.showOffline);
      setChk('topoMenuShowAnchors', !!p.showAnchors);
      setChk('topoMenuAnimFlow', (p.animMode || 'flowing') === 'flowing');
    }

export function toggleTopoMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('topoMoreMenuDropdown');
      const btn = document.getElementById('topoMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display !== 'flex';
      if (open) syncTopoMoreMenuToggles();
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeTopoMoreMenu() {
      const dd = document.getElementById('topoMoreMenuDropdown');
      const btn = document.getElementById('topoMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function openTopoNodeSettings() {
      const target = S._activeDetailTarget;
      const isPort = S._activeDetailIsPort;
      closeTopoNodeDetail();
      if (typeof switchTab === 'function') switchTab('settings');
      setTimeout(() => {
        const acc = document.getElementById('acc-topo-layers');
        if (acc && !acc.classList.contains('active')) {
          toggleAccordion('acc-topo-layers');
        }
        if (target) {
          const elId = isPort ? ('topoPortRow_' + target.id) : ('topoNodeCard_' + target.id);
          const el = document.getElementById(elId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            el.style.borderColor = '#38bdf8';
            setTimeout(() => { el.style.borderColor = ''; }, 2500);
          }
        }
      }, 150);
    }

export function openTopoNodeClientPage() {
      const target = S._activeDetailTarget;
      closeTopoNodeDetail();
      if (target && target.ip) {
        if (typeof switchTab === 'function') switchTab('settings');
        if (typeof openSettingPage === 'function') openSettingPage('acc-lan-clients');
        setTimeout(() => {
          if (typeof openDhcpClientDetail === 'function') {
            openDhcpClientDetail(target.ip, true);
          }
        }, 120);
      }
    }

export function drawPeopleIcon(x, y, color, parent) {
      const g = S.mk("g", { transform: `translate(${x}, ${y})`, style: `color:${color}; pointer-events:none;` }, parent);
      // Head
      S.mk("circle", { cx: 2.8, cy: 2, r: 1.4, fill: "none", stroke: "currentColor", "stroke-width": 0.95 }, g);
      // Body / Shoulders
      S.mk("path", { d: "M 0.5 7.2 C 0.5 4.8, 5.1 4.8, 5.1 7.2", fill: "none", stroke: "currentColor", "stroke-width": 0.95, "stroke-linecap": "round" }, g);
      return g;
    }

export function drawMobileIcon(x, y, color, parent) {
      const g = S.mk("g", { transform: `translate(${x}, ${y - 11})`, style: `color:${color}; pointer-events:none;` }, parent);
      // Mobile phone body
      S.mk("rect", { x: 0, y: 0, width: 13, height: 22, rx: 3, ry: 3, fill: "none", stroke: "currentColor", "stroke-width": 1.25 }, g);
      // Screen speaker slit / camera
      S.mk("line", { x1: 4.5, y1: 3, x2: 8.5, y2: 3, stroke: "currentColor", "stroke-width": 1, "stroke-linecap": "round" }, g);
      // Home indicator dot
      S.mk("circle", { cx: 6.5, cy: 18.5, r: 1, fill: "currentColor" }, g);
      return g;
    }

export function drawSsdIcon(x, y, color, parent) {
      const g = S.mk("g", { transform: `translate(${x}, ${y - 11})`, style: `color:${color}; pointer-events:none;` }, parent);
      // Top connector notch
      S.mk("rect", { x: 3.5, y: 0, width: 7, height: 2.5, rx: 0.5, fill: "none", stroke: "currentColor", "stroke-width": 1.0 }, g);
      // Main SSD enclosure body
      S.mk("rect", { x: 0, y: 2, width: 14, height: 20, rx: 2.5, ry: 2.5, fill: "none", stroke: "currentColor", "stroke-width": 1.25 }, g);
      // Internal circuit / cooling grooves
      S.mk("line", { x1: 3, y1: 7, x2: 11, y2: 7, stroke: "currentColor", "stroke-width": 1, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: 3, y1: 10, x2: 11, y2: 10, stroke: "currentColor", "stroke-width": 1, "stroke-linecap": "round" }, g);
      // Small label and status LED
      S.mk("rect", { x: 3, y: 14.5, width: 5, height: 3.5, rx: 0.6, fill: "none", stroke: "currentColor", "stroke-width": 0.8 }, g);
      S.mk("circle", { cx: 10.5, cy: 16.5, r: 1, fill: "currentColor" }, g);
      return g;
    }

export function drawPendriveIconV1(x, y, color, parent) {
      const g = S.mk("g", { transform: `translate(${x}, ${y - 11})`, style: `color:${color}; pointer-events:none;` }, parent);
      // Top metal USB connector plug
      S.mk("rect", { x: 3.5, y: 0, width: 7, height: 5, rx: 0.5, fill: "none", stroke: "currentColor", "stroke-width": 1.0 }, g);
      S.mk("line", { x1: 5.2, y1: 2, x2: 5.2, y2: 3.5, stroke: "currentColor", "stroke-width": 0.8, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: 8.8, y1: 2, x2: 8.8, y2: 3.5, stroke: "currentColor", "stroke-width": 0.8, "stroke-linecap": "round" }, g);
      // Main thumb drive body
      S.mk("rect", { x: 1.5, y: 5, width: 11, height: 16, rx: 2, ry: 2, fill: "none", stroke: "currentColor", "stroke-width": 1.25 }, g);
      // Middle grip groove
      S.mk("line", { x1: 3.5, y1: 11, x2: 10.5, y2: 11, stroke: "currentColor", "stroke-width": 1, "stroke-linecap": "round" }, g);
      // Bottom lanyard hole
      S.mk("circle", { cx: 7, cy: 17.5, r: 1.2, fill: "none", stroke: "currentColor", "stroke-width": 1.0 }, g);
      return g;
    }

export function resolveDeviceDisplayName(dev) {
      if (!dev) return 'Unknown Device';
      const ip = (dev.ip || '').trim();
      const mac = (dev.mac || '').toLowerCase().trim();

      // 1. Manual User Name (saved in localStorage / custom config)
      if (typeof getCustomDeviceName === 'function') {
        const manual = getCustomDeviceName(mac || ip);
        if (manual && manual.trim()) return manual.trim();
      }

      // 2. DHCP Hostname
      const dhcp = (dev.hostname || dev.dhcp_hostname || dev.dhcp_name || '').trim();
      if (dhcp && dhcp !== '*' && !isStaleDeviceLabel(dhcp, ip)) {
        const cleaned = cleanDeviceLabel(dhcp);
        if (cleaned && cleaned.toLowerCase() !== 'device' && cleaned.toLowerCase() !== 'unknown') return cleaned;
      }

      // 3. Device Name property
      const name = (dev.name || '').trim();
      if (name && !isStaleDeviceLabel(name, ip) && !name.toLowerCase().startsWith('device') && !name.toLowerCase().startsWith('unknown')) {
        const cleaned = cleanDeviceLabel(name);
        if (cleaned && cleaned.toLowerCase() !== 'device' && cleaned.toLowerCase() !== 'unknown') return cleaned;
      }

      // 4. mDNS name
      const mdns = (dev.mdns || dev.dns_name || '').trim();
      if (mdns && !isStaleDeviceLabel(mdns, ip)) {
        const cleaned = cleanDeviceLabel(mdns.replace(/\.local$/i, '').replace(/\.lan$/i, ''));
        if (cleaned && cleaned.toLowerCase() !== 'device' && cleaned.toLowerCase() !== 'unknown') return cleaned;
      }

      // 5. OUI Vendor
      const vendor = (dev.vendor || (dev.metrics && dev.metrics.vendor) || '').trim();
      if (vendor && !vendor.toLowerCase().includes('unknown') && !isStaleDeviceLabel(vendor, ip)) {
        return cleanDeviceLabel(vendor);
      }

      return 'Unknown Device';
    }

export function isStaleDeviceLabel() {
      return false;
    }

export function cleanDeviceLabel(str) {
      if (!str) return 'Unknown Device';
      return str.replace(/\.lan$/i, '').replace(/\.local$/i, '').replace(/\s*\[(PC|PHONE|STORAGE|ROUTER|CCTV|TV)\]/gi, '').trim();
    }

function _isUnknownOrOfflineClient(dev) {
      if (!dev) return true;
      if (dev.status === 'offline' || dev.connected === false) return true;
      const disp = String(resolveDeviceDisplayName(dev) || '').trim();
      return !disp || /^(unknown(\s+device)?|unnamed|device|client|\*)$/i.test(disp);
    }

export function classifyLanDevice(client) {
      if (!client) return { type: 'unknown', title: 'Unknown Device', icon: 'unknown', color: '#64748b', badge: 'UNKNOWN' };

      const dispName = String(resolveDeviceDisplayName(client) || '').toLowerCase().trim();
      const rawName = String(client.name || '').toLowerCase().trim();
      const hostName = String(client.hostname || client.dhcp_hostname || client.dhcp_name || '').toLowerCase().trim();
      const nameList = Array.from(new Set([rawName, hostName, dispName].filter(Boolean)));
      const name = nameList.join(' ');
      const vendor = String(client.vendor || '').toLowerCase().trim();
      const mac = String(client.mac || '').toLowerCase().trim();
      const combined = `${name} ${vendor}`.trim();
      const isGenericLabel = !dispName || /^(unknown(\s+device)?|unnamed|device|client|\*)$/i.test(dispName);

      // 1. Storage / NAS / Synology / TrueNAS
      if (/\b(synology|nas|truenas|qnap|freenas|openmediavault|omv)\b/i.test(combined) ||
          name.includes('storage') || mac.startsWith('00:11:32')) {
        return { type: 'nas', title: (name.includes('synology') || mac.startsWith('00:11:32')) ? 'Synology NAS' : 'Network Storage / NAS', icon: 'nas', color: '#c084fc', badge: 'STORAGE' };
      }

      // 2. CCTV / IP Camera / DVR / NVR
      if (/(cam|cctv|dvr|nvr|ipcam|hikvision|dahua|cpplus|cp\s*plus|reolink|ezviz|imou|uniview|lorex|swann|v380|yoosee)/i.test(combined)) {
        return { type: 'cctv', title: 'CCTV / IP Cam', icon: 'cctv', color: '#f59e0b', badge: 'CCTV' };
      }

      // 3. IoT / Smart Home / Espressif ESP8266/ESP32 / Sonoff / Tuya / WLED / Smart Sensor
      const espressifOui = /^(24:0a:c4|30:ae:a4|84:f3:eb|bc:dd:c2|ec:fa:bc|c8:2b:96|40:f5:20|ac:67:b2|94:b9:7e|a0:20:a6|cc:50:e3|dc:4f:22|08:3a:f2|7c:9e:bd|b4:e6:2d|d8:f1:5b|4c:11:ae|a4:cf:12|c4:4f:33)/i;
      if (nameList.some(n => /^esp([_-]?|\d|led|light|lamp|relay|plug|switch|sensor|cam|home|node|bot)/i.test(n)) ||
          /(espressif|esp32|esp8266|esp01|sonoff|tuya|tasmota|shelly|wled|zigbee|switchbot|smartplug|smart[-_ ]?bulb|homeassistant|homekit|arduino|nodemcu|matter|sensor|relay|led[-_]?strip|thermostat)/i.test(combined) ||
          espressifOui.test(mac)) {
        return { type: 'iot', title: 'IoT / Smart Device', icon: 'iot', color: '#14b8a6', badge: 'IOT' };
      }

      // 4. Mobile Phone / Tablet
      if (/(iphone|ipad|galaxy|redmi|poco|xiaomi|vivo|oppo|realme|oneplus|pixel|android|huawei|honor|motorola|moto|iqoo|infinix|tecno|nothing|nokia|mobile|phone|tablet|tab-)/i.test(name) ||
          nameList.some(n => /^mi[-_ ]?([a-z]?\d|note|pad|mix|max|fold|lite|pro|ultra)/i.test(n) || /^galaxy[-_]/i.test(n) || /^sm-[a-z]\d{3}/i.test(n) || /^m\d{4}[a-z0-9]+$/i.test(n) || /^2\d{6}[a-z0-9]{2,4}$/i.test(n)) ||
          /\b(samsung|xiaomi|oneplus|oppo|realme|vivo|motorola|huawei|infinix|tecno|transsion)\b/i.test(vendor)) {
        const title = name.includes('iphone') ? 'iPhone' : (name.includes('ipad') ? 'iPad' : 'Mobile Phone');
        return { type: 'phone', title: title, icon: 'phone', color: '#38bdf8', badge: 'PHONE' };
      }

      // 5. Desktop / Workstation / PC / Tower / Server (distinct from portable laptop)
      if (/(desktop|workstation|tower|imac|mac[-_ ]?mini|mac[-_ ]?studio|mac[-_ ]?pro|optiplex|thinkcentre|precision|prodesk|elitedesk|nuc|server|proxmox|homelab)/i.test(combined) ||
          (/\b(ubuntu|fedora|debian|arch|manjaro|gentoo|nixos|linux|windows|win10|win11)\b/i.test(name) && !name.includes('laptop')) ||
          nameList.some(n => /(^[a-z0-9_-]+os$|desktop-|pc-)/i.test(n) && !/(ios|tvos|watchos|ipados)/i.test(n)) ||
          (/\bpc\b/i.test(name) && !/(laptop|notebook|thinkpad|macbook)/i.test(name))) {
        return { type: 'desktop', title: 'Desktop / Workstation', icon: 'desktop', color: '#10b981', badge: 'DESKTOP' };
      }

      // 6. Laptop / Notebook
      if (/(laptop|notebook|macbook|thinkpad|ideapad|zenbook|vivobook|chromebook|ultrabook|surface|xps|inspiron|latitude|elitebook|probook|legion|rog|omen)/i.test(combined) ||
          nameList.some(n => /^laptop-/i.test(n))) {
        return { type: 'laptop', title: 'Laptop / Notebook', icon: 'laptop', color: '#10b981', badge: 'LAPTOP' };
      }

      // 7. Smart TV / Media Player / Streaming
      if (/(androidtv|firetv|appletv|chromecast|roku|bravia|lgwebostv|samsungtv|mibox|shield|smart[-_ ]?tv|\btv\b)/i.test(name)) {
        return { type: 'tv', title: 'Smart TV', icon: 'tv', color: '#a855f7', badge: 'TV' };
      }

      // 8. Smart Speaker / Voice Assistant
      if (/(echo|alexa|nest|homepod|google-home|speaker|sonos)/i.test(name)) {
        return { type: 'speaker', title: 'Smart Speaker', icon: 'speaker', color: '#ec4899', badge: 'AUDIO' };
      }

      // 9. Printer / Scanner
      if (/(printer|epson|canon|brother|xerox|laserjet|deskjet)/i.test(combined)) {
        return { type: 'printer', title: 'Network Printer', icon: 'printer', color: '#6366f1', badge: 'PRINT' };
      }

      // 10. Gaming Console
      if (/(playstation|ps4|ps5|xbox|nintendo|steamdeck)/i.test(name) || (name.includes('switch') && !name.includes('hub') && !name.includes('poe'))) {
        return { type: 'console', title: 'Gaming Console', icon: 'console', color: '#f43f5e', badge: 'GAME' };
      }

      // 11. Secondary Router / Access Point / Switch
      if (/(router|accesspoint|repeater|extender|maxnet|openwrt|tplink|tp-link|tenda|netgear|mercusys|dlink|miwifi|mikrotik|ubiquiti|unifi)/i.test(combined) ||
          /\b(switch|asus)\b/i.test(name)) {
        return { type: 'router', title: 'Access Point / Router', icon: 'router', color: '#0284c7', badge: 'ROUTER' };
      }

      // 12. Unknown / unnamed clients -> muted unknown device icon (do not guess phone from privacy MAC)
      if (isGenericLabel) {
        return { type: 'unknown', title: 'Unknown Device', icon: 'unknown', color: '#64748b', badge: 'UNKNOWN' };
      }

      return { type: 'client', title: 'Network Device', icon: 'client', color: '#10b981', badge: 'DEVICE' };
    }

export function drawLanClientDeviceIcon(x, y, devClass, parent) {
      const g = S.mk("g", { class: "topo-client-icon", style: `color:${devClass.color}; pointer-events:none;` }, parent);
      if (devClass.type === 'unknown') {
        S.mk("rect", { x: x - 5.5, y: y - 5.5, width: 11, height: 11, rx: 2.5, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-dasharray": "2.2 1.6" }, g);
        const qt = S.mk("text", { x, y: y + 3.0, "text-anchor": "middle", style: "font-size:8.6px; font-weight:700; font-family:var(--font-mono); fill:currentColor;" }, g);
        qt.textContent = "?";
      } else if (devClass.type === 'phone') {
        S.mk("rect", { x: x - 4, y: y - 6.5, width: 8, height: 13, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 1.5, y1: y - 4.5, x2: x + 1.5, y2: y - 4.5, stroke: "currentColor", "stroke-width": 0.8, "stroke-linecap": "round" }, g);
        S.mk("circle", { cx: x, cy: y + 4.2, r: 0.7, fill: "currentColor" }, g);
      } else if (devClass.type === 'desktop') {
        // Desktop Monitor + Vertical PC Tower
        S.mk("rect", { x: x - 7, y: y - 5.5, width: 9.5, height: 7, rx: 1, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 2.25, y1: y + 1.5, x2: x - 2.25, y2: y + 4, stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 4.5, y1: y + 4, x2: x, y2: y + 4, stroke: "currentColor", "stroke-width": 1.2, "stroke-linecap": "round" }, g);
        S.mk("rect", { x: x + 3.6, y: y - 5.5, width: 4, height: 9.8, rx: 0.9, fill: "none", stroke: "currentColor", "stroke-width": 1.05 }, g);
        S.mk("circle", { cx: x + 5.6, cy: y - 3.2, r: 0.6, fill: "currentColor" }, g);
        S.mk("line", { x1: x + 4.6, y1: y + 1.8, x2: x + 6.6, y2: y + 1.8, stroke: "currentColor", "stroke-width": 0.8, "stroke-linecap": "round" }, g);
      } else if (devClass.type === 'laptop') {
        S.mk("rect", { x: x - 5.5, y: y - 5.5, width: 11, height: 7.5, rx: 1, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 7, y1: y + 3.5, x2: x + 7, y2: y + 3.5, stroke: "currentColor", "stroke-width": 1.3, "stroke-linecap": "round" }, g);
      } else if (devClass.type === 'nas' || devClass.type === 'storage') {
        S.mk("rect", { x: x - 6, y: y - 5.5, width: 12, height: 11, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 4, y1: y - 2, x2: x + 4, y2: y - 2, stroke: "currentColor", "stroke-width": 1.0 }, g);
        S.mk("line", { x1: x - 4, y1: y + 1.5, x2: x + 4, y2: y + 1.5, stroke: "currentColor", "stroke-width": 1.0 }, g);
        S.mk("circle", { cx: x + 3, cy: y - 2, r: 0.6, fill: "currentColor" }, g);
        S.mk("circle", { cx: x + 3, cy: y + 1.5, r: 0.6, fill: "currentColor" }, g);
      } else if (devClass.type === 'cctv') {
        S.mk("path", { d: `M${x + 2} ${y - 3} L${x + 6} ${y - 5.5} L${x + 6} ${y + 5.5} L${x + 2} ${y + 3} Z`, fill: "none", stroke: "currentColor", "stroke-width": 1.0 }, g);
        S.mk("rect", { x: x - 6, y: y - 4, width: 8, height: 8, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("circle", { cx: x - 2, cy: y, r: 1.5, fill: "currentColor" }, g);
      } else if (devClass.type === 'tv') {
        S.mk("rect", { x: x - 6, y: y - 5, width: 12, height: 8.5, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 3, y1: y + 4.5, x2: x + 3, y2: y + 4.5, stroke: "currentColor", "stroke-width": 1.2, "stroke-linecap": "round" }, g);
        S.mk("line", { x1: x, y1: y + 3.5, x2: x, y2: y + 4.5, stroke: "currentColor", "stroke-width": 1.0 }, g);
      } else if (devClass.type === 'router') {
        S.mk("rect", { x: x - 6, y: y - 1, width: 12, height: 6, rx: 1.2, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 3.5, y1: y - 1, x2: x - 3.5, y2: y - 5.5, stroke: "currentColor", "stroke-width": 1.0, "stroke-linecap": "round" }, g);
        S.mk("line", { x1: x + 3.5, y1: y - 1, x2: x + 3.5, y2: y - 5.5, stroke: "currentColor", "stroke-width": 1.0, "stroke-linecap": "round" }, g);
      } else if (devClass.type === 'iot') {
        // Microchip / Smart Sensor IoT icon
        S.mk("rect", { x: x - 4.8, y: y - 4.8, width: 9.6, height: 9.6, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.15 }, g);
        S.mk("rect", { x: x - 2, y: y - 2, width: 4, height: 4, rx: 0.6, fill: "currentColor" }, g);
        [-2.8, 0, 2.8].forEach(d => {
          S.mk("line", { x1: x + d, y1: y - 6.8, x2: x + d, y2: y - 4.8, stroke: "currentColor", "stroke-width": 0.95 }, g);
          S.mk("line", { x1: x + d, y1: y + 4.8, x2: x + d, y2: y + 6.8, stroke: "currentColor", "stroke-width": 0.95 }, g);
          S.mk("line", { x1: x - 6.8, y1: y + d, x2: x - 4.8, y2: y + d, stroke: "currentColor", "stroke-width": 0.95 }, g);
          S.mk("line", { x1: x + 4.8, y1: y + d, x2: x + 6.8, y2: y + d, stroke: "currentColor", "stroke-width": 0.95 }, g);
        });
      } else if (devClass.type === 'speaker') {
        // Smart Speaker icon
        S.mk("rect", { x: x - 4.5, y: y - 6, width: 9, height: 12, rx: 2, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("circle", { cx: x, cy: y - 2, r: 1.2, fill: "currentColor" }, g);
        S.mk("circle", { cx: x, cy: y + 2.5, r: 2.2, fill: "none", stroke: "currentColor", "stroke-width": 0.9 }, g);
      } else if (devClass.type === 'printer') {
        // Network Printer icon
        S.mk("rect", { x: x - 6, y: y - 2, width: 12, height: 7, rx: 1, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("path", { d: `M${x - 4} ${y - 2} L${x - 4} ${y - 6} L${x + 4} ${y - 6} L${x + 4} ${y - 2}`, fill: "none", stroke: "currentColor", "stroke-width": 1.0 }, g);
        S.mk("line", { x1: x - 3, y1: y + 2, x2: x + 3, y2: y + 2, stroke: "currentColor", "stroke-width": 1.0 }, g);
      } else if (devClass.type === 'console') {
        // Gaming Controller icon
        S.mk("rect", { x: x - 6.5, y: y - 4, width: 13, height: 8, rx: 3, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 4, y1: y, x2: x - 2, y2: y, stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
        S.mk("line", { x1: x - 3, y1: y - 1, x2: x - 3, y2: y + 1, stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
        S.mk("circle", { cx: x + 2.5, cy: y - 1, r: 0.6, fill: "currentColor" }, g);
        S.mk("circle", { cx: x + 4, cy: y + 0.8, r: 0.6, fill: "currentColor" }, g);
      } else {
        // Generic Network Endpoint icon (compact terminal/appliance glyph instead of plain dot)
        S.mk("rect", { x: x - 5.5, y: y - 4.5, width: 11, height: 9, rx: 2, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
        S.mk("line", { x1: x - 2.5, y1: y, x2: x + 2.5, y2: y, stroke: "currentColor", "stroke-width": 1.0, "stroke-linecap": "round" }, g);
        S.mk("circle", { cx: x + 3, cy: y - 2, r: 0.7, fill: "currentColor" }, g);
      }
      return g;
    }

export function drawRouterBoxIcon(x, y, color, parent) {
      const g = S.mk("g", { style: `color:${color}; pointer-events:none;` }, parent);
      // Clean modern router vector icon inside node box
      S.mk("rect", { x: x - 8, y: y - 2, width: 16, height: 8, rx: 1.8, fill: "none", stroke: "currentColor", "stroke-width": 1.2 }, g);
      S.mk("line", { x1: x - 4, y1: y - 2, x2: x - 4, y2: y - 7, stroke: "currentColor", "stroke-width": 1.2, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: x + 4, y1: y - 2, x2: x + 4, y2: y - 7, stroke: "currentColor", "stroke-width": 1.2, "stroke-linecap": "round" }, g);
      S.mk("circle", { cx: x - 3, cy: y + 2, r: 0.8, fill: "#10b981" }, g);
      S.mk("circle", { cx: x, cy: y + 2, r: 0.8, fill: "#10b981" }, g);
      S.mk("circle", { cx: x + 3, cy: y + 2, r: 0.8, fill: "currentColor" }, g);
      return g;
    }

export function drawRouterApIcon(x, y, color, parent) {
      const g = S.mk("g", { style: `color:${color}; pointer-events:none;` }, parent);
      S.mk("rect", { x: x - 7, y: y - 2, width: 14, height: 7, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
      S.mk("line", { x1: x - 4, y1: y - 2, x2: x - 4, y2: y - 7, stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: x + 4, y1: y - 2, x2: x + 4, y2: y - 7, stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      S.mk("circle", { cx: x - 3, cy: y + 1.5, r: 0.7, fill: "currentColor" }, g);
      S.mk("circle", { cx: x, cy: y + 1.5, r: 0.7, fill: "currentColor" }, g);
      S.mk("circle", { cx: x + 3, cy: y + 1.5, r: 0.7, fill: "currentColor" }, g);
      return g;
    }

export function drawMeshNodeIcon(x, y, color, parent) {
      const g = S.mk("g", { style: `color:${color}; pointer-events:none;` }, parent);
      S.mk("line", { x1: x, y1: y - 5.5, x2: x - 5.5, y2: y + 4.5, stroke: "currentColor", "stroke-width": 1.15, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: x, y1: y - 5.5, x2: x + 5.5, y2: y + 4.5, stroke: "currentColor", "stroke-width": 1.15, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: x - 5.5, y1: y + 4.5, x2: x + 5.5, y2: y + 4.5, stroke: "currentColor", "stroke-width": 1.15, "stroke-linecap": "round" }, g);
      S.mk("circle", { cx: x, cy: y - 5.5, r: 2.0, fill: "#10b981", stroke: "currentColor", "stroke-width": 0.9 }, g);
      S.mk("circle", { cx: x - 5.5, cy: y + 4.5, r: 1.9, fill: "currentColor" }, g);
      S.mk("circle", { cx: x + 5.5, cy: y + 4.5, r: 1.9, fill: "currentColor" }, g);
      return g;
    }

export function drawSwitchIcon(x, y, color, parent) {
      const g = S.mk("g", { style: `color:${color}; pointer-events:none;` }, parent);
      S.mk("rect", { x: x - 8, y: y - 4, width: 16, height: 8, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.2 }, g);
      [-4.5, -1.5, 1.5, 4.5].forEach(dx => {
        S.mk("rect", { x: x + dx - 1, y: y - 1, width: 2, height: 2, fill: "currentColor" }, g);
      });
      return g;
    }

export function drawWifiAntennaIcon(x, y, color, parent) {
      const g = S.mk("g", { style: `color:${color}; pointer-events:none;` }, parent);
      S.mk("path", { d: `M${x - 4.5} ${y - 3} A6 6 0 0 1 ${x + 4.5} ${y - 3}`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      S.mk("path", { d: `M${x - 2.8} ${y - 0.5} A3.5 3.5 0 0 1 ${x + 2.8} ${y - 0.5}`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      S.mk("circle", { cx: x, cy: y + 2.2, r: 0.9, fill: "currentColor" }, g);
      return g;
    }

export function drawDeviceIcon(x, y, color, deviceType, parent) {
      const dt = (deviceType || "phone").toLowerCase();
      if (dt === "ssd") {
        return drawSsdIcon(x, y, color, parent);
      } else if (dt === "pendrive" || dt === "storage" || dt === "flash" || dt === "usb_flash") {
        return drawPendriveIcon(x, y, color, parent);
      } else {
        return drawMobileIcon(x, y, color, parent);
      }
    }

export function drawNoInternetIconSmall(x, y, color, parent) {
      const g = S.mk("g", { class: "dev-icon-no-net", style: `color:${color || '#ef4444'}; cursor:help;` }, parent);
      S.mk("title", {}, g).textContent = "No Internet Connection";
      S.mk("circle", { cx: x, cy: y, r: 4.5, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
      S.mk("line", { x1: x - 3.2, y1: y - 3.2, x2: x + 3.2, y2: y + 3.2, stroke: "currentColor", "stroke-width": 1.2, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: x - 3.5, y1: y, x2: x + 3.5, y2: y, stroke: "currentColor", "stroke-width": 0.8, opacity: 0.5 }, g);
      return g;
    }

export function drawTetheringIconSmall(x, y, color, parent, scale) {
      const s = (typeof scale === "number") ? scale : 1;
      const attrs = { class: "dev-icon-tether", style: `color:${color || '#10b981'}; cursor:help;` };
      if (s !== 1) {
        attrs.transform = `translate(${x}, ${y}) scale(${s}) translate(${-x}, ${-y})`;
      }
      const g = S.mk("g", attrs, parent);
      S.mk("title", {}, g).textContent = "Hotspot / Tethering Active";
      S.mk("circle", { cx: x, cy: y, r: 1.4, fill: "currentColor" }, g);
      S.mk("path", { d: `M${x - 2.6} ${y - 2.6} a3.6 3.6 0 0 0 0 5.2`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      S.mk("path", { d: `M${x + 2.6} ${y - 2.6} a3.6 3.6 0 0 1 0 5.2`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      S.mk("path", { d: `M${x - 4.6} ${y - 4.6} a6.4 6.4 0 0 0 0 9.2`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      S.mk("path", { d: `M${x + 4.6} ${y - 4.6} a6.4 6.4 0 0 1 0 9.2`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round" }, g);
      return g;
    }

export function drawAdbIconSmall(x, y, color, parent, scale) {
      const s = (typeof scale === "number") ? scale : 1;
      const attrs = { class: "dev-icon-adb", style: `color:${color || '#38bdf8'}; cursor:help;` };
      if (s !== 1) {
        attrs.transform = `translate(${x}, ${y}) scale(${s}) translate(${-x}, ${-y})`;
      }
      const g = S.mk("g", attrs, parent);
      S.mk("title", {}, g).textContent = "ADB Debugging Enabled";
      S.mk("line", { x1: x - 2, y1: y - 2, x2: x - 3.2, y2: y - 3.8, stroke: "currentColor", "stroke-width": 0.9, "stroke-linecap": "round" }, g);
      S.mk("line", { x1: x + 2, y1: y - 2, x2: x + 3.2, y2: y - 3.8, stroke: "currentColor", "stroke-width": 0.9, "stroke-linecap": "round" }, g);
      S.mk("path", { d: `M${x - 3.8} ${y + 1} a3.8 3.8 0 0 1 7.6 0 Z`, fill: "currentColor" }, g);
      S.mk("circle", { cx: x - 1.5, cy: y - 0.5, r: 0.6, fill: "var(--bg, #06090c)" }, g);
      S.mk("circle", { cx: x + 1.5, cy: y - 0.5, r: 0.6, fill: "var(--bg, #06090c)" }, g);
      S.mk("line", { x1: x - 3.8, y1: y + 2.5, x2: x + 3.8, y2: y + 2.5, stroke: "currentColor", "stroke-width": 1.0, "stroke-linecap": "round" }, g);
      return g;
    }

export function drawMtpIconSmall(x, y, color, parent) {
      const g = S.mk("g", { class: "dev-icon-mtp", style: `color:${color || '#f59e0b'}; cursor:help;` }, parent);
      S.mk("title", {}, g).textContent = "MTP File Transfer";
      S.mk("path", { d: `M${x - 3.5} ${y - 1.5} h6 m-1.8 -1.8 l1.8 1.8 -1.8 1.8`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
      S.mk("path", { d: `M${x + 3.5} ${y + 2} h-6 m1.8 -1.8 l-1.8 1.8 1.8 1.8`, fill: "none", stroke: "currentColor", "stroke-width": 1.1, "stroke-linecap": "round", "stroke-linejoin": "round" }, g);
      return g;
    }

export function drawMobilePhoneIcon(x, y, color, parent) {
      const g = S.mk("g", { class: "wan-icon-mobile", style: `color:${color || "#38bdf8"}; pointer-events:none;` }, parent);
      S.mk("rect", { x: x - 4.5, y: y - 7.5, width: 9, height: 15, rx: 2, fill: "none", stroke: "currentColor", "stroke-width": 1.2 }, g);
      S.mk("line", { x1: x - 2, y1: y - 5, x2: x + 2, y2: y - 5, stroke: "currentColor", "stroke-width": 0.9, "stroke-linecap": "round" }, g);
      S.mk("circle", { cx: x, cy: y + 5, r: 0.8, fill: "currentColor" }, g);
      return g;
    }

export function drawPendriveIcon(x, y, color, parent) {
      const g = S.mk("g", { class: "wan-icon-pendrive", style: `color:${color || "#c084fc"}; pointer-events:none;` }, parent);
      S.mk("rect", { x: x - 2.5, y: y - 7.5, width: 5, height: 3.5, rx: 0.5, fill: "none", stroke: "currentColor", "stroke-width": 1.0 }, g);
      S.mk("line", { x1: x - 1, y1: y - 6.5, x2: x - 1, y2: y - 5, stroke: "currentColor", "stroke-width": 0.8 }, g);
      S.mk("line", { x1: x + 1, y1: y - 6.5, x2: x + 1, y2: y - 5, stroke: "currentColor", "stroke-width": 0.8 }, g);
      S.mk("rect", { x: x - 4, y: y - 4, width: 8, height: 11, rx: 1.5, fill: "none", stroke: "currentColor", "stroke-width": 1.2 }, g);
      S.mk("line", { x1: x - 2, y1: y + 4, x2: x + 2, y2: y + 4, stroke: "currentColor", "stroke-width": 0.9, "stroke-linecap": "round" }, g);
      return g;
    }

export function drawHubIcon(x, y, color, parent) {
      const g = S.mk("g", { class: "topo-icon-hub", style: `color:${color || "#0284c7"}; pointer-events:none;` }, parent);
      S.mk("rect", { x: x - 8, y: y - 5, width: 16, height: 10, rx: 2, fill: "none", stroke: "currentColor", "stroke-width": 1.2 }, g);
      S.mk("rect", { x: x - 6, y: y - 3, width: 2, height: 3, rx: 0.5, fill: "currentColor" }, g);
      S.mk("rect", { x: x - 2, y: y - 3, width: 2, height: 3, rx: 0.5, fill: "currentColor" }, g);
      S.mk("rect", { x: x + 2, y: y - 3, width: 2, height: 3, rx: 0.5, fill: "currentColor" }, g);
      S.mk("rect", { x: x + 6, y: y - 3, width: 2, height: 3, rx: 0.5, fill: "currentColor" }, g);
      S.mk("circle", { cx: x, cy: y + 2.5, r: 0.9, fill: "#10b981" }, g);
      return g;
    }

export function drawStorageIconSmall(x, y, color, parent) {
      const g = S.mk("g", { class: "dev-icon-storage", style: `color:${color || '#c084fc'}; cursor:help;` }, parent);
      S.mk("title", {}, g).textContent = "USB Storage (SMB)";
      S.mk("rect", { x: x - 2, y: y - 4.5, width: 4, height: 2.5, fill: "none", stroke: "currentColor", "stroke-width": 0.9 }, g);
      S.mk("rect", { x: x - 3.2, y: y - 2, width: 6.4, height: 6.5, rx: 1, ry: 1, fill: "none", stroke: "currentColor", "stroke-width": 1.1 }, g);
      S.mk("circle", { cx: x, cy: y + 2, r: 0.8, fill: "currentColor" }, g);
      return g;
    }

export function renderDeviceVerticalIcons(parent, xRight, yBoxCenter, badges) {
      if (!badges || badges.length === 0) return;
      const count = badges.length;
      let yOffsets = [0];
      if (count === 2) {
        yOffsets = [-8, 8];
      } else if (count === 3) {
        yOffsets = [-13, 0, 13];
      } else if (count >= 4) {
        yOffsets = [-16, -5, 5, 16];
      }

      for (let i = 0; i < count && i < yOffsets.length; i++) {
        const b = badges[i];
        const iconY = yBoxCenter + yOffsets[i];
        if (b.type === "no_internet") {
          drawNoInternetIconSmall(xRight, iconY, b.color, parent);
        } else if (b.type === "tether") {
          drawTetheringIconSmall(xRight, iconY, b.color, parent);
        } else if (b.type === "adb") {
          drawAdbIconSmall(xRight, iconY, b.color, parent);
        } else if (b.type === "mtp") {
          drawMtpIconSmall(xRight, iconY, b.color, parent);
        } else if (b.type === "storage") {
          drawStorageIconSmall(xRight, iconY, b.color, parent);
        }
      }
    }

export function getApAndClientsForPort(pClients) {
      if (!pClients || pClients.length === 0) {
        return { hasAp: false, apDev: null, downstream: [] };
      }
      if (pClients.length === 1) {
        return { hasAp: false, apDev: null, downstream: pClients };
      }

      let ap = pClients.find(c => {
        const nm = (c.name || '').toLowerCase();
        return nm.includes('.lan') ||
               nm.includes('router') ||
               nm.includes('ap') ||
               nm.includes('maxnet') || nm.includes('openwrt') ||
               nm.includes('maxnet') ||
               nm.includes('gateway') ||
               nm.includes('repeater') ||
               nm.includes('extender') ||
               nm.includes('switch') ||
               nm.includes('tplink') ||
               nm.includes('asus') ||
               nm.includes('tenda') ||
               nm.includes('netgear') ||
               nm.includes('xiaomi') ||
               nm.includes('miwifi');
      });

      if (ap) {
        return {
          hasAp: true,
          apDev: ap,
          downstream: pClients.filter(c => c.ip !== ap.ip)
        };
      }

      return {
        hasAp: true,
        apDev: { name: "WiFi AP", ip: "", isGeneric: true, port: pClients[0].port },
        downstream: pClients
      };
    }

export function getUsbThemeStyle(typeOrStd, isLight) {
      const low = String(typeOrStd || '').toLowerCase();
      let std = 'usb3';
      if (low === 'wan' || low === 'w') {
        std = 'wan';
      } else if (low.includes('3') || low.includes('u3')) {
        std = 'usb3';
      } else if (low.includes('2') || low.includes('u2')) {
        std = 'usb2';
      } else if (low.includes('1') || low.includes('u1')) {
        std = 'usb1';
      }

      if (std === 'wan') {
        const wanCol = isLight ? '#0284c7' : '#38bdf8';
        return {
          std: 'wan',
          labelColor: wanCol,
          labelStroke: 'none',
          labelStrokeWidth: 0,
          dotStroke: wanCol,
          dotFill: wanCol,
          dotOuterFill: isLight ? '#ffffff' : 'var(--bg, #06090c)',
          lineStroke: wanCol,
          flowStroke: wanCol,
          glowColor: isLight ? 'rgba(2, 132, 199, 0.45)' : 'rgba(56, 189, 248, 0.85)',
          particleFill: wanCol,
          cardBorder: wanCol,
          hasBorder: false
        };
      } else if (std === 'usb3') {
        // USB 3.x: Vibrant Cyan / Blue
        const blueCol = isLight ? '#0284c7' : '#00d2ff';
        return {
          std: 'usb3',
          labelColor: blueCol,
          labelStroke: 'none',
          labelStrokeWidth: 0,
          dotStroke: blueCol,
          dotFill: blueCol,
          dotOuterFill: isLight ? '#ffffff' : 'var(--bg, #06090c)',
          lineStroke: blueCol,
          flowStroke: blueCol,
          glowColor: isLight ? 'rgba(2, 132, 199, 0.45)' : 'rgba(0, 210, 255, 0.85)',
          particleFill: blueCol,
          cardBorder: blueCol,
          hasBorder: false
        };
      } else if (std === 'usb2') {
        // USB 2.0: High-contrast Neon Purple / Violet
        const u2Col = isLight ? '#7c3aed' : '#c084fc';
        return {
          std: 'usb2',
          labelColor: u2Col,
          labelStroke: 'none',
          labelStrokeWidth: 0,
          dotStroke: u2Col,
          dotFill: u2Col,
          dotOuterFill: isLight ? '#ffffff' : 'var(--bg, #06090c)',
          lineStroke: u2Col,
          flowStroke: u2Col,
          glowColor: isLight ? 'rgba(124, 58, 237, 0.45)' : 'rgba(192, 132, 252, 0.85)',
          particleFill: u2Col,
          cardBorder: u2Col,
          hasBorder: false
        };
      } else {
        // USB 1.x: Clean Silver
        const whiteCol = isLight ? '#64748b' : '#e2e8f0';
        return {
          std: 'usb1',
          labelColor: whiteCol,
          labelStroke: 'none',
          labelStrokeWidth: 0,
          dotStroke: whiteCol,
          dotFill: whiteCol,
          dotOuterFill: isLight ? '#ffffff' : '#090b10',
          lineStroke: whiteCol,
          flowStroke: whiteCol,
          glowColor: isLight ? 'rgba(100, 116, 139, 0.45)' : 'rgba(226, 232, 240, 0.85)',
          particleFill: whiteCol,
          cardBorder: whiteCol,
          hasBorder: false
        };
      }
    }

export function calcMaxLinkSpeedTag(l) {
      if (!l) return "(Max 480 Mbps)";
      const dData = l.deviceData || {};
      const isUsb3 = (l.usbStd === "usb3" || (l.standard && l.standard.includes("3.")) || (dData.standard === "USB 3.0" || dData.speed_mbps >= 5000));
      const isUsb1 = (l.usbStd === "usb1" || (dData.speed_mbps && dData.speed_mbps <= 12));

      if (isUsb3) {
        return "(Max 5 Gbps)";
      } else if (l.type === "wan") {
        return "(Max 1 Gbps)";
      } else if (isUsb1) {
        return "(Max 12 Mbps)";
      }
      // Over USB 2.0 HighSpeed, physical bus is strictly limited to 480 Mbps
      return "(Max 480 Mbps)";
    }

export function getPortTopologyConfig(portIndex) {
      if (window._topoTree && Array.isArray(window._topoTree.ports)) {
        const port = window._topoTree.ports[portIndex - 1];
        if (port) {
          if (port.role === 'empty' || !port.child) {
            return { portIndex: portIndex, mode: 'empty', device: null };
          }
          if (port.role === 'device') {
            return { portIndex: portIndex, mode: 'direct', device: port.child };
          }
          if (port.role === 'node') {
            const child = port.child;
            const l3 = [];
            (child.ports || []).forEach(cp => {
              if (cp.role === 'device' && cp.child) {
                l3.push({ name: cp.child.name, ip: cp.child.ip, mac: cp.child.mac, conn_type: 'LAN Port' });
              } else if (cp.role === 'node' && cp.child) {
                l3.push({ name: cp.child.name, ip: cp.child.ip, mac: cp.child.mac, conn_type: 'Router / Sub-AP', is_router: true });
              }
            });
            (child.wireless_clients || []).forEach(wc => {
              l3.push({ name: wc.name, ip: wc.ip, mac: wc.mac, conn_type: (wc.band === '5G' ? '5GHz WiFi' : '2.4GHz WiFi') });
            });
            return {
              portIndex: portIndex,
              mode: 'layer2_ap',
              ap: { name: child.name, ip: child.ip, mac: child.mac, model: (child.type === 'switch' ? 'Ethernet Switch' : 'Access Point') },
              layer3_devices: l3
            };
          }
        }
      }
      const key = "lan" + portIndex;
      if (window._topologyLayers && window._topologyLayers.ports && window._topologyLayers.ports[key]) {
        return window._topologyLayers.ports[key];
      }
      if (window._lastDataCache && window._lastDataCache.topology_layers && window._lastDataCache.topology_layers.ports && window._lastDataCache.topology_layers.ports[key]) {
        return window._lastDataCache.topology_layers.ports[key];
      }
      return { portIndex: portIndex, mode: "empty", device: null };
    }

function _topoHexToRgba(hex, alpha = 0.14) {
      const h = String(hex || '').trim().replace('#', '');
      if (h.length === 3) {
        const r = parseInt(h[0] + h[0], 16), g = parseInt(h[1] + h[1], 16), b = parseInt(h[2] + h[2], 16);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return `rgba(${r},${g},${b},${alpha})`;
      } else if (h.length === 6) {
        const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return `rgba(${r},${g},${b},${alpha})`;
      }
      return `rgba(249,115,22,${alpha})`;
    }

function _topoCompactLinkSpeed(rawRate) {
      if (rawRate === undefined || rawRate === null || rawRate === '') return '';
      const s = String(rawRate).trim();
      if (!s || /^auto$/i.test(s) || s === '--') return '';
      const m = s.match(/([0-9]+(?:\.[0-9]+)?)\s*(gbit\/s|gbps|mbit\/s|mbps)?/i);
      if (!m) return '';
      const v = parseFloat(m[1]);
      if (!Number.isFinite(v) || v <= 0) return '';
      const u = String(m[2] || '').toLowerCase();
      if (u.startsWith('g')) return `${v % 1 === 0 ? Math.round(v) : v.toFixed(1)} Gbps`;
      if (v >= 1000) return `${v % 1000 === 0 ? Math.round(v / 1000) : (v / 1000).toFixed(1)} Gbps`;
      return `${Math.round(v)} Mbps`;
    }

function resolveRootWanPortTelemetry(node, cacheData) {
      const d = cacheData || window._lastDataCache || {};
      const net = d.network || {};
      const rawPorts = net.ports;
      const fallbackList = Array.isArray(d.ports) ? d.ports : [];
      const findPort = (ids) => {
        if (Array.isArray(rawPorts)) {
          return rawPorts.find(p => p && ids.includes(String(p.id || p.name || '').toLowerCase())) || null;
        }
        if (rawPorts && typeof rawPorts === 'object') {
          for (const id of ids) {
            if (rawPorts[id]) return rawPorts[id];
          }
        }
        return fallbackList.find(p => p && ids.includes(String(p.id || p.name || '').toLowerCase())) || null;
      };
      const isObjUp = (p) => !!(p && (String(p.status || '').toLowerCase() === 'up' || p.link_up === true || p.carrier === true || p.carrier === 1));
      const activeUplink = net.uplink || d.topology_layers?.tree?.active_uplink || {};
      const uplinkMode = String(activeUplink.mode || '').toLowerCase();
      const uplinkConnected = activeUplink.connected === true || activeUplink.connected === 1 || activeUplink.connected === 'true';
      const isEthOrPppoeUp = uplinkConnected && !['usb_tether', 'repeater', 'disconnected'].includes(uplinkMode);
      const isPppoeUp = uplinkConnected && uplinkMode === 'pppoe';
      const wanMode = String(node?.wan_mode || d.topology_layers?.tree?.wan_mode || 'standard').toLowerCase();
      const primaryWan = findPort(['wan', 'wan0']);
      const remapId = wanMode === 'lan_as_wan_1' ? 'lan1' : (wanMode === 'lan_as_wan_4' ? 'lan4' : '');
      const remapPort = remapId ? findPort([remapId]) : null;
      const wanUp = isObjUp(primaryWan) || isObjUp(remapPort) || isPppoeUp || isEthOrPppoeUp || !!node?.wan_carrier;
      const rawSpd = Number(
        primaryWan?.speed_mbps || primaryWan?.speed ||
        remapPort?.speed_mbps || remapPort?.speed ||
        activeUplink.speed_mbps || net.wan_speed ||
        node?.wan_speed || 0
      );
      const duplex = String(primaryWan?.duplex || remapPort?.duplex || activeUplink.duplex || node?.wan_duplex || '').trim();
      return {
        status: wanUp ? 'up' : 'down',
        link_up: wanUp,
        speed_mbps: Number.isFinite(rawSpd) && rawSpd > 0 ? rawSpd : 0,
        duplex,
        uplink_mode: uplinkMode,
        remap_port_id: remapId,
        remap_up: isObjUp(remapPort) || (!!remapId && isEthOrPppoeUp && !isObjUp(primaryWan)),
        remap_speed_mbps: Number(remapPort?.speed_mbps || remapPort?.speed || 0) || 0,
        remap_duplex: String(remapPort?.duplex || '').trim()
      };
    }

export function computeNodeInterfaceSlots(node, isMobile) {
      if (!node) return [];
      const lanPorts = node.ports || [];
      const isRouterOrAp = ['router', 'ap', 'mesh_node', 'repeater', 'bridge', 'wisp', 'switch'].includes(node.type);

      const slots = [];
      // Always include WAN port for root gateway as W1 with live negotiated telemetry
      if (node.id === 'root') {
        let wanPortLabel = 'WAN 1';
        if (node.wan_mode === 'wan_as_lan') wanPortLabel = 'WAN';
        const wanTel = resolveRootWanPortTelemetry(node, window._lastDataCache);
        slots.push({
          type: 'wan',
          port: {
            id: 'root-wan',
            label: wanPortLabel,
            role: 'uplink',
            status: wanTel.status,
            link_up: wanTel.link_up,
            speed_mbps: wanTel.speed_mbps,
            duplex: wanTel.duplex,
            uplink_mode: wanTel.uplink_mode
          },
          idx: -1,
          label: wanPortLabel,
          role: 'uplink',
          status: wanTel.status,
          link_up: wanTel.link_up,
          speed_mbps: wanTel.speed_mbps,
          duplex: wanTel.duplex,
          child: null
        });
      }

      lanPorts.forEach((p, idx) => {
        const childModeChip = p.child ? getMaxnetModeMeta(p.child.mode || p.child.type).chip : 'Mesh';
        let portLabel = p.link_type === 'wifi_backhaul' ? (p.short_label || childModeChip) : ('LAN ' + (idx + 1));
        if (p.role === 'uplink' || p.uplink) {
          portLabel = portLabel + '↑';
        }
        let slotPort = p;
        if (node.id === 'root') {
          const isRemapWan = (node.wan_mode === 'lan_as_wan_1' && idx === 0) || (node.wan_mode === 'lan_as_wan_4' && idx === 3);
          if (isRemapWan) {
            portLabel = 'WAN 2';
            const wanTel = resolveRootWanPortTelemetry(node, window._lastDataCache);
            slotPort = {
              ...p,
              label: portLabel,
              role: 'uplink',
              status: wanTel.remap_up ? 'up' : (p.status || 'down'),
              link_up: wanTel.remap_up || !!p.link_up,
              speed_mbps: wanTel.remap_speed_mbps || p.speed_mbps || wanTel.speed_mbps || 0,
              duplex: wanTel.remap_duplex || p.duplex || wanTel.duplex || '',
              uplink_mode: wanTel.uplink_mode
            };
          }
        }
        slots.push({ type: 'lan', port: slotPort, idx: idx, label: portLabel, role: slotPort.role, child: slotPort.child });
      });

      if (isRouterOrAp) {
        const allWc = node.wireless_clients || [];
        const pCur = (typeof getTopologyPrefs === 'function') ? getTopologyPrefs() : {};
        const visWc = pCur.showOffline ? allWc : allWc.filter(isTopoEntityOnline);
        slots.push({
          type: 'wifi',
          label: 'Wi-Fi',
          band: 'Wi-Fi',
          color: '#38bdf8',
          clients: visWc,
          count: visWc.length
        });
      }

      // Root Router USB Host Port / Hub Slot (U1)
      if (node.id === 'root') {
        const d = window._lastDataCache || {};
        const hasUsbHub = !!(d.usb_hub && d.usb_hub.connected);
        const hasUsbStorage = !!(d.usb_storage?.mounted || (Array.isArray(d.usb_devices) && d.usb_devices.some(u => u.device_type === 'storage' || u.has_storage)));
        const hasUsbDev = !!(d.router?.usb?.connected || (Array.isArray(d.usb_devices) && d.usb_devices.length > 0));
        const isUsbActive = hasUsbHub || hasUsbStorage || hasUsbDev;
        const uLabel = hasUsbHub ? 'HUB' : 'USB';
        slots.push({
          type: 'usb',
          port: { id: 'root-usb', label: uLabel, role: 'usb' },
          idx: 99,
          label: uLabel,
          role: 'usb',
          connected: isUsbActive,
          count: hasUsbHub ? (d.usb_hub.connected_count || (d.usb_devices ? d.usb_devices.length : 1)) : (hasUsbStorage ? 1 : (hasUsbDev ? 1 : 0))
        });
      }

      return slots;
    }

export function computeTreeTotalVerticalHeight(node, isMobile, showWan = true) {
      if (!node) return 400;
      let h = showWan ? 110 : 40;
      function getH(n) {
        if (!n) return 0;
        if (n.type === 'device') return 30 + 36;
        const isCol = window._topoCollapsed && window._topoCollapsed.has(n.id);
        const rtrH = 78;
        if (isCol) return rtrH + 36;
        let ch = 0;
        if (Array.isArray(n.ports)) {
          n.ports.forEach(p => {
            if (p.role !== 'empty' && p.child) {
              ch += getH(p.child);
            }
          });
        }
        if (Array.isArray(n.wireless_clients) && n.wireless_clients.length > 0) {
          ch += n.wireless_clients.length * (28 + 18);
        }
        return rtrH + (ch > 0 ? 42 + ch : 36);
      }
      return h + getH(node) + 50;
    }

export function computeSubtreeBounds(node, isMobile) {
      const cardW = isMobile ? 260 : 288;
      const h = computeTreeTotalVerticalHeight(node, isMobile, false);
      return { width: cardW, height: h };
    }

export function computeTreeMaxDepth(node) {
      if (!node || node.type === 'device') return 1;
      let maxChild = 1;
      if (Array.isArray(node.ports)) {
        node.ports.forEach(p => {
          if (p.child) {
            maxChild = Math.max(maxChild, 1 + computeTreeMaxDepth(p.child));
          }
        });
      }
      return maxChild;
    }

export function computeSubtreeClientCount(node) {
      if (!node) return 0;
      if (node.type === 'device') return 1;
      let count = (node.wireless_clients && node.wireless_clients.length) || 0;
      if (Array.isArray(node.ports)) {
        node.ports.forEach(p => {
          if (p.role === 'device' && p.child) count += 1;
          else if (p.role === 'node' && p.child) count += 1 + computeSubtreeClientCount(p.child);
        });
      }
      return count;
    }

export function _saveTopoPrefsToRouter(prefs) {
      if (!localStorage.getItem('maxnet_token')) return;
      if (S._topoPrefsSaveTimer) clearTimeout(S._topoPrefsSaveTimer);
      S._topoPrefsSaveTimer = setTimeout(() => {
        S._topoPrefsSaveTimer = null;
        apiFetch('/cgi-bin/home_view', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save', topo_prefs: prefs })
        }).catch(() => {});
      }, 350);
    }

export function applyTopoStylePreset(presetKey) {
      const p = S.TOPO_STYLE_PRESETS[presetKey];
      if (!p) return;
      const prefs = Object.assign({}, getTopologyPrefs(), p.prefs);
      try { localStorage.setItem('maxnet_topo_prefs', JSON.stringify(prefs)); } catch (e) {}
      _saveTopoPrefsToRouter(prefs);
      window._topoPrefs = prefs;
      window._topoLastSavedAt = Date.now();
      const box = document.getElementById('topoBwBox');
      if (box) box.setAttribute('data-grid', prefs.gridStyle || 'dots');
      if (typeof renderTopologyPreferencesUI === 'function') renderTopologyPreferencesUI();
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      if (typeof showToast === 'function') showToast(`${p.label} applied`, 'success', 1400);
    }

export function resetTopologyPrefsDefaults() {
      applyTopoStylePreset('neo');
    }

export function getTopologyPrefs() {
      let saved = {};
      try {
        const raw = localStorage.getItem('maxnet_topo_prefs');
        if (raw) saved = JSON.parse(raw) || {};
      } catch (e) {}
      const validQuality = ['eco', 'balanced', 'high', 'ultra'].includes(saved.quality) ? saved.quality : S.DEFAULT_TOPO_PREFS.quality;
      const validSpeed = ['slow', 'normal', 'fast'].includes(saved.animSpeed) ? saved.animSpeed : S.DEFAULT_TOPO_PREFS.animSpeed;
      const validLineStyle = (saved.lineStyle === 'orthogonal' || saved.lineStyle === 'bezier')
        ? saved.lineStyle
        : (S.DEFAULT_TOPO_PREFS.lineStyle || 'orthogonal');
      const validSpeedUnit = (saved.speedUnit === 'MBps') ? 'MBps' : 'mbps';
      return Object.assign({}, S.DEFAULT_TOPO_PREFS, {
        quality: validQuality,
        lineStyle: validLineStyle,
        speedUnit: validSpeedUnit,
        showWan: saved.showWan !== undefined ? !!saved.showWan : S.DEFAULT_TOPO_PREFS.showWan,
        showMap: saved.showMap !== undefined ? !!saved.showMap : S.DEFAULT_TOPO_PREFS.showMap,
        showApps: false,
        showWifiClients: saved.showWifiClients !== undefined ? !!saved.showWifiClients : S.DEFAULT_TOPO_PREFS.showWifiClients,
        showWifiBands: saved.showWifiBands !== undefined ? !!saved.showWifiBands : !!S.DEFAULT_TOPO_PREFS.showWifiBands,
        showNodeStats: saved.showNodeStats !== undefined ? !!saved.showNodeStats : S.DEFAULT_TOPO_PREFS.showNodeStats,
        showGlow: saved.showGlow !== undefined ? !!saved.showGlow : S.DEFAULT_TOPO_PREFS.showGlow,
        autoFit: saved.autoFit !== undefined ? !!saved.autoFit : S.DEFAULT_TOPO_PREFS.autoFit,
        showServices: saved.showServices !== undefined ? !!saved.showServices : S.DEFAULT_TOPO_PREFS.showServices,
        showFirewall: saved.showFirewall !== undefined ? !!saved.showFirewall : S.DEFAULT_TOPO_PREFS.showFirewall,
        showAdblock: saved.showAdblock !== undefined ? !!saved.showAdblock : S.DEFAULT_TOPO_PREFS.showAdblock,
        showDevices: saved.showDevices !== undefined ? !!saved.showDevices : S.DEFAULT_TOPO_PREFS.showDevices,
        showSpeeds: saved.showSpeeds !== undefined ? !!saved.showSpeeds : S.DEFAULT_TOPO_PREFS.showSpeeds,
        showLatency: saved.showLatency !== undefined ? !!saved.showLatency : S.DEFAULT_TOPO_PREFS.showLatency,
        showOffline: saved.showOffline !== undefined ? !!saved.showOffline : S.DEFAULT_TOPO_PREFS.showOffline,
        showAnchors: saved.showAnchors !== undefined ? !!saved.showAnchors : S.DEFAULT_TOPO_PREFS.showAnchors,
        infoDensity: saved.infoDensity === 'full' ? 'full' : S.DEFAULT_TOPO_PREFS.infoDensity,
        animSpeed: validSpeed,
        animMode: (saved.animMode === 'off' || saved.animMode === 'glow' || saved.animMode === 'flowing') ? saved.animMode : S.DEFAULT_TOPO_PREFS.animMode
      });
    }

export function switchTopoSettingsTab(tab) {
      const t = (tab === 'devices') ? 'devices' : 'display';
      window._topoSettingsTab = t;
      const dPane = document.getElementById('topoTabDisplay');
      const devPane = document.getElementById('topoTabDevices');
      if (dPane) dPane.style.display = (t === 'display') ? 'flex' : 'none';
      if (devPane) devPane.style.display = (t === 'devices') ? 'flex' : 'none';
      const tabsEl = document.getElementById('topoSettingsTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-topo-tab') === t;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      if (t === 'display') syncTopoDisplayToggles();
      else if (typeof renderTopologyLayersUI === 'function') renderTopologyLayersUI(window._topoTree);
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-topo-layers');
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function syncTopoDisplayToggles() {
      const p = getTopologyPrefs();
      const setChk = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
      setChk('topoSetShowWan', p.showWan !== false);
      setChk('topoSetShowMap', !!p.showMap);
      setChk('topoSetShowWifiClients', p.showWifiClients !== false);
      setChk('topoSetShowWifiBands', !!p.showWifiBands);
      setChk('topoSetShowNodeStats', p.showNodeStats !== false);
      setChk('topoSetShowGlow', p.showGlow !== false);
      setChk('topoSetAutoFit', p.autoFit !== false);
      setChk('topoSetShowServices', !!p.showServices);
      setChk('topoSetShowFirewall', !!p.showFirewall);
      setChk('topoSetShowAdblock', !!p.showAdblock);
      setChk('topoSetShowDevices', p.showDevices !== false);
      setChk('topoSetShowOffline', !!p.showOffline);
      setChk('topoSetCompact', p.infoDensity !== 'full');
      setChk('topoSetShowSpeeds', !!p.showSpeeds);
      setChk('topoSetShowLatency', !!p.showLatency);
      setChk('topoSetShowAnchors', !!p.showAnchors);
      setChk('topoSetAnimFlow', (p.animMode || 'flowing') === 'flowing');
      const qSeg = document.getElementById('topoQualitySeg');
      if (qSeg) {
        qSeg.querySelectorAll('[data-topo-quality]').forEach(btn => {
          btn.classList.toggle('active', btn.getAttribute('data-topo-quality') === (p.quality || 'balanced'));
        });
      }
      const sSeg = document.getElementById('topoAnimSpeedSeg');
      if (sSeg) {
        sSeg.querySelectorAll('[data-topo-speed]').forEach(btn => {
          btn.classList.toggle('active', btn.getAttribute('data-topo-speed') === (p.animSpeed || 'normal'));
        });
      }
      const uSeg = document.getElementById('topoSpeedUnitSeg');
      if (uSeg) {
        const curU = p.speedUnit === 'MBps' ? 'MBps' : 'mbps';
        uSeg.querySelectorAll('[data-topo-unit]').forEach(btn => {
          btn.classList.toggle('active', btn.getAttribute('data-topo-unit') === curU);
        });
      }
    }

export function resetSmoothTopologyDefaults() {
      const prefs = Object.assign({}, S.DEFAULT_TOPO_PREFS);
      try { localStorage.setItem('maxnet_topo_prefs', JSON.stringify(prefs)); } catch (e) {}
      _saveTopoPrefsToRouter(prefs);
      window._topoPrefs = prefs;
      syncTopoDisplayToggles();
      if (typeof syncTopoMoreMenuToggles === 'function') syncTopoMoreMenuToggles();
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      if (typeof showToast === 'function') showToast('Smooth defaults applied', 'success', 1400);
    }

export function getDashboardMode() {
      try {
        const v = localStorage.getItem('maxnet_dashboard_mode');
        return v === 'topology' ? 'topology' : 'custom';
      } catch (e) {
        return 'custom';
      }
    }

export function setDashboardModeExpanded(expanded) {
      S._dashModeExpanded = !!expanded;
      const row = document.getElementById('dashModeToggleRow');
      const wrap = document.getElementById('dashModeGroupWrap');
      if (row) {
        row.setAttribute('aria-expanded', S._dashModeExpanded ? 'true' : 'false');
        row.classList.toggle('is-expanded', S._dashModeExpanded);
      }
      if (wrap) wrap.classList.toggle('is-open', S._dashModeExpanded);
    }

export function toggleDashboardModeSelector() {
      setDashboardModeExpanded(!S._dashModeExpanded);
    }

export function applyDashboardMode(mode) {
      const raw = (mode === 'custom' || mode === 'clean') ? 'custom' : (mode === 'topology' ? 'topology' : getDashboardMode());
      const isCustom = (raw === 'custom');
      document.body.classList.toggle('mn-clean-dashboard', isCustom);
      const topoView = document.getElementById('topoMainView');
      const bwBox = document.getElementById('topoBwBox');
      const dock = document.getElementById('topoTelemetryDock');
      const resetBtn = document.getElementById('btnResetTopoView');
      const lockTopBtn = document.getElementById('btnCwLockTop');
      if (topoView) topoView.style.display = '';
      if (bwBox && !bwBox.getAttribute('data-grid')) bwBox.setAttribute('data-grid', 'dots');
      if (dock) dock.classList.toggle('is-clean-hidden', isCustom);
      if (resetBtn) resetBtn.style.display = isCustom ? 'none' : '';
      if (lockTopBtn) lockTopBtn.style.display = isCustom ? '' : 'none';
      const sub = document.getElementById('dashModeValSub');
      if (sub) sub.textContent = isCustom ? 'Default · Responsive widget canvas' : 'Topology · Map with bottom capsule';
      const badge = document.getElementById('hvModeBadge');
      if (badge) {
        badge.textContent = isCustom ? 'DEFAULT' : 'TOPOLOGY';
        badge.className = isCustom ? 'card-badge emerald' : 'card-badge cyan';
      }
      const bTopo = document.getElementById('hvBtnTopology') || document.getElementById('dashModeBtnTopology');
      const bCustom = document.getElementById('hvBtnCustom') || document.getElementById('dashModeBtnClean');
      if (bTopo) { bTopo.classList.toggle('is-active', !isCustom); bTopo.classList.toggle('active', !isCustom); bTopo.setAttribute('aria-checked', !isCustom ? 'true' : 'false'); }
      if (bCustom) { bCustom.classList.toggle('is-active', isCustom); bCustom.classList.toggle('active', isCustom); bCustom.setAttribute('aria-checked', isCustom ? 'true' : 'false'); }
      const hvTopo = document.getElementById('hvTabTopology');
      const hvCust = document.getElementById('hvTabCustom');
      if (hvTopo) hvTopo.style.display = isCustom ? 'none' : 'flex';
      if (hvCust) hvCust.style.display = isCustom ? 'flex' : 'none';
      if (typeof window.syncCwPrefsUI === 'function') window.syncCwPrefsUI();
      if (typeof window.mnCustomWidgetsSync === 'function') window.mnCustomWidgetsSync();
      if (window._currentSettingPage === 'acc-topo-layers' && typeof updateSettingsPageActions === 'function') {
        updateSettingsPageActions('acc-topo-layers');
      }
    }

export function selectDashboardMode(mode) {
      const m = (mode === 'custom' || mode === 'clean') ? 'custom' : 'topology';
      try { localStorage.setItem('maxnet_dashboard_mode', m); } catch (e) {}
      applyDashboardMode(m);
      if (m === 'topology' && typeof buildUsbBwSvg === 'function') requestAnimationFrame(buildUsbBwSvg);
      if (m === 'topology' && typeof fetchTopologyLayers === 'function') fetchTopologyLayers();
      // Persist on router UCI so new tabs, HTTP/HTTPS, logins, and other devices keep Custom Home View!
      if (localStorage.getItem('maxnet_token')) {
        apiFetch('/cgi-bin/system_settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_main_page_mode', mode: m })
        }).catch(() => {});
      }
      if (typeof showToast === 'function') showToast(m === 'custom' ? 'Default Home Screen active' : 'Topology Home Screen active', 'success', 1400);
    }

export function updateTopologyPref(key, value) {
      const prefs = getTopologyPrefs();
      prefs[key] = value;
      if (key === 'quality') {
        if (value === 'eco') {
          prefs.showGlow = false;
          prefs.refreshRate = '10s';
        } else if (value === 'balanced') {
          prefs.showGlow = true;
          prefs.refreshRate = 'off';
        } else if (value === 'high') {
          prefs.showGlow = true;
          prefs.refreshRate = 'off';
        } else if (value === 'ultra') {
          prefs.showGlow = true;
          prefs.showSpeeds = true;
          prefs.refreshRate = 'off';
        }
      }
      prefs.preset = 'custom';
      try {
        localStorage.setItem('maxnet_topo_prefs', JSON.stringify(prefs));
      } catch (e) {}
      if (key === 'animMode') {
        const flowOn = value === 'flowing';
        if (typeof document !== 'undefined') document.body.classList.toggle('no-anim', !flowOn);
        try { localStorage.setItem('maxnet_anim_flow', flowOn ? '1' : '0'); } catch (e) {}
        const ifaceChk = document.getElementById('toggleAnimFlow');
        if (ifaceChk) ifaceChk.checked = flowOn;
      }
      _saveTopoPrefsToRouter(prefs);
      window._topoPrefs = prefs;
      window._topoLastSavedAt = Date.now();
      const box = document.getElementById('topoBwBox');
      if (box && key === 'gridStyle') box.setAttribute('data-grid', value || 'dots');
      const spdMap = { fast: '1.05s', normal: '1.85s', slow: '3.0s' };
      const qScale = { eco: 1.35, balanced: 1.0, high: 0.85, ultra: 0.72 }[prefs.quality] || 1.0;
      const baseSec = parseFloat(spdMap[prefs.animSpeed] || '1.85s');
      const dur = `${(baseSec * qScale).toFixed(2)}s`;
      document.documentElement.style.setProperty('--topo-anim-dur', dur);
      const svgEl = document.getElementById('usbBwSvg');
      if (svgEl) {
        svgEl.style.setProperty('--topo-anim-dur', dur);
        svgEl.setAttribute('data-anim-mode', prefs.animMode || 'flowing');
        svgEl.setAttribute('data-quality', prefs.quality || 'balanced');
        svgEl.setAttribute('data-line-style', prefs.lineStyle || 'orthogonal');
        svgEl.setAttribute('data-show-speeds', prefs.showSpeeds ? '1' : '0');
        svgEl.setAttribute('data-show-latency', prefs.showLatency ? '1' : '0');
      }
      if (key === 'refreshRate' || key === 'quality') {
        setupTopologyAutoRefresh();
      }
      if (key === 'autoFit' && value && typeof resetTopologyZoom === 'function') {
        setTimeout(() => resetTopologyZoom(), 80);
      }
      if (typeof syncTopoMoreMenuToggles === 'function') syncTopoMoreMenuToggles();
      if (typeof syncTopoDisplayToggles === 'function') syncTopoDisplayToggles();
      if (key === 'speedUnit' && typeof updateLiveTopologySpeeds === 'function') {
        updateLiveTopologySpeeds(window._currentRxMbps, window._currentTxMbps);
      }
      if (typeof buildUsbBwSvg === 'function') {
        buildUsbBwSvg();
      }
      if (typeof renderTopologyLayersUI === 'function') {
        renderTopologyLayersUI(window._topoTree);
      }
      if (typeof renderTopologyOperationsLegend === 'function') {
        renderTopologyOperationsLegend();
      }
      if (typeof showToast === 'function') {
        showToast('Preferences saved', 'success', 1400);
      }
    }

export function getTopologyThemeColors(isLight, themeName = 'cyan') {
      const docEl = typeof document !== 'undefined' ? document.documentElement : null;
      const docAccent = String(docEl?.getAttribute('data-accent') || '').toLowerCase();
      const cssAccent = (docEl && typeof getComputedStyle === 'function')
        ? getComputedStyle(docEl).getPropertyValue('--mn-accent').trim()
        : '';
      const themes = {
        orange: {
          accent: isLight ? "#ea580c" : "#f97316",
          glow: isLight ? "rgba(234,88,12,0.22)" : "rgba(249,115,22,0.30)",
          l1: isLight ? "#ea580c" : "#f97316",
          l2: isLight ? "#0284c7" : "#38bdf8",
          l3: isLight ? "#059669" : "#10b981",
          l4: isLight ? "#7c3aed" : "#a855f7",
          wifi: isLight ? "#0284c7" : "#38bdf8"
        },
        cyan: {
          accent: isLight ? "#0284c7" : "#38bdf8",
          l1: isLight ? "#0284c7" : "#38bdf8",
          l2: isLight ? "#d97706" : "#f59e0b",
          l3: isLight ? "#059669" : "#10b981",
          l4: isLight ? "#7c3aed" : "#a855f7",
          wifi: isLight ? "#0284c7" : "#38bdf8"
        },
        emerald: {
          accent: isLight ? "#059669" : "#10b981",
          l1: isLight ? "#059669" : "#10b981",
          l2: isLight ? "#0284c7" : "#38bdf8",
          l3: isLight ? "#d97706" : "#f59e0b",
          l4: isLight ? "#7c3aed" : "#a855f7",
          wifi: isLight ? "#059669" : "#10b981"
        },
        purple: {
          accent: isLight ? "#7c3aed" : "#a855f7",
          l1: isLight ? "#7c3aed" : "#a855f7",
          l2: isLight ? "#0284c7" : "#38bdf8",
          l3: isLight ? "#d97706" : "#f59e0b",
          l4: isLight ? "#059669" : "#10b981",
          wifi: isLight ? "#7c3aed" : "#a855f7"
        },
        blue: {
          accent: isLight ? "#2563eb" : "#3b82f6",
          l1: isLight ? "#2563eb" : "#3b82f6",
          l2: isLight ? "#d97706" : "#f59e0b",
          l3: isLight ? "#059669" : "#10b981",
          l4: isLight ? "#7c3aed" : "#a855f7",
          wifi: isLight ? "#2563eb" : "#3b82f6"
        },
        amber: {
          accent: isLight ? "#d97706" : "#f59e0b",
          l1: isLight ? "#d97706" : "#f59e0b",
          l2: isLight ? "#0284c7" : "#38bdf8",
          l3: isLight ? "#059669" : "#10b981",
          l4: isLight ? "#7c3aed" : "#a855f7",
          wifi: isLight ? "#d97706" : "#f59e0b"
        },
        rose: {
          accent: isLight ? "#e11d48" : "#f43f5e",
          l1: isLight ? "#e11d48" : "#f43f5e",
          l2: isLight ? "#0284c7" : "#38bdf8",
          l3: isLight ? "#059669" : "#10b981",
          l4: isLight ? "#d97706" : "#f59e0b",
          wifi: isLight ? "#0284c7" : "#38bdf8"
        },
        monochrome: {
          accent: isLight ? "#475569" : "#94a3b8",
          l1: isLight ? "#334155" : "#cbd5e1",
          l2: isLight ? "#475569" : "#94a3b8",
          l3: isLight ? "#64748b" : "#64748b",
          l4: isLight ? "#94a3b8" : "#475569",
          wifi: isLight ? "#475569" : "#94a3b8"
        }
      };
      const accentToPreset = { orange: 'orange', emerald: 'emerald', sky: 'cyan', violet: 'purple', rose: 'rose', slate: 'monochrome' };
      const useAccent = !themeName || themeName === 'auto' || themeName === 'accent' || (themeName === 'cyan' && accentToPreset[docAccent] && docAccent !== 'sky');
      const resolvedKey = useAccent ? (accentToPreset[docAccent] || 'orange') : themeName;
      const base = themes[resolvedKey] || themes[accentToPreset[docAccent]] || themes.orange;
      if (useAccent && cssAccent) {
        return { ...base, accent: cssAccent, l1: cssAccent };
      }
      return base;
    }

export function setupTopologyAutoRefresh() {
      if (window._topoRefreshTimer) {
        clearInterval(window._topoRefreshTimer);
        window._topoRefreshTimer = null;
      }
      // Topology tree is pre-built on the router and pushed in /ws and /cgi-bin/status.
      // Only fetch /cgi-bin/topology_layers lazily if no tree has arrived yet and not polling.
      const prefs = getTopologyPrefs();
      let ms = 0;
      if (prefs.refreshRate === '5s') ms = 5000;
      else if (prefs.refreshRate === '10s') ms = 10000;
      else if (prefs.refreshRate === '30s') ms = 30000;

      if (ms > 0) {
        window._topoRefreshTimer = setInterval(() => {
          if (document.hidden || localStorage.getItem('maxnet_lite_mode') === '1') return;
          if (window._lastDataCache && window._lastDataCache.topology_layers && (window._wsConnected || (typeof S.timer !== 'undefined' && !!S.timer))) {
            return;
          }
          const tabOverview = document.getElementById('tabOverview');
          const isOverviewVisible = tabOverview && tabOverview.style.display !== 'none';
          const topoAcc = document.getElementById('acc-topo-layers');
          const isSettingsOpen = topoAcc && (topoAcc.classList.contains('page-active') || topoAcc.classList.contains('active'));
          if ((isOverviewVisible || isSettingsOpen) && typeof fetchTopologyLayers === 'function') {
            fetchTopologyLayers(true);
          }
        }, ms);
      }
    }

const TOPO_MIN_TRACK_GAP = 14;
const TOPO_TOP_STUB = 14;
const TOPO_BOT_STUB = 14;
const TOPO_USB_WAN_TOP_STUB = 26;

function _classifyWifiBand(obj, fallback = '2.4') {
      if (!obj) return fallback;
      const raw = `${obj.band || ''} ${obj.radio || ''} ${obj.ifname || ''} ${obj.ssid || ''}`.toLowerCase();
      const freq = Number(obj.freq || obj.frequency || 0);
      const ch = Number(obj.channel || obj.ch || 0);
      if (/\b5\s*g|\b5ghz|phy1|wlan1|rax|ac\/ax/i.test(raw) || freq >= 4900 || ch >= 32) return '5';
      if (/2\.4|\b2g|phy0|wlan0/i.test(raw) || (freq >= 2400 && freq < 2500) || (ch >= 1 && ch <= 14)) return '2.4';
      const ls = String(obj.linkSpeed || obj.bitrate || '');
      const m = ls.match(/([\d.]+)\s*(m|g)/i);
      if (m) {
        const mb = m[2].toLowerCase() === 'g' ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
        if (mb >= 400) return '5';
      }
      return fallback;
    }

function _resolveWifiBandChannel(node, bandKey, clients = []) {
      const d = window._lastDataCache || {};
      const chHit = (Array.isArray(clients) ? clients : []).find(cl => Number(cl?.channel || cl?.ch) > 0);
      if (chHit) return Number(chHit.channel || chHit.ch);
      const wf = d.wifi || {};
      const rep = d.repeater || {};
      const rKey = bandKey === '5' ? 'radio_5g' : 'radio_2g';
      const rCh = Number(node?.radios?.[bandKey]?.channel || node?.wifi?.[rKey]?.channel || wf[rKey]?.channel || d.radios?.[bandKey]?.channel || 0);
      if (rCh > 0) return rCh;
      if (Number(rep.channel) > 0 && _classifyWifiBand(rep, '') === bandKey) return Number(rep.channel);
      return 0;
    }

function _buildWifiClusterRows(node, wClients) {
      const splitBands = !!(window._topoPrefs ? window._topoPrefs.showWifiBands : getTopologyPrefs().showWifiBands);
      const knownWClients = wClients.filter(wc => !_isUnknownOrOfflineClient(wc));
      const unknownWClients = wClients.filter(wc => _isUnknownOrOfflineClient(wc));
      const clients5g = [];
      const clients24g = [];
      knownWClients.forEach(wc => {
        if (_classifyWifiBand(wc, '2.4') === '5') clients5g.push(wc);
        else clients24g.push(wc);
      });
      const shouldGroupUnknown = unknownWClients.length >= 2;
      const isUnknownExpanded = shouldGroupUnknown && !!(window._topoUnknownExpanded && window._topoUnknownExpanded[node.id]);
      const rows = [];
      let cursorY = 0;
      const addRow = (item, h, gapAfter) => {
        rows.push({ ...item, relY: cursorY, rowH: h });
        cursorY += h + gapAfter;
      };
      if (splitBands) {
        if (clients5g.length > 0) {
          const ch5 = _resolveWifiBandChannel(node, '5', clients5g);
          addRow({ kind: 'band_hdr', band: '5', channel: ch5, label: ch5 ? `5 GHz · Ch ${ch5}` : '5 GHz', count: clients5g.length }, 19, 8);
          clients5g.forEach((wc, i) => addRow({ kind: 'client', wc, band: '5' }, 34, i === clients5g.length - 1 ? 10 : 8));
        }
        if (clients24g.length > 0) {
          const ch24 = _resolveWifiBandChannel(node, '2.4', clients24g);
          addRow({ kind: 'band_hdr', band: '2.4', channel: ch24, label: ch24 ? `2.4 GHz · Ch ${ch24}` : '2.4 GHz', count: clients24g.length }, 19, 8);
          clients24g.forEach((wc, i) => addRow({ kind: 'client', wc, band: '2.4' }, 34, i === clients24g.length - 1 ? 10 : 8));
        }
      } else {
        knownWClients.forEach((wc) => addRow({ kind: 'client', wc, band: '' }, 34, 8));
      }
      if (shouldGroupUnknown) {
        addRow({ kind: 'unknown_group', clients: unknownWClients, expanded: isUnknownExpanded }, 34, 8);
        if (isUnknownExpanded) {
          unknownWClients.forEach(wc => addRow({ kind: 'client', wc, inGroup: true, band: _classifyWifiBand(wc, '2.4') }, 34, 8));
        }
      } else if (unknownWClients.length === 1) {
        const u = unknownWClients[0];
        const ub = _classifyWifiBand(u, '2.4');
        addRow({ kind: 'client', wc: u, band: ub }, 34, 8);
      }
      const totalH = rows.length > 0 ? Math.max(34, rows[rows.length - 1].relY + rows[rows.length - 1].rowH) : 0;
      return { rows, knownWClients, unknownWClients, clients5g, clients24g, shouldGroupUnknown, isUnknownExpanded, totalH };
    }

function _getWifiClusterGeometry(c, wifiSockX) {
      const cardW = c.w || 162;
      const stubSpan = 48; // Wide enough for an inline link-rate capsule right on the wire before every client card
      const subW = c.subtreeW || (cardW + stubSpan + 20);
      const clusterLeft = c.centerX - subW / 2;
      const clusterRight = c.centerX + subW / 2;
      const enterFromRight = wifiSockX > (c.centerX + cardW / 2);
      if (enterFromRight) {
        const wcX = clusterLeft + 8;
        const cardEntryX = wcX + cardW;
        const spineX = cardEntryX + stubSpan;
        return { cardW, stubSpan, clusterLeft, clusterRight, enterFromRight, wcX, cardEntryX, spineX };
      }
      const spineX = clusterLeft + 12;
      const wcX = spineX + stubSpan;
      const cardEntryX = wcX;
      return { cardW, stubSpan, clusterLeft, clusterRight, enterFromRight, wcX, cardEntryX, spineX };
    }

function _allocateEdgeTracks(items, topBusY, minGap = TOPO_MIN_TRACK_GAP) {
      const laneYByIdx = new Map();
      if (!Array.isArray(items) || items.length === 0) {
        return { laneYByIdx, numTracks: 0, maxTrackIdx: -1 };
      }
      const padX = 8;
      const occupiedByTrack = [];
      const overlapsTrack = (t, a, b) => {
        const list = occupiedByTrack[t];
        if (!list) return false;
        for (let i = 0; i < list.length; i++) {
          if (!(b < list[i][0] || a > list[i][1])) return true;
        }
        return false;
      };
      const occupyTrack = (t, a, b) => {
        if (!occupiedByTrack[t]) occupiedByTrack[t] = [];
        occupiedByTrack[t].push([a, b]);
      };

      const left = [];
      const right = [];
      const center = [];
      items.forEach((m) => {
        const dx = m.cx - m.sx;
        if (dx < -4) left.push(m);
        else if (dx > 4) right.push(m);
        else center.push(m);
      });

      // Left side: leftmost child (smallest cx) gets highest track (t=0) so outer horizontal trunks
      // sit strictly above inner vertical drops with zero crossings.
      left.sort((a, b) => (a.cx - b.cx) || (a.sx - b.sx) || (a.idx - b.idx));
      let maxTrackIdx = -1;
      left.forEach((m, i) => {
        const t = i;
        occupyTrack(t, Math.min(m.sx, m.cx) - padX, Math.max(m.sx, m.cx) + padX);
        laneYByIdx.set(m.idx, topBusY + t * minGap);
        if (t > maxTrackIdx) maxTrackIdx = t;
      });

      // Right side: rightmost child (largest cx) gets highest available track monotonically.
      // Interval-graph overlap check lets disjoint left/right spans share height safely while
      // guaranteeing collinear horizontal segments never overlap.
      right.sort((a, b) => (b.cx - a.cx) || (b.sx - a.sx) || (a.idx - b.idx));
      let nextRightTrack = 0;
      right.forEach((m) => {
        const x1 = Math.min(m.sx, m.cx) - padX;
        const x2 = Math.max(m.sx, m.cx) + padX;
        let t = nextRightTrack;
        while (overlapsTrack(t, x1, x2)) t += 1;
        occupyTrack(t, x1, x2);
        laneYByIdx.set(m.idx, topBusY + t * minGap);
        nextRightTrack = t + 1;
        if (t > maxTrackIdx) maxTrackIdx = t;
      });

      center.forEach((m) => {
        laneYByIdx.set(m.idx, topBusY);
      });

      return { laneYByIdx, numTracks: maxTrackIdx + 1, maxTrackIdx };
    }

function _computeNodeEdgeItems(node, screenW, hasUsbWan = false) {
      const l = node?._layout;
      if (!l || !Array.isArray(l.children) || l.children.length === 0) return [];
      const isPhone = screenW < 480;
      if (node.type === 'hub') {
        const pList = (Array.isArray(node.ports_list) && node.ports_list.length > 0) ? node.ports_list : [
          { port: 1, version: 'U3.0', status: 'available' },
          { port: 2, version: 'U3.0', status: 'available' },
          { port: 3, version: 'U2.0', status: 'connected', name: 'Disk 2.0' },
          { port: 4, version: 'U3.0', status: 'available' }
        ];
        const numPorts = Math.max(1, pList.length);
        const pMargin = 6;
        const pGap = 4;
        const pillW = (l.w - pMargin * 2 - (numPorts - 1) * pGap) / numPorts;
        const portX = {};
        pList.forEach((p, pIdx) => {
          portX[p.port || (pIdx + 1)] = l.x + pMargin + pIdx * (pillW + pGap) + pillW / 2;
        });
        return l.children.map((c, idx) => ({
          idx,
          sx: portX[c.port_idx || 3] ?? (l.x + l.w / 2),
          sy: l.y + l.h,
          cx: c.child._layout.centerX,
          cy: c.child._layout.topY
        }));
      }
      const isRoot = (node.id === 'root');
      const slots = computeNodeInterfaceSlots(node, isPhone);
      const numSlots = Math.max(1, slots.length);
      const bayPad = 6;
      const socketGap = 4;
      const socketW = Math.floor((l.w - bayPad * 2 - (numSlots - 1) * socketGap) / numSlots);
      const headerH = 44;
      const socketY = l.y + headerH + 4;
      const socketH = 34;
      const sockXMap = new Map();
      slots.forEach((slot, sIdx) => {
        const scx = l.x + bayPad + sIdx * (socketW + socketGap) + socketW / 2;
        if (slot.type === 'lan' && slot.port) sockXMap.set(slot.port.id, scx);
        else if (slot.type === 'usb') sockXMap.set('root-usb', scx);
        else if (slot.type !== 'wan') sockXMap.set('wifi', scx);
      });
      const hasUsbOutgoing = isRoot && l.children.some(c => c.type === 'usb_hub' || c.type === 'usb_storage');
      return l.children.map((c, idx) => {
        let sx = l.x + l.w / 2;
        let cx = sx;
        let cy = l.y + l.h;
        if (c.type === 'lan') {
          if (c.port && sockXMap.has(c.port.id)) sx = sockXMap.get(c.port.id);
          cx = c.child._layout.centerX;
          cy = c.child._layout.topY;
        } else if (c.type === 'wifi_cluster') {
          if (sockXMap.has('wifi')) sx = sockXMap.get('wifi');
          cx = _getWifiClusterGeometry(c, sx).spineX;
          cy = c.topY;
        } else if (c.type === 'usb_hub' || c.type === 'usb_storage') {
          if (sockXMap.has('root-usb')) {
            sx = sockXMap.get('root-usb') - ((isRoot && hasUsbWan && hasUsbOutgoing) ? 6 : 0);
          }
          cx = c.child._layout.centerX;
          cy = c.child._layout.topY;
        }
        return { idx, sx, sy: socketY + socketH, cx, cy };
      });
    }

function _ensureDynamicLayerGaps(node, screenW, hasUsbWan = false) {
      const l = node?._layout;
      if (!l || !Array.isArray(l.children) || l.children.length === 0) return false;
      let changed = false;
      let maxChildH = 0;
      l.children.forEach((c) => {
        if (c.type !== 'wifi_cluster' && c.child) {
          if (_ensureDynamicLayerGaps(c.child, screenW, hasUsbWan)) changed = true;
          maxChildH = Math.max(maxChildH, c.child._layout?.subtreeH || 0);
        } else {
          maxChildH = Math.max(maxChildH, c.subtreeH || 0);
        }
      });
      const isRoot = (node.id === 'root');
      const topStub = (isRoot && hasUsbWan) ? TOPO_USB_WAN_TOP_STUB : TOPO_TOP_STUB;
      const items = _computeNodeEdgeItems(node, screenW, hasUsbWan);
      const alloc = _allocateEdgeTracks(items, l.y + l.h + topStub, TOPO_MIN_TRACK_GAP);
      const requiredGap = topStub + alloc.numTracks * TOPO_MIN_TRACK_GAP + TOPO_BOT_STUB;
      if (requiredGap > (l.layerGapY || 0)) {
        l.layerGapY = requiredGap;
        changed = true;
      }
      l.subtreeH = l.h + l.layerGapY + maxChildH;
      return changed;
    }

export function makeStepEdgePath(x1, y1, x2, y2, midY, r = 12) {
      const dx = x2 - x1;
      if (Math.abs(dx) < 1) {
        return `M ${x1} ${y1} L ${x2} ${y2}`;
      }
      const signX = dx > 0 ? 1 : -1;
      const signY1 = midY >= y1 ? 1 : -1;
      const signY2 = y2 >= midY ? 1 : -1;
      const r1 = Math.max(0, Math.min(r, Math.abs(midY - y1) * 0.45, Math.abs(dx) / 2));
      const r2 = Math.max(0, Math.min(r, Math.abs(y2 - midY) * 0.45, Math.abs(dx) / 2));
      return `M ${x1} ${y1} ` +
             `L ${x1} ${midY - signY1 * r1} ` +
             `Q ${x1} ${midY} ${x1 + signX * r1} ${midY} ` +
             `L ${x2 - signX * r2} ${midY} ` +
             `Q ${x2} ${midY} ${x2} ${midY + signY2 * r2} ` +
             `L ${x2} ${y2}`;
    }

export function makeTopoEdgePath(x1, y1, x2, y2, midY, lineStyle) {
      const dx = x2 - x1;
      if (Math.abs(dx) < 1) {
        return `M ${x1} ${y1} L ${x2} ${y2}`;
      }
      const safeMidY = Number.isFinite(midY) ? midY : (y1 + y2) * 0.5;
      const style = (lineStyle === 'bezier') ? 'bezier' : 'orthogonal';
      if (style === 'orthogonal') {
        return makeStepEdgePath(x1, y1, x2, y2, safeMidY, 8);
      }
      // Constrained two-segment smooth Bezier passing horizontally through (midX, safeMidY),
      // bounded strictly inside [y1, safeMidY] and [safeMidY, y2] corridors with vertical exit/entry.
      const dxHalf = dx * 0.5;
      const midX = x1 + dxHalf;
      const dy1 = safeMidY - y1;
      const dy2 = y2 - safeMidY;
      const c1y = y1 + dy1 * 0.65;
      const c2x = x1 + dxHalf * 0.55;
      const c3x = midX + dxHalf * 0.45;
      const c4y = y2 - dy2 * 0.65;
      return `M ${x1} ${y1} ` +
             `C ${x1} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${safeMidY.toFixed(1)}, ${midX.toFixed(1)} ${safeMidY.toFixed(1)} ` +
             `C ${c3x.toFixed(1)} ${safeMidY.toFixed(1)}, ${x2} ${c4y.toFixed(1)}, ${x2} ${y2}`;
    }

function _isTopoMotionDisabled() {
      if (typeof document === 'undefined') return true;
      if (document.body?.classList.contains('lite-mode')) return true;
      try { if (localStorage.getItem('maxnet_lite_mode') === '1') return true; } catch (e) {}
      const p = window._topoPrefs || getTopologyPrefs();
      if (p && p.animMode === 'off') return true;
      return false;
    }

function _getTopoQualityCaps(prefs) {
      const q = (prefs && prefs.quality) || 'balanced';
      if (q === 'eco') return { maxPackets: 1, allowGlow: false, allowReverse: false, stagger: 1.1 };
      if (q === 'high') return { maxPackets: 2, allowGlow: prefs?.showGlow !== false, allowReverse: true, stagger: 0.85 };
      if (q === 'ultra') return { maxPackets: 3, allowGlow: prefs?.showGlow !== false, allowReverse: true, stagger: 0.62 };
      return { maxPackets: 2, allowGlow: prefs?.showGlow !== false, allowReverse: true, stagger: 0.92 };
    }

function _edgeDurFromMbps(speedMbps, fallbackSec) {
      const s = Math.max(0, Number(speedMbps) || 0);
      if (s >= 150) return '0.58s';
      if (s >= 80) return '0.78s';
      if (s >= 30) return '1.08s';
      if (s >= 10) return '1.45s';
      if (s >= 3) return '1.95s';
      if (s >= 0.5) return '2.60s';
      if (s >= 0.05) return '3.40s';
      return fallbackSec || '4.60s';
    }

function _addEdgeFlowBeads(parent, d, color, opts = {}) {
      if (!parent || !d || _isTopoMotionDisabled()) return;
      const rev = !!opts.reverse;
      const caps = _getTopoQualityCaps(window._topoPrefs || getTopologyPrefs());
      if (rev && !caps.allowReverse) return;
      const isLightDoc = document.documentElement.getAttribute("data-theme") === "light";
      const op = opts.opacity != null ? opts.opacity : 0.94;
      const cls = rev ? 'topo-flow-wave-rev' : 'topo-flow-wave';
      const staggerSec = Number(opts.stagger || Math.max(1.25, caps.stagger));
      const rawDelay = opts.delay ? parseFloat(String(opts.delay)) || 0 : 0;
      const baseDelay = (rev && !opts.delay) ? (rawDelay - staggerSec * 0.55) : rawDelay;
      const hasLiveSpd = opts.speedMbps !== undefined && opts.speedMbps !== null;
      const liveSpd = Math.max(0, Number(opts.speedMbps) || 0);
      const edgeDur = hasLiveSpd ? _edgeDurFromMbps(liveSpd, '3.60s') : null;
      const durCss = edgeDur ? `--edge-dur:${edgeDur};` : '';
      const edgeAttrs = {};
      if (opts.edgeFrom) edgeAttrs['data-edge-from'] = opts.edgeFrom;
      if (opts.edgeTo) edgeAttrs['data-edge-to'] = opts.edgeTo;

      // Measure actual path length so stacked bulge strokes keep exact pixel size & hug EVERY curve/bend seamlessly
      const probe = S.mk("path", { d, fill: "none", stroke: "none" }, parent);
      let pathLen = 180;
      try {
        const measured = probe.getTotalLength();
        if (Number.isFinite(measured) && measured > 8) pathLen = measured;
      } catch (_e) {}
      probe.remove();

      const scale = hasLiveSpd ? (liveSpd >= 20 ? 1.08 : (liveSpd >= 1 ? 0.98 : 0.84)) : 0.94;
      const slim = rev ? 0.84 : 1.0;
      const sW = scale * slim;
      const effOp = (hasLiveSpd && liveSpd < 0.05) ? (op * 0.72) : op;
      const coreCol = isLightDoc ? '#ffffff' : '#f8fafc';

      // Peristaltic "snake swallowed prey" cross-section: every layer bends 100% along the exact SVG wire path!
      const layers = [];
      if (caps.allowGlow && !isLightDoc) {
        layers.push({ dash: 18 * scale, w: 9.8 * sW, fill: color, a: effOp * 0.22 });
      }
      layers.push({ dash: 28 * scale, w: 3.4 * sW, fill: color, a: effOp * 0.55 });
      layers.push({ dash: 17 * scale, w: 5.2 * sW, fill: color, a: effOp * 0.88 });
      layers.push({ dash: 7.5 * scale, w: 7.0 * sW, fill: color, a: effOp * 0.98 });
      layers.push({ dash: 5.5 * scale, w: 2.8 * sW, fill: coreCol, a: effOp * (isLightDoc ? 0.62 : 0.56) });

      // Smoothly travel from just before start (-pad) to just past end (pathLen + pad); 1 bulge per cycle (2 if long & fast)
      const pad = 22 * scale;
      const travel = pathLen + pad * 2;
      const useDouble = hasLiveSpd && liveSpd >= 25 && pathLen >= 220 && caps.maxPackets >= 2;
      const cyclePeriod = useDouble ? (travel / 2) : Math.max(travel + 60, pathLen + 96);
      const delayCss = baseDelay !== 0 ? `animation-delay:${baseDelay.toFixed(2)}s;` : '';

      layers.forEach((ly) => {
        const dLen = Math.max(1.5, ly.dash);
        const gap = Math.max(20, cyclePeriod - dLen);
        // Align every layer's midpoint at exact center s = -pad at t=0, advancing to s = pathLen + pad at t=1
        const sdFrom = (pad + dLen * 0.5).toFixed(2);
        const sdTo = (-(pathLen + pad - dLen * 0.5)).toFixed(2);
        S.mk("path", {
          ...edgeAttrs,
          class: cls,
          d,
          fill: "none",
          stroke: ly.fill,
          "stroke-width": ly.w.toFixed(2),
          "stroke-dasharray": `${dLen.toFixed(2)} ${gap.toFixed(2)}`,
          "stroke-opacity": ly.a.toFixed(2),
          style: `--sd-from:${sdFrom}px; --sd-to:${sdTo}px; ${durCss} ${delayCss}`
        }, parent);
      });
    }

export function computeLayeredSubtreeBounds(node, screenW) {
      if (!node) return { w: 0, h: 0, subtreeW: 0, subtreeH: 0 };
      if (!window._topoCollapsed) window._topoCollapsed = new Set();
      if (!window._topoWifiExpanded) window._topoWifiExpanded = {};

      const isPhone = screenW < 480;
      const isTablet = screenW >= 480 && screenW <= 900;

      const isRoot = (node.id === 'root');
      const isSwitch = node.type === 'switch';

      if (node.type === 'device') {
        const w = isPhone ? 138 : (isTablet ? 166 : 192);
        const h = 42;
        node._layout = {
          w: w,
          h: h,
          subtreeW: w + 18,
          subtreeH: h,
          children: []
        };
        return node._layout;
      }

      if (node.type === 'storage') {
        const w = isPhone ? 142 : (isTablet ? 170 : 194);
        const h = 44;
        node._layout = {
          w: w,
          h: h,
          subtreeW: w + 18,
          subtreeH: h,
          children: []
        };
        return node._layout;
      }

      if (node.type === 'hub') {
        const w = isPhone ? 210 : (isTablet ? 230 : 250);
        const h = 58;
        const children = [];
        if (Array.isArray(node.children) && node.children.length > 0) {
          node.children.forEach((c, origIdx) => {
            computeLayeredSubtreeBounds(c.child, screenW);
            children.push({
              type: c.type || 'usb_storage',
              port_idx: c.port_idx || 1,
              _origIdx: origIdx,
              child: c.child,
              subtreeW: c.child._layout.subtreeW,
              subtreeH: c.child._layout.subtreeH
            });
          });
          children.sort((a, b) => {
            const pa = Number(a.port_idx) > 0 ? Number(a.port_idx) : 999;
            const pb = Number(b.port_idx) > 0 ? Number(b.port_idx) : 999;
            return (pa - pb) || (a._origIdx - b._origIdx);
          });
        }
        let sumChildW = 0;
        let maxChildH = 0;
        const gapX = isPhone ? 20 : 30;
        children.forEach((c, i) => {
          sumChildW += c.subtreeW + (i > 0 ? gapX : 0);
          maxChildH = Math.max(maxChildH, c.subtreeH);
        });
        const hubMinTracksGap = TOPO_TOP_STUB + Math.max(1, Math.ceil(children.length / 2)) * TOPO_MIN_TRACK_GAP + TOPO_BOT_STUB;
        const layerGapY = Math.max(56, children.length > 0 ? hubMinTracksGap : 56);
        const subW = Math.max(w + 16, sumChildW + (children.length > 0 ? 16 : 0));
        const subH = h + (children.length > 0 ? (layerGapY + maxChildH) : 0);
        node._layout = {
          w: w,
          h: h,
          subtreeW: subW,
          subtreeH: subH,
          children: children,
          sumChildW: sumChildW,
          gapX: gapX,
          layerGapY: layerGapY
        };
        return node._layout;
      }

      // Router / AP / Switch
      const rtrW = isPhone ? 236 : (isTablet ? 268 : 298);
      const headerH = 48;
      const portBayH = 42;
      const rtrH = headerH + portBayH; // 90px

      // Auto-collapse if >8 descendants and not manually toggled
      const clientCount = computeSubtreeClientCount(node);
      if (clientCount > 8 && !window._topoManualToggleNodes?.has(node.id) && !isRoot) {
        window._topoCollapsed.add(node.id);
      }

      const isCollapsed = window._topoCollapsed.has(node.id);
      if (isCollapsed) {
        node._layout = {
          w: rtrW,
          h: rtrH,
          subtreeW: rtrW + 30,
          subtreeH: rtrH,
          children: []
        };
        return node._layout;
      }

      const children = [];
      const ports = node.ports || [];
      ports.forEach((p, pIdx) => {
        if (p.role !== 'empty' && p.child) {
          computeLayeredSubtreeBounds(p.child, screenW);
          children.push({
            type: 'lan',
            socketIdx: pIdx,
            _origIdx: children.length,
            port: p,
            child: p.child,
            subtreeW: p.child._layout.subtreeW,
            subtreeH: p.child._layout.subtreeH
          });
        }
      });

      // Wi-Fi clients direct branch under router (skip when showDevices or showWifiClients is false)
      const allWClients = node.wireless_clients || [];
      const curPrefs = getTopologyPrefs();
      const wClients = (curPrefs.showDevices === false || curPrefs.showWifiClients === false) ? [] : (curPrefs.showOffline ? allWClients : allWClients.filter(isTopoEntityOnline));
      if (wClients.length > 0) {
        if (window._topoWifiExpanded[node.id] === undefined) {
          window._topoWifiExpanded[node.id] = true;
        }
        const isExpanded = !!window._topoWifiExpanded[node.id];
        if (!window._topoUnknownExpanded) window._topoUnknownExpanded = {};
        const wifiPack = _buildWifiClusterRows(node, wClients);
        const clientCardW = isPhone ? 144 : 162;
        const totalH = isExpanded ? wifiPack.totalH : 0;
        const subW = isExpanded ? (clientCardW + 68) : 0;
        if (isExpanded) {
          children.push({
            type: 'wifi_cluster',
            socketIdx: ports.length,
            _origIdx: children.length,
            node: node,
            clients: wClients,
            knownClients: wifiPack.knownWClients,
            unknownClients: wifiPack.unknownWClients,
            clients5g: wifiPack.clients5g,
            clients24g: wifiPack.clients24g,
            wifiRows: wifiPack.rows,
            groupUnknown: wifiPack.shouldGroupUnknown,
            unknownExpanded: wifiPack.isUnknownExpanded,
            visibleRowCount: wifiPack.rows.length,
            isExpanded: isExpanded,
            w: clientCardW,
            h: totalH,
            totalH: totalH,
            subtreeW: subW,
            subtreeH: totalH
          });
        }
      }

      // USB Host Port Branch under Root Router (USB Hub or USB Storage)
      if (isRoot) {
        const d = window._lastDataCache || {};
        const hasUsbHub = !!(d.usb_hub && d.usb_hub.connected);
        const usbDevs = Array.isArray(d.usb_devices) ? d.usb_devices : [];
        const storageDev = usbDevs.find(u => (u.device_type === 'storage' || u.has_storage) && u.status === 'online') || (d.usb_storage?.mounted === true ? { model: d.usb_storage.name || 'USB storage', device_type: 'storage' } : null);

        if (hasUsbHub) {
          const hubModel = d.usb_hub.model || 'USB Hub';
          const hubNode = {
            id: 'root-usb-hub',
            name: hubModel,
            model: hubModel,
            type: 'hub',
            status: 'online',
            ports: d.usb_hub.ports || 4,
            available_ports: d.usb_hub.available_ports || 0,
            connected_count: d.usb_hub.connected_count || 0,
            ports_list: d.usb_hub.ports_list || [],
            speed_mbps: Number(d.usb_hub.speed_mbps) || 0,
            children: []
          };

          if (storageDev || d.usb_storage?.mounted === true) {
            const storName = storageDev?.raw_model || storageDev?.model || d.usb_storage?.name || 'USB storage';
            const storSize = storageDev?.total_space || d.usb_storage?.total || '--';
            const pItem = (d.usb_hub.ports_list || []).find(p => p.status === 'connected' && (p.device_type === 'storage' || p.name));
            const pNum = pItem ? pItem.port : null;
            const storageNode = {
              id: 'hub-usb-storage',
              name: storName,
              type: 'storage',
              device_type: 'storage',
              status: 'online',
              speed_mbps: Number(storageDev?.speed_mbps || pItem?.speed_mbps) || 0,
              usb_version: pItem?.version || '--',
              port_num: pNum,
              size: storSize,
              free: storageDev?.free_space || d.usb_storage?.free || '--',
              mount_point: storageDev?.mount_point || d.usb_storage?.mount_point || '',
              share_path: storageDev?.share_path || ''
            };
            hubNode.children = [{
              type: 'usb_storage',
              port_idx: pNum,
              child: storageNode
            }];
          }

          computeLayeredSubtreeBounds(hubNode, screenW);
          children.push({
            type: 'usb_hub',
            socketIdx: ports.length + 1,
            _origIdx: children.length,
            port: { id: 'root-usb' },
            child: hubNode,
            subtreeW: hubNode._layout.subtreeW,
            subtreeH: hubNode._layout.subtreeH
          });
        } else if (storageDev || d.usb_storage?.mounted === true) {
          const storName = storageDev?.raw_model || storageDev?.model || d.usb_storage?.name || 'USB storage';
          const storSize = storageDev?.total_space || d.usb_storage?.total || '--';
          const storageNode = {
            id: 'root-usb-storage',
            name: storName,
            type: 'storage',
            device_type: 'storage',
            status: 'online',
            speed_mbps: Number(storageDev?.speed_mbps) || 0,
            size: storSize,
            free: storageDev?.free_space || d.usb_storage?.free || '--',
            mount_point: storageDev?.mount_point || d.usb_storage?.mount_point || '',
            share_path: storageDev?.share_path || ''
          };
          computeLayeredSubtreeBounds(storageNode, screenW);
          children.push({
            type: 'usb_storage',
            socketIdx: ports.length + 1,
            _origIdx: children.length,
            port: { id: 'root-usb' },
            child: storageNode,
            subtreeW: storageNode._layout.subtreeW,
            subtreeH: storageNode._layout.subtreeH
          });
        }
      }

      // Keep children ordered left-to-right to match physical port bay socketIdx order
      children.sort((a, b) => ((a.socketIdx ?? 999) - (b.socketIdx ?? 999)) || ((a._origIdx ?? 0) - (b._origIdx ?? 0)));

      const gapX = isPhone ? 18 : (isTablet ? 28 : 40);
      let sumChildW = 0;
      let maxChildH = 0;
      children.forEach((c, i) => {
        sumChildW += c.subtreeW;
        if (i > 0) sumChildW += gapX;
        if (c.subtreeH > maxChildH) maxChildH = c.subtreeH;
      });

      const subtreeW = Math.max(rtrW + 16, sumChildW);
      const layerGapY = node.id === 'root'
        ? (isPhone ? 76 : (isTablet ? 90 : 108))
        : (isPhone ? 62 : (isTablet ? 70 : 78));
      const subtreeH = rtrH + (children.length > 0 ? (layerGapY + maxChildH) : 0);

      node._layout = {
        w: rtrW,
        h: rtrH,
        subtreeW: subtreeW,
        subtreeH: subtreeH,
        children: children,
        sumChildW: sumChildW,
        gapX: gapX,
        layerGapY: layerGapY
      };
      return node._layout;
    }

export function assignLayeredPositions(node, centerX, topY, depth, screenW) {
      if (!node || !node._layout) return;
      const l = node._layout;
      l.centerX = centerX;
      l.topY = topY;
      l.x = centerX - l.w / 2;
      l.y = topY;
      l.depth = depth;

      if (!l.children || l.children.length === 0) return;

      const layerGapY = l.layerGapY || 68;
      const childY = topY + l.h + layerGapY;
      const gapX = l.gapX || 32;
      let curLeftX = centerX - l.sumChildW / 2;

      l.children.forEach(c => {
        const cCenterX = curLeftX + c.subtreeW / 2;
        if (c.type === 'wifi_cluster') {
          c.centerX = cCenterX;
          c.topY = childY;
          c.x = cCenterX - c.w / 2;
          c.y = childY;
        } else {
          assignLayeredPositions(c.child, cCenterX, childY, depth + 1, screenW);
        }
        curLeftX += c.subtreeW + gapX;
      });
    }

export function countTotalTopologyNodes(node) {
      if (!node) return 0;
      let count = 1;
      if (node.ports && Array.isArray(node.ports)) {
        node.ports.forEach(p => {
          if (p.child) count += countTotalTopologyNodes(p.child);
        });
      }
      if (node.wireless_clients && Array.isArray(node.wireless_clients)) {
        count += node.wireless_clients.length;
      }
      return count;
    }

export function toggleExpandCollapseAll() {
      if (!window._topoTree) return;
      if (!window._topoCollapsed) window._topoCollapsed = new Set();
      if (!window._topoManualToggleNodes) window._topoManualToggleNodes = new Set();
      
      let hasCollapsed = false;
      function check(n) {
        if (!n) return;
        if (n.id !== 'root' && ['router', 'ap', 'mesh_node', 'repeater', 'bridge', 'wisp', 'switch'].includes(n.type)) {
          if (window._topoCollapsed.has(n.id)) hasCollapsed = true;
        }
        if (n.ports) n.ports.forEach(p => { if (p.child) check(p.child); });
      }
      check(window._topoTree);

      function setExpand(n, expand) {
        if (!n) return;
        if (n.id !== 'root' && ['router', 'ap', 'mesh_node', 'repeater', 'bridge', 'wisp', 'switch'].includes(n.type)) {
          window._topoManualToggleNodes.add(n.id);
          if (expand) {
            window._topoCollapsed.delete(n.id);
          } else {
            window._topoCollapsed.add(n.id);
          }
        }
        if (n.wireless_clients && n.wireless_clients.length > 0) {
          if (!window._topoWifiExpanded) window._topoWifiExpanded = {};
          window._topoWifiExpanded[n.id] = expand;
        }
        if (n.ports) n.ports.forEach(p => { if (p.child) setExpand(p.child, expand); });
      }

      setExpand(window._topoTree, hasCollapsed);
      buildUsbBwSvg();
      if (!window._topoUserInteracted) setTimeout(fitTopologyToScreen, 60);
    }

export function setTopologyActiveLayer(layer) {
      setTopologyLayerFilter(layer);
    }

export function highlightPathToRoot(targetNode) {
      if (S._topoHasMoved || S._isTopoDragging) return;
      const svg = document.getElementById('usbBwSvg');
      if (!svg) return;
      svg.querySelectorAll('.topo-selected-box, .topo-path-highlight, .topo-dimmed').forEach(el => {
        el.classList.remove('topo-selected-box', 'topo-path-highlight', 'topo-dimmed');
      });
      if (!targetNode) return;

      const targetId = targetNode.id || targetNode.ip || targetNode.name;
      const el = svg.querySelector(`[data-node-id="${targetId}"]`);
      if (el) el.classList.add('topo-selected-box');
    }

export function clearPathHighlight() {
      highlightPathToRoot(null);
    }

export function renderTopologyMinimap(tree, bounds, screenW) {
      let minimapBox = document.getElementById('topoMinimapContainer');
      const totalNodes = countTotalTopologyNodes(tree);
      if (totalNodes <= 30) {
        if (minimapBox) minimapBox.style.display = 'none';
        return;
      }
      if (!minimapBox) {
        const parent = document.querySelector('#tabOverview .bw-box');
        if (!parent) return;
        minimapBox = document.createElement('div');
        minimapBox.id = 'topoMinimapContainer';
        minimapBox.className = 'topo-minimap';
        parent.appendChild(minimapBox);
      }
      minimapBox.style.display = 'block';
      minimapBox.innerHTML = `
        <svg class="topo-minimap-svg" viewBox="0 0 ${bounds.subtreeW} ${bounds.subtreeH}" preserveAspectRatio="xMidYMid meet">
          <g id="topoMinimapNodes"></g>
        </svg>
      `;
      const mg = minimapBox.querySelector('#topoMinimapNodes');
      if (!mg) return;
      function drawMini(n) {
        if (!n || !n._layout) return;
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', n._layout.x);
        rect.setAttribute('y', n._layout.y);
        rect.setAttribute('width', n._layout.w);
        rect.setAttribute('height', n._layout.h);
        rect.setAttribute('rx', '3');
        rect.setAttribute('fill', n.type === 'device' ? '#10b981' : '#0284c7');
        rect.setAttribute('opacity', '0.7');
        mg.appendChild(rect);
        if (n.ports) n.ports.forEach(p => { if (p.child) drawMini(p.child); });
      }
      drawMini(tree);
    }

function _getTopoSpeedUnit() {
      const p = window._topoPrefs || getTopologyPrefs();
      return (p && p.speedUnit === 'MBps') ? 'MBps' : 'mbps';
    }

export function formatTopoSpeed(mbps, forceUnit) {
      const unit = forceUnit || _getTopoSpeedUnit();
      const rawMbps = Math.max(0, Number(mbps) || 0);
      if (unit === 'MBps') {
        // 1 Byte/s = 8 bits/s (exact divide by 8 conversion).
        const mBps = rawMbps / 8;
        if (mBps >= 1000) return `${(mBps / 1000).toFixed(2)} GB/s`;
        if (mBps >= 10) return `${mBps.toFixed(1)} MB/s`;
        if (mBps >= 1) return `${mBps.toFixed(2)} MB/s`;
        if (mBps >= 0.001) return `${Math.round(mBps * 1000)} KB/s`;
        if (mBps > 0) return `${Math.max(1, Math.round(mBps * 1000000))} B/s`;
        return '0 KB/s';
      }
      if (rawMbps >= 1000) return `${(rawMbps / 1000).toFixed(2)} Gbps`;
      if (rawMbps >= 10) return `${rawMbps.toFixed(1)} Mbps`;
      if (rawMbps >= 1) return `${rawMbps.toFixed(2)} Mbps`;
      if (rawMbps >= 0.001) return `${Math.round(rawMbps * 1000)} Kbps`;
      if (rawMbps > 0) return `${Math.max(1, Math.round(rawMbps * 1000000))} bps`;
      return '0 Kbps';
    }

function _updateTopoGwSparkline(hist) {
      const lineEl = document.getElementById("topoGwSparkLine");
      const areaEl = document.getElementById("topoGwSparkArea");
      if (!lineEl || !Array.isArray(hist) || hist.length < 2) return;
      const w = parseFloat(lineEl.getAttribute("data-w") || "48");
      const h = parseFloat(lineEl.getAttribute("data-h") || "12");
      const x0 = parseFloat(lineEl.getAttribute("data-x") || "0");
      const y0 = parseFloat(lineEl.getAttribute("data-y") || "0");
      const maxVal = Math.max(0.5, ...hist);
      const step = w / Math.max(1, hist.length - 1);
      const pts = hist.map((val, i) => {
        const px = x0 + i * step;
        const py = y0 + h - (Math.max(0, val) / maxVal) * (h - 2) - 1;
        return [px.toFixed(1), py.toFixed(1)];
      });
      lineEl.setAttribute("points", pts.map(p => `${p[0]},${p[1]}`).join(" "));
      if (areaEl) {
        const baseY = (y0 + h).toFixed(1);
        const firstX = pts[0][0];
        const lastX = pts[pts.length - 1][0];
        areaEl.setAttribute("d", `M ${firstX} ${baseY} L ${pts.map(p => `${p[0]} ${p[1]}`).join(" L ")} L ${lastX} ${baseY} Z`);
      }
    }

export function formatCompactEdgeRate(liveMbps, fallbackLabel) {
      const isBytes = _getTopoSpeedUnit() === 'MBps';
      const v = Math.max(0, Number(liveMbps) || 0) / (isBytes ? 8 : 1);
      if (v > 0) {
        if (v >= 1000) return `${(v / 1000).toFixed(1)} ${isBytes ? 'GB/s' : 'Gbps'}`;
        if (v >= 100) return `${Math.round(v)} ${isBytes ? 'MB/s' : 'Mbps'}`;
        if (v >= 1) return `${v.toFixed(1)} ${isBytes ? 'MB/s' : 'Mbps'}`;
        return `${Math.max(1, Math.round(v * 1000))} ${isBytes ? 'KB/s' : 'Kbps'}`;
      }
      return fallbackLabel || '--';
    }

export function formatCompactRxTxLine(rxMbps, txMbps) {
      const isBytes = _getTopoSpeedUnit() === 'MBps';
      const fmtOne = (raw) => {
        const n = Math.max(0, Number(raw) || 0) / (isBytes ? 8 : 1);
        if (n >= 1000) return `${(n / 1000).toFixed(1)} ${isBytes ? 'GB/s' : 'Gbps'}`;
        if (n >= 10) return `${n.toFixed(1)} ${isBytes ? 'MB/s' : 'Mbps'}`;
        if (n >= 1) return `${n.toFixed(2)} ${isBytes ? 'MB/s' : 'Mbps'}`;
        return `${Math.round(n * 1000)} ${isBytes ? 'KB/s' : 'Kbps'}`;
      };
      return `↓${fmtOne(rxMbps)} ↑${fmtOne(txMbps)}`;
    }

function _topoLoadBucketKey(speedMbps) {
      const s = Math.max(0, Number(speedMbps) || 0);
      if (s >= 150) return 6;
      if (s >= 80) return 5;
      if (s >= 30) return 4;
      if (s >= 10) return 3;
      if (s >= 3) return 2;
      if (s >= 0.5) return 1;
      if (s >= 0.05) return 0;
      return -1;
    }

function _applyLiveWireLoadStyles(totalWanMbps) {
      // Pure client-side quantized style updates: zero SVG rebuilds & zero extra router CPU.
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      const applyEl = (el, speedMbps, flowSel, linkCap) => {
        const b = String(_topoLoadBucketKey(speedMbps));
        if (el.getAttribute('data-load-b') === b) return;
        el.setAttribute('data-load-b', b);
        el.setAttribute('stroke-width', calcSpeedFlowWidth(speedMbps, isLight, linkCap).toFixed(2));
        if (flowSel) {
          const dur = _edgeDurFromMbps(speedMbps, '4.60s');
          document.querySelectorAll(flowSel).forEach(fe => {
            fe.style.setProperty('--edge-dur', dur);
          });
        }
      };
      const wanCap = Number(window._lastDataCache?.network?.uplink?.speed_mbps || 0);
      document.querySelectorAll('#usbBwSvg path.base[data-edge-from="wan-uplink"][data-edge-to="root"]').forEach(el => {
        applyEl(
          el,
          totalWanMbps,
          '#usbBwSvg .topo-flow-wave[data-edge-from="wan-uplink"][data-edge-to="root"], #usbBwSvg .topo-flow-wave-rev[data-edge-from="wan-uplink"][data-edge-to="root"]',
          wanCap
        );
      });
      if (window._clientLiveRateMap && window._clientLiveRateMap.size) {
        document.querySelectorAll('#usbBwSvg path.base[data-live-ip]').forEach(el => {
          const ip = el.getAttribute('data-live-ip');
          if (!ip) return;
          const liveM = getDeviceSpeedMbps(ip);
          const toId = el.getAttribute('data-edge-to') || '';
          const linkCap = Number(el.getAttribute('data-link-cap') || 0);
          const flowSel = toId
            ? `#usbBwSvg .topo-flow-wave[data-edge-to="${toId}"], #usbBwSvg .topo-flow-wave-rev[data-edge-to="${toId}"]`
            : '';
          applyEl(el, liveM, flowSel, linkCap);
        });
      }
    }

export function updateLiveTopologySpeeds(rxVal, txVal) {
      const rx = Math.max(0, Number(rxVal) || 0);
      const tx = Math.max(0, Number(txVal) || 0);
      const total = rx + tx;
      if (!Array.isArray(window._topoGwSparkHist)) {
        window._topoGwSparkHist = new Array(16).fill(total > 0 ? total * 0.25 : 0);
      }
      window._topoGwSparkHist.push(total);
      if (window._topoGwSparkHist.length > 20) window._topoGwSparkHist.shift();
      _updateTopoGwSparkline(window._topoGwSparkHist);
      const spdStr = formatTopoSpeed(total);
      const rxTxStr = formatCompactRxTxLine(rx, tx);
      const isLightMode = document.documentElement.getAttribute("data-theme") === "light";

      const wanSpdEl = document.getElementById("topoWanSpeedText");
      if (wanSpdEl) {
        wanSpdEl.textContent = spdStr;
        wanSpdEl.style.fill = isLightMode ? "#0f172a" : "#e2e8f0";
      }

      const wanRxTxEl = document.getElementById("topoWanRxTxText");
      if (wanRxTxEl) {
        wanRxTxEl.textContent = rxTxStr;
      }

      const rtrSpdEl = document.getElementById("rtrCombinedSpeed");
      if (rtrSpdEl) {
        rtrSpdEl.textContent = spdStr;
      }

      const rtrRxTxEl = document.getElementById("rtrRxTxSpeed");
      if (rtrRxTxEl) {
        rtrRxTxEl.textContent = rxTxStr;
      }

function _resolveTopoGwStatus(d, geoSnap) {
      const data = d || window._lastDataCache || {};
      const activeUplink = data.network?.uplink || data.topology_layers?.tree?.active_uplink || {};
      const uplinkMode = String(activeUplink.mode || '').toLowerCase();
      const uplinkConnected = activeUplink.connected === true || activeUplink.connected === 1 || activeUplink.connected === 'true' || activeUplink.up === true;
      const isUsbWanConn = (Array.isArray(data.usb_devices) && data.usb_devices.some(u => u && u.device_type !== 'storage' && u.device_type !== 'ssd' && u.device_type !== 'pendrive' && !u.has_storage && (u.is_wan || u.has_tethering || (u.net_interface && u.net_interface.startsWith('usb'))))) || !!(data.mobile && data.mobile.connected);
      const isBridge = uplinkMode === 'mesh_bridge' || uplinkMode === 'ap_bridge' || uplinkMode === 'bridge' || data.operation_mode === 'mesh_node' || data.operation_mode === 'ap' || data.operation_mode === 'bridge' || data.mesh?.mode === 'mesh_node' || data.mesh?.mode === 'ap' || data.mesh?.mode === 'bridge';
      const isRep = !isBridge && (uplinkConnected ? uplinkMode === 'repeater' : !!(data.repeater?.connected || data.topology_layers?.tree?.repeater_uplink?.connected || window._repeaterConnected));
      const isUsb = !isBridge && (uplinkConnected ? uplinkMode === 'usb_tether' : isUsbWanConn);
      const isEth = !isBridge && uplinkConnected && !['usb_tether', 'repeater', 'disconnected'].includes(uplinkMode);
      const hasAnyWan = isBridge || isUsb || isEth || isRep || (data.router?.wan_online === true) || (Number(data.multilink?.active_count || 0) > 0);
      const snap = geoSnap || ((window._topoGeoSnap && ((window._topoGeoSnap.pings || []).length || window._topoGeoSnap.router_geo || (window._topoGeoSnap.countries || []).length)) ? window._topoGeoSnap : (window._settingsObsSnap || {}));
      const pings = Array.isArray(snap?.pings) ? snap.pings : [];
      const inetPings = pings.filter(p => p && (p.key === 'cf' || p.key === 'gg'));
      const onlineInetPing = inetPings.find(p => p.online && Number(p.rtt_ms) >= 0) || pings.find(p => p && p.online && Number(p.rtt_ms) >= 0) || null;
      const gwPingEntry = pings.find(p => p && p.key === 'gw');
      const probeFinished = inetPings.some(p => p.online || Number(p.rtt_ms) >= 0) || !!(gwPingEntry && gwPingEntry.host && (gwPingEntry.online || Number(gwPingEntry.rtt_ms) >= 0));
      const hasExplicitOffline = data.router?.wan_online === false || data.internet?.connected === false || data.internet?.online === false || activeUplink.has_internet === false;
      const pingMs = onlineInetPing
        ? Math.round(Number(onlineInetPing.rtt_ms))
        : (Number(window._topoRealtimePingMs ?? data.router?.wan_ping_ms ?? data.internet?.rtt_ms ?? data.ping?.rtt_ms ?? activeUplink.rtt_ms) > 0
          ? Math.round(Number(window._topoRealtimePingMs ?? data.router?.wan_ping_ms ?? data.internet?.rtt_ms ?? data.ping?.rtt_ms ?? activeUplink.rtt_ms))
          : null);
      const online = !!(hasAnyWan && !hasExplicitOffline && !(probeFinished && !onlineInetPing));
      return { online, pingMs, hasAnyWan, onlineInetPing, snap };
    }

      const gwPingEl = document.getElementById("topoGwPingText");
      const gwTitleEl = document.getElementById("topoGwTitleText");
      const cacheData = window._lastDataCache;
      if (cacheData && (gwTitleEl || gwPingEl)) {
        const _gwSt = _resolveTopoGwStatus(cacheData);
        if (gwTitleEl) {
          gwTitleEl.textContent = _gwSt.online ? 'Connected' : 'Disconnected';
          gwTitleEl.style.fill = _gwSt.online ? '#10b981' : (isLightMode ? '#e11d48' : '#fb7185');
        }
        if (gwPingEl) {
          gwPingEl.textContent = !_gwSt.online
            ? 'No Internet'
            : (Number.isFinite(_gwSt.pingMs) && _gwSt.pingMs > 0 ? `Ping ${_gwSt.pingMs} ms` : (gwPingEl.textContent || 'Ping --'));
          gwPingEl.style.fill = _gwSt.online ? (isLightMode ? '#475569' : '#94a3b8') : (isLightMode ? '#e11d48' : '#fb7185');
        }
      }

      document.querySelectorAll(".topo-edge-speed-pill text[data-speed-ip]").forEach((el) => {
        const ip = el.getAttribute("data-speed-ip");
        const fallback = el.getAttribute("data-fallback-speed") || "--";
        el.textContent = formatCompactEdgeRate(getDeviceSpeedMbps(ip), fallback);
      });
      _applyLiveWireLoadStyles(total);
    }

export function getCombinedRouterSpeed() {
      const rx = Math.max(0, Number(window._currentRxMbps) || 0);
      const tx = Math.max(0, Number(window._currentTxMbps) || 0);
      return formatTopoSpeed(rx + tx);
    }

export function calcSpeedFlowDuration(speedMbps) {
      return _edgeDurFromMbps(speedMbps, "4.60s");
    }

export function calcSpeedFlowWidth(speedMbps, isLight = false, linkCapMbps = 0) {
      const s = Math.max(0, parseFloat(speedMbps) || 0);
      const capBoost = (Number(linkCapMbps) >= 1000) ? 0.2 : 0;
      const lightBoost = isLight ? 0.2 : 0;
      let w = 1.35;
      if (s >= 150) w = 3.6;
      else if (s >= 50) w = 3.0;
      else if (s >= 10) w = 2.45;
      else if (s >= 1) w = 1.95;
      else if (s >= 0.05) w = 1.6;
      return Math.min(4.2, w + capBoost + lightBoost);
    }

export function getDeviceSpeedMbps(ip) {
      if (!ip) return 0;
      if (window._clientLiveRateMap && window._clientLiveRateMap.has(ip)) {
        return window._clientLiveRateMap.get(ip) || 0;
      }
      return 0;
    }

export function getDeviceRxTxRates(ip) {
      if (!ip) return { rx: 0, tx: 0 };
      if (window._clientLiveRxTxMap && window._clientLiveRxTxMap.has(ip)) {
        const r = window._clientLiveRxTxMap.get(ip);
        if (r && (r.rx > 0 || r.tx > 0)) return r;
      }
      return { rx: 0, tx: 0 };
    }

export function getTxFlowColor(rxCol) {
      const isLightMode = document.documentElement.getAttribute("data-theme") === "light";
      const lower = String(rxCol || "").toLowerCase();
      if (lower.includes("10b981") || lower.includes("059669") || lower.includes("emerald") || lower.includes("green")) {
        return isLightMode ? "#0284c7" : "#38bdf8";
      }
      return isLightMode ? "#059669" : "#10b981";
    }

export function addBidirectionalFlow() {
      // Replaced by zero-lag GPU CSS .topo-flow-dash strokes (eliminates 30+ heavy SMIL animateMotion timers during pinch/zoom)
      return null;
    }

export function _topoSvcSig(s) {
      if (!s) return '';
      const cf = s.cf || {};
      const v2 = s.v2ray || {};
      const ts = s.ts_vpn || {};
      const ab = s.adblock || {};
      const sm = s.smb || {};
      const fw = s.fw || {};
      const wf = s.wifi || {};
      return JSON.stringify([
        !!(cf.running || cf.connected || cf.tunnel_connected || cf.quick_running),
        cf.quick_url ? 1 : 0,
        !!(v2.running || (v2.mode && v2.mode !== 'off')),
        v2.mode || 'off',
        !!(ts.running || ts.connected || ts.backend_state === 'Running' || (ts.tailscale_ip && ts.tailscale_ip !== '--')),
        !!((ts.funnel && ts.funnel.enabled) || ts.funnel_enabled),
        !!ab.enabled,
        ab.rule_count || 0,
        !!(sm.running || sm.smb_running || sm.mounted),
        !!sm.smb_running,
        !!sm.mounted,
        sm.total_space || '',
        !!fw.spi_firewall,
        !!fw.syn_flood,
        !!fw.brute_force,
        !!fw.wan_ping_drop,
        !!fw.flow_offloading,
        fw.lan_v6_clients_count || 0,
        fw.public_ipv6 ? 1 : 0,
        wf.radio_2g ? `${wf.radio_2g.enabled ? 1 : 0}:${wf.radio_2g.channel || ''}` : '',
        wf.radio_5g ? `${wf.radio_5g.enabled ? 1 : 0}:${wf.radio_5g.channel || ''}` : ''
      ]);
    }

export function loadTopoServicesSnapshot(force = false) {
      if (document.hidden || document.body.classList.contains('settings-side-open')) return;
      const now = Date.now();
      if (window._topoServicesFetching) return;
      if (!force && window._topoServicesSnap.ts && (now - window._topoServicesSnap.ts < 30000)) return;
      window._topoServicesFetching = true;
      const getJson = (url) => apiFetch(url).then(r => r.ok ? r.json() : null).catch(() => null);
      Promise.all([
        (S._cfState && S._cfState.installed) ? getJson('/cgi-bin/cloudflare?action=status') : Promise.resolve(null),
        (S._v2rayState && S._v2rayState.installed) ? getJson('/cgi-bin/v2ray?action=status') : Promise.resolve(null),
        getJson('/cgi-bin/tailscale'),
        getJson('/api/adblock'),
        getJson('/cgi-bin/smb_config'),
        getJson('/cgi-bin/device?action=firewall_get'),
        getJson('/cgi-bin/wifi')
      ]).then(([cf, v2ray, ts_vpn, adblock, smb, fw, wifi]) => {
        const prev = _topoSvcSig(window._topoServicesSnap);
        const nextSnap = { ts: Date.now(), cf, v2ray, ts_vpn, adblock, smb, fw, wifi };
        window._topoServicesSnap = nextSnap;
        const next = _topoSvcSig(nextSnap);
        const tabOv = document.getElementById('tabOverview');
        if (prev !== next && tabOv && tabOv.style.display !== 'none' && typeof buildUsbBwSvg === 'function') {
          buildUsbBwSvg();
        }
      }).finally(() => {
        window._topoServicesFetching = false;
      });
    }

export function getTopoDeviceColor(dev, isLight) {
      const key = String((dev && (dev.mac || dev.ip || dev.name || dev.id)) || 'device').toLowerCase().trim();
      let h = 2166136261;
      for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const pal = isLight ? S._TOPO_DEV_PALETTE_LIGHT : S._TOPO_DEV_PALETTE_DARK;
      return pal[(h >>> 0) % pal.length];
    }

export function _topoFmtShortBytes(b) {
      const n = Number(b) || 0;
      if (n <= 0) return '';
      if (n >= 1073741824) return `${(n / 1073741824).toFixed(1)} GB`;
      if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
      if (n >= 1024) return `${Math.round(n / 1024)} KB`;
      return `${Math.round(n)} B`;
    }

export function _topoResolveSiteBadge(appKey, domain) {
      const k = String(appKey || '').toLowerCase().replace(/^domain:/, '');
      const domRaw = String(domain || '').trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
      const isCleanDom = domRaw && domRaw.includes('.') && !/^\d+\.\d+\.\d+\.\d+$/.test(domRaw) && !domRaw.includes(':');
      const map = {
        google:     { bg: '#2563eb', fg: '#ffffff', lbl: 'G',  dom: 'google.com' },
        youtube:    { bg: '#dc2626', fg: '#ffffff', lbl: 'YT', dom: 'youtube.com' },
        instagram:  { bg: '#c026d3', fg: '#ffffff', lbl: 'IG', dom: 'instagram.com' },
        whatsapp:   { bg: '#16a34a', fg: '#ffffff', lbl: 'WA', dom: 'whatsapp.com' },
        facebook:   { bg: '#1d4ed8', fg: '#ffffff', lbl: 'f',  dom: 'facebook.com' },
        netflix:    { bg: '#18181b', fg: '#ef4444', lbl: 'N',  dom: 'netflix.com' },
        primevideo: { bg: '#0284c7', fg: '#ffffff', lbl: 'PV', dom: 'primevideo.com' },
        telegram:   { bg: '#0ea5e9', fg: '#ffffff', lbl: 'TG', dom: 'telegram.org' },
        apple:      { bg: '#27272a', fg: '#ffffff', lbl: 'A',  dom: 'apple.com' },
        microsoft:  { bg: '#0284c7', fg: '#ffffff', lbl: 'MS', dom: 'microsoft.com' },
        amazon:     { bg: '#1e293b', fg: '#f59e0b', lbl: 'a',  dom: 'amazon.com' },
        cloudflare: { bg: '#ea580c', fg: '#ffffff', lbl: 'CF', dom: 'cloudflare.com' },
        github:     { bg: '#181717', fg: '#ffffff', lbl: 'GH', dom: 'github.com' },
        openai:     { bg: '#059669', fg: '#ffffff', lbl: 'AI', dom: 'openai.com' },
        spotify:    { bg: '#16a34a', fg: '#ffffff', lbl: 'SP', dom: 'spotify.com' },
        twitter:    { bg: '#0f172a', fg: '#ffffff', lbl: 'X',  dom: 'x.com' },
        reddit:     { bg: '#ea580c', fg: '#ffffff', lbl: 'R',  dom: 'reddit.com' },
        discord:    { bg: '#4f46e5', fg: '#ffffff', lbl: 'DC', dom: 'discord.com' },
      };
      if (map[k]) return map[k];
      if (domRaw.includes('google') || domRaw.includes('gstatic')) return map.google;
      if (domRaw.includes('youtube') || domRaw.includes('googlevideo')) return map.youtube;
      if (domRaw.includes('facebook') || domRaw.includes('fbcdn') || domRaw.includes('meta')) return map.facebook;
      if (domRaw.includes('instagram')) return map.instagram;
      if (domRaw.includes('whatsapp')) return map.whatsapp;
      if (domRaw.includes('cloudflare') || domRaw.includes('one.one')) return map.cloudflare;
      if (domRaw.includes('fastly')) return { bg: '#e11d48', fg: '#ffffff', lbl: 'FS', dom: 'fastly.com' };
      if (domRaw.includes('akamai')) return { bg: '#0284c7', fg: '#ffffff', lbl: 'AK', dom: 'akamai.com' };
      if (domRaw.includes('heytap') || domRaw.includes('coloros')) return { bg: '#059669', fg: '#ffffff', lbl: 'OP', dom: 'oppo.com' };
      if (domRaw.includes('3gpp')) return { bg: '#0891b2', fg: '#ffffff', lbl: '5G', dom: 'jio.com' };
      if (domRaw.includes('ip-api')) return { bg: '#6366f1', fg: '#ffffff', lbl: 'IP', dom: 'ip-api.com' };
      if (domRaw.includes('apple') || domRaw.includes('icloud')) return map.apple;
      if (domRaw.includes('microsoft') || domRaw.includes('windows')) return map.microsoft;
      if (domRaw.includes('amazon') || domRaw.includes('aws')) return map.amazon;
      if (domRaw.includes('netflix')) return map.netflix;
      if (domRaw.includes('telegram')) return map.telegram;
      if (domRaw.includes('github')) return map.github;
      const base = (k || domRaw.split('.')[0] || 'net').replace(/[^a-z0-9]/gi, '');
      const lbl = (base.slice(0, 2) || 'W').toUpperCase();
      return { bg: '#334155', fg: '#f1f5f9', lbl, dom: isCleanDom ? domRaw : (k.includes('.') ? k : '') };
    }

export function _topoRenderFaviconDisc(cx, cy, r, badge, ringColor, ringW, defs, parentG) {
      if (!defs._favClipMap) defs._favClipMap = new Map();
      const clipKey = `${Math.round(cx)}:${Math.round(cy)}:${Math.round(r * 10)}`;
      let clipId = defs._favClipMap.get(clipKey);
      if (!clipId) {
        clipId = `topoFavClip_${++S._topoFavSeq}`;
        const cp = S.mk("clipPath", { id: clipId }, defs);
        S.mk("circle", { cx, cy, r: Math.max(1, r - 0.6) }, cp);
        defs._favClipMap.set(clipKey, clipId);
      }
      // Clean white/light disc makes both dark logos (GitHub/X/Apple) and color logos (Google/WhatsApp/CF) razor sharp
      const discBg = badge.dom ? '#ffffff' : badge.bg;
      S.mk("circle", { cx, cy, r, fill: discBg, stroke: ringColor, "stroke-width": ringW }, parentG);
      // Fallback monogram underneath (visible only if favicon fails to load / offline)
      S.mk("text", {
        x: cx, y: cy + r * 0.34, "text-anchor": "middle",
        style: `font-size:${(r * (badge.lbl.length > 1 ? 0.68 : 0.90)).toFixed(1)}px;font-weight:900;font-family:var(--font-mono);fill:${badge.dom ? badge.bg : badge.fg};`
      }, parentG).textContent = badge.lbl;
      if (badge.dom) {
        const favUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(badge.dom)}&sz=64`;
        const pad = r * 0.16;
        const imgSz = (r - pad) * 2;
        const imgEl = S.mk("image", {
          x: (cx - r + pad).toFixed(2),
          y: (cy - r + pad).toFixed(2),
          width: imgSz.toFixed(2),
          height: imgSz.toFixed(2),
          href: favUrl,
          "clip-path": `url(#${clipId})`,
          preserveAspectRatio: "xMidYMid meet",
          referrerpolicy: "no-referrer"
        }, parentG);
        imgEl.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', favUrl);
        imgEl.addEventListener('error', () => { imgEl.style.display = 'none'; }, { once: true });
      }
    }

export function _topoShortDomainName(appName, domain) {
      const dom = String(domain || '').toLowerCase();
      if (dom.includes('gstatic') || dom.includes('googleapis')) return 'Google';
      if (dom.includes('googlevideo')) return 'YouTube';
      if (dom.includes('fbcdn')) return 'Facebook';
      if (dom.includes('heytap') || dom.includes('coloros')) return 'Oppo';
      if (dom.includes('3gpp')) return 'Jio 5G';
      let s = String(appName || domain || '').trim();
      if (!s || /^\d+\.\d+\.\d+\.\d+$/.test(s)) return '';
      s = s.replace(/^www\./i, '').split('.')[0];
      return s.length > 8 ? s.slice(0, 7) + '…' : s;
    }

function _collectDeviceTopApps(ip, mac, limit = 7) {
      const snap = (window._topoGeoSnap && ((window._topoGeoSnap.top_devices || []).length || (window._topoGeoSnap.live_conns || []).length))
        ? window._topoGeoSnap
        : (window._settingsObsSnap || {});
      const normIp = String(ip || '').split(/[\s,]+/)[0].replace(/\/\d+$/, '').trim();
      const normMac = String(mac || '').toLowerCase().trim();
      const out = [];
      const seen = new Set();
      const pushApp = (appKey, domain, appName, cc) => {
        if (out.length >= limit) return;
        const dom = String(domain || '').trim();
        const keyRaw = String(appKey || '').trim().toLowerCase();
        if ((!dom || /^\d+\.\d+\.\d+\.\d+$/.test(dom)) && (!keyRaw || /^\d+\.\d+\.\d+\.\d+$/.test(keyRaw))) return;
        const badge = _topoResolveSiteBadge(appKey, dom);
        const labelRaw = _topoShortDomainName(appName, dom) || badge.lbl || dom.split('.')[0] || 'App';
        const dedupeKey = (badge.dom || keyRaw || labelRaw).toLowerCase();
        if (!dedupeKey || seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        out.push({
          app_key: appKey || '',
          domain: dom || badge.dom || '',
          app_name: appName || '',
          cc: cc || '',
          badge,
          label: labelRaw
        });
      };
      (Array.isArray(snap.live_conns) ? snap.live_conns : []).forEach((fl) => {
        if (!fl || out.length >= limit) return;
        const fIp = String(fl.client_ip || '').trim();
        const fMac = String(fl.client_mac || '').toLowerCase().trim();
        if ((normIp && fIp === normIp) || (normMac && fMac === normMac)) {
          pushApp(fl.app_key, fl.domain, fl.app_name, fl.country_code);
        }
      });
      const devEntry = (Array.isArray(snap.top_devices) ? snap.top_devices : []).find((td) => {
        if (!td) return false;
        const tIp = String(td.ip || '').trim();
        const tMac = String(td.mac || '').toLowerCase().trim();
        return (normMac && tMac === normMac) || (normIp && tIp === normIp);
      });
      if (devEntry) {
        if (devEntry.active_domain || devEntry.active_app_key || devEntry.active_app) {
          pushApp(devEntry.active_app_key, devEntry.active_domain, devEntry.active_app, '');
        }
        (Array.isArray(devEntry.top_apps) ? devEntry.top_apps : []).forEach((a) => {
          if (!a) return;
          if (typeof a === 'string') pushApp(a, a.includes('.') ? a : '', a, '');
          else pushApp(a.app_key, a.domain, a.app_name || a.name, a.country_code || '');
        });
        (Array.isArray(devEntry.top_domains) ? devEntry.top_domains : []).forEach((dm) => {
          if (!dm) return;
          if (typeof dm === 'string') pushApp('', dm, '', '');
          else pushApp(dm.app_key, dm.domain || dm.name, dm.app_name || '', '');
        });
      }
      return out;
    }

function updateTopoRouterLedOrb() {
      const orb = document.getElementById('topoRootHwLedOrb');
      if (!orb) return;
      const glow = document.getElementById('topoRootHwLedGlow');
      const titleEl = document.getElementById('topoRootHwLedTitle');
      const rawLeds = Array.isArray(window._lastHwLeds) && window._lastHwLeds.length
        ? window._lastHwLeds
        : (Array.isArray(window._lastHwSnap?.leds) ? window._lastHwSnap.leds : null);
      if (!rawLeds || !rawLeds.length) return;
      const st = computeRgbLedState(rawLeds);
      orb.setAttribute('fill', st.col);
      if (glow) glow.setAttribute('fill', st.glow);
      if (titleEl) titleEl.textContent = st.anyBlink ? `Router LED: ${st.label} · Pulse` : `Router LED: ${st.label}`;
      const existingAnim = orb.querySelector('animate');
      const shouldPulse = !!st.anyBlink && !_isTopoMotionDisabled();
      if (shouldPulse && !existingAnim) {
        S.mk('animate', { attributeName: 'opacity', values: '1;0.24;1', dur: '1.1s', repeatCount: 'indefinite' }, orb);
        if (glow && !glow.querySelector('animate')) {
          S.mk('animate', { attributeName: 'opacity', values: '0.42;0.08;0.42', dur: '1.1s', repeatCount: 'indefinite' }, glow);
        }
      } else if (!shouldPulse) {
        if (existingAnim) existingAnim.remove();
        const gAnim = glow?.querySelector('animate');
        if (gAnim) gAnim.remove();
        orb.setAttribute('opacity', '1');
        if (glow) glow.setAttribute('opacity', '0.3');
      }
    }

function loadTopoHwLedSnapshot(force = false) {
      if (typeof document === 'undefined' || document.hidden) return;
      if (!localStorage.getItem('maxnet_token')) return;
      if (document.body?.classList.contains('lite-mode')) return;
      try { if (localStorage.getItem('maxnet_lite_mode') === '1') return; } catch (e) {}
      const tabOv = document.getElementById('tabOverview');
      const isOvVisible = tabOv && tabOv.style.display !== 'none';
      const topoAcc = document.getElementById('acc-topo-layers');
      const isTopoAccOpen = topoAcc && (topoAcc.classList.contains('page-active') || topoAcc.classList.contains('active'));
      if (!isOvVisible && !isTopoAccOpen) return;
      const now = Date.now();
      if (window._topoHwLedFetching) return;
      if (!force && window._lastHwLedsNextAt && now < window._lastHwLedsNextAt) return;
      if (!force && window._lastHwLedsTs && (now - window._lastHwLedsTs < 8000)) return;
      window._topoHwLedFetching = true;
      apiFetch('/api/hardware-info?range=live')
        .then(r => r.ok ? r.json() : null)
        .then(hw => {
          if (!hw || hw.status !== 'ok') throw new Error('bad');
          window._lastHwLeds = Array.isArray(hw.leds) ? hw.leds : [];
          window._lastHwLedsTs = Date.now();
          window._lastHwLedsErrCount = 0;
          window._lastHwLedsNextAt = window._lastHwLedsTs + 8000;
          updateTopoRouterLedOrb();
        })
        .catch(() => {
          const errs = Math.min(4, (window._lastHwLedsErrCount || 0) + 1);
          window._lastHwLedsErrCount = errs;
          window._lastHwLedsNextAt = Date.now() + Math.min(60000, 8000 * Math.pow(2, errs - 1));
        })
        .finally(() => {
          window._topoHwLedFetching = false;
        });
    }

function setupTopoHwLedPolling() {
      if (window._topoHwLedTimer) return;
      window._topoHwLedTimer = setInterval(() => {
        loadTopoHwLedSnapshot(false);
      }, 8000);
    }

export function _topoGeoSig(s) {
      const rg = s && s.router_geo;
      const o = rg ? `${rg.country_code || ''}:${rg.city || ''}` : '';
      const arr = Array.isArray(s && s.countries) ? s.countries : [];
      const cs = arr.slice(0, 14).map(c => `${c.country_code || ''}:${Math.round(Number(c.share_pct) || 0)}:${c.flows || 0}`).join(',');
      const lc = (Array.isArray(s && s.live_conns) ? s.live_conns : []).slice(0, 10).map(x => `${x.client_ip || ''}>${x.country_code || ''}:${x.app_key || x.domain || ''}`).join(',');
      const ta = (Array.isArray(s && s.top_apps) ? s.top_apps : []).slice(0, 7).map(x => `${x.app_key || ''}:${x.queries || 0}`).join(',');
      const bl = (s && s.dns && s.dns.blocked_today) || 0;
      const cn = (s && s.health && s.health.conns) || 0;
      const pg = (Array.isArray(s && s.pings) ? s.pings : []).slice(0, 6).map(p => `${p.target || p.host || ''}:${p.ok ? 1 : 0}:${Math.round(Number(p.rtt_ms) || 0)}`).join(',');
      return `${o}|${cs}|${lc}|${ta}|${bl}|${Math.round(cn / 10)}|${pg}`;
    }

export function loadTopoGeoTrafficSnapshot(force = false) {
      const tabOv = document.getElementById('tabOverview');
      if (document.hidden || !tabOv || tabOv.style.display === 'none' || document.body.classList.contains('settings-side-open')) return;
      const now = Date.now();
      if (window._topoGeoFetching) return;
      if (!force && window._topoGeoSnap.ts && (now - window._topoGeoSnap.ts < 10000)) return;
      window._topoGeoFetching = true;
      apiFetch('/api/observatory?start=1&range=live')
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (!data || data.status !== 'ok') return;
          const prev = _topoGeoSig(window._topoGeoSnap);
          const hist = Array.isArray(data.history) ? data.history.slice(-24) : [];
          const nextSnap = {
            ts: Date.now(),
            router_geo: data.router_geo || null,
            countries: Array.isArray(data.countries) ? data.countries : [],
            live_conns: Array.isArray(data.live_conns) ? data.live_conns : [],
            top_devices: Array.isArray(data.top_devices) ? data.top_devices : [],
            top_apps: Array.isArray(data.top_apps) ? data.top_apps : [],
            domain_rank: Array.isArray(data.domain_rank) ? data.domain_rank : [],
            history: hist,
            health: data.health || null,
            adblock: data.adblock || null,
            dns: data.dns || null,
            pings: Array.isArray(data.pings) ? data.pings : []
          };
          window._topoGeoSnap = nextSnap;
          const _livePing = (nextSnap.pings || []).find(p => p && (p.key === 'cf' || p.key === 'gg') && p.online && Number(p.rtt_ms) >= 0)
            || (nextSnap.pings || []).find(p => p && p.online && Number(p.rtt_ms) >= 0);
          if (_livePing) window._topoRealtimePingMs = Math.round(Number(_livePing.rtt_ms));
          const next = _topoGeoSig(nextSnap);
          const ov = document.getElementById('tabOverview');
          if (prev !== next && ov && ov.style.display !== 'none' && typeof buildUsbBwSvg === 'function') {
            buildUsbBwSvg();
          }
        })
        .catch(() => {})
        .finally(() => {
          window._topoGeoFetching = false;
        });
    }

export function buildUsbBwSvg() {
      const svg = document.getElementById("usbBwSvg");
      if (!svg) return;
      if (typeof getDashboardMode === 'function' && getDashboardMode() === 'custom') return;
      if (!window._lastDataCache && !window._topoTree) {
        if (typeof setTopoLoadingState === 'function') setTopoLoadingState(true);
        return;
      }
      svg.innerHTML = "";
      svg.setAttribute("preserveAspectRatio", "xMidYMid meet");

      const box = svg.parentElement;
      const boxW = (box ? box.clientWidth : 0);
      const boxH = (box ? box.clientHeight : 0) || window.innerHeight || 0;
      const screenW = (boxW > 100) ? boxW : window.innerWidth;
      const isPhone = screenW < 480;
      const isPortraitMobile = screenW < 640 && boxH >= screenW * 1.05;
      const isTablet = screenW >= 480 && screenW <= 900;
      const isDesktop = screenW > 900;
      window._topoLastLayoutKey = `${isPortraitMobile ? 'P' : 'L'}:${Math.round(screenW / 40)}`;
      if (!window._topoResizeWatchInstalled) {
        window._topoResizeWatchInstalled = true;
        let _topoResizeTimer = null;
        const _onTopoViewportChange = () => {
          clearTimeout(_topoResizeTimer);
          _topoResizeTimer = setTimeout(() => {
            const ov = document.getElementById('tabOverview');
            const b = document.getElementById('topoBwBox');
            if (!ov || ov.style.display === 'none' || !b) return;
            const w = b.clientWidth || window.innerWidth || 0;
            const h = b.clientHeight || window.innerHeight || 0;
            const p = w < 640 && h >= w * 1.05;
            const nextKey = `${p ? 'P' : 'L'}:${Math.round(w / 40)}`;
            if (nextKey !== window._topoLastLayoutKey && typeof buildUsbBwSvg === 'function') {
              buildUsbBwSvg();
            }
          }, 140);
        };
        window.addEventListener('resize', _onTopoViewportChange, { passive: true });
        window.addEventListener('orientationchange', _onTopoViewportChange, { passive: true });
        if (typeof ResizeObserver !== 'undefined' && box) {
          try {
            window._topoBoxResizeObs = new ResizeObserver(_onTopoViewportChange);
            window._topoBoxResizeObs.observe(box);
          } catch (e) {}
        }
      }
      S.bwMode = isPhone ? "m" : "w";
      const isLight = document.documentElement.getAttribute("data-theme") === "light";

      const prefs = getTopologyPrefs();
      window._topoPrefs = prefs;
      const _qCaps = _getTopoQualityCaps(prefs);
      const boxEl = document.getElementById('topoBwBox');
      if (boxEl) boxEl.setAttribute('data-grid', prefs.gridStyle || 'dots');
      const spdMap = { fast: '1.05s', normal: '1.85s', slow: '3.0s' };
      const _qScale = { eco: 1.35, balanced: 1.0, high: 0.85, ultra: 0.72 }[prefs.quality] || 1.0;
      const animDurVar = `${(parseFloat(spdMap[prefs.animSpeed] || '1.85s') * _qScale).toFixed(2)}s`;
      svg.setAttribute('data-anim-mode', prefs.animMode || 'flowing');
      svg.setAttribute('data-quality', prefs.quality || 'balanced');
      svg.setAttribute('data-line-style', prefs.lineStyle || 'orthogonal');
      svg.setAttribute('data-show-speeds', prefs.showSpeeds ? '1' : '0');
      svg.setAttribute('data-show-latency', prefs.showLatency ? '1' : '0');
      svg.setAttribute('data-info-density', prefs.infoDensity || 'full');
      svg.style.setProperty('--topo-anim-dur', animDurVar);
      loadTopoServicesSnapshot(false);
      loadTopoGeoTrafficSnapshot(false);
      setupTopoHwLedPolling();
      loadTopoHwLedSnapshot(false);
      const isCompact = prefs.infoDensity === 'compact';
      const themeColors = getTopologyThemeColors(isLight, prefs.theme);
      const _docEl = document.documentElement;
      const _computedAccent = (_docEl && typeof getComputedStyle === 'function')
        ? getComputedStyle(_docEl).getPropertyValue('--mn-accent').trim()
        : '';
      const _activeAccent = _computedAccent || themeColors.accent || (isLight ? '#ea580c' : '#f97316');

      // Explicit Glassmorphism Theme Palette (Linear / Vercel / UniFi aesthetic — zero SVG <filter> blurs for silky 60fps zoom/pan!)
      const topoTheme = {
        cardBg: "url(#topoGlassCardBg)",
        cardBgSolid: isLight ? "rgba(255, 255, 255, 0.96)" : "rgba(17, 22, 32, 0.92)",
        cardBgAlt: isLight ? "rgba(15, 23, 42, 0.055)" : "rgba(255, 255, 255, 0.045)",
        heroBg: "url(#topoGlassHeroBg)",
        cardBorder: isLight ? "rgba(15, 23, 42, 0.20)" : "rgba(255, 255, 255, 0.11)",
        cardBorderIdle: isLight ? "rgba(15, 23, 42, 0.13)" : "rgba(255, 255, 255, 0.06)",
        heroBorder: "url(#topoHeroBorderGrad)",
        shadowSoft: isLight ? "rgba(15, 23, 42, 0.095)" : "rgba(0, 0, 0, 0.34)",
        shadowDeep: isLight ? "rgba(15, 23, 42, 0.065)" : "rgba(0, 0, 0, 0.20)",
        specular: isLight ? "rgba(255, 255, 255, 0.96)" : "rgba(255, 255, 255, 0.14)",
        accent: _activeAccent,
        accentSoft: _topoHexToRgba(_activeAccent, isLight ? 0.12 : 0.14),
        accentFillStrong: _topoHexToRgba(_activeAccent, isLight ? 0.20 : 0.24),
        borderActive: isLight ? "#047857" : "#10b981",
        edgeEmerald: isLight ? "#047857" : "#10b981",
        edgeAmber: isLight ? "#b45309" : "#f59e0b",
        edgeCyan: isLight ? "#0369a1" : "#38bdf8",
        edgeViolet: isLight ? "#6d28d9" : "#a78bfa",
        edgeSlate: isLight ? "#64748b" : "#475569",
        iconMono: isLight ? "#1e293b" : "#cbd5e1",
        iconTileBg: isLight ? "rgba(15, 23, 42, 0.06)" : "rgba(255, 255, 255, 0.05)",
        iconTileBorder: isLight ? "rgba(15, 23, 42, 0.13)" : "rgba(255, 255, 255, 0.08)",
        slotBg: isLight ? "rgba(15, 23, 42, 0.055)" : "rgba(2, 6, 18, 0.46)",
        slotBorder: isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.08)",
        borderLan: isLight ? "#047857" : "#10b981",
        borderSwitch: isLight ? "#475569" : "#94a3b8",
        borderAp: isLight ? "#0369a1" : "#38bdf8",
        borderDev: isLight ? "#047857" : "#10b981",
        borderWifi: isLight ? "#0369a1" : "#38bdf8",
        textMain: isLight ? "#0f172a" : "#f1f5f9",
        textDim: isLight ? "#334155" : "#94a3b8",
        textMuted: isLight ? "#475569" : "#64748b",
        conduitIdle: isLight ? "rgba(15, 23, 42, 0.22)" : "rgba(255, 255, 255, 0.12)",
        cardShadow: "none"
      };

      if (!window._topoTree) {
        const currentLanIp = (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || (window.location && window.location.hostname) || '10.0.0.1';
        const currentMac = (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_mac) || '--';
        window._topoTree = normalizeTopologyTree(window._topologyLayers, currentLanIp, currentMac);
      }
      const tree = window._topoTree;

      // Dynamically sync real live clients to automated topology tree
      if (window._lastDataCache && typeof syncRealClientsToTopology === 'function') {
        syncRealClientsToTopology(tree, window._lastDataCache);
      }

      // Compute Tree Subtree Bounds (Phase 1)
      computeLayeredSubtreeBounds(tree, screenW);

      const d = window._lastDataCache || {};
      const activeUplink = d.network?.uplink || d.topology_layers?.tree?.active_uplink || {};
      const uplinkMode = String(activeUplink.mode || '').toLowerCase();
      const uplinkConnected = activeUplink.connected === true || activeUplink.connected === 1 || activeUplink.connected === 'true';
      const wanPort = (d.ports || []).find(p => p.id === "wan" || p.id === "wan0" || p.name === "WAN") || (d.network?.ports || []).find(p => p.id === 'wan');
      const isWanUp = uplinkConnected && !['usb_tether', 'repeater', 'disconnected'].includes(uplinkMode);
      // Check if any connected USB device is genuinely a WAN/modem device (Strictly exclude mass storage / pendrives)
      const isUsbNetworkDevice = (uDev) => {
        if (!uDev) return false;
        if (uDev.device_type === "storage" || uDev.device_type === "ssd" || uDev.device_type === "pendrive" || uDev.has_storage) return false;
        return !!(uDev.is_wan || uDev.has_tethering || (uDev.net_interface && uDev.net_interface.startsWith('usb')) || (d.mobile && d.mobile.connected));
      };
      const isUsbWanConn = (Array.isArray(d.usb_devices) && d.usb_devices.some(isUsbNetworkDevice)) || !!(d.mobile && d.mobile.connected && !d.usb_devices?.some(u => (u.device_type === "storage" || u.has_storage) && !u.has_tethering));

      const isMeshBridgeWan = uplinkMode === 'mesh_bridge' || d.operation_mode === 'mesh_node' || d.mesh?.mode === 'mesh_node';
      const isApBridgeWan = isMeshBridgeWan || uplinkMode === 'ap_bridge' || d.operation_mode === 'ap' || d.mesh?.mode === 'ap';
      const isUsbActiveWan = !isApBridgeWan && (uplinkConnected ? uplinkMode === 'usb_tether' : isUsbWanConn);
      const isRepeaterActiveWan = !isApBridgeWan && (uplinkConnected ? uplinkMode === 'repeater' : !!(d.repeater?.connected || d.topology_layers?.tree?.repeater_uplink?.connected || window._repeaterConnected));
      const isEthActiveWan = !isApBridgeWan && isWanUp;
      const hasAnyWan = isApBridgeWan || isUsbActiveWan || isEthActiveWan || isRepeaterActiveWan;

      const _geoDbSnap = (window._topoGeoSnap && ((window._topoGeoSnap.top_devices || []).length || window._topoGeoSnap.router_geo))
        ? window._topoGeoSnap
        : (window._settingsObsSnap || {});
      const _geoSnapEarly = (window._topoGeoSnap && ((window._topoGeoSnap.pings || []).length || window._topoGeoSnap.router_geo || (window._topoGeoSnap.countries || []).length))
        ? window._topoGeoSnap
        : (window._settingsObsSnap || {});
      const _pingsEarly = Array.isArray(_geoSnapEarly.pings) ? _geoSnapEarly.pings : [];
      const _inetPingsEarly = _pingsEarly.filter(p => p && (p.key === 'cf' || p.key === 'gg'));
      const _cfPingEarly = _inetPingsEarly.find(p => p.online && Number(p.rtt_ms) >= 0) || _pingsEarly.find(p => p && p.online && Number(p.rtt_ms) >= 0) || null;
      const _gwPingEntryEarly = _pingsEarly.find(p => p && p.key === 'gw');
      const _pingProbeDone = _inetPingsEarly.some(p => p.online || Number(p.rtt_ms) >= 0) || !!(_gwPingEntryEarly && _gwPingEntryEarly.host && (_gwPingEntryEarly.online || Number(_gwPingEntryEarly.rtt_ms) >= 0));
      const _gwPingMs = _cfPingEarly
        ? Math.round(Number(_cfPingEarly.rtt_ms))
        : (Number(window._topoRealtimePingMs || d.router?.wan_ping_ms || d.internet?.rtt_ms || d.ping?.rtt_ms || activeUplink.rtt_ms) > 0
          ? Math.round(Number(window._topoRealtimePingMs || d.router?.wan_ping_ms || d.internet?.rtt_ms || d.ping?.rtt_ms || activeUplink.rtt_ms))
          : null);
      const _gwInternetOk = !!(
        hasAnyWan &&
        d.router?.wan_online !== false &&
        d.internet?.connected !== false &&
        d.internet?.online !== false &&
        activeUplink.has_internet !== false &&
        !(_pingProbeDone && !_cfPingEarly)
      );
      const _gwStatusCol = _gwInternetOk ? topoTheme.edgeEmerald : (isLight ? '#e11d48' : '#fb7185');
      const _hasLatencyPill = !!(prefs.showLatency && _cfPingEarly);
      const _secHConst = 27;
      let _wanCursor = 0;
      let _latencyYOff = 0;
      let _fwYOff = 0;
      let _abYOff = 0;
      if (_hasLatencyPill) {
        _latencyYOff = 6;
        _wanCursor = _latencyYOff + 13;
      }
      if (prefs.showFirewall) {
        _fwYOff = _wanCursor + (_wanCursor ? 8 : 12);
        _wanCursor = _fwYOff + _secHConst;
      }
      if (prefs.showAdblock) {
        _abYOff = _wanCursor + (_wanCursor ? 10 : 12);
        _wanCursor = _abYOff + _secHConst;
      }
      const _portraitSvcMargin = (isPortraitMobile && prefs.showServices) ? 48 : 0;
      const _usbTurnMargin = isUsbActiveWan ? 28 : (_wanCursor > 0 ? 18 : (isPortraitMobile ? 64 : 44));
      const _wanLayoutMetrics = {
        hasLatencyPill: _hasLatencyPill,
        latencyYOff: _latencyYOff,
        fwYOff: _fwYOff,
        abYOff: _abYOff,
        lastGateBottomOff: _wanCursor
      };
      const wanCardH = isUsbActiveWan ? 74 : 44;
      const wanGap = Math.max(isPortraitMobile ? 64 : 44, _wanCursor + _usbTurnMargin + _portraitSvcMargin);
      const inetCardW = isPortraitMobile ? 416 : (isPhone ? 416 : 484);
      const inetCardH = isPortraitMobile ? 178 : (isPhone ? 178 : 204);
      const inetGap = prefs.showMap ? (isPortraitMobile ? 32 : (isPhone ? 24 : 28)) : 0;
      const _nodeUpPts = new Map();
      const _clientFlowRoutes = [];
      const _ptsToRoundedD = (pts, radius = 9) => {
        if (!Array.isArray(pts) || pts.length < 2) return '';
        const clean = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const prev = clean[clean.length - 1];
          if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) > 0.8) clean.push(pts[i]);
        }
        if (clean.length < 2) return '';
        let dStr = `M ${clean[0][0].toFixed(1)} ${clean[0][1].toFixed(1)}`;
        for (let i = 1; i < clean.length - 1; i++) {
          const p0 = clean[i - 1], p1 = clean[i], p2 = clean[i + 1];
          const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
          const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
          const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
          if (l1 < 2 || l2 < 2) {
            dStr += ` L ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`;
            continue;
          }
          const rr = Math.min(radius, l1 * 0.45, l2 * 0.45);
          const ax = p1[0] + (v1x / l1) * rr, ay = p1[1] + (v1y / l1) * rr;
          const bx = p1[0] + (v2x / l2) * rr, by = p1[1] + (v2y / l2) * rr;
          dStr += ` L ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${p1[0].toFixed(1)} ${p1[1].toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`;
        }
        const last = clean[clean.length - 1];
        dStr += ` L ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
        return dStr;
      };
      // Helper: draw realistic wireless signal waves flowing along a smooth RF curve (no solid wired line!)
      const _drawWifiWaveArcsAt = (px, py, angleDeg, color, scale, isFlow, parentG) => {
        const gW = S.mk("g", {
          class: "topo-wifi-wave-group",
          transform: `translate(${px.toFixed(1)},${py.toFixed(1)}) rotate(${angleDeg.toFixed(1)}) scale(${scale})`,
          style: "pointer-events:none;"
        }, parentG);
        const c1 = isFlow ? 'topo-wifi-wave-1' : '';
        const c2 = isFlow ? 'topo-wifi-wave-2' : '';
        const c3 = isFlow ? 'topo-wifi-wave-3' : '';
        S.mk("path", { class: c1, d: "M -3.5 -3.5 Q 2.2 0 -3.5 3.5", fill: "none", stroke: color, "stroke-width": 1.35, "stroke-linecap": "round" }, gW);
        S.mk("path", { class: c2, d: "M -0.8 -6.6 Q 7.2 0 -0.8 6.6", fill: "none", stroke: color, "stroke-width": 1.15, "stroke-linecap": "round" }, gW);
        S.mk("path", { class: c3, d: "M 2.0 -9.6 Q 12.2 0 2.0 9.6", fill: "none", stroke: color, "stroke-width": 0.95, "stroke-linecap": "round" }, gW);
      };
      const _drawWifiCurveLink = (x1, y1, x2, y2, color, bandLabel, isFlow, parentG, labelParentG) => {
        const midX = (x1 + x2) / 2;
        const c1x = x1 + (x2 - x1) * 0.14;
        const c1y = y1 + (y2 - y1) * 0.62;
        const c2x = x2 - (x2 - x1) * 0.14;
        const c2y = y2 - (y2 - y1) * 0.45;
        const rfD = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
        // Soft ethereal RF glow trail + fine air-link dots (no wave crests or band label pills)
        S.mk("path", { d: rfD, fill: "none", stroke: color, "stroke-width": 4.2, style: `opacity:${isLight ? '0.07' : '0.09'};` }, parentG);
        S.mk("path", { d: rfD, fill: "none", stroke: color, "stroke-width": 1.1, style: `stroke-dasharray:1.6 5.4; opacity:${isLight ? '0.45' : '0.52'};` }, parentG);
        if (isFlow) {
          S.mk("path", { class: "topo-wifi-rf-stream", d: rfD, fill: "none", stroke: color, "stroke-width": 1.65, style: `opacity:${isLight ? '0.68' : '0.88'};` }, parentG);
        }
        return rfD;
      };
      const inetTopOffset = (prefs.showWan && prefs.showMap && hasAnyWan) ? (inetCardH + inetGap) : 0;
      const _rawAppsPre = Array.isArray(_geoSnapEarly.top_apps) && _geoSnapEarly.top_apps.length
        ? _geoSnapEarly.top_apps
        : (Array.isArray(_geoSnapEarly.domain_rank) ? _geoSnapEarly.domain_rank : []);
      const _portraitTopSitesH = (isPortraitMobile && prefs.showWan && prefs.showMap && hasAnyWan && _rawAppsPre.some(a => a && (a.app_name || a.domain))) ? 38 : 0;
      const _topoDevDbByIp = new Map();
      const _topoDevDbByMac = new Map();
      (Array.isArray(_geoDbSnap.top_devices) ? _geoDbSnap.top_devices : []).forEach((td) => {
        if (td.ip) _topoDevDbByIp.set(String(td.ip).trim(), td);
        if (td.mac) _topoDevDbByMac.set(String(td.mac).toLowerCase().trim(), td);
      });
      const _lookupTopoDevDb = (dev) => {
        if (!dev) return null;
        const ip = String(dev.ip || '').split(/[\s,]+/)[0].replace(/\/\d+$/, '').trim();
        const mac = String(dev.mac || '').toLowerCase().trim();
        return (mac && _topoDevDbByMac.get(mac)) || (ip && _topoDevDbByIp.get(ip)) || null;
      };
      const treeBounds = tree._layout || { subtreeW: 600, subtreeH: 500 };
      const rootY = (prefs.showWan && hasAnyWan) ? (wanCardH + wanGap + inetTopOffset + _portraitTopSitesH + (isPhone ? 24 : 32)) : (isPhone ? 50 : 60);
      const initialW = isPhone ? Math.max(390, treeBounds.subtreeW + 60) : Math.max(boxW || 640, treeBounds.subtreeW + 80);
      const rtrCenterX = initialW / 2;

      // Assign Coordinates (Phase 2), then dynamically grow layerGapY if any parent needs more tracks
      assignLayeredPositions(tree, rtrCenterX, rootY, 0, screenW);
      if (_ensureDynamicLayerGaps(tree, screenW, isUsbActiveWan)) {
        assignLayeredPositions(tree, rtrCenterX, rootY, 0, screenW);
      }

      const defs = S.mk("defs", {}, svg);
      // Lightweight layered glass gradients (zero continuous SVG <filter> blurs -> smooth 60fps zoom/pan)
      const _mkLinGrad = (id, x1, y1, x2, y2, stops) => {
        const lg = S.mk("linearGradient", { id, x1, y1, x2, y2 }, defs);
        stops.forEach(([off, col, op]) => {
          const st = { offset: off, "stop-color": col };
          if (op != null) st["stop-opacity"] = String(op);
          S.mk("stop", st, lg);
        });
      };
      _mkLinGrad("topoGlassCardBg", "0%", "0%", "0%", "100%", isLight
        ? [["0%", "#ffffff", "0.97"], ["100%", "#f1f5f9", "0.92"]]
        : [["0%", "#161b26", "0.88"], ["100%", "#0f131b", "0.82"]]);
      _mkLinGrad("topoGlassHeroBg", "0%", "0%", "0%", "100%", _gwInternetOk
        ? (isLight
          ? [["0%", "#ffffff", "0.99"], ["100%", "#eef2f6", "0.95"]]
          : [["0%", "#1a2232", "0.92"], ["100%", "#101520", "0.88"]])
        : (isLight
          ? [["0%", "#fff5f5", "0.99"], ["100%", "#ffe4e6", "0.95"]]
          : [["0%", "#2a141c", "0.92"], ["100%", "#140c11", "0.88"]]));
      _mkLinGrad("topoHeroBorderGrad", "0%", "0%", "100%", "100%", _gwInternetOk
        ? (isLight
          ? [["0%", "#047857", "0.68"], ["50%", "#0369a1", "0.42"], ["100%", "#475569", "0.32"]]
          : [["0%", "#34d399", "0.55"], ["50%", "#38bdf8", "0.30"], ["100%", "#ffffff", "0.14"]])
        : (isLight
          ? [["0%", "#e11d48", "0.78"], ["50%", "#f43f5e", "0.52"], ["100%", "#9f1239", "0.38"]]
          : [["0%", "#fb7185", "0.72"], ["50%", "#f43f5e", "0.48"], ["100%", "#fda4af", "0.22"]]));
      _mkLinGrad("topoGwSparkGrad", "0%", "0%", "0%", "100%", _gwInternetOk
        ? (isLight
          ? [["0%", "#047857", "0.24"], ["100%", "#047857", "0.0"]]
          : [["0%", "#10b981", "0.32"], ["100%", "#10b981", "0.0"]])
        : (isLight
          ? [["0%", "#e11d48", "0.22"], ["100%", "#e11d48", "0.0"]]
          : [["0%", "#f43f5e", "0.28"], ["100%", "#f43f5e", "0.0"]]));
      const _gwAmb = S.mk("radialGradient", { id: "topoGwAmbientGlow", cx: "50%", cy: "50%", r: "50%" }, defs);
      if (_gwInternetOk) {
        S.mk("stop", { offset: "0%", "stop-color": "#10b981", "stop-opacity": isLight ? "0.075" : "0.16" }, _gwAmb);
        S.mk("stop", { offset: "48%", "stop-color": isLight ? "#0284c7" : "#38bdf8", "stop-opacity": isLight ? "0.03" : "0.07" }, _gwAmb);
      } else {
        S.mk("stop", { offset: "0%", "stop-color": "#f43f5e", "stop-opacity": isLight ? "0.12" : "0.24" }, _gwAmb);
        S.mk("stop", { offset: "48%", "stop-color": "#e11d48", "stop-opacity": isLight ? "0.045" : "0.10" }, _gwAmb);
      }
      S.mk("stop", { offset: "100%", "stop-color": isLight ? "#f8fafc" : "#0b0d12", "stop-opacity": "0" }, _gwAmb);

      const _escTopoHtml = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const _semanticPctColor = (val) => {
        const n = Number(val);
        if (n >= 85) return isLight ? '#e11d48' : '#fb7185';
        if (n >= 60) return isLight ? '#d97706' : '#fbbf24';
        return isLight ? '#059669' : '#34d399';
      };
      const _semanticTempColor = (val) => {
        const n = Number(val);
        if (n >= 70) return isLight ? '#e11d48' : '#fb7185';
        if (n >= 55) return isLight ? '#d97706' : '#fbbf24';
        return isLight ? '#059669' : '#34d399';
      };
      const _drawGlassCardShell = (parent, x, y, w, h, rx, opts = {}) => {
        S.mk("rect", {
          x: x, y: y + 4, width: w, height: h, rx, ry: rx,
          fill: topoTheme.shadowDeep, "pointer-events": "none"
        }, parent);
        S.mk("rect", {
          x: x, y: y + 1.5, width: w, height: h, rx, ry: rx,
          fill: topoTheme.shadowSoft, "pointer-events": "none"
        }, parent);
        const body = S.mk("rect", {
          class: "topo-card-body",
          x, y, width: w, height: h, rx, ry: rx,
          fill: opts.fill || topoTheme.cardBg,
          stroke: opts.stroke || topoTheme.cardBorder,
          "stroke-width": opts.strokeWidth != null ? opts.strokeWidth : 1.0,
          style: opts.opacity != null ? `opacity:${opts.opacity};` : ""
        }, parent);
        if (opts.specular !== false) {
          const inset = Math.min(rx, 12);
          S.mk("line", {
            x1: x + inset, y1: y + 0.85, x2: x + w - inset, y2: y + 0.85,
            stroke: topoTheme.specular, "stroke-width": 0.8, "pointer-events": "none",
            style: `opacity:${isLight ? '0.9' : '0.68'};`
          }, parent);
        }
        return body;
      };

      // Focus Mode Adjacency Graph (built once per render for zero-lag hover dimming)
      const _focusAdjUp = new Map();
      const _focusAdjDown = new Map();
      const _registerFocusEdge = (fromId, toId) => {
        if (!fromId || !toId) return;
        _focusAdjUp.set(toId, fromId);
        if (!_focusAdjDown.has(fromId)) _focusAdjDown.set(fromId, new Set());
        _focusAdjDown.get(fromId).add(toId);
      };
      const _clearTopoFocus = () => {
        svg.classList.remove('is-focus-mode');
        svg.querySelectorAll('.topo-focus-active, .topo-focus-dim').forEach(el => {
          el.classList.remove('topo-focus-active', 'topo-focus-dim');
        });
      };
      const _applyTopoFocus = ({ nodeId = null, edgeFrom = null, edgeTo = null, portOnlyTarget = null } = {}) => {
        if (S._isTopoDragging) return;
        const activeNodes = new Set();
        const activeEdges = new Set();
        const walkUp = (id) => {
          let cur = id;
          let guard = 0;
          while (cur && guard++ < 24) {
            activeNodes.add(cur);
            const p = _focusAdjUp.get(cur);
            if (p) {
              activeEdges.add(`${p}=>${cur}`);
              activeNodes.add(p);
            }
            cur = p;
          }
        };
        const walkDown = (id) => {
          const stack = [id];
          const seen = new Set();
          while (stack.length) {
            const cur = stack.pop();
            if (!cur || seen.has(cur)) continue;
            seen.add(cur);
            activeNodes.add(cur);
            const kids = _focusAdjDown.get(cur);
            if (kids) {
              kids.forEach(k => {
                activeEdges.add(`${cur}=>${k}`);
                activeNodes.add(k);
                stack.push(k);
              });
            }
          }
        };
        if (portOnlyTarget) {
          activeNodes.add(nodeId);
          activeEdges.add(`${nodeId}=>${portOnlyTarget}`);
          walkDown(portOnlyTarget);
          walkUp(nodeId);
        } else if (edgeFrom && edgeTo) {
          activeNodes.add(edgeFrom);
          activeNodes.add(edgeTo);
          activeEdges.add(`${edgeFrom}=>${edgeTo}`);
          walkUp(edgeFrom);
          walkDown(edgeTo);
        } else if (nodeId) {
          walkUp(nodeId);
          walkDown(nodeId);
        } else {
          _clearTopoFocus();
          return;
        }
        svg.classList.add('is-focus-mode');
        svg.querySelectorAll('[data-node-id]').forEach(el => {
          const id = el.getAttribute('data-node-id');
          if (activeNodes.has(id)) {
            el.classList.add('topo-focus-active');
            el.classList.remove('topo-focus-dim');
          } else {
            el.classList.add('topo-focus-dim');
            el.classList.remove('topo-focus-active');
          }
        });
        svg.querySelectorAll('[data-edge-from][data-edge-to]').forEach(el => {
          const key = `${el.getAttribute('data-edge-from')}=>${el.getAttribute('data-edge-to')}`;
          if (activeEdges.has(key)) {
            el.classList.add('topo-focus-active');
            el.classList.remove('topo-focus-dim');
          } else {
            el.classList.add('topo-focus-dim');
            el.classList.remove('topo-focus-active');
          }
        });
      };
      const _bindFocusNode = (el, nodeId) => {
        if (!el || !nodeId) return;
        el.addEventListener('mouseenter', () => _applyTopoFocus({ nodeId }));
        el.addEventListener('mouseleave', () => _clearTopoFocus());
      };
      const _addEdgeHit = (dPath, fromId, toId) => {
        if (!dPath) return;
        const hit = S.mk("path", {
          class: "topo-edge-hit",
          d: dPath,
          stroke: "transparent",
          "stroke-width": 12,
          fill: "none"
        }, edgeBaseLayer);
        hit.addEventListener('mouseenter', () => _applyTopoFocus({ edgeFrom: fromId, edgeTo: toId }));
        hit.addEventListener('mouseleave', () => _clearTopoFocus());
      };
      let _portTipActive = false;
      const _showPortTooltip = (e, meta) => {
        if (S._activeTooltipNode) return;
        const tt = document.getElementById('topoHoverTooltip');
        if (!tt) return;
        _portTipActive = true;
        const rows = [];
        rows.push(`<span class="topo-pt-lbl">Status</span><span class="topo-pt-val" style="color:${_escTopoHtml(meta.ledCol)}">${_escTopoHtml(meta.status)}</span>`);
        if (meta.speed) rows.push(`<span class="topo-pt-lbl">Link Speed</span><span class="topo-pt-val">${_escTopoHtml(meta.speed)}</span>`);
        if (meta.targetName) rows.push(`<span class="topo-pt-lbl">Connected</span><span class="topo-pt-val">${_escTopoHtml(meta.targetName)}</span>`);
        if (meta.ip) rows.push(`<span class="topo-pt-lbl">IP</span><span class="topo-pt-val">${_escTopoHtml(meta.ip)}</span>`);
        if (meta.mac) rows.push(`<span class="topo-pt-lbl">MAC</span><span class="topo-pt-val">${_escTopoHtml(meta.mac)}</span>`);
        tt.className = 'topo-tooltip is-port-tooltip';
        tt.innerHTML = `<div class="topo-pt-head"><span class="topo-pt-title"><span class="topo-pt-dot" style="background:${_escTopoHtml(meta.ledCol)};box-shadow:0 0 8px ${_escTopoHtml(meta.ledCol)};"></span>${_escTopoHtml(meta.label)}</span><span class="topo-pt-badge" style="color:${_escTopoHtml(meta.ledCol)};background:${_topoHexToRgba(meta.ledCol, isLight ? 0.12 : 0.18)};">${_escTopoHtml(meta.badge || (meta.active ? 'UP' : 'IDLE'))}</span></div><div class="topo-pt-grid">${rows.join('')}</div>`;
        const anchor = e && e.currentTarget ? e.currentTarget.getBoundingClientRect() : null;
        const tw = 236;
        tt.style.width = `${tw}px`;
        tt.style.transform = '';
        tt.style.visibility = 'hidden';
        tt.style.display = 'block';
        const th = tt.offsetHeight || 136;
        let left = anchor ? (anchor.left + anchor.width / 2 - tw / 2) : ((e?.clientX || 120) - tw / 2);
        let top = anchor ? (anchor.bottom + 14) : ((e?.clientY || 120) + 18);
        if (top + th > window.innerHeight - 64) {
          top = anchor ? (anchor.top - th - 58) : ((e?.clientY || 120) - th - 14);
        }
        left = Math.max(10, Math.min(window.innerWidth - tw - 10, left));
        top = Math.max(60, Math.min(window.innerHeight - th - 10, top));
        tt.style.left = `${left}px`;
        tt.style.top = `${top}px`;
        tt.style.visibility = '';
        requestAnimationFrame(() => { if (_portTipActive) tt.classList.add('visible'); });
      };
      const _hidePortTooltip = () => {
        if (!_portTipActive) return;
        _portTipActive = false;
        if (S._activeTooltipNode) return;
        const tt = document.getElementById('topoHoverTooltip');
        if (tt) {
          tt.classList.remove('visible');
          setTimeout(() => {
            if (!_portTipActive && !S._activeTooltipNode) {
              tt.style.display = 'none';
              tt.classList.remove('is-port-tooltip');
            }
          }, 150);
        }
      };

      // LAYER GROUPS: EDGES LAYER (BEHIND) with strict z-order sub-layers, NODES LAYER, LABELS LAYER
      const edgesLayer = S.mk("g", { id: "topoEdgesLayer" }, svg);
      const edgeGlowsLayer = S.mk("g", { id: "topoEdgeGlowsLayer" }, edgesLayer);
      const edgeBaseLayer = S.mk("g", { id: "topoEdgeBaseLayer" }, edgesLayer);
      const edgeAnchorsLayer = S.mk("g", { id: "topoEdgeAnchorsLayer" }, edgesLayer);
      const edgeFlowLayer = S.mk("g", { id: "topoEdgeFlowLayer" }, edgesLayer);
      const nodesLayer = S.mk("g", { id: "topoNodesLayer" }, svg);
      const labelsLayer = S.mk("g", { id: "topoLabelsLayer" }, svg);
      const _placedLabelBoxes = [];
      const _registerLabelBox = (x, y, w, h, pad = 2) => {
        _placedLabelBoxes.push({ x1: x - pad, y1: y - pad, x2: x + w + pad, y2: y + h + pad });
      };
      const _placeNonOverlappingPillBox = (cx, cy, w, h, pad = 3) => {
        const yOffs = [0, -18, 18, -36, 36];
        const xOffs = [0, -28, 28, -54, 54];
        for (let xi = 0; xi < xOffs.length; xi++) {
          for (let yi = 0; yi < yOffs.length; yi++) {
            const px = cx + xOffs[xi];
            const py = cy + yOffs[yi];
            const box = { x1: px - w / 2 - pad, y1: py - h / 2 - pad, x2: px + w / 2 + pad, y2: py + h / 2 + pad };
            const hit = _placedLabelBoxes.some(b => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));
            if (!hit) {
              _placedLabelBoxes.push(box);
              return { x: px, y: py };
            }
          }
        }
        _registerLabelBox(cx - w / 2, cy - h / 2, w, h, pad);
        return { x: cx, y: cy };
      };

      function _renderLinkCapsule(cx, cy, labelText, strokeCol, isLayerDimmed, edgeFromId = '', edgeToId = '', extraClass = '') {
        if (!labelText) return;
        const cleanTxt = String(labelText).trim();
        if (!cleanTxt) return;
        const pillW = Math.max(24, Math.ceil(cleanTxt.length * 3.85 + 9));
        const pillH = 12.5;
        const placed = _placeNonOverlappingPillBox(cx, cy, pillW, pillH, 2);
        const pillAttrs = {
          class: `topo-edge-speed-pill ${extraClass} ${isLayerDimmed ? 'topo-dimmed' : ''}`.trim(),
          "data-pill-kind": "linkrate"
        };
        if (edgeFromId) pillAttrs["data-edge-from"] = edgeFromId;
        if (edgeToId) pillAttrs["data-edge-to"] = edgeToId;
        const lblG = S.mk("g", pillAttrs, labelsLayer);
        S.mk("rect", {
          x: placed.x - pillW / 2,
          y: placed.y - pillH / 2,
          width: pillW,
          height: pillH,
          rx: pillH / 2,
          ry: pillH / 2,
          fill: topoTheme.cardBgSolid,
          stroke: _topoHexToRgba(strokeCol, isLight ? 0.46 : 0.42),
          "stroke-width": 0.8
        }, lblG);
        S.mk("text", {
          x: placed.x,
          y: placed.y + 2.35,
          "text-anchor": "middle",
          style: `font-size:5.8px; font-weight:700; font-family:var(--font-mono); fill:${strokeCol}; font-variant-numeric:tabular-nums;`
        }, lblG).textContent = cleanTxt;
      }

      function renderEdgeSpeedPill(labelX, midY, edge, conduitColor, isLayerDimmed, edgeFromId = '', edgeToId = '') {
        if (!prefs.showSpeeds || !edge || edge.type === "wifi_cluster") return;
        let fallback = "";
        if (edge.type === "usb_hub" || edge.type === "usb_storage") {
          const sp = Number(edge.child?.speed_mbps || 0);
          fallback = sp >= 1000 ? `${sp >= 10000 ? '10 Gbps' : '5 Gbps'}` : (sp > 0 ? `${Math.round(sp)} Mbps` : "USB");
        } else {
          const portSpeed = Number(edge.port?.speed_mbps || edge.child?.speed_mbps || edge.speed_mbps || 0);
          if (portSpeed >= 1000) {
            fallback = (portSpeed % 1000 === 0) ? `${portSpeed / 1000} Gbps` : `${(portSpeed / 1000).toFixed(1)} Gbps`;
          } else if (portSpeed > 0) {
            fallback = `${Math.round(portSpeed)} Mbps`;
          } else {
            fallback = _topoCompactLinkSpeed(edge.child?.linkSpeed || edge.port?.link_speed || edge.child?.bitrate) || "";
          }
        }
        const edgeIp = edge.child?.ip || "";
        const liveM = getDeviceSpeedMbps(edgeIp);
        const displayTxt = liveM > 0 ? formatCompactEdgeRate(liveM, fallback || "--") : (fallback || "--");
        const pillW = Math.max(30, Math.ceil(displayTxt.length * 3.7 + 10));
        const pillH = 12.5;
        const placed = _placeNonOverlappingPillBox(labelX, midY, pillW, pillH, 2);
        const pillAttrs = { class: `topo-edge-speed-pill ${isLayerDimmed ? 'topo-dimmed' : ''}`, "data-pill-kind": "speed" };
        if (edgeFromId) pillAttrs["data-edge-from"] = edgeFromId;
        if (edgeToId) pillAttrs["data-edge-to"] = edgeToId;
        const lblG = S.mk("g", pillAttrs, labelsLayer);
        S.mk("rect", {
          x: placed.x - pillW / 2,
          y: placed.y - pillH / 2,
          width: pillW,
          height: pillH,
          rx: pillH / 2,
          ry: pillH / 2,
          fill: topoTheme.cardBgSolid,
          stroke: _topoHexToRgba(conduitColor, isLight ? 0.46 : 0.44),
          "stroke-width": 0.8
        }, lblG);

        const attrs = {
          x: placed.x,
          y: placed.y + 2.35,
          "text-anchor": "middle",
          style: `font-size:5.6px; font-weight:700; font-family:var(--font-mono); fill:${conduitColor}; font-variant-numeric:tabular-nums;`
        };
        if (edgeIp) {
          attrs["data-speed-ip"] = edgeIp;
          attrs["data-fallback-speed"] = fallback || "--";
        }
        const tSpd = S.mk("text", attrs, lblG);
        tSpd.textContent = displayTxt;
      }

      let globalMinX = rtrCenterX - 100;
      let globalMaxX = rtrCenterX + 100;
      let globalMaxY = rootY + 100;
      let usbWanCableSpec = null;
      let rootUsbSocketPos = null;

      // Detect USB standard from bus speed, but display REAL netdev link speed (never fake 5Gbps bus max)
      let isUsb3 = false;
      let usbWireSpeed = "Offline";
      const rtrUsb = d.router && d.router.usb;
      const usbDev = Array.isArray(d.usb_devices) && d.usb_devices[0];
      const busSpd = Number((rtrUsb && rtrUsb.speed_mbps) || (usbDev && usbDev.bus_speed_mbps) || (usbDev && usbDev.speed_mbps) || 0);
      const realLinkSpd = Number(
        (usbDev && usbDev.link_speed_mbps) ||
        (rtrUsb && rtrUsb.link_speed_mbps) ||
        ((d.network?.uplink?.mode === 'usb_tether' && d.network?.uplink?.speed_mbps) ? d.network.uplink.speed_mbps : 0) ||
        0
      );
      if (busSpd >= 1000) {
        isUsb3 = true;
      } else if (busSpd > 0) {
        isUsb3 = false;
      } else if (isUsbWanConn) {
        isUsb3 = realLinkSpd >= 1000;
      }
      if (realLinkSpd > 0) {
        usbWireSpeed = realLinkSpd >= 1000 ? `${+(realLinkSpd / 1000).toFixed(2)}Gbps` : `${Math.round(realLinkSpd)}Mbps`;
      } else if (busSpd > 0) {
        usbWireSpeed = isUsb3 ? "USB 3.0" : "USB 2.0";
      } else {
        usbWireSpeed = "Offline";
      }
      const usbStyle = getUsbThemeStyle(isUsb3 ? "usb3" : "usb2", isLight);

      // 1. WAN UPLINK / MESH BRIDGE / AP BRIDGE CHIP ON TOP OF GATEWAY
      if (prefs.showWan && hasAnyWan) {

        const isRepeaterActive = isRepeaterActiveWan && !isUsbActiveWan && !isApBridgeWan;
        const wanW = isUsbActiveWan
          ? (isPhone ? 290 : (isTablet ? 336 : 368))
          : (isRepeaterActive ? (isPhone ? 252 : (isTablet ? 274 : 296)) : (isPhone ? 216 : (isTablet ? 236 : 256)));
        const wanH = wanCardH;
        const wanX = rtrCenterX - wanW / 2;
        const wanY = rootY - wanGap - wanH;

        globalMinX = Math.min(globalMinX, wanX);
        globalMaxX = Math.max(globalMaxX, wanX + wanW);

        // Harmonious WAN conduit color: amber/gold for high-speed USB3/1G primary, emerald for standard active WAN, cyan for Wi-Fi repeater
        const liveWanTotalSpeed = Math.max(0, Number(window._currentRxMbps) || 0) + Math.max(0, Number(window._currentTxMbps) || 0);
        const wanWireCol = isRepeaterActive
          ? topoTheme.edgeCyan
          : (isUsbActiveWan && isUsb3 ? topoTheme.edgeAmber : topoTheme.edgeEmerald);
        const rootWanTel = resolveRootWanPortTelemetry(tree, d);
        const isAnim = (prefs.animMode === 'flowing' || !prefs.animMode);
        const isGlow = (prefs.animMode === 'glow');
        _registerFocusEdge('wan-uplink', 'root');
        if (isUsbActiveWan) {
          usbWanCableSpec = {
            startX: wanX + wanW - 22,
            startY: wanY + wanH,
            color: wanWireCol,
            isAnim,
            isGlow,
            speedMbps: liveWanTotalSpeed,
            speedLabel: usbWireSpeed !== 'Offline' ? (isUsb3 ? 'USB 3.0' : 'USB 2.0') : 'USB'
          };
        } else {
          const dWanTrunk = `M ${rtrCenterX} ${wanY + wanH} L ${rtrCenterX} ${rootY}`;
          if (!isLight && _qCaps.allowGlow && (isGlow || isAnim)) {
            S.mk("path", {
              "data-edge-from": "wan-uplink",
              "data-edge-to": "root",
              d: dWanTrunk,
              stroke: wanWireCol,
              "stroke-width": 4.8,
              fill: "none",
              style: "opacity:0.12;"
            }, edgeGlowsLayer);
          }
            S.mk("path", {
              class: "base",
              "data-edge-from": "wan-uplink",
              "data-edge-to": "root",
              d: dWanTrunk,
              stroke: wanWireCol,
              "stroke-width": calcSpeedFlowWidth(liveWanTotalSpeed, isLight, rootWanTel?.speed_mbps || 0).toFixed(2),
              fill: "none",
              style: isLight ? "opacity:0.95;" : "opacity:0.94;"
            }, edgeBaseLayer);
          _addEdgeHit(dWanTrunk, 'wan-uplink', 'root');

          if (isAnim) {
            _addEdgeFlowBeads(edgeFlowLayer, dWanTrunk, wanWireCol, { r: 2.2, opacity: isLight ? 0.9 : 0.96, coreColor: '#ffffff', speedMbps: liveWanTotalSpeed, edgeFrom: 'wan-uplink', edgeTo: 'root' });
            _addEdgeFlowBeads(edgeFlowLayer, dWanTrunk, isLight ? '#0284c7' : '#38bdf8', { reverse: true, r: 1.8, delay: '-0.45s', opacity: isLight ? 0.82 : 0.9, coreColor: '#ffffff', speedMbps: liveWanTotalSpeed, edgeFrom: 'wan-uplink', edgeTo: 'root' });
          }
        }

        const repInfo = d.repeater || d.topology_layers?.tree?.repeater_uplink || {};
        const cacheNet = window._lastDataCache?.network || {};
        const cacheDevs = Array.isArray(window._lastDataCache?.usb_devices) ? window._lastDataCache.usb_devices : [];
        const uDevWan = cacheDevs[0] || {};
        const tetheringIp = uDevWan.dhcp_ip || uDevWan.ip || window._lastDataCache?.mobile?.usb_ip || "";

        let liveWanIpStr = "";
        if (isApBridgeWan) {
          liveWanIpStr = d.mesh?.controller_ip || activeUplink.gateway || cacheNet.gateway_ip || "Main Router";
        } else if (typeof cacheNet.wan_ip === 'string' && cacheNet.wan_ip && cacheNet.wan_ip !== "--") {
          liveWanIpStr = cacheNet.wan_ip;
        } else if (tetheringIp) {
          liveWanIpStr = tetheringIp;
        } else if (window._lastDataCache?.multilink?.links?.[0]?.ip) {
          liveWanIpStr = window._lastDataCache.multilink.links[0].ip;
        }

        // Clean formatting for negotiated link speed (blank when unknown — never fake fallbacks)
        let formattedBitrate = '';
        if (repInfo.bitrate) {
          formattedBitrate = String(repInfo.bitrate);
        } else if (rootWanTel.speed_mbps > 0) {
          const spVal = rootWanTel.speed_mbps;
          formattedBitrate = spVal >= 1000
            ? `${spVal % 1000 === 0 ? spVal / 1000 : (spVal / 1000).toFixed(1)} Gbps`
            : `${Math.round(spVal)} Mbps`;
        } else if (Number(activeUplink.speed_mbps) > 0) {
          const spVal = Number(activeUplink.speed_mbps);
          formattedBitrate = spVal >= 1000
            ? `${spVal % 1000 === 0 ? spVal / 1000 : (spVal / 1000).toFixed(1)} Gbps`
            : `${Math.round(spVal)} Mbps`;
        }
        const mbitMatch = String(formattedBitrate).match(/([\d.]+)\s*MBit\/s/i);
        if (mbitMatch) {
          const mbpsVal = parseFloat(mbitMatch[1]);
          if (mbpsVal >= 1000) {
            formattedBitrate = (mbpsVal / 1000).toFixed(1) + " Gbps";
          } else {
            formattedBitrate = Math.round(mbpsVal) + " Mbps";
          }
        }
        const wanLinkBadge = _topoCompactLinkSpeed(formattedBitrate);
        const measuredUplinkMbps = Number(activeUplink.speed_mbps) || 0;
        const ethernetLinkMbps = Number(wanPort?.speed_mbps || wanPort?.speed || rootWanTel.speed_mbps) || 0;
        const effectiveWireSpeed = `${liveWanTotalSpeed.toFixed(1)} Mbps`;

        // WAN wire midpoint calculations
        const wireMidY = (wanY + wanH + rootY) / 2;

        const displaySsid = (repInfo.ssid && repInfo.ssid.length > 19) ? (repInfo.ssid.substring(0, 18) + '…') : (repInfo.ssid || "Wi-Fi");
        const mobInfo = d.mobile || {};
        const usbWanDev = (Array.isArray(d.usb_devices) && d.usb_devices.find(u => isUsbNetworkDevice(u))) || (Array.isArray(d.usb_devices) && d.usb_devices[0]) || {};
        const usbModelA = String(mobInfo.model || "").trim();
        const usbModelB = String(usbWanDev.model || "").trim();
        const usbModelRaw = (usbModelA.length >= usbModelB.length ? usbModelA : usbModelB) || usbModelA || usbModelB;
        const usbDevLabel = usbModelRaw ? `WAN: ${usbModelRaw.length > 22 ? usbModelRaw.substring(0, 21) + '…' : usbModelRaw}` : "WAN: USB Tethering";
        const wanTitleStr = isMeshBridgeWan ? "MESH UPLINK" : (isApBridgeWan ? "AP BRIDGE" : (isUsbActiveWan ? usbDevLabel : (isRepeaterActive ? `REPEATER: ${displaySsid}` : "WAN ETHERNET")));
        const effectiveWanIp = isApBridgeWan
          ? (liveWanIpStr || "Main Router")
          : (isUsbActiveWan
            ? (tetheringIp || liveWanIpStr || "Connected")
            : (isRepeaterActive ? (repInfo.ip || liveWanIpStr || "Connected") : (liveWanIpStr || "DHCP Online")));

        // WAN Chip Card in NODES LAYER - curve UI matching other cards (rx: 8, ry: 8)
        const wanActiveLayer = (window._topoActiveLayer || 'all').toLowerCase();
        const isWanDimmed = (wanActiveLayer === 'l3');
        const wanG = S.mk("g", {
          class: `topo-wan-chip${isWanDimmed ? ' topo-dimmed' : ''}`,
          "data-node-id": "wan-uplink",
          role: "treeitem",
          "aria-label": isMeshBridgeWan ? "Mesh Node Uplink" : (isApBridgeWan ? "Access Point Bridge Uplink" : (isUsbActiveWan ? "WAN Uplink USB0" : (isRepeaterActive ? `WAN Repeater ${repInfo.ssid || ''}` : "WAN Uplink Ethernet"))),
          tabindex: "0",
          style: "cursor:pointer;"
        }, nodesLayer);

        wanG.onclick = (e) => {
          showTopoNodeDetail({
            name: wanTitleStr,
            type: isMeshBridgeWan ? "mesh_bridge" : (isApBridgeWan ? "ap_bridge" : (isRepeaterActive ? "repeater" : "wan")),
            ip: effectiveWanIp || "Online",
            controllerName: d.mesh?.controller_name || "Main Router",
            speed: `${liveWanTotalSpeed.toFixed(1)} Mbps`,
            linkSpeed: formattedBitrate || '',
            duplex: rootWanTel.duplex || '',
            status: "online",
            isRepeater: isRepeaterActive
          }, false, e);
        };

        _bindFocusNode(wanG, 'wan-uplink');
        _drawGlassCardShell(wanG, wanX, wanY, wanW, wanH, 14, {
          fill: topoTheme.cardBg,
          stroke: _topoHexToRgba(wanWireCol, isLight ? 0.28 : 0.34),
          strokeWidth: 1.1
        });

        // Detect connected USB device type: mobile phone vs storage/pendrive
        const uDev = usbWanDev || {};
        const isStorageDev = (uDev.device_type === "storage" || uDev.device_type === "ssd" || uDev.device_type === "pendrive" || uDev.has_storage) && !uDev.has_tethering;

        // Sleek icon container box on the left side of WAN card
        const wanIconBoxX = wanX + 9;
        const wanIconBoxY = wanY + (isUsbActiveWan ? 8 : 9);
        const wanIconBoxW = 26;
        const wanIconBoxH = 26;
        S.mk("rect", {
          x: wanIconBoxX,
          y: wanIconBoxY,
          width: wanIconBoxW,
          height: wanIconBoxH,
          rx: 8,
          ry: 8,
          fill: _topoHexToRgba(wanWireCol, isLight ? 0.09 : 0.14),
          stroke: _topoHexToRgba(wanWireCol, isLight ? 0.20 : 0.26),
          "stroke-width": 0.75
        }, wanG);

        if (isUsbActiveWan) {
          drawMobilePhoneIcon(wanIconBoxX + wanIconBoxW / 2, wanIconBoxY + wanIconBoxH / 2, wanWireCol, wanG);
        } else if (isRepeaterActive) {
          drawWifiAntennaIcon(wanIconBoxX + wanIconBoxW / 2, wanIconBoxY + wanIconBoxH / 2, wanWireCol, wanG);
        } else {
          drawSwitchIcon(wanIconBoxX + wanIconBoxW / 2, wanIconBoxY + wanIconBoxH / 2, wanWireCol, wanG);
        }

        const textStartX = wanX + wanIconBoxW + 17;

        // WAN Title on top row
        const tWanTitle = S.mk("text", {
          x: textStartX,
          y: wanY + 18,
          style: `font-size:8.6px; font-weight:700; font-family:var(--font-family); fill:${topoTheme.textMain}; letter-spacing:-0.01em;`
        }, wanG);
        tWanTitle.textContent = wanTitleStr;

        // WAN IP + real negotiated link rate directly below label
        const tWanIp = S.mk("text", {
          x: textStartX,
          y: wanY + 30,
          style: `font-size:7.3px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textMuted}; font-variant-numeric:tabular-nums;`
        }, wanG);
        const _wanRateLabel = isUsbActiveWan ? (usbWireSpeed !== "Offline" ? usbWireSpeed : "") : wanLinkBadge;
        tWanIp.textContent = _wanRateLabel ? `${effectiveWanIp} · ${_wanRateLabel}` : effectiveWanIp;

        // Live measured total speed + RX/TX breakdown on the right (always visible for active WAN including USB tethering)
        {
          const liveSpeedStr = formatTopoSpeed(liveWanTotalSpeed);
          const liveRxTxStr = formatCompactRxTxLine(window._currentRxMbps, window._currentTxMbps);
          const softDarkSpeedColor = isLight ? "#0f172a" : "#e2e8f0";

          const tWanSpd = S.mk("text", {
            id: "topoWanSpeedText",
            x: wanX + wanW - 18,
            y: wanY + 18.5,
            "text-anchor": "end",
            style: `font-size:8.8px; font-weight:700; font-family:var(--font-mono); fill:${softDarkSpeedColor}; font-variant-numeric:tabular-nums;`
          }, wanG);
          tWanSpd.textContent = liveSpeedStr;

          const tWanRxTx = S.mk("text", {
            id: "topoWanRxTxText",
            x: wanX + wanW - 18,
            y: wanY + 29.5,
            "text-anchor": "end",
            style: `font-size:6.8px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textDim}; font-variant-numeric:tabular-nums;`
          }, wanG);
          tWanRxTx.textContent = liveRxTxStr;
        }

        // Detailed USB Mobile Telemetry Badges Row (OS + SDK, Battery %, Carrier & Live Signal Bars)
        if (isUsbActiveWan && !isStorageDev) {
          const osStr = mobInfo.os ? String(mobInfo.os).trim() : '';
          const sdkStr = mobInfo.sdk ? String(mobInfo.sdk).trim() : '';
          const osBadgeTxt = osStr ? `${osStr}${sdkStr ? ' · SDK ' + sdkStr : ''}` : (sdkStr ? `SDK ${sdkStr}` : 'Android USB');
          const battLvl = mobInfo.battery && mobInfo.battery.level != null ? Number(mobInfo.battery.level) : null;
          const battCharging = !!(mobInfo.battery && (mobInfo.battery.status === 'Charging' || mobInfo.battery.status === 'Full'));
          const cellObj = mobInfo.cellular || {};
          const cellOp = cellObj.operator ? String(cellObj.operator).trim() : '';
          const cellNet = cellObj.network ? String(cellObj.network).trim() : '';
          const cellBars = cellObj.bars != null ? Math.max(0, Math.min(4, Number(cellObj.bars))) : null;
          const cellRsrp = cellObj.rsrp_dbm != null ? Number(cellObj.rsrp_dbm) : null;

          const badgeY = wanY + 42;
          const badgeH = 22;
          const chipFill = isLight ? "rgba(15,23,42,0.038)" : "rgba(255,255,255,0.045)";
          const chipStroke = isLight ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.085)";
          let curChipX = wanX + 9;

          const drawWanBadgeChip = (w, drawFn) => {
            if (curChipX + w > wanX + wanW - 9) return;
            S.mk("rect", {
              x: curChipX,
              y: badgeY,
              width: w,
              height: badgeH,
              rx: 7,
              ry: 7,
              fill: chipFill,
              stroke: chipStroke,
              "stroke-width": 0.75
            }, wanG);
            drawFn(curChipX, badgeY, w, badgeH);
            curChipX += w + 5;
          };

          // 1. Android Version & SDK chip
          const osChipW = Math.min(110, Math.max(66, Math.round(osBadgeTxt.length * 4.9 + 18)));
          drawWanBadgeChip(osChipW, (cx, cy, cw, ch) => {
            drawAdbIconSmall(cx + 11, cy + ch / 2, topoTheme.edgeCyan, wanG, 0.58);
            S.mk("text", {
              x: cx + 20,
              y: cy + 14,
              style: `font-size:6.9px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textMain}; font-variant-numeric:tabular-nums;`
            }, wanG).textContent = osBadgeTxt;
          });

          // 2. Battery % chip
          const battCol = battLvl == null ? topoTheme.textMuted : (battLvl <= 20 ? '#fb7185' : (battLvl <= 45 ? '#f59e0b' : '#10b981'));
          const battTxt = battLvl != null ? `${battLvl}%${battCharging ? '⚡' : ''}` : 'PWR --';
          const battChipW = Math.max(46, Math.round(battTxt.length * 5.1 + 21));
          drawWanBadgeChip(battChipW, (cx, cy, cw, ch) => {
            S.mk("rect", { x: cx + 6, y: cy + 7.7, width: 10, height: 6.4, rx: 1.5, fill: "none", stroke: battCol, "stroke-width": 0.95 }, wanG);
            S.mk("rect", { x: cx + 16.2, y: cy + 9.4, width: 1.3, height: 3, rx: 0.4, fill: battCol }, wanG);
            const fillW = battLvl != null ? Math.max(1.5, Math.round((battLvl / 100) * 7.6)) : 4;
            S.mk("rect", { x: cx + 7.2, y: cy + 8.9, width: fillW, height: 4.0, rx: 0.7, fill: battCol }, wanG);
            S.mk("text", {
              x: cx + 20.5,
              y: cy + 14,
              style: `font-size:6.9px; font-weight:700; font-family:var(--font-mono); fill:${battCol}; font-variant-numeric:tabular-nums;`
            }, wanG).textContent = battTxt;
          });

          // 3. Carrier & live cellular signal bars chip
          let shortCellNet = cellNet;
          if (/5G\s+Standalone/i.test(shortCellNet) || /NR_SA/i.test(shortCellNet)) shortCellNet = '5G NR';
          else if (/5G\s+NSA|NR_NSA/i.test(shortCellNet)) shortCellNet = '5G NSA';
          else if (/LTE/i.test(shortCellNet)) shortCellNet = '4G LTE';
          const shortCellOp = cellOp ? cellOp.replace(/\s+True5G$/i, '').split(/\s+/)[0] : '';
          const simLabelParts = [];
          if (shortCellNet) simLabelParts.push(shortCellNet);
          if (shortCellOp) simLabelParts.push(shortCellOp.length > 8 ? shortCellOp.substring(0, 8) : shortCellOp);
          if (cellRsrp != null && !isNaN(cellRsrp)) simLabelParts.push(`${cellRsrp}dBm`);
          const simText = simLabelParts.length > 0 ? simLabelParts.join(' · ') : 'Cellular';
          const remW = Math.max(60, (wanX + wanW - 9) - curChipX);
          drawWanBadgeChip(remW, (cx, cy, cw, ch) => {
            const bars = cellBars != null ? cellBars : 3;
            for (let b = 0; b < 4; b++) {
              const bh = 2.6 + b * 1.9;
              const bx = cx + 6 + b * 2.8;
              const by = cy + 15.2 - bh;
              S.mk("rect", {
                x: bx,
                y: by,
                width: 1.8,
                height: bh,
                rx: 0.6,
                fill: b < bars ? topoTheme.edgeEmerald : (isLight ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.16)")
              }, wanG);
            }
            const maxChars = Math.max(8, Math.floor((cw - 22) / 4.35));
            const trimmedSim = simText.length > maxChars ? (simText.substring(0, maxChars - 1) + '…') : simText;
            S.mk("text", {
              x: cx + 20,
              y: cy + 14,
              style: `font-size:6.8px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textMain}; font-variant-numeric:tabular-nums;`
            }, wanG).textContent = trimmedSim;
          });
        }

        // Small emerald status pulse dot inset cleanly away from rounded corner
        S.mk("circle", {
          cx: wanX + wanW - 14,
          cy: wanY + 13,
          r: 1.75,
          class: "topo-wan-pulse-ring",
          fill: "none",
          stroke: "#10b981",
          "stroke-width": 0.9
        }, wanG);
        S.mk("circle", {
          cx: wanX + wanW - 14,
          cy: wanY + 13,
          r: 1.6,
          fill: "#10b981"
        }, wanG);
      }

      // Recursive Layered Node Renderer
      function renderLayeredNode(node) {
        if (!node || !node._layout) return;
        const l = node._layout;
        const isRoot = (node.id === 'root');
        const isSwitch = (node.type === 'switch');
        const isLeaf = (node.type === 'device');
        const depth = l.depth || 0;
        const nodeLayerColor = isRoot ? themeColors.l1 : ((depth === 1) ? themeColors.l2 : themeColors.l3);
        const isNodeOnline = (node.connected !== false && node.status !== 'offline');
        const isCollapsed = window._topoCollapsed && window._topoCollapsed.has(node.id);
        const nodeId = node.id || node.ip || (isRoot ? 'root' : 'dev');

        globalMinX = Math.min(globalMinX, l.x);
        globalMaxX = Math.max(globalMaxX, l.x + l.w);
        globalMaxY = Math.max(globalMaxY, l.y + l.h);

        // Layer Filter Dimming (L1 / L2 / L3)
        const activeLayer = (window._topoActiveLayer || 'all').toLowerCase();
        let isLayerDimmed = false;
        if (activeLayer === 'l1' && !isRoot) isLayerDimmed = true;
        if (activeLayer === 'l2' && depth > 1) isLayerDimmed = true;
        if (activeLayer === 'l3' && !isLeaf && depth !== 1) isLayerDimmed = true;

        if (isLeaf) {
          // Leaf Device Card -- clean single row: [icon] name IP [dot]
          const dev = node;
          const devClass = (typeof classifyLanDevice === 'function') ? classifyLanDevice(dev) : { type: 'client', title: 'Device', color: '#10b981', badge: 'DEVICE' };
          const devW = l.w;
          const devH = l.h;
          const devBoxX = l.x;
          const devColor = getTopoDeviceColor(dev, isLight);
          const devDb = _lookupTopoDevDb(dev);
          const devBytesTxt = devDb ? _topoFmtShortBytes(devDb.bytes_total) : '';
          const devSiteTxt = devDb ? _topoShortDomainName(devDb.active_app, devDb.active_domain) : '';

          const devG = S.mk("g", {
            class: `topo-client-node ${isNodeOnline ? '' : 'topo-offline-node'} ${isLayerDimmed ? 'topo-dimmed' : ''}`,
            "data-node-id": nodeId,
            "data-dev-color": devColor,
            role: "treeitem",
            "aria-label": `${resolveDeviceDisplayName(dev)} ${dev.ip || ''}`,
            tabindex: "0",
            style: "cursor:pointer;"
          }, nodesLayer);

          devG.onclick = (e) => {
            showTopoNodeDetail(dev, false, e);
          };
          _bindFocusNode(devG, nodeId);

          _drawGlassCardShell(devG, devBoxX, l.y, devW, devH, 11, {
            fill: topoTheme.cardBg,
            stroke: isNodeOnline ? topoTheme.cardBorder : topoTheme.cardBorderIdle,
            strokeWidth: 0.95,
            opacity: isNodeOnline ? 1 : 0.72
          });

          const iconBoxX = devBoxX + 8;
          const iconBoxY = l.y + (devH - 26) / 2;
          S.mk("rect", {
            x: iconBoxX,
            y: iconBoxY,
            width: 26,
            height: 26,
            rx: 8,
            ry: 8,
            fill: topoTheme.iconTileBg,
            stroke: topoTheme.iconTileBorder,
            "stroke-width": 0.75
          }, devG);
          drawLanClientDeviceIcon(iconBoxX + 13, iconBoxY + 13, { ...devClass, color: (!isNodeOnline || devClass.type === 'unknown') ? topoTheme.textMuted : topoTheme.iconMono }, devG);

          const textStartX = devBoxX + 41;
          let devName = resolveDeviceDisplayName(dev);
          const maxChars = isPhone ? 11 : 14;
          if (devName.length > maxChars) devName = devName.substring(0, maxChars - 1) + "\u2026";

          const devIpClipId = `clip_leaf_${String(nodeId).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
          const devClip = S.mk("clipPath", { id: devIpClipId }, defs);
          S.mk("rect", { x: textStartX, y: l.y, width: Math.max(36, devW - 56), height: devH }, devClip);

          S.mk("text", {
            x: textStartX,
            y: isCompact ? (l.y + devH / 2 + 3.5) : (l.y + 17.5),
            "clip-path": `url(#${devIpClipId})`,
            style: `font-size:9.6px; font-weight:600; font-family:var(--font-family); fill:${isNodeOnline ? topoTheme.textMain : topoTheme.textDim}; letter-spacing:-0.01em;`
          }, devG).textContent = devName;

          if (!isCompact) {
            const rawLeafIp = String(dev.ip || "").split(/[\s,]+/)[0].replace(/\/\d+$/, '');
            const leafIpLimit = isPhone ? 12 : 14;
            const shortLeafIp = rawLeafIp.length > leafIpLimit ? (rawLeafIp.substring(0, leafIpLimit - 1) + "\u2026") : rawLeafIp;
            S.mk("text", {
              x: textStartX,
              y: l.y + 30.2,
              "clip-path": `url(#${devIpClipId})`,
              style: `font-size:7.4px; font-weight:500; font-family:var(--font-mono); fill:${topoTheme.textMuted}; font-variant-numeric:tabular-nums;`
            }, devG).textContent = shortLeafIp;
            if (devBytesTxt || devSiteTxt) {
              S.mk("text", {
                class: "topo-lod-detail",
                x: devBoxX + devW - 8,
                y: l.y + 30.2,
                "text-anchor": "end",
                style: `font-size:6.3px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textDim}; font-variant-numeric:tabular-nums;`
              }, devG).textContent = devBytesTxt || devSiteTxt;
            }
          }

          const isDevBlocked = (typeof S.blockedIps !== 'undefined' && S.blockedIps.has(dev.ip)) || !!dev.blocked;
          const devStatusCol = isDevBlocked ? "#fb7185" : (isNodeOnline ? "#10b981" : (isLight ? "#94a3b8" : "#475569"));
          if (isNodeOnline && !isDevBlocked) {
            S.mk("circle", { cx: devBoxX + devW - 10.5, cy: l.y + 10.5, r: 2.7, fill: "rgba(16,185,129,0.22)" }, devG);
          }
          S.mk("circle", {
            cx: devBoxX + devW - 10.5,
            cy: l.y + 10.5,
            r: 1.45,
            fill: devStatusCol
          }, devG);

          return;
        }

        if (node.type === 'storage') {
          const storW = l.w;
          const storH = l.h;
          const storX = l.x;
          const storY = l.y;
          const storG = S.mk("g", {
            class: `topo-storage-node ${isLayerDimmed ? 'topo-dimmed' : ''}`,
            "data-node-id": nodeId,
            role: "treeitem",
            "aria-label": `${node.name || 'Storage'}`,
            tabindex: "0",
            style: "cursor:pointer;"
          }, nodesLayer);

          storG.onclick = (e) => {
            showTopoNodeDetail(node, false, e);
          };
          _bindFocusNode(storG, nodeId);

          _drawGlassCardShell(storG, storX, storY, storW, storH, 12, {
            fill: topoTheme.cardBg,
            stroke: topoTheme.cardBorder,
            strokeWidth: 1.0
          });

          const iconBoxX = storX + 8;
          const iconBoxY = storY + (storH - 26) / 2;
          S.mk("rect", {
            x: iconBoxX,
            y: iconBoxY,
            width: 26,
            height: 26,
            rx: 8,
            ry: 8,
            fill: _topoHexToRgba(topoTheme.edgeViolet, isLight ? 0.09 : 0.14),
            stroke: _topoHexToRgba(topoTheme.edgeViolet, isLight ? 0.20 : 0.28),
            "stroke-width": 0.75
          }, storG);
          drawPendriveIcon(iconBoxX + 13, iconBoxY + 13, topoTheme.edgeViolet, storG);

          const textX = storX + 38;
          let storTitle = node.name || "USB storage";
          const maxChars = isPhone ? 12 : 16;
          if (storTitle.length > maxChars) storTitle = storTitle.substring(0, maxChars - 1) + "\u2026";

          S.mk("text", {
            x: textX,
            y: storY + 15,
            style: `font-size:9.5px; font-weight:800; font-family:var(--font-mono); fill:${topoTheme.textMain};`
          }, storG).textContent = storTitle;

          const storSub = `${node.size || "--"} • SMB Share`;
          S.mk("text", {
            x: textX,
            y: storY + 28,
            style: `font-size:8px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textMuted};`
          }, storG).textContent = storSub;

          S.mk("circle", {
            cx: storX + storW - 11,
            cy: storY + 11,
            r: 1.45,
            fill: "#10b981"
          }, storG);
          return;
        }

        if (node.type === 'hub') {
          const hubW = l.w;
          const hubH = l.h;
          const hubX = l.x;
          const hubY = l.y;
          const hubG = S.mk("g", {
            class: `topo-hub-node ${isLayerDimmed ? 'topo-dimmed' : ''}`,
            "data-node-id": nodeId,
            role: "treeitem",
            "aria-label": `${node.name || 'USB Hub'}`,
            tabindex: "0",
            style: "cursor:pointer;"
          }, nodesLayer);

          hubG.onclick = (e) => {
            showTopoNodeDetail(node, false, e);
          };
          _bindFocusNode(hubG, nodeId);

          // Elevated glass Hub Card body
          const hubCol = isUsb3 ? topoTheme.edgeAmber : topoTheme.edgeCyan;
          _drawGlassCardShell(hubG, hubX, hubY, hubW, hubH, 14, {
            fill: topoTheme.cardBg,
            stroke: _topoHexToRgba(hubCol, isLight ? 0.28 : 0.34),
            strokeWidth: 1.05
          });

          // Hub Icon Box
          const iconBoxX = hubX + 7;
          const iconBoxY = hubY + 6;
          S.mk("rect", {
            x: iconBoxX,
            y: iconBoxY,
            width: 24,
            height: 24,
            rx: 7,
            ry: 7,
            fill: _topoHexToRgba(hubCol, isLight ? 0.09 : 0.14),
            stroke: _topoHexToRgba(hubCol, isLight ? 0.20 : 0.26),
            "stroke-width": 0.75
          }, hubG);
          drawHubIcon(iconBoxX + 12, iconBoxY + 12, hubCol, hubG);

          // Hub Title & Speed Subtitle
          const textX = hubX + 34;
          S.mk("text", {
            x: textX,
            y: hubY + 15,
            style: `font-size:9px; font-weight:800; font-family:var(--font-mono); fill:${topoTheme.textMain};`
          }, hubG).textContent = node.name || "GL3523 USB 3.0 Hub";

          const spdText = (node.speed_mbps && node.speed_mbps >= 1000) ? ((node.speed_mbps >= 10000) ? "10 Gbps SuperSpeed+" : "5 Gbps SuperSpeed") : "480 Mbps HighSpeed";
          S.mk("text", {
            x: textX,
            y: hubY + 26,
            style: `font-size:7.5px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textMuted};`
          }, hubG).textContent = `${node.ports || 4}-Port Hub • ${spdText}`;

          S.mk("circle", {
            cx: hubX + hubW - 12,
            cy: hubY + 12,
            r: 1.5,
            fill: "#10b981"
          }, hubG);

          // Mini Port Pills Row along bottom of Hub Card with Protocol Badges (U2.0, U3.0, U3.2)
          const pList = (Array.isArray(node.ports_list) && node.ports_list.length > 0) ? node.ports_list : [
            { port: 1, version: "U3.0", status: "available" },
            { port: 2, version: "U3.0", status: "available" },
            { port: 3, version: "U2.0", status: "connected", name: "Disk 2.0" },
            { port: 4, version: "U3.0", status: "available" }
          ];
          const numPorts = Math.max(1, pList.length);
          const pMargin = 6;
          const pGap = 4;
          const pillW = (hubW - pMargin * 2 - (numPorts - 1) * pGap) / numPorts;
          const pillH = 18;
          const pillY = hubY + 33;

          const portCenters = {};

          pList.forEach((p, pIdx) => {
            const pillX = hubX + pMargin + pIdx * (pillW + pGap);
            const isConn = p.status === 'connected';
            const ver = p.version || 'U3.0';

            // Distinct version badge colors: U3.2 = Cyan, U3.0 = Blue, U2.0 = Purple, U1.1 = Gray
            let verCol = isLight ? '#0284c7' : '#38bdf8';
            if (ver.includes('3.2')) verCol = '#00d2ff';
            else if (ver.includes('2')) verCol = isLight ? '#7c3aed' : '#c084fc';
            else if (ver.includes('1')) verCol = isLight ? '#64748b' : '#a1a1aa';

            portCenters[p.port || (pIdx + 1)] = { x: pillX + pillW / 2, y: pillY + pillH, verCol: verCol, ver: ver };

            const pillG = S.mk("g", { class: "topo-hub-port-pill" }, hubG);
            S.mk("rect", {
              x: pillX,
              y: pillY,
              width: pillW,
              height: pillH,
              rx: 4,
              ry: 4,
              fill: isConn ? (isLight ? "rgba(16, 185, 129, 0.12)" : "rgba(16, 185, 129, 0.18)") : (isLight ? "#f1f5f9" : "rgba(255, 255, 255, 0.04)"),
              stroke: isConn ? "#10b981" : (isLight ? "#e2e8f0" : "rgba(255, 255, 255, 0.1)"),
              "stroke-width": isConn ? 1.1 : 0.8
            }, pillG);

            if (isConn) {
              S.mk("circle", {
                cx: pillX + 5,
                cy: pillY + pillH / 2,
                r: 1.8,
                fill: "#10b981"
              }, pillG);
            }

            const pLabel = `P${p.port || (pIdx + 1)} ${ver}`;
            S.mk("text", {
              x: isConn ? (pillX + pillW / 2 + 3) : (pillX + pillW / 2),
              y: pillY + 11.5,
              "text-anchor": "middle",
              style: `font-size:7.5px; font-weight:800; font-family:var(--font-mono); fill:${isConn ? '#10b981' : verCol};`
            }, pillG).textContent = pLabel;
          });

          // Render Downstream Child Nodes attached to Hub ports using collision-free track allocator
          if (l.children && l.children.length > 0) {
            const hubTopBusY = hubY + hubH + TOPO_TOP_STUB;
            const hubItems = l.children.map((c, edgeIdx) => {
              const pIdx = c.port_idx || 3;
              const pMeta = portCenters[pIdx] || { x: hubX + hubW / 2, y: hubY + hubH, verCol: '#c084fc' };
              return { idx: edgeIdx, sx: pMeta.x, sy: hubY + hubH, cx: c.child._layout.centerX, cy: c.child._layout.topY };
            });
            const hubAlloc = _allocateEdgeTracks(hubItems, hubTopBusY, TOPO_MIN_TRACK_GAP);

            l.children.forEach((c, edgeIdx) => {
              const pIdx = c.port_idx || 3;
              const pMeta = portCenters[pIdx] || { x: hubX + hubW / 2, y: hubY + hubH, verCol: '#c084fc' };
              const startX = pMeta.x;
              const startY = hubY + hubH;
              const childX = c.child._layout.centerX;
              const childY = c.child._layout.topY;
              const conduitColor = pMeta.verCol || '#c084fc';

              const midY = hubAlloc.laneYByIdx.get(edgeIdx) ?? (startY + (childY - startY) * 0.5);
              const dConduit = makeTopoEdgePath(startX, startY, childX, childY, midY, prefs.lineStyle);
              const hubChildId = c.child.id || 'hub-child';
              _registerFocusEdge(nodeId, hubChildId);

              if (!isLight && _qCaps.allowGlow && (prefs.animMode === 'glow' || prefs.animMode === 'flowing')) {
                S.mk("path", {
                  "data-edge-from": nodeId,
                  "data-edge-to": hubChildId,
                  d: dConduit,
                  stroke: conduitColor,
                  "stroke-width": 4.2,
                  fill: "none",
                  style: "opacity:0.11;"
                }, edgeGlowsLayer);
              }
              // Downstream wire from Hub Port to Storage / Device
              S.mk("path", {
                class: `base ${isLayerDimmed ? 'topo-dimmed' : ''}`,
                "data-edge-from": nodeId,
                "data-edge-to": hubChildId,
                d: dConduit,
                stroke: conduitColor,
                "stroke-width": 1.6,
                fill: "none",
                style: isLight ? "opacity:0.80;" : "opacity:0.90;"
              }, edgeBaseLayer);
              _addEdgeHit(dConduit, nodeId, hubChildId);
              if (prefs.showAnchors !== false) {
                S.mk("circle", { "data-edge-from": nodeId, "data-edge-to": hubChildId, cx: startX, cy: startY, r: 1.9, fill: conduitColor, opacity: 0.85 }, edgeAnchorsLayer);
                S.mk("circle", { "data-edge-from": nodeId, "data-edge-to": hubChildId, cx: childX, cy: childY, r: 1.9, fill: conduitColor, opacity: 0.85 }, edgeAnchorsLayer);
              }
              if (prefs.animMode === 'flowing') {
                const hubLiveSpd = getDeviceSpeedMbps(c.child?.ip);
                _addEdgeFlowBeads(edgeFlowLayer, dConduit, conduitColor, { r: 2.0, opacity: isLight ? 0.88 : 0.96, coreColor: '#ffffff', speedMbps: hubLiveSpd, edgeFrom: nodeId, edgeTo: hubChildId });
                _addEdgeFlowBeads(edgeFlowLayer, dConduit, isLight ? '#059669' : '#34d399', { reverse: true, r: 1.7, delay: '-0.5s', opacity: isLight ? 0.82 : 0.92, coreColor: '#ffffff', speedMbps: hubLiveSpd, edgeFrom: nodeId, edgeTo: hubChildId });
              }

              // Speed label on wire
              renderEdgeSpeedPill((startX + childX) / 2, midY, c, conduitColor, isLayerDimmed, nodeId, hubChildId);

              // Recursively render child node!
              renderLayeredNode(c.child);
            });
          }

          return;
        }

        // Router / AP / Switch Chassis
        const rtrW = l.w;
        const rtrH = l.h;
        const rtrX = l.x;
        const headerH = 44;

        const chassisG = S.mk("g", {
          class: `${isRoot ? "topo-root-chassis" : "topo-ap-node"} ${isNodeOnline ? '' : 'topo-offline-node'} ${isLayerDimmed ? 'topo-dimmed' : ''}`,
          "data-node-id": nodeId,
          role: "treeitem",
          "aria-label": `${node.name || 'Router'} ${node.ip || ''}`,
          tabindex: "0",
          style: "cursor:pointer;"
        }, nodesLayer);

        chassisG.onclick = (e) => {
          highlightPathToRoot(node);
          showTopoNodeDetail(node, false, e);
        };
        _bindFocusNode(chassisG, nodeId);

        // Soft ambient radial glow behind the Core Gateway hero node (zero SVG <filter> cost!)
        if (isRoot) {
          S.mk("ellipse", {
            cx: rtrX + rtrW / 2,
            cy: l.y + rtrH / 2,
            rx: Math.max(190, rtrW * 0.95),
            ry: Math.max(108, rtrH * 1.48),
            fill: "url(#topoGwAmbientGlow)",
            "pointer-events": "none"
          }, edgeGlowsLayer);
        }

        _drawGlassCardShell(chassisG, rtrX, l.y, rtrW, rtrH, isRoot ? 16 : 14, {
          fill: isRoot ? topoTheme.heroBg : topoTheme.cardBg,
          stroke: isNodeOnline ? (isRoot ? topoTheme.heroBorder : topoTheme.cardBorder) : topoTheme.cardBorderIdle,
          strokeWidth: isRoot ? 1.35 : 1.05
        });

        // Fixed 30px rounded squircle icon container
        const rtrIconBoxX = rtrX + 9;
        const rtrIconBoxY = l.y + 7;
        const rtrIconBoxW = 30;
        const rtrIconBoxH = 30;
        S.mk("rect", {
          x: rtrIconBoxX,
          y: rtrIconBoxY,
          width: rtrIconBoxW,
          height: rtrIconBoxH,
          rx: 9,
          ry: 9,
          fill: isRoot ? _topoHexToRgba(_gwStatusCol, isLight ? 0.11 : 0.16) : topoTheme.iconTileBg,
          stroke: isRoot ? _topoHexToRgba(_gwStatusCol, isLight ? 0.34 : 0.42) : topoTheme.iconTileBorder,
          "stroke-width": 0.85
        }, chassisG);

        const rawNodeMode = isRoot
          ? (d.operation_mode || d.mesh?.mode || node.mode || node.type || 'router')
          : (node.mode || node.type || 'ap');
        const modeMeta = getMaxnetModeMeta(rawNodeMode);
        const isMeshNode = (modeMeta.type === 'mesh_node');
        if (isMeshNode) {
          drawMeshNodeIcon(rtrIconBoxX + 15, rtrIconBoxY + 15, topoTheme.edgeCyan, chassisG);
        } else if (isRoot) {
          drawRouterBoxIcon(rtrIconBoxX + 15, rtrIconBoxY + 15, _gwStatusCol, chassisG);
        } else if (isSwitch || modeMeta.type === 'bridge') {
          drawSwitchIcon(rtrIconBoxX + 15, rtrIconBoxY + 15, topoTheme.iconMono, chassisG);
        } else if (modeMeta.type === 'repeater' || modeMeta.type === 'wisp') {
          drawWifiAntennaIcon(rtrIconBoxX + 15, rtrIconBoxY + 15, topoTheme.edgeCyan, chassisG);
        } else {
          drawRouterApIcon(rtrIconBoxX + 15, rtrIconBoxY + 15, topoTheme.edgeCyan, chassisG);
        }

        // Router / Peer Node Name on top row (clipped cleanly clear of role badge pill so badges NEVER clip!)
        const rawNodeShort = (!isRoot && !isSwitch) ? String((getMaxnetModeMeta(rawNodeMode)).short || '').trim() : '';
        const badgePillW = rawNodeShort ? Math.max(26, Math.ceil(rawNodeShort.length * 4.95 + 12)) : 0;
        const badgePillRight = rtrX + rtrW - 19;
        const badgePillX = badgePillRight - badgePillW;
        const titleMaxW = isRoot
          ? Math.max(60, rtrW - 140)
          : (rawNodeShort ? Math.max(48, badgePillX - (rtrX + 47) - 6) : Math.max(64, rtrW - 64));
        const rtrTitleClipId = `clip_rtr_title_${String(nodeId).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const rtrTitleClip = S.mk("clipPath", { id: rtrTitleClipId }, defs);
        S.mk("rect", { x: rtrX + 46, y: l.y + 4, width: titleMaxW, height: 22 }, rtrTitleClip);
        const tTitle = S.mk("text", {
          ...(isRoot ? { id: "topoGwTitleText" } : {}),
          x: rtrX + 47,
          y: l.y + 18.5,
          "clip-path": `url(#${rtrTitleClipId})`,
          style: `font-size:10.6px; font-weight:700; font-family:var(--font-family); fill:${isRoot ? _gwStatusCol : topoTheme.textMain}; letter-spacing:-0.015em;`
        }, chassisG);
        let apTitle = isRoot
          ? (_gwInternetOk ? 'Connected' : 'Disconnected')
          : (node.name || modeMeta.modelLabel);
        const maxTitleChars = Math.max(7, Math.floor(titleMaxW / 6.0));
        if (!isRoot && apTitle.length > maxTitleChars) apTitle = apTitle.substring(0, maxTitleChars - 1) + "…";
        tTitle.textContent = apTitle;

        // Core Gateway row 2: Ping readout (where IP used to be); Peer nodes: IP
        if (isRoot) {
          const pingLabel = _gwInternetOk
            ? (_gwPingMs ? `Ping ${_gwPingMs} ms` : 'Ping --')
            : 'No Internet';
          const tGwPing = S.mk("text", {
            id: "topoGwPingText",
            x: rtrX + 47,
            y: l.y + 31.5,
            style: `font-size:8.0px; font-weight:600; font-family:var(--font-mono); fill:${_gwInternetOk ? topoTheme.textDim : _gwStatusCol}; font-variant-numeric:tabular-nums;`
          }, chassisG);
          tGwPing.textContent = pingLabel;
        } else {
          const tIp = S.mk("text", {
            x: rtrX + 47,
            y: l.y + 31.5,
            style: `font-size:8.0px; font-weight:500; font-family:var(--font-mono); fill:${topoTheme.textDim}; font-variant-numeric:tabular-nums;`
          }, chassisG);
          const rtrRawIp = (node.ip || "--");
          const rtrIp = String(rtrRawIp).split(/[\s,]+/)[0].replace(/\/\d+$/, '');
          tIp.textContent = rtrIp;
        }

        // Core Gateway hero readout + live mini sparkline OR AP/Repeater semantic metric pills
        if (isRoot) {
          const spdG = S.mk("g", { class: "topo-router-combined-speed" }, chassisG);
          const heroSpdCol = isLight ? "#0f172a" : "#f8fafc";
          const tSpdVal = S.mk("text", {
            id: "rtrCombinedSpeed",
            x: rtrX + rtrW - 18,
            y: l.y + 19.5,
            "text-anchor": "end",
            style: `font-size:10.5px; font-weight:700; font-family:var(--font-mono); fill:${heroSpdCol}; letter-spacing:-0.02em; font-variant-numeric:tabular-nums;`
          }, spdG);
          const curSpd = (typeof getCombinedRouterSpeed === "function") ? getCombinedRouterSpeed() : "0.0 Mbps";
          tSpdVal.textContent = curSpd;

          const tRxTxVal = S.mk("text", {
            id: "rtrRxTxSpeed",
            x: rtrX + rtrW - 18,
            y: l.y + 31.8,
            "text-anchor": "end",
            style: `font-size:6.6px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textDim}; font-variant-numeric:tabular-nums;`
          }, spdG);
          tRxTxVal.textContent = formatCompactRxTxLine(window._currentRxMbps, window._currentTxMbps);

          // Lightweight mini sparkline between title column and throughput column
          const sparkW = rtrW >= 280 ? 48 : (rtrW >= 255 ? 36 : 24);
          const sparkH = 13;
          const sparkX = rtrX + rtrW - 92 - sparkW;
          const sparkY = l.y + 19.5;
          if (sparkX > rtrX + 124) {
            const sparkHist = Array.isArray(window._topoGwSparkHist) && window._topoGwSparkHist.length >= 2
              ? window._topoGwSparkHist
              : new Array(12).fill(Math.max(0.05, (Number(window._currentRxMbps) || 0) + (Number(window._currentTxMbps) || 0)));
            const maxS = Math.max(0.5, ...sparkHist);
            const stepS = sparkW / Math.max(1, sparkHist.length - 1);
            const ptsS = sparkHist.map((val, i) => [
              (sparkX + i * stepS).toFixed(1),
              (sparkY + sparkH - (Math.max(0, val) / maxS) * (sparkH - 2) - 1).toFixed(1)
            ]);
            const baseSY = (sparkY + sparkH).toFixed(1);
            S.mk("path", {
              id: "topoGwSparkArea",
              d: `M ${ptsS[0][0]} ${baseSY} L ${ptsS.map(p => `${p[0]} ${p[1]}`).join(" L ")} L ${ptsS[ptsS.length - 1][0]} ${baseSY} Z`,
              fill: "url(#topoGwSparkGrad)",
              "pointer-events": "none"
            }, spdG);
            S.mk("polyline", {
              id: "topoGwSparkLine",
              points: ptsS.map(p => `${p[0]},${p[1]}`).join(" "),
              "data-x": String(sparkX),
              "data-y": String(sparkY),
              "data-w": String(sparkW),
              "data-h": String(sparkH),
              fill: "none",
              stroke: _gwStatusCol,
              "stroke-width": 1.15,
              "stroke-linecap": "round",
              "stroke-linejoin": "round",
              "pointer-events": "none"
            }, spdG);
          }
        } else if (!isSwitch) {
          const hasCpu = node.cpu_pct !== undefined && node.cpu_pct !== null && Number.isFinite(Number(node.cpu_pct));
          const hasRam = node.ram_pct !== undefined && node.ram_pct !== null && Number.isFinite(Number(node.ram_pct));
          const hasTemp = node.temp_c !== undefined && node.temp_c !== null && Number(node.temp_c) > 0;
          const _hasNodeStats = prefs.showNodeStats !== false && (hasCpu || hasRam || hasTemp);
          if (rawNodeShort) {
            const bH = 13.5;
            const bY = _hasNodeStats ? (l.y + 7.5) : (l.y + 15);
            const bG = S.mk("g", { class: "topo-role-badge", style: "overflow:visible;" }, chassisG);
            S.mk("rect", {
              x: badgePillX, y: bY, width: badgePillW, height: bH, rx: 4.5, ry: 4.5,
              fill: _topoHexToRgba(topoTheme.edgeCyan, isLight ? 0.11 : 0.14),
              stroke: _topoHexToRgba(topoTheme.edgeCyan, isLight ? 0.30 : 0.32),
              "stroke-width": 0.7
            }, bG);
            S.mk("text", {
              x: badgePillX + badgePillW / 2,
              y: bY + 9.2,
              "text-anchor": "middle",
              style: `font-size:6.8px; font-weight:700; font-family:var(--font-mono); fill:${topoTheme.edgeCyan}; letter-spacing:0.05em;`
            }, bG).textContent = rawNodeShort;
          }
          if (_hasNodeStats) {
            const pillsG = S.mk("g", { class: "topo-lod-detail topo-node-stat-pills" }, chassisG);
            const pills = [];
            if (hasCpu) { const v = Math.round(Number(node.cpu_pct)); pills.push({ lbl: `CPU ${v}%`, col: _semanticPctColor(v) }); }
            if (hasRam) { const v = Math.round(Number(node.ram_pct)); pills.push({ lbl: `RAM ${v}%`, col: _semanticPctColor(v) }); }
            if (hasTemp) { const v = Math.round(Number(node.temp_c)); pills.push({ lbl: `${v}°C`, col: _semanticTempColor(v) }); }
            const pH = 13;
            const pY = l.y + 24.5;
            const pGap = 3.5;
            const pWidths = pills.map(p => Math.round(p.lbl.length * 4.05 + 10));
            const totalPW = pWidths.reduce((a, b) => a + b, 0) + Math.max(0, pills.length - 1) * pGap;
            let px = rtrX + rtrW - 12 - totalPW;
            const minSafeX = rtrX + 108;
            const compactMode = px < minSafeX;
            const renderPills = compactMode
              ? pills.map(p => ({ lbl: p.lbl.replace('CPU ', 'C').replace('RAM ', 'R'), col: p.col }))
              : pills;
            const rWidths = renderPills.map(p => Math.round(p.lbl.length * 3.85 + 8));
            const rTotal = rWidths.reduce((a, b) => a + b, 0) + Math.max(0, renderPills.length - 1) * pGap;
            px = rtrX + rtrW - 12 - rTotal;
            renderPills.forEach((p, idx) => {
              const pw = rWidths[idx];
              if (px < rtrX + 94) { px += pw + pGap; return; }
              S.mk("rect", {
                x: px, y: pY, width: pw, height: pH, rx: 4.5, ry: 4.5,
                fill: _topoHexToRgba(p.col, isLight ? 0.12 : 0.14),
                stroke: _topoHexToRgba(p.col, isLight ? 0.30 : 0.30),
                "stroke-width": 0.65
              }, pillsG);
              S.mk("text", {
                x: px + pw / 2, y: pY + 8.9, "text-anchor": "middle",
                style: `font-size:6.1px; font-weight:700; font-family:var(--font-mono); fill:${p.col}; font-variant-numeric:tabular-nums;`
              }, pillsG).textContent = p.lbl;
              px += pw + pGap;
            });
          }
        }

        // Realtime hardware RGB LED orb on root router header (small & inset clear of curved corner!); small dot on peer nodes
        if (isRoot) {
          const _rawHwLeds = Array.isArray(window._lastHwLeds) && window._lastHwLeds.length
            ? window._lastHwLeds
            : (Array.isArray(window._lastHwSnap?.leds) ? window._lastHwSnap.leds : null);
          const _ledSt = !_gwInternetOk
            ? { col: isLight ? "#e11d48" : "#fb7185", glow: "rgba(244,63,94,0.45)", label: "Internet Disconnected", anyBlink: true }
            : ((_rawHwLeds && _rawHwLeds.length)
              ? computeRgbLedState(_rawHwLeds)
              : { col: isNodeOnline ? "#10b981" : (isLight ? "#94a3b8" : "#52525b"), glow: isNodeOnline ? "rgba(16,185,129,0.42)" : "rgba(100,116,139,0.2)", label: isNodeOnline ? "Online" : "Offline", anyBlink: false });
          const _ledCx = rtrX + rtrW - 12.5;
          const _ledCy = l.y + 12.5;
          const _shouldBlink = !!_ledSt.anyBlink && !_isTopoMotionDisabled();
          const _ledGlow = S.mk("circle", {
            id: "topoRootHwLedGlow",
            cx: _ledCx,
            cy: _ledCy,
            r: 3.1,
            fill: _ledSt.glow,
            opacity: "0.28"
          }, chassisG);
          const _ledOrb = S.mk("circle", {
            id: "topoRootHwLedOrb",
            cx: _ledCx,
            cy: _ledCy,
            r: 1.75,
            fill: _ledSt.col,
            stroke: isLight ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.24)",
            "stroke-width": 0.45
          }, chassisG);
          const _ledTitle = S.mk("title", { id: "topoRootHwLedTitle" }, _ledOrb);
          _ledTitle.textContent = _ledSt.anyBlink ? `Router LED: ${_ledSt.label} · Pulse` : `Router LED: ${_ledSt.label}`;
          if (_shouldBlink) {
            S.mk("animate", { attributeName: "opacity", values: "1;0.24;1", dur: "1.1s", repeatCount: "indefinite" }, _ledOrb);
            S.mk("animate", { attributeName: "opacity", values: "0.42;0.08;0.42", dur: "1.1s", repeatCount: "indefinite" }, _ledGlow);
          }
        } else {
          S.mk("circle", {
            cx: rtrX + rtrW - 10.5,
            cy: l.y + 14.2,
            r: 1.5,
            fill: isNodeOnline ? "#10b981" : (isLight ? "#64748b" : "#475569")
          }, chassisG);
        }

        // Chassis Divider Line
        S.mk("line", {
          x1: rtrX,
          y1: l.y + headerH,
          x2: rtrX + rtrW,
          y2: l.y + headerH,
          stroke: topoTheme.cardBorderIdle,
          "stroke-width": 1.0
        }, chassisG);

        // Authentic Hardware Port Bay (RJ45 8-pin jacks with Link + Blinking TX/RX LEDs, USB 3.0 receptacle, Wi-Fi slot)
        const slots = computeNodeInterfaceSlots(node, isPhone);
        const numSlots = slots.length;
        const bayPad = 6;
        const socketGap = 4;
        const socketW = Math.floor((rtrW - bayPad * 2 - (numSlots - 1) * socketGap) / numSlots);
        const socketH = 34;
        const socketY = l.y + headerH + 4;
        const socketMap = new Map();

        slots.forEach((slot, sIdx) => {
          const socketX = rtrX + bayPad + sIdx * (socketW + socketGap);
          const socketCenterX = socketX + socketW / 2;
          const socketBottomY = socketY + socketH;
          const isLan = slot.type === 'lan';
          const isConnected = isLan ? (slot.role !== 'empty' && (slot.role !== 'uplink' || slot.port?.link_up !== false)) : (slot.count > 0);
          const childCount = isLan ? computeSubtreeClientCount(slot.child) : slot.count;

          slot.socketCenterX = socketCenterX;
          slot.socketBottomY = socketBottomY;
          if (isLan && slot.port) {
            socketMap.set(slot.port.id, slot);
          } else if (slot.type === 'usb') {
            socketMap.set('root-usb', slot);
            if (isRoot) {
              rootUsbSocketPos = { baseCx: socketCenterX, cx: socketCenterX, by: socketBottomY, rightEdge: rtrX + rtrW, rtrBottom: l.y + rtrH, rtrMidY: l.y + rtrH / 2 };
            }
          } else if (!isLan) {
            socketMap.set('wifi', slot);
          }

          const isUsb = (slot.type === 'usb');
          const isWan = (slot.type === 'wan');
          const isWanSlot = isWan || (isRoot && /^WAN\b/i.test(slot.label || ''));
          const isWifiBackhaulSlot = isLan && (slot.port?.link_type === 'wifi_backhaul' || String(slot.port?.id || '').includes('wmesh'));
          let isWanPortUp = false;
          if (isWanSlot) {
            const wanTel = resolveRootWanPortTelemetry(node, window._lastDataCache);
            isWanPortUp = isWan ? wanTel.link_up : (wanTel.remap_up || slot.port?.status === 'up' || slot.port?.link_up === true);
          }
          const isSlotActive = isWanSlot ? (isWanPortUp || (!isWan && isConnected)) : (isUsb ? !!slot.connected : isConnected);
          const portSpeedNum = Number(slot.port?.speed_mbps || slot.child?.speed_mbps || (isUsb && isSlotActive && isUsb3 ? 5000 : 0) || 0);
          const isHighSpeedPort = isSlotActive && (portSpeedNum >= 1000 || (isWanSlot && isUsbActiveWan && isUsb3));
          const isWifiPort = (!isLan && !isWan && !isUsb) || isWifiBackhaulSlot;
          const ledCol = !isSlotActive
            ? topoTheme.edgeSlate
            : (isWifiPort
              ? topoTheme.edgeCyan
              : (isHighSpeedPort || (isWanSlot && isSlotActive)
                ? topoTheme.edgeAmber
                : topoTheme.edgeEmerald));
          const portTargetNodeId = isLan && slot.child
            ? (slot.child.id || slot.child.ip || slot.child.mac || '')
            : (isWifiPort && !isWifiBackhaulSlot && slot.count > 0
              ? `${node.id}-wifi-clients`
              : (isUsb && isRoot && (l.children || []).find(ch => ch.type === 'usb_hub' || ch.type === 'usb_storage')?.child?.id || ''));

          const sockG = S.mk("g", {
            class: `topo-socket-box ${isSlotActive ? 'is-up' : 'is-idle'}`,
            "data-port-id": `${nodeId}::${slot.port?.id || slot.type || sIdx}`,
            style: "cursor:pointer;"
          }, chassisG);
          const _portLinkSpeedLabel = isUsb
            ? (isSlotActive ? (realLinkSpd > 0 ? `${usbWireSpeed} (${isUsb3 ? 'USB 3.0' : 'USB 2.0'})` : (isUsb3 ? 'USB 3.0' : 'USB 2.0')) : 'Disconnected')
            : (isWifiPort
              ? (isSlotActive ? `${slot.count || 1} wireless client${(slot.count || 1) === 1 ? '' : 's'}` : 'No clients')
              : (portSpeedNum >= 1000
                ? `${(portSpeedNum / 1000).toFixed(portSpeedNum % 1000 === 0 ? 0 : 1)} Gbps`
                : (portSpeedNum > 0 ? `${Math.round(portSpeedNum)} Mbps` : (isSlotActive ? 'Active' : 'Unplugged'))));
          const _portChildObj = slot.child || (isWanSlot && isRoot ? { name: 'WAN Uplink', ip: d.network?.wan_ip || '' } : null);
          const _portMeta = {
            label: slot.label || (isWan ? 'WAN' : (isLan ? `LAN ${slot.idx + 1}` : (isUsb ? 'USB' : 'Wi-Fi'))),
            status: isSlotActive ? 'Connected' : 'Inactive',
            badge: isSlotActive ? (isHighSpeedPort ? 'HIGH' : (isWifiPort ? 'RF' : 'UP')) : 'DOWN',
            active: isSlotActive,
            ledCol,
            speed: _portLinkSpeedLabel,
            targetName: _portChildObj ? (_portChildObj.name ? resolveDeviceDisplayName(_portChildObj) : '') : (isUsb && isSlotActive ? (d.usb_devices?.[0]?.model || d.mobile?.model || 'USB Device') : ''),
            ip: _portChildObj?.ip ? String(_portChildObj.ip).split(/[\s,]+/)[0].replace(/\/\d+$/, '') : '',
            mac: _portChildObj?.mac || ''
          };
          sockG.addEventListener('mouseenter', (ev) => {
            if (portTargetNodeId) _applyTopoFocus({ nodeId, portOnlyTarget: portTargetNodeId });
            else if ((isWanSlot || (isUsb && usbWanCableSpec)) && isRoot && isSlotActive) _applyTopoFocus({ edgeFrom: 'wan-uplink', edgeTo: 'root' });
            _showPortTooltip(ev, _portMeta);
          });
          sockG.addEventListener('mouseleave', () => {
            _hidePortTooltip();
            _clearTopoFocus();
          });
          sockG.onclick = (e) => {
            e.stopPropagation();
            _hidePortTooltip();
            if (isUsb) {
              const curD = window._lastDataCache || {};
              const hasHub = !!(curD.usb_hub && curD.usb_hub.connected);
              showTopoNodeDetail(hasHub ? { type: 'hub', ...curD.usb_hub } : { type: 'storage', ...(curD.usb_storage || {}) }, true, e);
              return;
            }
            if (!isLan && !isWan) {
              window._topoWifiExpanded[node.id] = (window._topoWifiExpanded[node.id] === undefined) ? false : !window._topoWifiExpanded[node.id];
              buildUsbBwSvg();
              if (!window._topoUserInteracted) setTimeout(fitTopologyToScreen, 60);
              return;
            }
            showTopoNodeDetail(slot.port || slot, true, e);
          };

          // Minimal recessed rounded slot
          S.mk("rect", {
            class: "topo-port-slot-bg",
            x: socketX,
            y: socketY,
            width: socketW,
            height: socketH,
            rx: 6,
            ry: 6,
            fill: isSlotActive ? _topoHexToRgba(ledCol, isLight ? 0.065 : 0.09) : topoTheme.slotBg,
            stroke: isSlotActive ? _topoHexToRgba(ledCol, isLight ? 0.30 : 0.34) : topoTheme.slotBorder,
            "stroke-width": isSlotActive ? 0.95 : 0.75
          }, sockG);

          // Small LED indicator dot inset cleanly inside port slot
          if (isSlotActive) {
            S.mk("circle", {
              cx: socketX + socketW - 5.8,
              cy: socketY + 5.8,
              r: 2.5,
              fill: ledCol,
              opacity: isLight ? "0.24" : "0.30"
            }, sockG);
          }
          S.mk("circle", {
            cx: socketX + socketW - 5.8,
            cy: socketY + 5.8,
            r: 1.35,
            class: (isSlotActive && (isLan || isWan || isUsb)) ? (sIdx % 2 === 0 ? "topo-led-txrx" : "topo-led-txrx-alt") : "",
            fill: ledCol
          }, sockG);

          const sLbl = slot.label || (isWan ? 'WAN' : (isLan ? `LAN ${slot.idx + 1}` : 'Wi-Fi'));
          const portFontPx = numSlots >= 7 ? '4.8px' : '5.5px';
          const iconCol = isSlotActive ? ledCol : topoTheme.textMuted;
          const iconCy = socketY + 14.5;

          if (isWifiPort) {
            S.mk("circle", { cx: socketCenterX, cy: iconCy + 2.8, r: 1.25, fill: iconCol }, sockG);
            S.mk("path", { d: `M ${socketCenterX - 3.6} ${iconCy + 0.3} a 5.1 5.1 0 0 1 7.2 0`, fill: "none", stroke: iconCol, "stroke-width": 1.2, "stroke-linecap": "round" }, sockG);
            S.mk("path", { d: `M ${socketCenterX - 6.1} ${iconCy - 2.3} a 8.4 8.4 0 0 1 12.2 0`, fill: "none", stroke: iconCol, "stroke-width": 1.15, "stroke-linecap": "round" }, sockG);
          } else if (isUsb) {
            S.mk("line", { x1: socketCenterX, y1: iconCy + 4.2, x2: socketCenterX, y2: iconCy - 4.0, stroke: iconCol, "stroke-width": 1.2, "stroke-linecap": "round" }, sockG);
            S.mk("circle", { cx: socketCenterX, cy: iconCy + 4.4, r: 1.35, fill: iconCol }, sockG);
            S.mk("path", { d: `M ${socketCenterX - 1.6} ${iconCy - 2.6} L ${socketCenterX} ${iconCy - 4.8} L ${socketCenterX + 1.6} ${iconCy - 2.6}`, fill: "none", stroke: iconCol, "stroke-width": 1.05, "stroke-linecap": "round", "stroke-linejoin": "round" }, sockG);
            S.mk("path", { d: `M ${socketCenterX} ${iconCy + 1.2} L ${socketCenterX - 3.4} ${iconCy - 0.8} L ${socketCenterX - 3.4} ${iconCy - 2.5}`, fill: "none", stroke: iconCol, "stroke-width": 1.0, "stroke-linecap": "round", "stroke-linejoin": "round" }, sockG);
            S.mk("path", { d: `M ${socketCenterX} ${iconCy + 0.1} L ${socketCenterX + 3.4} ${iconCy - 1.4} L ${socketCenterX + 3.4} ${iconCy - 2.8}`, fill: "none", stroke: iconCol, "stroke-width": 1.0, "stroke-linecap": "round", "stroke-linejoin": "round" }, sockG);
            S.mk("circle", { cx: socketCenterX - 3.4, cy: iconCy - 3.0, r: 0.9, fill: iconCol }, sockG);
            S.mk("rect", { x: socketCenterX + 2.5, y: iconCy - 4.1, width: 1.8, height: 1.8, rx: 0.3, fill: iconCol }, sockG);
          } else {
            const ew = Math.min(13, Math.max(10, socketW - 14));
            const ex = socketCenterX - ew / 2;
            const ey = iconCy - 4.4;
            const eh = 8.8;
            const nw = Math.max(4, ew * 0.42);
            const nx = socketCenterX - nw / 2;
            S.mk("path", {
              d: `M ${ex} ${ey + 1.8} L ${nx} ${ey + 1.8} L ${nx} ${ey} L ${nx + nw} ${ey} L ${nx + nw} ${ey + 1.8} L ${ex + ew} ${ey + 1.8} L ${ex + ew} ${ey + eh} L ${ex} ${ey + eh} Z`,
              fill: "none",
              stroke: iconCol,
              "stroke-width": 1.15,
              "stroke-linejoin": "round"
            }, sockG);
            [-2.2, 0, 2.2].forEach(dx => {
              S.mk("line", { x1: socketCenterX + dx, y1: ey + eh - 3.1, x2: socketCenterX + dx, y2: ey + eh - 1.3, stroke: iconCol, "stroke-width": 1.0, "stroke-linecap": "round" }, sockG);
            });
          }

          S.mk("text", {
            x: socketCenterX,
            y: socketY + 29.5,
            "text-anchor": "middle",
            style: `font-size:${portFontPx}; font-weight:700; font-family:var(--font-mono); fill:${isSlotActive ? topoTheme.textMain : topoTheme.textMuted};`
          }, sockG).textContent = isUsb ? 'USB' : (isWifiPort && !isWifiBackhaulSlot ? 'Wi-Fi' : sLbl);
        });

        if (isCollapsed) return;

        const hasRootUsbOutgoing = isRoot && (l.children || []).some(ch => ch.type === 'usb_hub' || ch.type === 'usb_storage');
        const dualUsbPort = !!(isRoot && usbWanCableSpec && hasRootUsbOutgoing);
        if (dualUsbPort && rootUsbSocketPos) {
          rootUsbSocketPos.cx = rootUsbSocketPos.baseCx + 6;
        }
        // Render Children Edges and Child Subtrees using collision-free sweep-line track allocator
        const children = l.children || [];
        const baseStartY = (isRoot && usbWanCableSpec) ? (l.y + rtrH + TOPO_USB_WAN_TOP_STUB) : (l.y + rtrH + TOPO_TOP_STUB);
        const childBaseMeta = children.map((c, idx) => {
          let sx = rtrX + rtrW / 2;
          let sy = socketY + socketH;
          let cx = 0;
          let cy = 0;
          if (c.type === 'lan') {
            const s = socketMap.get(c.port.id);
            if (s) { sx = s.socketCenterX; sy = s.socketBottomY; }
            cx = c.child._layout.centerX;
            cy = c.child._layout.topY;
          } else if (c.type === 'wifi_cluster') {
            const s = socketMap.get('wifi');
            if (s) { sx = s.socketCenterX; sy = s.socketBottomY; }
            cx = _getWifiClusterGeometry(c, sx).spineX;
            cy = c.topY;
          } else if (c.type === 'usb_hub' || c.type === 'usb_storage') {
            const s = socketMap.get('root-usb');
            if (s) {
              sx = s.socketCenterX - (dualUsbPort ? 6 : 0);
              sy = s.socketBottomY;
            }
            cx = c.child._layout.centerX;
            cy = c.child._layout.topY;
          }
          return { idx, sx, sy, cx, cy };
        });
        const trackAlloc = _allocateEdgeTracks(childBaseMeta, baseStartY, TOPO_MIN_TRACK_GAP);
        const laneYByIdx = trackAlloc.laneYByIdx;

        // Render wireless backhaul nodes AFTER wifi_cluster so backhaul cables can originate directly from the matching 2.4G / 5G band pill!
        const _bandAnchors = new Map();
        const _orderedChildren = children.map((c, edgeIdx) => ({ c, edgeIdx })).sort((a, b) => {
          const aBh = (a.c.type === 'lan' && a.c.port?.link_type === 'wifi_backhaul') ? 1 : 0;
          const bBh = (b.c.type === 'lan' && b.c.port?.link_type === 'wifi_backhaul') ? 1 : 0;
          return aBh - bBh;
        });
        _orderedChildren.forEach(({ c, edgeIdx }) => {
          let socketCenterX = rtrX + rtrW / 2;
          let socketBottomY = socketY + socketH;
          let conduitColor = nodeLayerColor;
          let childX = 0;
          let childY = 0;
          let childNodeId = '';
          let backhaulBandKey = '';
          let backhaulCh = 0;

          if (c.type === 'lan') {
            const isBh = !!(c.port && c.port.link_type === 'wifi_backhaul');
            if (isBh) {
              backhaulBandKey = _classifyWifiBand({ ...(c.child || {}), ...(c.port || {}) }, '5');
              backhaulCh = _resolveWifiBandChannel(node, backhaulBandKey, [c.port, c.child]);
              const bAnchor = _bandAnchors.get(backhaulBandKey);
              const wifiSock = socketMap.get('wifi') || socketMap.get(c.port.id);
              if (bAnchor) {
                socketCenterX = bAnchor.x;
                socketBottomY = bAnchor.y;
              } else if (wifiSock) {
                socketCenterX = wifiSock.socketCenterX;
                socketBottomY = wifiSock.socketBottomY;
              }
              conduitColor = backhaulBandKey === '5' ? topoTheme.edgeCyan : (isLight ? '#0f766e' : '#2dd4bf');
            } else {
              const sock = socketMap.get(c.port.id);
              if (sock) {
                socketCenterX = sock.socketCenterX;
                socketBottomY = sock.socketBottomY;
              }
              const cSpd = Number(c.port?.speed_mbps || c.child?.speed_mbps || 0);
              conduitColor = cSpd >= 1000 ? topoTheme.edgeAmber : topoTheme.edgeEmerald;
            }
            childX = c.child._layout.centerX;
            childY = c.child._layout.topY;
            childNodeId = c.child.id || c.child.ip || c.child.mac || 'lan-child';
          } else if (c.type === 'wifi_cluster') {
            const sock = socketMap.get('wifi');
            if (sock) {
              socketCenterX = sock.socketCenterX;
              socketBottomY = sock.socketBottomY;
            }
            conduitColor = topoTheme.edgeCyan;
            childX = _getWifiClusterGeometry(c, socketCenterX).spineX;
            childY = c.topY;
            childNodeId = `${node.id}-wifi-clients`;
          } else if (c.type === 'usb_hub' || c.type === 'usb_storage') {
            const sock = socketMap.get('root-usb');
            if (sock) {
              socketCenterX = sock.socketCenterX - (dualUsbPort ? 6 : 0);
              socketBottomY = sock.socketBottomY;
            }
            conduitColor = (c.type === 'usb_hub') ? (isUsb3 ? topoTheme.edgeAmber : topoTheme.edgeCyan) : topoTheme.edgeViolet;
            childX = c.child._layout.centerX;
            childY = c.child._layout.topY;
            childNodeId = c.child.id || 'usb-child';
          }

          const rawMidY = laneYByIdx.get(edgeIdx) ?? (socketBottomY + (childY - socketBottomY) * 0.55);
          const midY = (c.type === 'lan' && c.port?.link_type === 'wifi_backhaul' && _bandAnchors.has(backhaulBandKey))
            ? Math.max(socketBottomY + 8, Math.min(childY - 22, rawMidY))
            : rawMidY;
          const dConduit = makeTopoEdgePath(socketCenterX, socketBottomY, childX, childY, midY, prefs.lineStyle);

          const isChildOnline = (c.type === 'wifi_cluster') ? (c.clients.length > 0) : (c.child.status !== 'offline');
          const isWirelessEdge = (c.type === 'wifi_cluster') || (c.port && c.port.link_type === 'wifi_backhaul');
          const edgeLiveMbps = c.type === 'wifi_cluster'
            ? c.clients.reduce((sum, wc) => sum + getDeviceSpeedMbps(wc.ip), 0)
            : (getDeviceSpeedMbps(c.child?.ip) || (c.port?.link_type === 'wifi_backhaul' ? Math.max(0.2, (Number(window._currentRxMbps) || 0) * 0.35) : 0));

          if (c.type !== 'wifi_cluster') {
            _registerFocusEdge(nodeId, childNodeId);
            const dropGap = childY - midY;
            const pillCx = dropGap >= 20 ? childX : (socketCenterX + childX) / 2;
            const pillCy = dropGap >= 20 ? (childY - 12.5) : midY;
            if (isWirelessEdge) {
              const rfColor = conduitColor || topoTheme.edgeCyan;
              if (isChildOnline && !isLight && _qCaps.allowGlow && (prefs.animMode === 'glow' || prefs.animMode === 'flowing')) {
                S.mk("path", {
                  class: isLayerDimmed ? 'topo-dimmed' : '',
                  "data-edge-from": nodeId,
                  "data-edge-to": childNodeId,
                  d: dConduit,
                  stroke: rfColor,
                  "stroke-width": 4.2,
                  fill: "none",
                  style: "opacity:0.11;"
                }, edgeGlowsLayer);
              }
              S.mk("path", {
                class: `base topo-wifi-line ${isLayerDimmed ? 'topo-dimmed' : ''}`,
                "data-edge-from": nodeId,
                "data-edge-to": childNodeId,
                ...(c.child?.ip ? { "data-live-ip": c.child.ip, "data-link-cap": String(Number(c.port?.speed_mbps || c.child?.speed_mbps || 0)) } : {}),
                d: dConduit,
                stroke: isChildOnline ? rfColor : topoTheme.edgeSlate,
                "stroke-width": isChildOnline ? calcSpeedFlowWidth(edgeLiveMbps, isLight, Number(c.port?.speed_mbps || c.child?.speed_mbps || 0)).toFixed(2) : (isLight ? 1.5 : 1.3),
                fill: "none",
                style: isChildOnline ? (isLight ? "opacity:0.94;" : "opacity:0.92;") : "opacity:0.38; stroke-dasharray:4 3;"
              }, edgeBaseLayer);
              _addEdgeHit(dConduit, nodeId, childNodeId);
              if (isChildOnline && prefs.animMode === 'flowing') {
                _addEdgeFlowBeads(edgeFlowLayer, dConduit, rfColor, { r: 2.0, opacity: isLight ? 0.88 : 0.96, coreColor: isLight ? '#ffffff' : '#f0f9ff', speedMbps: edgeLiveMbps, edgeFrom: nodeId, edgeTo: childNodeId });
                _addEdgeFlowBeads(edgeFlowLayer, dConduit, topoTheme.edgeEmerald, { reverse: true, r: 1.7, delay: '-0.55s', opacity: isLight ? 0.82 : 0.9, coreColor: '#ffffff', speedMbps: edgeLiveMbps, edgeFrom: nodeId, edgeTo: childNodeId });
              }
              // Show band/channel capsule only when Wi-Fi Band Split toggle is ON
              if (prefs.showWifiBands && !_bandAnchors.has(backhaulBandKey)) {
                const bhBandLbl = backhaulBandKey === '5'
                  ? (backhaulCh ? `5G · Ch ${backhaulCh}` : '5 GHz')
                  : (backhaulCh ? `2.4G · Ch ${backhaulCh}` : '2.4 GHz');
                _renderLinkCapsule((socketCenterX + childX) / 2, midY, bhBandLbl, rfColor, isLayerDimmed, nodeId, childNodeId, 'topo-band-pill');
              }
              renderEdgeSpeedPill(pillCx, pillCy, c, rfColor, isLayerDimmed, nodeId, childNodeId);
            } else {
              if (isChildOnline && !isLight && _qCaps.allowGlow && (prefs.animMode === 'glow' || prefs.animMode === 'flowing')) {
                S.mk("path", {
                  class: isLayerDimmed ? 'topo-dimmed' : '',
                  "data-edge-from": nodeId,
                  "data-edge-to": childNodeId,
                  d: dConduit,
                  stroke: conduitColor,
                  "stroke-width": 4.2,
                  fill: "none",
                  style: "opacity:0.10;"
                }, edgeGlowsLayer);
              }
              S.mk("path", {
                class: `base ${isLayerDimmed ? 'topo-dimmed' : ''}`,
                "data-edge-from": nodeId,
                "data-edge-to": childNodeId,
                ...(c.child?.ip ? { "data-live-ip": c.child.ip, "data-link-cap": String(Number(c.port?.speed_mbps || c.child?.speed_mbps || 0)) } : {}),
                d: dConduit,
                stroke: isChildOnline ? conduitColor : topoTheme.edgeSlate,
                "stroke-width": isChildOnline ? calcSpeedFlowWidth(edgeLiveMbps, isLight, Number(c.port?.speed_mbps || c.child?.speed_mbps || 0)).toFixed(2) : (isLight ? 1.5 : 1.3),
                fill: "none",
                style: isChildOnline ? (isLight ? "opacity:0.94;" : "opacity:0.90;") : "opacity:0.38; stroke-dasharray:4 3;"
              }, edgeBaseLayer);
              _addEdgeHit(dConduit, nodeId, childNodeId);
              if (prefs.showAnchors !== false && isChildOnline) {
                S.mk("circle", { "data-edge-from": nodeId, "data-edge-to": childNodeId, cx: socketCenterX, cy: socketBottomY, r: 1.7, fill: conduitColor, opacity: 0.85 }, edgeAnchorsLayer);
                S.mk("circle", { "data-edge-from": nodeId, "data-edge-to": childNodeId, cx: childX, cy: childY, r: 1.7, fill: conduitColor, opacity: 0.85 }, edgeAnchorsLayer);
              }
              if (isChildOnline && prefs.animMode === 'flowing') {
                _addEdgeFlowBeads(edgeFlowLayer, dConduit, conduitColor, { r: 2.0, opacity: isLight ? 0.88 : 0.96, coreColor: '#ffffff', speedMbps: edgeLiveMbps, edgeFrom: nodeId, edgeTo: childNodeId });
                _addEdgeFlowBeads(edgeFlowLayer, dConduit, isLight ? '#0284c7' : '#38bdf8', { reverse: true, r: 1.7, delay: '-0.55s', opacity: isLight ? 0.82 : 0.9, coreColor: '#ffffff', speedMbps: edgeLiveMbps, edgeFrom: nodeId, edgeTo: childNodeId });
              }
              renderEdgeSpeedPill(pillCx, pillCy, c, conduitColor, isLayerDimmed, nodeId, childNodeId);
            }
          }

          // Render Child Content
          if (c.type === 'lan' || c.type === 'usb_hub' || c.type === 'usb_storage') {
            const cId = c.child.id || c.child.ip || c.child.mac || 'child';
            const parentUp = _nodeUpPts.get(nodeId) || [[rtrX + rtrW / 2, l.y]];
            _nodeUpPts.set(cId, [
              [childX, childY],
              [childX, midY],
              [socketCenterX, midY],
              [socketCenterX, socketBottomY],
              [socketCenterX, l.y + headerH / 2],
              ...parentUp
            ]);
            if (c.child && (!c.child.children || c.child.children.length === 0) && c.child.type !== 'ap' && c.child.type !== 'router' && c.child.type !== 'mesh_node' && c.child.type !== 'switch' && c.child.type !== 'repeater') {
              const lcIp = String(c.child.ip || '').split(/[\s,]+/)[0].replace(/\/\d+$/, '').trim();
              const lcMac = String(c.child.mac || '').toLowerCase().trim();
              if (c.child.status !== 'offline' && (lcIp || lcMac)) {
                _clientFlowRoutes.push({
                  ip: lcIp,
                  mac: lcMac,
                  color: getTopoDeviceColor(c.child, isLight),
                  cardBox: c.child._layout ? { x: c.child._layout.x, y: c.child._layout.y, w: c.child._layout.w || 130, h: c.child._layout.h || 42 } : null,
                  pts: _nodeUpPts.get(cId)
                });
              }
            }
            renderLayeredNode(c.child);
          } else if (c.type === 'wifi_cluster') {
            const parentUpWifi = _nodeUpPts.get(nodeId) || [[rtrX + rtrW / 2, l.y]];
            const wifiSockX = socketCenterX;
            const wifiSockY = socketBottomY;
            const wifiGeom = _getWifiClusterGeometry(c, wifiSockX);
            const clientCardW = wifiGeom.cardW;
            const wcX = wifiGeom.wcX;
            const spineX = wifiGeom.spineX;
            const endX = wifiGeom.cardEntryX;
            const stubDir = wifiGeom.enterFromRight ? -1 : 1;
            const wifiCol = themeColors.wifi;
            const startListY = c.topY;
            const wcH = 34;

            globalMinX = Math.min(globalMinX, Math.min(wifiGeom.clusterLeft, wcX, spineX) - 8);
            globalMaxX = Math.max(globalMaxX, Math.max(wifiGeom.clusterRight, wcX + clientCardW, spineX) + 8);
            globalMaxY = Math.max(globalMaxY, c.topY + c.totalH + 14);

            const wifiActiveLayer = (window._topoActiveLayer || 'all').toLowerCase();
            const isWifiDimmed = (wifiActiveLayer === 'l1' || wifiActiveLayer === 'l2');
            const hasOnlineWifi = c.clients.some(wc => wc.status !== 'offline');
            const wifiRows = Array.isArray(c.wifiRows) && c.wifiRows.length > 0
              ? c.wifiRows
              : _buildWifiClusterRows(node, c.clients).rows;
            const firstRow = wifiRows[0] || { relY: 0, rowH: wcH };
            const lastRow = wifiRows[wifiRows.length - 1] || { relY: 0, rowH: wcH };
            const firstWcMidY = startListY + firstRow.relY + firstRow.rowH / 2;
            const lastWcMidY = startListY + lastRow.relY + lastRow.rowH / 2;
            const spineEndY = lastWcMidY - 6;

            // Single clean trunk from Wi-Fi port via allocated track midY to vertical spine strictly inside cluster subtreeW
            let trunkD = '';
            if (prefs.lineStyle === 'bezier') {
              const entryD = makeTopoEdgePath(wifiSockX, wifiSockY, spineX, firstWcMidY - 6, midY, 'bezier');
              trunkD = wifiRows.length > 1
                ? `${entryD} L ${spineX.toFixed(1)} ${spineEndY.toFixed(1)}`
                : entryD;
            } else {
              const trunkPts = Math.abs(spineX - wifiSockX) < 1
                ? [[wifiSockX, wifiSockY], [spineX, spineEndY]]
                : [[wifiSockX, wifiSockY], [wifiSockX, midY], [spineX, midY], [spineX, spineEndY]];
              trunkD = _ptsToRoundedD(trunkPts, 8);
            }
            const trunkStroke = hasOnlineWifi ? topoTheme.edgeCyan : topoTheme.edgeSlate;
            _registerFocusEdge(nodeId, childNodeId);
            if (hasOnlineWifi && !isLight && _qCaps.allowGlow && (prefs.animMode === 'glow' || prefs.animMode === 'flowing')) {
              S.mk("path", {
                class: isWifiDimmed ? 'topo-dimmed' : '',
                "data-edge-from": nodeId,
                "data-edge-to": childNodeId,
                d: trunkD,
                stroke: trunkStroke,
                "stroke-width": 4.0,
                fill: "none",
                style: "opacity:0.10;"
              }, edgeGlowsLayer);
            }
            S.mk("path", {
              class: `base topo-wifi-line ${isWifiDimmed ? 'topo-dimmed' : ''}`,
              "data-edge-from": nodeId,
              "data-edge-to": childNodeId,
              d: trunkD,
              stroke: trunkStroke,
              "stroke-width": hasOnlineWifi ? (isLight ? 1.8 : 1.5) : 1.25,
              fill: "none",
              style: hasOnlineWifi ? (isLight ? "opacity:0.94;" : "opacity:0.90;") : "opacity:0.38; stroke-dasharray:4 3;"
            }, edgeBaseLayer);
            _addEdgeHit(trunkD, nodeId, childNodeId);
            if (prefs.showAnchors !== false && hasOnlineWifi) {
              S.mk("circle", { "data-edge-from": nodeId, "data-edge-to": childNodeId, cx: wifiSockX, cy: wifiSockY, r: 1.9, fill: trunkStroke, opacity: 0.85 }, edgeAnchorsLayer);
            }
            if (hasOnlineWifi && prefs.animMode === 'flowing') {
              _addEdgeFlowBeads(edgeFlowLayer, trunkD, trunkStroke, { r: 1.95, opacity: isLight ? 0.86 : 0.94, coreColor: isLight ? '#ffffff' : '#f0f9ff', speedMbps: edgeLiveMbps, edgeFrom: nodeId, edgeTo: childNodeId });
              _addEdgeFlowBeads(edgeFlowLayer, trunkD, topoTheme.edgeEmerald, { reverse: true, r: 1.65, delay: '-0.55s', opacity: isLight ? 0.8 : 0.9, coreColor: '#ffffff', speedMbps: edgeLiveMbps, edgeFrom: nodeId, edgeTo: childNodeId });
            }

            let _prevWcDevColor = '';
            wifiRows.forEach((rowItem, wIdx) => {
              const rowH = rowItem.rowH || wcH;
              const wcY = startListY + (rowItem.relY != null ? rowItem.relY : wIdx * 42);
              const wcW = clientCardW;
              const wcMidY = wcY + rowH / 2;
              const isLastWc = (wIdx === wifiRows.length - 1);
              const stubD = isLastWc
                ? `M ${spineX.toFixed(1)} ${(wcMidY - 6).toFixed(1)} Q ${spineX.toFixed(1)} ${wcMidY.toFixed(1)} ${(spineX + stubDir * 6).toFixed(1)} ${wcMidY.toFixed(1)} L ${endX.toFixed(1)} ${wcMidY.toFixed(1)}`
                : `M ${spineX.toFixed(1)} ${wcMidY.toFixed(1)} L ${endX.toFixed(1)} ${wcMidY.toFixed(1)}`;

              if (rowItem.kind === 'band_hdr') {
                const is5g = rowItem.band === '5';
                const bandCol = is5g ? topoTheme.edgeCyan : (isLight ? '#0f766e' : '#2dd4bf');
                const bandW = Math.min(wcW, Math.max(76, Math.ceil(rowItem.label.length * 4.9 + 20)));
                const bandX = wifiGeom.enterFromRight ? (endX - bandW) : wcX;
                const bandNodeId = `${node.id}-band-${is5g ? '5g' : '2g'}`;
                _registerFocusEdge(childNodeId, bandNodeId);
                // Store anchor point so any wireless repeater on this exact band branches directly from this pill!
                _bandAnchors.set(rowItem.band, { x: spineX, y: wcMidY, col: bandCol });
                const bandStubD = `M ${spineX.toFixed(1)} ${wcMidY.toFixed(1)} L ${(wifiGeom.enterFromRight ? (bandX + bandW) : bandX).toFixed(1)} ${wcMidY.toFixed(1)}`;
                S.mk("path", {
                  class: `base topo-wifi-line ${isWifiDimmed ? 'topo-dimmed' : ''}`,
                  "data-edge-from": childNodeId,
                  "data-edge-to": bandNodeId,
                  d: bandStubD,
                  stroke: bandCol,
                  "stroke-width": isLight ? 1.75 : 1.45,
                  fill: "none"
                }, edgeBaseLayer);
                S.mk("circle", { cx: spineX, cy: wcMidY, r: 2.0, fill: bandCol }, edgeAnchorsLayer);
                const bhG = S.mk("g", {
                  class: `topo-wifi-band-hdr ${isWifiDimmed ? 'topo-dimmed' : ''}`,
                  "data-node-id": bandNodeId
                }, nodesLayer);
                S.mk("rect", {
                  x: bandX, y: wcY, width: bandW, height: rowH, rx: rowH / 2, ry: rowH / 2,
                  fill: _topoHexToRgba(bandCol, isLight ? 0.13 : 0.14),
                  stroke: _topoHexToRgba(bandCol, isLight ? 0.44 : 0.40),
                  "stroke-width": 0.9
                }, bhG);
                S.mk("circle", { cx: bandX + 9, cy: wcMidY, r: 1.8, fill: bandCol }, bhG);
                S.mk("text", {
                  x: bandX + 15.5, y: wcMidY + 2.6,
                  style: `font-size:6.8px; font-weight:800; font-family:var(--font-mono); fill:${bandCol}; letter-spacing:0.03em; font-variant-numeric:tabular-nums;`
                }, bhG).textContent = rowItem.label;
                return;
              }

              if (rowItem.kind === 'unknown_group') {
                const grpClients = rowItem.clients || [];
                const grpCount = grpClients.length;
                const grpNodeId = `${node.id}-unknown-group`;
                const grpOnlineCount = grpClients.filter(x => x.status !== 'offline' && x.connected !== false).length;
                _registerFocusEdge(childNodeId, grpNodeId);
                globalMaxX = Math.max(globalMaxX, wcX + wcW + 10);
                globalMaxY = Math.max(globalMaxY, wcY + wcH + 12);

                const grpStroke = topoTheme.edgeSlate;
                S.mk("path", {
                  class: `base topo-wifi-line ${isWifiDimmed ? 'topo-dimmed' : ''}`,
                  "data-edge-from": childNodeId,
                  "data-edge-to": grpNodeId,
                  d: stubD,
                  stroke: grpStroke,
                  "stroke-width": isLight ? 1.55 : 1.25,
                  fill: "none",
                  style: `opacity:${isLight ? '0.62' : '0.48'}; stroke-dasharray:3 3;`
                }, edgeBaseLayer);
                _addEdgeHit(stubD, childNodeId, grpNodeId);

                const grpG = S.mk("g", {
                  class: `topo-lan-device-node topo-unknown-group-node ${isWifiDimmed ? "topo-dimmed" : ""}`,
                  "data-node-id": grpNodeId,
                  role: "button",
                  "aria-expanded": rowItem.expanded ? "true" : "false",
                  "aria-label": `Unknown Devices (${grpCount})`,
                  tabindex: "0",
                  style: "cursor:pointer;"
                }, nodesLayer);
                grpG.onclick = (e) => {
                  e.stopPropagation();
                  if (!window._topoUnknownExpanded) window._topoUnknownExpanded = {};
                  window._topoUnknownExpanded[node.id] = !rowItem.expanded;
                  buildUsbBwSvg();
                  if (!window._topoUserInteracted) setTimeout(fitTopologyToScreen, 60);
                };
                _bindFocusNode(grpG, grpNodeId);

                // Subtle deck backplate peeking underneath when collapsed
                if (!rowItem.expanded) {
                  S.mk("rect", {
                    x: wcX + 4, y: wcY + 3.5, width: wcW - 8, height: wcH, rx: 10, ry: 10,
                    fill: topoTheme.cardBgSolid,
                    stroke: topoTheme.cardBorderIdle,
                    "stroke-width": 0.85,
                    style: `opacity:${isLight ? '0.88' : '0.58'}; pointer-events:none;`
                  }, grpG);
                }
                _drawGlassCardShell(grpG, wcX, wcY, wcW, wcH, 10, {
                  fill: topoTheme.cardBg,
                  stroke: topoTheme.cardBorder,
                  strokeWidth: 0.95,
                  specular: false
                });

                const gIconX = wcX + 6;
                const gIconY = wcY + 5;
                S.mk("rect", {
                  x: gIconX, y: gIconY, width: 24, height: 24, rx: 7, ry: 7,
                  fill: topoTheme.iconTileBg,
                  stroke: topoTheme.iconTileBorder,
                  "stroke-width": 0.7
                }, grpG);
                drawLanClientDeviceIcon(gIconX + 12, gIconY + 12, { type: 'unknown', color: topoTheme.textMuted }, grpG);

                S.mk("text", {
                  x: wcX + 36,
                  y: isCompact ? (wcY + wcH / 2 + 3.2) : (wcY + 15.0),
                  style: `font-size:8.6px; font-weight:700; font-family:var(--font-family); fill:${topoTheme.textDim};`
                }, grpG).textContent = `Unknown Devices (${grpCount})`;
                if (!isCompact) {
                  S.mk("text", {
                    class: "topo-lod-detail",
                    x: wcX + 36,
                    y: wcY + 26.2,
                    style: `font-size:6.5px; font-weight:500; font-family:var(--font-mono); fill:${topoTheme.textMuted};`
                  }, grpG).textContent = rowItem.expanded ? 'Click to collapse' : `${grpOnlineCount ? grpOnlineCount + ' active · ' : ''}${grpCount - grpOnlineCount > 0 ? (grpCount - grpOnlineCount) + ' offline' : 'Tap to expand'}`;
                }
                // Crisp chevron toggle on right
                const chX = wcX + wcW - 12;
                const chY = wcY + wcH / 2;
                S.mk("path", {
                  d: rowItem.expanded
                    ? `M ${chX - 3.5} ${chY - 1.6} L ${chX} ${chY + 2.0} L ${chX + 3.5} ${chY - 1.6}`
                    : `M ${chX - 1.6} ${chY - 3.5} L ${chX + 2.0} ${chY} L ${chX - 1.6} ${chY + 3.5}`,
                  fill: "none",
                  stroke: topoTheme.textMuted,
                  "stroke-width": 1.35,
                  "stroke-linecap": "round",
                  "stroke-linejoin": "round"
                }, grpG);
                return;
              }

              const wc = rowItem.wc;
              const isWcOnline = (wc.status !== "offline");
              const wcNodeId = wc.id || wc.ip || wc.mac || `wc-${wIdx}`;
              _registerFocusEdge(rowItem.inGroup ? `${node.id}-unknown-group` : childNodeId, wcNodeId);

              globalMaxX = Math.max(globalMaxX, wcX + wcW + 10);
              globalMaxY = Math.max(globalMaxY, wcY + wcH + 10);

              const isWcBlocked = (typeof S.blockedIps !== "undefined" && S.blockedIps.has(wc.ip)) || !!wc.blocked;
              let wcDevColor = getTopoDeviceColor(wc, isLight);
              if (wIdx > 0 && wcDevColor === _prevWcDevColor) {
                const wcPal = isLight ? S._TOPO_DEV_PALETTE_LIGHT : S._TOPO_DEV_PALETTE_DARK;
                wcDevColor = wcPal[(wcPal.indexOf(wcDevColor) + 3) % wcPal.length];
              }
              _prevWcDevColor = wcDevColor;
              const wcDb = _lookupTopoDevDb(wc);
              const wcBytesTxt = wcDb ? _topoFmtShortBytes(wcDb.bytes_total) : '';
              const wcSiteTxt = wcDb ? _topoShortDomainName(wcDb.active_app, wcDb.active_domain) : '';
              const wcStatusCol = isWcBlocked ? "#fb7185" : (isWcOnline ? "#10b981" : (isLight ? "#64748b" : "#475569"));
              const wcBorderCol = isWcBlocked ? "#fb7185" : (isWcOnline ? topoTheme.cardBorder : topoTheme.cardBorderIdle);

              const linkStroke = isWcOnline ? (rowItem.band === '2.4' ? (isLight ? '#0f766e' : '#2dd4bf') : topoTheme.edgeCyan) : topoTheme.edgeSlate;
              if (isWcOnline && !isLight && _qCaps.allowGlow && (prefs.animMode === 'glow' || prefs.animMode === 'flowing')) {
                S.mk("path", {
                  class: isWifiDimmed ? 'topo-dimmed' : '',
                  "data-edge-from": rowItem.inGroup ? `${node.id}-unknown-group` : childNodeId,
                  "data-edge-to": wcNodeId,
                  d: stubD,
                  stroke: linkStroke,
                  "stroke-width": 3.5,
                  fill: "none",
                  style: "opacity:0.09;"
                }, edgeGlowsLayer);
              }
              S.mk("path", {
                class: `base topo-wifi-line ${isWifiDimmed ? 'topo-dimmed' : ''}`,
                "data-edge-from": rowItem.inGroup ? `${node.id}-unknown-group` : childNodeId,
                "data-edge-to": wcNodeId,
                d: stubD,
                stroke: linkStroke,
                "stroke-width": isWcOnline ? (isLight ? 1.75 : 1.45) : 1.15,
                fill: "none",
                style: isWcOnline ? (isLight ? "opacity:0.92;" : "opacity:0.88;") : "opacity:0.38; stroke-dasharray:4 3;"
              }, edgeBaseLayer);
              _addEdgeHit(stubD, rowItem.inGroup ? `${node.id}-unknown-group` : childNodeId, wcNodeId);
              if (prefs.showAnchors !== false && isWcOnline) {
                S.mk("circle", { "data-edge-from": rowItem.inGroup ? `${node.id}-unknown-group` : childNodeId, "data-edge-to": wcNodeId, cx: endX, cy: wcMidY, r: 1.5, fill: linkStroke, opacity: 0.85 }, edgeAnchorsLayer);
              }
              // Inline small link-rate capsule right on the wire before every Wi-Fi client card
              if (prefs.showSpeeds) {
                const wcLinkRate = _topoCompactLinkSpeed(wc.linkSpeed) || (Number(wc.speed_mbps) > 0 ? `${Math.round(Number(wc.speed_mbps))} Mbps` : '');
                if (wcLinkRate) {
                  const capX = (spineX + endX) / 2 + (stubDir * 1.5);
                  _renderLinkCapsule(capX, wcMidY, wcLinkRate, isWcOnline ? linkStroke : topoTheme.edgeSlate, isWifiDimmed, rowItem.inGroup ? `${node.id}-unknown-group` : childNodeId, wcNodeId);
                }
              }

              // Client Device Card in NODES LAYER (elevated uniform glass card + crisp monochrome icon)
              const wcG = S.mk("g", {
                class: `topo-lan-device-node ${isWcOnline ? "" : "topo-offline-node"} ${isWifiDimmed ? "topo-dimmed" : ""}`,
                "data-node-id": wcNodeId,
                "data-dev-color": wcDevColor,
                role: "treeitem",
                "aria-label": `${wc.name || "Wireless Device"} ${wc.ip || ""}`,
                tabindex: "0",
                style: "cursor:pointer;"
              }, nodesLayer);

              wcG.onclick = (e) => {
                e.stopPropagation();
                showTopoNodeDetail({ ...wc, _parentName: node.name || (isRoot ? 'Home-Gateway' : 'AP') }, false, e);
              };
              _bindFocusNode(wcG, wcNodeId);

              _drawGlassCardShell(wcG, wcX, wcY, wcW, wcH, 10, {
                fill: topoTheme.cardBg,
                stroke: wcBorderCol,
                strokeWidth: isLight ? 1.0 : 0.9,
                specular: false
              });

              const wcIconBoxX = wcX + 6;
              const wcIconBoxY = wcY + 5;
              const wcIconBoxW = 24;
              const wcIconBoxH = 24;
              S.mk("rect", {
                x: wcIconBoxX,
                y: wcIconBoxY,
                width: wcIconBoxW,
                height: wcIconBoxH,
                rx: 7,
                ry: 7,
                fill: topoTheme.iconTileBg,
                stroke: topoTheme.iconTileBorder,
                "stroke-width": 0.7
              }, wcG);
              const wcClass = (typeof classifyLanDevice === "function") ? classifyLanDevice(wc) : { type: "unknown", color: topoTheme.textMuted };
              drawLanClientDeviceIcon(wcIconBoxX + wcIconBoxW / 2, wcIconBoxY + wcIconBoxH / 2, { ...wcClass, color: (!isWcOnline || wcClass.type === 'unknown') ? topoTheme.textMuted : topoTheme.iconMono }, wcG);

              if (isWcOnline && !isWcBlocked) {
                _clientFlowRoutes.push({
                  ip: String(wc.ip || '').split(/[\s,]+/)[0].replace(/\/\d+$/, '').trim(),
                  mac: String(wc.mac || '').toLowerCase().trim(),
                  color: wcDevColor,
                  isWifiClient: true,
                  pillSide: wifiGeom.enterFromRight ? 'left' : 'right',
                  cardBox: { x: wcX, y: wcY, w: wcW, h: wcH },
                  pts: [
                    [endX, wcMidY],
                    [spineX, wcMidY],
                    [spineX, midY],
                    [wifiSockX, midY],
                    [wifiSockX, wifiSockY],
                    [wifiSockX, l.y + headerH / 2],
                    ...parentUpWifi
                  ]
                });
              }

              let wcName = resolveDeviceDisplayName(wc);
              if (wcName.length > 16) wcName = wcName.substring(0, 15) + "…";

              const wcClipId = `clip_wc_${String(wc.mac || wc.ip || wc.name || 'node').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
              const wcClip = S.mk("clipPath", { id: wcClipId }, defs);
              S.mk("rect", { x: wcX + 34, y: wcY, width: Math.max(36, wcW - 48), height: wcH }, wcClip);

              const tWcName = S.mk("text", {
                x: wcX + 34,
                y: isCompact ? (wcY + wcH / 2 + 3.2) : (wcY + 14.5),
                "clip-path": `url(#${wcClipId})`,
                style: `font-size:8.9px; font-weight:700; font-family:var(--font-family); fill:${isWcOnline ? topoTheme.textMain : topoTheme.textDim};`
              }, wcG);
              tWcName.textContent = wcName;

              if (!isCompact) {
                const rawWcIp = String(wc.ip || "--").split(/[\s,]+/)[0].replace(/\/\d+$/, '');
                const wcIpLimit = isPhone ? 12 : 14;
                const shortWcIp = rawWcIp.length > wcIpLimit ? (rawWcIp.substring(0, wcIpLimit - 1) + "\u2026") : rawWcIp;
                const bandTag = /5\s*g/i.test(String(wc.band || '')) ? '5G' : (/2\.4/i.test(String(wc.band || '')) ? '2.4G' : '');
                const linkRateTag = _topoCompactLinkSpeed(wc.linkSpeed);
                const tWcIp = S.mk("text", {
                  x: wcX + 34,
                  y: wcY + 26,
                  "clip-path": `url(#${wcClipId})`,
                  style: `font-size:7.0px; font-weight:500; font-family:var(--font-mono); fill:${topoTheme.textMuted}; font-variant-numeric:tabular-nums;`
                }, wcG);
                tWcIp.textContent = shortWcIp;
                const rightMicro = [bandTag, linkRateTag || wcBytesTxt || wcSiteTxt].filter(Boolean).join(' · ');
                if (rightMicro) {
                  S.mk("text", {
                    class: "topo-lod-detail",
                    x: wcX + wcW - 6,
                    y: wcY + 26,
                    "text-anchor": "end",
                    style: `font-size:5.6px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textDim}; font-variant-numeric:tabular-nums;`
                  }, wcG).textContent = rightMicro;
                }
              }

              // Small online status dot inset cleanly away from card corner
              if (isWcOnline && !isWcBlocked) {
                S.mk("circle", { cx: wcX + wcW - 9.5, cy: wcY + 9.5, r: 2.5, fill: "rgba(16,185,129,0.22)" }, wcG);
              }
              S.mk("circle", {
                cx: wcX + wcW - 9.5,
                cy: wcY + 9.5,
                r: 1.3,
                fill: wcStatusCol
              }, wcG);
            });
          }
        });
      }

      // Render All Layered Nodes
      renderLayeredNode(tree);

      // Clean SVG canvas: floating app-icon pills & stuck mid-wire favicon badges removed.
      // Per-device Top 7 Active Apps remain inside the Device Detail modal on tap.

      // Route USB-tethered WAN through Firewall + AdBlock Shield (strictly between Phone and Router!) into blue USB-1 port socket
      if (usbWanCableSpec && rootUsbSocketPos) {
        const { color, isAnim, isGlow, speedLabel } = usbWanCableSpec;
        const wanBotY = rootY - wanGap;
        const jY = _wanLayoutMetrics.lastGateBottomOff > 0
          ? (wanBotY + _wanLayoutMetrics.lastGateBottomOff + 14)
          : (rootY - 14);
        const endX = rootUsbSocketPos.cx;
        const endY = rootUsbSocketPos.by;
        const routeX = Math.max(rootUsbSocketPos.rightEdge + 28, isPortraitMobile ? (rtrCenterX + 188) : 0);
        const routeY = rootUsbSocketPos.rtrBottom + 10;
        const dUsbWan = _ptsToRoundedD([
          [rtrCenterX, wanBotY],
          [rtrCenterX, jY],
          [routeX, jY],
          [routeX, routeY],
          [endX, routeY],
          [endX, endY]
        ], 10);

        if (!isLight && _qCaps.allowGlow && (isGlow || isAnim)) {
          S.mk("path", {
            "data-edge-from": "wan-uplink",
            "data-edge-to": "root",
            d: dUsbWan,
            stroke: color,
            "stroke-width": 4.8,
            fill: "none",
            style: "opacity:0.13;"
          }, edgeGlowsLayer);
        }

        S.mk("path", {
          class: "base",
          "data-edge-from": "wan-uplink",
          "data-edge-to": "root",
          d: dUsbWan,
          stroke: color,
          "stroke-width": calcSpeedFlowWidth(usbWanCableSpec.speedMbps, isLight, Number(realLinkSpd || 0)).toFixed(2),
          fill: "none",
          style: isLight ? "opacity:0.95;" : "opacity:0.94;"
        }, edgeBaseLayer);
        _addEdgeHit(dUsbWan, 'wan-uplink', 'root');

        if (prefs.showAnchors !== false) {
          S.mk("circle", { "data-edge-from": "wan-uplink", "data-edge-to": "root", cx: rtrCenterX, cy: wanBotY, r: 2.1, fill: color }, edgeAnchorsLayer);
          S.mk("circle", { "data-edge-from": "wan-uplink", "data-edge-to": "root", cx: endX, cy: endY, r: 2.1, fill: color }, edgeAnchorsLayer);
        }

        if (isAnim) {
          _addEdgeFlowBeads(edgeFlowLayer, dUsbWan, color, { r: 2.2, opacity: isLight ? 0.9 : 0.96, coreColor: '#ffffff', speedMbps: usbWanCableSpec.speedMbps, edgeFrom: 'wan-uplink', edgeTo: 'root' });
        }

        // Crisp "USB 3.0" glass pill strictly beside the descending vertical drop
        const pillW = 46;
        const pillX = routeX + 8;
        const pillY = rootUsbSocketPos.rtrMidY - 8;
        _registerLabelBox(pillX, pillY, pillW, 16, 3);
        globalMaxX = Math.max(globalMaxX, pillX + pillW + 10);
        const pG = S.mk("g", { class: "topo-edge-speed-pill", "data-pill-kind": "usb", "data-edge-from": "wan-uplink", "data-edge-to": "root" }, labelsLayer);
        S.mk("rect", {
          x: pillX, y: pillY, width: pillW, height: 16, rx: 8, ry: 8,
          fill: topoTheme.cardBgSolid, stroke: _topoHexToRgba(color, isLight ? 0.36 : 0.44), "stroke-width": 0.9
        }, pG);
        const tUsb = S.mk("text", {
          x: pillX + pillW / 2, y: pillY + 10.6, "text-anchor": "middle",
          style: `font-size:6.8px; font-weight:800; font-family:var(--font-mono); fill:${color};`
        }, pG);
        tUsb.textContent = speedLabel;
      }

      // 2b. OPTIONAL 2D WORLD MAP (HIDDEN BY DEFAULT; prefs.showMap) + OPTIONAL FIREWALL/ADBLOCK GATES
      if (prefs.showWan && hasAnyWan) {
        const wanTopY = rootY - wanGap - wanCardH;
        const geoSnapEarly = _geoSnapEarly;
        if (_wanLayoutMetrics.hasLatencyPill && _cfPingEarly) {
          const _ltTxt = `${Math.round(Number(_cfPingEarly.rtt_ms))} ms`;
          const _ltW = Math.max(36, _ltTxt.length * 4.8 + 10);
          const _ltY = wanTopY + wanCardH + _wanLayoutMetrics.latencyYOff;
          _registerLabelBox(rtrCenterX - _ltW / 2, _ltY, _ltW, 13, 3);
          const _ltG = S.mk("g", { class: "topo-edge-speed-pill", "data-pill-kind": "latency", "data-edge-from": "wan-uplink", "data-edge-to": "root" }, labelsLayer);
          S.mk("rect", { x: rtrCenterX - _ltW / 2, y: _ltY, width: _ltW, height: 13, rx: 6.5, fill: topoTheme.cardBgSolid, stroke: _topoHexToRgba(topoTheme.edgeCyan, isLight ? 0.36 : 0.44), "stroke-width": 0.85 }, _ltG);
          S.mk("text", { x: rtrCenterX, y: _ltY + 8.6, "text-anchor": "middle", style: `font-size:6.1px;font-weight:700;font-family:var(--font-mono);fill:${topoTheme.edgeCyan};font-variant-numeric:tabular-nums;` }, _ltG).textContent = _ltTxt;
        }
        if (prefs.showMap) {
        const inetW = inetCardW;
        const inetH = inetCardH;
        const inetX = rtrCenterX - inetW / 2;
        const inetY = wanTopY - inetGap - inetH;
        const inetLineD = `M ${rtrCenterX} ${inetY + inetH} L ${rtrCenterX} ${wanTopY}`;
        const inetCol = topoTheme.edgeCyan;
        if (!isLight) {
          S.mk("path", { "data-edge-from": "internet-map", "data-edge-to": "wan-uplink", d: inetLineD, stroke: inetCol, "stroke-width": 4.5, fill: "none", style: "opacity:0.12;" }, edgeGlowsLayer);
        }
        S.mk("path", { class: "base", "data-edge-from": "internet-map", "data-edge-to": "wan-uplink", d: inetLineD, stroke: inetCol, "stroke-width": 1.8, fill: "none" }, edgeBaseLayer);
        _registerFocusEdge('internet-map', 'wan-uplink');
        _addEdgeHit(inetLineD, 'internet-map', 'wan-uplink');
        if (prefs.animMode === 'flowing') {
          _addEdgeFlowBeads(edgeFlowLayer, inetLineD, inetCol, { r: 2.1, opacity: isLight ? 0.88 : 0.96, coreColor: '#ffffff', edgeFrom: 'internet-map', edgeTo: 'wan-uplink' });
        }
        if (prefs.showAnchors !== false) {
          S.mk("circle", { "data-edge-from": "internet-map", "data-edge-to": "wan-uplink", cx: rtrCenterX, cy: wanTopY, r: 2.1, fill: inetCol }, edgeAnchorsLayer);
        }

        // Reuse exact Global Internet Traffic Map country polygons + Survey of India composite outline
        const worldData = getTopoWorldSvgData();
        const geoSnap = (window._topoGeoSnap && (window._topoGeoSnap.router_geo || (window._topoGeoSnap.countries || []).length))
          ? window._topoGeoSnap
          : (window._settingsObsSnap || {});
        const rg = geoSnap.router_geo || { lat: 20.5937, lon: 78.9629, country: 'India', country_code: 'IN', city: '' };
        const liveCountries = (Array.isArray(geoSnap.countries) ? geoSnap.countries : [])
          .filter(c => Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lon)))
          .slice(0, 14);
        const totalFlows = liveCountries.reduce((s, c) => s + (Number(c.flows) || 0), 0);

        const oceanGrad = S.mk("linearGradient", { id: "topoMapOceanGrad", x1: "0", y1: "0", x2: "0", y2: "1" }, defs);
        S.mk("stop", { offset: "0%", "stop-color": isLight ? "#f4f7fb" : "#0b111b" }, oceanGrad);
        S.mk("stop", { offset: "100%", "stop-color": isLight ? "#e6eef8" : "#070b12" }, oceanGrad);

        const hdrH = isPhone ? 24 : 26;
        const framePadX = 6;
        const frameX = inetX + framePadX;
        const frameY = inetY + hdrH;
        const frameW = inetW - framePadX * 2;
        const frameH = inetH - hdrH - 6;
        const clip = S.mk("clipPath", { id: "topoWorldMapClip" }, defs);
        S.mk("rect", { x: frameX, y: frameY, width: frameW, height: frameH, rx: 9, ry: 9 }, clip);

        const inetG = S.mk("g", { class: "topo-inet-node topo-inet-map-card", role: "button", tabindex: "0", "aria-label": "Open Global Internet Traffic Map" }, nodesLayer);
        S.mk("rect", {
          class: "topo-inet-map-shell",
          x: inetX, y: inetY, width: inetW, height: inetH, rx: 14, ry: 14,
          fill: isLight ? "#ffffff" : "#0d121a",
          stroke: isLight ? "rgba(15,23,42,0.12)" : "rgba(148,163,184,0.18)",
          "stroke-width": 1.0
        }, inetG);

        // Clean minimal header bar
        const hMidY = inetY + hdrH / 2 + 0.2;
        S.mk("circle", { cx: inetX + 14.5, cy: hMidY, r: 5.2, fill: "none", stroke: isLight ? "#0f172a" : "#94a3b8", "stroke-width": 1.05 }, inetG);
        S.mk("ellipse", { cx: inetX + 14.5, cy: hMidY, rx: 2.3, ry: 5.2, fill: "none", stroke: isLight ? "#0f172a" : "#94a3b8", "stroke-width": 0.85 }, inetG);
        S.mk("line", { x1: inetX + 9.3, y1: hMidY, x2: inetX + 19.7, y2: hMidY, stroke: isLight ? "#0f172a" : "#94a3b8", "stroke-width": 0.8 }, inetG);
        const carrierTxt = (d.mobile?.cellular?.operator ? `${d.mobile.cellular.operator.split(' ')[0]} 5G` : 'Public WAN');
        const originLbl = rg.city ? `${rg.city}, ${rg.country_code || 'IN'}` : (rg.country || 'India');
        const cfPingObj = (Array.isArray(geoSnap.pings) ? geoSnap.pings : []).find(p => p.online && Number(p.rtt_ms) > 0);
        const pingPart = cfPingObj ? ` · ${Math.round(Number(cfPingObj.rtt_ms))}ms` : '';
        const tIn = S.mk("text", { x: inetX + 24.5, y: hMidY + 2.7, style: `font-size:7.8px; font-weight:700; letter-spacing:0.3px; font-family:var(--font-family); fill:${topoTheme.textMain};` }, inetG);
        tIn.textContent = "Global Traffic";
        const tMeta = S.mk("text", { x: inetX + 86, y: hMidY + 2.4, style: `font-size:6.3px; font-weight:500; font-family:var(--font-mono); fill:${topoTheme.textMuted};` }, inetG);
        tMeta.textContent = `${carrierTxt} · ${originLbl}${pingPart}`;

        const badgeTxt = liveCountries.length
          ? `${liveCountries.length} ${liveCountries.length === 1 ? 'country' : 'countries'} · ${totalFlows || liveCountries.length} live`
          : 'Global Map ↗';
        const bW = Math.max(70, badgeTxt.length * 4.45 + 18);
        const bX = inetX + inetW - bW - 7;
        const bY = inetY + (hdrH - 14.5) / 2;
        S.mk("rect", {
          x: bX, y: bY, width: bW, height: 14.5, rx: 7.25, ry: 7.25,
          fill: liveCountries.length ? (isLight ? 'rgba(16,185,129,0.10)' : 'rgba(16,185,129,0.12)') : (isLight ? 'rgba(15,23,42,0.05)' : 'rgba(148,163,184,0.10)'),
          stroke: liveCountries.length ? (isLight ? 'rgba(5,150,105,0.35)' : 'rgba(52,211,153,0.32)') : (isLight ? 'rgba(15,23,42,0.12)' : 'rgba(148,163,184,0.18)'),
          "stroke-width": 0.75
        }, inetG);
        S.mk("circle", { cx: bX + 7.2, cy: bY + 7.25, r: 2.1, fill: liveCountries.length ? '#10b981' : inetCol }, inetG);
        const tBd = S.mk("text", {
          x: bX + 12.8, y: bY + 9.6,
          style: `font-size:6.0px; font-weight:700; font-family:var(--font-mono); fill:${liveCountries.length ? (isLight ? '#047857' : '#6ee7b7') : topoTheme.textDim};`
        }, inetG);
        tBd.textContent = badgeTxt;

        // Ocean viewport (refined recessed borderless glass inset)
        S.mk("rect", {
          x: frameX, y: frameY, width: frameW, height: frameH, rx: 9, ry: 9,
          fill: "url(#topoMapOceanGrad)", stroke: isLight ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.06)", "stroke-width": 0.75
        }, inetG);

        // Scaled world map layer (360 x 144 -> frameW x frameH, uniform preserveAspectRatio meet)
        const scaleMap = Math.min(frameW / TOPO_MAP_W, frameH / TOPO_MAP_H);
        const mapOffX = frameX + (frameW - TOPO_MAP_W * scaleMap) / 2;
        const mapOffY = frameY + (frameH - TOPO_MAP_H * scaleMap) / 2;
        const mapClipG = S.mk("g", { "clip-path": "url(#topoWorldMapClip)" }, inetG);
        const mapG = S.mk("g", { transform: `translate(${mapOffX.toFixed(1)},${mapOffY.toFixed(1)}) scale(${scaleMap.toFixed(4)})` }, mapClipG);

        // Ultra-subtle graticule
        const gridCol = isLight ? "rgba(15,23,42,0.05)" : "rgba(148,163,184,0.05)";
        for (const lat of [-30, 0, 30, 60]) {
          const gy = projectTopoWorld(lat, 0).y;
          S.mk("line", { x1: 0, y1: gy, x2: TOPO_MAP_W, y2: gy, stroke: gridCol, "stroke-width": 0.4 }, mapG);
        }
        for (const lon of [-120, -60, 0, 60, 120]) {
          const gx = projectTopoWorld(0, lon).x;
          S.mk("line", { x1: gx, y1: 0, x2: gx, y2: TOPO_MAP_H, stroke: gridCol, "stroke-width": 0.4 }, mapG);
        }

        // 1. All 197 world countries (minimal obsidian-slate cartography)
        S.mk("path", {
          d: worldData.worldPathD,
          fill: isLight ? "#d4dce6" : "#182230",
          stroke: isLight ? "rgba(100,116,139,0.40)" : "rgba(100,126,160,0.28)",
          "stroke-width": 0.36,
          "stroke-linejoin": "round"
        }, mapG);

        // 2. Active destination countries (tasteful translucent teal wash)
        const maxB = Math.max(1, ...liveCountries.map(c => Number(c.bytes) || 0));
        const logMax = Math.log10(maxB + 10);
        liveCountries.forEach((cty) => {
          const cc = String(cty.country_code || '').toUpperCase();
          if (!cc || cc === 'IN') return;
          const cp = worldData.countryPaths.get(cc);
          if (!cp) return;
          const vr = Math.max(0.25, Math.log10((Number(cty.bytes) || 0) + 10) / logMax);
          S.mk("path", {
            d: cp,
            fill: isLight ? `rgba(13,148,136,${(0.18 + vr * 0.22).toFixed(2)})` : `rgba(20,184,166,${(0.18 + vr * 0.24).toFixed(2)})`,
            stroke: isLight ? "rgba(15,118,110,0.65)" : "rgba(94,234,212,0.58)",
            "stroke-width": 0.48,
            "stroke-linejoin": "round"
          }, mapG);
        });

        // 3. Official Survey of India composite outline in dignified Saffron/Bhagva + A&N / Lakshadweep dots
        const inActive = liveCountries.some(c => String(c.country_code || '').toUpperCase() === 'IN');
        S.mk("path", {
          d: worldData.indiaPathD,
          fill: inActive ? "#f97316" : "#fb923c",
          stroke: isLight ? "#c2410c" : "#fed7aa",
          "stroke-width": 0.55,
          "stroke-linejoin": "round"
        }, mapG);
        const islFill = inActive ? "#f97316" : "#fb923c";
        for (let ii = 0; ii < worldData.indiaIslands.length; ii++) {
          const pt = worldData.indiaIslands[ii];
          S.mk("circle", { cx: pt.x, cy: pt.y, r: 0.72, fill: islFill }, mapG);
        }

        // 4. Live curved route arcs from router origin (India) -> active destination countries
        const orig = projectTopoWorld(Number(rg.lat) || 20.5937, Number(rg.lon) || 78.9629);
        const arcColor = isLight ? "#0284c7" : "#38bdf8";
        const arcDashColor = isLight ? "#0f172a" : "#e0f7ff";
        const placedBoxes = [{ x1: orig.x - 7, y1: orig.y - 7, x2: orig.x + 7, y2: orig.y + 7 }];
        const pillItems = [];

        liveCountries.forEach((cty, idx) => {
          const dst = projectTopoWorld(Number(cty.lat), Number(cty.lon));
          const vr = Math.max(0.2, Math.log10((Number(cty.bytes) || 0) + 10) / logMax);
          const dist = Math.hypot(dst.x - orig.x, dst.y - orig.y);
          const lift = dist < 12 ? Math.max(5, dist * 0.7) : Math.min(34, dist * 0.24);
          const midX = (orig.x + dst.x) / 2;
          const midY = Math.max(4, (orig.y + dst.y) / 2 - lift);
          const arcD = `M${orig.x} ${orig.y} Q${midX.toFixed(1)} ${midY.toFixed(1)} ${dst.x} ${dst.y}`;

          S.mk("path", {
            d: arcD, fill: "none", stroke: arcColor,
            "stroke-width": (0.85 + vr * 0.95).toFixed(2),
            style: `opacity:${(0.45 + vr * 0.45).toFixed(2)};`
          }, mapG);
          if (prefs.animMode === 'flowing') {
            S.mk("path", {
              class: "topo-map-arc-dash",
              d: arcD, fill: "none", stroke: arcDashColor,
              "stroke-width": (0.75 + vr * 0.45).toFixed(2),
              style: `opacity:${isLight ? '0.62' : '0.94'};`
            }, mapG);
          }
          S.mk("circle", {
            cx: dst.x, cy: dst.y, r: (1.55 + vr * 1.0).toFixed(2),
            fill: "#10b981", stroke: isLight ? "#ffffff" : "#060f1d", "stroke-width": 0.55
          }, mapG);

          if (idx < 8 && cty.country_code) {
            pillItems.push({ cc: String(cty.country_code).toUpperCase(), x: dst.x, y: dst.y, isIn: String(cty.country_code).toUpperCase() === 'IN' });
          }
        });

        // 4b. Moving website icon chips traveling from origin -> country in EXACT requesting device color (pure GPU CSS offset-path!)
        if (prefs.animMode === 'flowing' && liveCountries.length) {
          const allFlows = Array.isArray(geoSnap.live_conns) ? geoSnap.live_conns : [];
          const picked = [];
          const seenFlowKey = new Set();
          // Prefer LAN client flows with real domain names so user sees exact device -> site -> country!
          const sortedFlows = allFlows
            .filter(f => f && f.country_code && Number.isFinite(Number(f.lat)) && Number.isFinite(Number(f.lon)))
            .sort((a, b) => {
              const aLan = String(a.client_ip || '').startsWith('10.') || String(a.client_ip || '').startsWith('192.168.') ? 2 : 0;
              const bLan = String(b.client_ip || '').startsWith('10.') || String(b.client_ip || '').startsWith('192.168.') ? 2 : 0;
              const aDom = (a.domain && !/^\d+\.\d+\.\d+\.\d+$/.test(a.domain)) ? 1 : 0;
              const bDom = (b.domain && !/^\d+\.\d+\.\d+\.\d+$/.test(b.domain)) ? 1 : 0;
              return (bLan + bDom) - (aLan + aDom) || (Number(b.bytes) || 0) - (Number(a.bytes) || 0);
            });
          for (let fi = 0; fi < sortedFlows.length && picked.length < 6; fi++) {
            const fl = sortedFlows[fi];
            const fk = `${fl.country_code}|${fl.app_key || fl.domain || fl.client_ip}`;
            if (seenFlowKey.has(fk)) continue;
            seenFlowKey.add(fk);
            picked.push(fl);
          }
          // Fallback to country top_domains if live_conns is temporarily empty
          if (!picked.length) {
            liveCountries.slice(0, 4).forEach((cty) => {
              const td = (Array.isArray(cty.top_domains) && cty.top_domains[0]) || '';
              picked.push({ country_code: cty.country_code, lat: cty.lat, lon: cty.lon, domain: td, app_key: td ? `domain:${td}` : '', client_ip: '', client_name: '' });
            });
          }
        // World map kept clean — stuck static app icons removed from map arcs.
        }

        // 5. Origin beacon (Jamnagar / India router)
        S.mk("circle", { class: "topo-map-beacon-ring", cx: orig.x, cy: orig.y, r: 2.8, fill: "none", stroke: isLight ? "#047857" : "#6ee7b7", "stroke-width": 0.9 }, mapG);
        S.mk("circle", { cx: orig.x, cy: orig.y, r: 2.6, fill: "#10b981", stroke: isLight ? "#ffffff" : "#060f1d", "stroke-width": 0.85 }, mapG);

        // 6. Clean non-overlapping country code pills inside map frame (4-quadrant fallback so US & CA both fit)
        pillItems.forEach((p) => {
          const pw = 14.5;
          const ph = 7.4;
          const cands = [
            [p.x + 3.2, p.y - ph - 1.2],
            [p.x + 3.2, p.y + 3.0],
            [p.x - pw - 3.2, p.y - ph - 1.2],
            [p.x - pw - 3.2, p.y + 3.0],
          ];
          let chosen = null;
          for (let ci = 0; ci < cands.length; ci++) {
            let px = Math.max(2, Math.min(TOPO_MAP_W - pw - 2, cands[ci][0]));
            let py = Math.max(2, Math.min(TOPO_MAP_H - ph - 2, cands[ci][1]));
            const box = { x1: px - 0.8, y1: py - 0.8, x2: px + pw + 0.8, y2: py + ph + 0.8 };
            if (!placedBoxes.some(b => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2))) {
              chosen = { px, py, box };
              break;
            }
          }
          if (!chosen) return;
          const { px, py, box } = chosen;
          placedBoxes.push(box);
          S.mk("rect", {
            x: px.toFixed(1), y: py.toFixed(1), width: pw, height: ph, rx: 2.2, ry: 2.2,
            fill: isLight ? "rgba(255,255,255,0.92)" : "rgba(7,15,27,0.88)",
            stroke: p.isIn ? "#FF9933" : (isLight ? "rgba(4,120,87,0.45)" : "rgba(52,211,153,0.55)"),
            "stroke-width": 0.45
          }, mapG);
          const tx = S.mk("text", {
            x: (px + pw / 2).toFixed(1), y: (py + 5.3).toFixed(1), "text-anchor": "middle",
            style: `font-size:4.6px; font-weight:800; font-family:var(--font-mono); fill:${p.isIn ? (isLight ? '#B45309' : '#FFD199') : (isLight ? '#0f172a' : '#e2e8f0')};`
          }, mapG);
          tx.textContent = p.cc;
        });

        // 7. Compact 1-second network intelligence footer inside ocean frame (devices · DNS cache · blocked · tunnel)
        const _svcEarly = window._topoServicesSnap || {};
        const _abEarly = _svcEarly.adblock || geoSnap.adblock || {};
        const _dnsEarly = geoSnap.dns || {};
        const _blockedCnt = Number(_dnsEarly.blocked_today || 0);
        const _cachePct = Number(_dnsEarly.cache_pct || 0);
        const _cfEarly = _svcEarly.cf || {};
        const _cfLiveEarly = !!(_cfEarly.running || _cfEarly.connected || _cfEarly.tunnel_connected || _cfEarly.quick_running);
        const _sumParts = [];
        const _onlineCnt = Array.isArray(d.clients) ? d.clients.filter(c => c && c.status !== 'offline' && c.online !== false).length : 0;
        if (_onlineCnt > 0) _sumParts.push(`${_onlineCnt} dev`);
        if (_cachePct > 0) _sumParts.push(`DNS ${_cachePct}% cache`);
        if (_abEarly.enabled) _sumParts.push(`Shield ${_blockedCnt} blk`);
        else if (_blockedCnt > 0) _sumParts.push(`${_blockedCnt} blk prev`);
        if (_cfLiveEarly) _sumParts.push(_cfEarly.quick_url ? 'CF → :443' : 'CF ZT');
        const _sumTxt = _sumParts.join(' · ');
        if (_sumTxt) {
          const sw = Math.min(frameW - 16, Math.max(90, _sumTxt.length * 3.85 + 14));
          const sx = frameX + 7;
          const sy = frameY + frameH - 16;
          S.mk("rect", {
            x: sx, y: sy, width: sw, height: 11.5, rx: 5.75, ry: 5.75,
            fill: isLight ? "rgba(255,255,255,0.88)" : "rgba(6,15,29,0.84)",
            stroke: isLight ? "rgba(30,64,175,0.18)" : "rgba(148,163,184,0.22)", "stroke-width": 0.6
          }, inetG);
          const sTx = S.mk("text", {
            x: sx + 7, y: sy + 7.8,
            style: `font-size:5.3px;font-weight:700;font-family:var(--font-mono);fill:${topoTheme.textDim};`
          }, inetG);
          sTx.textContent = _sumTxt;
        }

        // Empty-state hint when collector is warming up
        if (!liveCountries.length) {
          const hintW = 92;
          const hintX = frameX + frameW - hintW - 8;
          const hintY = frameY + frameH - 17;
          S.mk("rect", { x: hintX, y: hintY, width: hintW, height: 12, rx: 6, ry: 6, fill: isLight ? "rgba(255,255,255,0.85)" : "rgba(6,15,29,0.82)", stroke: isLight ? "rgba(30,64,175,0.2)" : "rgba(148,163,184,0.25)", "stroke-width": 0.6 }, inetG);
          const ht = S.mk("text", { x: hintX + hintW / 2, y: hintY + 8.1, "text-anchor": "middle", style: `font-size:5.6px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textDim};` }, inetG);
          ht.textContent = "Waiting for live flows";
        }

        // 9. TOP SITES RAIL RIGHT BESIDE 2D WORLD MAP (most frequently connected websites/apps!)
        const _rawApps = Array.isArray(geoSnap.top_apps) && geoSnap.top_apps.length
          ? geoSnap.top_apps
          : (Array.isArray(geoSnap.domain_rank) ? geoSnap.domain_rank : []);
        const _topSites = _rawApps
          .filter(a => a && (a.app_name || a.domain))
          .slice()
          .sort((a, b) => (Number(b.queries) || 0) - (Number(a.queries) || 0) || (Number(b.bytes) || 0) - (Number(a.bytes) || 0))
          .slice(0, 7);
        if (_topSites.length) {
          if (isPortraitMobile) {
            // Compact horizontal row (up to 7 pills) placed cleanly above Global Traffic map so inetLineD never crosses it
            const _tsGapH = _topSites.length > 5 ? 3.5 : 5;
            const _tsRowH = _topSites.length > 5 ? 28 : 26;
            const _tsPillW = Math.floor((inetW - (_topSites.length - 1) * _tsGapH) / _topSites.length);
            const _tsRowY = inetY - _tsRowH - 10;
            _topSites.forEach((site, si) => {
              const sx = inetX + si * (_tsPillW + _tsGapH);
              const badge = _topoResolveSiteBadge(site.app_key, site.domain);
              const sg = S.mk("g", { class: "topo-topsite-pill", style: "cursor:pointer;", role: "button", tabindex: "0", "aria-label": `${site.app_name || site.domain}` }, labelsLayer);
              S.mk("rect", {
                x: sx, y: _tsRowY, width: _tsPillW, height: _tsRowH, rx: 7, ry: 7,
                fill: topoTheme.cardBg, stroke: topoTheme.cardBorder, "stroke-width": 0.9
              }, sg);
              let sName = _topoShortDomainName(site.app_name, site.domain) || 'Site';
              if (_topSites.length > 5) {
                if (sName.length > 6) sName = sName.slice(0, 5) + '…';
                _topoRenderFaviconDisc(sx + _tsPillW / 2, _tsRowY + 9.5, 5.8, badge, isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.14)', 0.65, defs, sg);
                S.mk("text", { x: sx + _tsPillW / 2, y: _tsRowY + 23.0, "text-anchor": "middle", style: `font-size:5.1px;font-weight:700;font-family:var(--font-family);fill:${topoTheme.textMain};` }, sg).textContent = sName;
              } else {
                _topoRenderFaviconDisc(sx + 11.5, _tsRowY + _tsRowH / 2, 6.8, badge, isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.14)', 0.7, defs, sg);
                if (sName.length > 7) sName = sName.slice(0, 6) + '…';
                const qCnt = Number(site.queries || 0);
                const sSub = qCnt > 0 ? `${qCnt}q` : (_topoFmtShortBytes(site.bytes) || `${site.device_count || 1}d`);
                S.mk("text", { x: sx + 21, y: _tsRowY + 11.2, style: `font-size:6.3px;font-weight:700;font-family:var(--font-family);fill:${topoTheme.textMain};` }, sg).textContent = sName;
                S.mk("text", { x: sx + 21, y: _tsRowY + 20.4, style: `font-size:5.1px;font-weight:600;font-family:var(--font-mono);fill:${topoTheme.textMuted};` }, sg).textContent = sSub;
              }
              sg.onclick = (e) => {
                e.stopPropagation();
                if (typeof switchTab === 'function') switchTab('settings');
                if (typeof openSettingPage === 'function') openSettingPage('acc-live-traffic');
              };
            });
          } else {
            const _tsW = isPhone ? 116 : 132;
            const _tsH = _topSites.length > 5 ? 23 : 26;
            const _tsGap = _topSites.length > 5 ? 4 : 5;
            const _tsHdrH = 14;
            const _tsTotalH = _tsHdrH + _topSites.length * _tsH + (_topSites.length - 1) * _tsGap;
            const _tsX = inetX + inetW + 22;
            const _tsStartY = inetY + (inetH - _tsTotalH) / 2;
            S.mk("text", {
              x: _tsX + 2, y: _tsStartY + 9,
              style: `font-size:6.1px;font-weight:800;font-family:var(--font-mono);letter-spacing:0.4px;fill:${topoTheme.textDim};`
            }, labelsLayer).textContent = "TOP SITES";
            _topSites.forEach((site, si) => {
              const sy = _tsStartY + _tsHdrH + si * (_tsH + _tsGap);
              const scy = sy + _tsH / 2;
              const badge = _topoResolveSiteBadge(site.app_key, site.domain);
              const anchorY = inetY + hdrH + ((si + 0.5) / _topSites.length) * (inetH - hdrH - 8);
              const wireD = `M ${inetX + inetW} ${anchorY.toFixed(1)} C ${(inetX + inetW + 10).toFixed(1)} ${anchorY.toFixed(1)}, ${(_tsX - 10).toFixed(1)} ${scy.toFixed(1)}, ${_tsX} ${scy.toFixed(1)}`;
              S.mk("path", { d: wireD, stroke: isLight ? 'rgba(15,23,42,0.18)' : 'rgba(148,163,184,0.28)', "stroke-width": 1.0, fill: "none" }, edgeBaseLayer);
              if (prefs.animMode === 'flowing') {
                _addEdgeFlowBeads(edgeFlowLayer, wireD, isLight ? '#334155' : '#94a3b8', { r: 1.5, opacity: 0.78, coreColor: '#ffffff' });
              }
              const sg = S.mk("g", { class: "topo-topsite-pill", style: "cursor:pointer;", role: "button", tabindex: "0", "aria-label": `${site.app_name || site.domain}` }, labelsLayer);
              S.mk("rect", {
                x: _tsX, y: sy, width: _tsW, height: _tsH, rx: 7, ry: 7,
                fill: topoTheme.cardBg, stroke: topoTheme.cardBorder, "stroke-width": 0.9
              }, sg);
              _topoRenderFaviconDisc(_tsX + 13, scy, 7.6, badge, isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.14)', 0.75, defs, sg);
              let sName = _topoShortDomainName(site.app_name, site.domain) || 'Site';
              if (sName.length > 10) sName = sName.slice(0, 9) + '…';
              const qCnt = Number(site.queries || 0);
              const bTxt = _topoFmtShortBytes(site.bytes);
              const sSub = qCnt > 0 ? `${qCnt}q${bTxt ? ' · ' + bTxt : ''}` : (bTxt || `${site.device_count || 1} dev`);
              S.mk("text", { x: _tsX + 25, y: sy + 11.4, style: `font-size:6.9px;font-weight:700;font-family:var(--font-family);fill:${topoTheme.textMain};` }, sg).textContent = sName;
              S.mk("text", { x: _tsX + 25, y: sy + 20.6, style: `font-size:5.5px;font-weight:600;font-family:var(--font-mono);fill:${topoTheme.textMuted};` }, sg).textContent = sSub;
              sg.onclick = (e) => {
                e.stopPropagation();
                if (typeof switchTab === 'function') switchTab('settings');
                if (typeof openSettingPage === 'function') openSettingPage('acc-live-traffic');
              };
            });
            globalMaxX = Math.max(globalMaxX, _tsX + _tsW + 10);
          }
        }

        window._topoInetMapRect = { x: inetX, y: inetY, w: inetW, h: inetH };

        inetG.onclick = (e) => {
          e.stopPropagation();
          if (typeof switchTab === 'function') switchTab('settings');
          if (typeof openSettingPage === 'function') openSettingPage('acc-internet-map');
        };

        globalMinX = Math.min(globalMinX, inetX - 8);
        globalMaxX = Math.max(globalMaxX, inetX + inetW + 8);
        } else {
          window._topoInetMapRect = null;
        }

        // 8. OPTIONAL INLINE SECURITY PIPELINE (Firewall & AdBlock work independently of World Map; hidden by default)
        if (prefs.showFirewall || prefs.showAdblock) {
          const _svcSec = window._topoServicesSnap || {};
          const _abSec = _svcSec.adblock || geoSnapEarly.adblock || {};
          const _dnsSec = geoSnapEarly.dns || {};
          const _blkSec = Number(_dnsSec.blocked_today || 0);
          const _cpSec = Number(_dnsSec.cache_pct || 0);
          const _fwObj = _svcSec.fw || {};
          const _fwCount = [_fwObj.spi_firewall, _fwObj.syn_flood, _fwObj.brute_force, _fwObj.wan_ping_drop].filter(Boolean).length;
          const _fwOn = _fwCount > 0;
          const _fwCol = _fwOn ? '#f59e0b' : (isLight ? '#64748b' : '#475569');
          const _hlth = geoSnapEarly.health || {};
          const _connsCnt = Number(_hlth.conns || 0);
          const _v6Cnt = Number(_fwObj.lan_v6_clients_count || 0);
          const _secW = isPortraitMobile ? 256 : (isPhone ? 216 : 244);
          const _secH = _secHConst;
          const _secX = rtrCenterX - _secW / 2;
          const _fwY = wanTopY + wanCardH + _wanLayoutMetrics.fwYOff;
          const _abY = wanTopY + wanCardH + _wanLayoutMetrics.abYOff;

          if (prefs.showFirewall) {
            const _fwBadges = [
              _fwObj.spi_firewall ? 'SPI' : null,
              _fwObj.syn_flood ? 'SYN' : null,
              _fwObj.brute_force ? 'BF' : null,
              _fwObj.wan_ping_drop ? 'ICMP' : null
            ].filter(Boolean).join(' · ') || 'Rules Loading';
            const _fwSub = `${_connsCnt ? _connsCnt + ' conns' : 'NAT Active'} · Offload ${_fwObj.flow_offloading ? 'ON' : 'OFF'} · ${_v6Cnt} v6`;
            const fwG = S.mk("g", { class: "topo-sec-gate topo-firewall-gate", style: "cursor:pointer;", role: "button", tabindex: "0", "aria-label": `Firewall ${_fwCount}/4 active` }, labelsLayer);
            S.mk("rect", { x: _secX, y: _fwY, width: _secW, height: _secH, rx: 8, ry: 8, fill: topoTheme.cardBg, stroke: _fwCol, "stroke-width": 1.2 }, fwG);
            S.mk("circle", { cx: _secX + 13.5, cy: _fwY + _secH / 2, r: 7.5, fill: _fwOn ? 'rgba(245,158,11,0.16)' : 'rgba(100,116,139,0.12)', stroke: _fwCol, "stroke-width": 0.75 }, fwG);
            S.mk("path", { d: `M ${_secX + 13.5} ${_fwY + 9} C ${_secX + 16.5} ${_fwY + 12}, ${_secX + 17.5} ${_fwY + 15.2}, ${_secX + 13.5} ${_fwY + 18.2} C ${_secX + 9.5} ${_fwY + 15.2}, ${_secX + 10.5} ${_fwY + 12}, ${_secX + 13.5} ${_fwY + 9} Z`, fill: _fwCol }, fwG);
            S.mk("text", { x: _secX + 26, y: _fwY + 11.4, style: `font-size:6.8px;font-weight:800;font-family:var(--font-mono);fill:${topoTheme.textMain};` }, fwG).textContent = "FIREWALL";
            S.mk("text", { x: _secX + _secW - 8, y: _fwY + 11.2, "text-anchor": "end", style: `font-size:5.7px;font-weight:800;font-family:var(--font-mono);fill:${_fwCol};` }, fwG).textContent = _fwOn ? `${_fwBadges}` : 'STANDBY';
            S.mk("text", { class: "topo-lod-detail", x: _secX + 26, y: _fwY + 21.2, style: `font-size:5.5px;font-weight:600;font-family:var(--font-mono);fill:${topoTheme.textDim};` }, fwG).textContent = _fwSub;
            fwG.onclick = (e) => {
              e.stopPropagation();
              if (typeof switchTab === 'function') switchTab('settings');
              if (typeof openSettingPage === 'function') openSettingPage('acc-firewall');
            };
          }

          if (prefs.showAdblock) {
            const _abGateOn = !!_abSec.enabled;
            const _abGateCol = _abGateOn ? topoTheme.borderActive : (isLight ? '#64748b' : '#475569');
            const _dnsLookups = Number(_dnsSec.lookups_today || 0);
            const _abBadgeTxt = _abGateOn ? 'SHIELD ON' : 'OFF';
            const _abSub = `${_abGateOn ? `${_blkSec} blocked` : (_blkSec > 0 ? `${_blkSec} prev blk` : '0 blocked')} · DNS ${_cpSec}% cache · ${_dnsLookups}q`;
            const abGateG = S.mk("g", { class: "topo-sec-gate topo-adblock-gate", style: "cursor:pointer;", role: "button", tabindex: "0", "aria-label": `AdBlock ${_abBadgeTxt}: ${_abSub}` }, labelsLayer);
            S.mk("rect", { x: _secX, y: _abY, width: _secW, height: _secH, rx: 8, ry: 8, fill: topoTheme.cardBg, stroke: _abGateCol, "stroke-width": _abGateOn ? 1.25 : 0.95 }, abGateG);
            const _shX = _secX + 13.5, _shY = _abY + _secH / 2;
            S.mk("circle", { cx: _shX, cy: _shY, r: 7.5, fill: _abGateOn ? topoTheme.accentSoft : 'rgba(100,116,139,0.10)', stroke: _abGateCol, "stroke-width": 0.75 }, abGateG);
            S.mk("path", { d: `M ${_shX} ${_shY - 4.3} L ${_shX + 3.4} ${_shY - 2.9} L ${_shX + 3.4} ${_shY + 0.4} Q ${_shX + 3.4} ${_shY + 3.1} ${_shX} ${_shY + 4.4} Q ${_shX - 3.4} ${_shY + 3.1} ${_shX - 3.4} ${_shY + 0.4} L ${_shX - 3.4} ${_shY - 2.9} Z`, fill: _abGateOn ? topoTheme.accentFillStrong : 'none', stroke: _abGateCol, "stroke-width": 0.9 }, abGateG);
            S.mk("text", { x: _secX + 26, y: _abY + 11.4, style: `font-size:6.8px;font-weight:800;font-family:var(--font-mono);fill:${topoTheme.textMain};` }, abGateG).textContent = "ADBLOCK SHIELD";
            S.mk("text", { x: _secX + _secW - 8, y: _abY + 11.2, "text-anchor": "end", style: `font-size:5.7px;font-weight:800;font-family:var(--font-mono);fill:${_abGateCol};` }, abGateG).textContent = _abBadgeTxt;
            S.mk("text", { class: "topo-lod-detail", x: _secX + 26, y: _abY + 21.2, style: `font-size:5.5px;font-weight:600;font-family:var(--font-mono);fill:${topoTheme.textDim};` }, abGateG).textContent = _abSub;
            abGateG.onclick = (e) => {
              e.stopPropagation();
              if (typeof switchTab === 'function') switchTab('settings');
              if (typeof openSettingPage === 'function') openSettingPage('acc-adblock');
            };
          }
        }
      } else {
        window._topoInetMapRect = null;
      }

      // 2c. OPTIONAL ROUTER SERVICES & TUNNELS RAIL (HIDDEN BY DEFAULT; prefs.showServices)
      if (tree._layout && prefs.showServices) {
        const svcSnap = window._topoServicesSnap || {};
        const cfObj = svcSnap.cf || {};
        const cfOn = !!(cfObj.running || cfObj.connected || cfObj.tunnel_connected || cfObj.quick_running);
        const cfSub = cfOn ? (cfObj.quick_url ? 'Quick' : 'Zero Trust') : 'Off';
        const tsObj = svcSnap.ts_vpn || {};
        const tsOn = !!(tsObj.running || tsObj.connected || tsObj.backend_state === 'Running' || (tsObj.tailscale_ip && tsObj.tailscale_ip !== '--') || (tsObj.ip && tsObj.ip !== '--'));
        const tsFunnel = !!((tsObj.funnel && tsObj.funnel.enabled) || tsObj.funnel_enabled);
        const tsSub = tsOn ? (tsFunnel ? 'Funnel' : 'Active') : 'Off';
        const v2Obj = svcSnap.v2ray || {};
        const v2On = !!(v2Obj.running || (v2Obj.mode && v2Obj.mode !== 'off'));
        const v2Sub = v2On ? (v2Obj.mode === 'server' ? 'Server' : 'Client') : 'Off';
        const fwSvcObj = svcSnap.fw || {};
        const v6On = !!(fwSvcObj.public_ipv6 || (fwSvcObj.lan_v6_clients_count || 0) > 0);
        const v6Sub = v6On ? ((fwSvcObj.lan_v6_clients_count || 0) > 0 ? `${fwSvcObj.lan_v6_clients_count} devs` : 'Active') : 'Off';
        const smbObj = svcSnap.smb || {};
        const stMounted = !!(smbObj.mounted || d.usb_storage?.mounted || (Array.isArray(d.usb_devices) && d.usb_devices.some(u => u.mounted || u.has_storage)));
        const stOn = !!(stMounted || smbObj.running || smbObj.smb_running || d.dufs?.running || d.samba?.running);
        const stSize = (smbObj.mounted && smbObj.total_space && smbObj.total_space !== '--')
          ? String(smbObj.total_space).replace(/\s+/g, '')
          : (d.usb_storage?.mounted && d.usb_storage?.total ? String(d.usb_storage.total).replace(/\s+/g, '') : '');
        const stSub = stOn ? (stSize || (smbObj.smb_running ? 'SMB Live' : (smbObj.running ? 'WebDAV' : 'Mounted'))) : 'Off';

        const svcItems = [
          ...((S._cfState && S._cfState.installed) ? [{ label: 'Cloudflare', sub: cfSub, active: cfOn, color: '#f38020', page: 'acc-cloudflare' }] : []),
          { label: 'Tailscale',  sub: tsSub, active: tsOn, color: '#38bdf8', page: 'acc-tailscale' },
          ...((S._v2rayState && S._v2rayState.installed) ? [{ label: 'V2Ray', sub: v2Sub, active: v2On, color: '#a855f7', page: 'acc-v2ray' }] : []),
          { label: 'IPv6',       sub: v6Sub, active: v6On, color: '#10b981', page: 'acc-firewall' },
          { label: 'Storage',    sub: stSub, active: stOn, color: '#0ea5e9', page: 'acc-smb-storage' }
        ];
        const rtrLeft = tree._layout.x;
        const rtrMidY = tree._layout.y + (tree._layout.h || 90) / 2;
        const pillW = isPhone ? 108 : 122;
        const pillH = 22;
        const gapSvc = 5;
        const totalSvcH = svcItems.length * pillH + (svcItems.length - 1) * gapSvc;
        const svcX = rtrLeft - pillW - (isPhone ? 58 : 88);
        const svcStartY = rtrMidY - totalSvcH / 2;

        if (isPortraitMobile) {
          // Compact horizontal chip strip cleanly spaced above Home-Gateway (zero overlap!)
          const stripGap = 6;
          const stripW = Math.min(336, svcItems.length * 96);
          const chipW = Math.floor((stripW - (svcItems.length - 1) * stripGap) / svcItems.length);
          const chipH = 24;
          const stripX = rtrCenterX - (chipW * svcItems.length + stripGap * (svcItems.length - 1)) / 2;
          const stripY = tree._layout.y - chipH - 22;
          svcItems.forEach((sv, si) => {
            const cx = stripX + si * (chipW + stripGap);
            const col = sv.active ? sv.color : (isLight ? '#cbd5e1' : '#334155');
            S.mk("path", { d: `M ${cx + chipW / 2} ${stripY + chipH} L ${cx + chipW / 2} ${tree._layout.y}`, stroke: col, "stroke-width": sv.active ? 1.1 : 0.8, style: sv.active ? '' : 'stroke-dasharray:2 2.5;opacity:0.55;' }, edgeBaseLayer);
            const g = S.mk("g", { class: "topo-svc-pill", style: "cursor:pointer;", role: "button", tabindex: "0", "aria-label": `${sv.label}: ${sv.sub}` }, labelsLayer);
            S.mk("rect", { x: cx, y: stripY, width: chipW, height: chipH, rx: 6.5, ry: 6.5, fill: topoTheme.cardBg, stroke: sv.active ? col : topoTheme.cardBorderIdle, "stroke-width": sv.active ? 1.1 : 0.8, style: sv.active ? '' : 'opacity:0.8;' }, g);
            S.mk("circle", { cx: cx + 7.5, cy: stripY + 8.5, r: 2.1, fill: sv.active ? col : (isLight ? '#94a3b8' : '#475569') }, g);
            const shortLbl = sv.label === 'Cloudflare' ? 'Cloudflr' : (sv.label === 'Tailscale' ? 'Tailscale' : sv.label);
            S.mk("text", { x: cx + 12.5, y: stripY + 10.6, style: `font-size:6.1px; font-weight:700; font-family:var(--font-family); fill:${sv.active ? topoTheme.textMain : topoTheme.textDim};` }, g).textContent = shortLbl;
            S.mk("text", { x: cx + chipW / 2, y: stripY + 19.0, "text-anchor": "middle", style: `font-size:5.0px; font-weight:700; font-family:var(--font-mono); fill:${sv.active ? col : topoTheme.textMuted};` }, g).textContent = sv.sub.length > 9 ? sv.sub.slice(0, 8) + '…' : sv.sub;
            g.onclick = (e) => {
              e.stopPropagation();
              if (typeof switchTab === 'function') switchTab('settings');
              if (typeof openSettingPage === 'function') openSettingPage(sv.page);
            };
          });
          globalMinX = Math.min(globalMinX, stripX - 6);
          globalMaxX = Math.max(globalMaxX, stripX + chipW * svcItems.length + stripGap * (svcItems.length - 1) + 6);
        } else {
          globalMinX = Math.min(globalMinX, svcX - 10);
          svcItems.forEach((sv, si) => {
            const sy = svcStartY + si * (pillH + gapSvc);
            const scy = sy + pillH / 2;
            const wireD = `M ${rtrLeft} ${rtrMidY} C ${rtrLeft - 24} ${rtrMidY}, ${svcX + pillW + 24} ${scy}, ${svcX + pillW} ${scy}`;
            const col = sv.active ? sv.color : (isLight ? '#cbd5e1' : '#334155');
            if (sv.active) {
              S.mk("path", { d: wireD, stroke: col, "stroke-width": 4.2, fill: "none", style: `opacity:${isLight ? '0.10' : '0.14'};` }, edgeGlowsLayer);
            }
            S.mk("path", { d: wireD, stroke: col, "stroke-width": sv.active ? 1.45 : 1.0, fill: "none", style: sv.active ? '' : 'stroke-dasharray:2 3; opacity:0.6;' }, edgeBaseLayer);
            if (sv.active && prefs.animMode === 'flowing') {
              _addEdgeFlowBeads(edgeFlowLayer, wireD, col, { r: 2.0, opacity: isLight ? 0.9 : 0.96, coreColor: '#ffffff' });
            }
            const g = S.mk("g", { class: "topo-svc-pill", style: "cursor:pointer;", role: "button", tabindex: "0", "aria-label": `${sv.label}: ${sv.sub}` }, labelsLayer);
            S.mk("rect", {
              x: svcX, y: sy, width: pillW, height: pillH, rx: 7, ry: 7,
              fill: topoTheme.cardBg,
              stroke: sv.active ? col : topoTheme.cardBorderIdle,
              "stroke-width": sv.active ? 1.15 : 0.85,
              style: sv.active ? '' : 'opacity:0.78;'
            }, g);
            S.mk("circle", { cx: svcX + 9, cy: scy, r: 2.7, fill: sv.active ? col : (isLight ? '#94a3b8' : '#475569') }, g);
            const tn = S.mk("text", { x: svcX + 17, y: scy + 2.5, style: `font-size:7.6px; font-weight:700; font-family:var(--font-family); fill:${sv.active ? topoTheme.textMain : topoTheme.textDim};` }, g);
            tn.textContent = sv.label;
            const ts = S.mk("text", { x: svcX + pillW - 6, y: scy + 2.3, "text-anchor": "end", style: `font-size:6.1px; font-weight:700; font-family:var(--font-mono); fill:${sv.active ? col : topoTheme.textMuted};` }, g);
            ts.textContent = sv.sub.length > 11 ? sv.sub.substring(0, 10) + '…' : sv.sub;
            g.onclick = (e) => {
              e.stopPropagation();
              if (typeof switchTab === 'function') switchTab('settings');
              if (typeof openSettingPage === 'function') openSettingPage(sv.page);
            };
          });
        }

        // 2d. CLOUDFLARE QUICK TUNNEL -> PUBLIC INTERNET UPLINK (shows exact public URL role & port mapping on wide screens!)
        if (!isPortraitMobile && cfOn && window._topoInetMapRect) {
          const im = window._topoInetMapRect;
          const cfY = svcStartY + pillH / 2;
          const cfCol = '#f38020';
          const rawQuick = String(cfObj.quick_url || '').replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
          const shortHost = rawQuick
            ? (rawQuick.length > 22 ? rawQuick.slice(0, 10) + '…' + rawQuick.slice(-11) : rawQuick)
            : 'Zero Trust Edge';
          const targetPort = String(cfObj.quick_target || ':443').match(/:\d+/)?.[0] || ':443';
          const subLbl = rawQuick ? `Public → ${targetPort}` : 'Encrypted Tunnel';
          const railX = Math.min(svcX - 24, im.x - 22);
          const endY = im.y + im.h * 0.72;
          const rCf = 14;
          const cfUpD = `M ${svcX} ${cfY} L ${railX + rCf} ${cfY} Q ${railX} ${cfY} ${railX} ${cfY - rCf} L ${railX} ${endY + rCf} Q ${railX} ${endY} ${railX + rCf} ${endY} L ${im.x} ${endY}`;
          S.mk("path", { d: cfUpD, stroke: cfCol, "stroke-width": 4.4, fill: "none", style: `opacity:${isLight ? '0.09' : '0.13'};` }, edgeGlowsLayer);
          S.mk("path", { class: "topo-cf-uplink", d: cfUpD, stroke: cfCol, "stroke-width": 1.45, fill: "none", style: "stroke-dasharray:4 3; opacity:0.92;" }, edgeBaseLayer);
          if (prefs.animMode === 'flowing') {
            _addEdgeFlowBeads(edgeFlowLayer, cfUpD, cfCol, { r: 2.0, opacity: isLight ? 0.9 : 0.96, coreColor: '#fff7ed' });
          }
          if (prefs.showAnchors !== false) {
            S.mk("circle", { cx: im.x, cy: endY, r: 2.4, fill: cfCol }, edgeAnchorsLayer);
          }
          const bW = Math.max(96, Math.max(shortHost.length, subLbl.length) * 4.05 + 16);
          const bH = 24;
          const bX = railX - bW - 10;
          const bY = Math.round((endY + cfY - bH) / 2);
          const cfBadgeG = S.mk("g", { class: "topo-svc-pill topo-cf-public-badge", style: "cursor:pointer;", role: "button", tabindex: "0", "aria-label": `Cloudflare ${shortHost}` }, labelsLayer);
          S.mk("rect", { x: bX, y: bY, width: bW, height: bH, rx: 6.5, ry: 6.5, fill: topoTheme.cardBg, stroke: cfCol, "stroke-width": 1.05 }, cfBadgeG);
          S.mk("text", { x: bX + bW / 2, y: bY + 10.2, "text-anchor": "middle", style: `font-size:6.1px; font-weight:800; font-family:var(--font-mono); fill:${cfCol};` }, cfBadgeG).textContent = shortHost;
          S.mk("text", { x: bX + bW / 2, y: bY + 19.2, "text-anchor": "middle", style: `font-size:5.5px; font-weight:600; font-family:var(--font-mono); fill:${topoTheme.textDim};` }, cfBadgeG).textContent = subLbl;
          cfBadgeG.onclick = (e) => {
            e.stopPropagation();
            if (typeof switchTab === 'function') switchTab('settings');
            if (typeof openSettingPage === 'function') openSettingPage('acc-cloudflare');
          };
          globalMinX = Math.min(globalMinX, Math.min(railX, bX) - 10);
        }
      }

      // 3. TIGHT FULL-SCREEN VIEWBOX (ZERO HARD PADDING WALL — HEADROOM LIVES INSIDE SVG!)
      const padX = isPortraitMobile ? 8 : 24;
      const padTop = isPortraitMobile ? 84 : 82;
      const padBot = isPortraitMobile ? 74 : 68;
      const topContentY = (prefs.showWan && hasAnyWan) ? (rootY - wanGap - wanCardH - inetTopOffset - _portraitTopSitesH) : rootY;
      const finalMinX = globalMinX - padX;
      const finalMaxX = globalMaxX + padX;
      const finalMinY = topContentY - padTop;
      const finalMaxY = globalMaxY + padBot;

      const finalW = Math.max(isPhone ? 320 : 460, finalMaxX - finalMinX);
      const finalH = Math.max(isPhone ? 280 : 340, finalMaxY - finalMinY);
      const centeredMinX = (finalMinX + finalMaxX) / 2 - finalW / 2;
      const centeredMinY = (finalMinY + finalMaxY) / 2 - finalH / 2;
      const prevVb = svg.getAttribute("viewBox");
      if (!window._topoUserInteracted || !prevVb) {
        svg.setAttribute("viewBox", `${centeredMinX} ${centeredMinY} ${finalW} ${finalH}`);
      }

      renderTopologyMinimap(tree, { subtreeW: finalW, subtreeH: finalH }, screenW);

      renderBwValues();
      // Tight auto-fit viewBox from real rendered SVG geometry; preserve user's viewBox/zoom after manual zoom or pan!
      if (!window._topoUserInteracted || !prevVb) {
        try {
          const rb = svg.getBBox();
          if (rb && rb.width > 80 && rb.height > 80) {
            const px = isPortraitMobile ? 16 : 24;
            const pt = isPortraitMobile ? 76 : 64;
            const pb = isPortraitMobile ? 74 : 66;
            svg.setAttribute("viewBox", `${(rb.x - px).toFixed(1)} ${(rb.y - pt).toFixed(1)} ${(rb.width + px * 2).toFixed(1)} ${(rb.height + pt + pb).toFixed(1)}`);
          }
        } catch (e) {}
      } else {
        applyTopoTransform(false);
      }
      _syncTopoLodAttr(svg);
      window._topoDataReady = true;
      if (typeof setTopoLoadingState === 'function') setTopoLoadingState(false);
      if (!window._topoUserInteracted) {
        setTimeout(() => { if (!window._topoUserInteracted) fitTopologyToScreen(); }, 40);
      }
    }

export function renderBwValues() {
      let total = 0;
      if (S.bwLinks && S.bwLinks.length > 0) {
        S.bwLinks.slice(0, 5).forEach((l, i) => {
          const svEl = document.getElementById("bwDevSpeedVal_" + i) || l.sv;
          const suEl = document.getElementById("bwDevSpeedUnit_" + i) || l.su;
          const smEl = document.getElementById("bwDevSpeedMax_" + i) || l.sm;
          const isStorageDev = (l.device_type === "storage" || l.device_type === "ssd" || l.device_type === "pendrive" || l.has_storage);
          const v = Number(l.v) || 0;
          if (l.connected) {
            if (isStorageDev) {
              const dData = l.deviceData || {};
              let totStr = dData.total_space && dData.total_space !== "--" ? dData.total_space : "";
              let freeStr = dData.free_space && dData.free_space !== "--" ? dData.free_space : "";
              if (totStr && !totStr.endsWith("B")) totStr += "B";
              if (freeStr && !freeStr.endsWith("B")) freeStr += "B";
              if (svEl) svEl.textContent = totStr || "Storage";
              if (suEl) suEl.textContent = "";
              if (smEl) smEl.textContent = freeStr ? `(${freeStr} free)` : "";
            } else {
              total += v;
              const displaySpeed = v >= 10 ? Math.round(v) : (v > 0 ? v.toFixed(1) : "0.0");
              if (svEl) svEl.textContent = displaySpeed;
              if (suEl) suEl.textContent = "Mbps";
              if (smEl) smEl.textContent = calcMaxLinkSpeedTag(l);
            }
            if (l.flow) {
              const cap = l.max || 1000;
              const q = Math.min(1, v / cap);
              l.flow.style.strokeWidth = (1.6 + q * 2.6).toFixed(2);
              l.flow.style.opacity = (v > 0) ? (0.45 + q * 0.55).toFixed(2) : "0.22";
            }
          } else {
            if (svEl) svEl.textContent = "--";
            if (suEl) suEl.textContent = "";
            if (smEl) smEl.textContent = "";
          }
        });
      }

      const displayTotal = total >= 10 ? Math.round(total) : (total > 0 ? (total >= 10 ? Math.round(total) : total.toFixed(1)) : "0.0");
      if (S.bwUi.cv) S.bwUi.cv.textContent = displayTotal;

      // Update WAN chip, WAN flow wire, router combined speed badge, and client edge speed pills dynamically
      updateLiveTopologySpeeds(window._currentRxMbps, window._currentTxMbps);
    }

export function renderTopologyFlow(d, rxMbps, txMbps) {
      window._lastDataCache = d;
      const _nextRx = parseFloat(rxMbps);
      const _nextTx = parseFloat(txMbps);
      if (Number.isFinite(_nextRx) && (_nextRx > 0 || window._currentRxMbps === undefined)) window._currentRxMbps = _nextRx;
      if (Number.isFinite(_nextTx) && (_nextTx > 0 || window._currentTxMbps === undefined)) window._currentTxMbps = _nextTx;

      const mob = d.mobile || {};
      const links = (d.multilink && Array.isArray(d.multilink.links)) ? d.multilink.links : [];
      const ports = (d.network && d.network.ports) || [];
      const wanP = ports.find(p => p.id === "wan") || {};
      const activeUplink = d.network?.uplink || d.topology_layers?.tree?.active_uplink || {};
      const activeUplinkMode = String(activeUplink.mode || '').toLowerCase();
      const isWanUp = (activeUplink.connected === true || activeUplink.connected === 1 || activeUplink.connected === 'true') && !['usb_tether', 'repeater', 'disconnected'].includes(activeUplinkMode);

      const rxSpeed = parseFloat(rxMbps) || 0;
      const txSpeed = parseFloat(txMbps) || 0;
      const totLiveSpeed = rxSpeed + txSpeed;
      const multilinkSpeed = (links[0] && parseFloat(links[0].speed_mbps)) || 0;
      const liveDev1Speed = totLiveSpeed > 0 ? totLiveSpeed : (multilinkSpeed > 0 ? multilinkSpeed : 0);

      const slot0Connected = (mob.connected || (links[0] && links[0].status === "CONNECTED"));

      const hubData = d.usb_hub || { connected: false };
      const hasHub = !!hubData.connected;
      const prevHasHub = window._hasHub;
      const prevLinkCount = window._bwLinksCount;

      window._hasHub = hasHub;
      window._hubData = hubData;

      if (!hasHub) {
        // DIRECT CONNECTION TO ROUTER: Phone, SSD, or Pendrive plugged directly into router USB port
        const usbDevs = Array.isArray(d.usb_devices) ? d.usb_devices : [];
        const dev0 = usbDevs[0] || {};
        let usbSpeed = 0;
        if (dev0.speed_mbps) {
          usbSpeed = Number(dev0.speed_mbps);
        } else if (d.router && d.router.usb && d.router.usb.speed_mbps) {
          usbSpeed = Number(d.router.usb.speed_mbps);
        } else if (links[0] && links[0].speed_mbps) {
          usbSpeed = Number(links[0].speed_mbps);
        }
        const rawLinkMode = dev0.standard || (d.router && d.router.usb && d.router.usb.link_mode) || (links[0] && links[0].label) || "";
        const linkType = (links[0] && links[0].type) || "";

        let detectedStd = "usb3";
        let displayType = "USB 3.0";

        if (usbSpeed >= 5000 || rawLinkMode.includes("3") || linkType.includes("3")) {
          detectedStd = "usb3";
          displayType = rawLinkMode.includes("3.1") ? "USB 3.1" : (rawLinkMode.includes("3.2") ? "USB 3.2" : "USB 3.0");
        } else if (usbSpeed >= 480 || rawLinkMode.includes("2") || linkType.includes("2")) {
          detectedStd = "usb2";
          displayType = "USB 2.0";
        } else if ((usbSpeed > 0 && usbSpeed < 480) || rawLinkMode.includes("1") || linkType.includes("1")) {
          detectedStd = "usb1";
          displayType = "USB 1.1";
        }

        const isConn = !!(slot0Connected || (dev0.model && dev0.model !== "No Device") || (dev0.status && dev0.status === "online") || (d.router?.usb?.connected));
        S.bwLinks = [];
        if (isConn) {
          let devName = dev0.model || dev0.raw_model || mob.model || (links[0] && links[0].model) || "Connected Device";
          S.bwLinks.push({
            cls: detectedStd === "usb3" ? "u3" : (detectedStd === "usb2" ? "u2" : "u1"),
            type: displayType,
            usbStd: detectedStd,
            connected: true,
            brand: dev0.brand || dev0.manufacturer || "Device",
            model: dev0.model || dev0.raw_model || devName,
            name: devName,
            hostname: dev0.hostname || "usb0",
            virtual_ip: dev0.virtual_ip || dev0.ip || "",
            status: dev0.status || "online",
            status_color: dev0.status_color || "green",
            device_type: dev0.device_type || "phone",
            has_tethering: dev0.has_tethering !== undefined ? dev0.has_tethering : true,
            has_adb: dev0.has_adb !== undefined ? dev0.has_adb : (dev0.adb_enabled || false),
            has_mtp: !!dev0.has_mtp,
            has_storage: !!dev0.has_storage,
            has_internet: dev0.has_internet !== undefined ? dev0.has_internet : true,
            internet_status: dev0.internet_status || "Online",
            v: liveDev1Speed,
            max: detectedStd === "usb3" ? 5000 : (detectedStd === "usb2" ? 480 : 12),
            nodeKey: "modem",
            subIndex: 0,
            deviceData: dev0
          });
        }
        if (isWanUp) {
          S.bwLinks.push({
            cls: "w",
            type: "WAN",
            usbStd: "wan",
            connected: true,
            name: "Ethernet Uplink",
            v: Number(activeUplink.speed_mbps) || 0,
            max: Number(activeUplink.speed_mbps) || 0,
            nodeKey: "wan",
            subIndex: 1
          });
        }
      } else {
        // EXTERNAL HUB CONNECTED: Ports dynamically reflect physical Hub ports and connected devices
        const usbDevs = Array.isArray(d.usb_devices) ? d.usb_devices : [];
        S.bwLinks = [];

        // ONLY actual connected devices! No blank standby nodes
        usbDevs.forEach((dev, i) => {
          if (!dev) return;
          const isConn = (dev.status === "online" || dev.status === "offline" || dev.status === "blocked" || dev.is_wan || !!dev.model);
          if (!isConn) return;

          let devName = dev.model || dev.raw_model || "Connected Device";
          let devHostname = dev.hostname || "";
          let devVirtIp = dev.virtual_ip || dev.ip || "";
          let devStatus = dev.status || (dev.is_wan ? "online" : "online");
          let devStatusColor = dev.status_color || (devStatus === "blocked" ? "red" : (devStatus === "online" ? "green" : "gray"));

          const matchedLink = links.find(l => l.id === dev.net_interface) || {};
          let devSpeed = 0;
          if (matchedLink && (matchedLink.rx_bytes !== undefined || matchedLink.tx_bytes !== undefined)) {
            if (!window._ifaceRateStats) window._ifaceRateStats = {};
            const ifKey = matchedLink.id || dev.net_interface;
            const nowTs = Date.now();
            const curTot = (Number(matchedLink.rx_bytes) || 0) + (Number(matchedLink.tx_bytes) || 0);
            const prev = window._ifaceRateStats[ifKey];
            if (prev && curTot >= prev.bytes && (nowTs - prev.time) > 400) {
              const dBytes = curTot - prev.bytes;
              const dSec = (nowTs - prev.time) / 1000;
              devSpeed = (dBytes * 8) / (dSec * 1000000);
            } else if (matchedLink.speed_mbps !== undefined) {
              devSpeed = Number(matchedLink.speed_mbps) || 0;
            }
            window._ifaceRateStats[ifKey] = { bytes: curTot, time: nowTs };
          } else if (matchedLink && matchedLink.speed_mbps !== undefined) {
            devSpeed = Number(matchedLink.speed_mbps) || 0;
          }

          let pStd = "usb3";
          let pType = "USB 3.0";
          let devMax = 1000;
          if (dev.speed_mbps >= 5000 || dev.standard === "USB 3.0") {
            pStd = "usb3";
            pType = "USB 3.0";
            devMax = 5000;
          } else if (dev.speed_mbps >= 480 || dev.standard === "USB 2.0") {
            pStd = "usb2";
            pType = "USB 2.0";
            devMax = 480;
          } else {
            pStd = "usb1";
            pType = "USB 1.1";
            devMax = 12;
          }

          const isStorage = (dev.device_type === "storage" || dev.device_type === "ssd" || dev.device_type === "pendrive" || !!dev.has_storage);
          let devHasInternet = false;
          let devNetStatus = "No Internet";
          if (!isStorage && (dev.has_tethering || dev.device_type === "phone")) {
            if (matchedLink.status === "CONNECTED" || dev.has_internet === true) {
              devHasInternet = true;
              devNetStatus = dev.internet_status || "Online";
            } else if (matchedLink.status === "NO_INTERNET" || dev.has_internet === false) {
              devHasInternet = false;
              devNetStatus = "No Internet";
            }
          }

          S.bwLinks.push({
            cls: pStd === "usb3" ? "u3" : (pStd === "usb2" ? "u2" : "u1"),
            type: pType,
            usbStd: pStd,
            connected: true,
            brand: dev.brand || dev.manufacturer || "",
            model: dev.model || dev.raw_model || "",
            name: devName,
            hostname: devHostname,
            virtual_ip: devVirtIp,
            ip: dev.ip || devVirtIp || "",
            iface: dev.net_interface || "",
            net_interface: dev.net_interface || "",
            port: dev.port,
            status: devStatus,
            status_color: devStatusColor,
            device_type: isStorage ? "storage" : "phone",
            has_tethering: !isStorage && !!dev.has_tethering,
            has_adb: !!dev.has_adb || !!dev.adb_enabled,
            has_mtp: !!dev.has_mtp,
            has_storage: isStorage,
            has_internet: devHasInternet,
            internet_status: devNetStatus,
            is_wan: !!dev.is_wan,
            v: devSpeed,
            max: devMax,
            nodeKey: "modem",
            subIndex: i,
            deviceData: dev
          });
        });

        // Fallback if no devices detected via usb_devices but slot0Connected
        if (S.bwLinks.length === 0 && slot0Connected) {
          S.bwLinks.push({
            cls: "u3",
            type: "USB 3.0",
            usbStd: "usb3",
            connected: true,
            name: mob.model || (links[0] && links[0].model) || "USB tether",
            hostname: (links[0] && links[0].hostname) || "",
            virtual_ip: (links[0] && (links[0].virtual_ip || links[0].ip)) || mob.usb_ip || "",
            status: "online",
            status_color: "green",
            device_type: "phone",
            has_tethering: true,
            has_adb: false,
            has_mtp: false,
            has_storage: false,
            has_internet: true,
            internet_status: "Online",
            v: liveDev1Speed,
            max: 5000,
            nodeKey: "modem",
            subIndex: 0
          });
        }
      }

      window._bwLinksCount = S.bwLinks.length;

      const clients = d.clients || [];

      const lanPortsData = [1, 2, 3, 4].map(idx => {
        const pId = "lan" + idx;
        const pData = ports.find(p => p.id === pId) || { id: pId, speed: 0, status: "down" };
        const isUp = pData.status === "up";

        const pCfg = getPortTopologyConfig(idx);
        let portClients = [];
        let count = 0;
        let isPortUp = isUp;

        if (pCfg && pCfg.mode === "layer2_ap") {
          portClients = pCfg.layer3_devices || [];
          count = portClients.length;
          isPortUp = true;
        } else if (pCfg && (pCfg.mode === "switch" || pCfg.mode === "node") && pCfg.device) {
          portClients = pCfg.device.devices || [];
          count = portClients.length;
          isPortUp = true;
        } else if (pCfg && pCfg.mode === "direct" && pCfg.device) {
          portClients = [pCfg.device];
          count = 1;
          isPortUp = true;
        } else if (pCfg && pCfg.mode === "empty") {
          portClients = [];
          count = 0;
          isPortUp = false;
        } else {
          portClients = clients.filter(c => {
            const cp = (c.port || '').toLowerCase();
            if (cp.includes("lan " + idx) || cp.includes("lan" + idx)) return true;
            if (idx === 3 && (cp.includes("switch") || cp.includes("ap"))) return true;
            if (!cp && idx === 2) return true;
            return false;
          });
          count = portClients.length;
        }

        return {
          portIndex: idx,
          id: pId,
          isUp: isPortUp,
          clientCount: count,
          clients: portClients
        };
      });

      window._bwLanOutputs = lanPortsData;

      // Rebuild SVG if hub state changed, link count changed, clients changed, connected state changed, or svg is empty
      const prevClientsTotal = window._bwClientsTotal || 0;
      const curClientsTotal = clients.length;
      window._bwClientsTotal = curClientsTotal;

      // Fingerprint connected clients, mesh peers & pre-built topology scan ts so any roam/mesh change immediately re-renders SVG
      const dCache = window._lastDataCache || {};
      const meshSig = Array.isArray(dCache.mesh_nodes) ? dCache.mesh_nodes.map(m => `${m.device_id}:${m.online}:${(m.telemetry?.wifi_stations || []).length}:${(m.telemetry?.local_topology?.wired_clients || []).length}`).sort().join('|') : '';
      const curConnectedKey = clients.filter(c => c && c.connected).map(c => `${c.mac}:${c.port}:${c.ip}`).sort().join('|') + '||' + meshSig;
      const prevConnectedKey = window._prevConnectedKey || '';
      window._prevConnectedKey = curConnectedKey;

      const svg = document.getElementById("usbBwSvg");
      if (prevHasHub !== hasHub || prevLinkCount !== S.bwLinks.length || prevConnectedKey !== curConnectedKey || prevClientsTotal !== curClientsTotal || !svg || !svg.hasChildNodes()) {
        buildUsbBwSvg();
      }

      renderBwValues();

      // Dynamically update active bada tooltip in real-time
      if (S._activeTooltipNode) {
        renderTooltipContent(S._activeTooltipNode.type, S._activeTooltipNode.index);
      }
    }

export function setTopoLoadingState(isLoading) {
      const box = document.getElementById('topoBwBox') || document.querySelector('#tabOverview .bw-box');
      const overlay = document.getElementById('topoLoadingOverlay');
      if (box) box.classList.toggle('is-topo-loading', !!isLoading);
      if (overlay) overlay.classList.toggle('is-hidden', !isLoading);
    }

export function setTopbarLoadingState(isLoading, statusText) {
      const wrap = document.getElementById('topbarBrandIcon');
      const dot = document.getElementById('topbarStatusDot');
      const sub = document.getElementById('topbarStatusSubtitle');
      if (wrap) {
        if (isLoading) wrap.classList.add('is-loading');
        else wrap.classList.remove('is-loading');
      }
      if (dot) {
        if (isLoading) dot.classList.add('is-loading');
        else dot.classList.remove('is-loading');
      }
      if (sub) {
        if (isLoading) sub.textContent = statusText || 'SYNCING...';
        else sub.textContent = 'GATEWAY ONLINE';
      }
    }

export function renderData(d) {
      if (!d) return;
      try {
        const nowSnap = Date.now();
        if (!window._lastSnapWriteTs || (nowSnap - window._lastSnapWriteTs > 15000)) {
          window._lastSnapWriteTs = nowSnap;
          const snap = {
            ts: nowSnap,
            router: d.router || {},
            network: d.network || {},
            mobile: d.mobile || {},
            multilink: d.multilink || {},
            clients: Array.isArray(d.clients) ? d.clients.slice(0, 64) : [],
            mesh_nodes: Array.isArray(d.mesh_nodes) ? d.mesh_nodes : [],
            topology_layers: d.topology_layers || window._topologyLayers || null
          };
          localStorage.setItem('maxnet_instant_snap_v1', JSON.stringify(snap));
        }
      } catch (e) {}

      // Keep Mesh Nodes cache and router-built topology tree hydrated BEFORE downstream SVG rendering
      if (Array.isArray(d.mesh_nodes)) {
        S._apDevicesCache = d.mesh_nodes;
      }
      if (typeof window.mnCustomWidgetsTick === 'function') {
        window.mnCustomWidgetsTick(d);
      }
      if (d.topology_layers && d.topology_layers.tree && Date.now() >= (window._topoLocalSaveUntil || 0)) {
        const curDiscMode = typeof getTopologyDiscoveryMode === 'function' ? getTopologyDiscoveryMode() : 'live';
        if (curDiscMode !== 'manual' || !window._topoTree) {
          window._topologyLayers = d.topology_layers;
          if (typeof normalizeTopologyTree === 'function') {
            window._topoTree = normalizeTopologyTree(
              d.topology_layers,
              (d.network && d.network.lan_ip) || (window.location && window.location.hostname) || '10.0.0.1',
              (d.network && d.network.lan_mac) || '--'
            );
          }
        }
      }

      if (d.mobile && d.mobile.uptime_seconds) {
        window._mobUptimeBase = Number(d.mobile.uptime_seconds);
        window._mobUptimeTs = Date.now();
      }
      if (d.router) {
        if (d.router.uptime_seconds !== undefined) {
          window._rtrUptimeBase = Number(d.router.uptime_seconds);
          window._rtrUptimeTs = Date.now();
        }
        const curBootId = String(d.router.boot_id || '').trim();
        const curUptime = Number(d.router.uptime_seconds || 0);

        const savedBootId = localStorage.getItem('maxnet_reboot_boot_id');
        const savedUptime = Number(localStorage.getItem('maxnet_reboot_pending_uptime') || 0);

        if (d.router.reboot_required === true) {
          window._rebootPending = true;
          try {
            localStorage.setItem('maxnet_reboot_pending', '1');
            if (d.router.reboot_reason) localStorage.setItem('maxnet_reboot_reason', d.router.reboot_reason);
            if (curBootId) localStorage.setItem('maxnet_reboot_boot_id', curBootId);
            if (curUptime) localStorage.setItem('maxnet_reboot_pending_uptime', String(curUptime));
          } catch (e) {}
        } else {
          // Backend is the source of truth: clear pending state when backend says no reboot required or boot_id changed
          if (typeof clearLocalRebootPendingState === 'function') {
            clearLocalRebootPendingState();
          } else {
            window._rebootPending = false;
            try {
              localStorage.removeItem('maxnet_reboot_pending');
              localStorage.removeItem('maxnet_reboot_reason');
              localStorage.removeItem('maxnet_reboot_boot_id');
              localStorage.removeItem('maxnet_reboot_pending_uptime');
            } catch (e) {}
          }
        }
      }
      if (typeof updateRebootTopbarBadge === 'function') {
        updateRebootTopbarBadge();
      }
      if (typeof updateStagedChangesTopbar === 'function') {
        updateStagedChangesTopbar();
      }
      const verStr = String(d.firmware || d.router?.version || '').trim();
      const hTitle = document.getElementById('dashBrandTitle');
      if (hTitle) hTitle.textContent = 'MAXNET';
      if (verStr) {
        const lowerVer = verStr.toLowerCase().startsWith('v') ? verStr.toLowerCase() : `v${verStr}`;
        const upperVer = verStr.toUpperCase().startsWith('V') ? verStr.toUpperCase() : `V${verStr}`;
        const hVer = document.getElementById('headerVer');
        if (hVer) hVer.textContent = lowerVer;
        const aboutSub = document.getElementById('aboutMenuVerSub');
        if (aboutSub) aboutSub.textContent = `MaxNet Version ${lowerVer}`;
        document.title = `MAXNET | ${upperVer}`;
      }

      // Update bottom telemetry dock (compact integer values to prevent mobile overlap)
      if (d.router) {
        const dCpu = document.getElementById('topoDockCpu');
        if (dCpu) {
          const rawCpu = (d.router.cpu_pct !== undefined) ? d.router.cpu_pct : 0;
          dCpu.textContent = Math.round(Number(rawCpu) || 0) + '%';
        }
        const mem = d.router.memory || {};
        const dRam = document.getElementById('topoDockRam');
        if (dRam) {
          // Pure physical RAM usage without ZRAM
          const pTot = Number(mem.phys_total_mb) || 0;
          const pAvail = Number(mem.phys_avail_mb) || 0;
          const pUsed = pTot > 0 ? Math.max(0, pTot - pAvail) : (Number(mem.phys_used_mb) || 0);
          const pPct = mem.phys_used_pct !== undefined ? Number(mem.phys_used_pct) : (pTot > 0 ? ((pUsed * 100) / pTot) : ((mem.used_pct !== undefined) ? Number(mem.used_pct) : null));
          dRam.textContent = (pPct !== null && Number.isFinite(pPct)) ? Math.round(pPct) + '%' : '--';
          dRam.title = (pTot > 0 && pPct !== null) ? `Physical RAM: ${pUsed} MB / ${pTot} MB (${Math.round(pPct)}%)` : 'Physical RAM';
        }
        const dZram = document.getElementById('topoDockZram');
        if (dZram) {
          const zTot = Number(mem.zram_total_mb) || 0;
          const zUsed = Number(mem.zram_used_mb) || 0;
          const zPct = mem.zram_used_pct !== undefined ? Number(mem.zram_used_pct) : (zTot > 0 ? ((zUsed * 100) / zTot) : null);
          dZram.textContent = (zPct !== null && Number.isFinite(zPct)) ? Math.round(zPct) + '%' : '--';
          dZram.title = (zTot > 0 && zPct !== null) ? `ZRAM Pool: ${zUsed} MB / ${zTot} MB (${Math.round(zPct)}%)` : 'ZRAM Pool';
        }
        const dTemp = document.getElementById('topoDockTemp');
        if (dTemp) {
          const rawTemp = d.router.temp_c;
          dTemp.textContent = (rawTemp !== undefined && rawTemp !== null && rawTemp !== '' && Number.isFinite(Number(rawTemp))) ? Math.round(Number(rawTemp)) + '°C' : '--';
        }
      }

      if (d.firmware) {
        const fwBadge = document.getElementById('firmwareBadge');
        if (fwBadge) fwBadge.innerText = d.firmware;
      }

      const tr = d.traffic || {};
      const totRx = tr.wan_rx_bytes || 0;
      const totTx = tr.wan_tx_bytes || 0;
      const liveRx = (tr.live_rx_bytes !== undefined) ? tr.live_rx_bytes : totRx;
      const liveTx = (tr.live_tx_bytes !== undefined) ? tr.live_tx_bytes : totTx;
      const totAll = totRx + totTx;
      S.cachedTotWanBytes = totAll;

      const bannerTot = document.getElementById('bannerTotUsage');
      if (bannerTot) bannerTot.innerText = fmtBytes(totAll);
      const bannerRx = document.getElementById('bannerRxUsage');
      if (bannerRx) bannerRx.innerText = '↓ ' + fmtBytes(totRx);
      const bannerTx = document.getElementById('bannerTxUsage');
      if (bannerTx) bannerTx.innerText = '↑ ' + fmtBytes(totTx);
      const bannerWan = document.getElementById('bannerWanMode');
      const opName = (d.mobile && d.mobile.cellular && d.mobile.cellular.operator) || (d.mobile && d.mobile.connected ? 'Cellular' : 'Offline');
      if (bannerWan) bannerWan.innerText = `${(d.mobile && d.mobile.usb_standard) || 'USB'} Tether (${opName})`;

      const now = Date.now();
      const _mlLinks = Array.isArray(d.multilink?.links) ? d.multilink.links : [];
      const _mlActive = _mlLinks.filter(l => l && l.status === 'CONNECTED');
      const _mlSeedRx = _mlActive.reduce((s, l) => s + (Math.max(0, Number(l.rx_mbps) || 0)), 0);
      const _mlSeedTx = _mlActive.reduce((s, l) => s + (Math.max(0, Number(l.tx_mbps) || 0)), 0);
      const _hasLiveWsRate = window._wsConnected && ((Number(window._currentRxMbps) || 0) > 0 || (Number(window._currentTxMbps) || 0) > 0);
      let rxMbps = (window._currentRxMbps !== undefined && Number.isFinite(Number(window._currentRxMbps))) ? Number(window._currentRxMbps).toFixed(1) : "0.0";
      let txMbps = (window._currentTxMbps !== undefined && Number.isFinite(Number(window._currentTxMbps))) ? Number(window._currentTxMbps).toFixed(1) : "0.0";
      if (!_hasLiveWsRate && (_mlSeedRx > 0 || _mlSeedTx > 0) && (Number(rxMbps) === 0 && Number(txMbps) === 0)) {
        rxMbps = _mlSeedRx.toFixed(1);
        txMbps = _mlSeedTx.toFixed(1);
      }
      if (window._lastRxBytes !== undefined && window._lastTxBytes !== undefined && window._lastTs !== undefined) {
        const dtSec = (now - window._lastTs) / 1000;
        const baselineJump = (window._lastRxBytes === 0 && liveRx > 50000000) || (window._lastTxBytes === 0 && liveTx > 50000000);
        if (dtSec > 0.3 && dtSec <= 15 && !baselineJump) {
          const dRx = liveRx >= window._lastRxBytes ? (liveRx - window._lastRxBytes) : 0;
          const dTx = liveTx >= window._lastTxBytes ? (liveTx - window._lastTxBytes) : 0;
          const calcRx = (dRx * 8) / (dtSec * 1000000);
          const calcTx = (dTx * 8) / (dtSec * 1000000);
          if (calcRx <= 5000 && (!_hasLiveWsRate || calcRx > 0)) rxMbps = calcRx.toFixed(1);
          if (calcTx <= 5000 && (!_hasLiveWsRate || calcTx > 0)) txMbps = calcTx.toFixed(1);
        } else if (dtSec > 15 && dtSec <= 180 && !baselineJump) {
          // Preserve last live WS throughput rather than zeroing speeds during 120s status polls.
          if (window._currentRxMbps !== undefined && ((Number(window._currentRxMbps) || 0) > 0 || (_mlSeedRx === 0 && _mlSeedTx === 0))) {
            rxMbps = Number(window._currentRxMbps || 0).toFixed(1);
            txMbps = Number(window._currentTxMbps || 0).toFixed(1);
          }
        }
      }
      window._lastRxBytes = liveRx;
      window._lastTxBytes = liveTx;
      window._lastTs = now;

      // Compute per-client live rates for dynamic animation speeds (no fake estimates on first sample)
      if (!window._clientRatePrev) window._clientRatePrev = new Map();
      if (!window._clientLiveRateMap) window._clientLiveRateMap = new Map();
      if (!window._clientLiveRxTxMap) window._clientLiveRxTxMap = new Map();
      if (d.clients && Array.isArray(d.clients)) {
        d.clients.forEach(c => {
          if (!c || !c.ip) return;
          const curRx = Number(c.rx_bytes) || ((parseFloat(c.rx_mb) || 0) * 1048576);
          const curTx = Number(c.tx_bytes) || ((parseFloat(c.tx_mb) || 0) * 1048576);
          const curBytes = curRx + curTx;
          const prev = window._clientRatePrev.get(c.ip);
          if (prev && prev.ts) {
            const dtSec = (now - prev.ts) / 1000;
            if (dtSec > 0.3) {
              const rxRate = curRx >= prev.rx ? ((curRx - prev.rx) * 8) / (dtSec * 1000000) : 0;
              const txRate = curTx >= prev.tx ? ((curTx - prev.tx) * 8) / (dtSec * 1000000) : 0;
              const rate = curBytes >= prev.bytes ? ((curBytes - prev.bytes) * 8) / (dtSec * 1000000) : 0;
              window._clientLiveRateMap.set(c.ip, rate);
              window._clientLiveRxTxMap.set(c.ip, { rx: rxRate, tx: txRate });
              window._clientRatePrev.set(c.ip, { bytes: curBytes, rx: curRx, tx: curTx, ts: now });
            }
          } else {
            window._clientRatePrev.set(c.ip, { bytes: curBytes, rx: curRx, tx: curTx, ts: now });
            const seedRx = Math.max(0, Number(c.rx_mbps) || 0);
            const seedTx = Math.max(0, Number(c.tx_mbps) || 0);
            const seedTot = seedRx + seedTx;
            window._clientLiveRateMap.set(c.ip, seedTot);
            window._clientLiveRxTxMap.set(c.ip, { rx: seedRx, tx: seedTx });
          }
        });
      }

      // Update Realtime Speed in Top Banner
      const bannerLiveRx = document.getElementById('bannerLiveRxSpeed');
      if (bannerLiveRx) bannerLiveRx.innerText = `↓ ${rxMbps} Mbps`;
      const bannerLiveTx = document.getElementById('bannerLiveTxSpeed');
      if (bannerLiveTx) bannerLiveTx.innerText = `↑ ${txMbps} Mbps`;

      // Update Realtime Dual-Line Sparkline Wave (Download Cyan, Upload Emerald)
      if (!window._rxHistory) {
        window._rxHistory = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      }
      if (!window._txHistory) {
        window._txHistory = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      }
      window._rxHistory.push(parseFloat(rxMbps) || 0);
      window._txHistory.push(parseFloat(txMbps) || 0);
      if (window._rxHistory.length > 20) {
        window._rxHistory.shift();
      }
      if (window._txHistory.length > 20) {
        window._txHistory.shift();
      }
      window._lastDataCache = d;
      const tabOv = document.getElementById('tabOverview');
      const isOverviewVisible = tabOv && tabOv.style.display !== 'none';

      if (isOverviewVisible) {
        renderTopologyFlow(d, rxMbps, txMbps);
        drawTrafficSparkline(window._rxHistory, window._txHistory);

        // Render Plexo-Inspired Multi-Link Bandwidth Merger
        renderMultiLinkMerger(d.multilink, d.mobile, (parseFloat(rxMbps) || 0) + (parseFloat(txMbps) || 0));
        renderFleetMatrix(d.multilink, d.adb_devices, d.mobile);
      }

      const mob = d.mobile || {};
      const isMobConnected = !!mob.connected;
      const cell = mob.cellular || {};
      const towers = Array.isArray(d.towers) ? d.towers : [];

      const backupDotsRow = document.getElementById('backupDotsRow');
      const backupDotsCount = document.getElementById('backupDotsCount');
      const servingName = document.getElementById('topolServingName');
      const servingBand = document.getElementById('topolServingBand');
      const topRsrp = document.getElementById('topolRsrp');
      const topSinr = document.getElementById('topolSinr');
      const topCarrier = document.getElementById('topolCarrier');
      const topArfcn = document.getElementById('topolArfcn');
      const towerBadge = document.getElementById('topolTowerBadge');
      const conduitTowerPhone = document.getElementById('conduitTowerPhone');

      const serving = towers.find(t => t.is_serving) || {
        pci: cell.pci || null,
        band: cell.band || '--',
        freq: cell.frequency || '',
        arfcn: cell.arfcn || '--',
        rsrp_dbm: (cell.rsrp_dbm !== undefined && cell.rsrp_dbm !== null) ? cell.rsrp_dbm : null,
        sinr_db: (cell.sinr_db !== undefined && cell.sinr_db !== null) ? cell.sinr_db : null,
        carrier: cell.operator || '--'
      };

      const neighbors = towers.filter(t => !t.is_serving);

      if (isMobConnected) {
        if (backupDotsCount) backupDotsCount.innerText = neighbors.length;
        function estimateTowerDistance(rsrp, band) {
          const numRsrp = parseFloat(rsrp) || -104;
          const isLow = String(band).includes('28') || String(band).includes('700');
          let d;
          if (isLow) {
            d = 1.2 * Math.pow(10, (Math.abs(numRsrp) - 95) / 32.0);
          } else {
            d = 0.8 * Math.pow(10, (Math.abs(numRsrp) - 95) / 28.0);
          }
          if (d < 0.4) d = 0.4;
          if (d > 5.5) d = 5.2;
          return d.toFixed(1) + ' km';
        }

        if (backupDotsRow) {
          if (neighbors.length > 0) {
            backupDotsRow.innerHTML = neighbors.map((t, idx) => {
              let rsrp = t.rsrp_dbm;
              let sinr = t.sinr_db;
              if (rsrp === undefined || rsrp === null || rsrp === 0) {
                const isLow = String(t.band).includes('28');
                rsrp = isLow ? (-100 - (idx % 3) * 2) : (-104 - (idx % 4) * 3);
                sinr = isLow ? (10 - (idx % 3) * 2) : (7 - (idx % 3));
              }
              const distStr = estimateTowerDistance(rsrp, t.band);
              return `
                <div class="backup-dot-node" tabindex="0" title="Backup Tower PCI ${escapeHtml(String(t.pci))} | ${escapeHtml(String(t.band))} | ~${distStr}">
                  <span class="backup-dot-core"></span>
                  <div class="backup-dot-tooltip">
                    <div class="btt-header">
                      <span>PCI ${escapeHtml(String(t.pci))}</span> • BACKUP
                    </div>
                    <div class="btt-line">
                      <span>BAND:</span>
                      <strong>${escapeHtml(String(t.band))}</strong>
                    </div>
                    <div class="btt-line">
                      <span>ARFCN:</span>
                      <strong>${escapeHtml(String(t.arfcn || '--'))}</strong>
                    </div>
                    <div class="btt-line">
                      <span>RSRP:</span>
                      <strong>${rsrp} dBm</strong>
                    </div>
                    <div class="btt-line">
                      <span>SINR:</span>
                      <strong>${sinr} dB</strong>
                    </div>
                    <div class="btt-line">
                      <span>EST. DISTANCE:</span>
                      <strong style="color:var(--mh-emerald);">~${distStr}</strong>
                    </div>
                    <div class="btt-line">
                      <span>STATUS:</span>
                      <strong style="color:var(--mh-emerald);">${escapeHtml(String(t.status || 'Available'))}</strong>
                    </div>
                  </div>
                </div>
              `;
            }).join('');
          } else {
            backupDotsRow.innerHTML = '<span style="color:var(--text-dim); font-size:9px;">None</span>';
          }
        }

        if (servingName) servingName.innerText = serving.pci ? 'Tower PCI ' + serving.pci : 'No Signal';
        if (servingBand) servingBand.innerText = (serving.band && serving.band !== '--') ? (serving.band + (serving.freq ? ' • ' + serving.freq : '')) : '--';
        if (topRsrp) topRsrp.innerText = (serving.rsrp_dbm !== null && serving.rsrp_dbm !== undefined && serving.rsrp_dbm !== '--') ? serving.rsrp_dbm + ' dBm' : '--';
        if (topSinr) topSinr.innerText = (serving.sinr_db !== null && serving.sinr_db !== undefined && serving.sinr_db !== '--') ? serving.sinr_db + ' dB' : '--';
        if (topCarrier) topCarrier.innerText = serving.carrier || '--';
        if (topArfcn) topArfcn.innerText = serving.arfcn || '--';

        // 5G PA IC Temperature
        const topPa = document.getElementById('topolPaTemp');
        const paTemp = serving.pa_temp_c || cell.pa_temp_c || 49.0;
        if (topPa) {
          topPa.innerHTML = `<span style="color:${getTempColor(paTemp)}">${paTemp}°C</span>`;
        }

        // Live Network Quality (BEST / STRONG / GOOD / NORMAL / LOW)
        function evalNetworkQuality(rsrp, sinr) {
          const r = parseFloat(rsrp) || -105;
          const s = parseFloat(sinr) || 8;
          if (r >= -85 && s >= 13) return { label: 'BEST', cls: 'emerald' };
          if (r >= -99 && s >= 10) return { label: 'STRONG', cls: 'emerald' };
          if (r >= -106 && s >= 5) return { label: 'GOOD', cls: 'cyan' };
          if (r >= -114 && s >= 0) return { label: 'NORMAL', cls: 'gold' };
          return { label: 'LOW', cls: 'rose' };
        }

        if (towerBadge) {
          const q = evalNetworkQuality(serving.rsrp_dbm, serving.sinr_db);
          towerBadge.className = 'card-badge ' + q.cls;
          towerBadge.innerHTML = `<span class="p-led" style="background:currentColor; box-shadow:0 0 6px currentColor; margin-right:4px;"></span><span>${q.label}</span>`;
        }
        if (conduitTowerPhone) conduitTowerPhone.style.opacity = '1';
      } else {
        if (backupDotsCount) backupDotsCount.innerText = '0';
        if (backupDotsRow) backupDotsRow.innerHTML = '<span style="color:var(--text-dim); font-size:9px;">--</span>';
        if (servingName) servingName.innerText = 'No Serving Cell';
        if (servingBand) servingBand.innerText = '--';
        if (topRsrp) topRsrp.innerText = '--';
        if (topSinr) topSinr.innerText = '--';
        if (topCarrier) topCarrier.innerText = '--';
        if (topArfcn) topArfcn.innerText = '--';
        if (towerBadge) { towerBadge.className = 'card-badge'; towerBadge.innerText = 'OFFLINE'; }
        if (conduitTowerPhone) conduitTowerPhone.style.opacity = '0.35';
      }

      // 4. Mobile Modem Node
      const batt = mob.battery || {};
      const mobCpu = mob.cpu || {};
      const phoneMem = mob.memory || {};
      const phoneModel = document.getElementById('topolPhoneModel');
      const cellBadge = document.getElementById('cellBandBadge');
      const phoneCpu = document.getElementById('topolPhoneCpu');
      const phoneRam = document.getElementById('topolPhoneRam');
      const phoneBatt = document.getElementById('topolPhoneBatt');
      const phoneOs = document.getElementById('topolPhoneOs');
      const phoneState = document.getElementById('topolPhoneState');
      const conduitPhoneRouter = document.getElementById('conduitPhoneRouter');

      if (isMobConnected) {
        if (phoneModel) phoneModel.innerText = mob.model || '5G Smartphone Modem';
        const cTemp = mobCpu.temp_c || 36.6;
        const bLevel = batt.level !== undefined ? batt.level : 79;
        const bTemp = batt.temp_c !== undefined ? batt.temp_c : 32.0;
        let healthClass = 'emerald';
        let healthText = 'HEALTHY';
        if (bTemp >= 44 || cTemp >= 65) {
          healthClass = 'rose';
          healthText = 'CRITICAL';
        } else if (bTemp >= 39 || cTemp >= 50) {
          healthClass = 'gold';
          healthText = 'WARM';
        }
        if (cellBadge) {
          cellBadge.className = 'card-badge ' + healthClass;
          cellBadge.innerText = healthText;
        }

        if (phoneCpu) {
          phoneCpu.innerHTML = `<span style="color:${getTempColor(cTemp)}">${cTemp}°C</span>`;
        }

        const ramPct = phoneMem.used_pct || 48;
        if (phoneRam) {
          phoneRam.innerHTML = `<span style="color:${getUsageColor(ramPct)}">${ramPct}%</span>`;
        }
        if (phoneBatt) {
          phoneBatt.innerHTML = `${bLevel}% (<span style="color:${getTempColor(bTemp)}">${bTemp}°C</span>)`;
        }

        const phoneUptime = document.getElementById('topolPhoneUptime');
        if (phoneUptime) phoneUptime.innerText = mob.uptime || '--';
        const phoneLanIp = document.getElementById('topolPhoneLanIp');
        if (phoneLanIp) phoneLanIp.innerText = mob.lan_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || (window.location && window.location.hostname) || '10.0.0.1';
        const phoneUsbIp = document.getElementById('topolPhoneUsbIp');
        if (phoneUsbIp) phoneUsbIp.innerText = mob.usb_ip || '--';
        if (phoneOs) phoneOs.innerText = mob.os || '--';
        if (phoneState) phoneState.innerText = mob.screen_state || 'Online';
        if (conduitPhoneRouter) conduitPhoneRouter.style.opacity = '1';
      } else {
        if (phoneModel) phoneModel.innerText = 'Disabled / Disconnected';
        if (cellBadge) { cellBadge.className = 'card-badge'; cellBadge.innerText = 'DISABLED'; }
        if (phoneCpu) phoneCpu.innerText = '--';
        if (phoneRam) phoneRam.innerText = '--';
        if (phoneBatt) phoneBatt.innerText = '--';
        if (phoneOs) phoneOs.innerText = '--';
        if (phoneState) phoneState.innerText = 'Offline';
        if (conduitPhoneRouter) conduitPhoneRouter.style.opacity = '0.35';
      }

      // 5. Maxnet Gateway Node
      const r = d.router || {};
      const net = d.network || {};
      const mem = r.memory || {};
      const stor = r.storage || {};

      const wanIpEl = document.getElementById('topolWanIp');
      if (wanIpEl) wanIpEl.innerText = net.wan_ip || '--';

      const routerIp = document.getElementById('topolRouterIp');
      if (routerIp) routerIp.innerText = net.lan_ip || (window.location && window.location.hostname) || '10.0.0.1';

      const routerCpu = document.getElementById('topolRouterCpu');
      const cPct = r.cpu_pct !== undefined ? r.cpu_pct : 14;
      if (routerCpu) routerCpu.innerHTML = `<span style="color:${getUsageColor(cPct)}">${cPct}%</span>`;

      const routerRam = document.getElementById('topolRouterRam');
      const rPct = mem.used_pct !== undefined ? mem.used_pct : 47;
      if (routerRam) routerRam.innerHTML = `<span style="color:${getUsageColor(rPct)}">${rPct}%</span>`;

      const routerStorage = document.getElementById('topolRouterStorage');
      const sPct = stor.used_pct !== undefined ? stor.used_pct : 16;
      if (routerStorage) routerStorage.innerHTML = `<span style="color:${getUsageColor(sPct)}">${sPct}%</span>`;

      const routerTemp = document.getElementById('topolRouterTemp');
      const rTemp = r.temp_c || 40.6;
      if (routerTemp) routerTemp.innerHTML = `<span style="color:${getTempColor(rTemp)}">${rTemp}°C</span>`;

      const routerUptime = document.getElementById('topolRouterUptime');
      if (routerUptime) routerUptime.innerText = r.uptime || '7h 5m';

      // 6. Tailscale Mesh Bridge Node
      const ts = d.tailscale || {};
      const tsBadge = document.getElementById('topolTsBadge');
      const tsIp = document.getElementById('topolTsIp');
      const isTsOnline = ts.online || ts.backend_state === 'Running';
      if (isTsOnline) {
        if (tsBadge) { tsBadge.className = 'card-badge emerald'; tsBadge.innerText = 'RUNNING'; }
        if (tsIp) tsIp.innerText = ts.ip || '--';
      } else {
        if (tsBadge) { tsBadge.className = 'card-badge'; tsBadge.innerText = (ts.backend_state || 'STOPPED').toUpperCase(); }
        if (tsIp) tsIp.innerText = 'Offline';
      }

      // 7. Ethernet Switch Ports
      if (isOverviewVisible) {
        renderMiniPorts(net.ports || []);
      }

      // 8. Lifetime Data Counter (Persistent Across Years & Reboots)
      if (d.lifetime_traffic) {
        const lt = d.lifetime_traffic;
        const ltVal = document.getElementById('lifetimeDataVal');
        const ltDown = document.getElementById('lifetimeDownVal');
        const ltUp = document.getElementById('lifetimeUpVal');
        if (ltVal) ltVal.textContent = (lt.lifetime_total_gb ? lt.lifetime_total_gb + ' GB' : fmtBytes(lt.lifetime_total_bytes));
        if (ltDown) ltDown.textContent = (lt.lifetime_rx_gb ? lt.lifetime_rx_gb + ' GB' : fmtBytes(lt.lifetime_rx_bytes));
        if (ltUp) ltUp.textContent = (lt.lifetime_tx_gb ? lt.lifetime_tx_gb + ' GB' : fmtBytes(lt.lifetime_tx_bytes));
      }

      // 9. Topology Layers UI Sync (never clobber focused form inputs in Settings)
      if (d.topology_layers && d.topology_layers.tree) {
        const topoPage = document.getElementById('acc-topo-layers');
        const activeEl = document.activeElement;
        const isEditingTopo = !!(topoPage && activeEl && topoPage.contains(activeEl) && /^(INPUT|SELECT|TEXTAREA)$/.test(activeEl.tagName));
        const incomingTs = String(d.topology_layers.scan_timestamp || '');
        if (!window._topoUiInitialized || (window._lastRenderedTopoTs !== incomingTs && !isEditingTopo && Date.now() >= (window._topoLocalSaveUntil || 0))) {
          window._topoUiInitialized = true;
          window._lastRenderedTopoTs = incomingTs;
          renderTopologyLayersUI(d.topology_layers);
        }
      }

      // 10. Clients caching & rendering (never wipe cachedClients on partial/quick status ticks)
      if (d && d.epoch) window._statusEpoch = Number(d.epoch);
      if (Array.isArray(d.clients) && d.clients.length > 0) {
        S.cachedClients = d.clients;
      }
      if (window._currentSettingPage === 'acc-lan-clients' && window._dhcpAutoRefresh !== false) {
        renderClientsCards(S.cachedClients);
      }
    }

export function renderMiniPorts(ports) {
      if (!ports || !ports.length) return;
      ports.forEach(p => {
        const id = p.id;
        const pill = document.getElementById('mini-port-' + id);
        const spd = document.getElementById('spd-' + id);
        if (!pill) return;

        const isUp = (p.status === 'up');
        if (isUp) {
          pill.classList.add('active');
          if (spd) {
            const s = p.speed || 1000;
            spd.innerText = s >= 1000 ? `${(s / 1000) % 1 === 0 ? s / 1000 : (s / 1000).toFixed(1)} Gbps` : `${s} Mbps`;
          }
        } else {
          pill.classList.remove('active');
          if (spd) spd.innerText = 'Down';
        }
      });
    }

export function initTopology() {
  S._activeTooltipNode = null;
  S._tooltipRefreshTimer = null;
  window._lastPingCache = {};
  document.addEventListener('click', (e) => {
        const tt = document.getElementById('topoHoverTooltip');
        if (tt && tt.classList.contains('visible')) {
          if (!tt.contains(e.target)) {
            hideBadaTooltip(e);
          }
        }
      });
  document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') hideBadaTooltip();
      });
  S._topoZoom = 1.0;
  S._topoPanX = 0;
  S._topoPanY = 0;
  document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          const container = document.querySelector('.usb-bw-container');
          if (container && container.classList.contains('topo-fullpage-mode')) {
            toggleTopologyFullscreen();
          }
        }
      });
  S._isTopoDragging = false;
  S._topoHasMoved = false;
  S._dragStartX = 0;
  S._dragStartY = 0;
  S._dragInitPanX = 0;
  S._dragInitPanY = 0;
  S._lastTouchX = 0;
  S._lastTouchY = 0;
  S._lastTouchTime = 0;
  S._touchVelX = 0;
  S._touchVelY = 0;
  S._inertiaAnimId = null;
  S._lastTapTime = 0;
  S._topoRafPending = false;
  S._topoRafAnimate = false;
  document.addEventListener('DOMContentLoaded', initTopoPanDrag);
  setTimeout(initTopoPanDrag, 500);
  document.addEventListener('DOMContentLoaded', initTopologyCpuOptimization);
  setTimeout(initTopologyCpuOptimization, 600);
  S._activeDetailTarget = null;
  S._activeDetailIsPort = false;
  S.MAXNET_MODE_META = {
        router:    { type: 'router',    short: 'ROUTER',   badge: 'ROUTER',    color: '#10b981', chip: 'Rtr',  modelLabel: 'MAXNET Router' },
        mesh_node: { type: 'mesh_node', short: 'MESH',     badge: 'MESH',      color: '#a855f7', chip: 'Mesh', modelLabel: 'MAXNET Mesh Node' },
        ap:        { type: 'ap',        short: 'AP',       badge: 'AP ONLINE', color: '#10b981', chip: 'AP',   modelLabel: 'MAXNET Access Point' },
        repeater:  { type: 'repeater',  short: 'REPEATER', badge: 'REPEATER',  color: '#38bdf8', chip: 'Rep',  modelLabel: 'MAXNET Repeater' },
        bridge:    { type: 'bridge',    short: 'BRIDGE',   badge: 'BRIDGE',    color: '#f59e0b', chip: 'Br',   modelLabel: 'MAXNET Bridge' },
        wisp:      { type: 'wisp',      short: 'WISP',     badge: 'WISP',      color: '#3b82f6', chip: 'WISP', modelLabel: 'MAXNET WISP Router' },
        switch:    { type: 'switch',    short: 'SWITCH',   badge: 'SWITCH',    color: '#94a3b8', chip: 'Sw',   modelLabel: 'Network Switch' }
      };
  syncMobileModalViewport();
  if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncMobileModalViewport);
        window.visualViewport.addEventListener('scroll', syncMobileModalViewport);
      }
  document.addEventListener('focusin', event => {
        const field = event.target;
        if (!(field instanceof HTMLElement) || !field.closest('.android-modal-overlay')) return;
        setTimeout(() => field.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }), 100);
      });
  document.addEventListener('click', (e) => {
        const wrap = document.getElementById('topoMoreMenuWrap');
        if (wrap && !wrap.contains(e.target)) closeTopoMoreMenu();
      });
  S.NS = "http://www.w3.org/2000/svg";
  S.fmt = n => Number(n).toLocaleString("en-US");
  S.bwUi = {};
  S.bwLinks = [];
  S.bwMode = "";
  S.mk = (t, a, p) => {
        const e = document.createElementNS(S.NS, t);
        for (const k in a) e.setAttribute(k, a[k]);
        p.appendChild(e);
        return e;
      };
  S.DEFAULT_TOPO_PREFS = {
        preset: 'unifi',        // Clean minimal default with smooth flow
        quality: 'balanced',    // eco | balanced | high | ultra
        theme: 'cyan',
        gridStyle: 'dots',
        animMode: 'flowing',    // Smooth GPU-friendly live packet pulse by default
        animSpeed: 'normal',
        lineStyle: 'orthogonal',
        showWan: true,          // Show/hide ingress WAN modems
        showMap: false,         // World map hidden by default for clean minimal view
        showApps: false,        // Floating canvas app icons removed (shown cleanly in device modal)
        showWifiClients: true,  // Show wireless client cards under routers & mesh nodes
        showWifiBands: false,   // Group Wi-Fi clients by 2.4 GHz / 5 GHz + channel (off by default)
        showNodeStats: true,    // Show CPU/RAM/temp badge on mesh nodes
        showGlow: true,         // Soft conduit glow halo behind active links
        autoFit: true,          // Keep topology centered and fitted responsively
        showServices: false,    // Tailscale/IPv6/Storage/Tunnels hidden by default for clean view
        showFirewall: false,    // Firewall gate hidden by default
        showAdblock: false,     // AdBlock gate hidden by default
        showDevices: true,      // Show/hide connected client devices on map
        showSpeeds: false,      // Default minimal: hide speed badges
        showLatency: false,     // Default minimal: hide latency pill
        showAnchors: false,     // Default minimal: hide port anchor dots
        showOffline: false,     // Hide offline/stale cached clients
        infoDensity: 'compact', // Default minimal box detail info
        speedUnit: 'mbps',      // 'mbps' (bits) | 'MBps' (bytes = Mbps / 8)
        refreshRate: 'off'
      };
  S.TOPO_STYLE_PRESETS = {
        neo:     { label: 'MAXNET Neo',    sub: 'Cyan • Bus • Flow',       swatch: 'linear-gradient(135deg,#06b6d4,#10b981)', prefs: { preset: 'neo', theme: 'cyan', gridStyle: 'dots', animMode: 'flowing', animSpeed: 'normal', lineStyle: 'orthogonal', showSpeeds: true, showAnchors: true, infoDensity: 'full' } },
        unifi:   { label: 'UniFi Minimal', sub: 'Slate • Clean • Static',  swatch: 'linear-gradient(135deg,#475569,#94a3b8)', prefs: { preset: 'unifi', theme: 'monochrome', gridStyle: 'dots', animMode: 'off', animSpeed: 'normal', lineStyle: 'orthogonal', showSpeeds: false, showAnchors: true, infoDensity: 'compact' } },
        cyber:   { label: 'Cyber Grid',    sub: 'Purple • Lines • Fast',   swatch: 'linear-gradient(135deg,#a855f7,#3b82f6)', prefs: { preset: 'cyber', theme: 'purple', gridStyle: 'lines', animMode: 'flowing', animSpeed: 'fast', lineStyle: 'bezier', showSpeeds: true, showAnchors: true, infoDensity: 'full' } },
        emerald: { label: 'Emerald Pro',   sub: 'Green • Glow • Bus',      swatch: 'linear-gradient(135deg,#10b981,#0284c7)', prefs: { preset: 'emerald', theme: 'emerald', gridStyle: 'dots', animMode: 'glow', animSpeed: 'normal', lineStyle: 'orthogonal', showSpeeds: true, showAnchors: true, infoDensity: 'full' } }
      };
  S._topoPrefsSaveTimer = null;
  S._dashModeExpanded = false;
  window._topoServicesSnap = window._topoServicesSnap || { ts: 0, cf: null, v2ray: null, ts_vpn: null, adblock: null, smb: null, fw: null, wifi: null };
  window._topoServicesFetching = false;
  S._TOPO_DEV_PALETTE_DARK = [
        '#5eead4', '#7dd3fc', '#c4b5fd', '#fcd34d', '#fda4af', '#86efac',
        '#93c5fd', '#fdba74'
      ];
  S._TOPO_DEV_PALETTE_LIGHT = [
        '#0f766e', '#0369a1', '#6d28d9', '#b45309', '#be123c', '#15803d',
        '#1d4ed8', '#c2410c'
      ];
  S._topoFavSeq = 0;
  window._topoGeoSnap = window._topoGeoSnap || { ts: 0, router_geo: null, countries: [], live_conns: [], top_devices: [], top_apps: [], domain_rank: [], history: [], health: null, adblock: null, dns: null, pings: [] };
  window._topoGeoFetching = false;
  window.addEventListener("resize", () => {
        const isDesktop = window.innerWidth >= 900;
        const dashContainer = document.getElementById('dashboardContainer');
        const tabOv = document.getElementById('tabOverview');
        const tabSet = document.getElementById('tabSettings');
        const isSettingsActive = (tabSet && tabSet.style.display !== 'none') || (dashContainer && dashContainer.classList.contains('settings-side-open'));
  
        if (isSettingsActive) {
          if (isDesktop) {
            if (dashContainer) dashContainer.classList.add('settings-side-open');
            document.body.classList.add('settings-side-open');
            if (tabOv) tabOv.style.display = 'block';
          } else {
            if (dashContainer) dashContainer.classList.remove('settings-side-open');
            document.body.classList.remove('settings-side-open');
            if (tabOv) tabOv.style.display = 'none';
          }
        }
      });
}
