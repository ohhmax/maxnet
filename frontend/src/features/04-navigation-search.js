// MAXNET Router OS — Navigation, Popstate & Search
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { _safePopHistory, apiFetch, hideLogoutConfirm, installBackGuard, rearmBackGuard, showExitConfirmModal, stopAllPanelPolls } from './01-core-auth.js';
import { dismissRouterTransitionModal, notifyRouterConnectionLost, notifyRouterConnectionRestored } from './00-router-transition.js';
import { openSettingPage, updateSettingsPageActions } from './02-settings-shell.js';
import { closeUsbWanDeviceDetail, openUsbDeviceRecovery, openUsbWanDeviceDetail } from './03-usb-wan.js';
import { buildUsbBwSvg, closeModalOverlay, closeTopoEvidenceModal, closeTopoNodeDetail, fitTopologyToScreen, renderData } from './05-topology.js';
import { closeDhcpClientDetail, closeDhcpIndicatorTooltip, collapseDhcpTopSearch, openDhcpClientDetail, renderDhcpClientDetail } from './06-clients-dhcp.js';
import { closeTopoJsonModal, collapseTopoTopSearch } from './07-topology-layers.js';
import { closeAdbScreenshotModal, closeImportAdbKeysModal, collapseAdbTopSearch, switchAdbSubView } from './08-adb-devices.js';
import { closeRebootRequiredModal, closeSettingModal, updateRebootTopbarBadge, updateStagedChangesTopbar } from './09-settings-modals.js';
import { closeAdbDeviceDetail, openAdbDeviceDetail } from './10-security-sessions.js';
import { stopDiagExecution } from './11-diagnostics-bench.js';
import { checkSystemAlerts, closeSslHelpModal, collapseNotifTopSearch, collapseWidgetLibTopSearch, notifyNewBrowserAlerts, updateNotificationBadge } from './14-notifications-webhooks.js';
import { closePkgSubView, closeServiceDetail, collapsePkgTopSearch, collapseSvcTopSearch, openServiceDetail, syncPkgViewFromHash } from './15-logs-services-packages.js';
import { refreshVpnHubStates } from './17-vpn-suite.js';
import { closeBetaWarningModal, closeFactoryResetModal, closeFirmwareFlashModal, closeRamBootModal } from './18-firmware-backup.js';
import { closeRepeaterConnectModal, stopRepeaterStatusPolling } from './19-wifi-repeater.js';
import { closeDhcpHistoryModal, escapeHtml, setupTimer } from './21-wifi-radar-webui.js';
import { closeApDetailPage, closeOperationModeDetail, openApDetailPage, openOperationModeDetail, refreshOperationModeBadge } from './23-opmode-mesh.js';
import { closeDaypartAttemptDevice, closeDaypartEditor, isDaypartDraftDirty, requestCloseDaypartEditor } from './24-daypart-adblock.js';
import { closeSettingsFlowDetail, closeTrafficSortFilterModal, collapseTrafficTopSearch, stopObservatoryPoll, stopSettingsObsPoll } from './25-observatory-monitor.js';

export async function restartUsbWanInterfaces() {
      openUsbDeviceRecovery(window._currentUsbWanDeviceDetail || 'all');
    }

export function openEditUsbDeviceModal(devId) {
      if (!devId) return;
      openUsbWanDeviceDetail(devId, true, 'settings');
    }

export function handleSettingsBack() {
      if (typeof stopRepeaterStatusPolling === 'function') stopRepeaterStatusPolling();
      if (window._currentSettingPage === 'acc-operation-mode' && window._opModeDetailRole && typeof closeOperationModeDetail === 'function') {
        closeOperationModeDetail(true);
        return;
      }
      if (window._currentSettingPage === 'acc-diag-output' && typeof stopDiagExecution === 'function') stopDiagExecution();
      if (window._currentApDetail) {
        closeApDetailPage(true);
        return;
      }
      if (window._currentDhcpClientDetail) {
        closeDhcpClientDetail(true);
        return;
      }
      if (window._currentServiceDetail && typeof closeServiceDetail === 'function') {
        closeServiceDetail(true);
        return;
      }
      if (window._currentSettingPage === 'acc-packages' && window._pkgSubView && window._pkgSubView !== 'home' && typeof closePkgSubView === 'function') {
        closePkgSubView(true);
        return;
      }
      if (window._currentAdbDeviceDetail && window._currentAdbSubView && window._currentAdbSubView !== 'controls') {
        switchAdbSubView('controls', true);
        return;
      }
      if (window._currentAdbDeviceDetail) {
        closeAdbDeviceDetail(true);
        return;
      }
      if (window._currentUsbWanDeviceDetail) {
        closeUsbWanDeviceDetail(true);
        return;
      }
      if (window._settingsFlowDetailOpen && typeof closeSettingsFlowDetail === 'function') {
        closeSettingsFlowDetail(false);
        return;
      }
      if (window._currentSettingPage === 'acc-daypart' && window._daypartEditorOpen && typeof requestCloseDaypartEditor === 'function') {
        requestCloseDaypartEditor(true);
        return;
      }
      if (window._currentSettingPage === 'acc-daypart' && window._daypartAttemptDevice && typeof closeDaypartAttemptDevice === 'function') {
        closeDaypartAttemptDevice(true);
        return;
      }
      if (window._currentSettingPage === 'acc-lan-clients' && window._dhcpSearchOpen && typeof collapseDhcpTopSearch === 'function') {
        collapseDhcpTopSearch(false, false);
        return;
      }
      if (window._currentSettingPage === 'acc-services' && window._svcSearchOpen && typeof collapseSvcTopSearch === 'function') {
        collapseSvcTopSearch(false, false);
        return;
      }
      if (window._currentSettingPage === 'acc-packages' && window._pkgSearchOpen && typeof collapsePkgTopSearch === 'function') {
        collapsePkgTopSearch(false, false);
        return;
      }
      if (window._currentSettingPage === 'acc-live-traffic' && window._trafficSearchOpen && typeof collapseTrafficTopSearch === 'function') {
        collapseTrafficTopSearch(false, false);
        return;
      }
      if (window._currentSettingPage === 'acc-notifications' && window._notifSearchOpen && typeof collapseNotifTopSearch === 'function') {
        collapseNotifTopSearch(false, false);
        return;
      }
      if (window._currentSettingPage === 'acc-widget-library' && window._widgetLibSearchOpen && typeof collapseWidgetLibTopSearch === 'function') {
        collapseWidgetLibTopSearch(false, false);
        return;
      }
      if (window._currentSettingPage === 'acc-topo-layers' && window._topoSearchOpen && typeof collapseTopoTopSearch === 'function') {
        collapseTopoTopSearch(false, false);
        return;
      }
      if (window._currentSettingPage === 'acc-activity-log' && window._actLogSearchOpen && typeof collapseActLogTopSearch === 'function') {
        collapseActLogTopSearch(false, false);
        return;
      }
      closeSettingPage(true);
    }

export function closeSettingPage(triggerHistoryBack = true) {
      if (window._currentSettingPage === 'acc-operation-mode' && window._opModeDetailRole) {
        if (typeof closeOperationModeDetail === 'function') closeOperationModeDetail(triggerHistoryBack);
        return;
      }
      if (window._currentSettingPage === 'acc-encrypted-dns' && window._ednsReturnToNetwork) {
        window._ednsReturnToNetwork = false;
        openSettingPage('acc-network', false);
        try { history.replaceState({ tab: 'settings', page: 'acc-network' }, '', '#setting=acc-network'); } catch (e) {}
        return;
      }
      if (window._currentSettingPage === 'acc-diag-output' && typeof stopDiagExecution === 'function') {
        stopDiagExecution();
      }
      if (window._currentApDetail) {
        closeApDetailPage(triggerHistoryBack);
        return;
      }
      if (window._currentDhcpClientDetail) {
        closeDhcpClientDetail(triggerHistoryBack);
        return;
      }
      if (window._settingsFlowDetailOpen && typeof closeSettingsFlowDetail === 'function') {
        closeSettingsFlowDetail(false);
        return;
      }
      if (window._currentSettingPage === 'acc-daypart' && window._daypartEditorOpen && typeof requestCloseDaypartEditor === 'function') {
        requestCloseDaypartEditor(triggerHistoryBack);
        return;
      }
      if (window._currentSettingPage === 'acc-daypart' && window._daypartAttemptDevice && typeof closeDaypartAttemptDevice === 'function') {
        closeDaypartAttemptDevice(triggerHistoryBack);
        return;
      }
      if (window._currentSettingPage === 'acc-lan-clients' && window._dhcpSearchOpen && typeof collapseDhcpTopSearch === 'function') {
        collapseDhcpTopSearch(false);
        return;
      }
      if (window._currentSettingPage === 'acc-services' && window._svcSearchOpen && typeof collapseSvcTopSearch === 'function') {
        collapseSvcTopSearch(false);
        return;
      }
      if (window._currentSettingPage === 'acc-packages' && window._pkgSearchOpen && typeof collapsePkgTopSearch === 'function') {
        collapsePkgTopSearch(false);
        return;
      }
      if (window._currentSettingPage === 'acc-live-traffic' && window._trafficSearchOpen && typeof collapseTrafficTopSearch === 'function') {
        collapseTrafficTopSearch(false);
        return;
      }
      if (window._currentSettingPage === 'acc-notifications' && window._notifSearchOpen && typeof collapseNotifTopSearch === 'function') {
        collapseNotifTopSearch(false);
        return;
      }
      if (window._currentSettingPage === 'acc-topo-layers' && window._topoSearchOpen && typeof collapseTopoTopSearch === 'function') {
        collapseTopoTopSearch(false);
        return;
      }
      if (window._currentSettingPage === 'acc-activity-log' && window._actLogSearchOpen && typeof collapseActLogTopSearch === 'function') {
        collapseActLogTopSearch(false, false);
        return;
      }
      if (window._currentServiceDetail && typeof closeServiceDetail === 'function') {
        closeServiceDetail(triggerHistoryBack);
        return;
      }
      if (window._currentSettingPage === 'acc-packages' && window._pkgSubView && window._pkgSubView !== 'home' && typeof closePkgSubView === 'function') {
        closePkgSubView(triggerHistoryBack);
        return;
      }
      if (window._currentAdbDeviceDetail) {
        closeAdbDeviceDetail(triggerHistoryBack);
        return;
      }
      if (window._currentUsbWanDeviceDetail) {
        closeUsbWanDeviceDetail(triggerHistoryBack);
        return;
      }
      if (typeof stopAllPanelPolls === 'function') {
        stopAllPanelPolls('');
      }

      // If opened normally via pushState, pop cleanly so the history stack stays 1:1 (no duplicate #settings).
      if (triggerHistoryBack && window.location.hash.startsWith('#setting=') && history.state && history.state.page === 'setting-detail') {
        if (_safePopHistory(['setting-detail'], '#settings', { tab: 'settings', page: 'settings-home' })) return;
      }

      // Always transition deterministically to Settings Hub so UI Back never skips past #settings.
      if (window.location.hash.startsWith('#setting=')) {
        try {
          history.replaceState({ tab: 'settings', page: 'settings-home' }, '', '#settings');
        } catch (e) {}
      }

      const homeView = document.getElementById('settingsHomeView');
      const pageView = document.getElementById('settingsDetailPageView');

      if (pageView) pageView.style.display = 'none';
      if (homeView) homeView.style.display = 'flex';
      document.body.classList.remove('terminal-active');

      document.querySelectorAll('.settings-detail-panel').forEach(p => {
        p.style.display = 'none';
        p.classList.remove('page-active');
      });

      window._currentSettingPage = null;
      document.getElementById('opModeLanSaveBar')?.classList.remove('is-visible');
      updateSettingsPageActions(null);
      if (typeof setupTimer === 'function') setupTimer(true);
      if (typeof updateRebootTopbarBadge === 'function') updateRebootTopbarBadge();
      if (typeof updateStagedChangesTopbar === 'function') updateStagedChangesTopbar();

      if (window.location.hash.startsWith('#setting=')) {
        try {
          history.replaceState({ tab: 'settings', page: 'settings-home' }, '', '#settings');
        } catch (e) {}
      }

      if (window._directOverviewReturn) {
        window._directOverviewReturn = false;
        switchTab('overview', false, false);
        if (typeof rearmBackGuard === 'function') rearmBackGuard();
        return;
      }

      const tabSet = document.getElementById('tabSettings');
      const savedTop = window._savedSettingsScrollTop || 0;
      setTimeout(() => {
        if (window.innerWidth >= 900 && tabSet) {
          tabSet.scrollTo({ top: savedTop, behavior: 'instant' });
        } else {
          window.scrollTo({ top: savedTop, behavior: 'instant' });
        }
      }, 10);
    }

export function toggleAccordion(id) {
      openSettingPage(id, true);
    }

export function filterSettingsSearch(query) {
      const q = (query || '').toLowerCase().trim();
      const clearBtn = document.getElementById('settingsSearchClear');
      if (clearBtn) clearBtn.style.display = q.length > 0 ? 'block' : 'none';

      const cards = document.querySelectorAll('.settings-nav-card');
      cards.forEach(card => {
        if (!q) {
          card.style.display = 'flex';
          return;
        }
        const title = (card.querySelector('.snc-title') || {}).textContent || '';
        const desc = (card.querySelector('.snc-desc') || {}).textContent || '';
        const searchData = card.getAttribute('data-search') || '';
        const text = (title + ' ' + desc + ' ' + searchData).toLowerCase();
        card.style.display = text.includes(q) ? 'flex' : 'none';
      });
      document.querySelectorAll('#settingsGrid .mn-hub-section').forEach(sec => {
        if (sec.getAttribute('data-group') === 'Home Screen' || sec.getAttribute('data-group') === 'Home View') {
          sec.style.display = (!q || 'home screen home view dashboard default topology custom'.includes(q)) ? '' : 'none';
          return;
        }
        const visible = Array.from(sec.querySelectorAll('.settings-nav-card')).filter(c => c.style.display !== 'none');
        sec.style.display = visible.length > 0 ? '' : 'none';
        sec.querySelectorAll('.settings-nav-card').forEach(c => c.classList.remove('is-search-last'));
        if (visible.length > 0) {
          visible[visible.length - 1].classList.add('is-search-last');
        }
      });
    }

export function clearSettingsSearch() {
      const input = document.getElementById('settingsSearchInput');
      if (input) {
        input.value = '';
        filterSettingsSearch('');
        input.focus();
      }
    }

export function switchTab(tabId, keepSubpage = false, pushHistory = true) {
      if (tabId !== 'settings') {
        if (typeof stopRepeaterStatusPolling === 'function') stopRepeaterStatusPolling();
        if (typeof stopDiagExecution === 'function') stopDiagExecution();
        if (typeof stopSettingsObsPoll === 'function') stopSettingsObsPoll();
      }
      if (typeof stopObservatoryPoll === 'function') {
        stopObservatoryPoll();
      }
      const isDesktop = window.innerWidth >= 900;
      const dashContainer = document.getElementById('dashboardContainer');
      const tabOv = document.getElementById('tabOverview');
      const tabSet = document.getElementById('tabSettings');
      const menuBtn = document.getElementById('btnTopoMenu');

      if (tabId === 'settings') {
        if (typeof setupTimer === 'function') setupTimer();

        if (isDesktop) {
          // On Desktop: Keep layout visible on left, pause heavy SVG animations behind Settings to stop CPU burn
          if (dashContainer) dashContainer.classList.add('settings-side-open');
          document.body.classList.add('settings-side-open');
          if (tabOv) tabOv.style.display = 'block';
          if (tabSet) tabSet.style.display = 'block';
          if (menuBtn) menuBtn.classList.add('active');
          const svgEl = document.getElementById('usbBwSvg');
          const topoBox = document.querySelector('.usb-bw-container');
          if (svgEl && typeof svgEl.pauseAnimations === 'function') {
            try { svgEl.pauseAnimations(); } catch (e) {}
          }
          if (topoBox) topoBox.classList.add('topo-paused');
        } else {
          // On Mobile: Full screen Settings view (Pause SVG to save CPU/RAM)
          if (dashContainer) dashContainer.classList.remove('settings-side-open');
          document.body.classList.remove('settings-side-open');
          if (tabOv) tabOv.style.display = 'none';
          if (tabSet) tabSet.style.display = 'block';
          if (menuBtn) menuBtn.classList.remove('active');
          const svgEl = document.getElementById('usbBwSvg');
          const topoBox = document.querySelector('.usb-bw-container');
          if (svgEl && typeof svgEl.pauseAnimations === 'function') {
            try { svgEl.pauseAnimations(); } catch (e) {}
          }
          if (topoBox) topoBox.classList.add('topo-paused');
        }

        if (!keepSubpage && window._currentSettingPage) {
          closeSettingPage(false);
        }
        if (!keepSubpage && tabSet) {
          window._savedSettingsScrollTop = 0;
          tabSet.scrollTop = 0;
          requestAnimationFrame(() => { if (!window._currentSettingPage) tabSet.scrollTop = 0; });
        }
        if (typeof refreshOperationModeBadge === 'function') refreshOperationModeBadge();
        const tabSetVpn = document.getElementById('tabSettings');
      if (tabSetVpn && tabSetVpn.style.display !== 'none' && typeof refreshVpnHubStates === 'function') {
        refreshVpnHubStates();
      }
        if (pushHistory && window.location.hash !== '#settings' && !window.location.hash.startsWith('#setting=')) {
          try {
            history.pushState({ tab: 'settings' }, '', '#settings');
          } catch (e) {}
        }
      } else {
        // Default: overview (Topology)
        window.scrollTo(0, 0);
        if (dashContainer) dashContainer.classList.remove('settings-side-open');
        document.body.classList.remove('settings-side-open');
        if (tabOv) tabOv.style.display = 'block';
        if (tabSet) tabSet.style.display = 'none';
        if (menuBtn) menuBtn.classList.remove('active');
        const svgEl = document.getElementById('usbBwSvg');
        const topoBox = document.querySelector('.usb-bw-container');
        if (svgEl && typeof svgEl.unpauseAnimations === 'function') {
          try { svgEl.unpauseAnimations(); } catch (e) {}
        }
        if (topoBox) topoBox.classList.remove('topo-paused');
        const svgReady = svgEl && svgEl.children && svgEl.children.length > 0;
        if (!svgReady && typeof buildUsbBwSvg === 'function') {
          requestAnimationFrame(() => buildUsbBwSvg());
        } else if (svgReady && typeof fitTopologyToScreen === 'function' && !window._topoUserInteracted) {
          requestAnimationFrame(() => fitTopologyToScreen());
        }

        if (window._currentSettingPage) {
          closeSettingPage(false);
        }
        if (typeof stopAllPanelPolls === 'function') stopAllPanelPolls('');
        if (typeof setupTimer === 'function') setupTimer(true);
        if (pushHistory && window.location.hash !== '' && window.location.hash !== '#overview') {
          try {
            history.pushState({ __mnGuard: true, tab: 'overview' }, '', window.location.pathname + window.location.search);
          } catch (e) {}
        }
      }
    }

export function toggleSettingsMenu() {
      const isDesktop = window.innerWidth >= 900;
      const dashContainer = document.getElementById('dashboardContainer');
      const tabSet = document.getElementById('tabSettings');
      const isSideOpen = dashContainer && dashContainer.classList.contains('settings-side-open');
      const isTabSetVisible = tabSet && tabSet.style.display !== 'none';

      if (isDesktop ? isSideOpen : isTabSetVisible) {
        switchTab('overview');
      } else {
        switchTab('settings');
      }
    }

export function getTempColor(celsius) {
      if (celsius === undefined || celsius === null || isNaN(celsius) || celsius <= 0) return 'var(--text-main)';
      if (celsius < 38) return 'var(--mh-emerald)';
      if (celsius <= 43) return 'var(--mh-gold)';
      return 'var(--mh-rose)';
    }

export function getUsageColor(pct) {
      if (pct === undefined || pct === null || isNaN(pct) || pct <= 0) return 'var(--text-main)';
      if (pct < 60) return 'var(--mh-emerald)';
      if (pct <= 80) return 'var(--mh-gold)';
      return 'var(--mh-rose)';
    }

export function fmtBytes(bytes) {
      if (!bytes || bytes <= 0) return '0.00 MB';
      if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(2) + ' GB';
      return (bytes / 1048576).toFixed(2) + ' MB';
    }

export async function fetchData() {
      if (window._isFetchingData) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      window._isFetchingData = true;
      let res = null;
      try {
        const isQuick = !!window._currentSettingPage && window._currentSettingPage !== 'acc-lan-clients' && window._currentSettingPage !== 'acc-topo-layers';
        const endpoint = isQuick ? '/cgi-bin/status?mode=quick' : '/cgi-bin/status';
        res = await apiFetch(endpoint);
      } catch (e) {
        console.error("fetchData error", e);
        notifyRouterConnectionLost('Unable to reach router');
        window._isFetchingData = false;
        return;
      }
      try {
        if (res && res.ok) {
          notifyRouterConnectionRestored();
        }
        const data = await res.json();
        renderData(data);
        if (typeof checkSystemAlerts === 'function') {
          checkSystemAlerts(data);
        }
        if (!window._lastNotifBadgePoll || (Date.now() - window._lastNotifBadgePoll > 30000)) {
          window._lastNotifBadgePoll = Date.now();
          apiFetch('/cgi-bin/webhooks?action=get_notifications')
            .then(r => r.json())
            .then(list => {
              if (!Array.isArray(list)) return;
              const unread = list.filter(n => n && n.read !== true).length;
              updateNotificationBadge(unread);
              if (typeof notifyNewBrowserAlerts === 'function') notifyNewBrowserAlerts(list);
            })
            .catch(() => {});
        }
      } catch (e) {
        console.error("fetchData error", e);
      } finally {
        window._isFetchingData = false;
      }
    }

export function drawTrafficSparkline(rxHistory, txHistory) {
      const canvas = document.getElementById('trafficSparklineCanvas');
      if (!canvas || document.hidden) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rxPts = (rxHistory && rxHistory.length >= 2) ? rxHistory : [0, 0];
      const txPts = (txHistory && txHistory.length >= 2) ? txHistory : [0, 0];

      if (!window._sparkRectCache || !window._sparkRectCache.w) {
        const rect = canvas.getBoundingClientRect();
        window._sparkRectCache = { w: rect.width || 160, h: rect.height || 34 };
        if (typeof ResizeObserver !== 'undefined' && !window._sparkRO) {
          try {
            window._sparkRO = new ResizeObserver((entries) => {
              const r = entries[0]?.contentRect;
              if (r && r.width > 0) window._sparkRectCache = { w: r.width, h: r.height || 34 };
            });
            window._sparkRO.observe(canvas);
          } catch (e) {}
        }
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(window._sparkRectCache.w * dpr);
      const h = Math.round(window._sparkRectCache.h * dpr);

      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const cssW = w / dpr;
      const cssH = h / dpr;

      ctx.clearRect(0, 0, cssW, cssH);

      const isLight = document.documentElement.getAttribute('data-theme') === 'light';

      // Background grid line
      ctx.strokeStyle = isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(cssH * 0.5) + 0.5);
      ctx.lineTo(cssW, Math.round(cssH * 0.5) + 0.5);
      ctx.stroke();

      const maxVal = Math.max(2, ...rxPts, ...txPts) * 1.15;
      const rxStep = cssW / (rxPts.length - 1);
      const txStep = cssW / (txPts.length - 1);

      // --- 1. DOWNLOAD (RX) - MONOCHROME WHITE/BLACK ---
      const gradRx = ctx.createLinearGradient(0, 0, 0, cssH);
      if (isLight) {
        gradRx.addColorStop(0, 'rgba(9, 9, 11, 0.22)');
        gradRx.addColorStop(1, 'rgba(9, 9, 11, 0.01)');
      } else {
        gradRx.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
        gradRx.addColorStop(1, 'rgba(255, 255, 255, 0.01)');
      }

      ctx.beginPath();
      ctx.moveTo(0, cssH);
      rxPts.forEach((val, i) => {
        const y = cssH - ((val / maxVal) * (cssH - 6)) - 3;
        ctx.lineTo(i * rxStep, y);
      });
      ctx.lineTo(cssW, cssH);
      ctx.closePath();
      ctx.fillStyle = gradRx;
      ctx.fill();

      ctx.beginPath();
      rxPts.forEach((val, i) => {
        const y = cssH - ((val / maxVal) * (cssH - 6)) - 3;
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * rxStep, y);
      });
      ctx.strokeStyle = isLight ? '#09090b' : '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.shadowColor = isLight ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.6)';
      ctx.shadowBlur = isLight ? 0 : 4;
      ctx.stroke();

      // --- 2. UPLOAD (TX) - MONOCHROME ZINC/GRAY ---
      const gradTx = ctx.createLinearGradient(0, 0, 0, cssH);
      if (isLight) {
        gradTx.addColorStop(0, 'rgba(113, 113, 122, 0.15)');
        gradTx.addColorStop(1, 'rgba(113, 113, 122, 0.01)');
      } else {
        gradTx.addColorStop(0, 'rgba(161, 161, 170, 0.22)');
        gradTx.addColorStop(1, 'rgba(161, 161, 170, 0.01)');
      }

      ctx.beginPath();
      ctx.moveTo(0, cssH);
      txPts.forEach((val, i) => {
        const y = cssH - ((val / maxVal) * (cssH - 6)) - 3;
        ctx.lineTo(i * txStep, y);
      });
      ctx.lineTo(cssW, cssH);
      ctx.closePath();
      ctx.fillStyle = gradTx;
      ctx.fill();

      ctx.beginPath();
      txPts.forEach((val, i) => {
        const y = cssH - ((val / maxVal) * (cssH - 6)) - 3;
        if (i === 0) ctx.moveTo(0, y);
        else ctx.lineTo(i * txStep, y);
      });
      ctx.strokeStyle = isLight ? '#71717a' : '#a1a1aa';
      ctx.lineWidth = 1.4;
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.stroke();

      ctx.restore();
    }

export function renderMultiLinkMerger(ml, mob, liveTotalMbps) {
      if (!ml || !ml.links) return;
      const links = ml.links;
      const linkIds = ['usb3a', 'usb3b', 'usb2a', 'usb2b', 'wan'];

      let sumActiveMbps = 0;

      const activeLinks = links.filter(link => link.status === 'CONNECTED');
      let firstActiveSeen = false;

      links.forEach((link, idx) => {
        if (idx >= linkIds.length) return;
        const baseId = linkIds[idx];
        const speedEl = document.getElementById(baseId);
        const labelEl = document.getElementById('lbl-' + baseId);
        const metaEl = document.getElementById('meta-' + baseId);
        const pathEl = document.getElementById('path-' + baseId);
        const dotEl = document.getElementById('dev-dot-' + baseId);

        const isConnected = link.status === 'CONNECTED';
        let mbpsVal = 0;
        const hasByteCounters = link.rx_bytes !== undefined || link.tx_bytes !== undefined;
        if (isConnected && hasByteCounters) {
          if (!window._topologyLinkRateStats) window._topologyLinkRateStats = {};
          const key = link.id || String(idx);
          const now = Date.now();
          const bytes = (Number(link.rx_bytes) || 0) + (Number(link.tx_bytes) || 0);
          const previous = window._topologyLinkRateStats[key];
          if (previous && bytes >= previous.bytes && now > previous.time) {
            mbpsVal = ((bytes - previous.bytes) * 8) / ((now - previous.time) * 1000);
          }
          window._topologyLinkRateStats[key] = { bytes, time: now };
        } else if (isConnected && activeLinks.length === 1 && !firstActiveSeen) {
          mbpsVal = Math.max(0, Number(liveTotalMbps) || 0);
        }
        if (isConnected) {
          firstActiveSeen = true;
          sumActiveMbps += mbpsVal;
        }

        if (speedEl) {
          speedEl.textContent = mbpsVal.toFixed(1) + ' Mbps';
          if (isConnected) {
            speedEl.classList.remove('offline');
          } else {
            speedEl.classList.add('offline');
          }
        }

        if (labelEl) {
          labelEl.textContent = link.label || (link.type.toUpperCase() + ' #' + (idx + 1));
        }

        if (metaEl) {
          if (isConnected) {
            const devName = (mob && mob.model) ? mob.model : (link.model || link.id);
            metaEl.innerHTML = `<span class="link-live-badge active">CONNECTED</span> • ${escapeHtml(devName)}`;
          } else {
            metaEl.innerHTML = `<span class="link-live-badge standby">STANDBY</span> • ${escapeHtml(link.model || 'Slot Ready')}`;
          }
        }

        if (pathEl) {
          if (isConnected) {
            pathEl.style.opacity = '1';
            pathEl.style.strokeDasharray = '5 13';
            pathEl.style.animationPlayState = 'running';
          } else {
            pathEl.style.opacity = '0.2';
            pathEl.style.strokeDasharray = '2 8';
            pathEl.style.animationPlayState = 'paused';
          }
        }

        if (dotEl) {
          if (isConnected) {
            dotEl.style.opacity = '1';
            dotEl.style.animationPlayState = 'running';
          } else {
            dotEl.style.opacity = '0.35';
            dotEl.style.animationPlayState = 'paused';
          }
        }
      });

      const combinedEl = document.getElementById('combined');
      if (combinedEl) {
        const combinedLiveMbps = Math.max(0, Number(liveTotalMbps) || 0, sumActiveMbps);
        combinedEl.textContent = combinedLiveMbps.toFixed(1) + ' Mbps';
      }

      const activeSrcEl = document.getElementById('multilinkActiveSources');
      if (activeSrcEl) {
        const act = String(ml.active_count || 0).padStart(2, '0');
        activeSrcEl.textContent = `${act} / 05 ACTIVE`;
      }

      const modeEl = document.getElementById('multilinkMode');
      if (modeEl) {
        modeEl.textContent = ml.mode || ((ml.active_count || 0) > 1 ? 'ECMP L4 BALANCED' : 'SINGLE ACTIVE');
      }

      const statusTextEl = document.getElementById('multilinkStatusText');
      if (statusTextEl) {
        const count = Number(ml.active_count || 0);
        statusTextEl.textContent = count > 1 ? `MULTI LINK ACTIVE • ${count} LINKS MERGED` : (count === 1 ? 'SINGLE WAN ACTIVE • STANDBY' : 'STANDBY • NO ACTIVE UPLINK');
      }
    }

export function selectFleetSlot(slotIdx) {
      window.selectedFleetSlot = slotIdx;
      renderFleetMatrix(window._cachedMultilink, window._cachedAdbDevices, window._cachedMobile);
      const links = (window._cachedMultilink && window._cachedMultilink.links) || [];
      const link = links[slotIdx] || null;
      const inspectLabel = document.getElementById('inspectDeviceLabel');

      if (link && link.status === 'CONNECTED') {
        if (inspectLabel) inspectLabel.textContent = `SLOT #${String(slotIdx + 1).padStart(2, '0')} • ${link.model || link.label}`;
        // If device has an ADB serial, fetch individual telemetry
        const adbList = window._cachedAdbDevices || [];
        const matchedAdb = adbList[slotIdx] || adbList[0];
        if (matchedAdb && matchedAdb.serial) {
          fetchSelectedSlotTelemetry(matchedAdb.serial);
        }
      } else {
        if (inspectLabel) inspectLabel.textContent = `SLOT #${String(slotIdx + 1).padStart(2, '0')} • STANDBY (Port Ready)`;
      }
    }

export async function fetchSelectedSlotTelemetry(serial) {
      try {
        const res = await apiFetch('/cgi-bin/device?action=telemetry&serial=' + encodeURIComponent(serial));
        const data = await res.json();
        if (data && data.status === 'ok') {
          const id = data.identity || {};
          const r = data.radio || {};
          const b = data.battery || {};
          const t = data.thermals || {};
          const m = data.memory || {};

          const pModel = document.getElementById('topolPhoneModel');
          if (pModel) pModel.innerText = id.model || '5G Modem';
          const pBatt = document.getElementById('topolPhoneBatt');
          if (pBatt) pBatt.innerText = `${b.level || 79}% (${b.temp_c || 35.0}°C)`;
          const pCpu = document.getElementById('topolPhoneCpu');
          if (pCpu) pCpu.innerText = `${t.cpu_c || 42.0}°C`;
          const pRam = document.getElementById('topolPhoneRam');
          if (pRam) pRam.innerText = `${m.used_pct || 50}%`;
          const pUptime = document.getElementById('topolPhoneUptime');
          if (pUptime) pUptime.innerText = data.uptime || '--';

          const sCarrier = document.getElementById('topolCarrier');
          if (sCarrier) sCarrier.innerText = r.operator || '--';
          const sBand = document.getElementById('topolServingBand');
          if (sBand) sBand.innerText = r.band ? `${r.band}${r.frequency ? ' • ' + r.frequency : ''}` : '--';
          const sRsrp = document.getElementById('topolRsrp');
          if (sRsrp) sRsrp.innerText = (r.rsrp_dbm !== undefined && r.rsrp_dbm !== null && r.rsrp_dbm !== '' && r.rsrp_dbm !== '--') ? `${r.rsrp_dbm} dBm` : '--';
          const sSinr = document.getElementById('topolSinr');
          if (sSinr) sSinr.innerText = (r.sinr_db !== undefined && r.sinr_db !== null && r.sinr_db !== '' && r.sinr_db !== '--') ? `${r.sinr_db} dB` : '--';
          const sArfcn = document.getElementById('topolArfcn');
          if (sArfcn) sArfcn.innerText = r.arfcn || '--';
          const sName = document.getElementById('topolServingName');
          if (sName) sName.innerText = r.pci ? `Tower PCI ${r.pci}` : 'No Signal';
        }
      } catch (e) {
        console.error('fetchSelectedSlotTelemetry error', e);
      }
    }

export function renderFleetMatrix(ml, adbList, mob) {
      window._cachedMultilink = ml;
      window._cachedAdbDevices = adbList || [];
      window._cachedMobile = mob;

      const grid = document.getElementById('fleetMatrixGrid');
      if (!grid) return;

      const links = (ml && Array.isArray(ml.links)) ? ml.links : [];
      const totalSlots = 16;
      let activeCount = 0;
      let html = '';

      for (let i = 0; i < totalSlots; i++) {
        const link = links[i] || { slot: i + 1, status: 'STANDBY', type: (i < 8 ? 'usb3' : (i < 15 ? 'usb2' : 'wan')), model: 'Port Ready', speed_mbps: 0 };
        const isConnected = link.status === 'CONNECTED';
        if (isConnected) activeCount++;
        const isSelected = (i === window.selectedFleetSlot);
        const slotNum = String(i + 1).padStart(2, '0');
        const typeLabel = link.type === 'wan' ? 'WAN 1G' : (link.type === 'usb3' ? 'USB 3.0' : 'USB 2.0');
        const modelLabel = isConnected ? (link.model || 'Connected Device') : 'STANDBY';
        const speedText = isConnected ? `${Number(link.speed_mbps || 0).toFixed(1)}M` : 'Ready';

        html += `
          <div class="fleet-slot-card ${isSelected ? 'active-inspect' : ''}" onclick="selectFleetSlot(${i})">
            <div class="fleet-slot-top">
              <span class="fleet-slot-num">#${slotNum}</span>
              <span class="fleet-slot-dot ${isConnected ? 'online' : ''}"></span>
            </div>
            <div class="fleet-slot-model" title="${escapeHtml(modelLabel)}">${escapeHtml(modelLabel)}</div>
            <div class="fleet-slot-meta">
              <span>${typeLabel}</span>
              <span>${speedText}</span>
            </div>
          </div>
        `;
      }

      grid.innerHTML = html;

      const countBadge = document.getElementById('fleetActiveCountText');
      if (countBadge) {
        countBadge.textContent = `${activeCount} / 16 ACTIVE`;
      }
    }

export function initNavigationSearch() {
  window.addEventListener('popstate', (e) => {
        const keepCurrentHash = (targetHash) => {
          const dest = targetHash || (window.location.pathname + window.location.search);
          const cur = targetHash ? window.location.hash : (window.location.pathname + window.location.search + window.location.hash);
          if (cur === dest) return;
          try {
            // NEVER replaceState on popstate — pushState preserves __mnBase / __mnGuard / #settings below!
            history.pushState({ tab: window._currentSettingPage ? 'settings' : 'overview', page: window._currentSettingPage ? 'setting-detail' : 'guard', __mnGuard: !window._currentSettingPage }, '', dest);
          } catch (err) {}
        };
  
        // -1. If Exit / Logout confirmation modal is open, Back simply discards it and stays inside MAXNET!
        const logoutModal = document.getElementById('logoutConfirmModal');
        if (logoutModal && logoutModal.style.display !== 'none' && logoutModal.classList.contains('active')) {
          hideLogoutConfirm();
          return;
        }
  
        // 0. Close ANY active modal overlay first (universal guard so Back never exits under a modal!)
        const activeOverlays = Array.from(document.querySelectorAll('.android-modal-overlay.active, .logout-modal-backdrop.active'));
        if (activeOverlays.length > 0) {
          const top = activeOverlays[activeOverlays.length - 1];
          if (top.id === 'routerTransitionModalOverlay') {
            if (!window._routerTransitionNonDismissible) dismissRouterTransitionModal();
            if (window._currentSettingPage) {
              keepCurrentHash('#setting=' + encodeURIComponent(window._currentSettingPage) + (window._trafficSearchOpen ? '&search=1' : ''));
            } else if (document.getElementById('tabSettings')?.style.display !== 'none') {
              keepCurrentHash('#settings');
            } else {
              rearmBackGuard();
            }
            return;
          }
          if (top.id === 'adbKeysModalOverlay' && window._adbImportBusy) {
            keepCurrentHash(window.location.hash || '#setting=acc-adb-device');
            return;
          }
          if (top.id === 'factoryResetModalOverlay') closeFactoryResetModal();
          else if (top.id === 'trafficSortFilterModal') closeTrafficSortFilterModal(true);
          else if (top.id === 'settingEditModalOverlay') closeSettingModal(false);
          else if (top.id === 'logoutConfirmModal') hideLogoutConfirm();
          else if (top.id === 'opModeSwitchModal' && typeof top._cancel === 'function') top._cancel();
          else closeModalOverlay(top);
          if (window._currentSettingPage) {
            const expPrefix = '#setting=' + encodeURIComponent(window._currentSettingPage);
            if (!window.location.hash.startsWith(expPrefix)) {
              keepCurrentHash(expPrefix + (window._trafficSearchOpen ? '&search=1' : ''));
            }
          } else if (document.getElementById('tabSettings')?.style.display !== 'none') {
            keepCurrentHash('#settings');
          } else {
            rearmBackGuard();
          }
          return;
        }
  
        // 0b. If Traffic Flow Detail view is open, return to Internet Traffic list!
        if (window._settingsFlowDetailOpen && typeof closeSettingsFlowDetail === 'function') {
          closeSettingsFlowDetail(true);
          keepCurrentHash('#setting=acc-live-traffic');
          return;
        }
  
        // 0c. If Internet Traffic inline search bar is open, fold it and STAY inside Internet Traffic!
        if (window._currentSettingPage === 'acc-live-traffic' && window._trafficSearchOpen && typeof collapseTrafficTopSearch === 'function') {
          collapseTrafficTopSearch(false, true);
          keepCurrentHash('#setting=acc-live-traffic');
          return;
        }
  
        // 0d. If Notifications inline search bar is open, fold it and STAY inside Notifications!
        if (window._currentSettingPage === 'acc-notifications' && window._notifSearchOpen && typeof collapseNotifTopSearch === 'function') {
          collapseNotifTopSearch(false, true);
          keepCurrentHash('#setting=acc-notifications');
          return;
        }
  
        // 0e. If Topology Settings inline search bar is open, fold it and STAY inside Topology Settings!
        if (window._currentSettingPage === 'acc-topo-layers' && window._topoSearchOpen && typeof collapseTopoTopSearch === 'function') {
          collapseTopoTopSearch(false, true);
          keepCurrentHash('#setting=acc-topo-layers');
          return;
        }
        if (window._currentSettingPage === 'acc-activity-log' && window._actLogSearchOpen && typeof collapseActLogTopSearch === 'function') {
          collapseActLogTopSearch(false, true);
          keepCurrentHash('#setting=acc-activity-log');
          return;
        }
  
        // 0f. If DHCP Clients inline search bar is open, fold it and STAY inside DHCP Clients!
        if (window._currentSettingPage === 'acc-lan-clients' && window._dhcpSearchOpen && typeof collapseDhcpTopSearch === 'function') {
          collapseDhcpTopSearch(false, true);
          keepCurrentHash('#setting=acc-lan-clients');
          return;
        }
        if (window._currentSettingPage === 'acc-services' && window._svcSearchOpen && typeof collapseSvcTopSearch === 'function') {
          collapseSvcTopSearch(false, true);
          keepCurrentHash('#setting=acc-services');
          return;
        }
        if (window._currentSettingPage === 'acc-packages' && window._pkgSearchOpen && typeof collapsePkgTopSearch === 'function') {
          const pv = window._pkgSubView === 'install' ? '&view=install' : (window._pkgSubView === 'installed' ? '&view=installed' : '');
          collapsePkgTopSearch(false, true);
          keepCurrentHash('#setting=acc-packages' + pv);
          return;
        }
  
        // 0g. If Day Parting Limit editor is open, prompt Save/Discard if dirty or return to templates list!
        if (window._currentSettingPage === 'acc-daypart' && window._daypartEditorOpen && typeof requestCloseDaypartEditor === 'function') {
          if (typeof isDaypartDraftDirty === 'function' && isDaypartDraftDirty()) {
            keepCurrentHash(window.location.hash || '#setting=acc-daypart&tpl=edit');
            requestCloseDaypartEditor(false);
          } else {
            closeDaypartEditor(false, true);
            keepCurrentHash('#setting=acc-daypart');
          }
          return;
        }
        if (window._currentSettingPage === 'acc-daypart' && window._daypartAttemptDevice && typeof closeDaypartAttemptDevice === 'function') {
          closeDaypartAttemptDevice(false);
          keepCurrentHash('#setting=acc-daypart');
          return;
        }
  
        // 1. If setting edit modal popup is open (legacy display:flex without .active)
        if (window._isSettingModalOpen || (document.getElementById('settingEditModalOverlay') && document.getElementById('settingEditModalOverlay').style.display === 'flex')) {
          closeSettingModal(false);
          return;
        }
  
        // 1b. If Access Point Detail View is open, close it and return to Access Points list!
        if (window._currentApDetail) {
          closeApDetailPage(false);
          return;
        }
  
        // 2. If DHCP Device Detail View is open, close it and return to DHCP list!
        if (window._currentDhcpClientDetail) {
          closeDhcpClientDetail(false);
          return;
        }
  
        // 2b. If ADB search bar is open or ADB Device Detail / sub-view is open, step back 1 layer cleanly!
        if (window._adbSearchOpen && typeof collapseAdbTopSearch === 'function') {
          collapseAdbTopSearch();
          keepCurrentHash(window.location.hash || '#setting=acc-adb-device');
          return;
        }
        if (window._currentAdbDeviceDetail) {
          const curHashAdb = window.location.hash || '';
          if (curHashAdb.startsWith('#setting=acc-adb-device')) {
            if (curHashAdb.includes('&dev=')) {
              const devSer = decodeURIComponent(curHashAdb.split('&dev=')[1].split('&')[0]);
              const subVal = curHashAdb.includes('&sub=') ? decodeURIComponent(curHashAdb.split('&sub=')[1].split('&')[0]) : 'controls';
              if (window._currentAdbDeviceDetail !== devSer) {
                openAdbDeviceDetail(devSer, false);
              }
              if (['sms', 'calls', 'contacts', 'apps', 'files'].includes(subVal)) {
                switchAdbSubView(subVal, false);
              } else {
                switchAdbSubView('controls', false);
              }
            } else {
              // URL already popped past &dev= -> close straight to ADB list!
              window._currentAdbSubView = 'controls';
              closeAdbDeviceDetail(false);
            }
            return;
          }
          window._currentAdbSubView = 'controls';
          closeAdbDeviceDetail(false);
          return;
        }
        // 2b2. If USB Tethering Device Detail View is open, return to device list!
        if (window._currentUsbWanDeviceDetail) {
          closeUsbWanDeviceDetail(false);
          return;
        }
  
        // 2c. If Service Detail View is open, close it and return to Service Manager!
        if (window._currentServiceDetail && typeof closeServiceDetail === 'function') {
          const curSvcHash = window.location.hash || '';
          if (!curSvcHash.startsWith('#setting=acc-services') || !curSvcHash.includes('&svc=')) {
            closeServiceDetail(false);
            if (!curSvcHash.startsWith('#setting=acc-services')) keepCurrentHash('#setting=acc-services');
            return;
          }
        }
  
        // 2d. If Package Manager sub-view is open, follow the hash cleanly (1 level at a time, zero stack corruption)!
        if (window._currentSettingPage === 'acc-packages' && window._pkgSubView && window._pkgSubView !== 'home') {
          const curPkgHash = window.location.hash || '';
          if (curPkgHash.startsWith('#setting=acc-packages') && typeof syncPkgViewFromHash === 'function') {
            syncPkgViewFromHash(curPkgHash);
            return;
          }
          if (typeof closePkgSubView === 'function') {
            closePkgSubView(false);
            keepCurrentHash(window._pkgSubView === 'home' ? '#setting=acc-packages' : `#setting=acc-packages&view=${window._pkgSubView}`);
            return;
          }
        }
  
        // 2e. If Operation Mode role detail (e.g. Repeater) is open, return to Operation Mode list!
        if (window._currentSettingPage === 'acc-operation-mode' && window._opModeDetailRole && typeof closeOperationModeDetail === 'function') {
          const curOpHash = window.location.hash || '';
          if (!curOpHash.includes('&role=')) {
            closeOperationModeDetail(false);
            keepCurrentHash('#setting=acc-operation-mode');
            return;
          }
        }
  
        const hash = window.location.hash || '';
  
        if (window._currentSettingPage) {
          if (hash.startsWith('#setting=')) {
            const rawId = decodeURIComponent(hash.replace('#setting=', ''));
            const newId = rawId.split('&')[0] === 'acc-access-points' ? 'acc-mesh-network' : rawId.split('&')[0];
            if (newId && newId !== window._currentSettingPage) {
              openSettingPage(newId, false);
            } else if (newId === 'acc-mesh-network') {
              if (rawId.includes('&ap=')) {
                const apId = decodeURIComponent(rawId.split('&ap=')[1].split('&')[0]);
                if (apId) openApDetailPage(apId, false);
              } else {
                closeApDetailPage(false);
              }
            } else if (newId === 'acc-lan-clients') {
              if (rawId.includes('&client=')) {
                const clientIp = decodeURIComponent(rawId.split('&client=')[1].split('&')[0]);
                const subView = rawId.includes('&sub=') ? decodeURIComponent(rawId.split('&sub=')[1].split('&')[0]) : '';
                const nextSub = ['internet', 'sites', 'ports'].includes(subView) ? subView : null;
                if (clientIp) {
                  if (window._currentDhcpClientDetail === clientIp && window._currentDhcpSubView !== nextSub) {
                    window._currentDhcpSubView = nextSub;
                    const dev = (S.cachedClients || []).find(x => x.ip === clientIp) || { ip: clientIp };
                    renderDhcpClientDetail(dev);
                  } else {
                    window._currentDhcpSubView = nextSub;
                    openDhcpClientDetail(clientIp, false);
                  }
                }
              } else {
                window._currentDhcpSubView = null;
                closeDhcpClientDetail(false);
              }
            } else if (newId === 'acc-services') {
              if (rawId.includes('&svc=')) {
                const svcId = decodeURIComponent(rawId.split('&svc=')[1].split('&')[0]);
                if (svcId && typeof openServiceDetail === 'function') openServiceDetail(svcId, false);
              } else if (typeof closeServiceDetail === 'function') {
                closeServiceDetail(false);
              }
            } else if (newId === 'acc-packages') {
              if (typeof syncPkgViewFromHash === 'function') syncPkgViewFromHash(hash);
            } else if (newId === 'acc-operation-mode') {
              if (rawId.includes('&role=')) {
                const roleVal = decodeURIComponent(rawId.split('&role=')[1].split('&')[0]);
                if (roleVal && typeof openOperationModeDetail === 'function') openOperationModeDetail(roleVal, false);
              } else if (typeof closeOperationModeDetail === 'function') {
                closeOperationModeDetail(false);
              }
            } else if (newId === 'acc-usb-wan') {
              if (rawId.includes('&usbdev=')) {
                const devId = decodeURIComponent(rawId.split('&usbdev=')[1].split('&')[0]);
                if (devId) openUsbWanDeviceDetail(devId, false);
              } else {
                closeUsbWanDeviceDetail(false);
              }
            } else if (newId === 'acc-adb-device') {
              if (rawId.includes('&dev=')) {
                const devSer = decodeURIComponent(rawId.split('&dev=')[1].split('&')[0]);
                const subVal = rawId.includes('&sub=') ? decodeURIComponent(rawId.split('&sub=')[1].split('&')[0]) : '';
                if (devSer) openAdbDeviceDetail(devSer, false);
                if (['sms', 'calls', 'contacts', 'apps', 'files'].includes(subVal)) switchAdbSubView(subVal, false);
                else switchAdbSubView('controls', false);
              } else {
                window._currentAdbSubView = 'controls';
                closeAdbDeviceDetail(false);
              }
            }
          } else {
            const returnToOverview = window._directOverviewReturn || (window._currentSettingPage === 'acc-notifications' && (!hash || hash === '#overview'));
            if (returnToOverview) {
              window._directOverviewReturn = true;
              closeSettingPage(false);
            } else {
              // Step back to Settings Hub WITHOUT overwriting __mnGuard below it!
              closeSettingPage(false);
              if (e.state && (e.state.__mnBase || e.state.__mnGuard)) {
                keepCurrentHash('#settings');
              } else {
                try { history.replaceState({ tab: 'settings', page: 'settings-home' }, '', '#settings'); } catch (err) {}
              }
            }
          }
          return;
        }
  
        // If user is on Settings Hub and hits Back:
        const tabSettings = document.getElementById('tabSettings');
        const isSettingsTabActive = tabSettings && tabSettings.style.display !== 'none';
        if (isSettingsTabActive) {
          if (hash.startsWith('#setting=')) {
            const rawId = decodeURIComponent(hash.replace('#setting=', ''));
            const sId = rawId.split('&')[0] === 'acc-access-points' ? 'acc-mesh-network' : rawId.split('&')[0];
            if (sId) {
              openSettingPage(sId, false);
              if (sId === 'acc-mesh-network' && rawId.includes('&ap=')) {
                const apId = decodeURIComponent(rawId.split('&ap=')[1].split('&')[0]);
                if (apId) openApDetailPage(apId, false);
              }
              if (sId === 'acc-adb-device' && rawId.includes('&dev=')) {
                const devSer = decodeURIComponent(rawId.split('&dev=')[1].split('&')[0]);
                if (devSer) openAdbDeviceDetail(devSer, false);
              }
            }
          } else if (hash !== '#settings') {
            // Step back cleanly to Topology AND re-arm root exit guard!
            switchTab('overview', false, false);
            rearmBackGuard();
          }
          return;
        }
  
        // If user is on Overview/Topology and presses Forward into settings:
        if (hash === '#settings') {
          switchTab('settings', false, false);
        } else if (hash.startsWith('#setting=')) {
          const rawId = decodeURIComponent(hash.replace('#setting=', ''));
          const sId = rawId.split('&')[0] === 'acc-access-points' ? 'acc-mesh-network' : rawId.split('&')[0];
          if (sId) {
            switchTab('settings', true, false);
            openSettingPage(sId, false);
            if (sId === 'acc-mesh-network' && rawId.includes('&ap=')) {
              const apId = decodeURIComponent(rawId.split('&ap=')[1].split('&')[0]);
              if (apId) openApDetailPage(apId, false);
            }
            if (sId === 'acc-adb-device' && rawId.includes('&dev=')) {
              const devSer = decodeURIComponent(rawId.split('&dev=')[1].split('&')[0]);
              if (devSer) openAdbDeviceDetail(devSer, false);
            }
          }
        } else if (localStorage.getItem('maxnet_token') && !window._allowExit && (!e.state || e.state.__mnBase || !e.state.__mnGuard)) {
          // User pressed Back at the root (about to leave/close the site!) -> block exit & show Discard / Logout popup!
          rearmBackGuard();
          showExitConfirmModal();
        } else {
          switchTab('overview', false, false);
        }
      });
  window.addEventListener('load', () => {
        // Ensure base + guard history entries exist so Back never unexpectedly exits
        installBackGuard();
        if (!localStorage.getItem('maxnet_token')) return;
        if (window._currentSettingPage) return;
  
        if (window.location.hash.startsWith('#setting=')) {
          const rawSetting = decodeURIComponent(window.location.hash.replace('#setting=', ''));
          const sId = rawSetting.split('&')[0] === 'acc-access-points' ? 'acc-mesh-network' : rawSetting.split('&')[0];
          if (sId) {
            setTimeout(() => {
              switchTab('settings', true, false);
              openSettingPage(sId, false);
              if (sId === 'acc-mesh-network' && rawSetting.includes('&ap=')) {
                const apId = decodeURIComponent(rawSetting.split('&ap=')[1].split('&')[0]);
                if (apId) openApDetailPage(apId, false);
              }
              if (sId === 'acc-adb-device' && rawSetting.includes('&dev=')) {
                const devSer = decodeURIComponent(rawSetting.split('&dev=')[1].split('&')[0]);
                const subVal = rawSetting.includes('&sub=') ? decodeURIComponent(rawSetting.split('&sub=')[1].split('&')[0]) : '';
                if (devSer) openAdbDeviceDetail(devSer, false);
                if (['sms', 'calls', 'contacts', 'apps', 'files'].includes(subVal)) switchAdbSubView(subVal, false);
              }
            }, 150);
          }
        } else if (window.location.hash === '#settings') {
          setTimeout(() => {
            switchTab('settings', false, false);
          }, 150);
        }
      });
  window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (typeof closeDhcpIndicatorTooltip === 'function') closeDhcpIndicatorTooltip();
          const openBackdrops = Array.from(document.querySelectorAll('.android-modal-overlay.active, .logout-modal-backdrop.active'));
          if (openBackdrops.length > 0) {
            const topModal = openBackdrops[openBackdrops.length - 1];
            if (topModal.id === 'routerTransitionModalOverlay') {
              if (window._routerTransitionNonDismissible) return;
              dismissRouterTransitionModal();
              return;
            }
            if (topModal.id === 'settingEditModalOverlay') { closeSettingModal(); return; }
            if (topModal.id === 'topoNodeDetailOverlay') { closeTopoNodeDetail(); return; }
            if (topModal.id === 'topoEvidenceModalOverlay') { closeTopoEvidenceModal(); return; }
            if (topModal.id === 'topoJsonModalOverlay') { closeTopoJsonModal(); return; }
            if (topModal.id === 'adbKeysModalOverlay') { if (!window._adbImportBusy) closeImportAdbKeysModal(); return; }
            if (topModal.id === 'adbScreenshotModalOverlay') { closeAdbScreenshotModal(); return; }
            if (topModal.id === 'repeaterConnectModalOverlay') { closeRepeaterConnectModal(); return; }
            if (topModal.id === 'dhcpHistoryModalOverlay') { closeDhcpHistoryModal(); return; }
            if (topModal.id === 'sslHelpModalOverlay') { closeSslHelpModal(); return; }
            if (topModal.id === 'factoryResetModalOverlay') { closeFactoryResetModal(); return; }
            if (topModal.id === 'trafficSortFilterModal') { closeTrafficSortFilterModal(false); return; }
            if (topModal.id === 'betaWarningModalOverlay') { closeBetaWarningModal(); return; }
            if (topModal.id === 'firmwareFlashModalOverlay') { closeFirmwareFlashModal(); return; }
            if (topModal.id === 'ramBootModalOverlay') { closeRamBootModal(); return; }
            if (topModal.id === 'rebootRequiredModalOverlay') { closeRebootRequiredModal(false); return; }
            if (topModal.id === 'logoutConfirmModal') { hideLogoutConfirm(); return; }
            if (topModal.id === 'opModeSwitchModal' && typeof topModal._cancel === 'function') { topModal._cancel(); return; }
            closeModalOverlay(topModal);
            return;
          }
          const modal = document.getElementById('logoutConfirmModal');
          if (modal && modal.style.display !== 'none') {
            hideLogoutConfirm();
            return;
          }
          if (window._currentSettingPage) {
            closeSettingPage();
          } else {
            const tabSettings = document.getElementById('tabSettings');
            if (tabSettings && tabSettings.style.display !== 'none') {
              switchTab('overview');
            }
          }
        }
      });
  window.selectedFleetSlot = 0;
  window._cachedMultilink = null;
  window._cachedAdbDevices = [];
  window._cachedMobile = null;
}
