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

export async function loadUsbVbusStatus() {
      const tog = document.getElementById('usbVbusPowerToggle');
      const sub = document.getElementById('usbVbusPowerSub');
      if (!tog && !sub) return;
      try {
        const res = await apiFetch('/cgi-bin/usb_wan?action=vbus_power&state=status');
        const data = await res.json().catch(() => ({}));
        if (data && data.status === 'ok') {
          const isOn = data.state !== 'off';
          if (tog) tog.checked = isOn;
          if (sub) {
            const kind = data.vbus_supported ? `Hardware 5V VBUS (${data.gpios || 'GPIO'})` : `Port Power (${data.method || 'sysfs'})`;
            sub.innerHTML = `<strong style="color:${isOn ? 'var(--mn-ok, #10b981)' : 'var(--mn-bad, #ef4444)'};">${isOn ? 'ON' : 'OFF'}</strong> &bull; ${escapeHtml(kind)}`;
          }
        }
      } catch (e) {}
    }

export async function toggleUsbVbusPower(enabled, inputEl) {
      const wantOn = !!enabled;
      const sub = document.getElementById('usbVbusPowerSub');
      if (inputEl) inputEl.disabled = true;
      showToast(wantOn ? 'Turning USB VBUS power ON...' : 'Turning USB VBUS power OFF...', wantOn ? 'info' : 'warning');
      try {
        const res = await apiFetch(`/cgi-bin/usb_wan?action=vbus_power&state=${wantOn ? 'on' : 'off'}`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (data && data.status === 'ok') {
          const isOn = data.state !== 'off';
          if (inputEl) inputEl.checked = isOn;
          if (sub) {
            const kind = data.vbus_supported ? `Hardware 5V VBUS (${data.gpios || 'GPIO'})` : `Port Power (${data.method || 'sysfs'})`;
            sub.innerHTML = `<strong style="color:${isOn ? 'var(--mn-ok, #10b981)' : 'var(--mn-bad, #ef4444)'};">${isOn ? 'ON' : 'OFF'}</strong> &bull; ${escapeHtml(kind)}`;
          }
          showToast(data.message || `USB power turned ${isOn ? 'ON' : 'OFF'}`, 'success');
        } else {
          if (inputEl) inputEl.checked = !wantOn;
          showToast((data && data.message) || 'USB power control failed', 'error');
        }
      } catch (e) {
        if (inputEl) inputEl.checked = !wantOn;
        showToast('USB power control failed: ' + (e.message || 'error'), 'error');
      } finally {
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
