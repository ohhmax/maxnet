// MAXNET Router OS — Settings Shell & Validation
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { stopObsGlobe } from '../core/obs-globe.js';
import { apiFetch, stopAllPanelPolls } from './01-core-auth.js';
import { closeUsbWanDeviceDetail, loadUsbWanConfig, openUsbWanDeviceDetail, startUsbLivePing, startUsbWanLiveWatch, stopUsbLivePing, stopUsbWanLiveWatch } from './03-usb-wan.js';
import { switchTab } from './04-navigation-search.js';
import { applyDashboardMode, closeTopoMoreMenu, getDashboardMode, syncTopoDisplayToggles } from './05-topology.js';
import { closeDhcpClientDetail, closeDhcpIndicatorTooltip, closeDhcpMoreMenu, closeDmDetailMoreMenu, collapseDhcpTopSearch, fetchBlockedList, openDhcpClientDetail, renderClientsCards, renderDmDefaultProfileBanner, startDhcpClientsLivePoll, stopDhcpClientsLivePoll } from './06-clients-dhcp.js';
import { collapseTopoTopSearch, fetchTopologyLayers } from './07-topology-layers.js';
import { collapseAdbTopSearch } from './08-adb-devices.js';
import { ipv4ToInt, isValidHostNetmask, isValidMac, isValidUsableIpv4, parseAndValidateDnsList, updateRebootTopbarBadge, updateStagedChangesTopbar, validateIPv4NetworkRelation } from './09-settings-modals.js';
import { closeAdbDeviceDetail, closeAdbMoreMenu, closeActLogMoreMenu, closeSessionsMoreMenu, closeUsbWanMoreMenu, collapseActLogTopSearch, fetchActiveSessions, fetchAdbDeviceList, fetchFirewallSettings, fetchSecuritySettings, loadUsbVbusStatus, openAdbDeviceDetail, startActLogLivePoll, stopActLogLivePoll } from './10-security-sessions.js';
import { canShareSupportReportFile, prefetchSupportReportForShare, stopDiagExecution, switchDiagMainTab, updateSupportReportShareVisibility } from './11-diagnostics-bench.js';
import { fetchNetworkConfig, loadGamingSettings, loadPppoeConfig, selectPppoeUiMode, switchNetSubTab } from './12-network-pppoe-gaming.js';
import { loadDufsConfig } from './13-storage-dufs-smb.js';
import { closeNotifMoreMenu, closeWidgetLibMoreMenu, collapseNotifTopSearch, collapseWidgetLibTopSearch, loadEventTriggersPage, loadNotificationsPage, loadWebhooksConfig } from './14-notifications-webhooks.js';
import { closeLogsMoreMenu, closeServiceDetail, closeWifiMoreMenu, collapsePkgTopSearch, collapseSvcTopSearch, fetchDiscoveredIntegrations, fetchLogs, fetchPackages, openPkgSubView, openServiceDetail, startServicesLivePoll, stopServicesLivePoll, syncPkgViewFromHash } from './15-logs-services-packages.js';
import { closeTermMoreMenu, initNativeTerminal } from './16-terminal-cli.js';
import { fetchCloudflareConfig, fetchSmbConfig, fetchTailscale, fetchV2rayConfig, renderV2raySubPageList, startCfLivePoll, stopCfLivePoll } from './17-vpn-suite.js';
import { bindUpdateTitleSecretTap, checkLatestFirmwareUpdate, showToast, syncBetaToggleVisibility } from './18-firmware-backup.js';
import { fetchWifiConfig, loadSystemSettings, saveSystemSettingsPage } from './19-wifi-repeater.js';
import { fetchHwGesturesConfig, fetchKernelTuning, loadEncryptedDns, loadEncryptedDnsSummary } from './20-edns-hardware-kernel.js';
import { escapeHtml, initAboutSupportLink, initWebUiSettingsPage, saveWifiSettings, setupTimer } from './21-wifi-radar-webui.js';
import { closeSysInfoMoreMenu, fetchDeviceInfo, startHardwarePoll, startHealthHistoryPoll, stopHardwarePoll, stopHealthHistoryPoll, switchDeviceHwTab } from './22-device-info-health.js';
import { applyApModeRestrictions, closeApDetailPage, closeOperationModeDetail, focusOpModeWifiUplink, loadAccessPointsPage, loadOperationModePage, openApDetailPage, openOperationModeDetail } from './23-opmode-mesh.js';
import { closeDaypartEditor, closeDaypartSettingsMenu, fetchAdblockSettings, fetchDaypartSettings } from './24-daypart-adblock.js';
import { closeSettingsFlowDetail, collapseTrafficTopSearch, startSettingsObsPoll, stopSettingsObsPoll, switchTrafficSubTab, switchWifiSubTab } from './25-observatory-monitor.js';

export function switchUsbWanMainTab(tab) {
      const t = (tab === 'settings') ? 'settings' : 'devices';
      window._usbWanMainTab = t;
      const dv = document.getElementById('usbWanMainPaneDevices');
      const st = document.getElementById('usbWanMainPaneSettings');
      if (dv) dv.style.display = (t === 'devices') ? 'flex' : 'none';
      if (st) st.style.display = (t === 'settings') ? 'flex' : 'none';
      const tabsEl = document.getElementById('usbWanMainTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-usbwan-main-tab') === t;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      const ts = document.getElementById('tabSettings');
      if (ts) ts.scrollTop = 0;
      if (window.innerWidth < 900) window.scrollTo(0, 0);
      if (typeof updateStickyGroupHeaderText === 'function') requestAnimationFrame(updateStickyGroupHeaderText);
    }

export function switchUsbWanSubTab(tab) {
      const t = (tab === 'settings') ? 'settings' : 'overview';
      window._usbWanSubTab = t;
      const ov = document.getElementById('usbWanTabPaneOverview');
      const st = document.getElementById('usbWanTabPaneSettings');
      if (ov) ov.style.display = (t === 'overview') ? 'flex' : 'none';
      if (st) st.style.display = (t === 'settings') ? 'flex' : 'none';
      const tabsEl = document.getElementById('usbWanViewTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-usbwan-tab') === t;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      if (t === 'overview' && window._currentUsbWanDeviceDetail) {
        if (typeof startUsbLivePing === 'function') startUsbLivePing(window._currentUsbWanDeviceDetail);
      } else if (typeof stopUsbLivePing === 'function') {
        stopUsbLivePing();
      }
      const ts = document.getElementById('tabSettings');
      if (ts) ts.scrollTop = 0;
      if (window.innerWidth < 900) window.scrollTo(0, 0);
      if (typeof updateStickyGroupHeaderText === 'function') requestAnimationFrame(updateStickyGroupHeaderText);
    }

export function switchAdbDetailTab(tab) {
      const t = (tab === 'controls') ? 'controls' : 'overview';
      window._adbDetailSubTab = t;
      const ov = document.getElementById('adbTabPaneOverview');
      const ct = document.getElementById('adbTabPaneControls');
      if (ov) ov.style.display = (t === 'overview') ? 'flex' : 'none';
      if (ct) ct.style.display = (t === 'controls') ? 'flex' : 'none';
      const tabsEl = document.getElementById('adbDetailViewTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-adb-tab') === t;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function updateSettingsPageActions(id) {
      const actions = document.getElementById('settingsPageActions');
      if (!actions) return;
      const visibleActions = {
        settingsSaveAction: id === 'acc-system-time',
        pppoeSubscriberAddAction: id === 'acc-pppoe-users',
        opModeMoreMenuWrap: id === 'acc-operation-mode' && (window._opModeDetailRole === 'repeater' || window._opModeDetailRole === 'wisp'),
        topoResetAction: id === 'acc-topo-layers' && getDashboardMode() !== 'custom',
        topoExportAction: id === 'acc-topo-layers' && getDashboardMode() !== 'custom',
        topoImportAction: id === 'acc-topo-layers' && getDashboardMode() !== 'custom',
        dhcpSearchToggleAction: id === 'acc-lan-clients' && !window._currentDhcpClientDetail,
        svcSearchToggleAction: id === 'acc-services' && !window._currentServiceDetail,
        pkgSearchToggleAction: id === 'acc-packages' && (window._pkgSubView === 'installed' || window._pkgSubView === 'install'),
        dhcpMoreMenuWrap: id === 'acc-lan-clients' && !window._currentDhcpClientDetail,
        dmDetailMoreMenuWrap: id === 'acc-lan-clients' && !!window._currentDhcpClientDetail,
        daypartSettingsBtnWrap: id === 'acc-daypart' && !window._daypartEditorOpen,
        daypartEditorDeleteAction: id === 'acc-daypart' && !!window._daypartEditorOpen && !!(window._daypartDraft && window._daypartDraft.id),
        daypartEditorSaveAction: id === 'acc-daypart' && !!window._daypartEditorOpen,
        sysInfoRefreshAction: id === 'acc-sys-info',
        sysInfoMoreMenuWrap: id === 'acc-sys-info',
        trafficSearchToggleAction: id === 'acc-live-traffic' && !window._settingsFlowDetailOpen,
        topoSearchToggleAction: id === 'acc-topo-layers' && getDashboardMode() !== 'custom',
        topoMoreMenuWrap: id === 'acc-topo-layers' && getDashboardMode() !== 'custom',
        notifSearchToggleAction: id === 'acc-notifications',
        notifMoreMenuWrap: id === 'acc-notifications',
        widgetLibSearchToggleAction: id === 'acc-widget-library',
        widgetLibMoreMenuWrap: id === 'acc-widget-library',
        wifiMoreMenuWrap: id === 'acc-wifi',
        adbSearchToggleAction: id === 'acc-adb-device' && ['sms', 'calls', 'contacts', 'apps', 'files'].includes(window._currentAdbSubView || ''),
        adbMoreMenuWrap: id === 'acc-adb-device',
        usbWanMoreMenuWrap: id === 'acc-usb-wan',
        logsRefreshAction: id === 'acc-logs',
        logsMoreMenuWrap: id === 'acc-logs',
        termMoreMenuWrap: id === 'acc-terminal-cli',
        sessionsMoreMenuWrap: id === 'acc-sessions',
        actLogSearchToggleAction: id === 'acc-activity-log',
        actLogMoreMenuWrap: id === 'acc-activity-log'
      };
      if (id !== 'acc-wifi' && typeof closeWifiMoreMenu === 'function') {
        closeWifiMoreMenu();
      }
      if (id !== 'acc-adb-device' && typeof closeAdbMoreMenu === 'function') {
        closeAdbMoreMenu();
      }
      if (id !== 'acc-usb-wan' && typeof closeUsbWanMoreMenu === 'function') {
        closeUsbWanMoreMenu();
      }
      if (id !== 'acc-usb-wan' && typeof stopUsbWanLiveWatch === 'function') {
        stopUsbWanLiveWatch();
      }
      if ((id !== 'acc-adb-device' || !['sms', 'calls', 'contacts', 'apps', 'files'].includes(window._currentAdbSubView || '')) && typeof collapseAdbTopSearch === 'function') {
        collapseAdbTopSearch();
      }
      if (id !== 'acc-logs' && typeof closeLogsMoreMenu === 'function') {
        closeLogsMoreMenu();
      }
      if (id !== 'acc-terminal-cli' && typeof closeTermMoreMenu === 'function') {
        closeTermMoreMenu();
      }
      if (id !== 'acc-sessions' && typeof closeSessionsMoreMenu === 'function') {
        closeSessionsMoreMenu();
      }
      if (id !== 'acc-activity-log' && typeof closeActLogMoreMenu === 'function') {
        closeActLogMoreMenu();
      }
      if (id !== 'acc-activity-log' && typeof collapseActLogTopSearch === 'function') {
        collapseActLogTopSearch(true);
      }
      if (id !== 'acc-activity-log' && typeof stopActLogLivePoll === 'function') {
        stopActLogLivePoll();
      }
      if (id !== 'acc-notifications' && typeof closeNotifMoreMenu === 'function') {
        closeNotifMoreMenu();
      }
      if (id !== 'acc-widget-library' && typeof closeWidgetLibMoreMenu === 'function') {
        closeWidgetLibMoreMenu();
      }
      if (id !== 'acc-widget-library' && typeof collapseWidgetLibTopSearch === 'function') {
        collapseWidgetLibTopSearch(true);
      }
      if (id === 'acc-widget-library' && typeof window.hideWidgetActionBar === 'function') {
        window.hideWidgetActionBar(true);
      }
      const notifBadge = document.getElementById('notifHeaderUnreadBadge');
      if (notifBadge && id !== 'acc-notifications') notifBadge.style.display = 'none';
      if (id !== 'acc-lan-clients' && typeof closeDhcpIndicatorTooltip === 'function') {
        closeDhcpIndicatorTooltip();
      }
      if (id !== 'acc-lan-clients' && typeof closeDhcpMoreMenu === 'function') {
        closeDhcpMoreMenu();
      }
      if (id !== 'acc-lan-clients' && typeof closeDmDetailMoreMenu === 'function') {
        closeDmDetailMoreMenu();
      }
      if (id !== 'acc-lan-clients' && typeof collapseDhcpTopSearch === 'function') {
        collapseDhcpTopSearch(true);
      }
      if (id !== 'acc-lan-clients' && typeof stopDhcpClientsLivePoll === 'function') {
        stopDhcpClientsLivePoll();
      }
      if (id !== 'acc-services' && typeof collapseSvcTopSearch === 'function') {
        collapseSvcTopSearch(true);
      }
      if (id !== 'acc-packages' && typeof collapsePkgTopSearch === 'function') {
        collapsePkgTopSearch(true);
      }
      if (id !== 'acc-daypart') {
        window._daypartEditorOpen = false;
        window._daypartAttemptDevice = null;
        if (typeof closeDaypartSettingsMenu === 'function') closeDaypartSettingsMenu();
      }
      if (id !== 'acc-sys-info') {
        if (typeof closeSysInfoMoreMenu === 'function') closeSysInfoMoreMenu();
        if (typeof stopHealthHistoryPoll === 'function') stopHealthHistoryPoll();
        if (typeof stopHardwarePoll === 'function') stopHardwarePoll();
      }
      if (id !== 'acc-topo-layers' && typeof closeTopoMoreMenu === 'function') {
        closeTopoMoreMenu();
      }
      if (id !== 'acc-topo-layers' && typeof collapseTopoTopSearch === 'function') {
        collapseTopoTopSearch(true);
      }
      if (id !== 'acc-live-traffic' && typeof collapseTrafficTopSearch === 'function') {
        collapseTrafficTopSearch(true);
      }
      if (id !== 'acc-notifications' && typeof collapseNotifTopSearch === 'function') {
        collapseNotifTopSearch(true);
      }
      Object.entries(visibleActions).forEach(([actionId, visible]) => {
        const button = document.getElementById(actionId);
        if (button) button.style.display = visible ? 'inline-flex' : 'none';
      });
      actions.style.display = Object.values(visibleActions).some(Boolean) ? 'flex' : 'none';
    }

export async function saveCurrentSettingPage() {
      if (window._currentSettingPage === 'acc-wifi') return saveWifiSettings();
      if (window._currentSettingPage === 'acc-system-time') return saveSystemSettingsPage();
    }

export async function resetCurrentSettingPage() {
      if (window._currentSettingPage === 'acc-wifi') return fetchWifiConfig();
      if (window._currentSettingPage === 'acc-system-time') return loadSystemSettings();
    }

export function getRoleDisplayLabel(role) {
      if (role === 'mesh_node') return 'Mesh Node';
      if (role === 'ap') return 'Access Point';
      if (role === 'repeater') return 'Wi-Fi Repeater';
      if (role === 'bridge') return 'Bridge';
      if (role === 'wisp') return 'WISP';
      return 'Main Router';
    }

export function getDisabledPagesForRole(role) {
      if (role === 'mesh_node' || role === 'ap' || role === 'bridge') return S.AP_DISABLED_SETTING_PAGES;
      if (role === 'repeater') return S.REPEATER_DISABLED_SETTING_PAGES;
      if (role === 'wisp') return S.WISP_DISABLED_SETTING_PAGES;
      return null;
    }

export function polishPanelSurfaces(panelEl) {
      if (!panelEl || panelEl.id === 'acc-operation-mode' || panelEl.id === 'acc-terminal-cli' || panelEl.id === 'acc-logs') return;
      const body = panelEl.querySelector ? (panelEl.querySelector('.settings-card-body') || panelEl) : panelEl;
      if (!body || body.dataset.mnPolished === '1') return;

      const wrapRowsInContainer = (container) => {
        if (!container || container.classList.contains('mn-surface-group')) return;
        const children = Array.from(container.children);
        let run = [];

        const flushRun = () => {
          if (run.length === 0) return;
          const group = document.createElement('div');
          group.className = 'mn-surface-group';
          container.insertBefore(group, run[0]);
          run.forEach((el) => group.appendChild(el));
          run = [];
        };

        for (const child of children) {
          if (child.tagName === 'INPUT' && child.type === 'hidden') {
            continue;
          }
          if (child.classList && child.classList.contains('setting-row-item')) {
            run.push(child);
          } else {
            flushRun();
            if (child.tagName === 'DIV' && !child.classList.contains('mn-surface-group') && !child.classList.contains('setting-section-header') && !child.classList.contains('setting-section-divider')) {
              const hasRows = child.querySelector && child.querySelector('.setting-row-item');
              if (hasRows) {
                wrapRowsInContainer(child);
              }
            }
          }
        }
        flushRun();
      };

      wrapRowsInContainer(body);
      body.dataset.mnPolished = '1';
    }

export function isSettingsDrawerActive() {
      const dc = document.getElementById('dashboardContainer');
      return !!(dc && dc.classList.contains('settings-side-open') && window.innerWidth >= 900);
    }

export function resetSettingsScroll() {
      const tabSettings = document.getElementById('tabSettings');
      const detailView = document.getElementById('settingsDetailPageView');
      if (isSettingsDrawerActive()) {
        if (tabSettings) tabSettings.scrollTop = 0;
      } else {
        if (tabSettings) tabSettings.scrollTop = 0;
        try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, 0); }
      }
      if (detailView) detailView.scrollTop = 0;
      S._mnActiveGroupTarget = null;
      if (!S._mnStuckHdrRaf) S._mnStuckHdrRaf = requestAnimationFrame(updateStickyGroupHeaderText);
    }

export function getActiveSettingsDetailPanel(detailView) {
      if (!detailView) return null;
      const panels = detailView.querySelectorAll('.settings-detail-panel');
      for (let i = 0; i < panels.length; i++) {
        const p = panels[i];
        if (p.classList.contains('page-active') && p.style.display !== 'none') return p;
      }
      for (let i = 0; i < panels.length; i++) {
        const p = panels[i];
        if (p.style.display !== 'none' && p.offsetParent !== null) return p;
      }
      return null;
    }

export function getActivePinnedTabsEl(panel) {
      if (!panel) return null;
      const bars = panel.querySelectorAll('.mn-pinned-tabs, .tr-sticky-tabs-wrap');
      for (let i = 0; i < bars.length; i++) {
        const el = bars[i];
        if (el.offsetParent !== null) return el;
      }
      return null;
    }

export function setActiveGroupBarState(bar, textEl, visible, label, targetEl, dotClass = '') {
      if (!bar) return;
      const dotEl = document.getElementById('mnActiveGroupBarDot');
      if (!visible || !label) {
        bar.classList.remove('is-visible');
        bar.setAttribute('aria-hidden', 'true');
        if (dotEl) dotEl.style.display = 'none';
        S._mnActiveGroupTarget = null;
        return;
      }
      if (textEl && label !== S._mnActiveGroupLastText) {
        textEl.textContent = label;
        S._mnActiveGroupLastText = label;
      }
      if (dotEl) {
        if (dotClass) {
          dotEl.className = dotClass;
          dotEl.style.display = 'inline-block';
        } else {
          dotEl.style.display = 'none';
        }
      }
      S._mnActiveGroupTarget = targetEl || null;
      bar.classList.add('is-visible');
      bar.setAttribute('aria-hidden', 'false');
    }

export function updateStickyGroupHeaderText() {
      S._mnStuckHdrRaf = 0;
      const tabSettings = document.getElementById('tabSettings');
      if (!tabSettings || getComputedStyle(tabSettings).display === 'none') return;
      const detailView = document.getElementById('settingsDetailPageView');
      const homeView = document.getElementById('settingsHomeView');
      const bar = document.getElementById('mnActiveGroupBar');
      const textEl = document.getElementById('mnActiveGroupBarText');
      const detailVisible = !!(detailView && detailView.style.display !== 'none' && getComputedStyle(detailView).display !== 'none');

      if (detailVisible) {
        const panel = getActiveSettingsDetailPanel(detailView);
        if (!panel || panel.id === 'acc-terminal-cli') {
          detailView.classList.remove('mn-has-pinned-tabs');
          if (bar) bar.style.top = '';
          setActiveGroupBarState(bar, textEl, false, '', null);
          return;
        }
        const pinnedTabs = getActivePinnedTabsEl(panel);
        detailView.classList.toggle('mn-has-pinned-tabs', Boolean(pinnedTabs));

        // Hide the group bar on panes that already pin a toolbar (.tr-sticky-subhdr-wrap)
        const subHdrs = panel.querySelectorAll('.tr-sticky-subhdr-wrap');
        let hasVisibleSubHdr = false;
        for (let i = 0; i < subHdrs.length; i++) {
          if (subHdrs[i].offsetParent !== null) { hasVisibleSubHdr = true; break; }
        }
        if (hasVisibleSubHdr) {
          if (bar) bar.style.top = '';
          setActiveGroupBarState(bar, textEl, false, '', null);
          return;
        }

        const subnav = detailView.querySelector('.settings-subnav-wrap');
        const useDrawer = isSettingsDrawerActive();
        const containerTop = useDrawer ? tabSettings.getBoundingClientRect().top : 0;
        const fallbackTop = containerTop + (pinnedTabs ? 130 : 74);
        const pinLineY = pinnedTabs
          ? pinnedTabs.getBoundingClientRect().bottom
          : (subnav ? subnav.getBoundingClientRect().bottom : fallbackTop);
        if (bar) {
          bar.style.top = pinnedTabs ? `${Math.max(0, Math.round(pinLineY - containerTop))}px` : '';
        }

        const hdrs = panel.querySelectorAll('.setting-section-header, .pkg-group-head, .dm-group-header');
        let activeHdr = null;
        let activeLabel = '';
        let activeDotCls = '';
        for (let i = 0; i < hdrs.length; i++) {
          const el = hdrs[i];
          if (el.offsetParent === null) continue;
          if (
            el.classList.contains('mn-static-subhead') ||
            el.classList.contains('mn-inline-sec-hdr') ||
            el.hasAttribute('data-mn-no-group-bar') ||
            el.closest('.gmap-list-header, .topo-dev-header-row, #topoPrefsBody')
          ) continue;
          const rect = el.getBoundingClientRect();
          if (rect.height <= 0) continue;
          if (rect.top < pinLineY - 2) {
            const titleEl = el.querySelector('.pkg-group-title, .dm-group-title');
            const raw = (titleEl ? titleEl.textContent : el.textContent) || '';
            const clean = raw.replace(/\s+/g, ' ').trim();
            if (clean) {
              activeHdr = el;
              activeLabel = clean;
              const dEl = el.querySelector('.dm-group-dot');
              activeDotCls = dEl ? dEl.className : '';
            }
          }
        }
        if (S._mnStuckHdrLastEl) {
          S._mnStuckHdrLastEl.classList.remove('is-stuck');
          S._mnStuckHdrLastEl = null;
        }
        setActiveGroupBarState(bar, textEl, Boolean(activeHdr), activeLabel, activeHdr, activeDotCls);
        return;
      }

      // Settings Home View: hide detail group bar & keep subtle .is-stuck highlight
      setActiveGroupBarState(bar, textEl, false, '', null);
      if (!homeView) return;
      const useDrawer = isSettingsDrawerActive();
      const containerTop = useDrawer ? tabSettings.getBoundingClientRect().top : 0;
      let activeEl = null;
      const nodes = homeView.querySelectorAll('.mn-hub-hdr-wrap');
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!el.offsetParent) continue;
        const rect = el.getBoundingClientRect();
        if (rect.height <= 0) continue;
        const relTop = rect.top - containerTop;
        if (relTop <= 78 && (rect.bottom - containerTop) > 82) activeEl = el;
      }
      if (activeEl === S._mnStuckHdrLastEl) return;
      if (S._mnStuckHdrLastEl) S._mnStuckHdrLastEl.classList.remove('is-stuck');
      if (activeEl) activeEl.classList.add('is-stuck');
      S._mnStuckHdrLastEl = activeEl;
    }

export function bindStickyGroupHeaderText() {
      if (S._mnStuckHdrBound) return;
      S._mnStuckHdrBound = true;
      const schedule = () => {
        if (!S._mnStuckHdrRaf) S._mnStuckHdrRaf = requestAnimationFrame(updateStickyGroupHeaderText);
      };
      window.addEventListener('scroll', schedule, { passive: true });
      window.addEventListener('resize', schedule, { passive: true });
      const ts = document.getElementById('tabSettings');
      if (ts) ts.addEventListener('scroll', schedule, { passive: true });

      window.updateStickyGroupHeaderText = updateStickyGroupHeaderText;
      const barBtn = document.getElementById('mnActiveGroupBarBtn');
      if (barBtn && !barBtn.dataset.mnBound) {
        barBtn.dataset.mnBound = '1';
        barBtn.addEventListener('click', () => {
          if (!S._mnActiveGroupTarget) return;
          const detailView = document.getElementById('settingsDetailPageView');
          const panel = getActiveSettingsDetailPanel(detailView);
          const pinnedTabs = getActivePinnedTabsEl(panel);
          const subnav = detailView ? detailView.querySelector('.settings-subnav-wrap') : null;
          const pinOffset = (subnav ? subnav.offsetHeight : 74) + (pinnedTabs ? pinnedTabs.offsetHeight : 0) + 6;
          if (isSettingsDrawerActive() && ts) {
            const topDiff = S._mnActiveGroupTarget.getBoundingClientRect().top - ts.getBoundingClientRect().top;
            ts.scrollTo({ top: Math.max(0, ts.scrollTop + topDiff - pinOffset), behavior: 'smooth' });
          } else {
            const y = S._mnActiveGroupTarget.getBoundingClientRect().top + window.scrollY - pinOffset;
            window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
          }
        });
      }

      // Global Desktop Mouse Wheel + Click-Drag Horizontal Scrolling for chips/filters/tabs across all settings!
      if (!window._mnHScrollBound) {
        window._mnHScrollBound = true;
        const findHScrollEl = target => {
          let el = target && target.nodeType === 1 ? target : null;
          while (el && el !== document.body) {
            if (el.scrollWidth > el.clientWidth + 4) {
              const ox = getComputedStyle(el).overflowX;
              if (ox === 'auto' || ox === 'scroll') return el;
            }
            el = el.parentElement;
          }
          return null;
        };
        document.addEventListener('wheel', e => {
          if (e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
          if (e.target && e.target.closest('textarea, select, input, pre, code')) return;
          const el = findHScrollEl(e.target);
          if (!el) return;
          const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
          const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && e.deltaY > 0;
          if (atStart || atEnd) return;
          el.scrollLeft += e.deltaY;
          e.preventDefault();
        }, { passive: false });

        let dragEl = null, dragStartX = 0, dragStartLeft = 0, dragMoved = false;
        document.addEventListener('pointerdown', e => {
          if (e.pointerType !== 'mouse' || e.button !== 0) return;
          const el = findHScrollEl(e.target);
          if (!el || !el.matches('.mncw-lib-cats, .obs-filter-chips, .obs-apps-strip, .round-actions-row, .obs-chan-map, .notif-chips, .mncw-ab-row, .mn-hscroll')) return;
          dragEl = el; dragStartX = e.clientX; dragStartLeft = el.scrollLeft; dragMoved = false;
        });
        document.addEventListener('pointermove', e => {
          if (!dragEl) return;
          const dx = e.clientX - dragStartX;
          if (Math.abs(dx) > 5) dragMoved = true;
          if (dragMoved) { dragEl.scrollLeft = dragStartLeft - dx; dragEl.classList.add('is-hdragging'); }
        });
        const endDrag = () => {
          if (!dragEl) return;
          const el = dragEl;
          dragEl = null;
          el.classList.remove('is-hdragging');
          if (dragMoved) {
            const stopClick = ev => { ev.preventDefault(); ev.stopPropagation(); };
            el.addEventListener('click', stopClick, { capture: true, once: true });
            setTimeout(() => el.removeEventListener('click', stopClick, { capture: true }), 80);
          }
        };
        document.addEventListener('pointerup', endDrag);
        document.addEventListener('pointercancel', endDrag);
      }

      const detailContainer = document.getElementById('settingsDetailContainer');
      if (detailContainer && !S._mnDetailMutObs && typeof MutationObserver === 'function') {
        S._mnDetailMutObs = new MutationObserver(schedule);
        S._mnDetailMutObs.observe(detailContainer, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
      }
    }

export function wrapStickySubpageHeaders(scopeEl) {
      if (!scopeEl) return;
      scopeEl.querySelectorAll('.setting-section-header').forEach(hdr => {
        if (
          hdr.classList.contains('mn-static-subhead') ||
          hdr.classList.contains('mn-inline-sec-hdr') ||
          hdr.hasAttribute('data-mn-no-group-bar') ||
          hdr.closest('#topoPrefsBody, .mn-hub-hdr-wrap, .mn-sticky-hdr-wrap, .op-grp-hdr-wrap, .net-grp-hdr-wrap, .tr-sticky-subhdr-wrap, .mn-grp-block, .gmap-list-header, .topo-dev-header-row, .mn-surface-group')
        ) return;
        const parent = hdr.parentNode;
        if (!parent) return;
        const wrap = document.createElement('div');
        wrap.className = 'mn-sticky-hdr-wrap';
        parent.insertBefore(wrap, hdr);
        wrap.appendChild(hdr);
      });
      bindStickyGroupHeaderText();
      requestAnimationFrame(updateStickyGroupHeaderText);
    }

export function openSettingPage(id, pushHistory = true) {
      if (!id) return;
      if (id.includes('&')) id = id.split('&')[0];
      if (id === 'acc-access-points') id = 'acc-mesh-network';
      if (id === 'acc-file-manager') id = 'acc-smb-storage';
      if (id === 'acc-home-view') id = 'acc-topo-layers';
      const wasInterfacesAlias = (id === 'acc-interfaces');
      if (wasInterfacesAlias) {
        id = 'acc-network';
        window._netSubTab = 'ipv4';
      }
      const wasInternetMapAlias = (id === 'acc-internet-map');
      if (wasInternetMapAlias) {
        id = 'acc-live-traffic';
        window._trafficSubTab = 'map';
      }
      const wasWifiClientsAlias = (id === 'acc-wifi-clients');
      const wasWifiAnalyticsAlias = (id === 'acc-wifi-analytics');
      if (wasWifiClientsAlias || wasWifiAnalyticsAlias) {
        id = 'acc-wifi';
        window._wifiSubTab = wasWifiClientsAlias ? 'clients' : 'overview';
      }
      const wasRepeaterAlias = (id === 'acc-repeater');
      if (wasRepeaterAlias) id = 'acc-operation-mode';
      // Redirect legacy Hardware & Router Health aliases directly into unified Device & Hardware
      const wasHwSettingsAlias = (id === 'acc-led-hardware');
      const wasPerfAlias = (id === 'acc-perf-monitor');
      if (wasHwSettingsAlias || wasPerfAlias) id = 'acc-sys-info';
      if (id !== 'acc-notifications') {
        window._directOverviewReturn = false;
      }
      const activeRole = S._opModeState ? (S._opModeState.mode || 'router') : 'router';
      const disabledSet = getDisabledPagesForRole(activeRole);
      if (disabledSet && disabledSet.has(id)) {
        if (typeof showToast === 'function') {
          showToast(`Disabled in ${getRoleDisplayLabel(activeRole)} Mode: Switch to Main Router Mode to configure`, 'info');
        }
        return;
      }
      // Save current scroll position on settings hub before leaving
      const tabSettings = document.getElementById('tabSettings');
      if (window.innerWidth >= 900 && tabSettings) {
        window._savedSettingsScrollTop = tabSettings.scrollTop;
      } else {
        window._savedSettingsScrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      }

      const meta = S.SETTINGS_PAGES_META[id] || { title: 'Settings' };
      const homeView = document.getElementById('settingsHomeView');
      const pageView = document.getElementById('settingsDetailPageView');
      const navTitle = document.getElementById('settingsDetailNavTitle');
      const navIcon = document.getElementById('settingsDetailNavIcon');

      if (navTitle) {
        navTitle.textContent = meta.title;
        navTitle.style.userSelect = (id === 'acc-firmware') ? 'none' : '';
      }
      setTimeout(() => { wrapStickySubpageHeaders(document.getElementById(id)); }, 0);

      if (navIcon) {
        const card = document.querySelector(`.settings-nav-card[onclick*="'${id}'"]`);
        const iconBox = card ? card.querySelector('.snc-icon-box') : null;
        if (iconBox) {
          navIcon.innerHTML = iconBox.innerHTML;
          navIcon.style.color = iconBox.style.color || '#38bdf8';
        } else if (id === 'acc-pppoe-users') {
          navIcon.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="4"/><path d="M3 21v-2a6 6 0 0 1 12 0v2M17 11h5M19.5 8.5v5"/></svg>';
        } else {
          navIcon.innerHTML = '';
        }
      }

      // Hide all panels
      document.querySelectorAll('.settings-detail-panel').forEach(p => {
        p.style.display = 'none';
        p.classList.remove('page-active');
      });

      // Show target panel
      const target = document.getElementById(id);
      if (target) {
        target.style.display = 'block';
        target.classList.add('page-active');
        const content = target.querySelector('.accordion-content');
        if (content) {
          content.style.maxHeight = 'none';
          content.style.overflow = 'visible';
        }
        if (typeof polishPanelSurfaces === 'function') {
          polishPanelSurfaces(target);
        }
      }

      if (homeView) homeView.style.display = 'none';
      if (pageView) pageView.style.display = 'block';



      // Ensure settings tab is active
      if (tabSettings && tabSettings.style.display === 'none') {
        switchTab('settings', true, false);
      }

      if (id !== 'acc-diag-output' && typeof stopDiagExecution === 'function') {
        stopDiagExecution();
      }

      window._currentSettingPage = id;
      updateSettingsPageActions(id);
      if (typeof resetSettingsScroll === 'function') {
        resetSettingsScroll();
        requestAnimationFrame(resetSettingsScroll);
        setTimeout(() => { if (window._currentSettingPage === id) resetSettingsScroll(); }, 90);
      }
      if (typeof setupTimer === 'function') setupTimer();

      if (typeof stopAllPanelPolls === 'function') {
        stopAllPanelPolls(id);
      }
      if (typeof stopServicesLivePoll === 'function') {
        stopServicesLivePoll();
      }
      if (id !== 'acc-live-traffic' && id !== 'acc-wifi' && id !== 'acc-perf-monitor' && typeof stopSettingsObsPoll === 'function') {
        stopSettingsObsPoll();
      }
      if (id !== 'acc-live-traffic' || window._trafficSubTab !== 'map') {
        stopObsGlobe();
      }
      if (id !== 'acc-cloudflare' && typeof stopCfLivePoll === 'function') {
        stopCfLivePoll();
      }
      if (id === 'acc-device-info') {
        updateSupportReportShareVisibility();
        if (canShareSupportReportFile()) prefetchSupportReportForShare();
      }
      if (id === 'acc-network') {
        if (typeof switchNetSubTab === 'function') switchNetSubTab(window._netSubTab || 'ipv4');
      }
      if (id === 'acc-packages') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchDiscoveredIntegrations === 'function') fetchDiscoveredIntegrations(false);
        const curPkgHash = window.location.hash || '';
        const respectPkgHash = !pushHistory && curPkgHash.startsWith('#setting=acc-packages');
        if (respectPkgHash && typeof syncPkgViewFromHash === 'function') {
          syncPkgViewFromHash(curPkgHash);
        } else if (typeof openPkgSubView === 'function') {
          openPkgSubView('home', { pushHistory: false });
        }
        if ((window._pkgSubView || 'home') === 'home' && typeof fetchPackages === 'function') fetchPackages();
      } else if (id === 'acc-vpn' || id === 'acc-services') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchDiscoveredIntegrations === 'function') fetchDiscoveredIntegrations(true);
        if (id === 'acc-services') {
          if (typeof startServicesLivePoll === 'function') startServicesLivePoll();
          const curSvcHash = window.location.hash || '';
          if (!pushHistory && curSvcHash.startsWith('#setting=acc-services') && curSvcHash.includes('&svc=')) {
            const svcId = decodeURIComponent(curSvcHash.split('&svc=')[1].split('&')[0]);
            if (svcId && typeof openServiceDetail === 'function') openServiceDetail(svcId, false);
          } else if (typeof closeServiceDetail === 'function') {
            closeServiceDetail(false);
          }
        }
      } else if (id === 'acc-smb-storage') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchSmbConfig === 'function') fetchSmbConfig();
        if (typeof loadDufsConfig === 'function') loadDufsConfig();
      } else if (id === 'acc-pppoe' || id === 'acc-pppoe-users') {
        document.body.classList.remove('terminal-active');
        if (id === 'acc-pppoe' && typeof selectPppoeUiMode === 'function') {
          selectPppoeUiMode(window._pppoeUiMode || 'client', true);
        }
        if (typeof loadPppoeConfig === 'function') loadPppoeConfig();
      } else if (id === 'acc-notifications') {
        document.body.classList.remove('terminal-active');
        if (typeof loadNotificationsPage === 'function') loadNotificationsPage();
      } else if (id === 'acc-webhooks') {
        document.body.classList.remove('terminal-active');
        if (typeof loadWebhooksConfig === 'function') loadWebhooksConfig();
      } else if (id === 'acc-event-triggers') {
        document.body.classList.remove('terminal-active');
        if (typeof loadEventTriggersPage === 'function') loadEventTriggersPage();
      } else if (id === 'acc-sys-info' || id === 'acc-device-info' || id === 'acc-about') {
        document.body.classList.remove('terminal-active');
        if (typeof initAboutSupportLink === 'function') initAboutSupportLink();
        if (typeof fetchDeviceInfo === 'function') fetchDeviceInfo();
        if (id === 'acc-sys-info') {
          const dhwTab = wasHwSettingsAlias
            ? 'settings'
            : (wasPerfAlias ? 'overview' : ((window.location.hash || '').includes('&tab=settings') ? 'settings' : 'overview'));
          if (typeof switchDeviceHwTab === 'function') switchDeviceHwTab(dhwTab);
          if (typeof startHealthHistoryPoll === 'function') startHealthHistoryPoll();
          if (typeof fetchHwGesturesConfig === 'function') fetchHwGesturesConfig();
          if (typeof loadUsbVbusStatus === 'function') loadUsbVbusStatus();
          if (typeof fetchKernelTuning === 'function') fetchKernelTuning();
          if (typeof startHardwarePoll === 'function') startHardwarePoll();
        }
      } else if (id === 'acc-terminal-cli') {
        document.body.classList.add('terminal-active');
        if (typeof initNativeTerminal === 'function') initNativeTerminal();
      } else if (id === 'acc-wifi') {
        document.body.classList.remove('terminal-active');
        if (typeof switchWifiSubTab === 'function') {
          switchWifiSubTab(window._wifiSubTab || 'overview');
        }
        if (typeof fetchWifiConfig === 'function') fetchWifiConfig();
      } else if (id === 'acc-system-time') {
        document.body.classList.remove('terminal-active');
        if (typeof loadSystemSettings === 'function') loadSystemSettings();
      } else if (id === 'acc-firmware') {
        document.body.classList.remove('terminal-active');
        if (typeof bindUpdateTitleSecretTap === 'function') bindUpdateTitleSecretTap();
        if (typeof syncBetaToggleVisibility === 'function') syncBetaToggleVisibility();
        if (typeof checkLatestFirmwareUpdate === 'function') checkLatestFirmwareUpdate();
      } else if (id === 'acc-maintenance') {
        document.body.classList.remove('terminal-active');
        if (typeof loadSystemSettings === 'function') loadSystemSettings();
      } else if (id === 'acc-operation-mode') {
        document.body.classList.remove('terminal-active');
        const curHashOp = window.location.hash || '';
        const roleParam = (!pushHistory && curHashOp.startsWith('#setting=acc-operation-mode') && curHashOp.includes('&role='))
          ? decodeURIComponent(curHashOp.split('&role=')[1].split('&')[0])
          : '';
        if (!roleParam && !wasRepeaterAlias && typeof closeOperationModeDetail === 'function') {
          closeOperationModeDetail(false);
        }
        if (typeof loadOperationModePage === 'function') {
          loadOperationModePage().then(() => {
            if (wasRepeaterAlias && typeof focusOpModeWifiUplink === 'function') focusOpModeWifiUplink(true);
            else if (roleParam && typeof openOperationModeDetail === 'function') openOperationModeDetail(roleParam, false);
          }).catch(() => {});
        }
      } else if (id === 'acc-mesh-network' || id === 'acc-access-points') {
        document.body.classList.remove('terminal-active');
        const curHash = window.location.hash || '';
        const targetAp = (!pushHistory && curHash.startsWith('#setting=acc-mesh-network') && curHash.includes('&ap='))
          ? decodeURIComponent(curHash.split('&ap=')[1].split('&')[0])
          : '';
        if (targetAp) {
          if (typeof openApDetailPage === 'function') openApDetailPage(targetAp, false);
        } else {
          if (typeof closeApDetailPage === 'function') closeApDetailPage(false);
          if (typeof loadAccessPointsPage === 'function') loadAccessPointsPage();
        }
      } else if (id === 'acc-network' || id === 'acc-static-leases') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchNetworkConfig === 'function') fetchNetworkConfig();
        if (typeof loadEncryptedDnsSummary === 'function') loadEncryptedDnsSummary();
        applyApModeRestrictions(S._opModeState?.mode || 'router', S._opModeState);
      } else if (id === 'acc-encrypted-dns') {
        document.body.classList.remove('terminal-active');
        if (typeof loadEncryptedDns === 'function') loadEncryptedDns();
      } else if (id === 'acc-security') {
        document.body.classList.remove('terminal-active');
        applyApModeRestrictions(S._opModeState?.mode || 'router', S._opModeState);
        if (typeof fetchSecuritySettings === 'function') fetchSecuritySettings();
      } else if (id === 'acc-firewall') {
        document.body.classList.remove('terminal-active');
        applyApModeRestrictions(S._opModeState?.mode || 'router', S._opModeState);
        if (typeof fetchFirewallSettings === 'function') fetchFirewallSettings();
      } else if (id === 'acc-adblock') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchAdblockSettings === 'function') fetchAdblockSettings();
      } else if (id === 'acc-daypart') {
        document.body.classList.remove('terminal-active');
        if (typeof closeDaypartEditor === 'function') closeDaypartEditor(false);
        if (typeof fetchDaypartSettings === 'function') fetchDaypartSettings();
      } else if (id === 'acc-live-traffic') {
        document.body.classList.remove('terminal-active');
        if (typeof closeSettingsFlowDetail === 'function') closeSettingsFlowDetail(false);
        if (typeof switchTrafficSubTab === 'function') switchTrafficSubTab(window._trafficSubTab || 'connections');
        else if (typeof startSettingsObsPoll === 'function') startSettingsObsPoll('acc-live-traffic');
      } else if (id === 'acc-perf-monitor') {
        document.body.classList.remove('terminal-active');
        if (typeof startSettingsObsPoll === 'function') startSettingsObsPoll('acc-perf-monitor');
      } else if (id === 'acc-tailscale') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchTailscale === 'function') fetchTailscale();
      } else if (id === 'acc-cloudflare') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchCloudflareConfig === 'function') fetchCloudflareConfig();
        if (typeof startCfLivePoll === 'function') startCfLivePoll();
      } else if (id === 'acc-v2ray') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchV2rayConfig === 'function') fetchV2rayConfig();
      } else if (id === 'acc-v2ray-sub') {
        document.body.classList.remove('terminal-active');
        if (typeof renderV2raySubPageList === 'function') renderV2raySubPageList('');
        if (typeof fetchV2rayConfig === 'function') fetchV2rayConfig().then(() => { if (typeof renderV2raySubPageList === 'function') renderV2raySubPageList(document.getElementById('v2raySubPageSearchInput')?.value || ''); });
      } else if (id === 'acc-lan-clients') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchBlockedList === 'function') fetchBlockedList();
        if (typeof fetchDaypartSettings === 'function') {
          fetchDaypartSettings().then(() => {
            if (typeof renderDmDefaultProfileBanner === 'function') renderDmDefaultProfileBanner();
          }).catch(() => {});
        } else if (typeof renderDmDefaultProfileBanner === 'function') {
          renderDmDefaultProfileBanner();
        }
        if (typeof startDhcpClientsLivePoll === 'function') startDhcpClientsLivePoll();
        if (!window._viewerClientIp) {
          apiFetch('/cgi-bin/clients?action=check').then(r => r.json()).then(d => {
            if (d && d.ip) {
              window._viewerClientIp = String(d.ip).trim();
              if (window._currentSettingPage === 'acc-lan-clients' && typeof renderClientsCards === 'function') renderClientsCards(S.cachedClients);
            }
          }).catch(() => {});
        }
        if (typeof renderClientsCards === 'function') renderClientsCards(S.cachedClients);
        const curHash = window.location.hash || '';
        if (!pushHistory && curHash.startsWith('#setting=acc-lan-clients') && curHash.includes('&client=')) {
          const clientIp = decodeURIComponent(curHash.split('&client=')[1].split('&')[0]);
          const subView = curHash.includes('&sub=') ? decodeURIComponent(curHash.split('&sub=')[1].split('&')[0]) : '';
          if (clientIp) {
            window._currentDhcpSubView = ['internet', 'sites', 'ports'].includes(subView) ? subView : null;
            openDhcpClientDetail(clientIp, false);
          }
        } else {
          closeDhcpClientDetail(false);
        }
      } else if (id === 'acc-topo-layers') {
        document.body.classList.remove('terminal-active');
        if (typeof applyDashboardMode === 'function') applyDashboardMode();
        if (typeof syncTopoDisplayToggles === 'function') syncTopoDisplayToggles();
        if (typeof window.syncCwPrefsUI === 'function') window.syncCwPrefsUI();
        if (typeof fetchTopologyLayers === 'function') fetchTopologyLayers();
        if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-topo-layers');
      } else if (id === 'acc-widget-library') {
        document.body.classList.remove('terminal-active');
        if (typeof window.hideWidgetActionBar === 'function') window.hideWidgetActionBar(true);
        if (typeof window.renderWidgetLibrarySection === 'function') window.renderWidgetLibrarySection();
      } else if (id === 'acc-logs') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchLogs === 'function') fetchLogs();
      } else if (id === 'acc-sessions') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchActiveSessions === 'function') fetchActiveSessions();
      } else if (id === 'acc-activity-log') {
        document.body.classList.remove('terminal-active');
        if (typeof startActLogLivePoll === 'function') startActLogLivePoll();
      } else if (id === 'acc-webui') {
        document.body.classList.remove('terminal-active');
        if (typeof initWebUiSettingsPage === 'function') initWebUiSettingsPage();
      } else if (id === 'acc-gaming') {
        document.body.classList.remove('terminal-active');
        if (typeof loadGamingSettings === 'function') loadGamingSettings();
      } else if (id === 'acc-diagnostics') {
        document.body.classList.remove('terminal-active');
        if (typeof switchDiagMainTab === 'function') switchDiagMainTab(window._diagMainTab || 'speed');
        if (typeof loadGamingSettings === 'function') loadGamingSettings();
      } else if (id === 'acc-usb-wan') {
        document.body.classList.remove('terminal-active');
        if (typeof loadUsbWanConfig === 'function') loadUsbWanConfig();
        if (typeof loadUsbVbusStatus === 'function') loadUsbVbusStatus();
        if (typeof startUsbWanLiveWatch === 'function') startUsbWanLiveWatch();
        const curHash = window.location.hash || '';
        if (!pushHistory && curHash.startsWith('#setting=acc-usb-wan') && curHash.includes('&usbdev=')) {
          const devId = decodeURIComponent(curHash.split('&usbdev=')[1].split('&')[0]);
          if (devId && typeof openUsbWanDeviceDetail === 'function') openUsbWanDeviceDetail(devId, false);
        } else {
          if (typeof closeUsbWanDeviceDetail === 'function') closeUsbWanDeviceDetail(false);
          if (typeof switchUsbWanMainTab === 'function') switchUsbWanMainTab(curHash.includes('&tab=settings') ? 'settings' : 'devices');
        }
      } else if (id === 'acc-adb-device') {
        document.body.classList.remove('terminal-active');
        if (typeof fetchAdbDeviceList === 'function') fetchAdbDeviceList();
        const curHash = window.location.hash || '';
        if (!pushHistory && curHash.startsWith('#setting=acc-adb-device') && curHash.includes('&dev=')) {
          const devSer = decodeURIComponent(curHash.split('&dev=')[1].split('&')[0]);
          if (devSer) openAdbDeviceDetail(devSer, false);
        } else {
          closeAdbDeviceDetail(false);
        }
      }

      if (pushHistory) {
        try {
          const targetHash = '#setting=' + encodeURIComponent(id);
          if (window.location.hash !== targetHash || !history.state || history.state.page !== 'setting-detail') {
            history.pushState({ tab: 'settings', page: 'setting-detail', settingId: id }, '', targetHash);
          }
        } catch (e) {}
      }

      const _resetSettingScroll = () => {
        if (tabSettings) tabSettings.scrollTop = 0;
        if (pageView) pageView.scrollTop = 0;
        window.scrollTo({ top: 0, behavior: 'instant' });
      };
      if (document.activeElement && typeof document.activeElement.blur === 'function' && id !== 'acc-terminal-cli') {
        try { document.activeElement.blur(); } catch (e) {}
      }
      _resetSettingScroll();
      requestAnimationFrame(_resetSettingScroll);
      setTimeout(_resetSettingScroll, 30);
      if (typeof updateRebootTopbarBadge === 'function') updateRebootTopbarBadge();
      if (typeof updateStagedChangesTopbar === 'function') updateStagedChangesTopbar();
    }

export function getValidationTypeForKey(key) {
      if (['lan_ip', 'net_gw_ip', 'iface_static_ip', 'node_static_ip', 'rem_node_static_ip'].includes(key)) {
        return 'usable_ipv4';
      }
      if (key === 'usb_ping_target') {
        return 'ipv4_list';
      }
      if (['net_gateway', 'iface_static_gw', 'node_static_gateway', 'rem_node_static_gw'].includes(key)) {
        return 'optional_gateway_ipv4';
      }
      if (['custom_dns', 'wan_custom_dns', 'usb_dns_override', 'net_dns1', 'net_dns2', 'iface_static_dns', 'node_static_dns', 'rem_node_static_dns'].includes(key)) {
        return 'dns_list';
      }
      if (['custom_mac', 'pppoe_mac_clone'].includes(key)) {
        return 'mac';
      }
      if (['device_hostname', 'ntp_server', 'rem_node_hostname'].includes(key)) {
        return key === 'ntp_server' ? 'ntp_host' : 'hostname';
      }
      if (['net_mask', 'net_subnet', 'node_static_mask', 'rem_node_static_mask'].includes(key)) {
        return 'netmask';
      }
      if (['pppoe_mtu', 'iface_mtu', 'usb_dev_mtu', 'net_mtu', 'bridge_vlan_id'].includes(key)) {
        return 'integer_range';
      }
      if (['telegram_bot_token'].includes(key)) {
        return 'telegram_token';
      }
      if (['discord_webhook_url'].includes(key)) {
        return 'url';
      }
      return 'text';
    }

export function setValidationInputStyle(inputEl, state) {
      if (!inputEl) return;
      if (state === 'error') {
        inputEl.style.borderColor = '#ef4444';
        inputEl.style.boxShadow = '0 0 0 2px rgba(239,68,68,0.2)';
      } else if (state === 'ok') {
        inputEl.style.borderColor = '#10b981';
        inputEl.style.boxShadow = '0 0 0 2px rgba(16,185,129,0.2)';
      } else {
        inputEl.style.borderColor = '';
        inputEl.style.boxShadow = '';
      }
    }

export function renderValidationStatusMsg(msgEl, isValid, errorText, successText, saveBtn) {
      if (msgEl) {
        if (!isValid) {
          msgEl.style.display = 'block';
          msgEl.style.color = '#ef4444';
          msgEl.innerHTML = `<span style="font-weight:700;">&#x2717; Error:</span> ${escapeHtml(errorText)}`;
        } else if (successText) {
          msgEl.style.display = 'block';
          msgEl.style.color = '#10b981';
          msgEl.innerHTML = `<span style="font-weight:700;">&#x2713;</span> ${escapeHtml(successText)}`;
        } else {
          msgEl.style.display = 'none';
          msgEl.textContent = '';
        }
      }
      if (saveBtn) {
        saveBtn.disabled = !isValid;
        saveBtn.style.opacity = isValid ? '1' : '0.4';
        saveBtn.style.cursor = isValid ? 'pointer' : 'not-allowed';
      }
    }

export function validateNetworkPopupFields({
      ipEl,
      maskEl,
      gwEl,
      dnsEl,
      msgEl,
      submitBtn,
      requireGw = false,
      allowIpv6Dns = true,
      dnsRequired = false
    }) {
      const ip = (ipEl?.value || '').trim();
      const mask = (maskEl?.value || '255.255.255.0').trim();
      const gw = (gwEl?.value || '').trim();
      const dns = (dnsEl?.value || '').trim();

      const errors = [];
      let ipOk = true;
      let maskOk = true;
      let gwOk = true;
      let dnsOk = true;

      if (!ip) {
        ipOk = false;
        errors.push('Static IPv4 address is required');
      } else if (!isValidUsableIpv4(ip)) {
        ipOk = false;
        errors.push('Enter a valid unicast IPv4 address (e.g. 10.0.0.4)');
      }

      if (!isValidHostNetmask(mask)) {
        maskOk = false;
        errors.push('Enter a valid subnet mask (e.g. 255.255.255.0)');
      }

      if (ipOk && maskOk) {
        const relErr = validateIPv4NetworkRelation(ip, mask, '');
        if (relErr) {
          ipOk = false;
          errors.push(relErr);
        }
      }

      if (requireGw && !gw) {
        gwOk = false;
        errors.push('Gateway IPv4 address is required');
      } else if (gw) {
        if (!isValidUsableIpv4(gw)) {
          gwOk = false;
          errors.push('Enter a valid unicast Gateway IPv4 address');
        } else if (ipOk && maskOk) {
          const gwErr = validateIPv4NetworkRelation(ip, mask, gw);
          if (gwErr) {
            gwOk = false;
            errors.push(gwErr);
          }
        }
      }

      let normalizedDns = '';
      if (dns || dnsRequired) {
        const dnsRes = parseAndValidateDnsList(dns, { required: dnsRequired, allowIpv6: allowIpv6Dns });
        if (!dnsRes.valid) {
          dnsOk = false;
          errors.push(dnsRes.error || 'Enter valid DNS server address(es)');
        } else {
          normalizedDns = dnsRes.normalized;
        }
      }

      setValidationInputStyle(ipEl, ipOk ? 'ok' : 'error');
      setValidationInputStyle(maskEl, maskOk ? 'ok' : 'error');
      if (gwEl) setValidationInputStyle(gwEl, (gw || requireGw) ? (gwOk ? 'ok' : 'error') : 'neutral');
      if (dnsEl) setValidationInputStyle(dnsEl, (dns || dnsRequired) ? (dnsOk ? 'ok' : 'error') : 'neutral');

      const valid = errors.length === 0;
      renderValidationStatusMsg(
        msgEl,
        valid,
        errors[0] || 'Invalid network configuration',
        valid ? 'Valid IPv4, subnet mask, gateway & DNS settings' : '',
        submitBtn
      );

      return { valid, ip, mask, gw, dns: normalizedDns, error: errors[0] || '' };
    }

export function onModalLiveValidate(inputEl, key) {
      if (!inputEl) return true;
      const vType = getValidationTypeForKey(key);
      const val = (inputEl.value || '').trim();
      const msgEl = document.getElementById('modalInputValidationMsg');
      const saveBtn = document.getElementById('btnModalSave');

      let isValid = true;
      let errorText = '';
      let successText = 'Valid format';

      if (vType === 'usable_ipv4') {
        if (!val) {
          isValid = false;
          errorText = 'IPv4 address cannot be empty';
        } else if (!isValidUsableIpv4(val)) {
          isValid = false;
          errorText = 'Enter a valid unicast IPv4 host address (e.g. 10.0.0.1)';
        } else {
          const netMaskVal = document.getElementById('netMask')?.value?.trim() || '255.255.255.0';
          const netGwVal = key === 'lan_ip' ? '' : '';
          const relErr = key === 'lan_ip' ? validateIPv4NetworkRelation(val, netMaskVal, netGwVal) : '';
          if (relErr) {
            isValid = false;
            errorText = relErr;
          } else {
            const curGw = key === 'lan_ip' ? (document.getElementById('netGateway')?.value || '').trim() : '';
            if (curGw && curGw === val) {
              isValid = false;
              errorText = 'Gateway IP and Router LAN IP cannot be identical';
            } else {
              successText = 'Valid IPv4 host address';
            }
          }
        }
      } else if (vType === 'optional_gateway_ipv4') {
        if (!val) {
          isValid = true;
          successText = 'Optional (Direct upstream routing)';
        } else if (!isValidUsableIpv4(val)) {
          isValid = false;
          errorText = 'Enter a valid unicast Gateway IPv4 (or leave blank)';
        } else if (key === 'net_gateway') {
          const lanIpVal = (document.getElementById('netLanIp')?.value || '10.0.0.1').trim();
          const netMaskVal = (document.getElementById('netMask')?.value || '255.255.255.0').trim();
          const relErr = validateIPv4NetworkRelation(lanIpVal, netMaskVal, val);
          if (relErr) {
            isValid = false;
            errorText = relErr;
          } else {
            successText = 'Valid Gateway IPv4 within LAN subnet';
          }
        } else {
          successText = 'Valid Gateway IPv4 address';
        }
      } else if (vType === 'ipv4_list') {
        const parts = val.split(/[\s,]+/).filter(Boolean);
        if (parts.length === 0) {
          isValid = false;
          errorText = 'Enter at least one IPv4 ping host (e.g. 1.1.1.1 8.8.8.8)';
        } else {
          const bad = parts.find(p => !isValidUsableIpv4(p));
          if (bad) {
            isValid = false;
            errorText = `Invalid IPv4 ping host: "${bad}"`;
          } else {
            successText = `Valid ICMP host${parts.length > 1 ? 's' : ''}: ${parts.join(', ')}`;
          }
        }
      } else if (vType === 'dns_list') {
        const dnsRes = parseAndValidateDnsList(val, { required: key !== 'custom_dns' && key !== 'wan_custom_dns' && key !== 'usb_dns_override', allowIpv6: true });
        if (!dnsRes.valid) {
          isValid = false;
          errorText = dnsRes.error || 'Enter valid IPv4/IPv6 DNS server(s)';
        } else {
          successText = dnsRes.normalized
            ? `Valid DNS server${dnsRes.servers.length > 1 ? 's' : ''}: ${dnsRes.normalized}`
            : 'Automatic ISP / WAN DNS';
        }
      } else if (vType === 'mac') {
        if (val && !/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/.test(val)) {
          isValid = false;
          errorText = 'Invalid MAC (expected format: AA:BB:CC:DD:EE:FF)';
        } else {
          successText = val ? 'Valid MAC address' : 'Default Hardware MAC';
        }
      } else if (vType === 'hostname') {
        if (!val) {
          isValid = false;
          errorText = 'Hostname cannot be empty';
        } else if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/.test(val)) {
          isValid = false;
          errorText = 'Only letters, numbers, hyphens, underscores (1-63 chars)';
        } else {
          successText = 'Valid RFC-compliant hostname';
        }
      } else if (vType === 'ntp_host') {
        if (!val || !/^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/i.test(val)) {
          isValid = false;
          errorText = 'Enter a valid NTP hostname or IPv4 address';
        } else {
          successText = 'Valid NTP server';
        }
      } else if (vType === 'netmask') {
        if (!isValidHostNetmask(val)) {
          isValid = false;
          errorText = 'Invalid subnet mask (e.g. 255.255.255.0, /8 - /30)';
        } else {
          successText = 'Valid contiguous subnet mask';
        }
      } else if (vType === 'integer_range') {
        const isValidDigits = /^\d+$/.test(val);
        const num = parseInt(val, 10);
        if (key.includes('mtu')) {
          const maxMtu = key === 'net_mtu' ? 9000 : 1500;
          if (!isValidDigits || isNaN(num) || num < 576 || num > maxMtu) {
            isValid = false;
            errorText = `MTU must be between 576 and ${maxMtu}`;
          } else {
            successText = 'Valid MTU packet size';
          }
        } else if (key === 'bridge_vlan_id') {
          if (!isValidDigits || isNaN(num) || num < 1 || num > 4094) {
            isValid = false;
            errorText = 'VLAN ID must be between 1 and 4094';
          } else {
            successText = 'Valid 802.1Q VLAN ID';
          }
        } else if (key.includes('port')) {
          if (!isValidDigits || isNaN(num) || num < 1 || num > 65535) {
            isValid = false;
            errorText = 'Port must be between 1 and 65535';
          } else {
            successText = 'Valid TCP/UDP port';
          }
        }
      } else if (vType === 'url') {
        if (val && !/^https?:\/\/[^\s$.?#].[^\s]*$/i.test(val)) {
          isValid = false;
          errorText = 'Invalid URL (must start with http:// or https://)';
        } else {
          successText = val ? 'Valid webhook URL' : 'Optional URL';
        }
      } else if (vType === 'telegram_token') {
        if (val && !/^[0-9]{8,11}:[a-zA-Z0-9_-]{35}$/.test(val)) {
          isValid = false;
          errorText = 'Format: 123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ';
        } else {
          successText = val ? 'Valid Telegram bot token' : 'Optional token';
        }
      }

      setValidationInputStyle(inputEl, isValid ? 'ok' : 'error');
      renderValidationStatusMsg(msgEl, isValid, errorText, successText, saveBtn);
      return isValid;
    }

export function bindNetworkPopupValidation(ids, validateFn) {
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (el && el.dataset.netValidated !== '1') {
          el.dataset.netValidated = '1';
          el.addEventListener('input', validateFn);
        }
      });
    }

export function validateApIpModalInputs() {
      const saveBtn = document.getElementById('btnModalSave');
      const ipEl = document.getElementById('modalApStaticIp');
      const msgEl = document.getElementById('modalApIpValidationMsg');
      if (!ipEl || S._localApIpType !== 'static') {
        renderValidationStatusMsg(msgEl, true, '', '', saveBtn);
        return { valid: true };
      }
      return validateNetworkPopupFields({
        ipEl,
        maskEl: document.getElementById('modalApStaticMask'),
        gwEl: document.getElementById('modalApStaticGw'),
        dnsEl: document.getElementById('modalApStaticDns'),
        msgEl,
        submitBtn: saveBtn,
        requireGw: false,
        allowIpv6Dns: true,
        dnsRequired: false
      });
    }

export function validateRepeaterStaticInputs() {
      const submitBtn = document.getElementById('btnSubmitRepeaterConnect');
      const msgEl = document.getElementById('repStaticValidationMsg');
      const ipEl = document.getElementById('repStaticIp');
      if (!ipEl || S._repeaterProto !== 'static') {
        renderValidationStatusMsg(msgEl, true, '', '', submitBtn);
        return { valid: true };
      }
      return validateNetworkPopupFields({
        ipEl,
        maskEl: document.getElementById('repStaticNetmask'),
        gwEl: document.getElementById('repStaticGateway'),
        dnsEl: document.getElementById('repStaticDns'),
        msgEl,
        submitBtn,
        requireGw: true,
        allowIpv6Dns: false,
        dnsRequired: false
      });
    }

export function validateOpModeStaticInputs() {
      const submitBtn = document.getElementById('btnConfirmOpModeSwitch');
      const msgEl = document.getElementById('opModeApStaticValidationMsg');
      const ipEl = document.getElementById('opModeApStaticIp');
      if (!ipEl) {
        renderValidationStatusMsg(msgEl, true, '', '', submitBtn);
        return { valid: true };
      }
      const targetMode = document.getElementById('opModeTargetInput')?.value || 'router';
      if (targetMode !== 'ap' || S._opModeApIpType !== 'static') {
        renderValidationStatusMsg(msgEl, true, '', '', submitBtn);
        return { valid: true };
      }
      return validateNetworkPopupFields({
        ipEl,
        maskEl: document.getElementById('opModeApStaticMask'),
        gwEl: document.getElementById('opModeApStaticGw'),
        dnsEl: document.getElementById('opModeApStaticDns'),
        msgEl,
        submitBtn,
        requireGw: false,
        allowIpv6Dns: true,
        dnsRequired: false
      });
    }

export function validateRemApSystemInputs() {
      const st = S._currentRemApData?.st || {};
      const ipMode = st.ap_ip_mode === 'static' ? 'static' : 'dhcp';
      const hostname = (st.hostname || 'MAXNET-Node').trim();
      const hostOk = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(hostname);
      if (!hostOk) {
        return { valid: false, hostname, error: 'Node name must use 1-63 letters, digits, or hyphens' };
      }
      if (ipMode !== 'static') {
        return { valid: true, hostname };
      }
      const ip = (st.lan_ip || '').trim();
      const mask = (st.netmask || '255.255.255.0').trim();
      const gw = (st.gateway || '').trim();
      const dnsRes = parseAndValidateDnsList(st.dns || '', { required: true, allowIpv6: true });
      const relErr = validateIPv4NetworkRelation(ip, mask, gw);
      const err = relErr || (dnsRes.valid ? '' : dnsRes.error);
      return { valid: !err, hostname, ip, mask, gw, dns: dnsRes.normalized, error: err };
    }

export function validateStaticLeaseModalInputs() {
      const macEl = document.getElementById('modalInput_lease_mac');
      const ipEl = document.getElementById('modalInput_lease_ip');
      const msgEl = document.getElementById('modalInputValidationMsg');
      const saveBtn = document.getElementById('btnModalSave');
      const mac = (macEl?.value || '').trim();
      const ip = (ipEl?.value || '').trim();
      let err = '';
      const macOk = isValidMac(mac);
      let ipOk = isValidUsableIpv4(ip);
      if (!macOk) err = 'Enter a valid client MAC address (AA:BB:CC:DD:EE:FF)';
      else if (!ipOk) err = 'Enter a valid unicast reservation IPv4 (e.g. 10.0.0.50)';
      else {
        const lanIp = (document.getElementById('netLanIp')?.value || '').trim();
        const lanMask = (document.getElementById('netMask')?.value || '255.255.255.0').trim();
        if (isValidUsableIpv4(lanIp) && isValidHostNetmask(lanMask)) {
          const sameNet = (ipv4ToInt(ip) & ipv4ToInt(lanMask)) === (ipv4ToInt(lanIp) & ipv4ToInt(lanMask));
          const netAddr = ipv4ToInt(ip) === (ipv4ToInt(ip) & ipv4ToInt(lanMask));
          const bcastAddr = ipv4ToInt(ip) === ((ipv4ToInt(ip) & ipv4ToInt(lanMask)) | (~ipv4ToInt(lanMask) >>> 0));
          if (!sameNet || netAddr || bcastAddr || ip === lanIp) {
            ipOk = false;
            err = ip === lanIp
              ? 'Reservation IP cannot be the router IP itself'
              : 'Reservation IP must be a valid host address inside the LAN subnet';
          }
        }
      }
      setValidationInputStyle(macEl, mac ? (macOk ? 'ok' : 'error') : 'neutral');
      setValidationInputStyle(ipEl, ip ? (ipOk ? 'ok' : 'error') : 'neutral');
      const valid = !err;
      renderValidationStatusMsg(msgEl, valid, err, 'Valid MAC & static IP reservation', saveBtn);
      return valid;
    }

export function initSettingsShell() {
  S.SETTINGS_PAGES_META = {
        'acc-usb-wan': {
          title: 'USB Tethering',
          badge: 'MULTI-WAN',
          badgeColor: '#10b981'
        },
        'acc-sys-info': {
          title: 'Device & Hardware',
          badge: 'HEALTH, LEDS & SPECS',
          badgeColor: '#10b981'
        },
        'acc-operation-mode': {
          title: 'Operation Mode',
          badge: 'ROUTER ROLES',
          badgeColor: '#10b981'
        },
        'acc-mesh-network': {
          title: 'Mesh Nodes',
          badge: 'MESH NODES',
          badgeColor: '#a855f7'
        },
        'acc-access-points': {
          title: 'Mesh Nodes',
          badge: 'MESH NODES',
          badgeColor: '#a855f7'
        },
        'acc-network': {
          title: 'LAN & WAN',
          badge: 'IPv4, IPv6 & WAN',
          badgeColor: '#38bdf8'
        },
        'acc-interfaces': {
          title: 'LAN & WAN',
          badge: 'IPv4, IPv6 & WAN',
          badgeColor: '#38bdf8'
        },
        'acc-pppoe': {
          title: 'PPPoE Broadband',
          badge: 'CLIENT & SERVER',
          badgeColor: '#06b6d4'
        },
        'acc-pppoe-users': {
          title: 'Subscriber Accounts',
          badge: 'PPPoE CLIENTS',
          badgeColor: '#06b6d4'
        },
        'acc-notifications': {
          title: 'Notifications',
          badge: 'NOTIFICATIONS',
          badgeColor: '#f59e0b'
        },
        'acc-webhooks': {
          title: 'Webhooks',
          badge: 'WEBHOOKS',
          badgeColor: '#0ea5e9'
        },
        'acc-event-triggers': {
          title: 'Event Triggers',
          badge: 'ROUTING RULES',
          badgeColor: '#f59e0b'
        },
        'acc-topo-layers': {
          title: 'Home Screen',
          badge: 'TOPOLOGY · CUSTOM',
          badgeColor: '#38bdf8'
        },
        'acc-widget-library': {
          title: 'Add Widget',
          badge: 'WIDGET LIBRARY',
          badgeColor: '#38bdf8'
        },
        'acc-lan-clients': {
          title: 'Device Manager',
          badge: 'CONNECTED DEVICES',
          badgeColor: '#10b981'
        },
        'acc-wifi-clients': {
          title: 'Wi-Fi Clients',
          badge: 'WIRELESS STATIONS',
          badgeColor: '#06b6d4'
        },
        'acc-system-time': {
          title: 'Date & Time',
          badge: 'CLOCK & TIMEZONE',
          badgeColor: '#06b6d4'
        },
        'acc-gaming': {
          title: 'Gaming & Streaming',
          badge: 'QOS & LATENCY',
          badgeColor: '#ec4899'
        },
        'acc-device-info': {
          title: 'Help & Support',
          badge: 'SUPPORT',
          badgeColor: '#a78bfa'
        },
        'acc-about': {
          title: 'About',
          badge: 'SYSTEM INFO',
          badgeColor: '#0ea5e9'
        },
        'acc-tailscale': {
          title: 'Tailscale',
          badge: 'ENCRYPTED MESH',
          badgeColor: '#06b6d4'
        },
        'acc-cloudflare': {
          title: 'Cloudflare',
          badge: 'TUNNEL',
          badgeColor: '#f38020'
        },
        'acc-v2ray': {
          title: 'V2Ray',
          badge: 'CLIENT & SERVER',
          badgeColor: '#6366f1'
        },
        'acc-v2ray-sub': {
          title: 'Subscription Servers',
          badge: 'V2RAY LIST',
          badgeColor: '#6366f1'
        },
        'acc-vpn': {
          title: 'VPN Integrations',
          badge: 'AUTO-DISCOVERED',
          badgeColor: '#10b981'
        },
        'acc-services': {
          title: 'Service Manager',
          badge: 'DYNAMIC SERVICES',
          badgeColor: '#8b5cf6'
        },
        'acc-adb-device': {
          title: 'ADB Devices',
          badge: 'ANDROID & HARDWARE',
          badgeColor: '#38bdf8'
        },
        'acc-smb-storage': {
          title: 'Storage Manager',
          badge: 'NAS STORAGE',
          badgeColor: '#c084fc'
        },
        'acc-security': {
          title: 'Security',
          badge: 'PROTECTION',
          badgeColor: '#f59e0b'
        },
        'acc-adblock': {
          title: 'Ad Blocker',
          badge: 'DNS SHIELD',
          badgeColor: '#f59e0b'
        },
        'acc-daypart': {
          title: 'Traffic Rules',
          badge: 'PROFILES',
          badgeColor: '#fb7185'
        },
        'acc-live-traffic': {
          title: 'Internet Traffic',
          badge: 'LIVE FLOWS',
          badgeColor: '#0ea5e9'
        },
        'acc-internet-map': {
          title: 'Global Internet Traffic Map',
          badge: '3D GLOBE',
          badgeColor: '#8b5cf6'
        },
        'acc-wifi-analytics': {
          title: 'Wi-Fi Analytics',
          badge: 'SIGNAL HEALTH',
          badgeColor: '#0ea5e9'
        },
        'acc-perf-monitor': {
          title: 'Device & Hardware',
          badge: 'HEALTH, LEDS & SPECS',
          badgeColor: '#10b981'
        },
        'acc-firewall': {
          title: 'Firewall',
          badge: 'P2P & PROTECTION',
          badgeColor: '#10b981'
        },
        'acc-diagnostics': {
          title: 'Network Diagnostics',
          badge: 'DIAGNOSTICS',
          badgeColor: '#38bdf8'
        },
        'acc-wifi': {
          title: 'Wi-Fi',
          badge: 'WIRELESS',
          badgeColor: '#10b981'
        },
        'acc-repeater': {
          title: 'Wireless Repeater',
          badge: 'CLIENT WAN',
          badgeColor: '#38bdf8'
        },
        // Legacy alias -> opens acc-sys-info on Settings tab
        'acc-led-hardware': {
          title: 'Device & Hardware',
          badge: 'HEALTH, LEDS & SPECS',
          badgeColor: '#10b981'
        },
        'acc-firmware': {
          title: 'Update',
          badge: 'OS UPDATE',
          badgeColor: '#38bdf8'
        },
        'acc-maintenance': {
          title: 'Maintenance',
          badge: 'SYSTEM OPS',
          badgeColor: '#ef4444'
        },
        'acc-logs': {
          title: 'System Logs',
          badge: 'LIVE LOGS',
          badgeColor: '#06b6d4'
        },
        'acc-sessions': {
          title: 'Active Sessions & Sign Out',
          badge: 'SECURITY & SESSIONS',
          badgeColor: '#ef4444'
        },
        'acc-activity-log': {
          title: 'Activity Log',
          badge: 'LIVE ACCESS',
          badgeColor: '#38bdf8'
        },
        'acc-packages': {
          title: 'Package Manager',
          badge: 'SOFTWARE & PLUGINS',
          badgeColor: '#38bdf8'
        },
        'acc-terminal-cli': {
          title: 'Terminal Console',
          badge: 'ROOT SHELL',
          badgeColor: '#10b981'
        },
        'acc-static-leases': {
          title: 'Static IP Reservations',
          badge: 'DHCP LEASES',
          badgeColor: '#06b6d4'
        },
        'acc-encrypted-dns': {
          title: 'Encrypted DNS (DoT / DoH)',
          badge: 'PRIVACY',
          badgeColor: '#8b5cf6'
        },
        'acc-webui': {
          title: 'Interface',
          badge: 'PREFERENCES',
          badgeColor: '#c084fc'
        },
        'acc-diag-output': {
          title: 'Diagnostic Output',
          badge: 'OUTPUT',
          badgeColor: '#38bdf8'
        }
      };
  window._currentSettingPage = null;
  window._usbWanMainTab = 'devices';
  window._usbWanSubTab = 'overview';
  window._adbDetailSubTab = 'overview';
  S.AP_DISABLED_SETTING_PAGES = new Set([
        'acc-interfaces',
        'acc-usb-wan',
        'acc-pppoe',
        'acc-pppoe-users',
        'acc-repeater',
        'acc-lan-clients',
        'acc-gaming'
      ]);
  S.REPEATER_DISABLED_SETTING_PAGES = new Set([
        'acc-pppoe',
        'acc-pppoe-users',
        'acc-lan-clients'
      ]);
  S.WISP_DISABLED_SETTING_PAGES = new Set([
        'acc-pppoe',
        'acc-pppoe-users'
      ]);
  S._mnStuckHdrLastEl = null;
  S._mnStuckHdrRaf = 0;
  S._mnStuckHdrBound = false;
  S._mnActiveGroupTarget = null;
  S._mnActiveGroupLastText = '';
  S._mnDetailMutObs = null;
}
