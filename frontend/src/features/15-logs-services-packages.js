// MAXNET Router OS — Logs, Services & Packages
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { _safePopHistory, apiFetch, safeHttpUrl } from './01-core-auth.js';
import { resetSettingsScroll, updateSettingsPageActions } from './02-settings-shell.js';
import { getMaxnetLoadErrorHtml, getMaxnetLoaderHtml, showCustomBodyModal } from './06-clients-dhcp.js';
import { closeAdbMoreMenu, closeUsbWanMoreMenu } from './10-security-sessions.js';
import { refreshVpnHubStates } from './17-vpn-suite.js';
import { customConfirm, showToast } from './18-firmware-backup.js';
import { escapeHtml, fetchWifiClients } from './21-wifi-radar-webui.js';
import { startSettingsObsPoll, switchWifiSubTab } from './25-observatory-monitor.js';

export async function fetchLogs(type = S.currentLogType, filter = S.currentLogFilter) {
      S.currentLogType = type;
      S.currentLogFilter = filter;
      const consoleBox = document.getElementById('logConsoleOutput');
      const linesBadge = document.getElementById('logViewerLinesBadge');

      try {
        const res = await apiFetch(`/cgi-bin/logs?type=${encodeURIComponent(type)}&filter=${encodeURIComponent(filter)}&lines=250`);
        const data = await res.json();
        S.currentRawLogText = data.raw || '';
        if (linesBadge) linesBadge.textContent = `${data.total_lines || 0} LINES`;
        renderLogs(S.currentRawLogText);
      } catch (e) {
        if (consoleBox) consoleBox.textContent = 'Error connecting to log stream: ' + e.message;
      }
    }

export function formatLogLineHtml(line) {
      const escaped = escapeHtml(line);
      if (/(\.err|\.crit|\.alert|\.emerg|failed|error|fatal|drop|panic|oops|oom|UNCLEAN_RESET|WSD_DOWN|LOW_DMA|KERNEL_EVENT)/i.test(line)) {
        return `<span style="color:var(--mn-bad, #ef4444); font-weight:600;">${escaped}</span>`;
      } else if (/(\.warn|warning|retry|HIGH_SLAB)/i.test(line)) {
        return `<span style="color:var(--mn-warn, #f59e0b);">${escaped}</span>`;
      } else if (/(\.notice|dhcpack|dhcprequest|registered|link up|CLEAN_SHUTDOWN|BOOT START|===)/i.test(line)) {
        return `<span style="color:var(--mn-ok, #10b981);">${escaped}</span>`;
      } else if (/(\.info|dnsmasq|PERIODIC|top_rss|kern:)/i.test(line)) {
        return `<span style="color:var(--mn-info, #38bdf8);">${escaped}</span>`;
      }
      return `<span style="color:var(--text-muted);">${escaped}</span>`;
    }

export function scrollLogsToBottom(smooth = false) {
      if (window._currentSettingPage !== 'acc-logs') return;
      const tabSettings = document.getElementById('tabSettings');
      const pageView = document.getElementById('settingsDetailPageView');
      const behavior = smooth ? 'smooth' : 'instant';
      try {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
        if (tabSettings) tabSettings.scrollTo({ top: tabSettings.scrollHeight, behavior });
        if (pageView) pageView.scrollTo({ top: pageView.scrollHeight, behavior });
      } catch (e) {}
    }

export function renderLogs(raw) {
      const consoleBox = document.getElementById('logConsoleOutput');
      if (!consoleBox) return;

      if (!raw || raw.trim() === '') {
        const emptyTitle = S.currentLogType === 'boot' ? 'Boot Trace' : (S.currentLogType === 'kernel' ? 'Kernel Log' : 'System Log');
        consoleBox.innerHTML = `<div class="mn-hub-section net-grp-section"><div class="mn-hub-hdr-wrap net-grp-hdr-wrap"><div class="setting-section-header">${emptyTitle}</div></div><div class="mn-surface-group"><div style="padding:16px; color:var(--text-dim); font-size:12px;">No log records available yet.</div></div></div>`;
        return;
      }

      if (S.currentLogType === 'boot' && raw.includes('>>>GROUP:')) {
        const sections = [];
        let curTitle = 'Current Boot';
        let curLines = [];
        raw.split('\n').forEach(line => {
          if (line.startsWith('>>>GROUP:')) {
            if (curLines.length) sections.push({ title: curTitle, lines: curLines });
            curTitle = line.slice(9).trim() || 'Boot Trace';
            curLines = [];
          } else if (line !== '') {
            curLines.push(line);
          }
        });
        if (curLines.length) sections.push({ title: curTitle, lines: curLines });
        consoleBox.innerHTML = sections.map(sec => {
          const body = sec.lines.map(formatLogLineHtml).join('\n');
          return `<div class="mn-hub-section net-grp-section"><div class="mn-hub-hdr-wrap net-grp-hdr-wrap"><div class="setting-section-header mn-log-hdr-flex"><span>${escapeHtml(sec.title)}</span><span style="font-size:10px; color:var(--text-dim); font-weight:600; text-transform:none;">${sec.lines.length} lines</span></div></div><div class="mn-surface-group"><pre class="mn-log-stream-body">${body}</pre></div></div>`;
        }).join('');
      } else {
        const lines = raw.split('\n').filter(l => l.length > 0);
        const title = S.currentLogType === 'kernel' ? 'Kernel Log' : (S.currentLogType === 'boot' ? 'Boot Trace' : 'System Log');
        const body = lines.map(formatLogLineHtml).join('\n');
        consoleBox.innerHTML = `<div class="mn-hub-section net-grp-section"><div class="mn-hub-hdr-wrap net-grp-hdr-wrap"><div class="setting-section-header mn-log-hdr-flex"><span>${title}</span><span style="font-size:10px; color:var(--text-dim); font-weight:600; text-transform:none;">${lines.length} lines</span></div></div><div class="mn-surface-group"><pre class="mn-log-stream-body">${body}</pre></div></div>`;
      }

      requestAnimationFrame(() => scrollLogsToBottom(false));
      setTimeout(() => scrollLogsToBottom(false), 60);
    }

let _switchLogTypeHook = null;
export function setSwitchLogTypeHook(fn) { _switchLogTypeHook = typeof fn === 'function' ? fn : null; }
export function switchLogType(type) {
      if (_switchLogTypeHook) { _switchLogTypeHook(type); return; }
      const t = (type === 'kernel' || type === 'boot') ? type : 'system';
      S.currentLogType = t;
      const tabsEl = document.getElementById('logsViewTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-log-tab') === t;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      fetchLogs(S.currentLogType, S.currentLogFilter);
    }

export function toggleWifiMoreMenu(e) {
      if (e) e.stopPropagation();
      const dd = document.getElementById('wifiMoreMenuDropdown');
      const btn = document.getElementById('wifiMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'block' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeWifiMoreMenu() {
      const dd = document.getElementById('wifiMoreMenuDropdown');
      const btn = document.getElementById('wifiMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function refreshWifiAll() {
      if (typeof fetchWifiClients === 'function') fetchWifiClients();
      if (typeof startSettingsObsPoll === 'function' && (window._wifiSubTab || 'overview') === 'overview') {
        startSettingsObsPoll('acc-wifi');
      }
      if (typeof showToast === 'function') showToast('Refreshing Wi-Fi radar & clients…', 'info');
    }

export function toggleWifiHelpGuide(forceOpen) {
      const row = document.getElementById('wifiHelpGuideToggleRow');
      const body = document.getElementById('wifiHelpGuideBody');
      if (!row || !body) return;
      const next = typeof forceOpen === 'boolean' ? forceOpen : !body.classList.contains('is-open');
      body.classList.toggle('is-open', next);
      row.setAttribute('aria-expanded', next ? 'true' : 'false');
    }

export function openWifiHelpGuide() {
      if ((window._wifiSubTab || 'overview') !== 'overview' && typeof switchWifiSubTab === 'function') {
        switchWifiSubTab('overview');
      }
      toggleWifiHelpGuide(true);
      setTimeout(() => {
        const el = document.getElementById('wifiHelpGuideSection');
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }

export function toggleLogsMoreMenu(e) {
      if (e) e.stopPropagation();
      const dd = document.getElementById('logsMoreMenuDropdown');
      const btn = document.getElementById('logsMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'block' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeLogsMoreMenu() {
      const dd = document.getElementById('logsMoreMenuDropdown');
      const btn = document.getElementById('logsMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export async function downloadBootTraceLog() {
      try {
        showToast('Fetching 3-boot trace...', 'info');
        const res = await apiFetch('/cgi-bin/logs?type=boot&lines=1000');
        const data = await res.json();
        const blob = new Blob([data.raw || ''], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `maxnet-boot-trace-${new Date().toISOString().slice(0, 10)}.log`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (e) {
        showToast('Failed to download boot trace', 'error');
      }
    }

export function copyVisibleLog() {
      if (!S.currentRawLogText) { showToast('No log text to copy', 'info'); return; }
      navigator.clipboard?.writeText(S.currentRawLogText).then(
        () => showToast('Log copied to clipboard', 'success'),
        () => showToast('Copy failed', 'error')
      );
    }

export async function clearBootTraceLogs() {
      try {
        const res = await apiFetch('/cgi-bin/logs?action=clear_boot', { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('Boot Trace cleared', 'success');
          if (S.currentLogType === 'boot') fetchLogs('boot', '');
        }
      } catch (e) {
        showToast('Failed to clear Boot Trace', 'error');
      }
    }

export function filterLogsRealtime(val) {
      if (S.logFilterDebounceTimer) clearTimeout(S.logFilterDebounceTimer);
      S.logFilterDebounceTimer = setTimeout(() => {
        fetchLogs(S.currentLogType, val.trim());
      }, 350);
    }

export function refreshLogViewer() {
      fetchLogs(S.currentLogType, S.currentLogFilter);
    }

export function toggleLogAutoRefresh(enabled) {
      if (S.logAutoRefreshTimer) {
        clearInterval(S.logAutoRefreshTimer);
        S.logAutoRefreshTimer = null;
      }
      if (enabled) {
        S.logAutoRefreshTimer = setInterval(() => {
          if (document.hidden || window._currentSettingPage !== 'acc-logs') return;
          fetchLogs(S.currentLogType, S.currentLogFilter);
        }, 3000);
      }
    }

export function stopLogAutoRefresh() {
      if (S.logAutoRefreshTimer) {
        clearInterval(S.logAutoRefreshTimer);
        S.logAutoRefreshTimer = null;
      }
      const chk = document.getElementById('logViewerAutoRefresh');
      if (chk) chk.checked = false;
    }

export function downloadCurrentLog() {
      if (!S.currentRawLogText) {
        showToast('Log buffer is currently empty.', 'info');
        return;
      }
      const blob = new Blob([S.currentRawLogText], { type: 'text/plain' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `maxnet-${S.currentLogType}-log-${Date.now()}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch (e) {} }, 1000);
    }

export function formatBytesCompact(bytes) {
      const b = Number(bytes || 0);
      if (!b || b <= 0) return '0 B';
      if (b >= 1073741824) return `${(b / 1073741824).toFixed(2)} GB`;
      if (b >= 1048576) return `${(b / 1048576).toFixed(1)} MB`;
      if (b >= 1024) return `${Math.round(b / 1024)} KB`;
      return `${b} B`;
    }

export function formatKbCompact(kb) {
      return formatBytesCompact(Number(kb || 0) * 1024);
    }

export function classifyPkgCategory(item) {
      const nm = String((item && (item.id || item.package || item.name)) || '').toLowerCase();
      const feed = String((item && (item.feed || item.section || item.category)) || '').toLowerCase();
      const hay = `${nm} ${feed}`;
      if (/wireguard|tailscale|openvpn|zerotier|v2ray|xray|shadowsocks|sing-box|trojan|ca-bundle|ca-cert|mbedtls|openssl|nftables|firewall|ssh|dropbear|vpn/.test(hay)) return 'vpn';
      if (/cloudflared|nginx|caddy|haproxy|squid|tinyproxy|privoxy|uhttpd|luci|proxy|tunnel|adguard|dnsmasq|unbound/.test(hay)) return 'proxy';
      if (/firmware|kmod-|ath11k|mt76|wifi|wireless|driver|bluetooth|usb-/.test(hay)) return 'firmware';
      if (/dufs|samba|smb|nfs|mount|fstools|ntfs|exfat|ext4|blkid|hdparm|smart|disk|lsblk|usb-storage|aria2|transmission/.test(hay)) return 'storage';
      if (/htop|nano|vim|curl|wget|iperf|tcpdump|nmap|adb|ttyd|tmux|screen|jq|python|git|busybox|attr|coreutils|utils\//.test(hay)) return 'tools';
      if (/libs\/|^lib[a-z0-9]|dbus|avahi|zlib|musl|glib/.test(hay)) return 'libs';
      if (/net\/|network|odhcp|wpad|hostapd|relay|vlan|iproute|ethtool|bridge|pppoe|ppp|wan|mwan/.test(hay)) return 'network';
      return 'system';
    }

export function getPkgCategoryIconHtml(item, small = false) {
      const key = classifyPkgCategory(item);
      const m = S.PKG_CAT_META[key] || S.PKG_CAT_META.system;
      return `<div class="pkg-color-ico ${m.cls}${small ? ' is-sm' : ''}" aria-hidden="true"><svg viewBox="0 0 24 24">${m.svg}</svg></div>`;
    }

export function renderRouterStorageAndResources(storage, system, summary, mgr) {
      if (storage && typeof storage === 'object' && Number(storage.total_kb || 0) > 0) S.cachedRouterStorage = storage;
      if (system && typeof system === 'object' && Number(system.mem_total_kb || 0) > 0) S.cachedRouterSystem = system;
      const st = S.cachedRouterStorage;
      const sys = S.cachedRouterSystem;

      if (st) {
        const freeEl = document.getElementById('pkgStorFreeText');
        const fillEl = document.getElementById('pkgStorBarFill');
        const metaEl = document.getElementById('pkgStorMetaLine');
        const installSubEl = document.getElementById('pkgInstallSummarySub');
        const usedPct = Number(st.used_pct || 0);
        const lowSpace = Number(st.avail_kb || 0) < 5120;
        if (freeEl) {
          freeEl.textContent = `${formatKbCompact(st.avail_kb)} FREE`;
          freeEl.className = lowSpace ? 'card-badge' : 'card-badge emerald';
          freeEl.style.color = lowSpace ? '#ef4444' : '';
        }
        if (fillEl) {
          fillEl.style.width = `${Math.max(2, Math.min(100, usedPct))}%`;
          fillEl.style.background = lowSpace ? '#ef4444' : (usedPct >= 80 ? '#f59e0b' : '#10b981');
        }
        if (metaEl) {
          const warnStr = lowSpace ? ' • Low space!' : '';
          metaEl.textContent = `Used ${formatKbCompact(st.used_kb)} / ${formatKbCompact(st.total_kb)} (${usedPct}%)${warnStr}`;
        }
        if (installSubEl) {
          installSubEl.textContent = `${formatKbCompact(st.avail_kb)} available for installing new packages`;
        }
      }
    }

export function lifecycleBadgeHtml(item) {
      if (!item) return '';
      if (item.builtin) {
        if (item.running) return `<span class="card-badge emerald">RUNNING</span>`;
        return `<span class="card-badge" style="opacity:0.7;">BUILT-IN</span>`;
      }
      if (item.native) return `<span class="card-badge">BUILT-IN</span>`;
      if (item.unsupported) return `<span class="card-badge" style="opacity:0.65;">SYSTEM LIB</span>`;
      const st = String(item.lifecycle_state || 'installed').toLowerCase();
      if (st === 'running') return `<span class="card-badge emerald">RUNNING</span>`;
      if (st === 'enabled') return `<span class="card-badge" style="color:#38bdf8; border-color:rgba(56,189,248,0.35); background:rgba(56,189,248,0.1);">AUTO-START</span>`;
      if (st === 'configured') return `<span class="card-badge" style="color:#f59e0b; border-color:rgba(245,158,11,0.35); background:rgba(245,158,11,0.1);">READY</span>`;
      return `<span class="card-badge">INSTALLED</span>`;
    }

export function updateDiscoveryBadges(disc) {
      if (!disc || typeof disc !== 'object') return;
      const mgr = String(disc.pkg_manager || S.cachedPkgManager || 'apk').toUpperCase();
      S.cachedPkgManager = (disc.pkg_manager || S.cachedPkgManager || 'apk');
      const sum = disc.summary || {};
      const vpns = Array.isArray(disc.vpns) ? disc.vpns : [];
      const svcs = Array.isArray(disc.services) ? disc.services : [];
      const builtins = Array.isArray(disc.builtin_services) ? disc.builtin_services : [];
      const vpnRunning = vpns.filter(v => v.running).length;
      const svcRunning = svcs.filter(s => s.running).length;
      const builtinRunning = builtins.filter(b => b.running).length;
      const totalRunning = Number(sum.running_count || 0) + builtinRunning;

      renderRouterStorageAndResources(disc.storage, disc.system, sum, mgr);

      const hubVpnRows = document.getElementById('hubInstalledVpnRows');
      if (hubVpnRows) {
        const dedicatedVpnSet = new Set(['tailscale', 'cloudflared', 'cloudflare', 'v2ray', 'v2ray-core', 'xray', 'xray-core']);
        const customVpns = vpns.filter(v => {
          const pkg = String(v.package || v.id || v.name || '').toLowerCase();
          return !dedicatedVpnSet.has(pkg);
        });
        hubVpnRows.innerHTML = customVpns.map(v => {
          const svcKey = escapeHtml(getSvcItemKey(v));
          const vStatus = v.running ? 'Running' : (v.enabled ? 'Auto-Start' : 'Installed');
          return `
            <div class="settings-nav-card" data-svc-key="${svcKey}" onclick="openSettingPage('acc-services'); const k=this.dataset.svcKey; setTimeout(() => openServiceDetail(k), 30);" data-search="vpn ${escapeHtml((v.name || v.package || '').toLowerCase())}">
              <div class="snc-left">
                <div class="snc-icon-box" style="color:${v.running ? '#10b981' : '#38bdf8'};">
                  <svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                </div>
                <div class="snc-info">
                  <span class="snc-title">${escapeHtml(v.name || v.package || v.id)}</span>
                  <span class="snc-desc">${escapeHtml(vStatus)}${v.version ? ` • v${escapeHtml(v.version)}` : ''}</span>
                </div>
              </div>
              <div class="snc-right">
                <svg class="snc-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
              </div>
            </div>
          `;
        }).join('');
      }
      const tabSetVpn = document.getElementById('tabSettings');
      if (tabSetVpn && tabSetVpn.style.display !== 'none' && typeof refreshVpnHubStates === 'function') {
        refreshVpnHubStates();
      }

      const svcHub = document.getElementById('svcHubBadge');
      if (svcHub) {
        svcHub.style.display = 'inline-flex';
        svcHub.className = totalRunning > 0 ? 'card-badge emerald' : 'card-badge';
        svcHub.textContent = `${totalRunning} RUNNING`;
      }

      const vpnCount = document.getElementById('vpnCountBadge');
      if (vpnCount) {
        vpnCount.className = vpnRunning > 0 ? 'card-badge emerald' : 'card-badge';
        vpnCount.textContent = vpnRunning > 0 ? `${vpnRunning} ACTIVE` : `${vpns.length} FOUND`;
      }

      const svcRunBadge = document.getElementById('servicesRunningBadge');
      if (svcRunBadge) {
        svcRunBadge.className = totalRunning > 0 ? 'card-badge emerald' : 'card-badge';
        svcRunBadge.textContent = `${totalRunning} RUNNING`;
      }

      const mgrPill = document.getElementById('pkgMgrTypePill');
      if (mgrPill) mgrPill.textContent = mgr;
      const sumEl = document.getElementById('pkgIntegrationSummary');
      if (sumEl) {
        sumEl.textContent = `${Number(sum.services_count || svcs.length)} Plugins • ${Number(sum.vpn_count || vpns.length)} VPNs • ${totalRunning} Running Now`;
      }
    }

export function renderIntegrationRows(container, items, emptyText, emptyActionPage = 'acc-packages') {
      if (!container) return;
      if (!Array.isArray(items) || items.length === 0) {
        container.innerHTML = `
          <div style="text-align:center; padding:22px 14px; color:var(--text-dim); font-size:12px;">
            <div style="margin-bottom:10px;">${escapeHtml(emptyText)}</div>
            <button type="button" class="mn-btn mn-btn-primary" data-page="${escapeHtml(emptyActionPage)}" onclick="openSettingPage(this.dataset.page)" style="height:30px; padding:0 14px; font-size:11.5px; border-radius:999px;">Install Plugins</button>
          </div>`;
        return;
      }

      const rawHost = window.location.hostname || 'localhost';
      const urlHost = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;
      container.innerHTML = items.map(item => {
        const caps = Array.isArray(item.capabilities) ? item.capabilities : [];
        const isBuiltin = Boolean(item.builtin);
        const hasSvc = Boolean(!isBuiltin && item.manageable && item.init_script && caps.includes('service_control'));
        const portList = Array.isArray(item.ports) ? item.ports : [];
        const webPort = Number(item.web_ui_port || 0);
        const webPath = item.web_ui_path || '/';
        const webProto = (webPort === 443 || webPort === 8443) ? 'https:' : 'http:';
        const webUrl = webPort > 0 ? `${webProto}//${urlHost}:${webPort}${webPath.startsWith('/') ? webPath : '/' + webPath}` : '';
        const rssKb = Number(item.rss_kb || 0);
        const cpuPct = Number(item.cpu_pct || 0);
        const sizeBytes = Number(item.size_bytes || 0);
        const metaParts = [];
        if (item.version) metaParts.push(`v${item.version}`);
        if (item.init_script) metaParts.push(`Service: ${item.init_script}`);
        if (Array.isArray(item.vpn_interfaces) && item.vpn_interfaces.length > 0) metaParts.push(`Interface: ${item.vpn_interfaces.join(', ')}`);
        if (portList.length > 0 && webPort === 0) metaParts.push(`Port: ${portList.slice(0, 3).join(', ')}`);
        const safeSvc = escapeHtml(item.init_script || '');
        const safePkg = escapeHtml(item.package || item.id || '');
        const settingsPage = item.settings_page ? escapeHtml(item.settings_page) : '';

        const statsParts = [];
        if (item.running) {
          statsParts.push(`CPU: ${cpuPct.toFixed(1)}%`);
          statsParts.push(`RAM: ${formatKbCompact(rssKb)}`);
        } else {
          statsParts.push('Stopped');
        }
        if (Number(item.pid || 0) > 0) statsParts.push(`PID ${item.pid}`);
        if (sizeBytes > 0) statsParts.push(`Size: ${formatBytesCompact(sizeBytes)}`);
        if (metaParts.length > 0) statsParts.push(metaParts[0]);

        return `
          <div class="setting-row-item mn-pkg-svc-row">
            <div class="mn-pkg-svc-head">
              ${getPkgCategoryIconHtml(item)}
              <div class="setting-label-col" style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <span class="setting-label-bold">${escapeHtml(item.name || item.package || item.id)}</span>
                  ${lifecycleBadgeHtml(item)}
                  ${item.uci_disabled && !item.running ? `<span class="card-badge" style="color:var(--mn-warn, #f59e0b); border-color:rgba(245,158,11,0.35);">DISABLED IN CONFIG</span>` : ''}
                </div>
                ${item.description ? `<span class="setting-label-sub" style="white-space:normal; word-break:normal; overflow-wrap:anywhere;">${escapeHtml(item.description)}</span>` : ''}
                <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:10.5px;">${escapeHtml(statsParts.join(' • '))}</span>
              </div>
            </div>
            <div class="setting-control-col" style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              ${hasSvc ? `
                <button type="button" class="mh-btn ${item.running ? 'btn-secondary' : 'mn-btn-primary'}" data-svc="${safeSvc}" data-op="${item.running ? 'stop' : 'start'}" onclick="controlDiscoveredService(this.dataset.svc, this.dataset.op, this)" style="padding:5px 11px; font-size:11px; border-radius:999px;">
                  ${item.running ? 'Stop' : 'Start'}
                </button>
                ${item.running ? `
                  <button type="button" class="mh-btn btn-secondary" data-svc="${safeSvc}" onclick="controlDiscoveredService(this.dataset.svc, 'restart', this)" style="padding:5px 10px; font-size:11px; border-radius:999px;">Restart</button>
                ` : ''}
                <button type="button" class="mh-btn btn-secondary" data-svc="${safeSvc}" data-op="${item.enabled ? 'disable' : 'enable'}" onclick="controlDiscoveredService(this.dataset.svc, this.dataset.op, this)" style="padding:5px 10px; font-size:11px; border-radius:999px;" title="Start automatically on router boot">
                  ${item.enabled ? 'Auto: ON' : 'Auto: OFF'}
                </button>
              ` : ''}
              ${isBuiltin && settingsPage ? `
                <button type="button" class="mh-btn btn-secondary" data-page="${settingsPage}" onclick="openSettingPage(this.dataset.page)" style="padding:5px 11px; font-size:11px; border-radius:999px;">Open</button>
              ` : ''}
              ${webUrl ? `
                <a href="${escapeHtml(webUrl)}" target="_blank" rel="noopener noreferrer" class="mh-btn btn-secondary" style="padding:5px 10px; font-size:11px; border-radius:999px; text-decoration:none;">Open :${webPort}</a>
              ` : ''}
              ${!isBuiltin ? `
                <button type="button" class="round-action-btn btn-danger-action" title="Uninstall ${safePkg}" data-pkg="${safePkg}" data-size="${sizeBytes}" onclick="uninstallPackage(this.dataset.pkg, Number(this.dataset.size || 0))" style="width:28px; height:28px; min-width:28px; color:#ef4444; border-color:rgba(239,68,68,0.35); background:rgba(239,68,68,0.1);">
                  <svg viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
              ` : ''}
            </div>
          </div>`;
      }).join('');
    }

export function getSvcItemKey(item) {
      return String((item && (item.id || item.init_script || item.package || item.name)) || '');
    }

export function getAllMergedServices(disc) {
      if (!disc || typeof disc !== 'object') return [];
      const seen = new Set();
      const merged = [];
      const pushItem = (it) => {
        if (!it) return;
        const k = getSvcItemKey(it);
        if (!k || seen.has(k)) return;
        seen.add(k);
        merged.push(it);
      };
      (disc.integrations || []).forEach(pushItem);
      (disc.builtin_services || []).forEach(pushItem);
      return merged;
    }

export function computeSvcMemPct(item) {
      if (!item) return 0;
      if (typeof item.mem_pct === 'number' && !Number.isNaN(item.mem_pct)) return Number(item.mem_pct);
      const totKb = S.cachedRouterSystem ? Number(S.cachedRouterSystem.mem_total_kb || 0) : 0;
      const rssKb = Number(item.rss_kb || 0);
      if (totKb > 0 && rssKb > 0) return (rssKb * 100) / totKb;
      return 0;
    }

export function sortServiceItems(items, mode) {
      const m = mode || 'name_asc';
      return items.slice().sort((a, b) => {
        const na = String(a.name || a.package || a.id || '');
        const nb = String(b.name || b.package || b.id || '');
        if (m === 'ram_desc') {
          return (computeSvcMemPct(b) - computeSvcMemPct(a)) || (Number(b.cpu_pct || 0) - Number(a.cpu_pct || 0)) || na.localeCompare(nb);
        }
        if (m === 'cpu_desc') {
          return (Number(b.cpu_pct || 0) - Number(a.cpu_pct || 0)) || (computeSvcMemPct(b) - computeSvcMemPct(a)) || na.localeCompare(nb);
        }
        if (m === 'latest_desc') {
          return (Number(b.start_ticks || 0) - Number(a.start_ticks || 0)) || ((b.running ? 1 : 0) - (a.running ? 1 : 0)) || na.localeCompare(nb);
        }
        if (m === 'running_first') {
          return ((b.running ? 1 : 0) - (a.running ? 1 : 0)) || na.localeCompare(nb);
        }
        return na.localeCompare(nb);
      });
    }

export function onSearchServices(query) {
      S.svcSearchQuery = String(query || '').toLowerCase().trim();
      const clr = document.getElementById('svcSearchClearBtn');
      if (clr) clr.style.display = S.svcSearchQuery ? 'inline-flex' : 'none';
      if (S.cachedDiscoveryData) renderDiscoveredViews(S.cachedDiscoveryData);
    }

export function clearServiceSearch() {
      const inp = document.getElementById('svcSearchInput');
      if (inp) {
        inp.value = '';
        onSearchServices('');
        inp.focus();
      }
    }

export function setServiceSortMode(mode) {
      S.currentSvcSortMode = mode || 'name_asc';
      const btn = document.getElementById('svcSortBtn');
      if (btn) btn.classList.toggle('active-filter', S.currentSvcSortMode !== 'name_asc');
      if (S.cachedDiscoveryData) renderDiscoveredViews(S.cachedDiscoveryData);
    }

export function openServiceSortModal() {
      const opts = [
        { k: 'name_asc', lbl: 'Name (A - Z) (Default)' },
        { k: 'ram_desc', lbl: 'RAM Usage (%)' },
        { k: 'cpu_desc', lbl: 'CPU Usage (%)' },
        { k: 'latest_desc', lbl: 'Latest Started' },
        { k: 'running_first', lbl: 'Running First' }
      ];
      const bodyHtml = `
        <div style="display:flex; flex-direction:column; gap:6px;">
          ${opts.map(o => `
            <button type="button" class="mn-sort-opt ${S.currentSvcSortMode === o.k ? 'active' : ''}" onclick="setServiceSortMode('${o.k}'); closeSettingModal();">
              <span>${escapeHtml(o.lbl)}</span>
              <span>${S.currentSvcSortMode === o.k ? '&#10003;' : ''}</span>
            </button>
          `).join('')}
        </div>
      `;
      showCustomBodyModal('Sort Services', 'Choose how services and plugins are ordered.', bodyHtml, 'svc_sort');
    }

export function setSvcCatFilter(cat) {
      window._svcCatFilter = cat || 'all';
      if (S.cachedDiscoveryData) renderDiscoveredViews(S.cachedDiscoveryData);
    }

export function renderCompactServicesList(container, items) {
      if (!container) return;
      const allItems = Array.isArray(items) ? items : [];
      const allMerged = getAllMergedServices(S.cachedDiscoveryData) || allItems;
      const runCnt = allMerged.filter(x => x && x.running).length;
      const stopCnt = Math.max(0, allMerged.length - runCnt);
      const bootCnt = allMerged.filter(x => x && x.enabled).length;

      const heroHtml = !S.svcSearchQuery ? `
        <div class="mn-grp-block">
          <div class="setting-section-header">Overview</div>
          <div class="svc-hero-card">
          <div class="svc-hero-top">
            <span class="pkg-color-ico is-violet is-sm" aria-hidden="true">
              <svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/></svg>
            </span>
            <div style="min-width:0;">
              <b>Router Services &amp; Daemons</b>
              <span class="svc-hero-sub">Tap a service to start, stop, restart or toggle auto-start</span>
            </div>
          </div>
          <div class="svc-kpi-row">
            <div class="svc-kpi-mini is-run" onclick="setSvcCatFilter('running')"><b>${runCnt}</b><span>Running</span></div>
            <div class="svc-kpi-mini is-stop" onclick="setSvcCatFilter('stopped')"><b>${stopCnt}</b><span>Stopped</span></div>
            <div class="svc-kpi-mini is-boot" onclick="setSvcCatFilter('all')"><b>${bootCnt}</b><span>Boot ON</span></div>
          </div>
        </div>
        </div>
      ` : `<div style="font-size:11.5px; color:var(--text-muted); padding:0 3px;">Showing <b>${allItems.length}</b> matching services for "${escapeHtml(S.svcSearchQuery)}"</div>`;

      if (allItems.length === 0) {
        container.innerHTML = `${heroHtml}<div class="mn-surface-group" style="text-align:center; padding:24px; color:var(--text-dim); font-size:12px;">No matching services or plugins found.</div>`;
        return;
      }

      const catCounts = {};
      allItems.forEach(it => {
        const k = classifyPkgCategory(it);
        catCounts[k] = (catCounts[k] || 0) + 1;
      });
      const activeF = window._svcCatFilter || 'all';
      const chips = [
        `<button type="button" class="pkg-cat-chip ${activeF === 'all' ? 'is-active' : ''}" onclick="setSvcCatFilter('all')">All <em>${allItems.length}</em></button>`,
        `<button type="button" class="pkg-cat-chip ${activeF === 'running' ? 'is-active' : ''}" onclick="setSvcCatFilter('running')"><span class="pkg-group-dot" style="background:#10b981;"></span>Running <em>${allItems.filter(x => x.running).length}</em></button>`,
        `<button type="button" class="pkg-cat-chip ${activeF === 'stopped' ? 'is-active' : ''}" onclick="setSvcCatFilter('stopped')"><span class="pkg-group-dot" style="background:#64748b;"></span>Stopped <em>${allItems.filter(x => !x.running).length}</em></button>`
      ];
      S.PKG_CAT_ORDER.forEach(k => {
        if (!catCounts[k]) return;
        const m = S.PKG_CAT_META[k];
        chips.push(`<button type="button" class="pkg-cat-chip ${activeF === k ? 'is-active' : ''}" onclick="setSvcCatFilter('${k}')"><span class="pkg-group-dot" style="background:${m.dot};"></span>${escapeHtml(m.label)} <em>${catCounts[k]}</em></button>`);
      });

      let filtered = allItems;
      if (activeF === 'running') filtered = allItems.filter(x => x.running);
      else if (activeF === 'stopped') filtered = allItems.filter(x => !x.running);
      else if (activeF !== 'all' && catCounts[activeF]) filtered = allItems.filter(x => classifyPkgCategory(x) === activeF);

      const groups = {};
      filtered.forEach(it => {
        const k = classifyPkgCategory(it);
        if (!groups[k]) groups[k] = [];
        groups[k].push(it);
      });
      // Inside each group, show running services first cleanly.
      Object.values(groups).forEach(arr => arr.sort((a, b) => (b.running ? 1 : 0) - (a.running ? 1 : 0)));

      const cpuSvg = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg>';
      const ramSvg = '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10v4M10 10v4M14 10v4M18 10v4"/></svg>';

      const order = S.PKG_CAT_ORDER.filter(k => groups[k] && groups[k].length);
      const sectionsHtml = order.length ? order.map(k => {
        const m = S.PKG_CAT_META[k];
        const rows = groups[k].map(item => {
          const key = escapeHtml(getSvcItemKey(item));
          const cpuPct = Number(item.cpu_pct || 0).toFixed(1);
          const memPct = computeSvcMemPct(item).toFixed(1);
          const pidVal = Number(item.pid || 0);
          const statePill = item.running
            ? '<span class="svc-state-pill is-run">Running</span>'
            : (item.enabled ? '<span class="svc-state-pill is-boot">Boot ON</span>' : '<span class="svc-state-pill is-stop">Stopped</span>');
          const metricsHtml = item.running
            ? `<span class="svc-metric-chip is-cpu" title="CPU Usage">${cpuSvg}<span>${cpuPct}%</span></span><span class="svc-metric-chip is-ram" title="RAM Usage">${ramSvg}<span>${memPct}%</span></span>${pidVal > 0 ? `<span class="svc-metric-chip"><span>PID ${pidVal}</span></span>` : ''}`
            : `<span class="svc-metric-chip"><span>${escapeHtml(item.init_script ? `/etc/init.d/${item.init_script}` : (item.package || 'Idle'))}</span></span>`;
          const hasBootCtrl = Boolean(!item.builtin && item.manageable && item.init_script && Array.isArray(item.capabilities) && item.capabilities.includes('service_control'));
          const bootToggleHtml = hasBootCtrl ? `
              <div class="svc-autoboot-wrap" onclick="event.stopPropagation()" title="Auto-Boot on router restart">
                <span class="svc-autoboot-lbl">Boot</span>
                <label class="toggle-switch">
                  <input type="checkbox" ${item.enabled ? 'checked' : ''} data-svc="${escapeHtml(item.init_script)}" onchange="controlDiscoveredService(this.dataset.svc, this.checked ? 'enable' : 'disable', this)">
                  <span class="toggle-slider"></span>
                </label>
              </div>
          ` : '';
          return `
            <div class="pkg-inst-row" data-svc-key="${key}" onclick="openServiceDetail(this.dataset.svcKey)">
              ${getPkgCategoryIconHtml(item, true)}
              <div class="setting-label-col" style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                  <span class="setting-label-bold" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.name || item.package || item.id)}</span>
                  ${statePill}
                </div>
                <div class="svc-inline-metrics">${metricsHtml}</div>
              </div>
              ${bootToggleHtml}
              <div class="setting-arrow-col" style="display:flex; align-items:center;">
                <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
              </div>
            </div>
          `;
        }).join('');
        return `
          <div class="mn-grp-block">
            <div class="pkg-group-head">
              <span class="pkg-group-title"><span class="pkg-group-dot" style="background:${m.dot};"></span>${escapeHtml(m.label)}</span>
              <span class="pkg-group-cnt">${groups[k].length}</span>
            </div>
            <div class="mn-surface-group">${rows}</div>
          </div>
        `;
      }).join('') : `<div class="mn-surface-group" style="text-align:center; padding:20px; color:var(--text-dim); font-size:12px;">No services match this filter.</div>`;

      const prevCatScroll = container.querySelector('.pkg-cat-bar')?.scrollLeft || 0;
      container.innerHTML = `${heroHtml}<div class="pkg-cat-bar">${chips.join('')}</div>${sectionsHtml}`;
      const newCatBar = container.querySelector('.pkg-cat-bar');
      if (newCatBar && prevCatScroll > 0) newCatBar.scrollLeft = prevCatScroll;
    }

export function expandSvcTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('svcTopSearchWrap');
      const inp = document.getElementById('svcSearchInput');
      if (!bar || !wrap) return;
      window._svcSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (!window.location.hash.includes('&search=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'svc-search', settingId: 'acc-services' }, '', '#setting=acc-services&search=1');
        } catch (e) {}
      }
      if (inp) setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
    }

export function collapseSvcTopSearch(silent = false, fromPopstate = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('svcTopSearchWrap');
      const inp = document.getElementById('svcSearchInput');
      window._svcSearchOpen = false;
      if (bar && !window._trafficSearchOpen && !window._notifSearchOpen && !window._topoSearchOpen && !window._dhcpSearchOpen && !window._pkgSearchOpen) {
        bar.classList.remove('tr-search-expanded');
      }
      if (wrap) wrap.style.display = 'none';
      if (!fromPopstate && window.location.hash.includes('&search=1') && window._currentSettingPage === 'acc-services') {
        try {
          if (history.state && history.state.page === 'svc-search') history.back();
          else history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-services' }, '', '#setting=acc-services');
        } catch (e) {}
      }
      const dot = document.getElementById('svcSearchCollapsedDot');
      if (inp && !silent && inp.value) {
        inp.value = '';
        onSearchServices('');
      }
      if (dot) dot.style.display = (inp && inp.value.trim()) ? 'inline-block' : 'none';
    }

export function expandPkgTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const isInst = window._pkgSubView === 'installed';
      const wrap = document.getElementById(isInst ? 'pkgInstalledTopSearchWrap' : 'pkgInstallTopSearchWrap');
      const other = document.getElementById(isInst ? 'pkgInstallTopSearchWrap' : 'pkgInstalledTopSearchWrap');
      const inp = document.getElementById(isInst ? 'pkgInstalledSearchInput' : 'pkgSearchInput');
      if (!bar || !wrap) return;
      if (other) other.style.display = 'none';
      window._pkgSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (!window.location.hash.includes('&search=1')) {
        try {
          const base = '#setting=acc-packages' + (isInst ? '&view=installed' : '&view=install');
          history.pushState({ tab: 'settings', page: 'pkg-search', settingId: 'acc-packages' }, '', base + '&search=1');
        } catch (e) {}
      }
      if (inp) setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
    }

export function collapsePkgTopSearch(silent = false, fromPopstate = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const w1 = document.getElementById('pkgInstalledTopSearchWrap');
      const w2 = document.getElementById('pkgInstallTopSearchWrap');
      window._pkgSearchOpen = false;
      if (bar && !window._trafficSearchOpen && !window._notifSearchOpen && !window._topoSearchOpen && !window._dhcpSearchOpen && !window._svcSearchOpen) {
        bar.classList.remove('tr-search-expanded');
      }
      if (w1) w1.style.display = 'none';
      if (w2) w2.style.display = 'none';
      if (!fromPopstate && window.location.hash.includes('&search=1') && window._currentSettingPage === 'acc-packages') {
        try {
          const pv = window._pkgSubView === 'install' ? '&view=install' : (window._pkgSubView === 'installed' ? '&view=installed' : '');
          if (history.state && history.state.page === 'pkg-search') history.back();
          else history.replaceState({ tab: 'settings', page: 'acc-packages', settingId: 'acc-packages' }, '', '#setting=acc-packages' + pv);
        } catch (e) {}
      }
      if (!silent) {
        const i1 = document.getElementById('pkgInstalledSearchInput');
        const i2 = document.getElementById('pkgSearchInput');
        if (window._pkgSubView === 'installed' && i1 && i1.value) { i1.value = ''; onSearchInstalledPackages(''); }
        else if (window._pkgSubView === 'install' && i2 && i2.value) { i2.value = ''; handlePackageSearchInput(''); }
      }
      const dot = document.getElementById('pkgSearchCollapsedDot');
      const activeInp = document.getElementById(window._pkgSubView === 'installed' ? 'pkgInstalledSearchInput' : 'pkgSearchInput');
      if (dot) dot.style.display = (activeInp && activeInp.value.trim()) ? 'inline-block' : 'none';
    }

export function openServiceDetail(svcKey, pushHistory = true) {
      if (!svcKey) return;
      if (typeof collapseSvcTopSearch === 'function') collapseSvcTopSearch(true);
      window._currentServiceDetail = svcKey;
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-services');
      const listView = document.getElementById('svcListView');
      const detailView = document.getElementById('svcDetailView');
      if (listView) listView.style.display = 'none';
      if (detailView) detailView.style.display = 'flex';

      const items = getAllMergedServices(S.cachedDiscoveryData);
      const item = items.find(x => getSvcItemKey(x) === svcKey);
      if (item) {
        const navTitle = document.getElementById('settingsDetailNavTitle');
        if (navTitle) navTitle.textContent = item.name || item.package || item.id;
        renderServiceDetail(item);
      } else if (detailView) {
        detailView.innerHTML = `<div style="padding:24px; text-align:center; color:var(--text-dim); font-size:12px;">Loading service details...</div>`;
      }

      const resetScroll = () => {
        const tabSet = document.getElementById('tabSettings');
        const pageView = document.getElementById('settingsDetailPageView');
        if (tabSet) tabSet.scrollTop = 0;
        if (pageView) pageView.scrollTop = 0;
        window.scrollTo(0, 0);
      };
      resetScroll();
      requestAnimationFrame(resetScroll);

      if (pushHistory) {
        try {
          history.pushState({ tab: 'settings', page: 'svc-detail', svcKey }, '', '#setting=acc-services&svc=' + encodeURIComponent(svcKey));
        } catch (e) {}
      }
    }

export function closeServiceDetail(triggerHistoryBack = true) {
      if (!window._currentServiceDetail) return;
      window._currentServiceDetail = null;
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions(window._currentSettingPage);
      const listView = document.getElementById('svcListView');
      const detailView = document.getElementById('svcDetailView');
      if (detailView) detailView.style.display = 'none';
      if (listView) listView.style.display = 'flex';

      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = 'Service Manager';

      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();

      if (triggerHistoryBack && window.location.hash.includes('&svc=')) {
        _safePopHistory(['svc-detail'], '#setting=acc-services', { tab: 'settings', page: 'setting-detail', settingId: 'acc-services' });
      }
    }

export function renderServiceDetail(item) {
      const detailView = document.getElementById('svcDetailView');
      if (!detailView || !item) return;

      const caps = Array.isArray(item.capabilities) ? item.capabilities : [];
      const isBuiltin = Boolean(item.builtin);
      const hasSvc = Boolean(!isBuiltin && item.manageable && item.init_script && caps.includes('service_control'));
      const safeSvc = escapeHtml(item.init_script || '');
      const safePkg = escapeHtml(item.package || item.id || '');
      const sizeBytes = Number(item.size_bytes || 0);
      const cpuPct = Number(item.cpu_pct || 0).toFixed(1);
      const memPct = computeSvcMemPct(item).toFixed(1);
      const pidVal = Number(item.pid || 0);
      const settingsPage = item.settings_page ? escapeHtml(item.settings_page) : '';
      const rawHost = window.location.hostname || 'localhost';
      const urlHost = rawHost.includes(':') && !rawHost.startsWith('[') ? `[${rawHost}]` : rawHost;
      const webPort = Number(item.web_ui_port || 0);
      const webPath = item.web_ui_path || '/';
      const webProto = (webPort === 443 || webPort === 8443) ? 'https:' : 'http:';
      const webUrl = webPort > 0 ? `${webProto}//${urlHost}:${webPort}${webPath.startsWith('/') ? webPath : '/' + webPath}` : '';

      const portList = Array.isArray(item.ports) ? item.ports : [];
      const cfgs = Array.isArray(item.config_files) ? item.config_files : [];
      const bins = Array.isArray(item.proc_bins) ? item.proc_bins : [];
      const vpnIfs = Array.isArray(item.vpn_interfaces) ? item.vpn_interfaces : [];

      const roundBtns = [];
      if (hasSvc) {
        roundBtns.push(`
          <div class="svc-round-action-item">
            <button type="button" class="round-action-btn" data-svc="${safeSvc}" data-op="${item.running ? 'stop' : 'start'}" onclick="controlDiscoveredService(this.dataset.svc, this.dataset.op, this)" title="${item.running ? 'Stop Service' : 'Start Service'}" style="color:${item.running ? '#f59e0b' : '#10b981'}; border-color:${item.running ? 'rgba(245,158,11,0.35)' : 'rgba(16,185,129,0.35)'};">
              ${item.running
                ? '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>'
                : '<svg viewBox="0 0 24 24"><polygon points="6 4 20 12 6 20 6 4"/></svg>'}
            </button>
            <span class="svc-round-label">${item.running ? 'Stop' : 'Start'}</span>
          </div>
        `);
        if (item.running) {
          roundBtns.push(`
            <div class="svc-round-action-item">
              <button type="button" class="round-action-btn" data-svc="${safeSvc}" onclick="controlDiscoveredService(this.dataset.svc, 'restart', this)" title="Restart Service" style="color:#38bdf8; border-color:rgba(56,189,248,0.35);">
                <svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
              </button>
              <span class="svc-round-label">Restart</span>
            </div>
          `);
        }
        roundBtns.push(`
          <div class="svc-round-action-item">
            <button type="button" class="round-action-btn" data-svc="${safeSvc}" data-op="${item.enabled ? 'disable' : 'enable'}" onclick="controlDiscoveredService(this.dataset.svc, this.dataset.op, this)" title="Toggle Auto-Start" style="color:${item.enabled ? '#10b981' : 'var(--text-dim)'}; border-color:${item.enabled ? 'rgba(16,185,129,0.35)' : 'var(--border-main)'};">
              <svg viewBox="0 0 24 24"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>
            </button>
            <span class="svc-round-label">${item.enabled ? 'Boot ON' : 'Boot OFF'}</span>
          </div>
        `);
      }
      if (!isBuiltin) {
        roundBtns.push(`
          <div class="svc-round-action-item">
            <button type="button" class="round-action-btn btn-danger-action" data-pkg="${safePkg}" data-size="${sizeBytes}" onclick="uninstallPackage(this.dataset.pkg, Number(this.dataset.size || 0)).then((ok) => { if (ok) closeServiceDetail(false); })" title="Uninstall Package" style="color:#ef4444; border-color:rgba(239,68,68,0.35); background:rgba(239,68,68,0.08);">
              <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
            <span class="svc-round-label">Remove</span>
          </div>
        `);
      }

      detailView.innerHTML = `
        <div class="mn-surface-group" style="margin-bottom:12px;">
          <div class="setting-row-item">
            <div style="display:flex; align-items:center; gap:12px; flex:1; min-width:0;">
              ${getPkgCategoryIconHtml(item)}
              <div class="setting-label-col" style="min-width:0; flex:1;">
                <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                  <span class="setting-label-bold" style="font-size:15px;">${escapeHtml(item.name || item.package || item.id)}</span>
                  <span class="svc-state-pill ${item.running ? 'is-run' : 'is-stop'}">${item.running ? 'Running' : 'Stopped'}</span>
                  ${lifecycleBadgeHtml(item)}
                </div>
                <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:11.5px; margin-top:2px;">CPU ${cpuPct}% &bull; RAM ${memPct}%${pidVal > 0 ? ` &bull; PID ${pidVal}` : ''}</span>
              </div>
            </div>
          </div>
          ${item.description ? `<div class="setting-row-item"><span class="setting-label-sub" style="margin:0;">${escapeHtml(item.description)}</span></div>` : ''}
        </div>

        <div class="setting-section-header">Actions</div>
        <div class="mn-surface-group" style="margin-bottom:12px;">
          ${roundBtns.length > 0 ? `
            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:8px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">Service Controls</span>
                <span class="setting-label-sub">Start, stop, restart, or manage startup behavior</span>
              </div>
              <div class="svc-actions-row">${roundBtns.join('')}</div>
            </div>
          ` : ''}
          ${settingsPage ? `
            <div class="setting-row-item setting-clickable-row" data-page="${settingsPage}" onclick="openSettingPage(this.dataset.page)">
              <div class="setting-label-col">
                <span class="setting-label-bold">Service Settings</span>
                <span class="setting-label-sub">Configure ${escapeHtml(item.name || item.package || item.id)} options</span>
              </div>
              <div class="setting-control-col">
                <button type="button" class="round-action-btn" data-page="${settingsPage}" onclick="event.stopPropagation(); openSettingPage(this.dataset.page)" title="Open Service Settings" aria-label="Open Service Settings">
                  <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
              </div>
            </div>
          ` : ''}
          ${webUrl && safeHttpUrl(webUrl) ? `
            <div class="setting-row-item setting-clickable-row" data-url="${escapeHtml(safeHttpUrl(webUrl))}" onclick="const u=safeHttpUrl(this.dataset.url); if(u) window.open(u, '_blank', 'noopener,noreferrer')">
              <div class="setting-label-col">
                <span class="setting-label-bold">Web Interface</span>
                <span class="setting-label-sub">Open local dashboard on port ${webPort}</span>
              </div>
              <div class="setting-control-col">
                <a href="${escapeHtml(safeHttpUrl(webUrl))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" class="round-action-btn" title="Open :${webPort}" aria-label="Open :${webPort}" style="text-decoration:none;">
                  <svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                </a>
              </div>
            </div>
          ` : ''}
          ${roundBtns.length === 0 && !settingsPage && !webUrl ? `
            <div class="setting-row-item">
              <div class="setting-label-col">
                <span class="setting-label-bold">Core Service</span>
                <span class="setting-label-sub">Managed automatically by the router system</span>
              </div>
            </div>
          ` : ''}
        </div>

        <div class="setting-section-header">Service Info</div>
        <div class="mn-surface-group">
          <div class="setting-row-item">
            <div class="setting-label-col"><span class="setting-label-bold">Status</span><span class="setting-label-sub">${item.running ? 'Running' : 'Stopped'}${pidVal > 0 ? ` (PID ${pidVal})` : ''}</span></div>
            <div class="setting-control-col" style="font-family:var(--font-mono); font-size:12px; color:var(--text-muted);">CPU ${cpuPct}% &bull; RAM ${memPct}%</div>
          </div>
          ${item.package ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Package</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(item.package)}${item.version ? ` v${escapeHtml(item.version)}` : ''}</span></div></div>` : ''}
          ${item.init_script ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Init Service</span><span class="setting-label-sub" style="font-family:var(--font-mono);">/etc/init.d/${escapeHtml(item.init_script)}</span></div></div>` : ''}
          ${portList.length > 0 ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Listening Ports</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(portList.join(', '))}</span></div></div>` : ''}
          ${vpnIfs.length > 0 ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Interfaces</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(vpnIfs.join(', '))}</span></div></div>` : ''}
          ${bins.length > 0 ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Executables</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(bins.join(', '))}</span></div></div>` : ''}
          ${cfgs.length > 0 ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Config Files</span><span class="setting-label-sub" style="font-family:var(--font-mono); word-break:break-all;">${escapeHtml(cfgs.join(', '))}</span></div></div>` : ''}
          ${sizeBytes > 0 ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Installed Size</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(formatBytesCompact(sizeBytes))}</span></div></div>` : ''}
        </div>
      `;
    }

export function renderDiscoveredViews(disc) {
      if (!disc || typeof disc !== 'object') return;
      updateDiscoveryBadges(disc);

      const vpnContainer = document.getElementById('vpnDiscoveredContainer');
      if (vpnContainer) {
        renderIntegrationRows(
          vpnContainer,
          disc.vpns || [],
          'No third-party VPN packages installed (e.g. WireGuard, OpenVPN, ZeroTier, Cloudflared).'
        );
      }

      const merged = getAllMergedServices(disc);
      if (window._currentServiceDetail) {
        const curItem = merged.find(x => getSvcItemKey(x) === window._currentServiceDetail);
        if (curItem) renderServiceDetail(curItem);
      }

      const svcContainer = document.getElementById('servicesDiscoveredContainer');
      if (svcContainer) {
        let items = merged;
        if (S.svcSearchQuery) {
          items = items.filter(it => {
            const hay = [it.name, it.package, it.id, it.init_script, it.description, it.category].filter(Boolean).join(' ').toLowerCase();
            return hay.includes(S.svcSearchQuery);
          });
        }
        items = sortServiceItems(items, S.currentSvcSortMode);
        renderCompactServicesList(svcContainer, items);
      }
    }

export function switchDiscoveredFilter(filterName) {
      S.currentDiscoveredFilter = filterName || 'all';
      const btnMap = {
        all: 'svcFilterAll',
        running: 'svcFilterRunning',
        services: 'svcFilterServices',
        vpn: 'svcFilterVpn',
        builtin: 'svcFilterBuiltin',
        tools: 'svcFilterTools'
      };
      Object.entries(btnMap).forEach(([k, id]) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', k === S.currentDiscoveredFilter);
      });
      if (S.cachedDiscoveryData) renderDiscoveredViews(S.cachedDiscoveryData);
    }

export function applyLiveStatsToDiscovery(live) {
      if (!live || typeof live !== 'object') return;
      renderRouterStorageAndResources(live.storage, live.system, null, S.cachedPkgManager);
      if (!S.cachedDiscoveryData) return;
      const ubus = live.ubus || {};
      const bstats = live.bin_stats || {};
      const pstats = live.pid_stats || {};
      const lports = live.listen_ports || {};
      const updateItem = (item) => {
        if (!item) return;
        const init = item.init_script || '';
        const bins = Array.isArray(item.proc_bins) ? item.proc_bins : (init ? [init, item.package] : [item.package]);
        const ub = init ? (ubus[init] || null) : null;
        let ubPid = 0;
        let ubRun = false;
        if (ub && ub.instances) {
          for (const inst of Object.values(ub.instances)) {
            if (inst && inst.running) {
              ubRun = true;
              if (!ubPid && inst.pid) ubPid = Number(inst.pid);
            }
          }
        }
        let bstat = null;
        for (const bk of bins) {
          if (bk && bstats[bk]) { bstat = bstats[bk]; break; }
        }
        const pid = ubPid > 0 ? ubPid : (bstat ? Number(bstat.pid || 0) : 0);
        const pstat = pid > 0 ? (pstats[String(pid)] || null) : null;
        const pRss = pstat ? Number(pstat.tree_rss_kb || pstat.rss_kb || 0) : 0;
        const bRss = bstat ? Number(bstat.rss_kb || 0) : 0;
        const pCpu = pstat ? Number(pstat.tree_cpu_pct || pstat.cpu_pct || 0) : 0;
        const bCpu = bstat ? Number(bstat.cpu_pct || 0) : 0;
        item.pid = pid;
        item.running = Boolean(ubRun || bstat || (Array.isArray(item.vpn_interfaces) && item.vpn_interfaces.length > 0));
        item.rss_kb = Math.max(pRss, bRss);
        item.cpu_pct = Math.max(pCpu, bCpu);
        const pMem = pstat ? Number(pstat.tree_mem_pct || pstat.mem_pct || 0) : 0;
        const bMem = bstat ? Number(bstat.mem_pct || 0) : 0;
        item.mem_pct = Math.max(pMem, bMem);
        const pStart = pstat ? Number(pstat.start_ticks || 0) : 0;
        const bStart = bstat ? Number(bstat.start_ticks || 0) : 0;
        item.start_ticks = Math.max(pStart, bStart);
        if (item.builtin && pid > 0 && Array.isArray(lports[String(pid)])) {
          item.ports = lports[String(pid)];
        }
        if (!item.native && !item.unsupported) {
          item.lifecycle_state = item.running ? 'running' : (item.enabled ? 'enabled' : (item.configured ? 'configured' : 'installed'));
        }
      };
      (S.cachedDiscoveryData.integrations || []).forEach(updateItem);
      (S.cachedDiscoveryData.services || []).forEach(updateItem);
      (S.cachedDiscoveryData.vpns || []).forEach(updateItem);
      (S.cachedDiscoveryData.tools || []).forEach(updateItem);
      (S.cachedDiscoveryData.builtin_services || []).forEach(updateItem);
      S.cachedDiscoveryData.storage = live.storage || S.cachedDiscoveryData.storage;
      S.cachedDiscoveryData.system = live.system || S.cachedDiscoveryData.system;
      if (window._currentSettingPage === 'acc-services' || window._currentSettingPage === 'acc-vpn') {
        renderDiscoveredViews(S.cachedDiscoveryData);
      } else {
        updateDiscoveryBadges(S.cachedDiscoveryData);
      }
    }

export async function pollServicesLiveStats() {
      if (!S._svcLiveAutoRefresh || document.hidden || S._pkgMutationInflight) return;
      if (window._currentSettingPage !== 'acc-services' && window._currentSettingPage !== 'acc-packages') {
        stopServicesLivePoll();
        return;
      }
      try {
        const res = await apiFetch('/cgi-bin/services?action=live_stats');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.status === 'ok') {
          applyLiveStatsToDiscovery(data);
        }
      } catch (e) {}
    }

export function startServicesLivePoll() {
      if (S._svcLivePollTimer) {
        clearInterval(S._svcLivePollTimer);
        S._svcLivePollTimer = null;
      }
      if (!S._svcLiveAutoRefresh) return;
      pollServicesLiveStats();
      S._svcLivePollTimer = setInterval(pollServicesLiveStats, 3000);
    }

export function stopServicesLivePoll() {
      if (S._svcLivePollTimer) {
        clearInterval(S._svcLivePollTimer);
        S._svcLivePollTimer = null;
      }
    }

export function toggleServicesLivePoll() {
      S._svcLiveAutoRefresh = !S._svcLiveAutoRefresh;
      const dot = document.getElementById('svcLiveDot');
      const lbl = document.getElementById('svcLivePollLabel');
      if (dot) dot.classList.toggle('paused', !S._svcLiveAutoRefresh);
      if (lbl) lbl.textContent = S._svcLiveAutoRefresh ? 'LIVE · 3s' : 'PAUSED';
      if (S._svcLiveAutoRefresh) startServicesLivePoll();
      else stopServicesLivePoll();
    }

export async function fetchDiscoveredIntegrations(force = false) {
      if (!force && S._discoveryInflight) return S._discoveryInflight;
      if (!force && S.cachedDiscoveryData) renderDiscoveredViews(S.cachedDiscoveryData);
      const reqId = ++S._discoveryReqId;
      const p = (async () => {
        try {
          const res = await apiFetch('/cgi-bin/packages?action=discover');
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (!data || data.status !== 'ok') throw new Error((data && data.message) || 'Invalid discovery response');
          if (reqId === S._discoveryReqId) {
            S.cachedDiscoveryData = data;
            renderDiscoveredViews(data);
          }
          return data;
        } catch (e) {
          const errHtml = `<div style="color:#ef4444; padding:16px; text-align:center; font-size:12px;">Discovery failed: ${escapeHtml(e.message)}</div>`;
          const vpnContainer = document.getElementById('vpnDiscoveredContainer');
          const svcContainer = document.getElementById('servicesDiscoveredContainer');
          if (reqId === S._discoveryReqId && !S.cachedDiscoveryData) {
            if (vpnContainer) vpnContainer.innerHTML = errHtml;
            if (svcContainer) svcContainer.innerHTML = errHtml;
          }
          return null;
        } finally {
          if (reqId === S._discoveryReqId) S._discoveryInflight = null;
        }
      })();
      S._discoveryInflight = p;
      return p;
    }

function _pkgErrMsg(data, fallback) {
  const base = (data && data.message) ? String(data.message).trim() : fallback;
  const rawOut = (data && data.output) ? String(data.output).trim() : '';
  if (!rawOut) return base;
  const lines = rawOut.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const hint = lines.slice().reverse().find(l => /(error|fail|untrusted|locked|space|cannot|unable|timeout|denied|refused|conflict|missing|not found|corrupt)/i.test(l)) || lines[lines.length - 1] || '';
  if (!hint || base.includes(hint)) return base;
  return `${base} (${hint.slice(0, 110)})`;
}

export async function upgradePackage(pkgName = '') {
      if (S._pkgMutationInflight) {
        showToast('Another package operation is already in progress.', 'warning');
        return;
      }
      const targetLabel = pkgName ? `"${pkgName}"` : 'all installed upgradable packages';
      if (!(await customConfirm(`Upgrade ${targetLabel}?`, 'Upgrade Packages', 'Upgrade'))) return;
      S._pkgMutationInflight = true;
      const btn = document.getElementById('btnUpgradePkgs');
      if (btn) { btn.disabled = true; btn.textContent = 'Upgrading...'; }
      try {
        const res = await apiFetch('/cgi-bin/packages?action=upgrade', {
          method: 'POST',
          timeoutMs: 240000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'upgrade', pkg: pkgName || '' })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const ok = data && data.status === 'ok';
        showToast(ok ? ((data && data.message) || 'Upgrade completed.') : _pkgErrMsg(data, 'Upgrade failed.'), ok ? 'success' : 'error');
        await fetchDiscoveredIntegrations(true);
        await fetchPackages(document.getElementById('pkgSearchInput')?.value || '');
      } catch (e) {
        showToast('Upgrade error: ' + e.message, 'error');
      } finally {
        S._pkgMutationInflight = false;
        if (btn) { btn.disabled = false; btn.textContent = 'Upgrade'; }
      }
    }

export async function controlDiscoveredService(svc, op, btnEl) {
      if (!svc || !op) return;
      const origText = btnEl ? btnEl.textContent : '';
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = '...';
      }
      try {
        const res = await apiFetch('/cgi-bin/services', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: op, service: svc })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const ok = data && data.status === 'ok';
        showToast((data && data.message) || (ok ? `Service ${svc} ${op} succeeded` : `Service action failed`), ok ? 'success' : 'error');
        await fetchDiscoveredIntegrations(true);
        if (S.currentPkgTab === 'installed' && window._currentSettingPage === 'acc-packages') {
          await fetchPackages();
        }
      } catch (e) {
        showToast('Service action failed: ' + e.message, 'error');
      } finally {
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.textContent = origText;
        }
      }
    }

export function syncPkgHomeCounts() {
      const sub = document.getElementById('pkgInstalledSummarySub');
      if (sub) {
        sub.textContent = S.cachedInstalledPkgs.length > 0
          ? `${S.cachedInstalledPkgs.length} installed packages — inspect details or remove`
          : 'Browse installed packages and inspect details';
      }
      const badge = document.getElementById('pkgManagerBadge');
      if (badge) badge.textContent = `${S.cachedInstalledPkgs.length} INSTALLED`;
    }

export async function fetchPackages(query = '', forceMode = '') {
      const instCont = document.getElementById('pkgInstalledListContainer');
      const availCont = document.getElementById('pkgListContainer');
      const reqId = ++S._pkgListReqId;

      const wantAvailable = forceMode === 'available' || (forceMode !== 'installed' && window._pkgSubView === 'install');
      if (wantAvailable) {
        const q = String(query || document.getElementById('pkgSearchInput')?.value || '').trim() || '*';
        if (availCont && S.cachedSearchPkgs.length === 0) {
          availCont.innerHTML = `<div class="mn-surface-group">${getMaxnetLoaderHtml('Loading...')}</div>`;
        }
        try {
          const res = await apiFetch(`/cgi-bin/packages?action=search&query=${encodeURIComponent(q)}`, { timeoutMs: 120000 });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          if (!data || data.status !== 'ok') throw new Error((data && data.message) || 'Package search failed');
          if (reqId !== S._pkgListReqId) return;
          if (data.pkg_manager) S.cachedPkgManager = data.pkg_manager;
          if (data.storage) renderRouterStorageAndResources(data.storage, null, null, S.cachedPkgManager);
          S.cachedSearchPkgs = data.packages || [];
          renderAvailablePackagesList(S.cachedSearchPkgs);
        } catch (e) {
          if (availCont) availCont.innerHTML = `<div class="mn-surface-group">${getMaxnetLoadErrorHtml('Something went wrong', "fetchPackages('', 'available')")}</div>`;
        }
        return;
      }

      if (instCont && S.cachedInstalledPkgs.length === 0) {
        instCont.innerHTML = `<div class="mn-surface-group">${getMaxnetLoaderHtml('Loading...')}</div>`;
      }
      try {
        const res = await apiFetch('/cgi-bin/packages?action=list');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data || data.status !== 'ok') throw new Error((data && data.message) || 'Failed to list packages');
        if (reqId !== S._pkgListReqId) return;
        S.cachedInstalledPkgs = data.packages || [];
        if (data.pkg_manager) S.cachedPkgManager = data.pkg_manager;
        renderRouterStorageAndResources(data.storage, data.system, data.summary, S.cachedPkgManager);
        syncPkgHomeCounts();
        renderInstalledPackagesList(S.cachedInstalledPkgs, S._pkgInstalledSearchQuery);
      } catch (e) {
        if (instCont) instCont.innerHTML = `<div class="mn-surface-group">${getMaxnetLoadErrorHtml('Something went wrong', "fetchPackages('', 'installed')")}</div>`;
      }
    }

export function switchPkgCategoryFilter(cat) {
      S.currentPkgCatFilter = cat || 'all';
      const catIds = { all: 'pkgCatAll', apps: 'pkgCatApps', tools: 'pkgCatTools', libs: 'pkgCatLibs' };
      Object.entries(catIds).forEach(([k, id]) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('active', k === S.currentPkgCatFilter);
      });
      if (S.currentPkgTab === 'installed') {
        renderPackagesList(S.cachedInstalledPkgs, document.getElementById('pkgSearchInput')?.value || '');
      }
    }

export function quickSearchPackage(term) {
      const searchInput = document.getElementById('pkgSearchInput');
      if (S.currentPkgTab !== 'available') {
        switchPackageTab('available');
      }
      if (searchInput) {
        searchInput.value = term || '';
        fetchPackages(term || '');
      }
    }

export function setPkgStoreCat(cat) {
      window._pkgStoreCat = cat || 'all';
      renderAvailablePackagesList(S.cachedSearchPkgs);
    }

export function setPkgInstCat(cat) {
      window._pkgInstCat = cat || 'all';
      renderInstalledPackagesList(S.cachedInstalledPkgs, S._pkgInstalledSearchQuery);
    }

export function renderPkgCatChips(counts, activeCat, handlerName) {
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      const chips = [`<button type="button" class="pkg-cat-chip ${activeCat === 'all' ? 'is-active' : ''}" onclick="${handlerName}('all')">All <em>${total}</em></button>`];
      S.PKG_CAT_ORDER.forEach(k => {
        if (!counts[k]) return;
        const m = S.PKG_CAT_META[k];
        chips.push(`<button type="button" class="pkg-cat-chip ${activeCat === k ? 'is-active' : ''}" onclick="${handlerName}('${k}')"><span class="pkg-group-dot" style="background:${m.dot};"></span>${escapeHtml(m.label)} <em>${counts[k]}</em></button>`);
      });
      return `<div class="pkg-cat-bar">${chips.join('')}</div>`;
    }

export function groupPkgsByCategory(list) {
      const groups = {};
      const counts = {};
      (Array.isArray(list) ? list : []).slice(0, 250).forEach(p => {
        const k = classifyPkgCategory(p);
        if (!groups[k]) { groups[k] = []; counts[k] = 0; }
        groups[k].push(p);
        counts[k]++;
      });
      return { groups, counts };
    }

export function renderPkgListRows(container, list, fromView) {
      if (!container) return;
      if (fromView === 'install') {
        renderAvailablePackagesList(list);
        return;
      }
      renderInstalledPackagesList(list, S._pkgInstalledSearchQuery);
    }

export function renderInstalledPackagesList(packages = S.cachedInstalledPkgs, query = S._pkgInstalledSearchQuery) {
      const container = document.getElementById('pkgInstalledListContainer');
      if (!container) return;
      const q = String(query || '').toLowerCase().trim();
      let list = Array.isArray(packages) ? packages : [];
      if (q) {
        list = list.filter(p =>
          (p.name && p.name.toLowerCase().includes(q)) ||
          (p.version && p.version.toLowerCase().includes(q)) ||
          (p.description && p.description.toLowerCase().includes(q))
        );
      }
      if (list.length === 0) {
        container.innerHTML = `<div class="mn-surface-group" style="text-align:center; padding:24px; color:var(--text-dim); font-size:12px;">No installed packages found.</div>`;
        return;
      }
      const { groups, counts } = groupPkgsByCategory(list);
      let activeCat = window._pkgInstCat || 'all';
      if (activeCat !== 'all' && !counts[activeCat]) activeCat = 'all';
      const order = activeCat === 'all' ? S.PKG_CAT_ORDER.filter(k => groups[k]) : [activeCat];
      const sectionsHtml = order.map(k => {
        const m = S.PKG_CAT_META[k];
        const items = groups[k] || [];
        return `
          <div class="mn-grp-block">
            <div class="pkg-group-head">
              <span class="pkg-group-title"><span class="pkg-group-dot" style="background:${m.dot};"></span>${escapeHtml(m.label)}</span>
              <span class="pkg-group-cnt">${items.length}</span>
            </div>
            <div class="mn-surface-group">
              ${items.map(p => {
                const sz = Number(p.size_bytes || 0);
                const sub = [sz > 0 ? formatBytesCompact(sz) : '', p.version ? `v${p.version}` : ''].filter(Boolean).join(' · ') || 'Installed';
                const safePkg = escapeHtml(p.name || '');
                return `
                  <div class="pkg-inst-row" data-pkg="${safePkg}" onclick="openPkgSubView('detail', { pkg: this.dataset.pkg, fromView: 'installed' })">
                    ${getPkgCategoryIconHtml(p, true)}
                    <div class="setting-label-col" style="min-width:0; flex:1;">
                      <span class="setting-label-bold" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${safePkg}</span>
                      <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:11px;">${escapeHtml(sub)}</span>
                    </div>
                    <div class="setting-arrow-col"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).join('');
      container.innerHTML = `${renderPkgCatChips(counts, activeCat, 'setPkgInstCat')}${sectionsHtml}`;
    }

export function renderAvailablePackagesList(packages = S.cachedSearchPkgs) {
      const container = document.getElementById('pkgListContainer');
      if (!container) return;
      const list = Array.isArray(packages) ? packages : [];
      const curQ = String(document.getElementById('pkgSearchInput')?.value || '').trim();
      const installedSet = new Set((S.cachedInstalledPkgs || []).map(x => x && x.name).filter(Boolean));
      const bannerHtml = curQ ? `<div style="font-size:11.5px; color:var(--text-muted); padding:0 3px;">Showing <b>${list.length}</b> results for "${escapeHtml(curQ)}"</div>` : '';

      if (list.length === 0) {
        container.innerHTML = `${bannerHtml}<div class="mn-surface-group" style="text-align:center; padding:24px; color:var(--text-dim); font-size:12px;">No packages found. Try searching another keyword above.</div>`;
        return;
      }
      const { groups, counts } = groupPkgsByCategory(list);
      let activeCat = window._pkgStoreCat || 'all';
      if (activeCat !== 'all' && !counts[activeCat]) activeCat = 'all';
      const order = activeCat === 'all' ? S.PKG_CAT_ORDER.filter(k => groups[k]) : [activeCat];
      const sectionsHtml = order.map(k => {
        const m = S.PKG_CAT_META[k];
        const items = groups[k] || [];
        return `
          <div style="display:flex; flex-direction:column; gap:7px;">
            <div class="pkg-group-head">
              <span class="pkg-group-title"><span class="pkg-group-dot" style="background:${m.dot};"></span>${escapeHtml(m.label)}</span>
              <span class="pkg-group-cnt">${items.length}</span>
            </div>
            <div class="pkg-cards-grid">
              ${items.map(p => {
                const sz = Number(p.size_bytes || 0);
                const metaLine = [sz > 0 ? formatBytesCompact(sz) : '', p.version ? `v${String(p.version).split('-')[0]}` : ''].filter(Boolean).join(' · ') || 'Package';
                const safePkg = escapeHtml(p.name || '');
                const isInst = Boolean(p.installed || installedSet.has(p.name));
                return `
                  <div class="pkg-store-card" data-pkg="${safePkg}" onclick="openPkgSubView('detail', { pkg: this.dataset.pkg, fromView: 'install' })">
                    <div class="pkg-card-top">
                      ${getPkgCategoryIconHtml(p, true)}
                      <button type="button" class="pkg-card-btn ${isInst ? 'is-installed' : ''}" data-pkg="${safePkg}" onclick="event.stopPropagation(); openPkgSubView('detail', { pkg: this.dataset.pkg, fromView: 'install' })">${isInst ? 'Installed' : 'Install'}</button>
                    </div>
                    <div style="min-width:0;">
                      <div class="pkg-card-name" title="${safePkg}">${safePkg}</div>
                      <div class="pkg-card-meta">${escapeHtml(metaLine)}</div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).join('');
      container.innerHTML = `${bannerHtml}${renderPkgCatChips(counts, activeCat, 'setPkgStoreCat')}${sectionsHtml}`;
    }

export function renderPackagesList(packages = [], filterQuery = '') {
      if (S.currentPkgTab === 'installed' && window._pkgSubView === 'installed') {
        renderInstalledPackagesList(packages, filterQuery);
      } else {
        renderAvailablePackagesList(packages);
      }
    }

export function onSearchInstalledPackages(q) {
      S._pkgInstalledSearchQuery = String(q || '');
      const clr = document.getElementById('pkgInstalledSearchClearBtn');
      if (clr) clr.style.display = S._pkgInstalledSearchQuery.trim() ? 'inline-flex' : 'none';
      renderInstalledPackagesList(S.cachedInstalledPkgs, S._pkgInstalledSearchQuery);
    }

export function clearInstalledPkgSearch() {
      const inp = document.getElementById('pkgInstalledSearchInput');
      if (inp) {
        inp.value = '';
        onSearchInstalledPackages('');
        inp.focus();
      }
    }

export function clearPackageSearch() {
      const inp = document.getElementById('pkgSearchInput');
      if (inp) {
        inp.value = '';
        handlePackageSearchInput('');
        inp.focus();
      }
    }

export function switchPackageTab(tab) {
      openPkgSubView(tab === 'available' ? 'install' : 'installed');
    }

export function openPackageDetailModal(pkgName) {
      const isInst = Boolean(S.cachedInstalledPkgs.find(x => x && x.name === pkgName));
      openPkgSubView('detail', { pkg: pkgName, fromView: isInst ? 'installed' : 'install' });
    }

export function updatePkgPlayRing(pkgName, pct) {
      const p = Math.max(0, Math.min(100, Math.round(Number(pct || 0))));
      window._pkgInstallPct = p;
      const wrap = document.getElementById('pkgDetailPlayWrap');
      const fg = document.getElementById('pkgDetailPlayRingFg');
      const pctEl = document.getElementById('pkgDetailPlayPct');
      if (wrap) wrap.classList.toggle('is-installing', window._pkgInstallingName === pkgName);
      if (fg) fg.style.strokeDashoffset = (125.66 * (1 - p / 100)).toFixed(2);
      if (pctEl) pctEl.textContent = `${p}%`;
    }

export function renderPkgDetailView(pkgName) {
      const detailView = document.getElementById('pkgDetailView');
      if (!detailView || !pkgName) return;
      const instHit = (S.cachedInstalledPkgs || []).find(x => x && x.name === pkgName);
      const searchHit = (S.cachedSearchPkgs || []).find(x => x && x.name === pkgName);
      const base = instHit || searchHit || { name: pkgName };
      const pre = S._pkgPreflightCache[pkgName] || null;
      const insp = S._pkgInspectCache[pkgName] || null;
      const meta = (insp && insp.metadata) ? insp.metadata : base;
      const isInstalled = Boolean(instHit || (pre && pre.already_installed) || (insp && insp.installed));
      const isInstalling = (window._pkgInstallingName === pkgName);
      const pct = isInstalling ? Number(window._pkgInstallPct || 0) : 0;
      const offset = (125.66 * (1 - Math.max(0, Math.min(100, pct)) / 100)).toFixed(2);

      const ver = (pre && pre.version) || meta.version || base.version || '';
      const pkgBytes = Number((pre && (pre.pkg_bytes || pre.total_install_bytes)) || meta.size_bytes || base.size_bytes || 0);
      const totBytes = Number((pre && pre.total_install_bytes) || pkgBytes || 0);
      const desc = (pre && pre.description) || meta.description || base.description || 'OpenWrt repository package';
      const feed = meta.feed || meta.section || meta.origin || base.feed || base.section || '';
      const deps = (pre && Array.isArray(pre.dependencies)) ? pre.dependencies : [];
      const initSvc = meta.init_script || '';
      const safePkg = escapeHtml(pkgName);

      const roundActionsHtml = isInstalled ? `
        <div style="display:flex; align-items:center; gap:8px;">
          <button type="button" class="round-action-btn" data-pkg="${safePkg}" onclick="upgradePackage(this.dataset.pkg)" title="Upgrade ${safePkg}" aria-label="Upgrade ${safePkg}" style="color:#38bdf8; border-color:rgba(56,189,248,0.35);">
            <svg viewBox="0 0 24 24"><path d="M12 19V5"/><polyline points="5 12 12 5 19 12"/></svg>
          </button>
          <button type="button" class="round-action-btn btn-danger-action" data-pkg="${safePkg}" data-size="${pkgBytes}" onclick="uninstallPackage(this.dataset.pkg, Number(this.dataset.size || 0))" title="Uninstall ${safePkg}" aria-label="Uninstall ${safePkg}" style="color:#ef4444; border-color:rgba(239,68,68,0.35); background:rgba(239,68,68,0.1);">
            <svg viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      ` : `
        <button type="button" class="round-action-btn" id="pkgDetailInstallBtn" data-pkg="${safePkg}" onclick="installPackage(this.dataset.pkg)" ${isInstalling ? 'disabled' : ''} title="${isInstalling ? 'Installing...' : 'Install Package'}" aria-label="Install Package" style="color:${isInstalling ? '#10b981' : 'var(--mn-accent)'}; border-color:${isInstalling ? 'rgba(16,185,129,0.45)' : 'rgba(56,189,248,0.4)'}; background:rgba(56,189,248,0.1);">
          ${isInstalling
            ? '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>'
            : '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'}
        </button>
      `;

      detailView.innerHTML = `
        <div class="mn-surface-group" style="margin-bottom:12px;">
          <div class="setting-row-item">
            <div style="display:flex; align-items:center; gap:12px; flex:1; min-width:0;">
              <div class="pkg-play-icon-wrap ${isInstalling ? 'is-installing' : ''}" id="pkgDetailPlayWrap">
                ${getPkgCategoryIconHtml(meta)}
                <svg class="pkg-play-ring-svg" viewBox="0 0 48 48" aria-hidden="true">
                  <circle class="pkg-play-ring-bg" cx="24" cy="24" r="20"/>
                  <circle class="pkg-play-ring-fg" id="pkgDetailPlayRingFg" cx="24" cy="24" r="20" stroke-dasharray="125.66" stroke-dashoffset="${offset}"/>
                </svg>
                <span class="pkg-play-pct-badge" id="pkgDetailPlayPct">${pct}%</span>
              </div>
              <div class="setting-label-col" style="min-width:0; flex:1;">
                <span class="setting-label-bold" style="font-size:15px;">${safePkg}</span>
                <span class="setting-label-sub" id="pkgDetailStatusSub" style="font-family:var(--font-mono); font-size:11.5px;">${isInstalling ? 'Downloading & installing package...' : (ver ? `v${escapeHtml(ver)}` : '')}${!isInstalling && pkgBytes > 0 ? `${ver ? ' • ' : ''}${escapeHtml(formatBytesCompact(pkgBytes))}` : ''}</span>
              </div>
            </div>
            <div class="setting-control-col">${roundActionsHtml}</div>
          </div>
          ${desc ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Description</span><span class="setting-label-sub">${escapeHtml(desc)}</span></div></div>` : ''}
          ${ver ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Version</span><span class="setting-label-sub" style="font-family:var(--font-mono);">v${escapeHtml(ver)}</span></div></div>` : ''}
          ${pkgBytes > 0 ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Package Size</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(formatBytesCompact(pkgBytes))}</span></div></div>` : ''}
          ${(!isInstalled && totBytes > pkgBytes) ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Total Download &amp; Dependencies</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(formatBytesCompact(totBytes))} (${deps.length} dependencies)</span></div></div>` : ''}
          ${feed ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Section / Feed</span><span class="setting-label-sub">${escapeHtml(feed)}</span></div></div>` : ''}
          <div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Status</span><span class="setting-label-sub">${isInstalling ? 'Installing...' : (isInstalled ? 'Installed on router' : 'Available for install')}</span></div></div>
          ${initSvc ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Service</span><span class="setting-label-sub" style="font-family:var(--font-mono);">/etc/init.d/${escapeHtml(initSvc)}</span></div></div>` : ''}
          ${deps.length > 0 ? `<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Dependencies</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(deps.map(d => d.name).join(', '))}</span></div></div>` : ''}
        </div>
      `;
    }

export async function loadPkgDetailMetadata(pkgName) {
      try {
        const isInst = Boolean((S.cachedInstalledPkgs || []).find(x => x && x.name === pkgName));
        if (isInst) {
          const r = await apiFetch(`/cgi-bin/packages?action=inspect&pkg=${encodeURIComponent(pkgName)}`);
          if (r.ok) {
            const d = await r.json();
            if (d && d.status === 'ok') S._pkgInspectCache[pkgName] = d;
          }
        } else {
          const r = await apiFetch(`/cgi-bin/packages?action=preflight&pkg=${encodeURIComponent(pkgName)}`, { timeoutMs: 120000 });
          if (r.ok) {
            const d = await r.json();
            if (d && d.status === 'ok') S._pkgPreflightCache[pkgName] = d;
            else if (d && d.status === 'error') {
              const detSub = document.getElementById('pkgDetailStatusSub');
              if (detSub && window._pkgSubView === 'detail' && window._pkgDetailTarget === pkgName) detSub.textContent = _pkgErrMsg(d, 'Preflight check failed.');
            }
          }
        }
        if (window._pkgSubView === 'detail' && window._pkgDetailTarget === pkgName) {
          renderPkgDetailView(pkgName);
        }
      } catch (e) {
        const detSub = document.getElementById('pkgDetailStatusSub');
        if (detSub && window._pkgSubView === 'detail' && window._pkgDetailTarget === pkgName) detSub.textContent = 'Preflight error: ' + (e && e.message ? e.message : 'unavailable');
      }
    }

export function openPkgSubView(view, opts = {}) {
      const targetView = view || 'home';
      const pushHistory = opts.pushHistory !== false;
      window._pkgSubView = targetView;
      if (typeof collapsePkgTopSearch === 'function') collapsePkgTopSearch(true);
      if (typeof updateSettingsPageActions === 'function' && window._currentSettingPage === 'acc-packages') {
        updateSettingsPageActions('acc-packages');
      }

      const homeEl = document.getElementById('pkgHomeView');
      const instEl = document.getElementById('pkgInstalledView');
      const availEl = document.getElementById('pkgInstallView');
      const detEl = document.getElementById('pkgDetailView');
      if (homeEl) homeEl.style.display = (targetView === 'home') ? 'flex' : 'none';
      if (instEl) instEl.style.display = (targetView === 'installed') ? 'flex' : 'none';
      if (availEl) availEl.style.display = (targetView === 'install') ? 'flex' : 'none';
      if (detEl) detEl.style.display = (targetView === 'detail') ? 'flex' : 'none';

      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (targetView === 'home') {
        if (navTitle) navTitle.textContent = 'Package Manager';
        syncPkgHomeCounts();
      } else if (targetView === 'installed') {
        S.currentPkgTab = 'installed';
        if (navTitle) navTitle.textContent = 'Installed Packages';
        if (S.cachedInstalledPkgs.length === 0) {
          fetchPackages('');
        } else {
          renderInstalledPackagesList(S.cachedInstalledPkgs, S._pkgInstalledSearchQuery);
        }
      } else if (targetView === 'install') {
        S.currentPkgTab = 'available';
        if (navTitle) navTitle.textContent = 'Package Install';
        const q = (document.getElementById('pkgSearchInput')?.value || '').trim();
        if (S.cachedSearchPkgs.length === 0 || q) {
          fetchPackages(q || '*');
        } else {
          renderAvailablePackagesList(S.cachedSearchPkgs);
        }
      } else if (targetView === 'detail') {
        const pkgName = opts.pkg || window._pkgDetailTarget || '';
        if (opts.fromView) window._pkgParentView = opts.fromView;
        window._pkgDetailTarget = pkgName;
        if (navTitle) navTitle.textContent = pkgName || 'Package Details';
        renderPkgDetailView(pkgName);
        loadPkgDetailMetadata(pkgName);
      }

      const resetScroll = () => {
        const tabSet = document.getElementById('tabSettings');
        const pageView = document.getElementById('settingsDetailPageView');
        if (tabSet) tabSet.scrollTop = 0;
        if (pageView) pageView.scrollTop = 0;
        window.scrollTo(0, 0);
      };
      resetScroll();
      requestAnimationFrame(resetScroll);

      if (pushHistory && window._currentSettingPage === 'acc-packages') {
        try {
          let h = '#setting=acc-packages';
          if (targetView === 'installed') h += '&view=installed';
          else if (targetView === 'install') h += '&view=install';
          else if (targetView === 'detail' && window._pkgDetailTarget) {
            h += `&view=detail&pkg=${encodeURIComponent(window._pkgDetailTarget)}&from=${encodeURIComponent(window._pkgParentView || 'installed')}`;
          }
          if (window.location.hash !== h) {
            history.pushState({
              tab: 'settings',
              page: 'acc-packages',
              pkgView: targetView,
              pkg: targetView === 'detail' ? (window._pkgDetailTarget || '') : '',
              fromView: window._pkgParentView || 'installed'
            }, '', h);
          }
        } catch (e) {}
      }
    }

export function closePkgSubView(triggerHistoryBack = true) {
      const parentView = (window._pkgSubView === 'detail') ? (window._pkgParentView || 'installed') : 'home';
      const fallbackHash = parentView === 'home' ? '#setting=acc-packages' : `#setting=acc-packages&view=${parentView}`;
      const fallbackState = parentView === 'home'
        ? { tab: 'settings', page: 'setting-detail', settingId: 'acc-packages' }
        : { tab: 'settings', page: 'acc-packages', pkgView: parentView };
      if (triggerHistoryBack && window.location.hash.includes('&view=')) {
        if (_safePopHistory(['acc-packages'], fallbackHash, fallbackState)) return;
      }
      openPkgSubView(parentView, { pushHistory: false });
    }

export function syncPkgViewFromHash(hashStr) {
      const h = String(hashStr || window.location.hash || '');
      if (h.includes('&view=detail&pkg=')) {
        const pkgPart = decodeURIComponent((h.split('&pkg=')[1] || '').split('&')[0]);
        const fromPart = decodeURIComponent((h.split('&from=')[1] || 'installed').split('&')[0]);
        if (pkgPart) {
          openPkgSubView('detail', { pkg: pkgPart, fromView: fromPart, pushHistory: false });
          return;
        }
      }
      if (/[&?]view=installed(&|$)/.test(h)) {
        openPkgSubView('installed', { pushHistory: false });
        return;
      }
      if (/[&?]view=install(&|$)/.test(h)) {
        openPkgSubView('install', { pushHistory: false });
        return;
      }
      openPkgSubView('home', { pushHistory: false });
    }

export function handlePackageSearchInput(query) {
      if (S.pkgSearchDebounceTimer) clearTimeout(S.pkgSearchDebounceTimer);
      const term = String(query || '').trim();
      const clr = document.getElementById('pkgSearchClearBtn');
      if (clr) clr.style.display = term ? 'inline-flex' : 'none';
      const requestId = ++S._pkgListReqId;
      S.pkgSearchDebounceTimer = setTimeout(async () => {
        const container = document.getElementById('pkgListContainer');
        if (container) container.innerHTML = '<div style="text-align:center; padding:22px; color:var(--text-dim); font-size:12px;">Searching catalog...</div>';
        try {
          const response = await apiFetch(`/cgi-bin/packages?action=search&query=${encodeURIComponent(term || '*')}`, { timeoutMs: 120000 });
          const data = await response.json();
          if (requestId !== S._pkgListReqId) return;
          if (!response.ok || data.status !== 'ok') throw new Error(data.message || 'Package search failed');
          S.cachedSearchPkgs = data.packages || [];
          renderAvailablePackagesList(S.cachedSearchPkgs);
        } catch (error) {
          if (requestId !== S._pkgListReqId) return;
          if (container) container.innerHTML = `<div style="text-align:center; padding:22px; color:#ef4444; font-size:12px;">Search failed: ${escapeHtml(error.message)}</div>`;
        }
      }, 250);
    }

export function stopPkgProgressPolling() {
      S._pkgProgressRunId++;
      if (S._pkgProgressTimer) {
        clearInterval(S._pkgProgressTimer);
        S._pkgProgressTimer = null;
      }
    }

export function startPkgProgressPolling(onProgress) {
      stopPkgProgressPolling();
      const myRunId = S._pkgProgressRunId;
      let smoothPct = 8;
      let inflight = false;
      S._pkgProgressTimer = setInterval(async () => {
        if (myRunId !== S._pkgProgressRunId || inflight || document.hidden) return;
        inflight = true;
        try {
          const r = await apiFetch('/cgi-bin/packages?action=progress');
          if (myRunId !== S._pkgProgressRunId || !r.ok) return;
          const d = await r.json();
          if (myRunId !== S._pkgProgressRunId) return;
          if (d && d.status === 'ok' && d.active) {
            smoothPct = Math.max(smoothPct, Math.min(95, Number(d.pct || smoothPct)));
            if (smoothPct < 90) smoothPct = Math.min(90, smoothPct + 2);
            onProgress(smoothPct, d.line || '');
          } else if (smoothPct < 88) {
            smoothPct += 4;
            onProgress(smoothPct, '');
          }
        } catch (e) {
          if (myRunId !== S._pkgProgressRunId) return;
          if (smoothPct < 85) {
            smoothPct += 3;
            onProgress(smoothPct, '');
          }
        } finally {
          inflight = false;
        }
      }, 800);
    }

export async function runInlinePkgUpdate() {
      if (S._pkgMutationInflight) {
        showToast('Another package operation is already in progress.', 'warning');
        return;
      }
      S._pkgMutationInflight = true;
      const drawer = document.getElementById('pkgUpdateDrawer');
      const fill = document.getElementById('pkgUpdateProgressFill');
      const live = document.getElementById('pkgUpdateLiveLine');
      const sub = document.getElementById('pkgUpdateSubText');
      if (drawer) drawer.style.display = 'flex';
      if (fill) fill.style.width = '10%';
      if (live) live.textContent = 'Connecting to repositories...';
      if (sub) sub.textContent = 'Updating package lists...';

      startPkgProgressPolling((pct, line) => {
        if (fill) fill.style.width = `${pct}%`;
        if (live && line) live.textContent = line;
      });

      try {
        const res = await apiFetch('/cgi-bin/packages?action=update', {
          method: 'POST',
          timeoutMs: 120000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'update' })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        stopPkgProgressPolling();
        const ok = data && data.status === 'ok';
        const errMsg = ok ? '' : _pkgErrMsg(data, 'Update failed.');
        if (fill) fill.style.width = ok ? '100%' : '0%';
        if (live) live.textContent = ok ? 'Repository lists updated.' : errMsg;
        if (sub) sub.textContent = ok ? 'Repositories up to date' : 'Update failed';
        showToast(ok ? ((data && data.message) || 'Repositories updated') : errMsg, ok ? 'success' : 'error');
        S.cachedSearchPkgs = [];
        await fetchPackages();
      } catch (e) {
        stopPkgProgressPolling();
        if (live) live.textContent = 'Error: ' + e.message;
        if (sub) sub.textContent = 'Update failed';
        showToast('Repository update failed: ' + e.message, 'error');
      } finally {
        stopPkgProgressPolling();
        S._pkgMutationInflight = false;
      }
    }

export async function runInlinePkgUpgrade() {
      if (S._pkgMutationInflight) {
        showToast('Another package operation is already in progress.', 'warning');
        return;
      }
      S._pkgMutationInflight = true;
      const drawer = document.getElementById('pkgUpgradeDrawer');
      const fill = document.getElementById('pkgUpgradeProgressFill');
      const live = document.getElementById('pkgUpgradeLiveLine');
      const sub = document.getElementById('pkgUpgradeSubText');
      if (drawer) drawer.style.display = 'flex';
      if (fill) fill.style.width = '10%';
      if (live) live.textContent = 'Checking upgradable packages...';
      if (sub) sub.textContent = 'Upgrading packages...';

      startPkgProgressPolling((pct, line) => {
        if (fill) fill.style.width = `${pct}%`;
        if (live && line) live.textContent = line;
      });

      try {
        const res = await apiFetch('/cgi-bin/packages?action=upgrade', {
          method: 'POST',
          timeoutMs: 240000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'upgrade', pkg: '' })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        stopPkgProgressPolling();
        const ok = data && data.status === 'ok';
        const errMsg = ok ? '' : _pkgErrMsg(data, 'Upgrade failed.');
        if (fill) fill.style.width = ok ? '100%' : '0%';
        if (live) live.textContent = ok ? 'All upgradable packages processed.' : errMsg;
        if (sub) sub.textContent = ok ? 'Packages upgraded' : 'Upgrade failed';
        showToast(ok ? ((data && data.message) || 'Packages upgraded') : errMsg, ok ? 'success' : 'error');
        await fetchDiscoveredIntegrations(true);
        await fetchPackages();
      } catch (e) {
        stopPkgProgressPolling();
        if (live) live.textContent = 'Error: ' + e.message;
        if (sub) sub.textContent = 'Upgrade failed';
        showToast('Upgrade error: ' + e.message, 'error');
      } finally {
        stopPkgProgressPolling();
        S._pkgMutationInflight = false;
      }
    }

export async function updatePackageRepositories() {
      return runInlinePkgUpdate();
    }

export async function installPackage(pkgName) {
      if (!pkgName || S._pkgMutationInflight) {
        if (S._pkgMutationInflight) showToast('Another package operation is already in progress.', 'warning');
        return;
      }
      const pre = S._pkgPreflightCache[pkgName] || null;
      if (pre && pre.fits === false) {
        const confirmed = await customConfirm(
          `Low storage warning for "${pkgName}". Continue install?`,
          'Low Storage Warning',
          'Try Anyway',
          true
        );
        if (!confirmed) return;
      }

      S._pkgMutationInflight = true;
      window._pkgInstallingName = pkgName;
      window._pkgInstallPct = 8;
      if (window._pkgSubView === 'detail' && window._pkgDetailTarget === pkgName) {
        renderPkgDetailView(pkgName);
        updatePkgPlayRing(pkgName, 8);
      }

      startPkgProgressPolling((pct, line) => {
        if (window._pkgInstallingName !== pkgName) return;
        updatePkgPlayRing(pkgName, pct);
        const sub = document.getElementById('pkgDetailStatusSub');
        if (sub && line) sub.textContent = line;
      });

      try {
        const res = await apiFetch('/cgi-bin/packages?action=install', {
          method: 'POST',
          timeoutMs: 240000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'install', pkg: pkgName })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        stopPkgProgressPolling();
        const ok = data && data.status === 'ok';
        if (ok) updatePkgPlayRing(pkgName, 100);
        showToast(ok ? ((data && data.message) || `Package "${pkgName}" installed successfully!`) : _pkgErrMsg(data, 'Installation failed.'), ok ? 'success' : 'error');
        window._pkgInstallingName = null;
        window._pkgInstallPct = 0;
        await fetchDiscoveredIntegrations(true);
        S.cachedSearchPkgs = (S.cachedSearchPkgs || []).map(x => (x && x.name === pkgName) ? { ...x, installed: ok } : x);
        await fetchPackages();
        if (window._pkgSubView === 'detail' && window._pkgDetailTarget === pkgName) {
          renderPkgDetailView(pkgName);
          if (ok) loadPkgDetailMetadata(pkgName);
        }
      } catch (e) {
        stopPkgProgressPolling();
        window._pkgInstallingName = null;
        window._pkgInstallPct = 0;
        showToast('Install error: ' + e.message, 'error');
        if (window._pkgSubView === 'detail' && window._pkgDetailTarget === pkgName) {
          renderPkgDetailView(pkgName);
        }
      } finally {
        stopPkgProgressPolling();
        window._pkgInstallingName = null;
        S._pkgMutationInflight = false;
      }
    }

export async function uninstallPackage(pkgName, knownSizeBytes = 0) {
      if (!pkgName || S._pkgMutationInflight) {
        if (S._pkgMutationInflight) showToast('Another package operation is already in progress.', 'warning');
        return false;
      }
      let sz = Number(knownSizeBytes || 0);
      if (!sz && Array.isArray(S.cachedInstalledPkgs)) {
        const hit = S.cachedInstalledPkgs.find(x => x && x.name === pkgName);
        if (hit && hit.size_bytes) sz = Number(hit.size_bytes);
      }
      const paragraphs = [
        `Uninstall "${pkgName}" and stop any related background service?`
      ];
      if (sz > 0) paragraphs.push(`Flash Space Freed: +${formatBytesCompact(sz)} (plus any unused dependencies)`);
      if (!(await customConfirm(
        `Uninstall "${pkgName}"?`,
        'Uninstall Package',
        'Uninstall',
        true,
        { paragraphs }
      ))) return false;
      S._pkgMutationInflight = true;

      const detSub = document.getElementById('pkgDetailStatusSub');
      if (detSub) detSub.textContent = `Removing "${pkgName}"...`;

      try {
        const res = await apiFetch('/cgi-bin/packages?action=remove', {
          method: 'POST',
          timeoutMs: 120000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'remove', pkg: pkgName })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const ok = Boolean(data && data.status === 'ok');
        showToast(ok ? ((data && data.message) || `Package "${pkgName}" uninstalled successfully!`) : _pkgErrMsg(data, 'Removal failed.'), ok ? 'success' : 'error');
        delete S._pkgInspectCache[pkgName];
        await fetchDiscoveredIntegrations(true);
        await fetchPackages();
        if (ok && window._pkgSubView === 'detail' && window._pkgDetailTarget === pkgName) {
          closePkgSubView(true);
        }
        return ok;
      } catch (e) {
        showToast('Uninstall error: ' + e.message, 'error');
        return false;
      } finally {
        S._pkgMutationInflight = false;
      }
    }

export function initLogsServicesPackages() {
  S.currentLogType = 'system';
  S.currentLogFilter = '';
  S.logAutoRefreshTimer = null;
  S.currentRawLogText = '';
  S.logFilterDebounceTimer = null;
  document.addEventListener('click', (ev) => {
        const wrap = document.getElementById('wifiMoreMenuWrap');
        if (wrap && !wrap.contains(ev.target)) closeWifiMoreMenu();
        const adbWrap = document.getElementById('adbMoreMenuWrap');
        if (adbWrap && !adbWrap.contains(ev.target)) closeAdbMoreMenu();
        const usbWanWrap = document.getElementById('usbWanMoreMenuWrap');
        if (usbWanWrap && !usbWanWrap.contains(ev.target)) closeUsbWanMoreMenu();
      });
  S.currentPkgTab = 'installed';
  S.currentPkgCatFilter = 'all';
  S.cachedInstalledPkgs = [];
  S.cachedSearchPkgs = [];
  S.cachedPkgManager = 'apk';
  S.cachedDiscoveryData = null;
  S.cachedRouterStorage = null;
  S.cachedRouterSystem = null;
  S.currentDiscoveredFilter = 'all';
  S.currentSvcSortMode = 'name_asc';
  S.svcSearchQuery = '';
  window._currentServiceDetail = null;
  S.pkgSearchDebounceTimer = null;
  S._discoveryInflight = null;
  S._discoveryReqId = 0;
  S._svcLiveAutoRefresh = true;
  S._svcLivePollTimer = null;
  S.PKG_CAT_META = {
        vpn: { label: 'VPN & Security', cls: 'is-violet', dot: '#a855f7', svg: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' },
        network: { label: 'Network & Wi-Fi', cls: 'is-sky', dot: '#38bdf8', svg: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>' },
        storage: { label: 'Storage & Files', cls: 'is-amber', dot: '#f59e0b', svg: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>' },
        proxy: { label: 'Web & Proxy', cls: 'is-cyan', dot: '#06b6d4', svg: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>' },
        tools: { label: 'Tools & CLI', cls: 'is-emerald', dot: '#10b981', svg: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>' },
        firmware: { label: 'Drivers & Firmware', cls: 'is-rose', dot: '#fb7185', svg: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/>' },
        libs: { label: 'Libraries', cls: 'is-indigo', dot: '#818cf8', svg: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/>' },
        system: { label: 'System & Core', cls: 'is-blue', dot: '#60a5fa', svg: '<rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/>' }
      };
  S.PKG_CAT_ORDER = ['vpn', 'proxy', 'network', 'storage', 'tools', 'firmware', 'system', 'libs'];
  window._svcCatFilter = 'all';
  S._pkgMutationInflight = false;
  S._pkgListReqId = 0;
  window._pkgSubView = 'home';
  window._pkgParentView = 'installed';
  window._pkgDetailTarget = null;
  window._pkgInstallingName = null;
  window._pkgInstallPct = 0;
  S._pkgProgressTimer = null;
  S._pkgInstalledSearchQuery = '';
  S._pkgPreflightCache = {};
  S._pkgInspectCache = {};
  window._pkgStoreCat = 'all';
  window._pkgInstCat = 'all';
  S._pkgProgressRunId = 0;
}
