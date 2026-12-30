// MAXNET Router OS — Operation Mode & Mesh Network
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { _safePopHistory, apiFetch, applyThemeMode, checkRootPasswordState, dismissPageLoader, encryptCredentials, fetchPublicHealthSnapshot, fmtUrlHost, hideLogoutConfirm, logoutSession, pemSpkiToArrayBuffer, safeHttpUrl, setAccentColor, setThemeMode, showDashboard, showLogin, showLogoutConfirm, submitLogin, updateThemeTriButtons } from './01-core-auth.js';
import { showRouterTransitionModal, updateRouterTransitionModal, closeRouterTransitionModal, waitForRouterAndRedirect } from './00-router-transition.js';
import { getDisabledPagesForRole, getRoleDisplayLabel, getValidationTypeForKey, onModalLiveValidate, openSettingPage, resetCurrentSettingPage, resetSettingsScroll, saveCurrentSettingPage, switchAdbDetailTab, switchUsbWanMainTab, switchUsbWanSubTab, updateSettingsPageActions, validateApIpModalInputs, validateOpModeStaticInputs, validateRemApSystemInputs, validateRepeaterStaticInputs } from './02-settings-shell.js';
import { assignDeviceWanPin, closeUsbRecoveryConfirm, closeUsbWanDeviceDetail, copyUsbOvField, executeConfirmedUsbRecovery, loadUsbWanConfig, openUsbDeviceRecovery, openUsbWanDeviceDetail, promptUsbRecoveryConfirm, removeDeviceWanPin, renderUsbWanDevices, saveUsbDeviceInline, saveUsbWanConfig, saveWanPriority, selectUsbLbMode, selectUsbTetherProto, setUsbLbSelectorExpanded, setUsbProtoSelectorExpanded, startUsbLivePing, startUsbWanLiveWatch, stopUsbLivePing, stopUsbWanLiveWatch, toggleUsbDeviceSettings, toggleUsbLbSelector, toggleUsbProtoSelector, triggerModalInitialValidation, updateUsbWanOverviewCard } from './03-usb-wan.js';
import { clearSettingsSearch, closeSettingPage, drawTrafficSparkline, fetchData, fetchSelectedSlotTelemetry, filterSettingsSearch, fmtBytes, getTempColor, getUsageColor, handleSettingsBack, openEditUsbDeviceModal, renderFleetMatrix, renderMultiLinkMerger, restartUsbWanInterfaces, selectFleetSlot, switchTab, toggleAccordion, toggleSettingsMenu } from './04-navigation-search.js';
import { addBidirectionalFlow, applyDashboardMode, applyTopoTransform, applyTopologyZoom, assignLayeredPositions, attachNodeTooltip, buildUsbBwSvg, calcMaxLinkSpeedTag, calcSpeedFlowDuration, calcSpeedFlowWidth, classifyLanDevice, cleanDeviceLabel, clearPathHighlight, closeModalOverlay, closeTopoEvidenceModal, closeTopoNodeDetail, computeLayeredSubtreeBounds, computeNodeInterfaceSlots, computeSubtreeBounds, computeSubtreeClientCount, computeTreeMaxDepth, computeTreeTotalVerticalHeight, countTotalTopologyNodes, drawAdbIconSmall, drawDeviceIcon, drawLanClientDeviceIcon, drawMeshNodeIcon, drawMobileIcon, drawMobilePhoneIcon, drawMtpIconSmall, drawNoInternetIconSmall, drawPendriveIcon, drawPendriveIconV1, drawPeopleIcon, drawRouterApIcon, drawRouterBoxIcon, drawSsdIcon, drawStorageIconSmall, drawSwitchIcon, drawTetheringIconSmall, drawWifiAntennaIcon, fetchRealtimePing, fitTopologyToScreen, formatUptimeWithSec, getApAndClientsForPort, getCombinedRouterSpeed, getDeviceRxTxRates, getDeviceSpeedMbps, getLiveMobUptime, getLiveRtrUptime, getPortTopologyConfig, getTopologyPrefs, getTopologyThemeColors, getTxFlowColor, getUsbThemeStyle, hideBadaTooltip, highlightPathToRoot, initTopoPanDrag, initTopologyCpuOptimization, isStaleDeviceLabel, makeStepEdgePath, openModalOverlay, openSmbSettings, openTopoNodeClientPage, openTopoNodeSettings, positionBadaTooltip, renderBwValues, renderData, renderDeviceVerticalIcons, renderMiniPorts, renderTooltipContent, renderTopologyFlow, renderTopologyMinimap, resetSmoothTopologyDefaults, resetTopologyZoom, resolveDeviceDisplayName, selectDashboardMode, setTopologyActiveLayer, setTopologyLayerFilter, setupTopologyAutoRefresh, showBadaTooltip, showTopoEvidenceModal, showTopoNodeDetail, switchTopoSettingsTab, syncTopoDisplayToggles, toggleDashboardModeSelector, toggleExpandCollapseAll, toggleSmbServiceLegacy, toggleTopologyFullscreen, updateTopologyPref, zoomTopology } from './05-topology.js';
import { clearDhcpClientSearch, closeDhcpClientDetail, closeDhcpIndicatorTooltip, copyClientText, fetchBlockedList, fetchClients, getClientHostOrDnsName, getClientStatusInfo, isGatewayDevice, onSearchClients, openDhcpClientDetail, openDhcpSortModal, queryThisDeviceInDiagnostics, renderClientsCards, renderDhcpClientDetail, reserveClientStaticLease, scanDevicePortsInDiagnostics, setClientSort, setDhcpFilterMode, toggleDhcpIndicatorTooltip } from './06-clients-dhcp.js';
import { applyImportedTopoJson, autoMapNetworkTopology, blockDevice, closeTopoJsonModal, collectUsedIps, copyTopoJsonToClipboard, createDefaultTopologyTree, fetchTopologyLayers, findNodeById, findPortById, flattenTopologyNodes, getAvailableNetworkClients, normalizeTopologyTree, onAddWirelessClient, onCustomPortDeviceChange, onNodeFieldChange, onNodePortCountChange, onPortRoleChange, onQuickAddWifiClient, onRemoveWifiClient, onRemoveWirelessClient, onSelectPortDevice, onSelectPortNodeClient, onTopoClientFieldEdit, onTopoClientReparent, onUsbModeChange, onUsbPortChange, onUsbPortCountChange, onWanModeChange, onWanSpeedChange, onWirelessClientChange, openExportTopologyModal, openImportTopologyModal, renderBlockedCards, renderNodeCard, renderNodeSettingGroups, renderSingleNodeSettingCard, renderTopologyLayersUI, renderTopologyPreferencesUI, renderUsbPortsSettingList, resetTopologyLayersConfig, runTopologyAutoDetectNow, saveTopologyLayersConfig, setTopologyDiscoveryMode, showSaveSuccessNotification, submitManualBlock, syncRealClientsToTopology, synthesizeLegacyPorts, toggleTopoFoldCard, toggleTopoPreferences, triggerTopologyAutoSave, unblockDevice, updateValidationNotice, validateAndFixNodeTree, validateTopologyTree } from './07-topology-layers.js';
import { captureAdbScreenshot, clearAdbTopSearch, clearDnsAndConntrack, closeAdbCallLogsModal, closeAdbContactsModal, closeAdbScreenshotModal, closeAdbSmsModal, closeImportAdbKeysModal, collapseAdbTopSearch, copyAdbSerial, copyAdbVirtualConnect, deleteAdbSms, downloadKernelLogs, expandAdbTopSearch, exportAdbKeys, fetchAdbAppsPage, fetchAdbCallsPage, fetchAdbContactsPage, fetchAdbFilesPage, fetchAdbLiveTelemetry, fetchAdbSmsPage, fetchDeviceCalls, fetchDeviceContacts, fetchDeviceSms, fetchDeviceTelemetry, fetchUsbDevicesFlow, filterAdbAppsPage, filterAdbCallsPage, filterAdbContactsPage, filterAdbFilesPage, filterAdbSmsPage, filterContacts, getAdbDeviceState, handleAdbKeyFileUpload, installAdbApkFromInput, onAdbTopSearch, onSelectAdbDevice, onSelectUsbHardwareDevice, openAdbCallLogsModal, openAdbContactsModal, openAdbSmsModal, openImportAdbKeysModal, openPhoneTetherSettings, pullAdbFile, pushAdbFileFromInput, refreshCurrentAdbView, renderAdbAppsPageList, renderAdbCallsPageList, renderAdbContactsPageList, renderAdbFilesPageList, renderAdbSmsPageList, renderContactsList, renderUsbDevicesFlow, restartNetworkAndMultilink, runAdbAppAction, runDeviceAirplane, runDeviceLock, runDevicePing, runDeviceReboot, runDeviceSleep, runDeviceWake, saveAdbDeviceStates, submitImportAdbKeys, switchAdbAppsFilter, switchAdbSubView, togglePhoneTorch, toggleSelectAllAdbDevices, updateAdbTorchUI, volumePhone } from './08-adb-devices.js';
import { closeSettingModal, generateRandomMacInModal, handleRestoreFileChosen, initDropzoneHandlers, isValidHostNetmask, isValidIpv4, isValidMac, isValidSubnetMask, isValidUsableIpv4, onModalCidrChange, onModalMaskInput, onModalOverlayClick, openSettingModal, parseAndValidateDnsList, saveNetworkSettingsAuto, saveSettingModal, scheduleNetworkAutoSave, setSettingSaveStatus, toggleDiagRawLog, validateIPv4NetworkRelation, waitForRouterReachableAndRedirect } from './09-settings-modals.js';
import { clearActLogSearch, clearSessionActivity, closeActLogMoreMenu, closeAdbDeviceDetail, closeAdbMoreMenu, closeUsbWanMoreMenu, collapseActLogTopSearch, enableWirelessAdb, expandActLogTopSearch, exportActLogCsv, fetchActiveSessions, fetchAdbDeviceList, fetchFirewallSettings, fetchSecuritySettings, fetchSessionActivity, formatSessionDateTime, loadUsbVbusStatus, logoutAllSessions, logoutCurrentSession, logoutOtherDevices, logoutSingleDevice, onSearchActLog, openActLogSortModal, openAdbDeviceDetail, parseUserAgentSecurityDetails, renderAdbDevicesCards, saveFirewallPolicy, saveSecurityPolicy, selectAdbDevice, setActLogFilter, setActLogSort, startActLogLivePoll, stopActLogLivePoll, toggleActLogMoreMenu, toggleAdbMoreMenu, toggleAdbUsbTethering, toggleSessionActivityHidePolls, toggleSessionActivityTracking, toggleUsbVbusPower, toggleUsbWanMoreMenu, updateSelectedAdbDeviceControls } from './10-security-sessions.js';
import { clearDiagResults, confirmOpenPortUrl, discardActiveSupportReport, downloadActiveSupportReport, executeDnsQuery, executeNextPing, executePortScan, executeTraceroute, executeWhois, generateSupportReport, installAdvIperf3, loadAdvBenchStatus, renderDiagnosticGui, resetDefaultPorts, runAdvancedLocalBench, runRouterDiagnostic, setAdvBenchMode, setAdvBenchScope, setAdvBenchSource, setDnsQueryType, setPortScanMode, setSupportProblemFormExpanded, shareActiveSupportReport, shareSupportReport, startDiagExecution, stopDiagExecution, switchDiagMainTab, switchDiagTool, toggleAdvBenchSeries, toggleAdvIperf3Server, toggleDiagExecution, toggleSupportProblemForm, updateSupportReportShareVisibility } from './11-diagnostics-bench.js';
import { addPppoeUserFromModal, addStaticLeaseFromUI, applyPppoeServerPreset, cidrToMask, cloneCurrentPcMac, cloneCurrentPcMacToModal, closePppoePkgInstallModal, confirmInstallPppoeServer, delStaticLease, deletePppoeUser, fetchNetworkConfig, formatPppoePortsSummary, generateRandomPppoeMac, generateRandomWanMacInModal, handlePppoeMaskedPassBlur, handlePppoeMaskedPassFocus, loadGamingSettings, loadPppoeConfig, loadWanInterfaceConfig, maskToCidr, onPppoeSrvPortChange, onWanProtoChange, openEditPppoeUserModal, openPppoePkgInstallModal, pppoeNetmaskToCidr, renderStaticLeases, resetWanMacToDefault, runGamingQualityTest, saveGamingCakeCap, saveGamingSetting, saveNetworkSettings, savePppoeClientAc, savePppoeClientCreds, savePppoeClientCredsInline, savePppoeClientMac, savePppoeClientPort, savePppoeServerConfig, savePppoeServerPorts, saveWanInterfaceConfig, selectGamingProfile, selectIpv6WanModeInline, selectPppoeUiMode, selectWanProtoInline, setDnsPreset, setGamingProfileExpanded, setIpv6WanModeSelectorExpanded, setPppoeCredsExpanded, setPppoeModeSelectorExpanded, setWanProtoSelectorExpanded, switchNetSubTab, syncCidrFromMask, syncMaskFromCidr, toggleDhcpControls, toggleGamingProfileSelector, toggleIpv6Master, toggleIpv6WanModeSelector, togglePppoeClient, togglePppoeClientPasswordReveal, togglePppoeCredsSelector, togglePppoeModeSelector, togglePppoePasswordInput, togglePppoeServer, togglePppoeSubscriberPassword, toggleUsbTetherDns, toggleUsbTethering, toggleWanAsLan, toggleWanProtoSelector, updateWanAsLanUI, updateWanInterfaceDisplays } from './12-network-pppoe-gaming.js';
import { copyDufsIpv4Url, copyDufsIpv6Url, copyDufsPassword, copyDufsQuickLoginUrl, copyDufsUrlWithCreds, copyModalSecretValue, disableDufsAuth, loadDufsConfig, onDufsCredsExpandOpen, onDufsPathExpandOpen, onDufsPathInlineChange, onDufsPathModalChange, onDufsPermCheckboxChange, openDufsPortal, probeStoragePublicEndpoints, resetDufsDefaultAuth, saveDufsConfig, saveInlineDufsAuth, saveInlineDufsPath, selectDufsEndpointRow, selectDufsPathInlinePreset, selectDufsPathPreset, setDufsReadOnly, toggleDufsEndpointMenu, toggleDufsQrCreds, toggleDufsService, toggleModalSecretVisibility, toggleSecretInputEye, toggleStorageExpandPanel } from './13-storage-dufs-smb.js';
import { checkForSystemFirmwareUpdates, checkSystemAlerts, clearAcknowledgedAlerts, clearAllNotifications, closeNotificationCenter, closeSslHelpModal, deleteNotification, dispatchAlertNotification, dispatchTestNotification, loadEventTriggersPage, loadNotificationTriggers, loadNotificationsPage, loadSslCertificateStatus, loadWebhooksConfig, openNotificationPage, openSslHelpModal, requestDuckDnsSsl, saveWebhooksConfig, testWebhookProvider, toggleBrowserPushPermission, toggleEventRoute, toggleNotificationCenter, toggleNotificationTrigger, updateNotificationBadge, updatePushNotificationButtonState } from './14-notifications-webhooks.js';
import { clearBootTraceLogs, clearInstalledPkgSearch, clearPackageSearch, clearServiceSearch, closeLogsMoreMenu, closePkgSubView, closeServiceDetail, closeWifiMoreMenu, controlDiscoveredService, copyVisibleLog, downloadBootTraceLog, downloadCurrentLog, fetchDiscoveredIntegrations, fetchLogs, fetchPackages, filterLogsRealtime, handlePackageSearchInput, installPackage, onSearchInstalledPackages, onSearchServices, openPackageDetailModal, openPkgSubView, openServiceDetail, openServiceSortModal, openWifiHelpGuide, quickSearchPackage, refreshLogViewer, refreshWifiAll, renderLogs, renderPackagesList, runInlinePkgUpdate, runInlinePkgUpgrade, scrollLogsToBottom, setServiceSortMode, stopLogAutoRefresh, switchDiscoveredFilter, switchLogType, switchPackageTab, switchPkgCategoryFilter, syncPkgViewFromHash, toggleLogAutoRefresh, toggleLogsMoreMenu, toggleServicesLivePoll, toggleWifiHelpGuide, toggleWifiMoreMenu, uninstallPackage, updatePackageRepositories, upgradePackage } from './15-logs-services-packages.js';
import { clearTerminalScreen, connectTerminalWebSocket, ensureTerminalEngine, getTerminalResponsiveFontSize, getTerminalTheme, initNativeTerminal, loadResource, onTsAddRouteInput, onTsCustomRoutesInput, quickSwitchTsPrefix, removeTsCustomRoute, renderTailscaleAccount, renderTailscaleDevices, renderTsRoutesTable, selectTsAddRoutePrefix, selectTsExitNodeChoice, selectTsNetfilterChoice, selectTsSubnetPrefixPreset, sendTerminalKey, setTailscaleLoginState, submitMobileTermCmd, updateTailscaleWebLoginUrl, updateTerminalTheme } from './16-terminal-cli.js';
import { applyTailscalePrefs, changeAdminPassword, checkTailscaleAuthUrl, checkV2rayLiveIp, controlCloudflare, copyCloudflareQuickUrl, copySmbPassword, copySmbPath, copyTailscaleFunnelUrl, copyTsAuthUrl, copyV2rayShareUri, fallbackCopyText, fetchCloudflareConfig, fetchSmbConfig, fetchTailscale, fetchV2rayConfig, fetchV2raySubscription, handleVpnHubCardClick, installVpnSuitePkg, loginTailscaleWithKey, logoutTailscale, onCfDashUrlInput, onSelectMultiLinkSlot, onSmbCredsExpandOpen, onTsFunnelCustomPortToggle, onTsFunnelProtoRadioChange, onTsFunnelSubdomainInput, onTsFunnelTargetRadioChange, openCloudflareQuickUrl, openV2rayNodeExport, pingTailscalePeer, reauthTailscale, refreshSavedV2raySub, refreshVpnHubStates, regenerateV2rayUuid, renderTailscaleFunnelUI, renderV2raySubNodesList, renderV2raySubPageList, resetSmbDefaultPassword, restartTailscale, runTailscaleNetcheck, saveSmbAutoMount, saveSmbCredentials, saveSmbGuestSetting, saveTailscaleFunnelConfig, saveV2rayFailoverInterval, saveV2raySafetyOrRotate, scanV2rayQrImage, selectCloudflareMode, selectV2rayMode, selectV2raySubNode, setV2raySubFilter, startTailscaleWebLogin, startV2rayCameraScan, stopV2rayCameraScan, testSingleV2rayNode, testV2raySubNodesBatch, toggleCloudflareEnabled, toggleSmbService, toggleTailscaleFunnel, toggleTailscaleService, toggleV2rayAutoFailover, toggleV2rayEnabled, toggleV2rayLanProxy, toggleVpnAutoBoot, triggerV2rayFailoverNow } from './17-vpn-suite.js';
import { checkLatestFirmwareUpdate, checkUpdateStatus, clearSelectedFirmwareFile, closeBetaWarningModal, closeFactoryResetModal, closeFirmwareFlashModal, closeRamBootModal, confirmBetaTesterEnable, confirmCleanUpdate, confirmFactoryReset, confirmFactoryResetRouter, confirmRebootRouter, customConfirm, customPrompt, downloadBackupArchive, downloadKernelLog, downloadSystemLog, executeDirectRamBoot, executeFactoryReset, executeFirmwareUpdate, executeManualUploadAndFlash, installSysupgradeUpdate, onManualFirmwareSelected, openFirmwareFlashModal, openManualFlashModal, openRamBootModal, showFactoryResetModal, showToast, startFirmwareFlash, toggleAutoUpdate, toggleBetaTesterChannel, uploadRestoreArchive } from './18-firmware-backup.js';
import { addSystemNtpServer, applyCustomSystemTimezone, build5gBandwidthOptions, build5gChannelOptions, closeHotspotModal, closeOpModeMoreMenu, connectSavedHotspot, deleteWifiHotspot, editWifiHotspot, fetchRepeaterStatus, fetchWifiConfig, filterSystemTimezoneOptions, getEffective5gCaps, handleHsQrFileSelect, loadSystemSettings, loadWifiHotspots, moveWifiHotspot, onHsFormEncChange, onHsFormIpModeChange, onHsFormNoPassToggle, openHotspotModal, openSystemDateTimeEditor, openSystemTimezoneEditor, parseHsQrPasteInput, pickScannedHotspot, removeHotspotFromModal, removeHsQrQueueItem, resetSystemNtpServers, saveAllHsQrQueue, saveCurrentWifiHotspot, saveScheduledAutoRebootTime, saveSystemSettingsPage, saveWifiHotspotForm, scanHotspotsInModal, scanRepeaterWifi, selectSystemTimezone, setHotspotAutoSwitch, startHsQrCamera, switchHsModalTab, toggleHotspotAddForm, toggleOpModeMoreMenu, toggleScheduledAutoReboot, toggleSystemTimezoneMenu, toggleWifiHotspotEnabled, updateWifiDisplayLabels } from './19-wifi-repeater.js';
import { applyEncryptedDns, applyKernelTuning, disableEncryptedDns, fetchKernelTuning, installEdnsEngine, loadEncryptedDns, loadEncryptedDnsSummary, openEncryptedDnsFromNetwork, resetHwGpioMap, runKernelMemoryAction, saveHwGpioMap, selectEdnsMode, selectEdnsProvider, stopHwGpioTest, testEncryptedDns, testHwGpioPin, toggleMultiModeSwitch } from './20-edns-hardware-kernel.js';
import { clearAllNotificationsWebui, closeWifiRadarClientModal, confirmWifiClientAction, copyTextToClipboard, downloadActiveLog, escapeHtml, fetchWifiClients, focusWifiRadarNode, initAboutSupportLink, initWebUiSettingsPage, loadWebUiNotificationPreferences, onWifiRadarCenterTap, openWifiRadarClientModal, renderWifiClients, saveWebUiNotificationTriggers, saveWifiSettings, selectWifiRadarClient, setWifiApFilter, setupTimer, showRamBootInstructions, toggleAnimFlow, toggleAutoRefresh, toggleCyberGlow, toggleDenseMode, toggleHideScrollbars, toggleLiteMode, togglePasswordVisibility, toggleRamBootDetailsInModal, toggleTheme, toggleWifiMasterPower, updateThemeUI, updateToggleBadge, wifiClientAction } from './21-wifi-radar-webui.js';
import { fetchDeviceInfo, renderDeviceInfoNetwork, renderDeviceInfoPorts, renderDeviceInfoStorage, renderDeviceInfoThermals, toggleCustomCursor, toggleHapticFeedback, triggerHaptic } from './22-device-info-health.js';
import { inspectWifiChannel } from './25-observatory-monitor.js';

export function initRoundButtonsTouchFeedback() {
      const handleTouchStart = (e) => {
        const btn = e.target.closest('.round-action-btn, .topo-round-btn');
        if (btn) {
          btn.classList.add('touch-active');
          if (navigator.vibrate) {
            try { navigator.vibrate(10); } catch (err) {}
          }
        }
      };
      const handleTouchEnd = (e) => {
        const btn = e.target.closest('.round-action-btn, .topo-round-btn');
        if (btn) {
          setTimeout(() => btn.classList.remove('touch-active'), 120);
        } else {
          document.querySelectorAll('.round-action-btn.touch-active, .topo-round-btn.touch-active').forEach(b => {
            b.classList.remove('touch-active');
          });
        }
      };

      document.addEventListener('pointerdown', handleTouchStart, { passive: true });
      document.addEventListener('pointerup', handleTouchEnd, { passive: true });
      document.addEventListener('pointercancel', handleTouchEnd, { passive: true });
      document.addEventListener('touchstart', handleTouchStart, { passive: true });
      document.addEventListener('touchend', handleTouchEnd, { passive: true });
    }

export function setRadioRowState(id, isActive) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('active', !!isActive);
      el.setAttribute('aria-checked', isActive ? 'true' : 'false');
    }

export function setApDisabledElement(elId, disabled, subId, lockedMsg, lockToggleState = null) {
      const row = document.getElementById(elId);
      if (!row) return;
      row.classList.toggle('setting-ap-disabled', !!disabled);
      row.querySelectorAll('input, select, button').forEach(ctrl => {
        ctrl.disabled = !!disabled;
      });
      if (disabled && lockToggleState !== null) {
        const chk = row.querySelector('input[type="checkbox"]');
        if (chk) chk.checked = !!lockToggleState;
      }
      if (subId) {
        const sub = document.getElementById(subId);
        if (sub) {
          if (disabled) {
            if (sub.dataset.defaultText === undefined) sub.dataset.defaultText = sub.textContent;
            if (lockedMsg) sub.textContent = lockedMsg;
          } else if (sub.dataset.defaultText !== undefined) {
            sub.textContent = sub.dataset.defaultText;
            delete sub.dataset.defaultText;
          }
        }
      }
    }

export function formatBackhaulLabel(bh) {
      if (!bh || !bh.type || bh.type === 'none') return 'Auto';
      if (bh.type === 'ethernet') {
        const mbps = bh.speed_mbps || bh.link_mbps;
        const spd = mbps ? ` · ${mbps} Mbps` : '';
        return `Ethernet${bh.interface ? ' (' + bh.interface + ')' : ''}${spd}`;
      }
      if (bh.type === 'wifi') {
        const sig = bh.signal_dbm ? ` · ${bh.signal_dbm} dBm` : '';
        return `Wi-Fi${bh.band ? ' (' + bh.band + ')' : ''}${sig}`;
      }
      return String(bh.type);
    }

export function applyRoleRestrictions(role, opData) {
      const r = role === true ? 'ap' : (role === false ? 'router' : (role || 'router'));
      const isL2Only = r === 'mesh_node' || r === 'ap' || r === 'bridge';
      const isRepeater = r === 'repeater';
      const isWisp = r === 'wisp';
      const roleTitle = getRoleDisplayLabel(r);

      const cardLocks = {
        'card-interfaces': isL2Only ? `Disabled in ${roleTitle} Mode · Physical ports bridged to Main Router` : null,
        'card-usb-wan': isL2Only ? `Disabled in ${roleTitle} Mode · USB Tethering requires Router/WISP Mode` : null,
        'card-pppoe': (isL2Only || isRepeater || isWisp) ? `Disabled in ${roleTitle} Mode · PPPoE requires Main Router Mode` : null,
        'card-lan-clients': (isL2Only || isRepeater) ? `Disabled in ${roleTitle} Mode · Main Router assigns DHCP leases` : null,
        'card-gaming': isL2Only ? `Disabled in ${roleTitle} Mode · QoS runs on Main Router` : null
      };
      Object.entries(cardLocks).forEach(([cardId, lockedDesc]) => {
        const card = document.getElementById(cardId);
        if (!card) return;
        card.classList.toggle('setting-ap-disabled', !!lockedDesc);
        const desc = card.querySelector('.snc-desc');
        if (desc) {
          if (lockedDesc) {
            if (desc.dataset.defaultDesc === undefined) desc.dataset.defaultDesc = desc.textContent;
            desc.textContent = lockedDesc;
          } else if (desc.dataset.defaultDesc !== undefined) {
            desc.textContent = desc.dataset.defaultDesc;
            delete desc.dataset.defaultDesc;
          }
        }
      });

      const d = opData || S._opModeState || {};
      const isUpstreamManaged = isL2Only || isRepeater || !!d.upstream_managed;
      const ipDisplay = d.lan_ip || (window.location && window.location.hostname) || '--';
      const gwDisplay = d.gateway || d.paired_controller?.ip || 'Main Router';
      setApDisabledElement('rowNetLanIp', isUpstreamManaged, 'disp_lan_ip', isRepeater ? `Managed via Repeater Bridge · ${ipDisplay}` : `Managed in Operation Mode · ${ipDisplay}`);
      setApDisabledElement('rowNetMask', isUpstreamManaged, 'disp_net_mask', isRepeater ? `Managed via Repeater Bridge · ${d.netmask || '255.255.255.0'}` : `Managed in Operation Mode · ${d.netmask || '255.255.255.0'}`);
      setApDisabledElement('rowNetGateway', isUpstreamManaged, 'disp_net_gateway', isRepeater ? `Upstream Gateway · ${gwDisplay}` : `Managed in Operation Mode · Gateway: ${gwDisplay}`);
      setApDisabledElement('rowNetDhcpToggle', isL2Only || isRepeater, 'disp_net_dhcp_sub', `Disabled in ${roleTitle} Mode · Upstream router assigns IP addresses`, false);
      setApDisabledElement('rowDhcpPool', isL2Only || isRepeater, 'disp_dhcp_pool', `Disabled in ${roleTitle} Mode · Handled by upstream router`);
      setApDisabledElement('rowNetWanAsLan', isL2Only || isRepeater, 'disp_net_wan_as_lan_sub', `Locked ON in ${roleTitle} Mode · Port bridged to LAN`, true);
      setApDisabledElement('rowNetUsbWanLink', isL2Only || isRepeater);
      setApDisabledElement('rowNetClientHistory', isL2Only || isRepeater, 'disp_client_history_days', `Disabled in ${roleTitle} Mode`);
      setApDisabledElement('rowNetStaticLeases', isL2Only || isRepeater, 'disp_static_leases_count', `Disabled in ${roleTitle} Mode`);
      setApDisabledElement('rowNetDhcpLedger', isL2Only || isRepeater, 'disp_net_dhcp_history_sub', `Disabled in ${roleTitle} Mode`);
      setApDisabledElement('rowNetDhcpRetention', isL2Only || isRepeater, 'disp_dhcp_retention_days', `Disabled in ${roleTitle} Mode`);
      setApDisabledElement('rowNetDns', (isL2Only || isRepeater) && d.ap_ip_mode !== 'static', 'disp_custom_dns', 'Provided automatically by upstream router DHCP');
      setApDisabledElement('rowNetStrictDns', (isL2Only || isRepeater) && d.ap_ip_mode !== 'static');
      setApDisabledElement('rowIpv6Master', isL2Only || isRepeater, 'disp_ipv6_master_sub', `Disabled in ${roleTitle} Mode`, false);
      setApDisabledElement('rowIpv6Addrs', isL2Only || isRepeater);
      setApDisabledElement('rowIpv6WanMode', isL2Only || isRepeater, 'disp_ipv6_wan_mode', `Disabled in ${roleTitle} Mode`);
      setApDisabledElement('rowIpv6Ra', isL2Only || isRepeater);
      setApDisabledElement('rowIpv6Dhcp6', isL2Only || isRepeater);
      setApDisabledElement('rowIpv6Ula', isL2Only || isRepeater);
      setApDisabledElement('rowIpv6Privacy', isL2Only || isRepeater);
      setApDisabledElement('rowNetMssClamp', isL2Only || isRepeater);
      setApDisabledElement('rowNetDnsRebind', isL2Only || isRepeater);
      const fwNotice = document.getElementById('fwUpstreamNotice');
      const fwWrap = document.getElementById('fwControlsWrap');
      if (fwNotice) fwNotice.style.display = (isL2Only || isRepeater) ? 'flex' : 'none';
      if (fwWrap) {
        fwWrap.classList.toggle('setting-ap-disabled', isL2Only || isRepeater);
        fwWrap.querySelectorAll('input, select, button').forEach(el => {
          el.disabled = isL2Only || isRepeater;
        });
      }

      const isSyncedMeshNode = !!(r === 'mesh_node' && d.paired_controller?.id && d.auto_sync_wifi !== false);
      const wifiNotice = document.getElementById('wifiApAutoSyncNotice');
      const wifiNoticeText = document.getElementById('wifiApAutoSyncNoticeText');
      const wifiWrap = document.getElementById('wifiControlsWrap');
      if (wifiNotice) wifiNotice.style.display = isSyncedMeshNode ? 'flex' : 'none';
      if (wifiNoticeText && isSyncedMeshNode) {
        const pc = d.paired_controller || {};
        wifiNoticeText.textContent = `SSID & Roaming synced with Main Router (${pc.name || 'MAXNET'} · ${pc.ip || '10.0.0.1'}). Edit Wi-Fi from Main Router Mesh Network.`;
      }
      if (wifiWrap) {
        wifiWrap.classList.toggle('setting-ap-disabled', isSyncedMeshNode);
        wifiWrap.querySelectorAll('input, select, button').forEach(el => {
          el.disabled = isSyncedMeshNode;
        });
      }
    }

export function applyApModeRestrictions(isAp, opData) {
      applyRoleRestrictions(typeof isAp === 'string' ? isAp : (isAp ? 'ap' : 'router'), opData);
    }

export function buildRoleNavRow(label, sub, valueBadge, onclickExpr) {
      return `
        <div class="setting-row-item setting-clickable-row" onclick="${onclickExpr}">
          <div class="setting-label-col">
            <span class="setting-label-bold">${escapeHtml(label)}</span>
            <span class="setting-label-sub">${escapeHtml(sub)}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            ${valueBadge ? `<span class="mn-pill mn-pill-neutral">${escapeHtml(valueBadge)}</span>` : ''}
            <div class="setting-arrow-col"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>
          </div>
        </div>
      `;
    }

export function _syncRoleRadioVisuals(selectedRole, activeRole) {
      const btnMap = {
        router: 'opModeBtnRouter',
        mesh_node: 'opModeBtnMeshNode',
        ap: 'opModeBtnAp',
        repeater: 'opModeBtnRepeater',
        bridge: 'opModeBtnBridge',
        wisp: 'opModeBtnWisp'
      };
      Object.keys(btnMap).forEach((id) => {
        const el = document.getElementById(btnMap[id]);
        if (!el) return;
        const isSel = (selectedRole === id);
        el.classList.toggle('active', isSel);
        el.setAttribute('aria-checked', isSel ? 'true' : 'false');
        const badge = el.querySelector('.opmode-active-badge');
        if (badge) badge.style.display = (activeRole === id) ? 'inline-flex' : 'none';
      });
      const footer = document.getElementById('opModeRoleFooter');
      const btn = document.getElementById('btnConfirmRouterRole');
      const changed = !!(selectedRole && activeRole && selectedRole !== activeRole);
      if (footer) footer.classList.toggle('is-visible', changed);
      if (btn && changed) btn.textContent = `Switch to ${getRoleDisplayLabel(selectedRole)}`;
    }

export function stageRouterRole(targetRole) {
      const curRole = S._opModeState?.mode || 'router';
      S._stagedRouterRole = targetRole || 'router';
      _syncRoleRadioVisuals(S._stagedRouterRole, curRole);
    }

export async function confirmStagedRouterRole() {
      const curRole = S._opModeState?.mode || 'router';
      if (!S._stagedRouterRole || S._stagedRouterRole === curRole) return;
      await selectRouterRole(S._stagedRouterRole);
    }

export function toggleRepeaterScannerPanel(open) {
      const el = document.getElementById('repeaterScanControls');
      if (!el) return;
      const shouldOpen = (open === undefined) ? (el.style.display === 'none') : !!open;
      el.style.display = shouldOpen ? 'block' : 'none';
      if (shouldOpen) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        if (typeof scanRepeaterWifi === 'function') scanRepeaterWifi();
      }
    }

export function buildRoleStaticIpRows(d) {
      const ipMode = d.ap_ip_mode === 'static' ? 'static' : 'dhcp';
      const gwDef = d.gateway || d.paired_controller?.ip || '10.0.0.1';
      S._opModeLanDraft = {
        origMode: ipMode,
        origIp: (d.lan_ip || '').trim(),
        origMask: (d.netmask || '255.255.255.0').trim(),
        origGw: String(gwDef).trim(),
        origDns: (d.dns || '').trim(),
        mode: ipMode,
        ip: (d.lan_ip || '').trim(),
        mask: (d.netmask || '255.255.255.0').trim(),
        gw: String(gwDef).trim(),
        dns: (d.dns || '').trim()
      };
      return `
        <div class="setting-section-header">LAN &amp; Management IP</div>
        <div class="mn-surface-group">
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">IP Assignment</span>
              <span class="setting-label-sub" id="opModeLanModeDesc">${ipMode === 'static' ? 'Fixed management IP on upstream subnet' : 'IP obtained automatically from upstream router'}</span>
            </div>
            <div class="mn-segmented" role="tablist" aria-label="LAN IP Assignment Mode">
              <button type="button" class="mn-seg-btn ${ipMode === 'dhcp' ? 'active' : ''}" id="opModeSegDhcp" role="tab" aria-selected="${ipMode === 'dhcp' ? 'true' : 'false'}" onclick="setOpModeLanDraftMode('dhcp')">DHCP</button>
              <button type="button" class="mn-seg-btn ${ipMode === 'static' ? 'active' : ''}" id="opModeSegStatic" role="tab" aria-selected="${ipMode === 'static' ? 'true' : 'false'}" onclick="setOpModeLanDraftMode('static')">Static</button>
            </div>
          </div>

          <div class="mn-inline-form" id="opModeStaticForm" style="display:${ipMode === 'static' ? 'block' : 'none'};">
            <div class="mn-field">
              <div class="mn-field-head"><label class="mn-field-label" for="opLanIp">Static IP Address</label></div>
              <input class="mn-input" id="opLanIp" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${escapeHtml(S._opModeLanDraft.ip)}" oninput="onOpModeLanInput('ip', this.value)">
              <div class="mn-field-err" id="errOpLanIp">Enter a valid host IPv4 address (e.g. 10.0.0.228).</div>
            </div>
            <div class="mn-field">
              <div class="mn-field-head"><label class="mn-field-label" for="opLanMask">Subnet Mask</label></div>
              <input class="mn-input" id="opLanMask" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${escapeHtml(S._opModeLanDraft.mask)}" oninput="onOpModeLanInput('mask', this.value)">
              <div class="mn-field-err" id="errOpLanMask">Enter a valid contiguous subnet mask (e.g. 255.255.255.0).</div>
            </div>
            <div class="mn-field">
              <div class="mn-field-head"><label class="mn-field-label" for="opLanGw">Gateway IP</label></div>
              <input class="mn-input" id="opLanGw" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${escapeHtml(S._opModeLanDraft.gw)}" oninput="onOpModeLanInput('gw', this.value)">
              <div class="mn-field-err" id="errOpLanGw">Gateway must be a valid IPv4 on the same subnet.</div>
            </div>
            <div class="mn-field">
              <div class="mn-field-head">
                <label class="mn-field-label" for="opLanDns">DNS Servers</label>
                <span class="mn-field-hint" id="opLanDnsHint">Blank uses Gateway (${escapeHtml(S._opModeLanDraft.gw || 'Gateway')})</span>
              </div>
              <input class="mn-input" id="opLanDns" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(S._opModeLanDraft.dns)}" placeholder="Auto (${escapeHtml(S._opModeLanDraft.gw || 'Gateway')})" oninput="onOpModeLanInput('dns', this.value)">
              <div class="mn-field-err" id="errOpLanDns">Enter valid IPv4/IPv6 DNS server(s) or leave blank for auto.</div>
            </div>
          </div>

          <div class="mn-dhcp-grid" id="opModeDhcpSummary" style="display:${ipMode === 'dhcp' ? 'grid' : 'none'};">
            <div><div class="mn-kv-label">Leased IP</div><div class="mn-kv-val">${escapeHtml(S._opModeLanDraft.ip || '--')}</div></div>
            <div><div class="mn-kv-label">Subnet Mask</div><div class="mn-kv-val">${escapeHtml(S._opModeLanDraft.mask || '255.255.255.0')}</div></div>
            <div><div class="mn-kv-label">Gateway</div><div class="mn-kv-val">${escapeHtml(S._opModeLanDraft.gw || '--')}</div></div>
            <div><div class="mn-kv-label">Resolved DNS</div><div class="mn-kv-val">${escapeHtml(S._opModeLanDraft.dns || S._opModeLanDraft.gw || '--')}</div></div>
          </div>
        </div>
      `;
    }

export function validateOpModeLanDraft() {
      if (!S._opModeLanDraft) return false;
      const d = S._opModeLanDraft;
      let valid = true;

      if (d.mode === 'static') {
        const ip = d.ip.trim();
        const mask = d.mask.trim();
        const gw = d.gw.trim();
        const dns = d.dns.trim();

        const ipOk = isValidUsableIpv4(ip);
        const maskOk = isValidHostNetmask(mask);
        let gwOk = !gw || isValidUsableIpv4(gw);
        let relErr = '';
        if (ipOk && maskOk) {
          relErr = validateIPv4NetworkRelation(ip, mask, gw) || '';
          if (relErr && gw) gwOk = false;
        }
        const ipHostOk = ipOk && (!relErr || !!gw);
        const dnsRes = dns ? parseAndValidateDnsList(dns, { required: false, allowIpv6: true }) : { valid: true };
        const dnsOk = !!dnsRes.valid;

        const ipEl = document.getElementById('opLanIp');
        const maskEl = document.getElementById('opLanMask');
        const gwEl = document.getElementById('opLanGw');
        const dnsEl = document.getElementById('opLanDns');
        const errIp = document.getElementById('errOpLanIp');
        const errMask = document.getElementById('errOpLanMask');
        const errGw = document.getElementById('errOpLanGw');
        const errDns = document.getElementById('errOpLanDns');

        if (ipEl) ipEl.classList.toggle('is-invalid', !ipHostOk);
        if (errIp) errIp.classList.toggle('is-visible', !ipHostOk);
        if (maskEl) maskEl.classList.toggle('is-invalid', !maskOk);
        if (errMask) errMask.classList.toggle('is-visible', !maskOk);
        if (gwEl) gwEl.classList.toggle('is-invalid', !gwOk);
        if (errGw) {
          errGw.textContent = relErr || 'Enter a valid gateway IPv4 address on the same subnet.';
          errGw.classList.toggle('is-visible', !gwOk);
        }
        if (dnsEl) dnsEl.classList.toggle('is-invalid', !dnsOk);
        if (errDns) errDns.classList.toggle('is-visible', !dnsOk);

        valid = ipHostOk && maskOk && gwOk && dnsOk && !relErr;
      }

      const dirty = (
        d.mode !== d.origMode ||
        d.ip.trim() !== d.origIp ||
        d.mask.trim() !== d.origMask ||
        d.gw.trim() !== d.origGw ||
        d.dns.trim() !== d.origDns
      );

      const bar = document.getElementById('opModeLanSaveBar');
      const saveBtn = document.getElementById('btnSaveOpModeLan');
      if (bar) bar.classList.toggle('is-visible', dirty && window._currentSettingPage === 'acc-operation-mode');
      if (saveBtn) saveBtn.disabled = !valid;
      return valid;
    }

export function setOpModeLanDraftMode(mode) {
      if (!S._opModeLanDraft) return;
      S._opModeLanDraft.mode = mode === 'static' ? 'static' : 'dhcp';
      const isStatic = S._opModeLanDraft.mode === 'static';
      const segS = document.getElementById('opModeSegStatic');
      const segD = document.getElementById('opModeSegDhcp');
      if (segS) { segS.classList.toggle('active', isStatic); segS.setAttribute('aria-selected', isStatic ? 'true' : 'false'); }
      if (segD) { segD.classList.toggle('active', !isStatic); segD.setAttribute('aria-selected', !isStatic ? 'true' : 'false'); }
      const sf = document.getElementById('opModeStaticForm');
      const ds = document.getElementById('opModeDhcpSummary');
      const desc = document.getElementById('opModeLanModeDesc');
      if (sf) sf.style.display = isStatic ? 'block' : 'none';
      if (ds) ds.style.display = isStatic ? 'none' : 'grid';
      if (desc) desc.textContent = isStatic ? 'Fixed management IP on upstream subnet' : 'IP obtained automatically from upstream router';
      validateOpModeLanDraft();
    }

export function onOpModeLanInput(field, val) {
      if (!S._opModeLanDraft) return;
      S._opModeLanDraft[field] = val;
      if (field === 'gw') {
        const hint = document.getElementById('opLanDnsHint');
        const dnsInp = document.getElementById('opLanDns');
        const gwLabel = isValidUsableIpv4(val.trim()) ? val.trim() : 'Gateway';
        if (hint) hint.textContent = `Blank uses Gateway (${gwLabel})`;
        if (dnsInp) dnsInp.placeholder = `Auto (${gwLabel})`;
      }
      validateOpModeLanDraft();
    }

export function discardOpModeLanDraft() {
      if (S._opModeState) renderRoleConfigPanel(S._opModeState);
      document.getElementById('opModeLanSaveBar')?.classList.remove('is-visible');
    }

export async function saveOpModeLanDraft() {
      if (!S._opModeLanDraft || !validateOpModeLanDraft()) return;
      const btn = document.getElementById('btnSaveOpModeLan');
      const disc = document.getElementById('btnDiscardOpModeLan');
      if (btn) { btn.disabled = true; btn.textContent = 'Applying...'; }
      if (disc) disc.disabled = true;
      try {
        const ok = await applyLocalApIpSettings(S._opModeLanDraft.mode, {
          lan_ip: S._opModeLanDraft.ip.trim(),
          netmask: S._opModeLanDraft.mask.trim(),
          gateway: S._opModeLanDraft.gw.trim(),
          dns: S._opModeLanDraft.dns.trim()
        });
        if (ok) document.getElementById('opModeLanSaveBar')?.classList.remove('is-visible');
      } finally {
        if (disc) disc.disabled = false;
        if (btn) { btn.disabled = false; btn.textContent = 'Save & Apply'; }
      }
    }

export function _syncOpModeHubBadges(activeRole) {
      document.querySelectorAll('.opmode-hub-active-pill').forEach(el => {
        el.style.display = el.getAttribute('data-active-pill') === activeRole ? 'inline-flex' : 'none';
      });
    }

export function openOperationModeDetail(role, pushHistory = true) {
      if (!S.OP_MODE_META[role]) return;
      window._opModeDetailRole = role;
      window._opModeDetailTab = 'overview';

      const hub = document.getElementById('opModeHubListView');
      const det = document.getElementById('opModeRoleDetailView');
      if (hub) hub.style.display = 'none';
      if (det) det.style.display = 'block';

      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = S.OP_MODE_META[role].title;

      if (pushHistory) {
        try {
          const targetHash = '#setting=acc-operation-mode&role=' + encodeURIComponent(role);
          if (window.location.hash !== targetHash) {
            history.pushState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-operation-mode', role }, '', targetHash);
          }
        } catch (e) {}
      }

      _renderOpModeDetailChrome(role, S._opModeState || { mode: 'router' });
      updateSettingsPageActions('acc-operation-mode');
      switchOpModeDetailTab('overview');
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function closeOperationModeDetail(triggerHistoryBack = false) {
      if (triggerHistoryBack && (window.location.hash || '').includes('&role=')) {
        try {
          history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-operation-mode' }, '', '#setting=acc-operation-mode');
        } catch (e) {}
      }
      window._opModeDetailRole = null;
      const hub = document.getElementById('opModeHubListView');
      const det = document.getElementById('opModeRoleDetailView');
      if (hub) hub.style.display = 'block';
      if (det) det.style.display = 'none';
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = 'Operation Mode';
      closeOpModeMoreMenu();
      updateSettingsPageActions('acc-operation-mode');
      _syncOpModeHubBadges(S._opModeState?.mode || 'router');
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function _renderOpModeDetailChrome(role, data) {
      const meta = S.OP_MODE_META[role] || S.OP_MODE_META.router;
      const activeRole = data?.mode || 'router';
      const isActive = role === activeRole;

      const iconEl = document.getElementById('opModeDetailIcon');
      const titleEl = document.getElementById('opModeDetailSwitchTitle');
      const subEl = document.getElementById('opModeDetailSwitchSub');
      const togEl = document.getElementById('opModeDetailToggle');
      if (iconEl) { iconEl.innerHTML = meta.icon; iconEl.style.color = meta.color; }
      if (titleEl) titleEl.textContent = `Use ${meta.title}`;
      const mismatch = !!data?.mode_mismatch;
      const upSsid = data?.repeater_ssid || data?.wwan?.ssid || 'Wi-Fi uplink';
      if (subEl) {
        if (isActive && mismatch && role === 'router') {
          subEl.textContent = `Desync: "${upSsid}" Wi-Fi uplink is active`;
        } else if (!isActive && mismatch && (role === 'repeater' || role === 'wisp')) {
          subEl.textContent = `"${upSsid}" is connected — toggle ON to sync mode`;
        } else {
          subEl.textContent = isActive ? 'Active on this router right now' : `Tap switch to replace ${getRoleDisplayLabel(activeRole)}`;
        }
      }
      if (togEl) togEl.checked = isActive;

      // Dynamic second tab label: Manage Hotspot for Repeater/WISP, Settings for others
      const tab2 = document.getElementById('opModeSecondTabBtn');
      if (tab2) tab2.textContent = (role === 'repeater' || role === 'wisp') ? 'Manage Hotspot' : 'Settings';

      // Overview uplink card ONLY shown for repeater/wisp when viewing repeater/wisp
      const ovUplink = document.getElementById('opModeOverviewUplinkWrap');
      if (ovUplink) ovUplink.style.display = (role === 'repeater' || role === 'wisp') ? 'block' : 'none';

      // Edit uplink panel (backup hotspots) shown ONLY when editing repeater/wisp
      const edUplink = document.getElementById('opModeWifiUplinkPanel');
      if (edUplink) edUplink.style.display = (role === 'repeater' || role === 'wisp') ? 'block' : 'none';

      _renderRoleOverviewHtml(role, data);
      renderRoleConfigPanel(data, role);
    }

export function switchOpModeDetailTab(tab) {
      const t = tab === 'edit' ? 'edit' : 'overview';
      window._opModeDetailTab = t;
      document.querySelectorAll('#opModeDetailTabs [data-opmode-tab]').forEach(btn => {
        const active = btn.getAttribute('data-opmode-tab') === t;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      const ov = document.getElementById('opModeOverviewTab');
      const ed = document.getElementById('opModeEditTab');
      if (ov) ov.style.display = t === 'overview' ? 'flex' : 'none';
      if (ed) ed.style.display = t === 'edit' ? 'flex' : 'none';

      const role = window._opModeDetailRole;
      if (t === 'edit' && (role === 'repeater' || role === 'wisp')) {
        if (typeof loadWifiHotspots === 'function') loadWifiHotspots();
      }
      if ((role === 'repeater' || role === 'wisp') && typeof fetchRepeaterStatus === 'function') {
        fetchRepeaterStatus();
      }
    }

export function showOpModeSwitchPopup(targetRole, activeRole) {
      const meta = S.OP_MODE_META[targetRole];
      if (!meta) return Promise.resolve(false);
      return new Promise((resolve) => {
        let modal = document.getElementById('opModeSwitchModal');
        if (modal) modal.remove();
        modal = document.createElement('div');
        modal.id = 'opModeSwitchModal';
        modal.className = 'logout-modal-backdrop';
        const warnHtml = meta.warnings.map(w => `<li style="margin-bottom:5px;">${escapeHtml(w)}</li>`).join('');
        modal.innerHTML = `
          <div class="logout-modal-card" style="max-width:410px; width:92vw; text-align:left; align-items:stretch; padding:20px; background:var(--card-bg, #11131a); border:1px solid var(--border-main, rgba(255,255,255,0.12)); box-shadow:0 24px 60px rgba(0,0,0,0.55); border-radius:18px;">
            <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
              <div class="snc-icon-box" style="color:${meta.color}; width:36px; height:36px; min-width:36px;">${meta.icon}</div>
              <div>
                <div class="logout-modal-title" style="margin:0; font-size:16px; color:var(--text-main);">Switch to ${escapeHtml(meta.title)}?</div>
                <div style="font-size:11.5px; color:var(--text-dim);">Replaces active ${escapeHtml(getRoleDisplayLabel(activeRole))} mode</div>
              </div>
            </div>
            <div style="font-size:12px; color:var(--text-muted); margin-bottom:10px; line-height:1.45;">${escapeHtml(meta.summary)}</div>
            <div style="padding:10px 12px; border-radius:12px; background:rgba(245,158,11,0.10); border:1px solid rgba(245,158,11,0.28); margin-bottom:10px;">
              <div style="font-size:11px; font-weight:700; color:#f59e0b; text-transform:uppercase; letter-spacing:0.5px; margin-bottom:5px;">Before You Switch</div>
              <ul style="margin:0; padding-left:16px; font-size:11.5px; color:var(--text-main); line-height:1.45;">${warnHtml}</ul>
            </div>
            <div style="padding:9px 12px; border-radius:12px; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.22); margin-bottom:14px; font-size:11.5px; color:var(--text-muted); line-height:1.45;">
              <strong style="color:#38bdf8;">Quick Guide:</strong> ${escapeHtml(meta.guide)}
            </div>
            <div class="logout-modal-actions" style="width:100%;">
              <button type="button" class="logout-modal-btn cancel" id="opModeSwCancel">Cancel</button>
              <button type="button" class="logout-modal-btn" id="opModeSwConfirm" style="background:${meta.color}; color:#04111a; font-weight:700;">Switch Mode</button>
            </div>
          </div>`;
        document.body.appendChild(modal);
        modal.style.display = 'flex';
        openModalOverlay(modal);

        let settled = false;
        const onKeyDown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            done(false);
          }
        };
        const done = (val) => {
          if (settled) return;
          settled = true;
          document.removeEventListener('keydown', onKeyDown, true);
          modal._cancel = null;
          closeModalOverlay(modal, () => {
            if (modal.parentNode) modal.remove();
          });
          resolve(val);
        };
        modal._cancel = () => done(false);
        document.addEventListener('keydown', onKeyDown, true);
        const cancelBtn = modal.querySelector('#opModeSwCancel');
        const confirmBtn = modal.querySelector('#opModeSwConfirm');
        if (cancelBtn) cancelBtn.onclick = () => done(false);
        if (confirmBtn) confirmBtn.onclick = () => done(true);
        modal.addEventListener('click', (e) => { if (e.target === modal) done(false); });
      });
    }

export async function onOpModeDetailToggleChange(wantOn) {
      const role = window._opModeDetailRole;
      const curRole = S._opModeState?.mode || 'router';
      const togEl = document.getElementById('opModeDetailToggle');
      if (!role) return;
      if (!wantOn) {
        if (role === curRole) {
          if (togEl) togEl.checked = true;
          if (role === 'router') {
            showToast('Main Router is the default active mode. Open another mode to switch.', 'info', 2600);
            return;
          }
          const okBack = await customConfirm(
            `Turn off ${getRoleDisplayLabel(role)} mode and switch back to Main Router?`,
            'Switch to Main Router?',
            'Switch to Main Router',
            false,
            { cancelText: `Keep ${getRoleDisplayLabel(role)}`, tone: 'warning' }
          );
          if (!okBack) {
            if (togEl) togEl.checked = true;
            return;
          }
          await selectRouterRole('router', true);
          return;
        }
        if (togEl) togEl.checked = false;
        return;
      }
      if (role === curRole) return;
      if (togEl) togEl.checked = false;
      const ok = await showOpModeSwitchPopup(role, curRole);
      if (!ok) return;
      await selectRouterRole(role, true);
    }

export function _renderRoleOverviewHtml(role, data) {
      const box = document.getElementById('opModeOverviewDynamic');
      if (!box) return;
      const meta = S.OP_MODE_META[role] || S.OP_MODE_META.router;
      const activeRole = data?.mode || 'router';
      const isActive = role === activeRole;
      const pc = data?.paired_controller || {};
      const br = data?.bridge || {};
      const radios = Array.isArray(data?.local_radios) ? data.local_radios : [];

      const infoRow = (label, val, pill = '') => `
        <div class="setting-row-item">
          <div class="setting-label-col">
            <span class="setting-label-bold">${escapeHtml(label)}</span>
            <span class="setting-label-sub">${escapeHtml(val)}</span>
          </div>
          ${pill ? `<span class="mn-pill mn-pill-mono mn-pill-neutral">${escapeHtml(pill)}</span>` : ''}
        </div>`;

      let html = '';
      if (data?.mode_mismatch && (role === 'router' || role === 'repeater' || role === 'wisp')) {
        const upSsid = data?.repeater_ssid || data?.wwan?.ssid || 'Wi-Fi';
        const upIp = data?.wwan?.ip || '--';
        html += `<div style="padding:12px 14px; border-radius:14px; background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.34); margin-bottom:12px; display:flex; flex-direction:column; gap:8px;">
          <div style="font-size:12px; font-weight:700; color:#f59e0b;">Mode Desync Detected</div>
          <div style="font-size:11.5px; color:var(--text-main); line-height:1.45;">Configured mode is <strong>${escapeHtml(getRoleDisplayLabel(activeRole))}</strong>, but Wi-Fi uplink <strong>${escapeHtml(upSsid)}</strong> (${escapeHtml(upIp)}) is currently active.</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="mh-btn btn-outline btn-sm" onclick="selectRouterRole('repeater')" style="font-size:11px; border-color:rgba(245,158,11,0.5); color:#fbbf24;">Sync to Repeater</button>
            <button type="button" class="mh-btn btn-outline btn-sm" onclick="selectRouterRole('wisp')" style="font-size:11px;">Sync to WISP</button>
          </div>
        </div>`;
      }

      if (role === 'repeater' || role === 'wisp') {
        // Ultra-clean zero-duplication Overview: Uplink card is already above!
        // Show ONLY Broadcast Wi-Fi + 1 concise tip line (plus NAT/DHCP for WISP).
        if (radios.length > 0) {
          html += `<div class="setting-section-header">Broadcasting Wi-Fi</div><div class="mn-surface-group">`;
          radios.forEach(r => {
            const sec = (!r.encryption || r.encryption === 'none') ? 'Open' : String(r.encryption).toUpperCase();
            const ch = r.channel && r.channel !== 'auto' ? `Ch ${r.channel}${r.width ? ' · ' + r.width : ''}` : (r.width || 'Auto');
            const cli = `${r.clients || 0} device${(r.clients || 0) === 1 ? '' : 's'}`;
            html += infoRow(`${r.ssid || 'MAXNET'} (${r.band || 'Wi-Fi'})`, `${ch} · ${sec} · ${cli}`, r.enabled ? 'ON' : 'OFF');
          });
          html += `</div>`;
        }
        if (role === 'wisp') {
          html += `<div class="setting-section-header">Network Isolation</div><div class="mn-surface-group">`;
          html += infoRow('NAT & Firewall', data?.nat_enabled !== false ? 'Active on Wi-Fi WAN' : 'Off');
          html += infoRow('Local DHCP', data?.dhcp_server !== false ? `Serving ${data?.lan_ip || '10.0.0.1'}` : 'Off');
          html += `</div>`;
        }
        html += `<div style="font-size:11.5px; color:var(--text-dim); padding:10px 6px 0; line-height:1.45;">
          ${role === 'repeater' ? 'Backup hotspots auto-switch if this Wi-Fi disconnects. Manage them in <strong>Manage Hotspot</strong>.' : 'Upstream Wi-Fi stays isolated behind your private firewall. Manage backups in <strong>Manage Hotspot</strong>.'}
        </div>`;
        box.innerHTML = html;
        return;
      }

      // Clean concise Overview for Router / Mesh Node / AP / Bridge
      html += `<div class="setting-section-header">Status</div><div class="mn-surface-group">`;
      html += infoRow(meta.title, isActive ? 'Active on this router' : `Inactive (Current: ${getRoleDisplayLabel(activeRole)})`, isActive ? 'ACTIVE' : 'OFF');
      html += infoRow('IP & Device', `${data?.hostname || 'MAXNET'} · ${data?.model || 'Router'}`, data?.lan_ip || '--');

      if (role === 'mesh_node') {
        html += infoRow('Main Router', pc.id ? `${pc.name || 'Main Router'} (${pc.ip || '--'})` : 'Not paired yet', pc.id ? 'Paired' : 'Waiting');
        html += infoRow('Backhaul', formatBackhaulLabel(data?.backhaul));
        html += infoRow('Sync & Roaming', `${data?.auto_sync_wifi !== false ? 'SSID Sync On' : 'Sync Off'} · ${data?.roaming_enabled !== false ? 'Roaming On' : 'Off'}`);
      } else if (role === 'ap') {
        html += infoRow('Ethernet Backhaul', formatBackhaulLabel(data?.backhaul));
        html += infoRow('DHCP Role', 'Client Mode (Local DHCP Off)');
      } else if (role === 'bridge') {
        html += infoRow('Ports', br.ports || 'wan lan1 lan2 lan3 lan4');
        html += infoRow('VLAN (802.1Q)', br.vlan_enabled ? `VID ${br.vlan_id || '1'}` : 'Off (Flat L2 Switch)');
        html += infoRow('STP', br.stp ? 'Enabled' : 'Disabled');
      } else {
        html += infoRow('Services', 'WAN, LAN, DHCP, NAT, Firewall, DNS & QoS');
      }
      html += `</div>`;

      if (role === 'ap' && radios.length > 0) {
        html += `<div class="setting-section-header">Broadcasting Wi-Fi</div><div class="mn-surface-group">`;
        radios.forEach(r => {
          const sec = (!r.encryption || r.encryption === 'none') ? 'Open' : String(r.encryption).toUpperCase();
          const ch = r.channel && r.channel !== 'auto' ? `Ch ${r.channel}${r.width ? ' · ' + r.width : ''}` : (r.width || 'Auto');
          html += infoRow(`${r.ssid || 'MAXNET'} (${r.band || 'Wi-Fi'})`, `${ch} · ${sec} · ${r.clients || 0} device${(r.clients || 0) === 1 ? '' : 's'}`, r.enabled ? 'ON' : 'OFF');
        });
        html += `</div>`;
      }

      html += `<div style="font-size:11.5px; color:var(--text-dim); padding:10px 6px 0; line-height:1.45;">${escapeHtml(meta.guide)}</div>`;
      box.innerHTML = html;
    }

export function renderRoleConfigPanel(data, targetRole = null) {
      const panel = document.getElementById('opModeRolePanel');
      if (!panel || !data) return;
      document.getElementById('opModeLanSaveBar')?.classList.remove('is-visible');
      const role = targetRole || window._opModeDetailRole || data.mode || 'router';
      const pc = data.paired_controller || {};
      const br = data.bridge || {};

      let rows = '';
      if (role === 'router') {
        rows += `<div class="setting-section-header">Main Router Controls</div><div class="mn-surface-group">`;
        rows += buildRoleNavRow('LAN & WAN Settings', 'Edit WAN, LAN IP, DHCP, IPv6, DNS & DoT/DoH', '', "openSettingPage('acc-network')");
        rows += buildRoleNavRow('Wi-Fi Settings', 'Configure 2.4 GHz & 5 GHz SSID and passwords', '', "openSettingPage('acc-wifi')");
        rows += buildRoleNavRow('Security & Firewall', 'Configure NAT, firewall rules & protection', '', "openSettingPage('acc-security')");
        rows += `</div>`;
      } else if (role === 'mesh_node') {
        rows += `<div class="setting-section-header">Mesh Node Settings</div><div class="mn-surface-group">`;
        rows += buildRoleNavRow('Pairing', 'Re-request join pairing with Main Router', pc.id ? 'Paired' : 'Join Now', 'triggerMeshJoinNow()');
        rows += `
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">SSID Sync</span>
              <span class="setting-label-sub">Auto-sync Wi-Fi name &amp; password from Main Router</span>
            </div>
            <div class="toggle-wrap-cell">
              <label class="toggle-switch"><input type="checkbox" id="roleAutoSyncChk" ${data.auto_sync_wifi !== false ? 'checked' : ''} onchange="toggleMainAutoSyncWifi(this.checked)"><span class="toggle-slider"></span></label>
            </div>
          </div>
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">Roaming</span>
              <span class="setting-label-sub">802.11r/k/v Fast Roaming (Mobility Domain ${escapeHtml(data.mobility_domain || 'auto')})</span>
            </div>
            <div class="toggle-wrap-cell">
              <label class="toggle-switch"><input type="checkbox" id="roleRoamingChk" ${data.roaming_enabled !== false ? 'checked' : ''} onchange="toggleRoleRoaming(this.checked)"><span class="toggle-slider"></span></label>
            </div>
          </div>`;
        rows += `</div>`;
        rows += buildRoleStaticIpRows(data);
      } else if (role === 'ap') {
        rows += `<div class="setting-section-header">Access Point Settings</div><div class="mn-surface-group">`;
        rows += buildRoleNavRow('Wi-Fi Radios', 'Edit standalone SSID & password', '', "openSettingPage('acc-wifi')");
        rows += `</div>`;
        rows += buildRoleStaticIpRows(data);
      } else if (role === 'repeater') {
        rows = '';
      } else if (role === 'bridge') {
        rows += `<div class="setting-section-header">Bridge &amp; VLAN Settings</div><div class="mn-surface-group">`;
        rows += `
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">Spanning Tree (STP)</span>
              <span class="setting-label-sub">Prevent L2 switching loops</span>
            </div>
            <div class="toggle-wrap-cell">
              <label class="toggle-switch"><input type="checkbox" ${br.stp ? 'checked' : ''} onchange="toggleBridgeStp(this.checked)"><span class="toggle-slider"></span></label>
            </div>
          </div>`;
        rows += buildRoleNavRow('Bridge Ports', `Active ports: ${br.ports || 'wan lan1 lan2 lan3 lan4'}`, '', "openSettingModal('bridge_ports')");
        rows += `
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">VLAN Filtering (802.1Q)</span>
              <span class="setting-label-sub">Enable switch VLAN tagging</span>
            </div>
            <div class="toggle-wrap-cell">
              <label class="toggle-switch"><input type="checkbox" ${br.vlan_enabled ? 'checked' : ''} onchange="toggleBridgeVlanFiltering(this.checked)"><span class="toggle-slider"></span></label>
            </div>
          </div>`;
        if (br.vlan_enabled) {
          rows += buildRoleNavRow('VLAN ID', `Primary VID ${br.vlan_id || '1'}`, `${br.vlan_id || '1'}`, "openSettingModal('bridge_vlan_id')");
          rows += buildRoleNavRow('Port Tagging', 'Configure tagged and untagged ports', '', "openSettingModal('bridge_vlan_tags')");
        }
        rows += `</div>`;
        rows += buildRoleStaticIpRows(data);
      } else if (role === 'wisp') {
        rows += `<div class="setting-section-header">WISP Router Controls</div><div class="mn-surface-group">`;
        rows += buildRoleNavRow('NAT & Firewall', 'Configure firewall & WAN security', '', "openSettingPage('acc-security')");
        rows += buildRoleNavRow('Local DHCP & Clients', 'Manage DHCP leases & connected devices', '', "openSettingPage('acc-lan-clients')");
        rows += buildRoleNavRow('Local LAN & Wi-Fi', 'Edit private subnet & Wi-Fi radios', '', "openSettingPage('acc-network')");
        rows += `</div>`;
      }

      panel.innerHTML = rows;
    }

export async function refreshOperationModeBadge() {
      try {
        const res = await apiFetch('/cgi-bin/operation_mode?action=get');
        const data = await res.json();
        if (!data || data.status !== 'ok') return;
        S._opModeState = data;
        if (Array.isArray(data.devices)) {
          S._apDevicesCache = data.devices;
        }
        const role = data.mode || 'router';
        const cardDesc = document.getElementById('descCardOpMode');
        const apCardDesc = document.getElementById('descCardAccessPoints');
        const meshNodes = S._apDevicesCache.filter(d =>
          ['mesh_node', 'ap', 'bridge', 'repeater'].includes(d.mode) || d.paired_to_self
        );
        const onlineNodes = meshNodes.filter(d => d.online);

        if (cardDesc) {
          const pc = data.paired_controller || {};
          if (role === 'mesh_node') {
            cardDesc.textContent = pc.ip
              ? `Active: Mesh Node · ${pc.ip}`
              : `Active: Mesh Node · ${data.lan_ip || '--'}`;
          } else if (role === 'ap') {
            cardDesc.textContent = `Active: Access Point · ${data.lan_ip || '--'}`;
          } else if (role === 'repeater') {
            cardDesc.textContent = `Active: Wi-Fi Repeater · ${data.repeater_ssid || 'Select SSID'}`;
          } else if (role === 'bridge') {
            cardDesc.textContent = `Active: Bridge (${data.bridge?.vlan_enabled ? 'VLAN ' + (data.bridge?.vlan_id || '1') : 'L2 Switch'})`;
          } else if (role === 'wisp') {
            cardDesc.textContent = `Active: WISP Router · ${data.repeater_ssid || 'Wi-Fi WAN'}`;
          } else {
            cardDesc.textContent = data.mode_mismatch
              ? `Main Router · Uplink ${data.repeater_ssid || 'Wi-Fi'} active (Desync)`
              : 'Active: Main Router';
          }
        }
        if (apCardDesc) {
          if (role === 'mesh_node') {
            const pc = data.paired_controller || {};
            apCardDesc.textContent = pc.ip ? `Main Router: ${pc.ip}` : '0 Online';
          } else {
            const pairedCount = meshNodes.filter(d => !!d.paired_to_self).length;
            apCardDesc.textContent = (meshNodes.length > 0 && pairedCount < meshNodes.length)
              ? `${onlineNodes.length} Online · ${pairedCount} Paired`
              : `${onlineNodes.length} Online`;
          }
        }
        applyRoleRestrictions(role, data);
      } catch (e) {}
    }

export function setOpModeRoleSelectorExpanded(expanded) {
      S._opModeRoleExpanded = !!expanded;
      const row = document.getElementById('opModeRoleToggleRow');
      const wrap = document.getElementById('opModeRoleGroupWrap');
      if (row) row.setAttribute('aria-expanded', S._opModeRoleExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._opModeRoleExpanded);
      if (!S._opModeRoleExpanded) {
        const curRole = S._opModeState?.mode || 'router';
        S._stagedRouterRole = curRole;
        _syncRoleRadioVisuals(curRole, curRole);
      }
    }

export function toggleOpModeRoleSelector() {
      setOpModeRoleSelectorExpanded(!S._opModeRoleExpanded);
    }

export function updateOpModeRoleSummary(role, data) {
      const sumEl = document.getElementById('disp_opmode_role_summary');
      if (!sumEl) return;
      const roleHints = {
        router: 'Main Router · WAN, LAN, DHCP, NAT & Firewall',
        mesh_node: `Mesh Node${data?.paired_controller?.ip ? ' · Paired to ' + data.paired_controller.ip : ''}`,
        ap: `Access Point · Bridged LAN (${data?.lan_ip || '--'})`,
        repeater: `Wi-Fi Repeater${data?.repeater_ssid ? ' · ' + data.repeater_ssid : ''}`,
        bridge: `Bridge · L2 Switch${data?.bridge?.vlan_enabled ? ' (VLAN ' + (data.bridge?.vlan_id || '1') + ')' : ''}`,
        wisp: `WISP Router${data?.repeater_ssid ? ' · ' + data.repeater_ssid : ''}`
      };
      sumEl.textContent = `${roleHints[role] || 'Main Router'} · Tap to change`;
    }

export function applyOperationModeUI(data) {
      if (!data) return;
      S._opModeState = data;
      if (Array.isArray(data.devices)) {
        S._apDevicesCache = data.devices;
      }
      const role = data.mode || 'router';
      S._stagedRouterRole = role;
      _syncOpModeHubBadges(role);
      _syncRoleRadioVisuals(role, role);
      updateOpModeRoleSummary(role, data);

      if (window._opModeDetailRole) {
        _renderOpModeDetailChrome(window._opModeDetailRole, data);
      } else {
        const hub = document.getElementById('opModeHubListView');
        const det = document.getElementById('opModeRoleDetailView');
        if (hub) hub.style.display = 'block';
        if (det) det.style.display = 'none';
      }
      if (role !== 'mesh_node') {
        renderOpModeApLists(S._apDevicesCache);
      }
      applyRoleRestrictions(role, data);
    }

export function focusOpModeWifiUplink(autoScan = false) {
      const role = (S._opModeState?.mode === 'wisp') ? 'wisp' : 'repeater';
      openOperationModeDetail(role);
      switchOpModeDetailTab('edit');
      if (typeof fetchRepeaterStatus === 'function') fetchRepeaterStatus();
      if (typeof loadWifiHotspots === 'function') loadWifiHotspots();
      if (autoScan) {
        openHotspotModal(null);
        switchHsModalTab('scan');
      }
    }

export async function selectRouterRole(targetRole, skipConfirm = false) {
      const role = targetRole || 'router';
      const curRole = S._opModeState?.mode || 'router';
      if (curRole === role) {
        setOpModeRoleSelectorExpanded(false);
        showToast(`Router is already in ${getRoleDisplayLabel(role)} Mode`, 'info');
        return;
      }
      if (!skipConfirm) {
        const ok = await showOpModeSwitchPopup(role, curRole);
        if (!ok) return;
      }

      setOpModeRoleSelectorExpanded(false);
      showRouterTransitionModal({
        mode: 'opmode',
        title: `Switching to ${getRoleDisplayLabel(role)}…`,
        desc: `Reconfiguring router from ${getRoleDisplayLabel(curRole)} to ${getRoleDisplayLabel(role)}.`,
        initialStage: 'Applying operation mode…',
        pct: 18,
        estimatedSeconds: 25,
        dismissible: false
      });
      let data = null;
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_mode', mode: role, ap_ip_mode: 'dhcp' })
        });
        data = await res.json().catch(() => ({}));
        if (!res.ok || (data && data.status !== 'ok')) {
          closeRouterTransitionModal();
          showToast((data && data.message) || 'Role switch failed', 'error');
          return;
        }
      } catch (_e) {
        // Router may restart networking immediately while switching mode
      }
      updateRouterTransitionModal({
        stage: 'Probing router addresses…',
        pct: 28
      });
      waitForRouterAndRedirect({
        candidates: [data?.redirect_host, data?.redirect_ip, window.location.hostname, '10.0.0.1', 'maxnet.local'].filter(Boolean),
        hashPath: '#setting=acc-operation-mode',
        minWaitMs: 4000,
        timeoutMs: 90000,
        pollIntervalMs: 2000,
        onRecovered: async () => {
          showToast((data && data.message) || `${getRoleDisplayLabel(role)} mode activated`, 'success', 6000);
          await loadOperationModePage();
          if (role === 'repeater' || role === 'wisp') {
            focusOpModeWifiUplink(true);
          }
        }
      });
    }

export async function toggleRoleRoaming(enabled) {
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_roaming', roaming_enabled: !!enabled })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (S._opModeState) S._opModeState.roaming_enabled = !!enabled;
          showToast(data.message || (enabled ? 'Fast Roaming enabled' : 'Fast Roaming disabled'), 'success');
        } else {
          showToast(data?.message || 'Failed to update roaming', 'error');
        }
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
      }
    }

export async function triggerMeshJoinNow() {
      showToast('Sending Mesh Join Request to Main Router...', 'info');
      try {
        const res = await apiFetch('/cgi-bin/operation_mode?action=join_now', { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('Mesh Join Request sent cleanly', 'success');
          setTimeout(loadOperationModePage, 2000);
        } else {
          showToast(data?.message || 'Main Router did not respond yet', 'info');
        }
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
      }
    }

export async function updateBridgeVlanSetting(patch) {
      const br = (S._opModeState && S._opModeState.bridge) || {};
      const payload = {
        action: 'set_bridge_vlan',
        stp: patch.stp !== undefined ? !!patch.stp : !!br.stp,
        ports: patch.ports !== undefined ? patch.ports : (br.ports || 'wan lan1 lan2 lan3 lan4'),
        vlan_enabled: patch.vlan_enabled !== undefined ? !!patch.vlan_enabled : !!br.vlan_enabled,
        vlan_id: patch.vlan_id !== undefined ? String(patch.vlan_id) : String(br.vlan_id || '1'),
        tagged_ports: patch.tagged_ports !== undefined ? patch.tagged_ports : (br.tagged_ports || ''),
        untagged_ports: patch.untagged_ports !== undefined ? patch.untagged_ports : (br.untagged_ports || '')
      };
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast(data.message || 'Bridge configuration applied', 'success');
          setTimeout(loadOperationModePage, 2500);
          return true;
        }
        showToast(data?.message || 'Failed to update Bridge configuration', 'error');
        return false;
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
        return false;
      }
    }

export async function toggleBridgeStp(enabled) {
      await updateBridgeVlanSetting({ stp: !!enabled });
    }

export async function toggleBridgeVlanFiltering(enabled) {
      await updateBridgeVlanSetting({ vlan_enabled: !!enabled });
    }

export function openOpModeRepeaterAction() {
      openSettingPage('acc-operation-mode');
      setTimeout(() => { if (typeof focusOpModeWifiUplink === 'function') focusOpModeWifiUplink(true); }, 150);
    }

export function setModalApIpType(t) {
      S._localApIpType = t === 'static' ? 'static' : 'dhcp';
      setRadioRowState('btnModalApIpDhcp', S._localApIpType === 'dhcp');
      setRadioRowState('btnModalApIpStatic', S._localApIpType === 'static');
    }

export function setLocalApIpType(t) {
      setModalApIpType(t);
    }

export async function applyLocalApIpSettings(ipTypeOverride, staticVals) {
      const ipType = (ipTypeOverride || S._localApIpType) === 'static' ? 'static' : 'dhcp';
      const payload = { action: 'set_ap_ip', ap_ip_mode: ipType };
      if (ipType === 'static') {
        const vals = staticVals || {};
        const ip = (vals.lan_ip || '').trim();
        const mask = (vals.netmask || '255.255.255.0').trim();
        const gw = (vals.gateway || '').trim();
        let dns = (vals.dns || '').trim();
        if (!isValidUsableIpv4(ip) || !isValidHostNetmask(mask)) {
          showToast('Enter a valid Static IP and Subnet Mask', 'error');
          return false;
        }
        const relErr = validateIPv4NetworkRelation(ip, mask, gw);
        if (relErr) {
          showToast(relErr, 'error');
          return false;
        }
        if (dns) {
          const dnsRes = parseAndValidateDnsList(dns, { required: false, allowIpv6: true });
          if (!dnsRes.valid) {
            showToast(dnsRes.error || 'Enter valid DNS server address(es)', 'error');
            return false;
          }
          dns = dnsRes.normalized;
        }
        payload.lan_ip = ip;
        payload.netmask = mask;
        payload.gateway = gw;
        payload.dns = dns;
      }
      showRouterTransitionModal({
        mode: 'ip_change',
        title: ipType === 'dhcp' ? 'Switching to DHCP IP…' : `Applying Static IP (${payload.lan_ip})…`,
        desc: ipType === 'dhcp'
          ? 'Switching management interface to DHCP from the upstream router.'
          : 'Updating management IP address and restarting network interface.',
        initialStage: 'Applying IP configuration…',
        pct: 20,
        estimatedSeconds: 20,
        dismissible: false
      });
      let data = null;
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        data = await res.json().catch(() => ({}));
        if (!res.ok || (data && data.status !== 'ok')) {
          closeRouterTransitionModal();
          showToast((data && data.message) || 'Unable to update Node IP settings', 'error');
          return false;
        }
      } catch (_e) {
        // Network may drop immediately as the IP changes
      }
      const candidates = ipType === 'static'
        ? [data?.redirect_ip || payload.lan_ip, data?.redirect_host, window.location.hostname, 'maxnet.local', '10.0.0.1'].filter(Boolean)
        : [data?.redirect_host, data?.redirect_ip, window.location.hostname, 'maxnet.local', '10.0.0.1'].filter(Boolean);
      updateRouterTransitionModal({
        stage: 'Waiting for router at new address…',
        pct: 32
      });
      waitForRouterAndRedirect({
        candidates,
        hashPath: '#setting=acc-operation-mode',
        minWaitMs: 3000,
        timeoutMs: 75000,
        pollIntervalMs: 2000,
        onRecovered: () => {
          showToast((data && data.message) || 'Node IP settings updated', 'success');
          loadOperationModePage();
        }
      });
      return true;
    }

export async function loadOperationModePage() {
      setOpModeRoleSelectorExpanded(false);
      await refreshOperationModeBadge();
      if (S._opModeState) {
        applyOperationModeUI(S._opModeState);
      }
    }

export async function loadAccessPointsPage() {
      await refreshOperationModeBadge();
      if (S._opModeState && S._opModeState.mode === 'mesh_node') {
        const pairedBox = document.getElementById('pairedApRoutersList');
        const pc = S._opModeState.paired_controller || {};
        if (pairedBox) {
          const pcUrl = pc.ip ? safeHttpUrl(`http://${fmtUrlHost(pc.ip)}/#setting=acc-mesh-network`) : '';
          pairedBox.innerHTML = `
            <div class="setting-row-item" style="flex-direction:column; align-items:flex-start; gap:8px;">
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="opmode-status-dot ${pc.id ? 'online' : ''}"></span>
                <span class="setting-label-bold">This router is a Mesh Node</span>
              </div>
              <span class="setting-label-sub">${pc.ip ? `Paired to Main Router (${escapeHtml(pc.name || 'MAXNET')} · ${escapeHtml(pc.ip)}). Open Mesh Network on Main Router to inspect all nodes.` : 'Waiting for Main Router pairing.'}</span>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${pcUrl ? `<a href="${pcUrl}" target="_blank" rel="noopener noreferrer" class="mh-btn btn-outline btn-sm" style="font-size:11px;">Open Main Router Mesh Network</a>` : `<button type="button" class="mh-btn btn-outline btn-sm" onclick="triggerMeshJoinNow()" style="font-size:11px;">Trigger Join Request</button>`}
              </div>
            </div>
          `;
        }
        return;
      }
      renderOpModeApLists(S._apDevicesCache);
      try {
        const res = await apiFetch('/cgi-bin/operation_mode?action=mesh_list');
        const data = await res.json();
        if (data && data.status === 'ok' && Array.isArray(data.devices)) {
          S._apDevicesCache = data.devices;
          renderOpModeApLists(S._apDevicesCache);
        }
      } catch (e) {}
    }

export function openOpModeSwitchModal(targetMode) { selectRouterRole(targetRoleNormalize(targetMode)); }

export function targetRoleNormalize(m) { return m || 'router'; }

export function closeOpModeSwitchModal() {}

export function setOpModeApIpType(t) { S._opModeApIpType = t === 'static' ? 'static' : 'dhcp'; }

export async function submitOpModeSwitch() {}

export function setApListSearch(q) {
      S._apListSearchQuery = String(q || '').trim().toLowerCase();
      S._apListVisibleLimit = 50;
      renderOpModeApLists(S._apDevicesCache);
    }

export function setApListFilter(status) {
      S._apListStatusFilter = status || 'all';
      S._apListVisibleLimit = 50;
      ['all', 'online', 'offline'].forEach(k => {
        const btn = document.getElementById('apFilterBtn' + k.charAt(0).toUpperCase() + k.slice(1));
        if (btn) btn.classList.toggle('active', k === S._apListStatusFilter);
      });
      renderOpModeApLists(S._apDevicesCache);
    }

export function loadMoreApListNodes() {
      S._apListVisibleLimit += 50;
      renderOpModeApLists(S._apDevicesCache);
    }

export function renderOpModeApLists(devices) {
      const pairedBox = document.getElementById('pairedApRoutersList');
      if (!pairedBox) return;
      const list = Array.isArray(devices) ? devices : [];
      const nodes = list.filter(d =>
        ['mesh_node', 'ap', 'bridge', 'repeater'].includes(d.mode) || d.paired_to_self
      );

      const filterBar = document.getElementById('apListFilterBar');
      const countSummary = document.getElementById('apListCountSummary');
      if (filterBar) filterBar.style.display = nodes.length > 12 ? 'flex' : 'none';

      if (nodes.length === 0) {
        if (countSummary) countSummary.textContent = '';
        pairedBox.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-dim); font-size:12px; border:1px dashed var(--border-sub); border-radius:10px;">No Mesh Nodes registered yet. Switch another router to Mesh Node mode and it will automatically register here.</div>';
        return;
      }

      let filtered = nodes;
      if (S._apListStatusFilter === 'online') filtered = filtered.filter(d => !!d.online);
      else if (S._apListStatusFilter === 'offline') filtered = filtered.filter(d => !d.online);

      if (S._apListSearchQuery) {
        filtered = filtered.filter(d => {
          const t = d.telemetry || {};
          const hay = `${t.hostname || d.hostname || ''} ${t.lan_ip || d.ip || ''} ${d.device_id || ''}`.toLowerCase();
          return hay.includes(S._apListSearchQuery);
        });
      }

      filtered.sort((a, b) => {
        if (!!a.online !== !!b.online) return a.online ? -1 : 1;
        return String(a.hostname || a.device_id || '').localeCompare(String(b.hostname || b.device_id || ''));
      });

      const onlineTotal = nodes.filter(d => !!d.online).length;
      if (countSummary) {
        countSummary.textContent = nodes.length > 12 ? `${onlineTotal} / ${nodes.length} Online` : '';
      }

      if (filtered.length === 0) {
        pairedBox.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-dim); font-size:12px;">No matching Mesh Nodes found.</div>';
        return;
      }

      const roleLabels = {
        mesh_node: 'Mesh Node',
        repeater: 'Repeater',
        ap: 'AP',
        bridge: 'Bridge',
        wisp: 'WISP',
        router: 'Router'
      };
      const roleColors = {
        mesh_node: { bg: 'rgba(168,85,247,0.14)', fg: '#c084fc', bd: 'rgba(168,85,247,0.28)' },
        repeater: { bg: 'rgba(245,158,11,0.14)', fg: '#fbbf24', bd: 'rgba(245,158,11,0.28)' },
        ap: { bg: 'rgba(56,189,248,0.14)', fg: '#38bdf8', bd: 'rgba(56,189,248,0.28)' },
        bridge: { bg: 'rgba(148,163,184,0.14)', fg: '#cbd5e1', bd: 'rgba(148,163,184,0.28)' }
      };
      const slice = filtered.slice(0, S._apListVisibleLimit);
      let html = slice.map(d => {
        const t = d.telemetry || {};
        const safeId = escapeHtml(d.device_id);
        const isOnline = !!d.online;
        const isPaired = !!d.paired_to_self;
        const modeKey = String(d.mode || t.mode || '').toLowerCase();
        const roleLabel = roleLabels[modeKey] || (isPaired ? 'Mesh Node' : 'Node');
        const rCol = roleColors[modeKey] || { bg: 'rgba(148,163,184,0.14)', fg: 'var(--text-dim)', bd: 'rgba(148,163,184,0.25)' };
        const pairBg = isPaired ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)';
        const pairFg = isPaired ? '#10b981' : '#f59e0b';
        const pairBd = isPaired ? 'rgba(16,185,129,0.28)' : 'rgba(245,158,11,0.28)';
        const ipShow = t.lan_ip || d.ip || '--';
        const clientsCount = Array.isArray(t.wifi_stations) ? t.wifi_stations.length : (t.clients_online ?? 0);
        const bhLabel = formatBackhaulLabel(t.backhaul || d.backhaul);
        const subLine = isOnline
          ? `${escapeHtml(ipShow)} &bull; ${escapeHtml(bhLabel)} &bull; ${clientsCount} client${clientsCount === 1 ? '' : 's'} &bull; ${t.temp_c ?? '--'}&deg;C`
          : `${escapeHtml(ipShow)} &bull; Offline &bull; Tap for details or remove`;
        return `
          <div class="setting-row-item setting-clickable-row" data-ap-id="${safeId}" onclick="openApDetailPage(this.dataset.apId)">
            <div class="setting-label-col" style="min-width:0;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span class="opmode-status-dot ${isOnline ? 'online' : 'offline'}"></span>
                <span class="setting-label-bold">${escapeHtml(t.hostname || d.hostname || 'Mesh Node')}</span>
                <span style="font-size:9px; font-weight:700; padding:1px 6px; border-radius:999px; background:${pairBg}; color:${pairFg}; border:1px solid ${pairBd}; line-height:1.4;">${isPaired ? 'Paired' : 'Unpaired'}</span>
                <span style="font-size:9px; font-weight:700; padding:1px 6px; border-radius:999px; background:${rCol.bg}; color:${rCol.fg}; border:1px solid ${rCol.bd}; line-height:1.4;">${escapeHtml(roleLabel)}</span>
              </div>
              <span class="setting-label-sub">${subLine}</span>
            </div>
            <div class="setting-arrow-col"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>
          </div>
        `;
      }).join('');

      if (filtered.length > slice.length) {
        const remaining = filtered.length - slice.length;
        html += `
          <div class="setting-row-item setting-clickable-row" onclick="loadMoreApListNodes()" style="justify-content:center; text-align:center;">
            <span class="setting-label-bold" style="color:var(--accent-blue); font-size:12.5px;">Show More Nodes (${slice.length} of ${filtered.length} shown, ${remaining} more)</span>
          </div>
        `;
      }
      pairedBox.innerHTML = html;
    }

export async function refreshOpModeDiscovery(showFeedback = false) {
      try {
        const res = await apiFetch('/cgi-bin/operation_mode?action=mesh_list');
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._apDevicesCache = Array.isArray(data.devices) ? data.devices : [];
          renderOpModeApLists(S._apDevicesCache);
          if (showFeedback) showToast(`${S._apDevicesCache.filter(d => d.online).length} Mesh Node(s) online`, 'success');
        }
      } catch (e) {}
    }

export async function toggleMainAutoSyncWifi(enabled) {
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_auto_sync', auto_sync_wifi: !!enabled })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          if (S._opModeState) S._opModeState.auto_sync_wifi = !!enabled;
          showToast(enabled ? 'SSID Auto-Sync enabled' : 'SSID Auto-Sync paused', 'success');
        } else {
          showToast(data.message || 'Unable to save Auto-Sync preference', 'error');
        }
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
      }
    }

export async function resyncMeshAps() {
      showToast('Syncing Mesh Nodes...', 'info');
      try {
        const res = await apiFetch('/cgi-bin/operation_mode?action=resync', { method: 'POST' });
        const data = await res.json();
        if (data.status === 'ok') {
          S._apDevicesCache = Array.isArray(data.devices) ? data.devices : S._apDevicesCache;
          renderOpModeApLists(S._apDevicesCache);
          const sc = Number(data.synced_count ?? 0);
          if (data.sync_warning) {
            showToast(`Synced ${sc} node(s): ${data.sync_warning}`, 'warning');
          } else if (sc === 0) {
            showToast('No Mesh Nodes synced (check pairing or Custom Wi-Fi override)', 'warning');
          } else {
            showToast(`Synced Main Wi-Fi to ${sc} Mesh Node(s)`, 'success');
          }
        } else {
          showToast(data.message || 'Sync failed', 'error');
        }
      } catch (e) {
        showToast('Sync error: ' + e.message, 'error');
      }
    }

export function formatRemSecurityLabel(enc) {
      if (enc === 'none') return 'Open (No Password)';
      if (enc === 'psk2') return 'WPA2 Personal';
      if (enc === 'sae') return 'WPA3 Personal';
      return 'WPA2 / WPA3';
    }

export function formatRemHtmodeLabel(ht) {
      const m = String(ht || '').toUpperCase();
      if (m === 'HE160') return '160 MHz (Ultra-Wide)';
      if (m === 'VHT160') return '160 MHz (Wi-Fi 5)';
      if (m === 'HE80') return '80 MHz (Recommended)';
      if (m === 'VHT80') return '80 MHz (Wi-Fi 5)';
      if (m === 'HE40') return '40 MHz';
      if (m === 'VHT40') return '40 MHz (Wi-Fi 5)';
      if (m === 'HT40') return '40 MHz Legacy';
      if (m === 'HE20') return '20 MHz (Best Range)';
      if (m === 'VHT20') return '20 MHz (Wi-Fi 5)';
      if (m === 'HT20') return '20 MHz Legacy';
      return m || '20 MHz (Best Range)';
    }

export function formatRemChannelLabel(ch) {
      if (!ch || ch === 'auto') return 'Auto';
      return `Ch ${ch}`;
    }

export function refreshRemApDetailDisplay() {
      const ctx = S._currentRemApData;
      if (!ctx) return;
      const { apId, cachedAp, st, isOnline, customWifi } = ctx;
      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = st.hostname || 'Mesh Node Details';

      setTxt('remApModalTitle', st.hostname || 'Mesh Node');
      setTxt('remApModalSub', `${st.model || 'MAXNET Mesh Node'} • ${isOnline ? 'Online' : 'Offline'} • ID: ${apId}`);
      const dotEl = document.getElementById('remApDetailDot');
      if (dotEl) dotEl.className = 'opmode-status-dot ' + (isOnline ? 'online' : 'offline');

      setTxt('remApStatIp', st.lan_ip || cachedAp?.ip || '--');
      setTxt('remApStatLoad', `${Math.round(Number(st.cpu_pct || 0))}% CPU / ${Math.round(Number(st.ram_pct || 0))}% RAM`);
      const cliCnt = Array.isArray(st.wifi_stations) ? st.wifi_stations.length : (st.clients_online ?? 0);
      setTxt('remApStatTemp', `${st.temp_c ?? '--'}°C / ${cliCnt} Wi-Fi Client${cliCnt === 1 ? '' : 's'}`);
      setTxt('remApStatFw', st.firmware || '--');
      setTxt('remApBackhaulInfo', formatBackhaulLabel(st.backhaul || cachedAp?.backhaul));

      const roamObj = st.roaming || {};
      const roamOn = roamObj.enabled !== undefined ? !!roamObj.enabled : (st.roaming_enabled !== false);
      const roamMd = roamObj.mobility_domain || st.mobility_domain || S._opModeState?.mobility_domain || '--';
      setTxt('remApRoamingInfo', roamOn ? `802.11r/k/v Active · Domain ${roamMd}` : 'Fast Roaming Disabled');

      const w2 = st.wifi?.radio_2g || {};
      const w5 = st.wifi?.radio_5g || {};
      const ch2Label = w2.enabled === false ? 'Off' : formatRemChannelLabel(w2.channel);
      const ch5Label = w5.enabled === false ? 'Off' : formatRemChannelLabel(w5.channel);
      const nodeMode = String(st.mode || cachedAp?.mode || 'mesh_node').toLowerCase();
      const isMeshOrAp = nodeMode === 'mesh_node' || nodeMode === 'ap';
      const chSuffix = (!customWifi && isMeshOrAp) ? ' (Non-Overlapping Mesh)' : '';
      setTxt('remApChannelsInfo', `2.4 GHz: ${ch2Label} · 5 GHz: ${ch5Label}${chSuffix}`);

      const isPaired = !!(cachedAp?.paired_to_self ?? st.paired_to_self);
      const syncTitleEl = document.getElementById('remApSyncActionTitle');
      const syncSubEl = document.getElementById('remApSyncActionSub');
      if (syncTitleEl && syncSubEl) {
        if (!isPaired) {
          syncTitleEl.textContent = 'Pair Node';
          syncSubEl.textContent = nodeMode === 'repeater'
            ? 'Pair this repeater and sync Wi-Fi password safely'
            : 'Pair this node and sync Main Router Wi-Fi';
        } else if (nodeMode === 'repeater') {
          syncTitleEl.textContent = 'Sync Wi-Fi Password';
          syncSubEl.textContent = 'Credentials-only sync (safe for repeater uplink)';
        } else {
          syncTitleEl.textContent = 'Sync Main Wi-Fi';
          syncSubEl.textContent = 'Sync Main Router SSID, password & channels';
        }
      }

      renderApDetailClients(st);

      const customToggle = document.getElementById('remApCustomWifiToggle');
      if (customToggle) customToggle.checked = !!customWifi;
      const syncSub = document.getElementById('remApWifiSyncSub');
      if (syncSub) {
        syncSub.textContent = customWifi
          ? 'Enabled. Using custom Wi-Fi settings for this Mesh Node.'
          : `Disabled. Synced with Main Router (${w2.ssid || 'MAXNET'} / ${w5.ssid || 'MAXNET-5G'}).`;
      }
      const manualBox = document.getElementById('remApWifiManualBox');
      if (manualBox) manualBox.style.display = customWifi ? 'flex' : 'none';

      const setChk = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.checked = !!v;
      };
      setChk('remAp2gEn', w2.enabled);
      setTxt('disp_rem_2g_ssid', w2.ssid || 'MAXNET');
      setTxt('disp_rem_2g_enc', formatRemSecurityLabel(w2.encryption || 'sae-mixed'));
      setTxt('disp_rem_2g_key', (w2.encryption === 'none') ? 'No Password (Open)' : (w2.key ? '•••••••• (Tap to change)' : 'Not Set'));
      setTxt('disp_rem_2g_channel', formatRemChannelLabel(w2.channel || 'auto'));
      setTxt('disp_rem_2g_htmode', formatRemHtmodeLabel(w2.htmode || 'HE20'));
      setChk('remAp2gHidden', w2.hidden);

      setChk('remAp5gEn', w5.enabled);
      setTxt('disp_rem_5g_ssid', w5.ssid || 'MAXNET-5G');
      setTxt('disp_rem_5g_enc', formatRemSecurityLabel(w5.encryption || 'sae-mixed'));
      setTxt('disp_rem_5g_key', (w5.encryption === 'none') ? 'No Password (Open)' : (w5.key ? '•••••••• (Tap to change)' : 'Not Set'));
      setTxt('disp_rem_5g_channel', formatRemChannelLabel(w5.channel || '36'));
      setTxt('disp_rem_5g_htmode', formatRemHtmodeLabel(w5.htmode || 'HE80'));
      setChk('remAp5gHidden', w5.hidden);

      const ipMode = st.ap_ip_mode === 'static' ? 'static' : 'dhcp';
      setTxt('disp_rem_hostname', st.hostname || 'MAXNET-Node');
      setTxt('disp_rem_ip_mode', ipMode === 'static' ? 'Custom Static IP' : 'Auto IP (Main Router DHCP)');
      const staticBox = document.getElementById('remApStaticIpBox');
      if (staticBox) staticBox.style.display = ipMode === 'static' ? 'flex' : 'none';
      setTxt('disp_rem_static_ip', st.lan_ip || cachedAp?.ip || '--');
      setTxt('disp_rem_static_mask', st.netmask || '255.255.255.0');
      setTxt('disp_rem_static_gw', st.gateway || 'Auto');
      setTxt('disp_rem_static_dns', st.dns || st.gateway || cachedAp?.ip || 'Auto');
      setChk('remApLedAuto', st.led_auto !== false);
    }

export function renderApDetailClients(telemetry) {
      const box = document.getElementById('remApClientsList');
      if (!box) return;
      const list = Array.isArray(telemetry?.wifi_stations) ? telemetry.wifi_stations : [];
      if (list.length === 0) {
        box.innerHTML = '<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-sub">No Wi-Fi clients connected to this Mesh Node</span></div></div>';
        return;
      }
      box.innerHTML = list.map(st => {
        const mac = String(st.mac || '').toUpperCase();
        const sig = st.signal_dbm !== undefined ? `${st.signal_dbm} dBm` : '--';
        const rate = st.tx_bitrate ? String(st.tx_bitrate).split(' ')[0] + ' Mbps' : '--';
        return `
          <div class="setting-row-item">
            <div class="setting-label-col" style="min-width:0;">
              <span class="setting-label-bold" style="font-family:var(--font-mono);">${escapeHtml(mac)}</span>
              <span class="setting-label-sub">${escapeHtml(st.band || 'Wi-Fi')} &bull; ${escapeHtml(st.ssid || '--')} &bull; ${escapeHtml(sig)} &bull; ${escapeHtml(rate)}</span>
            </div>
          </div>
        `;
      }).join('');
    }

export function switchApDetailTab(tab) {
      const t = (tab === 'settings') ? 'settings' : 'overview';
      window._apDetailSubTab = t;
      const ov = document.getElementById('apTabPaneOverview');
      const st = document.getElementById('apTabPaneSettings');
      if (ov) ov.style.display = (t === 'overview') ? 'flex' : 'none';
      if (st) st.style.display = (t === 'settings') ? 'flex' : 'none';
      const tabsEl = document.getElementById('apDetailViewTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-ap-tab') === t;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export async function openApDetailPage(apId, pushHistory = true) {
      if (!apId) return;
      if (window._currentSettingPage !== 'acc-mesh-network') {
        openSettingPage('acc-mesh-network', false);
      }
      if (pushHistory) switchApDetailTab('overview');
      else switchApDetailTab(window._apDetailSubTab || 'overview');
      const listView = document.getElementById('apListView');
      const detailView = document.getElementById('apDetailView');
      if (!detailView) return;

      window._currentApDetail = apId;
      if (listView) listView.style.display = 'none';
      detailView.style.display = 'flex';

      const cachedAp = S._apDevicesCache.find(d => d.device_id && d.device_id.toLowerCase() === String(apId).toLowerCase());
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = cachedAp?.telemetry?.hostname || cachedAp?.hostname || 'Mesh Node Details';

      if (pushHistory) {
        try {
          history.pushState(
            { tab: 'settings', page: 'setting-detail', settingId: 'acc-mesh-network', apId },
            '',
            '#setting=acc-mesh-network&ap=' + encodeURIComponent(apId)
          );
        } catch (e) {}
      }

      document.getElementById('remApId').value = apId;
      const populateDetail = (st, isOnline) => {
        S._currentRemApData = {
          apId,
          cachedAp,
          isOnline: !!isOnline,
          customWifi: !!cachedAp?.custom_wifi,
          st: Object.assign({}, cachedAp?.telemetry || {}, st || {})
        };
        refreshRemApDetailDisplay();
      };

      if (cachedAp) {
        populateDetail(cachedAp.telemetry || { hostname: cachedAp.hostname, model: cachedAp.model, lan_ip: cachedAp.ip, backhaul: cachedAp.backhaul }, !!cachedAp.online);
      }

      if (cachedAp && !cachedAp.online) {
        return;
      }

      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ap_status', ap_id: apId })
        });
        const st = await res.json();
        if (st.status !== 'ok') throw new Error(st.message || 'Failed to load Mesh Node telemetry');
        populateDetail(st, true);

        const tabSettings = document.getElementById('tabSettings');
        if (window.innerWidth >= 900 && tabSettings) tabSettings.scrollTo({ top: 0, behavior: 'instant' });
        else window.scrollTo({ top: 0, behavior: 'instant' });
      } catch (e) {
        if (!cachedAp) showToast('Mesh Node error: ' + e.message, 'error');
      }
    }

export function closeApDetailPage(triggerHistoryBack = true) {
      if (!window._currentApDetail) {
        const lv = document.getElementById('apListView');
        const dv = document.getElementById('apDetailView');
        if (lv) lv.style.display = 'flex';
        if (dv) dv.style.display = 'none';
        return;
      }
      window._currentApDetail = null;
      const lv = document.getElementById('apListView');
      const dv = document.getElementById('apDetailView');
      if (dv) dv.style.display = 'none';
      if (lv) lv.style.display = 'flex';
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle && (window._currentSettingPage === 'acc-mesh-network' || window._currentSettingPage === 'acc-access-points')) navTitle.textContent = 'Mesh Network';
      if (triggerHistoryBack && (window.location.hash || '').includes('&ap=')) {
        if (history.state && history.state.apId) {
          _safePopHistory(['setting-detail', 'ap-detail', 'mesh-ap-detail'], '#setting=acc-mesh-network', { tab: 'settings', page: 'setting-detail', settingId: 'acc-mesh-network' });
        } else {
          _safePopHistory(['ap-detail', 'mesh-ap-detail'], '#setting=acc-mesh-network', { tab: 'settings', page: 'setting-detail', settingId: 'acc-mesh-network' });
        }
      }
    }

export async function openApRemoteConfigModal(apId) {
      return openApDetailPage(apId, true);
    }

export async function toggleRemCustomWifi(customEnabled) {
      const apId = document.getElementById('remApId')?.value || S._currentRemApData?.apId;
      if (!apId) return;
      const enabled = !!customEnabled;
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_auto_sync', ap_id: apId, custom_wifi: enabled })
        });
        const data = await res.json();
        if (data.status !== 'ok') {
          showToast(data.message || 'Unable to update Custom Wi-Fi toggle', 'error');
          refreshRemApDetailDisplay();
          return;
        }
        if (S._currentRemApData) S._currentRemApData.customWifi = enabled;
        const cached = S._apDevicesCache.find(d => d.device_id && d.device_id.toLowerCase() === String(apId).toLowerCase());
        if (cached) cached.custom_wifi = enabled;
        refreshRemApDetailDisplay();

        if (!enabled) {
          const syncRes = await apiFetch('/cgi-bin/operation_mode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'ap_sync_wifi', ap_id: apId, force: true })
          });
          let syncData = null;
          try {
            syncData = await syncRes.json();
          } catch (parseErr) {
            syncData = null;
          }
          if (!syncRes.ok || !syncData || syncData.status !== 'ok') {
            if (S._currentRemApData) S._currentRemApData.customWifi = true;
            if (cached) cached.custom_wifi = true;
            refreshRemApDetailDisplay();
            showToast(syncData?.message || 'Failed to sync Main Router Wi-Fi; Custom Wi-Fi restored', 'error');
            return;
          }
          if (syncData.sync_warning) {
            showToast(`Synced with warning: ${syncData.sync_warning}`, 'warning');
          } else {
            showToast(syncData.message || 'Synced with Main Router & optimizing channels...', 'success');
          }
          setTimeout(() => {
            if (window._currentApDetail === apId) openApDetailPage(apId, false);
          }, 1200);
        } else {
          showToast('Custom Wi-Fi enabled for this Mesh Node', 'success');
        }
        setTimeout(() => refreshOpModeDiscovery(false), 1500);
      } catch (e) {
        if (!enabled) {
          if (S._currentRemApData) S._currentRemApData.customWifi = true;
          const cached = S._apDevicesCache.find(d => d.device_id && d.device_id.toLowerCase() === String(apId).toLowerCase());
          if (cached) cached.custom_wifi = true;
        }
        refreshRemApDetailDisplay();
        showToast('Error: ' + e.message, 'error');
      }
    }

export async function toggleApRemoteWifiOverride(autoSyncEnabled) {
      return toggleRemCustomWifi(!autoSyncEnabled);
    }

export function closeApRemoteConfigModal() {
      closeApDetailPage(false);
    }

export async function copyMainWifiToRemoteModal() {
      return syncMainWifiToSingleAp(document.getElementById('remApId')?.value || S._currentRemApData?.apId);
    }

export function applyRemoteWifiPatchToLocalState(patch) {
      if (!S._currentRemApData?.st) return;
      S._currentRemApData.customWifi = true;
      if (!S._currentRemApData.st.wifi) S._currentRemApData.st.wifi = {};
      const w = S._currentRemApData.st.wifi;
      const mapField = {
        enable_2g: ['radio_2g', 'enabled'],
        ssid_2g: ['radio_2g', 'ssid'],
        enc_2g: ['radio_2g', 'encryption'],
        key_2g: ['radio_2g', 'key'],
        channel_2g: ['radio_2g', 'channel'],
        htmode_2g: ['radio_2g', 'htmode'],
        hidden_2g: ['radio_2g', 'hidden'],
        enable_5g: ['radio_5g', 'enabled'],
        ssid_5g: ['radio_5g', 'ssid'],
        enc_5g: ['radio_5g', 'encryption'],
        key_5g: ['radio_5g', 'key'],
        channel_5g: ['radio_5g', 'channel'],
        htmode_5g: ['radio_5g', 'htmode'],
        hidden_5g: ['radio_5g', 'hidden']
      };
      for (const [k, [band, field]] of Object.entries(mapField)) {
        if (patch[k] !== undefined) {
          if (!w[band]) w[band] = {};
          w[band][field] = patch[k];
        }
      }
      refreshRemApDetailDisplay();
    }

export async function saveRemoteApWifiPatch(patch) {
      const apId = document.getElementById('remApId')?.value || S._currentRemApData?.apId;
      if (!apId) return false;
      const params = Object.assign({ custom_wifi: true }, patch);
      showToast('Saving Wi-Fi to Mesh Node...', 'info');
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ap_set_wifi', ap_id: apId, params })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          applyRemoteWifiPatchToLocalState(patch);
          showToast(data.message || 'Mesh Node Wi-Fi updated', 'success');
          setTimeout(() => refreshOpModeDiscovery(false), 1800);
          return true;
        }
        showToast(data.message || 'Mesh Node Wi-Fi update failed', 'error');
        refreshRemApDetailDisplay();
        return false;
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
        refreshRemApDetailDisplay();
        return false;
      }
    }

export async function saveRemoteApWifi() {
      const st = S._currentRemApData?.st || {};
      const w2 = st.wifi?.radio_2g || {};
      const w5 = st.wifi?.radio_5g || {};
      return saveRemoteApWifiPatch({
        enable_2g: !!w2.enabled,
        ssid_2g: w2.ssid || 'MAXNET',
        enc_2g: w2.encryption || 'sae-mixed',
        key_2g: w2.key || '',
        channel_2g: w2.channel || 'auto',
        htmode_2g: w2.htmode || 'HE20',
        hidden_2g: !!w2.hidden,
        enable_5g: !!w5.enabled,
        ssid_5g: w5.ssid || 'MAXNET-5G',
        enc_5g: w5.encryption || 'sae-mixed',
        key_5g: w5.key || '',
        channel_5g: w5.channel || '36',
        htmode_5g: w5.htmode || 'HE80',
        hidden_5g: !!w5.hidden
      });
    }

export async function saveRemoteApSystemPatch(patch) {
      const apId = document.getElementById('remApId')?.value || S._currentRemApData?.apId;
      if (!apId) return false;
      const cur = S._currentRemApData?.st || {};
      const cached = S._currentRemApData?.cachedAp || {};
      const ipMode = patch.ap_ip_mode !== undefined ? patch.ap_ip_mode : (cur.ap_ip_mode === 'static' ? 'static' : 'dhcp');
      const hostname = (patch.hostname !== undefined ? patch.hostname : (cur.hostname || 'MAXNET-Node')).trim();
      const ledAuto = patch.led_auto !== undefined ? !!patch.led_auto : (cur.led_auto !== false);
      if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(hostname)) {
        showToast('Node name must use 1-63 letters, digits, or hyphens', 'error');
        return false;
      }
      const params = { hostname, ap_ip_mode: ipMode, led_auto: ledAuto };
      if (ipMode === 'static') {
        const lanIp = (patch.lan_ip !== undefined ? patch.lan_ip : (cur.lan_ip || cached.ip || '')).trim();
        const netmask = (patch.netmask !== undefined ? patch.netmask : (cur.netmask || '255.255.255.0')).trim();
        const gateway = (patch.gateway !== undefined ? patch.gateway : (cur.gateway || S._opModeState?.lan_ip || '10.0.0.1')).trim();
        const dnsRaw = (patch.dns !== undefined ? patch.dns : (cur.dns || '10.0.0.1 1.1.1.1')).trim();
        const relErr = validateIPv4NetworkRelation(lanIp, netmask, gateway);
        if (relErr) {
          showToast(relErr, 'error');
          return false;
        }
        const dnsRes = parseAndValidateDnsList(dnsRaw, { required: true, allowIpv6: true });
        if (!dnsRes.valid) {
          showToast(dnsRes.error, 'error');
          return false;
        }
        params.lan_ip = lanIp;
        params.netmask = netmask;
        params.gateway = gateway;
        params.dns = dnsRes.normalized;
      }
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ap_set_system', ap_id: apId, params })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          if (S._currentRemApData?.st) Object.assign(S._currentRemApData.st, params);
          refreshRemApDetailDisplay();
          showToast(data.message || 'Mesh Node setting updated', 'success');
          setTimeout(() => refreshOpModeDiscovery(false), 2000);
          return true;
        }
        showToast(data.message || 'Failed to update Mesh Node settings', 'error');
        refreshRemApDetailDisplay();
        return false;
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
        refreshRemApDetailDisplay();
        return false;
      }
    }

export async function saveRemoteApSystem() {
      return saveRemoteApSystemPatch({});
    }

export function setModalRemNodeIpType(mode) {
      S._remNodeModalIpChoice = mode === 'static' ? 'static' : 'dhcp';
      const d = document.getElementById('btnModalRemIpDhcp');
      const s = document.getElementById('btnModalRemIpStatic');
      if (d) { d.classList.toggle('active', S._remNodeModalIpChoice === 'dhcp'); d.setAttribute('aria-checked', String(S._remNodeModalIpChoice === 'dhcp')); }
      if (s) { s.classList.toggle('active', S._remNodeModalIpChoice === 'static'); s.setAttribute('aria-checked', String(S._remNodeModalIpChoice === 'static')); }
    }

export function buildRemNodeWifiFieldMeta(key) {
      const m = /^rem_node_(2g|5g)_(ssid|enc|key|channel|htmode)$/.exec(key);
      if (!m) return null;
      const band = m[1];
      const field = m[2];
      const bandTitle = band === '2g' ? '2.4 GHz' : '5 GHz';
      const st = S._currentRemApData?.st || {};
      const bandObj = (band === '2g' ? st.wifi?.radio_2g : st.wifi?.radio_5g) || {};
      return {
        band,
        field,
        bandTitle,
        bandObj,
        cur: field === 'ssid' ? (bandObj.ssid || (band === '2g' ? 'MAXNET' : 'MAXNET-5G'))
          : field === 'enc' ? (bandObj.encryption || 'sae-mixed')
          : field === 'key' ? (bandObj.key || '')
          : field === 'channel' ? (bandObj.channel || (band === '2g' ? 'auto' : '36'))
          : (bandObj.htmode || (band === '2g' ? 'HE20' : 'HE80'))
      };
    }

export function openRemNodeFieldModal(key, titleEl, descEl, bodyEl) {
      const st = S._currentRemApData?.st || {};
      const cached = S._currentRemApData?.cachedAp || {};
      if (key === 'rem_node_hostname') {
        titleEl.textContent = 'Node Name';
        descEl.textContent = 'Set hostname for this Mesh Node on your network.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Hostname</label>
            <input type="text" id="modalInput_rem_node_hostname" class="mh-input" value="${escapeHtml(st.hostname || 'MAXNET-Node')}" placeholder="MAXNET-NODE" maxlength="63" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
        return;
      }
      if (key === 'rem_node_ip_mode') {
        titleEl.textContent = 'IP Address Mode';
        descEl.textContent = 'Choose how this Mesh Node obtains its management IP address.';
        S._remNodeModalIpChoice = st.ap_ip_mode === 'static' ? 'static' : 'dhcp';
        bodyEl.innerHTML = `
          <div class="opmode-radio-group" role="radiogroup" aria-label="Node IP Mode" style="margin-bottom:0;">
            <button type="button" class="opmode-radio-row${S._remNodeModalIpChoice === 'dhcp' ? ' active' : ''}" id="btnModalRemIpDhcp" role="radio" aria-checked="${S._remNodeModalIpChoice === 'dhcp'}" onclick="setModalRemNodeIpType('dhcp')" style="padding:11px 13px;">
              <div class="opmode-radio-copy">
                <span class="setting-label-bold">Auto IP (Main Router DHCP)</span>
                <span class="setting-label-sub">Recommended &bull; Automatic IP assignment</span>
              </div>
              <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
            </button>
            <button type="button" class="opmode-radio-row${S._remNodeModalIpChoice === 'static' ? ' active' : ''}" id="btnModalRemIpStatic" role="radio" aria-checked="${S._remNodeModalIpChoice === 'static'}" onclick="setModalRemNodeIpType('static')" style="padding:11px 13px;">
              <div class="opmode-radio-copy">
                <span class="setting-label-bold">Custom Static IP</span>
                <span class="setting-label-sub">Configure static IP, mask, gateway &amp; DNS</span>
              </div>
              <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
            </button>
          </div>
        `;
        return;
      }
      const sysFieldSpecs = {
        rem_node_static_ip: ['Static IP Address', 'Fixed IPv4 address for this Mesh Node on the Main Router LAN.', 'IPv4 Address', st.lan_ip || cached.ip || '', '10.0.0.4'],
        rem_node_static_mask: ['Subnet Mask', 'Contiguous IPv4 subnet mask matching Main Router LAN.', 'Subnet Mask', st.netmask || '255.255.255.0', '255.255.255.0'],
        rem_node_static_gw: ['Gateway', 'Main Router IPv4 gateway address for this Mesh Node.', 'Gateway IPv4', st.gateway || '10.0.0.1', '10.0.0.1'],
        rem_node_static_dns: ['DNS Server', 'Space-separated DNS resolver IPs (IPv4 or IPv6).', 'DNS Servers', st.dns || '10.0.0.1 1.1.1.1', '10.0.0.1 1.1.1.1']
      };
      if (sysFieldSpecs[key]) {
        const [title, desc, label, curVal, ph] = sysFieldSpecs[key];
        titleEl.textContent = title;
        descEl.textContent = desc;
        let presetsHtml = '';
        if (key === 'rem_node_static_mask') {
          presetsHtml = `
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="const i=document.getElementById('modalInput_rem_node_static_mask'); i.value='255.255.255.0'; i.dispatchEvent(new Event('input'))">255.255.255.0 (/24)</button>
              <button type="button" class="dns-preset-pill" onclick="const i=document.getElementById('modalInput_rem_node_static_mask'); i.value='255.255.248.0'; i.dispatchEvent(new Event('input'))">255.255.248.0 (/21)</button>
              <button type="button" class="dns-preset-pill" onclick="const i=document.getElementById('modalInput_rem_node_static_mask'); i.value='255.255.0.0'; i.dispatchEvent(new Event('input'))">255.255.0.0 (/16)</button>
            </div>`;
        } else if (key === 'rem_node_static_dns') {
          presetsHtml = `
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="const i=document.getElementById('modalInput_rem_node_static_dns'); i.value='10.0.0.1 1.1.1.1'; i.dispatchEvent(new Event('input'))">Main Router + 1.1.1.1</button>
              <button type="button" class="dns-preset-pill" onclick="const i=document.getElementById('modalInput_rem_node_static_dns'); i.value='1.1.1.1 8.8.8.8'; i.dispatchEvent(new Event('input'))">1.1.1.1 8.8.8.8</button>
            </div>`;
        }
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">${label}</label>
            <input type="text" id="modalInput_${key}" class="mh-input" value="${escapeHtml(curVal)}" placeholder="${ph}" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          ${presetsHtml}
        `;
        return;
      }
      const wm = buildRemNodeWifiFieldMeta(key);
      if (!wm) return;
      if (wm.field === 'ssid') {
        titleEl.textContent = `${wm.bandTitle} Wi-Fi Name (SSID)`;
        descEl.textContent = `Custom wireless SSID broadcast on this Mesh Node's ${wm.bandTitle} radio.`;
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">SSID Name (1-32 characters)</label>
            <input type="text" id="modalInput_${key}" class="mh-input" value="${escapeHtml(wm.cur)}" maxlength="32" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (wm.field === 'enc') {
        titleEl.textContent = `${wm.bandTitle} Security Mode`;
        descEl.textContent = `Select wireless encryption protocol for ${wm.bandTitle}.`;
        const opts = [['sae-mixed', 'WPA2 / WPA3'], ['sae', 'WPA3 Personal'], ['psk2', 'WPA2 Personal'], ['none', 'Open (No Password)']];
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Security Protocol</label>
            <select id="modalSelect_${key}" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${opts.map(([v, l]) => `<option value="${v}" ${wm.cur === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
          </div>
        `;
      } else if (wm.field === 'key') {
        titleEl.textContent = `${wm.bandTitle} Wi-Fi Password`;
        descEl.textContent = `Pre-shared security key for ${wm.bandTitle} (8-63 characters).`;
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Wi-Fi Password</label>
            <div style="display:flex; gap:6px;">
              <input type="password" id="modalInput_${key}" class="mh-input" value="${escapeHtml(wm.cur)}" placeholder="8-63 characters" style="flex:1; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <button type="button" class="mh-btn btn-ghost btn-sm" onclick="togglePasswordVisibility('modalInput_${key}', this)" style="padding:0 10px; font-size:11px;">Show</button>
            </div>
          </div>
        `;
      } else if (wm.field === 'channel') {
        titleEl.textContent = `${wm.bandTitle} Operating Channel`;
        descEl.textContent = `Select frequency channel for this Mesh Node's ${wm.bandTitle} radio.`;
        const nodeCC = String(wm.bandObj.country || window._cachedMainCountry || 'IN').toUpperCase();
        const eff = wm.band === '5g' ? getEffective5gCaps(nodeCC, null) : null;
        const opts = wm.band === '2g'
          ? [['auto', 'Auto'], ['1', 'Ch 1'], ['6', 'Ch 6'], ['11', 'Ch 11'], ['2', 'Ch 2'], ['3', 'Ch 3'], ['4', 'Ch 4'], ['5', 'Ch 5'], ['7', 'Ch 7'], ['8', 'Ch 8'], ['9', 'Ch 9'], ['10', 'Ch 10']]
          : build5gChannelOptions(eff, wm.cur);
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Channel</label>
            <select id="modalSelect_${key}" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${opts.map(([v, l]) => `<option value="${escapeHtml(v)}" ${wm.cur === v ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}
            </select>
          </div>
        `;
      } else if (wm.field === 'htmode') {
        titleEl.textContent = `${wm.bandTitle} Channel Width`;
        descEl.textContent = `Select channel bandwidth for this Mesh Node's ${wm.bandTitle} radio.`;
        const nodeCC = String(wm.bandObj.country || window._cachedMainCountry || 'IN').toUpperCase();
        const opts = wm.band === '2g'
          ? [{ value: 'HE20', label: '20 MHz (Best Range)' }, { value: 'HE40', label: '40 MHz' }, { value: 'HT20', label: '20 MHz Legacy' }]
          : build5gBandwidthOptions(getEffective5gCaps(nodeCC, null), wm.bandObj.channel || 'auto', nodeCC);
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Channel Width</label>
            <select id="modalSelect_${key}" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${opts.map(o => `<option value="${escapeHtml(o.value)}" ${wm.cur === o.value ? 'selected' : ''} ${o.disabled ? 'disabled' : ''}>${escapeHtml(o.label)}</option>`).join('')}
            </select>
          </div>
        `;
      }
    }

export async function saveRemNodeFieldModal(key) {
      if (key === 'rem_node_hostname') {
        const val = (document.getElementById('modalInput_rem_node_hostname')?.value || '').trim();
        return saveRemoteApSystemPatch({ hostname: val });
      }
      if (key === 'rem_node_ip_mode') {
        return saveRemoteApSystemPatch({ ap_ip_mode: S._remNodeModalIpChoice });
      }
      const sysKeyMap = {
        rem_node_static_ip: 'lan_ip',
        rem_node_static_mask: 'netmask',
        rem_node_static_gw: 'gateway',
        rem_node_static_dns: 'dns'
      };
      if (sysKeyMap[key]) {
        const val = (document.getElementById('modalInput_' + key)?.value || '').trim();
        return saveRemoteApSystemPatch({ ap_ip_mode: 'static', [sysKeyMap[key]]: val });
      }
      const wm = buildRemNodeWifiFieldMeta(key);
      if (!wm) return true;
      if (wm.field === 'ssid') {
        const val = (document.getElementById('modalInput_' + key)?.value || '').trim();
        if (!val || val.length > 32) {
          showToast(`Enter a ${wm.bandTitle} Wi-Fi name (1-32 characters)`, 'error');
          return false;
        }
        return saveRemoteApWifiPatch({ ['ssid_' + wm.band]: val });
      }
      if (wm.field === 'key') {
        const val = document.getElementById('modalInput_' + key)?.value || '';
        const enc = wm.bandObj.encryption || 'sae-mixed';
        if (enc !== 'none' && (val.length < 8 || val.length > 63)) {
          showToast(`${wm.bandTitle} Wi-Fi password must be 8-63 characters`, 'error');
          return false;
        }
        return saveRemoteApWifiPatch({ ['key_' + wm.band]: val });
      }
      if (wm.field === 'enc') {
        const val = document.getElementById('modalSelect_' + key)?.value || 'sae-mixed';
        if (val !== 'none' && (wm.bandObj.key || '').length < 8) {
          showToast(`Set an 8-63 character ${wm.bandTitle} password before enabling encryption`, 'error');
          return false;
        }
        return saveRemoteApWifiPatch({ ['enc_' + wm.band]: val });
      }
      if (wm.field === 'channel' || wm.field === 'htmode') {
        const val = document.getElementById('modalSelect_' + key)?.value || '';
        const patch = { [`${wm.field}_${wm.band}`]: val };
        if (wm.band === '5g') {
          const nodeCC = String(wm.bandObj.country || window._cachedMainCountry || 'IN').toUpperCase();
          const eff = getEffective5gCaps(nodeCC, null);
          if (wm.field === 'htmode' && (val === 'HE160' || val === 'VHT160')) {
            const curCh = String(wm.bandObj.channel || 'auto');
            if (curCh !== 'auto' && !eff.channels160.includes(curCh)) {
              patch.channel_5g = eff.channels160.includes('100') ? '100' : (eff.channels160[0] || '36');
            }
          } else if (wm.field === 'channel') {
            const curHt = String(wm.bandObj.htmode || 'HE80');
            if ((curHt === 'HE160' || curHt === 'VHT160') && val !== 'auto' && !eff.channels160.includes(val)) {
              patch.htmode_5g = curHt === 'VHT160' ? 'VHT80' : 'HE80';
            }
          }
        }
        return saveRemoteApWifiPatch(patch);
      }
      return true;
    }

export async function syncMainWifiToSingleAp(apId) {
      if (!apId) return;
      const cachedBefore = (S._apDevicesCache || []).find(x => String(x?.device_id || '').toLowerCase() === String(apId).toLowerCase());
      const ctx = S._currentRemApData && String(S._currentRemApData.apId || '').toLowerCase() === String(apId).toLowerCase()
        ? S._currentRemApData
        : null;
      const nodeMode = String(ctx?.st?.mode || cachedBefore?.mode || 'mesh_node').toLowerCase();
      const isRepeater = nodeMode === 'repeater';
      const isPaired = !!(cachedBefore?.paired_to_self ?? ctx?.st?.paired_to_self);
      const isCustomWifi = !!(ctx?.customWifi ?? cachedBefore?.custom_wifi);
      if (isCustomWifi && typeof customConfirm === 'function') {
        const msg = isRepeater
          ? 'This repeater uses Custom Wi-Fi settings. Force-syncing Wi-Fi password credentials will update it to match the Main Router.'
          : 'This node uses Custom Wi-Fi settings. Force-syncing will overwrite them with the Main Router Wi-Fi settings.';
        const ok = await customConfirm(msg, 'Overwrite Custom Wi-Fi?', isRepeater ? 'Sync Password' : 'Sync Anyway', true);
        if (!ok) return;
      }
      showToast(
        !isPaired
          ? 'Pairing & syncing node with Main Router...'
          : (isRepeater ? 'Syncing Wi-Fi password credentials to Repeater...' : 'Syncing Main Router Wi-Fi & Roaming to Mesh Node...'),
        'info'
      );
      try {
        const reqBody = { action: 'resync', ap_id: apId, force: true };
        if (isRepeater) reqBody.credentials_only = true;
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqBody)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (Array.isArray(data.devices)) {
            S._apDevicesCache = data.devices;
            renderOpModeApLists(S._apDevicesCache);
          } else {
            await refreshOpModeDiscovery(false);
          }
          const sc = Number(data.synced_count ?? 0);
          if (data.sync_warning) {
            showToast(`Mesh Node sync warning: ${data.sync_warning}`, 'warning');
          } else if (sc === 0) {
            showToast('Mesh Node was not synced — check pairing link', 'warning');
          } else {
            const cached = (S._apDevicesCache || []).find(x => String(x?.device_id || '').toLowerCase() === String(apId).toLowerCase());
            if (cached) {
              cached.custom_wifi = false;
              if (data.paired === true) cached.paired_to_self = true;
            }
            if (S._currentRemApData && String(S._currentRemApData.apId || '').toLowerCase() === String(apId).toLowerCase()) {
              S._currentRemApData.customWifi = false;
              if (cached) S._currentRemApData.cachedAp = cached;
              refreshRemApDetailDisplay();
            }
            showToast(data.message || (isRepeater ? 'Wi-Fi password synced to Repeater' : 'Main Wi-Fi & password synced to Mesh Node'), 'success');
          }
        } else {
          showToast(data?.message || 'Mesh Node sync failed: check RPC link', 'error');
        }
      } catch (e) {
        showToast('Sync error: ' + e.message, 'error');
      }
    }

export async function rebootRemoteAp(apId) {
      if (!apId || !(await customConfirm('Restart this Mesh Node?', 'Restart Mesh Node', 'Restart', true))) return;
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ap_reboot', ap_id: apId })
        });
        const data = await res.json();
        showToast(data.message || 'Mesh Node restarting...', data.status === 'ok' ? 'success' : 'error');
        closeApDetailPage(true);
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
      }
    }

export async function switchRemoteApToRouterMode() {
      const apId = document.getElementById('remApId')?.value;
      if (!apId || !(await customConfirm('Switch this Mesh Node back to Main Router Role?', 'Switch to Router Role', 'Switch Role', true))) return;
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ap_set_system', ap_id: apId, params: { mode: 'router' } })
        });
        const data = await res.json();
        showToast(data.message || 'Switching back to Main Router Role...', data.status === 'ok' ? 'success' : 'error');
        closeApDetailPage(true);
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
      }
    }

export async function removeOfflineAp(apId) {
      if (!apId || !(await customConfirm('Remove this node from the Mesh Network list?', 'Remove Mesh Node', 'Remove', true))) return;
      try {
        const res = await apiFetch('/cgi-bin/operation_mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'unpair', ap_id: apId })
        });
        const data = await res.json();
        showToast(data.message || 'Mesh Node removed', data.status === 'ok' ? 'success' : 'info');
        if (window._currentApDetail === apId) closeApDetailPage(true);
        await refreshOpModeDiscovery(false);
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
      }
    }

export function initOpModeMesh() {
  if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', initRoundButtonsTouchFeedback);
        } else {
          initRoundButtonsTouchFeedback();
        }
      }
  S._opModeState = null;
  S._apDevicesCache = [];
  S._opModeApIpType = 'dhcp';
  S._localApIpType = 'dhcp';
  S._stagedRouterRole = null;
  S._opModeLanDraft = null;
  S.OP_MODE_META = {
        router: {
          title: 'Main Router',
          color: '#10b981',
          icon: '<svg viewBox="0 0 24 24"><rect x="2" y="14" width="20" height="7" rx="2"/><path d="M6 17.5h.01M10 17.5h.01M7 14V9M17 14V9M12 14V7"/><path d="M9 5a4.5 4.5 0 0 1 6 0"/></svg>',
          summary: 'Acts as your primary gateway with WAN, LAN, DHCP Server, NAT, Firewall, DNS & QoS.',
          warnings: [
            'DHCP Server, NAT, and Firewall will be enabled on this router.',
            'Network and Wi-Fi will restart briefly (~5-10 seconds).',
            'If another router on the same LAN serves DHCP, unplug its LAN cable first to avoid IP conflicts.'
          ],
          guide: 'Connect your ISP modem or USB tether to WAN. Devices plugged into LAN or Wi-Fi will get IPs automatically from this router.'
        },
        mesh_node: {
          title: 'Mesh Node',
          color: '#06b6d4',
          icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M10.4 7.1 6.5 15.8M13.6 7.1l3.9 8.7M7.5 18h9"/></svg>',
          summary: 'Joins a MaxNet Main Router as a seamless roaming satellite with auto Wi-Fi sync.',
          warnings: [
            'Local DHCP Server, NAT, and Firewall will turn OFF.',
            'Router IP will switch to DHCP from the Main Router (fallback recovery IP: 10.0.0.254 if unplugged).',
            'Approve the join request on the Main Router under Mesh Network.'
          ],
          guide: 'Connect an Ethernet cable from your Main Router LAN port into this node. Wi-Fi name, password, and fast roaming (802.11r/k/v) sync automatically.'
        },
        ap: {
          title: 'Access Point',
          color: '#3b82f6',
          icon: '<svg viewBox="0 0 24 24"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1.2"/></svg>',
          summary: 'Turns wired Ethernet into a standalone Wi-Fi access point bridged to your main LAN.',
          warnings: [
            'Local DHCP Server and NAT will turn OFF.',
            'IP address comes from your Main Router (recovery IP: 10.0.0.254 if cable unplugged).',
            'You manage Wi-Fi SSID & password locally on this device.'
          ],
          guide: 'Plug Ethernet from your primary router into any port. Great for extending wired rooms without double-NAT.'
        },
        repeater: {
          title: 'Wi-Fi Repeater',
          color: '#8b5cf6',
          icon: '<svg viewBox="0 0 24 24"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
          summary: 'Wirelessly receives internet from another Wi-Fi router or phone hotspot and re-broadcasts it.',
          warnings: [
            'Your current LAN IP & WebUI remain accessible until you connect to an upstream Wi-Fi.',
            'Shared radio band shares wireless airtime between receiving and broadcasting.',
            'Connected Wi-Fi networks auto-save (up to 10) for automatic failover when one turns off.'
          ],
          guide: 'Go to Manage Hotspot -> Add Hotspot to scan, use QR, or enter manually. Connected networks auto-save (up to 10).'
        },
        bridge: {
          title: 'Bridge',
          color: '#f59e0b',
          icon: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7 12h.01M10.5 12h.01M14 12h.01M17.5 12h.01M6 8V5M18 8V5"/></svg>',
          summary: 'Transparent Layer-2 network switch bridge with optional IEEE 802.1Q VLAN tagging.',
          warnings: [
            'Local DHCP Server, NAT, and routing will turn OFF.',
            'Router obtains management IP via DHCP (recovery IP: 10.0.0.254 if unplugged).',
            'Misconfigured VLAN IDs can cut off management access.'
          ],
          guide: 'Use this to combine WAN & LAN ports into a managed L2 switch or isolate VLAN traffic.'
        },
        wisp: {
          title: 'WISP Router',
          color: '#ec4899',
          icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
          summary: 'Uses an upstream Wi-Fi or hotspot as WAN internet while keeping your own private LAN, NAT & DHCP.',
          warnings: [
            'Upstream Wi-Fi acts as WAN behind NAT firewall.',
            'All your local LAN & Wi-Fi devices stay isolated on your private subnet.',
            'Backup hotspots auto-switch if the active Wi-Fi or phone hotspot turns off.'
          ],
          guide: 'Ideal for hotel Wi-Fi, public hotspots, or phone tethering where you want your own private firewall and subnet.'
        }
      };
  window._opModeDetailRole = null;
  window._opModeDetailTab = 'overview';
  S._opModeRoleExpanded = false;
  S.loadMeshNetworkPage = loadAccessPointsPage;
  S._apListSearchQuery = '';
  S._apListStatusFilter = 'all';
  S._apListVisibleLimit = 50;
  S._currentRemApData = null;
  S._remNodeModalIpChoice = 'dhcp';
  window._apDetailSubTab = 'overview';
  if (typeof window !== 'undefined') {
    Object.assign(window, {
      applyThemeMode,
      setThemeMode,
      updateThemeTriButtons,
      apiFetch,
      fetchPublicHealthSnapshot,
      showLogin,
      checkRootPasswordState,
      showDashboard,
      pemSpkiToArrayBuffer,
      encryptCredentials,
      submitLogin,
      showLogoutConfirm,
      hideLogoutConfirm,
      logoutSession,
      openSettingPage,
      switchUsbWanMainTab,
      switchUsbWanSubTab,
      switchAdbDetailTab,
      saveCurrentSettingPage,
      resetCurrentSettingPage,
      getValidationTypeForKey,
      onModalLiveValidate,
      triggerModalInitialValidation,
      loadUsbWanConfig,
      renderUsbWanDevices,
      saveUsbWanConfig,
      saveWanPriority,
      assignDeviceWanPin,
      removeDeviceWanPin,
      restartUsbWanInterfaces,
      openEditUsbDeviceModal,
      openUsbWanDeviceDetail,
      closeUsbWanDeviceDetail,
      updateUsbWanOverviewCard,
      copyUsbOvField,
      startUsbLivePing,
      stopUsbLivePing,
      startUsbWanLiveWatch,
      stopUsbWanLiveWatch,
      toggleUsbDeviceSettings,
      saveUsbDeviceInline,
      promptUsbRecoveryConfirm,
      closeUsbRecoveryConfirm,
      executeConfirmedUsbRecovery,
    openUsbDeviceRecovery,
    selectUsbTetherProto,
    toggleUsbProtoSelector,
    setUsbProtoSelectorExpanded,
    selectUsbLbMode,
    toggleUsbLbSelector,
    setUsbLbSelectorExpanded,
      handleSettingsBack,
      closeSettingPage,
      toggleAccordion,
      filterSettingsSearch,
      clearSettingsSearch,
      switchTab,
      toggleSettingsMenu,
      getTempColor,
      getUsageColor,
      fmtBytes,
      fetchData,
      drawTrafficSparkline,
      renderMultiLinkMerger,
      selectFleetSlot,
      fetchSelectedSlotTelemetry,
      renderFleetMatrix,
      formatUptimeWithSec,
      getLiveMobUptime,
      getLiveRtrUptime,
      renderTooltipContent,
      fetchRealtimePing,
      positionBadaTooltip,
      showBadaTooltip,
      hideBadaTooltip,
      openSmbSettings,
      toggleSmbServiceLegacy,
      attachNodeTooltip,
      zoomTopology,
      resetTopologyZoom,
      applyTopologyZoom,
      toggleTopologyFullscreen,
      setTopologyLayerFilter,
      applyTopoTransform,
      initTopoPanDrag,
      initTopologyCpuOptimization,
      showTopoNodeDetail,
      closeTopoNodeDetail,
      showTopoEvidenceModal,
      closeTopoEvidenceModal,
      fitTopologyToScreen,
      openTopoNodeSettings,
      openTopoNodeClientPage,
      drawPeopleIcon,
      drawMobileIcon,
      drawSsdIcon,
      drawPendriveIconV1,
      resolveDeviceDisplayName,
      isStaleDeviceLabel,
      cleanDeviceLabel,
      classifyLanDevice,
      drawLanClientDeviceIcon,
      drawRouterBoxIcon,
      drawRouterApIcon,
      drawSwitchIcon,
      drawWifiAntennaIcon,
      drawDeviceIcon,
      drawNoInternetIconSmall,
      drawTetheringIconSmall,
      drawAdbIconSmall,
      drawMtpIconSmall,
      drawMobilePhoneIcon,
      drawPendriveIcon,
      drawStorageIconSmall,
      renderDeviceVerticalIcons,
      getApAndClientsForPort,
      getUsbThemeStyle,
      calcMaxLinkSpeedTag,
      getPortTopologyConfig,
      computeNodeInterfaceSlots,
      computeTreeTotalVerticalHeight,
      computeSubtreeBounds,
      computeTreeMaxDepth,
      computeSubtreeClientCount,
      getTopologyPrefs,
      updateTopologyPref,
      switchTopoSettingsTab,
      syncTopoDisplayToggles,
      resetSmoothTopologyDefaults,
      toggleDashboardModeSelector,
      selectDashboardMode,
      applyDashboardMode,
      getTopologyThemeColors,
      setupTopologyAutoRefresh,
      makeStepEdgePath,
      computeLayeredSubtreeBounds,
      assignLayeredPositions,
      countTotalTopologyNodes,
      toggleExpandCollapseAll,
      setTopologyActiveLayer,
      highlightPathToRoot,
      clearPathHighlight,
      renderTopologyMinimap,
      getCombinedRouterSpeed,
      calcSpeedFlowDuration,
      calcSpeedFlowWidth,
      getDeviceSpeedMbps,
      getDeviceRxTxRates,
      getTxFlowColor,
      addBidirectionalFlow,
      buildUsbBwSvg,
      renderBwValues,
      renderTopologyFlow,
      renderData,
      renderMiniPorts,
      fetchBlockedList,
      fetchClients,
      setClientSort,
      onSearchClients,
      clearDhcpClientSearch,
      renderClientsCards,
      setDhcpFilterMode,
      openDhcpSortModal,
      getClientHostOrDnsName,
      getClientStatusInfo,
      isGatewayDevice,
      openDhcpClientDetail,
      closeDhcpClientDetail,
      renderDhcpClientDetail,
      copyClientText,
    queryThisDeviceInDiagnostics,
    scanDevicePortsInDiagnostics,
      reserveClientStaticLease,
      getAvailableNetworkClients,
      createDefaultTopologyTree,
      syncRealClientsToTopology,
      normalizeTopologyTree,
      validateAndFixNodeTree,
      collectUsedIps,
      findNodeById,
      findPortById,
      validateTopologyTree,
      synthesizeLegacyPorts,
      renderUsbPortsSettingList,
      onWanModeChange,
      onWanSpeedChange,
      onUsbModeChange,
      onUsbPortCountChange,
      onUsbPortChange,
      triggerTopologyAutoSave,
      onNodePortCountChange,
      onPortRoleChange,
      onSelectPortDevice,
      onCustomPortDeviceChange,
      onSelectPortNodeClient,
      onNodeFieldChange,
      onAddWirelessClient,
      onRemoveWirelessClient,
      onWirelessClientChange,
      updateValidationNotice,
      renderTopologyPreferencesUI,
      toggleTopoPreferences,
      toggleTopoFoldCard,
      runTopologyAutoDetectNow,
      onTopoClientReparent,
      onTopoClientFieldEdit,
      flattenTopologyNodes,
      renderTopologyLayersUI,
      renderNodeCard,
      renderNodeSettingGroups,
      renderSingleNodeSettingCard,
      onQuickAddWifiClient,
      onRemoveWifiClient,
      setTopologyDiscoveryMode,
      saveTopologyLayersConfig,
      resetTopologyLayersConfig,
      fetchTopologyLayers,
      autoMapNetworkTopology,
      openExportTopologyModal,
      openImportTopologyModal,
      closeTopoJsonModal,
      copyTopoJsonToClipboard,
      applyImportedTopoJson,
      showSaveSuccessNotification,
      renderBlockedCards,
      blockDevice,
      unblockDevice,
      submitManualBlock,
      fetchUsbDevicesFlow,
      renderUsbDevicesFlow,
      restartNetworkAndMultilink,
      clearDnsAndConntrack,
      downloadKernelLogs,
      onSelectAdbDevice,
      onSelectUsbHardwareDevice,
      fetchDeviceTelemetry,
      fetchDeviceSms,
      runDevicePing,
      saveAdbDeviceStates,
      getAdbDeviceState,
      updateAdbTorchUI,
      fetchAdbLiveTelemetry,
      copyAdbSerial,
      copyAdbVirtualConnect,
      openImportAdbKeysModal,
      closeImportAdbKeysModal,
      exportAdbKeys,
      handleAdbKeyFileUpload,
      toggleSelectAllAdbDevices,
      submitImportAdbKeys,
      switchAdbSubView,
      fetchAdbSmsPage,
      deleteAdbSms,
      renderAdbSmsPageList,
      filterAdbSmsPage,
      fetchAdbCallsPage,
      renderAdbCallsPageList,
      filterAdbCallsPage,
      fetchAdbContactsPage,
      renderAdbContactsPageList,
      filterAdbContactsPage,
      switchAdbAppsFilter,
      fetchAdbAppsPage,
      renderAdbAppsPageList,
      filterAdbAppsPage,
      runAdbAppAction,
      installAdbApkFromInput,
      fetchAdbFilesPage,
      renderAdbFilesPageList,
      pullAdbFile,
      pushAdbFileFromInput,
      openAdbSmsModal,
      openAdbCallLogsModal,
      openAdbContactsModal,
      closeAdbSmsModal,
      closeAdbCallLogsModal,
      closeAdbContactsModal,
      captureAdbScreenshot,
      closeAdbScreenshotModal,
      togglePhoneTorch,
      volumePhone,
      runDeviceWake,
      runDeviceSleep,
      runDeviceAirplane,
      runDeviceReboot,
      runDeviceLock,
      openPhoneTetherSettings,
      fetchDeviceContacts,
      filterContacts,
      renderContactsList,
      fetchDeviceCalls,
      handleRestoreFileChosen,
      initDropzoneHandlers,
      toggleDiagRawLog,
      setSettingSaveStatus,
      scheduleNetworkAutoSave,
      saveNetworkSettingsAuto,
      openSettingModal,
      onModalMaskInput,
      onModalCidrChange,
      closeSettingModal,
      onModalOverlayClick,
      isValidIpv4,
      isValidSubnetMask,
      isValidMac,
      generateRandomMacInModal,
      saveSettingModal,
      fetchSecuritySettings,
      saveSecurityPolicy,
      fetchFirewallSettings,
      saveFirewallPolicy,
      fetchAdbDeviceList,
      renderAdbDevicesCards,
      openAdbDeviceDetail,
      closeAdbDeviceDetail,
      selectAdbDevice,
      updateSelectedAdbDeviceControls,
      enableWirelessAdb,
      toggleAdbUsbTethering,
      loadUsbVbusStatus,
      toggleUsbVbusPower,
      parseUserAgentSecurityDetails,
      formatSessionDateTime,
      fetchActiveSessions,
      fetchSessionActivity,
      startActLogLivePoll,
      stopActLogLivePoll,
      toggleSessionActivityTracking,
      clearSessionActivity,
      toggleSessionActivityHidePolls,
      onSearchActLog,
      clearActLogSearch,
      expandActLogTopSearch,
      collapseActLogTopSearch,
      toggleActLogMoreMenu,
      closeActLogMoreMenu,
      setActLogFilter,
      setActLogSort,
      openActLogSortModal,
      exportActLogCsv,
      logoutSingleDevice,
      logoutOtherDevices,
      logoutAllSessions,
      logoutCurrentSession,
      switchDiagMainTab,
      switchDiagTool,
      setPortScanMode,
      resetDefaultPorts,
      setDnsQueryType,
      clearDiagResults,
      toggleDiagExecution,
      stopDiagExecution,
      generateSupportReport,
      shareSupportReport,
      toggleSupportProblemForm,
      setSupportProblemFormExpanded,
      updateSupportReportShareVisibility,
      downloadActiveSupportReport,
      shareActiveSupportReport,
      discardActiveSupportReport,
      startDiagExecution,
      executeNextPing,
      executeTraceroute,
      executePortScan,
      executeWhois,
      executeDnsQuery,
      runRouterDiagnostic,
      renderDiagnosticGui,
      maskToCidr,
      cidrToMask,
      syncCidrFromMask,
      syncMaskFromCidr,
      toggleDhcpControls,
      toggleIpv6Master,
      setDnsPreset,
      renderStaticLeases,
      addStaticLeaseFromUI,
      delStaticLease,
      toggleUsbTethering,
      toggleUsbTetherDns,
      fetchNetworkConfig,
      saveNetworkSettings,
      onWanProtoChange,
      updateWanInterfaceDisplays,
      toggleWanProtoSelector,
      setWanProtoSelectorExpanded,
      selectWanProtoInline,
      toggleIpv6WanModeSelector,
      setIpv6WanModeSelectorExpanded,
      selectIpv6WanModeInline,
      toggleWanAsLan,
      updateWanAsLanUI,
      loadWanInterfaceConfig,
      switchNetSubTab,
      saveWanInterfaceConfig,
      cloneCurrentPcMac,
      cloneCurrentPcMacToModal,
      generateRandomWanMacInModal,
      resetWanMacToDefault,
      loadGamingSettings,
      saveGamingSetting,
      selectGamingProfile,
      toggleGamingProfileSelector,
      setGamingProfileExpanded,
      saveGamingCakeCap,
      runGamingQualityTest,
      loadPppoeConfig,
      togglePppoeModeSelector,
      setPppoeModeSelectorExpanded,
      selectPppoeUiMode,
      togglePppoeCredsSelector,
      setPppoeCredsExpanded,
      savePppoeClientCredsInline,
      handlePppoeMaskedPassFocus,
      handlePppoeMaskedPassBlur,
      applyPppoeServerPreset,
      onPppoeSrvPortChange,
      pppoeNetmaskToCidr,
      formatPppoePortsSummary,
      togglePppoeClient,
      savePppoeClientPort,
      savePppoeClientCreds,
      savePppoeClientAc,
      savePppoeClientMac,
      generateRandomPppoeMac,
      togglePppoeServer,
      openPppoePkgInstallModal,
      closePppoePkgInstallModal,
      confirmInstallPppoeServer,
      savePppoeServerPorts,
      savePppoeServerConfig,
      addPppoeUserFromModal,
      deletePppoeUser,
      togglePppoeSubscriberPassword,
      togglePppoePasswordInput,
      togglePppoeClientPasswordReveal,
      openEditPppoeUserModal,
      loadDufsConfig,
      copyDufsIpv4Url,
      copyDufsIpv6Url,
      toggleDufsService,
      saveDufsConfig,
      openNotificationPage,
      toggleNotificationCenter,
      closeNotificationCenter,
      updateNotificationBadge,
      clearAcknowledgedAlerts,
      openSslHelpModal,
      closeSslHelpModal,
      loadSslCertificateStatus,
      requestDuckDnsSsl,
      toggleBrowserPushPermission,
      updatePushNotificationButtonState,
      loadNotificationsPage,
      deleteNotification,
      clearAllNotifications,
      dispatchTestNotification,
      dispatchAlertNotification,
      checkSystemAlerts,
      checkForSystemFirmwareUpdates,
      loadWebhooksConfig,
      loadEventTriggersPage,
      toggleEventRoute,
      saveWebhooksConfig,
      testWebhookProvider,
      fetchLogs,
      renderLogs,
      switchLogType,
      filterLogsRealtime,
      refreshLogViewer,
      toggleLogAutoRefresh,
      stopLogAutoRefresh,
      downloadCurrentLog,
      fetchPackages,
      renderPackagesList,
      fetchDiscoveredIntegrations,
      controlDiscoveredService,
      switchDiscoveredFilter,
      onSearchServices,
      clearServiceSearch,
      openServiceSortModal,
      setServiceSortMode,
      openServiceDetail,
      closeServiceDetail,
      toggleServicesLivePoll,
      switchPackageTab,
      switchPkgCategoryFilter,
      quickSearchPackage,
      handlePackageSearchInput,
      clearPackageSearch,
      openPackageDetailModal,
      openPkgSubView,
      closePkgSubView,
      syncPkgViewFromHash,
      onSearchInstalledPackages,
      clearInstalledPkgSearch,
      runInlinePkgUpdate,
      runInlinePkgUpgrade,
      toggleDhcpIndicatorTooltip,
      closeDhcpIndicatorTooltip,
      updatePackageRepositories,
      installPackage,
      upgradePackage,
      uninstallPackage,
      getTerminalResponsiveFontSize,
      getTerminalTheme,
      updateTerminalTheme,
      loadResource,
      ensureTerminalEngine,
      initNativeTerminal,
      connectTerminalWebSocket,
      setTailscaleLoginState,
      updateTailscaleWebLoginUrl,
      renderTailscaleAccount,
      renderTailscaleDevices,
      renderTailscaleFunnelUI,
      onTsFunnelTargetRadioChange,
      onTsFunnelProtoRadioChange,
      onTsFunnelCustomPortToggle,
      onTsFunnelSubdomainInput,
      saveTailscaleFunnelConfig,
      toggleTailscaleFunnel,
      copyTailscaleFunnelUrl,
      refreshVpnHubStates,
      handleVpnHubCardClick,
      installVpnSuitePkg,
      fetchCloudflareConfig,
      toggleCloudflareEnabled,
      selectCloudflareMode,
      controlCloudflare,
      copyCloudflareQuickUrl,
      openCloudflareQuickUrl,
      onCfDashUrlInput,
      fetchV2rayConfig,
      selectV2rayMode,
      toggleV2rayEnabled,
      toggleV2rayLanProxy,
      toggleV2rayAutoFailover,
      saveV2rayFailoverInterval,
      triggerV2rayFailoverNow,
      checkV2rayLiveIp,
      testV2raySubNodesBatch,
      renderV2raySubNodesList,
      saveV2raySafetyOrRotate,
      setV2raySubFilter,
      renderV2raySubPageList,
      testSingleV2rayNode,
      openV2rayNodeExport,
      fetchV2raySubscription,
      refreshSavedV2raySub,
      selectV2raySubNode,
      startV2rayCameraScan,
      stopV2rayCameraScan,
      scanV2rayQrImage,
      regenerateV2rayUuid,
      copyV2rayShareUri,
      fetchTailscale,
      toggleTailscaleService,
    toggleVpnAutoBoot,
      startTailscaleWebLogin,
      checkTailscaleAuthUrl,
      copyTsAuthUrl,
      logoutTailscale,
      loginTailscaleWithKey,
      restartTailscale,
      applyTailscalePrefs,
      selectTsSubnetPrefixPreset,
      onTsCustomRoutesInput,
      selectTsExitNodeChoice,
      selectTsNetfilterChoice,
      selectTsAddRoutePrefix,
      onTsAddRouteInput,
      quickSwitchTsPrefix,
      removeTsCustomRoute,
      renderTsRoutesTable,
      runTailscaleNetcheck,
      pingTailscalePeer,
      reauthTailscale,
      fetchSmbConfig,
      toggleSmbService,
      saveSmbGuestSetting,
      saveSmbAutoMount,
      saveSmbCredentials,
      copySmbPath,
      fallbackCopyText,
      onSelectMultiLinkSlot,
      changeAdminPassword,
      downloadBackupArchive,
      uploadRestoreArchive,
      showFactoryResetModal,
      closeFactoryResetModal,
      openFirmwareFlashModal,
      closeFirmwareFlashModal,
      openRamBootModal,
      closeRamBootModal,
      executeDirectRamBoot,
      startFirmwareFlash,
      executeFactoryReset,
      confirmFactoryReset,
      confirmFactoryResetRouter,
      downloadSystemLog,
      downloadKernelLog,
      downloadBootTraceLog,
      toggleWifiMoreMenu,
      toggleAdbMoreMenu,
      closeAdbMoreMenu,
      toggleUsbWanMoreMenu,
      closeUsbWanMoreMenu,
      expandAdbTopSearch,
      collapseAdbTopSearch,
      clearAdbTopSearch,
      onAdbTopSearch,
      refreshCurrentAdbView,
      filterAdbFilesPage,
      closeWifiMoreMenu,
      refreshWifiAll,
      toggleWifiHelpGuide,
      openWifiHelpGuide,
      toggleLogsMoreMenu,
      closeLogsMoreMenu,
      copyVisibleLog,
      scrollLogsToBottom,
      clearBootTraceLogs,
      showToast,
      customConfirm,
      customPrompt,
      updateWifiDisplayLabels,
      toggleAutoUpdate,
      toggleBetaTesterChannel,
      closeBetaWarningModal,
      confirmBetaTesterEnable,
      checkLatestFirmwareUpdate,
      installSysupgradeUpdate,
      onManualFirmwareSelected,
      clearSelectedFirmwareFile,
      openManualFlashModal,
      executeManualUploadAndFlash,
      confirmRebootRouter,
      checkUpdateStatus,
      executeFirmwareUpdate,
      confirmCleanUpdate,
      fetchWifiConfig,
      fetchWifiClients,
      setWifiApFilter,
      selectWifiRadarClient,
      openWifiRadarClientModal,
      closeWifiRadarClientModal,
      confirmWifiClientAction,
      inspectWifiChannel,
      focusWifiRadarNode,
      onWifiRadarCenterTap,
      wifiClientAction,
      renderWifiClients,
      loadSystemSettings,
      openSystemDateTimeEditor,
      openSystemTimezoneEditor,
      toggleSystemTimezoneMenu,
      filterSystemTimezoneOptions,
      selectSystemTimezone,
      applyCustomSystemTimezone,
      addSystemNtpServer,
      resetSystemNtpServers,
      saveSystemSettingsPage,
      toggleScheduledAutoReboot,
      saveScheduledAutoRebootTime,
      openDufsPortal,
      onDufsPathModalChange,
      selectDufsPathPreset,
      toggleDufsQrCreds,
      toggleDufsEndpointMenu,
      selectDufsEndpointRow,
      probeStoragePublicEndpoints,
      setDufsReadOnly,
      resetDufsDefaultAuth,
      disableDufsAuth,
      resetSmbDefaultPassword,
      copyModalSecretValue,
      toggleModalSecretVisibility,
      toggleStorageExpandPanel,
      toggleSecretInputEye,
      onDufsPathExpandOpen,
      onDufsPathInlineChange,
      selectDufsPathInlinePreset,
      saveInlineDufsPath,
      onDufsPermCheckboxChange,
      onDufsCredsExpandOpen,
      saveInlineDufsAuth,
      copyDufsPassword,
      copyDufsQuickLoginUrl,
      copyDufsUrlWithCreds,
      onSmbCredsExpandOpen,
      copySmbPassword,
      saveWifiSettings,
      toggleWifiMasterPower,
      togglePasswordVisibility,
      toggleRamBootDetailsInModal,
      showRamBootInstructions,
      copyTextToClipboard,
      toggleAutoRefresh,
      setupTimer,
      updateToggleBadge,
      updateThemeUI,
      toggleTheme,
      initAboutSupportLink,
      escapeHtml,
      toggleAnimFlow,
      toggleCyberGlow,
      toggleDenseMode,
      toggleLiteMode,
      downloadActiveLog,
      toggleHapticFeedback,
      toggleCustomCursor,
      toggleHideScrollbars,
      setAccentColor,
      toggleMultiModeSwitch,
      saveHwGpioMap,
      resetHwGpioMap,
      testHwGpioPin,
      stopHwGpioTest,
      runAdvancedLocalBench,
      loadAdvBenchStatus,
      setAdvBenchMode,
      setAdvBenchScope,
      setAdvBenchSource,
      toggleAdvBenchSeries,
      toggleAdvIperf3Server,
      installAdvIperf3,
      fetchKernelTuning,
      applyKernelTuning,
      runKernelMemoryAction,
      triggerHaptic,
      fetchDeviceInfo,
      renderDeviceInfoThermals,
      renderDeviceInfoStorage,
      renderDeviceInfoPorts,
      renderDeviceInfoNetwork,
      activeAdbDevices: S.activeAdbDevices,
      selectedAdbSerial: S.selectedAdbSerial,
      cachedClients: S.cachedClients,
      currentTheme: S.currentTheme,
      currentThemeMode: S.currentThemeMode,
      confirmOpenPortUrl,
      sendTerminalKey,
      clearTerminalScreen,
      submitMobileTermCmd,
      initWebUiSettingsPage,
      loadWebUiNotificationPreferences,
      saveWebUiNotificationTriggers,
      clearAllNotificationsWebui,
      toggleNotificationTrigger,
      loadNotificationTriggers,
      dismissPageLoader,
      refreshOperationModeBadge,
      loadOperationModePage,
      openOperationModeDetail,
      closeOperationModeDetail,
      switchOpModeDetailTab,
      onOpModeDetailToggleChange,
      toggleOpModeMoreMenu,
      closeOpModeMoreMenu,
      onHsFormNoPassToggle,
      onHsFormEncChange,
      onHsFormIpModeChange,
      openHotspotModal,
      closeHotspotModal,
      switchHsModalTab,
      scanHotspotsInModal,
      pickScannedHotspot,
      removeHotspotFromModal,
      startHsQrCamera,
      handleHsQrFileSelect,
      parseHsQrPasteInput,
      removeHsQrQueueItem,
      saveAllHsQrQueue,
      loadWifiHotspots,
      toggleHotspotAddForm,
      editWifiHotspot,
      saveWifiHotspotForm,
      saveCurrentWifiHotspot,
      setHotspotAutoSwitch,
      toggleWifiHotspotEnabled,
      moveWifiHotspot,
      deleteWifiHotspot,
      connectSavedHotspot,
      openEncryptedDnsFromNetwork,
      loadEncryptedDnsSummary,
      loadEncryptedDns,
      selectEdnsMode,
      selectEdnsProvider,
      installEdnsEngine,
      applyEncryptedDns,
      disableEncryptedDns,
      testEncryptedDns,
      refreshOpModeDiscovery,
      openOpModeSwitchModal,
      closeOpModeSwitchModal,
      openOpModeRepeaterAction,
      focusOpModeWifiUplink,
      setModalApIpType,
      setOpModeApIpType,
      submitOpModeSwitch,
      setLocalApIpType,
      applyLocalApIpSettings,
      toggleMainAutoSyncWifi,
      resyncMeshAps,
      openApRemoteConfigModal,
      closeApRemoteConfigModal,
      toggleApRemoteWifiOverride,
      toggleRemCustomWifi,
      saveRemoteApWifiPatch,
      saveRemoteApSystemPatch,
      setModalRemNodeIpType,
      copyMainWifiToRemoteModal,
      saveRemoteApWifi,
      saveRemoteApSystem,
      syncMainWifiToSingleAp,
      openApDetailPage,
      closeApDetailPage,
      loadAccessPointsPage,
      loadMeshNetworkPage: S.loadMeshNetworkPage,
      setApListSearch,
      setApListFilter,
      loadMoreApListNodes,
      renderOpModeApLists,
      drawMeshNodeIcon,
      selectRouterRole,
      toggleOpModeRoleSelector,
      switchApDetailTab,
      setOpModeRoleSelectorExpanded,
      applyRoleRestrictions,
      renderRoleConfigPanel,
      toggleRoleRoaming,
      triggerMeshJoinNow,
      updateBridgeVlanSetting,
      toggleBridgeStp,
      toggleBridgeVlanFiltering,
      getRoleDisplayLabel,
      getDisabledPagesForRole,
      rebootRemoteAp,
      switchRemoteApToRouterMode,
      removeOfflineAp,
      validateApIpModalInputs,
      validateRepeaterStaticInputs,
      validateOpModeStaticInputs,
      validateRemApSystemInputs
    });
  }
}
