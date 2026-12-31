// MAXNET Router OS — Notifications & Webhooks
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { apiFetch } from './01-core-auth.js';
import { openSettingPage } from './02-settings-shell.js';
import { closeSettingPage, fmtBytes, switchTab } from './04-navigation-search.js';
import { closeModalOverlay, openModalOverlay } from './05-topology.js';
import { isGatewayDevice } from './06-clients-dhcp.js';
import { closeSessionsMoreMenu } from './10-security-sessions.js';
import { closeTermMoreMenu } from './16-terminal-cli.js';
import { showToast } from './18-firmware-backup.js';
import { copyTextToClipboard, escapeHtml } from './21-wifi-radar-webui.js';

export function openNotificationPage() {
      const dashContainer = document.getElementById('dashboardContainer');
      const tabSet = document.getElementById('tabSettings');
      const isDesktop = window.innerWidth >= 900;
      const inSettings = isDesktop
        ? !!(dashContainer && dashContainer.classList.contains('settings-side-open'))
        : !!(tabSet && tabSet.style.display !== 'none');
      window._directOverviewReturn = !inSettings;
      switchTab('settings', inSettings, false);
      openSettingPage('acc-notifications', true);
      if (!inSettings) {
        try {
          history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-notifications', fromOverview: true }, '', '#setting=acc-notifications');
        } catch (e) {}
      }
    }

export function toggleNotificationCenter() {
      openNotificationPage();
    }

export function closeNotificationCenter() {
      closeSettingPage();
    }

export function updateNotificationBadge(count) {
      const badge = document.getElementById('topoNotificationBadge');
      if (badge) {
        const num = parseInt(count, 10) || 0;
        if (num > 0) {
          badge.textContent = num > 99 ? '99+' : String(num);
          badge.style.display = 'inline-flex';
          badge.style.alignItems = 'center';
          badge.style.justifyContent = 'center';
        } else {
          badge.textContent = '0';
          badge.style.display = 'none';
        }
      }
    }

export function clearAcknowledgedAlerts() {
      clearAllNotifications();
    }

export function openSslHelpModal() {
      openModalOverlay(document.getElementById('sslHelpModalOverlay'));
    }

export function closeSslHelpModal() {
      closeModalOverlay(document.getElementById('sslHelpModalOverlay'));
    }

export async function loadSslCertificateStatus() {
      try {
        const res = await fetch('/cgi-bin/ssl');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.status === 'ok') {
          const descEl = document.getElementById('sslActiveCertDesc');
          const badgeEl = document.getElementById('sslActiveCertBadge');
          const sanEl = document.getElementById('sslSanList');
          const duckDnsBadge = document.getElementById('sslDuckDnsBadge');
          const subInput = document.getElementById('duckdnsSubdomain');

          if (descEl) {
            if (data.is_lets_encrypt) {
              const activeDom = (data.custom_config && data.custom_config.domain) ? data.custom_config.domain : 'duckdns.org';
              descEl.innerHTML = `Domain: <strong>${escapeHtml(activeDom)}</strong> &bull; Issuer: <strong>Let's Encrypt Public Authority</strong> &bull; Valid to: ${escapeHtml(data.expires || '90 days')}`;
            } else {
              descEl.innerHTML = `Domain: <strong>maxnet.local</strong> &bull; Issuer: <strong>MAXNET Root CA</strong> &bull; Valid to: ${escapeHtml(data.expires || '2029')}`;
            }
          }
          if (badgeEl) {
            if (data.is_lets_encrypt) {
              badgeEl.textContent = 'PUBLIC GREEN LOCK';
              badgeEl.className = 'card-badge emerald';
            } else {
              badgeEl.textContent = 'VALID TLS 1.3';
              badgeEl.className = 'card-badge emerald';
            }
          }
          if (sanEl && data.san) {
            sanEl.textContent = data.san.replace(/DNS:|IPAddress:/g, '').replace(/,/g, ' • ');
          }
          if (data.custom_config && data.custom_config.subdomain && subInput && !subInput.value) {
            subInput.value = data.custom_config.subdomain;
          }
          if (duckDnsBadge && data.is_lets_encrypt) {
            duckDnsBadge.textContent = 'ACTIVE & TRUSTED';
            duckDnsBadge.style.background = 'rgba(16,185,129,0.15)';
            duckDnsBadge.style.color = '#10b981';
          }
        }
      } catch (e) {
        console.warn('Failed to load SSL certificate status:', e);
      }
    }

export async function requestDuckDnsSsl() {
      const subInput = document.getElementById('duckdnsSubdomain');
      const tokenInput = document.getElementById('duckdnsToken');
      const statusMsg = document.getElementById('duckdnsStatusMsg');
      const btn = document.getElementById('btnIssueDuckDns');

      const subdomain = (subInput ? subInput.value : '').trim().toLowerCase();
      const token = (tokenInput ? tokenInput.value : '').trim();

      if (!subdomain) {
        if (typeof showToast === 'function') showToast('Please enter a DuckDNS subdomain name', 'error');
        if (subInput) subInput.focus();
        return;
      }
      if (!token) {
        if (typeof showToast === 'function') showToast('Please enter your DuckDNS Token', 'error');
        if (tokenInput) tokenInput.focus();
        return;
      }

      if (btn) {
        btn.disabled = true;
        btn.textContent = 'ISSUING CERTIFICATE...';
        btn.style.opacity = '0.7';
      }
      if (statusMsg) {
        statusMsg.style.color = '#38bdf8';
        statusMsg.textContent = `Performing ACME DNS-01 challenge for ${subdomain}.duckdns.org via DuckDNS API (takes ~20-40s)...`;
      }
      if (typeof showToast === 'function') showToast('Starting automated Let\'s Encrypt issuance...', 'info');

      try {
        const res = await fetch('/cgi-bin/ssl', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'issue_duckdns', subdomain: subdomain, token: token })
        });
        const result = await res.json();

        if (result && result.status === 'ok') {
          if (statusMsg) {
            statusMsg.style.color = '#10b981';
            statusMsg.textContent = `Certificate issued successfully! You can now open https://${result.domain}/ with full Green Padlock!`;
          }
          if (typeof showToast === 'function') showToast(`Public Green Padlock issued for ${result.domain}!`, 'success');
          loadSslCertificateStatus();
        } else if (result && result.status === 'pending') {
          const msg = result.message || 'ACME certificate issuance is already running in the background.';
          if (statusMsg) {
            statusMsg.style.color = '#f59e0b';
            statusMsg.textContent = msg;
          }
          if (typeof showToast === 'function') showToast(msg, 'info');
        } else {
          const err = (result && (result.error || result.message)) ? (result.error || result.message) : 'Issuance failed. Check subdomain and token.';
          if (statusMsg) {
            statusMsg.style.color = '#ef4444';
            statusMsg.textContent = `Error: ${err}`;
          }
          if (typeof showToast === 'function') showToast(err, 'error');
        }
      } catch (e) {
        if (statusMsg) {
          statusMsg.style.color = '#ef4444';
          statusMsg.textContent = 'Connection error communicating with router ACME daemon.';
        }
        if (typeof showToast === 'function') showToast('ACME request timed out or network error', 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'OBTAIN GREEN PADLOCK SSL';
          btn.style.opacity = '1';
        }
      }
    }

export function _isBrowserNotifEnabled() {
      return ('Notification' in window)
        && Notification.permission === 'granted'
        && localStorage.getItem('maxnet_browser_notif_enabled') === '1';
    }

export async function toggleBrowserPushPermission(forceEnable) {
      const sw = document.getElementById('notifMenuBrowserPush');
      const wantEnable = (typeof forceEnable === 'boolean')
        ? forceEnable
        : (localStorage.getItem('maxnet_browser_notif_enabled') !== '1');
      if (!wantEnable) {
        try { localStorage.setItem('maxnet_browser_notif_enabled', '0'); } catch (e) {}
        if (sw) sw.checked = false;
        if (typeof showToast === 'function') showToast('Browser notifications disabled', 'info');
        return;
      }
      if (!('Notification' in window)) {
        try { localStorage.setItem('maxnet_browser_notif_enabled', '0'); } catch (e) {}
        if (sw) sw.checked = false;
        if (typeof showToast === 'function') showToast('Browser notifications not supported on this browser', 'error');
        return;
      }
      if (Notification.permission === 'granted') {
        try { localStorage.setItem('maxnet_browser_notif_enabled', '1'); } catch (e) {}
        if (sw) sw.checked = true;
        if (typeof showToast === 'function') showToast('Browser notifications enabled', 'success');
        try {
          new Notification('MAXNET Gateway', { body: 'Browser alerts are active for router health and security.', icon: '/favicon.ico' });
        } catch (e) {}
        return;
      }
      if (Notification.permission === 'denied') {
        try { localStorage.setItem('maxnet_browser_notif_enabled', '0'); } catch (e) {}
        if (sw) sw.checked = false;
        if (typeof showToast === 'function') showToast('Notifications blocked in browser site settings', 'warning');
        return;
      }
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          try { localStorage.setItem('maxnet_browser_notif_enabled', '1'); } catch (e) {}
          if (sw) sw.checked = true;
          if (typeof showToast === 'function') showToast('Browser notifications enabled', 'success');
          try {
            new Notification('MAXNET Gateway', { body: 'You will now receive live browser alerts from your router.', icon: '/favicon.ico' });
          } catch (e) {}
        } else {
          try { localStorage.setItem('maxnet_browser_notif_enabled', '0'); } catch (e) {}
          if (sw) sw.checked = false;
          if (typeof showToast === 'function') showToast('Browser notification permission was not granted', 'warning');
        }
      } catch (e) {
        try { localStorage.setItem('maxnet_browser_notif_enabled', '0'); } catch (e) {}
        if (sw) sw.checked = false;
        console.error('Notification permission error', e);
      }
      updatePushNotificationButtonState();
    }

export function updatePushNotificationButtonState() {
      const sw = document.getElementById('notifMenuBrowserPush');
      if (sw) sw.checked = _isBrowserNotifEnabled();
    }

export function notifyNewBrowserAlerts(list) {
      if (!Array.isArray(list)) return;
      if (!(window._seenNotifIds instanceof Set)) {
        // First poll seeds known IDs so old history never spams the browser
        window._seenNotifIds = new Set(list.map(n => n && n.id).filter(Boolean));
        return;
      }
      const fresh = [];
      list.forEach(raw => {
        if (!raw || !raw.id || window._seenNotifIds.has(raw.id)) return;
        window._seenNotifIds.add(raw.id);
        if (raw.read !== true) fresh.push(raw);
      });
      if (!fresh.length || !_isBrowserNotifEnabled()) return;
      fresh.slice(0, 3).forEach(raw => {
        const n = normalizeNotificationRecord(raw);
        try {
          const pop = new Notification(n.title, {
            body: n.summary,
            icon: '/favicon.ico',
            tag: String(n.id || n.event_type || 'maxnet-alert')
          });
          pop.onclick = () => {
            try { window.focus(); } catch (e) {}
            if (typeof switchTab === 'function') switchTab('settings', true, false);
            if (typeof openSettingPage === 'function') openSettingPage('acc-notifications');
            pop.close();
          };
        } catch (e) {}
      });
    }

export async function loadNotificationTriggers() {
      try {
        const res = await fetch('/cgi-bin/webhooks?action=get');
        const data = await res.json();
        if (data && data.events) {
          S._notifTriggersConfig.device = (data.events.lan_plugged !== false && data.events.wifi_event !== false);
          S._notifTriggersConfig.wan = (data.events.wan_disconnect !== false);
          S._notifTriggersConfig.security = (data.events.router_login !== false && data.events.security_alert !== false);
          S._notifTriggersConfig.health = (data.events.power_event !== false);
          S._notifTriggersConfig.update = (data.events.system_update !== false);
        }
      } catch (e) {}

      const elDev = document.getElementById('notifTriggerDevice');
      const elWan = document.getElementById('notifTriggerWan');
      const elSec = document.getElementById('notifTriggerSecurity');
      const elHlt = document.getElementById('notifTriggerHealth');
      const elUpd = document.getElementById('notifTriggerUpdate');

      if (elDev) elDev.checked = S._notifTriggersConfig.device;
      if (elWan) elWan.checked = S._notifTriggersConfig.wan;
      if (elSec) elSec.checked = S._notifTriggersConfig.security;
      if (elHlt) elHlt.checked = S._notifTriggersConfig.health;
      if (elUpd) elUpd.checked = S._notifTriggersConfig.update;
    }

export async function toggleNotificationTrigger(type, enabled) {
      const prev = S._notifTriggersConfig[type];
      S._notifTriggersConfig[type] = !!enabled;
      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=get');
        const conf = await res.json();
        if (!res.ok || conf.status === 'error' || conf.status === 'unauthorized') {
          throw new Error(conf.message || 'Failed to load webhook config');
        }
        if (!conf.events) conf.events = {};

        if (type === 'device') {
          conf.events.lan_plugged = !!enabled;
          conf.events.wifi_event = !!enabled;
          conf.events.usb_plugged = !!enabled;
        } else if (type === 'wan') {
          conf.events.wan_disconnect = !!enabled;
        } else if (type === 'security') {
          conf.events.router_login = !!enabled;
          conf.events.security_alert = !!enabled;
        } else if (type === 'health') {
          conf.events.power_event = !!enabled;
        } else if (type === 'update') {
          conf.events.system_update = !!enabled;
        }

        const saveRes = await apiFetch('/cgi-bin/webhooks?action=set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(conf)
        });
        const saveData = await saveRes.json().catch(() => ({}));
        if (!saveRes.ok || saveData.status !== 'ok') {
          throw new Error(saveData.message || 'Failed to save trigger preference');
        }
        showToast('Notification trigger updated', 'info');
      } catch (e) {
        S._notifTriggersConfig[type] = prev;
        showToast(e.message || 'Failed to save trigger preference', 'error');
      }
    }

export function openNotificationSettingsModal() {
      if (typeof openSettingPage === 'function') {
        openSettingPage('acc-event-triggers');
      }
    }

export function closeNotificationSettingsModal() {
      const overlay = document.getElementById('notifSettingsModalOverlay');
      if (overlay) {
        overlay.classList.remove('active');
        overlay.style.display = 'none';
      }
    }

export function parseNotificationTimestamp(value) {
      if (value === null || value === undefined || value === '') return null;
      if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
      if (typeof value === 'object') {
        const nested = value.epoch ?? value.seconds ?? value.sec ?? value.timestamp ?? value.$date;
        return nested === undefined ? null : parseNotificationTimestamp(nested);
      }
      if (typeof value === 'number' || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric <= 0) return null;
        const millis = numeric < 100000000000 ? numeric * 1000 : numeric;
        const date = new Date(millis);
        return Number.isNaN(date.getTime()) ? null : date;
      }
      if (/^[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}$/.test(String(value).trim())) return null;
      const date = new Date(String(value).trim());
      return Number.isNaN(date.getTime()) ? null : date;
    }

export function parseLegacyNotificationTimestamp(value) {
      const match = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{2}):(\d{2})$/.exec(String(value || '').trim());
      if (!match) return null;
      const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(match[1]);
      if (month < 0) return null;
      const now = new Date();
      let date = new Date(now.getFullYear(), month, Number(match[2]), Number(match[3]), Number(match[4]));
      if (date.getTime() > now.getTime() + 86400000) date = new Date(now.getFullYear() - 1, month, Number(match[2]), Number(match[3]), Number(match[4]));
      return Number.isNaN(date.getTime()) ? null : date;
    }

export function notificationLocalDayKey(date) {
      if (!date) return 'unknown';
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

export function fmtQuotaLimitMB(mb) {
      const n = Number(mb) || 1024;
      return n >= 1024 ? `${(n / 1024).toFixed(2)} GB` : `${Math.round(n)} MB`;
    }

export function normalizeQuotaUnitsInText(txt) {
      return String(txt || '').replace(/\b(\d{4,})\s*MB\b/gi, (_, num) => {
        const val = Number(num);
        return val >= 1024 ? `${(val / 1024).toFixed(2)} GB` : `${num} MB`;
      });
    }

export function stripNotifTimeLines(txt) {
      return normalizeQuotaUnitsInText(String(txt || ''))
        .replace(/^[ \t]*Time:[ \t]*.*$/gmi, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

export function formatNotificationTime(date) {
      return date ? date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'Time unavailable';
    }

export function formatRelativeNotificationTime(date) {
      if (!date) return 'Unknown';
      const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
      if (diffSec < 45) return 'Just now';
      const mins = Math.floor(diffSec / 60);
      if (mins < 60) return `${mins} min ago`;
      const hrs = Math.floor(mins / 60);
      if (hrs < 24) return `${hrs}h ago`;
      const days = Math.floor(hrs / 24);
      if (days < 7) return `${days}d ago`;
      return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    }

export function formatNotifDateTime(date) {
      if (!date) return 'Time unavailable';
      const d = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      return `${d}, ${formatNotificationTime(date)}`;
    }

export function formatNotifDayLabel(date) {
      if (!date) return 'DATE UNAVAILABLE';
      const now = new Date();
      const todayKey = notificationLocalDayKey(now);
      const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const key = notificationLocalDayKey(date);
      if (key === todayKey) return 'TODAY';
      if (key === notificationLocalDayKey(yest)) return 'YESTERDAY';
      return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
    }

export function deriveNotifCategory(n) {
      const explicit = String(n.category || '').toLowerCase();
      if (['network', 'security', 'quota', 'vpn', 'system'].includes(explicit)) return explicit;
      const ev = String(n.event_type || '').toLowerCase();
      if (['new_device', 'wifi_event', 'wan_disconnect', 'ipv4_status', 'ipv6_status', 'lan_plugged', 'usb_plugged', 'dhcp_error', 'custom_ip'].includes(ev)) return 'network';
      if (['security_alert', 'router_login', 'adult_content', 'parental_control'].includes(ev)) return 'security';
      if (['data_usage', 'data_quota'].includes(ev)) return 'quota';
      if (['cf_connected', 'cf_disconnected', 'cf_quick_url', 'v2ray_connected', 'v2ray_disconnected', 'v2ray_failover'].includes(ev)) return 'vpn';
      const t = String(n.title || '').toLowerCase();
      if (/quota|data usage/.test(t)) return 'quota';
      if (/cloudflare|quick tunnel|v2ray/.test(t)) return 'vpn';
      if (/login|adult|security|failed/.test(t)) return 'security';
      if (/internet|host |ethernet|usb|wifi|dhcp|new device/.test(t)) return 'network';
      return 'system';
    }

export function deriveNotifSeverity(n) {
      const explicit = String(n.severity || '').toLowerCase();
      if (['critical', 'warning', 'success', 'info'].includes(explicit)) return explicit;
      const lv = String(n.level || 'info').toLowerCase();
      if (lv === 'danger' || lv === 'error' || lv === 'critical') return 'critical';
      if (lv === 'warning' || lv === 'warn') return 'warning';
      if (lv === 'success' || lv === 'healthy') return 'success';
      return 'info';
    }

export function stripNotifDashes(str) {
      return String(str || '').replace(/\s*[\u2014\u2013]\s*/g, ' - ').trim();
    }

export function normalizeNotificationRecord(raw) {
      const n = raw && typeof raw === 'object' ? raw : {};
      const title = stripNotifDashes(n.title || 'System Alert');
      const sev = deriveNotifSeverity(n);
      const cat = deriveNotifCategory(n);
      const ev = String(n.event_type || cat || 'system').toLowerCase();
      const summary = stripNotifDashes(stripNotifTimeLines(n.summary || n.message || '')) || title;
      let reason = stripNotifDashes(stripNotifTimeLines(n.reason || ''));
      let diag = stripNotifDashes(stripNotifTimeLines(n.diagnostics || n.proof || ''));

      const ipMatch = `${title} ${summary}`.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
      const macMatch = `${title} ${summary}`.match(/([0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5})/);
      const urlMatch = `${summary} ${diag}`.match(/https?:\/\/[^\s<>"']+/i);

      if (!reason) {
        if (ev === 'router_login') reason = `Administrator authenticated to WebUI${ipMatch ? ` from ${ipMatch[1]}` : ''}`;
        else if (ev === 'data_usage' || cat === 'quota') reason = 'Client cumulative usage crossed the configured quota limit';
        else if (ev === 'cpu_spike') reason = 'Router processor utilization crossed alert threshold';
        else if (ev === 'cf_quick_url') reason = 'Temporary Cloudflare Quick Tunnel became reachable';
        else if (ev === 'cf_connected') reason = 'Cloudflare Zero Trust Tunnel connected to edge network';
        else if (ev === 'cf_disconnected') reason = 'Cloudflare Tunnel stopped or disconnected';
        else if (ev === 'v2ray_connected') reason = 'V2Ray proxy service started by administrator';
        else if (ev === 'v2ray_disconnected') reason = 'V2Ray proxy service stopped';
        else if (ev === 'v2ray_failover') reason = 'Active V2Ray node switched automatically';
        else if (ev === 'wan_disconnect') reason = /restored|online/i.test(title) ? 'Upstream internet reachability recovered' : 'Upstream WAN gateway stopped responding';
        else if (ev === 'ipv4_status') reason = /restored|back online/i.test(title) ? 'IPv4 connectivity recovered' : 'IPv4 connectivity dropped';
        else if (ev === 'ipv6_status') reason = /restored|back online/i.test(title) ? 'IPv6 connectivity recovered' : 'IPv6 connectivity dropped';
        else if (ev === 'custom_ip') reason = /online/i.test(title) ? 'Monitored host resumed replying to ping' : 'Monitored host failed consecutive ping checks';
        else if (ev === 'usb_plugged') reason = /disconnect/i.test(title) ? 'USB device detached from router port' : 'New USB device enumerated on router port';
        else if (ev === 'lan_plugged') reason = /unplug/i.test(title) ? 'Ethernet physical link carrier dropped' : 'Ethernet physical link negotiated up';
        else if (ev === 'new_device') reason = 'New unseen MAC address appeared on LAN/DHCP';
        else reason = `Recorded by MAXNET ${cat.toUpperCase()} monitor`;
      }

      if (!diag) {
        const lines = [];
        const kvLines = [];
        summary.split('\n').forEach(ln => {
          const t = ln.trim();
          if (/^[A-Za-z][A-Za-z0-9 _\/-]{1,24}:\s+.+/.test(t) && !/^(Tip|Event Type|Severity|Time|Mode|Reason|What|Why):/i.test(t)) {
            kvLines.push(t);
          }
        });
        const kvBlob = kvLines.join(' \n ').toLowerCase();

        if (cat === 'quota') {
          const usedMatch = summary.match(/([0-9]+(?:\.[0-9]+)?\s*(?:GB|MB|TB))\s*used/i)
            || summary.match(/used[:\s]+([0-9]+(?:\.[0-9]+)?\s*(?:GB|MB|TB))/i)
            || summary.match(/([0-9]+(?:\.[0-9]+)?\s*(?:GB|MB|TB))/i);
          const limMatch = summary.match(/([0-9]+(?:\.[0-9]+)?\s*(?:GB|MB|TB))\s*(?:monthly\s*|daily\s*|data\s*)?limit/i)
            || summary.match(/exceeding(?: the)?\s*([0-9]+(?:\.[0-9]+)?\s*(?:GB|MB|TB))/i)
            || summary.match(/limit[:\s]+([0-9]+(?:\.[0-9]+)?\s*(?:GB|MB|TB))/i);
          if (usedMatch && !/\bused:/i.test(kvBlob)) lines.push(`Used: ${usedMatch[1]}`);
          if (limMatch && !/\blimit:/i.test(kvBlob) && !kvBlob.includes(limMatch[1].toLowerCase()) && (!usedMatch || limMatch[1].toLowerCase() !== usedMatch[1].toLowerCase())) lines.push(`Limit: ${limMatch[1]}`);
          kvLines.forEach(l => lines.push(l));
          if (ipMatch && !kvBlob.includes(ipMatch[1].toLowerCase())) lines.push(`Client IP: ${ipMatch[1]}`);
          if (macMatch && !kvBlob.includes(macMatch[1].toLowerCase())) lines.push(`MAC: ${macMatch[1]}`);
          if (!/reset\s*window:/i.test(kvBlob)) lines.push('Reset Window: Rolling session counter');
        } else {
          if (urlMatch && !kvBlob.includes(urlMatch[0].replace(/[.,;)]+$/, '').toLowerCase())) {
            lines.push(`Public URL: ${urlMatch[0].replace(/[.,;)]+$/, '')}`);
          }
          kvLines.forEach(l => lines.push(l));
          if (ipMatch && !kvBlob.includes(ipMatch[1].toLowerCase())) lines.push(`IP Address: ${ipMatch[1]}`);
          if (macMatch && !kvBlob.includes(macMatch[1].toLowerCase())) lines.push(`MAC Address: ${macMatch[1]}`);
        }
        diag = lines.filter((v, idx, a) => a.indexOf(v) === idx).join('\n');
      }

      // Extract clean 1–2 sentence summary (strip duplicate key-value dump lines and short metadata tokens)
      const isMetaFragment = (l) => /^(?:[A-Z0-9]{1,8}|\d{1,5}(?:\s*ms)?)$/.test(l);
      const proseLines = summary.split('\n')
        .map(l => l.trim())
        .filter(l => l && !isMetaFragment(l) && !/^(Tip:|Event Type:|Severity:|Time:|[A-Za-z][A-Za-z0-9 _\/-]{1,24}:\s+)/i.test(l));
      const cleanSummary = stripNotifDashes(proseLines.length ? proseLines.slice(0, 2).join(' ') : summary.split('\n')[0].trim());

      return {
        ...n,
        title,
        severity: sev,
        category: cat,
        event_type: ev,
        summary: cleanSummary,
        message: cleanSummary,
        reason,
        diagnostics: diag,
        proof: diag
      };
    }

export function notifGroupBucketKey(n, date) {
      const t = date ? Math.floor(date.getTime() / (10 * 60 * 1000)) : 'nodate';
      const ev = n.event_type || 'system';
      const ipM = `${n.title} ${n.summary}`.match(/(\d{1,3}(?:\.\d{1,3}){3})/);
      if (ev === 'custom_ip' && ipM) return `flap|custom_ip|${ipM[1]}|${t}`;
      if (ev === 'wan_disconnect') return `flap|wan|${t}`;
      if (ev === 'router_login') return `rep|login|${ipM ? ipM[1] : 'admin'}|${t}`;
      if (ev === 'cpu_spike') return `rep|cpu|${t}`;
      return `same|${notificationLocalDayKey(date)}|${n.severity}|${n.title}|${t}`;
    }

export function setNotifFilter(flt) {
      window._notifFilter = flt || 'all';
      document.querySelectorAll('#notifFilterStrip .notif-chip').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.nf === window._notifFilter);
      });
      renderNotificationsFeed();
    }

export function expandNotifTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('notifTopSearchWrap');
      const inp = document.getElementById('notifSearchInput');
      if (!bar || !wrap) return;
      window._notifSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (!window.location.hash.includes('&search=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'notif-search', settingId: 'acc-notifications' }, '', '#setting=acc-notifications&search=1');
        } catch (e) {}
      }
      if (inp) {
        setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
      }
    }

export function collapseNotifTopSearch(silent = false, fromPopstate = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('notifTopSearchWrap');
      const inp = document.getElementById('notifSearchInput');
      const wasOpen = !!window._notifSearchOpen;
      window._notifSearchOpen = false;
      if (bar && !window._trafficSearchOpen && !window._widgetLibSearchOpen) bar.classList.remove('tr-search-expanded');
      if (wrap) wrap.style.display = 'none';
      if (!fromPopstate && window.location.hash.includes('&search=1') && window._currentSettingPage === 'acc-notifications') {
        try {
          if (history.state && history.state.page === 'notif-search') history.back();
          else history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-notifications' }, '', '#setting=acc-notifications');
        } catch (e) {}
      }
      if (inp && !silent && inp.value) {
        inp.value = '';
        renderNotificationsFeed();
      } else if (wasOpen && !silent) {
        renderNotificationsFeed();
      }
    }

export function expandWidgetLibTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('widgetLibTopSearchWrap');
      const inp = document.getElementById('mnWidgetLibSearch');
      if (!bar || !wrap) return;
      window._widgetLibSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (inp) {
        setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
      }
    }

export function collapseWidgetLibTopSearch(silent = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('widgetLibTopSearchWrap');
      const inp = document.getElementById('mnWidgetLibSearch');
      const wasOpen = !!window._widgetLibSearchOpen;
      window._widgetLibSearchOpen = false;
      if (bar && !window._trafficSearchOpen && !window._notifSearchOpen) bar.classList.remove('tr-search-expanded');
      if (wrap) wrap.style.display = 'none';
      if (inp && !silent && inp.value) {
        inp.value = '';
        if (typeof window.filterMnWidgetLib === 'function') window.filterMnWidgetLib('');
      } else if (wasOpen && !silent && typeof window.filterMnWidgetLib === 'function') {
        window.filterMnWidgetLib(inp ? inp.value : '');
      }
    }

export function clearWidgetLibSearch() {
      const inp = document.getElementById('mnWidgetLibSearch');
      if (inp) { inp.value = ''; inp.focus(); }
      if (typeof window.filterMnWidgetLib === 'function') window.filterMnWidgetLib('');
    }

export function toggleWidgetLibMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('widgetLibMoreMenuDropdown');
      const btn = document.getElementById('widgetLibMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeWidgetLibMoreMenu() {
      const dd = document.getElementById('widgetLibMoreMenuDropdown');
      const btn = document.getElementById('widgetLibMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function toggleNotifMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('notifMoreMenuDropdown');
      const btn = document.getElementById('notifMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display !== 'flex';
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeNotifMoreMenu() {
      const dd = document.getElementById('notifMoreMenuDropdown');
      const btn = document.getElementById('notifMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function clearNotifSearch() {
      const inp = document.getElementById('notifSearchInput');
      if (inp) {
        inp.value = '';
        try { inp.focus(); } catch (e) {}
      }
      renderNotificationsFeed();
    }

export function renderNotificationsFeed() {
      const container = document.getElementById('notificationsListPageContainer');
      const countEl = document.getElementById('notifStatusSummary');
      const badgeEl = document.getElementById('notifActiveBadge');
      const hdrBadge = document.getElementById('notifHeaderUnreadBadge');
      const searchInp = document.getElementById('notifSearchInput');
      const clrBtn = document.getElementById('notifSearchClearBtn');
      if (!container) return;

      const rawList = Array.isArray(window._notifRawList) ? window._notifRawList : [];
      const pendingIds = window._notifPendingUndo ? new Set(window._notifPendingUndo.ids) : new Set();
      const activeList = rawList.filter(item => item && !pendingIds.has(item.id)).map(normalizeNotificationRecord);

      const unreadTotal = activeList.filter(n => n.read !== true).length;
      if (countEl) countEl.textContent = activeList.length === 0 ? 'All systems optimal' : (unreadTotal > 0 ? `${unreadTotal} unread • ${activeList.length} total` : `${activeList.length} Alerts (All read)`);
      if (badgeEl) {
        badgeEl.textContent = unreadTotal > 0 ? `${unreadTotal} UNREAD` : (activeList.length ? `${activeList.length} READ` : '0 ALERTS');
        badgeEl.className = unreadTotal > 0
          ? (activeList.some(n => n.read !== true && n.severity === 'critical') ? 'card-badge ruby' : 'card-badge amber')
          : 'card-badge emerald';
      }
      if (hdrBadge) {
        if (window._currentSettingPage === 'acc-notifications' && unreadTotal > 0) {
          hdrBadge.textContent = unreadTotal > 99 ? '99+' : String(unreadTotal);
          hdrBadge.style.display = 'inline-flex';
        } else {
          hdrBadge.style.display = 'none';
        }
      }
      const markAllBtn = document.getElementById('btnMarkAllNotifsRead');
      if (markAllBtn) markAllBtn.style.display = unreadTotal > 0 ? 'inline-flex' : 'none';
      const topMarkAll = document.getElementById('notifMenuMarkAllBtn');
      if (topMarkAll) topMarkAll.style.opacity = unreadTotal > 0 ? '1' : '0.42';
      updateNotificationBadge(unreadTotal);

      const q = String(searchInp?.value || '').trim().toLowerCase();
      if (clrBtn) clrBtn.style.display = q ? 'inline-flex' : 'none';
      const searchDot = document.getElementById('notifSearchCollapsedDot');
      if (searchDot) searchDot.style.display = q ? 'inline-block' : 'none';
      const flt = window._notifFilter || 'all';

      const filtered = activeList.filter(n => {
        if (flt === 'unread' && n.read === true) return false;
        if (flt === 'critical' && n.severity !== 'critical') return false;
        if (['network', 'security', 'quota', 'vpn', 'system'].includes(flt) && n.category !== flt) return false;
        if (!q) return true;
        return `${n.title} ${n.summary} ${n.reason} ${n.diagnostics} ${n.event_type} ${n.category}`.toLowerCase().includes(q);
      });

      updatePushNotificationButtonState();
      if (!filtered.length) {
        const isFiltered = activeList.length > 0;
        container.innerHTML = `
          <div class="notif-empty-state">
            <div class="notif-empty-icon">
              ${isFiltered
                ? '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>'
                : '<svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>'}
            </div>
            <div class="notif-empty-title">${isFiltered ? 'No matching alerts' : 'All caught up'}</div>
            <div class="notif-empty-sub">${isFiltered ? 'Try clearing your search or picking another filter chip.' : 'No notifications recorded. All network services are operational.'}</div>
          </div>`;
        window._notifGroupCache = [];
        return;
      }

      const sorted = filtered.map((notification, index) => {
        const parsedDates = [notification.timestamp, notification.time, notification.created_at, notification.createdAt, notification.date_time, notification.datetime, notification.date, notification.ts]
          .map(parseNotificationTimestamp).filter(Boolean);
        return { notification, index, date: parsedDates[0] || parseLegacyNotificationTimestamp(notification.timestamp || notification.time) };
      }).sort((a, b) => (b.date ? b.date.getTime() : -Infinity) - (a.date ? a.date.getTime() : -Infinity) || a.index - b.index);

      // 10-minute smart grouping + flapping collapse (e.g., Lost/Restored, Online/Offline, repeated logins/CPU spikes)
      const grouped = [];
      const keyToGroup = new Map();
      sorted.forEach(entry => {
        const dayKey = notificationLocalDayKey(entry.date);
        const gk = notifGroupBucketKey(entry.notification, entry.date);
        const occ = { title: entry.notification.title, date: entry.date, severity: entry.notification.severity, event_type: entry.notification.event_type };
        if (keyToGroup.has(gk)) {
          const g = keyToGroup.get(gk);
          g.count += 1;
          g.ids.push(entry.notification.id);
          g.occurrences.push(occ);
          if (entry.notification.read !== true) g.hasUnread = true;
        } else {
          const g = {
            groupKey: gk,
            dayKey,
            notification: entry.notification,
            date: entry.date,
            count: 1,
            hasUnread: entry.notification.read !== true,
            ids: [entry.notification.id],
            occurrences: [occ]
          };
          keyToGroup.set(gk, g);
          grouped.push(g);
        }
      });

      window._notifGroupCache = grouped;
      const daySections = [];
      let activeSec = null;
      grouped.forEach((entry, gIdx) => {
        if (!activeSec || entry.dayKey !== activeSec.dayKey) {
          activeSec = { dayKey: entry.dayKey, label: formatNotifDayLabel(entry.date), items: [] };
          daySections.push(activeSec);
        }
        activeSec.items.push({ entry, gIdx });
      });
      container.innerHTML = daySections.map((sec, sIdx) => {
        const isLastSec = (sIdx === daySections.length - 1);
        const rowsHtml = sec.items.map(({ entry: { notification: n, date, count, hasUnread }, gIdx }) => {
          const sev = n.severity || 'info';
          const sevPill = (sev === 'critical' || sev === 'warning')
            ? `<span class="notif-sev-pill is-${sev}">${sev.toUpperCase()}</span>`
            : '';
          const countPill = count > 1 ? `<span class="mn-notif-count-pill">&times;${count}</span>` : '';
          const unreadCls = hasUnread ? `is-unread${sev === 'critical' ? ' is-critical' : ''}` : 'is-read';
          const preview = String(n.summary || '').replace(/\s+/g, ' ').trim();
          return `
            <div class="setting-row-item mn-notif-item ${unreadCls}" data-gidx="${gIdx}" onclick="openNotificationDetail(${gIdx})" role="button" tabindex="0">
              <div class="mn-notif-head">
                <div class="mn-notif-row-top">
                  <div class="mn-notif-top-left">
                    <span class="mn-notif-title">${escapeHtml(n.title)}</span>
                    ${countPill}
                  </div>
                  <div class="mn-notif-top-right">
                    <span class="mn-notif-time">${escapeHtml(formatRelativeNotificationTime(date))}</span>
                    <span class="mn-notif-status-dot ${hasUnread ? 'is-unread' : 'is-read'}" title="${hasUnread ? 'Unread' : 'Read'}"></span>
                  </div>
                </div>
              </div>
              <div class="mn-notif-msg">${escapeHtml(preview)}</div>
              <div class="mn-notif-row-meta">
                <span class="mn-notif-meta-left">
                  ${sevPill}
                  <span class="notif-cat-pill">${escapeHtml(n.category === 'vpn' ? 'VPN' : n.category)}</span>
                </span>
              </div>
            </div>`;
        }).join('');
        return `
          <div class="mn-notif-day-section">
            <div class="dm-group-hdr-wrap"><div class="dm-group-header"><span class="dm-group-title">${escapeHtml(sec.label)}</span><span class="dm-group-count">${sec.items.length}</span></div></div>
            <div class="dm-group-list">${rowsHtml}</div>
          </div>`;
      }).join('');

      // Lightweight swipe-left-to-delete gesture (safe against vertical scroll)
      container.querySelectorAll('.mn-notif-item').forEach(row => {
        let sx = 0, sy = 0, active = false;
        row.addEventListener('touchstart', (e) => {
          if (!e.touches || !e.touches[0]) return;
          sx = e.touches[0].clientX;
          sy = e.touches[0].clientY;
          active = true;
        }, { passive: true });
        row.addEventListener('touchmove', (e) => {
          if (!active || !e.touches || !e.touches[0]) return;
          const dx = e.touches[0].clientX - sx;
          const dy = e.touches[0].clientY - sy;
          if (Math.abs(dy) > Math.abs(dx)) { active = false; row.style.transform = ''; return; }
          if (dx < -12) row.style.transform = `translateX(${Math.max(-96, dx)}px)`;
        }, { passive: true });
        row.addEventListener('touchend', (e) => {
          if (!active) return;
          active = false;
          const dx = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : sx) - sx;
          row.style.transform = '';
          if (dx < -78) {
            const idx = Number(row.dataset.gidx);
            const grp = window._notifGroupCache && window._notifGroupCache[idx];
            if (grp) scheduleDeleteWithUndo(grp.ids, grp.count > 1 ? `Deleted ${grp.count} grouped alerts` : 'Notification deleted');
          }
        }, { passive: true });
      });
    }

export async function loadNotificationsPage() {
      const container = document.getElementById('notificationsListPageContainer');
      const storageEl = document.getElementById('notifStorageSummary');
      const dispRetEl = document.getElementById('disp_notif_retention');
      if (!container) return;

      loadNotificationTriggers();
      updatePushNotificationButtonState();

      try {
        apiFetch('/cgi-bin/webhooks?action=get_retention')
          .then(r => r.json())
          .then(ret => {
            if (ret && ret.status === 'ok') {
              window._notifRetentionMax = ret.max_count || 50;
              window._notifRetentionDays = ret.retention_days || 30;
              if (storageEl) storageEl.textContent = `Storage: ${ret.file_size || '0B'} • Capped at ${ret.max_count || 50} alerts (${ret.retention_days || 30}d)`;
              if (dispRetEl) dispRetEl.textContent = `Capped at ${ret.max_count || 50} alerts • Auto-pruned at ${ret.retention_days || 30} days`;
            }
          }).catch(() => {});

        apiFetch('/cgi-bin/webhooks?action=get_snoozed')
          .then(r => r.json())
          .then(sn => {
            if (sn && sn.status === 'ok' && sn.snoozed) window._notifSnoozed = sn.snoozed;
          }).catch(() => {});

        const res = await apiFetch('/cgi-bin/webhooks?action=get_notifications');
        const list = await res.json();
        window._notifRawList = Array.isArray(list) ? list : [];
        notifyNewBrowserAlerts(window._notifRawList);
        renderNotificationsFeed();
      } catch (e) {
        console.warn('loadNotificationsPage error:', e);
      }
    }

export function linkifyNotifMessage(rawMsg) {
      const safe = escapeHtml(String(rawMsg || ''));
      return safe.replace(/(https?:\/\/[^\s<>"']+)/gi, (u) => {
        const clean = u.replace(/[.,;)]+$/, '');
        const trail = u.slice(clean.length);
        return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${trail}`;
      });
    }

export async function markNotificationIdsRead(ids) {
      const cleanIds = Array.isArray(ids) ? ids.filter(Boolean) : [];
      if (!cleanIds.length) return;
      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=mark_read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: cleanIds })
        });
        const j = await res.json().catch(() => null);
        if (j && j.status === 'ok' && typeof j.unread_count === 'number') {
          updateNotificationBadge(j.unread_count);
        }
      } catch (e) {}
    }

export async function markAllNotificationsRead() {
      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=mark_all_read', { method: 'POST' });
        const j = await res.json().catch(() => null);
        if (j && j.status === 'ok') {
          updateNotificationBadge(0);
          showToast('All notifications marked as read', 'success');
          await loadNotificationsPage();
        }
      } catch (e) {
        showToast('Failed to mark alerts as read', 'error');
      }
    }

export function copyNotifProof() {
      const txt = window._activeNotifProofText || '';
      if (!txt) return;
      const btn = document.getElementById('notifCopyProofBtn');
      const done = () => {
        if (!btn) return;
        btn.classList.add('is-copied');
        btn.textContent = 'Copied ✓';
        clearTimeout(btn._cpTimer);
        btn._cpTimer = setTimeout(() => {
          btn.classList.remove('is-copied');
          btn.textContent = 'Copy';
        }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done).catch(() => { if (typeof copyTextToClipboard === 'function') copyTextToClipboard(txt, ''); done(); });
      } else {
        if (typeof copyTextToClipboard === 'function') copyTextToClipboard(txt, '');
        done();
      }
    }

export function exportNotifIncident() {
      const obj = window._activeNotifIncidentObj;
      if (!obj) return;
      const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maxnet-alert-${obj.event_type || 'incident'}-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 300);
    }

export async function toggleSnoozeEvent(evType, currentlySnoozed) {
      if (!evType) return;
      try {
        const action = currentlySnoozed ? 'unsnooze_event' : 'snooze_event';
        const res = await apiFetch(`/cgi-bin/webhooks?action=${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentlySnoozed ? { event_type: evType } : { event_type: evType, seconds: 3600 })
        });
        const j = await res.json().catch(() => null);
        if (j && j.status === 'ok') {
          window._notifSnoozed = window._notifSnoozed || {};
          if (currentlySnoozed) delete window._notifSnoozed[evType];
          else window._notifSnoozed[evType] = j.until || (Math.floor(Date.now() / 1000) + 3600);
          renderNotifSnoozeRow(evType);
          showToast(currentlySnoozed ? 'Alerts resumed for this type' : 'Snoozed for 1 hour', 'info');
        }
      } catch (e) {}
    }

export function renderNotifSnoozeButton(evType) {
      if (!evType || evType === 'system' || evType === 'test_alert') return '';
      const until = Number((window._notifSnoozed || {})[evType] || 0);
      const isSn = until > Math.floor(Date.now() / 1000);
      return `<button type="button" id="notifModalSnoozeBtn" class="notif-snooze-btn${isSn ? ' is-snoozed' : ''}" data-ev="${escapeHtml(evType)}" data-sn="${isSn ? '1' : '0'}" onclick="toggleSnoozeEvent(this.dataset.ev, this.dataset.sn === '1')">${isSn ? 'Muted (Resume)' : 'Snooze 1h'}</button>`;
    }

export function renderNotifSnoozeRow(evType) {
      const btn = document.getElementById('notifModalSnoozeBtn');
      if (!btn) return;
      const until = Number((window._notifSnoozed || {})[evType] || 0);
      const isSn = until > Math.floor(Date.now() / 1000);
      btn.classList.toggle('is-snoozed', isSn);
      btn.textContent = isSn ? 'Muted (Resume)' : 'Snooze 1h';
      btn.dataset.ev = evType;
      btn.dataset.sn = isSn ? '1' : '0';
      btn.onclick = () => toggleSnoozeEvent(btn.dataset.ev, btn.dataset.sn === '1');
    }

export function parseNotifDiagnostics(diagText) {
      const pairs = [];
      const seenKeys = new Set();
      const rawLines = [];
      const hideKeys = /^(event\s*type|severity|time|tip|mode|reason|what|why)$/i;
      const isActualLog = (s) => /^(dmesg:|Kernel Log:|Link Log:|Kernel USB:|logread:)/i.test(s) || /\[\s*\d+\.\d+\s*\]/.test(s) || /kernel:|segfault|oom-killer|panic/i.test(s);

      String(diagText || '').split('\n').forEach(line => {
        const l = line.trim();
        if (!l) return;
        if (isActualLog(l)) {
          rawLines.push(l);
          return;
        }
        const segs = l.split(/\s+\|\s+/).map(s => s.trim()).filter(Boolean);
        segs.forEach(seg => {
          if (isActualLog(seg)) {
            rawLines.push(seg);
            return;
          }
          // Keep full URLs / IP:Port values intact instead of splitting on ':' inside values
          const m = seg.match(/^([A-Za-z][A-Za-z0-9 _\/-]{1,24}):\s*(.+)$/);
          if (m) {
            const k = m[1].trim();
            const v = m[2].trim();
            if (hideKeys.test(k) || !v || v === 'n/a') return;
            const normK = k.toLowerCase();
            if (seenKeys.has(normK)) return;
            seenKeys.add(normK);
            pairs.push({ k, v });
          }
          // Silently ignore non-KV UI fragments (e.g., "FR", "VMESS", "134") so Raw Log never shows garbage
        });
      });
      return { pairs, rawLines };
    }

export function closeNotifDetailModal() {
      const ov = document.getElementById('notifDetailModalOverlay');
      if (ov && typeof closeModalOverlay === 'function') closeModalOverlay(ov);
      else if (ov) ov.style.display = 'none';
    }

export function openNotificationDetail(gIdx) {
      const grp = Array.isArray(window._notifGroupCache) ? window._notifGroupCache[gIdx] : null;
      if (!grp || !grp.notification) return;
      const n = normalizeNotificationRecord(grp.notification);
      const ov = document.getElementById('notifDetailModalOverlay');
      if (!ov) return;

      // Dismiss any active undo snackbar so it never overlaps the opened modal
      const undoBar = document.getElementById('notifUndoBar');
      if (undoBar) undoBar.style.display = 'none';

      const sev = n.severity || 'info';
      const sevBadge = document.getElementById('notifDetailSevBadge');
      const catBadge = document.getElementById('notifDetailCatBadge');
      const titleEl = document.getElementById('notifDetailTitle');
      const metaEl = document.getElementById('notifDetailMeta');
      const summaryEl = document.getElementById('notifDetailSummary');
      const delBtn = document.getElementById('notifDetailDelBtn');

      if (sevBadge) { sevBadge.className = `notif-sev-pill is-${sev}`; sevBadge.textContent = sev.toUpperCase(); }
      const catLabel = n.category === 'vpn' ? 'VPN' : (n.category.charAt(0).toUpperCase() + n.category.slice(1));
      if (catBadge) catBadge.textContent = catLabel;
      if (titleEl) titleEl.textContent = stripNotifDashes(n.title);
      const cntTxt = grp.count > 1 ? ` · ×${grp.count}` : '';
      if (metaEl) metaEl.textContent = `${formatNotifDateTime(grp.date)}${cntTxt}`;

      // Build clean, human-readable text without dumping raw process lists, buddyinfo, or proc stats
      const cleanRaw = (s) => stripNotifDashes(String(s || ''))
        .replace(/^(What|Why|Proof):\s*/gim, '')
        .replace(/Top Procs:\s*.*$/gim, '')
        .replace(/\{[a-zA-Z0-9_.-]+\}\(\d+\)/g, '')
        .replace(/\/bin\/sh\(\d+\)/g, '')
        .replace(/\{\s*$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      let paragraph = cleanRaw(n.summary || n.title);
      // For legacy "Low Router Memory (32076 KB avail)" notices, rewrite into plain friendly wording
      const oldMem = paragraph.match(/dropped below 32 MB.*?(\d+)\s*% used/i);
      if (oldMem) {
        const kbM = String(n.title || '').match(/(\d+)\s*KB/i);
        const mbAvail = kbM ? Math.round(Number(kbM[1]) / 1024) : 0;
        const swapM = String(n.diagnostics || '').match(/SwapFree[:=]\s*(\d+)/i);
        const zStr = swapM ? ` (${Math.round(Number(swapM[1]) / 1024)} MB ZRAM free)` : '';
        paragraph = `Physical RAM got tight (${mbAvail ? `${mbAvail} MB RAM free` : `${oldMem[1]}% used`})${zStr}. New alerts now combine RAM and ZRAM so normal QCOM cache usage will not spam alerts.`;
      }
      const urlMatch = `${n.summary || ''} ${n.diagnostics || ''}`.match(/https?:\/\/[^\s<>"']+/i);
      const foundUrl = urlMatch ? urlMatch[0].replace(/[.,;)]+$/, '') : '';
      if (foundUrl && !paragraph.toLowerCase().includes(foundUrl.toLowerCase())) {
        const sep = /[.!?]$/.test(paragraph) ? ' ' : '. ';
        paragraph = `${paragraph}${sep}${foundUrl}`;
      }
      if (!paragraph) paragraph = stripNotifDashes(n.title);
      if (summaryEl) {
        summaryEl.innerHTML = linkifyNotifMessage(stripNotifDashes(paragraph));
        summaryEl.style.display = 'block';
      }

      const plainShare = `${stripNotifDashes(n.title)}\n${stripNotifDashes(paragraph)}`.trim();
      const copyBtn = document.getElementById('notifDetailCopyBtn');
      const shareBtn = document.getElementById('notifDetailShareBtn');
      if (copyBtn) {
        copyBtn.classList.remove('is-copied');
        copyBtn.onclick = () => {
          copyTextToClipboard(plainShare, 'Notification copied');
          copyBtn.classList.add('is-copied');
          setTimeout(() => copyBtn.classList.remove('is-copied'), 1400);
        };
      }
      if (shareBtn) {
        shareBtn.onclick = async () => {
          if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
              await navigator.share({ title: stripNotifDashes(n.title), text: plainShare });
              return;
            } catch (err) {
              if (err && err.name === 'AbortError') return;
            }
          }
          copyTextToClipboard(plainShare, 'Copied for sharing');
        };
      }

      if (delBtn) {
        delBtn.onclick = () => {
          closeNotifDetailModal();
          scheduleDeleteWithUndo(grp.ids, grp.count > 1 ? `Deleted ${grp.count} alerts` : 'Notification deleted');
        };
      }

      if (typeof openModalOverlay === 'function') openModalOverlay(ov);
      else ov.style.display = 'flex';

      if (grp.hasUnread) {
        grp.hasUnread = false;
        (window._notifRawList || []).forEach(r => { if (grp.ids.includes(r.id)) r.read = true; });
        markNotificationIdsRead(grp.ids).then(() => renderNotificationsFeed());
      }
    }

export function scheduleDeleteWithUndo(ids, label) {
      const cleanIds = Array.isArray(ids) ? ids.filter(Boolean) : [];
      if (!cleanIds.length) return;
      // Flush any previous pending delete immediately before starting a new undo timer
      if (window._notifPendingUndo && window._notifPendingUndo.timer) {
        clearTimeout(window._notifPendingUndo.timer);
        flushPendingNotifDelete(window._notifPendingUndo.ids);
      }
      const bar = document.getElementById('notifUndoBar');
      const txt = document.getElementById('notifUndoText');
      if (txt) txt.textContent = label || 'Notification deleted';
      if (bar) bar.style.display = 'flex';

      const timer = setTimeout(() => {
        const pending = window._notifPendingUndo;
        window._notifPendingUndo = null;
        if (bar) bar.style.display = 'none';
        if (pending) flushPendingNotifDelete(pending.ids);
      }, 5000);
      window._notifPendingUndo = { ids: cleanIds, timer };
      renderNotificationsFeed();
    }

export async function flushPendingNotifDelete(ids) {
      const idSet = new Set(ids);
      window._notifRawList = (window._notifRawList || []).filter(r => r && !idSet.has(r.id));
      for (const id of ids) {
        try {
          await apiFetch(`/cgi-bin/webhooks?action=delete_notification&id=${encodeURIComponent(id)}`, { method: 'POST' });
        } catch (e) {}
      }
      renderNotificationsFeed();
    }

export function undoDeleteNotification() {
      const pending = window._notifPendingUndo;
      if (!pending) return;
      clearTimeout(pending.timer);
      window._notifPendingUndo = null;
      const bar = document.getElementById('notifUndoBar');
      if (bar) bar.style.display = 'none';
      renderNotificationsFeed();
    }

export function promptClearAllNotifications() {
      const ov = document.getElementById('notifClearConfirmOverlay');
      if (ov && typeof openModalOverlay === 'function') openModalOverlay(ov);
      else if (ov) ov.style.display = 'flex';
    }

export function closeNotifClearConfirm() {
      const ov = document.getElementById('notifClearConfirmOverlay');
      if (ov && typeof closeModalOverlay === 'function') closeModalOverlay(ov);
      else if (ov) ov.style.display = 'none';
    }

export async function confirmClearAllNotifications() {
      closeNotifClearConfirm();
      await clearAllNotifications();
    }

export async function deleteNotification(id) {
      try {
        const res = await apiFetch(`/cgi-bin/webhooks?action=delete_notification&id=${encodeURIComponent(id)}`, { method: 'POST' });
        const d = await res.json().catch(() => null);
        const rem = typeof d?.remaining === 'number' ? d.remaining : (typeof d?.count === 'number' ? d.count : null);
        if (rem !== null) updateNotificationBadge(rem);
        if (typeof showToast === 'function') showToast('Notification deleted', 'info');
        await loadNotificationsPage();
      } catch (e) {}
    }

export async function deleteNotificationGroup(ids) {
      if (!Array.isArray(ids) || ids.length === 0) return;
      try {
        let lastRem = null;
        for (const id of ids) {
          const res = await apiFetch(`/cgi-bin/webhooks?action=delete_notification&id=${encodeURIComponent(id)}`, { method: 'POST' });
          const d = await res.json().catch(() => null);
          const rem = typeof d?.remaining === 'number' ? d.remaining : (typeof d?.count === 'number' ? d.count : null);
          if (rem !== null) lastRem = rem;
        }
        if (lastRem !== null) updateNotificationBadge(lastRem);
        if (typeof showToast === 'function') showToast(`Deleted ${ids.length} alerts`, 'info');
        await loadNotificationsPage();
      } catch (e) {}
    }

export async function clearAllNotifications() {
      try {
        await apiFetch('/cgi-bin/webhooks?action=clear_notifications', { method: 'POST' });
        updateNotificationBadge(0);
        if (typeof showToast === 'function') showToast('All notifications cleared', 'info');
        await loadNotificationsPage();
      } catch (e) {}
    }

export async function dispatchTestNotification() {
      if (typeof showToast === 'function') showToast('Sending manual test alert...', 'info');
      await dispatchAlertNotification({
        title: 'Manual System Test Alert',
        message: 'Manual notification dispatched from settings console to verify UI list and external webhooks.',
        level: 'info',
        event_type: 'system'
      });
      if (typeof showToast === 'function') showToast('Test alert dispatched & logged', 'success');
    }

export async function dispatchAlertNotification(item) {
      if (!item) return;

      window._dispatchedAlertKeys = window._dispatchedAlertKeys || new Set();
      const dedupKey = item.id || (item.title + '::' + item.message);
      if (window._dispatchedAlertKeys.has(dedupKey)) {
        return;
      }
      window._dispatchedAlertKeys.add(dedupKey);

      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=dispatch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item)
        });
        const d = await res.json().catch(() => null);
        const rem = typeof d?.remaining === 'number' ? d.remaining : (typeof d?.count === 'number' ? d.count : null);
        if (rem !== null) updateNotificationBadge(rem);
        loadNotificationsPage();
      } catch (e) {}
    }

export function checkSystemAlerts(data) {
      if (!data) return;
      const router = data.router || {};
      const clients = Array.isArray(data.clients) ? data.clients : [];

      // 1. Sustained CPU Spike Detection (2 consecutive samples > 85%, backend attaches live top procs + breakdown proof)
      const cpu = Number(router.cpu_pct) || 0;
      if (cpu > 85) {
        window._cpuHighStreak = (window._cpuHighStreak || 0) + 1;
        const now = Date.now();
        if (window._cpuHighStreak >= 2 && (!window._lastCpuAlertTime || (now - window._lastCpuAlertTime > 10 * 60 * 1000))) {
          window._lastCpuAlertTime = now;
          const loadStr = router.load_avg || [router.load_1, router.load_5, router.load_15].filter(v => v !== undefined && v !== null && v !== '').join(', ') || 'n/a';
          const rxSpd = data.network && data.network.rx_speed ? data.network.rx_speed : '';
          const txSpd = data.network && data.network.tx_speed ? data.network.tx_speed : '';
          dispatchAlertNotification({
            title: `CPU Utilization Spike (${cpu}%)`,
            message: `Router SoC processor stayed above 85% across 2 samples (${cpu}%).`,
            proof: `UI Sample: ${cpu}% | Load: ${loadStr} | Clients: ${clients.length}${rxSpd || txSpd ? ` | WAN: ${rxSpd || '0'} / ${txSpd || '0'}` : ''}`,
            level: 'danger',
            event_type: 'cpu_spike'
          });
        }
      } else {
        window._cpuHighStreak = 0;
      }

      // 2. PPPoE Connection Drop Detection
      if (window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.enabled) {
        const ppp = window._cachedPppoeData.client;
        const isUp = (ppp.status === 'connected' || (ppp.ip && ppp.ip !== '--'));
        if (window._lastPppoeUpState === true && !isUp) {
          dispatchAlertNotification({
            title: 'PPPoE Connection Alert',
            message: 'PPPoE broadband session disconnected or carrier authentication failed. Retrying dialer.',
            reason: `PPPoE client status changed connected -> ${ppp.status || 'disconnected'}`,
            proof: `Interface: ${ppp.iface || 'pppoe-wan'} | Last IP: ${ppp.ip || 'none'} | Status: ${ppp.status || 'down'}`,
            level: 'danger',
            event_type: 'wan_disconnect'
          });
        }
        window._lastPppoeUpState = isUp;
      }

      // 3. New Device Connected Detection
      let known = window._knownClientMacs;
      if (!known) {
        try {
          known = new Set(JSON.parse(localStorage.getItem('maxnet_known_macs') || '[]'));
        } catch (e) {
          known = new Set();
        }
        window._knownClientMacs = known;
      }

      const isFirstClientScan = (known.size === 0);
      clients.forEach(c => {
        if (c.mac && !known.has(c.mac)) {
          known.add(c.mac);
          if (!isFirstClientScan && !c.is_self) {
            dispatchAlertNotification({
              title: `New Device Connected: ${c.name || c.ip}`,
              message: `Device with IP ${c.ip} (MAC: ${c.mac}) joined the network on interface ${c.interface || 'LAN'}.`,
              reason: `Unseen MAC address ${c.mac} obtained lease/ARP entry on ${c.port || c.interface || 'LAN'}`,
              proof: `Name: ${c.name || 'Unknown'} | IP: ${c.ip || 'n/a'} | MAC: ${c.mac}\nPort/Link: ${c.port || c.interface || 'LAN'}${c.vendor ? ` | Vendor: ${c.vendor}` : ''}`,
              level: 'info',
              event_type: 'new_device'
            });
          }
        }
      });
      try {
        localStorage.setItem('maxnet_known_macs', JSON.stringify([...known]));
      } catch (e) {}

      // 4. Per-User High Data Consumption Alert (Persistent & Anti-Refresh)
      const dataQuotaMB = (window._cachedWebhooksConfig && window._cachedWebhooksConfig.data_quota_mb) || 1024;
      const dataQuotaBytes = dataQuotaMB * 1024 * 1024;
      let notifiedData = window._notifiedClientDataQuota;
      if (!notifiedData) {
        try {
          notifiedData = new Set(JSON.parse(localStorage.getItem('maxnet_notified_data_quota') || '[]'));
        } catch (e) {
          notifiedData = new Set();
        }
        window._notifiedClientDataQuota = notifiedData;
      }

      if (window._isFirstDataScan === undefined) {
        window._isFirstDataScan = true;
        clients.forEach(c => {
          if (c.mac) notifiedData.add(c.mac);
        });
        try {
          localStorage.setItem('maxnet_notified_data_quota', JSON.stringify([...notifiedData]));
        } catch (e) {}
      } else {
        const selfLanIp = (data.network && data.network.lan_ip) || '';
        const selfLanMac = String((data.network && data.network.lan_mac) || (router && router.mac) || '').toLowerCase();
        clients.forEach(c => {
          if (!c || c.is_self || (typeof isGatewayDevice === 'function' && isGatewayDevice(c))) return;
          if (c.port && String(c.port).toUpperCase() === 'LOCAL (ROUTER)') return;
          if (selfLanIp && c.ip === selfLanIp) return;
          if (selfLanMac && c.mac && String(c.mac).toLowerCase() === selfLanMac) return;
          const totalB = c.total_bytes || ((c.rx_bytes || 0) + (c.tx_bytes || 0)) || (((c.rx_mb || 0) + (c.tx_mb || 0)) * 1048576);
          if (totalB >= dataQuotaBytes && c.mac && !notifiedData.has(c.mac)) {
            notifiedData.add(c.mac);
            try {
              localStorage.setItem('maxnet_notified_data_quota', JSON.stringify([...notifiedData]));
            } catch (e) {}
            const qLimStr = fmtQuotaLimitMB(dataQuotaMB);
            dispatchAlertNotification({
              title: `Data Quota Alert: ${c.name || c.ip}`,
              message: `Client device ${c.name || 'Device'} (${c.ip}, MAC: ${c.mac}) has consumed ${fmtBytes(totalB)}, exceeding the ${qLimStr} quota limit.`,
              reason: `Total client usage (${fmtBytes(totalB)}) crossed configured ${qLimStr} limit`,
              proof: `Client: ${c.name || 'Device'} | IP: ${c.ip} | MAC: ${c.mac}\nUsed: ${fmtBytes(totalB)} | Limit: ${qLimStr}\nReset Window: Rolling session counter`,
              level: 'warning',
              event_type: 'data_usage'
            });
          }
        });
      }

      // 5. LAN/WAN Ethernet Port Link State Changes
      const netPorts = (data.network && Array.isArray(data.network.ports)) ? data.network.ports : [];
      if (!window._lastPortStates) {
        window._lastPortStates = {};
        netPorts.forEach(p => { window._lastPortStates[p.id] = p.status; });
      } else {
        netPorts.forEach(p => {
          const prev = window._lastPortStates[p.id];
          if (prev && prev !== p.status) {
            window._lastPortStates[p.id] = p.status;
            if (p.status === 'up') {
              dispatchAlertNotification({
                title: `Ethernet Cable Plugged: ${p.id.toUpperCase()}`,
                message: `Physical network link established on port ${p.id.toUpperCase()} at ${p.speed || 1000} Mbps (${p.duplex || 'Full'} Duplex).`,
                reason: `Port ${p.id.toUpperCase()} link transitioned ${prev} -> up`,
                proof: `Port: ${p.id.toUpperCase()} | Speed: ${p.speed || 1000} Mbps | Duplex: ${p.duplex || 'Full'}`,
                level: 'info',
                event_type: 'lan_plugged'
              });
            } else {
              dispatchAlertNotification({
                title: `Ethernet Cable Unplugged: ${p.id.toUpperCase()}`,
                message: `Physical link disconnected on port ${p.id.toUpperCase()}. Network cable removed or remote device powered down.`,
                reason: `Port ${p.id.toUpperCase()} link transitioned ${prev} -> ${p.status}`,
                proof: `Port: ${p.id.toUpperCase()} | Previous: ${prev} | Current: ${p.status}`,
                level: 'warning',
                event_type: 'lan_plugged'
              });
            }
          }
        });
      }

      // 6. USB Device & Modem Hotplug Detection
      const curUsbDevs = Array.isArray(data.usb_devices) ? data.usb_devices : (Array.isArray(data.adb_devices) ? data.adb_devices : []);
      const curUsbIds = new Set(curUsbDevs.map(d => d.serial || d.product || d.id || d.name).filter(Boolean));
      if (!window._lastUsbDeviceIds) {
        window._lastUsbDeviceIds = curUsbIds;
      } else {
        curUsbDevs.forEach(d => {
          const id = d.serial || d.product || d.id || d.name;
          if (id && !window._lastUsbDeviceIds.has(id)) {
            dispatchAlertNotification({
              title: `USB Device Connected: ${d.product || d.name || 'USB Modem'}`,
              message: `New USB hardware plugged into router: ${d.manufacturer || ''} ${d.product || d.name || 'Device'} (${id}).`,
              level: 'info',
              event_type: 'usb_plugged'
            });
          }
        });
        window._lastUsbDeviceIds.forEach(oldId => {
          if (!curUsbIds.has(oldId)) {
            dispatchAlertNotification({
              title: 'USB Device Disconnected',
              message: `USB device (${oldId}) was removed or unplugged from the router.`,
              level: 'warning',
              event_type: 'usb_plugged'
            });
          }
        });
        window._lastUsbDeviceIds = curUsbIds;
      }

      // 7. System Reboot & Power Event Detection
      const upSec = router.uptime_seconds || 0;
      if (window._lastRecordedUptime !== undefined) {
        if (upSec < 180 && window._lastRecordedUptime > 300) {
          dispatchAlertNotification({
            title: 'Router Reboot & Power Event',
            message: `MAXNET Gateway router has rebooted or recovered from power interruption. Current uptime: ${router.uptime || '1 minute'}.`,
            level: 'warning',
            event_type: 'power_event'
          });
        }
      }
      window._lastRecordedUptime = upSec;

      // 8. Custom IP Watchdog Reachability Monitor
      const targetWatchIp = (window._cachedWebhooksConfig && window._cachedWebhooksConfig.custom_ip_target) || '';
      if (targetWatchIp) {
        const isTargetReachable = clients.some(c => c.ip === targetWatchIp) || (data.network && (data.network.gateway_ip === targetWatchIp || data.network.dns_ip === targetWatchIp));
        if (window._lastWatchdogState !== undefined && window._lastWatchdogIp === targetWatchIp) {
          if (window._lastWatchdogState !== isTargetReachable) {
            window._lastWatchdogState = isTargetReachable;
            if (isTargetReachable) {
              dispatchAlertNotification({
                title: `Monitored Host Online: ${targetWatchIp}`,
                message: `Monitored host device (${targetWatchIp}) is back online and responding on the network.`,
                level: 'info',
                event_type: 'custom_ip'
              });
            } else {
              dispatchAlertNotification({
                title: `Monitored Host Offline: ${targetWatchIp}`,
                message: `Monitored host device (${targetWatchIp}) has gone OFFLINE or stopped responding.`,
                level: 'danger',
                event_type: 'custom_ip'
              });
            }
          }
        } else {
          window._lastWatchdogState = isTargetReachable;
          window._lastWatchdogIp = targetWatchIp;
        }
      }

      // 9. Restricted Domain Visit Detection (configured via Traffic Rules -> Site Detection)
      const adultKeywords = [];
      window._notifiedAdultEvents = window._notifiedAdultEvents || new Set();
      if (Array.isArray(data.dns_queries) || Array.isArray(data.conntrack_flows)) {
        const queries = (data.dns_queries || data.conntrack_flows || []);
        queries.forEach(q => {
          const domain = (q.domain || q.host || '').toLowerCase();
          const clientIp = q.client_ip || q.src || '10.0.0.x';
          const match = adultKeywords.find(k => domain.includes(k));
          if (match && !window._notifiedAdultEvents.has(domain + clientIp)) {
            window._notifiedAdultEvents.add(domain + clientIp);
            dispatchAlertNotification({
              title: '18+ Adult Content Visit Detected',
              message: `Client device at ${clientIp} attempted to access adult/restricted website (${domain}). Gateway security notification dispatched.`,
              reason: `Domain matched restricted keyword "${match}"`,
              proof: `Client IP: ${clientIp} | Domain: ${domain} | Matched Rule: ${match}`,
              level: 'danger',
              event_type: 'adult_content'
            });
          }
        });
      }
    }

export async function checkForSystemFirmwareUpdates() {
      try {
        const res = await fetch('/cgi-bin/update');
        const up = await res.json();
        if (up && up.status === 'update_available') {
          const alertId = 'update_b' + (up.latest_build || 'new');
          if (!window._notifiedUpdates || !window._notifiedUpdates.has(alertId)) {
            window._notifiedUpdates = window._notifiedUpdates || new Set();
            window._notifiedUpdates.add(alertId);
            dispatchAlertNotification({
              id: alertId,
              title: `MAXNET OS Update Available (${up.latest})`,
              message: `New firmware build ${up.latest_build} is ready for installation (Current: ${up.current}). Tap to review & install.`,
              reason: `Remote build ${up.latest_build} is newer than installed ${up.current}`,
              proof: `Installed: ${up.current} | Available: ${up.latest} (build ${up.latest_build})`,
              level: 'info',
              event_type: 'system_update'
            });
          }
        }
      } catch (e) {}
    }

export async function loadWebhooksConfig() {
      try {
        const res = await fetch('/cgi-bin/webhooks?action=get');
        const data = await res.json();
        if (data) {
          window._cachedWebhooksConfig = data;
          window._webhooksConfigLoaded = true;
          const mToggle = document.getElementById('webhookMasterToggle');
          if (mToggle) mToggle.checked = (data.master_enabled !== false);

          const tg = data.telegram || {};
          const tgEn = document.getElementById('tgEnableToggle');
          if (tgEn) tgEn.checked = !!tg.enabled;
          const tgSub = document.getElementById('dispTgStatusSub');
          if (tgSub) tgSub.textContent = tg.enabled ? 'Active • Forwarding to Telegram' : 'Disabled • Forward alerts to Telegram chat';
          const tgTokDisp = document.getElementById('disp_webhook_tg_token');
          if (tgTokDisp) tgTokDisp.textContent = tg.bot_token ? `${tg.bot_token.substring(0, 10)}••••••••` : 'Click to configure Bot Token from @BotFather';
          const tgChatDisp = document.getElementById('disp_webhook_tg_chat_id');
          if (tgChatDisp) tgChatDisp.textContent = tg.chat_id ? `Chat ID: ${tg.chat_id}` : 'Click to configure Chat or Channel ID';

          const dc = data.discord || {};
          const dcEn = document.getElementById('discordEnableToggle');
          if (dcEn) dcEn.checked = !!dc.enabled;
          const dcSub = document.getElementById('dispDiscordStatusSub');
          if (dcSub) dcSub.textContent = dc.enabled ? 'Active • Forwarding to Discord' : 'Disabled • Post alerts to Discord channel';
          const dcUrlDisp = document.getElementById('disp_webhook_discord_url');
          if (dcUrlDisp) dcUrlDisp.textContent = dc.webhook_url ? `${dc.webhook_url.substring(0, 35)}...` : 'Click to configure Discord Webhook URL';

          const nt = data.ntfy || {};
          const ntEn = document.getElementById('ntfyEnableToggle');
          if (ntEn) ntEn.checked = !!nt.enabled;
          const ntSub = document.getElementById('dispNtfyStatusSub');
          if (ntSub) ntSub.textContent = nt.enabled ? 'Active • Pushing to ntfy.sh' : 'Disabled • Mobile push notifications';
          const ntUrlDisp = document.getElementById('disp_webhook_ntfy_url');
          if (ntUrlDisp) ntUrlDisp.textContent = nt.topic_url || 'https://ntfy.sh/maxnet-alerts';

          const ev = data.events || {};
          const elCpu = document.getElementById('evCpuToggle');
          if (elCpu) elCpu.checked = (ev.cpu_spike !== false);
          const elDev = document.getElementById('evDeviceToggle');
          if (elDev) elDev.checked = (ev.new_device !== false);
          const elWan = document.getElementById('evWanToggle');
          if (elWan) elWan.checked = (ev.wan_disconnect !== false);
          const elDhcp = document.getElementById('evDhcpToggle');
          if (elDhcp) elDhcp.checked = (ev.dhcp_error !== false);
          const elUpd = document.getElementById('evUpdateToggle');
          if (elUpd) elUpd.checked = (ev.system_update !== false);
          const elSec = document.getElementById('evSecurityToggle');
          if (elSec) elSec.checked = (ev.security_alert !== false);
          const elLogin = document.getElementById('evRouterLoginToggle');
          if (elLogin) elLogin.checked = (ev.router_login !== false);
          const elData = document.getElementById('evDataUsageToggle');
          if (elData) elData.checked = (ev.data_usage !== false);
          const elLan = document.getElementById('evLanPlugToggle');
          if (elLan) elLan.checked = (ev.lan_plugged !== false);
          const elUsb = document.getElementById('evUsbPlugToggle');
          if (elUsb) elUsb.checked = (ev.usb_plugged !== false);
          const elPower = document.getElementById('evPowerToggle');
          if (elPower) elPower.checked = (ev.power_event !== false);
          const elCustomIp = document.getElementById('evCustomIpToggle');
          if (elCustomIp) elCustomIp.checked = (ev.custom_ip !== false);
          const elAdult = document.getElementById('evAdultToggle');
          if (elAdult) elAdult.checked = (ev.adult_content !== false);
          const elWifi = document.getElementById('evWifiToggle');
          if (elWifi) elWifi.checked = (ev.wifi_event !== false);

          const dqDisp = document.getElementById('disp_webhook_data_quota');
          if (dqDisp) dqDisp.textContent = `${data.data_quota_mb || 1024} MB (${((data.data_quota_mb || 1024)/1024).toFixed(1)} GB)`;
          const cipDisp = document.getElementById('disp_webhook_custom_ip');
          if (cipDisp) cipDisp.textContent = data.custom_ip_target || 'Not configured';
        }
      } catch (e) {
        console.warn('loadWebhooksConfig error:', e);
      }
    }

export async function loadEventTriggersPage() {
      const box = document.getElementById('eventTriggersMatrixContainer');
      if (box && !box.innerHTML.trim()) {
        box.innerHTML = '<div style="font-size:12px; color:var(--text-dim); padding:10px 4px;">Loading event trigger rules...</div>';
      }
      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=get_event_routing');
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._eventRoutingState = data;
          const dq = document.getElementById('disp_webhook_data_quota');
          if (dq) dq.textContent = `${data.data_quota_mb || 1024} MB (${((data.data_quota_mb || 1024) / 1024).toFixed(1)} GB)`;
          const cip = document.getElementById('disp_webhook_custom_ip');
          if (cip) cip.textContent = data.custom_ip_target || 'Not configured';
          renderEventTriggersMatrix();
        }
      } catch (e) {}
    }

export function renderEventTriggersMatrix() {
      const box = document.getElementById('eventTriggersMatrixContainer');
      if (!box) return;
      const routes = S._eventRoutingState.routes || {};
      const ch = S._eventRoutingState.channels || {};
      const chList = [
        { id: 'system', short: 'System', title: 'System Alert (WebUI Bell)', ready: true },
        { id: 'telegram', short: 'Telegram', title: ch.telegram?.configured ? 'Telegram Webhook' : 'Telegram (configure in Webhooks)', ready: !!(ch.telegram && ch.telegram.configured && ch.telegram.enabled) },
        { id: 'discord', short: 'Discord', title: ch.discord?.configured ? 'Discord Webhook' : 'Discord (configure in Webhooks)', ready: !!(ch.discord && ch.discord.configured && ch.discord.enabled) },
        { id: 'ntfy', short: 'ntfy.sh', title: ch.ntfy?.configured ? 'ntfy.sh Webhook' : 'ntfy.sh (configure in Webhooks)', ready: !!(ch.ntfy && ch.ntfy.configured && ch.ntfy.enabled) }
      ];
      box.innerHTML = S.EVENT_TRIGGER_GROUPS.map(grp => `
        <div>
          <div class="setting-section-header">${escapeHtml(grp.title)}</div>
          <div class="mn-surface-group">
            ${grp.items.map(item => {
              const r = routes[item.key] || { system: true, telegram: true, discord: true, ntfy: true };
              return `
                <div class="setting-row-item ev-route-row">
                  <div class="ev-route-meta">
                    <span class="setting-label-bold" style="font-size:13.5px;">${escapeHtml(item.label)}</span>
                    <span class="setting-label-sub" style="font-size:11.5px;">${escapeHtml(item.desc)}</span>
                  </div>
                  <div class="ev-route-checks">
                    ${chList.map(c => {
                      const chk = r[c.id] !== false;
                      return `
                        <label class="ev-chk-pill${chk ? ' is-checked' : ''}${c.ready ? '' : ' is-dim'}" title="${escapeHtml(c.title)}">
                          <input type="checkbox" ${chk ? 'checked' : ''} data-ev-key="${escapeHtml(item.key)}" data-ch-id="${escapeHtml(c.id)}" onchange="toggleEventRoute(this.dataset.evKey, this.dataset.chId, this.checked, this)">
                          <span>${c.short}</span>
                        </label>
                      `;
                    }).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `).join('');
    }

export async function toggleEventRoute(evKey, chId, checked, inpEl) {
      S._eventRoutingState.routes = S._eventRoutingState.routes || {};
      const prevRow = Object.assign(
        { system: true, telegram: true, discord: true, ntfy: true },
        S._eventRoutingState.routes[evKey] || {}
      );
      const nextRow = Object.assign({}, prevRow, { [chId]: !!checked });
      S._eventRoutingState.routes[evKey] = nextRow;
      if (inpEl && inpEl.parentElement) {
        inpEl.parentElement.classList.toggle('is-checked', !!checked);
      }
      const rollback = () => {
        S._eventRoutingState.routes[evKey] = prevRow;
        if (inpEl) {
          inpEl.checked = !!prevRow[chId];
          if (inpEl.parentElement) inpEl.parentElement.classList.toggle('is-checked', !!prevRow[chId]);
        }
      };
      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=set_event_routing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ routes: { [evKey]: nextRow } })
        });
        const j = await res.json().catch(() => null);
        if (!res.ok || !j || j.status !== 'ok') {
          rollback();
          showToast((j && j.message) || 'Failed to save trigger rule', 'error');
        }
      } catch (e) {
        rollback();
        showToast('Failed to save trigger rule', 'error');
      }
    }

export async function saveWebhooksConfig() {
      if (!window._webhooksConfigLoaded || !window._cachedWebhooksConfig) {
        if (typeof showToast === 'function') showToast('Notification settings not loaded yet — please wait and retry.', 'warning');
        return;
      }
      const cfg = window._cachedWebhooksConfig;
      cfg.master_enabled = !!document.getElementById('webhookMasterToggle')?.checked;
      cfg.telegram = cfg.telegram || {};
      cfg.telegram.enabled = !!document.getElementById('tgEnableToggle')?.checked;
      cfg.discord = cfg.discord || {};
      cfg.discord.enabled = !!document.getElementById('discordEnableToggle')?.checked;
      cfg.ntfy = cfg.ntfy || {};
      cfg.ntfy.enabled = !!document.getElementById('ntfyEnableToggle')?.checked;
      cfg.data_quota_mb = cfg.data_quota_mb || 1024;
      cfg.custom_ip_target = cfg.custom_ip_target || '';

      try {
        const res = await apiFetch('/cgi-bin/webhooks?action=set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cfg)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.status !== 'ok') {
          if (typeof showToast === 'function') showToast(data.message || 'Failed to save webhook config', 'error');
        }
        loadWebhooksConfig();
      } catch (e) {
        if (typeof showToast === 'function') showToast('Failed to save webhook config: ' + e.message, 'error');
      }
    }

export async function testWebhookProvider(provider, btn) {
      if (btn) btn.classList.add('rotating');
      if (typeof showToast === 'function') showToast(`Testing ${provider} connection...`, 'info');
      try {
        const res = await apiFetch(`/cgi-bin/webhooks?action=test&provider=${provider}`, { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (typeof showToast === 'function') showToast(data.message || `${provider} test successful!`, 'success');
        } else {
          if (typeof showToast === 'function') showToast(data.message || `${provider} test failed`, 'error');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast(`Error: ${e.message}`, 'error');
      } finally {
        if (btn) setTimeout(() => btn.classList.remove('rotating'), 600);
      }
    }

export function initNotificationsWebhooks() {
  window._acknowledgedAlerts = window._acknowledgedAlerts || new Set();
  S._notifTriggersConfig = {
        device: true,
        wan: true,
        security: true,
        health: true,
        update: true
      };
  window.toggleNotificationTrigger = toggleNotificationTrigger;
  window.openNotificationSettingsModal = openNotificationSettingsModal;
  window.closeNotificationSettingsModal = closeNotificationSettingsModal;
  window._notifFilter = 'all';
  window._notifSnoozed = {};
  window._notifPendingUndo = null;
  window.expandWidgetLibTopSearch = expandWidgetLibTopSearch;
  window.collapseWidgetLibTopSearch = collapseWidgetLibTopSearch;
  window.clearWidgetLibSearch = clearWidgetLibSearch;
  window.toggleWidgetLibMoreMenu = toggleWidgetLibMoreMenu;
  window.closeWidgetLibMoreMenu = closeWidgetLibMoreMenu;
  document.addEventListener('click', (e) => {
        const wrap = document.getElementById('notifMoreMenuWrap');
        if (wrap && !wrap.contains(e.target)) closeNotifMoreMenu();
        const wWrap = document.getElementById('widgetLibMoreMenuWrap');
        if (wWrap && !wWrap.contains(e.target)) closeWidgetLibMoreMenu();
        const tWrap = document.getElementById('termMoreMenuWrap');
        if (tWrap && !tWrap.contains(e.target)) closeTermMoreMenu();
        const sWrap = document.getElementById('sessionsMoreMenuWrap');
        if (sWrap && !sWrap.contains(e.target)) closeSessionsMoreMenu();
      });
  if (typeof window !== 'undefined') window.deleteNotificationGroup = deleteNotificationGroup;
  window._cachedWebhooksConfig = window._cachedWebhooksConfig || {};
  S.EVENT_TRIGGER_GROUPS = [
        {
          title: 'VPN & Tunnels',
          items: [
            { key: 'cf_connected', label: 'Cloudflare Connected', desc: 'Tunnel connected to edge' },
            { key: 'cf_disconnected', label: 'Cloudflare Disconnected', desc: 'Tunnel stopped or error' },
            { key: 'cf_quick_url', label: 'Quick Tunnel URL Ready', desc: 'New trycloudflare.com URL created' },
            { key: 'v2ray_connected', label: 'V2Ray Connected', desc: 'Client or Server mode started' },
            { key: 'v2ray_disconnected', label: 'V2Ray Disconnected', desc: 'V2Ray stopped or crashed' },
            { key: 'v2ray_failover', label: 'V2Ray Proxy Switched', desc: 'Auto-failover or IP rotation switched node' }
          ]
        },
        {
          title: 'Network & System',
          items: [
            { key: 'wan_disconnect', label: 'WAN & PPPoE Drops', desc: 'Uplink or carrier disconnect' },
            { key: 'ipv4_status', label: 'IPv4 Connectivity', desc: 'IPv4 lost or restored alerts' },
            { key: 'ipv6_status', label: 'IPv6 Connectivity', desc: 'IPv6 lost or restored alerts' },
            { key: 'lan_plugged', label: 'Ethernet Port Link', desc: 'LAN/WAN cable plugged or unplugged' },
            { key: 'usb_plugged', label: 'USB Modem / Storage', desc: 'USB device hotplug events' },
            { key: 'new_device', label: 'New Device Joined', desc: 'Unknown client MAC connected' },
            { key: 'wifi_event', label: 'Wi-Fi Client Events', desc: 'Association, roaming & disconnects' },
            { key: 'dhcp_error', label: 'DHCP & IP Conflicts', desc: 'Pool exhaustion or IP collision' },
            { key: 'cpu_spike', label: 'CPU Spikes (>85%)', desc: 'High processor utilization' },
            { key: 'power_event', label: 'Reboot & Power', desc: 'System restart or recovery' },
            { key: 'power_outage', label: 'Power Outage Detected', desc: 'Unexpected power loss or hard reset' },
            { key: 'power_anomaly', label: 'Voltage & Power Fault', desc: 'Rail out of range or USB over-current' },
            { key: 'hardware_critical', label: 'Critical Hardware Fault', desc: 'Critical temp, watchdog reset or crash' },
            { key: 'system_update', label: 'Firmware Updates', desc: 'New MAXNET release available' },
            { key: 'data_usage', label: 'High Data Usage', desc: 'Client exceeded quota threshold' },
            { key: 'custom_ip', label: 'Watchdog Target IP', desc: 'Custom IP online / offline' }
          ]
        },
        {
          title: 'Security & Access',
          items: [
            { key: 'security_alert', label: 'Security & Brute-Force', desc: 'Lockouts & scan floods' },
            { key: 'router_login', label: 'WebUI & SSH Logins', desc: 'Admin login & auth failures' },
            { key: 'adult_content', label: 'Restricted Domain Visit', desc: 'Traffic Rules Site Detection alerts' },
            { key: 'daypart_blocked', label: 'Day Parting Limit Blocked', desc: 'Device tried a blocked site during active schedule' }
          ]
        }
      ];
  S._eventRoutingState = { routes: {}, channels: {} };
}
