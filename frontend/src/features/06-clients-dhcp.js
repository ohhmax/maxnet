// MAXNET Router OS — Clients, DHCP & Static Leases
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { _safePopHistory, apiFetch, safeHttpUrl } from './01-core-auth.js';
import { openSettingPage, resetSettingsScroll, updateSettingsPageActions } from './02-settings-shell.js';
import { fetchData, fmtBytes } from './04-navigation-search.js';
import { openModalOverlay } from './05-topology.js';
import { blockDevice, renderBlockedCards, unblockDevice } from './07-topology-layers.js';
import { startDiagExecution, switchDiagMainTab, switchDiagTool } from './11-diagnostics-bench.js';
import { fetchNetworkConfig } from './12-network-pppoe-gaming.js';
import { fallbackCopyText } from './17-vpn-suite.js';
import { showToast } from './18-firmware-backup.js';
import { _buildMeshNodeLookup, escapeHtml } from './21-wifi-radar-webui.js';
import { dpFaviconHtml, dpProfileShortSummary, dpProfileTypeMeta, dpRootDomain, fetchDaypartSettings, formatDpRelativeTime, formatObsBytes, openDaypartEditor, postDaypartAction } from './24-daypart-adblock.js';
import { expandTrafficTopSearch, renderSettingsTrafficList, switchTrafficSubTab } from './25-observatory-monitor.js';

export async function fetchBlockedList() {
      try {
        const res = await apiFetch('/cgi-bin/clients?action=list');
        const list = await res.json();
        S.blockedIps = new Set(Array.isArray(list) ? list.map(item => item.ip) : []);
        renderBlockedCards(Array.isArray(list) ? list : []);
      } catch (e) {
        console.error('fetchBlockedList error', e);
      }
    }

export async function fetchClients() {
      await fetchBlockedList();
      fetchData();
    }

export function startDhcpClientsLivePoll() {
      stopDhcpClientsLivePoll();
      window._dhcpLivePollTimer = setInterval(() => {
        if (window._currentSettingPage !== 'acc-lan-clients' || document.hidden || window._dhcpAutoRefresh === false) return;
        if (typeof fetchData === 'function') fetchData();
      }, 8000);
    }

export function stopDhcpClientsLivePoll() {
      if (window._dhcpLivePollTimer) {
        clearInterval(window._dhcpLivePollTimer);
        window._dhcpLivePollTimer = null;
      }
    }

export function _getDmDefaultProfileIds() {
      const ids = window._daypartState && Array.isArray(window._daypartState.default_new_device_profile_ids)
        ? window._daypartState.default_new_device_profile_ids
        : [];
      return ids.filter(Boolean);
    }

export function renderDmDefaultProfileBanner() {
      const banner = document.getElementById('dmNewDeviceDefaultBanner');
      const menuSub = document.getElementById('dhcpMenuDefaultSub');
      const tpls = (window._daypartState && Array.isArray(window._daypartState.templates)) ? window._daypartState.templates : [];
      const ids = _getDmDefaultProfileIds();
      const chosen = ids.map(id => tpls.find(t => t.id === id)).filter(Boolean);
      if (menuSub) {
        menuSub.textContent = chosen.length === 0 ? 'None' : (chosen.length === 1 ? chosen[0].name : `${chosen.length} templates`);
      }
      if (!banner) return;
      if (!chosen.length) {
        banner.style.display = 'none';
        banner.innerHTML = '';
        return;
      }
      const namesTxt = chosen.map(t => escapeHtml(t.name)).join(', ');
      banner.style.display = 'block';
      banner.innerHTML = `
        <div class="dm-default-banner">
          <div class="dm-default-banner-left">
            <span class="dp-tpl-badge is-kids" style="width:28px; height:28px; border-radius:9px; flex-shrink:0;">${S.DP_SVG.sliders}</span>
            <div style="min-width:0; display:flex; flex-direction:column; gap:1px;">
              <b style="font-size:11.5px; color:var(--text-main);">Default for new devices</b>
              <span style="font-size:11px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${namesTxt}</span>
            </div>
          </div>
          <button type="button" class="dm-default-change-btn" onclick="openDmNewDeviceDefaultModal()">Change</button>
        </div>
      `;
    }

export function _buildDmDefaultProfilePickerHtml() {
      const tpls = (window._daypartState && Array.isArray(window._daypartState.templates)) ? window._daypartState.templates : [];
      const selected = new Set(_getDmDefaultProfileIds());
      if (!tpls.length) {
        return `<div class="obs-empty" style="padding:18px;">No Traffic Rules profiles yet.</div>`;
      }
      return `
        <div class="dm-tpl-picker-list">
          ${tpls.map(t => {
            const on = selected.has(t.id);
            const meta = (typeof dpProfileTypeMeta === 'function') ? dpProfileTypeMeta(t) : { cls: 'is-custom', svg: S.DP_SVG.sliders || '' };
            const infoTxt = (typeof dpProfileShortSummary === 'function') ? dpProfileShortSummary(t) : '';
            return `
              <div class="dm-tpl-picker-row">
                <span class="dp-tpl-badge ${meta.cls}" style="width:34px; height:34px; border-radius:10px; flex-shrink:0;">${meta.svg}</span>
                <div class="dm-tpl-picker-main">
                  <b>${escapeHtml(t.name || 'Profile')}</b>
                  <span>${escapeHtml(infoTxt)}</span>
                </div>
                <button type="button" class="dm-tpl-add-pill ${on ? 'is-added' : ''}" data-tid="${escapeHtml(t.id)}" onclick="toggleDefaultNewDeviceProfile(this.dataset.tid)">${on ? '✓ Added' : '+ Add'}</button>
              </div>`;
          }).join('')}
        </div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button type="button" class="mn-btn" style="flex:1; justify-content:center;" onclick="clearDefaultNewDeviceProfiles();">Clear All</button>
          <button type="button" class="mn-btn mn-btn-primary" style="flex:1; justify-content:center;" onclick="closeSettingModal(false);">Done</button>
        </div>
      `;
    }

export async function openDmNewDeviceDefaultModal() {
      if (!window._daypartState && typeof fetchDaypartSettings === 'function') {
        try { await fetchDaypartSettings(); } catch (e) {}
      }
      showCustomBodyModal(
        'New Device Default',
        'Auto-apply selected template(s) whenever a brand-new device connects.',
        `<div id="dmDefaultPickerBody">${_buildDmDefaultProfilePickerHtml()}</div>`,
        'dm_new_device_default'
      );
    }

export async function toggleDefaultNewDeviceProfile(tplId) {
      const cur = new Set(_getDmDefaultProfileIds());
      if (cur.has(tplId)) cur.delete(tplId);
      else cur.add(tplId);
      const next = [...cur];
      const res = await postDaypartAction({ action: 'set_default_profiles', template_ids: next }, next.length ? 'Default template updated' : 'Default cleared');
      if (res) {
        renderDmDefaultProfileBanner();
        const pb = document.getElementById('dmDefaultPickerBody');
        if (pb) pb.innerHTML = _buildDmDefaultProfilePickerHtml();
      }
    }

export async function clearDefaultNewDeviceProfiles() {
      const res = await postDaypartAction({ action: 'set_default_profiles', template_ids: [] }, 'Default cleared');
      if (res) {
        renderDmDefaultProfileBanner();
        const pb = document.getElementById('dmDefaultPickerBody');
        if (pb) pb.innerHTML = _buildDmDefaultProfilePickerHtml();
      }
    }

export function formatLastSeen(epochSec, refEpochSec) {
      const ts = Number(epochSec || 0);
      if (!ts || ts <= 0) return 'Last seen: Unknown';
      const now = Number(refEpochSec || window._statusEpoch || Math.floor(Date.now() / 1000));
      const diff = Math.max(0, Math.floor(now - ts));
      if (diff < 60) return 'Last seen: just now';
      if (diff < 3600) return `Last seen: ${Math.floor(diff / 60)}m ago`;
      if (diff < 86400) return `Last seen: ${Math.floor(diff / 3600)}h ago`;
      if (diff < 2592000) return `Last seen: ${Math.floor(diff / 86400)}d ago`;
      try {
        return 'Last seen: ' + new Date(ts * 1000).toLocaleDateString();
      } catch (e) {
        return 'Last seen: Older';
      }
    }

export function setClientSort(mode) {
      S.clientSortMode = mode || 'ip';
      document.querySelectorAll('#btnSortIp, #btnSortData, #btnSortName, .btn-sort').forEach(b => b.classList.remove('active'));
      if (S.clientSortMode === 'ip') document.getElementById('btnSortIp')?.classList.add('active');
      if (S.clientSortMode === 'data') document.getElementById('btnSortData')?.classList.add('active');
      if (S.clientSortMode === 'name') document.getElementById('btnSortName')?.classList.add('active');
      updateDhcpSortIndicator();
      renderClientsCards(S.cachedClients);
    }

export function setDhcpFilterMode(filterMode) {
      S.dhcpStatusFilter = filterMode || 'all';
      updateDhcpSortIndicator();
      const box = document.getElementById('fullClientsCards');
      if (box) delete box.dataset._lastHtml;
      renderClientsCards(S.cachedClients);
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function updateDhcpSortIndicator() {
      const btn = document.getElementById('dhcpClientSortBtn');
      const sortDot = document.getElementById('dhcpSortFilterDot');
      const collapsedDot = document.getElementById('dhcpSearchCollapsedDot');
      const filterActive = (S.dhcpStatusFilter !== 'all' || S.clientSortMode !== 'ip');
      if (btn) btn.classList.toggle('active-filter', filterActive);
      if (sortDot) sortDot.style.display = filterActive ? 'inline-block' : 'none';
      if (collapsedDot) collapsedDot.style.display = (filterActive || !!S.clientSearchQuery) ? 'inline-block' : 'none';
    }

export function expandDhcpTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('dhcpTopSearchWrap');
      const inp = document.getElementById('dhcpClientsSearchInput');
      if (!bar || !wrap) return;
      window._dhcpSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (!window.location.hash.includes('&search=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'dhcp-search', settingId: 'acc-lan-clients' }, '', '#setting=acc-lan-clients&search=1');
        } catch (e) {}
      }
      if (inp) {
        setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
      }
    }

export function collapseDhcpTopSearch(silent = false, fromPopstate = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('dhcpTopSearchWrap');
      const inp = document.getElementById('dhcpClientsSearchInput');
      const wasOpen = !!window._dhcpSearchOpen;
      window._dhcpSearchOpen = false;
      if (bar && !window._trafficSearchOpen && !window._notifSearchOpen && !window._topoSearchOpen && !window._svcSearchOpen && !window._pkgSearchOpen) {
        bar.classList.remove('tr-search-expanded');
      }
      if (wrap) wrap.style.display = 'none';
      if (!fromPopstate && window.location.hash.includes('&search=1') && window._currentSettingPage === 'acc-lan-clients') {
        try {
          if (history.state && history.state.page === 'dhcp-search') history.back();
          else history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-lan-clients' }, '', '#setting=acc-lan-clients');
        } catch (e) {}
      }
      if (inp && !silent && inp.value) {
        inp.value = '';
        onSearchClients('');
      } else if (wasOpen && !silent) {
        renderClientsCards(S.cachedClients);
      }
      updateDhcpSortIndicator();
    }

export function showCustomBodyModal(titleText, descText, bodyHtml, modalKey = 'custom_action') {
      S.currentModalKey = modalKey;
      const overlay = document.getElementById('settingEditModalOverlay');
      const titleEl = document.getElementById('settingModalTitle');
      const descEl = document.getElementById('settingModalDesc');
      const bodyEl = document.getElementById('settingModalBody');
      const saveBtn = document.getElementById('btnModalSave');
      const cancelBtn = document.getElementById('btnModalCancel');
      if (!overlay || !bodyEl) return;
      if (titleEl) titleEl.textContent = titleText || '';
      if (descEl) descEl.textContent = descText || '';
      const card = document.getElementById('settingEditModalCard');
      if (card) card.classList.add('is-custom-body-modal');
      if (cancelBtn) cancelBtn.style.display = 'none';
      if (saveBtn) saveBtn.style.setProperty('display', 'none', 'important');
      bodyEl.innerHTML = bodyHtml;

      openModalOverlay(overlay);
      window._isSettingModalOpen = true;
      try {
        history.pushState({ modalOpen: true, modalKey }, '', window.location.hash);
        S._settingModalPushed = true;
      } catch (e) {}
    }

export function openDhcpSortModal() {
      const filters = [
        { k: 'all', lbl: 'All Devices' },
        { k: 'online', lbl: 'Online Only' },
        { k: 'offline', lbl: 'Offline Only' }
      ];
      const sorts = [
        { k: 'ip', lbl: 'Default' },
        { k: 'data', lbl: 'Data Consumption' },
        { k: 'name', lbl: 'Name (A - Z)' },
        { k: 'last_seen', lbl: 'Last Seen (Recent)' }
      ];
      const bodyHtml = `
        <div style="display:flex; flex-direction:column; gap:14px;">
          <div>
            <div style="font-size:11px; font-weight:700; color:var(--text-dim); text-transform:uppercase; margin-bottom:8px;">Show Devices</div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${filters.map(f => `
                <button type="button" class="mn-sort-opt ${S.dhcpStatusFilter === f.k ? 'active' : ''}" onclick="setDhcpFilterMode('${f.k}'); closeSettingModal();">
                  <span>${escapeHtml(f.lbl)}</span>
                  <span>${S.dhcpStatusFilter === f.k ? '&#10003;' : ''}</span>
                </button>
              `).join('')}
            </div>
          </div>
          <div>
            <div style="font-size:11px; font-weight:700; color:var(--text-dim); text-transform:uppercase; margin-bottom:8px;">Sort Order</div>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${sorts.map(s => `
                <button type="button" class="mn-sort-opt ${S.clientSortMode === s.k ? 'active' : ''}" onclick="setClientSort('${s.k}'); closeSettingModal();">
                  <span>${escapeHtml(s.lbl)}</span>
                  <span>${S.clientSortMode === s.k ? '&#10003;' : ''}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      `;
      showCustomBodyModal('Filter & Sort Devices', 'Filter connected/offline clients and change list order.', bodyHtml, 'dhcp_sort_filter');
    }

export function onSearchClients(query) {
      S.clientSearchQuery = (query || '').toLowerCase().trim();
      const clearBtn = document.getElementById('dhcpSearchClearBtn');
      if (clearBtn) clearBtn.style.display = S.clientSearchQuery ? 'inline-flex' : 'none';
      updateDhcpSortIndicator();
      renderClientsCards(S.cachedClients);
    }

export function clearDhcpClientSearch() {
      const input = document.getElementById('dhcpClientsSearchInput');
      if (input) {
        input.value = '';
        onSearchClients('');
        input.focus();
      }
    }

export function renderClientsCards(clients) {
      const container = document.getElementById('fullClientsCards');
      if (!container) return;

      const totalCount = (clients || []).length;
      const activeCount = (clients || []).filter(c => c.connected !== false).length;
      const offCount = (clients || []).filter(c => c.connected === false).length;
      const searchInp = document.getElementById('dhcpClientsSearchInput');
      if (searchInp) {
        searchInp.placeholder = `Search (${activeCount} online / ${totalCount} total)...`;
      }

      if (!clients || clients.length === 0) {
        if (!container.dataset._lastHtml) {
          container.innerHTML = '<div style="text-align:center; color:var(--text-dim); padding:30px; font-size:12px;">No clients currently online or cached.</div>';
        }
        return;
      }
      const actEl = document.getElementById('clientActiveCount');
      if (actEl) actEl.innerText = `${activeCount} ACTIVE`;
      const offEl = document.getElementById('clientOfflineCount');
      if (offEl) offEl.innerText = `${offCount} OFFLINE`;
      const blkEl = document.getElementById('clientBlockedCount');
      if (blkEl) blkEl.innerText = `${S.blockedIps.size} BLOCKED`;

      let filtered = [...clients];
      if (S.dhcpStatusFilter === 'online') {
        filtered = filtered.filter(c => S.blockedIps.has(c.ip) || c.blocked || (c.connected !== false && c.status !== 'offline' && c.status !== 'disconnected'));
      } else if (S.dhcpStatusFilter === 'offline') {
        filtered = filtered.filter(c => c.connected === false || c.status === 'offline' || c.status === 'disconnected');
      }
      if (S.clientSearchQuery) {
        filtered = filtered.filter(c => {
          const ip = (c.ip || '').toLowerCase();
          const name = (c.name || '').toLowerCase();
          const mac = (c.mac || '').toLowerCase();
          const port = (c.port || '').toLowerCase();
          return ip.includes(S.clientSearchQuery) || name.includes(S.clientSearchQuery) || mac.includes(S.clientSearchQuery) || port.includes(S.clientSearchQuery);
        });
      }

      if (filtered.length === 0) {
        container.innerHTML = `<div style="text-align:center; color:var(--text-dim); padding:24px; font-size:12px;">No matching clients${S.clientSearchQuery ? ' found for "' + escapeHtml(S.clientSearchQuery) + '"' : ''}.</div>`;
        return;
      }

      let sorted = filtered;
      if (S.clientSortMode === 'data') {
        sorted.sort((a, b) => (b.total_bytes || 0) - (a.total_bytes || 0));
      } else if (S.clientSortMode === 'name') {
        sorted.sort((a, b) => (getClientHostOrDnsName(a) || a.name || a.ip || '').localeCompare(getClientHostOrDnsName(b) || b.name || b.ip || ''));
      } else if (S.clientSortMode === 'last_seen') {
        sorted.sort((a, b) => {
          const aConn = a.connected !== false ? 1 : 0;
          const bConn = b.connected !== false ? 1 : 0;
          if (aConn !== bConn) return bConn - aConn;
          return Number(b.last_seen || 0) - Number(a.last_seen || 0);
        });
      } else if (S.clientSortMode === 'ip') {
        sorted.sort((a, b) => {
          const pa = (a.ip || '').split('.').map(n => parseInt(n, 10) || 0);
          const pb = (b.ip || '').split('.').map(n => parseInt(n, 10) || 0);
          for (let i = 0; i < 4; i++) {
            if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
          }
          return 0;
        });
      } else {
        sorted.sort((a, b) => {
          const aConn = a.connected !== false ? 1 : 0;
          const bConn = b.connected !== false ? 1 : 0;
          if (aConn !== bConn) return bConn - aConn;
          const aT = a.timestamp || a.last_seen || a.time || a.expires || 0;
          const bT = b.timestamp || b.last_seen || b.time || b.expires || 0;
          if (aT && bT && aT !== bT) return bT - aT;
          const pa = parseInt(((a.ip || '').split('.')[3]) || '0', 10);
          const pb = parseInt(((b.ip || '').split('.')[3]) || '0', 10);
          return pb - pa;
        });
      }

      if (window._currentDhcpClientDetail) {
        const curDev = sorted.find(c => c.ip === window._currentDhcpClientDetail);
        if (curDev) {
          const sig = `${curDev.ip}|${curDev.mac || ''}|${curDev.name || ''}|${curDev.hostname || ''}|${curDev.connected !== false}|${curDev.status || ''}|${curDev.port || ''}|${curDev.band || ''}|${curDev.signal || ''}|${curDev.tx_rate || ''}|${curDev.rx_rate || ''}|${curDev.ipv6 || ''}|${curDev.vendor || ''}|${S.blockedIps.has(curDev.ip)}`;
          if (window._dhcpDetailSig !== sig) {
            window._dhcpDetailSig = sig;
            renderDhcpClientDetail(curDev);
          }
        }
      }

      const refEpoch = window._statusEpoch || Math.floor(Date.now() / 1000);
      const viewerIp = String(window._viewerClientIp || '').trim();

      const renderClientRow = (c) => {
        const statusInfo = getClientStatusInfo(c);
        const hostName = getClientHostOrDnsName(c);
        const isClientBlocked = statusInfo.status === 'Blocked';
        const isOffline = (c.connected === false || c.status === 'offline' || c.status === 'disconnected');
        const dotCls = isClientBlocked ? 'is-blocked' : (isOffline ? 'is-offline' : 'is-online');
        const mainTitle = hostName || c.ip || '--';
        const titleRowHtml = `
          <div class="setting-label-bold" style="font-size:13.5px; line-height:1.25; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(mainTitle)}</div>`;
        const ipSubHtml = hostName
          ? `<div style="font-size:11.5px; font-family:var(--font-mono); color:var(--text-muted); line-height:1.3;">${escapeHtml(c.ip || '--')}</div>`
          : '';

        const { label: vendorLabel, iconHtml: listVendorIconHtml } = getClientVendorBadge(c, 26);
        const metaLine = isOffline
          ? `${escapeHtml(vendorLabel)} &bull; <span style="font-family:var(--font-mono);">${escapeHtml(formatLastSeen(c.last_seen, refEpoch))}</span>`
          : escapeHtml(vendorLabel);
        const vendorRowHtml = `<div class="dm-vendor-line dm-list-vendor-txt"><span>${metaLine}</span></div>`;

        const v6List = Array.isArray(c.ipv6_list) && c.ipv6_list.length ? c.ipv6_list : (c.ipv6 ? [c.ipv6] : []);
        const hasV6 = Boolean(c.ipv6 || v6List.length > 0);
        const isGateway = (typeof isGatewayDevice === 'function') ? isGatewayDevice(c) : Boolean(c.is_self);
        const isScanner = Boolean(viewerIp && c.ip === viewerIp);
        const hasWeb = Boolean(c.cap_web);
        const hasBonjour = Boolean(c.cap_mdns);
        const hasUpnp = Boolean(c.cap_upnp);
        const hasPing = Boolean(c.cap_ping);

        const capPills = [];
        const connInfo = getClientConnInfo(c);
        connInfo.pills.forEach(p => capPills.push(p));
        const _capPill = (key, title) => {
          const it = S.DHCP_INDICATOR_LEGEND.find(x => x.key === key);
          if (!it) return '';
          return `<span class="client-cap-pill ${it.cls}" title="${title || it.short}">${it.iconSvg || it.code}</span>`;
        };
        if (isGateway) capPills.push(_capPill('g', 'Gateway'));
        if (isScanner) capPills.push(_capPill('s', 'Scanning'));
        if (hasWeb) capPills.push(_capPill('w', 'Website'));
        if (hasBonjour) capPills.push(_capPill('b', 'Bonjour'));
        if (hasUpnp) capPills.push(_capPill('u', 'UPnP'));
        if (hasV6) capPills.push(_capPill('6', 'IPv6'));
        if (hasPing) capPills.push(_capPill('p', 'Pingable'));

        const rightCapsHtml = capPills.length > 0
          ? `<div class="client-caps-row dm-caps-right${isOffline ? ' is-offline-dim' : ''}">${capPills.join('')}</div>`
          : '';

        return `
          <div class="setting-row-item setting-clickable-row" data-ip="${escapeHtml(c.ip)}" onclick="openDhcpClientDetail(this.dataset.ip)" style="cursor:pointer; display:flex; align-items:center; gap:11px;">
            <div class="dm-list-ico-box" aria-hidden="true">
              ${listVendorIconHtml}
              <span class="dm-ico-status-dot ${dotCls}" title="${escapeHtml(statusInfo.status)}"></span>
            </div>
            <div class="setting-label-col" style="flex:1; min-width:0; display:flex; flex-direction:column; gap:1px;">
              ${titleRowHtml}
              ${ipSubHtml}
              ${vendorRowHtml}
            </div>
            <div class="setting-arrow-col dm-right-stack" style="padding-left:6px; min-width:0;">
              <div class="dm-right-top">
                ${isClientBlocked ? `<button type="button" class="mh-btn btn-sm" data-ip="${escapeHtml(c.ip)}" data-mac="${escapeHtml(c.mac)}" onclick="event.stopPropagation(); unblockDevice(this.dataset.ip, this.dataset.mac);" style="background:#ef4444; color:#fff; font-weight:700; font-size:10.5px; padding:3px 9px; border-radius:999px;">Unblock</button>` : ''}
                <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
              </div>
              ${rightCapsHtml}
            </div>
          </div>
        `;
      };

      const useStatusGroups = (window._dhcpGroupStatus !== false);
      let nextListHtml = '';
      if (useStatusGroups) {
        const isDevBlocked = (c) => (getClientStatusInfo(c).status === 'Blocked');
        const isDevOffline = (c) => (c.connected === false || c.status === 'offline' || c.status === 'disconnected');
        const onlineList = sorted.filter(c => !isDevBlocked(c) && !isDevOffline(c));
        const blockedList = sorted.filter(c => isDevBlocked(c));
        const offlineList = sorted.filter(c => !isDevBlocked(c) && isDevOffline(c));
        const groups = [
          { key: 'online', label: 'Online', list: onlineList },
          { key: 'blocked', label: 'Blocked', list: blockedList },
          { key: 'offline', label: 'Offline', list: offlineList }
        ].filter(g => g.list.length > 0);
        nextListHtml = groups.map((g) => {
          return `<div class="mn-notif-day-section"><div class="dm-group-hdr-wrap"><div class="dm-group-header"><span class="dm-group-title">${g.label}</span><span class="dm-group-count">${g.list.length}</span></div></div><div class="dm-group-list">${g.list.map(renderClientRow).join('')}</div></div>`;
        }).join('');
      } else {
        const grpLbl = S.dhcpStatusFilter === 'online' ? 'Online Devices' : (S.dhcpStatusFilter === 'offline' ? 'Offline Devices' : 'All Devices');
        nextListHtml = `<div class="mn-notif-day-section"><div class="dm-group-hdr-wrap"><div class="dm-group-header"><span class="dm-group-title">${grpLbl}</span><span class="dm-group-count">${sorted.length}</span></div></div><div class="dm-group-list">${sorted.map(renderClientRow).join('')}</div></div>`;
      }
      // Avoid rewriting identical HTML on background polls (prevents scroll jump back to top).
      if (container.dataset._lastHtml !== nextListHtml) {
        const tabSet = document.getElementById('tabSettings');
        const prevTabTop = tabSet ? tabSet.scrollTop : 0;
        const prevWinTop = window.scrollY || document.documentElement.scrollTop || 0;
        container.dataset._lastHtml = nextListHtml;
        container.innerHTML = nextListHtml;
        if (prevTabTop > 0 && tabSet) {
          try { tabSet.scrollTo({ top: prevTabTop, behavior: 'instant' }); } catch (e) { tabSet.scrollTop = prevTabTop; }
        }
        if (prevWinTop > 0) {
          try { window.scrollTo({ top: prevWinTop, behavior: 'instant' }); } catch (e) { window.scrollTo(0, prevWinTop); }
        }
      }
    }

export function isRandomizedMac(mac) {
      const m = String(mac || '').trim().toLowerCase();
      if (!/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(m)) return false;
      return (parseInt(m.slice(0, 2), 16) & 0x02) !== 0;
    }

export function getVendorDomainFromName(vendor) {
      const low = String(vendor || '').trim().toLowerCase();
      if (!low || low === 'n/a' || low === 'maxnet') return '';
      for (const [needle, dom] of S._DM_VENDOR_DOMAINS) {
        if (low.includes(needle)) return dom;
      }
      return '';
    }

export function getClientVendorBadge(c, size = 16) {
      let rawVendor = (c && c.vendor ? String(c.vendor) : '').trim();
      const isGw = (typeof isGatewayDevice === 'function') ? isGatewayDevice(c) : Boolean(c && c.is_self);
      if (isGw || rawVendor.toUpperCase() === 'MAXNET') {
        return {
          label: 'MAXNET',
          domain: '',
          iconHtml: `<span class="dm-vendor-ico is-fallback is-brand" style="width:${size}px;height:${size}px;">${S._DM_MAXNET_LOGO_SVG}</span>`
        };
      }
      const isEmpty = !rawVendor
        || rawVendor === 'NULL'
        || rawVendor.toUpperCase() === 'N/A'
        || /unknown|random|private|standard network device/i.test(rawVendor);
      const isRand = Boolean((c && c.mac_randomized) || (c && isRandomizedMac(c.mac)));
      const label = (isEmpty || isRand) ? 'N/A' : rawVendor;
      const dom = label !== 'N/A' ? getVendorDomainFromName(label) : '';
      if (!dom) {
        return {
          label,
          domain: '',
          iconHtml: `<span class="dm-vendor-ico is-fallback" style="width:${size}px;height:${size}px;">${S._DM_DEFAULT_DEV_SVG}</span>`
        };
      }
      const favUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=64`;
      return {
        label,
        domain: dom,
        iconHtml: `<span class="dm-vendor-ico" style="width:${size}px;height:${size}px;" title="${escapeHtml(label)}"><img src="${favUrl}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('is-fallback')">${S._DM_DEFAULT_DEV_SVG}</span>`
      };
    }

export function _fmtDmConnDuration(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      if (!s) return '';
      if (s < 60) return `${s}s`;
      const m = Math.floor(s / 60);
      if (m < 60) return `${m}m`;
      const h = Math.floor(m / 60);
      if (h < 24) return `${h}h ${m % 60}m`;
      return `${Math.floor(h / 24)}d ${h % 24}h`;
    }

export function getClientHostOrDnsName(c) {
      if (!c) return '';
      const candidates = [c.name, c.dns_name, c.mdns, c.netbios, c.llmnr];
      for (const val of candidates) {
        if (!val) continue;
        const s = String(val).trim();
        if (s === '*' || s === '?' || s === 'NULL' || s.toLowerCase() === 'device' || s.toLowerCase() === 'unknown' || s === c.ip || s === `${c.ip}.lan` || s === `${c.ip}.local`) {
          continue;
        }
        return s;
      }
      return '';
    }

export function getClientStatusInfo(c) {
      if (!c) return { status: 'Offline', color: '#71717a', glow: 'rgba(113,113,122,0.3)' };
      const isBlocked = S.blockedIps.has(c.ip) || c.blocked;
      if (isBlocked) {
        return { status: 'Blocked', color: '#ef4444', glow: 'rgba(239,68,68,0.4)' };
      }
      if (c.status === 'conflict' || c.conflict) {
        return { status: 'Conflict', color: '#a855f7', glow: 'rgba(168,85,247,0.4)' };
      }
      if (c.is_static || c.is_reserved || c.reserved || (window._staticLeases && window._staticLeases.some(l => l.ip === c.ip || (l.mac && c.mac && l.mac.toLowerCase() === c.mac.toLowerCase())))) {
        return { status: 'Reserved', color: '#3b82f6', glow: 'rgba(59,130,246,0.4)' };
      }
      if (c.status === 'renewing' || c.renewing) {
        return { status: 'Renewing', color: '#f97316', glow: 'rgba(249,115,22,0.4)' };
      }
      if (c.status === 'requesting' || c.requesting) {
        return { status: 'Requesting', color: '#eab308', glow: 'rgba(234,179,8,0.4)' };
      }
      if (c.connected === false || c.status === 'offline') {
        return { status: 'Offline', color: '#71717a', glow: 'rgba(113,113,122,0.3)' };
      }
      return { status: 'Online', color: '#10b981', glow: 'rgba(16,185,129,0.4)' };
    }

export function isGatewayDevice(c) {
      if (!c) return false;
      const curLan = (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || window.location.hostname || '10.0.0.1';
      const clients = (window._lastDataCache && Array.isArray(window._lastDataCache.clients)) ? window._lastDataCache.clients : S.cachedClients;
      const gatewayClient = clients.find(item => item && (item.is_self || (item.port && item.port.toLowerCase().includes('local'))));
      const gatewayMac = (gatewayClient && gatewayClient.mac) ? gatewayClient.mac.toLowerCase() : '';

      if (c.is_self) return true;
      if (c.ip && (c.ip === curLan || c.ip === window.location.hostname || c.ip === '127.0.0.1' || (gatewayClient && c.ip === gatewayClient.ip))) return true;
      if (c.mac && gatewayMac && c.mac.toLowerCase() === gatewayMac) return true;
      if (c.port && c.port.toLowerCase().includes('local')) return true;
      if (c.name && c.name.toLowerCase().includes('gateway (host)')) return true;
      return false;
    }

export function getClientConnInfo(c) {
      const portStr = String((c && c.port) || '').trim();
      const portLow = portStr.toLowerCase();
      const connLow = String((c && c.conn_type) || '').toLowerCase();
      const roleLow = String((c && (c.ap_role || c.role)) || '').toLowerCase();
      const apId = String((c && c.ap_id) || '').trim().toLowerCase();
      const hostLow = String((c && (c.hostname || c.name)) || '').toLowerCase();

      const isSelfLocal = portLow.includes('local') || Boolean(c && c.is_self);
      const isMesh = !isSelfLocal && (
        Boolean(apId && apId !== 'root') ||
        roleLow.includes('mesh') || roleLow.includes('repeater') ||
        portLow.includes('mesh') || portLow.includes('node') || portLow.includes('repeater') ||
        Boolean(c && c.is_mesh) || Boolean(c && c.via_mesh) ||
        /maxnet[-_\s]?(node|mesh|ap|rep)|mesh[-_\s]?node/.test(hostLow)
      );
      const hasWifiSignal = Boolean(
        (c && c.is_wifi) || (c && c.band) || (c && c.ssid) ||
        (c && c.signal && Number(c.signal) < 0) ||
        /wi-?fi|wlan|wireless|2\.4|5\s?g|ghz|radio/.test(portLow) ||
        /wi-?fi|wlan|wireless|2\.4|5\s?g|ghz/.test(connLow)
      );
      const hasLanHint = Boolean(
        (c && c.is_lan) ||
        /\blan\b|\beth|wired|rj45|port\s*\d|switch/.test(portLow) ||
        /\blan\b|\beth|wired/.test(connLow)
      );
      const isWifi = !isSelfLocal && hasWifiSignal;
      const isLan = !isSelfLocal && (!isWifi || (isMesh && hasLanHint)) && (hasLanHint || (!isWifi && portStr !== ''));

      const pills = [];
      if (isMesh) pills.push(`<span class="client-cap-pill client-cap-mesh" title="Connected via Mesh Node">${S._DM_CONN_SVG.mesh}</span>`);
      if (isWifi) pills.push(`<span class="client-cap-pill client-cap-wifi" title="Wi-Fi Connection">${S._DM_CONN_SVG.wifi}</span>`);
      if (isLan)  pills.push(`<span class="client-cap-pill client-cap-lan" title="LAN / Wired Connection">${S._DM_CONN_SVG.lan}</span>`);

      let srcLabel = 'Main Router';
      if (isSelfLocal) {
        srcLabel = 'Router (Local)';
      } else if (isMesh) {
        const lookup = (typeof _buildMeshNodeLookup === 'function') ? _buildMeshNodeLookup() : { byId: new Map(), byIp: new Map(), byMac: new Map() };
        const mInfo = (apId && lookup.byId.get(apId)) || (c.ap_ip && lookup.byIp.get(String(c.ap_ip))) || (c.mac && lookup.byMac.get(String(c.mac).toUpperCase()));
        srcLabel = mInfo ? mInfo.label : (c.ap_name || 'Mesh Node');
      } else if (portStr && !/^wifi$/i.test(portStr)) {
        srcLabel = portStr;
      }

      const modeIcons = [
        isMesh ? S._DM_CONN_SVG.mesh : '',
        isWifi ? S._DM_CONN_SVG.wifi : '',
        isLan  ? S._DM_CONN_SVG.lan  : ''
      ].filter(Boolean).join('');
      const cls = isMesh ? 'is-mesh' : (isWifi ? 'is-wifi' : (isLan ? 'is-lan' : ''));
      const modeText = isMesh && isLan ? 'Mesh + LAN' : (isMesh && isWifi ? 'Mesh + Wi-Fi' : (isMesh ? 'Mesh' : (isWifi ? 'Wi-Fi' : (isLan ? 'LAN' : 'LAN'))));
      return { isWifi, isLan, isMesh, pills, srcLabel, modeText, modeIcons, cls };
    }

export function closeDhcpIndicatorTooltip() {
      const tip = document.getElementById('dhcpIndicatorTooltip');
      if (tip) {
        tip.classList.remove('is-open');
        clearTimeout(tip._closeTimer);
        tip._closeTimer = setTimeout(() => {
          if (!tip.classList.contains('is-open')) tip.style.display = 'none';
        }, 210);
      }
    }

export function toggleDhcpIndicatorTooltip(ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      const tip = document.getElementById('dhcpIndicatorTooltip');
      if (!tip) return;
      const isOpen = tip.classList.contains('is-open');
      if (isOpen) {
        closeDhcpIndicatorTooltip();
        return;
      }
      clearTimeout(tip._closeTimer);
      tip.innerHTML = `
        <div class="dhcp-ind-tooltip-title">Client Indicators</div>
        ${S.DHCP_INDICATOR_LEGEND.map(item => `
          <div class="dhcp-ind-tooltip-row">
            <span class="client-cap-pill ${item.cls}" style="margin-top:2px; flex-shrink:0;">${item.iconSvg || item.code}</span>
            <span><strong>${escapeHtml(item.name)}:</strong> ${escapeHtml(item.desc)}</span>
          </div>
        `).join('')}
      `;
      tip.style.display = 'flex';
      void tip.offsetWidth;
      requestAnimationFrame(() => tip.classList.add('is-open'));
    }

export function getMaxnetLoaderHtml(label = 'Loading...') {
      return `<div class="mn-center-loader" role="status" aria-live="polite">
        <svg class="maxnet-router-mark mn-loader-mark" viewBox="85 50 310 245" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <g class="router-m-group">
            <g fill="none" stroke-linecap="round">
              <circle class="wifi-dot mono-fill" cx="240" cy="144" r="6" />
              <path class="wifi-arc-1 mono-stroke" d="M 223 127 A 24 24 0 0 1 257 127" stroke-width="6.5" />
              <path class="wifi-arc-2 mono-stroke" d="M 210 114 A 42 42 0 0 1 270 114" stroke-width="6.5" />
            </g>
            <rect class="mono-fill" x="126" y="56" width="17" height="48" rx="8.5" transform="rotate(-9 134.5 104)" />
            <rect class="mono-fill" x="337" y="56" width="17" height="48" rx="8.5" transform="rotate(9 345.5 104)" />
            <path class="mono-fill" d="M 102 108 L 150 108 L 240 198 L 330 108 L 378 108 L 378 232 L 332 232 L 332 162 L 240 244 L 148 162 L 148 232 L 102 232 Z" />
            <rect class="mono-fill" x="94" y="244" width="292" height="38" rx="19" />
            <circle class="cutout-fill led-1" cx="314" cy="263" r="3" />
            <circle class="cutout-fill led-2" cx="328" cy="263" r="3" />
            <circle class="cutout-fill led-pwr" cx="352" cy="263" r="4.5" />
          </g>
        </svg>
        <span class="mn-loader-text">${escapeHtml(label)}</span>
      </div>`;
    }

export function getMaxnetLoadErrorHtml(message = 'Something went wrong', retryOnClick = '') {
      const retryBtn = retryOnClick
        ? `<button type="button" class="mn-load-retry-btn" onclick="${escapeHtml(retryOnClick)}">Retry</button>`
        : '';
      return `<div class="mn-load-error" role="alert">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        <span>${escapeHtml(message)}</span>
        ${retryBtn}
      </div>`;
    }

export function setGroupLoadingState(target, state, opts = {}) {
      const el = typeof target === 'string' ? document.getElementById(target) : target;
      if (!el) return;
      if (state === 'loading') {
        el.innerHTML = getMaxnetLoaderHtml(opts.label || 'Loading...');
        el.classList.remove('mn-reveal-enter');
      } else if (state === 'error') {
        el.innerHTML = getMaxnetLoadErrorHtml(opts.message || 'Something went wrong', opts.retryOnClick || '');
        el.classList.remove('mn-reveal-enter');
      } else if (state === 'loaded') {
        const html = opts.html !== undefined ? String(opts.html) : '';
        el.innerHTML = `<div class="mn-group-reveal"><div class="mn-group-reveal-inner">${html}</div></div>`;
        const wrap = el.firstElementChild;
        if (wrap) {
          requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('is-open')));
        }
      }
    }

export function toggleDhcpMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('dhcpMoreMenuDropdown');
      const btn = document.getElementById('dhcpMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display !== 'flex';
      if (open) {
        const sOff = document.getElementById('dhcpMenuShowOffline');
        if (sOff) sOff.checked = (S.dhcpStatusFilter !== 'online');
        const sGrp = document.getElementById('dhcpMenuGroupStatus');
        if (sGrp) sGrp.checked = (window._dhcpGroupStatus !== false);
        const sAut = document.getElementById('dhcpMenuAutoRefresh');
        if (sAut) sAut.checked = (window._dhcpAutoRefresh !== false);
        renderDmDefaultProfileBanner();
      }
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeDhcpMoreMenu() {
      const dd = document.getElementById('dhcpMoreMenuDropdown');
      const btn = document.getElementById('dhcpMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function toggleDmDetailMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('dmDetailMoreMenuDropdown');
      const btn = document.getElementById('dmDetailMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display !== 'flex';
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeDmDetailMoreMenu() {
      const dd = document.getElementById('dmDetailMoreMenuDropdown');
      const btn = document.getElementById('dmDetailMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function _dmFormatScheduleText(days, startTime, endTime, always) {
      if (always) return 'Always blocked';
      const ds = Array.isArray(days) ? days.filter(d => d >= 1 && d <= 7).sort((a, b) => a - b) : [];
      const dayTxt = (!ds.length || ds.length === 7)
        ? 'Every day'
        : (ds.join(',') === '1,2,3,4,5' ? 'Mon-Fri' : (ds.join(',') === '6,7' ? 'Weekends' : ds.map(d => S._DM_DAY_SHORT[d]).join(', ')));
      const tmTxt = (startTime && endTime) ? `${startTime}–${endTime}` : 'All day';
      return `${dayTxt} · ${tmTxt}`;
    }

export function _dmRecordDeviceSample(c) {
      if (!c || !c.ip) return [];
      const rx = Math.max(0, Number(c.rx_bytes) || 0);
      const tx = Math.max(0, Number(c.tx_bytes) || 0);
      const now = Date.now();
      const arr = window._dmDevSamples[c.ip] || [];
      const prev = arr.length ? arr[arr.length - 1] : null;
      if (!prev || now - prev.ts >= 1500 || prev.rx !== rx || prev.tx !== tx) {
        const dt = prev ? Math.max(1, (now - prev.ts) / 1000) : 1;
        const dRx = prev ? Math.max(0, (rx - prev.rx) / dt) : 0;
        const dTx = prev ? Math.max(0, (tx - prev.tx) / dt) : 0;
        arr.push({ ts: now, rx, tx, dRx, dTx });
        if (arr.length > 24) arr.shift();
        window._dmDevSamples[c.ip] = arr;
      }
      return arr;
    }

export function _dmBuildTrafficGraphSvg(c) {
      const samples = _dmRecordDeviceSample(c);
      const rxTot = Math.max(0, Number(c.rx_bytes) || 0);
      const txTot = Math.max(0, Number(c.tx_bytes) || 0);
      const sum = Math.max(1, rxTot + txTot);
      const rxPct = Math.round((rxTot / sum) * 100);
      const txPct = 100 - rxPct;
      if (samples.length < 3) {
        return `
          <div style="display:flex; flex-direction:column; gap:7px; padding:4px 0 2px;">
            <div style="height:10px; border-radius:999px; background:rgba(148,163,184,0.12); overflow:hidden; display:flex;">
              <div style="width:${rxPct}%; background:#38bdf8;"></div>
              <div style="width:${txPct}%; background:#a855f7;"></div>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:10.5px; font-family:var(--font-mono); color:var(--text-dim);">
              <span>DL ${rxPct}% (${fmtBytes(rxTot)})</span>
              <span>UL ${txPct}% (${fmtBytes(txTot)})</span>
            </div>
          </div>`;
      }
      const W = 320, H = 82, padT = 8, padB = 8;
      const plot = samples.slice(1);
      const maxVal = Math.max(1024, ...plot.map(p => Math.max(p.dRx, p.dTx)));
      const step = plot.length > 1 ? (W / (plot.length - 1)) : W;
      const yOf = (v) => padT + (H - padT - padB) * (1 - Math.min(1, v / maxVal));
      const rxPts = plot.map((p, i) => `${(i * step).toFixed(1)},${yOf(p.dRx).toFixed(1)}`).join(' ');
      const txPts = plot.map((p, i) => `${(i * step).toFixed(1)},${yOf(p.dTx).toFixed(1)}`).join(' ');
      const rxArea = `M0,${H - padB} L${rxPts.replace(/ /g, ' L')} L${W},${H - padB} Z`;
      const grid = [0, 0.5, 1].map(f => {
        const y = (padT + (H - padT - padB) * (1 - f)).toFixed(1);
        return `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="rgba(148,163,184,0.14)"/>`;
      }).join('');
      return `
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%; height:82px; display:block;">
          ${grid}
          <path d="${rxArea}" fill="#38bdf8" fill-opacity="0.14"/>
          <polyline points="${rxPts}" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          <polyline points="${txPts}" fill="none" stroke="#a855f7" stroke-width="1.6" stroke-dasharray="3 2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <div style="display:flex; justify-content:space-between; font-size:10px; font-family:var(--font-mono); color:var(--text-dim);">
          <span>Peak ${fmtBytes(maxVal)}/s</span>
          <span>Live (${plot.length} samples)</span>
        </div>`;
    }

export function openDhcpSubView(sub, pushHistory = true) {
      if (!window._currentDhcpClientDetail) return;
      const valid = ['internet', 'sites', 'ports'].includes(sub) ? sub : null;
      window._currentDhcpSubView = valid;
      closeDmDetailMoreMenu();
      const ip = window._currentDhcpClientDetail;
      const client = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      renderDhcpClientDetail(client);
      const resetScroll = () => {
        const ts = document.getElementById('tabSettings');
        const pv = document.getElementById('settingsDetailPageView');
        if (ts) ts.scrollTop = 0;
        if (pv) pv.scrollTop = 0;
        window.scrollTo({ top: 0, behavior: 'instant' });
      };
      resetScroll();
      requestAnimationFrame(resetScroll);
      if (pushHistory && valid) {
        try {
          history.pushState({ tab: 'settings', page: 'dhcp-client-sub', clientIp: ip, sub: valid }, '', `#setting=acc-lan-clients&client=${encodeURIComponent(ip)}&sub=${encodeURIComponent(valid)}`);
        } catch (e) {}
      }
    }

export function closeDhcpSubView(triggerHistoryBack = true) {
      if (!window._currentDhcpSubView) return;
      window._currentDhcpSubView = null;
      window._dmSiteSchedEditId = null;
      const ip = window._currentDhcpClientDetail;
      const client = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      renderDhcpClientDetail(client);
      if (triggerHistoryBack && window.location.hash.includes('&sub=')) {
        _safePopHistory(['dhcp-client-sub'], '#setting=acc-lan-clients&client=' + encodeURIComponent(ip || ''), { tab: 'settings', page: 'dhcp-client-detail', clientIp: ip || '' });
      }
    }

export function toggleDhcpShowOffline(show) {
      S.dhcpStatusFilter = show ? 'all' : 'online';
      updateDhcpSortIndicator();
      const box = document.getElementById('fullClientsCards');
      if (box) delete box.dataset._lastHtml;
      renderClientsCards(S.cachedClients);
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function toggleDhcpGroupStatus(on) {
      window._dhcpGroupStatus = !!on;
      const box = document.getElementById('fullClientsCards');
      if (box) delete box.dataset._lastHtml;
      renderClientsCards(S.cachedClients);
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function toggleDhcpAutoRefresh(on) {
      window._dhcpAutoRefresh = !!on;
      if (typeof showToast === 'function') showToast(on ? 'Auto-refresh enabled' : 'Auto-refresh paused', 'info');
    }

export function openDeviceTrafficInSettings(ip, tab = 'connections') {
      if (!ip) return;
      const targetTab = (tab === 'sites' || tab === 'dns' || tab === 'insights') ? tab : 'connections';
      window._trafficSitesDeviceIP = ip;
      window._currentDhcpClientDetail = null;
      window._dhcpDetailSig = '';
      const listView = document.getElementById('dhcpClientsListView');
      const detailView = document.getElementById('dhcpClientDetailView');
      if (detailView) detailView.style.display = 'none';
      if (listView) listView.style.display = 'flex';
      openSettingPage('acc-live-traffic', true);
      setTimeout(() => {
        const inp = document.getElementById('settingsTrafficSearch');
        if (inp) inp.value = ip;
        if (typeof expandTrafficTopSearch === 'function') expandTrafficTopSearch();
        if (typeof switchTrafficSubTab === 'function') switchTrafficSubTab(targetTab);
        if (typeof renderSettingsTrafficList === 'function') renderSettingsTrafficList(true);
      }, 120);
    }

export function renderDmPortsList(ip, ports, scannedAt) {
      const box = document.getElementById('dmOpenPortsContainer');
      const meta = document.getElementById('dmPortsMetaTxt');
      if (meta) {
        meta.textContent = ports ? `${ports.length} open${scannedAt ? ' · Scanned' : ''}` : 'Not scanned yet';
      }
      if (!box) return;
      if (!ports) {
        box.innerHTML = `<div class="setting-row-item"><span class="setting-label-sub" style="margin:0;">Tap <b>Scan Now</b> to run a diagnostic TCP port scan on ${escapeHtml(ip)}.</span></div>`;
        return;
      }
      if (!ports.length) {
        box.innerHTML = `<div class="setting-row-item"><span class="setting-label-sub" style="margin:0;">No common TCP ports open on ${escapeHtml(ip)}.</span></div>`;
        return;
      }
      box.innerHTML = ports.map(p => `
        <div class="dm-port-row">
          <div style="display:flex; align-items:center; gap:10px; min-width:0;">
            <span class="dm-port-badge">${Number(p.port)}</span>
            <div class="setting-label-col">
              <span class="setting-label-bold">${escapeHtml(p.service || 'Service')}</span>
              <span class="setting-label-sub">${p.is_web ? escapeHtml(p.url) : 'TCP service listening'}</span>
            </div>
          </div>
          ${p.is_web && p.url && safeHttpUrl(p.url) ? `
            <a class="dm-ext-link-btn" href="${escapeHtml(safeHttpUrl(p.url))}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHtml(p.url)} in new tab" aria-label="Open port ${Number(p.port)} in new tab">
              <svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            </a>
          ` : `<span class="svc-state-pill is-boot">OPEN</span>`}
        </div>
      `).join('');
    }

export async function loadDeviceOpenPorts(ip, force = false) {
      const box = document.getElementById('dmOpenPortsContainer');
      if (!box || !ip) return;
      box.innerHTML = getMaxnetLoaderHtml('Scanning ports...');
      try {
        const res = await apiFetch(`/api/device-ports?ip=${encodeURIComponent(ip)}${force ? '&refresh=1' : ''}`);
        const d = await res.json();
        if (window._currentDhcpClientDetail !== ip) return;
        const ports = (d && d.status === 'ok' && Array.isArray(d.ports)) ? d.ports : [];
        window._dmPortCache[ip] = { ports, scannedAt: d?.scanned_at || Math.floor(Date.now() / 1000) };
        if (window._currentDhcpSubView === 'ports') {
          renderDmPortsList(ip, ports, window._dmPortCache[ip].scannedAt);
        }
      } catch (e) {
        if (box) box.innerHTML = `<div class="setting-row-item"><span class="setting-label-sub" style="margin:0;">Port scan unavailable for this device.</span></div>`;
      }
    }

export async function loadDeviceControlMeta(ip, mac) {
      try {
        const [rBlk, rSch] = await Promise.all([
          apiFetch(`/api/device-blocks?ip=${encodeURIComponent(ip || '')}&mac=${encodeURIComponent(mac || '')}`).then(r => r.json()).catch(() => null),
          apiFetch(`/api/device-internet-schedule?ip=${encodeURIComponent(ip || '')}&mac=${encodeURIComponent(mac || '')}`).then(r => r.json()).catch(() => null)
        ]);
        if (window._currentDhcpClientDetail !== ip) return;
        const rules = (rBlk && Array.isArray(rBlk.rules)) ? rBlk.rules : [];
        window._dmSiteRulesCache = rules;
        window._dmNetSchedCache = (rSch && rSch.status === 'ok') ? (rSch.schedule || null) : null;

        const netSub = document.getElementById('dmCtrlInternetSub');
        if (netSub) {
          const isBlk = S.blockedIps.has(ip);
          const sc = window._dmNetSchedCache;
          if (sc && sc.enabled && sc.mode === 'until' && sc.until_ts) {
            const mins = Math.max(0, Math.round((sc.until_ts * 1000 - Date.now()) / 60000));
            netSub.innerHTML = `<span class="dm-clock-pill">${S._DM_CLOCK_SVG}Blocked · ${mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm'} left</span>`;
          } else if (sc && sc.enabled && sc.mode === 'schedule') {
            netSub.innerHTML = `<span class="dm-clock-pill">${S._DM_CLOCK_SVG}${escapeHtml(_dmFormatScheduleText(sc.days, sc.start_time, sc.end_time, false))}</span>`;
          } else {
            netSub.textContent = isBlk ? 'Blocked permanently' : 'Allowed · Tap to block or schedule';
          }
        }
        const siteSub = document.getElementById('dmCtrlSitesSub');
        if (siteSub) {
          if (!rules.length) {
            siteSub.textContent = 'No sites blocked';
          } else {
            const hasSched = rules.some(x => !x.always);
            siteSub.innerHTML = hasSched
              ? `${rules.length} site${rules.length === 1 ? '' : 's'} &nbsp;<span class="dm-clock-pill">${S._DM_CLOCK_SVG}Scheduled</span>`
              : `${rules.length} site${rules.length === 1 ? '' : 's'} blocked`;
          }
        }
        if (window._currentDhcpSubView === 'sites') renderDmSiteBlocksList(ip, mac);
        if (window._currentDhcpSubView === 'internet') renderDmNetSchedCard(ip, mac);
      } catch (e) {}
    }

export function _dmDayChipsHtml(selectedDays, handlerName) {
      const sel = new Set((Array.isArray(selectedDays) && selectedDays.length) ? selectedDays : [1, 2, 3, 4, 5, 6, 7]);
      return `<div class="dm-day-row">${S._DM_DAY_LABELS.map((lbl, i) => {
        const d = i + 1;
        return `<button type="button" class="dm-day-chip ${sel.has(d) ? 'is-active' : ''}" onclick="${handlerName}(${d})">${lbl}</button>`;
      }).join('')}</div>`;
    }

export function renderDmNetSchedCard(ip, mac) {
      const box = document.getElementById('dmNetSchedContainer');
      if (!box) return;
      const sc = window._dmNetSchedDraft || window._dmNetSchedCache || { enabled: false, mode: 'always', days: [1,2,3,4,5,6,7], start_time: '22:00', end_time: '06:00' };
      const mode = sc.mode || 'always';
      let extra = '';
      if (mode === 'until') {
        extra = `
          <div class="dm-dur-row">
            <button type="button" class="dm-action-btn" onclick="applyDmInternetTempBlock(30)">30 min</button>
            <button type="button" class="dm-action-btn" onclick="applyDmInternetTempBlock(60)">1 hour</button>
            <button type="button" class="dm-action-btn" onclick="applyDmInternetTempBlock(120)">2 hours</button>
            <button type="button" class="dm-action-btn" onclick="applyDmInternetTempBlock('6am')">Until 6 AM</button>
          </div>`;
      } else if (mode === 'schedule') {
        extra = `
          ${_dmDayChipsHtml(sc.days, 'toggleDmNetSchedDay')}
          <div class="dm-time-pair">
            <div class="dm-time-field"><label>Start</label><input type="time" id="dmNetStartTime" value="${escapeHtml(sc.start_time || '22:00')}"></div>
            <div class="dm-time-field"><label>End</label><input type="time" id="dmNetEndTime" value="${escapeHtml(sc.end_time || '06:00')}"></div>
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="dm-action-btn" style="flex:1; justify-content:center; border-color:rgba(56,189,248,0.45); color:#38bdf8;" onclick="saveDmInternetSchedule()">Save Schedule</button>
            <button type="button" class="dm-action-btn" onclick="clearDmInternetSchedule()">Clear</button>
          </div>`;
      } else {
        extra = `<div class="setting-label-sub" style="margin:0;">Use the toggle above to block or unblock internet permanently.</div>`;
      }
      const statusLine = (window._dmNetSchedCache && window._dmNetSchedCache.enabled)
        ? (window._dmNetSchedCache.mode === 'until'
          ? `Active timer until ${new Date(window._dmNetSchedCache.until_ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : (window._dmNetSchedCache.mode === 'schedule'
            ? `Schedule: ${_dmFormatScheduleText(window._dmNetSchedCache.days, window._dmNetSchedCache.start_time, window._dmNetSchedCache.end_time, false)}`
            : 'Permanent block active'))
        : 'No active timer or schedule';
      box.innerHTML = `
        <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <span class="setting-label-bold">Block Mode</span>
            <span class="dm-clock-pill">${S._DM_CLOCK_SVG}${escapeHtml(statusLine)}</span>
          </div>
          <div class="dm-mode-seg">
            <button type="button" class="${mode === 'always' ? 'is-active' : ''}" onclick="setDmNetSchedMode('always')">Permanent</button>
            <button type="button" class="${mode === 'until' ? 'is-active' : ''}" onclick="setDmNetSchedMode('until')">Timer</button>
            <button type="button" class="${mode === 'schedule' ? 'is-active' : ''}" onclick="setDmNetSchedMode('schedule')">Schedule</button>
          </div>
          ${extra}
        </div>`;
    }

export function setDmNetSchedMode(mode) {
      const base = window._dmNetSchedDraft || { ...(window._dmNetSchedCache || {}), days: [1,2,3,4,5,6,7], start_time: '22:00', end_time: '06:00' };
      base.mode = mode;
      window._dmNetSchedDraft = base;
      const ip = window._currentDhcpClientDetail;
      const c = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      renderDmNetSchedCard(ip, c.mac || '');
    }

export function toggleDmNetSchedDay(day) {
      const base = window._dmNetSchedDraft || { ...(window._dmNetSchedCache || {}), mode: 'schedule', days: [1,2,3,4,5,6,7], start_time: '22:00', end_time: '06:00' };
      const set = new Set(Array.isArray(base.days) && base.days.length ? base.days : [1,2,3,4,5,6,7]);
      if (set.has(day) && set.size > 1) set.delete(day);
      else set.add(day);
      base.days = Array.from(set).sort((a, b) => a - b);
      const stEl = document.getElementById('dmNetStartTime');
      const etEl = document.getElementById('dmNetEndTime');
      if (stEl) base.start_time = stEl.value;
      if (etEl) base.end_time = etEl.value;
      window._dmNetSchedDraft = base;
      const ip = window._currentDhcpClientDetail;
      const c = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      renderDmNetSchedCard(ip, c.mac || '');
    }

export async function applyDmInternetTempBlock(mins) {
      const ip = window._currentDhcpClientDetail;
      const c = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      let dur = Number(mins) || 60;
      if (mins === '6am') {
        const now = new Date();
        const target = new Date(now);
        target.setHours(6, 0, 0, 0);
        if (target <= now) target.setDate(target.getDate() + 1);
        dur = Math.max(5, Math.round((target - now) / 60000));
      }
      const res = await apiFetch('/api/device-internet-schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save', ip, mac: c.mac || '', name: getClientHostOrDnsName(c) || ip, enabled: true, mode: 'until', duration_min: dur })
      });
      const d = await res.json().catch(() => null);
      if (d && d.status === 'ok') {
        window._dmNetSchedCache = d.schedule;
        window._dmNetSchedDraft = null;
        if (typeof fetchBlockedList === 'function') fetchBlockedList();
        showToast(`Internet blocked for ${mins === '6am' ? 'until 6:00 AM' : dur + ' min'}`, 'success');
        renderDmNetSchedCard(ip, c.mac || '');
      }
    }

export async function saveDmInternetSchedule() {
      const ip = window._currentDhcpClientDetail;
      const c = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      const base = window._dmNetSchedDraft || window._dmNetSchedCache || {};
      const st = document.getElementById('dmNetStartTime')?.value || base.start_time || '22:00';
      const et = document.getElementById('dmNetEndTime')?.value || base.end_time || '06:00';
      const days = Array.isArray(base.days) && base.days.length ? base.days : [1,2,3,4,5,6,7];
      const res = await apiFetch('/api/device-internet-schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save', ip, mac: c.mac || '', name: getClientHostOrDnsName(c) || ip, enabled: true, mode: 'schedule', days, start_time: st, end_time: et })
      });
      const d = await res.json().catch(() => null);
      if (d && d.status === 'ok') {
        window._dmNetSchedCache = d.schedule;
        window._dmNetSchedDraft = null;
        if (typeof fetchBlockedList === 'function') fetchBlockedList();
        showToast('Internet schedule saved', 'success');
        renderDmNetSchedCard(ip, c.mac || '');
      }
    }

export async function clearDmInternetSchedule(silent = false) {
      const ip = window._currentDhcpClientDetail;
      const c = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      await apiFetch('/api/device-internet-schedule', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear', ip, mac: c.mac || '', name: getClientHostOrDnsName(c) || ip })
      });
      window._dmNetSchedCache = null;
      window._dmNetSchedDraft = null;
      if (typeof fetchBlockedList === 'function') fetchBlockedList();
      if (!silent) {
        showToast('Schedule cleared', 'info');
        renderDmNetSchedCard(ip, c.mac || '');
      }
    }

export function _dmQuotaToInputs(limitBytes) {
      const b = Math.max(0, Number(limitBytes) || 0);
      if (b === 0) return { val: 1, unit: 'GB' };
      const gb = b / (1024 * 1024 * 1024);
      if (gb >= 1 && Math.abs(gb - Math.round(gb * 10) / 10) < 0.05) {
        return { val: Math.round(gb * 10) / 10, unit: 'GB' };
      }
      return { val: Math.max(1, Math.round(b / (1024 * 1024))), unit: 'MB' };
    }

export function renderDmQuotaCard(ip, mac, devName) {
      const box = document.getElementById('dmQuotaCardBody');
      if (!box) return;
      const q = window._dmQuotaCache[ip] || { enabled: false, limit_bytes: 0, used_rx: 0, used_tx: 0, blocked_by_quota: false };
      const usedRx = Math.max(0, Number(q.used_rx) || 0);
      const usedTx = Math.max(0, Number(q.used_tx) || 0);
      const usedTot = usedRx + usedTx;
      const limB = Math.max(0, Number(q.limit_bytes) || 0);
      const pct = limB > 0 ? Math.min(100, Math.round((usedTot / limB) * 100)) : 0;
      const ringColor = !q.enabled ? '#64748b' : (pct >= 100 ? '#ef4444' : (pct >= 75 ? '#f59e0b' : '#10b981'));
      const offset = (188.5 * (1 - pct / 100)).toFixed(1);
      const { val, unit } = _dmQuotaToInputs(limB);
      const statusTxt = q.blocked_by_quota
        ? 'Limit reached • Internet turned off'
        : (q.enabled ? `${fmtBytes(usedTot)} used of ${fmtBytes(limB)}` : 'No active limit');
      const srcTag = (q.enabled && q.source === 'profile' && q.profile_name)
        ? `<span class="dm-clock-pill" style="color:#38bdf8;">Profile: ${escapeHtml(q.profile_name)}</span>`
        : '';

      box.innerHTML = `
        <div class="setting-row-item">
          <div class="setting-label-col">
            <span class="setting-label-bold">Data Limit (Download + Upload)</span>
            <span class="setting-label-sub">Turns off internet automatically once total data reaches the limit</span>
          </div>
          <div class="toggle-wrap-cell">
            <label class="toggle-switch">
              <input type="checkbox" id="dmQuotaEnableToggle" ${q.enabled ? 'checked' : ''} data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac || '')}" data-name="${escapeHtml(devName || ip)}" onchange="saveDeviceQuotaFromDetail(this.dataset.ip, this.dataset.mac, this.dataset.name, this.checked)">
              <span class="toggle-slider"></span>
            </label>
          </div>
        </div>
        <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:10px;">
          <div class="dm-quota-row">
            <div class="di-prot-ring-wrap is-sm" aria-label="Data limit usage">
              <svg class="di-prot-ring-svg" viewBox="0 0 72 72">
                <circle class="di-prot-ring-bg" cx="36" cy="36" r="30"/>
                <circle class="di-prot-ring-fg" cx="36" cy="36" r="30" stroke-dasharray="188.5" stroke-dashoffset="${offset}" style="stroke:${ringColor};"/>
              </svg>
              <div class="di-prot-ring-val">
                <b style="color:${ringColor};">${q.enabled ? pct + '%' : 'OFF'}</b>
                <span>${q.enabled ? 'USED' : 'LIMIT'}</span>
              </div>
            </div>
            <div style="min-width:0; flex:1; display:flex; flex-direction:column; gap:2px;">
              <b style="font-size:13px; color:var(--text-main);">${escapeHtml(statusTxt)}</b>
              <span class="setting-label-sub" style="font-family:var(--font-mono);">↓ ${fmtBytes(usedRx)} &nbsp;&bull;&nbsp; ↑ ${fmtBytes(usedTx)}</span>
              ${srcTag}
            </div>
          </div>
          <div class="dm-quota-controls">
            <button type="button" class="dm-quota-step" onclick="stepDeviceQuotaLimit(-1)" aria-label="Decrease limit">−</button>
            <input type="number" id="dmQuotaValInput" class="dm-quota-input" min="1" step="any" value="${escapeHtml(String(val))}">
            <select id="dmQuotaUnitSelect" class="dm-quota-unit">
              <option value="MB" ${unit === 'MB' ? 'selected' : ''}>MB</option>
              <option value="GB" ${unit === 'GB' ? 'selected' : ''}>GB</option>
            </select>
            <button type="button" class="dm-quota-step" onclick="stepDeviceQuotaLimit(1)" aria-label="Increase limit">+</button>
            <button type="button" class="dm-action-btn" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac || '')}" data-name="${escapeHtml(devName || ip)}" onclick="saveDeviceQuotaFromDetail(this.dataset.ip, this.dataset.mac, this.dataset.name, true)">Save</button>
            ${usedTot > 0 || q.blocked_by_quota ? `<button type="button" class="dm-action-btn" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac || '')}" data-name="${escapeHtml(devName || ip)}" onclick="resetDeviceQuotaFromDetail(this.dataset.ip, this.dataset.mac, this.dataset.name)">Reset</button>` : ''}
          </div>
        </div>
      `;
    }

export function stepDeviceQuotaLimit(dir) {
      const inp = document.getElementById('dmQuotaValInput');
      const unit = document.getElementById('dmQuotaUnitSelect')?.value || 'GB';
      if (!inp) return;
      const step = unit === 'MB' ? 100 : 0.5;
      const cur = Math.max(0, parseFloat(inp.value) || 0);
      const next = Math.max(unit === 'MB' ? 50 : 0.5, Math.round((cur + dir * step) * 10) / 10);
      inp.value = String(next);
    }

export async function loadDeviceQuotaCard(ip, mac, devName) {
      try {
        const res = await apiFetch(`/api/device-quota?ip=${encodeURIComponent(ip || '')}&mac=${encodeURIComponent(mac || '')}`);
        const d = await res.json();
        if (window._currentDhcpClientDetail !== ip) return;
        window._dmQuotaCache[ip] = (d && d.status === 'ok' && d.quota) ? d.quota : { enabled: false, limit_bytes: 0, used_rx: 0, used_tx: 0, blocked_by_quota: false };
        renderDmQuotaCard(ip, mac, devName);
      } catch (e) {}
    }

export async function saveDeviceQuotaFromDetail(ip, mac, devName, enabled) {
      const val = Math.max(0, parseFloat(document.getElementById('dmQuotaValInput')?.value || '1') || 1);
      const unit = document.getElementById('dmQuotaUnitSelect')?.value || 'GB';
      const limitMB = unit === 'GB' ? val * 1024 : val;
      try {
        const res = await apiFetch('/api/device-quota', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save', ip, mac, name: devName, enabled: !!enabled, limit_mb: limitMB })
        });
        const d = await res.json();
        if (d && d.status === 'ok') {
          window._dmQuotaCache[ip] = d.quota || { enabled: false, limit_bytes: 0, used_rx: 0, used_tx: 0, blocked_by_quota: false };
          if (typeof fetchBlockedList === 'function') fetchBlockedList();
          showToast(enabled ? `Data limit set to ${val} ${unit}` : 'Data limit turned off', enabled ? 'success' : 'info');
          renderDmQuotaCard(ip, mac, devName);
        } else {
          showToast(d?.message || 'Failed to save data limit', 'error');
        }
      } catch (e) {}
    }

export async function resetDeviceQuotaFromDetail(ip, mac, devName) {
      try {
        const res = await apiFetch('/api/device-quota', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reset', ip, mac, name: devName })
        });
        const d = await res.json();
        if (d && d.status === 'ok') {
          window._dmQuotaCache[ip] = d.quota || { enabled: false, limit_bytes: 0, used_rx: 0, used_tx: 0, blocked_by_quota: false };
          if (typeof fetchBlockedList === 'function') fetchBlockedList();
          showToast('Usage counter reset', 'success');
          renderDmQuotaCard(ip, mac, devName);
        }
      } catch (e) {}
    }

export async function toggleDeviceInternetFromDetail(ip, mac, devName, shouldBlock) {
      if (shouldBlock) {
        await blockDevice(ip, mac, devName);
      } else {
        await unblockDevice(ip, mac);
        await clearDmInternetSchedule(true);
        try {
          const qr = await apiFetch(`/api/device-quota?ip=${encodeURIComponent(ip || '')}&mac=${encodeURIComponent(mac || '')}`);
          const qd = await qr.json();
          if (qd && qd.status === 'ok' && qd.quota && qd.quota.blocked_by_quota) {
            await apiFetch('/api/device-quota', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'reset', ip, mac, name: devName || ip })
            });
          }
        } catch (e) {}
      }
      setTimeout(() => {
        if (window._currentDhcpClientDetail === ip) {
          const cur = (S.cachedClients || []).find(x => x.ip === ip) || { ip, mac };
          renderDhcpClientDetail(cur);
        }
      }, 450);
    }

export function _dmFindDaypartDevice(t, ip, mac) {
      const mLow = String(mac || '').toLowerCase();
      const devs = Array.isArray(t?.devices) ? t.devices : [];
      return devs.find(x => (mLow && x.mac && String(x.mac).toLowerCase() === mLow) || (ip && x.ip && String(x.ip) === ip)) || null;
    }

export function _dmMatchDaypartDevice(t, ip, mac) {
      return !!_dmFindDaypartDevice(t, ip, mac);
    }

export function _fmtProfileDataCap(mb) {
      const n = Number(mb) || 0;
      if (n <= 0) return '';
      return n >= 1024 ? `${(n / 1024).toFixed(n % 1024 === 0 ? 0 : 1)} GB` : `${Math.round(n)} MB`;
    }

export function _fmtProfileSpeedCap(dl, ul) {
      const d = Number(dl) || 0;
      const u = Number(ul) || 0;
      if (d <= 0 && u <= 0) return '';
      if (d > 0 && u > 0) return `↓${d} ↑${u} Mbps`;
      return d > 0 ? `↓${d} Mbps` : `↑${u} Mbps`;
    }

export function renderDmDaypartTemplates(ip, mac, devName) {
      const box = document.getElementById('dmDaypartTemplatesBox');
      if (!box) return;
      const st = window._daypartState;
      const tpls = (st && Array.isArray(st.templates)) ? st.templates : [];
      const added = [];
      for (const t of tpls) {
        const entry = _dmFindDaypartDevice(t, ip, mac);
        if (entry) added.push({ t, entry });
      }
      if (!added.length) {
        box.innerHTML = `<div class="setting-row-item"><span class="setting-label-sub" style="margin:0;">No templates added yet. Tap <b>+ Add Template</b> to set speed, data, or site limits for this device.</span></div>`;
        return;
      }
      box.innerHTML = added.map(({ t, entry }) => {
        const isOn = !entry.disabled;
        const meta = (typeof dpProfileTypeMeta === 'function') ? dpProfileTypeMeta(t) : { cls: 'is-custom', svg: S.DP_SVG.sliders || '' };
        const infoTxt = (typeof dpProfileShortSummary === 'function') ? dpProfileShortSummary(t) : (t.all_day ? 'All day' : `${t.start_time || ''}–${t.end_time || ''}`);
        return `
          <div class="setting-row-item" style="gap:10px; ${isOn ? '' : 'opacity:0.65;'}">
            <span class="dp-tpl-badge ${meta.cls}" style="width:32px; height:32px; border-radius:10px; flex-shrink:0;">${meta.svg}</span>
            <div class="setting-label-col" style="min-width:0; flex:1;">
              <span class="setting-label-bold" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(t.name || 'Profile')}</span>
              <span class="setting-label-sub">${escapeHtml(infoTxt)}${isOn ? '' : ' · Off'}</span>
            </div>
            <div style="display:flex; align-items:center; gap:7px; flex-shrink:0;">
              <label class="toggle-switch toggle-switch-sm" title="${isOn ? 'Turn off for this device' : 'Turn on for this device'}">
                <input type="checkbox" ${isOn ? 'checked' : ''} data-tid="${escapeHtml(t.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac || '')}" data-name="${escapeHtml(devName || ip)}" onchange="toggleDeviceTemplateEnabled(this.dataset.tid, this.dataset.mac, this.dataset.ip, this.dataset.name, this.checked)">
                <span class="toggle-slider"></span>
              </label>
              <button type="button" class="dm-tpl-remove-btn" title="Remove template from this device" aria-label="Remove template" data-tid="${escapeHtml(t.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac || '')}" data-name="${escapeHtml(devName || ip)}" onclick="removeTemplateFromDevice(this.dataset.tid, this.dataset.mac, this.dataset.ip, this.dataset.name)">×</button>
            </div>
          </div>`;
      }).join('');
    }

export function _dmCountDeviceAttempts(ip, mac) {
      const atts = (window._daypartState && Array.isArray(window._daypartState.attempts)) ? window._daypartState.attempts : [];
      const mLow = String(mac || '').toLowerCase();
      let total = 0;
      for (const a of atts) {
        const am = String(a.device_mac || '').toLowerCase();
        if ((mLow && am && am === mLow) || (ip && a.device_ip && a.device_ip === ip)) {
          total += Math.max(1, Number(a.count) || 1);
        }
      }
      return total;
    }

export function _dmCountDeviceProfiles(ip, mac) {
      const tpls = (window._daypartState && Array.isArray(window._daypartState.templates)) ? window._daypartState.templates : [];
      let total = 0;
      let active = 0;
      for (const t of tpls) {
        const entry = _dmFindDaypartDevice(t, ip, mac);
        if (entry) {
          total++;
          if (!entry.disabled) active++;
        }
      }
      return { total, active };
    }

export function _dmUpdateOverviewCounters(ip, mac) {
      const pEl = document.getElementById('dmOvProfilesCnt');
      const aEl = document.getElementById('dmOvAttemptsCnt');
      const tEl = document.getElementById('dmTabAttemptsLbl');
      const p = _dmCountDeviceProfiles(ip, mac);
      const a = _dmCountDeviceAttempts(ip, mac);
      if (pEl) pEl.textContent = `${p.active}/${p.total}`;
      if (aEl) aEl.textContent = String(a);
      if (tEl) tEl.textContent = a > 0 ? `Attempts (${a})` : 'Attempts';
    }

export function switchDmDetailTab(tab) {
      const next = (tab === 'access' || tab === 'attempts') ? tab : 'overview';
      window._dmDetailTab = next;
      document.querySelectorAll('#dmDetailTabs .tr-view-tab').forEach(b => {
        b.classList.toggle('is-active', b.dataset.dmTab === next);
      });
      const oBox = document.getElementById('dmTabOverview');
      const acBox = document.getElementById('dmTabAccess');
      const atBox = document.getElementById('dmTabAttempts');
      if (oBox) oBox.style.display = next === 'overview' ? 'flex' : 'none';
      if (acBox) acBox.style.display = next === 'access' ? 'flex' : 'none';
      if (atBox) atBox.style.display = next === 'attempts' ? 'flex' : 'none';
      if (next === 'attempts' && window._currentDhcpClientDetail) {
        const dev = (S.cachedClients || []).find(x => x.ip === window._currentDhcpClientDetail) || { ip: window._currentDhcpClientDetail, mac: window._dmDetailTabMac || '' };
        renderDmDeviceAttempts(dev.ip, dev.mac || '');
      }
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function renderDmDeviceAttempts(ip, mac) {
      const box = document.getElementById('dmDeviceAttemptsBox');
      if (!box) return;
      const st = window._daypartState;
      const atts = (st && Array.isArray(st.attempts)) ? st.attempts : [];
      const srvTs = Number(st && st.server_ts) || Math.floor(Date.now() / 1000);
      const mLow = String(mac || '').toLowerCase();
      const filtered = atts.filter(a => {
        const am = String(a.device_mac || '').toLowerCase();
        return (mLow && am && am === mLow) || (ip && a.device_ip && a.device_ip === ip);
      });
      if (!filtered.length) {
        box.innerHTML = `<div class="obs-empty" style="padding:24px 16px;">No blocked attempts recorded for this device yet.</div>`;
        return;
      }
      box.innerHTML = filtered.slice(0, 120).map(a => {
        const rel = (typeof formatDpRelativeTime === 'function') ? formatDpRelativeTime(a.ts, srvTs) : '';
        const tags = [];
        if (a.device_model) tags.push(`<span class="dp-diag-tag is-model">${escapeHtml(a.device_model)}</span>`);
        if (a.battery) tags.push(`<span class="dp-diag-tag is-batt">Battery ${escapeHtml(a.battery)}</span>`);
        if (a.browser && a.browser !== 'Unknown') tags.push(`<span class="dp-diag-tag">${escapeHtml(a.browser)}</span>`);
        const osLbl = a.os_version || (a.os && a.os !== 'Unknown' ? a.os : '');
        if (osLbl) tags.push(`<span class="dp-diag-tag">${escapeHtml(osLbl)}</span>`);
        return `
          <div class="obs-static-row" style="padding:11px 14px; gap:10px; align-items:flex-start;">
            ${(typeof dpFaviconHtml === 'function') ? dpFaviconHtml(a.domain) : ''}
            <div class="obs-live-text" style="min-width:0; flex:1;">
              <div class="dp-tl-head">
                <b class="obs-live-dom" style="min-width:0; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(a.domain || 'Unknown')}</b>
                <span class="dp-tl-time">${escapeHtml(rel || a.time || '')}</span>
              </div>
              <span class="obs-live-meta">${escapeHtml(a.date || '')} ${escapeHtml(a.time || '')} · ${escapeHtml((a.source || 'dns').toUpperCase())}${a.count > 1 ? ` · ${a.count} hits` : ''} · ${escapeHtml(a.template_name || 'Profile')}</span>
              ${tags.length ? `<div class="dp-diag-grid">${tags.join('')}</div>` : ''}
            </div>
          </div>`;
      }).join('');
    }

export async function refreshDmDeviceAttempts(ip, mac) {
      const btn = document.getElementById('dmAttRefreshBtn');
      if (btn) btn.classList.add('is-spinning');
      try {
        if (typeof fetchDaypartSettings === 'function') await fetchDaypartSettings();
      } catch (e) {}
      if (btn) setTimeout(() => btn.classList.remove('is-spinning'), 320);
      if (window._currentDhcpClientDetail === ip) {
        renderDmDeviceAttempts(ip, mac || '');
        const cnt = _dmCountDeviceAttempts(ip, mac || '');
        const lbl = document.getElementById('dmTabAttemptsLbl');
        if (lbl) lbl.textContent = cnt > 0 ? `Attempts (${cnt})` : 'Attempts';
        const ovCnt = document.getElementById('dmOvAttemptsCnt');
        if (ovCnt) ovCnt.textContent = String(cnt);
      }
    }

export function _fmtDmDateTime(epochSec) {
      const n = Number(epochSec) || 0;
      if (n <= 0) return '—';
      try {
        const dt = new Date(n * 1000);
        return dt.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
      } catch (e) {
        return '—';
      }
    }

export function _dmCountryFlagEmoji(cc) {
      const s = String(cc || '').trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(s)) return '🌐';
      return String.fromCodePoint(127397 + s.charCodeAt(0), 127397 + s.charCodeAt(1));
    }

export async function loadDmDeviceHistory(mac, isOffline, fallbackLastSeen) {
      if (!mac) return;
      const mLow = String(mac).toLowerCase();
      const applyHist = (devs) => {
        const rec = devs && (devs[mLow] || devs[mac]);
        const fsEl = document.getElementById('dmFirstSeenVal');
        const lsEl = document.getElementById('dmLastSeenVal');
        if (fsEl && rec && Number(rec.first_seen) > 0) {
          fsEl.textContent = _fmtDmDateTime(rec.first_seen);
        }
        if (lsEl) {
          const lsTs = (rec && Number(rec.last_seen) > 0) ? Number(rec.last_seen) : (Number(fallbackLastSeen) || 0);
          if (lsTs > 0) {
            const refEpoch = window._statusEpoch || Math.floor(Date.now() / 1000);
            lsEl.textContent = isOffline
              ? `${formatLastSeen(lsTs, refEpoch)} (${_fmtDmDateTime(lsTs)})`
              : 'Online now';
          }
        }
      };
      if (window._dmHistoryCache && (Date.now() - window._dmHistoryCache.ts) < 30000) {
        applyHist(window._dmHistoryCache.devices);
        return;
      }
      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures?action=get_dhcp_history');
        const j = await res.json();
        const devs = (j && j.devices && typeof j.devices === 'object') ? j.devices : {};
        window._dmHistoryCache = { ts: Date.now(), devices: devs };
        applyHist(devs);
      } catch (e) {}
    }

export async function loadDeviceDaypartSection(ip, mac, devName) {
      if (!window._daypartState && typeof fetchDaypartSettings === 'function') {
        try { await fetchDaypartSettings(); } catch (e) {}
      }
      if (window._currentDhcpClientDetail !== ip) return;
      renderDmDaypartTemplates(ip, mac, devName);
      renderDmDeviceAttempts(ip, mac);
      _dmUpdateOverviewCounters(ip, mac);
    }

export function _buildDmTemplatePickerHtml(ip, mac, devName) {
      const tpls = (window._daypartState && Array.isArray(window._daypartState.templates)) ? window._daypartState.templates : [];
      if (!tpls.length) {
        return `<div class="obs-empty" style="padding:18px;">No templates created yet.<br><button type="button" class="mn-btn mn-btn-primary" style="margin-top:10px;" onclick="closeSettingModal(false); openDaypartFromDevice(null);">Create Template in Traffic Rules</button></div>`;
      }
      return `
        <div class="dm-tpl-picker-list">
          ${tpls.map(t => {
            const added = _dmMatchDaypartDevice(t, ip, mac);
            const meta = (typeof dpProfileTypeMeta === 'function') ? dpProfileTypeMeta(t) : { cls: 'is-custom', svg: S.DP_SVG.sliders || '' };
            const infoTxt = (typeof dpProfileShortSummary === 'function') ? dpProfileShortSummary(t) : '';
            return `
              <div class="dm-tpl-picker-row">
                <span class="dp-tpl-badge ${meta.cls}" style="width:34px; height:34px; border-radius:10px; flex-shrink:0;">${meta.svg}</span>
                <div class="dm-tpl-picker-main">
                  <b>${escapeHtml(t.name || 'Profile')}</b>
                  <span>${escapeHtml(infoTxt)}</span>
                </div>
                ${added
                  ? `<span class="dm-tpl-add-pill is-added">✓ Added</span>`
                  : `<button type="button" class="dm-tpl-add-pill" data-tid="${escapeHtml(t.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac || '')}" data-name="${escapeHtml(devName || ip)}" onclick="addTemplateToDevice(this.dataset.tid, this.dataset.mac, this.dataset.ip, this.dataset.name)">+ Add</button>`}
              </div>`;
          }).join('')}
        </div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button type="button" class="mn-btn" style="flex:1; justify-content:center;" onclick="closeSettingModal(false); openDaypartFromDevice(null);">+ New Template</button>
          <button type="button" class="mn-btn mn-btn-primary" style="flex:1; justify-content:center;" onclick="closeSettingModal(false);">Done</button>
        </div>
      `;
    }

export async function openDmAddTemplateModal(ip, mac, devName) {
      if (!window._daypartState && typeof fetchDaypartSettings === 'function') {
        try { await fetchDaypartSettings(); } catch (e) {}
      }
      window._dmPickerTarget = { ip: ip || '', mac: mac || '', name: devName || ip || '' };
      showCustomBodyModal(
        'Add Template',
        `Choose one or more Traffic Rules templates for ${devName || ip || 'this device'}.`,
        `<div id="dmTplPickerBody">${_buildDmTemplatePickerHtml(ip, mac, devName)}</div>`,
        'dm_add_template'
      );
    }

export async function addTemplateToDevice(tplId, mac, ip, devName) {
      const res = await postDaypartAction({ action: 'assign_device', id: tplId, mac: mac || '', ip: ip || '', name: devName || ip || '' }, 'Template added');
      if (res) {
        renderDmDaypartTemplates(ip, mac, devName);
        _dmUpdateOverviewCounters(ip, mac);
        const pb = document.getElementById('dmTplPickerBody');
        if (pb) pb.innerHTML = _buildDmTemplatePickerHtml(ip, mac, devName);
      }
    }

export async function toggleDeviceTemplateEnabled(tplId, mac, ip, devName, enabled) {
      const res = await postDaypartAction({ action: 'toggle_device', id: tplId, mac: mac || '', ip: ip || '', disabled: !enabled }, enabled ? 'Template turned ON' : 'Template turned OFF');
      if (res) {
        renderDmDaypartTemplates(ip, mac, devName);
        _dmUpdateOverviewCounters(ip, mac);
      }
    }

export async function removeTemplateFromDevice(tplId, mac, ip, devName) {
      const res = await postDaypartAction({ action: 'remove_device', id: tplId, mac: mac || '', ip: ip || '' }, 'Template removed');
      if (res) {
        renderDmDaypartTemplates(ip, mac, devName);
        _dmUpdateOverviewCounters(ip, mac);
      }
    }

export async function toggleDeviceDaypartTemplate(tplId, mac, ip, devName, assign) {
      if (assign) return addTemplateToDevice(tplId, mac, ip, devName);
      return removeTemplateFromDevice(tplId, mac, ip, devName);
    }

export function openDaypartFromDevice(tplId) {
      window._currentDhcpClientDetail = null;
      window._currentDhcpSubView = null;
      const listView = document.getElementById('dhcpClientsListView');
      const detailView = document.getElementById('dhcpClientDetailView');
      if (detailView) detailView.style.display = 'none';
      if (listView) listView.style.display = 'flex';
      openSettingPage('acc-daypart', true);
      setTimeout(async () => {
        if (!window._daypartState && typeof fetchDaypartSettings === 'function') {
          try { await fetchDaypartSettings(); } catch (e) {}
        }
        if (typeof openDaypartEditor === 'function') openDaypartEditor(tplId || null, true);
      }, 120);
    }

export function renderDmSiteBlocksList(ip, mac) {
      const listBox = document.getElementById('dmSiteBlocksList');
      if (!listBox) return;
      const rules = Array.isArray(window._dmSiteRulesCache) ? window._dmSiteRulesCache : [];
      if (!rules.length) {
        listBox.innerHTML = `<div class="setting-row-item"><span class="setting-label-sub" style="margin:0;">No websites blocked for this device yet.</span></div>`;
        return;
      }
      listBox.innerHTML = rules.map(rl => {
        const isEditing = (window._dmSiteSchedEditId === rl.id);
        const schedTxt = _dmFormatScheduleText(rl.days, rl.start_time, rl.end_time, rl.always);
        return `
          <div class="setting-row-item" style="gap:8px;">
            <div class="setting-label-col">
              <span class="setting-label-bold">${escapeHtml(rl.domain)}</span>
              <span class="setting-label-sub" style="display:inline-flex; align-items:center; gap:4px;">
                ${rl.always ? escapeHtml(schedTxt) : `<span class="dm-clock-pill">${S._DM_CLOCK_SVG}${escapeHtml(schedTxt)}</span>`}
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:6px;">
              <button type="button" class="round-action-btn" title="Edit schedule" data-rl-id="${escapeHtml(rl.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac)}" onclick="toggleDmSiteSchedEditor(this.dataset.rlId, this.dataset.ip, this.dataset.mac)" style="width:28px; height:28px; color:${rl.always ? 'var(--text-muted)' : '#fbbf24'};">
                ${S._DM_CLOCK_SVG}
              </button>
              <label class="toggle-switch toggle-switch-sm" title="Enable/Disable rule">
                <input type="checkbox" ${rl.enabled ? 'checked' : ''} data-rl-id="${escapeHtml(rl.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac)}" onchange="toggleDeviceSiteBlockRule(this.dataset.rlId, this.checked, this.dataset.ip, this.dataset.mac)">
                <span class="toggle-slider"></span>
              </label>
              <button type="button" class="round-action-btn" title="Remove site block" data-rl-id="${escapeHtml(rl.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac)}" onclick="removeDeviceSiteBlockFromDetail(this.dataset.rlId, this.dataset.ip, this.dataset.mac)" style="width:28px; height:28px; color:#f87171;">
                <svg viewBox="0 0 24 24" style="width:13px; height:13px;"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
              </button>
            </div>
          </div>
          ${isEditing ? `
            <div class="dm-sched-box">
              ${_dmDayChipsHtml(window._dmSiteEditDays || rl.days, 'toggleDmSiteEditDay')}
              <div class="dm-time-pair">
                <div class="dm-time-field"><label>Start</label><input type="time" id="dmSiteEditStart" value="${escapeHtml(rl.start_time || '22:00')}"></div>
                <div class="dm-time-field"><label>End</label><input type="time" id="dmSiteEditEnd" value="${escapeHtml(rl.end_time || '06:00')}"></div>
              </div>
              <div style="display:flex; gap:7px;">
                <button type="button" class="dm-action-btn" style="flex:1; justify-content:center; border-color:rgba(56,189,248,0.45); color:#38bdf8;" data-rl-id="${escapeHtml(rl.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac)}" onclick="saveDmSiteRuleSchedule(this.dataset.rlId, false, this.dataset.ip, this.dataset.mac)">Save Schedule</button>
                <button type="button" class="dm-action-btn" data-rl-id="${escapeHtml(rl.id)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac)}" onclick="saveDmSiteRuleSchedule(this.dataset.rlId, true, this.dataset.ip, this.dataset.mac)">Always</button>
              </div>
            </div>
          ` : ''}`;
      }).join('');
    }

export function toggleDmSiteSchedEditor(id, ip, mac) {
      if (window._dmSiteSchedEditId === id) {
        window._dmSiteSchedEditId = null;
      } else {
        window._dmSiteSchedEditId = id;
        const rl = (window._dmSiteRulesCache || []).find(x => x.id === id);
        window._dmSiteEditDays = (rl && Array.isArray(rl.days) && rl.days.length) ? [...rl.days] : [1,2,3,4,5,6,7];
      }
      renderDmSiteBlocksList(ip, mac);
    }

export function toggleDmSiteEditDay(day) {
      const set = new Set(Array.isArray(window._dmSiteEditDays) && window._dmSiteEditDays.length ? window._dmSiteEditDays : [1,2,3,4,5,6,7]);
      if (set.has(day) && set.size > 1) set.delete(day);
      else set.add(day);
      window._dmSiteEditDays = Array.from(set).sort((a, b) => a - b);
      const ip = window._currentDhcpClientDetail;
      const c = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
      renderDmSiteBlocksList(ip, c.mac || '');
    }

export async function saveDmSiteRuleSchedule(id, always, ip, mac) {
      const rl = (window._dmSiteRulesCache || []).find(x => x.id === id);
      const st = always ? '' : (document.getElementById('dmSiteEditStart')?.value || '22:00');
      const et = always ? '' : (document.getElementById('dmSiteEditEnd')?.value || '06:00');
      const days = always ? [] : (Array.isArray(window._dmSiteEditDays) ? window._dmSiteEditDays : []);
      const res = await apiFetch('/api/device-blocks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update', id, always: !!always, days, start_time: st, end_time: et, enabled: rl ? rl.enabled : true })
      });
      const d = await res.json().catch(() => null);
      if (d && d.status === 'ok') {
        window._dmSiteSchedEditId = null;
        showToast(always ? 'Set to always blocked' : 'Website schedule updated', 'success');
        loadDeviceBlockControls(ip, mac);
      }
    }

export function toggleDmSiteAddSched() {
      window._dmSiteAddUseSched = !window._dmSiteAddUseSched;
      const box = document.getElementById('dmSiteAddSchedBox');
      if (box) box.style.display = window._dmSiteAddUseSched ? 'flex' : 'none';
      const btn = document.getElementById('dmSiteAddClockBtn');
      if (btn) btn.style.color = window._dmSiteAddUseSched ? '#fbbf24' : 'var(--text-muted)';
    }

export function toggleDmSiteAddDay(day) {
      const set = new Set(Array.isArray(window._dmSiteAddDays) && window._dmSiteAddDays.length ? window._dmSiteAddDays : [1,2,3,4,5,6,7]);
      if (set.has(day) && set.size > 1) set.delete(day);
      else set.add(day);
      window._dmSiteAddDays = Array.from(set).sort((a, b) => a - b);
      const holder = document.getElementById('dmSiteAddDaysWrap');
      if (holder) holder.innerHTML = _dmDayChipsHtml(window._dmSiteAddDays, 'toggleDmSiteAddDay');
    }

export async function loadDeviceBlockControls(ip, mac) {
      await loadDeviceControlMeta(ip, mac);
      const msgInp = document.getElementById('dmCustomBlockMsgInput');
      if (msgInp) {
        try {
          const r = await apiFetch(`/api/device-block-msg?ip=${encodeURIComponent(ip || '')}&mac=${encodeURIComponent(mac || '')}`);
          const d = await r.json();
          if (d && d.status === 'ok' && window._currentDhcpClientDetail === ip) {
            msgInp.value = d.message || '';
          }
        } catch (e) {}
      }
    }

export async function addDeviceSiteBlockFromDetail(ip, mac, devName) {
      const inp = document.getElementById('dmSiteBlockInput');
      const dom = String(inp?.value || '').trim();
      if (!dom) { if (typeof showToast === 'function') showToast('Enter a domain (e.g. youtube.com)', 'warning'); return; }
      const useSched = !!window._dmSiteAddUseSched;
      const st = useSched ? (document.getElementById('dmSiteAddStart')?.value || '22:00') : '';
      const et = useSched ? (document.getElementById('dmSiteAddEnd')?.value || '06:00') : '';
      const days = useSched ? (window._dmSiteAddDays || []) : [];
      try {
        const res = await apiFetch('/api/device-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'add', ip, mac, device_name: devName, domain: dom, always: !useSched, days, start_time: st, end_time: et, enabled: true })
        });
        const d = await res.json();
        if (d && d.status === 'ok') {
          if (inp) inp.value = '';
          if (typeof showToast === 'function') showToast(`Blocked ${dom}`, 'success');
          loadDeviceBlockControls(ip, mac);
        } else {
          if (typeof showToast === 'function') showToast(d?.message || 'Failed to block site', 'error');
        }
      } catch (e) {}
    }

export async function toggleDeviceSiteBlockRule(id, enabled, ip, mac) {
      try {
        await apiFetch('/api/device-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle', id, enabled })
        });
        if (typeof showToast === 'function') showToast(enabled ? 'Site block enabled' : 'Site block paused', 'info');
      } catch (e) {}
    }

export async function removeDeviceSiteBlockFromDetail(id, ip, mac) {
      try {
        await apiFetch('/api/device-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', id })
        });
        if (typeof showToast === 'function') showToast('Site unblocked', 'success');
        loadDeviceBlockControls(ip, mac);
      } catch (e) {}
    }

export async function saveDeviceBlockMessageFromDetail(ip, mac) {
      const inp = document.getElementById('dmCustomBlockMsgInput');
      const msg = String(inp?.value || '').trim();
      try {
        const res = await apiFetch('/api/device-block-msg', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ip, mac, message: msg })
        });
        const d = await res.json();
        if (d && d.status === 'ok') {
          if (typeof showToast === 'function') showToast('Block message saved', 'success');
        }
      } catch (e) {}
    }

export function openDhcpClientDetail(ip, pushHistory = true) {
      if (!ip) return;
      // Save exact list scroll offset before entering detail view
      const _tabSetEl = document.getElementById('tabSettings');
      const _pageViewEl = document.getElementById('settingsDetailPageView');
      window._savedDhcpScroll = {
        winY: window.scrollY || 0,
        tabTop: _tabSetEl ? _tabSetEl.scrollTop : 0,
        pageTop: _pageViewEl ? _pageViewEl.scrollTop : 0
      };
      window._currentDhcpClientDetail = ip;
      if (pushHistory) window._currentDhcpSubView = null;
      window._dmNetSchedDraft = null;
      window._dmSiteSchedEditId = null;
      window._dhcpDetailSig = '';
      closeDhcpIndicatorTooltip();
      closeDhcpMoreMenu();
      if (typeof collapseDhcpTopSearch === 'function') collapseDhcpTopSearch(true, true);
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-lan-clients');

      const listView = document.getElementById('dhcpClientsListView');
      const detailView = document.getElementById('dhcpClientDetailView');
      if (listView) listView.style.display = 'none';
      if (detailView) detailView.style.display = 'flex';

      const client = (S.cachedClients || []).find(c => c.ip === ip) || { ip: ip };
      const displayName = getClientHostOrDnsName(client) || client.ip;

      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) {
        navTitle.textContent = displayName;
      }

      renderDhcpClientDetail(client);

      const resetScroll = () => {
        const tabSet = document.getElementById('tabSettings');
        const pageView = document.getElementById('settingsDetailPageView');
        if (tabSet) tabSet.scrollTop = 0;
        if (pageView) pageView.scrollTop = 0;
        window.scrollTo({ top: 0, behavior: 'instant' });
      };
      resetScroll();
      requestAnimationFrame(resetScroll);

      if (pushHistory) {
        try {
          history.pushState({ tab: 'settings', page: 'dhcp-client-detail', clientIp: ip }, '', '#setting=acc-lan-clients&client=' + encodeURIComponent(ip));
        } catch (e) {}
      }
    }

export function closeDhcpClientDetail(triggerHistoryBack = true) {
      if (!window._currentDhcpClientDetail) return;
      if (window._currentDhcpSubView) {
        closeDhcpSubView(triggerHistoryBack);
        return;
      }
      window._currentDhcpClientDetail = null;
      window._dhcpDetailSig = '';
      window._dmNetSchedDraft = null;
      window._dmSiteSchedEditId = null;
      closeDhcpIndicatorTooltip();
      closeDhcpMoreMenu();
      closeDmDetailMoreMenu();

      const listView = document.getElementById('dhcpClientsListView');
      const detailView = document.getElementById('dhcpClientDetailView');
      if (detailView) detailView.style.display = 'none';
      if (listView) listView.style.display = 'flex';

      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = 'Device Manager';
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-lan-clients');

      // Restore exact list scroll offset seamlessly
      const saved = window._savedDhcpScroll || { winY: 0, tabTop: 0, pageTop: 0 };
      const restore = () => {
        const tabSet = document.getElementById('tabSettings');
        const pageView = document.getElementById('settingsDetailPageView');
        if (tabSet) tabSet.scrollTop = saved.tabTop || 0;
        if (pageView) pageView.scrollTop = saved.pageTop || 0;
        window.scrollTo({ top: saved.winY || 0, behavior: 'instant' });
      };
      restore();
      requestAnimationFrame(restore);
      setTimeout(restore, 40);

      if (triggerHistoryBack && window.location.hash.includes('&client=')) {
        _safePopHistory(['dhcp-client-detail'], '#setting=acc-lan-clients', { tab: 'settings', page: 'setting-detail', settingId: 'acc-lan-clients' });
      }
    }

export function renderDhcpClientDetail(c) {
      const container = document.getElementById('dhcpClientDetailView');
      if (!container) return;

      const isGateway = isGatewayDevice(c);

      const statusInfo = getClientStatusInfo(c);
      const hostName = getClientHostOrDnsName(c);
      const { label: vendor, domain: vendorDomain, iconHtml: heroVendorIco } = getClientVendorBadge(c, 28);
      const { iconHtml: smallVendorIco } = getClientVendorBadge(c, 15);

      const rxNum = Math.max(0, Number(c.rx_bytes) || 0);
      const txNum = Math.max(0, Number(c.tx_bytes) || 0);
      const totNum = Math.max(Number(c.total_bytes) || 0, rxNum + txNum);
      const totFmt = fmtBytes(totNum);
      const rxFmt = fmtBytes(rxNum);
      const txFmt = fmtBytes(txNum);
      const isBlocked = S.blockedIps.has(c.ip) || c.blocked;

      const detailPortLabel = (c.port && c.port.toUpperCase() === 'LOCAL (ROUTER)') ? 'Local (Router)' : (c.port || 'LAN Interface');
      const viewerIp = String(window._viewerClientIp || '').trim();
      const v6List = Array.isArray(c.ipv6_list) && c.ipv6_list.length ? c.ipv6_list : (c.ipv6 ? [c.ipv6] : []);
      const isOfflineDev = (c.connected === false || c.status === 'offline' || c.status === 'disconnected');
      const refEpoch = window._statusEpoch || Math.floor(Date.now() / 1000);
      const getLeg = (k) => S.DHCP_INDICATOR_LEGEND.find(x => x.key === k);
      const activeInds = [];
      if (!isOfflineDev) {
        if (isGateway) activeInds.push(getLeg('g'));
        if (viewerIp && c.ip === viewerIp) activeInds.push(getLeg('s'));
        if (c.cap_web) activeInds.push(getLeg('w'));
        if (c.cap_mdns) activeInds.push(getLeg('b'));
        if (c.cap_upnp) activeInds.push(getLeg('u'));
        if (c.ipv6 || v6List.length > 0) activeInds.push(getLeg('6'));
        if (c.cap_ping) activeInds.push(getLeg('p'));
      }

      const subView = window._currentDhcpSubView || null;
      const navTitleEl = document.getElementById('settingsDetailNavTitle');
      if (navTitleEl) {
        const devLabel = hostName || c.ip;
        navTitleEl.textContent = subView === 'internet'
          ? 'Block Internet'
          : (subView === 'sites' ? 'Block Websites' : (subView === 'ports' ? 'Open Ports' : devLabel));
      }

      if (subView === 'internet') {
        container.innerHTML = `
          <div class="di-body" style="padding-top:6px;">
            <div class="mn-grp-block">
              <div class="setting-section-header">${escapeHtml(hostName || c.ip)} &bull; Internet Access</div>
              <div class="mn-surface-group">
                <div class="setting-row-item">
                  <div class="setting-label-col">
                    <span class="setting-label-bold">Block Internet Now</span>
                    <span class="setting-label-sub">${isGateway ? 'Gateway cannot be blocked' : (isBlocked ? 'All internet traffic is currently blocked' : 'Allow full internet access')}</span>
                  </div>
                  <div class="toggle-wrap-cell">
                    ${isGateway ? '' : `
                      <label class="toggle-switch">
                        <input type="checkbox" ${isBlocked ? 'checked' : ''} data-ip="${escapeHtml(c.ip)}" data-mac="${escapeHtml(c.mac || '')}" data-name="${escapeHtml(hostName || c.ip)}" onchange="if(this.checked){blockDevice(this.dataset.ip,this.dataset.mac,this.dataset.name);}else{unblockDevice(this.dataset.ip,this.dataset.mac);clearDmInternetSchedule();} setTimeout(()=>renderDhcpClientDetail(cachedClients.find(x=>x.ip===this.dataset.ip)||{}),650);">
                        <span class="toggle-slider"></span>
                      </label>
                    `}
                  </div>
                </div>
              </div>
            </div>
            ${isGateway ? '' : `
              <div class="mn-grp-block">
                <div class="setting-section-header">Duration &amp; Schedule</div>
                <div class="mn-surface-group" id="dmNetSchedContainer"></div>
              </div>
              <div class="mn-grp-block">
                <div class="setting-section-header">Custom Block Message</div>
                <div class="mn-surface-group">
                  <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:8px;">
                    <span class="setting-label-sub" style="margin:0;">Shown on the block page for this device.</span>
                    <div class="dm-block-input-row">
                      <input type="text" id="dmCustomBlockMsgInput" class="dm-block-input" maxlength="240" placeholder="Blocked by admin on this network">
                      <button type="button" class="dm-action-btn" data-ip="${escapeHtml(c.ip)}" data-mac="${escapeHtml(c.mac || '')}" onclick="saveDeviceBlockMessageFromDetail(this.dataset.ip, this.dataset.mac)">Save</button>
                    </div>
                  </div>
                </div>
              </div>
            `}
          </div>`;
        if (!isGateway) {
          renderDmNetSchedCard(c.ip, c.mac || '');
          loadDeviceBlockControls(c.ip, c.mac || '');
        }
        return;
      }

      if (subView === 'sites') {
        container.innerHTML = `
          <div class="di-body" style="padding-top:6px;">
            ${isGateway ? `<div class="mn-grp-block"><div class="setting-section-header">${escapeHtml(hostName || c.ip)} &bull; Block Websites</div><div class="mn-surface-group"><div class="setting-row-item"><span class="setting-label-sub">Gateway cannot be restricted.</span></div></div></div>` : `
              <div class="mn-grp-block">
                <div class="setting-section-header">${escapeHtml(hostName || c.ip)} &bull; Add Website</div>
                <div class="mn-surface-group">
                  <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:8px;">
                    <div class="dm-block-input-row">
                      <input type="text" id="dmSiteBlockInput" class="dm-block-input" placeholder="e.g. youtube.com" autocomplete="off">
                      <button type="button" class="round-action-btn" id="dmSiteAddClockBtn" title="Set schedule" onclick="toggleDmSiteAddSched()" style="width:34px; height:34px; flex-shrink:0; color:${window._dmSiteAddUseSched ? '#fbbf24' : 'var(--text-muted)'};">${S._DM_CLOCK_SVG}</button>
                      <button type="button" class="dm-action-btn" data-ip="${escapeHtml(c.ip)}" data-mac="${escapeHtml(c.mac || '')}" data-name="${escapeHtml(hostName || c.ip)}" onclick="addDeviceSiteBlockFromDetail(this.dataset.ip, this.dataset.mac, this.dataset.name)">Block</button>
                    </div>
                    <div id="dmSiteAddSchedBox" style="display:${window._dmSiteAddUseSched ? 'flex' : 'none'}; flex-direction:column; gap:8px; padding-top:4px;">
                      <div id="dmSiteAddDaysWrap">${_dmDayChipsHtml(window._dmSiteAddDays, 'toggleDmSiteAddDay')}</div>
                      <div class="dm-time-pair">
                        <div class="dm-time-field"><label>Start</label><input type="time" id="dmSiteAddStart" value="22:00"></div>
                        <div class="dm-time-field"><label>End</label><input type="time" id="dmSiteAddEnd" value="06:00"></div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div class="mn-grp-block">
                <div class="setting-section-header">Blocked Websites</div>
                <div class="mn-surface-group" id="dmSiteBlocksList">${getMaxnetLoaderHtml('Loading rules...')}</div>
              </div>
              <div class="mn-grp-block">
                <div class="setting-section-header">Custom Block Message</div>
                <div class="mn-surface-group">
                  <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:8px;">
                    <span class="setting-label-sub" style="margin:0;">Shown on the block page when this device visits a blocked site.</span>
                    <div class="dm-block-input-row">
                      <input type="text" id="dmCustomBlockMsgInput" class="dm-block-input" maxlength="240" placeholder="Blocked by admin on this network">
                      <button type="button" class="dm-action-btn" data-ip="${escapeHtml(c.ip)}" data-mac="${escapeHtml(c.mac || '')}" onclick="saveDeviceBlockMessageFromDetail(this.dataset.ip, this.dataset.mac)">Save</button>
                    </div>
                  </div>
                </div>
              </div>
            `}
          </div>`;
        if (!isGateway) loadDeviceBlockControls(c.ip, c.mac || '');
        return;
      }

      if (subView === 'ports') {
        const cached = window._dmPortCache[c.ip];
        container.innerHTML = `
          <div class="di-body" style="padding-top:6px;">
            <div class="mn-grp-block">
              <div class="setting-section-header" style="display:flex; align-items:center; justify-content:space-between;">
                <span>Diagnostics &bull; Open Ports</span>
                <span id="dmPortsMetaTxt" style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim);">Not scanned yet</span>
              </div>
              <div class="mn-surface-group">
                <div class="setting-row-item">
                  <div class="setting-label-col">
                    <span class="setting-label-bold">TCP Port Scan</span>
                    <span class="setting-label-sub">Checks 21 common services on ${escapeHtml(c.ip)}</span>
                  </div>
                  <button type="button" class="dm-action-btn" data-ip="${escapeHtml(c.ip)}" onclick="loadDeviceOpenPorts(this.dataset.ip, true)">Scan Now</button>
                </div>
              </div>
            </div>
            <div class="mn-grp-block">
              <div class="setting-section-header">Results</div>
              <div class="mn-surface-group" id="dmOpenPortsContainer"></div>
            </div>
          </div>`;
        renderDmPortsList(c.ip, cached ? cached.ports : null, cached ? cached.scannedAt : 0);
        return;
      }

      if (window._dmDetailTabIp !== c.ip) {
        window._dmDetailTabIp = c.ip;
        window._dmDetailTab = 'overview';
      }
      window._dmDetailTabMac = c.mac || '';
      const activeDmTab = (window._dmDetailTab === 'access' || window._dmDetailTab === 'attempts') ? window._dmDetailTab : 'overview';
      const profCounts = _dmCountDeviceProfiles(c.ip, c.mac || '');
      const attCount = _dmCountDeviceAttempts(c.ip, c.mac || '');

      const heroDotCls = isBlocked ? 'is-blocked' : (isOfflineDev ? 'is-offline' : 'is-online');
      const isStaticIp = Boolean(
        isGateway || c.is_static || c.is_reserved || c.reserved ||
        (Array.isArray(window._staticLeases) && window._staticLeases.some(l => l && (l.ip === c.ip || (l.mac && c.mac && String(l.mac).toLowerCase() === String(c.mac).toLowerCase()))))
      );
      const ipAssignLabel = isStaticIp ? 'Static' : 'DHCP';
      const isScannerDev = Boolean(viewerIp && c.ip === viewerIp);
      const _heroCap = (key, title) => {
        const it = S.DHCP_INDICATOR_LEGEND.find(x => x.key === key);
        return it ? `<span class="client-cap-pill ${it.cls}" title="${title || it.short}">${it.iconSvg || it.code}</span>` : '';
      };
      const heroDevCaps = [];
      if (isGateway) heroDevCaps.push(_heroCap('g', 'Gateway'));
      if (isScannerDev) heroDevCaps.push(_heroCap('s', 'Scanning'));
      const serviceItems = [];
      if (c.cap_web) serviceItems.push(`<span class="dm-svc-chip">${_heroCap('w', 'Website')}Web</span>`);
      if (c.cap_upnp) serviceItems.push(`<span class="dm-svc-chip">${_heroCap('u', 'UPnP')}UPnP</span>`);
      if (c.cap_ping) serviceItems.push(`<span class="dm-svc-chip">${_heroCap('p', 'Pingable')}Pingable</span>`);

      const connInfo = getClientConnInfo(c);
      // Match live station in Observatory snapshot for real retry_pct / packet health
      let obsSta = null;
      const macLow = String(c.mac || '').trim().toLowerCase();
      if (macLow && window._settingsObsSnap && Array.isArray(window._settingsObsSnap.radios)) {
        for (const rd of window._settingsObsSnap.radios) {
          const hit = Array.isArray(rd.stations) && rd.stations.find(st => String(st.mac || '').toLowerCase() === macLow);
          if (hit) { obsSta = hit; break; }
        }
      }
      const pktRetryPct = (c.retry_pct !== undefined && c.retry_pct !== null)
        ? Number(c.retry_pct)
        : ((obsSta && obsSta.retry_pct !== undefined && obsSta.retry_pct !== null) ? Number(obsSta.retry_pct) : null);
      const pktLossPct = (c.loss_pct !== undefined && c.loss_pct !== null) ? Number(c.loss_pct) : ((c.packet_loss !== undefined && c.packet_loss !== null) ? Number(c.packet_loss) : null);
      const pktDrops = (Number(c.rx_dropped || 0) + Number(c.tx_dropped || 0) + Number(c.tx_failed || 0));
      const hasPktMetrics = (pktRetryPct !== null && Number.isFinite(pktRetryPct)) || (pktLossPct !== null && Number.isFinite(pktLossPct)) || pktDrops > 0 || Number(c.tx_retries || 0) > 0;
      const pktWorst = Math.max(pktLossPct || 0, pktRetryPct || 0);
      const pktToneCls = !hasPktMetrics ? 'is-dim' : (pktWorst >= 15 ? 'is-bad' : (pktWorst >= 5 ? 'is-warn' : ''));
      const pktBadgeTxt = !hasPktMetrics
        ? (connInfo.isWifi ? 'Healthy (0% loss)' : 'Wired (No loss)')
        : (pktLossPct !== null ? `${pktLossPct.toFixed(1)}% loss` : `${(pktRetryPct || 0).toFixed(1)}% retries`);
      const pktSubParts = [];
      if (pktLossPct !== null && Number.isFinite(pktLossPct)) pktSubParts.push(`Packet Loss: ${pktLossPct.toFixed(1)}%`);
      if (pktRetryPct !== null && Number.isFinite(pktRetryPct)) pktSubParts.push(`Wi-Fi Retries: ${pktRetryPct.toFixed(1)}%`);
      if (Number(c.tx_retries || 0) > 0) pktSubParts.push(`Retry Count: ${c.tx_retries}`);
      if (pktDrops > 0) pktSubParts.push(`Dropped: ${pktDrops}`);
      const pktDetailSub = pktSubParts.length ? pktSubParts.join(' • ') : (connInfo.isWifi ? 'No packet loss or retry spikes detected' : 'Direct wired link • packet counters not exposed');

      // Compute easy-to-read Negotiated Link Speed (Ethernet speed + duplex OR Wi-Fi link rate)
      const uplinkParts = [
        connInfo.srcLabel,
        c.band || '',
        c.signal ? `${c.signal} dBm` : '',
        Number(c.connected_sec) > 0 ? _fmtDmConnDuration(c.connected_sec) : ''
      ].filter(Boolean);
      let negotiatedSpeedTxt = 'Auto-negotiated';
      let negotiatedSubTxt = uplinkParts.join(' · ') || detailPortLabel;
      if (connInfo.isLan && !connInfo.isWifi) {
        const netPorts = (window._lastDataCache && window._lastDataCache.network && Array.isArray(window._lastDataCache.network.ports))
          ? window._lastDataCache.network.ports
          : [];
        const portKey = String(c.port || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const matchedPort = netPorts.find(p => p && String(p.id || '').toLowerCase().replace(/[^a-z0-9]/g, '') === portKey)
          || netPorts.find(p => p && portKey && portKey.includes(String(p.id || '').toLowerCase().replace(/[^a-z0-9]/g, '')));
        const rawSpd = Number((matchedPort && matchedPort.speed) || c.link_speed_mbps || c.speed_mbps || 0);
        const dupRaw = String((matchedPort && matchedPort.duplex) || c.duplex || '').toLowerCase();
        const dupLbl = dupRaw.includes('full') ? 'Full Duplex' : (dupRaw.includes('half') ? 'Half Duplex' : '');
        if (rawSpd >= 1000) {
          const gbps = rawSpd % 1000 === 0 ? `${rawSpd / 1000} Gbps` : `${(rawSpd / 1000).toFixed(1)} Gbps`;
          negotiatedSpeedTxt = dupLbl ? `${gbps} (${dupLbl})` : gbps;
        } else if (rawSpd > 0) {
          negotiatedSpeedTxt = dupLbl ? `${rawSpd} Mbps (${dupLbl})` : `${rawSpd} Mbps`;
        } else if (dupLbl) {
          negotiatedSpeedTxt = `Ethernet (${dupLbl})`;
        } else {
          negotiatedSpeedTxt = 'Wired Ethernet (Auto)';
        }
      } else {
        const rawTx = String(c.tx_rate || c.tx_mbps || (obsSta && obsSta.tx_mbps ? `${obsSta.tx_mbps} Mbps` : '')).trim();
        const txNum = parseFloat(rawTx);
        if (Number.isFinite(txNum) && txNum > 0) {
          negotiatedSpeedTxt = `${rawTx.includes('Mbps') || rawTx.includes('Gbps') ? rawTx : (Math.round(txNum) + ' Mbps')} (Wireless Link)`;
        } else if (c.band) {
          negotiatedSpeedTxt = `${c.band} Wireless Link`;
        }
      }

      container.innerHTML = `
        <div class="di-body">
          <div class="tr-sticky-tabs-wrap mn-pinned-tabs">
            <div class="tr-view-tabs" id="dmDetailTabs">
              <button type="button" class="tr-view-tab ${activeDmTab === 'overview' ? 'is-active' : ''}" data-dm-tab="overview" onclick="switchDmDetailTab('overview')">Overview</button>
              <button type="button" class="tr-view-tab ${activeDmTab === 'access' ? 'is-active' : ''}" data-dm-tab="access" onclick="switchDmDetailTab('access')">Access</button>
              <button type="button" class="tr-view-tab ${activeDmTab === 'attempts' ? 'is-active' : ''}" data-dm-tab="attempts" onclick="switchDmDetailTab('attempts')" id="dmTabAttemptsLbl">${attCount > 0 ? `Attempts (${attCount})` : 'Attempts'}</button>
            </div>
          </div>

          <!-- TAB 1: OVERVIEW -->
          <div id="dmTabOverview" style="display:${activeDmTab === 'overview' ? 'flex' : 'none'}; flex-direction:column; padding-top:6px;">
            <div class="mn-grp-block">
              <div class="setting-section-header">Device Overview</div>
              <div class="dm-hero-card" style="border-radius:0 0 19px 19px; border-top:none;">
                <div class="dm-hero-top-row">
                  <span class="dm-hero-vendor-box" aria-hidden="true">
                    ${heroVendorIco}
                    <span class="dm-ico-status-dot is-hero ${heroDotCls}" title="${escapeHtml(statusInfo.status)}"></span>
                  </span>
                  <div style="min-width:0; flex:1; display:flex; flex-direction:column; gap:3px;">
                    <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                      ${heroDevCaps.join('')}
                      <b style="font-size:15px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(hostName || c.ip)}</b>
                    </div>
                    <span class="dm-vendor-line" style="padding-left:0; font-size:12px;">
                      <span>${escapeHtml(vendor)}</span>
                      ${vendorDomain ? `<a href="https://${escapeHtml(vendorDomain)}" target="_blank" rel="noopener noreferrer" class="dm-vendor-ext-link" title="Open ${escapeHtml(vendorDomain)}" aria-label="Open ${escapeHtml(vendor)} website" onclick="event.stopPropagation();"><svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></a>` : ''}
                    </span>
                  </div>
                  <div class="dm-hero-conn-badge ${connInfo.cls}" title="Connected via ${escapeHtml(connInfo.srcLabel)} (${escapeHtml(connInfo.modeText)})">
                    ${connInfo.modeIcons}
                    <span>${escapeHtml(connInfo.srcLabel)}</span>
                  </div>
                </div>
                <div class="di-kpi-grid" style="grid-template-columns:repeat(3,1fr);">
                  <div class="di-kpi-tile"><b>${totFmt}</b><span>Total</span></div>
                  <div class="di-kpi-tile"><b>${rxFmt}</b><span>Download</span></div>
                  <div class="di-kpi-tile"><b>${txFmt}</b><span>Upload</span></div>
                </div>
              </div>
            </div>

            <div class="mn-grp-block">
              <div class="setting-section-header">Live Activity</div>
              <div class="mn-surface-group">
                <div class="dm-summary-grid">
                  <button type="button" class="dm-summary-tile" data-ip="${escapeHtml(c.ip)}" onclick="openDeviceTrafficInSettings(this.dataset.ip, 'connections')">
                    <span class="dp-kpi-ico is-sky">${S.DP_SVG.globe}</span>
                    <div class="dp-kpi-text"><b id="dmOvLiveConnCnt">—</b><span>Live Connections</span></div>
                  </button>
                  <button type="button" class="dm-summary-tile" data-ip="${escapeHtml(c.ip)}" onclick="openDeviceTrafficInSettings(this.dataset.ip, 'sites')">
                    <div class="dm-top-sites-wrap" id="dmOvTopSitesBox">
                      <span class="dm-sites-empty">—</span>
                      <span class="dm-sites-caption">Top Sites</span>
                    </div>
                  </button>
                </div>
                <button type="button" class="dm-summary-tile" id="dmOvTopCountryTile" style="width:calc(100% - 20px); margin:0 10px 10px;" data-ip="${escapeHtml(c.ip)}" data-cc="" onclick="openDeviceCountryOnMap(this.dataset.cc, this.dataset.ip)">
                  <span class="dp-kpi-ico is-amber" id="dmOvTopCountryFlag" style="font-size:18px;">🌐</span>
                  <div class="dp-kpi-text" style="min-width:0; flex:1;">
                    <b class="dm-country-tile-val" id="dmOvTopCountryVal">—</b>
                    <span id="dmOvTopCountrySub">Top Country · Tap to view on map</span>
                  </div>
                  <svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:var(--text-dim);fill:none;stroke-width:2.1;flex-shrink:0;"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
                ${isGateway ? '' : `
                  <div class="dm-summary-grid" style="padding-top:0;">
                    <button type="button" class="dm-summary-tile" onclick="switchDmDetailTab('access')">
                      <span class="dp-kpi-ico is-emerald">${S.DP_SVG.sliders}</span>
                      <div class="dp-kpi-text"><b id="dmOvProfilesCnt">${profCounts.active}/${profCounts.total}</b><span>Profiles Active</span></div>
                    </button>
                    <button type="button" class="dm-summary-tile" onclick="switchDmDetailTab('attempts')">
                      <span class="dp-kpi-ico is-rose">${S.DP_SVG.alert}</span>
                      <div class="dp-kpi-text"><b id="dmOvAttemptsCnt">${attCount}</b><span>Blocked Attempts</span></div>
                    </button>
                  </div>
                `}
              </div>
            </div>

            <div class="mn-grp-block">
              <div class="setting-section-header">Device Details</div>
              <div class="mn-surface-group">
                <div class="setting-row-item">
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      <span class="client-cap-pill client-cap-spd" title="Negotiated Speed"><svg viewBox="0 0 24 24"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg></span>
                      <span class="setting-label-bold">Negotiated Speed</span>
                    </div>
                    <span class="setting-label-sub">${escapeHtml(negotiatedSpeedTxt)}</span>
                    <span class="setting-label-sub" style="font-size:10.5px; color:var(--text-dim);">${escapeHtml(negotiatedSubTxt)}</span>
                  </div>
                  <span class="dm-pkt-pill">${escapeHtml(connInfo.modeText)}</span>
                </div>
                <div class="setting-row-item">
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      <span class="client-cap-pill client-cap-pkt ${pktToneCls}" title="Packet Health"><svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></span>
                      <span class="setting-label-bold">Packet Health</span>
                    </div>
                    <span class="setting-label-sub">${escapeHtml(pktDetailSub)}</span>
                  </div>
                  <span class="dm-pkt-pill ${pktToneCls}">${escapeHtml(pktBadgeTxt)}</span>
                </div>
                <div class="setting-row-item">
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      <span class="client-cap-pill client-cap-first" title="First Connected"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></span>
                      <span class="setting-label-bold">First Connected</span>
                    </div>
                    <span class="setting-label-sub" id="dmFirstSeenVal" style="font-family:var(--font-mono);">${c.first_seen ? escapeHtml(_fmtDmDateTime(c.first_seen)) : '—'}</span>
                  </div>
                </div>
                <div class="setting-row-item">
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      <span class="client-cap-pill client-cap-last" title="Last Seen"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg></span>
                      <span class="setting-label-bold">Last Seen</span>
                    </div>
                    <span class="setting-label-sub" id="dmLastSeenVal" style="font-family:var(--font-mono);">${isOfflineDev ? (c.last_seen ? escapeHtml(formatLastSeen(c.last_seen, refEpoch)) : 'Offline') : (c.last_seen ? escapeHtml(_fmtDmDateTime(c.last_seen)) : 'Just now')}</span>
                  </div>
                </div>
                <div class="setting-row-item dm-tap-copy" title="Tap to copy IPv4" data-copy="${escapeHtml(c.ip)}" onclick="copyClientText(this.dataset.copy)">
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      ${c.ip ? '<span class="client-cap-pill client-cap-4" title="IPv4">4</span>' : ''}
                      <span class="setting-label-bold">IPv4 Address</span>
                      <span class="dm-ip-mode-pill ${isStaticIp ? 'is-static' : 'is-dhcp'}">${ipAssignLabel}</span>
                    </div>
                    <span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(c.ip)}</span>
                  </div>
                </div>
                <div class="setting-row-item ${v6List.length ? 'dm-tap-copy' : ''}" ${v6List.length ? `title="Tap to copy IPv6" data-copy="${escapeHtml(v6List.join(', '))}" onclick="copyClientText(this.dataset.copy)"` : ''}>
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      ${v6List.length ? '<span class="client-cap-pill client-cap-6" title="IPv6">6</span>' : ''}
                      <span class="setting-label-bold">IPv6 Addresses</span>
                    </div>
                    ${v6List.length ? `<div style="display:flex; flex-direction:column; gap:3px; margin-top:3px;">${v6List.map(addr => `<span style="font-size:11px; font-family:var(--font-mono); color:var(--text-muted); word-break:break-all;">${escapeHtml(addr)}</span>`).join('')}</div>` : '<span class="setting-label-sub">IPv4 Only</span>'}
                  </div>
                </div>
                <div class="setting-row-item ${c.mac ? 'dm-tap-copy' : ''}" ${c.mac ? `title="Tap to copy MAC" data-copy="${escapeHtml(c.mac)}" onclick="copyClientText(this.dataset.copy)"` : ''}>
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      <span class="client-cap-pill client-cap-mac" title="MAC Address"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/></svg></span>
                      <span class="setting-label-bold">MAC Address</span>
                    </div>
                    <span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml(c.mac || '--')}</span>
                  </div>
                </div>
                <div class="setting-row-item">
                  <div class="setting-label-col">
                    <div class="dm-row-title-caps">
                      ${_heroCap('b', 'Discovery Names')}
                      <span class="setting-label-bold">Discovery Names</span>
                    </div>
                    <span class="setting-label-sub">DNS: ${escapeHtml(c.dns_name || 'N/A')} &bull; mDNS: ${escapeHtml(c.mdns || 'N/A')} &bull; NetBIOS: ${escapeHtml(c.netbios || 'N/A')}</span>
                  </div>
                </div>
                ${serviceItems.length ? `
                  <div class="setting-row-item">
                    <div class="setting-label-col">
                      <span class="setting-label-bold">Network Services</span>
                      <div class="dm-svc-row">${serviceItems.join('')}</div>
                    </div>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>

          <!-- TAB 2: ACCESS (ONLY ADD TEMPLATE) -->
          <div id="dmTabAccess" style="display:${activeDmTab === 'access' ? 'flex' : 'none'}; flex-direction:column; padding-top:6px;">
            ${isGateway ? `<div class="mn-grp-block"><div class="setting-section-header">Access</div><div class="mn-surface-group"><div class="setting-row-item"><span class="setting-label-sub">Router gateway cannot be blocked or limited.</span></div></div></div>` : `
              <div class="mn-grp-block">
                <div class="setting-section-header" style="display:flex; align-items:center; justify-content:space-between;">
                  <span>Templates</span>
                  <button type="button" class="dp-add-plain-btn" data-ip="${escapeHtml(c.ip)}" data-mac="${escapeHtml(c.mac || '')}" data-name="${escapeHtml(hostName || c.ip)}" onclick="openDmAddTemplateModal(this.dataset.ip, this.dataset.mac, this.dataset.name)" style="font-size:11px; padding:2px 8px;">+ Add Template</button>
                </div>
                <div class="mn-surface-group" id="dmDaypartTemplatesBox">
                  ${getMaxnetLoaderHtml('Loading templates...')}
                </div>
              </div>
              <div style="font-size:10.5px; line-height:1.4; color:var(--text-dim); opacity:0.72; padding:0 4px 8px;">
                Tap <b>+ Add Template</b> to apply Full Internet Block, speed limits, data caps, or schedules. Toggle each ON or OFF anytime.
              </div>
              <div id="dmLegacySitesRowWrap" class="mn-grp-block" style="display:none;">
                <div class="setting-section-header">Extra Site Rules</div>
                <div class="mn-surface-group">
                  <div class="setting-row-item setting-clickable-row" onclick="openDhcpSubView('sites')" style="cursor:pointer;">
                    <div class="setting-label-col">
                      <span class="setting-label-bold">Extra Site Rules</span>
                      <span class="setting-label-sub" id="dmCtrlSitesSub">Manage existing rules</span>
                    </div>
                    <div class="setting-arrow-col"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>
                  </div>
                </div>
              </div>
            `}
          </div>

          <!-- TAB 3: ATTEMPTS -->
          <div id="dmTabAttempts" style="display:${activeDmTab === 'attempts' ? 'flex' : 'none'}; flex-direction:column; padding-top:6px;">
            <div class="mn-grp-block">
              <div class="setting-section-header" style="display:flex; align-items:center; justify-content:space-between;">
                <span>Blocked Website Attempts</span>
                <button type="button" class="dm-att-refresh-btn" id="dmAttRefreshBtn" data-ip="${escapeHtml(c.ip)}" data-mac="${escapeHtml(c.mac || '')}" onclick="refreshDmDeviceAttempts(this.dataset.ip, this.dataset.mac)" title="Refresh attempts" aria-label="Refresh attempts">
                  <svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                <span>Refresh</span>
              </button>
            </div>
            <div class="mn-surface-group" id="dmDeviceAttemptsBox">
              ${getMaxnetLoaderHtml('Loading attempts...')}
            </div>
            </div>
          </div>
        </div>
      `;
      loadDmOverviewActivity(c.ip, c.mac || '');
      loadDmDeviceHistory(c.mac || '', isOfflineDev, c.last_seen || 0);
      if (!isGateway) {
        loadDeviceDaypartSection(c.ip, c.mac || '', hostName || c.ip);
        loadDeviceControlMeta(c.ip, c.mac || '').then(() => {
          const wrap = document.getElementById('dmLegacySitesRowWrap');
          if (wrap && Array.isArray(window._dmSiteRulesCache) && window._dmSiteRulesCache.length > 0) {
            wrap.style.display = 'block';
          }
        });
      }
    }

export function _renderDmTopSitesStack(data) {
      const cntEl = document.getElementById('dmOvLiveConnCnt');
      const box = document.getElementById('dmOvTopSitesBox');
      if (!data) return;
      const flows = Array.isArray(data.flows) ? data.flows : [];
      const doms = Array.isArray(data.domains) ? data.domains : [];
      if (cntEl) cntEl.textContent = String(flows.length);
      if (!box) return;
      const seenRoots = new Set();
      const top = [];
      const sortedDoms = [...doms].sort((a, b) => (Number(b.bytes) || 0) - (Number(a.bytes) || 0) || (Number(b.count) || 0) - (Number(a.count) || 0));
      for (const dm of sortedDoms) {
        const raw = String(dm.domain || '').trim();
        if (!raw) continue;
        const root = (typeof dpRootDomain === 'function') ? dpRootDomain(raw) : raw.toLowerCase();
        if (!root || seenRoots.has(root)) continue;
        seenRoots.add(root);
        top.push({ root, label: dm.app_name || root });
        if (top.length >= 5) break;
      }
      if (!top.length) {
        box.innerHTML = `<span class="dm-sites-empty">0</span><span class="dm-sites-caption">Top Sites</span>`;
        return;
      }
      const stackHtml = top.map((s, idx) => {
        const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(s.root)}&sz=64`;
        return `<span class="dm-site-stack-ico" style="z-index:${10 - idx};" title="${escapeHtml(s.label)}"><img src="${url}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('is-fallback')">${S.DP_SVG.globe}</span>`;
      }).join('');
      const extraCnt = seenRoots.size < sortedDoms.length ? sortedDoms.length : top.length;
      box.innerHTML = `<div class="dm-site-stack">${stackHtml}</div><span class="dm-sites-caption">Top Sites (${extraCnt})</span>`;
      // Populate Top Country tile from device flows
      const ccFlagEl = document.getElementById('dmOvTopCountryFlag');
      const ccValEl = document.getElementById('dmOvTopCountryVal');
      const ccSubEl = document.getElementById('dmOvTopCountrySub');
      const ccTileEl = document.getElementById('dmOvTopCountryTile');
      if (ccValEl && ccSubEl) {
        const ccMap = new Map();
        for (const f of flows) {
          const cc = String(f.country_code || f.cc || '').trim().toUpperCase();
          if (!cc || cc === '--' || cc === 'LAN') continue;
          const nm = String(f.country || cc).trim();
          const cur = ccMap.get(cc) || { cc, name: nm, count: 0, bytes: 0 };
          cur.count += 1;
          cur.bytes += Number(f.bytes) || 0;
          ccMap.set(cc, cur);
        }
        const ranked = [...ccMap.values()].sort((a, b) => (b.bytes - a.bytes) || (b.count - a.count));
        if (ranked.length) {
          const top1 = ranked[0];
          if (ccTileEl) ccTileEl.dataset.cc = top1.cc;
          if (ccFlagEl) ccFlagEl.textContent = _dmCountryFlagEmoji(top1.cc);
          ccValEl.textContent = `${top1.name} (${top1.cc})`;
          const extra = ranked.length > 1 ? ` · +${ranked.length - 1} more` : '';
          ccSubEl.textContent = `Top Country · ${top1.count} ${top1.count === 1 ? 'conn' : 'conns'}${top1.bytes ? ' · ' + formatObsBytes(top1.bytes) : ''}${extra}`;
        } else {
          if (ccTileEl) ccTileEl.dataset.cc = '';
          if (ccFlagEl) ccFlagEl.textContent = '🌐';
          ccValEl.textContent = 'No country data';
          ccSubEl.textContent = 'Top Country · Tap to view map';
        }
      }
    }

export async function loadDmOverviewActivity(ip, mac) {
      if (!ip) return;
      window._dmOvActCache = window._dmOvActCache || {};
      const cached = window._dmOvActCache[ip];
      if (cached && (Date.now() - cached.ts) < 5000) {
        _renderDmTopSitesStack(cached.data);
        return;
      }
      try {
        const res = await apiFetch(`/api/observatory/device?start=1&ip=${encodeURIComponent(ip)}&mac=${encodeURIComponent(mac || '')}`);
        const data = await res.json();
        if (data && data.status === 'ok') {
          window._dmOvActCache[ip] = { ts: Date.now(), data };
          if (window._currentDhcpClientDetail === ip) {
            _renderDmTopSitesStack(data);
          }
        }
      } catch (e) {}
    }

export function queryThisDeviceInDiagnostics(ip) {
      const targetIp = String(ip || window._currentDhcpClientDetail || '').trim();
      if (!targetIp) return;
      if (typeof openSettingPage === 'function') openSettingPage('acc-diagnostics');
      const applyTarget = () => {
        if (typeof switchDiagMainTab === 'function') switchDiagMainTab('tools');
        const inp = document.getElementById('diagTargetInput');
        if (inp) {
          inp.value = targetIp;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          try { inp.focus(); } catch (e) {}
        }
      };
      applyTarget();
      setTimeout(applyTarget, 120);
      if (typeof showToast === 'function') showToast(`Ready to test ${targetIp} in Network Diagnostics`, 'info');
    }

export function scanDevicePortsInDiagnostics(ip) {
      const targetIp = String(ip || window._currentDhcpClientDetail || '').trim();
      if (!targetIp) return;
      if (typeof openSettingPage === 'function') openSettingPage('acc-diagnostics');
      const runScan = () => {
        if (typeof switchDiagMainTab === 'function') switchDiagMainTab('tools');
        const inp = document.getElementById('diagTargetInput');
        if (inp) {
          inp.value = targetIp;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (typeof switchDiagTool === 'function') switchDiagTool('ports');
        if (typeof startDiagExecution === 'function') startDiagExecution();
      };
      setTimeout(runScan, 140);
    }

export function copyClientText(text) {
      if (!text) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
          showToast(`Copied ${text} to clipboard`, 'success');
        });
      } else {
        fallbackCopyText(text);
      }
    }

export async function reserveClientStaticLease(ip, mac, name) {
      if (isGatewayDevice({ ip, mac, name })) {
        if (typeof showToast === 'function') showToast('Gateway IP is already statically assigned to br-lan.', 'info');
        return;
      }
      if (!ip || !mac) return;
      try {
        const res = await apiFetch('/cgi-bin/network', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'add_lease', name: name || 'client', mac, ip })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          showToast(`Reserved ${ip} for ${name || mac}`, 'success');
          if (typeof fetchNetworkConfig === 'function') fetchNetworkConfig();
          if (typeof fetchData === 'function') fetchData();
        } else {
          showToast('Failed to reserve IP: ' + (data.message || 'error'), 'error');
        }
      } catch (e) {
        showToast('Reservation error: ' + e.message, 'error');
      }
    }

export function initClientsDhcp() {
  S.dhcpStatusFilter = 'all';
  S.clientSearchQuery = '';
  window.renderClientCards = renderClientsCards;
  window._currentDhcpClientDetail = null;
  S._DM_VENDOR_DOMAINS = [
        ['apple', 'apple.com'],
        ['samsung', 'samsung.com'],
        ['xiaomi', 'mi.com'],
        ['poco', 'mi.com'],
        ['redmi', 'mi.com'],
        ['vivo', 'vivo.com'],
        ['oneplus', 'oneplus.com'],
        ['oppo', 'oppo.com'],
        ['realme', 'realme.com'],
        ['espressif', 'espressif.com'],
        ['intel', 'intel.com'],
        ['dell', 'dell.com'],
        ['hp inc', 'hp.com'],
        ['hewlett', 'hp.com'],
        ['lenovo', 'lenovo.com'],
        ['asus', 'asus.com'],
        ['asustek', 'asus.com'],
        ['tp-link', 'tp-link.com'],
        ['realtek', 'realtek.com'],
        ['raspberry pi', 'raspberrypi.com'],
        ['google', 'google.com'],
        ['amazon', 'amazon.com'],
        ['microsoft', 'microsoft.com'],
        ['sony', 'sony.com'],
        ['lg electronics', 'lg.com'],
        ['huawei', 'huawei.com'],
        ['mediatek', 'mediatek.com'],
        ['qualcomm', 'qualcomm.com'],
        ['broadcom', 'broadcom.com'],
        ['synology', 'synology.com'],
        ['reliance jio', 'jio.com'],
        ['d-link', 'dlink.com'],
        ['netgear', 'netgear.com'],
        ['roku', 'roku.com'],
        ['hikvision', 'hikvision.com'],
        ['tuya', 'tuya.com'],
        ['nothing', 'nothing.tech'],
        ['motorola', 'motorola.com'],
        ['nokia', 'nokia.com']
      ];
  S._DM_DEFAULT_DEV_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M12 7.5v4.5M12 12l-5 4M12 12l5 4"/></svg>';
  S._DM_MAXNET_LOGO_SVG = '<svg class="dm-maxnet-logo" viewBox="85 50 310 245" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g fill="none" stroke-linecap="round"><circle class="mn-m-fill" cx="240" cy="144" r="6"/><path class="mn-m-stroke" d="M 223 127 A 24 24 0 0 1 257 127" stroke-width="6.5"/><path class="mn-m-stroke" d="M 210 114 A 42 42 0 0 1 270 114" stroke-width="6.5"/></g><rect class="mn-m-fill" x="126" y="56" width="17" height="48" rx="8.5" transform="rotate(-9 134.5 104)"/><rect class="mn-m-fill" x="337" y="56" width="17" height="48" rx="8.5" transform="rotate(9 345.5 104)"/><path class="mn-m-fill" d="M 102 108 L 150 108 L 240 198 L 330 108 L 378 108 L 378 232 L 332 232 L 332 162 L 240 244 L 148 162 L 148 232 L 102 232 Z"/><rect class="mn-m-fill" x="94" y="244" width="292" height="38" rx="19"/><circle class="mn-m-cut" cx="314" cy="263" r="3"/><circle class="mn-m-cut" cx="328" cy="263" r="3"/><circle class="mn-m-cut" cx="352" cy="263" r="4.5"/></svg>';
  S._DM_CONN_SVG = {
        wifi: '<svg viewBox="2 8.5 20 12.5"><path d="M4.2 12.8a11 11 0 0 1 15.6 0"/><path d="M7.8 16.2a6.2 6.2 0 0 1 8.4 0"/><circle cx="12" cy="19.3" r="1.5" fill="#ffffff" stroke="none"/></svg>',
        lan:  '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="14" rx="2"/><line x1="8" y1="8" x2="8" y2="11"/><line x1="12" y1="8" x2="12" y2="11"/><line x1="16" y1="8" x2="16" y2="11"/><line x1="7" y1="15" x2="17" y2="15"/></svg>',
        mesh: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.4"/><circle cx="5" cy="18" r="2.4"/><circle cx="19" cy="18" r="2.4"/><line x1="10.8" y1="7.2" x2="6.2" y2="15.8"/><line x1="13.2" y1="7.2" x2="17.8" y2="15.8"/><line x1="7.5" y1="18" x2="16.5" y2="18"/></svg>',
        web:  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><line x1="2.5" y1="12" x2="21.5" y2="12"/><path d="M12 2.5a14 14 0 0 1 3.8 9.5 14 14 0 0 1-3.8 9.5 14 14 0 0 1-3.8-9.5 14 14 0 0 1 3.8-9.5z"/></svg>',
        gw:   '<svg viewBox="0 0 24 24"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><rect x="9.5" y="14" width="5" height="6" rx="1"/></svg>',
        scan: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7z"/></svg>',
        mdns: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/></svg>',
        upnp: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.8"/><circle cx="6" cy="12" r="2.8"/><circle cx="18" cy="19" r="2.8"/><line x1="8.6" y1="13.4" x2="15.4" y2="17.6"/><line x1="15.4" y1="6.4" x2="8.6" y2="10.6"/></svg>',
        ping: '<svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>'
      };
  S.DHCP_INDICATOR_LEGEND = [
        { key: 'wifi', code: 'W', iconSvg: S._DM_CONN_SVG.wifi, cls: 'client-cap-wifi', short: 'Wi-Fi',   name: 'Wi-Fi Connected', desc: 'Device is connected wirelessly over 2.4 GHz or 5 GHz Wi-Fi.' },
        { key: 'lan',  code: 'L', iconSvg: S._DM_CONN_SVG.lan,  cls: 'client-cap-lan',  short: 'LAN',     name: 'LAN / Wired',     desc: 'Device is plugged directly into an Ethernet LAN port.' },
        { key: 'mesh', code: 'M', iconSvg: S._DM_CONN_SVG.mesh, cls: 'client-cap-mesh', short: 'Mesh',    name: 'Mesh Node / Via Mesh', desc: 'Connected through a MaxNet Mesh / Repeater node (paired with LAN icon if wired on mesh).' },
        { key: 'g', code: 'G', iconSvg: S._DM_CONN_SVG.gw,   cls: 'client-cap-g', short: 'Gateway',  name: 'Gateway', desc: 'Router or main gateway device on your network.' },
        { key: 's', code: 'S', iconSvg: S._DM_CONN_SVG.scan, cls: 'client-cap-s', short: 'Scanner',  name: 'Scanner (This Device)', desc: 'Device currently viewing this WebUI dashboard.' },
        { key: 'w', code: 'W', iconSvg: S._DM_CONN_SVG.web,  cls: 'client-cap-w', short: 'Web',      name: 'Website Available', desc: 'HTTP/HTTPS web page or service detected (ports 80/443/5000/8080).' },
        { key: 'b', code: 'B', iconSvg: S._DM_CONN_SVG.mdns, cls: 'client-cap-b', short: 'Bonjour',  name: 'Bonjour / mDNS', desc: 'Responds to multicast .local service discovery.' },
        { key: 'u', code: 'U', iconSvg: S._DM_CONN_SVG.upnp, cls: 'client-cap-u', short: 'UPnP',     name: 'UPnP Available', desc: 'Advertises UPnP / SSDP device services on LAN.' },
        { key: '4', code: '4', cls: 'client-cap-4', short: 'IPv4',     name: 'IPv4 Active', desc: 'Device has an assigned IPv4 address.' },
        { key: '6', code: '6', cls: 'client-cap-6', short: 'IPv6',     name: 'IPv6 Active', desc: 'Device has an assigned IPv6 address.' },
        { key: 'p', code: 'P', iconSvg: S._DM_CONN_SVG.ping, cls: 'client-cap-p', short: 'Pingable', name: 'Pingable', desc: 'Responds to ICMP ping reachability probes.' }
      ];
  document.addEventListener('click', (e) => {
        const tip = document.getElementById('dhcpIndicatorTooltip');
        const btn = document.getElementById('dhcpIndicatorInfoAction');
        if (!tip || tip.style.display === 'none' || tip.style.display === '') return;
        if (tip.contains(e.target) || (btn && btn.contains(e.target))) return;
        tip.style.display = 'none';
      });
  document.addEventListener('click', (e) => {
        const wrap = document.getElementById('dhcpMoreMenuWrap');
        if (wrap && !wrap.contains(e.target)) closeDhcpMoreMenu();
        const dmWrap = document.getElementById('dmDetailMoreMenuWrap');
        if (dmWrap && !dmWrap.contains(e.target)) closeDmDetailMoreMenu();
      });
  S._DM_DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  S._DM_DAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  S._DM_CLOCK_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
  window._dmDevSamples = window._dmDevSamples || {};
  window._dmPortCache = window._dmPortCache || {};
  window._dmNetSchedDraft = window._dmNetSchedDraft || null;
  window._dmSiteSchedEditId = null;
  window._dmSiteAddUseSched = false;
  window._dmSiteAddDays = [1, 2, 3, 4, 5, 6, 7];
  window._dmSiteRulesCache = [];
  window._dmNetSchedCache = null;
  window._dmQuotaCache = window._dmQuotaCache || {};
}
