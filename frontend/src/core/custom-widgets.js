// MAXNET Router OS — custom-widgets
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.
// MaxNet Custom Home View Widget Engine (v6)
// - Auto-time Greeting Hero (auto Tailscale user name + optional custom name)
// - Clean Widget Styles (Card | Glass | None)
// - Center Move Grip on the selected widget (clean unselected Edit Mode)
// - Full premium card-style Setting Shortcuts (all 34 MaxNet settings)
// - Verified Open API widgets (Weather, UV, AQI, Sun, BTC/ETH/SOL, FX, HN Top, Quote, Fact, Advice, Holiday, Public IP, Custom JSON)
// - Export / Import layout JSON (maxnet-hv-timestamp.json)

(function () {
  const STORAGE_KEY = 'maxnet_custom_widgets_v9';
  const PREFS_KEY = 'maxnet_cw_prefs_v1';
  const VALID_BGS = ['card', 'glass', 'transparent'];
  const COLS = 12;
  const ROW_STEP = 20;
  const GAP = 12;
  const MOBILE_BP = 640;

  let _editMode = false;
  let _selectedUid = null;
  let _widgets = [];
  let _prefs = { showDots: true, defaultBg: 'card' };
  let _speedHist = [];
  let _cpuHist = [];
  let _pingHist = [];
  let _activeCat = 'All';
  let _searchQ = '';
  let _activeStyleUid = null;
  let _activeAbPanel = null;
  let _obsTimer = null;
  let _svcTimer = null;
  let _apiTimer = null;
  let _clockTimer = null;
  let _dragState = null;
  let _obsCache = null;
  let _svcCache = { cf: null, v2: null, ts: null, ab: null, game: null };
  let _apiCache = {};
  let _svcBusy = {};
  let _resizeTimer = null;
  let _wasMobile = null;
  let _routerSaveTimer = null;
  let _localDirty = false;
  let _lastHydrateAt = 0;
  let _routerRev = -1;
  let _revTimer = null;
  let _revBusy = false;
  let _revBackoffUntil = 0;
  let _obsFetchBusy = false;
  let _svcFetchBusy = false;
  let _tsUserFetchedAt = 0;

  const CATS = ['All', 'Hero & Time', 'Layout', 'Controls', 'Network', 'Speed', 'System', 'Devices', 'Wi-Fi', 'USB & ADB', 'Open API', 'Shortcuts'];

  const SHORTCUTS = [
    ['sc_home_view',   'Home View',   'acc-home-view',      '#38bdf8', '<rect x="3" y="3" width="18" height="18" rx="3"/><line x1="3" y1="15" x2="21" y2="15"/>'],
    ['sc_op_mode',     'Op Mode',     'acc-operation-mode', '#10b981', '<rect x="2" y="14" width="20" height="8" rx="2"/><path d="M15 10v4"/><path d="M17.8 7.2a4 4 0 0 0-5.6 0"/><path d="M20.6 4.3a8 8 0 0 0-11.2 0"/>'],
    ['sc_mesh',        'Mesh Nodes',  'acc-mesh-network',   '#a855f7', '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5V12M6.8 17.2L12 12l5.2 5.2"/>'],
    ['sc_network',     'LAN & WAN',   'acc-network',        '#3b82f6', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 15h6"/>'],
    ['sc_usb_wan',     'USB Tether',  'acc-usb-wan',        '#10b981', '<path d="M12 2v14"/><path d="m7 11 5 5 5-5"/><rect x="7" y="18" width="10" height="3" rx="1"/>'],
    ['sc_pppoe',       'PPPoE',       'acc-pppoe',          '#06b6d4', '<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>'],
    ['sc_gaming',      'Gaming',      'acc-gaming',         '#f43f5e', '<rect x="2" y="7" width="20" height="10" rx="5"/><path d="M6 12h4M8 10v4"/><circle cx="15" cy="11" r="1"/><circle cx="17.5" cy="13" r="1"/>'],
    ['sc_wifi',        'Wi-Fi',       'acc-wifi',           '#10b981', '<path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>'],
    ['sc_lan_clients', 'Devices',     'acc-lan-clients',    '#38bdf8', '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'],
    ['sc_adb',         'ADB Devices', 'acc-adb-device',     '#22c55e', '<rect x="7" y="2" width="10" height="20" rx="2"/><circle cx="12" cy="18" r="1"/>'],
    ['sc_traffic',     'Traffic',     'acc-live-traffic',   '#0ea5e9', '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>'],
    ['sc_sys_info',    'Health',      'acc-sys-info',       '#38bdf8', '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/>'],
    ['sc_tailscale',   'Tailscale',   'acc-tailscale',      '#a855f7', '<circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'],
    ['sc_security',    'Security',    'acc-security',       '#10b981', '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'],
    ['sc_firewall',    'Firewall',    'acc-firewall',       '#ef4444', '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/>'],
    ['sc_adblock',     'Ad Blocker',  'acc-adblock',        '#10b981', '<circle cx="12" cy="12" r="9"/><line x1="5.7" y1="5.7" x2="18.3" y2="18.3"/>'],
    ['sc_daypart',     'Rules',       'acc-daypart',        '#f59e0b', '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>'],
    ['sc_storage',     'Storage',     'acc-smb-storage',    '#06b6d4', '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>'],
    ['sc_services',    'Services',    'acc-services',       '#38bdf8', '<rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><circle cx="6" cy="6.5" r="1"/><circle cx="6" cy="17.5" r="1"/>'],
    ['sc_packages',    'Packages',    'acc-packages',       '#a855f7', '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><polyline points="3.3 7 12 12 20.7 7"/><line x1="12" y1="22" x2="12" y2="12"/>'],
    ['sc_notifs',      'Alerts',      'acc-notifications',  '#f59e0b', '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'],
    ['sc_webhooks',    'Webhooks',    'acc-webhooks',       '#3b82f6', '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'],
    ['sc_triggers',    'Triggers',    'acc-event-triggers', '#f97316', '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'],
    ['sc_webui',       'Interface',   'acc-webui',          '#ec4899', '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/>'],
    ['sc_hardware',    'Hardware',    'acc-led-hardware',   '#14b8a6', '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'],
    ['sc_time',        'Date & Time', 'acc-system-time',    '#38bdf8', '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'],
    ['sc_diagnostics', 'Diagnostics', 'acc-diagnostics',    '#f59e0b', '<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4"/><circle cx="12" cy="12" r="1.5"/>'],
    ['sc_logs',        'System Logs', 'acc-logs',           '#a855f7', '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>'],
    ['sc_terminal',    'Terminal',    'acc-terminal-cli',   '#06b6d4', '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>'],
    ['sc_firmware',    'Updates',     'acc-firmware',       '#10b981', '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'],
    ['sc_maintenance', 'Maintenance', 'acc-maintenance',    '#94a3b8', '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'],
    ['sc_help',        'Support',     'acc-device-info',    '#38bdf8', '<circle cx="12" cy="12" r="9"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>'],
  ];
  const SHORTCUT_MAP = new Map(SHORTCUTS.map(x => [x[0], { id: x[0], label: x[1], page: x[2], color: x[3], svg: x[4] }]));

  const BASE_CATALOG = [
    // HERO & TIME
    { id: 'greeting_hero',     cat: 'Hero & Time', name: 'Greeting Banner',   desc: 'Auto time greeting + Tailscale name',   gw: 12, gh: 5, minGw: 5, minGh: 4 },
    { id: 'greeting_centered', cat: 'Hero & Time', name: 'Greeting Centered', desc: 'Editorial centered greeting + date',    gw: 12, gh: 6, minGw: 6, minGh: 5 },
    { id: 'greeting_status',   cat: 'Hero & Time', name: 'Greeting + Status', desc: 'Greeting paired with live ONLINE pill', gw: 12, gh: 5, minGw: 6, minGh: 4 },
    { id: 'greeting_clock',    cat: 'Hero & Time', name: 'Greeting + Clock',  desc: 'Greeting paired with large live clock', gw: 12, gh: 5, minGw: 6, minGh: 4 },
    { id: 'greeting_compact',  cat: 'Hero & Time', name: 'Greeting Ribbon',   desc: 'Slim 1-line compact greeting strip',    gw: 12, gh: 4, minGw: 5, minGh: 4 },
    { id: 'clock_analog',     cat: 'Hero & Time', name: 'Analog Watch',      desc: 'Minimal live SVG dial with hands',      gw: 2,  gh: 9, minGw: 2, minGh: 7 },
    { id: 'clock_flip',       cat: 'Hero & Time', name: 'Flip Clock',        desc: 'Retro split-tile HH : MM display',      gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'clock_stacked',    cat: 'Hero & Time', name: 'Stacked Clock',     desc: 'Bold hour/minute poster layout',        gw: 3,  gh: 7, minGw: 2, minGh: 6 },
    { id: 'clock_minimal',    cat: 'Hero & Time', name: 'Minimal Type',      desc: 'Large airy clock typography',           gw: 4,  gh: 6, minGw: 3, minGh: 4 },
    { id: 'clock_badge',      cat: 'Hero & Time', name: 'Day Calendar',      desc: 'Bold calendar date + live time',        gw: 3,  gh: 6, minGw: 2, minGh: 5 },
    { id: 'clock_live',       cat: 'Hero & Time', name: 'Digital Clock',     desc: 'Clean crisp time & date',               gw: 4,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'clock_world',      cat: 'Hero & Time', name: 'Dual Clock (UTC)',  desc: 'Local time + UTC side-by-side',         gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'firmware_badge',   cat: 'Hero & Time', name: 'MaxNet Build',      desc: 'OS version & gateway model',            gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'notif_badge',      cat: 'Hero & Time', name: 'Alerts Counter',    desc: 'Unread router notifications',           gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'day_progress',     cat: 'Hero & Time', name: 'Day Progress',      desc: 'Today elapsed % progress bar',          gw: 3,  gh: 6, minGw: 2, minGh: 4 },
    { id: 'maxnet_brand',     cat: 'Hero & Time', name: 'MaxNet Brand',      desc: 'MaxNet logo + Max out your net!',       gw: 6,  gh: 5, minGw: 3, minGh: 3 },
    { id: 'maxnet_credits',   cat: 'Hero & Time', name: 'MaxNet Credits',    desc: 'Created with love · Mahendra Mali MAX', gw: 6,  gh: 5, minGw: 3, minGh: 3 },
    { id: 'maxnet_quote',     cat: 'Hero & Time', name: 'MaxNet Quote',      desc: 'Editable custom MaxNet tagline quote',  gw: 12, gh: 4, minGw: 4, minGh: 3 },

    // LAYOUT & GROUP MAKERS
    { id: 'group_divider',    cat: 'Layout',      name: 'Group Divider',     desc: 'Divider line with custom group label',  gw: 12, gh: 2, minGw: 3, minGh: 2 },
    { id: 'group_header_pill',cat: 'Layout',      name: 'Section Pill',      desc: 'Centered pill group maker with lines',  gw: 12, gh: 3, minGw: 3, minGh: 2 },
    { id: 'group_header',     cat: 'Layout',      name: 'Group · Left Dot',  desc: 'Left dot + label + fading line',        gw: 12, gh: 3, minGw: 3, minGh: 2 },
    { id: 'group_header_left',cat: 'Layout',      name: 'Group · Left Bar',  desc: 'Left accent bar + label + line',        gw: 12, gh: 3, minGw: 3, minGh: 2 },
    { id: 'group_header_right',cat:'Layout',      name: 'Group · Right Dot', desc: 'Fading line + label + right dot',       gw: 12, gh: 3, minGw: 3, minGh: 2 },
    { id: 'divider_line',     cat: 'Layout',      name: 'Divider Line',      desc: 'Sleek gradient horizontal separator',   gw: 12, gh: 2, minGw: 2, minGh: 2 },
    { id: 'divider_fade',     cat: 'Layout',      name: 'Dashed Divider',    desc: 'Minimal dashed section rule',           gw: 12, gh: 2, minGw: 2, minGh: 2 },
    { id: 'spacer_block',     cat: 'Layout',      name: 'Blank Spacer',      desc: 'Invisible gap block for clean spacing', gw: 3,  gh: 4, minGw: 1, minGh: 2 },
    { id: 'note_card',        cat: 'Layout',      name: 'Quick Note',        desc: 'Editable memo or Wi-Fi/PPPoE reminder', gw: 4,  gh: 6, minGw: 3, minGh: 4 },
    { id: 'status_banner',    cat: 'Layout',      name: 'Text Banner',       desc: 'Custom bold title banner card',         gw: 6,  gh: 4, minGw: 3, minGh: 3 },

    // CONTROLS
    { id: 'quick_cmd_row',    cat: 'Controls',    name: 'Quick Controls',    desc: '3-in-1 AdBlock, Gaming & Theme strip',  gw: 6,  gh: 5, minGw: 4, minGh: 4 },
    { id: 'quick_links_bar',  cat: 'Controls',    name: 'Quick Links 4×',    desc: '4-in-1 Wi-Fi, Devices, Sec & Shell',    gw: 6,  gh: 5, minGw: 4, minGh: 4 },
    { id: 'sec_overview',     cat: 'Controls',    name: 'Security Shield',   desc: 'AdBlock, Firewall & VPN status pills',  gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'sw_tailscale',     cat: 'Controls',    name: 'Tailscale Switch',  desc: 'Toggle Tailscale mesh VPN ON/OFF',      gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'sw_adblock',       cat: 'Controls',    name: 'AdBlock Switch',    desc: 'Toggle DNS Ad Blocker ON/OFF',          gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'sw_gaming',        cat: 'Controls',    name: 'Gaming Switch',     desc: 'Toggle Gaming & QoS mode ON/OFF',       gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'sw_theme',         cat: 'Controls',    name: 'Dark / Light',      desc: 'Instant UI theme toggle switch',        gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'sw_lite_mode',     cat: 'Controls',    name: 'Lite Mode',         desc: 'Save CPU & disable heavy effects',      gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'ts_status',        cat: 'Controls',    name: 'Tailscale Status',  desc: 'VPN connection & Tailscale IP',         gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'adblock_stats',    cat: 'Controls',    name: 'AdBlock Stats',     desc: 'Blocked today & active rule count',     gw: 4,  gh: 5, minGw: 3, minGh: 4 },

    // NETWORK
    { id: 'net_hero',         cat: 'Network',     name: 'Network Hero',      desc: 'Status, uplink, ping & live speed',     gw: 6,  gh: 6, minGw: 5, minGh: 5 },
    { id: 'stat_strip',       cat: 'Network',     name: 'KPI Ribbon',        desc: 'Slim 4-stat Ping/Down/Up/Online bar',   gw: 12, gh: 4, minGw: 6, minGh: 4 },
    { id: 'net_status',       cat: 'Network',     name: 'Internet Status',   desc: 'ONLINE / OFFLINE with live uplink',     gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'live_ping',        cat: 'Network',     name: 'Live Ping',         desc: 'Big latency readout (ms)',              gw: 2,  gh: 6, minGw: 2, minGh: 5 },
    { id: 'ping_spark',       cat: 'Network',     name: 'Ping Trend',        desc: 'Latency readout with sparkline',        gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'ping_matrix',      cat: 'Network',     name: 'Ping Matrix',       desc: 'Multi-target latency check',            gw: 5,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'wan_ip',           cat: 'Network',     name: 'WAN IP',            desc: 'Active upstream IPv4 address',          gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'wan_gateway',      cat: 'Network',     name: 'LAN & Gateway',     desc: 'Router LAN IP & upstream gateway',      gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'ipv6_status',      cat: 'Network',     name: 'IPv6 Status',       desc: 'Global IPv6 availability & prefix',     gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'dns_mode',         cat: 'Network',     name: 'DNS Resolver',      desc: 'Active DNS server IP',                  gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'dns_stats',        cat: 'Network',     name: 'DNS Analytics',     desc: 'Lookups today, cache % & blocked',      gw: 4,  gh: 5, minGw: 3, minGh: 5 },
    { id: 'health_score',     cat: 'Network',     name: 'Health Score',      desc: 'Network quality ring (0–100)',          gw: 3,  gh: 8, minGw: 2, minGh: 7 },
    { id: 'uptime',           cat: 'Network',     name: 'Router Uptime',     desc: 'Time since last gateway boot',          gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'uptime_pill',      cat: 'Network',     name: 'Uptime Pill',       desc: 'Minimal sleek uptime badge',            gw: 3,  gh: 4, minGw: 2, minGh: 4 },
    { id: 'isp_summary',      cat: 'Network',     name: 'ISP & Public IP',   desc: 'Public IP, city, uplink & IPv6',        gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'wan_uptime_ping',  cat: 'Network',     name: 'Gateway Pulse',     desc: 'GW IP, DNS & live latency strip',       gw: 4,  gh: 6, minGw: 3, minGh: 5 },

    // SPEED
    { id: 'speed_arc',        cat: 'Speed',       name: 'Speed Arc Gauge',   desc: 'Semi-circle download speedometer',      gw: 3,  gh: 6, minGw: 2, minGh: 5 },
    { id: 'net_activity_bars',cat: 'Speed',       name: 'Activity Bars',     desc: 'Live 16-bar throughput histogram',      gw: 5,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'dl_speed',         cat: 'Speed',       name: 'Download Speed',    desc: 'Live downstream Mbps counter',          gw: 3,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'ul_speed',         cat: 'Speed',       name: 'Upload Speed',      desc: 'Live upstream Mbps counter',            gw: 3,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'speed_dual',       cat: 'Speed',       name: 'Speed Pair',        desc: 'Combined ↓ / ↑ Mbps readout',           gw: 3,  gh: 6, minGw: 3, minGh: 4 },
    { id: 'speed_graph',      cat: 'Speed',       name: 'Live Speed Graph',  desc: 'Real-time SVG throughput chart',        gw: 6,  gh: 9, minGw: 4, minGh: 6 },
    { id: 'peak_speed',       cat: 'Speed',       name: 'Peak Speed',        desc: 'Highest Mbps recorded today',           gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'traffic_split',    cat: 'Speed',       name: 'RX / TX Split',     desc: 'Download vs Upload ratio bar',          gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'today_usage',      cat: 'Speed',       name: 'Total Usage',       desc: 'Today RX + TX transferred',             gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'today_rx_tx',      cat: 'Speed',       name: 'Today Down / Up',   desc: 'Separate today RX & TX counters',       gw: 4,  gh: 6, minGw: 3, minGh: 5 },

    // SYSTEM
    { id: 'memory_ring',      cat: 'System',      name: 'Memory Ring',       desc: 'Combined system memory meter',          gw: 2,  gh: 9, minGw: 2, minGh: 7 },
    { id: 'memory_bar',       cat: 'System',      name: 'Memory Bar',        desc: 'Clean combined memory bar',             gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'cpu_arc',          cat: 'System',      name: 'CPU Arc Gauge',     desc: 'Semi-circle processor dial',            gw: 3,  gh: 6, minGw: 2, minGh: 5 },
    { id: 'cpu_gauge',        cat: 'System',      name: 'CPU Ring',          desc: 'Circular processor load meter',         gw: 2,  gh: 9, minGw: 2, minGh: 7 },
    { id: 'cpu_spark',        cat: 'System',      name: 'CPU Trend',         desc: 'Live CPU % with mini chart',            gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'ram_gauge',        cat: 'System',      name: 'RAM Ring',          desc: 'Physical memory ring meter',            gw: 2,  gh: 9, minGw: 2, minGh: 7 },
    { id: 'ram_bar',          cat: 'System',      name: 'Memory Pools',      desc: 'Dual memory pool bars',                 gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'storage_bar',      cat: 'System',      name: 'Flash Storage',     desc: 'Used % bar and free MB space',          gw: 4,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'temp_card',        cat: 'System',      name: 'Core Temp',         desc: 'SoC temperature with thermal tone',     gw: 3,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'system_capsule',   cat: 'System',      name: 'Live Stats Capsule',desc: 'CPU, RAM, ZRAM & Temp pill bar',        gw: 12, gh: 3, minGw: 4, minGh: 2 },
    { id: 'vitals_quad',      cat: 'System',      name: '4-in-1 Vitals',     desc: 'Compact CPU, Mem, Disk & Temp',         gw: 6,  gh: 6, minGw: 4, minGh: 5 },
    { id: 'zram_card',        cat: 'System',      name: 'ZRAM Pool',         desc: 'Compressed swap memory usage',          gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'load_avg',         cat: 'System',      name: 'Load Average',      desc: '1m / 5m / 15m kernel load',             gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'router_info',      cat: 'System',      name: 'Hardware Info',     desc: 'Model, arch & Linux kernel',            gw: 4,  gh: 5, minGw: 3, minGh: 4 },

    // DEVICES
    { id: 'clients_online',   cat: 'Devices',     name: 'Online Devices',    desc: 'Big active client counter',             gw: 3,  gh: 6, minGw: 2, minGh: 5 },
    { id: 'clients_total',    cat: 'Devices',     name: 'Device Breakdown',  desc: 'Online, Offline & Blocked counts',      gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'top_device',       cat: 'Devices',     name: 'Top Device',        desc: 'Highest-traffic client on LAN',         gw: 3,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'top_site',         cat: 'Devices',     name: 'Top Site',          desc: 'Most active domain on network',         gw: 3,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'top_country',      cat: 'Devices',     name: 'Top Country',       desc: 'Top external traffic destination',      gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'active_conns',     cat: 'Devices',     name: 'Connections',       desc: 'Active conntrack flow counter',         gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'device_mini_list', cat: 'Devices',     name: 'Live Device List',  desc: 'Top online devices snapshot',           gw: 5,  gh: 9, minGw: 4, minGh: 7 },

    // WI-FI
    { id: 'wifi_dual',        cat: 'Wi-Fi',       name: 'Dual Band Card',    desc: '2.4 GHz & 5 GHz side-by-side',          gw: 5,  gh: 5, minGw: 4, minGh: 5 },
    { id: 'wifi_2g',          cat: 'Wi-Fi',       name: '2.4 GHz Radio',     desc: 'Live channel, width & clients',         gw: 3,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'wifi_5g',          cat: 'Wi-Fi',       name: '5 GHz Radio',       desc: 'Live channel, width & clients',         gw: 3,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'wifi_clients',     cat: 'Wi-Fi',       name: 'Wi-Fi Clients',     desc: 'Connected wireless count',              gw: 3,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'mesh_nodes',       cat: 'Wi-Fi',       name: 'Mesh / Repeaters',  desc: 'Online nodes & backhaul dBm',           gw: 4,  gh: 5, minGw: 3, minGh: 5 },

    // USB & ADB
    { id: 'usb_tether',       cat: 'USB & ADB',   name: 'USB Tethering',     desc: 'Interface, link speed & carrier',       gw: 4,  gh: 5, minGw: 3, minGh: 5 },
    { id: 'adb_phone',        cat: 'USB & ADB',   name: 'ADB Handset',       desc: 'Connected phone model & battery',       gw: 4,  gh: 5, minGw: 3, minGh: 5 },
    { id: 'cell_signal',      cat: 'USB & ADB',   name: '5G / Cellular',     desc: 'Carrier, band, RSRP & SINR',            gw: 4,  gh: 5, minGw: 3, minGh: 5 },
    { id: 'phone_batt',       cat: 'USB & ADB',   name: 'Phone Battery',     desc: 'Connected handset battery & temp',      gw: 3,  gh: 5, minGw: 2, minGh: 5 },
    { id: 'battery_bar',      cat: 'USB & ADB',   name: 'Battery Pill',      desc: 'Horizontal charge progress bar',        gw: 4,  gh: 4, minGw: 3, minGh: 4 },
    { id: 'cell_compact',     cat: 'USB & ADB',   name: 'Signal Bars',       desc: '5G bars, band & RSRP readout',          gw: 3,  gh: 5, minGw: 2, minGh: 4 },

    // OPEN API (All Live-Verified HTTP 200 + CORS!)
    { id: 'api_weather',      cat: 'Open API',    name: 'Live Weather',      desc: 'Open-Meteo temp, wind & humidity',      gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'api_uv',           cat: 'Open API',    name: 'UV & Feels Like',   desc: 'Peak UV index & apparent temp',         gw: 3,  gh: 5, minGw: 2, minGh: 4 },
    { id: 'api_aqi',          cat: 'Open API',    name: 'Air Quality (AQI)', desc: 'Live US AQI & PM2.5 reading',           gw: 3,  gh: 6, minGw: 2, minGh: 5 },
    { id: 'api_sun',          cat: 'Open API',    name: 'Sunrise & Sunset',  desc: 'Today solar rise & set times',          gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'api_crypto',       cat: 'Open API',    name: 'BTC / ETH / SOL',   desc: 'CoinGecko live USD spot prices',        gw: 4,  gh: 6, minGw: 3, minGh: 5 },
    { id: 'api_fx',           cat: 'Open API',    name: 'USD → INR/EUR/GBP', desc: 'Live global exchange rates',            gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'api_hn_top',       cat: 'Open API',    name: 'Top Tech News',     desc: 'Hacker News live #1 headline',          gw: 6,  gh: 6, minGw: 4, minGh: 5 },
    { id: 'api_quote',        cat: 'Open API',    name: 'Daily Quote',       desc: 'Live quote & author (DummyJSON)',       gw: 6,  gh: 6, minGw: 4, minGh: 5 },
    { id: 'api_fact',         cat: 'Open API',    name: 'Daily Fact',        desc: 'Today verified trivia fact',            gw: 5,  gh: 6, minGw: 4, minGh: 5 },
    { id: 'api_advice',       cat: 'Open API',    name: 'Daily Advice',      desc: 'Short focus tip (AdviceSlip)',          gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'api_holiday',      cat: 'Open API',    name: 'Next Holiday',      desc: 'Upcoming public holiday date',          gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'api_public_ip',    cat: 'Open API',    name: 'Public IP & Geo',   desc: 'Router public IP, city & country',      gw: 4,  gh: 5, minGw: 3, minGh: 4 },
    { id: 'api_custom',       cat: 'Open API',    name: 'Custom JSON API',   desc: 'Bind any HTTPS JSON endpoint URL',      gw: 4,  gh: 6, minGw: 3, minGh: 5 },
  ];

  const CATALOG = [
    ...BASE_CATALOG,
    ...SHORTCUTS.map(([id, label]) => ({
      id, cat: 'Shortcuts', name: label, desc: `Premium card shortcut to ${label}`,
      gw: 2, gh: 5, minGw: 2, minGh: 4, isShortcut: true
    }))
  ];

  const CATALOG_MAP = new Map(CATALOG.map(c => [c.id, c]));
  const GREETING_IDS = new Set(['greeting_hero', 'greeting_centered', 'greeting_status', 'greeting_clock', 'greeting_compact']);
  const LAYOUT_SLIM_IDS = new Set(['group_header', 'group_header_left', 'group_header_right', 'group_header_pill', 'group_divider', 'divider_line', 'divider_fade']);
  const TEXT_CFG_IDS = new Set(['group_header', 'group_header_left', 'group_header_right', 'group_header_pill', 'group_divider', 'status_banner', 'note_card', 'divider_line', 'divider_fade', 'maxnet_quote']);
  const SVC_WIDGETS = {
    ts: new Set(['sw_tailscale', 'ts_status', 'sec_overview', ...GREETING_IDS]),
    ab: new Set(['sw_adblock', 'adblock_stats', 'quick_cmd_row', 'sec_overview']),
    game: new Set(['sw_gaming', 'quick_cmd_row']),
  };
  const WIDE_MOBILE = new Set([
    ...GREETING_IDS, ...LAYOUT_SLIM_IDS, 'maxnet_quote', 'status_banner', 'stat_strip', 'net_hero', 'net_status', 'speed_dual',
    'vitals_quad', 'system_capsule', 'speed_graph', 'device_mini_list', 'ping_matrix',
    'wifi_dual', 'quick_cmd_row', 'quick_links_bar', 'sec_overview', 'isp_summary', 'today_rx_tx',
    'api_hn_top', 'api_quote', 'api_fact',
    'api_advice', 'net_activity_bars', 'clock_flip'
  ]);
  const DUMMY_HIST = [
    { rx: 18, tx: 6 }, { rx: 32, tx: 9 }, { rx: 28, tx: 11 }, { rx: 56, tx: 14 },
    { rx: 74, tx: 18 }, { rx: 62, tx: 22 }, { rx: 98, tx: 25 }, { rx: 84, tx: 19 },
    { rx: 118, tx: 31 }, { rx: 102, tx: 27 }, { rx: 136, tx: 34 }, { rx: 142.6, tx: 38.4 }
  ];
  const DUMMY_CPU = [14, 18, 22, 16, 28, 24, 31, 22, 24];
  const DUMMY_PING = [19, 21, 17, 18, 24, 16, 18, 17, 18];

  function _getDummySnap() {
    return {
      isDummy: true,
      r: { model: 'Jio JIDU6911', kernel: '6.6.83', arch: 'aarch64' },
      net: { lan_ip: '10.0.0.1', wan_ip: '100.68.14.92', gateway_ip: '100.68.0.1', public_ipv6: '2405:201:4008:a2f1::1', dns_ip: '1.1.1.1' },
      up: { device: 'usb0', mode: 'usb_tether', speed_mbps: 3750, connected: true },
      mob: { connected: true, model: 'SM-G990B2', os: 'Android 16' },
      cell: { operator: 'Jio True5G', network: '5G NR_SA', band: 'n77', rsrp_dbm: -89, sinr_db: 18 },
      batt: { level: 82, status: 'Charging', temp_c: 29.4 },
      fw: 'v2.2.70', online: true, ping: 18,
      pings: [
        { label: 'Cloudflare', host: '1.1.1.1', rtt_ms: 18, online: true },
        { label: 'Google DNS', host: '8.8.8.8', rtt_ms: 24, online: true },
        { label: 'Gateway', host: '100.68.0.1', rtt_ms: 4, online: true },
      ],
      rxMbps: 142.6, txMbps: 38.4, peakMbps: 248.4,
      totBytes: 18.4 * 1073741824, rxTodayBytes: 14.2 * 1073741824, txTodayBytes: 4.2 * 1073741824,
      cpu: 24, memPct: 58, memUsed: 251, memTot: 432,
      zramPct: 12, zramMb: 31, zramTot: 255,
      combMemPct: 41, combMemUsed: 282, combMemTot: 687,
      flTot: 155, flFree: 112, flPct: 28, temp: 46,
      uptimeStr: '2d 14h 22m', loadStr: '0.18 · 0.24 · 0.21',
      conns: 486, healthScore: 94,
      dnsStats: { lookups: 14280, cachePct: 41, blocked: 1842 },
      clients: new Array(12),
      onlineClients: [
        { name: 'iPhone 15 Pro', ip: '10.0.0.114', total_bytes: 4.2 * 1073741824 },
        { name: 'MacBook Air',   ip: '10.0.0.108', total_bytes: 2.9 * 1073741824 },
        { name: 'Samsung TV',    ip: '10.0.0.142', total_bytes: 1.7 * 1073741824 },
        { name: 'Pixel 8',       ip: '10.0.0.155', total_bytes: 620 * 1048576 },
      ],
      offlineClients: [{}, {}], blockedClients: [{}],
      topDev: { name: 'iPhone 15 Pro', ip: '10.0.0.114', total_bytes: 4.2 * 1073741824 },
      topSite: { domain: 'youtube.com', bytes: 2.8 * 1073741824 },
      topCountry: { country: 'India', country_code: 'IN', share_pct: 62 },
      geo: { ip: '106.215.14.88', city: 'Mumbai', country: 'India', country_code: 'IN', lat: 19.07, lon: 72.87 },
      r2: { channel: 6, width_mhz: 20, clients: 4 },
      r5: { channel: 36, width_mhz: 80, clients: 5 },
      wifiCount: 9, onlineMesh: [{ telemetry: { backhaul: { signal_dbm: -61 } } }],
      adbPhone: { model: 'SM-G990B2' }, unreadNotifs: 3,
      tsUser: 'Max',
      svc: {
        cf: { installed: true, enabled: true, running: true, tunnel_connected: true, mode: 'token' },
        v2: { installed: true, mode: 'client', running: true },
        ts: { installed: true, connected: true, running: true, ip: '100.88.24.10', user: { DisplayName: 'Max' } },
        ab: { enabled: true, rule_count: 142300, blocked_today: 1842 },
        game: { config: { enabled: true, profile: 'gaming' } },
      },
      api: {
        weather: { temp: 28, feels: 30, hum: 64, wind: 12, uv: 6.4, desc: 'Partly Cloudy' },
        aqi: { aqi: 68, pm25: 21 },
        sun: { rise: '06:58', set: '18:04' },
        crypto: { btc: 96420, eth: 3480, sol: 184 },
        fx: { inr: 84.9, eur: 0.95, gbp: 0.79 },
        hn: { title: 'OpenWrt 25.12 brings faster Wi-Fi 7 offloading', score: 428, url: 'https://news.ycombinator.com' },
        quote: { quote: 'Simplicity is about subtracting the obvious and adding the meaningful.', author: 'John Maeda' },
        fact: { text: 'Fiber optic cables transmit light at roughly 200,000 km per second.' },
        advice: { text: 'Measure twice, ship clean defaults.' },
        holiday: { name: 'Christmas Day', date: '2026-12-25' },
      }
    };
  }

  function _esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function _fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(2) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return Math.round(n) + ' B';
  }
  function _clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function _isMobileView() {
    const c = document.getElementById('mnCustomCanvas');
    return (c && c.clientWidth > 100 ? c.clientWidth : window.innerWidth) < MOBILE_BP;
  }

  function _extractTsUserName(ts) {
    if (!ts || typeof ts !== 'object') return '';
    const u = ts.user || {};
    let raw = String(u.DisplayName || u.display_name || u.LoginName || u.login_name || '').trim();
    if (!raw) return '';
    if (raw.includes('@')) raw = raw.split('@')[0];
    raw = raw.split(/[._\s-]+/)[0] || '';
    if (!raw) return '';
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }
  function _timeGreeting(hour) {
    if (hour >= 5 && hour < 12) return 'Good Morning';
    if (hour >= 12 && hour < 17) return 'Good Afternoon';
    if (hour >= 17 && hour < 21) return 'Good Evening';
    return 'Good Night';
  }

  function _loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          _prefs.showDots = p.showDots !== false;
          _prefs.defaultBg = VALID_BGS.includes(p.defaultBg) ? p.defaultBg : 'card';
        }
      }
    } catch (e) {}
    _applyPrefsToBody();
  }
  function _savePrefs(syncToRouter = true) {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(_prefs)); } catch (e) {}
    _applyPrefsToBody();
    if (syncToRouter) _queueRouterSave();
  }
  function _applyPrefsToBody() {
    document.body.classList.toggle('mncw-no-dots', !_prefs.showDots);
  }
  function syncCwPrefsUI() {
    const dotsCb = document.getElementById('cwPrefShowDots');
    if (dotsCb) dotsCb.checked = _prefs.showDots !== false;
    document.querySelectorAll('#cwDefaultBgSeg .hv-bg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.cwBg === _prefs.defaultBg);
    });
    // Show Greeting Custom Name row in Home View -> Custom whenever a greeting widget exists!
    const gw = _widgets.find(w => GREETING_IDS.has(w.id));
    const gRow = document.getElementById('cwPrefGreetRow');
    if (gRow) {
      gRow.style.display = gw ? 'flex' : 'none';
      const inp = document.getElementById('cwPrefGreetNameInput');
      if (inp && document.activeElement !== inp) inp.value = (gw && gw.cfg && gw.cfg.name) || '';
    }
  }
  function saveCwGreetNameFromSettings() {
    const name = (document.getElementById('cwPrefGreetNameInput')?.value || '').trim().slice(0, 32);
    let updated = 0;
    _widgets.forEach(w => {
      if (GREETING_IDS.has(w.id)) {
        w.cfg = { ...(w.cfg || {}), name };
        updated++;
      }
    });
    if (updated) {
      _saveWidgets();
      _renderCanvas();
      if (typeof window.showToast === 'function') window.showToast(name ? `Greeting set to ${name}` : 'Auto Tailscale name active', 'success', 1200);
    }
  }
  function setCwPref(key, val) {
    if (key === 'showDots') _prefs.showDots = !!val;
    if (key === 'defaultBg' && VALID_BGS.includes(val)) _prefs.defaultBg = val;
    _savePrefs(); syncCwPrefsUI();
  }
  function applyCwBgToAll() {
    const bg = _prefs.defaultBg || 'card';
    _widgets.forEach(w => {
      if (GREETING_IDS.has(w.id)) return; // preserve clean transparent greeting header
      w.style = w.style || {};
      w.style.bg = bg;
      w.style.border = (bg !== 'transparent');
    });
    _saveWidgets(); _renderCanvas();
    if (typeof window.showToast === 'function') window.showToast(`Applied ${bg} style to all widgets`, 'success', 1400);
  }
  function goHomeAndEditWidgets() {
    if (typeof window.selectDashboardMode === 'function') window.selectDashboardMode('custom');
    _editMode = true; _selectedUid = null;
    if (typeof window.backToDashboard === 'function') window.backToDashboard();
    else {
      const ov = document.getElementById('tabOverview'), st = document.getElementById('tabSettings');
      if (ov) ov.style.display = ''; if (st) st.style.display = 'none';
      const dc = document.getElementById('dashboardContainer'); if (dc) dc.classList.remove('settings-side-open');
    }
    _syncDockUI(); _stopPolls(); _renderCanvas();
  }

  // MaxNet Default Layout (v12): Dual-Device Perfect (12-col Desktop + 2-col gapless Mobile via independent mOrder!)
  function _defaultLayout() {
    const gc = { bg: 'glass', border: true, compact: true, noTap: false };
    const gl = { bg: 'glass', border: true, compact: false, noTap: false };
    const tr = { bg: 'transparent', border: false, compact: false, noTap: false };
    return [
      // === HERO ===
      { uid: 'w_u_01',   id: 'greeting_centered',  gx: 0,  gy: 0,  gw: 12, gh: 6, mSpan: 2, mOrder: 0,  style: { ...tr } },

      // === LIVE SPEED & LATENCY ===
      { uid: 'w_s_hdr1', id: 'group_header',       gx: 0,  gy: 6,  gw: 12, gh: 3, mSpan: 2, mOrder: 1,  style: { ...tr }, cfg: { label: 'Live Speed & Latency', color: '#38bdf8' } },
      { uid: 'w_u_02',   id: 'speed_graph',        gx: 0,  gy: 9,  gw: 4,  gh: 6, mSpan: 2, mOrder: 2,  style: { ...gc } },
      { uid: 'w_u_03',   id: 'live_ping',          gx: 4,  gy: 9,  gw: 2,  gh: 6, mSpan: 1, mOrder: 3,  style: { ...gc } },
      { uid: 'w_u_04',   id: 'speed_arc',          gx: 6,  gy: 9,  gw: 2,  gh: 6, mSpan: 1, mOrder: 4,  style: { ...gc } },
      { uid: 'w_u_05',   id: 'traffic_split',      gx: 8,  gy: 9,  gw: 4,  gh: 6, mSpan: 2, mOrder: 5,  style: { ...gc } },

      // === SYSTEM HEALTH ===
      { uid: 'w_s_hdr2', id: 'group_header_right', gx: 0,  gy: 15, gw: 12, gh: 3, mSpan: 2, mOrder: 6,  style: { ...tr }, cfg: { label: 'System Health', color: '#10b981' } },
      { uid: 'w_u_06',   id: 'peak_speed',         gx: 0,  gy: 18, gw: 2,  gh: 6, mSpan: 1, mOrder: 7,  style: { ...gc } },
      { uid: 'w_u_07',   id: 'cpu_arc',            gx: 2,  gy: 18, gw: 2,  gh: 6, mSpan: 1, mOrder: 8,  style: { ...gc } },
      { uid: 'w_u_08',   id: 'memory_bar',         gx: 4,  gy: 18, gw: 6,  gh: 6, mSpan: 2, mOrder: 9,  style: { ...gc } },
      { uid: 'w_u_09',   id: 'storage_bar',        gx: 10, gy: 18, gw: 2,  gh: 6, mSpan: 1, mOrder: 10, style: { ...gc } },
      { uid: 'w_u_10',   id: 'temp_card',          gx: 0,  gy: 24, gw: 3,  gh: 6, mSpan: 1, mOrder: 11, style: { ...gc } },
      { uid: 'w_u_11',   id: 'clients_online',     gx: 3,  gy: 24, gw: 3,  gh: 6, mSpan: 1, mOrder: 13, style: { ...gc } },
      { uid: 'w_u_12',   id: 'mesh_nodes',         gx: 6,  gy: 24, gw: 3,  gh: 6, mSpan: 1, mOrder: 15, style: { ...gc } },
      { uid: 'w_u_13',   id: 'wifi_clients',       gx: 9,  gy: 24, gw: 3,  gh: 6, mSpan: 1, mOrder: 14, style: { ...gc } },

      // === DEVICES & TRAFFIC ===
      { uid: 'w_s_hdr3', id: 'group_header',       gx: 0,  gy: 30, gw: 12, gh: 3, mSpan: 2, mOrder: 12, style: { ...tr }, cfg: { label: 'Devices & Traffic', color: '#a855f7' } },
      { uid: 'w_u_14',   id: 'sc_wifi',            gx: 0,  gy: 33, gw: 2,  gh: 7, mSpan: 1, mOrder: 16, style: { ...gl } },
      { uid: 'w_u_16',   id: 'device_mini_list',   gx: 2,  gy: 33, gw: 4,  gh: 7, mSpan: 2, mOrder: 17, style: { ...gc } },
      { uid: 'w_1798032118970_675', id: 'top_device', gx: 6, gy: 33, gw: 4, gh: 7, mSpan: 2, mOrder: 18, style: { ...gl } },
      { uid: 'w_u_15',   id: 'sc_lan_clients',     gx: 10, gy: 33, gw: 2,  gh: 7, mSpan: 1, mOrder: 23, style: { ...gl } },
      { uid: 'w_d_n3',   id: 'dns_stats',          gx: 0,  gy: 40, gw: 7,  gh: 5, mSpan: 2, mOrder: 19, style: { ...gc } },
      { uid: 'w_1798031811095_364', id: 'sw_adblock', gx: 7, gy: 40, gw: 2, gh: 5, mSpan: 1, mOrder: 20, style: { ...gl } },
      { uid: 'w_d_s6',   id: 'sc_adblock',         gx: 9,  gy: 40, gw: 3,  gh: 5, mSpan: 1, mOrder: 21, style: { ...gl } },

      // === CONTROLS & SHORTCUTS ===
      { uid: 'w_s_hdr4', id: 'group_header_right', gx: 0,  gy: 45, gw: 12, gh: 3, mSpan: 2, mOrder: 22, style: { ...tr }, cfg: { label: 'Controls & Shortcuts', color: '#f59e0b' } },
      { uid: 'w_d_s2',   id: 'sc_usb_wan',         gx: 0,  gy: 48, gw: 2,  gh: 5, mSpan: 1, mOrder: 24, style: { ...gl } },
      { uid: 'w_d_s3',   id: 'sc_pppoe',           gx: 2,  gy: 48, gw: 2,  gh: 5, mSpan: 1, mOrder: 25, style: { ...gl } },
      { uid: 'w_d_s7',   id: 'sc_tailscale',       gx: 4,  gy: 48, gw: 2,  gh: 5, mSpan: 1, mOrder: 26, style: { ...gl } },
      { uid: 'w_d_s5',   id: 'sc_security',        gx: 6,  gy: 48, gw: 2,  gh: 5, mSpan: 1, mOrder: 27, style: { ...gl } },
      { uid: 'w_d_s1',   id: 'sc_network',         gx: 8,  gy: 48, gw: 2,  gh: 5, mSpan: 1, mOrder: 28, style: { ...gl } },
      { uid: 'w_d_sa',   id: 'sc_diagnostics',     gx: 10, gy: 48, gw: 2,  gh: 5, mSpan: 1, mOrder: 29, style: { ...gl } },
      { uid: 'w_d_sb',   id: 'sc_terminal',        gx: 0,  gy: 53, gw: 3,  gh: 5, mSpan: 1, mOrder: 30, style: { ...gl } },
      { uid: 'w_d_sc',   id: 'sc_webui',           gx: 3,  gy: 53, gw: 3,  gh: 5, mSpan: 1, mOrder: 31, style: { ...gl } },
      { uid: 'w_1798032438561_112', id: 'sw_gaming', gx: 6, gy: 53, gw: 3, gh: 5, mSpan: 2, mOrder: 33, style: { ...gl } },
      { uid: 'w_d_s4',   id: 'sc_gaming',          gx: 9,  gy: 53, gw: 3,  gh: 5, mSpan: 1, mOrder: 32, style: { ...gl } },

      // === MAXNET SIGNATURE FOOTER ===
      { uid: 'w_mn_div',   id: 'group_divider',    gx: 0,  gy: 58, gw: 12, gh: 2, mSpan: 2, mOrder: 36, style: { ...tr }, cfg: { label: 'MaxNet OS', color: '#38bdf8' } },
      { uid: 'w_mn_quote', id: 'maxnet_quote',     gx: 0,  gy: 66, gw: 12, gh: 4, mSpan: 1, mOrder: 37, style: { ...tr }, cfg: { text: 'Speed is nothing without control. Own every packet.', color: '#38bdf8' } },
      { uid: 'w_mn_brand', id: 'maxnet_brand',     gx: 0,  gy: 70, gw: 12, gh: 4, mSpan: 1, mOrder: 38, style: { ...tr } },
      { uid: 'w_mn_cred',  id: 'maxnet_credits',   gx: 0,  gy: 62, gw: 12, gh: 4, mSpan: 2, mOrder: 39, style: { ...tr, compact: true, noTap: true } },
    ];
  }

  function _normalizeWidget(item) {
    if (!item || !CATALOG_MAP.has(item.id)) return null;
    const def = CATALOG_MAP.get(item.id);
    const gw = _clamp(Math.round(Number(item.gw) || def.gw), def.minGw, COLS);
    const gh = _clamp(Math.round(Number(item.gh) || def.gh), def.minGh, 26);
    const gx = _clamp(Math.round(Number(item.gx) || 0), 0, COLS - gw);
    const gy = Math.max(0, Math.round(Number(item.gy) || 0));
    const st = item.style && typeof item.style === 'object' ? {
      bg: VALID_BGS.includes(item.style.bg) ? item.style.bg : _prefs.defaultBg,
      border: item.style.border !== undefined ? !!item.style.border : (item.style.bg !== 'transparent'),
      compact: !!item.style.compact,
      noTap: !!item.style.noTap,
    } : null;
    const cfg = item.cfg && typeof item.cfg === 'object' ? {
      label: String(item.cfg.label || '').slice(0, 48),
      text: String(item.cfg.text || '').slice(0, 160),
      color: String(item.cfg.color || '').slice(0, 16),
      url: String(item.cfg.url || '').slice(0, 240),
      path: String(item.cfg.path || '').slice(0, 80),
      name: String(item.cfg.name || '').slice(0, 32),
    } : null;
    return {
      uid: String(item.uid || ('w_' + Date.now() + '_' + Math.floor(Math.random() * 999))),
      id: item.id, gx, gy, gw, gh,
      ...(item.mSpan === 1 || item.mSpan === 2 ? { mSpan: item.mSpan } : {}),
      ...(typeof item.mOrder === 'number' && Number.isFinite(item.mOrder) && item.mOrder >= 0 ? { mOrder: Math.floor(item.mOrder) } : {}),
      ...(st ? { style: st } : {}),
      ...(cfg ? { cfg } : {}),
    };
  }

  function _loadWidgets() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) { _widgets = arr.map(_normalizeWidget).filter(Boolean); return; }
      }
    } catch (e) {}
    _widgets = _defaultLayout();
    if (localStorage.getItem('maxnet_token')) _saveWidgets(false);
  }
  function _saveWidgets(syncToRouter = true) {
    if (!syncToRouter && !localStorage.getItem('maxnet_token')) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(_widgets)); } catch (e) {}
    if (syncToRouter) _queueRouterSave();
  }
  function _buildRouterPayload() {
    return {
      action: 'save',
      prefs: { showDots: _prefs.showDots !== false, defaultBg: VALID_BGS.includes(_prefs.defaultBg) ? _prefs.defaultBg : 'card' },
      widgets: _widgets.map(w => ({
        uid: w.uid, id: w.id, gx: w.gx, gy: w.gy, gw: w.gw, gh: w.gh,
        ...(w.mSpan === 1 || w.mSpan === 2 ? { mSpan: w.mSpan } : {}),
        ...(typeof w.mOrder === 'number' && Number.isFinite(w.mOrder) && w.mOrder >= 0 ? { mOrder: Math.floor(w.mOrder) } : {}),
        ...(w.style ? { style: w.style } : {}),
        ...(w.cfg ? { cfg: w.cfg } : {}),
      })),
    };
  }
  function _queueRouterSave() {
    _localDirty = true;
    if (_routerSaveTimer) clearTimeout(_routerSaveTimer);
    _routerSaveTimer = setTimeout(() => { _routerSaveTimer = null; _flushRouterSave(false); }, 350);
  }
  async function _flushRouterSave(useKeepalive = false) {
    if (_routerSaveTimer) { clearTimeout(_routerSaveTimer); _routerSaveTimer = null; }
    if (!_localDirty || !localStorage.getItem('maxnet_token')) return;
    _localDirty = false;
    const body = JSON.stringify(_buildRouterPayload());
    try {
      const headers = { 'Content-Type': 'application/json' };
      const tok = localStorage.getItem('maxnet_token');
      if (tok) headers.Authorization = 'Bearer ' + tok;
      const res = await fetch('/cgi-bin/home_view', {
        method: 'POST',
        headers,
        body,
        ...(useKeepalive ? { keepalive: true } : {}),
      });
      if (!res.ok) { _localDirty = true; return false; }
      try {
        const j = await res.json();
        if (j && j.status === 'ok') {
          if (typeof j.rev === 'number') _routerRev = j.rev;
          else if (j.data && typeof j.data.rev === 'number') _routerRev = j.data.rev;
          return true;
        }
      } catch (e) { return true; }
      _localDirty = true;
      return false;
    } catch (e) {
      _localDirty = true;
      return false;
    }
  }
  function hydrateFromRouter(data, rev) {
    if (typeof rev === 'number' && !Number.isNaN(rev)) _routerRev = rev;
    else if (data && typeof data.rev === 'number') _routerRev = data.rev;
    if (!data || typeof data !== 'object' || _localDirty || _editMode || _dragState) return false;
    let changed = false;
    if (data.prefs && typeof data.prefs === 'object') {
      const nextDots = data.prefs.showDots !== false;
      const nextBg = VALID_BGS.includes(data.prefs.defaultBg) ? data.prefs.defaultBg : 'card';
      if (_prefs.showDots !== nextDots || _prefs.defaultBg !== nextBg) {
        _prefs = { showDots: nextDots, defaultBg: nextBg };
        _savePrefs(false);
        changed = true;
      }
    }
    if (Array.isArray(data.widgets) && (data.widgets.length > 0 || Number(data.updated_at || 0) > 0)) {
      const cleaned = data.widgets.map(_normalizeWidget).filter(Boolean);
      const prevJson = JSON.stringify(_widgets);
      const nextJson = JSON.stringify(cleaned);
      if (prevJson !== nextJson) {
        _widgets = cleaned;
        _selectedUid = null;
        _saveWidgets(false);
        changed = true;
      }
    }
    _lastHydrateAt = Date.now();
    syncCwPrefsUI();
    _applyPrefsToBody();
    if (changed && document.body.classList.contains('mn-clean-dashboard')) _renderCanvas();
    return changed;
  }

  // Export & Import JSON Layout (maxnet-hv-YYYYMMDD-HHMMSS.json)
  function exportCustomLayoutJson() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const fname = `maxnet-hv-${ts}.json`;
    const payload = {
      app: 'maxnet-home-view',
      version: 6,
      exported_at: now.toISOString(),
      prefs: { showDots: _prefs.showDots, defaultBg: _prefs.defaultBg },
      widgets: _widgets.map(w => ({
        uid: w.uid, id: w.id, gx: w.gx, gy: w.gy, gw: w.gw, gh: w.gh,
        ...(w.mSpan ? { mSpan: w.mSpan } : {}),
        ...(w.style ? { style: w.style } : {}),
        ...(w.cfg ? { cfg: w.cfg } : {}),
      }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 300);
    if (typeof window.showToast === 'function') window.showToast(`Exported ${fname}`, 'success', 1700);
  }

  function triggerImportCustomLayout() {
    const inp = document.getElementById('cwImportFileInput');
    if (inp) { inp.value = ''; inp.click(); }
  }

  function handleImportCustomLayoutFile(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        const list = Array.isArray(data) ? data : (Array.isArray(data.widgets) ? data.widgets : null);
        if (!list) throw new Error('Missing widgets array');
        const cleaned = list.map(_normalizeWidget).filter(Boolean).slice(0, 80);
        if (!cleaned.length) throw new Error('No valid widgets found');
        // Sanitize custom URLs to HTTPS only
        cleaned.forEach(w => { if (w.cfg && w.cfg.url && !/^https:\/\//i.test(w.cfg.url)) w.cfg.url = ''; });
        if (data.prefs && typeof data.prefs === 'object') {
          if (data.prefs.showDots !== undefined) _prefs.showDots = !!data.prefs.showDots;
          if (VALID_BGS.includes(data.prefs.defaultBg)) _prefs.defaultBg = data.prefs.defaultBg;
          _savePrefs(); syncCwPrefsUI();
        }
        _widgets = cleaned;
        _selectedUid = null;
        _saveWidgets();
        _renderCanvas();
        if (typeof window.showToast === 'function') window.showToast(`Imported ${cleaned.length} widgets`, 'success', 1700);
      } catch (e) {
        if (typeof window.showToast === 'function') window.showToast('Invalid layout JSON file', 'error', 1800);
      }
    };
    reader.readAsText(file);
  }

  function _ringSvg(pct, color) {
    const p = _clamp(Number(pct) || 0, 0, 100), r = 24, c = 2 * Math.PI * r, off = c - (p / 100) * c;
    return `<svg class="mncw-ring" viewBox="0 0 60 60"><circle cx="30" cy="30" r="${r}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="5"/><circle cx="30" cy="30" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 30 30)"/><text x="30" y="34" text-anchor="middle" class="mncw-ring-txt">${Math.round(p)}%</text></svg>`;
  }
  function _arcSvg(val, maxV, color, label) {
    const p = _clamp(Number(val) / Math.max(1, maxV), 0, 1);
    const len = 110;
    const off = len - p * len;
    return `<svg class="mncw-arc" viewBox="0 0 96 58"><path d="M 13 50 A 35 35 0 0 1 83 50" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="7" stroke-linecap="round"/><path d="M 13 50 A 35 35 0 0 1 83 50" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${len}" stroke-dashoffset="${off.toFixed(1)}"/><text x="48" y="45" text-anchor="middle" class="mncw-arc-txt">${_esc(label)}</text></svg>`;
  }
  function _sparkSvg(vals, color) {
    const pts = vals && vals.length >= 2 ? vals : [0, 0];
    const maxV = Math.max(10, ...pts) * 1.15;
    const W = 180, H = 34, p = 2, sx = (W - p * 2) / Math.max(1, pts.length - 1);
    const line = pts.map((v, i) => `${(p + i * sx).toFixed(1)},${(H - p - (Math.max(0, v) / maxV) * (H - p * 2)).toFixed(1)}`).join(' ');
    return `<svg class="mncw-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="${p},${H - p} ${line} ${(p + (pts.length - 1) * sx).toFixed(1)},${H - p}" fill="${color}" fill-opacity="0.18"/><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  function _analogClockSvg(now, isDummy) {
    const h = isDummy ? 10 : now.getHours() % 12, m = isDummy ? 9 : now.getMinutes(), sec = isDummy ? 32 : now.getSeconds();
    const ha = (h + m / 60) * 30, ma = (m + sec / 60) * 6, sa = sec * 6;
    let ticks = '';
    for (let i = 0; i < 12; i++) {
      const maj = i % 3 === 0;
      ticks += `<line x1="50" y1="${maj ? 10 : 12}" x2="50" y2="${maj ? 17 : 15.5}" stroke="${maj ? 'var(--text-main)' : 'var(--text-dim)'}" stroke-width="${maj ? 2.2 : 1.3}" stroke-linecap="round" transform="rotate(${i * 30} 50 50)"/>`;
    }
    return `<svg class="mncw-analog" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="rgba(148,163,184,0.06)" stroke="var(--border-main)" stroke-width="2"/>${ticks}<line x1="50" y1="50" x2="50" y2="27" stroke="var(--text-main)" stroke-width="3.2" stroke-linecap="round" transform="rotate(${ha.toFixed(1)} 50 50)"/><line x1="50" y1="50" x2="50" y2="18" stroke="var(--text-main)" stroke-width="2.1" stroke-linecap="round" transform="rotate(${ma.toFixed(1)} 50 50)"/><line x1="50" y1="56" x2="50" y2="15" stroke="#10b981" stroke-width="1.3" stroke-linecap="round" transform="rotate(${sa.toFixed(1)} 50 50)"/><circle cx="50" cy="50" r="3" fill="#10b981"/></svg>`;
  }
  function _switchHtml(key, on, disabled, busy) {
    return `<span role="switch" tabindex="${disabled ? '-1' : '0'}" class="mncw-sw${on ? ' is-on' : ''}${busy ? ' is-busy' : ''}${disabled ? ' is-disabled' : ''}" data-cw-sw="${key}" aria-checked="${on ? 'true' : 'false'}" aria-label="Toggle ${key}"><span class="mncw-sw-thumb"></span></span>`;
  }
  function _wmoDesc(code) {
    const c = Number(code);
    if (c === 0) return 'Clear Sky';
    if (c <= 3) return 'Partly Cloudy';
    if (c <= 48) return 'Foggy';
    if (c <= 67) return 'Rain';
    if (c <= 77) return 'Snow';
    if (c <= 82) return 'Showers';
    if (c >= 95) return 'Storm';
    return 'Cloudy';
  }
  function _getByPath(obj, path) {
    return (!obj || !path) ? undefined : String(path).split('.').reduce((acc, k) => (acc != null ? acc[k] : undefined), obj);
  }

  function _getDataSnap() {
    const d = window._lastDataCache || {};
    const r = d.router || {}, mem = r.memory || {}, sto = r.storage || {};
    const net = d.network || {}, up = net.uplink || {};
    const mob = d.mobile || {}, cell = mob.cellular || {}, batt = mob.battery || {};
    const tr = d.traffic || {};
    const obs = _obsCache || window._obsSnap || window._settingsObsSnap || {};
    const obsH = obs.health || {}, obsDns = obs.dns || {}, obsWh = obs.wifi_health || {};
    const geo = obs.router_geo || {};

    const clients = Array.isArray(d.clients) ? d.clients : [];
    const realClients = clients.filter(c => c && !c.is_self);
    const onlineClients = realClients.filter(c => c.connected !== false && c.status !== 'offline' && !c.blocked);
    const offlineClients = realClients.filter(c => c.connected === false || c.status === 'offline');
    const blockedClients = realClients.filter(c => c.blocked === true || c.status === 'blocked');

    let topDev = realClients.slice().sort((a, b) =>
      ((Number(b.total_bytes || 0) || (Number(b.rx_bytes || 0) + Number(b.tx_bytes || 0))) -
       (Number(a.total_bytes || 0) || (Number(a.rx_bytes || 0) + Number(a.tx_bytes || 0))))
    )[0] || null;
    if ((!topDev || (!topDev.total_bytes && !topDev.rx_bytes && !topDev.tx_bytes)) && Array.isArray(obs.top_devices) && obs.top_devices.length) topDev = obs.top_devices[0];

    const pings = Array.isArray(obs.pings) ? obs.pings : [];
    let ping = 0;
    const okP = pings.find(p => p && p.online !== false && Number(p.rtt_ms || p.ms || 0) > 0);
    if (okP) ping = Number(okP.rtt_ms || okP.ms || 0);
    if (ping <= 0 && Array.isArray(obs.ping_spark) && obs.ping_spark.length) {
      const lp = Number(obs.ping_spark[obs.ping_spark.length - 1] || 0); if (lp > 0) ping = lp;
    }
    if (ping <= 0) { const rtts = onlineClients.map(c => Number(c.ping_avg_ms || 0)).filter(x => x > 0); if (rtts.length) ping = rtts[0]; }

    const online = Boolean(up.connected === true || mob.connected === true || pings.some(p => p && p.online) || Boolean(net.wan_ip && net.wan_ip !== '--'));
    const rxMbps = Number(window._currentRxMbps ?? obs.rx_mbps ?? 0);
    const txMbps = Number(window._currentTxMbps ?? obs.tx_mbps ?? 0);
    const peakMbps = Number(obs.peak_mbps || 0);
    const rxTodayBytes = Number(obs.rx_today_bytes || tr.wan_rx_bytes || 0);
    const txTodayBytes = Number(obs.tx_today_bytes || tr.wan_tx_bytes || 0);
    const totBytes = rxTodayBytes + txTodayBytes;

    const cpu = Math.round(Number(window._cwLiveCpu ?? r.cpu_pct ?? obsH.cpu_pct ?? 0));
    const memTot = Number(mem.phys_total_mb || obsH.mem_total_mb || 432);
    const memUsed = Number(window._cwLivePhysUsed ?? mem.phys_used_mb ?? obsH.mem_used_mb ?? Math.max(0, memTot - Number(mem.phys_avail_mb || 0)));
    const memPct = Math.round(Number(window._cwLiveRamPct ?? mem.phys_used_pct ?? obsH.mem_pct ?? (memTot > 0 ? (memUsed * 100 / memTot) : 0)));
    const zramTot = Number(mem.zram_total_mb || obsH.zram_total_mb || 0);
    const zramMb = Number(mem.zram_used_mb || obsH.zram_used_mb || 0);
    const zramPct = Math.round(Number(window._cwLiveZramPct ?? mem.zram_used_pct ?? (zramTot > 0 ? (zramMb * 100 / zramTot) : 0)));
    const combMemTot = Math.max(1, memTot + zramTot);
    const combMemUsed = memUsed + zramMb;
    const combMemPct = Math.round(_clamp((combMemUsed * 100) / combMemTot, 0, 100));

    const flTot = Number(sto.total_mb || obsH.flash_total_mb || 0);
    const flFree = Number(sto.free_mb || obsH.flash_free_mb || 0);
    const flPct = Math.round(Number(sto.used_pct ?? (flTot > 0 ? ((flTot - flFree) * 100 / flTot) : 0)));
    const temp = Number(window._cwLiveTemp ?? r.temp_c ?? obsH.temp_c ?? 0);
    const uptimeStr = r.uptime || (obsH.uptime_sec ? `${Math.floor(obsH.uptime_sec / 86400) > 0 ? Math.floor(obsH.uptime_sec / 86400) + 'd ' : ''}${Math.floor((obsH.uptime_sec % 86400) / 3600)}h ${Math.floor((obsH.uptime_sec % 3600) / 60)}m` : '--');
    const loadStr = Array.isArray(r.load_avg) ? r.load_avg.join(' · ') : String(obsH.load1 ? `${obsH.load1} · ${obsH.load5 || '--'}` : '--');
    const conns = Number(obsH.conns || 0);
    const radios = Array.isArray(obs.radios) ? obs.radios : [];
    const r2 = radios.find(x => String(x.band || '').toLowerCase().includes('2'));
    const r5 = radios.find(x => String(x.band || '').toLowerCase().includes('5'));
    const wifiCount = Number(obsWh.total_wireless || 0) ||
      (Array.isArray(window._wifiAllClients)
        ? window._wifiAllClients.filter(x => x && x.connected !== false).length
        : onlineClients.filter(c => /wi-?fi|wlan|5g|2\.4/i.test(String(c.port || ''))).length);
    const meshes = Array.isArray(d.mesh_nodes) ? d.mesh_nodes : [];
    const onlineMesh = meshes.filter(m => m && m.online !== false);
    const usbDevs = Array.isArray(d.usb_devices) ? d.usb_devices : [];
    const adbPhone = usbDevs.find(u => u && (u.device_type === 'phone' || u.has_adb || u.adb_enabled)) || null;
    const topSite = (Array.isArray(obs.domain_rank) && obs.domain_rank[0]) || (Array.isArray(obs.top_apps) && obs.top_apps[0]) || null;
    const topCountry = Array.isArray(obs.countries) && obs.countries[0] || null;
    const dnsIp = net.dns_ip || (Array.isArray(obsDns.resolvers) && obsDns.resolvers[0]) || '';
    const fw = d.firmware || (document.getElementById('headerVer') || {}).textContent || 'MaxNet';
    const badgeEl = document.getElementById('topoNotificationBadge');
    const unreadNotifs = badgeEl && badgeEl.style.display !== 'none' ? (parseInt(badgeEl.textContent || '0', 10) || 0) : 0;
    const tsObj = _svcCache.ts || {};
    const tsUser = _extractTsUserName(tsObj);

    return {
      isDummy: false,
      r: { ...r, kernel: r.kernel || '', arch: obsH.arch || '' },
      net: { ...net, dns_ip: dnsIp, lan_ip: net.lan_ip || '10.0.0.1', wan_ip: net.wan_ip || obsH.wan_ip || '', gateway_ip: net.gateway_ip || obsH.gateway_ip || '' },
      up, mob, cell, batt, fw, online, ping, pings, rxMbps, txMbps, peakMbps,
      totBytes, rxTodayBytes, txTodayBytes,
      cpu, memPct, memUsed, memTot, zramPct, zramMb, zramTot,
      combMemPct, combMemUsed, combMemTot,
      flTot, flFree, flPct, temp, uptimeStr, loadStr, conns,
      healthScore: Number(obsWh.score_pct || (online ? 88 : 0)),
      dnsStats: { lookups: Number(obsDns.lookups_today || 0), cachePct: Number(obsDns.cache_pct || 0), blocked: Number(obsDns.blocked_today || 0) },
      clients: realClients, onlineClients, offlineClients, blockedClients, topDev, topSite, topCountry, geo,
      r2, r5, wifiCount, onlineMesh, adbPhone, unreadNotifs, tsUser,
      svc: {
        cf: _svcCache.cf || window._cfState || {},
        v2: _svcCache.v2 || window._v2rayState || {},
        ts: tsObj,
        ab: _svcCache.ab || window._adblockState || (obs.adblock || {}),
        game: _svcCache.game || {},
      },
      api: {
        weather: (_apiCache.weather && _apiCache.weather.data) || null,
        aqi: (_apiCache.aqi && _apiCache.aqi.data) || null,
        sun: (_apiCache.sun && _apiCache.sun.data) || null,
        crypto: (_apiCache.crypto && _apiCache.crypto.data) || null,
        fx: (_apiCache.fx && _apiCache.fx.data) || null,
        hn: (_apiCache.hn && _apiCache.hn.data) || null,
        quote: (_apiCache.quote && _apiCache.quote.data) || null,
        fact: (_apiCache.fact && _apiCache.fact.data) || null,
        advice: (_apiCache.advice && _apiCache.advice.data) || null,
        holiday: (_apiCache.holiday && _apiCache.holiday.data) || null,
      }
    };
  }

  function _renderWidgetContent(id, s, item) {
    // Premium Full Card Shortcut (s-card style!)
    const sc = SHORTCUT_MAP.get(id);
    if (sc) {
      return `
        <div class="mncw-scard" style="--sc-col:${sc.color};">
          <div class="mncw-scard-top">
            <div class="mncw-scard-icon"><svg viewBox="0 0 24 24">${sc.svg}</svg></div>
            <svg class="mncw-scard-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
          </div>
          <span class="mncw-scard-title">${_esc(sc.label)}</span>
        </div>
      `;
    }

    const now = new Date();
    const hour = s.isDummy ? 9 : now.getHours();
    const tStr = s.isDummy ? '09:41' : now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const hhStr = s.isDummy ? '09' : String(now.getHours()).padStart(2, '0');
    const mmStr = s.isDummy ? '41' : String(now.getMinutes()).padStart(2, '0');
    const utcStr = s.isDummy ? '04:11' : `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`;
    const dStr = s.isDummy ? 'Wed, Dec 23' : now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const wkDay = s.isDummy ? 'WEDNESDAY' : now.toLocaleDateString([], { weekday: 'long' }).toUpperCase();
    const dayNum = s.isDummy ? '23' : String(now.getDate());
    const monStr = s.isDummy ? 'DEC' : now.toLocaleDateString([], { month: 'short' }).toUpperCase();
    const pingCol = s.ping <= 0 ? 'var(--text-dim)' : (s.ping < 45 ? '#10b981' : (s.ping < 100 ? '#f59e0b' : '#ef4444'));
    const tempCol = s.temp >= 75 ? '#ef4444' : (s.temp >= 62 ? '#f59e0b' : '#10b981');
    const memCol = s.combMemPct >= 88 ? '#ef4444' : (s.combMemPct >= 72 ? '#f59e0b' : '#10b981');
    const svc = s.svc || {}, api = s.api || {};

    switch (id) {
      // HERO & TIME
      case 'greeting_hero':
      case 'greeting_centered':
      case 'greeting_status':
      case 'greeting_clock':
      case 'greeting_compact': {
        const customName = item && item.cfg && item.cfg.name ? item.cfg.name.trim() : '';
        const name = customName || s.tsUser || '';
        const greet = _timeGreeting(hour);
        const tail = s.uptimeStr && s.uptimeStr !== '--' ? `${s.uptimeStr} uptime` : (s.r.model || 'MaxNet Gateway');
        const line = `${dStr} · ${tail}`;
        const nameSpan = name ? `, <span>${_esc(name)}</span>` : '';
        if (id === 'greeting_centered') {
          return `<div class="mncw-greet is-centered"><span class="mncw-greet-eyebrow">${_esc(dStr)}</span><b class="mncw-greet-title">${_esc(greet)}${nameSpan}</b><span class="mncw-greet-pill"><i class="mncw-dot ${s.online ? 'is-on' : 'is-off'}"></i>${s.online ? 'Online' : 'Offline'} &middot; ${_esc(tail)}</span></div>`;
        }
        if (id === 'greeting_status') {
          return `<div class="mncw-greet-split"><div class="mncw-greet"><b class="mncw-greet-title">${_esc(greet)}${nameSpan}</b><span class="mncw-greet-sub">${_esc(line)}</span></div><div class="mncw-greet-stat"><i class="mncw-dot ${s.online ? 'is-on' : 'is-off'}"></i><div><b>${s.online ? 'ONLINE' : 'OFFLINE'}</b><span>${s.ping > 0 ? Math.round(s.ping) + ' ms' : (s.up.device || 'Gateway')}</span></div></div></div>`;
        }
        if (id === 'greeting_clock') {
          return `<div class="mncw-greet-split"><div class="mncw-greet"><b class="mncw-greet-title">${_esc(greet)}${nameSpan}</b><span class="mncw-greet-sub">${_esc(line)}</span></div><div class="mncw-greet-time">${_esc(tStr)}</div></div>`;
        }
        if (id === 'greeting_compact') {
          return `<div class="mncw-greet-ribbon"><i class="mncw-dot ${s.online ? 'is-on' : 'is-off'}"></i><b>${_esc(greet)}${nameSpan}</b><span class="mncw-greet-rsep">&middot;</span><span class="mncw-greet-rdate">${_esc(dStr)}</span></div>`;
        }
        return `<div class="mncw-greet"><b class="mncw-greet-title">${_esc(greet)}${nameSpan}</b><span class="mncw-greet-sub">${_esc(line)}</span></div>`;
      }
      case 'clock_analog':
        return `<div class="mncw-ring-wrap">${_analogClockSvg(now, s.isDummy)}</div><span class="mncw-sub" style="text-align:center;">${_esc(tStr)}</span>`;
      case 'clock_flip':
        return `<div class="mncw-flip-wrap"><span class="mncw-flip-tile">${_esc(hhStr)}</span><span class="mncw-flip-sep">:</span><span class="mncw-flip-tile is-accent">${_esc(mmStr)}</span></div><span class="mncw-sub" style="text-align:center;">${_esc(dStr)}</span>`;
      case 'clock_stacked':
        return `<div class="mncw-stacked-clk"><b>${_esc(hhStr)}</b><b class="is-accent">${_esc(mmStr)}</b></div><span class="mncw-clk-pill">${_esc(dStr)}</span>`;
      case 'clock_minimal':
        return `<div class="mncw-min-clk"><b>${_esc(tStr)}</b><span>${_esc(dStr)}</span></div>`;
      case 'clock_badge':
        return `<div class="mncw-cal-badge"><span class="mncw-cal-top">${_esc(monStr)}</span><b class="mncw-cal-num">${_esc(dayNum)}</b><span class="mncw-sub">${_esc(wkDay)} · ${_esc(tStr)}</span></div>`;
      case 'clock_live':
        return `<span class="mncw-lbl">${_esc(dStr)}</span><b class="mncw-huge">${_esc(tStr)}</b><span class="mncw-sub">Local time</span>`;
      case 'clock_world':
        return `<span class="mncw-lbl">World Time</span><div class="mncw-pair"><b>${_esc(tStr)}</b><b style="color:#38bdf8;">${_esc(utcStr)}</b></div><span class="mncw-sub">Local &middot; UTC</span>`;
      case 'firmware_badge':
        return `<span class="mncw-lbl">MaxNet OS</span><b class="mncw-mid" style="color:#10b981;">${_esc(s.fw)}</b><span class="mncw-sub">${_esc(s.r.model || 'Gateway')}</span>`;
      case 'notif_badge':
        return `<span class="mncw-lbl">Alerts</span><b class="mncw-huge" style="color:${s.unreadNotifs > 0 ? '#f59e0b' : '#10b981'};">${s.unreadNotifs}</b><span class="mncw-sub">${s.unreadNotifs > 0 ? 'Unread alerts' : 'All clear'}</span>`;

      // CONTROLS
      case 'quick_cmd_row': {
        const abOn = !!(svc.ab && svc.ab.enabled);
        const gmOn = !!(svc.game && svc.game.config && svc.game.config.enabled);
        const isDark = s.isDummy ? true : document.documentElement.getAttribute('data-theme') !== 'light';
        return `<div class="mncw-cmd-row">
          <div class="mncw-cmd-btn${abOn ? ' is-on' : ''}" data-cw-sw="ab"><span>AdBlock</span><b>${abOn ? 'ON' : 'OFF'}</b></div>
          <div class="mncw-cmd-btn${gmOn ? ' is-on is-rose' : ''}" data-cw-sw="game"><span>Gaming</span><b>${gmOn ? 'ON' : 'OFF'}</b></div>
          <div class="mncw-cmd-btn${isDark ? ' is-on is-sky' : ''}" data-cw-sw="theme"><span>Theme</span><b>${isDark ? 'DARK' : 'LIGHT'}</b></div>
        </div>`;
      }
      case 'sw_tailscale': {
        const ts = svc.ts || {}, on = Boolean(ts.running || ts.connected || ts.backend_state === 'Running');
        return `<div class="mncw-sw-head"><span class="mncw-lbl" style="color:#a855f7;">Tailscale</span>${_switchHtml('ts', on, !s.isDummy && ts.installed === false, _svcBusy.ts)}</div><b class="mncw-mid" style="color:${on ? '#a855f7' : 'var(--text-main)'};">${on ? 'ON' : 'OFF'}</b><span class="mncw-sub">${ts.installed === false ? 'Not installed' : _esc(ts.tailscale_ip || ts.ip || (on ? 'Connected' : 'Offline'))}</span>`;
      }
      case 'sw_adblock': {
        const ab = svc.ab || {}, on = !!ab.enabled;
        return `<div class="mncw-sw-head"><span class="mncw-lbl" style="color:#10b981;">Ad Blocker</span>${_switchHtml('ab', on, false, _svcBusy.ab)}</div><b class="mncw-mid" style="color:${on ? '#10b981' : 'var(--text-main)'};">${on ? 'ON' : 'OFF'}</b><span class="mncw-sub">${Number(ab.blocked_today || 0).toLocaleString()} blocked</span>`;
      }
      case 'sw_gaming': {
        const gm = (svc.game && svc.game.config) || {}, on = !!gm.enabled;
        return `<div class="mncw-sw-head"><span class="mncw-lbl" style="color:#f43f5e;">Gaming</span>${_switchHtml('game', on, false, _svcBusy.game)}</div><b class="mncw-mid" style="color:${on ? '#f43f5e' : 'var(--text-main)'};">${on ? 'BOOST' : 'OFF'}</b><span class="mncw-sub">${_esc(gm.profile || 'Low-latency QoS')}</span>`;
      }
      case 'sw_theme': {
        const isLight = s.isDummy ? false : document.documentElement.getAttribute('data-theme') === 'light';
        return `<div class="mncw-sw-head"><span class="mncw-lbl" style="color:#f59e0b;">Appearance</span>${_switchHtml('theme', !isLight, false, false)}</div><b class="mncw-mid">${isLight ? 'Light' : 'Dark'}</b><span class="mncw-sub">Tap to switch</span>`;
      }
      case 'sw_lite_mode': {
        const isLite = s.isDummy ? false : localStorage.getItem('maxnet_lite_mode') === '1';
        return `<div class="mncw-sw-head"><span class="mncw-lbl" style="color:#06b6d4;">Lite Mode</span>${_switchHtml('lite', isLite, false, false)}</div><b class="mncw-mid">${isLite ? 'ACTIVE' : 'NORMAL'}</b><span class="mncw-sub">Lower CPU mode</span>`;
      }
      case 'ts_status': {
        const ts = svc.ts || {}, on = Boolean(ts.connected || ts.running || ts.backend_state === 'Running');
        return `<span class="mncw-lbl" style="color:#a855f7;">Tailscale</span><b class="mncw-mid" style="color:${on ? '#a855f7' : 'var(--text-dim)'};">${on ? 'Connected' : 'Offline'}</b><span class="mncw-sub mncw-mono">${_esc(ts.tailscale_ip || ts.ip || 'Mesh VPN')}</span>`;
      }
      case 'adblock_stats': {
        const ab = svc.ab || {};
        return `<span class="mncw-lbl" style="color:#10b981;">DNS Shield</span><b class="mncw-big">${Number(ab.blocked_today || 0).toLocaleString()}</b><span class="mncw-sub">${Number(ab.rule_count || 0).toLocaleString()} rules</span>`;
      }

      // NETWORK
      case 'net_hero': {
        const up = s.up.device ? `${s.cell.operator || s.up.mode || 'Uplink'} · ${s.up.device}` : (s.net.wan_ip || 'Gateway');
        return `<div class="mncw-hero"><div><span class="mncw-lbl">Internet</span><div class="mncw-status-row"><i class="mncw-dot ${s.online ? 'is-on' : 'is-off'}"></i><b class="mncw-big">${s.online ? 'ONLINE' : 'OFFLINE'}</b></div><span class="mncw-sub">${_esc(up)}</span></div><div class="mncw-hero-stats"><div><span>PING</span><b style="color:${pingCol};">${s.ping > 0 ? Math.round(s.ping) + ' ms' : '--'}</b></div><div><span>DOWN</span><b style="color:#10b981;">${s.rxMbps.toFixed(1)}<small> Mb</small></b></div><div><span>UP</span><b style="color:#38bdf8;">${s.txMbps.toFixed(1)}<small> Mb</small></b></div></div></div>`;
      }
      case 'stat_strip':
        return `<div class="mncw-strip"><div><span>PING</span><b style="color:${pingCol};">${s.ping > 0 ? Math.round(s.ping) + ' ms' : '--'}</b></div><div><span>DOWNLOAD</span><b style="color:#10b981;">${s.rxMbps.toFixed(1)} Mbps</b></div><div><span>UPLOAD</span><b style="color:#38bdf8;">${s.txMbps.toFixed(1)} Mbps</b></div><div><span>DEVICES</span><b>${s.onlineClients.length} online</b></div></div>`;
      case 'net_status': {
        const up = s.up.device ? `${s.cell.operator || s.up.mode || 'Uplink'} · ${s.up.device}` : (s.net.wan_ip ? `IP ${s.net.wan_ip}` : 'Gateway Ready');
        return `<span class="mncw-lbl">Internet</span><div class="mncw-status-row"><i class="mncw-dot ${s.online ? 'is-on' : 'is-off'}"></i><b class="mncw-big">${s.online ? 'ONLINE' : 'OFFLINE'}</b></div><span class="mncw-sub">${_esc(up)}</span>`;
      }
      case 'live_ping':
        return `<span class="mncw-lbl">Ping</span><div class="mncw-inline-num"><b class="mncw-huge" style="color:${pingCol};">${s.ping > 0 ? Math.round(s.ping) : '--'}</b><span>ms</span></div><span class="mncw-sub">${s.ping > 0 ? (s.ping < 45 ? 'Excellent' : (s.ping < 100 ? 'Fair' : 'High')) : 'Live'}</span>`;
      case 'ping_spark':
        return `<div class="mncw-sw-head"><span class="mncw-lbl">Ping Trend</span><b style="font-family:var(--font-mono); color:${pingCol}; font-size:13px;">${s.ping > 0 ? Math.round(s.ping) + ' ms' : '--'}</b></div>${_sparkSvg(s.isDummy ? DUMMY_PING : _pingHist, '#10b981')}`;
      case 'ping_matrix': {
        const list = (s.pings && s.pings.length ? s.pings : [{ label: '1.1.1.1', rtt_ms: s.ping }]).slice(0, 3);
        return `<span class="mncw-lbl">Ping Matrix</span><div class="mncw-dl">${list.map(p => {
          const ms = Number(p.rtt_ms || p.ms || 0);
          const col = ms <= 0 ? 'var(--text-dim)' : (ms < 45 ? '#10b981' : (ms < 100 ? '#f59e0b' : '#ef4444'));
          return `<div class="mncw-dl-row"><span>${_esc(p.label || p.host || 'Host')}</span><b style="color:${col};">${ms > 0 ? Math.round(ms) + ' ms' : '--'}</b></div>`;
        }).join('')}</div>`;
      }
      case 'wan_ip': return `<span class="mncw-lbl">WAN IP</span><b class="mncw-mono-md">${_esc(s.net.wan_ip || '--')}</b><span class="mncw-sub">${_esc(s.up.device ? `via ${s.up.device}` : 'Upstream')}</span>`;
      case 'wan_gateway': return `<span class="mncw-lbl">LAN &amp; Gateway</span><b class="mncw-mono-md">${_esc(s.net.lan_ip || '10.0.0.1')}</b><span class="mncw-sub mncw-mono">GW ${_esc(s.net.gateway_ip || '--')}</span>`;
      case 'ipv6_status': { const v6 = s.net.public_ipv6 || ''; return `<span class="mncw-lbl">IPv6</span><b class="mncw-mid" style="color:${v6 ? '#a855f7' : 'var(--text-dim)'};">${v6 ? 'Active' : 'Unavailable'}</b><span class="mncw-sub mncw-mono">${_esc(v6 ? v6.slice(0, 22) + (v6.length > 22 ? '…' : '') : 'No global IPv6')}</span>`; }
      case 'dns_mode': return `<span class="mncw-lbl">DNS</span><b class="mncw-mono-md">${_esc(s.net.dns_ip || 'Auto ISP')}</b><span class="mncw-sub">Active resolver</span>`;
      case 'dns_stats': return `<span class="mncw-lbl">DNS Analytics</span><div class="mncw-tri"><div><b style="color:#38bdf8;">${s.dnsStats.cachePct}%</b><span>Cache</span></div><div><b>${s.dnsStats.lookups >= 1000 ? (s.dnsStats.lookups / 1000).toFixed(1) + 'k' : s.dnsStats.lookups}</b><span>Query</span></div><div><b style="color:#ef4444;">${s.dnsStats.blocked}</b><span>Blk</span></div></div>`;
      case 'health_score': return `<span class="mncw-lbl">Health Score</span><div class="mncw-ring-wrap">${_ringSvg(s.healthScore, s.healthScore >= 80 ? '#10b981' : (s.healthScore >= 55 ? '#f59e0b' : '#ef4444'))}</div><span class="mncw-sub">${s.healthScore >= 80 ? 'Optimal' : 'Check links'}</span>`;
      case 'uptime': return `<span class="mncw-lbl">Uptime</span><b class="mncw-mid">${_esc(s.uptimeStr)}</b><span class="mncw-sub">Since last boot</span>`;
      case 'uptime_pill': return `<div class="mncw-pill-card"><i class="mncw-dot is-on"></i><b>${_esc(s.uptimeStr)}</b></div>`;
      case 'day_progress': {
        const nowD = new Date(), passed = nowD.getHours() * 60 + nowD.getMinutes(), pct = Math.round((passed / 1440) * 100);
        const remH = Math.floor((1440 - passed) / 60), remM = (1440 - passed) % 60;
        return `<span class="mncw-lbl">Day Progress</span><b class="mncw-big" style="color:#f59e0b;">${pct}%</b><div class="mncw-bar"><i style="width:${pct}%; background:linear-gradient(90deg,#f59e0b,#38bdf8);"></i></div><span class="mncw-sub">${remH}h ${remM}m left</span>`;
      }
      case 'group_header': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || 'Group Title';
        return `<div class="mncw-grp-hdr" style="--accent-line:${_esc(c)};"><i class="mncw-grp-dot" style="background:${_esc(c)}; color:${_esc(c)};"></i><span class="mncw-grp-title">${_esc(lbl)}</span><span class="mncw-grp-line"></span></div>`;
      }
      case 'group_header_left': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || 'Group Title';
        return `<div class="mncw-grp-hdr" style="--accent-line:${_esc(c)};"><i class="mncw-grp-bar" style="background:${_esc(c)}; color:${_esc(c)};"></i><span class="mncw-grp-title">${_esc(lbl)}</span><span class="mncw-grp-line"></span></div>`;
      }
      case 'group_header_right': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || 'Group Title';
        return `<div class="mncw-grp-hdr is-right" style="--accent-line:${_esc(c)};"><span class="mncw-grp-line"></span><span class="mncw-grp-title">${_esc(lbl)}</span><i class="mncw-grp-dot" style="background:${_esc(c)}; color:${_esc(c)};"></i></div>`;
      }
      case 'group_header_pill': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || 'Section';
        return `<div class="mncw-grp-pill-wrap" style="--accent-line:${_esc(c)};"><i></i><span class="mncw-grp-pill"><b style="width:6px;height:6px;border-radius:99px;background:${_esc(c)};display:inline-block;"></b>${_esc(lbl)}</span><i></i></div>`;
      }
      case 'group_divider': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || 'Group';
        return `<div class="mncw-grp-pill-wrap" style="--accent-line:${_esc(c)};"><i></i><span class="mncw-grp-title" style="color:${_esc(c)};font-size:10px;">${_esc(lbl)}</span><i></i></div>`;
      }
      case 'divider_line': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || '';
        return lbl
          ? `<div class="mncw-grp-pill-wrap" style="--accent-line:${_esc(c)};"><i></i><span class="mncw-grp-title" style="color:${_esc(c)};font-size:9.5px;">${_esc(lbl)}</span><i></i></div>`
          : `<div class="mncw-div-line" style="--accent-line:${_esc(c)};"></div>`;
      }
      case 'divider_fade': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || '';
        return lbl
          ? `<div class="mncw-grp-pill-wrap" style="--accent-line:${_esc(c)};"><i style="border-top:1.5px dashed color-mix(in srgb,${_esc(c)} 48%,var(--border-main));height:0;background:none;"></i><span class="mncw-grp-title" style="color:${_esc(c)};font-size:9.5px;">${_esc(lbl)}</span><i style="border-top:1.5px dashed color-mix(in srgb,${_esc(c)} 48%,var(--border-main));height:0;background:none;"></i></div>`
          : `<div class="mncw-div-dash" style="--accent-line:${_esc(c)};"></div>`;
      }
      case 'maxnet_brand':
        return `<div class="mncw-brand-card"><svg class="mncw-brand-logo" viewBox="85 50 310 245" xmlns="http://www.w3.org/2000/svg" aria-label="MaxNet Logo"><g fill="none" stroke-linecap="round"><circle class="mono-fill" cx="240" cy="144" r="6"/><path class="mono-stroke" d="M 223 127 A 24 24 0 0 1 257 127" stroke-width="6.5"/><path class="mono-stroke" d="M 210 114 A 42 42 0 0 1 270 114" stroke-width="6.5"/><path class="mono-stroke" d="M 197 101 A 60 60 0 0 1 283 101" stroke-width="6.5"/></g><rect class="mono-fill" x="126" y="56" width="17" height="48" rx="8.5" transform="rotate(-9 134.5 104)"/><rect class="mono-fill" x="337" y="56" width="17" height="48" rx="8.5" transform="rotate(9 345.5 104)"/><path class="mono-fill" d="M 108 248 L 130 112 L 160 112 L 240 196 L 320 112 L 350 112 L 372 248 L 340 248 L 324 148 L 240 230 L 156 148 L 140 248 Z"/><polygon class="cutout-fill" points="107,204 152,177 150,186 105,213"/><path class="data-pulse" d="M 144 126 L 240 214 L 336 126"/><rect class="mono-fill" x="94" y="244" width="292" height="38" rx="19"/><rect class="cutout-fill" x="122" y="259" width="36" height="8" rx="4"/><circle class="cutout-fill" cx="314" cy="263" r="2.8"/><circle class="cutout-fill" cx="327" cy="263" r="2.8"/><circle class="cutout-fill" cx="340" cy="263" r="2.8"/></svg><div class="mncw-brand-text"><b class="mncw-brand-title">MAXNET</b><span class="mncw-brand-slogan">Max out your net!</span></div></div>`;
      case 'maxnet_credits':
        return `<div class="mncw-credits-card"><div class="mncw-credits-line1"><span>Created and developed with</span><svg class="mncw-heart-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></div><div class="mncw-credits-author"><span>Mahendra Mali</span><span class="mncw-max-cap">MAX</span></div></div>`;
      case 'maxnet_quote': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const txt = (item && item.cfg && item.cfg.text) || 'Speed is nothing without control. Own every packet.';
        return `<div class="mncw-mnquote"><span class="mncw-mnquote-txt">&ldquo;${_esc(txt)}&rdquo;</span><span class="mncw-mnquote-sub" style="color:${_esc(c)};">MAXNET</span></div>`;
      }
      case 'spacer_block':
        return `<div class="mncw-spacer-box">Spacer</div>`;
      case 'note_card': {
        const c = (item && item.cfg && item.cfg.color) || '#f59e0b';
        const lbl = (item && item.cfg && item.cfg.label) || 'Quick Note';
        const txt = (item && item.cfg && item.cfg.text) || 'Tap T on toolbar to add a note, Wi-Fi guest info, or reminder.';
        return `<span class="mncw-lbl" style="color:${_esc(c)};">${_esc(lbl)}</span><div class="mncw-note-txt">${_esc(txt)}</div>`;
      }
      case 'status_banner': {
        const c = (item && item.cfg && item.cfg.color) || '#38bdf8';
        const lbl = (item && item.cfg && item.cfg.label) || 'My Network Zone';
        return `<span class="mncw-lbl" style="color:${_esc(c)};">Banner</span><b class="mncw-banner-txt">${_esc(lbl)}</b>`;
      }
      case 'quick_links_bar':
        return `<span class="mncw-lbl">Quick Links</span><div class="mncw-ql-grid">
          <button type="button" class="mncw-ql-btn" data-cw-open-page="acc-wifi" style="color:#10b981;"><svg viewBox="0 0 24 24"><path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/></svg>Wi-Fi</button>
          <button type="button" class="mncw-ql-btn" data-cw-open-page="acc-lan-clients" style="color:#38bdf8;"><svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/></svg>Devices</button>
          <button type="button" class="mncw-ql-btn" data-cw-open-page="acc-security" style="color:#f59e0b;"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>Security</button>
          <button type="button" class="mncw-ql-btn" data-cw-open-page="acc-terminal-cli" style="color:#a855f7;"><svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>Shell</button>
        </div>`;
      case 'sec_overview': {
        const abOn = Boolean(s.svc.ab && s.svc.ab.enabled);
        const cfOn = Boolean(s.svc.cf && (s.svc.cf.tunnel_connected || s.svc.cf.running));
        const tsOn = Boolean(s.svc.ts && (s.svc.ts.connected || s.svc.ts.running));
        const v2On = Boolean(s.svc.v2 && s.svc.v2.mode && s.svc.v2.mode !== 'off');
        const pill = (on, lbl) => `<span class="mncw-sec-pill${on ? ' is-on' : ''}">${on ? '&#9679;' : '&#9675;'} ${lbl}</span>`;
        return `<span class="mncw-lbl">Security Shield</span><div class="mncw-sec-pills">${pill(abOn, 'AdBlock')}${pill(true, 'Firewall')}${pill(tsOn, 'Tailscale')}${pill(cfOn, 'Cloudflare')}${pill(v2On, 'V2Ray')}</div><span class="mncw-sub">${abOn && s.svc.ab.blocked_today ? s.svc.ab.blocked_today.toLocaleString() + ' blocked today' : 'Protection status'}</span>`;
      }
      case 'isp_summary': {
        const g = s.geo || {};
        const v6 = !!s.net.public_ipv6;
        return `<span class="mncw-lbl">ISP &amp; Public IP</span><b class="mncw-mono-md">${_esc(g.ip || s.net.wan_ip || '--')}</b><span class="mncw-sub">${_esc([g.city, g.country].filter(Boolean).join(', ') || s.up.device || 'Gateway')} &middot; ${v6 ? 'IPv4 + IPv6' : 'IPv4'}</span>`;
      }
      case 'wan_uptime_ping':
        return `<span class="mncw-lbl">Gateway Pulse</span><div class="mncw-dl"><div class="mncw-dl-row"><span>GW</span><b class="mncw-mono">${_esc(s.net.gateway_ip || '--')}</b></div><div class="mncw-dl-row"><span>DNS</span><b class="mncw-mono">${_esc(s.net.dns_ip || 'Auto')}</b></div><div class="mncw-dl-row"><span>Ping</span><b style="color:${pingCol};">${s.ping > 0 ? Math.round(s.ping) + ' ms' : '--'}</b></div></div>`;
      case 'today_rx_tx':
        return `<span class="mncw-lbl">Today Transfer</span><div class="mncw-pair-cards"><div><span style="color:#10b981;">&darr; DOWN</span><b>${_fmtBytes(s.rxTodayBytes)}</b></div><div><span style="color:#38bdf8;">&uarr; UP</span><b>${_fmtBytes(s.txTodayBytes)}</b></div></div>`;
      case 'cell_compact': {
        const rsrp = Number(s.cell.rsrp_dbm || -120);
        const bars = rsrp >= -85 ? 4 : (rsrp >= -95 ? 3 : (rsrp >= -105 ? 2 : (rsrp >= -115 ? 1 : 0)));
        return `<span class="mncw-lbl">${_esc(s.cell.operator || 'Cellular')}</span><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;"><b class="mncw-mid" style="color:#10b981;">${_esc(s.cell.band || '5G')}</b><div class="mncw-sig-bars"><i class="${bars>=1?'on':''}" style="height:25%"></i><i class="${bars>=2?'on':''}" style="height:50%"></i><i class="${bars>=3?'on':''}" style="height:75%"></i><i class="${bars>=4?'on':''}" style="height:100%"></i></div></div><span class="mncw-sub">${s.cell.rsrp_dbm ? s.cell.rsrp_dbm + ' dBm' : 'No signal'}</span>`;
      }

      // SPEED
      case 'speed_arc':
        return `<span class="mncw-lbl">Download</span><div class="mncw-ring-wrap">${_arcSvg(s.rxMbps, Math.max(100, s.peakMbps || 200), '#10b981', s.rxMbps.toFixed(0))}</div><span class="mncw-sub" style="text-align:center;">Mbps &middot; &uarr; ${s.txMbps.toFixed(1)}</span>`;
      case 'net_activity_bars': {
        const pts = (s.isDummy ? DUMMY_HIST : _speedHist).slice(-16);
        const maxV = Math.max(10, ...pts.map(p => p.rx));
        const bars = pts.map(p => `<i style="height:${Math.max(10, Math.round((p.rx / maxV) * 100))}%;"></i>`).join('');
        return `<div class="mncw-sw-head"><span class="mncw-lbl">Throughput</span><b style="font-family:var(--font-mono); color:#10b981; font-size:12px;">${s.rxMbps.toFixed(1)} Mbps</b></div><div class="mncw-hb">${bars || '<i style="height:12%"></i>'}</div>`;
      }
      case 'dl_speed': return `<span class="mncw-lbl">Download</span><div class="mncw-inline-num"><b class="mncw-huge" style="color:#10b981;">${s.rxMbps.toFixed(1)}</b><span>Mbps</span></div><span class="mncw-sub">&darr; Downstream</span>`;
      case 'ul_speed': return `<span class="mncw-lbl">Upload</span><div class="mncw-inline-num"><b class="mncw-huge" style="color:#38bdf8;">${s.txMbps.toFixed(1)}</b><span>Mbps</span></div><span class="mncw-sub">&uarr; Upstream</span>`;
      case 'speed_dual': return `<span class="mncw-lbl">Live Speed</span><div class="mncw-pair"><b style="color:#10b981;">&darr; ${s.rxMbps.toFixed(1)}</b><b style="color:#38bdf8;">&uarr; ${s.txMbps.toFixed(1)}</b></div><span class="mncw-sub">Mbps real-time</span>`;
      case 'speed_graph': {
        const pts = s.isDummy ? DUMMY_HIST : (_speedHist.length >= 2 ? _speedHist : [{ rx: 0, tx: 0 }, { rx: s.rxMbps, tx: s.txMbps }]);
        const maxV = Math.max(4, ...pts.map(p => Math.max(p.rx, p.tx))) * 1.18;
        const W = 320, H = 74, pad = 4, sx = (W - pad * 2) / Math.max(1, pts.length - 1);
        const path = k => pts.map((p, i) => `${(pad + i * sx).toFixed(1)},${(H - pad - (p[k] / maxV) * (H - pad * 2)).toFixed(1)}`).join(' ');
        const rxL = path('rx'), txL = path('tx');
        return `<div class="mncw-sg-head"><div><span class="mncw-lbl">Live Speed</span><div class="mncw-pair"><b style="color:#10b981;">&darr; ${s.rxMbps.toFixed(1)}</b><b style="color:#38bdf8;">&uarr; ${s.txMbps.toFixed(1)}</b></div></div><span class="mncw-sub">${s.totBytes > 0 ? _fmtBytes(s.totBytes) : 'Mbps'}</span></div><svg class="mncw-sg-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="${pad},${H - pad} ${rxL} ${(pad + (pts.length - 1) * sx).toFixed(1)},${H - pad}" fill="rgba(16,185,129,0.22)"/><polyline points="${rxL}" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${txL}" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      }
      case 'peak_speed': return `<span class="mncw-lbl">Peak Today</span><div class="mncw-inline-num"><b class="mncw-huge" style="color:#f59e0b;">${s.peakMbps.toFixed(1)}</b><span>Mbps</span></div><span class="mncw-sub">Max throughput</span>`;
      case 'traffic_split': {
        const tot = Math.max(1, s.rxTodayBytes + s.txTodayBytes), rxPct = Math.round((s.rxTodayBytes * 100) / tot);
        return `<span class="mncw-lbl">Traffic Split</span><div class="mncw-split-bar"><i style="width:${rxPct}%; background:#10b981;"></i><i style="width:${100 - rxPct}%; background:#38bdf8;"></i></div><div class="mncw-split-lbl"><span style="color:#10b981;">&darr; ${_fmtBytes(s.rxTodayBytes)}</span><span style="color:#38bdf8;">&uarr; ${_fmtBytes(s.txTodayBytes)}</span></div>`;
      }
      case 'today_usage': return `<span class="mncw-lbl">Today Usage</span><b class="mncw-big">${s.totBytes > 0 ? _fmtBytes(s.totBytes) : '--'}</b><span class="mncw-sub">RX + TX combined</span>`;

      // SYSTEM
      case 'memory_ring': return `<span class="mncw-lbl">Memory</span><div class="mncw-ring-wrap">${_ringSvg(s.combMemPct, memCol)}</div><span class="mncw-sub">${Math.round(s.combMemUsed)}/${Math.round(s.combMemTot)} MB</span>`;
      case 'memory_bar': return `<span class="mncw-lbl">Memory</span><b class="mncw-big">${s.combMemPct}%</b><div class="mncw-bar"><i style="width:${s.combMemPct}%; background:${memCol};"></i></div><span class="mncw-sub">${Math.round(s.combMemUsed)} / ${Math.round(s.combMemTot)} MB</span>`;
      case 'cpu_arc': return `<span class="mncw-lbl">CPU Load</span><div class="mncw-ring-wrap">${_arcSvg(s.cpu, 100, '#38bdf8', s.cpu + '%')}</div><span class="mncw-sub" style="text-align:center;">Processor</span>`;
      case 'cpu_gauge': return `<span class="mncw-lbl">CPU Load</span><div class="mncw-ring-wrap">${_ringSvg(s.cpu, '#38bdf8')}</div><span class="mncw-sub">Processor</span>`;
      case 'cpu_spark': return `<div class="mncw-sw-head"><span class="mncw-lbl">CPU Trend</span><b style="font-family:var(--font-mono); color:#38bdf8; font-size:13px;">${s.cpu}%</b></div>${_sparkSvg(s.isDummy ? DUMMY_CPU : _cpuHist, '#38bdf8')}`;
      case 'ram_gauge': return `<span class="mncw-lbl">RAM Usage</span><div class="mncw-ring-wrap">${_ringSvg(s.memPct, '#10b981')}</div><span class="mncw-sub">${Math.round(s.memUsed)}/${Math.round(s.memTot)} MB</span>`;
      case 'ram_bar': return `<span class="mncw-lbl">Memory Pools</span><div class="mncw-bar-row"><span>Main</span><div class="mncw-bar"><i style="width:${_clamp(s.memPct, 0, 100)}%; background:#10b981;"></i></div><b>${s.memPct}%</b></div><div class="mncw-bar-row"><span>Swap</span><div class="mncw-bar"><i style="width:${_clamp(s.zramPct, 0, 100)}%; background:#a855f7;"></i></div><b>${s.zramPct}%</b></div>`;
      case 'storage_bar': return `<span class="mncw-lbl">Flash Storage</span><b class="mncw-big">${s.flPct}%</b><div class="mncw-bar"><i style="width:${_clamp(s.flPct, 0, 100)}%; background:#a855f7;"></i></div><span class="mncw-sub">${s.flFree > 0 ? Math.round(s.flFree) + ' MB free' : 'OverlayFS'}</span>`;
      case 'temp_card': return `<span class="mncw-lbl">Core Temp</span><b class="mncw-huge" style="color:${tempCol};">${s.temp > 0 ? Math.round(s.temp) + '°C' : '--°C'}</b><span class="mncw-sub">${s.temp >= 75 ? 'Hot' : (s.temp >= 62 ? 'Warm' : 'Cool')}</span>`;
      case 'system_capsule': {
        const zStr = s.zramTot > 0 ? `${s.zramPct}%` : (s.zramMb > 0 ? `${Math.round(s.zramMb)}M` : '0%');
        const tStr = s.temp > 0 ? `${Math.round(s.temp)}°C` : '--°C';
        return `<div class="mncw-tele-capsule">
          <div class="mncw-tc-item"><svg viewBox="0 0 24 24" style="stroke:#38bdf8;"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3m6-3v3M9 20v3m6-3v3M20 9h3m-3 6h3M1 9h3m-3 6h3"/></svg><span>CPU</span><b style="color:#38bdf8;">${s.cpu}%</b></div>
          <i class="mncw-tc-sep"></i>
          <div class="mncw-tc-item"><svg viewBox="0 0 24 24" style="stroke:#10b981;"><path d="M6 19v-3m4 3v-6m4 3v-2m4 5V5"/><rect x="2" y="3" width="20" height="18" rx="2"/></svg><span>RAM</span><b style="color:#10b981;">${s.memPct}%</b></div>
          <i class="mncw-tc-sep"></i>
          <div class="mncw-tc-item"><svg viewBox="0 0 24 24" style="stroke:#a855f7;"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg><span>ZRAM</span><b style="color:#a855f7;">${zStr}</b></div>
          <i class="mncw-tc-sep"></i>
          <div class="mncw-tc-item"><svg viewBox="0 0 24 24" style="stroke:${tempCol};"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg><span>TEMP</span><b style="color:${tempCol};">${tStr}</b></div>
        </div>`;
      }
      case 'vitals_quad': return `<span class="mncw-lbl">System Vitals</span><div class="mncw-quad"><div><span>CPU</span><b style="color:#38bdf8;">${s.cpu}%</b></div><div><span>MEM</span><b style="color:${memCol};">${s.combMemPct}%</b></div><div><span>DISK</span><b style="color:#a855f7;">${s.flPct}%</b></div><div><span>TEMP</span><b style="color:${tempCol};">${s.temp > 0 ? Math.round(s.temp) + '°' : '--'}</b></div></div>`;
      case 'zram_card': return `<span class="mncw-lbl">ZRAM</span><b class="mncw-big" style="color:#a855f7;">${s.zramPct}%</b><span class="mncw-sub">${Math.round(s.zramMb)} MB used</span>`;
      case 'load_avg': return `<span class="mncw-lbl">Load Avg</span><b class="mncw-mono-md">${_esc(s.loadStr)}</b><span class="mncw-sub">1m · 5m · 15m</span>`;
      case 'router_info': return `<span class="mncw-lbl">Hardware</span><b class="mncw-mid">${_esc(s.r.model || 'MaxNet Gateway')}</b><span class="mncw-sub mncw-mono">${_esc([s.r.arch, s.r.kernel ? `Linux ${s.r.kernel}` : ''].filter(Boolean).join(' · ') || 'OpenWrt')}</span>`;

      // DEVICES
      case 'clients_online': return `<span class="mncw-lbl">Online</span><b class="mncw-huge" style="color:#10b981;">${s.onlineClients.length}</b><span class="mncw-sub">Active devices</span>`;
      case 'clients_total': return `<span class="mncw-lbl">Devices</span><div class="mncw-tri"><div><b style="color:#10b981;">${s.onlineClients.length}</b><span>On</span></div><div><b>${s.offlineClients.length}</b><span>Off</span></div><div><b style="color:#ef4444;">${s.blockedClients.length}</b><span>Blk</span></div></div>`;
      case 'top_device': { const dn = s.topDev ? (s.topDev.name || s.topDev.hostname || s.topDev.ip || '--') : '--'; const tb = s.topDev ? (Number(s.topDev.total_bytes || 0) || (Number(s.topDev.rx_bytes || 0) + Number(s.topDev.tx_bytes || 0))) : 0; return `<span class="mncw-lbl">Top Device</span><b class="mncw-mid">${_esc(dn)}</b><span class="mncw-sub">${tb > 0 ? _fmtBytes(tb) : (s.topDev ? _esc(s.topDev.ip || 'Online') : 'No data')}</span>`; }
      case 'top_site': { const sn = s.topSite ? (s.topSite.domain || s.topSite.app_name || s.topSite.name || '--') : '--'; const sub = s.topSite ? (Number(s.topSite.bytes || 0) > 0 ? _fmtBytes(s.topSite.bytes) : (s.topSite.queries ? s.topSite.queries + ' req' : 'Active')) : 'Waiting for DNS'; return `<span class="mncw-lbl">Top Site</span><b class="mncw-mid">${_esc(sn)}</b><span class="mncw-sub">${_esc(sub)}</span>`; }
      case 'top_country': { const c = s.topCountry; return `<span class="mncw-lbl">Top Country</span><b class="mncw-mid">${c ? _esc(c.country || c.country_code || '--') : '--'}</b><span class="mncw-sub">${c && c.share_pct ? `${Math.round(c.share_pct)}% of traffic` : 'External flows'}</span>`; }
      case 'active_conns': return `<span class="mncw-lbl">Connections</span><b class="mncw-big">${s.conns > 0 ? s.conns.toLocaleString() : s.onlineClients.length}</b><span class="mncw-sub">${s.conns > 0 ? 'Live flows' : 'Active peers'}</span>`;
      case 'device_mini_list': {
        const rows = s.onlineClients.slice(0, 4).map(c => { const nm = c.name || c.hostname || c.ip || 'Device'; const tb = Number(c.total_bytes || 0) || (Number(c.rx_bytes || 0) + Number(c.tx_bytes || 0)); return `<div class="mncw-dl-row"><span>${_esc(nm)}</span><b>${tb > 0 ? _fmtBytes(tb) : _esc(c.ip || '')}</b></div>`; }).join('');
        return `<span class="mncw-lbl">Online (${s.onlineClients.length})</span><div class="mncw-dl">${rows || '<span class="mncw-sub">No online devices</span>'}</div>`;
      }

      // WI-FI
      case 'wifi_dual': return `<span class="mncw-lbl">Wi-Fi Radios</span><div class="mncw-pair-cards"><div><span style="color:#38bdf8;">2.4G</span><b>${s.r2 ? `Ch ${_esc(s.r2.channel)}` : 'ON'}</b></div><div><span style="color:#10b981;">5G</span><b>${s.r5 ? `Ch ${_esc(s.r5.channel)}` : 'ON'}</b></div></div>`;
      case 'wifi_2g': return `<span class="mncw-lbl" style="color:#38bdf8;">2.4 GHz</span><b class="mncw-mid">${s.r2 ? `Ch ${_esc(s.r2.channel || 'Auto')}` : 'Active'}</b><span class="mncw-sub">${s.r2 ? `${Number(s.r2.width_mhz) || 20} MHz · ${Number(s.r2.clients) || 0} dev` : 'Long Range'}</span>`;
      case 'wifi_5g': return `<span class="mncw-lbl" style="color:#10b981;">5 GHz</span><b class="mncw-mid">${s.r5 ? `Ch ${_esc(s.r5.channel || 'Auto')}` : 'Active'}</b><span class="mncw-sub">${s.r5 ? `${Number(s.r5.width_mhz) || 80} MHz · ${Number(s.r5.clients) || 0} dev` : 'Max Speed'}</span>`;
      case 'wifi_clients': return `<span class="mncw-lbl">Wi-Fi Clients</span><b class="mncw-huge" style="color:#38bdf8;">${Number(s.wifiCount) || 0}</b><span class="mncw-sub">Wireless active</span>`;
      case 'mesh_nodes': { const n = s.onlineMesh.length, first = s.onlineMesh[0], sig = first && first.telemetry && first.telemetry.backhaul && first.telemetry.backhaul.signal_dbm; return `<span class="mncw-lbl">Nodes</span><b class="mncw-big" style="color:#a855f7;">${n} Online</b><span class="mncw-sub">${sig ? `Backhaul ${_esc(sig)} dBm` : (n ? 'Secure tunnel' : 'No nodes')}</span>`; }

      // USB & ADB
      case 'usb_tether': return `<span class="mncw-lbl">USB Tethering</span><b class="mncw-mid" style="color:${s.up.connected ? '#10b981' : 'var(--text-dim)'};">${_esc(s.up.device || '--')}</b><span class="mncw-sub">${_esc(s.up.speed_mbps ? `${s.up.speed_mbps} Mbps link` : (s.up.connected ? 'Connected' : 'Offline'))}</span>`;
      case 'adb_phone': { const m = s.mob, lbl = m.model || (s.adbPhone && (s.adbPhone.model || s.adbPhone.brand)) || 'No phone'; return `<span class="mncw-lbl">ADB Handset</span><b class="mncw-mid">${_esc(lbl)}</b><span class="mncw-sub">${m.connected ? `${_esc(m.os || 'Android')} · ${_esc(s.batt.level ?? '--')}%` : 'Connect USB'}</span>`; }
      case 'cell_signal': return `<span class="mncw-lbl">${_esc(s.cell.operator || 'Cellular')}</span><b class="mncw-mid" style="color:#10b981;">${_esc(s.cell.band || s.cell.network || '--')}</b><span class="mncw-sub">${s.cell.rsrp_dbm ? `${_esc(s.cell.rsrp_dbm)} dBm · SINR ${_esc(s.cell.sinr_db ?? '--')}` : 'No signal data'}</span>`;
      case 'phone_batt': return `<span class="mncw-lbl">Phone Battery</span><b class="mncw-huge" style="color:#10b981;">${s.batt.level !== undefined ? _esc(s.batt.level) + '%' : '--'}</b><span class="mncw-sub">${s.batt.temp_c ? `${_esc(s.batt.temp_c)}°C · ${_esc(s.batt.status || '')}` : 'USB Handset'}</span>`;
      case 'battery_bar': { const lv = _clamp(Number(s.batt.level ?? 0), 0, 100); return `<div class="mncw-sw-head"><span class="mncw-lbl">Handset</span><b style="font-family:var(--font-mono); color:#10b981;">${s.batt.level !== undefined ? lv + '%' : '--'}</b></div><div class="mncw-batt-shell"><i style="width:${lv}%; background:${lv < 20 ? '#ef4444' : '#10b981'};"></i></div>`; }

      // OPEN API (All Live-Verified HTTP 200 + CORS!)
      case 'api_weather': { const w = api.weather, city = (s.geo && s.geo.city) || 'Local'; return `<span class="mncw-lbl">Weather · ${_esc(city)}</span><div class="mncw-inline-num"><b class="mncw-huge" style="color:#38bdf8;">${w ? Math.round(w.temp) + '°' : '--°'}</b><span>C</span></div><span class="mncw-sub">${w ? `${_esc(w.desc)} · ${Math.round(w.hum)}% RH` : 'Fetching…'}</span>`; }
      case 'api_uv': { const w = api.weather, uv = w && w.uv !== undefined ? Number(w.uv) : null; return `<span class="mncw-lbl">UV &amp; Feels</span><div class="mncw-inline-num"><b class="mncw-huge" style="color:${uv && uv >= 6 ? '#f59e0b' : '#10b981'};">${uv !== null ? uv.toFixed(1) : '--'}</b><span>UV</span></div><span class="mncw-sub">${w && w.feels !== undefined ? `Feels like ${Math.round(w.feels)}°C` : 'Loading…'}</span>`; }
      case 'api_aqi': { const a = api.aqi, col = !a ? 'var(--text-dim)' : (a.aqi <= 50 ? '#10b981' : (a.aqi <= 100 ? '#f59e0b' : '#ef4444')); return `<span class="mncw-lbl">Air Quality</span><div class="mncw-inline-num"><b class="mncw-huge" style="color:${col};">${a ? Math.round(a.aqi) : '--'}</b><span>AQI</span></div><span class="mncw-sub">${a ? `PM2.5 ${a.pm25} µg/m³` : 'Loading…'}</span>`; }
      case 'api_sun': { const sn = api.sun; return `<span class="mncw-lbl">Sun Schedule</span><div class="mncw-pair"><b style="color:#f59e0b;">&#9728; ${sn ? _esc(sn.rise) : '--:--'}</b><b style="color:#a855f7;">&#9790; ${sn ? _esc(sn.set) : '--:--'}</b></div><span class="mncw-sub">Sunrise &middot; Sunset</span>`; }
      case 'api_crypto': { const c = api.crypto; return `<span class="mncw-lbl">Crypto · USD</span><div class="mncw-dl"><div class="mncw-dl-row"><span>BTC</span><b style="color:#f59e0b;">${c ? '$' + Math.round(c.btc).toLocaleString() : '--'}</b></div><div class="mncw-dl-row"><span>ETH</span><b style="color:#38bdf8;">${c ? '$' + Math.round(c.eth).toLocaleString() : '--'}</b></div><div class="mncw-dl-row"><span>SOL</span><b style="color:#a855f7;">${c && c.sol ? '$' + Math.round(c.sol).toLocaleString() : '--'}</b></div></div>`; }
      case 'api_fx': { const fx = api.fx; return `<span class="mncw-lbl">FX · 1 USD</span><div class="mncw-tri"><div><b style="color:#10b981;">&#8377;${fx ? fx.inr.toFixed(1) : '--'}</b><span>INR</span></div><div><b style="color:#38bdf8;">&#8364;${fx ? fx.eur.toFixed(2) : '--'}</b><span>EUR</span></div><div><b style="color:#a855f7;">&pound;${fx && fx.gbp ? fx.gbp.toFixed(2) : '--'}</b><span>GBP</span></div></div>`; }
      case 'api_hn_top': { const hn = api.hn; return `<span class="mncw-lbl" style="color:#f97316;">Tech News #1</span><span class="mncw-quote-txt">${_esc(hn ? hn.title : 'Loading top story…')}</span><span class="mncw-sub">${hn ? `${hn.score} points · Hacker News` : 'Live feed'}</span>`; }
      case 'api_quote': { const q = api.quote; return `<span class="mncw-lbl" style="color:#a855f7;">Daily Quote</span><span class="mncw-quote-txt">&ldquo;${_esc(q ? q.quote : 'Loading quote…')}&rdquo;</span><span class="mncw-sub">${q ? `— ${_esc(q.author)}` : ''}</span>`; }
      case 'api_fact': { const f = api.fact; return `<span class="mncw-lbl" style="color:#06b6d4;">Daily Fact</span><span class="mncw-quote-txt">${_esc(f ? f.text : 'Loading fact…')}</span>`; }
      case 'api_advice': { const ad = api.advice; return `<span class="mncw-lbl" style="color:#10b981;">Focus Tip</span><span class="mncw-quote-txt">${_esc(ad ? ad.text : 'Loading tip…')}</span>`; }
      case 'api_holiday': { const h = api.holiday; return `<span class="mncw-lbl" style="color:#f59e0b;">Next Holiday</span><b class="mncw-mid">${_esc(h ? h.name : '--')}</b><span class="mncw-sub">${_esc(h ? h.date : 'Upcoming')}</span>`; }
      case 'api_public_ip': { const g = s.geo || {}; return `<span class="mncw-lbl">Public IP &amp; Geo</span><b class="mncw-mono-md">${_esc(g.ip || s.net.wan_ip || '--')}</b><span class="mncw-sub">${_esc([g.city, g.country].filter(Boolean).join(', ') || 'Router geo')}</span>`; }
      case 'api_custom': {
        const cfg = (item && item.cfg) || {}, lbl = cfg.label || 'Custom API';
        if (s.isDummy) return `<span class="mncw-lbl">${_esc(lbl)}</span><b class="mncw-huge" style="color:#10b981;">99.4</b><span class="mncw-sub">Tap &#9881; to bind URL</span>`;
        const entry = item && _apiCache['custom_' + item.uid];
        return `<span class="mncw-lbl">${_esc(lbl)}</span><b class="mncw-big" style="color:#10b981;">${_esc(String(entry && entry.data !== undefined ? entry.data : '--'))}</b><span class="mncw-sub">${cfg.url ? _esc(cfg.path || 'JSON OK') : 'Set URL in &#9881;'}</span>`;
      }

      default: return `<span class="mncw-lbl">Widget</span><b class="mncw-mid">${_esc(id)}</b>`;
    }
  }

  function _openWidgetTarget(id, item) {
    if (_editMode) return;
    if (item && item.style && item.style.noTap) return;
    const sc = SHORTCUT_MAP.get(id);
    if (sc && typeof window.openSettingPage === 'function') { window.openSettingPage(sc.page); return; }
    if (id === 'api_hn_top' && _apiCache.hn && _apiCache.hn.data && _apiCache.hn.data.url) {
      const safeUrl = typeof window.safeHttpUrl === 'function' ? window.safeHttpUrl(_apiCache.hn.data.url) : (/^https?:\/\//i.test(String(_apiCache.hn.data.url)) ? _apiCache.hn.data.url : '');
      if (safeUrl) window.open(safeUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const map = {
      notif_badge: 'acc-notifications', top_device: 'acc-lan-clients', top_site: 'acc-live-traffic', top_country: 'acc-live-traffic',
      clients_online: 'acc-lan-clients', clients_total: 'acc-lan-clients', device_mini_list: 'acc-lan-clients',
      wifi_dual: 'acc-wifi', wifi_2g: 'acc-wifi', wifi_5g: 'acc-wifi', wifi_clients: 'acc-wifi',
      mesh_nodes: 'acc-mesh-network', usb_tether: 'acc-usb-wan', adb_phone: 'acc-adb-device',
      phone_batt: 'acc-adb-device', cell_signal: 'acc-usb-wan', cell_compact: 'acc-usb-wan',
      ts_status: 'acc-tailscale', adblock_stats: 'acc-adblock',
      dns_stats: 'acc-adblock', router_info: 'acc-sys-info', health_score: 'acc-sys-info',
      sec_overview: 'acc-security', isp_summary: 'acc-network', wan_uptime_ping: 'acc-network', today_rx_tx: 'acc-live-traffic',
    };
    if (map[id] && typeof window.openSettingPage === 'function') window.openSettingPage(map[id]);
  }

  async function _handleSwitchToggle(key) {
    if (_editMode || _svcBusy[key]) return;
    if (key === 'theme') { if (typeof window.toggleTheme === 'function') window.toggleTheme(); _renderCanvas(); return; }
    if (key === 'lite') {
      const next = localStorage.getItem('maxnet_lite_mode') !== '1';
      if (typeof window.toggleLiteMode === 'function') window.toggleLiteMode(next);
      else localStorage.setItem('maxnet_lite_mode', next ? '1' : '0');
      _renderCanvas(); return;
    }
    if (!localStorage.getItem('maxnet_token')) { if (typeof window.showToast === 'function') window.showToast('Login required', 'warning', 1200); return; }
    const fn = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    _svcBusy[key] = true; _renderCanvas();
    try {
      if (key === 'cf') { const cur = _svcCache.cf || window._cfState || {}; await fn('/cgi-bin/cloudflare?action=save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !(cur.enabled || cur.running) }) }); }
      else if (key === 'v2') { const cur = _svcCache.v2 || window._v2rayState || {}; const on = !(cur.mode && cur.mode !== 'off'); await fn('/cgi-bin/v2ray?action=save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: on ? ((cur.client && cur.client.address) ? 'client' : 'server') : 'off' }) }); }
      else if (key === 'ts') { const cur = _svcCache.ts || {}; await fn('/cgi-bin/tailscale', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: (cur.connected || cur.running || cur.backend_state === 'Running') ? 'down' : 'up' }) }); }
      else if (key === 'ab') { const cur = _svcCache.ab || window._adblockState || {}; await fn('/api/adblock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set_enabled', enabled: !cur.enabled }) }); }
      else if (key === 'game') { const cur = (_svcCache.game && _svcCache.game.config) || {}; await fn('/cgi-bin/gaming?action=save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: !cur.enabled }) }); }
      setTimeout(_fetchServicesOnce, 900);
    } catch (e) { if (typeof window.showToast === 'function') window.showToast('Switch action failed', 'error', 1500); }
    finally { _svcBusy[key] = false; _renderCanvas(); }
  }

  function _desktopItemStyle(item) {
    const leftPct = (item.gx / COLS) * 100, widthPct = (item.gw / COLS) * 100;
    const minH = LAYOUT_SLIM_IDS.has(item.id) ? 28 : 68;
    return `left:calc(${leftPct.toFixed(4)}% + ${GAP / 2}px); width:calc(${widthPct.toFixed(4)}% - ${GAP}px); top:${item.gy * ROW_STEP}px; height:${Math.max(minH, item.gh * ROW_STEP - GAP)}px;`;
  }
  function _itemStyleClasses(item) {
    const st = item.style || {};
    const bg = VALID_BGS.includes(st.bg) ? st.bg : _prefs.defaultBg;
    const border = st.border !== undefined ? st.border : (bg !== 'transparent');
    const cls = [`bg-${bg}`];
    if (!border) cls.push('no-border');
    if (st.compact) cls.push('is-compact');
    if (SHORTCUT_MAP.has(item.id)) cls.push('is-shortcut-tile');
    if (LAYOUT_SLIM_IDS.has(item.id)) cls.push('is-layout-slim');
    if (item.id === 'spacer_block') cls.push('is-spacer');
    return cls.join(' ');
  }

  function _renderCanvas(forceScrollBottom) {
    const canvas = document.getElementById('mnCustomCanvas');
    if (!canvas) return;
    const isMob = _isMobileView(); _wasMobile = isMob;
    const s = _editMode ? _getDummySnap() : _getDataSnap();
    canvas.classList.toggle('is-edit', _editMode);
    canvas.classList.toggle('is-mobile', isMob);

    let maxBottomPx = 0;
    const _mobSortKey = w => (typeof w.mOrder === 'number' && Number.isFinite(w.mOrder)) ? w.mOrder : (w.gy * 100 + w.gx);
    const itemsToRender = isMob ? _widgets.slice().sort((a, b) => _mobSortKey(a) - _mobSortKey(b)) : _widgets;

    const html = itemsToRender.map(item => {
      const def = CATALOG_MAP.get(item.id); if (!def) return '';
      const isSelected = _editMode && _selectedUid === item.uid;
      const span = (item.mSpan === 1 || item.mSpan === 2) ? item.mSpan : ((item.gw >= 7 || WIDE_MOBILE.has(item.id)) ? 2 : 1);
    const mobH = LAYOUT_SLIM_IDS.has(item.id)
      ? Math.max(28, item.gh * ROW_STEP - 12)
      : Math.max((item.id === 'maxnet_brand' || item.id === 'maxnet_credits') ? 76 : (GREETING_IDS.has(item.id) ? (item.id === 'greeting_compact' ? 54 : 76) : (SHORTCUT_MAP.has(item.id) ? 88 : 84)), item.gh * ROW_STEP - 12);
      const styleAttr = isMob ? `grid-column:span ${span}; min-height:${mobH}px;` : _desktopItemStyle(item);
      if (!isMob) { const bot = (item.gy + item.gh) * ROW_STEP; if (bot > maxBottomPx) maxBottomPx = bot; }

      // Show center Move Grip on BOTH desktop & mobile when selected (corner resize dots desktop-only)
      const editTools = isSelected ? `
          <div class="mncw-move-center" data-cw-drag="move" data-uid="${_esc(item.uid)}" title="Hold &amp; drag to move">
            <svg viewBox="0 0 24 24"><polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/></svg>
          </div>
          ${!isMob ? `
            <i class="mncw-rz is-nw" data-cw-drag="nw" data-uid="${_esc(item.uid)}"></i>
            <i class="mncw-rz is-ne" data-cw-drag="ne" data-uid="${_esc(item.uid)}"></i>
            <i class="mncw-rz is-sw" data-cw-drag="sw" data-uid="${_esc(item.uid)}"></i>
            <i class="mncw-rz is-se" data-cw-drag="se" data-uid="${_esc(item.uid)}"></i>
          ` : ''}
      ` : '';

      return `<div class="mncw-item ${_itemStyleClasses(item)}${_editMode ? ' is-edit' : ''}${isSelected ? ' is-selected' : ''}${isMob ? ' is-flow' : ''}" data-uid="${_esc(item.uid)}" data-wid="${_esc(item.id)}" style="${styleAttr}"><div class="mncw-body">${_renderWidgetContent(item.id, s, item)}</div>${editTools}</div>`;
    }).join('');

    const stageMinH = isMob ? 'auto' : `${Math.max(window.innerHeight - 160, maxBottomPx + (_editMode ? 240 : 80))}px`;
    const bottomHint = _editMode ? `<div class="mncw-drop-hint">${isMob ? 'Tap to select &middot; <b>Hold widget</b> or drag center icon to move' : 'Tap a widget to select &middot; Drag any widget to auto-arrange'} &middot; Tap <b>Add Widget</b></div>` : '';
    const prevScroll = canvas.scrollTop;
    canvas.innerHTML = html ? `<div class="mncw-stage${isMob ? ' is-mobile' : ''}" style="min-height:${stageMinH};">${html}</div>${bottomHint}` : `<div class="mncw-empty">${_editMode ? 'Tap <b>Add Widget</b> below to begin' : 'Tap the lock icon in top bar to edit'}</div>`;

    if (!canvas._bound) {
      canvas._bound = true;
      canvas.addEventListener('click', _onCanvasClick);
      canvas.addEventListener('pointerdown', _onPointerDown);
      canvas.addEventListener('scroll', _onCanvasScroll, { passive: true });
    }
    _onCanvasScroll();
    _syncActionBar();
    if (forceScrollBottom) requestAnimationFrame(() => { canvas.scrollTo({ top: canvas.scrollHeight, behavior: 'smooth' }); setTimeout(_positionActionBar, 260); });
    else if (prevScroll > 0 && canvas.scrollTop !== prevScroll) { canvas.scrollTop = prevScroll; _positionActionBar(); }
  }

  function _onCanvasScroll() {
    const c = document.getElementById('mnCustomCanvas'), b = document.querySelector('.topo-top-bar');
    if (b) b.classList.toggle('is-cw-scrolled', Boolean(document.body.classList.contains('mn-clean-dashboard') && c && c.scrollTop > 10));
    _positionActionBar();
  }

  function _onCanvasClick(e) {
    const swBtn = e.target.closest('[data-cw-sw]');
    if (swBtn) { e.stopPropagation(); _handleSwitchToggle(swBtn.dataset.cwSw); return; }
    const pageBtn = e.target.closest('[data-cw-open-page]');
    if (pageBtn && !_editMode) { e.stopPropagation(); if (typeof window.openSettingPage === 'function') window.openSettingPage(pageBtn.dataset.cwOpenPage); return; }
    const actBtn = e.target.closest('[data-cw-act]');
    if (actBtn) {
      e.stopPropagation();
      const uid = actBtn.dataset.uid, act = actBtn.dataset.cwAct, w = _widgets.find(x => x.uid === uid), def = w && CATALOG_MAP.get(w.id);
      if (!w) return;
      if (act === 'style') { openWidgetStyleModal(uid); return; }
      if (act === 'remove') { _widgets = _widgets.filter(x => x.uid !== uid); if (_selectedUid === uid) _selectedUid = null; }
      else if (act === 'span') { const cw = (w.mSpan === 1 || w.mSpan === 2) ? (w.mSpan === 2) : (w.gw >= 7 || WIDE_MOBILE.has(w.id)); w.mSpan = cw ? 1 : 2; }
      else if (act === 'up' || act === 'down') {
        const sorted = _widgets.slice().sort((a, b) => (a.gy - b.gy) || (a.gx - b.gx)), pos = sorted.findIndex(x => x.uid === uid), sp = act === 'up' ? pos - 1 : pos + 1;
        if (sp >= 0 && sp < sorted.length) { const o = sorted[sp], tx = w.gx, ty = w.gy; w.gx = o.gx; w.gy = o.gy; o.gx = tx; o.gy = ty; }
      }
      _saveWidgets(); syncCwPrefsUI(); _renderCanvas(); return;
    }
    const itemEl = e.target.closest('.mncw-item');
    if (_editMode) {
      const nextUid = itemEl ? itemEl.dataset.uid : null;
      if (_selectedUid !== nextUid) { _selectedUid = nextUid; _activeAbPanel = null; _renderCanvas(); }
      return;
    }
    if (itemEl) {
      const wObj = _widgets.find(x => x.uid === itemEl.dataset.uid);
      _openWidgetTarget(itemEl.dataset.wid, wObj);
    }
  }

  function _applyBoxGeom(el, box, minH) {
    el.style.left = `calc(${((box.gx / COLS) * 100).toFixed(4)}% + ${GAP / 2}px)`;
    el.style.width = `calc(${((box.gw / COLS) * 100).toFixed(4)}% - ${GAP}px)`;
    el.style.top = `${box.gy * ROW_STEP}px`;
    el.style.height = `${Math.max(minH || 68, box.gh * ROW_STEP - GAP)}px`;
  }

  // Smart auto-arrange reflow: same-row swap + cascade push-down so widgets always make room effortlessly!
  function _resolveDragReflow(baseBoxes, activeUid, target) {
    const origActive = baseBoxes.find(b => b.uid === activeUid);
    const boxes = baseBoxes.map(b => b.uid === activeUid ? { ...b, gx: target.gx, gy: target.gy, gw: target.gw, gh: target.gh } : { ...b });
    const byUid = new Map(boxes.map(b => [b.uid, b]));
    const active = byUid.get(activeUid);
    if (!active) return boxes;
    // If dragging directly onto another same-sized widget, cleanly swap their spots first!
    if (origActive) {
      const swapCand = boxes.find(o => o.uid !== activeUid && o.gw === active.gw && o.gh === active.gh && _overlaps(active, o));
      if (swapCand) {
        const ox = swapCand.gx, oy = swapCand.gy;
        const canMoveToOrig = !boxes.some(x => x.uid !== swapCand.uid && x.uid !== activeUid && _overlaps({ gx: origActive.gx, gy: origActive.gy, gw: swapCand.gw, gh: swapCand.gh }, x));
        if (canMoveToOrig) {
          swapCand.gx = origActive.gx; swapCand.gy = origActive.gy;
          active.gx = ox; active.gy = oy;
          return boxes;
        }
      }
    }
    const queue = [active];
    let guard = 0;
    while (queue.length && guard < 300) {
      guard++;
      const blocker = queue.shift();
      const sorted = boxes.filter(o => o.uid !== blocker.uid).sort((a, b) => (a.gy - b.gy) || (a.gx - b.gx));
      for (let i = 0; i < sorted.length; i++) {
        const o = sorted[i];
        if (o.uid === activeUid) continue;
        if (_overlaps(blocker, o)) {
          const nextY = blocker.gy + blocker.gh;
          if (o.gy < nextY) {
            o.gy = nextY;
            queue.push(o);
          }
        }
      }
    }
    return boxes;
  }

  function _startMobileDrag(e, itemEl, stage, uid) {
    const canvas = document.getElementById('mnCustomCanvas');
    if (!canvas) return;
    const grip = e.target.closest('[data-cw-drag]');
    const startX = e.clientX, startY = e.clientY;
    let lastX = startX, lastY = startY;
    let active = false;
    let holdTimer = null;
    let ghost = null;
    let grabOffX = 0, grabOffY = 0;
    let scrollRaf = null;
    let suppressClick = false;
    const initialOrder = Array.from(stage.querySelectorAll('.mncw-item')).map(el => el.dataset.uid).join(',');

    const stopAutoScroll = () => {
      if (scrollRaf) { cancelAnimationFrame(scrollRaf); scrollRaf = null; }
    };

    const reorderAtPoint = (cx, cy) => {
      const items = Array.from(stage.querySelectorAll('.mncw-item'));
      let targetEl = null;
      let insertAfter = false;
      for (let i = 0; i < items.length; i++) {
        const el = items[i];
        if (el === itemEl) continue;
        const r = el.getBoundingClientRect();
        if (cy >= r.top && cy <= r.bottom && cx >= r.left && cx <= r.right) {
          targetEl = el;
          insertAfter = (cy > r.top + r.height * 0.5) || (r.width < stage.clientWidth * 0.7 && cx > r.left + r.width * 0.5);
          break;
        }
      }
      if (!targetEl) return;
      if (insertAfter) {
        if (targetEl.nextSibling !== itemEl) stage.insertBefore(itemEl, targetEl.nextSibling);
      } else {
        if (itemEl.nextSibling !== targetEl) stage.insertBefore(itemEl, targetEl);
      }
    };

    const autoScrollTick = () => {
      if (!active || !_dragState) { stopAutoScroll(); return; }
      const topBar = document.querySelector('.topo-top-bar');
      const topEdge = (topBar ? topBar.getBoundingClientRect().bottom : 56) + 84;
      const botEdge = window.innerHeight - 92;
      let delta = 0;
      if (lastY < topEdge) {
        const ratio = Math.min(1, (topEdge - lastY) / 84);
        delta = -Math.round(4 + ratio * 12);
      } else if (lastY > botEdge) {
        const ratio = Math.min(1, (lastY - botEdge) / 84);
        delta = Math.round(4 + ratio * 12);
      }
      if (delta !== 0) {
        const prev = canvas.scrollTop;
        canvas.scrollTop = Math.max(0, canvas.scrollTop + delta);
        if (canvas.scrollTop !== prev) reorderAtPoint(lastX, lastY);
      }
      scrollRaf = requestAnimationFrame(autoScrollTick);
    };

    const activate = () => {
      if (active) return;
      active = true;
      suppressClick = true;
      _selectedUid = uid;
      _hideActionBar();
      const rect = itemEl.getBoundingClientRect();
      grabOffX = lastX - rect.left;
      grabOffY = lastY - rect.top;
      ghost = itemEl.cloneNode(true);
      ghost.classList.remove('is-selected');
      ghost.classList.add('mncw-mob-ghost');
      ghost.querySelectorAll('.mncw-move-center, .mncw-rz').forEach(n => n.remove());
      ghost.style.width = `${Math.round(rect.width)}px`;
      ghost.style.height = `${Math.round(rect.height)}px`;
      ghost.style.left = `${Math.round(lastX - grabOffX)}px`;
      ghost.style.top = `${Math.round(lastY - grabOffY)}px`;
      document.body.appendChild(ghost);
      itemEl.classList.add('is-mob-drop-slot');
      _dragState = { mobile: true, uid, pointerId: e.pointerId };
      try { if (navigator.vibrate) navigator.vibrate(18); } catch (err) {}
      try { itemEl.setPointerCapture(e.pointerId); } catch (err) {}
      scrollRaf = requestAnimationFrame(autoScrollTick);
    };

    if (grip) { e.preventDefault(); activate(); }
    else { holdTimer = setTimeout(activate, 220); }

    const onMove = ev => {
      if (ev.pointerId !== e.pointerId) return;
      lastX = ev.clientX; lastY = ev.clientY;
      if (!active) {
        if (Math.hypot(lastX - startX, lastY - startY) > 9) {
          if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
          cleanupListeners();
        }
        return;
      }
      ev.preventDefault();
      if (ghost) {
        ghost.style.left = `${Math.round(lastX - grabOffX)}px`;
        ghost.style.top = `${Math.round(lastY - grabOffY)}px`;
      }
      reorderAtPoint(lastX, lastY);
    };

    const cleanupListeners = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      stopAutoScroll();
      window.removeEventListener('pointermove', onMove, { passive: false });
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onCancel);
    };

    const finish = commit => {
      cleanupListeners();
      if (!active) return;
      itemEl.classList.remove('is-mob-drop-slot');
      if (ghost && ghost.parentNode) ghost.remove();
      try { itemEl.releasePointerCapture(e.pointerId); } catch (err) {}
      _dragState = null;

      if (commit) {
        const finalOrder = Array.from(stage.querySelectorAll('.mncw-item')).map(el => el.dataset.uid);
        if (finalOrder.join(',') !== initialOrder) {
          // DUAL-DEVICE SAFE: Only update mobile's mOrder! Desktop's (gx, gy, gw, gh) stay 100% untouched!
          const byUid = new Map(_widgets.map(w => [w.uid, w]));
          finalOrder.forEach((id, idx) => {
            const w = byUid.get(id);
            if (w) w.mOrder = idx;
          });
          _saveWidgets();
        }
      }
      if (suppressClick) {
        const block = ev => { ev.stopPropagation(); ev.preventDefault(); };
        canvas.addEventListener('click', block, { capture: true, once: true });
        setTimeout(() => canvas.removeEventListener('click', block, { capture: true }), 80);
      }
      _renderCanvas();
    };
    const onEnd = ev => { if (ev.pointerId !== e.pointerId) return; finish(true); };
    const onCancel = ev => { if (ev.pointerId !== e.pointerId) return; finish(false); };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onCancel);
  }

  function _onPointerDown(e) {
    if (!_editMode) return;
    if (e.target.closest('[data-cw-act]') || e.target.closest('[data-cw-sw]')) return;
    const itemEl = e.target.closest('.mncw-item'); if (!itemEl) return;
    const uid = itemEl.dataset.uid, grip = e.target.closest('[data-cw-drag]');
    const stage = itemEl.closest('.mncw-stage'), item = _widgets.find(x => x.uid === uid), def = item && CATALOG_MAP.get(item.id);
    if (!stage || !item || !def) return;
    if (_isMobileView()) { _startMobileDrag(e, itemEl, stage, uid); return; }
    const mode = grip ? grip.dataset.cwDrag : 'move', colPx = Math.max(24, stage.getBoundingClientRect().width / COLS);
    // Allow direct press-and-drag on ANY widget without requiring an extra click first; plain click selects it!
    const ab = document.getElementById('mnWidgetActionBar'); if (ab) ab.style.display = 'none';
    const startX = e.clientX, startY = e.clientY;
    let startedDrag = !!grip;
    const baseBoxes = _widgets.map(w => ({ uid: w.uid, gx: w.gx, gy: w.gy, gw: w.gw, gh: w.gh }));
    const elMap = new Map();
    stage.querySelectorAll('.mncw-item').forEach(el => { if (el.dataset.uid) elMap.set(el.dataset.uid, el); });
    const dragMinH = LAYOUT_SLIM_IDS.has(item.id) ? 28 : 68;
    let ghost = null;
    const initDragVisuals = () => {
      ghost = document.createElement('div');
      ghost.className = 'mncw-drop-ghost';
      _applyBoxGeom(ghost, item, dragMinH);
      stage.appendChild(ghost);
      stage.classList.add('is-drag-active');
      itemEl.classList.add('is-dragging');
      try { itemEl.setPointerCapture(e.pointerId); } catch (err) {}
      _dragState.ghost = ghost;
    };
    _dragState = {
      pointerId: e.pointerId, itemEl, stage, item, def, mode, colPx,
      sx: startX, sy: startY, ogx: item.gx, ogy: item.gy, ogw: item.gw, ogh: item.gh,
      baseBoxes, elMap, ghost: null, lastKey: `${item.gx},${item.gy},${item.gw},${item.gh}`, resolved: baseBoxes
    };
    let lastPtrY = startY;
    let dScrollRaf = null;
    const dCanvas = document.getElementById('mnCustomCanvas');
    const stopDScroll = () => { if (dScrollRaf) { cancelAnimationFrame(dScrollRaf); dScrollRaf = null; } };
    const dScrollTick = () => {
      if (!_dragState || !dCanvas || !startedDrag) { stopDScroll(); return; }
      const topBar = document.querySelector('.topo-top-bar');
      const topEdge = (topBar ? topBar.getBoundingClientRect().bottom : 56) + 72;
      const botEdge = window.innerHeight - 84;
      let delta = 0;
      if (lastPtrY < topEdge) delta = -Math.round(4 + Math.min(1, (topEdge - lastPtrY) / 72) * 12);
      else if (lastPtrY > botEdge) delta = Math.round(4 + Math.min(1, (lastPtrY - botEdge) / 72) * 12);
      if (delta !== 0) {
        const prev = dCanvas.scrollTop;
        dCanvas.scrollTop = Math.max(0, dCanvas.scrollTop + delta);
        if (dCanvas.scrollTop !== prev) _dragState.sy += (prev - dCanvas.scrollTop);
      }
      dScrollRaf = requestAnimationFrame(dScrollTick);
    };
    if (startedDrag) { e.preventDefault(); initDragVisuals(); dScrollRaf = requestAnimationFrame(dScrollTick); }

    const onMove = ev => {
      if (!_dragState || ev.pointerId !== _dragState.pointerId) return;
      lastPtrY = ev.clientY;
      const d = _dragState;
      const dx = ev.clientX - d.sx;
      const dy = ev.clientY - d.sy;
      if (!startedDrag) {
        if (Math.hypot(dx, dy) < 5) return;
        startedDrag = true;
        _selectedUid = uid;
        initDragVisuals();
        dScrollRaf = requestAnimationFrame(dScrollTick);
      }
      const dCols = Math.round(dx / d.colPx), dRows = Math.round(dy / ROW_STEP);
      let target;
      if (d.mode === 'move') {
        target = {
          gx: _clamp(d.ogx + dCols, 0, COLS - d.ogw),
          gy: Math.max(0, d.ogy + dRows),
          gw: d.ogw, gh: d.ogh
        };
        d.itemEl.style.transform = `translate3d(${Math.round(dx)}px, ${Math.round(dy)}px, 0) scale(1.015)`;
      } else {
        let ngx = d.ogx, ngy = d.ogy, ngw = d.ogw, ngh = d.ogh;
        if (d.mode.includes('e')) ngw = _clamp(d.ogw + dCols, d.def.minGw, COLS - d.ogx);
        if (d.mode.includes('s')) ngh = _clamp(d.ogh + dRows, d.def.minGh, 26);
        if (d.mode.includes('w')) { const r = d.ogx + d.ogw, cw = _clamp(d.ogw - dCols, d.def.minGw, r); ngx = r - cw; ngw = cw; }
        if (d.mode.includes('n')) { const b = d.ogy + d.ogh, ch = _clamp(d.ogh - dRows, d.def.minGh, Math.min(26, b)); ngy = Math.max(0, b - ch); ngh = b - ngy; }
        target = { gx: ngx, gy: ngy, gw: ngw, gh: ngh };
        _applyBoxGeom(d.itemEl, target, dragMinH);
      }

      const key = `${target.gx},${target.gy},${target.gw},${target.gh}`;
      if (key !== d.lastKey) {
        d.lastKey = key;
        const resolved = _resolveDragReflow(d.baseBoxes, d.item.uid, target);
        d.resolved = resolved;
        const finalActive = resolved.find(b => b.uid === d.item.uid) || target;
        if (d.ghost) _applyBoxGeom(d.ghost, finalActive, dragMinH);
        let maxBot = (finalActive.gy + finalActive.gh) * ROW_STEP;
        resolved.forEach(b => {
          const bot = (b.gy + b.gh) * ROW_STEP;
          if (bot > maxBot) maxBot = bot;
          if (b.uid === d.item.uid) return;
          const el = d.elMap.get(b.uid);
          if (el) {
            el.style.left = `calc(${((b.gx / COLS) * 100).toFixed(4)}% + ${GAP / 2}px)`;
            el.style.top = `${b.gy * ROW_STEP}px`;
          }
        });
        const needH = maxBot + 240;
        if (needH > (parseInt(d.stage.style.minHeight || '0', 10) || 0)) d.stage.style.minHeight = `${needH}px`;
      }
    };

    const cleanup = commit => {
      stopDScroll();
      const d = _dragState;
      if (!d) return;
      d.itemEl.classList.remove('is-dragging');
      d.itemEl.style.transform = '';
      d.stage.classList.remove('is-drag-active');
      if (d.ghost && d.ghost.parentNode) d.ghost.remove();
      try { d.itemEl.releasePointerCapture(d.pointerId); } catch (err) {}
      if (commit && startedDrag && Array.isArray(d.resolved)) {
        const map = new Map(d.resolved.map(b => [b.uid, b]));
        let moved = false;
        _widgets.forEach(w => {
          const nb = map.get(w.uid);
          if (nb && (w.gx !== nb.gx || w.gy !== nb.gy || w.gw !== nb.gw || w.gh !== nb.gh)) {
            w.gx = nb.gx; w.gy = nb.gy; w.gw = nb.gw; w.gh = nb.gh;
            moved = true;
          }
        });
        if (moved) _saveWidgets();
      }
      _dragState = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (startedDrag) _renderCanvas();
      else _syncActionBar();
    };
    const onUp = ev => { if (!_dragState || ev.pointerId !== _dragState.pointerId) return; cleanup(true); };
    const onCancel = ev => { if (!_dragState || ev.pointerId !== _dragState.pointerId) return; cleanup(false); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  function _hideActionBar(resetPanel = false) {
    if (resetPanel) { _activeAbPanel = null; _selectedUid = null; _activeStyleUid = null; }
    const ab = document.getElementById('mnWidgetActionBar');
    if (ab) ab.style.display = 'none';
    const adv = document.getElementById('mnWsAdvPanel');
    if (resetPanel && adv) adv.style.display = 'none';
  }
  function _positionActionBar() {
    const ab = document.getElementById('mnWidgetActionBar');
    const libOpen = window._currentSettingPage === 'acc-widget-library';
    const stTab = document.getElementById('tabSettings');
    const dc = document.getElementById('dashboardContainer');
    const stCoversCanvas = stTab && stTab.style.display !== 'none' && getComputedStyle(stTab).display !== 'none' && (!dc || !dc.classList.contains('settings-side-open'));
    if (!ab || !_editMode || !_selectedUid || _dragState || libOpen || stCoversCanvas || !document.body.classList.contains('mn-clean-dashboard')) {
      if (ab) ab.style.display = 'none';
      return;
    }
    const canvas = document.getElementById('mnCustomCanvas');
    const itemEl = canvas && Array.from(canvas.querySelectorAll('.mncw-item')).find(el => el.dataset.uid === _selectedUid);
    if (!itemEl) { ab.style.display = 'none'; return; }
    const rect = itemEl.getBoundingClientRect();
    const topBar = document.querySelector('.topo-top-bar');
    const minTop = (topBar ? topBar.getBoundingClientRect().bottom : 56) + 8;
    const cRect = canvas.getBoundingClientRect();
    const maxRight = Math.min(window.innerWidth, cRect.right > 0 ? cRect.right : window.innerWidth) - 8;
    const minLeft = Math.max(8, cRect.left);
    // Hide when widget is completely scrolled out of view
    if (rect.bottom < minTop || rect.top > window.innerHeight - 16) { ab.style.display = 'none'; return; }
    ab.style.display = 'flex';
    const abW = ab.offsetWidth || 280;
    const abH = ab.offsetHeight || 40;
    const anchorCenterX = rect.left + rect.width / 2;
    let left = anchorCenterX - abW / 2;
    if (left < minLeft) left = minLeft;
    if (left + abW > maxRight) left = Math.max(minLeft, maxRight - abW);
    let top = rect.top - abH - 10;
    let isBelow = false;
    if (top < minTop) {
      top = Math.min(window.innerHeight - abH - 12, rect.bottom + 10);
      isBelow = true;
    }
    ab.classList.toggle('is-below', isBelow);
    ab.style.left = `${Math.round(left)}px`;
    ab.style.top = `${Math.round(top)}px`;
    const caret = document.getElementById('mnWsCaret');
    if (caret) {
      const cx = _clamp(anchorCenterX - left, 14, abW - 14);
      caret.style.left = `${Math.round(cx)}px`;
      caret.style.marginLeft = '-4.5px';
    }
  }
  function _syncActionBar() {
    const ab = document.getElementById('mnWidgetActionBar');
    if (!ab) return;
    if (!_editMode || !_selectedUid || !document.body.classList.contains('mn-clean-dashboard')) {
      _activeStyleUid = null; _activeAbPanel = null; ab.style.display = 'none'; return;
    }
    const w = _widgets.find(x => x.uid === _selectedUid);
    if (!w) { _activeStyleUid = null; _activeAbPanel = null; ab.style.display = 'none'; return; }
    _activeStyleUid = w.uid;
    _syncStyleModalUI(w);
    const isMob = _isMobileView();
    ab.querySelectorAll('.mncw-ab-mob-only').forEach(el => { el.style.display = isMob ? '' : 'none'; });
    const isG = GREETING_IDS.has(w.id);
    const isApi = w.id === 'api_custom';
    const isTxt = TEXT_CFG_IDS.has(w.id);
    const advOpen = _activeAbPanel === 'adv';
    const advBtn = document.getElementById('mnWsAdvBtn'); if (advBtn) advBtn.classList.toggle('active', advOpen);
    const advPanel = document.getElementById('mnWsAdvPanel'); if (advPanel) advPanel.style.display = advOpen ? 'flex' : 'none';
    const tBox = document.getElementById('mnWsTextBox');
    if (tBox) {
      tBox.style.display = (advOpen && isTxt) ? 'flex' : 'none';
      if (advOpen && isTxt) {
        const cfg = w.cfg || {};
        const isQuoteOnly = w.id === 'maxnet_quote';
        const l = document.getElementById('mnWsTextLabel');
        if (l) { l.style.display = isQuoteOnly ? 'none' : ''; l.placeholder = w.id === 'group_divider' || w.id === 'divider_line' || w.id === 'divider_fade' ? 'Divider label (optional)' : 'Group / title label'; if (document.activeElement !== l) l.value = cfg.label || ''; }
        const b = document.getElementById('mnWsTextBody');
        if (b) { b.style.display = (w.id === 'note_card' || isQuoteOnly) ? '' : 'none'; b.placeholder = isQuoteOnly ? 'Custom MaxNet quote...' : 'Note text'; if (document.activeElement !== b) b.value = cfg.text || ''; }
        const curCol = cfg.color || (w.id === 'note_card' ? '#f59e0b' : '#38bdf8');
        document.querySelectorAll('#mnWsColorDots .mncw-ab-cdot').forEach(dot => dot.classList.toggle('active', dot.dataset.c === curCol));
      }
    }
    const gBox = document.getElementById('mnWsGreetingBox');
    if (gBox) {
      gBox.style.display = (advOpen && isG) ? 'flex' : 'none';
      if (advOpen && isG) { const n = document.getElementById('mnWsGreetName'); if (n && document.activeElement !== n) n.value = (w.cfg && w.cfg.name) || ''; }
    }
    const apiBox = document.getElementById('mnWsCustomApiBox');
    if (apiBox) {
      apiBox.style.display = (advOpen && isApi) ? 'flex' : 'none';
      if (advOpen && isApi) {
        const cfg = w.cfg || {};
        const l = document.getElementById('mnWsApiLabel'); if (l && document.activeElement !== l) l.value = cfg.label || '';
        const u = document.getElementById('mnWsApiUrl'); if (u && document.activeElement !== u) u.value = cfg.url || '';
        const p = document.getElementById('mnWsApiPath'); if (p && document.activeElement !== p) p.value = cfg.path || '';
      }
    }
    requestAnimationFrame(_positionActionBar);
  }
  function openWidgetStyleModal(uid) {
    if (!_editMode) return;
    _selectedUid = uid;
    _activeStyleUid = uid;
    _activeAbPanel = 'adv';
    _renderCanvas();
  }
  function _syncStyleModalUI(w) {
    const st = w.style || {};
    const bg = VALID_BGS.includes(st.bg) ? st.bg : _prefs.defaultBg;
    const border = st.border !== undefined ? st.border : (bg !== 'transparent');
    document.querySelectorAll('#mnWsBgSeg .mncw-ab-seg-btn').forEach(b => b.classList.toggle('active', b.dataset.wsBg === bg));
    const bt = document.getElementById('mnWsBorderToggle'); if (bt) bt.checked = !!border;
    const ct = document.getElementById('mnWsCompactToggle'); if (ct) ct.checked = !!st.compact;
    const ot = document.getElementById('mnWsOpenTapToggle'); if (ot) ot.checked = !st.noTap;
  }
  function toggleWidgetActionPanel(panel) {
    _activeAbPanel = (_activeAbPanel === panel) ? null : panel;
    _syncActionBar();
  }
  function saveActiveWidgetText() {
    const w = _widgets.find(x => x.uid === (_activeStyleUid || _selectedUid)); if (!w || !TEXT_CFG_IDS.has(w.id)) return;
    const label = (document.getElementById('mnWsTextLabel')?.value || '').trim().slice(0, 48);
    const text = (document.getElementById('mnWsTextBody')?.value || '').trim().slice(0, 160);
    w.cfg = { ...(w.cfg || {}), label, text };
    _saveWidgets(false); _localDirty = true; _flushRouterSave(false); _renderCanvas();
    if (typeof window.showToast === 'function') window.showToast('Updated & synced', 'success', 900);
  }
  function setActiveWidgetColor(color) {
    const w = _widgets.find(x => x.uid === (_activeStyleUid || _selectedUid)); if (!w || !TEXT_CFG_IDS.has(w.id)) return;
    w.cfg = { ...(w.cfg || {}), color: String(color || '#38bdf8').slice(0, 16) };
    _saveWidgets(false); _localDirty = true; _flushRouterSave(false); _renderCanvas();
  }
  function toggleActiveWidgetStyle(key) {
    const w = _widgets.find(x => x.uid === (_activeStyleUid || _selectedUid)); if (!w) return;
    const st = w.style || { bg: _prefs.defaultBg, border: _prefs.defaultBg !== 'transparent', compact: false, noTap: false };
    const curVal = key === 'border' ? (st.border !== undefined ? !!st.border : st.bg !== 'transparent') : !!st[key];
    setActiveWidgetStyle(key, !curVal);
  }
  function actionActiveWidget(act) {
    const uid = _activeStyleUid || _selectedUid;
    const w = _widgets.find(x => x.uid === uid); if (!w) return;
    if (act === 'span') { const cw = (w.mSpan === 1 || w.mSpan === 2) ? (w.mSpan === 2) : (w.gw >= 7 || WIDE_MOBILE.has(w.id)); w.mSpan = cw ? 1 : 2; }
    else if (act === 'up' || act === 'down') {
      // Independent mobile reorder via mOrder — never scrambles desktop grid coordinates!
      const key = x => (typeof x.mOrder === 'number' && Number.isFinite(x.mOrder)) ? x.mOrder : (x.gy * 100 + x.gx);
      const sorted = _widgets.slice().sort((a, b) => key(a) - key(b));
      sorted.forEach((x, idx) => { x.mOrder = idx; });
      const pos = sorted.findIndex(x => x.uid === uid), sp = act === 'up' ? pos - 1 : pos + 1;
      if (sp >= 0 && sp < sorted.length) {
        const tmp = sorted[pos].mOrder;
        sorted[pos].mOrder = sorted[sp].mOrder;
        sorted[sp].mOrder = tmp;
      }
    }
    _saveWidgets(); syncCwPrefsUI(); _renderCanvas();
  }
  function setActiveWidgetStyle(key, val) {
    const w = _widgets.find(x => x.uid === (_activeStyleUid || _selectedUid)); if (!w) return;
    w.style = w.style || { bg: _prefs.defaultBg, border: _prefs.defaultBg !== 'transparent', compact: false, noTap: false };
    if (key === 'bg' && VALID_BGS.includes(val)) { w.style.bg = val; w.style.border = (val !== 'transparent'); }
    else if (key === 'border') w.style.border = !!val;
    else if (key === 'compact') w.style.compact = !!val;
    else if (key === 'noTap') w.style.noTap = !!val;
    _saveWidgets(); _syncStyleModalUI(w); _renderCanvas();
  }
  function saveActiveWidgetGreetName() {
    const w = _widgets.find(x => x.uid === (_activeStyleUid || _selectedUid)); if (!w || !GREETING_IDS.has(w.id)) return;
    const name = (document.getElementById('mnWsGreetName')?.value || '').trim().slice(0, 32);
    w.cfg = { ...(w.cfg || {}), name };
    _activeAbPanel = null;
    _saveWidgets(); syncCwPrefsUI(); _renderCanvas();
    if (typeof window.showToast === 'function') window.showToast(name ? `Greeting set to ${name}` : 'Auto Tailscale name active', 'success', 1200);
  }
  function saveActiveWidgetApiConfig() {
    const w = _widgets.find(x => x.uid === (_activeStyleUid || _selectedUid)); if (!w || w.id !== 'api_custom') return;
    const label = (document.getElementById('mnWsApiLabel')?.value || '').trim();
    const url = (document.getElementById('mnWsApiUrl')?.value || '').trim();
    const path = (document.getElementById('mnWsApiPath')?.value || '').trim();
    if (url && !/^https:\/\//i.test(url)) { if (typeof window.showToast === 'function') window.showToast('Use an HTTPS URL', 'warning', 1400); return; }
    w.cfg = { ...(w.cfg || {}), label: label.slice(0, 28), url: url.slice(0, 240), path: path.slice(0, 80) };
    delete _apiCache['custom_' + w.uid];
    _activeAbPanel = null;
    _saveWidgets(); _renderCanvas();
    if (typeof window.showToast === 'function') window.showToast('API endpoint saved', 'success', 1200);
  }
  function resetActiveWidgetSize() {
    const w = _widgets.find(x => x.uid === (_activeStyleUid || _selectedUid)), def = w && CATALOG_MAP.get(w.id); if (!w || !def) return;
    w.gw = def.gw; w.gh = def.gh; delete w.mSpan;
    if (w.gx + w.gw > COLS) w.gx = Math.max(0, COLS - w.gw);
    _saveWidgets(); _renderCanvas();
  }
  function removeActiveWidget() {
    const uid = _activeStyleUid || _selectedUid;
    if (!uid) return;
    _widgets = _widgets.filter(x => x.uid !== uid);
    if (_selectedUid === uid) _selectedUid = null;
    _activeStyleUid = null; _activeAbPanel = null;
    _saveWidgets(); syncCwPrefsUI(); _hideActionBar(); _renderCanvas();
  }
  function closeWidgetStyleModal() {
    _activeAbPanel = null;
    _selectedUid = null;
    _activeStyleUid = null;
    _hideActionBar();
    _renderCanvas();
  }

  function _syncDockUI() {
    const isCustom = document.body.classList.contains('mn-clean-dashboard');
    const topLock = document.getElementById('btnCwLockTop'), dock = document.getElementById('mnCustomDock'), addBtn = document.getElementById('mnCustomAddBtn');
    if (topLock) {
      topLock.style.display = isCustom ? '' : 'none';
      topLock.classList.toggle('is-unlocked', _editMode);
      topLock.setAttribute('aria-pressed', _editMode ? 'true' : 'false');
      topLock.title = _editMode ? 'Lock to activate live widgets' : 'Unlock to edit layout';
      topLock.innerHTML = _editMode
        ? '<svg viewBox="0 0 24 24" class="topo-tool-icon"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>'
        : '<svg viewBox="0 0 24 24" class="topo-tool-icon"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    }
    if (dock) dock.style.display = isCustom && _editMode ? 'flex' : 'none';
    if (addBtn) addBtn.style.display = isCustom && _editMode ? 'inline-flex' : 'none';
  }
  async function _checkRouterRev() {
    if (_revBusy || document.hidden || _editMode || _localDirty || _dragState) return;
    if (window._hvLoadInFlight || Date.now() < _revBackoffUntil) return;
    const tok = localStorage.getItem('maxnet_token');
    if (!tok) return;
    _revBusy = true;
    const t0 = Date.now();
    try {
      const res = await fetch('/cgi-bin/home_view?action=ver', {
        headers: { Authorization: 'Bearer ' + tok },
        cache: 'no-store',
      });
      if (!res.ok) { _revBackoffUntil = Date.now() + 30000; return; }
      const j = await res.json();
      if (!j || j.status !== 'ok') return;
      if (Date.now() - t0 > 1500) _revBackoffUntil = Date.now() + 30000;
      const remoteRev = Number(j.rev || 0);
      const remoteMode = j.main_page_mode === 'custom' ? 'custom' : 'topology';
      const localMode = document.body.classList.contains('mn-clean-dashboard') ? 'custom' : 'topology';
      const needsSync = (_routerRev >= 0) && ((remoteRev !== _routerRev) || (remoteMode !== localMode));
      if (needsSync && typeof window.loadMainPageModeFromRouter === 'function') {
        await window.loadMainPageModeFromRouter();
        _routerRev = remoteRev;
      }
    } catch (e) {
      _revBackoffUntil = Date.now() + 30000;
    } finally {
      _revBusy = false;
    }
  }
  function _startRevWatch() {
    if (_revTimer) return;
    // Gentle 10s watch (focus/visibilitychange still syncs immediately) to keep low-RAM routers calm!
    _revTimer = setInterval(_checkRouterRev, 10000);
    window._cwRevTimer = _revTimer;
  }
  function toggleCustomWidgetsLock() {
    _editMode = !_editMode; _selectedUid = null; _syncDockUI();
    if (_editMode) { _stopPolls(); _renderCanvas(); }
    else {
      // Always publish current layout to router on Lock so any open mobile tab updates immediately!
      _localDirty = true;
      _flushRouterSave(false).then(ok => {
        if (typeof window.showToast === 'function') {
          window.showToast(ok ? 'Widgets locked & synced' : 'Widgets locked (save pending)', ok ? 'success' : 'warning', 1200);
        }
      });
      _renderCanvas();
      _startPolls();
    }
  }

  function _renderLibrary() {
    const catsEl = document.getElementById('mnWidgetLibCats'), gridEl = document.getElementById('mnWidgetLibGrid');
    if (!gridEl) return;
    if (catsEl) catsEl.innerHTML = CATS.map(c => `<button type="button" class="notif-chip${_activeCat === c ? ' is-active' : ''}" onclick="setMnWidgetLibCat('${c}')">${c}</button>`).join('');
    const q = _searchQ.trim().toLowerCase();
    const clearBtn = document.getElementById('widgetLibSearchClearBtn');
    if (clearBtn) clearBtn.style.display = q ? 'inline-flex' : 'none';
    const dot = document.getElementById('widgetLibSearchCollapsedDot');
    if (dot) dot.style.display = q ? 'block' : 'none';
    const list = CATALOG.filter(c => (_activeCat === 'All' || c.cat === _activeCat) && (!q || (c.name + ' ' + c.desc + ' ' + c.cat).toLowerCase().includes(q)));
    if (!list.length) {
      gridEl.innerHTML = `<div class="mncw-empty" style="position:static; transform:none; padding:28px 0; text-align:center;">No matching widgets found.</div>`;
      return;
    }
    const dummy = _getDummySnap();
    const groups = new Map();
    list.forEach(c => {
      if (!groups.has(c.cat)) groups.set(c.cat, []);
      groups.get(c.cat).push(c);
    });
    const orderCats = CATS.filter(c => c !== 'All' && groups.has(c));
    gridEl.innerHTML = orderCats.map(catName => {
      const items = groups.get(catName) || [];
      const cardsHtml = items.map(c => `
        <button type="button" class="mncw-lib-card${c.isShortcut ? ' is-sc-card' : ''}" onclick="addCustomWidget('${c.id}')">
          <div class="mncw-lib-preview${c.isShortcut ? ' is-sc-preview' : ''}">
            <div class="mncw-body mncw-preview-body">${_renderWidgetContent(c.id, dummy, null)}</div>
          </div>
          <div class="mncw-lib-meta">
            <div class="mncw-lib-top"><span class="mncw-lib-title">${_esc(c.name)} <span class="mncw-lib-pipe">|</span> <span class="mncw-lib-cat-inline">${_esc(c.cat)}</span></span></div>
            <span class="mncw-lib-desc">${_esc(c.desc)}</span>
          </div>
        </button>
      `).join('');
      return `<div class="mn-grp-block"><div class="setting-section-header">${_esc(catName)}</div><div class="mn-surface-group mncw-lib-grp-body"><div class="mncw-lib-grid mncw-lib-sec-grid">${cardsHtml}</div></div></div>`;
    }).join('');
    if (typeof window.updateStickyGroupHeaderText === 'function') requestAnimationFrame(window.updateStickyGroupHeaderText);
  }
  function renderWidgetLibrarySection() {
    const inp = document.getElementById('mnWidgetLibSearch');
    if (inp && document.activeElement !== inp) { inp.value = _searchQ; inp.placeholder = `Search ${CATALOG.length} widgets...`; }
    _renderLibrary();
  }
  function openWidgetLibrary() {
    _hideActionBar(true);
    _renderCanvas();
    _activeCat = 'All'; _searchQ = '';
    if (typeof window.openSettingPage === 'function') window.openSettingPage('acc-widget-library');
    requestAnimationFrame(() => renderWidgetLibrarySection());
  }
  function closeWidgetLibrary() {
    if (typeof window.backToDashboard === 'function') window.backToDashboard();
  }
  function setMnWidgetLibCat(cat) { _activeCat = cat || 'All'; _renderLibrary(); const g = document.getElementById('mnWidgetLibGrid'); if (g) g.scrollTop = 0; }
  function filterMnWidgetLib(q) { _searchQ = String(q || ''); _renderLibrary(); }

  // Real 2D collision-free slot finder — guarantees ZERO overlap with any existing widget!
  function _overlaps(a, b) {
    return a.gx < b.gx + b.gw && a.gx + a.gw > b.gx && a.gy < b.gy + b.gh && a.gy + a.gh > b.gy;
  }
  function _findOpenSlot(def, preferTop) {
    if (!_widgets.length) return { gx: 0, gy: 0, gw: def.gw, gh: def.gh };
    const maxY = _widgets.reduce((m, w) => Math.max(m, w.gy + w.gh), 0);
    if (preferTop) {
      for (let gy = 0; gy <= maxY; gy++) {
        for (let gx = 0; gx <= COLS - def.gw; gx++) {
          const cand = { gx, gy, gw: def.gw, gh: def.gh };
          if (!_widgets.some(w => _overlaps(cand, w))) return cand;
        }
      }
      return { gx: 0, gy: maxY, gw: def.gw, gh: def.gh };
    }
    // Check from lowest widget's start row downward so new widgets sit neatly at bottom without colliding with taller cards
    const startY = Math.max(0, _widgets.reduce((m, w) => Math.max(m, w.gy), 0));
    for (let gy = startY; gy <= maxY; gy++) {
      for (let gx = 0; gx <= COLS - def.gw; gx++) {
        const cand = { gx, gy, gw: def.gw, gh: def.gh };
        if (!_widgets.some(w => _overlaps(cand, w))) return cand;
      }
    }
    return { gx: 0, gy: maxY, gw: def.gw, gh: def.gh };
  }
  function addCustomWidget(id) {
    const def = CATALOG_MAP.get(id); if (!def) return;
    const isG = GREETING_IDS.has(id);
    const isLay = LAYOUT_SLIM_IDS.has(id) || id === 'spacer_block';
    const pos = _findOpenSlot(def, isG);
    const uid = 'w_' + Date.now() + '_' + Math.floor(Math.random() * 999);
    const bg = (isG || isLay) ? 'transparent' : _prefs.defaultBg;
    const cfg = id === 'group_header' || id === 'group_header_left' || id === 'group_header_right' ? { label: 'New Group', color: '#38bdf8' }
      : id === 'group_header_pill' ? { label: 'Section', color: '#38bdf8' }
      : id === 'group_divider' ? { label: 'Group', color: '#38bdf8' }
      : id === 'divider_line' || id === 'divider_fade' ? { label: '', color: '#38bdf8' }
      : id === 'note_card' ? { label: 'Quick Note', text: '', color: '#f59e0b' }
      : id === 'status_banner' ? { label: 'My Zone', color: '#38bdf8' }
      : id === 'maxnet_quote' ? { text: 'Speed is nothing without control. Own every packet.', color: '#38bdf8' }
      : undefined;
    const maxMOrder = _widgets.reduce((m, w) => Math.max(m, typeof w.mOrder === 'number' ? w.mOrder : 0), -1);
    _widgets.push({ uid, id, gx: pos.gx, gy: pos.gy, gw: pos.gw, gh: pos.gh, mOrder: isG ? 0 : (maxMOrder + 1), style: { bg, border: bg !== 'transparent', compact: false }, ...(cfg ? { cfg } : {}) });
    _selectedUid = uid;
    _saveWidgets();
    syncCwPrefsUI();
    _renderCanvas(!isG);
    // Keep Add Widget popup OPEN so user can add multiple widgets smoothly!
    if (typeof window.showToast === 'function') window.showToast(`${def.name} added`, 'success', 1000);
  }
  function resetAllCustomWidgets() {
    _widgets = _defaultLayout(); _selectedUid = null; _saveWidgets(); syncCwPrefsUI(); _renderCanvas();
    if (typeof window.showToast === 'function') window.showToast('Default MaxNet layout restored', 'success', 1300);
  }

  // Polling (ONLY active when locked; gentle intervals + in-flight guards prevent router fork storms!)
  async function _fetchObsOnce() {
    if (_obsFetchBusy || _editMode || !document.body.classList.contains('mn-clean-dashboard') || document.hidden || !localStorage.getItem('maxnet_token')) return;
    _obsFetchBusy = true;
    try {
      const fn = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
      const j = await (await fn('/api/observatory?start=1&range=live')).json();
      if (j && j.status === 'ok') {
        _obsCache = j;
        if (_speedHist.length < 4 && Array.isArray(j.history) && j.history.length >= 2) {
          _speedHist = j.history.slice(-26).map(pt => ({ rx: Math.max(0, Number(pt.rx_mbps || 0)), tx: Math.max(0, Number(pt.tx_mbps || 0)) }));
        }
        if (Array.isArray(j.cpu_spark) && j.cpu_spark.length >= 2) _cpuHist = j.cpu_spark.slice(-18);
        if (Array.isArray(j.ping_spark) && j.ping_spark.length >= 2) _pingHist = j.ping_spark.slice(-18);
        if (!_editMode && !_dragState) _renderCanvas();
      }
    } catch (e) {}
    finally { _obsFetchBusy = false; }
  }
  async function _fetchServicesOnce() {
    if (_svcFetchBusy || _editMode || !document.body.classList.contains('mn-clean-dashboard') || document.hidden || !localStorage.getItem('maxnet_token')) return;
    const fn = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const need = k => !!(SVC_WIDGETS[k]) && _widgets.some(w => SVC_WIDGETS[k].has(w.id));
    const needTsLive = _widgets.some(w => w.id === 'sw_tailscale' || w.id === 'ts_status' || w.id === 'sec_overview');
    const needTsGreet = !needTsLive && _widgets.some(w => GREETING_IDS.has(w.id)) && (Date.now() - _tsUserFetchedAt > 10 * 60e3);
    const jobs = [];
    if (needTsLive || needTsGreet) jobs.push(fn('/cgi-bin/tailscale').then(r => r.json()).then(j => { if (j) { _svcCache.ts = j; _tsUserFetchedAt = Date.now(); } }).catch(() => {}));
    if (need('ab'))   jobs.push(fn('/api/adblock').then(r => r.json()).then(j => { if (j) _svcCache.ab = j; }).catch(() => {}));
    if (need('game')) jobs.push(fn('/cgi-bin/gaming?action=get').then(r => r.json()).then(j => { if (j) _svcCache.game = j; }).catch(() => {}));
    if (!jobs.length) return;
    _svcFetchBusy = true;
    try {
      await Promise.all(jobs);
      if (!_editMode && !_dragState) _renderCanvas();
    } finally { _svcFetchBusy = false; }
  }
  function _fetchWithTimeout(url, ms = 8000) {
    const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const t = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, ms) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : undefined).finally(() => {
      if (t) clearTimeout(t);
    });
  }
  async function _fetchOpenApisOnce() {
    if (_editMode || !document.body.classList.contains('mn-clean-dashboard') || document.hidden) return;
    const now = Date.now(), has = id => _widgets.some(w => w.id === id);
    const geo = (_obsCache && _obsCache.router_geo) || {};
    const latRaw = geo.lat !== undefined && geo.lat !== null && geo.lat !== '' ? Number(geo.lat) : NaN;
    const lonRaw = geo.lon !== undefined && geo.lon !== null && geo.lon !== '' ? Number(geo.lon) : NaN;
    const hasGeo = Number.isFinite(latRaw) && Number.isFinite(lonRaw);
    const lat = hasGeo ? latRaw : null, lon = hasGeo ? lonRaw : null;
    const stale = (k, ttl) => !_apiCache[k] || (now - _apiCache[k].ts > ttl);
    const jobs = [];

    if (hasGeo && (has('api_weather') || has('api_uv') || has('api_sun')) && stale('weather', 15 * 60e3)) {
      jobs.push(_fetchWithTimeout(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&daily=sunrise,sunset,uv_index_max&timezone=auto&forecast_days=1`)
        .then(r => r.json()).then(j => {
          if (j && j.current) _apiCache.weather = { ts: now, data: { temp: j.current.temperature_2m, feels: j.current.apparent_temperature, hum: j.current.relative_humidity_2m, wind: j.current.wind_speed_10m, uv: j.daily?.uv_index_max?.[0] ?? null, desc: _wmoDesc(j.current.weather_code) } };
          if (j && j.daily && j.daily.sunrise?.[0]) _apiCache.sun = { ts: now, data: { rise: String(j.daily.sunrise[0]).slice(11, 16), set: String(j.daily.sunset[0]).slice(11, 16) } };
        }).catch(() => {}));
    }
    if (hasGeo && has('api_aqi') && stale('aqi', 15 * 60e3)) {
      jobs.push(_fetchWithTimeout(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5`)
        .then(r => r.json()).then(j => { if (j && j.current) _apiCache.aqi = { ts: now, data: { aqi: j.current.us_aqi, pm25: j.current.pm2_5 } }; }).catch(() => {}));
    }
    if (has('api_crypto') && stale('crypto', 5 * 60e3)) {
      jobs.push(_fetchWithTimeout('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true')
        .then(r => r.json()).then(j => { if (j && j.bitcoin) _apiCache.crypto = { ts: now, data: { btc: j.bitcoin.usd, eth: j.ethereum?.usd || 0, sol: j.solana?.usd || 0 } }; }).catch(() => {}));
    }
    if (has('api_fx') && stale('fx', 30 * 60e3)) {
      jobs.push(_fetchWithTimeout('https://open.er-api.com/v6/latest/USD')
        .then(r => r.json()).then(j => { if (j && j.rates) _apiCache.fx = { ts: now, data: { inr: Number(j.rates.INR || 0), eur: Number(j.rates.EUR || 0), gbp: Number(j.rates.GBP || 0) } }; }).catch(() => {}));
    }
    if (has('api_hn_top') && stale('hn', 10 * 60e3)) {
      jobs.push(_fetchWithTimeout('https://hacker-news.firebaseio.com/v0/topstories.json')
        .then(r => r.json()).then(ids => Array.isArray(ids) && ids[0] ? _fetchWithTimeout(`https://hacker-news.firebaseio.com/v0/item/${ids[0]}.json`).then(r => r.json()) : null)
        .then(it => { if (it && it.title) _apiCache.hn = { ts: now, data: { title: it.title, score: it.score || 0, url: it.url || `https://news.ycombinator.com/item?id=${it.id}` } }; }).catch(() => {}));
    }
    if (has('api_quote') && stale('quote', 30 * 60e3)) {
      jobs.push(_fetchWithTimeout('https://dummyjson.com/quotes/random')
        .then(r => r.json()).then(j => { if (j && j.quote) _apiCache.quote = { ts: now, data: { quote: j.quote, author: j.author || 'Unknown' } }; }).catch(() => {}));
    }
    if (has('api_fact') && stale('fact', 60 * 60e3)) {
      jobs.push(_fetchWithTimeout('https://uselessfacts.jsph.pl/api/v2/facts/today')
        .then(r => r.json()).then(j => { if (j && j.text) _apiCache.fact = { ts: now, data: { text: j.text } }; }).catch(() => {}));
    }
    if (has('api_advice') && stale('advice', 30 * 60e3)) {
      jobs.push(_fetchWithTimeout('https://api.adviceslip.com/advice')
        .then(r => r.json()).then(j => { if (j && j.slip && j.slip.advice) _apiCache.advice = { ts: now, data: { text: j.slip.advice } }; }).catch(() => {}));
    }
    if (has('api_holiday') && stale('holiday', 6 * 3600e3)) {
      jobs.push(_fetchWithTimeout('https://date.nager.at/api/v3/NextPublicHolidays/US')
        .then(r => r.json()).then(arr => { if (Array.isArray(arr) && arr[0]) _apiCache.holiday = { ts: now, data: { name: arr[0].name || arr[0].localName, date: arr[0].date } }; }).catch(() => {}));
    }
    _widgets.filter(w => w.id === 'api_custom' && w.cfg && w.cfg.url && /^https:\/\//i.test(w.cfg.url)).forEach(w => {
      const k = 'custom_' + w.uid;
      if (stale(k, 5 * 60e3)) {
        jobs.push(_fetchWithTimeout(w.cfg.url).then(r => r.json()).then(j => {
          const val = w.cfg.path ? _getByPath(j, w.cfg.path) : (typeof j === 'object' ? JSON.stringify(j).slice(0, 24) : j);
          _apiCache[k] = { ts: now, data: val !== undefined ? val : '--' };
        }).catch(() => { _apiCache[k] = { ts: now, data: 'ERR' }; }));
      }
    });
    if (!jobs.length) return;
    await Promise.all(jobs);
    if (!_editMode && !_dragState) _renderCanvas();
  }

  function _startPolls() {
    if (_editMode) return;
    if (!_obsTimer) { _fetchObsOnce(); _obsTimer = setInterval(_fetchObsOnce, 12000); }
    if (!_svcTimer) { _fetchServicesOnce(); _svcTimer = setInterval(_fetchServicesOnce, 25000); }
    if (!_apiTimer) { _fetchOpenApisOnce(); _apiTimer = setInterval(_fetchOpenApisOnce, 60000); }
    if (!_clockTimer) {
      let lastGreetMin = -1;
      _clockTimer = setInterval(() => {
        if (_editMode || !document.body.classList.contains('mn-clean-dashboard') || _dragState || document.hidden) return;
        const hasClock = _widgets.some(w => w.id.startsWith('clock_'));
        if (hasClock) { _renderCanvas(); return; }
        if (_widgets.some(w => GREETING_IDS.has(w.id))) {
          const m = new Date().getMinutes();
          if (m !== lastGreetMin) { lastGreetMin = m; _renderCanvas(); }
        }
      }, 1000);
    }
  }
  function _stopPolls() {
    if (_obsTimer) { clearInterval(_obsTimer); _obsTimer = null; }
    if (_svcTimer) { clearInterval(_svcTimer); _svcTimer = null; }
    if (_apiTimer) { clearInterval(_apiTimer); _apiTimer = null; }
    if (_clockTimer) { clearInterval(_clockTimer); _clockTimer = null; }
  }
  function _onWindowResize() {
    if (_resizeTimer) clearTimeout(_resizeTimer);
    _resizeTimer = setTimeout(() => {
      if (!document.body.classList.contains('mn-clean-dashboard') || _dragState) return;
      if (_isMobileView() !== _wasMobile) _renderCanvas();
      else _positionActionBar();
    }, 90);
  }
  function sync() {
    const isCustom = document.body.classList.contains('mn-clean-dashboard');
    const bar = document.querySelector('.topo-top-bar');
    if (!isCustom) { _editMode = false; _selectedUid = null; _activeAbPanel = null; _hideActionBar(); _stopPolls(); _syncDockUI(); if (bar) bar.classList.remove('is-cw-scrolled'); return; }
    if (!_widgets.length) _loadWidgets();
    _applyPrefsToBody(); _syncDockUI(); _renderCanvas();
    if (_editMode) _stopPolls(); else _startPolls();
  }
  function tick() { if (_editMode || !document.body.classList.contains('mn-clean-dashboard') || _dragState) return; _renderCanvas(); }
  function wsTick(msg) {
    if (!msg) return;
    if (msg.cpu_pct !== undefined) { window._cwLiveCpu = Number(msg.cpu_pct); _cpuHist.push(Math.max(0, Number(msg.cpu_pct))); if (_cpuHist.length > 18) _cpuHist.shift(); }
    if (msg.ram_pct !== undefined) window._cwLiveRamPct = Number(msg.ram_pct);
    if (msg.phys_used_mb !== undefined) window._cwLivePhysUsed = Number(msg.phys_used_mb);
    if (msg.zram_used_pct !== undefined) window._cwLiveZramPct = Number(msg.zram_used_pct);
    if (msg.temp_c !== undefined) window._cwLiveTemp = Number(msg.temp_c);
    _speedHist.push({ rx: Math.max(0, Number(msg.rx_mbps || 0)), tx: Math.max(0, Number(msg.tx_mbps || 0)) });
    if (_speedHist.length > 26) _speedHist.shift();
    if (_editMode || !document.body.classList.contains('mn-clean-dashboard') || _dragState || document.hidden) return;
    _renderCanvas();
  }

  _loadPrefs();
  _loadWidgets();
  _startRevWatch();
  window.addEventListener('resize', _onWindowResize, { passive: true });
  window.addEventListener('pagehide', () => { if (_localDirty) _flushRouterSave(true); });
  window.addEventListener('focus', () => { _checkRouterRev(); });
  window.addEventListener('pageshow', () => { _checkRouterRev(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (_localDirty) _flushRouterSave(true); return; }
    _checkRouterRev();
  });

  window.mnCustomWidgetsSync = sync;
  window.cwHydrateFromRouter = hydrateFromRouter;
  window.cwFlushRouterSave = _flushRouterSave;
  window.mnCustomWidgetsTick = tick;
  window.mnCustomWidgetsWsTick = wsTick;
  window.toggleCustomWidgetsLock = toggleCustomWidgetsLock;
  window.openWidgetLibrary = openWidgetLibrary;
  window.renderWidgetLibrarySection = renderWidgetLibrarySection;
  window.hideWidgetActionBar = _hideActionBar;
  window.closeWidgetLibrary = closeWidgetLibrary;
  window.setMnWidgetLibCat = setMnWidgetLibCat;
  window.filterMnWidgetLib = filterMnWidgetLib;
  window.addCustomWidget = addCustomWidget;
  window.resetAllCustomWidgets = resetAllCustomWidgets;
  window.openWidgetStyleModal = openWidgetStyleModal;
  window.closeWidgetStyleModal = closeWidgetStyleModal;
  window.setActiveWidgetStyle = setActiveWidgetStyle;
  window.toggleActiveWidgetStyle = toggleActiveWidgetStyle;
  window.toggleWidgetActionPanel = toggleWidgetActionPanel;
  window.actionActiveWidget = actionActiveWidget;
  window.saveActiveWidgetGreetName = saveActiveWidgetGreetName;
  window.saveActiveWidgetText = saveActiveWidgetText;
  window.setActiveWidgetColor = setActiveWidgetColor;
  window.saveCwGreetNameFromSettings = saveCwGreetNameFromSettings;
  window.saveActiveWidgetApiConfig = saveActiveWidgetApiConfig;
  window.resetActiveWidgetSize = resetActiveWidgetSize;
  window.removeActiveWidget = removeActiveWidget;
  window.syncCwPrefsUI = syncCwPrefsUI;
  window.setCwPref = setCwPref;
  window.applyCwBgToAll = applyCwBgToAll;
  window.goHomeAndEditWidgets = goHomeAndEditWidgets;
  window.exportCustomLayoutJson = exportCustomLayoutJson;
  window.triggerImportCustomLayout = triggerImportCustomLayout;
  window.handleImportCustomLayoutFile = handleImportCustomLayoutFile;
  window.mnWidgetCatalogCount = CATALOG.length;
})();
