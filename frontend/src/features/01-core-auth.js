// MAXNET Router OS — Core, Auth, API & Theme
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { stopObsGlobe } from '../core/obs-globe.js';
import { openSettingPage } from './02-settings-shell.js';
import { fetchData, switchTab } from './04-navigation-search.js';
import { applyDashboardMode, buildUsbBwSvg, closeModalOverlay, openModalOverlay, setTopoLoadingState } from './05-topology.js';
import { fetchTopologyLayers, normalizeTopologyTree } from './07-topology-layers.js';
import { stopActLogLivePoll } from './10-security-sessions.js';
import { stopDiagExecution } from './11-diagnostics-bench.js';
import { checkForSystemFirmwareUpdates, notifyNewBrowserAlerts, updateNotificationBadge } from './14-notifications-webhooks.js';
import { stopLogAutoRefresh, stopPkgProgressPolling, stopServicesLivePoll } from './15-logs-services-packages.js';
import { updateTerminalTheme } from './16-terminal-cli.js';
import { stopCfLivePoll, stopV2rayCameraScan } from './17-vpn-suite.js';
import { showToast } from './18-firmware-backup.js';
import { _stopHsQrCamera, stopRepeaterStatusPolling, stopWifi5DiagPolling } from './19-wifi-repeater.js';
import { initMaxnetWebSocket, initWebUiSettingsPage, setupTimer } from './21-wifi-radar-webui.js';
import { stopHardwarePoll, stopHealthHistoryPoll } from './22-device-info-health.js';
import { stopObservatoryPoll, stopSettingsObsPoll } from './25-observatory-monitor.js';

export function applyThemeMode() {
      let resolvedTheme = 'dark';
      if (S.currentThemeMode === 'auto') {
        const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        resolvedTheme = prefersDark ? 'dark' : 'light';
      } else if (S.currentThemeMode === 'day') {
        resolvedTheme = 'light';
      } else {
        resolvedTheme = 'dark';
      }
      S.currentTheme = resolvedTheme;
      document.documentElement.setAttribute('data-theme', resolvedTheme);
      updateThemeTriButtons();
      if (typeof updateTerminalTheme === 'function') {
        try { updateTerminalTheme(); } catch (e) {}
      }
      if (typeof buildUsbBwSvg === 'function') {
        try { buildUsbBwSvg(); } catch (e) {}
      }
    }

export function setThemeMode(mode) {
      if (!['auto', 'day', 'night'].includes(mode)) mode = 'night';
      S.currentThemeMode = mode;
      localStorage.setItem('maxnet_theme_mode', mode);
      localStorage.setItem('maxnet_theme', mode === 'day' ? 'light' : 'dark');
      applyThemeMode();
    }

export function updateThemeTriButtons() {
      const btns = {
        auto: document.getElementById('triBtnAuto'),
        day: document.getElementById('triBtnDay'),
        night: document.getElementById('triBtnNight')
      };
      Object.keys(btns).forEach(key => {
        if (btns[key]) {
          if (key === S.currentThemeMode) {
            btns[key].classList.add('active');
          } else {
            btns[key].classList.remove('active');
          }
        }
      });
    }

export function setAccentColor(accent) {
      const next = S.ACCENT_PALETTE.includes(accent) ? accent : 'orange';
      document.documentElement.setAttribute('data-accent', next);
      try { localStorage.setItem('maxnet_accent', next); } catch (e) {}
      document.querySelectorAll('#webuiAccentSwatches .mn-accent-swatch').forEach(btn => {
        const active = btn.getAttribute('data-accent') === next;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

export function applyStoredAccentColor() {
      let saved = 'orange';
      try { saved = localStorage.getItem('maxnet_accent') || 'orange'; } catch (e) {}
      setAccentColor(saved);
    }

export function safeHttpUrl(u) {
      const raw = String(u == null ? '' : u).trim();
      if (!raw) return '';
      try {
        const parsed = new URL(raw, window.location.origin);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
      } catch (e) {}
      return '';
    }

export function fmtUrlHost(host) {
      const h = String(host == null ? '' : host).trim();
      if (!h) return '';
      return (h.includes(':') && !h.startsWith('[')) ? `[${h}]` : h;
    }

export function clearClientSessionCaches() {
      S._apiAuthGen++;
      S._apiGetCache.clear();
      S._apiGetInflight.clear();
      if (typeof S._nativeTermWs !== 'undefined' && S._nativeTermWs) {
        try { S._nativeTermWs.close(1000, 'logout'); } catch (e) {}
        S._nativeTermWs = null;
      }
      if (window._topoRefreshTimer) {
        clearInterval(window._topoRefreshTimer);
        window._topoRefreshTimer = null;
      }
      if (window._topoHwLedTimer) {
        clearInterval(window._topoHwLedTimer);
        window._topoHwLedTimer = null;
      }
      if (window._fwUpdatePollTimer) {
        clearInterval(window._fwUpdatePollTimer);
        window._fwUpdatePollTimer = null;
      }
      if (typeof _stopHsQrCamera === 'function') {
        try { _stopHsQrCamera(); } catch (e) {}
      }
      if (typeof stopV2rayCameraScan === 'function') {
        try { stopV2rayCameraScan(); } catch (e) {}
      }
      window._lastDataCache = null;
      window._topologyLayers = null;
      window._dufsConfigCache = null;
      window._dufsQuickLoginUrl = null;
      window._dufsUrlWithCreds = null;
      window._dufsPlainUrl = null;
      window._dufsModalQrUrls = null;
      window._storageEndpointRows = null;
      window._settingsObsSnap = null;
      window._cachedAdbFiles = null;
      window._cachedAdbSms = null;
      window._cachedAdbCalls = null;
      window._cachedAdbContacts = null;
      if (window._fwAutoCheckTimer) { clearInterval(window._fwAutoCheckTimer); window._fwAutoCheckTimer = null; }
      if (window._cwRevTimer) { clearInterval(window._cwRevTimer); window._cwRevTimer = null; }
      window._cachedAdbApps = null;
      window._mnApiClientTrace = null;
      window._notifRawList = null;
      window._wifiHotspotsCache = [];
      try { localStorage.removeItem('maxnet_instant_snap_v1'); } catch (e) {}
    }

export function apiFetch(url, options = {}) {
      const method = String(options.method || 'GET').toUpperCase();
      const basePath = url.split('?')[0];
      const reqGen = S._apiAuthGen;
      if (method !== 'GET') {
        for (const k of Array.from(S._apiGetCache.keys())) {
          if (k.split('?')[0] === basePath) S._apiGetCache.delete(k);
        }
      } else if (S._apiDedupMatch.test(url) && !options.noDedup) {
        const hit = S._apiGetCache.get(url);
        if (hit && (Date.now() - hit.ts) < 4000) {
          return Promise.resolve(new Response(hit.body, { status: hit.status, headers: { 'Content-Type': hit.ct } }));
        }
        const pending = S._apiGetInflight.get(url);
        if (pending) {
          return pending.then(entry => new Response(entry.body, { status: entry.status, headers: { 'Content-Type': entry.ct } }));
        }
      }

      const sep = url.includes('?') ? '&' : '?';
      const token = localStorage.getItem('maxnet_token');
      const finalUrl = `${url}${sep}_t=${Date.now()}`;
      const _traceStart = Date.now();
      const _shouldTrace = !/\/(status|observatory)/.test(url);
      if (_shouldTrace) {
        window._mnBusyFetches = (window._mnBusyFetches || 0) + 1;
        if (!window._mnBusyTimer) {
          window._mnBusyTimer = setTimeout(() => {
            window._mnBusyTimer = 0;
            if ((window._mnBusyFetches || 0) > 0) document.documentElement.classList.add('cursor-progress');
          }, 220);
        }
      }
      const timeoutMs = Number(options.timeoutMs) > 0
        ? Number(options.timeoutMs)
        : (S._apiLongTimeoutMatch.test(url) ? 120000 : 15000);
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      let timeoutId = null;
      let callerAbortCleanup = null;
      if (ctrl) {
        if (options.signal) {
          if (options.signal.aborted) ctrl.abort();
          else {
            const onAbort = () => ctrl.abort();
            options.signal.addEventListener('abort', onAbort, { once: true });
            callerAbortCleanup = () => options.signal.removeEventListener('abort', onAbort);
          }
        }
        timeoutId = setTimeout(() => {
          try { ctrl.abort(); } catch (e) {}
        }, timeoutMs);
      }
      const fetchOpts = { ...options };
      delete fetchOpts.timeoutMs;
      delete fetchOpts.noDedup;
      const reqPromise = fetch(finalUrl, {
        ...fetchOpts,
        ...(ctrl ? { signal: ctrl.signal } : {}),
        cache: 'no-store',
        credentials: 'same-origin',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0',
          ...(token ? {
            'Authorization': 'Bearer ' + token,
            'X-Session-Token': token
          } : {}),
          ...(options.headers || {})
        }
      }).then(res => {
        if (_shouldTrace) {
          try {
            window._mnApiClientTrace = window._mnApiClientTrace || [];
            const safeUrl = String(url).replace(/(token|password|passwd|pass|key|secret|psk|auth|uuid|bot_token|webhook)=[^&]*/gi, '$1=[REDACTED]');
            window._mnApiClientTrace.push(`[${new Date().toISOString().slice(11, 19)}] ${method} ${safeUrl} -> HTTP ${res.status} (${Date.now() - _traceStart}ms)`);
            if (window._mnApiClientTrace.length > 50) window._mnApiClientTrace.shift();
          } catch (e) {}
        }
        if (reqGen === S._apiAuthGen && res.status === 401 && !url.includes('/cgi-bin/auth')) {
          console.warn('apiFetch: 401 Unauthorized for', url);
          const dash = document.getElementById('dashboardContainer');
          if (dash && dash.style.display !== 'none') {
            showToast('Session expired. Please log in again.', 'warning');
            localStorage.removeItem('maxnet_token');
            document.cookie = 'maxnet_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Strict';
            clearClientSessionCaches();
            showLogin();
          }
        }
        return res;
      }).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
        if (callerAbortCleanup) callerAbortCleanup();
        if (_shouldTrace) {
          window._mnBusyFetches = Math.max(0, (window._mnBusyFetches || 0) - 1);
          if (window._mnBusyFetches === 0) {
            if (window._mnBusyTimer) { clearTimeout(window._mnBusyTimer); window._mnBusyTimer = 0; }
            document.documentElement.classList.remove('cursor-progress');
          }
        }
      });

      if (method === 'GET' && S._apiDedupMatch.test(url) && !options.noDedup) {
        const entryPromise = reqPromise.then(async (res) => {
          const ct = res.headers.get('Content-Type') || 'application/json';
          const body = await res.clone().text();
          const entry = { status: res.status, ct, body, ts: Date.now() };
          if (res.ok && reqGen === S._apiAuthGen) S._apiGetCache.set(url, entry);
          return entry;
        }).finally(() => {
          S._apiGetInflight.delete(url);
        });
        S._apiGetInflight.set(url, entryPromise);
        return entryPromise.then(entry => new Response(entry.body, { status: entry.status, headers: { 'Content-Type': entry.ct } }));
      }
      return reqPromise;
    }

export function dismissPageLoader() {
      const loader = document.getElementById('maxnetPageLoader');
      if (loader && !loader.classList.contains('loaded')) {
        loader.classList.add('loaded');
        setTimeout(() => {
          try {
            if (loader && loader.parentNode) loader.parentNode.removeChild(loader);
          } catch (e) {}
        }, 500);
      }
    }

export async function fetchPublicHealthSnapshot() {
      try {
        const res = await fetch('/cgi-bin/health');
        if (!res.ok) return;
        const ct = res.headers.get("content-type") || "";
        if (!ct.includes("json")) return;
        const data = await res.json();
        if (data && (data.brand === 'MAXNET' || data.status === 'ok' || data.hostname || data.firmware)) {
          const host = data.hostname || (data.router && data.router.hostname) || 'MAXNET';
          const firmware = String(data.firmware || '').trim();
          if (firmware && firmware.toLowerCase() !== 'unknown') {
            const version = firmware.toUpperCase().startsWith('V') ? firmware.toUpperCase() : `V${firmware}`;
            document.title = `MAXNET | ${version}`;
            const hdrVer = document.getElementById('headerVer');
            if (hdrVer) hdrVer.textContent = version.toLowerCase();
          } else {
            document.title = 'MAXNET';
            const hdrVer = document.getElementById('headerVer');
            if (hdrVer && !hdrVer.textContent) hdrVer.textContent = 'N/A';
          }
          const titleEl = document.getElementById('loginDeviceHostTitle');
          if (titleEl) {
            titleEl.textContent = 'MAXNET';
            if (host && host.toUpperCase() !== 'MAXNET') {
              titleEl.title = host.toUpperCase();
            }
          }
        }
      } catch (e) {
        // Silently bypass network delays on boot
      }
    }

export function stopAllPanelPolls(exceptId = '') {
      if (exceptId !== 'acc-diag-output' && typeof stopDiagExecution === 'function') stopDiagExecution();
      if (exceptId !== 'acc-logs' && typeof stopLogAutoRefresh === 'function') stopLogAutoRefresh();
      if (exceptId !== 'acc-activity-log' && typeof stopActLogLivePoll === 'function') stopActLogLivePoll();
      if (exceptId !== 'acc-services' && typeof stopServicesLivePoll === 'function') stopServicesLivePoll();
      if (exceptId !== 'acc-packages' && typeof stopPkgProgressPolling === 'function') stopPkgProgressPolling();
      if (exceptId !== 'acc-cloudflare' && typeof stopCfLivePoll === 'function') stopCfLivePoll();
      if (exceptId !== 'acc-v2ray' && typeof stopV2rayCameraScan === 'function') stopV2rayCameraScan();
      if (exceptId !== 'acc-operation-mode' && typeof _stopHsQrCamera === 'function') _stopHsQrCamera();
      if (exceptId !== 'acc-wifi' && typeof stopWifi5DiagPolling === 'function') stopWifi5DiagPolling();
      if (exceptId !== 'acc-repeater' && typeof stopRepeaterStatusPolling === 'function') stopRepeaterStatusPolling();
      if (exceptId !== 'acc-sys-info' && typeof stopHealthHistoryPoll === 'function') stopHealthHistoryPoll();
      if (exceptId !== 'acc-sys-info' && typeof stopHardwarePoll === 'function') stopHardwarePoll();
      if (exceptId !== 'acc-usb-wan' && typeof window.stopUsbWanLiveWatch === 'function') window.stopUsbWanLiveWatch();
      if (exceptId !== 'acc-live-traffic' && exceptId !== 'acc-wifi' && exceptId !== 'acc-sys-info' && typeof stopSettingsObsPoll === 'function') stopSettingsObsPoll();
      if (exceptId !== 'acc-live-traffic' || window._trafficSubTab !== 'map') stopObsGlobe();
      if (typeof stopObservatoryPoll === 'function') stopObservatoryPoll();
      if (typeof S._tooltipRefreshTimer !== 'undefined' && S._tooltipRefreshTimer) {
        clearInterval(S._tooltipRefreshTimer);
        S._tooltipRefreshTimer = null;
      }
    }

export function showLogin() {
      if (window._wsReconnectTimer) {
        clearTimeout(window._wsReconnectTimer);
        window._wsReconnectTimer = null;
      }
      if (window._maxnetWs) {
        try { window._maxnetWs.close(); } catch(e){}
        window._maxnetWs = null;
      }
      stopAllPanelPolls('');
      clearClientSessionCaches();
      document.body.classList.add('login-active');
      document.body.classList.remove('settings-side-open');
      window._wsConnected = false;
      window._lastRxBytes = undefined;
      window._lastTxBytes = undefined;
      window._lastTs = undefined;
      window._topoDataReady = false;
      window._lastDataCache = null;
      if (typeof setTopoLoadingState === 'function') setTopoLoadingState(true);
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.getElementById('loginScreen').style.display = 'flex';
      document.getElementById('dashboardContainer').style.display = 'none';
      dismissPageLoader();
      
      const passInp = document.getElementById('loginPass');
      const passConfirmInp = document.getElementById('loginPassConfirm');
      const passConfirmGrp = document.getElementById('loginConfirmPassGroup');
      const passHint = document.getElementById('loginRootPassHint');
      if (passInp) {
        passInp.value = '';
        passInp.placeholder = 'Enter password';
      }
      if (passConfirmInp) passConfirmInp.value = '';
      if (passConfirmGrp) passConfirmGrp.style.display = 'none';
      if (passHint) passHint.style.display = 'none';
      if (S.timer) clearInterval(S.timer);
      fetchPublicHealthSnapshot();
      checkRootPasswordState();
    }

export async function checkRootPasswordState() {
      const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 2000) : null;
      try {
        const res = await fetch('/cgi-bin/auth?action=check_root_pass', {
          cache: 'no-store',
          ...(ctrl ? { signal: ctrl.signal } : {})
        });
        const data = await res.json();
        const passwordState = [data.has_password, data.has_root_pass, data.has_root_password, data.root_password_set, data.root_pass_set, data.password_set, data.configured]
          .find(value => typeof value === 'boolean' || value === 0 || value === 1 || ['true', 'false', '0', '1'].includes(String(value).toLowerCase()));
        const isUnset = passwordState !== undefined
          ? passwordState === false || passwordState === 0 || String(passwordState).toLowerCase() === 'false' || String(passwordState) === '0'
          : data.password_empty === true || data.root_pass_empty === true || data.root_password_empty === true || data.status === 'empty' || data.status === 'unset';
        const hint = document.getElementById('loginRootPassHint');
        const input = document.getElementById('loginPass');
        const confirmGrp = document.getElementById('loginConfirmPassGroup');
        const confirmInp = document.getElementById('loginPassConfirm');
        const btn = document.getElementById('btnLogin');
        window._rootHasPassword = !isUnset;
        if (hint) hint.style.display = isUnset ? 'block' : 'none';
        if (confirmGrp) confirmGrp.style.display = isUnset ? 'block' : 'none';
        if (!isUnset && confirmInp) confirmInp.value = '';
        if (input) input.placeholder = isUnset ? 'Create password (min 8 chars)' : 'Enter password';
        if (btn && !btn.classList.contains('is-loading')) btn.textContent = isUnset ? 'Set Password & Sign In' : 'Sign In';
      } catch (e) {
        const hint = document.getElementById('loginRootPassHint');
        const input = document.getElementById('loginPass');
        const confirmGrp = document.getElementById('loginConfirmPassGroup');
        if (hint) hint.style.display = 'none';
        if (confirmGrp) confirmGrp.style.display = 'none';
        if (input) input.placeholder = 'Enter password';
      } finally {
        if (tid) clearTimeout(tid);
      }
    }

export function showDashboard() {
      window._lastRxBytes = undefined;
      window._lastTxBytes = undefined;
      window._lastTs = undefined;
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        try { document.activeElement.blur(); } catch (e) {}
      }
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      document.getElementById('loginScreen').style.display = 'none';
      document.body.classList.remove('login-active');
      document.getElementById('dashboardContainer').style.display = 'block';
      window._allowExit = false;
      if (typeof installBackGuard === 'function') installBackGuard();
      window._savedSettingsScrollTop = 0;
      const tabSetInit = document.getElementById('tabSettings');
      if (tabSetInit) tabSetInit.scrollTop = 0;
      dismissPageLoader();
      if (!window._lastDataCache) {
        try {
          const snapRaw = localStorage.getItem('maxnet_instant_snap_v1');
          if (snapRaw) {
            const snap = JSON.parse(snapRaw);
            if (snap && (snap.topology_layers || snap.network)) {
              window._lastDataCache = snap;
              if (snap.topology_layers && snap.topology_layers.tree) {
                window._topologyLayers = snap.topology_layers;
                if (typeof normalizeTopologyTree === 'function') {
                  window._topoTree = normalizeTopologyTree(snap.topology_layers, (snap.network && snap.network.lan_ip) || window.location.hostname || '10.0.0.1', (snap.network && snap.network.lan_mac) || '--');
                }
              }
            }
          }
        } catch (e) {}
      }

      if (window._lastDataCache && typeof buildUsbBwSvg === 'function') {
        buildUsbBwSvg();
        setTopoLoadingState(false);
      } else {
        setTopoLoadingState(true);
      }
      
      if (typeof applyDashboardMode === 'function') applyDashboardMode();
      if (typeof fetchTopologyLayers === 'function') fetchTopologyLayers();
      initMaxnetWebSocket();
      fetchData();
      setupTimer();
      window._lastNotifBadgePoll = Date.now();
      if (typeof initWebUiSettingsPage === 'function') initWebUiSettingsPage();
      // Defer non-critical background checks so initial WebUI open stays instant & zero CPU spike.
      setTimeout(() => {
        if (!document.hidden && localStorage.getItem('maxnet_token')) {
          apiFetch('/cgi-bin/webhooks?action=get_notifications')
            .then(r => r.json())
            .then(list => {
              if (!Array.isArray(list)) return;
              const unread = list.filter(n => n && n.read !== true).length;
              if (typeof updateNotificationBadge === 'function') updateNotificationBadge(unread);
              if (typeof notifyNewBrowserAlerts === 'function') notifyNewBrowserAlerts(list);
            })
            .catch(() => {});
        }
      }, 3500);
      setTimeout(() => {
        if (!document.hidden && localStorage.getItem('maxnet_token') && typeof checkForSystemFirmwareUpdates === 'function') {
          checkForSystemFirmwareUpdates();
        }
      }, 6000);
      if (window.location.hash && window.location.hash.startsWith('#setting=')) {
        const sId = decodeURIComponent(window.location.hash.replace('#setting=', '')).split('&')[0];
        if (sId) {
          switchTab('settings', true, false);
          openSettingPage(sId, false);
        }
      } else if (tabSetInit) {
        requestAnimationFrame(() => { if (!window._currentSettingPage) tabSetInit.scrollTop = 0; });
      }
    }

export function pemSpkiToArrayBuffer(pem) {
      const cleanB64 = pem.replace(/-----[^\n]+-----/g, '').replace(/[\r\n\s]/g, '');
      const raw = window.atob(cleanB64);
      const buf = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        buf[i] = raw.charCodeAt(i);
      }
      return buf.buffer;
    }

async function encryptCredentialsWithDetail(user, pass) {
      if (!window.crypto || !window.crypto.subtle) {
        const isHttp = window.location && window.location.protocol === 'http:';
        const host = (window.location && window.location.hostname) || '';
        const isLocalhost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
        if (isHttp && !isLocalhost) {
          return { payload: null, error: 'insecure_http' };
        }
        return { payload: null, error: 'no_subtle_crypto' };
      }

      let challenge = null;
      let lastHttpStatus = 0;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const challengeRes = await fetch('/cgi-bin/auth?action=challenge', { cache: 'no-store' });
          lastHttpStatus = challengeRes.status || 0;
          if (challengeRes.ok) {
            const parsed = await challengeRes.json();
            if (parsed && parsed.status === 'ok' && parsed.public_key && parsed.nonce) {
              challenge = parsed;
              break;
            }
          }
        } catch (err) {
          console.warn('Login challenge fetch attempt failed:', err);
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }

      if (!challenge) {
        return { payload: null, error: 'challenge_failed', status: lastHttpStatus };
      }

      try {
        const spkiBuf = pemSpkiToArrayBuffer(challenge.public_key);
        const rsaKey = await window.crypto.subtle.importKey(
          'spki',
          spkiBuf,
          { name: 'RSA-OAEP', hash: 'SHA-256' },
          false,
          ['encrypt']
        );

        const payloadStr = JSON.stringify({
          user: user,
          pass: pass,
          nonce: challenge.nonce,
          ts: challenge.timestamp || Date.now()
        });

        const enc = new TextEncoder();
        const cipherBuf = await window.crypto.subtle.encrypt(
          { name: 'RSA-OAEP' },
          rsaKey,
          enc.encode(payloadStr)
        );

        const bytes = new Uint8Array(cipherBuf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const b64Cipher = window.btoa(binary);

        return {
          payload: {
            action: 'login_encrypted',
            payload: b64Cipher,
            nonce: challenge.nonce
          },
          error: null
        };
      } catch (err) {
        console.warn('Asymmetric credential encryption failed:', err);
        return { payload: null, error: 'crypto_error' };
      }
    }

export async function encryptCredentials(user, pass) {
      const res = await encryptCredentialsWithDetail(user, pass);
      return res.payload || null;
    }

export async function submitLogin() {
      const u = document.getElementById('loginUser').value.trim();
      const p = document.getElementById('loginPass').value;
      const errMsg = document.getElementById('loginErrMsg');
      const btn = document.getElementById('btnLogin');
      const origBtnHtml = btn ? btn.innerHTML : '';
      errMsg.style.display = 'none';
      if (btn) {
        btn.disabled = true;
        btn.classList.add('is-loading');
        btn.innerHTML = '<span style="display:inline-flex;align-items:center;justify-content:center;gap:8px;"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.75s" repeatCount="indefinite"/></path></svg><span>Signing in...</span></span>';
      }

      try {
        if (window._rootHasPassword === false) {
          const pConfirm = (document.getElementById('loginPassConfirm')?.value) ?? '';
          if (!p || p.length < 8) {
            errMsg.innerText = 'Create an admin password of at least 8 characters.';
            errMsg.style.display = 'block';
            return;
          }
          if (p !== pConfirm) {
            errMsg.innerText = 'Passwords do not match. Please re-enter both fields.';
            errMsg.style.display = 'block';
            return;
          }
          const setupRes = await fetch('/cgi-bin/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'change_password', user: u || 'root', new_pass: p })
          });
          const setupData = await setupRes.json();
          if (setupData.status !== 'ok') {
            errMsg.innerText = setupData.message || 'Failed to create initial root password.';
            errMsg.style.display = 'block';
            return;
          }
          window._rootHasPassword = true;
        }

        let encResult = { payload: null, error: 'challenge_failed' };
        try {
          encResult = await encryptCredentialsWithDetail(u, p);
        } catch (e) {}

        const authPayload = encResult.payload;
        if (!authPayload) {
          if (encResult.error === 'insecure_http') {
            const safeHost = (window.location && window.location.host) ? window.location.host : '10.0.0.1';
            errMsg.innerText = 'Secure HTTPS is required to sign in. Open https://' + safeHost + ' and retry.';
          } else if (encResult.error === 'no_subtle_crypto') {
            errMsg.innerText = 'Browser does not support Web Crypto login encryption. Use an updated browser over HTTPS.';
          } else if (encResult.error === 'crypto_error') {
            errMsg.innerText = 'Encrypted login failed to process router key. Reload (Ctrl+Shift+R) and retry.';
          } else {
            const st = encResult.status ? ' (HTTP ' + encResult.status + ')' : '';
            errMsg.innerText = 'Encrypted login challenge unavailable' + st + '. Reload and retry.';
          }
          errMsg.style.display = 'block';
          return;
        }

        const res = await fetch('/cgi-bin/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(authPayload)
        });
        const data = await res.json();
        if (data.status === 'ok') {
          localStorage.setItem('maxnet_token', data.token);
          document.cookie = 'maxnet_token=' + encodeURIComponent(data.token) + '; path=/; SameSite=Strict; max-age=604800';
          showDashboard();
        } else {
          if (data.code === 'password_unset') {
            window._rootHasPassword = false;
            checkRootPasswordState();
          }
          errMsg.innerText = data.message || 'Invalid username or password';
          errMsg.style.display = 'block';
        }
      } catch (e) {
        errMsg.innerText = 'Authentication error. Check gateway connection.';
        errMsg.style.display = 'block';
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.classList.remove('is-loading');
          btn.innerHTML = origBtnHtml || 'Sign In';
        }
      }
    }

export function setLogoutModalCopy(mode) {
      const t = document.getElementById('logoutModalTitle');
      const d = document.getElementById('logoutModalDesc');
      const c = document.getElementById('logoutModalCancelBtn');
      const ok = document.getElementById('logoutModalConfirmBtn');
      if (mode === 'exit') {
        if (t) t.textContent = 'Leave MAXNET?';
        if (d) d.textContent = 'Choose Discard to stay logged in, or Logout to end your session safely.';
        if (c) c.textContent = 'Discard';
        if (ok) ok.textContent = 'Logout';
      } else {
        if (t) t.textContent = 'Sign Out of Gateway?';
        if (d) d.textContent = 'Your active administrative session will be terminated and you will need to re-authenticate to access Gateway controls.';
        if (c) c.textContent = 'Keep Logged In';
        if (ok) ok.textContent = 'Log Out';
      }
    }

export function showLogoutConfirm() {
      setLogoutModalCopy('logout');
      openModalOverlay(document.getElementById('logoutConfirmModal'));
    }

export function showExitConfirmModal() {
      setLogoutModalCopy('exit');
      openModalOverlay(document.getElementById('logoutConfirmModal'));
    }

export function hideLogoutConfirm() {
      closeModalOverlay(document.getElementById('logoutConfirmModal'));
      if (localStorage.getItem('maxnet_token') && !window._allowExit) {
        rearmBackGuard();
      }
    }

export function _safePopHistory(expectedPages, fallbackHash, fallbackState) {
      const curPage = (history.state && history.state.page) || '';
      const allowed = Array.isArray(expectedPages) ? expectedPages : [expectedPages];
      if (curPage && allowed.includes(curPage) && window.history.length > 1) {
        try {
          history.back();
          return true;
        } catch (e) {}
      }
      if (fallbackHash !== undefined) {
        try {
          history.replaceState(fallbackState || { tab: 'settings', page: 'settings-home' }, '', fallbackHash);
        } catch (e) {}
      }
      return false;
    }

export function installBackGuard() {
      if (!localStorage.getItem('maxnet_token')) return;
      const baseUrl = window.location.pathname + window.location.search;
      const curHash = window.location.hash || '';
      try {
        if (!curHash || curHash === '#overview') {
          if (!history.state || (!history.state.__mnBase && !history.state.__mnGuard)) {
            history.replaceState({ __mnBase: true, tab: 'overview' }, '', baseUrl);
            history.pushState({ __mnGuard: true, tab: 'overview' }, '', baseUrl);
          } else if (history.state.__mnBase) {
            history.pushState({ __mnGuard: true, tab: 'overview' }, '', baseUrl);
          }
          return;
        }
        // Deep-link / hard-refresh guard: seed overview -> #settings -> #setting=... -> sub-page so Back never exits the WebUI!
        if (history.state && (history.state.page || history.state.__mnGuard || history.state.__mnBase || history.state.__mnSeeded)) {
          return;
        }
        if (curHash === '#settings') {
          history.replaceState({ __mnBase: true, tab: 'overview' }, '', baseUrl);
          history.pushState({ __mnGuard: true, tab: 'overview' }, '', baseUrl);
          history.pushState({ tab: 'settings', page: 'settings-home', __mnSeeded: true }, '', '#settings');
        } else if (curHash.startsWith('#setting=')) {
          const raw = decodeURIComponent(curHash.replace('#setting=', ''));
          const sId = raw.split('&')[0] === 'acc-access-points' ? 'acc-mesh-network' : raw.split('&')[0];
          const baseSetHash = '#setting=' + encodeURIComponent(sId);
          const hasSub = raw.includes('&');
          history.replaceState({ __mnBase: true, tab: 'overview' }, '', baseUrl);
          history.pushState({ __mnGuard: true, tab: 'overview' }, '', baseUrl);
          history.pushState({ tab: 'settings', page: 'settings-home', __mnSeeded: true }, '', '#settings');
          if (hasSub) {
            history.pushState({ tab: 'settings', page: 'setting-detail', settingId: sId, __mnSeeded: true }, '', baseSetHash);
            let leafPage = 'setting-detail';
            if (sId === 'acc-packages' && raw.includes('&view=detail&pkg=')) {
              const fromPart = decodeURIComponent((raw.split('&from=')[1] || 'installed').split('&')[0]);
              const parentView = (fromPart === 'install') ? 'install' : 'installed';
              history.pushState({ tab: 'settings', page: 'acc-packages', pkgView: parentView, __mnSeeded: true }, '', `${baseSetHash}&view=${parentView}`);
              history.pushState({ tab: 'settings', page: 'acc-packages', pkgView: 'detail', fromView: parentView, __mnSeeded: true }, '', curHash);
              return;
            }
            if (sId === 'acc-packages' && (/[&?]view=installed(&|$)/.test(raw) || /[&?]view=install(&|$)/.test(raw))) {
              const pv = /[&?]view=installed(&|$)/.test(raw) ? 'installed' : 'install';
              history.pushState({ tab: 'settings', page: 'acc-packages', pkgView: pv, __mnSeeded: true }, '', curHash);
              return;
            }
            if (sId === 'acc-adb-device' && raw.includes('&sub=')) leafPage = 'adb-sub-view';
            else if (sId === 'acc-adb-device' && raw.includes('&dev=')) leafPage = 'adb-device-detail';
            else if (sId === 'acc-lan-clients' && raw.includes('&sub=')) leafPage = 'dhcp-client-sub';
            else if (sId === 'acc-lan-clients' && raw.includes('&client=')) leafPage = 'dhcp-client-detail';
            else if (sId === 'acc-daypart' && raw.includes('&tpl=')) leafPage = 'daypart-editor';
            else if (sId === 'acc-daypart' && raw.includes('&dev=')) leafPage = 'daypart-device';
            else if (sId === 'acc-live-traffic' && raw.includes('&flow=')) leafPage = 'traffic-flow';
            else if (sId === 'acc-live-traffic' && raw.includes('&search=')) leafPage = 'traffic-search';
            else if (raw.includes('&usbdev=')) leafPage = 'usb-wan-detail';
            else if (raw.includes('&ap=')) leafPage = 'ap-detail';
            else if (raw.includes('&svc=')) leafPage = 'svc-detail';
            history.pushState({ tab: 'settings', page: leafPage, settingId: sId, __mnSeeded: true }, '', curHash);
          } else {
            history.pushState({ tab: 'settings', page: 'setting-detail', settingId: sId, __mnSeeded: true }, '', baseSetHash);
          }
        }
      } catch (e) {}
    }

export function rearmBackGuard() {
      if (!localStorage.getItem('maxnet_token') || window._allowExit) return;
      const baseUrl = window.location.pathname + window.location.search;
      try {
        if (!history.state || history.state.__mnBase) {
          history.pushState({ __mnGuard: true, tab: 'overview' }, '', baseUrl);
        }
      } catch (e) {}
    }

export async function logoutSession() {
      window._allowExit = true;
      closeModalOverlay(document.getElementById('logoutConfirmModal'));
      if (typeof stopDiagExecution === 'function') stopDiagExecution();
      if (typeof stopRepeaterStatusPolling === 'function') stopRepeaterStatusPolling();
      if (typeof stopSettingsObsPoll === 'function') stopSettingsObsPoll();
      if (typeof stopObservatoryPoll === 'function') stopObservatoryPoll();
      if (typeof window._maxnetWs !== 'undefined' && window._maxnetWs) {
        try { window._maxnetWs.close(1000, 'logout'); } catch (e) {}
        window._maxnetWs = null;
      }
      const token = localStorage.getItem('maxnet_token');
      if (token) {
        fetch('/cgi-bin/auth?action=logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Authorization': 'Bearer ' + token, 'X-Session-Token': token }
        }).catch(() => {});
      }
      localStorage.removeItem('maxnet_token');
      document.cookie = 'maxnet_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Strict';
      clearClientSessionCaches();
      try { history.replaceState({ tab: 'login' }, '', window.location.pathname + window.location.search); } catch (e) {}
      showLogin();
    }

export function initCoreAuth() {
  S.timer = null;
  S.blockedIps = new Set();
  S.currentThemeMode = localStorage.getItem('maxnet_theme_mode') || 'night';
  if (!localStorage.getItem('maxnet_theme_mode') && localStorage.getItem('maxnet_theme')) {
        S.currentThemeMode = (localStorage.getItem('maxnet_theme') === 'light') ? 'day' : 'night';
      }
  S.currentTheme = (S.currentThemeMode === 'day') ? 'light' : 'dark';
  S.clientSortMode = 'ip';
  S.cachedClients = [];
  S.cachedTotWanBytes = 0;
  S.systemSettingsState = { epoch: null, timezone: '', zonename: '', ntp_enabled: true, ntp_servers: [], auto_reboot_enabled: false, auto_reboot_time: '' };
  S.DEFAULT_SYSTEM_NTP_SERVERS = ['0.pool.ntp.org', '1.pool.ntp.org', 'time.cloudflare.com', 'time.google.com'];
  S.SYSTEM_TIMEZONE_OPTIONS = [
        ['Etc/UTC', 'UTC0'], ['America/Los_Angeles', 'PST8PDT,M3.2.0,M11.1.0'], ['America/Denver', 'MST7MDT,M3.2.0,M11.1.0'],
        ['America/Chicago', 'CST6CDT,M3.2.0,M11.1.0'], ['America/New_York', 'EST5EDT,M3.2.0,M11.1.0'], ['Europe/London', 'GMT0BST,M3.5.0/1,M10.5.0'],
        ['Europe/Berlin', 'CET-1CEST,M3.5.0,M10.5.0/3'], ['Asia/Dubai', 'GST-4'], ['Asia/Kolkata', 'IST-5:30'], ['Asia/Singapore', 'SGT-8'],
        ['Asia/Tokyo', 'JST-9'], ['Australia/Sydney', 'AEST-10AEDT,M10.1.0,M4.1.0/3']
      ];
  S.ACCENT_PALETTE = ['orange', 'emerald', 'sky', 'violet', 'rose', 'slate'];
  applyStoredAccentColor();
  if (window.matchMedia) {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
          if (S.currentThemeMode === 'auto') applyThemeMode();
        });
      }
  applyThemeMode();
  S._apiGetInflight = new Map();
  S._apiGetCache = new Map();
  S._apiAuthGen = 0;
  S._apiDedupMatch = /^\/cgi-bin\/(update$|system_settings(?:\?action=get)?$|webhooks\?action=(?:get|get_retention|get_local_config|get_notifications)$|cloudflare\?action=status$|v2ray\?action=status$)/;
  S._apiLongTimeoutMatch = /(upload|install|update|scan|restore|flash|diagnostics|speedtest|benchmark|opkg|backup|format|bench\/node_run|test_phase)/i;
  window.safeHttpUrl = safeHttpUrl;
  window.fmtUrlHost = fmtUrlHost;
  if (S.currentTheme === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
      }
  window.dismissPageLoader = dismissPageLoader;
  setTimeout(dismissPageLoader, 1400);
  window.addEventListener('load', async () => {
        try {
          const checkRes = await apiFetch('/cgi-bin/clients?action=check');
          const checkData = await checkRes.json();
          if (checkData && checkData.ip) window._viewerClientIp = String(checkData.ip).trim();
          if (checkData.blocked) {
            window.location.href = '/blocked.html';
            return;
          }
        } catch (e) {}
  
        const token = localStorage.getItem('maxnet_token');
        if (token) {
          try {
            const res = await apiFetch('/cgi-bin/auth?action=verify');
            const data = await res.json();
            if (data.status === 'ok') {
              showDashboard();
              return;
            }
          } catch (e) {}
        }
        showLogin();
      });
  S._healthSnapshotLoaded = false;
}
