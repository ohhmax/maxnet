// MAXNET Router OS — Security, Firewall & Sessions
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { _safePopHistory, apiFetch, clearClientSessionCaches, showLogin } from './01-core-auth.js';
import { showRouterTransitionModal, waitForRouterAndRedirect } from './00-router-transition.js';
import { switchAdbDetailTab, updateSettingsPageActions } from './02-settings-shell.js';
import { collapseAdbTopSearch, fetchAdbLiveTelemetry, getAdbDeviceState, switchAdbSubView, updateAdbTorchUI } from './08-adb-devices.js';
import { loadSslCertificateStatus } from './14-notifications-webhooks.js';
import { customConfirm, showToast } from './18-firmware-backup.js';
import { escapeHtml } from './21-wifi-radar-webui.js';
import { fetchDeviceInfo } from './22-device-info-health.js';
import { showCustomBodyModal } from './06-clients-dhcp.js';

export async function fetchSecuritySettings() {
      try {
        const res = await apiFetch("/cgi-bin/device?action=security_get");
        const data = await res.json();
        if (data && data.status === 'ok') {
          S.cachedSecurityPolicy = Object.assign(S.cachedSecurityPolicy, data);
        }
      } catch (e) {
        console.warn("fetchSecuritySettings error, using defaults:", e);
      }

      fetch('/cgi-bin/auth?action=check_root_pass').then(r => r.json()).then(data => {
        if (data && data.status === 'ok') {
          window._rootHasPassword = !!data.has_password;
        }
      }).catch(() => {});

      // Sync checkbox controls
      const sshToggle = document.getElementById('secSshToggle');
      const sessToggle = document.getElementById('secSessionTimeoutToggle');
      const httpsToggle = document.getElementById('secHttpsToggle');

      if (sshToggle) {
        sshToggle.checked = !!S.cachedSecurityPolicy.ssh_enable;
        const sshSub = document.getElementById('secSshSub') || sshToggle.closest('.setting-row-item')?.querySelector('.setting-label-sub');
        if (sshSub) {
          const p = S.cachedSecurityPolicy.ssh_port || 22;
          if (S.cachedSecurityPolicy.ssh_mismatch) {
            sshSub.textContent = `Socket mismatch on port ${p} (bound: ${S.cachedSecurityPolicy.ssh_bind_ips || 'none'})`;
          } else if (S.cachedSecurityPolicy.ssh_enable && S.cachedSecurityPolicy.ssh_listening) {
            sshSub.textContent = `Listening live on port ${p}${S.cachedSecurityPolicy.ssh_bind_ips ? ` (${S.cachedSecurityPolicy.ssh_bind_ips})` : ''}`;
          } else if (!S.cachedSecurityPolicy.ssh_listening) {
            sshSub.textContent = `Stopped • SSH daemon not listening on port ${p}`;
          } else {
            sshSub.textContent = `Allow secure command-line SSH access on port ${p}`;
          }
        }
      }
      if (sessToggle) sessToggle.checked = !!S.cachedSecurityPolicy.session_timeout;
      if (httpsToggle) httpsToggle.checked = !!S.cachedSecurityPolicy.force_https;

      // Also refresh SSL / TLS certificate status
      loadSslCertificateStatus();
    }

export async function saveSecurityPolicy(key, value) {
      const prevVal = S.cachedSecurityPolicy[key];
      S.cachedSecurityPolicy[key] = value;
      const toggleIdMap = {
        ssh_enable: 'secSshToggle',
        session_timeout: 'secSessionTimeoutToggle',
        force_https: 'secHttpsToggle'
      };
      try {
        const res = await apiFetch("/cgi-bin/device?action=security_set", {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [key]: value })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast(`Security policy updated: ${key.replace('_', ' ').toUpperCase()}`, 'success');
          if (key === 'force_https' && value === true && window.location.protocol === 'http:') {
            showRouterTransitionModal({
              mode: 'https_switch',
              title: 'Switching to HTTPS…',
              desc: 'HTTPS has been enabled. Verifying secure TLS endpoint before redirecting…',
              initialStage: 'Restarting web server with TLS…',
              pct: 32,
              estimatedSeconds: 15,
              dismissible: false
            });
            waitForRouterAndRedirect({
              protocol: 'https:',
              candidates: [window.location.hostname],
              allowOldHost: false,
              hashPath: window.location.hash || '',
              minWaitMs: 1200,
              timeoutMs: 30000,
              pollIntervalMs: 1500
            });
          } else if (data.restarting_uhttpd) {
            setTimeout(() => { if (typeof fetchSecuritySettings === 'function') fetchSecuritySettings(); }, 2200);
          } else if (typeof fetchSecuritySettings === 'function') {
            fetchSecuritySettings();
          }
        } else {
          S.cachedSecurityPolicy[key] = prevVal;
          const toggle = document.getElementById(toggleIdMap[key] || '');
          if (toggle) toggle.checked = !!prevVal;
          showToast(data?.message || 'Error saving security policy', 'warning');
        }
      } catch (e) {
        S.cachedSecurityPolicy[key] = prevVal;
        const toggle = document.getElementById(toggleIdMap[key] || '');
        if (toggle) toggle.checked = !!prevVal;
        console.error("saveSecurityPolicy error", e);
        showToast('Failed to reach router for security policy update', 'error');
      }
    }

export function applyFirewallStateToUI(data) {
      if (!data || typeof data !== 'object') return;
      S.cachedFirewallPolicy = Object.assign(S.cachedFirewallPolicy, data);
      const idMap = {
        fwSpiToggle: 'spi_firewall',
        fwSynFloodToggle: 'syn_flood',
        fwWanPingDropToggle: 'wan_ping_drop',
        fwBruteForceToggle: 'brute_force',
        fwIpv6NativeP2pToggle: 'ipv6_native_p2p',
        fwIpv6InboundLanToggle: 'ipv6_inbound_lan',
        fwIpv6PingToggle: 'ipv6_ping_allow',
        fwStorageWanV6Toggle: 'storage_wan_v6',
        fwFlowOffloadToggle: 'flow_offloading'
      };
      Object.entries(idMap).forEach(([elId, k]) => {
        const el = document.getElementById(elId);
        if (el && data[k] !== undefined) el.checked = !!data[k];
      });

      const portEl = document.getElementById('fwStoragePortLabel');
      if (portEl && data.storage_port) portEl.textContent = `Port ${data.storage_port}`;

      const badge = document.getElementById('fwStatusBadge');
      const sumEl = document.getElementById('fwLiveSummary');
      const hintEl = document.getElementById('fwLiveHint');
      const tsEl = document.getElementById('fwTailscaleSub');

      const v6Count = Number(data.lan_v6_clients_count || 0);
      const hasV6 = !!(data.public_ipv6 && String(data.public_ipv6).includes(':'));
      const uplink = data.uplink_type || 'ethernet';

      if (badge) {
        if (!data.spi_firewall) {
          badge.textContent = 'OPEN';
          badge.className = 'card-badge amber';
        } else if (data.ipv6_native_p2p && data.ipv6_inbound_lan) {
          badge.textContent = 'P2P READY';
          badge.className = 'card-badge emerald';
        } else {
          badge.textContent = 'PROTECTED';
          badge.className = 'card-badge emerald';
        }
      }
      if (sumEl) {
        if (hasV6) {
          sumEl.textContent = `${data.ipv6_native_p2p ? 'Native IPv6 P2P Active (No NAT66)' : 'NAT66 Compatibility Mode'} • ${v6Count} LAN device(s) on Public IPv6`;
        } else {
          sumEl.textContent = data.spi_firewall ? 'SPI Firewall Active (IPv4 Only Uplink)' : 'Firewall Open Mode';
        }
      }
      if (hintEl) {
        if (uplink === 'usb_tether') {
          hintEl.textContent = 'USB Carrier Uplink: Direct IPv6 P2P UDP Hole-Punching works 1:1 (No NAT66). Note: mobile carriers may block unsolicited inbound TCP at tower/CGNAT; use Tailscale for full remote access.';
        } else if (uplink === 'repeater' || uplink === 'bridge') {
          hintEl.textContent = 'Bridge/Repeater Mode: IPv6 routing & WAN firewall rules are enforced by the Main Router.';
        } else if (hasV6) {
          hintEl.textContent = data.ipv6_inbound_lan
            ? `Public IPv6: ${data.public_ipv6} • LAN devices keep real IPv6 addresses and accept P2P/inbound IPv6.`
            : `Public IPv6: ${data.public_ipv6} • Outbound IPv6 P2P active (unsolicited WAN-to-LAN inbound blocked).`;
        } else {
          hintEl.textContent = 'No public IPv6 prefix detected on WAN yet. Controls take effect automatically once IPv6 connects.';
        }
      }
      if (tsEl) {
        tsEl.textContent = data.tailscale_online
          ? 'Tailscale Online'
          : 'Enable Tailscale for remote access';
      }
    }

export async function fetchFirewallSettings() {
      try {
        const res = await apiFetch('/cgi-bin/device?action=firewall_get');
        const data = await res.json();
        if (data && data.status === 'ok') {
          applyFirewallStateToUI(data);
        }
      } catch (e) {
        console.warn('fetchFirewallSettings error:', e);
      }
    }

export async function saveFirewallPolicy(key, value) {
      const idByKey = {
        spi_firewall: 'fwSpiToggle',
        syn_flood: 'fwSynFloodToggle',
        wan_ping_drop: 'fwWanPingDropToggle',
        brute_force: 'fwBruteForceToggle',
        ipv6_native_p2p: 'fwIpv6NativeP2pToggle',
        ipv6_inbound_lan: 'fwIpv6InboundLanToggle',
        ipv6_ping_allow: 'fwIpv6PingToggle',
        storage_wan_v6: 'fwStorageWanV6Toggle',
        flow_offloading: 'fwFlowOffloadToggle'
      };
      const prevVal = S.cachedFirewallPolicy[key];
      S.cachedFirewallPolicy[key] = value;
      try {
        const res = await apiFetch('/cgi-bin/device?action=firewall_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [key]: value })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          applyFirewallStateToUI(data);
          if (typeof showToast === 'function') showToast('Firewall updated & applied', 'success');
        } else {
          S.cachedFirewallPolicy[key] = prevVal;
          const el = document.getElementById(idByKey[key] || '');
          if (el) el.checked = !!prevVal;
          if (typeof showToast === 'function') showToast(data?.message || 'Failed to update firewall', 'warning');
        }
      } catch (e) {
        S.cachedFirewallPolicy[key] = prevVal;
        const el = document.getElementById(idByKey[key] || '');
        if (el) el.checked = !!prevVal;
        if (typeof showToast === 'function') showToast('Failed to reach router for firewall update', 'error');
      }
    }

export function isUsbStorageDeviceEntry(d) {
      if (!d) return false;
      const dtype = String(d.device_type || '').toLowerCase();
      if (dtype === 'storage' || dtype === 'pendrive' || dtype === 'ssd' || dtype === 'disk' || dtype === 'hdd') return true;
      if (dtype === 'phone' || dtype === 'android' || d.has_adb === true || d.adb_enabled === true || d.has_tethering === true || d.is_wan === true || (d.adb_status && d.adb_status !== 'none')) {
        return false;
      }
      if (d.has_storage === true || d.mounted === true || d.smb_running === true) return true;
      if (d.mount_point || d.share_path) return true;
      const modelStr = String(d.model || d.raw_model || d.hostname || '').toLowerCase();
      if (/\b(pendrive|flash\s*drive|mass\s*storage|usb\s*disk|disk\s*2\.0|disk\s*3\.0)\b/i.test(modelStr)) {
        return true;
      }
      return false;
    }

export function isAdbCapableDeviceEntry(d) {
      if (!d || isUsbStorageDeviceEntry(d)) return false;
      const dtype = String(d.device_type || '').toLowerCase();
      if (dtype === 'phone' || dtype === 'android') return true;
      if (d.has_adb === true || d.adb_enabled === true || d.has_tethering === true || d.is_wan === true) return true;
      if (d.adb_status && d.adb_status !== 'none') return true;
      return false;
    }

export async function fetchAdbDeviceList() {
      const container = document.getElementById('adbDevicesCardsContainer');
      const badge = document.getElementById('adbDevCountBadge');
      const hubBadge = document.getElementById('adbHubCountBadge');

      try {
        let devs = [];
        try {
          const res = await apiFetch("/cgi-bin/device?action=devices");
          const data = await res.json();
          if (Array.isArray(data.devices)) devs = data.devices;
        } catch (e) {
          console.warn("fetchAdbDeviceList direct fetch error", e);
        }
        if ((!devs || devs.length === 0) && window._lastDataCache && Array.isArray(window._lastDataCache.usb_devices)) {
          devs = window._lastDataCache.usb_devices;
        }

        S.activeAdbDevices = (Array.isArray(devs) ? devs : []).filter(isAdbCapableDeviceEntry);

        if (badge) badge.textContent = `${S.activeAdbDevices.length} CONNECTED`;
        if (hubBadge) hubBadge.textContent = `${S.activeAdbDevices.length} ONLINE`;

        renderAdbDevicesCards(S.activeAdbDevices);
      } catch (e) {
        console.error('fetchAdbDeviceList error', e);
      }
    }

export function _syncAdbMoreMenuItems() {
      const view = window._currentAdbSubView || '';
      const inDetail = Boolean(window._currentAdbDeviceDetail);
      const isApps = inDetail && view === 'apps';
      const isFiles = inDetail && view === 'files';
      const showKeys = true;
      const bApk = document.getElementById('adbMenuInstallApkBtn');
      const bPut = document.getElementById('adbMenuPutFileBtn');
      const dKeys = document.getElementById('adbMenuKeysDivider');
      const bExp = document.getElementById('adbMenuExportKeysBtn');
      const bImp = document.getElementById('adbMenuImportKeysBtn');
      if (bApk) bApk.style.display = isApps ? 'flex' : 'none';
      if (bPut) bPut.style.display = isFiles ? 'flex' : 'none';
      if (dKeys) dKeys.style.display = showKeys ? 'block' : 'none';
      if (bExp) bExp.style.display = showKeys ? 'flex' : 'none';
      if (bImp) bImp.style.display = showKeys ? 'flex' : 'none';
      const refLbl = document.getElementById('adbMenuRefreshLabel');
      const refMap = { sms: 'Refresh Messages', calls: 'Refresh Calls', contacts: 'Refresh Contacts', apps: 'Refresh Apps', files: 'Refresh Files', controls: 'Refresh Devices' };
      if (refLbl) refLbl.textContent = inDetail ? (refMap[view] || 'Refresh Devices') : 'Refresh Devices';
    }

export function toggleAdbMoreMenu(e) {
      if (e) e.stopPropagation();
      const dd = document.getElementById('adbMoreMenuDropdown');
      const btn = document.getElementById('adbMoreMenuAction');
      if (!dd) return;
      _syncAdbMoreMenuItems();
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'block' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeAdbMoreMenu() {
      const dd = document.getElementById('adbMoreMenuDropdown');
      const btn = document.getElementById('adbMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function toggleUsbWanMoreMenu(e) {
      if (e) e.stopPropagation();
      const dd = document.getElementById('usbWanMoreMenuDropdown');
      const btn = document.getElementById('usbWanMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'block' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) loadUsbVbusStatus();
    }

export function closeUsbWanMoreMenu() {
      const dd = document.getElementById('usbWanMoreMenuDropdown');
      const btn = document.getElementById('usbWanMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function renderAdbDevicesCards(devs) {
      const container = document.getElementById('adbDevicesCardsContainer');
      if (!container) return;

      if (!devs || devs.length === 0) {
        container.innerHTML = `
          <div class="mn-surface-group">
            <div class="mn-empty-state">
              No Android ADB devices detected. Connect an Android phone via USB with USB Debugging enabled.
            </div>
          </div>
        `;
        return;
      }

      const isDevOnline = (d) => {
        if (d.online === false) return false;
        const st = String(d.status || '').toLowerCase();
        if (st === 'offline' || st === 'disconnected') return false;
        if (String(d.adb_status || '').toLowerCase() === 'offline') return false;
        return true;
      };

      const inetSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></svg>';
      const phoneSvg = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><line x1="10" y1="5.5" x2="14" y2="5.5"/><circle cx="12" cy="18.2" r="0.85" fill="currentColor" stroke="none"/></svg>';

      const _fmtBrand = (raw) => {
        const s = String(raw || '').trim();
        if (!s) return 'Android';
        if (/^[a-z]+$/.test(s)) return s.charAt(0).toUpperCase() + s.slice(1);
        if (s === s.toUpperCase() && s.length > 3) return s.charAt(0) + s.slice(1).toLowerCase();
        return s;
      };

      const renderAdbRow = (d) => {
        const ser = d.serial || d.bus || 'dev_adb';
        const rawBrand = d.hw_brand || d.brand || d.manufacturer || 'Android';
        const brandLabel = escapeHtml(_fmtBrand(rawBrand));
        const candModel = String(d.hw_model || '').trim()
          || (d.model && String(d.model).toLowerCase() !== String(rawBrand).toLowerCase() ? String(d.model).trim() : '')
          || String(d.raw_model || '').trim()
          || ser;
        const modelLabel = escapeHtml(candModel);
        const online = isDevOnline(d);
        const isUnauth = (d.adb_status === 'unauthorized' || (!d.adb_enabled && !d.has_adb));
        const hasInet = Boolean(d.has_internet === true || (d.is_wan === true && online && !isUnauth && d.internet_status !== 'Offline'));
        const hasV4 = Boolean(d.has_ipv4 === true || Boolean(d.dhcp_ip));
        const hasV6 = Boolean(d.has_ipv6 === true);

        const dotCls = !online ? 'is-offline' : (isUnauth ? 'is-warn' : '');
        const dotTitle = !online ? 'Offline' : (isUnauth ? 'Unauthorized' : 'Online');

        const capPills = [];
        if (hasInet) capPills.push(`<span class="client-cap-pill client-cap-inet" title="Internet Available">${inetSvg}</span>`);
        if (hasV4) capPills.push(`<span class="client-cap-pill client-cap-4" title="IPv4 Active">4</span>`);
        if (hasV6) capPills.push(`<span class="client-cap-pill client-cap-6" title="IPv6 Active">6</span>`);
        const rightCapsHtml = capPills.length > 0
          ? `<div class="client-caps-row dm-caps-right${!online ? ' is-offline-dim' : ''}">${capPills.join('')}</div>`
          : '';

        const unauthPill = isUnauth
          ? '<span class="card-badge ruby" style="font-size:8.5px; font-weight:800; padding:1.5px 6px; margin-left:6px;">UNAUTH</span>'
          : '';

        return `
          <div class="setting-row-item setting-clickable-row" data-serial="${escapeHtml(ser)}" onclick="openAdbDeviceDetail(this.dataset.serial)" style="cursor:pointer; display:flex; align-items:center; gap:11px;">
            <div class="dm-list-ico-box" aria-hidden="true">
              ${phoneSvg}
              <span class="dm-ico-status-dot ${dotCls}" title="${dotTitle}"></span>
            </div>
            <div class="setting-label-col" style="flex:1; min-width:0; display:flex; flex-direction:column; gap:2px;">
              <div style="display:flex; align-items:center; min-width:0;">
                <span class="setting-label-bold" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${brandLabel}</span>
                ${unauthPill}
              </div>
              <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${modelLabel}</span>
            </div>
            <div class="setting-arrow-col dm-right-stack" style="padding-left:6px; min-width:0;">
              <div class="dm-right-top">
                <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
              </div>
              ${rightCapsHtml}
            </div>
          </div>
        `;
      };

      const onlineList = devs.filter(isDevOnline);
      const offlineList = devs.filter(d => !isDevOnline(d));
      const groups = [
        { key: 'online', label: 'Online', list: onlineList },
        { key: 'offline', label: 'Offline', list: offlineList }
      ].filter(g => g.list.length > 0);

      container.innerHTML = groups.map(g =>
        `<div class="mn-notif-day-section"><div class="dm-group-hdr-wrap"><div class="dm-group-header"><span class="dm-group-title">${g.label}</span><span class="dm-group-count">${g.list.length}</span></div></div><div class="dm-group-list">${g.list.map(renderAdbRow).join('')}</div></div>`
      ).join('');
    }

export function openAdbDeviceDetail(serial, pushHistory = true) {
      if (S.selectedAdbSerial && S.selectedAdbSerial !== serial) {
        window._cachedAdbSms = [];
        window._cachedAdbCalls = [];
        window._cachedAdbContacts = [];
        window._cachedAdbApps = [];
        window._adbFilesPath = '/sdcard/Download';
      }
      window._currentAdbDeviceDetail = serial;
      S.selectedAdbSerial = serial;

      const listView = document.getElementById('adbListView');
      if (listView) listView.style.display = 'none';
      if (pushHistory) switchAdbDetailTab('overview');
      else switchAdbDetailTab(window._adbDetailSubTab || 'overview');
      switchAdbSubView('controls');

      const selDev = S.activeAdbDevices.find(d => (d.serial === serial || d.bus === serial)) || { serial: serial, model: 'Android Handset' };
      const devName = selDev.model || selDev.brand || 'Android Handset';
      const ser = selDev.serial || selDev.bus || serial || '--';
      const isUnauth = (selDev.adb_status === 'unauthorized' || (!selDev.adb_enabled && !selDev.has_adb));

      // Update Subnav Title
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) {
        navTitle.textContent = devName;
      }

      // Handle unauthorized controls locking
      const unauthBanner = document.getElementById('adbUnauthorizedBanner');
      const authControls = document.getElementById('adbAuthorizedControls');
      if (unauthBanner) unauthBanner.style.display = isUnauth ? 'block' : 'none';
      if (authControls) authControls.style.display = isUnauth ? 'none' : 'flex';

      // Populate basic info immediately
      const mTitle = document.getElementById('dispDevModelTitle');
      if (mTitle) mTitle.textContent = devName;
      const mSub = document.getElementById('dispDevModelSub');
      if (mSub) {
        mSub.textContent = isUnauth
          ? `Serial: ${ser} • Status: UNAUTHORIZED • Tap Allow on phone or Import Keys`
          : `Serial: ${ser}${selDev.ip ? ` • IP: ${selDev.ip}` : ''}`;
      }
      const sSub = document.getElementById('dispDevSerialSub');
      if (sSub) sSub.textContent = `Serial: ${ser} • USB High-Speed 480 Mbps`;
      const bSub = document.getElementById('dispDevBatterySub');
      if (bSub && isUnauth) {
        bSub.textContent = 'Telemetry locked • Phone authorization required';
      }
      const uSub = document.getElementById('dispDevUptimeSub');
      if (uSub) {
        uSub.innerHTML = isUnauth
          ? 'Uptime locked &bull; Phone authorization required'
          : 'Uptime: -- &bull; Reading system uptime...';
      }

      if (!isUnauth) {
        updateSelectedAdbDeviceControls();
      }
      fetchAdbLiveTelemetry();

      if (pushHistory) {
        try {
          history.pushState({ tab: 'settings', page: 'adb-device-detail', serial: serial }, '', '#setting=acc-adb-device&dev=' + encodeURIComponent(serial));
        } catch (e) {}
      }
    }

export function closeAdbDeviceDetail(triggerHistoryBack = true) {
      if (triggerHistoryBack && window._adbSearchOpen && typeof collapseAdbTopSearch === 'function') {
        collapseAdbTopSearch();
        return;
      }
      if (window._currentAdbSubView && window._currentAdbSubView !== 'controls') {
        if (triggerHistoryBack && (window.location.hash || '').includes('&sub=')) {
          const ser = window._currentAdbDeviceDetail || S.selectedAdbSerial || '';
          switchAdbSubView('controls', false);
          _safePopHistory(['adb-sub-view'], '#setting=acc-adb-device&dev=' + encodeURIComponent(ser), { tab: 'settings', page: 'adb-device-detail', serial: ser });
          return;
        }
        switchAdbSubView('controls', false);
        return;
      }
      if (!window._currentAdbDeviceDetail) return;
      window._currentAdbDeviceDetail = null;
      window._currentAdbSubView = 'controls';
      collapseAdbTopSearch();
      const refLbl = document.getElementById('adbMenuRefreshLabel');
      if (refLbl) refLbl.textContent = 'Refresh Devices';
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-adb-device');
      if (typeof _syncAdbMoreMenuItems === 'function') _syncAdbMoreMenuItems();

      const listView = document.getElementById('adbListView');
      ['adbDetailView', 'adbSmsPageView', 'adbCallsPageView', 'adbContactsPageView', 'adbAppsPageView', 'adbFilesPageView'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
      });
      if (listView) listView.style.display = 'block';

      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = 'ADB Devices';

      if (triggerHistoryBack && window.location.hash.includes('&dev=')) {
        _safePopHistory(['adb-device-detail'], '#setting=acc-adb-device', { tab: 'settings', page: 'setting-detail', settingId: 'acc-adb-device' });
      }
    }

export function selectAdbDevice(serial) {
      openAdbDeviceDetail(serial);
    }

export function updateSelectedAdbDeviceControls() {
      const detailView = document.getElementById('adbDetailView');
      if (!detailView || detailView.style.display === 'none') return;

      const selDev = S.activeAdbDevices.find(d => (d.serial === S.selectedAdbSerial || d.bus === S.selectedAdbSerial)) || S.activeAdbDevices[0];
      const ser = selDev ? (selDev.serial || selDev.bus || S.selectedAdbSerial) : (S.selectedAdbSerial || 'default_adb');
      const state = getAdbDeviceState(ser);

      // 1. Torch status & subtitle
      const isTorchOn = !!state.torch;
      updateAdbTorchUI(isTorchOn);
      const torchSub = document.getElementById('dispTorchSub');
      if (torchSub) {
        torchSub.innerHTML = `<strong style="color:${isTorchOn ? '#f59e0b' : 'var(--text-dim)'};">State: ${isTorchOn ? 'ON' : 'OFF'}</strong> &bull; High-intensity rear camera LED torch`;
      }

      // 2. Display screen status & subtitle
      const isAwake = (state.screenAwake !== false);
      const wakeBtn = document.getElementById('btnDisplayWake');
      const sleepBtn = document.getElementById('btnDisplaySleep');
      if (wakeBtn) {
        if (isAwake) wakeBtn.classList.add('active-cyan');
        else wakeBtn.classList.remove('active-cyan');
      }
      if (sleepBtn) {
        if (!isAwake) sleepBtn.classList.add('active-cyan');
        else sleepBtn.classList.remove('active-cyan');
      }
      const pwrSub = document.getElementById('dispPowerSub');
      if (pwrSub) {
        pwrSub.innerHTML = `<strong style="color:${isAwake ? '#38bdf8' : 'var(--text-dim)'};">State: ${isAwake ? 'AWAKE' : 'SLEEPING'}</strong> &bull; Handset touch display is ${isAwake ? 'active' : 'powered down'}`;
      }

      // 3. Volume subtitle
      const volSub = document.getElementById('dispVolumeSub');
      if (volSub) {
        const isMuted = state.volume === 0;
        volSub.innerHTML = `<strong style="color:${isMuted ? '#f59e0b' : 'var(--text-main)'};">Level: ${isMuted ? 'MUTED' : `Volume ${state.volume}`}</strong> &bull; Speaker media audio level`;
      }

      // 4. Radio subtitle
      const radioSub = document.getElementById('dispRadioSub');
      if (radioSub) {
        radioSub.innerHTML = `<strong style="color:#10b981;">State: 5G SA Connected</strong> &bull; Cycle airplane mode to re-attach`;
      }

      // 5. Wireless ADB subtitle
      const wAdbSub = document.getElementById('dispWirelessAdbSub');
      if (wAdbSub) {
        const wOn = !!state.wirelessAdb;
        wAdbSub.innerHTML = `<strong style="color:${wOn ? '#10b981' : 'var(--text-dim)'};">State: ${wOn ? 'Enabled (Port 5555)' : 'Disabled'}</strong> &bull; TCP/IP network debugging`;
      }
    }

export async function enableWirelessAdb(btn) {
      if (btn) {
        btn.classList.add('btn-pulse');
        setTimeout(() => btn.classList.remove('btn-pulse'), 350);
      }
      const pill = document.getElementById('dispWirelessAdbStatus');
      showToast('Enabling wireless ADB on port 5555...', 'info');

      try {
        const serialParam = S.selectedAdbSerial ? `&serial=${encodeURIComponent(S.selectedAdbSerial)}` : '';
        const res = await apiFetch(`/cgi-bin/device?action=wireless_adb&port=5555${serialParam}`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (data && data.status === 'ok') {
          if (btn) btn.classList.add('active-green');
          if (pill) { pill.className = 'setting-pill pill-green'; pill.textContent = 'PORT 5555 READY'; }
          const wAdbSub = document.getElementById('dispWirelessAdbSub');
          if (wAdbSub) {
            wAdbSub.innerHTML = `<strong style="color:#10b981;">State: Enabled (Port ${Number(data.port) || 5555})</strong> &bull; TCP/IP network debugging`;
          }
          showToast(data.message || 'Wireless ADB enabled on port 5555!', 'success');
        } else {
          if (pill) { pill.className = 'setting-pill'; pill.textContent = 'FAILED'; }
          showToast((data && data.message) || 'Failed to enable Wireless ADB', 'error');
        }
      } catch (e) {
        console.error(e);
        showToast('Failed to enable Wireless ADB: ' + (e.message || 'error'), 'error');
      }
    }

export async function toggleAdbUsbTethering(enabled, inputEl) {
      const targetOn = !!enabled;
      const tSub = document.getElementById('dispAdbTetherSub');
      if (inputEl) inputEl.disabled = true;
      if (tSub) {
        tSub.innerHTML = targetOn
          ? '<strong style="color:#38bdf8;">Enabling RNDIS + ADB...</strong>'
          : '<strong style="color:#f59e0b;">Disabling USB Tethering (keeping ADB)...</strong>';
      }
      try {
        const serialParam = S.selectedAdbSerial ? `&serial=${encodeURIComponent(S.selectedAdbSerial)}` : '';
        const res = await apiFetch(`/cgi-bin/device?action=settings_tether&enabled=${targetOn ? '1' : '0'}${serialParam}`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (data && data.status === 'ok') {
          if (tSub) {
            const adbConn = data.adb_connect || window._currentAdbConnect?.replace(/^adb connect\s+/, '') || '10.200.0.1:5555';
            tSub.innerHTML = data.tethered
              ? `<strong style="color:#10b981;">Active (RNDIS + ADB)</strong> &bull; Mode: ${escapeHtml(data.usb_functions || 'rndis')}`
              : `<strong style="color:var(--text-dim);">Disabled</strong> &bull; ADB remains online at <code>${escapeHtml(adbConn)}</code>`;
          }
          showToast(data.message || (targetOn ? 'USB Tethering enabled (ADB active)' : 'USB Tethering disabled (ADB active)'), 'success');
          setTimeout(() => {
            if (typeof fetchAdbLiveTelemetry === 'function') fetchAdbLiveTelemetry();
            if (typeof fetchDeviceInfo === 'function') fetchDeviceInfo();
          }, 1500);
        } else {
          if (inputEl) inputEl.checked = !targetOn;
          showToast((data && data.message) || 'Failed to change USB tethering state', 'error');
        }
      } catch (e) {
        if (inputEl) inputEl.checked = !targetOn;
        showToast('Error toggling USB tethering: ' + (e.message || 'error'), 'error');
      } finally {
        if (inputEl) inputEl.disabled = false;
      }
    }

function _syncUsbVbusUi(data) {
      if (!data || data.status !== 'ok') return;
      const isOn = data.state !== 'off';
      const kind = data.vbus_supported
        ? `Hardware 5V VBUS (${data.gpios || 'GPIO'})`
        : (data.method === 'port_power' ? 'xHCI Port Power' : `Port Power (${data.method || 'sysfs'})`);
      const html = `<strong style="color:${isOn ? 'var(--mn-ok, #10b981)' : 'var(--mn-bad, #ef4444)'};">${isOn ? 'ON' : 'OFF'}</strong> &bull; ${escapeHtml(kind)}`;
      ['usbVbusPowerToggle', 'usbWanTopVbusToggle'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = isOn;
      });
      ['usbVbusPowerSub', 'usbWanTopVbusSub'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = html;
      });
    }

export async function loadUsbVbusStatus() {
      if (!document.getElementById('usbVbusPowerToggle') && !document.getElementById('usbVbusPowerSub') &&
          !document.getElementById('usbWanTopVbusToggle') && !document.getElementById('usbWanTopVbusSub')) return;
      try {
        const res = await apiFetch('/cgi-bin/usb_wan?action=vbus_power&state=status');
        const data = await res.json().catch(() => ({}));
        if (data && data.status === 'ok') _syncUsbVbusUi(data);
      } catch (e) {}
    }

export async function toggleUsbVbusPower(enabled, inputEl) {
      const wantOn = !!enabled;
      const toggles = ['usbVbusPowerToggle', 'usbWanTopVbusToggle'].map(id => document.getElementById(id)).filter(Boolean);
      toggles.forEach(t => { t.disabled = true; });
      if (inputEl && !toggles.includes(inputEl)) inputEl.disabled = true;
      showToast(wantOn ? 'Turning USB power ON...' : 'Turning USB power OFF...', wantOn ? 'info' : 'warning');
      try {
        const res = await apiFetch(`/cgi-bin/usb_wan?action=vbus_power&state=${wantOn ? 'on' : 'off'}`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (data && data.status === 'ok') {
          _syncUsbVbusUi(data);
          showToast(data.message || `USB power turned ${data.state !== 'off' ? 'ON' : 'OFF'}`, 'success');
          [1500, 4000].forEach(ms => setTimeout(() => {
            if (window._currentSettingPage === 'acc-usb-wan' && typeof window.loadUsbWanConfig === 'function') {
              window.loadUsbWanConfig({ silent: true });
            }
          }, ms));
        } else {
          toggles.forEach(t => { t.checked = !wantOn; });
          if (inputEl) inputEl.checked = !wantOn;
          showToast((data && data.message) || 'USB power control failed', 'error');
        }
      } catch (e) {
        toggles.forEach(t => { t.checked = !wantOn; });
        if (inputEl) inputEl.checked = !wantOn;
        showToast('USB power control failed: ' + (e.message || 'error'), 'error');
      } finally {
        toggles.forEach(t => { t.disabled = false; });
        if (inputEl) inputEl.disabled = false;
      }
    }

export function parseUserAgentSecurityDetails(ua) {
      if (!ua || typeof ua !== 'string') {
        return { device: 'Unknown Device', browser: 'Web Browser' };
      }

      let device = 'Generic Device';
      let browser = 'Web Browser';

      // 1. Detect Device & Operating System
      const isAndroid = /Android/i.test(ua);
      const isIPhone = /iPhone/i.test(ua);
      const isIPad = /iPad/i.test(ua);
      const isMac = /Macintosh|Mac OS X/i.test(ua);
      const isWindows = /Windows NT/i.test(ua);
      const isLinux = /Linux/i.test(ua) && !isAndroid;

      if (isAndroid) {
        const verMatch = ua.match(/Android\s+([0-9\.]+)/i);
        const ver = verMatch ? `Android ${verMatch[1]}` : 'Android';
        const modelMatch = ua.match(/Android[^;]+;\s*([^;\)]+)/i);
        let model = modelMatch ? modelMatch[1].trim() : '';
        if (model && model !== 'K' && !model.startsWith('Build/')) {
          model = model.replace(/\s*Build\/.*$/i, '').trim();
          device = `${ver} (${model})`;
        } else {
          device = `${ver} Phone`;
        }
      } else if (isIPhone) {
        const verMatch = ua.match(/OS\s+([0-9_]+)/i);
        const ver = verMatch ? verMatch[1].replace(/_/g, '.') : '';
        device = ver ? `Apple iPhone (iOS ${ver})` : 'Apple iPhone';
      } else if (isIPad) {
        const verMatch = ua.match(/OS\s+([0-9_]+)/i);
        const ver = verMatch ? verMatch[1].replace(/_/g, '.') : '';
        device = ver ? `Apple iPad (iPadOS ${ver})` : 'Apple iPad';
      } else if (isMac) {
        device = 'Apple Mac (macOS)';
      } else if (isWindows) {
        if (/Windows NT 10\.0/i.test(ua)) device = 'Windows 10/11 (PC)';
        else if (/Windows NT 6\.3/i.test(ua)) device = 'Windows 8.1 (PC)';
        else if (/Windows NT 6\.1/i.test(ua)) device = 'Windows 7 (PC)';
        else device = 'Windows (PC)';
      } else if (isLinux) {
        if (/x86_64/i.test(ua)) device = 'Linux (x86_64)';
        else if (/aarch64|arm64/i.test(ua)) device = 'Linux (ARM64)';
        else if (/armv7|arm/i.test(ua)) device = 'Linux (ARM)';
        else device = 'Linux Workstation';
      }

      // 2. Detect Browser & Version
      if (/HeadlessChrome\/([0-9\.]+)/i.test(ua)) {
        const m = ua.match(/HeadlessChrome\/([0-9\.]+)/i);
        const parts = m ? m[1].split('.') : [];
        browser = `HeadlessChrome ${parts[0] ? parts[0] + '.' + (parts[1] || '0') : ''}`.trim();
      } else if (/Edg\/([0-9\.]+)/i.test(ua)) {
        const m = ua.match(/Edg\/([0-9\.]+)/i);
        const parts = m ? m[1].split('.') : [];
        browser = `Edge ${parts[0] ? parts[0] + '.' + (parts[1] || '0') : ''}`.trim();
      } else if (/OPR\/([0-9\.]+)/i.test(ua)) {
        const m = ua.match(/OPR\/([0-9\.]+)/i);
        const parts = m ? m[1].split('.') : [];
        browser = `Opera ${parts[0] || ''}`.trim();
      } else if (/Firefox\/([0-9\.]+)/i.test(ua)) {
        const m = ua.match(/Firefox\/([0-9\.]+)/i);
        const parts = m ? m[1].split('.') : [];
        browser = `Firefox ${parts[0] ? parts[0] + '.' + (parts[1] || '0') : ''}`.trim();
      } else if (/Chrome\/([0-9\.]+)/i.test(ua)) {
        const m = ua.match(/Chrome\/([0-9\.]+)/i);
        const parts = m ? m[1].split('.') : [];
        const ver = parts[0] ? `${parts[0]}.${parts[1] || '0'}` : '';
        const isMobile = /Mobile/i.test(ua);
        browser = isMobile ? `Chrome Mobile ${ver}` : `Chrome ${ver}`;
      } else if (/Safari\/([0-9\.]+)/i.test(ua) && !/Chrome/i.test(ua)) {
        const vMatch = ua.match(/Version\/([0-9\.]+)/i);
        const ver = vMatch ? vMatch[1].split('.')[0] : '';
        browser = ver ? `Safari ${ver}` : 'Safari';
      }

      return { device, browser };
    }

export function formatSessionDateTime(epochSec) {
      const d = (epochSec && !isNaN(epochSec) && epochSec > 0) ? new Date(epochSec * 1000) : new Date();
      if (isNaN(d.getTime())) return '';
      const day = String(d.getDate()).padStart(2, '0');
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const month = months[d.getMonth()] || '';
      const year = d.getFullYear();
      const hours = String(d.getHours()).padStart(2, '0');
      const mins = String(d.getMinutes()).padStart(2, '0');
      const secs = String(d.getSeconds()).padStart(2, '0');
      return `${day} ${month} ${year}, ${hours}:${mins}:${secs}`;
    }

export async function _reportSessionBattery() {
      const tok = localStorage.getItem('maxnet_token') || '';
      if (!tok || typeof navigator.getBattery !== 'function') return;
      try {
        const b = await navigator.getBattery();
        await fetch('/cgi-bin/auth?action=update_session_meta', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
          body: JSON.stringify({ action: 'update_session_meta', token: tok, battery_pct: Math.round((b.level || 0) * 100), battery_charging: !!b.charging })
        });
      } catch (e) {}
    }

export async function fetchActiveSessions() {
      const container = document.getElementById('activeSessionsFlatList');
      if (!container) return;

      const curToken = localStorage.getItem('maxnet_token') || '';
      await _reportSessionBattery();

      try {
        const res = await apiFetch('/cgi-bin/auth?action=list_sessions');
        const data = await res.json();
        const sessions = data.sessions || [];
        const clientIp = data.current_ip || '--';
        const curId = data.current_token_id || '';

        let curSession = sessions.find(s => s.is_current || (curId && (s.token_id === curId || s.fp === curId)) || (s.token && s.token === curToken));
        const otherSessions = sessions.filter(s => s !== curSession && !s.is_current);
        const ordered = [];
        if (curSession) ordered.push({ ...curSession, _isCur: true });
        else ordered.push({ token_id: curId, ip: clientIp, ua: navigator.userAgent, created: Math.floor(Date.now() / 1000), last_active: Math.floor(Date.now() / 1000), _isCur: true });
        otherSessions.sort((a, b) => (Number(b.last_active || b.created || 0)) - (Number(a.last_active || a.created || 0))).forEach(s => ordered.push({ ...s, _isCur: false }));

        const phoneSvg = '<svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2.5"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>';
        const deskSvg = '<svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>';
        const battSvg = '<svg viewBox="0 0 24 24" style="width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:2;"><rect x="2" y="7" width="18" height="10" rx="2"/><line x1="22" y1="10" x2="22" y2="14"/></svg>';

        const html = ordered.map(s => {
          const ua = s.ua || (s._isCur ? navigator.userAgent : '');
          const dev = parseUserAgentSecurityDetails(ua);
          const isMobUa = /mobile|android|iphone|ipad/i.test(ua);
          const loginStr = formatSessionDateTime(s.created || s.last_active);
          const lastStr = s.last_active && s.last_active !== s.created ? formatSessionDateTime(s.last_active) : '';
          const bp = typeof s.battery_pct === 'number' && s.battery_pct >= 0 ? s.battery_pct : -1;
          const battPill = bp >= 0
            ? `<span class="mn-sess-pill ${bp < 20 ? 'is-low' : 'is-batt'}">${battSvg}${bp}%${s.battery_charging ? ' ⚡' : ''}</span>`
            : '';
          const targetId = s.token_id || s.fp || '';
          const actBtn = s._isCur
            ? `<button type="button" class="round-action-btn btn-danger-action" title="Log Out (This Device)" onclick="logoutSession()"><svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></button>`
            : `<button type="button" class="round-action-btn btn-danger-action" title="Remove Session" data-tok="${escapeHtml(targetId)}" onclick="logoutSingleDevice(this.dataset.tok)"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`;
          return `
            <div class="setting-row-item">
              <div class="mn-sess-row" style="min-width:0; flex:1;">
                <span class="mn-sess-ico${s._isCur ? ' is-cur' : ''}">${isMobUa ? phoneSvg : deskSvg}</span>
                <div class="setting-label-col" style="min-width:0; flex:1;">
                  <span class="setting-label-bold">${escapeHtml(dev.device)} &bull; ${escapeHtml(dev.browser)}</span>
                  <div class="mn-sess-meta">
                    ${s._isCur ? '<span class="mn-sess-pill is-live">This Device</span>' : ''}
                    <span class="mn-sess-pill">${escapeHtml(s.ip || clientIp)}</span>
                    ${battPill}
                    <span class="setting-label-sub" style="font-size:10.5px;">Login: ${escapeHtml(loginStr)}${lastStr ? ` &bull; Active: ${escapeHtml(lastStr)}` : ''}</span>
                  </div>
                </div>
              </div>
              <div class="setting-control-col">${actBtn}</div>
            </div>
          `;
        }).join('');

        container.innerHTML = html;
      } catch (e) {
        console.error('fetchActiveSessions error', e);
      }
    }

export async function cleanExpiredSessions() {
      const curToken = localStorage.getItem('maxnet_token') || '';
      try {
        const res = await fetch('/cgi-bin/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + curToken },
          body: JSON.stringify({ action: 'clean_expired', token: curToken })
        });
        const j = await res.json();
        showToast(j && j.removed ? `Removed ${j.removed} expired session(s)` : 'No expired sessions found', 'success');
        fetchActiveSessions();
      } catch (e) {
        showToast('Failed to clean sessions', 'error');
      }
    }

export function toggleSessionsMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('sessionsMoreMenuDropdown'), btn = document.getElementById('sessionsMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeSessionsMoreMenu() {
      const dd = document.getElementById('sessionsMoreMenuDropdown'), btn = document.getElementById('sessionsMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export async function logoutSingleDevice(targetToken) {
      if (!(await customConfirm('Are you sure you want to terminate this remote device session?', 'Terminate Session', 'Terminate', true))) return;
      const curToken = localStorage.getItem('maxnet_token') || '';
      try {
        await fetch('/cgi-bin/auth', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...(curToken ? { 'Authorization': 'Bearer ' + curToken, 'X-Session-Token': curToken } : {}) },
          body: JSON.stringify({ action: 'logout_device', target_token: targetToken })
        });
        fetchActiveSessions();
      } catch (e) {
        console.error('logoutSingleDevice error', e);
      }
    }

function _fmtActBytes(n) {
      const v = Number(n || 0);
      if (v >= 1048576) return `${(v / 1048576).toFixed(1)} MB`;
      if (v >= 1024) return `${(v / 1024).toFixed(1)} KB`;
      return `${Math.max(0, Math.round(v))} B`;
    }

function _fmtActTime(tsMs) {
      const d = new Date(Number(tsMs || Date.now()));
      if (isNaN(d.getTime())) return '--:--:--';
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    }

function _shortActInfo(ev) {
      const auth = String(ev.auth || 'guest');
      if (auth === 'internal') return 'Router';
      if (auth.startsWith('peer:')) return 'Mesh';
      const who = auth === 'guest' ? 'Guest' : 'Logged in';
      const ua = String(ev.ua || '');
      if (/curl/i.test(ua)) return `${who} · curl`;
      if (/python/i.test(ua)) return `${who} · python`;
      if (/go-http-client/i.test(ua)) return `${who} · go`;
      const dev = parseUserAgentSecurityDetails(ua);
      const b = dev.browser && dev.browser !== 'Web Browser' ? dev.browser.split(' ')[0] : '';
      return b ? `${who} · ${b}` : who;
    }

function _updateActLogFilterDot() {
      const dot = document.getElementById('actLogSortFilterDot');
      const sDot = document.getElementById('actLogSearchCollapsedDot');
      const flt = S._actLogFilter || 'all';
      const srt = S._actLogSort || 'newest';
      const hidePolls = S._sessActHidePolls !== false;
      const dirty = (flt !== 'all' || srt !== 'newest' || !hidePolls);
      if (dot) dot.style.display = dirty ? 'inline-block' : 'none';
      if (sDot) sDot.style.display = (S._actLogSearch || '').trim() ? 'inline-block' : 'none';
    }

const ACTLOG_PAGE_SIZE = 20;

function _buildActLogRowHtml(ev) {
      const st = Number(ev.status || 0);
      const stCls = (st >= 500 || st === 404) ? 'is-err' : (st >= 400 ? 'is-warn' : 'is-ok');
      const fullUrl = ev.query ? `${ev.path}?${ev.query}` : (ev.path || '/');
      const isGuest = ev.auth === 'guest';
      const info = _shortActInfo(ev);
      const curTag = (S._actLogCurIp && ev.ip === S._actLogCurIp) ? 'You · ' : '';
      return `
        <div class="actlog-row">
          <div class="actlog-top">
            <div class="actlog-left">
              <span class="actlog-ip">${escapeHtml(ev.ip || '--')}</span>
              <span class="actlog-info${isGuest ? ' is-guest' : ''}">${escapeHtml(curTag + info)}</span>
            </div>
            <span class="actlog-time">${_fmtActTime(ev.ts)}</span>
          </div>
          <div class="actlog-url" title="${escapeHtml(fullUrl)}">${escapeHtml(fullUrl)}</div>
          <div class="actlog-foot">
            <span class="actlog-pill ${stCls}"><b>${escapeHtml(ev.method || 'GET')}</b><i>${st}</i></span>
            <span class="actlog-meta">↑${_fmtActBytes(ev.bytes_in)} ↓${_fmtActBytes(ev.bytes_out)} &bull; ${Number(ev.dur_ms || 0)}ms</span>
          </div>
        </div>
      `;
    }

function _getFilteredActLogList() {
      const all = Array.isArray(S._actLogRawEvents) ? S._actLogRawEvents : [];
      const q = String(S._actLogSearch || '').toLowerCase().trim();
      const flt = S._actLogFilter || 'all';
      const srt = S._actLogSort || 'newest';
      const list = all.filter(ev => {
        const st = Number(ev.status || 0);
        if (flt === 'errors' && st < 400) return false;
        if (flt === 'guest' && ev.auth !== 'guest') return false;
        if (q) {
          const hay = `${ev.ip || ''} ${ev.path || ''} ${ev.query || ''} ${ev.method || ''} ${st} ${ev.ua || ''} ${ev.auth || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      if (srt === 'oldest') list.sort((a, b) => (a.ts || 0) - (b.ts || 0));
      else if (srt === 'errors') list.sort((a, b) => ((b.status >= 400) - (a.status >= 400)) || ((b.ts || 0) - (a.ts || 0)));
      else if (srt === 'ip') list.sort((a, b) => String(a.ip || '').localeCompare(String(b.ip || '')) || ((b.ts || 0) - (a.ts || 0)));
      else if (srt === 'bytes') list.sort((a, b) => ((b.bytes_out || 0) + (b.bytes_in || 0)) - ((a.bytes_out || 0) + (a.bytes_in || 0)));
      else list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      return list;
    }

function _updateActLogMoreHint(shown, total) {
      const hint = document.getElementById('actLogLoadMoreHint');
      if (!hint) return;
      if (!total || shown >= total) {
        hint.style.display = total > ACTLOG_PAGE_SIZE ? 'block' : 'none';
        hint.textContent = total > ACTLOG_PAGE_SIZE ? `All ${total} logs loaded (RAM-only)` : '';
      } else {
        hint.style.display = 'block';
        hint.textContent = `Showing ${shown} of ${total} · Scroll down for more`;
      }
    }

function _renderActLogFlatList(resetPage = false) {
      const wrap = document.getElementById('actLogFlatList');
      const hdr = document.getElementById('actLogListHdr');
      if (!wrap) return;
      if (resetPage) S._actLogVisibleCount = ACTLOG_PAGE_SIZE;
      if (!S._actLogVisibleCount || S._actLogVisibleCount < ACTLOG_PAGE_SIZE) S._actLogVisibleCount = ACTLOG_PAGE_SIZE;

      const list = _getFilteredActLogList();
      S._actLogFilteredCache = list;
      const hidePolls = S._sessActHidePolls !== false;
      const menuLbl = document.getElementById('actLogHidePollsMenuLbl');
      if (menuLbl) menuLbl.textContent = hidePolls ? 'Show Polling' : 'Hide Polling';
      const menuTog = document.getElementById('actLogMenuTrackToggle');
      if (menuTog) menuTog.checked = !!S._actLogEnabled;

      if (hdr) {
        const kb = ((Number(S._actLogUsedBytes || 0)) / 1024).toFixed(1);
        hdr.textContent = S._actLogEnabled
          ? `Live Requests (${list.length}) · ${kb}/64 KB RAM`
          : 'Activity Log (Off)';
      }
      _updateActLogFilterDot();

      const q = String(S._actLogSearch || '').toLowerCase().trim();
      const flt = S._actLogFilter || 'all';
      const srt = S._actLogSort || 'newest';
      const sig = `${S._actLogEnabled ? 1 : 0}|${flt}|${srt}|${q}|${hidePolls ? 1 : 0}|${list.length}|${list[0]?.ts || 0}|${list[0]?.path || ''}|${S._actLogVisibleCount}`;
      if (!resetPage && S._actLogLastSig === sig) return;
      S._actLogLastSig = sig;

      if (!list.length) {
        _updateActLogMoreHint(0, 0);
        if (!S._actLogEnabled) {
          wrap.innerHTML = `<div class="actlog-empty"><span>Activity Log is turned off (0 RAM / 0 flash used).</span><button type="button" class="actlog-enable-btn" onclick="toggleSessionActivityTracking(true)">Enable Activity Log</button></div>`;
        } else {
          const msg = (q || flt !== 'all') ? 'No logs match your search or filter.' : 'No requests captured yet.';
          wrap.innerHTML = `<div class="actlog-empty">${escapeHtml(msg)}</div>`;
        }
        return;
      }

      const sliceEnd = Math.min(list.length, S._actLogVisibleCount);
      wrap.innerHTML = list.slice(0, sliceEnd).map(_buildActLogRowHtml).join('');
      S._actLogRenderedCount = sliceEnd;
      _updateActLogMoreHint(sliceEnd, list.length);
    }

function _appendNextActLogPage() {
      const wrap = document.getElementById('actLogFlatList');
      const list = S._actLogFilteredCache;
      if (!wrap || !Array.isArray(list) || !list.length) return;
      const shown = Number(S._actLogRenderedCount || 0);
      if (shown >= list.length) return;
      const nextEnd = Math.min(list.length, shown + ACTLOG_PAGE_SIZE);
      const chunkHtml = list.slice(shown, nextEnd).map(_buildActLogRowHtml).join('');
      wrap.insertAdjacentHTML('beforeend', chunkHtml);
      S._actLogRenderedCount = nextEnd;
      S._actLogVisibleCount = nextEnd;
      S._actLogLastSig = `${S._actLogLastSig.split('|').slice(0, 8).join('|')}|${nextEnd}`;
      _updateActLogMoreHint(nextEnd, list.length);
    }

function _onActLogScrollCheck() {
      if (window._currentSettingPage !== 'acc-activity-log' || S._actLogScrollRaf) return;
      S._actLogScrollRaf = requestAnimationFrame(() => {
        S._actLogScrollRaf = 0;
        const tabEl = document.getElementById('tabSettings');
        const useTab = tabEl && getComputedStyle(tabEl).overflowY === 'auto' && tabEl.scrollHeight > tabEl.clientHeight + 40;
        const dist = useTab
          ? (tabEl.scrollHeight - (tabEl.scrollTop + tabEl.clientHeight))
          : (document.documentElement.scrollHeight - (window.scrollY + window.innerHeight));
        if (dist < 220) _appendNextActLogPage();
      });
    }

function _bindActLogScroll() {
      if (S._actLogScrollBound) return;
      S._actLogScrollBound = true;
      window.addEventListener('scroll', _onActLogScrollCheck, { passive: true });
      const tabEl = document.getElementById('tabSettings');
      if (tabEl) tabEl.addEventListener('scroll', _onActLogScrollCheck, { passive: true });
    }

function _unbindActLogScroll() {
      if (!S._actLogScrollBound) return;
      S._actLogScrollBound = false;
      window.removeEventListener('scroll', _onActLogScrollCheck);
      const tabEl = document.getElementById('tabSettings');
      if (tabEl) tabEl.removeEventListener('scroll', _onActLogScrollCheck);
    }

export async function fetchSessionActivity(force = false) {
      const wrap = document.getElementById('actLogFlatList');
      if (!wrap) return;
      if (force) S._actLogLastSig = '';
      const hidePolls = S._sessActHidePolls !== false;
      try {
        const qs = new URLSearchParams({ limit: '300', hide_polls: hidePolls ? '1' : '0' });
        const res = await apiFetch('/api/sessions/activity?' + qs.toString());
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const d = await res.json();
        S._actLogEnabled = !!d.enabled;
        S._actLogUsedBytes = Number(d.used_bytes || 0);
        S._actLogCurIp = String(d.current_ip || '');
        S._actLogRawEvents = Array.isArray(d.events) ? d.events : [];
        const menuTog = document.getElementById('actLogMenuTrackToggle');
        if (menuTog) menuTog.checked = S._actLogEnabled;
        _renderActLogFlatList(false);
        return d;
      } catch (e) {
        if (force || !Array.isArray(S._actLogRawEvents) || !S._actLogRawEvents.length) {
          wrap.innerHTML = `<div class="actlog-empty">Unable to load logs (${escapeHtml(e.message || 'error')})</div>`;
        }
        return null;
      }
    }

export function startActLogLivePoll() {
      stopActLogLivePoll();
      S._actLogVisibleCount = ACTLOG_PAGE_SIZE;
      S._actLogRenderedCount = 0;
      _bindActLogScroll();
      fetchSessionActivity(true).then(async (d) => {
        if (window._currentSettingPage !== 'acc-activity-log') return;
        if (d && !d.enabled && !S._actLogPromptedThisOpen) {
          S._actLogPromptedThisOpen = true;
          const ok = await customConfirm(
            'Activity Log is off by default to keep the router light. Turn on live RAM-only tracking (max 64 KB / 300 logs, 0 flash wear) to see which IPs open router links?',
            'Enable Activity Log?',
            'Enable',
            false
          );
          if (ok) await toggleSessionActivityTracking(true);
        }
      });
      S._actLogPollTimer = setInterval(() => {
        if (window._currentSettingPage !== 'acc-activity-log' || document.hidden || !S._actLogEnabled) return;
        fetchSessionActivity(false);
      }, 2500);
    }

export function stopActLogLivePoll() {
      if (S._actLogPollTimer) {
        clearInterval(S._actLogPollTimer);
        S._actLogPollTimer = null;
      }
      _unbindActLogScroll();
      S._actLogPromptedThisOpen = false;
    }

export async function toggleSessionActivityTracking(enabled) {
      try {
        const res = await apiFetch('/api/sessions/activity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle', enabled: !!enabled })
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        S._actLogEnabled = !!enabled;
        const menuTog = document.getElementById('actLogMenuTrackToggle');
        if (menuTog) menuTog.checked = !!enabled;
        showToast(enabled ? 'Activity tracking enabled' : 'Activity tracking disabled', 'info');
        fetchSessionActivity(true);
      } catch (e) {
        showToast('Failed to update tracking: ' + (e.message || e), 'error');
      }
    }

export async function clearSessionActivity() {
      if (!(await customConfirm('Clear all Activity Log entries from RAM?', 'Clear Logs', 'Clear', true))) return;
      try {
        const res = await apiFetch('/api/sessions/activity', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'clear' })
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        S._actLogRawEvents = [];
        S._actLogFilteredCache = [];
        S._actLogVisibleCount = ACTLOG_PAGE_SIZE;
        S._actLogRenderedCount = 0;
        S._actLogLastSig = '';
        showToast('Activity logs cleared', 'success');
        fetchSessionActivity(true);
      } catch (e) {
        showToast('Failed to clear logs: ' + (e.message || e), 'error');
      }
    }

export function exportActLogCsv() {
      const list = _getFilteredActLogList();
      if (!list.length) {
        showToast('No activity logs to export', 'info');
        return;
      }
      const csvCell = (val) => {
        let s = String(val ?? '');
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return `"${s.replace(/"/g, '""')}"`;
      };
      const lines = ['Time,IP,Auth,Method,Status,URL,BytesIn,BytesOut,DurationMs,UserAgent'];
      for (const ev of list) {
        const tsStr = ev.ts ? new Date(Number(ev.ts)).toISOString() : '';
        const fullUrl = ev.query ? `${ev.path}?${ev.query}` : (ev.path || '/');
        lines.push([
          tsStr, ev.ip || '', ev.auth || 'guest', ev.method || 'GET', ev.status || 0,
          fullUrl, ev.bytes_in || 0, ev.bytes_out || 0, ev.dur_ms || 0, ev.ua || ''
        ].map(csvCell).join(','));
      }
      const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maxnet-activity-log-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Exported ${list.length} logs to CSV`, 'success');
    }

export function toggleSessionActivityHidePolls() {
      S._sessActHidePolls = (S._sessActHidePolls === false);
      S._actLogLastSig = '';
      S._actLogVisibleCount = ACTLOG_PAGE_SIZE;
      fetchSessionActivity(true);
    }

export function onSearchActLog(val) {
      S._actLogSearch = String(val || '');
      const clr = document.getElementById('actLogSearchClearBtn');
      if (clr) clr.style.display = S._actLogSearch.trim() ? 'inline-flex' : 'none';
      _renderActLogFlatList(true);
    }

export function clearActLogSearch() {
      const inp = document.getElementById('actLogSearchInput');
      if (inp) {
        inp.value = '';
        onSearchActLog('');
        inp.focus();
      }
    }

export function expandActLogTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('actLogTopSearchWrap');
      const inp = document.getElementById('actLogSearchInput');
      if (!bar || !wrap) return;
      window._actLogSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (!window.location.hash.includes('&search=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'actlog-search', settingId: 'acc-activity-log' }, '', '#setting=acc-activity-log&search=1');
        } catch (e) {}
      }
      if (inp) setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
    }

export function collapseActLogTopSearch(silent = false, fromPopstate = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('actLogTopSearchWrap');
      const inp = document.getElementById('actLogSearchInput');
      const wasOpen = !!window._actLogSearchOpen;
      window._actLogSearchOpen = false;
      if (bar && !window._topoSearchOpen && !window._trafficSearchOpen && !window._notifSearchOpen && !window._dhcpSearchOpen && !window._svcSearchOpen && !window._pkgSearchOpen) {
        bar.classList.remove('tr-search-expanded');
      }
      if (wrap) wrap.style.display = 'none';
      if (!fromPopstate && window.location.hash.includes('&search=1') && window._currentSettingPage === 'acc-activity-log') {
        try {
          if (history.state && history.state.page === 'actlog-search') history.back();
          else history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-activity-log' }, '', '#setting=acc-activity-log');
        } catch (e) {}
      }
      if (!silent && inp && inp.value) {
        inp.value = '';
        onSearchActLog('');
      } else if (!silent && wasOpen) {
        _renderActLogFlatList(false);
      }
    }

export function toggleActLogMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('actLogMoreMenuDropdown');
      const btn = document.getElementById('actLogMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeActLogMoreMenu() {
      const dd = document.getElementById('actLogMoreMenuDropdown');
      const btn = document.getElementById('actLogMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

if (typeof document !== 'undefined' && !window._actLogOutsideBound) {
      window._actLogOutsideBound = true;
      document.addEventListener('click', (e) => {
        const wrap = document.getElementById('actLogMoreMenuWrap');
        if (wrap && !wrap.contains(e.target)) closeActLogMoreMenu();
      });
    }

export function setActLogFilter(flt) {
      S._actLogFilter = flt || 'all';
      _renderActLogFlatList(true);
    }

export function setActLogSort(srt) {
      S._actLogSort = srt || 'newest';
      _renderActLogFlatList(true);
    }

export function openActLogSortModal() {
      const curF = S._actLogFilter || 'all';
      const curS = S._actLogSort || 'newest';
      const filters = [
        { k: 'all', lbl: 'All Requests' },
        { k: 'errors', lbl: 'Errors Only (400+)' },
        { k: 'guest', lbl: 'Guest / Unauth Only' }
      ];
      const sorts = [
        { k: 'newest', lbl: 'Newest First (Live)' },
        { k: 'oldest', lbl: 'Oldest First' },
        { k: 'errors', lbl: 'Errors First' },
        { k: 'ip', lbl: 'By IP Address' },
        { k: 'bytes', lbl: 'Largest Data' }
      ];
      const bodyHtml = `
        <div style="display:flex; flex-direction:column; gap:14px;">
          <div>
            <div style="font-size:11px; font-weight:700; color:var(--text-dim); text-transform:uppercase; margin-bottom:8px;">Show Logs</div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${filters.map(f => `<button type="button" class="mn-sort-opt ${curF === f.k ? 'active' : ''}" onclick="setActLogFilter('${f.k}'); closeSettingModal();"><span>${escapeHtml(f.lbl)}</span><span>${curF === f.k ? '&#10003;' : ''}</span></button>`).join('')}
            </div>
          </div>
          <div>
            <div style="font-size:11px; font-weight:700; color:var(--text-dim); text-transform:uppercase; margin-bottom:8px;">Sort Order</div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${sorts.map(s => `<button type="button" class="mn-sort-opt ${curS === s.k ? 'active' : ''}" onclick="setActLogSort('${s.k}'); closeSettingModal();"><span>${escapeHtml(s.lbl)}</span><span>${curS === s.k ? '&#10003;' : ''}</span></button>`).join('')}
            </div>
          </div>
        </div>
      `;
      showCustomBodyModal('Filter & Sort Logs', 'Choose which requests appear and their order.', bodyHtml, 'act_log_sort_filter');
    }

export async function logoutOtherDevices() {
      if (!(await customConfirm('Are you sure you want to log out all other devices? Only this current browser will remain logged in.', 'Log Out Other Devices', 'Log Out Others', true))) return;
      const curToken = localStorage.getItem('maxnet_token') || '';
      try {
        await fetch('/cgi-bin/auth', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...(curToken ? { 'Authorization': 'Bearer ' + curToken, 'X-Session-Token': curToken } : {}) },
          body: JSON.stringify({ action: 'logout_others', token: curToken })
        });
        showToast('All other remote device sessions have been revoked.', 'success');
        fetchActiveSessions();
      } catch (e) {
        console.error('logoutOtherDevices error', e);
      }
    }

export async function logoutAllSessions() {
      if (!(await customConfirm('Warning: This will terminate all active sessions including this device and immediately lock the gateway. Continue?', 'Terminate All Sessions', 'Log Out All', true))) return;
      const curToken = localStorage.getItem('maxnet_token') || '';
      try {
        await fetch('/cgi-bin/auth', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...(curToken ? { 'Authorization': 'Bearer ' + curToken, 'X-Session-Token': curToken } : {}) },
          body: JSON.stringify({ action: 'logout_all' })
        });
      } catch (e) {}
      localStorage.removeItem('maxnet_token');
      localStorage.removeItem('maxnet_auth');
      document.cookie = 'maxnet_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Strict';
      clearClientSessionCaches();
      showLogin();
    }

export async function logoutCurrentSession() {
      if (!(await customConfirm('Are you sure you want to sign out from this device?', 'Sign Out', 'Sign Out', true))) return;
      const curToken = localStorage.getItem('maxnet_token') || '';
      try {
        await fetch('/cgi-bin/auth', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...(curToken ? { 'Authorization': 'Bearer ' + curToken, 'X-Session-Token': curToken } : {}) },
          body: JSON.stringify({ action: 'logout', token: curToken })
        });
      } catch (e) {}
      localStorage.removeItem('maxnet_token');
      localStorage.removeItem('maxnet_auth');
      document.cookie = 'maxnet_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Strict';
      clearClientSessionCaches();
      showLogin();
    }

export function initSecuritySessions() {
  S.cachedSecurityPolicy = {
        ssh_enable: true,
        session_timeout: true,
        syn_flood: true,
        wan_ping_drop: false,
        brute_force: true,
        force_https: false
      };
  S.cachedFirewallPolicy = {
        spi_firewall: true,
        syn_flood: true,
        wan_ping_drop: false,
        brute_force: true,
        ipv6_native_p2p: true,
        ipv6_inbound_lan: true,
        ipv6_ping_allow: true,
        storage_wan_v6: true,
        flow_offloading: true
      };
  S.activeAdbDevices = [];
  window.cleanExpiredSessions = cleanExpiredSessions;
  window.toggleSessionsMoreMenu = toggleSessionsMoreMenu;
  window.closeSessionsMoreMenu = closeSessionsMoreMenu;
}
