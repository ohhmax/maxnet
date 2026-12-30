// MAXNET Router OS — Wi-Fi Radar, Utils & WebUI Prefs
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { SUPPORT_URL } from '../core/config.js';
import { apiFetch, applyStoredAccentColor, applyThemeMode, setThemeMode, updateThemeTriButtons } from './01-core-auth.js';
import { notifyRouterConnectionLost, notifyRouterConnectionRestored } from './00-router-transition.js';
import { drawTrafficSparkline, fetchData, fmtBytes } from './04-navigation-search.js';
import { applyDashboardMode, buildUsbBwSvg, closeModalOverlay, openModalOverlay, renderData, updateLiveTopologySpeeds } from './05-topology.js';
import { setSettingSaveStatus, stageSettingChange, updateStagedChangesTopbar } from './09-settings-modals.js';
import { checkSystemAlerts, updateNotificationBadge } from './14-notifications-webhooks.js';
import { setSwitchLogTypeHook, switchLogType } from './15-logs-services-packages.js';
import { updateTerminalTheme } from './16-terminal-cli.js';
import { fallbackCopyText } from './17-vpn-suite.js';
import { customConfirm, downloadKernelLog, downloadSystemLog, ensureSelectHasOption, openFirmwareFlashModal, showToast } from './18-firmware-backup.js';
import { startWifi5DiagPolling, updateWifiDisplayLabels } from './19-wifi-repeater.js';
import { fetchHwGesturesConfig, openDhcpHistoryModal } from './20-edns-hardware-kernel.js';
import { setHtmlIfChanged, syncMainPageModeUi } from './24-daypart-adblock.js';
import { _getFallbackWifiRadios, loadMainPageModeFromRouter, renderWifiChannelMap } from './25-observatory-monitor.js';

export function closeDhcpHistoryModal() {
      closeModalOverlay(document.getElementById('dhcpHistoryModalOverlay'));
    }

export async function clearDhcpHistoryLedger() {
      if (!(await customConfirm('Clear all historical offline DHCP records and reset consumption counters?', 'Reset Ledger', 'Reset', true))) return;
      try {
        await apiFetch('/cgi-bin/hardware_gestures?action=clear_dhcp_history', { method: 'POST' });
        showToast('DHCP history ledger reset', 'success');
        openDhcpHistoryModal();
        fetchHwGesturesConfig();
      } catch (e) {
        showToast('Error resetting ledger', 'error');
      }
    }

export function getWifiClientList(data) {
      const lists = [data?.clients, data?.stations, data?.wifi_clients, data?.data?.clients, data?.data?.stations].filter(Array.isArray);
      return lists.find(list => list.length > 0) || lists[0] || [];
    }

export function _wifiHashAngle(seed) {
      let h = 2166136261;
      const s = String(seed || '0');
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return ((h >>> 0) % 360) * (Math.PI / 180);
    }

export function _formatMeshNodeMeta(mode) {
      const m = String(mode || '').toLowerCase();
      if (m === 'repeater') {
        return { roleLabel: 'Repeater Node', modeBadge: 'Repeater Mode', shortRole: 'Repeater' };
      }
      if (m === 'ap' || m === 'access_point') {
        return { roleLabel: 'AP Node', modeBadge: 'AP Mode', shortRole: 'AP' };
      }
      return { roleLabel: 'Mesh Node', modeBadge: 'Mesh Mode', shortRole: 'Mesh' };
    }

export function _cleanNodeDisplayName(rawName, label) {
      const r = String(rawName || '').trim();
      if (!r || /^maxnet$/i.test(r) || /^maxnet[-_\s]?(repeater|node|mesh|ap)/i.test(r)) return label;
      return r;
    }

export function _buildMeshNodeLookup() {
      const byMac = new Map();
      const byIp = new Map();
      const byId = new Map();
      let idx = 1;
      const register = (ap) => {
        if (!ap) return;
        const tel = (ap.telemetry && typeof ap.telemetry === 'object') ? ap.telemetry : {};
        const role = String(ap.role || ap.ap_role || '').toLowerCase();
        const rawMode = String(ap.mode || tel.mode || (role.includes('repeater') ? 'repeater' : (role.includes('ap') ? 'ap' : 'mesh_node'))).toLowerCase();
        const id = String(ap.ap_id || ap.id || ap.device_id || '').trim().toLowerCase();
        const mac = String(ap.mac || ap.mac_address || ap.macaddr || ap.bssid || (id && id.includes(':') ? id : '')).trim().toUpperCase();
        const selfMac = String((S.lastStatus && S.lastStatus.router && (S.lastStatus.router.mac || S.lastStatus.router.lan_mac)) || document.getElementById('netHwMac')?.value || '').trim().toUpperCase();
        const selfId = String((S._opModeState && (S._opModeState.self_id || S._opModeState.device_id)) || '').trim().toLowerCase();
        const staArr = Array.isArray(tel.wifi_stations) ? tel.wifi_stations : (Array.isArray(ap.wifi_stations) ? ap.wifi_stations : (Array.isArray(ap.stations) ? ap.stations : null));
        const hasStations = Number(ap.sta_count || 0) > 0 || !!(staArr && staArr.length > 0);
        const isSelf = id === 'root' || role === 'main router' || ap.is_local === true || ap.is_self === true || (selfId && id === selfId) || (selfMac && mac && mac === selfMac);
        if (isSelf || ((role === 'router' || rawMode === 'router') && !hasStations)) return;
        const ip = String(ap.ip || ap.ap_ip || ap.ip_address || tel.lan_ip || '').trim();
        const key = id || mac || ip;
        if (!key) return;
        const meta = _formatMeshNodeMeta(rawMode);
        const rawName = ap.name || ap.ap_name || tel.hostname || ap.hostname || '';
        const parentId = String(ap.parent_id || tel.parent_id || 'root').trim().toLowerCase() || 'root';
        const model = ap.model || tel.model || '';
        const firmware = ap.firmware || tel.firmware || '';
        const backhaul = ap.backhaul || tel.backhaul || null;
        const wifi = ap.wifi || tel.wifi || null;
        const staCount = Number(ap.sta_count ?? (Array.isArray(tel.wifi_stations) ? tel.wifi_stations.length : 0) ?? 0);
        const existing = (id && byId.get(id)) || (mac && byMac.get(mac)) || (ip && byIp.get(ip));
        if (existing) {
          if (!existing.id && id) existing.id = id;
          if (!existing.mac && mac) existing.mac = mac;
          if (!existing.ip && ip) existing.ip = ip;
          if ((!existing.parent_id || existing.parent_id === 'root') && parentId && parentId !== 'root') existing.parent_id = parentId;
          if (!existing.model && model) existing.model = model;
          if (!existing.firmware && firmware) existing.firmware = firmware;
          if (!existing.backhaul && backhaul) existing.backhaul = backhaul;
          if (!existing.wifi && wifi) existing.wifi = wifi;
          if (!existing.sta_count && staCount) existing.sta_count = staCount;
          if (rawMode && (!existing.mode || existing.mode === 'mesh_node')) {
            existing.mode = rawMode;
            existing.roleLabel = meta.roleLabel;
            existing.modeBadge = meta.modeBadge;
            existing.shortRole = meta.shortRole;
          }
          if (existing.id) byId.set(existing.id, existing);
          if (existing.mac) byMac.set(existing.mac, existing);
          if (existing.ip) byIp.set(existing.ip, existing);
          return;
        }
        const num = idx++;
        const label = `Node ${num}`;
        const color = S._MESH_NODE_COLORS[(num - 1) % S._MESH_NODE_COLORS.length];
        const info = {
          id: id || (mac ? mac.toLowerCase() : ip),
          label,
          color,
          name: _cleanNodeDisplayName(rawName, label),
          rawName,
          ip,
          mac,
          parent_id: parentId,
          mode: rawMode,
          roleLabel: meta.roleLabel,
          modeBadge: meta.modeBadge,
          shortRole: meta.shortRole,
          model,
          firmware,
          backhaul,
          wifi,
          sta_count: staCount,
          secure_tunnel: ap.secure_tunnel !== false
        };
        if (info.id) byId.set(info.id, info);
        if (mac) byMac.set(mac, info);
        if (ip) byIp.set(ip, info);
      };
      // Register freshest cgi-bin/wifi ap_sources FIRST, then merge any extra fields from mesh_nodes cache
      if (Array.isArray(S._wifiApSources)) {
        S._wifiApSources.forEach(register);
      }
      if (typeof S._apDevicesCache !== 'undefined' && Array.isArray(S._apDevicesCache)) {
        S._apDevicesCache.forEach(register);
      }
      return { byMac, byIp, byId, nextFallback: idx };
    }

export function _resolveWifiMeshNode(station, lookup) {
      if (!station) return null;
      const mac = String(station.mac || station.mac_address || station.macaddr || station.address || '').trim().toUpperCase();
      const ip = String(station.ip || station.ip_address || '').trim();
      const host = String(station.hostname || station.name || station.device || '').toLowerCase();
      const found = (mac && lookup.byMac.get(mac)) || (ip && lookup.byIp.get(ip));
      if (found) return found;
      const isMeshHint = station.is_mesh_node === true || station.is_mesh === true ||
        String(station.role || station.node_role || '').toLowerCase().includes('mesh') ||
        String(station.role || station.node_role || '').toLowerCase().includes('repeater') ||
        /maxnet[-_\s]?(node|mesh|ap|rep)|mesh[-_\s]?node|repeater/.test(host);
      if (isMeshHint) {
        const num = lookup.nextFallback++;
        const label = `Node ${num}`;
        const mode = host.includes('repeater') || String(station.role || '').toLowerCase().includes('repeater') ? 'repeater' : 'mesh_node';
        const meta = _formatMeshNodeMeta(mode);
        return {
          label,
          color: S._MESH_NODE_COLORS[(num - 1) % S._MESH_NODE_COLORS.length],
          name: label,
          ip,
          mac,
          mode,
          roleLabel: meta.roleLabel,
          modeBadge: meta.modeBadge,
          shortRole: meta.shortRole
        };
      }
      return null;
    }

export function _wifiStationTone(station, meshInfo) {
      const isBlocked = station.blocked === true || station.blocked === 1 || station.blocked === '1';
      if (isBlocked) return { color: '#ef4444', cls: 'is-blocked', tag: 'Blocked' };
      if (meshInfo) return { color: meshInfo.color || '#a855f7', cls: 'is-mesh', tag: meshInfo.label };
      const sigRaw = Number(station.signal ?? station.signal_dbm ?? station.rssi);
      if (Number.isFinite(sigRaw) && sigRaw !== 0 && sigRaw <= -72) {
        return { color: '#f59e0b', cls: 'is-weak', tag: 'Weak' };
      }
      return { color: '#10b981', cls: 'is-5g', tag: 'Device' };
    }

export function estimateWifiDistanceMeters(rssi, is5g) {
      const s = Number(rssi);
      if (!Number.isFinite(s) || s >= 0) return null;
      const txRef = is5g ? -45 : -40;
      const n = is5g ? 3.0 : 2.7;
      const raw = Math.pow(10, (txRef - s) / (10 * n));
      return Math.max(0.5, Math.min(35, raw));
    }

export function _wifiDistanceZone(m) {
      if (m === null) return 'Signal unavailable';
      if (m <= 2.2) return 'Very close • Same desk/spot';
      if (m <= 5.5) return 'Nearby • Same room';
      if (m <= 11.0) return 'Moderate • Next room / 1 wall';
      return 'Far • Multiple walls / low signal';
    }

export function closeWifiRadarClientModal() {
      S._wifiSelectedRadarMac = '';
      const overlay = document.getElementById('wifiRadarClientModal');
      if (overlay) {
        if (typeof closeModalOverlay === 'function') closeModalOverlay(overlay);
        else overlay.style.display = 'none';
      }
      renderWifiRadar(S._wifiAllClients);
    }

export function _countClientsOnMeshNode(meshInfo, allStations) {
      if (!meshInfo || !Array.isArray(allStations)) return 0;
      const mMac = String(meshInfo.mac || '').toUpperCase();
      const mIp = String(meshInfo.ip || '');
      const mName = String(meshInfo.name || '').toLowerCase();
      return allStations.filter(st => {
        const stApId = String(st.ap_id || 'root').trim().toLowerCase();
        if (!stApId || stApId === 'root') return false;
        const stMac = String(st.mac || st.mac_address || '').toUpperCase();
        if (mMac && stMac === mMac) return false;
        if (mIp && String(st.ap_ip || '') === mIp) return true;
        if (mName && String(st.ap_name || '').toLowerCase() === mName) return true;
        if (meshInfo.id && stApId === String(meshInfo.id).toLowerCase()) return true;
        return stApId.includes(mIp || '__never__') || (mMac && stApId.includes(mMac.toLowerCase()));
      }).length;
    }

export function _getMergedWifiDistance(station, meshLookup, allStations) {
      const bandRaw = String(station.band || station.radio || station.frequency || 'Wi-Fi').toLowerCase();
      const is5g = bandRaw.includes('5');
      const rssi = Number(station.signal ?? station.signal_dbm ?? station.rssi);
      const hasSig = Number.isFinite(rssi) && rssi < 0;
      const devDist = hasSig ? estimateWifiDistanceMeters(rssi, is5g) : null;

      const apId = String(station.ap_id || 'root').trim();
      const isViaMesh = apId && apId.toLowerCase() !== 'root';
      if (!isViaMesh) {
        return { total: devDist, hop1: null, hop2: devDist, nodeLabel: '', isViaMesh: false, isWiredBackhaul: false };
      }

      const apIdLow = apId.toLowerCase();
      const srcMesh = (meshLookup && (meshLookup.byId.get(apIdLow) || (station.ap_ip && meshLookup.byIp.get(String(station.ap_ip))))) || null;
      const nodeLabel = srcMesh ? srcMesh.label : (station.ap_name || 'Mesh Node');
      // Find the mesh node's own wireless uplink (prefer real secure tunnel backhaul signal_dbm!)
      let hop1 = null;
      if (srcMesh && srcMesh.backhaul && Number.isFinite(Number(srcMesh.backhaul.signal_dbm)) && Number(srcMesh.backhaul.signal_dbm) < 0) {
        hop1 = estimateWifiDistanceMeters(Number(srcMesh.backhaul.signal_dbm), true);
      }
      if (hop1 === null && Array.isArray(allStations)) {
        const nodeSta = allStations.find(x => {
          if (String(x.ap_id || 'root').toLowerCase() !== 'root') return false;
          const xm = String(x.mac || x.mac_address || '').toUpperCase();
          const xi = String(x.ip || x.ip_address || '');
          const xh = String(x.hostname || x.name || '').toLowerCase();
          return (srcMesh && srcMesh.mac && xm === String(srcMesh.mac).toUpperCase()) ||
            (srcMesh && srcMesh.ip && xi === String(srcMesh.ip)) ||
            (station.ap_ip && xi === String(station.ap_ip)) ||
            (srcMesh && srcMesh.name && xh && xh === String(srcMesh.name).toLowerCase());
        });
        if (nodeSta) {
          const nRssi = Number(nodeSta.signal ?? nodeSta.signal_dbm ?? nodeSta.rssi);
          const n5g = String(nodeSta.band || nodeSta.radio || '').toLowerCase().includes('5');
          if (Number.isFinite(nRssi) && nRssi < 0) hop1 = estimateWifiDistanceMeters(nRssi, n5g);
        }
      }
      const isWiredBackhaul = (hop1 === null);
      const total = (hop1 !== null && devDist !== null)
        ? Math.min(60, hop1 + devDist)
        : (devDist !== null ? devDist : hop1);
      return { total, hop1, hop2: devDist, nodeLabel, isViaMesh: true, isWiredBackhaul };
    }

export function openWifiRadarClientModal(mac) {
      const clean = String(mac || '').trim().toUpperCase();
      const s = (S._wifiAllClients || []).find(x => String(x.mac || x.mac_address || x.macaddr || x.address || '').trim().toUpperCase() === clean);
      if (!s) return;
      S._wifiSelectedRadarMac = clean;
      renderWifiRadar(S._wifiAllClients);

      const overlay = document.getElementById('wifiRadarClientModal');
      if (!overlay) return;
      const meshLookup = _buildMeshNodeLookup();
      const meshInfo = _resolveWifiMeshNode(s, meshLookup);
      const meshChildCount = meshInfo ? _countClientsOnMeshNode(meshInfo, S._wifiAllClients) : 0;
      const isBlocked = s.blocked === true || s.blocked === 1 || s.blocked === '1';
      const isConnected = s.connected === true || s.connected === 1 || s.connected === '1';
      const rawName = String(s.hostname || s.name || s.device || 'Wi-Fi Device').trim();
      const name = meshInfo ? `${meshInfo.label} (${rawName})` : rawName;
      const ip = s.ip || s.ip_address || '--';
      const bandRaw = String(s.band || s.radio || s.frequency || 'Wi-Fi');
      const is5g = bandRaw.toLowerCase().includes('5');
      const bandLbl = is5g ? '5 GHz' : (bandRaw.toLowerCase().includes('2') ? '2.4 GHz' : bandRaw);
      const rssi = Number(s.signal ?? s.signal_dbm ?? s.rssi);
      const hasSig = Number.isFinite(rssi) && rssi < 0;
      const distObj = _getMergedWifiDistance(s, meshLookup, S._wifiAllClients);
      const dist = distObj.total;
      const tone = _wifiStationTone(s, meshInfo);
      const qLbl = isBlocked ? 'Blocked' : (hasSig ? (rssi >= -55 ? 'Strong' : (rssi >= -70 ? 'Good' : 'Weak')) : 'Unknown');
      const tx = s.tx_mbps ?? s.tx_rate ?? s.txrate;
      const rx = s.rx_mbps ?? s.rx_rate ?? s.rxrate;
      const apId = String(s.ap_id || 'root');
      const srcMesh = (apId !== 'root' && meshLookup.byId.get(apId.toLowerCase())) || null;
      const activeNode = meshInfo || srcMesh;
      const nodeColor = (activeNode && activeNode.color) || '#a855f7';
      const apLbl = apId !== 'root'
        ? (srcMesh ? `${srcMesh.label} • ${srcMesh.modeBadge}` : 'Mesh Node')
        : (s.ap_role === 'Mesh Node' || s.ap_role === 'AP Node' || s.ap_role === 'Repeater Node' ? 'This Node' : 'Main Router');
      const validMac = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(clean);

      const ico = document.getElementById('wrModalIco');
      if (ico) {
        ico.className = `wr-modal-ico ${tone.cls}`;
        if (meshInfo) ico.style.setProperty('--node-color', nodeColor);
        else ico.style.removeProperty('--node-color');
        ico.innerHTML = meshInfo
          ? '<svg viewBox="0 0 24 24"><rect x="2" y="13" width="20" height="8" rx="2"/><circle cx="7" cy="17" r="1"/><path d="M12 13V7"/><path d="M8.5 5a5 5 0 0 1 7 0"/><path d="M6 2.5a8.5 8.5 0 0 1 12 0"/></svg>'
          : '<svg viewBox="0 0 24 24"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>';
      }
      const title = document.getElementById('wrModalTitle');
      if (title) title.textContent = meshInfo ? `${meshInfo.label} · ${meshInfo.shortRole}` : rawName;
      const pills = document.getElementById('wrModalPills');
      if (pills) {
        pills.innerHTML = [
          meshInfo ? `<span class="wc-pill is-mesh" style="--node-color:${nodeColor}">${escapeHtml(meshInfo.modeBadge)} · ${meshChildCount} dev</span>` : '',
          `<span class="wc-pill ${is5g ? '' : 'is-2g'}">${escapeHtml(bandLbl)}</span>`,
          `<span class="wc-pill ${tone.cls === 'is-mesh' ? (hasSig && rssi <= -72 ? 'is-weak' : '') : tone.cls}">${escapeHtml(qLbl)}</span>`
        ].filter(Boolean).join('');
      }
      const distEl = document.getElementById('wrModalDist');
      if (distEl) distEl.textContent = dist !== null ? `~${dist.toFixed(1)} m` : '~-- m';
      const zoneEl = document.getElementById('wrModalZone');
      if (zoneEl) {
        zoneEl.textContent = distObj.isViaMesh
          ? `Merged total from Main Router`
          : _wifiDistanceZone(dist);
      }
      const hopsEl = document.getElementById('wrModalHops');
      if (hopsEl) {
        if (distObj.isViaMesh && distObj.hop1 !== null && distObj.hop2 !== null) {
          hopsEl.style.display = 'block';
          hopsEl.textContent = `Main → ${distObj.nodeLabel} (~${distObj.hop1.toFixed(1)}m) + → Device (~${distObj.hop2.toFixed(1)}m)`;
        } else if (distObj.isViaMesh && distObj.hop2 !== null) {
          hopsEl.style.display = 'block';
          hopsEl.textContent = `From ${distObj.nodeLabel} (~${distObj.hop2.toFixed(1)}m • wired/unknown backhaul)`;
        } else {
          hopsEl.style.display = 'none';
          hopsEl.textContent = '';
        }
      }
      const rssiEl = document.getElementById('wrModalRssi');
      if (rssiEl) {
        rssiEl.textContent = hasSig ? `${Math.round(rssi)} dBm` : 'N/A';
        rssiEl.style.color = tone.color;
      }
      const qEl = document.getElementById('wrModalQuality');
      if (qEl) qEl.textContent = qLbl;

      const kv = document.getElementById('wrModalKvGrid');
      if (kv) {
        const rows = [
          meshInfo ? ['Devices Connected', `${meshChildCount} client${meshChildCount === 1 ? '' : 's'}`] : null,
          ['IP Address', ip],
          ['MAC Address', clean || '--'],
          ['TX Speed', tx !== undefined && tx !== null && tx !== '' ? `${tx} Mbps` : 'Auto'],
          rx !== undefined && rx !== null && rx !== '' ? ['RX Speed', `${rx} Mbps`] : null,
          ['Connected To', apLbl]
        ].filter(Boolean);
        kv.innerHTML = rows.map(([k, v]) => `<div class="wr-kv-row"><span>${escapeHtml(k)}</span><b>${escapeHtml(String(v))}</b></div>`).join('');
      }

      const acts = document.getElementById('wrModalActions');
      if (acts) {
        if (!validMac) {
          acts.style.gridTemplateColumns = '1fr';
          acts.innerHTML = '<button type="button" class="wr-modal-btn" onclick="closeWifiRadarClientModal()">Close</button>';
        } else {
          const kickSvg = '<svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
          const blkSvg = isBlocked
            ? '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>'
            : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>';
          acts.style.gridTemplateColumns = isConnected ? 'repeat(2, minmax(0, 1fr))' : '1fr';
          const drillBtn = (meshInfo && meshInfo.id)
            ? `<button type="button" class="wr-modal-btn is-drill" style="--node-color:${nodeColor}" data-ap-id="${escapeHtml(meshInfo.id)}" onclick="focusWifiRadarNode(this.dataset.apId); closeWifiRadarClientModal();"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg><span>Open ${escapeHtml(meshInfo.label)} (${meshChildCount} devices)</span></button>`
            : '';
          acts.innerHTML = `
            ${drillBtn}
            ${isConnected ? `<button type="button" class="wr-modal-btn is-kick" data-mac="${escapeHtml(clean)}" data-ap-id="${escapeHtml(apId)}" data-name="${escapeHtml(name)}" onclick="confirmWifiClientAction('client_kick', this.dataset.mac, false, this.dataset.apId, this.dataset.name)">${kickSvg}<span>Kick</span></button>` : ''}
            <button type="button" class="wr-modal-btn ${isBlocked ? 'is-unblock' : 'is-block'}" data-mac="${escapeHtml(clean)}" data-block="${!isBlocked ? '1' : '0'}" data-ap-id="${escapeHtml(apId)}" data-name="${escapeHtml(name)}" onclick="confirmWifiClientAction('client_block', this.dataset.mac, this.dataset.block === '1', this.dataset.apId, this.dataset.name)">${blkSvg}<span>${isBlocked ? 'Unblock' : 'Block'}</span></button>
          `;
        }
      }

      if (typeof openModalOverlay === 'function') openModalOverlay(overlay);
      else overlay.style.display = 'flex';
    }

export async function confirmWifiClientAction(action, mac, blocked, apId, name) {
      const label = name || mac || 'this device';
      let ok = true;
      if (typeof customConfirm === 'function') {
        if (action === 'client_kick') {
          ok = await customConfirm(
            `Disconnect "${label}" from Wi-Fi? It can reconnect automatically.`,
            'Kick Wi-Fi Device',
            'Kick Now',
            false
          );
        } else if (blocked) {
          ok = await customConfirm(
            `Block "${label}" from connecting to Wi-Fi until you unblock it?`,
            'Block Wi-Fi Device',
            'Block Device',
            true
          );
        } else {
          ok = await customConfirm(
            `Allow "${label}" to connect to Wi-Fi again?`,
            'Unblock Wi-Fi Device',
            'Unblock',
            false
          );
        }
      }
      if (!ok) return;
      closeWifiRadarClientModal();
      await wifiClientAction(action, mac, blocked, apId, name);
    }

export function selectWifiRadarClient(mac) {
      openWifiRadarClientModal(mac);
    }

export function _getFocusedNodeInfo(meshLookup) {
      const fid = String(S._wifiRadarFocusApId || 'root').trim().toLowerCase();
      if (!fid || fid === 'root') return null;
      return meshLookup.byId.get(fid) || null;
    }

export function _buildNodeRadiosFromWifiObj(nodeInfo, stationsOnNode) {
      if (!nodeInfo || !nodeInfo.wifi) return [];
      const parseBw = (ht, def) => {
        const m = String(ht || '').match(/(\d+)/);
        return m ? Number(m[1]) : def;
      };
      const out = [];
      const r2 = nodeInfo.wifi.radio_2g;
      if (r2 && r2.enabled !== false) {
        out.push({
          band: '2.4 GHz',
          channel: Number(r2.channel) || 0,
          width_mhz: parseBw(r2.htmode, 20),
          ssid: r2.ssid || '',
          clients: stationsOnNode.filter(s => !String(s.band || '').toLowerCase().includes('5')).length
        });
      }
      const r5 = nodeInfo.wifi.radio_5g;
      if (r5 && r5.enabled !== false) {
        out.push({
          band: '5 GHz',
          channel: Number(r5.channel) || 0,
          width_mhz: parseBw(r5.htmode, 80),
          ssid: r5.ssid || '',
          clients: stationsOnNode.filter(s => String(s.band || '').toLowerCase().includes('5')).length
        });
      }
      return out;
    }

export function focusWifiRadarNode(apId) {
      const next = String(apId || 'root').trim().toLowerCase() || 'root';
      S._wifiRadarFocusApId = next;
      S._wifiSelectedRadarMac = '';
      renderWifiRadar(S._wifiAllClients);
    }

export function onWifiRadarCenterTap() {
      const meshLookup = _buildMeshNodeLookup();
      const focusNode = _getFocusedNodeInfo(meshLookup);
      if (!focusNode) return;
      const parentId = focusNode.parent_id && focusNode.parent_id !== focusNode.id ? focusNode.parent_id : 'root';
      focusWifiRadarNode(parentId);
    }

export function _renderWifiBroadcastWaves(radios, focusNode) {
      const layer = document.getElementById('wifiBroadcastWavesLayer');
      const strip = document.getElementById('wifiRadarWavesStrip');
      const list = Array.isArray(radios) ? radios : [];
      const r2 = list.find(r => String(r.band || '').toLowerCase().includes('2'));
      const r5 = list.find(r => String(r.band || '').toLowerCase().includes('5'));
      if (layer) {
        const wParts = [];
        if (r2) {
          const ch2 = Number(r2.channel) > 0 ? `Ch ${r2.channel}` : 'Auto';
          const bw2 = Number(r2.width_mhz) || 20;
          const sw2 = bw2 >= 40 ? 1.8 : 1.25;
          wParts.push(`<circle class="wu-bcast-wave is-2g" cx="160" cy="160" r="134" stroke-width="${sw2}"/>`);
          wParts.push(`<circle class="wu-bcast-wave is-2g is-d2" cx="160" cy="160" r="134" stroke-width="${sw2}"/>`);
          wParts.push(`<text class="wu-bcast-wave-lbl" x="78" y="258" fill="#38bdf8">2.4G ${escapeHtml(ch2)}</text>`);
        }
        if (r5) {
          const ch5 = Number(r5.channel) > 0 ? `Ch ${r5.channel}` : 'Auto';
          const bw5 = Number(r5.width_mhz) || 80;
          const sw5 = bw5 >= 160 ? 2.4 : (bw5 >= 80 ? 1.8 : 1.3);
          wParts.push(`<circle class="wu-bcast-wave is-5g" cx="160" cy="160" r="112" stroke-width="${sw5}"/>`);
          wParts.push(`<circle class="wu-bcast-wave is-5g is-d2" cx="160" cy="160" r="112" stroke-width="${sw5}"/>`);
          wParts.push(`<text class="wu-bcast-wave-lbl" x="242" y="258" fill="#10b981">5G ${escapeHtml(ch5)}</text>`);
        }
        const sig = `${focusNode ? focusNode.id : 'root'}|${r2 ? r2.channel + ':' + r2.width_mhz : 'off'}|${r5 ? r5.channel + ':' + r5.width_mhz : 'off'}`;
        setHtmlIfChanged(layer, sig, wParts.join(''));
      }
      if (strip) {
        const pills = [];
        if (r2) {
          const ch2 = Number(r2.channel) > 0 ? `Ch ${r2.channel}` : 'Auto';
          const bw2 = Number(r2.width_mhz) || 20;
          pills.push(`<span class="wu-bcast-pill is-2g"><i></i>2.4 GHz &middot; ${escapeHtml(ch2)} &middot; ${bw2} MHz</span>`);
        }
        if (r5) {
          const ch5 = Number(r5.channel) > 0 ? `Ch ${r5.channel}` : 'Auto';
          const bw5 = Number(r5.width_mhz) || 80;
          pills.push(`<span class="wu-bcast-pill is-5g"><i></i>5 GHz &middot; ${escapeHtml(ch5)} &middot; ${bw5} MHz</span>`);
        }
        strip.style.display = pills.length > 0 ? 'flex' : 'none';
        const pSig = `${focusNode ? focusNode.id : 'root'}|${pills.length}|${r2 ? r2.channel + ':' + r2.width_mhz : '0'}|${r5 ? r5.channel + ':' + r5.width_mhz : '0'}`;
        setHtmlIfChanged(strip, pSig, pills.join(''));
      }
    }

export function renderWifiRadar(stationsInput) {
      const layer = document.getElementById('wifiRadarDotsLayer');
      const emptyHint = document.getElementById('wifiRadarEmptyHint');
      const sub = document.getElementById('wifiRadarSub');
      const elTotal = document.getElementById('wifiStatTotal');
      const el5g = document.getElementById('wifiStat5g');
      const el2g = document.getElementById('wifiStat2g');
      const focusBar = document.getElementById('wifiRadarFocusBar');
      const cPulse = document.getElementById('wifiRadarCenterPulse');
      const cCore = document.getElementById('wifiRadarCenterCore');
      const cLbl = document.getElementById('wifiRadarCenterLbl');
      if (!layer) return;

      const all = Array.isArray(stationsInput) ? stationsInput : [];
      const meshLookup = _buildMeshNodeLookup();
      const focusNode = _getFocusedNodeInfo(meshLookup);
      if (!focusNode && S._wifiRadarFocusApId !== 'root') S._wifiRadarFocusApId = 'root';

      // Center Sun (Main Router) or Focused Node Planet visual
      const isMeshFocused = Boolean(focusNode);
      const focusColor = isMeshFocused ? (focusNode.color || '#a855f7') : '';
      const stageEl = document.getElementById('wifiRadarStage');
      if (stageEl) {
        if (isMeshFocused) stageEl.style.setProperty('--node-color', focusColor);
        else stageEl.style.removeProperty('--node-color');
      }
      const cGroup = document.getElementById('wifiRadarCenterGroup');
      const cRing = document.getElementById('wifiRadarCenterRing');
      if (cGroup) {
        if (isMeshFocused) cGroup.style.setProperty('--node-color', focusColor);
        else cGroup.style.removeProperty('--node-color');
      }
      if (cRing) {
        cRing.style.display = isMeshFocused ? 'block' : 'none';
        if (isMeshFocused) cRing.style.stroke = focusColor;
      }
      if (cPulse) {
        cPulse.classList.toggle('is-mesh-focus', isMeshFocused);
        if (isMeshFocused) cPulse.style.fill = focusColor;
        else cPulse.style.removeProperty('fill');
      }
      if (cCore) {
        cCore.classList.toggle('is-mesh-focus', isMeshFocused);
        cCore.classList.toggle('wu-sun-core', !isMeshFocused);
        if (isMeshFocused) cCore.style.fill = focusColor;
        else cCore.style.removeProperty('fill');
      }
      if (cLbl) {
        cLbl.classList.toggle('is-mesh-focus', isMeshFocused);
        cLbl.textContent = isMeshFocused ? String(focusNode.label || 'NODE 1').toUpperCase() : 'ROUTER';
        if (isMeshFocused) cLbl.style.fill = focusColor;
        else cLbl.style.removeProperty('fill');
      }

      // Color-matched node badges on separate Bands & Channel Map group headers
      const bandsBadge = document.getElementById('wifiBandsNodeBadge');
      const chanBadge = document.getElementById('wifiChanNodeBadge');
      [bandsBadge, chanBadge].forEach(b => {
        if (!b) return;
        if (!isMeshFocused) {
          b.style.display = 'none';
          b.textContent = '';
        } else {
          b.style.display = 'inline-flex';
          b.style.setProperty('--node-color', focusColor);
          b.textContent = `${focusNode.label} · ${focusNode.shortRole}`;
        }
      });

      // Breadcrumb + color-matched Mode Capsule + Tunnel Info Bar
      if (focusBar) {
        if (!focusNode) {
          focusBar.style.display = 'none';
          focusBar.innerHTML = '';
        } else {
          const chain = [];
          let cur = focusNode;
          const seen = new Set();
          while (cur && !seen.has(cur.id)) {
            seen.add(cur.id);
            chain.unshift(cur);
            cur = (cur.parent_id && cur.parent_id !== 'root') ? meshLookup.byId.get(cur.parent_id) : null;
          }
          const crumbsHtml = [
            `<button type="button" class="wr-crumb-btn" onclick="focusWifiRadarNode('root')">Main Router</button>`,
            ...chain.map((n, i) => `<span class="wr-crumb-sep">&rsaquo;</span><button type="button" class="wr-crumb-btn${i === chain.length - 1 ? ' is-active' : ''}" style="${i === chain.length - 1 ? `--node-color:${n.color}` : ''}" data-ap-id="${escapeHtml(n.id)}" onclick="focusWifiRadarNode(this.dataset.apId)">${escapeHtml(n.label)}</button>`)
          ].join('');
          const bh = focusNode.backhaul;
          const metaParts = [
            focusNode.model || focusNode.roleLabel || '',
            focusNode.firmware || '',
            bh && bh.signal_dbm ? `Backhaul ${bh.signal_dbm} dBm` : '',
            bh && bh.link_mbps ? `${bh.link_mbps} Mbps` : '',
            focusNode.ip || ''
          ].filter(Boolean).join(' • ');
          focusBar.style.display = 'flex';
          focusBar.style.setProperty('--node-color', focusColor);
          focusBar.innerHTML = `
            <div class="wr-focus-top">
              <div class="wr-crumbs">${crumbsHtml}</div>
              <span class="wr-tunnel-pill" style="--node-color:${focusColor}"><i></i>${escapeHtml(focusNode.modeBadge)}</span>
            </div>
            ${metaParts ? `<div class="wr-tunnel-meta">${escapeHtml(metaParts)}</div>` : ''}
          `;
        }
      }

      // Build lists for WiFi Universe (Sun + Planets + Node mini-orbits with Moon devices!)
      const activeTargetId = focusNode ? focusNode.id : 'root';
      const parentIdTarget = focusNode ? focusNode.id : 'root';

      // Child MaxNet nodes directly attached to the current center (Main Router or focused Node)
      const childNodes = [];
      const seenNodes = new Set();
      meshLookup.byId.forEach(n => {
        if (!n || seenNodes.has(n)) return;
        seenNodes.add(n);
        if (focusNode && n.id === focusNode.id) return;
        const pId = String(n.parent_id || 'root').trim().toLowerCase() || 'root';
        if (pId === parentIdTarget) childNodes.push(n);
      });

      // Helper: check if a station record represents one of the child nodes (so it isn't plotted twice)
      const matchChildNode = (st) => {
        const sm = String(st.mac || st.mac_address || '').trim().toUpperCase();
        const si = String(st.ip || st.ip_address || '').trim();
        return childNodes.find(n => (n.mac && sm === n.mac) || (n.ip && si === n.ip)) || null;
      };

      // Direct non-node client devices attached to current center
      const directClients = all.filter(s => {
        const aid = String(s.ap_id || 'root').trim().toLowerCase() || 'root';
        const matchFocusIp = Boolean(focusNode && focusNode.ip && aid !== 'root' && String(s.ap_ip || '').trim() === focusNode.ip);
        if (aid !== parentIdTarget && !matchFocusIp) return false;
        if (matchChildNode(s)) return false;
        return true;
      });

      // Devices orbiting a child Node (shown as MOONS inside that Node's mini-orbit!)
      const getMoonsForNode = (n) => all.filter(s => {
        const aid = String(s.ap_id || 'root').trim().toLowerCase();
        if (!aid || aid === 'root') return false;
        const sm = String(s.mac || s.mac_address || s.macaddr || s.address || '').trim().toUpperCase();
        if (n.mac && sm === n.mac) return false;
        if (n.id && aid === n.id) return true;
        if (n.ip && String(s.ap_ip || '').trim() === n.ip) return true;
        if (n.mac && aid === n.mac.toLowerCase()) return true;
        return false;
      });

      // Total visible universe devices under this center (direct + moons under child nodes + child nodes themselves if no moons? Count real clients cleanly)
      const universeClients = [...directClients];
      childNodes.forEach(n => {
        universeClients.push(...getMoonsForNode(n));
      });
      const statList = universeClients.length > 0 ? universeClients : (focusNode ? [] : all.filter(s => !matchChildNode(s)));

      let cnt5 = 0, cnt2 = 0;
      statList.forEach(s => {
        const b = String(s.band || s.radio || s.frequency || '').toLowerCase();
        if (b.includes('5')) cnt5++; else cnt2++;
      });

      const totalCount = universeClients.length;
      if (elTotal) elTotal.textContent = String(totalCount);
      if (el5g) el5g.textContent = String(cnt5);
      if (el2g) el2g.textContent = String(cnt2);
      if (emptyHint) {
        const totallyEmpty = directClients.length === 0 && childNodes.length === 0;
        emptyHint.style.display = totallyEmpty ? 'block' : 'none';
        emptyHint.textContent = focusNode
          ? `No devices connected to ${focusNode.label} right now.`
          : 'No Wi-Fi devices connected right now.';
      }

      // Sync live broadcasting wave rings, band pills & channel learning map to focused node!
      const focusedRadios = focusNode
        ? _buildNodeRadiosFromWifiObj(focusNode, directClients)
        : (window._settingsObsSnap && Array.isArray(window._settingsObsSnap.radios) ? window._settingsObsSnap.radios : _getFallbackWifiRadios());
      _renderWifiBroadcastWaves(focusedRadios, focusNode);
      if (typeof renderWifiChannelMap === 'function') renderWifiChannelMap(focusedRadios);
      const bandsBar = document.getElementById('wifiRadarBandsBar');
      if (bandsBar && focusedRadios.length > 0) {
        const r2 = focusedRadios.find(r => String(r.band || '').toLowerCase().includes('2'));
        const r5 = focusedRadios.find(r => String(r.band || '').toLowerCase().includes('5'));
        const pillHtml = (r, is5) => {
          const title = is5 ? '5 GHz' : '2.4 GHz';
          const tag = focusNode ? `${focusNode.label} · ${focusNode.shortRole}` : (is5 ? 'Max Speed' : 'Long Range');
          const ch = r && Number(r.channel) > 0 ? `Ch ${r.channel}` : 'Auto';
          const w = r && r.width_mhz ? `${r.width_mhz} MHz` : '-- MHz';
          const pwr = r && r.tx_power_dbm ? ` • ${r.tx_power_dbm} dBm` : '';
          const subTxt = r ? `${r.ssid || r.iface || ''}${pwr}` : 'Off / Unavailable';
          return `<div class="wr-band-pill ${is5 ? 'is-5g' : 'is-2g'}"><div class="wr-band-head"><b>${title}</b><span>${escapeHtml(tag)}</span></div><div class="wr-band-meta">${escapeHtml(ch)} &bull; ${escapeHtml(w)}</div><div class="wr-band-sub">${escapeHtml(subTxt)}</div></div>`;
        };
        const sig = `${activeTargetId}|${r2 ? r2.channel + ':' + r2.width_mhz + ':' + r2.ssid : 'off'}|${r5 ? r5.channel + ':' + r5.width_mhz + ':' + r5.ssid : 'off'}`;
        setHtmlIfChanged(bandsBar, sig, pillHtml(r2, false) + pillHtml(r5, true));
      }

      // --- SOLAR SYSTEM PLANETARY LAYOUT (320x320, center 160,160) ---
      const cx = 160, cy = 160;
      const nowMs = Date.now();
      const targetChanged = S._wifiRadarPrevTargetId !== activeTargetId;
      if (targetChanged) {
        S._wifiRadarPrevNodes.clear();
        S._wifiRadarLeavingNodes.clear();
        S._wifiRadarPrevTargetId = activeTargetId;
      }

      const curNodesMap = new Map();
      const parts = [];

      const renderDevicePlanet = (s, xN, yN, isMoon, idx) => {
        const mac = String(s.mac || s.mac_address || s.macaddr || s.address || `DEV-${idx}`).trim().toUpperCase();
        const rawName = String(s.hostname || s.name || s.device || 'Device').trim();
        const maxLen = isMoon ? 8 : 10;
        const shortName = rawName.length > maxLen ? rawName.slice(0, maxLen - 1) + '…' : rawName;
        const tone = _wifiStationTone(s, null);
        const isSel = Boolean(S._wifiSelectedRadarMac && mac === S._wifiSelectedRadarMac);
        const x = xN.toFixed(1);
        const y = yN.toFixed(1);
        const rDot = isMoon ? (isSel ? 4.4 : 3.4) : (isSel ? 5.6 : 4.2);
        const rHalo = isMoon ? (isSel ? 9.5 : 7.0) : (isSel ? 12.5 : 9.0);
        const tagCls = isMoon ? 'wu-moon-tag' : 'wr-client-tag';
        const tagY = (yN + rDot + (isMoon ? 8.5 : 10)).toFixed(1);
        const ghost = `
          <g class="wr-client-node is-leaving" style="color:${tone.color};">
            <circle class="wr-client-halo" cx="${x}" cy="${y}" r="${rHalo}" fill="${tone.color}"/>
            <circle class="wr-client-dot" cx="${x}" cy="${y}" r="${rDot}" fill="${tone.color}"/>
            <text class="${tagCls}" x="${x}" y="${tagY}">${escapeHtml(shortName)}</text>
          </g>`;
        curNodesMap.set(mac, ghost);
        S._wifiRadarLeavingNodes.delete(mac);
        return `
          <g class="wr-client-node wu-planet-node${isSel ? ' is-selected' : ''}" style="color:${tone.color};" data-mac="${escapeHtml(mac)}" onclick="openWifiRadarClientModal(this.dataset.mac)">
            <circle class="wr-client-halo" cx="${x}" cy="${y}" r="${rHalo}" fill="${tone.color}"/>
            <circle class="wr-client-dot" cx="${x}" cy="${y}" r="${rDot}" fill="${tone.color}"/>
            <text class="${tagCls}" x="${x}" y="${tagY}">${escapeHtml(shortName)}</text>
          </g>`;
      };

      // 0) When focused on a Node, show its parent (Main Router or parent Node) right inside this radar!
      let parentAngleReserved = null;
      if (focusNode) {
        const pId = String(focusNode.parent_id || 'root').trim().toLowerCase() || 'root';
        const parentMesh = (pId !== 'root' && pId !== focusNode.id) ? meshLookup.byId.get(pId) : null;
        const pLabel = parentMesh ? parentMesh.label : 'Main Router';
        const pColor = parentMesh ? (parentMesh.color || '#a855f7') : '#10b981';
        const bhSig = Number(focusNode.backhaul && focusNode.backhaul.signal_dbm);
        const pClamped = Number.isFinite(bhSig) && bhSig < 0 ? Math.max(-90, Math.min(-30, bhSig)) : -62;
        const pRadius = 74 + ((-30 - pClamped) / 60) * 34;
        parentAngleReserved = -Math.PI / 3;
        const px = cx + Math.cos(parentAngleReserved) * pRadius;
        const py = cy + Math.sin(parentAngleReserved) * pRadius;
        const pTarget = parentMesh ? parentMesh.id : 'root';
        const pFill = parentMesh ? pColor : 'url(#wuSunCoreGrad)';
        parts.push(`<line class="wu-tether" x1="${cx}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${pColor}"/>`);
        parts.push(`
          <g class="wu-planet-node" style="color:${pColor};" data-ap-id="${escapeHtml(pTarget)}" onclick="focusWifiRadarNode(this.dataset.apId)">
            <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="12" fill="${pColor}" fill-opacity="0.24"/>
            <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="6.8" fill="${pColor}" stroke="rgba(255,255,255,0.72)" stroke-width="1.3"/>
            <text class="wu-node-tag" x="${px.toFixed(1)}" y="${(py + 16).toFixed(1)}" fill="${pColor}">${escapeHtml(pLabel)}</text>
          </g>`);
      }

      // 1) Draw Node Planets + their Mini-Universe Moon Orbits right inside this same Universe!
      const nCount = childNodes.length;
      childNodes.forEach((node, nIdx) => {
        const moons = getMoonsForNode(node);
        const hasMoons = moons.length > 0;
        const angle = nCount === 1
          ? -Math.PI / 3
          : (-Math.PI / 2) + (nIdx * (2 * Math.PI / nCount));
        // Keep mini-orbit cleanly inside the 320x320 universe circle
        const moonOrbitR = hasMoons ? Math.min(40, Math.max(30, 26 + moons.length * 1.9)) : 0;
        const planetOrbitR = hasMoons ? (nCount === 1 ? 82 : 84) : 88;
        const nx = cx + Math.cos(angle) * planetOrbitR;
        const ny = cy + Math.sin(angle) * planetOrbitR;
        const nodeColor = node.color || '#a855f7';
        const nodeLbl = `${node.label} · ${node.shortRole}`;
        const countSuffix = moons.length > 0 ? ` (${moons.length})` : '';

        // Subtle tether link from Sun/Center -> Node planet
        parts.push(`<line class="wu-tether" x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${nodeColor}"/>`);

        // Mini-orbit ring around Node planet for its connected Moon devices!
        if (hasMoons) {
          parts.push(`<circle class="wu-mini-orbit" cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="${moonOrbitR.toFixed(1)}" stroke="${nodeColor}" fill="${nodeColor}"/>`);
        }

        // Node dot (purple — tap to focus this node in the center!)
        const pKey = `NODE:${node.id}`;
        const nodeTagY = (ny + 16).toFixed(1);
        const nHtml = `
          <g class="wu-planet-node" style="color:${nodeColor};" data-ap-id="${escapeHtml(node.id)}" onclick="focusWifiRadarNode(this.dataset.apId)">
            <circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="12.5" fill="${nodeColor}" fill-opacity="0.24"/>
            <circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="6.8" fill="${nodeColor}" stroke="rgba(255,255,255,0.72)" stroke-width="1.3"/>
            <text class="wu-node-tag" x="${nx.toFixed(1)}" y="${nodeTagY}" fill="${nodeColor}">${escapeHtml(nodeLbl + countSuffix)}</text>
          </g>`;
        curNodesMap.set(pKey, nHtml);
        parts.push(nHtml);

        // Plot Moon devices evenly orbiting this Node planet!
        moons.forEach((m, mIdx) => {
          const mAngle = -Math.PI / 2 + (mIdx * (2 * Math.PI / moons.length)) + 0.35;
          // Nudge bottom moon slightly away from Node's own label if crowded
          const mx = Math.max(18, Math.min(302, nx + Math.cos(mAngle) * moonOrbitR));
          const my = Math.max(18, Math.min(300, ny + Math.sin(mAngle) * moonOrbitR));
          parts.push(renderDevicePlanet(m, mx, my, true, mIdx));
        });
      });

      // 2) Draw direct client devices orbiting the center (Sun or Focused Node!)
      const dCount = directClients.length;
      directClients.forEach((s, idx) => {
        const mac = String(s.mac || s.mac_address || s.macaddr || s.address || `DEV-${idx}`).trim().toUpperCase();
        const rssi = Number(s.signal ?? s.signal_dbm ?? s.rssi);
        const clamped = Number.isFinite(rssi) && rssi < 0 ? Math.max(-90, Math.min(-30, rssi)) : -62;
        const radius = focusNode
          ? (52 + ((-30 - clamped) / 60) * 78)
          : (50 + ((-30 - clamped) / 60) * 80);
        // Spread evenly when focused, keeping clear of parent Main Router planet
        const angle = focusNode
          ? ((parentAngleReserved !== null ? parentAngleReserved + 0.78 : -Math.PI / 2) + (idx * ((2 * Math.PI - (parentAngleReserved !== null ? 0.95 : 0)) / Math.max(1, dCount))))
          : (_wifiHashAngle(mac) + (dCount > 1 ? ((idx % 3) - 1) * 0.14 : 0));
        const xN = Math.max(22, Math.min(298, cx + Math.cos(angle) * radius));
        const yN = Math.max(22, Math.min(296, cy + Math.sin(angle) * radius));
        parts.push(renderDevicePlanet(s, xN, yN, false, idx));
      });

      // Fade out disconnected devices smoothly instead of popping out instantly
      S._wifiRadarPrevNodes.forEach((ghostHtml, mac) => {
        if (!curNodesMap.has(mac) && !S._wifiRadarLeavingNodes.has(mac) && !String(mac).startsWith('NODE:')) {
          S._wifiRadarLeavingNodes.set(mac, { html: ghostHtml, startedAt: nowMs, expiresAt: nowMs + 1450 });
        }
      });
      S._wifiRadarLeavingNodes.forEach((entry, mac) => {
        if (entry.expiresAt <= nowMs) S._wifiRadarLeavingNodes.delete(mac);
      });
      const leavingHtml = Array.from(S._wifiRadarLeavingNodes.values()).map(e => {
        const elapsed = Math.max(0, nowMs - (e.startedAt || nowMs));
        return e.html.replace('class="wr-client-node is-leaving" style="', `class="wr-client-node is-leaving" style="animation-delay:-${elapsed}ms; `);
      }).join('');
      S._wifiRadarPrevNodes = curNodesMap;
      if (S._wifiRadarLeaveTimer) { clearTimeout(S._wifiRadarLeaveTimer); S._wifiRadarLeaveTimer = null; }
      if (S._wifiRadarLeavingNodes.size > 0) {
        const soonest = Math.min(...Array.from(S._wifiRadarLeavingNodes.values()).map(e => e.expiresAt)) - nowMs;
        S._wifiRadarLeaveTimer = setTimeout(() => {
          S._wifiRadarLeaveTimer = null;
          renderWifiRadar(S._wifiAllClients);
        }, Math.max(80, soonest + 20));
      }

      const animWrapStart = targetChanged ? '<g class="wu-universe-enter">' : '<g>';
      layer.innerHTML = animWrapStart + leavingHtml + parts.join('') + '</g>';
    }

export async function fetchWifiClients() {
      const container = document.getElementById('wifiClientsContainer');
      if (container) container.innerHTML = '<div style="text-align:center; color:var(--text-dim); padding:24px; font-size:12px;">Loading Wi-Fi stations...</div>';
      const fetchWithTimeout = async (url, ms = 6000) => {
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, ms) : null;
        try {
          const res = await apiFetch(url, ctrl ? { signal: ctrl.signal } : {});
          const data = await res.json();
          return { res, data };
        } finally {
          if (tid) clearTimeout(tid);
        }
      };
      try {
        let out = null;
        try {
          out = await fetchWithTimeout('/cgi-bin/wifi?action=clients', 6000);
        } catch (errClients) {
          out = await fetchWithTimeout('/cgi-bin/wifi?action=get', 6000);
        }
        const { res, data } = out;
        if (!res.ok || (data.status && data.status !== 'ok')) throw new Error(data.message || 'Unable to load Wi-Fi stations');
        S._wifiApSources = Array.isArray(data.ap_sources) ? data.ap_sources : [];
        S._wifiAllClients = getWifiClientList(data);
        renderWifiClients(S._wifiAllClients);
      } catch (error) {
        if (container) container.innerHTML = `<div style="text-align:center; color:#ef4444; padding:20px; font-size:12px;">${escapeHtml(error.name === 'AbortError' ? 'Timed out loading Wi-Fi stations.' : (error.message || 'Unable to load Wi-Fi stations.'))}</div>`;
      }
    }

export function setWifiApFilter(apId) {
      const next = String(apId || 'all').trim().toLowerCase();
      S._wifiActiveApFilter = next;
      S._wifiRadarFocusApId = (!next || next === 'all' || next === 'root') ? 'root' : next;
      renderWifiClients(S._wifiAllClients);
    }

export async function wifiClientAction(action, mac, blocked, apId, name) {
      const cleanMac = String(mac || '').trim().toUpperCase();
      if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(cleanMac)) {
        if (typeof showToast === 'function') showToast('Invalid Wi-Fi station MAC address', 'error');
        return;
      }
      const payload = action === 'client_block'
        ? { action, mac: cleanMac, blocked: !!blocked, ap_id: apId || '', name: name || 'Wi-Fi station' }
        : { action: 'client_kick', mac: cleanMac, ap_id: apId || '' };
      try {
        const res = await apiFetch('/cgi-bin/wifi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok || (data.status && data.status !== 'ok')) throw new Error(data.message || 'Wi-Fi client action failed');
        if (typeof showToast === 'function') showToast(action === 'client_kick' ? 'Wi-Fi station disconnected' : (blocked ? 'Wi-Fi access blocked for station' : 'Wi-Fi block removed'), 'success');
        await fetchWifiClients();
      } catch (error) {
        if (typeof showToast === 'function') showToast(error.message || 'Wi-Fi client action failed', 'error');
      }
    }

export function renderWifiClients(clients) {
      const allStations = Array.isArray(clients) ? clients : [];
      if (Array.isArray(clients)) S._wifiAllClients = allStations;
      S._wifiActiveApFilter = 'all';
      renderWifiRadar(allStations);
    }

export async function saveWifiSettings(opts = {}) {
      try {
        const curCC = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
        const he160En = document.getElementById('wifi5gHe160Enabled')?.value === '1' ? 1 : 0;
        const he160Conf = document.getElementById('wifi5gHe160Confirmed')?.value === '1' ? 1 : 0;
        const baseHt5 = document.getElementById('wifi5gBaseHtmode')?.value || 'HE80';
        const selHt5 = document.getElementById('wifi5gHtmode')?.value || '';
        const effHt5 = he160En
          ? ((selHt5 === 'VHT160' || baseHt5.startsWith('VHT')) ? 'VHT160' : 'HE160')
          : baseHt5;
        const enc2Val = document.getElementById('wifi2gEnc')?.value;
        const enc5Val = document.getElementById('wifi5gEnc')?.value;
        const dnsEl = document.getElementById('netDns');
        const strictEl = document.getElementById('netStrictDnsToggle');
        const wanDnsEl = document.getElementById('wanCustomDnsInput');
        if (strictEl && strictEl.checked && !(dnsEl && dnsEl.value.trim()) && !(wanDnsEl && wanDnsEl.value.trim())) {
          strictEl.checked = false;
          if (typeof showToast === 'function') showToast('Configure custom LAN or WAN DNS servers before enabling Strict Custom DNS.', 'warning');
          S.isNetworkSaving = false;
          setSettingSaveStatus('idle', '');
          return null;
        }
        const payload = {
          action: 'set',
          country: curCC,
          country_2g: curCC,
          country_5g: curCC,
          master_enabled: document.getElementById('wifiMasterToggle')?.checked ? 1 : 0,
          enable_2g: document.getElementById('wifi2gEnable')?.checked ? 1 : 0,
          ssid_2g: document.getElementById('wifi2gSsid')?.value || 'MAXNET',
          key_2g: document.getElementById('wifi2gKey')?.value || '',
          channel_2g: document.getElementById('wifi2gChannel')?.value || '1',
          htmode_2g: document.getElementById('wifi2gHtmode')?.value || 'HE20',
          hidden_2g: document.getElementById('wifi2gHidden')?.checked ? 1 : 0,

          enable_5g: document.getElementById('wifi5gEnable')?.checked ? 1 : 0,
          ssid_5g: document.getElementById('wifi5gSsid')?.value || 'MAXNET-5G',
          key_5g: document.getElementById('wifi5gKey')?.value || '',
          channel_5g: document.getElementById('wifi5gChannel')?.value || '36',
          htmode_5g: effHt5,
          base_htmode_5g: baseHt5,
          he160_enabled: he160En,
          he160_confirmed: he160Conf,
          reg_override_ack: (opts?.regOverrideAck !== undefined ? opts.regOverrideAck : (document.getElementById('wifi5gRegOverrideAck')?.value === '1' ? 1 : 0)),
          allow_channel_switch: opts?.allowChannelSwitch ? 1 : 0,
          hidden_5g: document.getElementById('wifi5gHidden')?.checked ? 1 : 0,
          acs_exclude_dfs: document.getElementById('wifi5gAcsExcludeDfs')?.checked ? 1 : 0,
          background_radar: document.getElementById('wifi5gBgRadar')?.checked ? 1 : 0,
          he_su_beamformer: document.getElementById('wifi5gSuBf')?.checked ? 1 : 0,
          he_mu_beamformer: document.getElementById('wifi5gMuBf')?.checked ? 1 : 0,
          he_twt_responder: document.getElementById('wifi5gTwt')?.checked ? 1 : 0,
          he_bss_color_enabled: document.getElementById('wifi5gBssColor')?.checked ? 1 : 0,
          ieee80211k: document.getElementById('wifi5gRoamingK')?.checked ? 1 : 0,
          ieee80211r: document.getElementById('wifi5gRoamingR')?.checked ? 1 : 0,
          uapsd: document.getElementById('wifi5gUapsd')?.checked ? 1 : 0,
          disassoc_low_ack: document.getElementById('wifi5gDisassocLowAck')?.checked ? 1 : 0,
          isolate: document.getElementById('wifi5gIsolate')?.checked ? 1 : 0
        };
        if (enc2Val) payload.enc_2g = enc2Val;
        if (enc5Val) payload.enc_5g = enc5Val;

        updateWifiDisplayLabels();
        showToast('Applying Wi-Fi settings to wireless radios...', 'info');
        const res = await apiFetch('/cgi-bin/wifi?action=set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (data.capabilities) window._wifi5Capabilities = data.capabilities;
          if (data.diagnostics) window._wifi5Diagnostics = data.diagnostics;
          const r5gHeEn = document.getElementById('wifi5gHe160Enabled');
          const r5gHeTgl = document.getElementById('wifi5gHe160Toggle');
          const r5gHt = document.getElementById('wifi5gHtmode');
          const r5gCh = document.getElementById('wifi5gChannel');
          const r5gBase = document.getElementById('wifi5gBaseHtmode');
          if (typeof data.he160_enabled === 'boolean') {
            if (r5gHeEn) r5gHeEn.value = data.he160_enabled ? '1' : '0';
            if (r5gHeTgl && !window._he160ModalBusy) r5gHeTgl.checked = data.he160_enabled;
          }
          if (data.base_htmode && r5gBase) r5gBase.value = data.base_htmode;
          if (data.htmode_5g && r5gHt) {
            ensureSelectHasOption(r5gHt, data.htmode_5g, data.htmode_5g);
            r5gHt.value = data.htmode_5g;
          }
          if (data.channel_5g && r5gCh) {
            ensureSelectHasOption(r5gCh, data.channel_5g, data.channel_5g === 'auto' ? 'Auto Select' : `Channel ${data.channel_5g}`);
            r5gCh.value = data.channel_5g;
          }
          if (data.rejected && data.reason_code === 'CHANNEL_NOT_160_CAPABLE') {
            window._he160PendingChannelPrompt = {
              channel: data.channel_5g || payload.channel_5g,
              recommended: data.recommended_channel || 36
            };
          } else {
            window._he160PendingChannelPrompt = null;
          }
          if (window._stagedChanges?.has('wifi')) {
            window._stagedChanges.delete('wifi');
            updateStagedChangesTopbar();
          }
          updateWifiDisplayLabels();
          showToast(data.message || 'Wi-Fi settings applied successfully!', (data.rejected || data.adjusted) ? 'info' : 'success');
          startWifi5DiagPolling(22);
        } else {
          showToast(data?.message || 'Failed to apply Wi-Fi settings', 'error');
        }
      } catch (err) {
        showToast('Error saving Wi-Fi settings: ' + err.message, 'error');
      }
    }

export function toggleWifiMasterPower(checked) {
      const toggle = document.getElementById('wifiMasterToggle');
      if (toggle) toggle.checked = checked;
      stageSettingChange('wifi');
      showToast(checked ? 'Wi-Fi master power enabled (staged)' : 'Wi-Fi master power disabled (staged)', 'info');
    }

export function togglePasswordVisibility(inputId, btn) {
      const inp = document.getElementById(inputId);
      if (!inp) return;
      const isPass = inp.type === 'password';
      inp.type = isPass ? 'text' : 'password';

      const targetBtn = btn || (typeof event !== 'undefined' && event ? event.currentTarget : null);
      if (targetBtn) {
        if (isPass) {
          // Eye-off icon (slashed eye) indicating password is now visible in plain text
          targetBtn.innerHTML = '<svg viewBox="0 0 24 24" style="width:14px; height:14px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
          targetBtn.style.color = '#10b981';
          targetBtn.setAttribute('title', 'Hide password');
        } else {
          // Normal eye icon indicating password is hidden
          targetBtn.innerHTML = '<svg viewBox="0 0 24 24" style="width:14px; height:14px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
          targetBtn.style.color = 'var(--text-dim)';
          targetBtn.setAttribute('title', 'Show password');
        }
      }
    }

export function toggleRamBootDetailsInModal() {
      const box = document.getElementById('modalRamBootBox');
      if (!box) return;
      box.style.display = (box.style.display === 'none' || !box.style.display) ? 'flex' : 'none';
    }

export function showRamBootInstructions() {
      openFirmwareFlashModal(S._lastFirmwareUpdateData);
      const box = document.getElementById('modalRamBootBox');
      if (box) box.style.display = 'flex';
    }

export function copyTextToClipboard(text, msg) {
      if (!text) return;
      const toastMsg = msg || 'Copied to clipboard!';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          showToast(toastMsg, 'success');
        }).catch(() => {
          fallbackCopyText(text, toastMsg);
        });
      } else {
        fallbackCopyText(text, toastMsg);
      }
    }

export function toggleAutoRefresh(enabled) {
      try { localStorage.setItem('maxnet_auto_refresh', enabled ? '1' : '0'); } catch(e){}
      if (S.timer) clearInterval(S.timer);
      if (enabled) setupTimer(true);
    }

export function initMaxnetWebSocket(attempt = 0) {
      if (localStorage.getItem('maxnet_lite_mode') === '1') {
        return;
      }
      if (window._maxnetWs && (window._maxnetWs.readyState === WebSocket.OPEN || window._maxnetWs.readyState === WebSocket.CONNECTING)) {
        return;
      }
      const token = localStorage.getItem('maxnet_token') || '';
      if (!token) return;

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsHostname = window.location.hostname || '10.0.0.1';
      const endpoints = [
        `${wsProto}//${window.location.host}/ws`,
        `${wsProto}//${wsHostname}:7682/ws`
      ];
      const wsUrl = endpoints[Math.min(attempt, endpoints.length - 1)];

      try {
        const ws = new WebSocket(wsUrl);
        let openedOnce = false;
        window._maxnetWs = ws;

        ws.onopen = () => {
          openedOnce = true;
          window._wsConnected = true;
          window._wsRetryCount = 0;
          if (window._wsReconnectTimer) { clearTimeout(window._wsReconnectTimer); window._wsReconnectTimer = null; }
          notifyRouterConnectionRestored();
          setupTimer();
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (!msg) return;

            if (msg.type === 'telemetry') {
              const rxM = Number(msg.rx_mbps) || 0;
              const txM = Number(msg.tx_mbps) || 0;
              window._currentRxMbps = rxM;
              window._currentTxMbps = txM;
              if (typeof window.mnCustomWidgetsWsTick === 'function') window.mnCustomWidgetsWsTick(msg);

              if (!window._rxHistory) window._rxHistory = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
              if (!window._txHistory) window._txHistory = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];
              window._rxHistory.push(rxM);
              window._txHistory.push(txM);
              if (window._rxHistory.length > 20) window._rxHistory.shift();
              if (window._txHistory.length > 20) window._txHistory.shift();

              if (document.hidden) return;
              const tabOvEl = document.getElementById('tabOverview');
              const isDesktopDrawer = window.innerWidth >= 900;
              const ovLive = tabOvEl && tabOvEl.style.display !== 'none' && (isDesktopDrawer || !document.body.classList.contains('settings-side-open'));
              if (ovLive) {
                updateLiveTopologySpeeds(rxM, txM);
              }

              const cpuEl = document.getElementById('topoDockCpu');
              if (cpuEl && msg.cpu_pct !== undefined) {
                cpuEl.textContent = `${Math.round(Number(msg.cpu_pct) || 0)}%`;
              }

              const ramEl = document.getElementById('topoDockRam');
              if (ramEl && msg.ram_pct !== undefined) {
                const usedMb = Number(msg.phys_used_mb) || 0;
                const totMb = Number(msg.phys_total_mb) || 0;
                const pct = Math.round(Number(msg.ram_pct) || 0);
                ramEl.textContent = `${pct}%`;
                ramEl.title = totMb > 0 ? `Physical RAM: ${usedMb} MB / ${totMb} MB (${pct}%)` : `Physical RAM: ${usedMb} MB (${pct}%)`;
              }

              const zramEl = document.getElementById('topoDockZram');
              if (zramEl && msg.zram_used_pct !== undefined) {
                zramEl.textContent = `${Math.round(Number(msg.zram_used_pct) || 0)}%`;
              }

              const tempEl = document.getElementById('topoDockTemp');
              if (tempEl && msg.temp_c !== undefined) {
                tempEl.textContent = (msg.temp_c !== null && msg.temp_c !== '' && Number.isFinite(Number(msg.temp_c))) ? `${Math.round(Number(msg.temp_c))}°C` : '--';
              }

              const rxEl = document.getElementById('bannerLiveRxSpeed');
              if (rxEl) rxEl.textContent = `↓ ${rxM.toFixed(1)} Mbps`;

              const txEl = document.getElementById('bannerLiveTxSpeed');
              if (txEl) txEl.textContent = `↑ ${txM.toFixed(1)} Mbps`;

              if (msg.wan_rx_bytes !== undefined && msg.wan_tx_bytes !== undefined) {
                const totBytes = msg.wan_rx_bytes + msg.wan_tx_bytes;
                const bTot = document.getElementById('bannerTotUsage');
                if (bTot) bTot.textContent = fmtBytes(totBytes);
                const bRx = document.getElementById('bannerRxUsage');
                if (bRx) bRx.textContent = `↓ ` + fmtBytes(msg.wan_rx_bytes);
                const bTx = document.getElementById('bannerTxUsage');
                if (bTx) bTx.textContent = `↑ ` + fmtBytes(msg.wan_tx_bytes);
              }

              if (msg.firmware) {
                const hdr = document.getElementById('headerVer');
                if (hdr) hdr.textContent = msg.firmware.toLowerCase();
              }

              if (ovLive) {
                drawTrafficSparkline(window._rxHistory, window._txHistory);
              }

            } else if (msg.topology_layers || msg.router || msg.multilink) {
              if (document.hidden) {
                window._pendingHiddenSnap = msg;
                return;
              }
              renderData(msg);
              if (typeof checkSystemAlerts === 'function') checkSystemAlerts(msg);
            }
          } catch (err) {}
        };

        ws.onerror = () => {
          window._wsConnected = false;
        };

        ws.onclose = () => {
          window._wsConnected = false;
          window._maxnetWs = null;
          setupTimer();
          const dash = document.getElementById('dashboardContainer');
          if (!openedOnce && attempt < endpoints.length - 1) {
            initMaxnetWebSocket(attempt + 1);
            return;
          }
          if (dash && dash.style.display !== 'none' && localStorage.getItem('maxnet_token') && localStorage.getItem('maxnet_lite_mode') !== '1') {
            if (openedOnce && !document.hidden && !window._routerTransitionActive) {
              const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
              const tId = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (_e) {} }, 2000) : null;
              fetch(`/cgi-bin/health?_t=${Date.now()}`, {
                method: 'GET',
                cache: 'no-store',
                ...(ctrl ? { signal: ctrl.signal } : {})
              })
                .then(r => {
                  if (!r || !r.ok) notifyRouterConnectionLost('Router connection lost', { immediate: true });
                })
                .catch(() => {
                  notifyRouterConnectionLost('Router connection lost', { immediate: true });
                })
                .finally(() => {
                  if (tId) clearTimeout(tId);
                });
            }
            if (window._wsReconnectTimer) clearTimeout(window._wsReconnectTimer);
            const retryN = Math.min(4, (window._wsRetryCount || 0));
            window._wsRetryCount = retryN + 1;
            const delayMs = Math.min(20000, 3000 * Math.pow(2, retryN));
            window._wsReconnectTimer = setTimeout(() => {
              window._wsReconnectTimer = null;
              if (!document.hidden) initMaxnetWebSocket(0);
            }, delayMs);
          }
        };
      } catch (e) {
        window._wsConnected = false;
      }
    }

export function getPollingInterval() {
      if (typeof document !== 'undefined' && document.hidden) return 0;
      if (window._currentSettingPage === 'acc-terminal-cli') return 0;
      if (window._wsConnected) return 120000;
      if (window._currentSettingPage) return 20000;
      const tabSet = document.getElementById('tabSettings');
      const isSettingsVisible = tabSet && tabSet.style.display !== 'none';
      const isDesktop = window.innerWidth >= 900;
      const dashContainer = document.getElementById('dashboardContainer');
      const isSideOpen = dashContainer && dashContainer.classList.contains('settings-side-open');
      if (isSettingsVisible && (!isDesktop || !isSideOpen)) {
        return 20000;
      }
      return 6000;
    }

export function setupTimer(forceImmediate = false) {
      if (S.timer) {
        clearInterval(S.timer);
        S.timer = null;
      }
      try {
        if (localStorage.getItem('maxnet_lite_mode') === '1') return;
        const autoRefreshPref = localStorage.getItem('maxnet_auto_refresh');
        if (autoRefreshPref === '0') return;
      } catch (e) {}

      const interval = getPollingInterval();
      if (interval > 0) {
        S.timer = setInterval(fetchData, interval);
        if (forceImmediate && !window._isFetchingData) {
          fetchData();
        }
      }
    }

export function updateToggleBadge(checkboxEl, badgeId) {
      const badge = document.getElementById(badgeId);
      if (!badge) return;
      if (checkboxEl.checked) {
        badge.className = 'toggle-status-badge on';
        badge.textContent = 'ENABLED';
      } else {
        badge.className = 'toggle-status-badge off';
        badge.textContent = 'DISABLED';
      }
    }

export function updateThemeUI() {
      const isDark = (S.currentTheme === 'dark');
      const sunIcon = document.getElementById('themeIconSun');
      const moonIcon = document.getElementById('themeIconMoon');
      if (sunIcon && moonIcon) {
        if (isDark) {
          sunIcon.style.display = 'block';
          moonIcon.style.display = 'none';
        } else {
          sunIcon.style.display = 'none';
          moonIcon.style.display = 'block';
        }
      }
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      if (typeof updateTerminalTheme === 'function') updateTerminalTheme();
    }

export function toggleTheme() {
      const nextMode = (S.currentTheme === 'dark') ? 'day' : 'night';
      setThemeMode(nextMode);
    }

export function initAboutSupportLink() {
      const row = document.getElementById('aboutSupportRow');
      const link = document.getElementById('aboutSupportLink');
      const btn = document.getElementById('aboutSupportBtn');
      const raw = String(SUPPORT_URL || '').trim();
      let safeUrl = '';
      if (raw) {
        try {
          const parsed = new URL(raw);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            safeUrl = parsed.href;
          }
        } catch (e) {
          safeUrl = '';
        }
      }
      if (!row) return;
      if (!safeUrl) {
        row.style.display = 'none';
        if (link) {
          link.removeAttribute('href');
          link.textContent = '--';
        }
        if (btn) btn.removeAttribute('href');
        return;
      }
      if (link) {
        link.href = safeUrl;
        link.textContent = safeUrl;
      }
      if (btn) btn.href = safeUrl;
      row.style.display = '';
    }

export function escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

export function toggleAnimFlow(enabled) {
      const on = !!enabled;
      document.body.classList.toggle('no-anim', !on);
      try { localStorage.setItem('maxnet_anim_flow', on ? '1' : '0'); } catch(e){}
      try {
        const raw = localStorage.getItem('maxnet_topo_prefs');
        const p = raw ? (JSON.parse(raw) || {}) : {};
        p.animMode = on ? 'flowing' : 'off';
        localStorage.setItem('maxnet_topo_prefs', JSON.stringify(p));
        window._topoPrefs = Object.assign({}, window._topoPrefs || {}, p);
      } catch (e) {}
      const svgEl = document.getElementById('usbBwSvg');
      if (svgEl) svgEl.setAttribute('data-anim-mode', on ? 'flowing' : 'off');
      if (typeof window.syncTopoDisplayToggles === 'function') window.syncTopoDisplayToggles();
      if (typeof window.syncTopoMoreMenuToggles === 'function') window.syncTopoMoreMenuToggles();
      if (typeof window.buildUsbBwSvg === 'function') window.buildUsbBwSvg();
    }

export function toggleCyberGlow(enabled) {
      document.body.classList.toggle('no-glow', !enabled);
      try { localStorage.setItem('maxnet_cyber_glow', enabled ? '1' : '0'); } catch(e){}
    }

export function toggleDenseMode(enabled) {
      document.body.classList.toggle('dense-mode', !!enabled);
      try { localStorage.setItem('maxnet_dense_mode', enabled ? '1' : '0'); } catch(e){}
    }

export function toggleHideScrollbars(enabled) {
      document.body.classList.toggle('hide-scrollbars', !!enabled);
      try { localStorage.setItem('maxnet_hide_scrollbars', enabled ? '1' : '0'); } catch(e){}
    }

export function toggleLiteMode(enabled) {
      const on = !!enabled;
      try {
        if (on) {
          const prev = {
            ar: localStorage.getItem('maxnet_auto_refresh') !== '0',
            anim: localStorage.getItem('maxnet_anim_flow') !== '0',
            glow: localStorage.getItem('maxnet_cyber_glow') !== '0'
          };
          localStorage.setItem('maxnet_lite_prev', JSON.stringify(prev));
          localStorage.setItem('maxnet_lite_mode', '1');
        } else {
          localStorage.setItem('maxnet_lite_mode', '0');
        }
      } catch(e){}
      document.body.classList.toggle('lite-mode', on);
      if (on) {
        toggleAutoRefresh(false);
        toggleAnimFlow(false);
        toggleCyberGlow(false);
        if (window._maxnetWs) {
          try { window._maxnetWs.close(1000, 'lite-mode'); } catch (e) {}
          window._maxnetWs = null;
        }
        window._wsConnected = false;
        if (document.getElementById('autoRefresh')) document.getElementById('autoRefresh').checked = false;
        if (document.getElementById('toggleAnimFlow')) document.getElementById('toggleAnimFlow').checked = false;
        if (document.getElementById('toggleCyberGlow')) document.getElementById('toggleCyberGlow').checked = false;
      } else {
        let prev = { ar: true, anim: true, glow: true };
        try {
          const raw = localStorage.getItem('maxnet_lite_prev');
          if (raw) prev = { ...prev, ...JSON.parse(raw) };
        } catch(e){}
        toggleAutoRefresh(prev.ar);
        toggleAnimFlow(prev.anim);
        toggleCyberGlow(prev.glow);
        if (document.getElementById('autoRefresh')) document.getElementById('autoRefresh').checked = !!prev.ar;
        if (document.getElementById('toggleAnimFlow')) document.getElementById('toggleAnimFlow').checked = !!prev.anim;
        if (document.getElementById('toggleCyberGlow')) document.getElementById('toggleCyberGlow').checked = !!prev.glow;
        initMaxnetWebSocket(0);
      }
    }

export function initWebUiSettingsPage() {
      try {
        updateThemeTriButtons();
        if (typeof applyDashboardMode === 'function') applyDashboardMode();

        const liteToggle = document.getElementById('toggleLiteMode');
        const isLite = localStorage.getItem('maxnet_lite_mode') === '1';
        if (liteToggle) liteToggle.checked = isLite;

        const arToggle = document.getElementById('autoRefresh');
        if (arToggle) {
          const isAr = !isLite && localStorage.getItem('maxnet_auto_refresh') !== '0';
          arToggle.checked = isAr;
        }

        const animToggle = document.getElementById('toggleAnimFlow');
        if (animToggle) {
          const isAnim = !isLite && localStorage.getItem('maxnet_anim_flow') !== '0';
          animToggle.checked = isAnim;
        }

        const glowToggle = document.getElementById('toggleCyberGlow');
        if (glowToggle) {
          const isGlow = !isLite && localStorage.getItem('maxnet_cyber_glow') !== '0';
          glowToggle.checked = isGlow;
        }

        const denseToggle = document.getElementById('toggleDenseMode');
        if (denseToggle) {
          const isDense = localStorage.getItem('maxnet_dense_mode') === '1';
          denseToggle.checked = isDense;
        }

        const hapticRow = document.getElementById('rowHapticFeedback');
        const supportsMobileHaptic = typeof navigator !== 'undefined'
          && typeof navigator.vibrate === 'function'
          && (window.matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
        if (hapticRow) hapticRow.style.display = supportsMobileHaptic ? '' : 'none';

        if (typeof syncMainPageModeUi === 'function') syncMainPageModeUi();
        if (typeof loadMainPageModeFromRouter === 'function') loadMainPageModeFromRouter();

        const hapticToggle = document.getElementById('toggleHapticFeedback');
        if (hapticToggle) {
          const isHaptic = localStorage.getItem('maxnet_haptic_feedback') !== '0';
          hapticToggle.checked = isHaptic;
        }
        const curToggle = document.getElementById('toggleCustomCursor');
        if (curToggle) {
          const isCur = localStorage.getItem('maxnet_custom_cursor') !== '0';
          curToggle.checked = isCur;
          document.documentElement.dataset.customCursor = isCur ? 'on' : 'off';
        }
        const sbToggle = document.getElementById('toggleHideScrollbars');
        if (sbToggle) {
          const hideSb = localStorage.getItem('maxnet_hide_scrollbars') === '1';
          sbToggle.checked = hideSb;
          document.body.classList.toggle('hide-scrollbars', hideSb);
        }
        applyStoredAccentColor();

        loadWebUiNotificationPreferences();
      } catch (e) {
        console.warn('initWebUiSettingsPage error', e);
      }
    }

export async function loadWebUiNotificationPreferences() {
      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=get_local_config');
        const data = await res.json();
        if (data && data.status === 'ok') {
          const maxCnt = data.retention_max_count || 50;
          const dispRet = document.getElementById('disp_webui_notif_retention');
          if (dispRet) dispRet.textContent = `Alert Retention (${maxCnt})`;

          const trig = data.triggers || {};
          const dDev = document.getElementById('webuiNotifTriggerDevice');
          const dWan = document.getElementById('webuiNotifTriggerWan');
          const dSec = document.getElementById('webuiNotifTriggerSecurity');
          const dHlt = document.getElementById('webuiNotifTriggerHealth');
          const dUpd = document.getElementById('webuiNotifTriggerUpdate');

          if (dDev) dDev.checked = trig.device !== false;
          if (dWan) dWan.checked = trig.wan !== false;
          if (dSec) dSec.checked = trig.security !== false;
          if (dHlt) dHlt.checked = trig.health !== false;
          if (dUpd) dUpd.checked = trig.update !== false;
        }
      } catch (err) {
        console.warn('loadWebUiNotificationPreferences error', err);
      }
    }

export async function saveWebUiNotificationTriggers() {
      const nextTriggers = {
        device: !!document.getElementById('webuiNotifTriggerDevice')?.checked,
        wan: !!document.getElementById('webuiNotifTriggerWan')?.checked,
        security: !!document.getElementById('webuiNotifTriggerSecurity')?.checked,
        health: !!document.getElementById('webuiNotifTriggerHealth')?.checked,
        update: !!document.getElementById('webuiNotifTriggerUpdate')?.checked
      };

      try {
        let existing = {};
        try {
          const curRes = await apiFetch('/cgi-bin/webhooks?action=get_local_config');
          if (curRes.ok) {
            const curData = await curRes.json();
            if (curData && curData.status === 'ok') existing = curData;
          }
        } catch (_e) {}

        const payload = {
          status: 'ok',
          retention_max_count: existing.retention_max_count ?? 50,
          retention_days: existing.retention_days ?? 7,
          snoozed: existing.snoozed ?? false,
          triggers: Object.assign({}, existing.triggers || {}, nextTriggers)
        };

        const res = await apiFetch('/cgi-bin/webhooks?action=set_local_config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('Notification alert preferences saved', 'success');
        }
      } catch (err) {
        showToast('Failed to save notification preferences', 'error');
      }
    }

export async function clearAllNotificationsWebui() {
      if (!confirm('Are you sure you want to clear all stored alerts?')) return;
      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=clear_notifications', { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('All notifications cleared successfully', 'success');
          const badge = document.getElementById('notifActiveBadge');
          if (badge) badge.textContent = '0 ALERTS';
          updateNotificationBadge(0);
        }
      } catch (err) {
        showToast('Failed to clear notifications', 'error');
      }
    }

export function downloadActiveLog() {
      if (S.activeLogType === 'kernel') {
        downloadKernelLog();
      } else {
        downloadSystemLog();
      }
    }

export function initWifiRadarWebui() {
  document.addEventListener('touchstart', (e) => {
        const btn = e.target.closest('.round-action-btn, .mh-btn, .tri-btn');
        if (btn) btn.classList.add('touch-active');
      }, { passive: true });
  document.addEventListener('touchend', (e) => {
        const btn = e.target.closest('.round-action-btn, .mh-btn, .tri-btn');
        if (btn) btn.classList.remove('touch-active');
      }, { passive: true });
  S._wifiAllClients = [];
  S._wifiApSources = [];
  S._wifiActiveApFilter = 'all';
  S._wifiSelectedRadarMac = '';
  S._MESH_NODE_COLORS = ['#a855f7', '#06b6d4', '#ec4899', '#f97316', '#3b82f6', '#eab308'];
  S._wifiRadarFocusApId = 'root';
  S._wifiRadarPrevTargetId = 'root';
  S._wifiRadarPrevNodes = new Map();
  S._wifiRadarLeavingNodes = new Map();
  S._wifiRadarLeaveTimer = null;
  if (typeof document !== 'undefined' && !window._visibilityListenerAdded) {
        window._visibilityListenerAdded = true;
        document.addEventListener('visibilitychange', () => {
          try {
            if (window._maxnetWs && window._maxnetWs.readyState === 1) window._maxnetWs.send(JSON.stringify({ action: 'vis', hidden: !!document.hidden }));
          } catch (e) {}
          if (document.hidden) {
            if (S.timer) {
              clearInterval(S.timer);
              S.timer = null;
            }
          } else {
            setupTimer(true);
          }
        });
      }
  initAboutSupportLink();
  window.initWebUiSettingsPage = initWebUiSettingsPage;
  window.loadWebUiNotificationPreferences = loadWebUiNotificationPreferences;
  window.saveWebUiNotificationTriggers = saveWebUiNotificationTriggers;
  window.clearAllNotificationsWebui = clearAllNotificationsWebui;
  applyThemeMode();
  if (localStorage.getItem('maxnet_token')) {
        initWebUiSettingsPage();
      }
  try {
        if (localStorage.getItem('maxnet_lite_mode') === '1') {
          document.body.classList.add('lite-mode', 'no-anim', 'no-glow');
          const lt = document.getElementById('toggleLiteMode');
          if (lt) lt.checked = true;
        } else {
          if (localStorage.getItem('maxnet_anim_flow') === '0') {
            const el = document.getElementById('toggleAnimFlow');
            if (el) el.checked = false;
            document.body.classList.add('no-anim');
          }
          if (localStorage.getItem('maxnet_cyber_glow') === '0') {
            const el = document.getElementById('toggleCyberGlow');
            if (el) el.checked = false;
            document.body.classList.add('no-glow');
          }
        }
        if (localStorage.getItem('maxnet_dense_mode') === '1') {
          const el = document.getElementById('toggleDenseMode');
          if (el) el.checked = true;
          document.body.classList.add('dense-mode');
        }
        if (localStorage.getItem('maxnet_hide_scrollbars') === '1') {
          const el = document.getElementById('toggleHideScrollbars');
          if (el) el.checked = true;
          document.body.classList.add('hide-scrollbars');
        }
        applyStoredAccentColor();
      } catch(e){}
  S.activeLogType = 'system';
  S._origSwitchLogType = typeof switchLogType === 'function' ? switchLogType : null;
  const _logTypeHook = function(type) {
        S.activeLogType = type;
        setSwitchLogTypeHook(null);
        try { if (S._origSwitchLogType) S._origSwitchLogType(type); }
        finally { setSwitchLogTypeHook(_logTypeHook); }
      };
  setSwitchLogTypeHook(_logTypeHook);
  S._hapticEnabled = true;
  try {
        const savedHaptic = localStorage.getItem('maxnet_haptic_feedback');
        S._hapticEnabled = (savedHaptic !== '0');
        const hapticToggle = document.getElementById('toggleHapticFeedback');
        if (hapticToggle) hapticToggle.checked = S._hapticEnabled;
        const savedCur = localStorage.getItem('maxnet_custom_cursor');
        const curOn = (savedCur !== '0');
        document.documentElement.dataset.customCursor = curOn ? 'on' : 'off';
        const curToggle = document.getElementById('toggleCustomCursor');
        if (curToggle) curToggle.checked = curOn;
      } catch(e){}
}
