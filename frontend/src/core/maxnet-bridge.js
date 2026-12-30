// MAXNET Router OS — maxnet-bridge
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.
/* ==============================================================================
   MAXNET CONTROLLER WINDOW BRIDGE
   Exposes all verified controller functions to global window for HTML event handlers
   ============================================================================== */
import {
  submitLogin,
  logoutSession,
  hideLogoutConfirm,
  showExitConfirmModal,
  switchTab,
  toggleTheme,
  setThemeMode,
  toggleSettingsMenu,
  toggleNotificationCenter,
  toggleCyberGlow,
  toggleDenseMode,
  toggleLiteMode,
  toggleHideScrollbars,
  setAccentColor,
  toggleMultiModeSwitch,
  saveHwGpioMap,
  resetHwGpioMap,
  testHwGpioPin,
  stopHwGpioTest,
  runAdvancedLocalBench,
  loadAdvBenchStatus,
  onAdvBenchTargetChange,
  setAdvBenchMode,
  setAdvBenchScope,
  setAdvBenchSource,
  toggleAdvBenchSeries,
  toggleAdvIperf3Server,
  installAdvIperf3,
  fetchKernelTuning,
  applyKernelTuning,
  runKernelMemoryAction,
  toggleHapticFeedback,
  toggleAutoRefresh,
  openSettingModal,
  closeSettingModal,
  saveSettingModal,
  openSettingPage,
  handleSettingsBack,
  filterSettingsSearch,
  clearSettingsSearch,
  toggleAccordion,
  onModalOverlayClick,
  resetTopologyZoom,
  fitTopologyToScreen,
  zoomTopology,
  closeTopoNodeDetail,
  openTopoNodeClientPage,
  openTopoNodeSettings,
  closeTopoJsonModal,
  copyTopoJsonToClipboard,
  applyImportedTopoJson,
  openExportTopologyModal,
  openImportTopologyModal,
  closeTopoEvidenceModal,
  resetTopologyLayersConfig,
  autoMapNetworkTopology,
  syncRealClientsToTopology,
  toggleAnimFlow,
  switchAdbSubView,
  fetchAdbSmsPage,
  filterAdbSmsPage,
  closeAdbSmsModal,
  fetchAdbCallsPage,
  filterAdbCallsPage,
  closeAdbCallLogsModal,
  fetchAdbContactsPage,
  filterAdbContactsPage,
  closeAdbContactsModal,
  captureAdbScreenshot,
  closeAdbScreenshotModal,
  runDeviceWake,
  runDeviceSleep,
  runDeviceReboot,
  runDeviceAirplane,
  togglePhoneTorch,
  volumePhone,
  enableWirelessAdb,
  toggleAdbUsbTethering,
  loadUsbVbusStatus,
  toggleUsbVbusPower,
  copyAdbSerial,
  openImportAdbKeysModal,
  closeImportAdbKeysModal,
  exportAdbKeys,
  handleAdbKeyFileUpload,
  toggleSelectAllAdbDevices,
  submitImportAdbKeys,
  loadUsbWanConfig,
  openEditUsbDeviceModal,
  openUsbDeviceRecovery,
  selectUsbTetherProto,
  toggleUsbProtoSelector,
  setUsbProtoSelectorExpanded,
  saveUsbWanConfig,
  saveWanPriority,
  assignDeviceWanPin,
  removeDeviceWanPin,
  restartNetworkAndMultilink,
  scheduleNetworkAutoSave,
  saveSecurityPolicy,
  saveWanInterfaceConfig,
  loadWanInterfaceConfig,
  toggleDhcpControls,
  toggleIpv6Master,
  saveWebhooksConfig,
  testWebhookProvider,
  loadPppoeConfig,
  togglePppoeClient,
  togglePppoeServer,
  toggleSmbService,
  copySmbPath,
  saveSmbCredentials,
  resetSmbDefaultPassword,
  toggleDufsService,
  openDufsPortal,
  onDufsPathModalChange,
  selectDufsPathPreset,
  toggleDufsQrCreds,
  setDufsReadOnly,
  resetDufsDefaultAuth,
  disableDufsAuth,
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
  toggleDufsEndpointMenu,
  selectDufsEndpointRow,
  probeStoragePublicEndpoints,
  onSmbCredsExpandOpen,
  copySmbPassword,
  toggleTailscaleService,
  toggleVpnAutoBoot,
  startTailscaleWebLogin,
  logoutTailscale,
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
  runTailscaleNetcheck,
  copyTsAuthUrl,
  switchDiagTool,
  toggleDiagExecution,
  stopDiagExecution,
  generateSupportReport,
  downloadActiveSupportReport,
  shareActiveSupportReport,
  discardActiveSupportReport,
  toggleDiagRawLog,
  clearDiagResults,
  setPortScanMode,
  setDnsQueryType,
  confirmRebootRouter,
  showFactoryResetModal,
  closeFactoryResetModal,
  openFirmwareFlashModal,
  closeFirmwareFlashModal,
  openRamBootModal,
  closeRamBootModal,
  executeDirectRamBoot,
  startFirmwareFlash,
  executeFactoryReset,
  downloadBackupArchive,
  handleRestoreFileChosen,
  uploadRestoreArchive,
  clearDnsAndConntrack,
  toggleAutoUpdate,
  toggleBetaTesterChannel,
  closeBetaWarningModal,
  confirmBetaTesterEnable,
  closeBetaPinModal,
  submitBetaPin,
  checkLatestFirmwareUpdate,
  onManualFirmwareSelected,
  onManualFirmwareSigSelected,
  clearSelectedFirmwareFile,
  openManualFlashModal,
  executeManualUploadAndFlash,
  switchLogType,
  refreshLogViewer,
  downloadActiveLog,
  switchPackageTab,
  switchPkgCategoryFilter,
  quickSearchPackage,
  switchDiscoveredFilter,
  onSearchServices,
  clearServiceSearch,
  openServiceSortModal,
  setServiceSortMode,
  openServiceDetail,
  closeServiceDetail,
  toggleServicesLivePoll,
  controlDiscoveredService,
  installPackage,
  upgradePackage,
  uninstallPackage,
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
  closeSslHelpModal,
  onSearchClients,
  clearDhcpClientSearch,
  setClientSort,
  setDhcpFilterMode,
  openDhcpSortModal,
  showToast,
  apiFetch,
  fetchDeviceInfo,
  copyAboutSystemInfo,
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
  fetchAdbLiveTelemetry,
  fetchWifiConfig,
  fetchWifiClients,
  setWifiApFilter,
  wifiClientAction,
  renderWifiClients,
  loadSystemSettings,
  toggleSystemTimezoneMenu,
  filterSystemTimezoneOptions,
  selectSystemTimezone,
  applyCustomSystemTimezone,
  saveSystemSettingsPage,
  toggleScheduledAutoReboot,
  saveScheduledAutoRebootTime,
  saveWifiSettings,
  onToggleHe160,
  switchChannelAndEnableHe160,
  refreshWifi5DiagModal,
  scanNearbyWifi,
  connectToWifiNetwork,
  disconnectWifiWan,
  toggleWifiMasterPower,
  togglePasswordVisibility,
  fetchRepeaterStatus,
  toggleRepeaterEnabled,
  scanRepeaterWifi,
  openRepeaterConnectModal,
  closeRepeaterConnectModal,
  setRepeaterProto,
  toggleRepeaterAdvanced,
  openRepeaterHiddenNetworkModal,
  updateRepeaterManualSecurity,
  submitRepeaterConnect,
  disconnectRepeaterWifi,
  retryLastRepeaterConnect,
  refreshOperationModeBadge,
  loadOperationModePage,
  loadMeshNetworkPage,
  setApListSearch,
  setApListFilter,
  loadMoreApListNodes,
  renderOpModeApLists,
  drawMeshNodeIcon,
  selectRouterRole,
  stageRouterRole,
  confirmStagedRouterRole,
  toggleRepeaterScannerPanel,
  setOpModeLanDraftMode,
  onOpModeLanInput,
  discardOpModeLanDraft,
  saveOpModeLanDraft,
  toggleOpModeRoleSelector,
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
  refreshOpModeDiscovery,
  openOpModeSwitchModal,
  closeOpModeSwitchModal,
  openOpModeRepeaterAction,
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
  rebootRemoteAp,
  switchRemoteApToRouterMode,
  removeOfflineAp,
  fetchHwGesturesConfig,
  toggleHwLedAuto,
  openDhcpHistoryModal,
  closeDhcpHistoryModal,
  clearDhcpHistoryLedger,
  clearAllNotifications,
  deleteNotification,
  loadNotificationsPage,
  confirmOpenPortUrl,
  sendTerminalKey,
  initWebUiSettingsPage,
  toggleNotificationTrigger,
  loadNotificationTriggers,
  openNotificationSettingsModal,
  closeNotificationSettingsModal,
  renderTopologyOperationsLegend,
  openNotificationDetail,
  copyNotifProof,
  exportNotifIncident,
  toggleSnoozeEvent,
  setNotifFilter,
  clearNotifSearch,
  expandNotifTopSearch,
  toggleNotifMoreMenu,
  closeNotifMoreMenu,
  collapseNotifTopSearch,
  openTopologySettingsFromCanvas,
  toggleTopoMoreMenu,
  closeTopoMoreMenu,
  onTopoDevSearch,
  setTopoDevFilter,
  expandTopoTopSearch,
  collapseTopoTopSearch,
  applyTopoStylePreset,
  resetTopologyPrefsDefaults,
  renderNotificationsFeed,
  undoDeleteNotification,
  promptClearAllNotifications,
  closeNotifClearConfirm,
  confirmClearAllNotifications,
  closeNotifDetailModal,
  markAllNotificationsRead,
  toggleMainPageDisplayPicker,
  selectMainPageMode,
  applyMainPageMode,
  renderObservatoryClients,
  setObsView,
  setObsRange,
  setObsMetric,
  setObsDevFilter,
  renderObsLiveTable,
  renderObsDevicesView,
  openObsDeviceModal,
  closeObsDeviceModal,
  focusGlobeCountry,
  openObsDeviceDetail,
  goBackFromObsDeviceDetail,
  openObsFlowDetail,
  goBackFromObsFlowDetail,
  loadDhcpDeviceActivity,
  submitDeviceBlockForm,
  toggleDeviceBlockRule,
  deleteDeviceBlockRule,
  prefillDeviceBlockDomain,
  fetchAdblockSettings,
  toggleAdblockMaster,
  toggleAdblockPreset,
  updateAdblockLists,
  addAdblockDomain,
  removeAdblockDomain,
  unblockDomainFromHistory,
  startSettingsTrafficPoll,
  stopSettingsTrafficPoll,
  startSettingsObsPoll,
  stopSettingsObsPoll,
  setSettingsObsRange,
  focusSettingsGlobeCountry,
  setGlobeViewMode,
  toggleGlobeLivePause,
  toggleGlobeAutoRotate,
  zoomGlobeIn,
  zoomGlobeOut,
  resetGlobeMapView,
  setGlobeTimeRange,
  setGlobeCountrySort,
  toggleGlobeCountrySearch,
  togglePinGlobeCountry,
  renderSettingsGlobeView,
  filterTrafficByCountry,
  switchTrafficSubTab,
  openSettingsSiteDetail,
  fetchSettingsSitesOnce,
  setDnsStatusFilter,
  quickBlockDomainFromDns,
  setTrafficInsightsRange,
  setTrafficRankTarget,
  setTrafficRankMetric,
  exportTrafficData,
  toggleTrafficDomainGroup,
  renderSettingsTrafficList,
  expandTrafficTopSearch,
  collapseTrafficTopSearch,
  expandDhcpTopSearch,
  collapseDhcpTopSearch,
  expandSvcTopSearch,
  collapseSvcTopSearch,
  expandPkgTopSearch,
  collapsePkgTopSearch,
  fetchDaypartSettings,
  switchDaypartTab,
  openDaypartEditor,
  closeDaypartEditor,
  requestCloseDaypartEditor,
  discardDaypartEditorChanges,
  isDaypartDraftDirty,
  syncDaypartDraftInputs,
  renderDaypartEditor,
  setDaypartDraftMode,
  applyDaypartSchedulePreset,
  applyDaypartSitePreset,
  setDaypartDraftMsg,
  setDaypartDraftGreeting,
  toggleDpAuthPassVis,
  setDaypartPageMode,
  insertDaypartPlaceholder,
  resetDaypartCustomHTML,
  previewDaypartBlockPage,
  toggleDaypartSettingsMenu,
  closeDaypartSettingsMenu,
  selectDaypartAttemptDevice,
  closeDaypartAttemptDevice,
  syncDpHtmlHighlight,
  setDaypartStep,
  nextDaypartStep,
  openDaypartRandMacModal,
  setDaypartSpeedPreset,
  setDaypartDataPreset,
  onDaypartDataInput,
  switchDmDetailTab,
  renderDmDeviceAttempts,
  startDhcpClientsLivePoll,
  stopDhcpClientsLivePoll,
  renderDmDefaultProfileBanner,
  openDmNewDeviceDefaultModal,
  toggleDefaultNewDeviceProfile,
  clearDefaultNewDeviceProfiles,
  confirmDeleteCurrentDaypartTemplate,
  confirmDeleteDaypartProfileById,
  dpProfileTypeMeta,
  dpProfileShortSummary,
  setPkgStoreCat,
  setPkgInstCat,
  setSvcCatFilter,
  toggleSysInfoMoreMenu,
  closeSysInfoMoreMenu,
  startHealthHistoryPoll,
  stopHealthHistoryPoll,
  refreshDeviceAndHealth,
  switchDeviceHwTab,
  showRouterTransitionModal,
  updateRouterTransitionModal,
  closeRouterTransitionModal,
  waitForRouterAndRedirect,
  notifyRouterConnectionLost,
  notifyRouterConnectionRestored,
  dismissRouterTransitionModal,
  retryRouterTransition,
  connectCustomRouterHost,
  setHealthHistoryRange,
  toggleHealthSeries,
  fetchHealthHistory,
  runProtectionScan,
  dropRouterRamCaches,
  exportHealthHistoryJson,
  clearHealthHistory,
  fetchHardwareInfoPanel,
  startHardwarePoll,
  stopHardwarePoll,
  setHwHistoryRange,
  toggleHwRailSeries,
  ackHardwareOutage,
  clearHardwarePowerLog,
  getMaxnetLoaderHtml,
  getMaxnetLoadErrorHtml,
  setGroupLoadingState,
  toggleDhcpMoreMenu,
  closeDhcpMoreMenu,
  toggleDmDetailMoreMenu,
  closeDmDetailMoreMenu,
  openDhcpSubView,
  closeDhcpSubView,
  setDmNetSchedMode,
  toggleDmNetSchedDay,
  applyDmInternetTempBlock,
  saveDmInternetSchedule,
  clearDmInternetSchedule,
  stepDeviceQuotaLimit,
  loadDeviceQuotaCard,
  saveDeviceQuotaFromDetail,
  resetDeviceQuotaFromDetail,
  toggleDeviceInternetFromDetail,
  loadDeviceDaypartSection,
  toggleDeviceDaypartTemplate,
  openDmAddTemplateModal,
  queryThisDeviceInDiagnostics,
  scanDevicePortsInDiagnostics,
  addTemplateToDevice,
  toggleDeviceTemplateEnabled,
  removeTemplateFromDevice,
  openDaypartFromDevice,
  toggleDmSiteSchedEditor,
  toggleDmSiteEditDay,
  saveDmSiteRuleSchedule,
  toggleDmSiteAddSched,
  toggleDmSiteAddDay,
  toggleDhcpShowOffline,
  toggleDhcpGroupStatus,
  toggleDhcpAutoRefresh,
  openDeviceTrafficInSettings,
  loadDeviceOpenPorts,
  loadDeviceBlockControls,
  addDeviceSiteBlockFromDetail,
  toggleDeviceSiteBlockRule,
  removeDeviceSiteBlockFromDetail,
  saveDeviceBlockMessageFromDetail,
  toggleDaypartDraftDay,
  addDaypartDraftDomain,
  removeDaypartDraftDomain,
  toggleDaypartDraftDevice,
  addDaypartManualDevice,
  saveDaypartTemplate,
  toggleDaypartMaster,
  toggleDaypartHTTPSPage,
  openDaypartCAModal,
  toggleDaypartTemplate,
  deleteDaypartTemplate,
  clearDaypartLogs,
  confirmRestoreDefaultTemplates,
  restoreDefaultDaypartTemplates,
  clearActiveDetectionBlocks,
  addDaypartDetectDomain,
  removeDaypartDetectDomain,
  applyDaypartDetectPreset,
  setDaypartDetectDuration,
  refreshDmDeviceAttempts,
  openDeviceCountryOnMap,
  switchWifiSubTab,
  openTrafficSortFilterModal,
  closeTrafficSortFilterModal,
  setTrafficSortOption,
  setTrafficProtoFilter,
  applyTrafficSortFilter,
  resetTrafficSortFilter,
  openSettingsFlowDetail,
  closeSettingsFlowDetail
} from './maxnet-engine.js';

// Helper aliases and inline handler adapters
function filterAdbSms(val) {
  if (typeof filterAdbSmsPage === 'function') filterAdbSmsPage(val);
}

function filterAdbContacts(val) {
  if (typeof filterAdbContactsPage === 'function') filterAdbContactsPage(val);
}

function showNotificationToast(msg, isError) {
  if (typeof showToast === 'function') showToast(msg, isError ? 'error' : 'info');
}

async function powerCycleUsbHub() {
  if (typeof showToast === 'function') showToast('Power cycling USB hub (VBUS reset)...', 'warning');
  try {
    const res = await apiFetch('/cgi-bin/usb_wan?action=power_cycle', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (data && data.status === 'ok') {
      if (typeof loadUsbVbusStatus === 'function') loadUsbVbusStatus();
      [1500, 4500].forEach(ms => setTimeout(() => {
        if (window._currentSettingPage === 'acc-usb-wan' && typeof window.loadUsbWanConfig === 'function') {
          window.loadUsbWanConfig({ silent: true });
        }
      }, ms));
      if (typeof showToast === 'function') showToast(data.message || 'USB Hub power cycled successfully!', 'success');
    } else {
      if (typeof showToast === 'function') showToast((data && data.message) || 'USB power cycle failed', 'error');
    }
  } catch (e) {
    if (typeof showToast === 'function') showToast('USB power cycle failed: ' + (e.message || 'error'), 'error');
  }
}

if (typeof window !== 'undefined') {
  // Global token injection for all CGI requests
  if (window.fetch) {
    const rawFetch = window.fetch;
    window.fetch = function(input, init) {
      let opts = init || {};
      const token = localStorage.getItem('maxnet_token');
      if (token && typeof input === 'string' && input.includes('/cgi-bin/')) {
        const headers = new Headers(opts.headers || {});
        if (!headers.has('Authorization')) {
          headers.set('Authorization', 'Bearer ' + token);
        }
        if (!headers.has('X-Session-Token')) {
          headers.set('X-Session-Token', token);
        }
        opts = { ...opts, headers };
      }
      return rawFetch.call(this, input, opts);
    };
  }

  // Explicit window property assignments for high performance & legacy compatibility
  window.submitLogin = submitLogin;
  window.logoutSession = logoutSession;
  window.hideLogoutConfirm = hideLogoutConfirm;
  window.showExitConfirmModal = showExitConfirmModal;
  window.switchTab = switchTab;
  window.toggleTheme = toggleTheme;
  window.setThemeMode = setThemeMode;
  window.toggleSettingsMenu = toggleSettingsMenu;
  window.toggleNotificationCenter = toggleNotificationCenter;
  window.toggleCyberGlow = toggleCyberGlow;
  window.toggleDenseMode = toggleDenseMode;
  window.toggleLiteMode = toggleLiteMode;
  window.toggleHideScrollbars = toggleHideScrollbars;
  window.setAccentColor = setAccentColor;
  window.toggleMultiModeSwitch = toggleMultiModeSwitch;
  window.saveHwGpioMap = saveHwGpioMap;
  window.resetHwGpioMap = resetHwGpioMap;
  window.testHwGpioPin = testHwGpioPin;
  window.stopHwGpioTest = stopHwGpioTest;
  window.runAdvancedLocalBench = runAdvancedLocalBench;
  window.loadAdvBenchStatus = loadAdvBenchStatus;
  window.onAdvBenchTargetChange = onAdvBenchTargetChange;
  window.setAdvBenchMode = setAdvBenchMode;
  window.setAdvBenchScope = setAdvBenchScope;
  window.setAdvBenchSource = setAdvBenchSource;
  window.toggleAdvBenchSeries = toggleAdvBenchSeries;
  window.toggleAdvIperf3Server = toggleAdvIperf3Server;
  window.installAdvIperf3 = installAdvIperf3;
  window.fetchKernelTuning = fetchKernelTuning;
  window.applyKernelTuning = applyKernelTuning;
  window.runKernelMemoryAction = runKernelMemoryAction;
  window.toggleHapticFeedback = toggleHapticFeedback;
  window.toggleAutoRefresh = toggleAutoRefresh;
  window.openSettingModal = openSettingModal;
  window.closeSettingModal = closeSettingModal;
  window.saveSettingModal = saveSettingModal;
  window.openSettingPage = openSettingPage;
  window.handleSettingsBack = handleSettingsBack;
  window.filterSettingsSearch = filterSettingsSearch;
  window.clearSettingsSearch = clearSettingsSearch;
  window.toggleAccordion = toggleAccordion;
  window.onModalOverlayClick = onModalOverlayClick;
  window.resetTopologyZoom = resetTopologyZoom;
  window.fitTopologyToScreen = fitTopologyToScreen;
  window.zoomTopology = zoomTopology;
  window.closeTopoNodeDetail = closeTopoNodeDetail;
  window.openTopoNodeClientPage = openTopoNodeClientPage;
  window.openTopoNodeSettings = openTopoNodeSettings;
  window.closeTopoJsonModal = closeTopoJsonModal;
  window.copyTopoJsonToClipboard = copyTopoJsonToClipboard;
  window.applyImportedTopoJson = applyImportedTopoJson;
  window.openExportTopologyModal = openExportTopologyModal;
  window.openImportTopologyModal = openImportTopologyModal;
  window.closeTopoEvidenceModal = closeTopoEvidenceModal;
  window.resetTopologyLayersConfig = resetTopologyLayersConfig;
  window.autoMapNetworkTopology = autoMapNetworkTopology;
  window.toggleAnimFlow = toggleAnimFlow;
  window.switchAdbSubView = switchAdbSubView;
  window.fetchAdbSmsPage = fetchAdbSmsPage;
  window.filterAdbSmsPage = filterAdbSmsPage;
  window.closeAdbSmsModal = closeAdbSmsModal;
  window.fetchAdbCallsPage = fetchAdbCallsPage;
  window.filterAdbCallsPage = filterAdbCallsPage;
  window.closeAdbCallLogsModal = closeAdbCallLogsModal;
  window.fetchAdbContactsPage = fetchAdbContactsPage;
  window.filterAdbContactsPage = filterAdbContactsPage;
  window.closeAdbContactsModal = closeAdbContactsModal;
  window.captureAdbScreenshot = captureAdbScreenshot;
  window.closeAdbScreenshotModal = closeAdbScreenshotModal;
  window.runDeviceWake = runDeviceWake;
  window.runDeviceSleep = runDeviceSleep;
  window.runDeviceReboot = runDeviceReboot;
  window.runDeviceAirplane = runDeviceAirplane;
  window.togglePhoneTorch = togglePhoneTorch;
  window.volumePhone = volumePhone;
  window.enableWirelessAdb = enableWirelessAdb;
  window.copyAdbSerial = copyAdbSerial;
  window.openImportAdbKeysModal = openImportAdbKeysModal;
  window.closeImportAdbKeysModal = closeImportAdbKeysModal;
  window.exportAdbKeys = exportAdbKeys;
  window.handleAdbKeyFileUpload = handleAdbKeyFileUpload;
  window.toggleSelectAllAdbDevices = toggleSelectAllAdbDevices;
  window.submitImportAdbKeys = submitImportAdbKeys;
  window.loadUsbWanConfig = loadUsbWanConfig;
  window.openEditUsbDeviceModal = openEditUsbDeviceModal;
  window.openUsbDeviceRecovery = openUsbDeviceRecovery;
  window.selectUsbTetherProto = selectUsbTetherProto;
  window.toggleUsbProtoSelector = toggleUsbProtoSelector;
  window.setUsbProtoSelectorExpanded = setUsbProtoSelectorExpanded;
  window.saveUsbWanConfig = saveUsbWanConfig;
  window.saveWanPriority = saveWanPriority;
  window.assignDeviceWanPin = assignDeviceWanPin;
  window.removeDeviceWanPin = removeDeviceWanPin;
  window.restartNetworkAndMultilink = restartNetworkAndMultilink;
  window.scheduleNetworkAutoSave = scheduleNetworkAutoSave;
  window.saveSecurityPolicy = saveSecurityPolicy;
  window.saveWanInterfaceConfig = saveWanInterfaceConfig;
  window.loadWanInterfaceConfig = loadWanInterfaceConfig;
  window.toggleDhcpControls = toggleDhcpControls;
  window.toggleIpv6Master = toggleIpv6Master;
  window.saveWebhooksConfig = saveWebhooksConfig;
  window.testWebhookProvider = testWebhookProvider;
  window.loadPppoeConfig = loadPppoeConfig;
  window.togglePppoeClient = togglePppoeClient;
  window.togglePppoeServer = togglePppoeServer;
  window.toggleSmbService = toggleSmbService;
  window.copySmbPath = copySmbPath;
  window.saveSmbCredentials = saveSmbCredentials;
  window.resetSmbDefaultPassword = resetSmbDefaultPassword;
  window.toggleDufsService = toggleDufsService;
  window.openDufsPortal = openDufsPortal;
  window.onDufsPathModalChange = onDufsPathModalChange;
  window.selectDufsPathPreset = selectDufsPathPreset;
  window.toggleDufsQrCreds = toggleDufsQrCreds;
  window.setDufsReadOnly = setDufsReadOnly;
  window.resetDufsDefaultAuth = resetDufsDefaultAuth;
  window.disableDufsAuth = disableDufsAuth;
  window.copyModalSecretValue = copyModalSecretValue;
  window.toggleModalSecretVisibility = toggleModalSecretVisibility;
  window.toggleStorageExpandPanel = toggleStorageExpandPanel;
  window.toggleSecretInputEye = toggleSecretInputEye;
  window.onDufsPathExpandOpen = onDufsPathExpandOpen;
  window.onDufsPathInlineChange = onDufsPathInlineChange;
  window.selectDufsPathInlinePreset = selectDufsPathInlinePreset;
  window.saveInlineDufsPath = saveInlineDufsPath;
  window.onDufsPermCheckboxChange = onDufsPermCheckboxChange;
  window.onDufsCredsExpandOpen = onDufsCredsExpandOpen;
  window.saveInlineDufsAuth = saveInlineDufsAuth;
  window.copyDufsPassword = copyDufsPassword;
  window.copyDufsQuickLoginUrl = copyDufsQuickLoginUrl;
  window.copyDufsUrlWithCreds = copyDufsUrlWithCreds;
  window.toggleDufsEndpointMenu = toggleDufsEndpointMenu;
  window.selectDufsEndpointRow = selectDufsEndpointRow;
  window.probeStoragePublicEndpoints = probeStoragePublicEndpoints;
  window.onSmbCredsExpandOpen = onSmbCredsExpandOpen;
  window.copySmbPassword = copySmbPassword;
  window.toggleTailscaleService = toggleTailscaleService;
  window.toggleVpnAutoBoot = toggleVpnAutoBoot;
  window.startTailscaleWebLogin = startTailscaleWebLogin;
  window.logoutTailscale = logoutTailscale;
  window.restartTailscale = restartTailscale;
  window.applyTailscalePrefs = applyTailscalePrefs;
  window.selectTsSubnetPrefixPreset = selectTsSubnetPrefixPreset;
  window.onTsCustomRoutesInput = onTsCustomRoutesInput;
  window.selectTsExitNodeChoice = selectTsExitNodeChoice;
  window.selectTsNetfilterChoice = selectTsNetfilterChoice;
  window.selectTsAddRoutePrefix = selectTsAddRoutePrefix;
  window.onTsAddRouteInput = onTsAddRouteInput;
  window.quickSwitchTsPrefix = quickSwitchTsPrefix;
  window.removeTsCustomRoute = removeTsCustomRoute;
  window.runTailscaleNetcheck = runTailscaleNetcheck;
  window.copyTsAuthUrl = copyTsAuthUrl;
  window.switchDiagTool = switchDiagTool;
  window.toggleDiagExecution = toggleDiagExecution;
  window.stopDiagExecution = stopDiagExecution;
  window.generateSupportReport = generateSupportReport;
  window.downloadActiveSupportReport = downloadActiveSupportReport;
  window.shareActiveSupportReport = shareActiveSupportReport;
  window.discardActiveSupportReport = discardActiveSupportReport;
  window.toggleDiagRawLog = toggleDiagRawLog;
  window.clearDiagResults = clearDiagResults;
  window.setPortScanMode = setPortScanMode;
  window.setDnsQueryType = setDnsQueryType;
  window.confirmRebootRouter = confirmRebootRouter;
  window.showFactoryResetModal = showFactoryResetModal;
  window.closeFactoryResetModal = closeFactoryResetModal;
  window.openFirmwareFlashModal = openFirmwareFlashModal;
  window.closeFirmwareFlashModal = closeFirmwareFlashModal;
  window.openRamBootModal = openRamBootModal;
  window.closeRamBootModal = closeRamBootModal;
  window.executeDirectRamBoot = executeDirectRamBoot;
  window.startFirmwareFlash = startFirmwareFlash;
  window.executeFactoryReset = executeFactoryReset;
  window.downloadBackupArchive = downloadBackupArchive;
  window.handleRestoreFileChosen = handleRestoreFileChosen;
  window.uploadRestoreArchive = uploadRestoreArchive;
  window.clearDnsAndConntrack = clearDnsAndConntrack;
  window.toggleAutoUpdate = toggleAutoUpdate;
  window.checkLatestFirmwareUpdate = checkLatestFirmwareUpdate;
  window.switchLogType = switchLogType;
  window.refreshLogViewer = refreshLogViewer;
  window.downloadActiveLog = downloadActiveLog;
  window.switchPackageTab = switchPackageTab;
  window.switchPkgCategoryFilter = switchPkgCategoryFilter;
  window.quickSearchPackage = quickSearchPackage;
  window.switchDiscoveredFilter = switchDiscoveredFilter;
  window.onSearchServices = onSearchServices;
  window.clearServiceSearch = clearServiceSearch;
  window.openServiceSortModal = openServiceSortModal;
  window.setServiceSortMode = setServiceSortMode;
  window.openServiceDetail = openServiceDetail;
  window.closeServiceDetail = closeServiceDetail;
  window.toggleServicesLivePoll = toggleServicesLivePoll;
  window.controlDiscoveredService = controlDiscoveredService;
  window.installPackage = installPackage;
  window.upgradePackage = upgradePackage;
  window.uninstallPackage = uninstallPackage;
  window.handlePackageSearchInput = handlePackageSearchInput;
  window.clearPackageSearch = clearPackageSearch;
  window.openPackageDetailModal = openPackageDetailModal;
  window.openPkgSubView = openPkgSubView;
  window.closePkgSubView = closePkgSubView;
  window.syncPkgViewFromHash = syncPkgViewFromHash;
  window.onSearchInstalledPackages = onSearchInstalledPackages;
  window.clearInstalledPkgSearch = clearInstalledPkgSearch;
  window.runInlinePkgUpdate = runInlinePkgUpdate;
  window.runInlinePkgUpgrade = runInlinePkgUpgrade;
  window.toggleDhcpIndicatorTooltip = toggleDhcpIndicatorTooltip;
  window.closeDhcpIndicatorTooltip = closeDhcpIndicatorTooltip;
  window.updatePackageRepositories = updatePackageRepositories;
  window.closeSslHelpModal = closeSslHelpModal;
  window.onSearchClients = onSearchClients;
  window.clearDhcpClientSearch = clearDhcpClientSearch;
  window.setClientSort = setClientSort;
  window.setDhcpFilterMode = setDhcpFilterMode;
  window.openDhcpSortModal = openDhcpSortModal;
  window.showToast = showToast;
  window.apiFetch = apiFetch;
  window.fetchDeviceInfo = fetchDeviceInfo;
  window.copyAboutSystemInfo = copyAboutSystemInfo;
  window.closeBetaPinModal = closeBetaPinModal;
  window.submitBetaPin = submitBetaPin;
  window.refreshVpnHubStates = refreshVpnHubStates;
  window.handleVpnHubCardClick = handleVpnHubCardClick;
  window.installVpnSuitePkg = installVpnSuitePkg;
  window.fetchCloudflareConfig = fetchCloudflareConfig;
  window.toggleCloudflareEnabled = toggleCloudflareEnabled;
  window.selectCloudflareMode = selectCloudflareMode;
  window.controlCloudflare = controlCloudflare;
  window.copyCloudflareQuickUrl = copyCloudflareQuickUrl;
  window.openCloudflareQuickUrl = openCloudflareQuickUrl;
  window.onCfDashUrlInput = onCfDashUrlInput;
  window.fetchV2rayConfig = fetchV2rayConfig;
  window.selectV2rayMode = selectV2rayMode;
  window.toggleV2rayEnabled = toggleV2rayEnabled;
  window.toggleV2rayLanProxy = toggleV2rayLanProxy;
  window.toggleV2rayAutoFailover = toggleV2rayAutoFailover;
  window.saveV2rayFailoverInterval = saveV2rayFailoverInterval;
  window.triggerV2rayFailoverNow = triggerV2rayFailoverNow;
  window.checkV2rayLiveIp = checkV2rayLiveIp;
  window.testV2raySubNodesBatch = testV2raySubNodesBatch;
  window.renderV2raySubNodesList = renderV2raySubNodesList;
  window.saveV2raySafetyOrRotate = saveV2raySafetyOrRotate;
  window.setV2raySubFilter = setV2raySubFilter;
  window.renderV2raySubPageList = renderV2raySubPageList;
  window.testSingleV2rayNode = testSingleV2rayNode;
  window.openV2rayNodeExport = openV2rayNodeExport;
  window.fetchV2raySubscription = fetchV2raySubscription;
  window.refreshSavedV2raySub = refreshSavedV2raySub;
  window.selectV2raySubNode = selectV2raySubNode;
  window.startV2rayCameraScan = startV2rayCameraScan;
  window.stopV2rayCameraScan = stopV2rayCameraScan;
  window.scanV2rayQrImage = scanV2rayQrImage;
  window.regenerateV2rayUuid = regenerateV2rayUuid;
  window.copyV2rayShareUri = copyV2rayShareUri;
  window.fetchTailscale = fetchTailscale;
  window.fetchAdbLiveTelemetry = fetchAdbLiveTelemetry;
  window.filterAdbSms = filterAdbSms;
  window.filterAdbContacts = filterAdbContacts;
  window.showNotificationToast = showNotificationToast;
  window.powerCycleUsbHub = powerCycleUsbHub;
  window.toggleAdbUsbTethering = toggleAdbUsbTethering;
  window.loadUsbVbusStatus = loadUsbVbusStatus;
  window.toggleUsbVbusPower = toggleUsbVbusPower;
  window.fetchWifiConfig = fetchWifiConfig;
  window.fetchWifiClients = fetchWifiClients;
  window.setWifiApFilter = setWifiApFilter;
  window.wifiClientAction = wifiClientAction;
  window.renderWifiClients = renderWifiClients;
  window.loadSystemSettings = loadSystemSettings;
  window.toggleSystemTimezoneMenu = toggleSystemTimezoneMenu;
  window.filterSystemTimezoneOptions = filterSystemTimezoneOptions;
  window.selectSystemTimezone = selectSystemTimezone;
  window.applyCustomSystemTimezone = applyCustomSystemTimezone;
  window.saveSystemSettingsPage = saveSystemSettingsPage;
  window.toggleScheduledAutoReboot = toggleScheduledAutoReboot;
  window.saveScheduledAutoRebootTime = saveScheduledAutoRebootTime;
  window.saveWifiSettings = saveWifiSettings;
  window.onToggleHe160 = onToggleHe160;
  window.switchChannelAndEnableHe160 = switchChannelAndEnableHe160;
  window.refreshWifi5DiagModal = refreshWifi5DiagModal;
  window.scanNearbyWifi = scanNearbyWifi;
  window.connectToWifiNetwork = connectToWifiNetwork;
  window.disconnectWifiWan = disconnectWifiWan;
  window.toggleWifiMasterPower = toggleWifiMasterPower;
  window.togglePasswordVisibility = togglePasswordVisibility;
  window.fetchRepeaterStatus = fetchRepeaterStatus;
  window.toggleRepeaterEnabled = toggleRepeaterEnabled;
  window.scanRepeaterWifi = scanRepeaterWifi;
  window.openRepeaterConnectModal = openRepeaterConnectModal;
  window.closeRepeaterConnectModal = closeRepeaterConnectModal;
  window.setRepeaterProto = setRepeaterProto;
  window.toggleRepeaterAdvanced = toggleRepeaterAdvanced;
  window.openRepeaterHiddenNetworkModal = openRepeaterHiddenNetworkModal;
  window.updateRepeaterManualSecurity = updateRepeaterManualSecurity;
  window.submitRepeaterConnect = submitRepeaterConnect;
  window.disconnectRepeaterWifi = disconnectRepeaterWifi;
  window.retryLastRepeaterConnect = retryLastRepeaterConnect;
  window.refreshOperationModeBadge = refreshOperationModeBadge;
  window.loadOperationModePage = loadOperationModePage;
  window.loadMeshNetworkPage = loadMeshNetworkPage;
  window.setApListSearch = setApListSearch;
  window.setApListFilter = setApListFilter;
  window.loadMoreApListNodes = loadMoreApListNodes;
  window.renderOpModeApLists = renderOpModeApLists;
  window.drawMeshNodeIcon = drawMeshNodeIcon;
  window.selectRouterRole = selectRouterRole;
  window.stageRouterRole = stageRouterRole;
  window.confirmStagedRouterRole = confirmStagedRouterRole;
  window.toggleRepeaterScannerPanel = toggleRepeaterScannerPanel;
  window.setOpModeLanDraftMode = setOpModeLanDraftMode;
  window.onOpModeLanInput = onOpModeLanInput;
  window.discardOpModeLanDraft = discardOpModeLanDraft;
  window.saveOpModeLanDraft = saveOpModeLanDraft;
  window.toggleOpModeRoleSelector = toggleOpModeRoleSelector;
  window.setOpModeRoleSelectorExpanded = setOpModeRoleSelectorExpanded;
  window.applyRoleRestrictions = applyRoleRestrictions;
  window.renderRoleConfigPanel = renderRoleConfigPanel;
  window.toggleRoleRoaming = toggleRoleRoaming;
  window.triggerMeshJoinNow = triggerMeshJoinNow;
  window.updateBridgeVlanSetting = updateBridgeVlanSetting;
  window.toggleBridgeStp = toggleBridgeStp;
  window.toggleBridgeVlanFiltering = toggleBridgeVlanFiltering;
  window.getRoleDisplayLabel = getRoleDisplayLabel;
  window.getDisabledPagesForRole = getDisabledPagesForRole;
  window.refreshOpModeDiscovery = refreshOpModeDiscovery;
  window.openOpModeSwitchModal = openOpModeSwitchModal;
  window.closeOpModeSwitchModal = closeOpModeSwitchModal;
  window.openOpModeRepeaterAction = openOpModeRepeaterAction;
  window.setModalApIpType = setModalApIpType;
  window.setOpModeApIpType = setOpModeApIpType;
  window.submitOpModeSwitch = submitOpModeSwitch;
  window.setLocalApIpType = setLocalApIpType;
  window.applyLocalApIpSettings = applyLocalApIpSettings;
  window.toggleMainAutoSyncWifi = toggleMainAutoSyncWifi;
  window.resyncMeshAps = resyncMeshAps;
  window.openApRemoteConfigModal = openApRemoteConfigModal;
  window.closeApRemoteConfigModal = closeApRemoteConfigModal;
  window.toggleApRemoteWifiOverride = toggleApRemoteWifiOverride;
  window.toggleRemCustomWifi = toggleRemCustomWifi;
  window.saveRemoteApWifiPatch = saveRemoteApWifiPatch;
  window.saveRemoteApSystemPatch = saveRemoteApSystemPatch;
  window.setModalRemNodeIpType = setModalRemNodeIpType;
  window.copyMainWifiToRemoteModal = copyMainWifiToRemoteModal;
  window.saveRemoteApWifi = saveRemoteApWifi;
  window.saveRemoteApSystem = saveRemoteApSystem;
  window.syncMainWifiToSingleAp = syncMainWifiToSingleAp;
  window.rebootRemoteAp = rebootRemoteAp;
  window.switchRemoteApToRouterMode = switchRemoteApToRouterMode;
  window.removeOfflineAp = removeOfflineAp;
  window.fetchHwGesturesConfig = fetchHwGesturesConfig;
  window.toggleHwLedAuto = toggleHwLedAuto;
  window.openDhcpHistoryModal = openDhcpHistoryModal;
  window.closeDhcpHistoryModal = closeDhcpHistoryModal;
  window.clearDhcpHistoryLedger = clearDhcpHistoryLedger;
  window.clearAllNotifications = clearAllNotifications;
  window.deleteNotification = deleteNotification;
  window.loadNotificationsPage = loadNotificationsPage;
  window.confirmOpenPortUrl = confirmOpenPortUrl;
  window.sendTerminalKey = sendTerminalKey;
  window.initWebUiSettingsPage = initWebUiSettingsPage;
  window.toggleNotificationTrigger = toggleNotificationTrigger;
  window.loadNotificationTriggers = loadNotificationTriggers;
  window.openNotificationSettingsModal = openNotificationSettingsModal;
  window.closeNotificationSettingsModal = closeNotificationSettingsModal;
  window.renderTopologyOperationsLegend = renderTopologyOperationsLegend;
  window.openNotificationDetail = openNotificationDetail;
  window.copyNotifProof = copyNotifProof;
  window.exportNotifIncident = exportNotifIncident;
  window.toggleSnoozeEvent = toggleSnoozeEvent;
  window.setNotifFilter = setNotifFilter;
  window.clearNotifSearch = clearNotifSearch;
  window.expandNotifTopSearch = expandNotifTopSearch;
  window.toggleNotifMoreMenu = toggleNotifMoreMenu;
  window.closeNotifMoreMenu = closeNotifMoreMenu;
  window.collapseNotifTopSearch = collapseNotifTopSearch;
  window.openTopologySettingsFromCanvas = openTopologySettingsFromCanvas;
  window.toggleTopoMoreMenu = toggleTopoMoreMenu;
  window.closeTopoMoreMenu = closeTopoMoreMenu;
  window.onTopoDevSearch = onTopoDevSearch;
  window.setTopoDevFilter = setTopoDevFilter;
  window.expandTopoTopSearch = expandTopoTopSearch;
  window.collapseTopoTopSearch = collapseTopoTopSearch;
  window.applyTopoStylePreset = applyTopoStylePreset;
  window.resetTopologyPrefsDefaults = resetTopologyPrefsDefaults;
  window.renderNotificationsFeed = renderNotificationsFeed;
  window.undoDeleteNotification = undoDeleteNotification;
  window.promptClearAllNotifications = promptClearAllNotifications;
  window.closeNotifClearConfirm = closeNotifClearConfirm;
  window.confirmClearAllNotifications = confirmClearAllNotifications;
  window.closeNotifDetailModal = closeNotifDetailModal;
  window.markAllNotificationsRead = markAllNotificationsRead;
  window.toggleMainPageDisplayPicker = toggleMainPageDisplayPicker;
  window.selectMainPageMode = selectMainPageMode;
  window.applyMainPageMode = applyMainPageMode;
  window.renderObservatoryClients = renderObservatoryClients;
  window.setObsView = setObsView;
  window.setObsRange = setObsRange;
  window.setObsMetric = setObsMetric;
  window.setObsDevFilter = setObsDevFilter;
  window.renderObsLiveTable = renderObsLiveTable;
  window.renderObsDevicesView = renderObsDevicesView;
  window.openObsDeviceModal = openObsDeviceModal;
  window.closeObsDeviceModal = closeObsDeviceModal;
  window.focusGlobeCountry = focusGlobeCountry;
  window.openObsDeviceDetail = openObsDeviceDetail;
  window.goBackFromObsDeviceDetail = goBackFromObsDeviceDetail;
  window.openObsFlowDetail = openObsFlowDetail;
  window.goBackFromObsFlowDetail = goBackFromObsFlowDetail;
  window.loadDhcpDeviceActivity = loadDhcpDeviceActivity;
  window.submitDeviceBlockForm = submitDeviceBlockForm;
  window.toggleDeviceBlockRule = toggleDeviceBlockRule;
  window.deleteDeviceBlockRule = deleteDeviceBlockRule;
  window.prefillDeviceBlockDomain = prefillDeviceBlockDomain;
  window.fetchAdblockSettings = fetchAdblockSettings;
  window.toggleAdblockMaster = toggleAdblockMaster;
  window.toggleAdblockPreset = toggleAdblockPreset;
  window.updateAdblockLists = updateAdblockLists;
  window.addAdblockDomain = addAdblockDomain;
  window.removeAdblockDomain = removeAdblockDomain;
  window.unblockDomainFromHistory = unblockDomainFromHistory;
  window.startSettingsTrafficPoll = startSettingsTrafficPoll;
  window.stopSettingsTrafficPoll = stopSettingsTrafficPoll;
  window.startSettingsObsPoll = startSettingsObsPoll;
  window.stopSettingsObsPoll = stopSettingsObsPoll;
  window.setSettingsObsRange = setSettingsObsRange;
  window.focusSettingsGlobeCountry = focusSettingsGlobeCountry;
  window.setGlobeViewMode = setGlobeViewMode;
  window.toggleGlobeLivePause = toggleGlobeLivePause;
  window.toggleGlobeAutoRotate = toggleGlobeAutoRotate;
  window.zoomGlobeIn = zoomGlobeIn;
  window.zoomGlobeOut = zoomGlobeOut;
  window.resetGlobeMapView = resetGlobeMapView;
  window.setGlobeTimeRange = setGlobeTimeRange;
  window.setGlobeCountrySort = setGlobeCountrySort;
  window.toggleGlobeCountrySearch = toggleGlobeCountrySearch;
  window.togglePinGlobeCountry = togglePinGlobeCountry;
  window.renderSettingsGlobeView = renderSettingsGlobeView;
  window.filterTrafficByCountry = filterTrafficByCountry;
  window.switchTrafficSubTab = switchTrafficSubTab;
  window.openSettingsSiteDetail = openSettingsSiteDetail;
  window.fetchSettingsSitesOnce = fetchSettingsSitesOnce;
  window.setDnsStatusFilter = setDnsStatusFilter;
  window.quickBlockDomainFromDns = quickBlockDomainFromDns;
  window.setTrafficInsightsRange = setTrafficInsightsRange;
  window.setTrafficRankTarget = setTrafficRankTarget;
  window.setTrafficRankMetric = setTrafficRankMetric;
  window.exportTrafficData = exportTrafficData;
  window.toggleTrafficDomainGroup = toggleTrafficDomainGroup;
  window.renderSettingsTrafficList = renderSettingsTrafficList;
  window.expandTrafficTopSearch = expandTrafficTopSearch;
  window.collapseTrafficTopSearch = collapseTrafficTopSearch;
  window.expandDhcpTopSearch = expandDhcpTopSearch;
  window.collapseDhcpTopSearch = collapseDhcpTopSearch;
  window.expandSvcTopSearch = expandSvcTopSearch;
  window.collapseSvcTopSearch = collapseSvcTopSearch;
  window.expandPkgTopSearch = expandPkgTopSearch;
  window.collapsePkgTopSearch = collapsePkgTopSearch;
  window.fetchDaypartSettings = fetchDaypartSettings;
  window.switchDaypartTab = switchDaypartTab;
  window.openDaypartEditor = openDaypartEditor;
  window.closeDaypartEditor = closeDaypartEditor;
  window.requestCloseDaypartEditor = requestCloseDaypartEditor;
  window.discardDaypartEditorChanges = discardDaypartEditorChanges;
  window.isDaypartDraftDirty = isDaypartDraftDirty;
  window.syncDaypartDraftInputs = syncDaypartDraftInputs;
  window.renderDaypartEditor = renderDaypartEditor;
  window.setDaypartDraftMode = setDaypartDraftMode;
  window.applyDaypartSchedulePreset = applyDaypartSchedulePreset;
  window.applyDaypartSitePreset = applyDaypartSitePreset;
  window.setDaypartDraftMsg = setDaypartDraftMsg;
  window.setDaypartDraftGreeting = setDaypartDraftGreeting;
  window.toggleDpAuthPassVis = toggleDpAuthPassVis;
  window.setDaypartPageMode = setDaypartPageMode;
  window.insertDaypartPlaceholder = insertDaypartPlaceholder;
  window.resetDaypartCustomHTML = resetDaypartCustomHTML;
  window.previewDaypartBlockPage = previewDaypartBlockPage;
  window.toggleDaypartSettingsMenu = toggleDaypartSettingsMenu;
  window.closeDaypartSettingsMenu = closeDaypartSettingsMenu;
  window.selectDaypartAttemptDevice = selectDaypartAttemptDevice;
  window.closeDaypartAttemptDevice = closeDaypartAttemptDevice;
  window.syncDpHtmlHighlight = syncDpHtmlHighlight;
  window.setDaypartStep = setDaypartStep;
  window.nextDaypartStep = nextDaypartStep;
  window.openDaypartRandMacModal = openDaypartRandMacModal;
  window.setDaypartSpeedPreset = setDaypartSpeedPreset;
  window.setDaypartDataPreset = setDaypartDataPreset;
  window.onDaypartDataInput = onDaypartDataInput;
  window.switchDmDetailTab = switchDmDetailTab;
  window.renderDmDeviceAttempts = renderDmDeviceAttempts;
  window.startDhcpClientsLivePoll = startDhcpClientsLivePoll;
  window.stopDhcpClientsLivePoll = stopDhcpClientsLivePoll;
  window.renderDmDefaultProfileBanner = renderDmDefaultProfileBanner;
  window.openDmNewDeviceDefaultModal = openDmNewDeviceDefaultModal;
  window.toggleDefaultNewDeviceProfile = toggleDefaultNewDeviceProfile;
  window.clearDefaultNewDeviceProfiles = clearDefaultNewDeviceProfiles;
  window.confirmDeleteCurrentDaypartTemplate = confirmDeleteCurrentDaypartTemplate;
  window.confirmDeleteDaypartProfileById = confirmDeleteDaypartProfileById;
  window.dpProfileTypeMeta = dpProfileTypeMeta;
  window.dpProfileShortSummary = dpProfileShortSummary;
  window.setPkgStoreCat = setPkgStoreCat;
  window.setPkgInstCat = setPkgInstCat;
  window.setSvcCatFilter = setSvcCatFilter;
  window.toggleSysInfoMoreMenu = toggleSysInfoMoreMenu;
  window.closeSysInfoMoreMenu = closeSysInfoMoreMenu;
  window.startHealthHistoryPoll = startHealthHistoryPoll;
  window.stopHealthHistoryPoll = stopHealthHistoryPoll;
  window.refreshDeviceAndHealth = refreshDeviceAndHealth;
  window.switchDeviceHwTab = switchDeviceHwTab;
  window.showRouterTransitionModal = showRouterTransitionModal;
  window.updateRouterTransitionModal = updateRouterTransitionModal;
  window.closeRouterTransitionModal = closeRouterTransitionModal;
  window.waitForRouterAndRedirect = waitForRouterAndRedirect;
  window.notifyRouterConnectionLost = notifyRouterConnectionLost;
  window.notifyRouterConnectionRestored = notifyRouterConnectionRestored;
  window.dismissRouterTransitionModal = dismissRouterTransitionModal;
  window.retryRouterTransition = retryRouterTransition;
  window.connectCustomRouterHost = connectCustomRouterHost;
  window.setHealthHistoryRange = setHealthHistoryRange;
  window.toggleHealthSeries = toggleHealthSeries;
  window.fetchHealthHistory = fetchHealthHistory;
  window.runProtectionScan = runProtectionScan;
  window.dropRouterRamCaches = dropRouterRamCaches;
  window.exportHealthHistoryJson = exportHealthHistoryJson;
  window.clearHealthHistory = clearHealthHistory;
  window.fetchHardwareInfoPanel = fetchHardwareInfoPanel;
  window.startHardwarePoll = startHardwarePoll;
  window.stopHardwarePoll = stopHardwarePoll;
  window.setHwHistoryRange = setHwHistoryRange;
  window.toggleHwRailSeries = toggleHwRailSeries;
  window.ackHardwareOutage = ackHardwareOutage;
  window.clearHardwarePowerLog = clearHardwarePowerLog;
  window.getMaxnetLoaderHtml = getMaxnetLoaderHtml;
  window.getMaxnetLoadErrorHtml = getMaxnetLoadErrorHtml;
  window.setGroupLoadingState = setGroupLoadingState;
  window.toggleDhcpMoreMenu = toggleDhcpMoreMenu;
  window.closeDhcpMoreMenu = closeDhcpMoreMenu;
  window.toggleDmDetailMoreMenu = toggleDmDetailMoreMenu;
  window.closeDmDetailMoreMenu = closeDmDetailMoreMenu;
  window.openDhcpSubView = openDhcpSubView;
  window.closeDhcpSubView = closeDhcpSubView;
  window.setDmNetSchedMode = setDmNetSchedMode;
  window.toggleDmNetSchedDay = toggleDmNetSchedDay;
  window.applyDmInternetTempBlock = applyDmInternetTempBlock;
  window.saveDmInternetSchedule = saveDmInternetSchedule;
  window.clearDmInternetSchedule = clearDmInternetSchedule;
  window.stepDeviceQuotaLimit = stepDeviceQuotaLimit;
  window.loadDeviceQuotaCard = loadDeviceQuotaCard;
  window.saveDeviceQuotaFromDetail = saveDeviceQuotaFromDetail;
  window.resetDeviceQuotaFromDetail = resetDeviceQuotaFromDetail;
  window.toggleDeviceInternetFromDetail = toggleDeviceInternetFromDetail;
  window.loadDeviceDaypartSection = loadDeviceDaypartSection;
  window.toggleDeviceDaypartTemplate = toggleDeviceDaypartTemplate;
  window.openDmAddTemplateModal = openDmAddTemplateModal;
  window.queryThisDeviceInDiagnostics = queryThisDeviceInDiagnostics;
  window.scanDevicePortsInDiagnostics = scanDevicePortsInDiagnostics;
  window.addTemplateToDevice = addTemplateToDevice;
  window.toggleDeviceTemplateEnabled = toggleDeviceTemplateEnabled;
  window.removeTemplateFromDevice = removeTemplateFromDevice;
  window.openDaypartFromDevice = openDaypartFromDevice;
  window.toggleDmSiteSchedEditor = toggleDmSiteSchedEditor;
  window.toggleDmSiteEditDay = toggleDmSiteEditDay;
  window.saveDmSiteRuleSchedule = saveDmSiteRuleSchedule;
  window.toggleDmSiteAddSched = toggleDmSiteAddSched;
  window.toggleDmSiteAddDay = toggleDmSiteAddDay;
  window.toggleDhcpShowOffline = toggleDhcpShowOffline;
  window.toggleDhcpGroupStatus = toggleDhcpGroupStatus;
  window.toggleDhcpAutoRefresh = toggleDhcpAutoRefresh;
  window.openDeviceTrafficInSettings = openDeviceTrafficInSettings;
  window.loadDeviceOpenPorts = loadDeviceOpenPorts;
  window.loadDeviceBlockControls = loadDeviceBlockControls;
  window.addDeviceSiteBlockFromDetail = addDeviceSiteBlockFromDetail;
  window.toggleDeviceSiteBlockRule = toggleDeviceSiteBlockRule;
  window.removeDeviceSiteBlockFromDetail = removeDeviceSiteBlockFromDetail;
  window.saveDeviceBlockMessageFromDetail = saveDeviceBlockMessageFromDetail;
  window.toggleDaypartDraftDay = toggleDaypartDraftDay;
  window.addDaypartDraftDomain = addDaypartDraftDomain;
  window.removeDaypartDraftDomain = removeDaypartDraftDomain;
  window.toggleDaypartDraftDevice = toggleDaypartDraftDevice;
  window.addDaypartManualDevice = addDaypartManualDevice;
  window.saveDaypartTemplate = saveDaypartTemplate;
  window.toggleDaypartMaster = toggleDaypartMaster;
  window.toggleDaypartHTTPSPage = toggleDaypartHTTPSPage;
  window.openDaypartCAModal = openDaypartCAModal;
  window.toggleDaypartTemplate = toggleDaypartTemplate;
  window.deleteDaypartTemplate = deleteDaypartTemplate;
  window.clearDaypartLogs = clearDaypartLogs;
  window.confirmRestoreDefaultTemplates = confirmRestoreDefaultTemplates;
  window.restoreDefaultDaypartTemplates = restoreDefaultDaypartTemplates;
  window.clearActiveDetectionBlocks = clearActiveDetectionBlocks;
  window.addDaypartDetectDomain = addDaypartDetectDomain;
  window.removeDaypartDetectDomain = removeDaypartDetectDomain;
  window.applyDaypartDetectPreset = applyDaypartDetectPreset;
  window.setDaypartDetectDuration = setDaypartDetectDuration;
  window.refreshDmDeviceAttempts = refreshDmDeviceAttempts;
  window.openDeviceCountryOnMap = openDeviceCountryOnMap;
  window.switchWifiSubTab = switchWifiSubTab;
  window.openTrafficSortFilterModal = openTrafficSortFilterModal;
  window.closeTrafficSortFilterModal = closeTrafficSortFilterModal;
  window.setTrafficSortOption = setTrafficSortOption;
  window.setTrafficProtoFilter = setTrafficProtoFilter;
  window.applyTrafficSortFilter = applyTrafficSortFilter;
  window.resetTrafficSortFilter = resetTrafficSortFilter;
  window.openSettingsFlowDetail = openSettingsFlowDetail;
  window.closeSettingsFlowDetail = closeSettingsFlowDetail;

  // Mass object assign
  Object.assign(window, {
    confirmOpenPortUrl,
    sendTerminalKey,
    initWebUiSettingsPage,
    toggleNotificationTrigger,
    loadNotificationTriggers,
    fetchRepeaterStatus,
    toggleRepeaterEnabled,
    scanRepeaterWifi,
    openRepeaterConnectModal,
    closeRepeaterConnectModal,
    openRepeaterHiddenNetworkModal,
    updateRepeaterManualSecurity,
    submitRepeaterConnect,
    disconnectRepeaterWifi,
    retryLastRepeaterConnect,
    refreshOperationModeBadge,
    loadOperationModePage,
    loadMeshNetworkPage,
    setApListSearch,
    setApListFilter,
    loadMoreApListNodes,
    renderOpModeApLists,
    drawMeshNodeIcon,
    selectRouterRole,
    stageRouterRole,
    confirmStagedRouterRole,
    toggleRepeaterScannerPanel,
    setOpModeLanDraftMode,
    onOpModeLanInput,
    discardOpModeLanDraft,
    saveOpModeLanDraft,
    toggleOpModeRoleSelector,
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
    refreshOpModeDiscovery,
    openOpModeSwitchModal,
    closeOpModeSwitchModal,
    openOpModeRepeaterAction,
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
    rebootRemoteAp,
    switchRemoteApToRouterMode,
    removeOfflineAp,
    fetchHwGesturesConfig,
    toggleHwLedAuto,
    openDhcpHistoryModal,
    closeDhcpHistoryModal,
    clearDhcpHistoryLedger,
    clearAllNotifications,
    deleteNotification,
    loadNotificationsPage,
    fetchWifiConfig,
    fetchWifiClients,
    setWifiApFilter,
    wifiClientAction,
    renderWifiClients,
    loadSystemSettings,
    toggleSystemTimezoneMenu,
    filterSystemTimezoneOptions,
    selectSystemTimezone,
    applyCustomSystemTimezone,
    saveSystemSettingsPage,
    toggleScheduledAutoReboot,
    saveScheduledAutoRebootTime,
    saveWifiSettings,
    onToggleHe160,
    switchChannelAndEnableHe160,
    refreshWifi5DiagModal,
    scanNearbyWifi,
    connectToWifiNetwork,
    disconnectWifiWan,
    toggleWifiMasterPower,
    togglePasswordVisibility,
    submitLogin,
    logoutSession,
    hideLogoutConfirm,
  showExitConfirmModal,
    switchTab,
    toggleTheme,
    setThemeMode,
    toggleSettingsMenu,
    toggleNotificationCenter,
    toggleCyberGlow,
    toggleDenseMode,
    toggleLiteMode,
    toggleHideScrollbars,
    setAccentColor,
    toggleMultiModeSwitch,
    saveHwGpioMap,
    resetHwGpioMap,
    testHwGpioPin,
    stopHwGpioTest,
    runAdvancedLocalBench,
    loadAdvBenchStatus,
    onAdvBenchTargetChange,
    setAdvBenchMode,
  setAdvBenchScope,
  setAdvBenchSource,
    toggleAdvBenchSeries,
    toggleAdvIperf3Server,
    installAdvIperf3,
    fetchKernelTuning,
    applyKernelTuning,
    runKernelMemoryAction,
    toggleHapticFeedback,
    toggleAutoRefresh,
    openSettingModal,
    closeSettingModal,
    saveSettingModal,
    openSettingPage,
    handleSettingsBack,
    filterSettingsSearch,
    clearSettingsSearch,
    toggleAccordion,
    onModalOverlayClick,
    resetTopologyZoom,
    fitTopologyToScreen,
    zoomTopology,
    closeTopoNodeDetail,
    openTopoNodeClientPage,
    openTopoNodeSettings,
    closeTopoJsonModal,
    copyTopoJsonToClipboard,
    applyImportedTopoJson,
    openExportTopologyModal,
    openImportTopologyModal,
    closeTopoEvidenceModal,
    resetTopologyLayersConfig,
    autoMapNetworkTopology,
    toggleAnimFlow,
    switchAdbSubView,
    fetchAdbSmsPage,
    filterAdbSmsPage,
    closeAdbSmsModal,
    fetchAdbCallsPage,
    filterAdbCallsPage,
    closeAdbCallLogsModal,
    fetchAdbContactsPage,
    filterAdbContactsPage,
    closeAdbContactsModal,
    captureAdbScreenshot,
    closeAdbScreenshotModal,
    runDeviceWake,
    runDeviceSleep,
    runDeviceReboot,
    runDeviceAirplane,
    togglePhoneTorch,
    volumePhone,
    enableWirelessAdb,
    copyAdbSerial,
    openImportAdbKeysModal,
    closeImportAdbKeysModal,
    exportAdbKeys,
    handleAdbKeyFileUpload,
    submitImportAdbKeys,
    loadUsbWanConfig,
    openEditUsbDeviceModal,
    openUsbDeviceRecovery,
    selectUsbTetherProto,
    toggleUsbProtoSelector,
    setUsbProtoSelectorExpanded,
    saveUsbWanConfig,
    saveWanPriority,
    assignDeviceWanPin,
    removeDeviceWanPin,
    restartNetworkAndMultilink,
    scheduleNetworkAutoSave,
    saveSecurityPolicy,
    saveWanInterfaceConfig,
    loadWanInterfaceConfig,
    toggleDhcpControls,
    toggleIpv6Master,
    saveWebhooksConfig,
    testWebhookProvider,
    loadPppoeConfig,
    togglePppoeClient,
    togglePppoeServer,
    toggleSmbService,
    copySmbPath,
    saveSmbCredentials,
    resetSmbDefaultPassword,
    toggleDufsService,
    openDufsPortal,
    onDufsPathModalChange,
    selectDufsPathPreset,
    toggleDufsQrCreds,
    setDufsReadOnly,
    resetDufsDefaultAuth,
    disableDufsAuth,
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
    toggleDufsEndpointMenu,
    selectDufsEndpointRow,
    probeStoragePublicEndpoints,
    onSmbCredsExpandOpen,
    copySmbPassword,
    toggleTailscaleService,
  toggleVpnAutoBoot,
    startTailscaleWebLogin,
    logoutTailscale,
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
    runTailscaleNetcheck,
    copyTsAuthUrl,
    switchDiagTool,
    toggleDiagExecution,
    stopDiagExecution,
    generateSupportReport,
    downloadActiveSupportReport,
    shareActiveSupportReport,
    discardActiveSupportReport,
    toggleDiagRawLog,
    clearDiagResults,
    setPortScanMode,
    setDnsQueryType,
    confirmRebootRouter,
    showFactoryResetModal,
    closeFactoryResetModal,
    executeFactoryReset,
    downloadBackupArchive,
    handleRestoreFileChosen,
    uploadRestoreArchive,
    clearDnsAndConntrack,
    toggleAutoUpdate,
    checkLatestFirmwareUpdate,
    onManualFirmwareSelected,
    onManualFirmwareSigSelected,
    clearSelectedFirmwareFile,
    openManualFlashModal,
    executeManualUploadAndFlash,
    switchLogType,
    refreshLogViewer,
    downloadActiveLog,
    switchPackageTab,
    switchPkgCategoryFilter,
    quickSearchPackage,
    switchDiscoveredFilter,
    onSearchServices,
    clearServiceSearch,
    openServiceSortModal,
    setServiceSortMode,
    openServiceDetail,
    closeServiceDetail,
    toggleServicesLivePoll,
    controlDiscoveredService,
    installPackage,
    upgradePackage,
    uninstallPackage,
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
    closeSslHelpModal,
    onSearchClients,
    clearDhcpClientSearch,
    setClientSort,
    setDhcpFilterMode,
    openDhcpSortModal,
    showToast,
    apiFetch,
    fetchDeviceInfo,
    copyAboutSystemInfo,
    closeBetaPinModal,
    submitBetaPin,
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
    fetchAdbLiveTelemetry,
    filterAdbSms,
    filterAdbContacts,
    showNotificationToast,
    powerCycleUsbHub,
    toggleAdbUsbTethering,
    loadUsbVbusStatus,
    toggleUsbVbusPower
  });
}

export {
  submitLogin,
  logoutSession,
  hideLogoutConfirm,
  showExitConfirmModal,
  switchTab,
  toggleTheme,
  setThemeMode,
  toggleSettingsMenu,
  toggleNotificationCenter,
  toggleCyberGlow,
  toggleDenseMode,
  toggleLiteMode,
  toggleHideScrollbars,
  setAccentColor,
  toggleMultiModeSwitch,
  saveHwGpioMap,
  resetHwGpioMap,
  testHwGpioPin,
  stopHwGpioTest,
  runAdvancedLocalBench,
  loadAdvBenchStatus,
  onAdvBenchTargetChange,
  setAdvBenchMode,
  setAdvBenchScope,
  setAdvBenchSource,
  toggleAdvBenchSeries,
  toggleAdvIperf3Server,
  installAdvIperf3,
  fetchKernelTuning,
  applyKernelTuning,
  runKernelMemoryAction,
  toggleHapticFeedback,
  toggleAutoRefresh,
  openSettingModal,
  closeSettingModal,
  saveSettingModal,
  openSettingPage,
  handleSettingsBack,
  filterSettingsSearch,
  clearSettingsSearch,
  toggleAccordion,
  onModalOverlayClick,
  resetTopologyZoom,
  fitTopologyToScreen,
  zoomTopology,
  closeTopoNodeDetail,
  openTopoNodeClientPage,
  openTopoNodeSettings,
  closeTopoJsonModal,
  copyTopoJsonToClipboard,
  applyImportedTopoJson,
  openExportTopologyModal,
  openImportTopologyModal,
  closeTopoEvidenceModal,
  resetTopologyLayersConfig,
  autoMapNetworkTopology,
  syncRealClientsToTopology,
  toggleAnimFlow,
  switchAdbSubView,
  fetchAdbSmsPage,
  filterAdbSmsPage,
  closeAdbSmsModal,
  fetchAdbCallsPage,
  filterAdbCallsPage,
  closeAdbCallLogsModal,
  fetchAdbContactsPage,
  filterAdbContactsPage,
  closeAdbContactsModal,
  captureAdbScreenshot,
  closeAdbScreenshotModal,
  runDeviceWake,
  runDeviceSleep,
  runDeviceReboot,
  runDeviceAirplane,
  togglePhoneTorch,
  volumePhone,
  enableWirelessAdb,
  toggleAdbUsbTethering,
  loadUsbVbusStatus,
  toggleUsbVbusPower,
  copyAdbSerial,
  openImportAdbKeysModal,
  closeImportAdbKeysModal,
  exportAdbKeys,
  handleAdbKeyFileUpload,
  toggleSelectAllAdbDevices,
  submitImportAdbKeys,
  loadUsbWanConfig,
  openEditUsbDeviceModal,
  openUsbDeviceRecovery,
  selectUsbTetherProto,
  toggleUsbProtoSelector,
  setUsbProtoSelectorExpanded,
  saveUsbWanConfig,
  saveWanPriority,
  assignDeviceWanPin,
  removeDeviceWanPin,
  restartNetworkAndMultilink,
  scheduleNetworkAutoSave,
  saveSecurityPolicy,
  saveWanInterfaceConfig,
  loadWanInterfaceConfig,
  toggleDhcpControls,
  toggleIpv6Master,
  saveWebhooksConfig,
  testWebhookProvider,
  loadPppoeConfig,
  togglePppoeClient,
  togglePppoeServer,
  toggleSmbService,
  copySmbPath,
  saveSmbCredentials,
  resetSmbDefaultPassword,
  toggleDufsService,
  openDufsPortal,
  onDufsPathModalChange,
  selectDufsPathPreset,
  toggleDufsQrCreds,
  setDufsReadOnly,
  resetDufsDefaultAuth,
  disableDufsAuth,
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
  toggleDufsEndpointMenu,
  selectDufsEndpointRow,
  probeStoragePublicEndpoints,
  onSmbCredsExpandOpen,
  copySmbPassword,
  toggleTailscaleService,
  toggleVpnAutoBoot,
  startTailscaleWebLogin,
  logoutTailscale,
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
  runTailscaleNetcheck,
  copyTsAuthUrl,
  switchDiagTool,
  toggleDiagExecution,
  stopDiagExecution,
  generateSupportReport,
  downloadActiveSupportReport,
  shareActiveSupportReport,
  discardActiveSupportReport,
  toggleDiagRawLog,
  clearDiagResults,
  setPortScanMode,
  setDnsQueryType,
  confirmRebootRouter,
  showFactoryResetModal,
  closeFactoryResetModal,
  openFirmwareFlashModal,
  closeFirmwareFlashModal,
  openRamBootModal,
  closeRamBootModal,
  executeDirectRamBoot,
  startFirmwareFlash,
  executeFactoryReset,
  downloadBackupArchive,
  handleRestoreFileChosen,
  uploadRestoreArchive,
  clearDnsAndConntrack,
  toggleAutoUpdate,
  toggleBetaTesterChannel,
  closeBetaWarningModal,
  confirmBetaTesterEnable,
  closeBetaPinModal,
  submitBetaPin,
  checkLatestFirmwareUpdate,
  onManualFirmwareSelected,
  onManualFirmwareSigSelected,
  clearSelectedFirmwareFile,
  openManualFlashModal,
  executeManualUploadAndFlash,
  switchLogType,
  refreshLogViewer,
  downloadActiveLog,
  switchPackageTab,
  switchPkgCategoryFilter,
  quickSearchPackage,
  switchDiscoveredFilter,
  onSearchServices,
  clearServiceSearch,
  openServiceSortModal,
  setServiceSortMode,
  openServiceDetail,
  closeServiceDetail,
  toggleServicesLivePoll,
  controlDiscoveredService,
  installPackage,
  upgradePackage,
  uninstallPackage,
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
  closeSslHelpModal,
  onSearchClients,
  clearDhcpClientSearch,
  setClientSort,
  setDhcpFilterMode,
  openDhcpSortModal,
  showToast,
  apiFetch,
  fetchDeviceInfo,
  copyAboutSystemInfo,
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
  fetchAdbLiveTelemetry,
  filterAdbSms,
  filterAdbContacts,
  showNotificationToast,
  powerCycleUsbHub,
  fetchWifiConfig,
  fetchWifiClients,
  setWifiApFilter,
  wifiClientAction,
  renderWifiClients,
  loadSystemSettings,
  toggleSystemTimezoneMenu,
  filterSystemTimezoneOptions,
  selectSystemTimezone,
  applyCustomSystemTimezone,
  saveSystemSettingsPage,
  toggleScheduledAutoReboot,
  saveScheduledAutoRebootTime,
  saveWifiSettings,
  onToggleHe160,
  switchChannelAndEnableHe160,
  refreshWifi5DiagModal,
  scanNearbyWifi,
  connectToWifiNetwork,
  disconnectWifiWan,
  toggleWifiMasterPower,
  togglePasswordVisibility,
  fetchRepeaterStatus,
  toggleRepeaterEnabled,
  scanRepeaterWifi,
  openRepeaterConnectModal,
  closeRepeaterConnectModal,
  setRepeaterProto,
  toggleRepeaterAdvanced,
  openRepeaterHiddenNetworkModal,
  updateRepeaterManualSecurity,
  submitRepeaterConnect,
  disconnectRepeaterWifi,
  retryLastRepeaterConnect,
  refreshOperationModeBadge,
  loadOperationModePage,
  loadMeshNetworkPage,
  setApListSearch,
  setApListFilter,
  loadMoreApListNodes,
  renderOpModeApLists,
  drawMeshNodeIcon,
  selectRouterRole,
  stageRouterRole,
  confirmStagedRouterRole,
  toggleRepeaterScannerPanel,
  setOpModeLanDraftMode,
  onOpModeLanInput,
  discardOpModeLanDraft,
  saveOpModeLanDraft,
  toggleOpModeRoleSelector,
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
  refreshOpModeDiscovery,
  openOpModeSwitchModal,
  closeOpModeSwitchModal,
  openOpModeRepeaterAction,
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
  rebootRemoteAp,
  switchRemoteApToRouterMode,
  removeOfflineAp,
  fetchHwGesturesConfig,
  toggleHwLedAuto,
  openDhcpHistoryModal,
  closeDhcpHistoryModal,
  clearDhcpHistoryLedger,
  clearAllNotifications,
  deleteNotification,
  loadNotificationsPage,
  confirmOpenPortUrl,
  sendTerminalKey,
  initWebUiSettingsPage,
  toggleNotificationTrigger,
  loadNotificationTriggers,
  openNotificationSettingsModal,
  closeNotificationSettingsModal,
  renderTopologyOperationsLegend,
  openNotificationDetail,
  copyNotifProof,
  exportNotifIncident,
  toggleSnoozeEvent,
  setNotifFilter,
  clearNotifSearch,
  expandNotifTopSearch,
  toggleNotifMoreMenu,
  closeNotifMoreMenu,
  collapseNotifTopSearch,
  openTopologySettingsFromCanvas,
  toggleTopoMoreMenu,
  closeTopoMoreMenu,
  onTopoDevSearch,
  setTopoDevFilter,
  expandTopoTopSearch,
  collapseTopoTopSearch,
  applyTopoStylePreset,
  resetTopologyPrefsDefaults,
  renderNotificationsFeed,
  undoDeleteNotification,
  promptClearAllNotifications,
  closeNotifClearConfirm,
  confirmClearAllNotifications,
  closeNotifDetailModal,
  markAllNotificationsRead,
  toggleMainPageDisplayPicker,
  selectMainPageMode,
  applyMainPageMode,
  renderObservatoryClients,
  setObsView,
  setObsRange,
  setObsMetric,
  setObsDevFilter,
  renderObsLiveTable,
  renderObsDevicesView,
  openObsDeviceModal,
  closeObsDeviceModal,
  focusGlobeCountry,
  openObsDeviceDetail,
  goBackFromObsDeviceDetail,
  openObsFlowDetail,
  goBackFromObsFlowDetail,
  loadDhcpDeviceActivity,
  submitDeviceBlockForm,
  toggleDeviceBlockRule,
  deleteDeviceBlockRule,
  prefillDeviceBlockDomain,
  fetchAdblockSettings,
  toggleAdblockMaster,
  toggleAdblockPreset,
  updateAdblockLists,
  addAdblockDomain,
  removeAdblockDomain,
  unblockDomainFromHistory,
  startSettingsTrafficPoll,
  stopSettingsTrafficPoll,
  startSettingsObsPoll,
  stopSettingsObsPoll,
  setSettingsObsRange,
  focusSettingsGlobeCountry,
  setGlobeViewMode,
  toggleGlobeLivePause,
  toggleGlobeAutoRotate,
  zoomGlobeIn,
  zoomGlobeOut,
  resetGlobeMapView,
  setGlobeTimeRange,
  setGlobeCountrySort,
  toggleGlobeCountrySearch,
  togglePinGlobeCountry,
  renderSettingsGlobeView,
  filterTrafficByCountry,
  switchTrafficSubTab,
  openSettingsSiteDetail,
  fetchSettingsSitesOnce,
  setDnsStatusFilter,
  quickBlockDomainFromDns,
  setTrafficInsightsRange,
  setTrafficRankTarget,
  setTrafficRankMetric,
  exportTrafficData,
  toggleTrafficDomainGroup,
  renderSettingsTrafficList,
  expandTrafficTopSearch,
  collapseTrafficTopSearch,
  expandDhcpTopSearch,
  collapseDhcpTopSearch,
  expandSvcTopSearch,
  collapseSvcTopSearch,
  expandPkgTopSearch,
  collapsePkgTopSearch,
  fetchDaypartSettings,
  switchDaypartTab,
  openDaypartEditor,
  closeDaypartEditor,
  requestCloseDaypartEditor,
  discardDaypartEditorChanges,
  isDaypartDraftDirty,
  syncDaypartDraftInputs,
  renderDaypartEditor,
  setDaypartDraftMode,
  applyDaypartSchedulePreset,
  applyDaypartSitePreset,
  setDaypartDraftMsg,
  setDaypartDraftGreeting,
  toggleDpAuthPassVis,
  setDaypartPageMode,
  insertDaypartPlaceholder,
  resetDaypartCustomHTML,
  previewDaypartBlockPage,
  toggleDaypartSettingsMenu,
  closeDaypartSettingsMenu,
  selectDaypartAttemptDevice,
  closeDaypartAttemptDevice,
  syncDpHtmlHighlight,
  setDaypartStep,
  nextDaypartStep,
  openDaypartRandMacModal,
  setDaypartSpeedPreset,
  setDaypartDataPreset,
  onDaypartDataInput,
  switchDmDetailTab,
  renderDmDeviceAttempts,
  startDhcpClientsLivePoll,
  stopDhcpClientsLivePoll,
  renderDmDefaultProfileBanner,
  openDmNewDeviceDefaultModal,
  toggleDefaultNewDeviceProfile,
  clearDefaultNewDeviceProfiles,
  confirmDeleteCurrentDaypartTemplate,
  confirmDeleteDaypartProfileById,
  dpProfileTypeMeta,
  dpProfileShortSummary,
  setPkgStoreCat,
  setPkgInstCat,
  setSvcCatFilter,
  toggleSysInfoMoreMenu,
  closeSysInfoMoreMenu,
  startHealthHistoryPoll,
  stopHealthHistoryPoll,
  refreshDeviceAndHealth,
  switchDeviceHwTab,
  showRouterTransitionModal,
  updateRouterTransitionModal,
  closeRouterTransitionModal,
  waitForRouterAndRedirect,
  notifyRouterConnectionLost,
  notifyRouterConnectionRestored,
  dismissRouterTransitionModal,
  retryRouterTransition,
  connectCustomRouterHost,
  setHealthHistoryRange,
  toggleHealthSeries,
  fetchHealthHistory,
  runProtectionScan,
  dropRouterRamCaches,
  exportHealthHistoryJson,
  clearHealthHistory,
  fetchHardwareInfoPanel,
  startHardwarePoll,
  stopHardwarePoll,
  setHwHistoryRange,
  toggleHwRailSeries,
  ackHardwareOutage,
  clearHardwarePowerLog,
  getMaxnetLoaderHtml,
  getMaxnetLoadErrorHtml,
  setGroupLoadingState,
  toggleDhcpMoreMenu,
  closeDhcpMoreMenu,
  toggleDmDetailMoreMenu,
  closeDmDetailMoreMenu,
  openDhcpSubView,
  closeDhcpSubView,
  setDmNetSchedMode,
  toggleDmNetSchedDay,
  applyDmInternetTempBlock,
  saveDmInternetSchedule,
  clearDmInternetSchedule,
  stepDeviceQuotaLimit,
  loadDeviceQuotaCard,
  saveDeviceQuotaFromDetail,
  resetDeviceQuotaFromDetail,
  toggleDeviceInternetFromDetail,
  loadDeviceDaypartSection,
  toggleDeviceDaypartTemplate,
  openDmAddTemplateModal,
  queryThisDeviceInDiagnostics,
  scanDevicePortsInDiagnostics,
  addTemplateToDevice,
  toggleDeviceTemplateEnabled,
  removeTemplateFromDevice,
  openDaypartFromDevice,
  toggleDmSiteSchedEditor,
  toggleDmSiteEditDay,
  saveDmSiteRuleSchedule,
  toggleDmSiteAddSched,
  toggleDmSiteAddDay,
  toggleDhcpShowOffline,
  toggleDhcpGroupStatus,
  toggleDhcpAutoRefresh,
  openDeviceTrafficInSettings,
  loadDeviceOpenPorts,
  loadDeviceBlockControls,
  addDeviceSiteBlockFromDetail,
  toggleDeviceSiteBlockRule,
  removeDeviceSiteBlockFromDetail,
  saveDeviceBlockMessageFromDetail,
  toggleDaypartDraftDay,
  addDaypartDraftDomain,
  removeDaypartDraftDomain,
  toggleDaypartDraftDevice,
  addDaypartManualDevice,
  saveDaypartTemplate,
  toggleDaypartMaster,
  toggleDaypartHTTPSPage,
  openDaypartCAModal,
  toggleDaypartTemplate,
  deleteDaypartTemplate,
  clearDaypartLogs,
  confirmRestoreDefaultTemplates,
  restoreDefaultDaypartTemplates,
  clearActiveDetectionBlocks,
  addDaypartDetectDomain,
  removeDaypartDetectDomain,
  applyDaypartDetectPreset,
  setDaypartDetectDuration,
  refreshDmDeviceAttempts,
  openDeviceCountryOnMap,
  switchWifiSubTab,
  openTrafficSortFilterModal,
  closeTrafficSortFilterModal,
  setTrafficSortOption,
  setTrafficProtoFilter,
  applyTrafficSortFilter,
  resetTrafficSortFilter,
  openSettingsFlowDetail,
  closeSettingsFlowDetail
};
