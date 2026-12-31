// MAXNET Router OS — VPN (Cloudflare, V2Ray, Tailscale)
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { generateQrSvg } from '../core/qr.js';
import { apiFetch, safeHttpUrl } from './01-core-auth.js';
import { openSettingPage } from './02-settings-shell.js';
import { fetchData, switchTab, toggleAccordion } from './04-navigation-search.js';
import { fetchDeviceTelemetry } from './08-adb-devices.js';
import { closeSettingModal, openSettingModal } from './09-settings-modals.js';
import { loadDufsConfig } from './13-storage-dufs-smb.js';
import { fetchDiscoveredIntegrations } from './15-logs-services-packages.js';
import { applyTailscaleControlsAvailability, calcIpv4NetworkCidr, renderTailscaleAccount, renderTailscaleDevices, renderTsRoutesTable, setTailscaleLoginState, updateTailscaleWebLoginUrl } from './16-terminal-cli.js';
import { customConfirm, showToast } from './18-firmware-backup.js';
import { copyTextToClipboard, escapeHtml } from './21-wifi-radar-webui.js';

export function updateVpnHubRowUI(cardId, descId, btnId, arrowId, installed, runningText, idleText) {
      const card = document.getElementById(cardId);
      const desc = document.getElementById(descId);
      const btn = document.getElementById(btnId);
      const arrow = document.getElementById(arrowId);
      if (card) card.classList.toggle('vpn-card-disabled', !installed);
      if (desc) desc.textContent = installed ? (runningText || idleText) : 'Not installed';
      if (btn) btn.style.display = installed ? 'none' : 'inline-flex';
      if (arrow) arrow.style.display = installed ? 'block' : 'none';
    }

export async function refreshVpnHubStates(force = false) {
      if (!force && window._vpnHubInflight) return window._vpnHubInflight;
      if (!force && window._vpnHubLastTs && (Date.now() - window._vpnHubLastTs) < 15000) return;
      window._vpnHubInflight = (async () => {
        try {
          window._vpnHubLastTs = Date.now();
          const [cfPkg, v2Pkg] = await Promise.all([
            apiFetch('/cgi-bin/packages?action=inspect&pkg=cloudflared').then(r => r.ok ? r.json() : null).catch(() => null),
            apiFetch('/cgi-bin/packages?action=inspect&pkg=v2ray-core').then(r => r.ok ? r.json() : null).catch(() => null)
          ]);
          const [cfRes, v2Res] = await Promise.all([
            (cfPkg && cfPkg.installed) ? apiFetch('/cgi-bin/cloudflare?action=status').then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
            (v2Pkg && v2Pkg.installed) ? apiFetch('/cgi-bin/v2ray?action=status').then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null)
          ]);
          if (cfRes && cfRes.status === 'ok') {
            S._cfState = cfRes;
            const cfRunTxt = cfRes.running ? (cfRes.mode === 'quick' ? 'Quick Tunnel Active' : 'Connected') : 'Installed • Off';
            updateVpnHubRowUI('card-cloudflare', 'cfHubDesc', 'cfHubInstallBtn', 'cfHubArrow', !!cfRes.installed, cfRunTxt, 'Installed • Off');
          } else {
            const cfInst = !!(cfPkg && cfPkg.installed);
            S._cfState = Object.assign({}, S._cfState, { installed: cfInst, running: false });
            updateVpnHubRowUI('card-cloudflare', 'cfHubDesc', 'cfHubInstallBtn', 'cfHubArrow', cfInst, 'Installed • Off', 'Installed • Off');
          }
          if (v2Res && v2Res.status === 'ok') {
            S._v2rayState = v2Res;
            const v2ModeLbl = v2Res.mode === 'client' ? 'Client Active' : (v2Res.mode === 'server' ? 'Server Active' : 'Installed • Off');
            const v2Txt = v2Res.running ? v2ModeLbl : 'Installed • Off';
            updateVpnHubRowUI('card-v2ray', 'v2rayHubDesc', 'v2rayHubInstallBtn', 'v2rayHubArrow', !!v2Res.installed, v2Txt, 'Installed • Off');
          } else {
            const v2Inst = !!(v2Pkg && v2Pkg.installed);
            S._v2rayState = Object.assign({}, S._v2rayState, { installed: v2Inst, running: false });
            updateVpnHubRowUI('card-v2ray', 'v2rayHubDesc', 'v2rayHubInstallBtn', 'v2rayHubArrow', v2Inst, 'Installed • Off', 'Installed • Off');
          }
        } catch (e) {} finally {
          window._vpnHubInflight = null;
        }
      })();
      return window._vpnHubInflight;
    }

export function handleVpnHubCardClick(pageId, pkgName) {
      if (pkgName === 'cloudflared' && !S._cfState.installed) {
        showToast('Tap download icon to install Cloudflare first', 'info');
        return;
      }
      if (pkgName === 'v2ray-core' && !S._v2rayState.installed) {
        showToast('Tap download icon to install V2Ray first', 'info');
        return;
      }
      openSettingPage(pageId);
    }

export async function installVpnSuitePkg(pkgName, btnEl) {
      if (!pkgName || S._pkgMutationInflight) return;
      S._pkgMutationInflight = true;
      const origHtml = btnEl ? btnEl.innerHTML : '';
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.classList.add('is-installing');
        btnEl.innerHTML = '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>';
      }
      const descEl = document.getElementById(pkgName === 'cloudflared' ? 'cfHubDesc' : 'v2rayHubDesc');
      if (descEl) descEl.textContent = 'Installing package...';
      try {
        const res = await apiFetch('/cgi-bin/packages?action=install', {
          method: 'POST',
          timeoutMs: 240000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'install', pkg: pkgName })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const ok = data && data.status === 'ok';
        const rawOut = (!ok && data && data.output) ? String(data.output).trim().split(/\r?\n/).filter(Boolean).pop() : '';
        const errBase = (data && data.message) || (ok ? `${pkgName} installed` : 'Install failed');
        showToast(rawOut && !errBase.includes(rawOut) ? `${errBase} (${rawOut.slice(0, 100)})` : errBase, ok ? 'success' : 'error');
        if (typeof fetchDiscoveredIntegrations === 'function') await fetchDiscoveredIntegrations(true);
        await refreshVpnHubStates(true);
      } catch (e) {
        showToast('Install error: ' + e.message, 'error');
      } finally {
        S._pkgMutationInflight = false;
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.classList.remove('is-installing');
          if (origHtml) btnEl.innerHTML = origHtml;
        }
      }
    }

export function stopCfLivePoll() {
      if (S._cfPollTimer) { clearInterval(S._cfPollTimer); S._cfPollTimer = null; }
    }

export function startCfLivePoll() {
      stopCfLivePoll();
      S._cfPollTimer = setInterval(() => {
        if (window._currentSettingPage !== 'acc-cloudflare' || document.hidden) {
          if (window._currentSettingPage !== 'acc-cloudflare') stopCfLivePoll();
          return;
        }
        if (!S._cfPollInflight) fetchCloudflareConfig();
      }, 2500);
    }

export function renderCloudflareUI() {
      const d = S._cfState || {};
      const badge = document.getElementById('cfStatusBadge');
      const sub = document.getElementById('cfServiceSub');
      const sw = document.getElementById('cfEnableSwitch');
      const ver = document.getElementById('cfVersionSub');
      const isQuick = d.mode === 'quick';
      const isConn = !!(d.running && d.tunnel_connected);
      const hasErr = !!(d.last_error && !isConn);

      if (badge) {
        if (!d.installed) badge.textContent = 'NOT INSTALLED';
        else if (isConn) badge.textContent = 'CONNECTED';
        else if (d.running) badge.textContent = 'CONNECTING';
        else if (hasErr) badge.textContent = 'ERROR';
        else badge.textContent = 'OFFLINE';
        badge.className = isConn ? 'card-badge emerald' : (d.running ? 'card-badge amber' : (hasErr ? 'card-badge red' : 'card-badge'));
      }
      if (sw) {
        sw.checked = !!(d.enabled || d.running);
        sw.disabled = !d.installed;
      }
      const cfAb = document.getElementById('cfAutoBootToggle');
      if (cfAb) {
        cfAb.checked = !!d.auto_boot;
        cfAb.disabled = !d.installed;
      }
      const toggleLine = document.getElementById('cfToggleStateLine');
      if (toggleLine) {
        if (isConn) {
          toggleLine.style.display = 'inline-flex';
          toggleLine.className = 'cf-toggle-running-line is-running';
          toggleLine.innerHTML = '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg><span>Running</span>';
        } else if (d.running) {
          toggleLine.style.display = 'inline-flex';
          toggleLine.className = 'cf-toggle-running-line is-starting';
          toggleLine.innerHTML = '<span class="cf-dot-starting"></span><span>Starting</span>';
        } else {
          toggleLine.style.display = 'none';
          toggleLine.innerHTML = '';
        }
      }
      if (sub) {
        if (!d.installed) sub.textContent = 'Package not installed';
        else if (isQuick) {
          sub.textContent = isConn ? 'Quick Tunnel Live' : (d.running ? 'Creating trycloudflare.com URL...' : (hasErr ? d.last_error : 'Quick Tunnel Stopped'));
        } else if (isConn) {
          const cnt = Number(d.edge_count || 0);
          const pStr = d.active_protocol ? ` • ${String(d.active_protocol).toUpperCase()}` : '';
          sub.textContent = `Connected (${cnt > 0 ? cnt + ' edges' : 'active'}${pStr})`;
        } else if (d.running) {
          sub.textContent = 'Connecting to Cloudflare edge...';
        } else if (hasErr) {
          sub.textContent = d.last_error;
        } else {
          sub.textContent = 'Service stopped';
        }
      }
      if (ver) {
        ver.textContent = d.version ? `cloudflared v${d.version}${d.pid ? ` • PID ${d.pid}` : ''}` : 'cloudflared daemon';
      }
      const cfTokBtn = document.getElementById('cfModeTokenBtn');
      const cfQkBtn = document.getElementById('cfModeQuickBtn');
      if (cfTokBtn) { cfTokBtn.classList.toggle('is-active', !isQuick); cfTokBtn.disabled = !d.installed; }
      if (cfQkBtn) { cfQkBtn.classList.toggle('is-active', isQuick); cfQkBtn.disabled = !d.installed; }
      const tokSec = document.getElementById('cfTokenSection');
      const qkSec = document.getElementById('cfQuickSection');
      if (tokSec) tokSec.style.display = (!d.installed || isQuick) ? 'none' : '';
      if (qkSec) qkSec.style.display = (!d.installed || !isQuick) ? 'none' : '';

      const tokVal = document.getElementById('cfTokenVal');
      if (tokVal) {
        tokVal.textContent = d.has_token
          ? (d.token_valid ? `Valid token (${d.token_hint || 'saved'})` : `Token saved (${d.token_hint || 'check format'})`)
          : 'Not configured';
      }
      const helpBtn = document.getElementById('cfTokenHelpBtn');
      if (helpBtn) {
        if (d.has_token && d.token_valid) {
          helpBtn.style.color = '#10b981';
          helpBtn.style.borderColor = 'rgba(16,185,129,0.45)';
          helpBtn.style.background = 'rgba(16,185,129,0.12)';
          helpBtn.title = 'Valid Cloudflare Token • Tap for dashboard link';
          helpBtn.innerHTML = '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>';
        } else {
          helpBtn.style.color = '';
          helpBtn.style.borderColor = '';
          helpBtn.style.background = '';
          helpBtn.title = 'Where to get Cloudflare Token';
          helpBtn.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
        }
      }

      const infoSec = document.getElementById('cfConnInfoSection');
      const stVal = document.getElementById('cfConnStateVal');
      const edRow = document.getElementById('cfConnEdgeRow');
      const edVal = document.getElementById('cfConnEdgeVal');
      const tunRow = document.getElementById('cfConnTunnelRow');
      const tunVal = document.getElementById('cfConnTunnelVal');
      const dashBtn = document.getElementById('cfDashOpenBtn');
      if (infoSec) {
        const showInfo = !!(d.installed && (isQuick ? (d.running || d.quick_url || d.last_error) : (d.has_token || d.running || d.last_error)));
        infoSec.style.display = showInfo ? '' : 'none';
        if (stVal) {
          if (isConn) {
            const pTxt = d.active_protocol ? String(d.active_protocol).toUpperCase() : 'AUTO';
            stVal.textContent = isQuick
              ? `Quick Tunnel Live (${pTxt}) • Ready`
              : `Connected • ${d.edge_count || 1} edge connections (${pTxt})`;
            stVal.style.color = '#10b981';
          } else if (d.running) {
            stVal.textContent = isQuick ? 'Registering public trycloudflare.com URL...' : 'Establishing tunnel to Cloudflare edge...';
            stVal.style.color = '#f59e0b';
          } else if (d.last_error) {
            stVal.textContent = d.last_error;
            stVal.style.color = '#ef4444';
          } else {
            stVal.textContent = 'Tunnel stopped (enable Service toggle above)';
            stVal.style.color = '';
          }
        }
        if (edRow && edVal) {
          const hasEdge = !!(d.running && (d.edge_locations || d.active_ip));
          edRow.style.display = hasEdge ? '' : 'none';
          if (hasEdge) {
            edVal.textContent = [d.edge_locations ? `PoP: ${d.edge_locations}` : '', d.active_ip || ''].filter(Boolean).join(' • ');
          }
        }
        if (tunRow && tunVal) {
          const showTun = !isQuick && !!d.tunnel_id;
          tunRow.style.display = showTun ? '' : 'none';
          if (showTun) tunVal.textContent = d.tunnel_id;
          if (dashBtn) {
            if (showTun && d.account_id) {
              dashBtn.href = `https://dash.cloudflare.com/${encodeURIComponent(d.account_id)}/tunnels/${encodeURIComponent(d.tunnel_id)}/overview`;
              dashBtn.style.display = 'inline-flex';
            } else {
              dashBtn.style.display = 'none';
            }
          }
        }
      }

      const pVal = document.getElementById('cfProtoVal');
      if (pVal) pVal.textContent = d.protocol === 'quic' ? 'QUIC' : (d.protocol === 'http2' ? 'HTTP/2' : 'Auto');
      const eVal = document.getElementById('cfEdgeIpVal');
      if (eVal) eVal.textContent = d.edge_ip_version === '4' ? 'IPv4 Only' : (d.edge_ip_version === '6' ? 'IPv6 Only' : 'Auto');

      const qtVal = document.getElementById('cfQuickTargetVal');
      if (qtVal) qtVal.textContent = d.quick_target || 'https://127.0.0.1:443';
      const quVal = document.getElementById('cfQuickUrlVal');
      if (quVal) {
        if (d.quick_url && isConn) quVal.textContent = d.quick_url;
        else if (d.quick_url && d.quick_running) quVal.textContent = `${d.quick_url} (connecting to edge...)`;
        else quVal.textContent = d.quick_running ? 'Creating trycloudflare.com URL...' : 'Enable service to get URL';
      }
      const spinEl = document.getElementById('cfQuickUrlSpinner');
      if (spinEl) spinEl.style.display = (d.quick_running && !isConn) ? 'inline-flex' : 'none';
      const copyBtn = document.getElementById('cfCopyQuickBtn');
      if (copyBtn) copyBtn.style.display = d.quick_url ? 'inline-flex' : 'none';
      const qrBtn = document.getElementById('cfQuickQrBtn');
      if (qrBtn) qrBtn.style.display = (d.quick_url && isConn) ? 'inline-flex' : 'none';
      const openBtn = document.getElementById('cfQuickOpenBtn');
      if (openBtn) openBtn.style.display = (d.quick_url && isConn) ? 'inline-flex' : 'none';
    }

export function onCfDashUrlInput(rawUrl) {
      const box = document.getElementById('cfDashResolvedBox');
      if (!box) return;
      const val = String(rawUrl || '').trim();
      try { if (val) localStorage.setItem('maxnet_cf_dash_url', val); } catch (e) {}
      const accMatch = val.match(/(?:dash\.cloudflare\.com|one\.dash\.cloudflare\.com)\/([a-f0-9]{32})/i);
      const tunMatch = val.match(/(?:tunnels|cfd_tunnel)\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i);
      const acc = (accMatch && accMatch[1]) || S._cfState.account_id || '';
      const tun = (tunMatch && tunMatch[1]) || S._cfState.tunnel_id || '';

      if (acc && tun) {
        const dashOverview = `https://dash.cloudflare.com/${acc}/tunnels/${tun}/overview`;
        const dashList = `https://dash.cloudflare.com/${acc}/tunnels`;
        box.innerHTML = `
          <div style="font-size:11px; color:#10b981; font-weight:700; margin-bottom:6px;">Exact Tunnel Token &amp; Public Route Pages Found:</div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            <a href="${escapeHtml(dashOverview)}" target="_blank" rel="noopener noreferrer" class="mn-btn mn-btn-primary" style="text-decoration:none; display:inline-flex; align-items:center; justify-content:center; height:36px; border-radius:9px; font-size:12px; font-weight:700;">Open Tunnel Overview &amp; Token ↗</a>
            <a href="${escapeHtml(dashList)}" target="_blank" rel="noopener noreferrer" class="mn-btn mn-btn-secondary" style="text-decoration:none; display:inline-flex; align-items:center; justify-content:center; height:34px; border-radius:9px; font-size:11.5px; font-weight:600;">Open All Account Tunnels ↗</a>
          </div>
        `;
      } else if (acc) {
        const tunnelsList = `https://dash.cloudflare.com/${acc}/tunnels`;
        box.innerHTML = `
          <div style="font-size:11px; color:#10b981; font-weight:700; margin-bottom:6px;">Account Detected (${escapeHtml(acc.slice(0, 8))}...) — Open Tunnels Page:</div>
          <a href="${escapeHtml(tunnelsList)}" target="_blank" rel="noopener noreferrer" class="mn-btn mn-btn-primary" style="text-decoration:none; width:100%; display:inline-flex; align-items:center; justify-content:center; height:36px; border-radius:9px; font-size:12px; font-weight:700;">Open Account Tunnels / Create Token ↗</a>
        `;
      } else {
        box.innerHTML = `
          <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:6px;">Paste your logged-in <code>dash.cloudflare.com</code> URL above, or open Cloudflare Dashboard:</div>
          <a href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer" class="mn-btn mn-btn-primary" style="text-decoration:none; width:100%; display:inline-flex; align-items:center; justify-content:center; height:36px; border-radius:9px; font-size:12px; font-weight:700;">Open dash.cloudflare.com ↗</a>
        `;
      }
    }

export async function fetchCloudflareConfig() {
      if (S._cfPollInflight) return;
      S._cfPollInflight = true;
      try {
        const res = await apiFetch('/cgi-bin/cloudflare?action=status');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._cfState = data;
          renderCloudflareUI();
        }
      } catch (e) {} finally {
        S._cfPollInflight = false;
      }
    }

export async function saveCloudflareConfig(payload) {
      try {
        const res = await apiFetch('/cgi-bin/cloudflare?action=save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload || {})
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._cfState = data;
          renderCloudflareUI();
          refreshVpnHubStates();
          showToast('Cloudflare settings updated', 'success');
          return true;
        }
        const swRevert = document.getElementById('cfEnableSwitch');
        if (swRevert) swRevert.checked = !!(S._cfState.enabled || S._cfState.running);
        showToast((data && data.message) || 'Failed to update Cloudflare', 'error');
        renderCloudflareUI();
        return false;
      } catch (e) {
        const swRevert = document.getElementById('cfEnableSwitch');
        if (swRevert) swRevert.checked = !!(S._cfState.enabled || S._cfState.running);
        showToast('Cloudflare API error', 'error');
        return false;
      }
    }

export async function toggleCloudflareEnabled() {
      const sw = document.getElementById('cfEnableSwitch');
      if (!S._cfState || !S._cfState.installed) {
        if (sw) sw.checked = false;
        renderCloudflareUI();
        return;
      }
      await saveCloudflareConfig({ enabled: !!(sw && sw.checked) });
    }

export async function selectCloudflareMode(mode) {
      if (!S._cfState || !S._cfState.installed) { renderCloudflareUI(); return; }
      const nextMode = mode === 'quick' ? 'quick' : 'token';
      const curMode = S._cfState.mode === 'quick' ? 'quick' : 'token';
      if (nextMode === curMode) return;
      const modeLbl = nextMode === 'quick' ? 'Quick Tunnel' : 'Zero Trust Token';
      const ok = await customConfirm(
        `Only one Cloudflare mode can run at a time. Switch to ${modeLbl}? Any active tunnel in the current mode will be stopped.`,
        'Switch Tunnel Mode',
        'Continue',
        false,
        { cancelText: 'Discard', tone: 'warning' }
      );
      if (!ok) {
        renderCloudflareUI();
        return;
      }
      if (nextMode === 'token' && !S._cfState.has_token) {
        S._cfState.mode = 'token';
        renderCloudflareUI();
        await saveCloudflareConfig({ mode: 'token', enabled: false });
        showToast('Add your Zero Trust token, then enable Service toggle', 'info');
        return;
      }
      S._cfState.mode = nextMode;
      renderCloudflareUI();
      if (S._cfState.running || S._cfState.enabled) {
        await saveCloudflareConfig({ mode: nextMode, enabled: true });
      } else {
        await saveCloudflareConfig({ mode: nextMode });
      }
    }

export async function controlCloudflare(op) {
      if (!S._cfState || !S._cfState.installed) { renderCloudflareUI(); return; }
      try {
        const res = await apiFetch('/cgi-bin/cloudflare?action=control', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ op: op || 'restart' })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._cfState = data;
          renderCloudflareUI();
          refreshVpnHubStates();
          showToast(`Cloudflare ${op || 'restarted'}`, 'success');
        } else {
          showToast((data && data.message) || 'Control failed', 'error');
        }
      } catch (e) {
        showToast('Control error', 'error');
      }
    }

export function copyCloudflareQuickUrl() {
      if (S._cfState.quick_url) copyTextToClipboard(S._cfState.quick_url, 'Quick Tunnel URL copied');
    }

export function openCloudflareQuickUrl() {
      const u = String(S._cfState.quick_url || '').trim();
      if (/^https?:\/\//i.test(u)) window.open(u, '_blank', 'noopener,noreferrer');
    }

export function buildV2rayShareUri() {
      const s = (S._v2rayState && S._v2rayState.server) || {};
      const host = (s.host || S._v2rayState.detected_host || window.location.hostname || '10.0.0.1').trim();
      const port = Number(s.port || 8443);
      const uuid = (s.uuid || '').trim();
      const net = s.network || 'ws';
      const path = s.path || '/maxnet-ws';
      const rem = (s.remarks || 'MAXNET-Router').trim();
      if (!uuid) return '';
      if ((s.protocol || 'vless') === 'vmess') {
        const vm = { v: '2', ps: rem, add: host, port: String(port), id: uuid, aid: '0', scy: 'auto', net, type: 'none', host: '', path: net === 'ws' ? path : '', tls: '' };
        try { return 'vmess://' + btoa(unescape(encodeURIComponent(JSON.stringify(vm)))); } catch (e) { return ''; }
      }
      const q = new URLSearchParams({ encryption: 'none', security: 'none', type: net });
      if (net === 'ws') q.set('path', path);
      return `vless://${encodeURIComponent(uuid)}@${host}:${port}?${q.toString()}#${encodeURIComponent(rem)}`;
    }

export function renderV2rayServerQr() {
      const svgBox = document.getElementById('v2raySrvQrSvg');
      const uriEl = document.getElementById('v2raySrvUriPreview');
      const uri = buildV2rayShareUri();
      if (svgBox) svgBox.innerHTML = uri ? generateQrSvg(uri, 176) : '';
      if (uriEl) uriEl.textContent = uri || 'Configure server UUID to generate URI';
    }

export function countryCodeToFlag(cc) {
      const code = String(cc || '').trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(code)) return '';
      return String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1));
    }

export function guessNodeFlag(remarks) {
      const r = String(remarks || '');
      const m = r.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
      return m ? m[0] : '';
    }

export function fmtV2rayAge(ts) {
      const n = Number(ts || 0);
      if (!n) return '';
      const diff = Math.max(0, Math.floor(Date.now() / 1000) - n);
      if (diff < 60) return 'just now';
      if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
      return `${Math.floor(diff / 86400)}d ago`;
    }

export function setV2raySelectedMode(m) {
      S._v2raySelectedMode = m === 'server' ? 'server' : 'client';
      try { localStorage.setItem('maxnet_v2ray_last_mode', S._v2raySelectedMode); } catch (e) {}
    }

export function renderV2rayUI() {
      const d = S._v2rayState || {};
      const realMode = d.mode || 'off';
      if (realMode === 'client' || realMode === 'server') {
        setV2raySelectedMode(realMode);
      }
      const uiMode = (realMode === 'client' || realMode === 'server') ? realMode : S._v2raySelectedMode;
      const badge = document.getElementById('v2rayStatusBadge');
      const sub = document.getElementById('v2rayServiceSub');
      const runLine = document.getElementById('v2rayRunningStateLine');
      const enSw = document.getElementById('v2rayEnableSwitch');

      if (enSw) {
        enSw.checked = !!(d.installed && realMode !== 'off');
        enSw.disabled = !d.installed;
      }
      const v2Ab = document.getElementById('v2rayAutoBootToggle');
      if (v2Ab) {
        v2Ab.checked = !!d.auto_boot;
        v2Ab.disabled = !d.installed;
      }

      if (badge) {
        if (!d.installed) badge.textContent = 'NOT INSTALLED';
        else if (realMode === 'off') badge.textContent = 'OFF';
        else badge.textContent = d.running ? realMode.toUpperCase() : 'STOPPED';
        badge.className = (d.running && realMode !== 'off') ? 'card-badge emerald' : 'card-badge';
      }
      if (sub) {
        if (!d.installed) {
          sub.textContent = 'Package not installed';
        } else {
          const verStr = d.version ? `v${d.version} • ` : '';
          if (realMode === 'client') sub.textContent = `${verStr}Client ${d.running ? 'active' : 'stopped'}`;
          else if (realMode === 'server') sub.textContent = `${verStr}Server ${d.running ? 'active' : 'stopped'}`;
          else sub.textContent = `${verStr}Service disabled • ${uiMode === 'server' ? 'Server' : 'Client'} ready`;
        }
      }
      if (runLine) {
        if (d.installed && d.running && realMode !== 'off') {
          runLine.style.display = 'inline-flex';
          runLine.className = 'cf-toggle-running-line is-running';
          runLine.innerHTML = '<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg><span>Running</span>';
        } else {
          runLine.style.display = 'none';
          runLine.innerHTML = '';
        }
      }

      const v2CliBtn = document.getElementById('v2rayModeClientBtn');
      const v2SrvBtn = document.getElementById('v2rayModeServerBtn');
      if (v2CliBtn) { v2CliBtn.classList.toggle('is-active', uiMode === 'client'); v2CliBtn.disabled = !d.installed; }
      if (v2SrvBtn) { v2SrvBtn.classList.toggle('is-active', uiMode === 'server'); v2SrvBtn.disabled = !d.installed; }

      const cSec = document.getElementById('v2rayClientSection');
      const sSec = document.getElementById('v2rayServerSection');
      if (cSec) cSec.style.display = (d.installed && uiMode === 'client') ? '' : 'none';
      if (sSec) sSec.style.display = (d.installed && uiMode === 'server') ? '' : 'none';

      const c = d.client || {};
      const cSum = document.getElementById('v2rayClientSummaryVal');
      if (cSum) {
        const flag = guessNodeFlag(c.remarks);
        cSum.textContent = c.address
          ? `${flag ? flag + ' ' : ''}${(c.protocol || 'vless').toUpperCase()} • ${c.address}:${c.port || 443}${c.remarks ? ` (${c.remarks})` : ''}`
          : 'Not configured — paste link or pick from subscription';
      }
      const subVal = document.getElementById('v2raySubVal');
      const subCard = document.getElementById('v2raySubOverviewCard');
      const subCntBadge = document.getElementById('v2raySubCountBadge');
      const subPageInp = document.getElementById('v2raySubPageUrlInput');
      const subCnt = Number(d.sub_count || c.sub_count || S._v2raySubNodes.length || 0);
      if (subCard) subCard.style.display = (c.sub_url || subCnt > 0) ? 'flex' : 'none';
      if (subCntBadge) subCntBadge.textContent = String(subCnt);
      if (subPageInp && document.activeElement !== subPageInp && c.sub_url) subPageInp.value = c.sub_url;
      if (subVal) {
        if (c.sub_url) {
          const shortHost = String(c.sub_url).replace(/^https?:\/\//, '').split('/')[0];
          const age = fmtV2rayAge(c.sub_updated_at);
          subVal.textContent = `${shortHost}${age ? ` • ${age}` : ''} • Tap to manage`;
        } else {
          subVal.textContent = `${subCnt} saved servers`;
        }
      }

      const foSw = document.getElementById('v2rayAutoFailoverSwitch');
      if (foSw) foSw.checked = !!c.auto_failover;
      const foSel = document.getElementById('v2rayFailoverIntervalSelect');
      if (foSel && c.failover_interval) foSel.value = String(c.failover_interval);
      const rotSw = document.getElementById('v2rayAutoRotateSwitch');
      if (rotSw) rotSw.checked = !!c.auto_rotate;
      const rotSel = document.getElementById('v2rayRotateIntervalSelect');
      if (rotSel && c.rotate_interval) rotSel.value = String(c.rotate_interval);
      const pingUrlEl = document.getElementById('v2rayPingUrlVal');
      if (pingUrlEl) pingUrlEl.textContent = c.ping_test_url || 'http://www.gstatic.com/generate_204';
      const foSub = document.getElementById('v2rayFailoverSub');
      if (foSub) {
        const fo = d.failover_status;
        if (fo && fo.message) foSub.textContent = `${fo.message}${fo.ts ? ` • ${fmtV2rayAge(fo.ts)}` : ''}`;
        else foSub.textContent = 'Switch only after verifying a working server';
      }
      const lanSw = document.getElementById('v2rayLanProxySwitch');
      if (lanSw) lanSw.checked = !!c.lan_proxy;
      const killSw = document.getElementById('v2rayKillSwitch');
      if (killSw) killSw.checked = c.kill_switch !== false;
      const dnsSw = document.getElementById('v2rayDnsProtectSwitch');
      if (dnsSw) dnsSw.checked = c.dns_protect !== false;
      const v6Sw = document.getElementById('v2rayBlockIpv6Switch');
      if (v6Sw) v6Sw.checked = c.block_ipv6_leak !== false;
      const quicSw = document.getElementById('v2rayBlockQuicSwitch');
      if (quicSw) quicSw.checked = c.block_quic_webrtc !== false;

      const s = d.server || {};
      const sSum = document.getElementById('v2raySrvSummaryVal');
      if (sSum) {
        sSum.textContent = `${(s.protocol || 'vless').toUpperCase()} • ${(s.network || 'ws').toUpperCase()} • Port ${s.port || 8443}${s.host ? ` • ${s.host}` : ''}`;
      }
      const sUuid = document.getElementById('v2raySrvUuidVal');
      if (sUuid) sUuid.textContent = s.uuid || '---';
      if (d.installed && uiMode === 'server') renderV2rayServerQr();
    }

export async function fetchV2rayConfig() {
      try {
        const res = await apiFetch('/cgi-bin/v2ray?action=status');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._v2rayState = data;
          if (Array.isArray(data.sub_nodes) && data.sub_nodes.length > 0) {
            S._v2raySubNodes = data.sub_nodes;
          }
          if (data.mode !== 'off') S._v2rayPendingClientSetup = false;
          renderV2rayUI();
          if (data.mode === 'client' && data.running) {
            checkV2rayLiveIp(false);
          }
        }
      } catch (e) {}
    }

export async function checkV2rayLiveIp(manual = false) {
      if (!S._v2rayState || !S._v2rayState.installed) return;
      if (S._v2rayIpCheckInflight) return;
      S._v2rayIpCheckInflight = true;
      const btn = document.getElementById('v2rayCheckIpBtn');
      const dIp = document.getElementById('v2rayDirectIpVal');
      const dLoc = document.getElementById('v2rayDirectLocVal');
      const vIp = document.getElementById('v2rayVpnIpVal');
      const vLoc = document.getElementById('v2rayVpnLocVal');
      const pill = document.getElementById('v2rayIpHealthPill');
      if (btn) btn.classList.add('is-installing');
      if (pill) { pill.textContent = 'Checking'; pill.className = 'v2-ip-pill is-warn'; }
      if (manual && vIp) vIp.textContent = 'Testing...';
      try {
        const res = await apiFetch('/cgi-bin/v2ray?action=check_ip');
        const j = await res.json();
        if (j && j.status === 'ok') {
          const d = j.direct || {};
          const v = j.vpn || {};
          const dFlag = countryCodeToFlag(d.country_code);
          const vFlag = countryCodeToFlag(v.country_code);
          if (dIp) dIp.textContent = d.ip || 'Unknown';
          if (dLoc) dLoc.textContent = [dFlag, d.country || d.country_code, d.city].filter(Boolean).join(' ') || '--';
          if (v.ok && v.ip) {
            const changed = !d.ip || v.ip !== d.ip;
            if (vIp) vIp.textContent = v.ip;
            if (vLoc) vLoc.textContent = [vFlag, v.country || v.country_code || 'Proxy', v.latency_ms >= 0 ? `${v.latency_ms}ms` : ''].filter(Boolean).join(' ');
            if (pill) {
              pill.textContent = changed ? 'Working' : 'Same IP';
              pill.className = changed ? 'v2-ip-pill is-ok' : 'v2-ip-pill is-warn';
            }
          } else {
            if (vIp) vIp.textContent = 'Failed';
            if (vLoc) vLoc.textContent = v.error || 'No response';
            if (pill) { pill.textContent = 'Down'; pill.className = 'v2-ip-pill is-err'; }
          }
        }
      } catch (e) {
        if (pill) { pill.textContent = 'Error'; pill.className = 'v2-ip-pill is-err'; }
      } finally {
        S._v2rayIpCheckInflight = false;
        if (btn) btn.classList.remove('is-installing');
      }
    }

export async function saveV2rayConfig(payload) {
      try {
        const res = await apiFetch('/cgi-bin/v2ray?action=save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload || {})
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._v2rayState = data;
          if (Array.isArray(data.sub_nodes) && data.sub_nodes.length > 0) S._v2raySubNodes = data.sub_nodes;
          if (data.mode !== 'off') S._v2rayPendingClientSetup = false;
          renderV2rayUI();
          refreshVpnHubStates();
          showToast('V2Ray configuration applied', 'success');
          if (data.mode === 'client' && data.running) setTimeout(() => checkV2rayLiveIp(false), 1200);
          return true;
        }
        showToast((data && data.message) || 'Failed to apply V2Ray config', 'error');
        renderV2rayUI();
        return false;
      } catch (e) {
        showToast('V2Ray API error: ' + e.message, 'error');
        renderV2rayUI();
        return false;
      }
    }

export async function toggleV2rayEnabled() {
      stopV2rayCameraScan();
      const sw = document.getElementById('v2rayEnableSwitch');
      if (!S._v2rayState || !S._v2rayState.installed) {
        if (sw) sw.checked = false;
        renderV2rayUI();
        return;
      }
      const wantOn = !!(sw && sw.checked);
      if (!wantOn) {
        S._v2rayPendingClientSetup = false;
        await saveV2rayConfig({ mode: 'off' });
        return;
      }
      const targetMode = S._v2raySelectedMode === 'server' ? 'server' : 'client';
      if (targetMode === 'client') {
        const c = S._v2rayState.client || {};
        if (!c.address || !c.id) {
          if (sw) sw.checked = false;
          S._v2rayPendingClientSetup = true;
          renderV2rayUI();
          showToast('Select a server from Subscription or import a link first', 'info');
          return;
        }
      }
      S._v2rayPendingClientSetup = false;
      S._v2rayState.mode = targetMode;
      renderV2rayUI();
      await saveV2rayConfig({ mode: targetMode });
    }

export async function selectV2rayMode(mode) {
      stopV2rayCameraScan();
      if (!S._v2rayState || !S._v2rayState.installed) { renderV2rayUI(); return; }
      const nextMode = mode === 'server' ? 'server' : 'client';
      const curMode = S._v2rayState.mode || 'off';
      const uiCur = (curMode === 'client' || curMode === 'server') ? curMode : S._v2raySelectedMode;
      if (nextMode === uiCur && (curMode === 'off' || curMode === nextMode)) return;

      if (curMode !== 'off' && nextMode !== curMode) {
        const lbl = nextMode === 'client' ? 'Client Mode' : 'Server Mode';
        const ok = await customConfirm(
          `Only one V2Ray mode can run at a time. Switch from ${curMode.toUpperCase()} to ${lbl}? Active connections in ${curMode.toUpperCase()} mode will stop.`,
          'Switch V2Ray Mode',
          'Continue',
          false,
          { cancelText: 'Discard', tone: 'warning' }
        );
        if (!ok) {
          renderV2rayUI();
          return;
        }
      }

      setV2raySelectedMode(nextMode);

      if (curMode === 'off') {
        S._v2rayPendingClientSetup = (nextMode === 'client');
        renderV2rayUI();
        return;
      }

      if (nextMode === 'client') {
        const c = S._v2rayState.client || {};
        if (!c.address || !c.id) {
          S._v2rayPendingClientSetup = true;
          await saveV2rayConfig({ mode: 'off' });
          showToast('Select a server from Subscription or import a link to start Client', 'info');
          return;
        }
      }
      S._v2rayPendingClientSetup = false;
      S._v2rayState.mode = nextMode;
      renderV2rayUI();
      await saveV2rayConfig({ mode: nextMode });
    }

export async function toggleV2rayAutoFailover() {
      const sw = document.getElementById('v2rayAutoFailoverSwitch');
      const curMode = S._v2rayState.mode || 'off';
      const nextVal = !!(sw && sw.checked);
      await saveV2rayConfig({ mode: curMode, client: { ...(S._v2rayState.client || {}), auto_failover: nextVal } });
    }

export async function saveV2rayFailoverInterval(sec) {
      const n = Math.max(20, Math.min(3600, parseInt(sec, 10) || 60));
      const curMode = S._v2rayState.mode || 'off';
      await saveV2rayConfig({ mode: curMode, client: { ...(S._v2rayState.client || {}), failover_interval: n } });
    }

export async function triggerV2rayFailoverNow() {
      const btn = document.getElementById('v2raySwitchBestBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Testing...'; }
      showToast('Testing candidate servers before switching...', 'info', 2500);
      try {
        const res = await apiFetch('/cgi-bin/v2ray?action=failover_now', { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          S._v2rayState = data;
          if (Array.isArray(data.sub_nodes)) S._v2raySubNodes = data.sub_nodes;
          renderV2rayUI();
          const msg = (data.failover_status && data.failover_status.message) || 'Failover check finished';
          const ok = data.failover_status && data.failover_status.state === 'switched';
          showToast(msg, ok ? 'success' : 'warning');
          if (ok) checkV2rayLiveIp(false);
        } else {
          showToast((data && data.message) || 'Failover failed', 'error');
        }
      } catch (e) {
        showToast('Failover error: ' + e.message, 'error');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Next Working'; }
      }
    }

export async function saveV2raySafetyOrRotate() {
      const patch = {
        auto_rotate: !!document.getElementById('v2rayAutoRotateSwitch')?.checked,
        rotate_interval: parseInt(document.getElementById('v2rayRotateIntervalSelect')?.value || '600', 10) || 600,
        kill_switch: !!document.getElementById('v2rayKillSwitch')?.checked,
        dns_protect: !!document.getElementById('v2rayDnsProtectSwitch')?.checked,
        block_ipv6_leak: !!document.getElementById('v2rayBlockIpv6Switch')?.checked,
        block_quic_webrtc: !!document.getElementById('v2rayBlockQuicSwitch')?.checked
      };
      await saveV2rayConfig({ mode: S._v2rayState.mode || 'off', client: { ...(S._v2rayState.client || {}), ...patch } });
    }

export function buildNodeExportUri(n) {
      if (!n || !n.address || !n.id) return '';
      const p = String(n.protocol || 'vless').toLowerCase();
      const rem = encodeURIComponent(n.remarks || `${n.address}:${n.port}`);
      if (p === 'vmess') {
        const vm = { v: '2', ps: n.remarks || '', add: n.address, port: String(n.port || 443), id: n.id, aid: '0', scy: 'auto', net: n.network || 'tcp', type: 'none', host: n.sni || '', path: n.path || '/', tls: n.security === 'tls' ? 'tls' : '' };
        try { return 'vmess://' + btoa(unescape(encodeURIComponent(JSON.stringify(vm)))); } catch (e) { return ''; }
      }
      if (p === 'shadowsocks') {
        try { return `ss://${btoa(`${n.method || 'aes-128-gcm'}:${n.password || n.id}`)}@${n.address}:${n.port || 8388}#${rem}`; } catch (e) { return ''; }
      }
      const q = new URLSearchParams({ type: n.network || 'tcp', security: n.security || 'none' });
      if (n.sni) q.set('sni', n.sni);
      if (n.path && n.network === 'ws') q.set('path', n.path);
      if (n.pbk) q.set('pbk', n.pbk);
      if (n.sid) q.set('sid', n.sid);
      if (n.fp) q.set('fp', n.fp);
      return `${p}://${encodeURIComponent(n.id)}@${n.address}:${n.port || 443}?${q.toString()}#${rem}`;
    }

export function setV2raySubFilter(f) {
      S._v2raySubFilter = f || 'all';
      document.getElementById('v2SubFiltAll')?.classList.toggle('is-active', S._v2raySubFilter === 'all');
      document.getElementById('v2SubFiltOk')?.classList.toggle('is-active', S._v2raySubFilter === 'alive');
      document.getElementById('v2SubFiltFail')?.classList.toggle('is-active', S._v2raySubFilter === 'fail');
      renderV2raySubPageList(document.getElementById('v2raySubPageSearchInput')?.value || '');
    }

export function renderV2raySubPageList(filterStr = '') {
      const list = document.getElementById('v2raySubPageList');
      const meta = document.getElementById('v2raySubPageMeta');
      if (!list) return;
      const q = String(filterStr || '').trim().toLowerCase();
      const curC = (S._v2rayState && S._v2rayState.client) || {};
      const aliveTotal = S._v2raySubNodes.filter(n => n && n.alive === true).length;
      if (meta) meta.textContent = `${S._v2raySubNodes.length} servers • ${aliveTotal} verified working`;
      const items = S._v2raySubNodes.map((n, idx) => ({ n, idx })).filter(({ n }) => {
        if (!n) return false;
        if (S._v2raySubFilter === 'alive' && n.alive !== true) return false;
        if (S._v2raySubFilter === 'fail' && n.alive !== false) return false;
        if (!q) return true;
        return `${n.remarks || ''} ${n.address || ''} ${n.protocol || ''} ${n.network || ''}`.toLowerCase().includes(q);
      });
      if (!items.length) {
        list.innerHTML = '<div class="mn-surface-group" style="padding:14px; text-align:center; font-size:12px; color:var(--text-dim);">No matching servers found.</div>';
        return;
      }
      list.innerHTML = items.map(({ n, idx }) => {
        const isAct = (curC.protocol || '') === (n.protocol || '') && curC.address === n.address && Number(curC.port) === Number(n.port) && (curC.id || '') === (n.id || '');
        const flag = guessNodeFlag(n.remarks);
        const latPill = n.alive === true
          ? `<span class="v2-ip-pill is-ok">${Number(n.latency_ms)}ms</span>`
          : (n.alive === false ? `<span class="v2-ip-pill is-err">Fail</span>` : `<span class="v2-ip-pill is-idle">Untested</span>`);
        return `
          <div class="v2-sub-node-card${isAct ? ' is-active' : ''}">
            <div style="min-width:0; flex:1;">
              <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                ${flag ? `<span>${flag}</span>` : ''}
                <span class="setting-label-bold" style="font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:200px;">${escapeHtml(n.remarks || `${n.address}:${n.port}`)}</span>
                ${isAct ? '<span class="v2-ip-pill is-ok">Active</span>' : ''}
                ${latPill}
              </div>
              <div class="setting-label-sub" style="font-family:var(--font-mono); font-size:10.5px; margin-top:2px;">${escapeHtml((n.protocol || '').toUpperCase())} &bull; ${escapeHtml(n.address)}:${Number(n.port)}${n.security && n.security !== 'none' ? ' / ' + escapeHtml(n.security.toUpperCase()) : ''}</div>
            </div>
            <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
              <button type="button" class="round-action-btn" id="v2TestNodeBtn_${idx}" onclick="testSingleV2rayNode(${idx})" title="Ping / Test Node" aria-label="Test Node">
                <svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
              </button>
              <button type="button" class="round-action-btn" onclick="openV2rayNodeExport(${idx})" title="View / Export Config" aria-label="Export Config">
                <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
              </button>
              <button type="button" class="round-action-btn" onclick="selectV2raySubNode(${idx})" title="Use This Server" aria-label="Use Server" style="${isAct ? 'border-color:#10b981; color:#10b981;' : ''}">
                <svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

export async function testSingleV2rayNode(idx) {
      const btn = document.getElementById(`v2TestNodeBtn_${idx}`);
      if (btn) { btn.disabled = true; btn.classList.add('is-installing'); }
      try {
        const r = await apiFetch('/cgi-bin/v2ray?action=test_node', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ index: idx })
        });
        const j = await r.json();
        if (j && j.status === 'ok' && S._v2raySubNodes[idx]) {
          S._v2raySubNodes[idx].alive = !!j.alive;
          S._v2raySubNodes[idx].latency_ms = j.latency_ms;
          renderV2raySubPageList(document.getElementById('v2raySubPageSearchInput')?.value || '');
          showToast(j.alive ? `Working (${j.latency_ms}ms)` : 'Node unreachable', j.alive ? 'success' : 'error');
        }
      } catch (e) {
        showToast('Test failed', 'error');
      } finally {
        if (btn) { btn.disabled = false; btn.classList.remove('is-installing'); }
      }
    }

export function openV2rayNodeExport(idx) {
      const n = S._v2raySubNodes[idx];
      if (!n) return;
      openSettingModal('v2ray_node_export', { node: n });
    }

export async function toggleV2rayLanProxy() {
      const sw = document.getElementById('v2rayLanProxySwitch');
      const curMode = S._v2rayState.mode === 'server' ? 'server' : (S._v2rayState.mode === 'client' ? 'client' : 'off');
      if (curMode === 'off') {
        if (sw) sw.checked = false;
        showToast('Enable V2Ray Client mode first', 'info');
        return;
      }
      await saveV2rayConfig({
        mode: curMode,
        client: {
          ...(S._v2rayState.client || {}),
          lan_proxy: !!(sw && sw.checked),
          kill_switch: !!document.getElementById('v2rayKillSwitch')?.checked,
          dns_protect: !!document.getElementById('v2rayDnsProtectSwitch')?.checked,
          block_ipv6_leak: !!document.getElementById('v2rayBlockIpv6Switch')?.checked,
          block_quic_webrtc: !!document.getElementById('v2rayBlockQuicSwitch')?.checked
        }
      });
    }

export function parseV2rayShareUri(raw) {
      const uri = String(raw || '').trim();
      if (!uri) return null;
      if (uri.startsWith('vmess://')) {
        const b64 = uri.slice(8).split('#')[0].trim().replace(/-/g, '+').replace(/_/g, '/');
        const jsonStr = decodeURIComponent(escape(atob(b64)));
        const obj = JSON.parse(jsonStr);
        return {
          protocol: 'vmess',
          address: String(obj.add || '').trim(),
          port: parseInt(obj.port || '443', 10) || 443,
          id: String(obj.id || '').trim(),
          network: String(obj.net || 'tcp').toLowerCase(),
          security: String(obj.tls || 'none').toLowerCase() || 'none',
          sni: String(obj.sni || obj.host || '').trim(),
          path: String(obj.path || '/').trim() || '/',
          remarks: String(obj.ps || '').trim()
        };
      }
      if (uri.startsWith('vless://') || uri.startsWith('trojan://')) {
        const isTrojan = uri.startsWith('trojan://');
        const u = new URL(uri);
        const p = u.searchParams;
        return {
          protocol: isTrojan ? 'trojan' : 'vless',
          address: decodeURIComponent(u.hostname || '').replace(/^\[|\]$/g, ''),
          port: parseInt(u.port || '443', 10) || 443,
          id: decodeURIComponent(u.username || ''),
          network: (p.get('type') || 'tcp').toLowerCase(),
          security: (p.get('security') || (isTrojan ? 'tls' : 'none')).toLowerCase(),
          sni: p.get('sni') || p.get('host') || '',
          path: decodeURIComponent(p.get('path') || p.get('serviceName') || '/'),
          flow: p.get('flow') || '',
          pbk: p.get('pbk') || '',
          sid: p.get('sid') || '',
          fp: p.get('fp') || '',
          allow_insecure: p.get('allowInsecure') === '1' || p.get('allowInsecure') === 'true' || p.get('insecure') === '1',
          remarks: decodeURIComponent((u.hash || '').replace(/^#/, ''))
        };
      }
      if (uri.startsWith('ss://')) {
        const noHash = uri.slice(5).split('#');
        const remarks = noHash[1] ? decodeURIComponent(noHash[1]) : '';
        const body = noHash[0];
        let methodPass = '', hostPort = '';
        const safeAtob = (s) => {
          const b = s.replace(/-/g, '+').replace(/_/g, '/');
          return atob(b + '='.repeat((4 - (b.length % 4)) % 4));
        };
        if (body.includes('@')) {
          const parts = body.split('@');
          methodPass = safeAtob(parts[0]);
          hostPort = parts[1].split('?')[0];
        } else {
          const dec = safeAtob(body.split('?')[0]);
          const idx = dec.lastIndexOf('@');
          methodPass = dec.slice(0, idx);
          hostPort = dec.slice(idx + 1);
        }
        const colonIdx = hostPort.lastIndexOf(':');
        const sepIdx = methodPass.indexOf(':');
        const method = sepIdx > 0 ? methodPass.slice(0, sepIdx) : 'aes-128-gcm';
        const pass = sepIdx > 0 ? methodPass.slice(sepIdx + 1) : methodPass;
        return {
          protocol: 'shadowsocks',
          address: hostPort.slice(0, colonIdx).replace(/^\[|\]$/g, ''),
          port: parseInt(hostPort.slice(colonIdx + 1), 10) || 8388,
          id: pass,
          password: pass,
          method,
          network: 'tcp',
          security: 'none',
          sni: '',
          path: '/',
          remarks
        };
      }
      return null;
    }

export function parseV2raySubscription(rawContent) {
      let txt = String(rawContent || '').trim();
      if (!txt) return [];
      const schemeRe = /^(vless|vmess|trojan|ss):\/\//i;
      let lines = txt.split(/\r?\n/).map(l => l.trim()).filter(l => schemeRe.test(l));
      if (lines.length === 0) {
        try {
          const norm = txt.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
          const dec = decodeURIComponent(escape(atob(norm + '='.repeat((4 - (norm.length % 4)) % 4))));
          lines = dec.split(/\r?\n/).map(l => l.trim()).filter(l => schemeRe.test(l));
        } catch (e) {}
      }
      const parsed = [];
      for (const line of lines) {
        try {
          const node = parseV2rayShareUri(line);
          if (node && node.address && node.id) parsed.push(node);
        } catch (e) {}
      }
      return parsed;
    }

export function renderV2raySubNodesList(filterStr = '') {
      const list = document.getElementById('v2raySubNodesList');
      if (!list) return;
      const q = String(filterStr || '').trim().toLowerCase();
      const curC = (S._v2rayState && S._v2rayState.client) || {};
      if (!S._v2raySubNodes.length) {
        list.innerHTML = '<div style="font-size:12px; color:var(--text-dim); padding:8px; text-align:center;">No supported servers found.</div>';
        return;
      }
      const items = S._v2raySubNodes.map((n, idx) => ({ n, idx })).filter(({ n }) => {
        if (!q) return true;
        return `${n.remarks || ''} ${n.address || ''} ${n.protocol || ''} ${n.network || ''}`.toLowerCase().includes(q);
      });
      if (!items.length) {
        list.innerHTML = '<div style="font-size:12px; color:var(--text-dim); padding:8px; text-align:center;">No matching servers.</div>';
        return;
      }
      list.innerHTML = items.map(({ n, idx }) => {
        const isAct = (curC.protocol || '') === (n.protocol || '') && curC.address === n.address && Number(curC.port) === Number(n.port) && (curC.id || '') === (n.id || '');
        const flag = guessNodeFlag(n.remarks);
        let latBadge = '';
        if (n.alive === true && Number(n.latency_ms) >= 0) {
          latBadge = `<span class="v2-ip-pill is-ok">${Number(n.latency_ms)}ms</span>`;
        } else if (n.alive === false) {
          latBadge = `<span class="v2-ip-pill is-err">Fail</span>`;
        }
        return `
        <button type="button" class="setting-row-item setting-clickable-row" onclick="selectV2raySubNode(${idx})" style="width:100%; text-align:left; background:var(--card-inner); border:1px solid ${isAct ? '#10b981' : 'var(--border-main)'}; border-radius:10px; padding:8px 10px;">
          <div class="setting-label-col" style="min-width:0; flex:1;">
            <span class="setting-label-bold" style="font-size:12px; display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
              ${flag ? `<span>${flag}</span>` : ''}
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:190px;">${escapeHtml(n.remarks || `${n.address}:${n.port}`)}</span>
              ${isAct ? '<span class="v2-ip-pill is-ok">Active</span>' : ''}
              ${latBadge}
            </span>
            <span class="setting-label-sub" style="font-size:10.5px;">${escapeHtml((n.protocol || '').toUpperCase())} &bull; ${escapeHtml(n.address)}:${Number(n.port)} &bull; ${escapeHtml((n.network || 'tcp').toUpperCase())}${n.security && n.security !== 'none' ? ' / ' + escapeHtml(n.security.toUpperCase()) : ''}</span>
          </div>
          <div class="setting-arrow-col"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>
        </button>`;
      }).join('');
    }

export async function testV2raySubNodesBatch(limit = 8) {
      if (!S._v2raySubNodes.length) { showToast('Fetch subscription servers first', 'info'); return; }
      const btns = [
        document.getElementById('v2rayTestSubBtn'),
        document.getElementById('v2raySubPageTestBtn')
      ].filter(Boolean);
      const metas = [
        document.getElementById('v2raySubMetaBar'),
        document.getElementById('v2raySubPageMeta')
      ].filter(Boolean);
      btns.forEach(b => { b.disabled = true; b.classList.add('is-installing'); if (b.id === 'v2rayTestSubBtn') b.textContent = 'Testing...'; });
      let okCnt = 0;
      const maxN = Math.min(limit, S._v2raySubNodes.length);
      for (let i = 0; i < maxN; i++) {
        metas.forEach(m => { m.textContent = `Testing server ${i + 1}/${maxN}... (${okCnt} working)`; });
        try {
          const r = await apiFetch('/cgi-bin/v2ray?action=test_node', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ index: i })
          });
          const j = await r.json();
          if (j && j.status === 'ok') {
            S._v2raySubNodes[i].alive = !!j.alive;
            S._v2raySubNodes[i].latency_ms = j.latency_ms;
            if (j.alive) okCnt++;
            renderV2raySubNodesList(document.getElementById('v2raySubSearchInput')?.value || '');
            if (typeof renderV2raySubPageList === 'function') renderV2raySubPageList(document.getElementById('v2raySubPageSearchInput')?.value || '');
          }
        } catch (e) {}
      }
      metas.forEach(m => { m.textContent = `Tested ${maxN} servers • ${okCnt} working`; });
      btns.forEach(b => { b.disabled = false; b.classList.remove('is-installing'); if (b.id === 'v2rayTestSubBtn') b.textContent = 'Test Top 8'; });
      showToast(`${okCnt}/${maxN} servers reachable`, okCnt > 0 ? 'success' : 'warning');
    }

export async function fetchV2raySubscription(rawUrl, openSubPage = false) {
      const subUrl = String(rawUrl || '').trim();
      if (!subUrl) { showToast('Enter a subscription URL first', 'error'); return; }
      const fBtns = [document.getElementById('v2rayFetchSubBtn'), document.getElementById('v2rayFetchSubModalBtn')].filter(Boolean);
      const rBtn = document.getElementById('v2raySubPageRefreshBtn');
      fBtns.forEach(b => { b.disabled = true; b.dataset.origLabel = b.dataset.origLabel || b.textContent; b.textContent = 'Fetching...'; });
      if (rBtn) { rBtn.disabled = true; rBtn.classList.add('is-installing'); }
      try {
        const res = await apiFetch('/cgi-bin/v2ray?action=fetch_sub', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: subUrl })
        });
        const data = await res.json();
        if (!data || data.status !== 'ok') {
          showToast((data && data.message) || 'Subscription fetch failed', 'error');
          return;
        }
        S._v2raySubNodes = parseV2raySubscription(data.content).slice(0, 120);
        if (S._v2raySubNodes.length > 0) {
          await apiFetch('/cgi-bin/v2ray?action=save_sub_nodes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nodes: S._v2raySubNodes })
          }).catch(() => {});
        }
        S._v2rayState.sub_count = S._v2raySubNodes.length;
        S._v2rayState.client = { ...(S._v2rayState.client || {}), sub_url: data.url || subUrl, sub_count: S._v2raySubNodes.length, sub_updated_at: data.fetched_at || Math.floor(Date.now() / 1000) };
        renderV2rayUI();
        if (typeof renderV2raySubPageList === 'function') renderV2raySubPageList(document.getElementById('v2raySubPageSearchInput')?.value || '');
        const srch = document.getElementById('v2raySubSearchInput');
        if (srch) srch.style.display = S._v2raySubNodes.length > 5 ? 'block' : 'none';
        const meta = document.getElementById('v2raySubMetaBar');
        if (meta) meta.textContent = `${S._v2raySubNodes.length} servers saved & ready for failover`;
        renderV2raySubNodesList(srch ? srch.value : '');
        showToast(S._v2raySubNodes.length ? `Saved ${S._v2raySubNodes.length} servers` : 'No valid V2Ray links found', S._v2raySubNodes.length ? 'success' : 'warning');
        if (openSubPage && S._v2raySubNodes.length > 0) {
          closeSettingModal();
          openSettingPage('acc-v2ray-sub');
        }
      } catch (e) {
        showToast('Fetch error: ' + e.message, 'error');
      } finally {
        fBtns.forEach(b => { b.disabled = false; b.textContent = b.dataset.origLabel || 'Fetch Servers'; });
        if (rBtn) { rBtn.disabled = false; rBtn.classList.remove('is-installing'); }
      }
    }

export async function refreshSavedV2raySub() {
      const u = S._v2rayState.client && S._v2rayState.client.sub_url;
      if (!u) { openSettingModal('v2ray_sub_url'); return; }
      openSettingModal('v2ray_sub_url');
      await fetchV2raySubscription(u);
    }

export async function selectV2raySubNode(idx) {
      const node = S._v2raySubNodes[idx];
      if (!node) return;
      const ok = await saveV2rayConfig({
        mode: 'client',
        client: { ...(S._v2rayState.client || {}), ...node }
      });
      if (ok) {
        if (typeof renderV2raySubPageList === 'function') renderV2raySubPageList(document.getElementById('v2raySubPageSearchInput')?.value || '');
        if (typeof renderV2raySubNodesList === 'function') renderV2raySubNodesList(document.getElementById('v2raySubSearchInput')?.value || '');
        closeSettingModal();
      }
    }

export async function importV2rayUri(uriText) {
      let parsed = null;
      try { parsed = parseV2rayShareUri(uriText); } catch (e) {}
      if (!parsed || !parsed.address || !parsed.id) {
        showToast('Invalid V2Ray link format', 'error');
        return false;
      }
      return await saveV2rayConfig({
        mode: 'client',
        client: { ...(S._v2rayState.client || {}), ...parsed }
      });
    }

export function stopV2rayCameraScan() {
      if (S._v2rayCamTimer) { clearInterval(S._v2rayCamTimer); S._v2rayCamTimer = null; }
      if (S._v2rayCamStream) {
        try { S._v2rayCamStream.getTracks().forEach(t => t.stop()); } catch (e) {}
        S._v2rayCamStream = null;
      }
      const wrap = document.getElementById('v2rayCamWrap');
      if (wrap) wrap.style.display = 'none';
      const vid = document.getElementById('v2rayCamVideo');
      if (vid) vid.srcObject = null;
    }

export async function startV2rayCameraScan() {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Camera QR scan requires HTTPS & BarcodeDetector; use Paste Link or QR Image', 'info');
        openSettingModal('v2ray_import_uri');
        return;
      }
      try {
        stopV2rayCameraScan();
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        S._v2rayCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const vid = document.getElementById('v2rayCamVideo');
        const wrap = document.getElementById('v2rayCamWrap');
        if (!vid || !wrap) {
          stopV2rayCameraScan();
          return;
        }
        vid.srcObject = S._v2rayCamStream;
        wrap.style.display = 'block';
        S._v2rayCamTimer = setInterval(async () => {
          try {
            if (vid.readyState < 2) return;
            const codes = await detector.detect(vid);
            if (codes && codes.length && codes[0].rawValue) {
              stopV2rayCameraScan();
              await importV2rayUri(codes[0].rawValue);
            }
          } catch (e) {}
        }, 400);
      } catch (e) {
        stopV2rayCameraScan();
        showToast('Camera unavailable: ' + e.message, 'error');
      }
    }

export async function scanV2rayQrImage(inputEl) {
      const file = inputEl && inputEl.files && inputEl.files[0];
      if (!file) return;
      try {
        if (!('BarcodeDetector' in window)) {
          showToast('Image QR scan unsupported in this browser; paste link instead', 'info');
          openSettingModal('v2ray_import_uri');
          return;
        }
        const bmp = await createImageBitmap(file);
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(bmp);
        if (codes && codes.length && codes[0].rawValue) {
          await importV2rayUri(codes[0].rawValue);
        } else {
          showToast('No QR code found in image', 'error');
        }
      } catch (e) {
        showToast('Could not read QR image', 'error');
      } finally {
        if (inputEl) inputEl.value = '';
      }
    }

export async function regenerateV2rayUuid() {
      try {
        const res = await apiFetch('/cgi-bin/v2ray?action=gen_uuid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}'
        });
        const data = await res.json();
        if (data && data.status === 'ok' && data.uuid) {
          await saveV2rayConfig({ server: { ...(S._v2rayState.server || {}), uuid: data.uuid } });
        }
      } catch (e) {
        showToast('Failed to generate UUID', 'error');
      }
    }

export function copyV2rayShareUri() {
      const uri = buildV2rayShareUri();
      if (!uri) { showToast('Server UUID not ready', 'info'); return; }
      copyTextToClipboard(uri, 'V2Ray server URI copied');
    }

export function setTailscaleLoading(loading) {
      const ov = document.getElementById('tsLoadingOverlay');
      const wrap = document.getElementById('tsContentWrap');
      if (ov) ov.classList.toggle('is-hidden', !loading);
      if (wrap) wrap.style.display = loading ? 'none' : '';
    }

export async function fetchTailscale() {
      if (S._tsInflightFetch) return S._tsInflightFetch;
      const showLoader = !window._lastTailscaleData;
      if (showLoader) setTailscaleLoading(true);
      S._tsInflightFetch = (async () => {
      try {
        const res = await apiFetch('/cgi-bin/tailscale');
        const data = await res.json();
        window._lastTailscaleData = data;
        const badge = document.getElementById('tsStatusBadge');
        const ipEl = document.getElementById('tsIpAddress');
        const notInstalledEl = document.getElementById('tsNotInstalledNotice');
        const healthBanner = document.getElementById('tsHealthBanner');
        const healthText = document.getElementById('tsHealthText');

        const rawState = String(data.backend_state || data.BackendState || '');
        const isMissing = data.installed === false || rawState.toLowerCase() === 'notinstalled';
        if (isMissing) {
          if (notInstalledEl) notInstalledEl.style.display = 'flex';
          if (healthBanner) healthBanner.style.display = 'none';
          if (badge) { badge.className = 'card-badge'; badge.innerText = 'NOT INSTALLED'; }
          if (ipEl) ipEl.value = '';
          const dispIp = document.getElementById('disp_ts_ip');
          if (dispIp) dispIp.textContent = 'Not Installed';
          setTailscaleLoginState(false);
          applyTailscaleControlsAvailability(false);
          renderTailscaleAccount({ backend_state: 'NotInstalled', online: false, tailscale_ip: '', user: {}, devices_total: 0, devices_online: 0 });
          renderTailscaleDevices({ backend_state: 'NotInstalled', peers: [] });
          return;
        }

        applyTailscaleControlsAvailability(true);
        const state = rawState || (data.online ? 'Running' : 'Stopped');
        const isDaemonUp = (data.running === true) || (state === 'Running');
        const tsIp = isDaemonUp ? (data.tailscale_ip || (data.TailscaleIPs && data.TailscaleIPs[0]) || (data.Self && data.Self.TailscaleIPs ? data.Self.TailscaleIPs[0] : '')) : '';
        const isLoggedIn = (state === 'Running') && !!tsIp;

        if (notInstalledEl) notInstalledEl.style.display = 'none';

        const lanIp = data.lan_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || window.location.hostname || '10.0.0.1';
        const lanPfx = Number(data.lan_prefix) || 24;
        const lanMask = data.lan_netmask || '255.255.255.0';
        const subPrefix = data.subnet_prefix || 'auto';
        const customRoutes = data.custom_routes || '';
        const compRoute = data.computed_route || data.auto_lan_cidr || calcIpv4NetworkCidr(lanIp, lanPfx);
        const activeRoutes = data.share_lan && data.advertise_routes ? data.advertise_routes : compRoute;

        const svcSub = document.getElementById('tsServiceSub');
        if (svcSub) {
          const ver = data.version ? `v${String(data.version).split(' ')[0]} · ` : '';
          svcSub.textContent = `${ver}Router LAN ${lanIp}/${lanPfx} · Private VPN Mesh`;
        }

        const dispIp = document.getElementById('disp_ts_ip');
        const dispIpv6 = document.getElementById('disp_ts_ipv6');
        const tsIpv6Row = document.getElementById('tsIpv6Row');
        const derpSub = document.getElementById('tsDerpSub');
        if (isLoggedIn) {
          if (badge) { badge.className = 'card-badge emerald'; badge.innerText = 'RUNNING'; }
          if (ipEl) ipEl.value = tsIp;
          if (dispIp) dispIp.textContent = tsIp;
          if (dispIpv6) dispIpv6.textContent = data.tailscale_ipv6 || '';
          if (tsIpv6Row) tsIpv6Row.style.display = data.tailscale_ipv6 ? 'flex' : 'none';
          if (derpSub) {
            const parts = [];
            if (data.relay) parts.push(`DERP Relay: ${data.relay.toUpperCase()}`);
            parts.push(data.magic_dns_enabled ? 'MagicDNS Active' : 'MagicDNS Off');
            if (data.key_expiry && !String(data.key_expiry).startsWith('0001-')) {
              parts.push(`Key Expires ${String(data.key_expiry).split('T')[0]}`);
            }
            derpSub.textContent = parts.join(' • ');
          }
          setTailscaleLoginState(true);
        } else {
          if (badge) { badge.className = 'card-badge'; badge.innerText = (state === 'NeedsLogin' ? 'NEEDS LOGIN' : (state === 'Stopped' ? 'STOPPED' : 'NOT CONNECTED')); }
          if (ipEl) ipEl.value = '';
          if (dispIp) dispIp.textContent = 'Not Connected';
          if (dispIpv6) dispIpv6.textContent = '';
          if (tsIpv6Row) tsIpv6Row.style.display = 'none';
          if (derpSub) derpSub.textContent = '--';
          setTailscaleLoginState(false);
        }

        const healthArr = Array.isArray(data.health) ? data.health.filter(Boolean) : [];
        if (healthBanner && healthText) {
          if (isLoggedIn && healthArr.length > 0) {
            healthText.textContent = healthArr.join(' · ');
            healthBanner.style.display = 'flex';
          } else {
            healthBanner.style.display = 'none';
          }
        }

        const setChk = (id, val, defVal) => {
          const el = document.getElementById(id);
          if (el) el.checked = (val === undefined ? !!defVal : !!val);
        };
        setChk('tsMasterToggle', isDaemonUp, false);
        setChk('tsAutoBootToggle', data.auto_boot, false);
        setChk('tsShareLan', data.share_lan, false);
        setChk('tsSnatRoutes', data.snat_subnet_routes, true);
        setChk('tsAcceptRoutes', data.accept_routes, false);
        setChk('tsStatefulFilt', data.stateful_filtering, false);
        setChk('tsExitNode', data.exit_node, false);
        setChk('tsExitAllowLan', data.exit_node_allow_lan, false);
        setChk('tsAdvertiseConnector', data.advertise_connector, false);
        setChk('tsSshMode', data.ssh, false);
        setChk('tsAcceptDns', data.accept_dns, true);
        setChk('tsShieldsUp', data.shields_up, false);
        setChk('tsWebclient', data.webclient, false);
        const wcSub = document.getElementById('tsWebclientSub');
        if (wcSub) {
          wcSub.textContent = (data.webclient && isLoggedIn && tsIp)
            ? `Active at http://${tsIp}:5252 over your Tailscale interface`
            : 'Serve Tailscale management interface over Tailnet IP port 5252';
        }

        if (document.getElementById('tsHostname') && data.hostname) {
          document.getElementById('tsHostname').value = data.hostname;
        }
        if (document.getElementById('disp_ts_hostname')) {
          document.getElementById('disp_ts_hostname').textContent = data.hostname || 'MAXNET';
        }
        if (document.getElementById('tsSubnetPrefix')) document.getElementById('tsSubnetPrefix').value = subPrefix;
        if (document.getElementById('tsCustomRoutes')) document.getElementById('tsCustomRoutes').value = customRoutes;
        if (document.getElementById('tsExitNodeIp')) document.getElementById('tsExitNodeIp').value = data.exit_node_ip || '';
        if (document.getElementById('tsNetfilterMode')) document.getElementById('tsNetfilterMode').value = data.netfilter_mode || 'on';
        if (document.getElementById('tsTunMode')) document.getElementById('tsTunMode').value = (data.tun_mode === 'tun' || data.tun_mode === 'kernel') ? 'tun' : 'userspace';

        const shareTitle = document.getElementById('tsShareLanTitle');
        const shareSub = document.getElementById('tsShareLanSub');
        const dispSubnet = document.getElementById('disp_ts_subnet');
        const subnetBadgePill = document.getElementById('tsSubnetBadgePill');
        const subnetStatePill = document.getElementById('tsSubnetStatePill');

        if (shareTitle) shareTitle.textContent = `Share Local Network (${activeRoutes})`;
        if (shareSub) {
          shareSub.textContent = `Router IP: ${lanIp} • Mode: ${subPrefix === 'auto' ? `Auto /${lanPfx}` : (subPrefix === 'custom' ? 'Custom' : '/' + subPrefix)}`;
        }
        if (dispSubnet) {
          const modeLabel = subPrefix === 'auto' ? `Auto (/${lanPfx})` : (subPrefix === 'custom' ? 'Custom Ranges' : `Fixed /${subPrefix}`);
          dispSubnet.textContent = `${modeLabel} → ${compRoute}`;
        }
        document.querySelectorAll('#tsQuickPrefixBar .dns-preset-pill').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.quickPfx === subPrefix);
        });
        if (subnetBadgePill) {
          subnetBadgePill.textContent = (['auto', '24', '16'].includes(subPrefix)) ? 'More' : (subPrefix === 'custom' ? 'Custom' : `/${subPrefix}`);
        }
        if (subnetStatePill) {
          if (isLoggedIn) {
            subnetStatePill.className = `mn-pill mn-pill-mono ${data.share_lan ? 'mn-pill-good' : 'mn-pill-neutral'}`;
            subnetStatePill.textContent = data.share_lan ? 'Sharing On' : 'Idle';
          } else {
            subnetStatePill.className = 'mn-pill mn-pill-mono mn-pill-info';
            subnetStatePill.textContent = 'Ready';
          }
        }

        const dispExitIp = document.getElementById('disp_ts_exit_node_ip');
        if (dispExitIp) {
          const ex = data.exit_node_ip || '';
          if (!ex) {
            dispExitIp.textContent = 'Direct Internet (No exit node)';
          } else if (ex === 'auto:any') {
            dispExitIp.textContent = 'Fastest Available Exit Node';
          } else {
            const matched = (data.exit_nodes || []).find(n => n.ip === ex || n.id === ex || n.name === ex);
            dispExitIp.textContent = matched ? `${matched.name} (${matched.ip})` : ex;
          }
        }

        const dispNf = document.getElementById('disp_ts_netfilter');
        if (dispNf) {
          const nf = data.netfilter_mode || 'on';
          const nfMap = {
            on: 'Automatic (Recommended)',
            nodivert: 'Keep Existing Router Firewall',
            off: 'Off (Manual Rules)'
          };
          dispNf.textContent = nfMap[nf] || nf;
        }

        renderTailscaleFunnelUI(data);
        renderTsRoutesTable(data);
        renderTailscaleAccount(data);
        renderTailscaleDevices(data);

        if (!isLoggedIn) {
          if (data.auth_url) {
            updateTailscaleWebLoginUrl(data.auth_url);
          }
        } else {
          updateTailscaleWebLoginUrl('');
        }
      } catch (e) {
        console.error("fetchTailscale error", e);
        const notInstalledEl = document.getElementById('tsNotInstalledNotice');
        if (notInstalledEl) notInstalledEl.style.display = 'flex';
        const badge = document.getElementById('tsStatusBadge');
        if (badge) { badge.className = 'card-badge'; badge.innerText = 'OFFLINE'; }
        applyTailscaleControlsAvailability(false);
      } finally {
        setTailscaleLoading(false);
        S._tsInflightFetch = null;
      }
      })();
      return S._tsInflightFetch;
    }

export async function toggleVpnAutoBoot(svc, enabled) {
      const epMap = {
        tailscale: '/cgi-bin/tailscale?action=auto_boot',
        cloudflare: '/cgi-bin/cloudflare?action=auto_boot',
        v2ray: '/cgi-bin/v2ray?action=auto_boot'
      };
      const chkIdMap = {
        tailscale: 'tsAutoBootToggle',
        cloudflare: 'cfAutoBootToggle',
        v2ray: 'v2rayAutoBootToggle'
      };
      const url = epMap[svc];
      const chkEl = document.getElementById(chkIdMap[svc]);
      if (!url) return;
      if (chkEl) chkEl.disabled = true;
      try {
        const res = await apiFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !!enabled })
        });
        const data = await res.json();
        if (!data || data.status !== 'ok') throw new Error((data && data.message) || 'Failed to update auto-boot');
        if (chkEl) chkEl.checked = !!data.auto_boot;
        if (svc === 'cloudflare' && S._cfState) S._cfState.auto_boot = !!data.auto_boot;
        if (svc === 'v2ray' && S._v2rayState) S._v2rayState.auto_boot = !!data.auto_boot;
        const label = svc === 'tailscale' ? 'Tailscale' : (svc === 'cloudflare' ? 'Cloudflare' : 'V2Ray');
        if (typeof showToast === 'function') showToast(`${label} Auto-Boot ${data.auto_boot ? 'enabled' : 'disabled'}`, 'success');
      } catch (e) {
        if (chkEl) chkEl.checked = !enabled;
        if (typeof showToast === 'function') showToast(`Auto-Boot error: ${e.message}`, 'error');
      } finally {
        if (chkEl) chkEl.disabled = false;
      }
    }

export async function toggleTailscaleService(enabled) {
      try {
        const action = enabled ? 'up' : 'down';
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action })
        });
        const d = await res.json().catch(() => null);
        if (d && d.installed === false) {
          showToast(d.message || 'Tailscale daemon not installed', 'warning');
          fetchTailscale();
          return;
        }
        setTimeout(fetchTailscale, 1500);
      } catch (e) {
        console.error("toggleTailscaleService error", e);
        fetchTailscale();
      }
    }

export async function startTailscaleWebLogin() {
      const token = ++S.tailscaleLoginPollToken;
      S.tailscaleLoginPollCount = 0;
      clearTimeout(S.tailscaleLoginPollTimer);
      showToast('Generating Tailscale login link...', 'info');
      const subEl = document.getElementById('tsWebLoginSub');
      if (subEl) subEl.textContent = 'Starting Tailscale daemon and requesting a login link...';
      try {
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'up', force_new: true })
        });
        const data = await res.json();
        if (!res.ok || data.status !== 'ok') throw new Error(data.message || 'Tailscale could not start');
        S.tailscaleLoginPollTimer = setTimeout(() => checkTailscaleAuthUrl(token), 1000);
      } catch (e) {
        console.error('startTailscaleWebLogin error', e);
        if (subEl) subEl.textContent = `${e.message || 'Unable to start Tailscale.'} Click the login icon to retry.`;
        showToast('Unable to start Tailscale login', 'error');
      }
    }

export async function checkTailscaleAuthUrl(token) {
      if (token !== S.tailscaleLoginPollToken) return;
      const subEl = document.getElementById('tsWebLoginSub');
      try {
        const res = await apiFetch('/cgi-bin/tailscale');
        const data = await res.json();
        if (!res.ok || data.status === 'error') throw new Error(data.message || 'Unable to check Tailscale status');
        const url = data.auth_url || '';

        if (url) {
          setTailscaleLoginState(false);
          updateTailscaleWebLoginUrl(url);
          showToast('Login URL generated! Click icon to open.', 'success');
          return;
        }
        if (data.backend_state === 'Running') {
          updateTailscaleWebLoginUrl('');
          setTailscaleLoginState(true);
          showToast('Tailscale connected & running!', 'success');
          fetchTailscale();
          return;
        }
        if (data.login_error) {
          if (subEl) subEl.textContent = `${data.login_error} Click the login icon to retry.`;
          showToast(data.login_error, 'error');
          return;
        }
        S.tailscaleLoginPollCount++;
      } catch (e) {
        console.warn('checkTailscaleAuthUrl error:', e);
        S.tailscaleLoginPollCount++;
      }

      if (token !== S.tailscaleLoginPollToken) return;
      if (S.tailscaleLoginPollCount >= 15) {
        if (subEl) subEl.textContent = 'Login link was not ready. Check router connectivity and click the login icon to retry.';
        showToast('Tailscale login timed out. You can retry.', 'error');
        return;
      }
      if (subEl) subEl.textContent = `Waiting for Tailscale login link... (${S.tailscaleLoginPollCount}/15)`;
      S.tailscaleLoginPollTimer = setTimeout(() => checkTailscaleAuthUrl(token), 2000);
    }

export function copyTsAuthUrl() {
      if (!S._currentTsAuthUrl) return;
      navigator.clipboard.writeText(S._currentTsAuthUrl)
        .then(() => showToast('Login URL copied to clipboard!', 'success'))
        .catch(() => showToast('Failed to copy URL', 'error'));
    }

export async function logoutTailscale() {
      if (!(await customConfirm("Are you sure you want to log out this router from Tailscale?", "Tailscale Disconnect", "Disconnect", true))) return;
      try {
        // Clear UI immediately
        const dispIp = document.getElementById('disp_ts_ip');
        if (dispIp) dispIp.textContent = 'Not Connected';
        const badge = document.getElementById('tsStatusBadge');
        if (badge) { badge.className = 'card-badge'; badge.innerText = 'NOT CONNECTED'; }
        renderTailscaleAccount({ backend_state: 'Stopped', online: false, tailscale_ip: '', user: {}, devices_total: 0, devices_online: 0 });
        renderTailscaleDevices({ backend_state: 'Stopped', peers: [] });
        updateTailscaleWebLoginUrl('');
        setTailscaleLoginState(false);

        await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'logout' })
        });
        showToast('Tailscale logged out', 'info');
        setTimeout(fetchTailscale, 1000);
      } catch (e) {
        console.error("logoutTailscale error", e);
      }
    }

export async function loginTailscaleWithKey() {
      const key = (document.getElementById('tsAuthKeyInput').value || '').trim();
      if (!key) {
        showToast("Please enter a valid Tailscale Auth Key (e.g. tskey-auth-...)", "error");
        return;
      }
      try {
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'up', authkey: key })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || (data && data.status === 'error')) {
          showToast((data && data.message) || `Failed to connect Tailscale (HTTP ${res.status})`, 'error');
          return;
        }
        showToast((data && data.message) || "Connecting to Tailnet with Auth Key...", "info");
        setTimeout(fetchTailscale, 3000);
      } catch (e) {
        showToast('Tailscale connect error: ' + e.message, 'error');
      }
    }

export async function restartTailscale() {
      try {
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'restart' })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || (data && data.status === 'error')) {
          showToast((data && data.message) || `Tailscale restart failed (HTTP ${res.status})`, 'error');
          return;
        }
        showToast("Tailscale service restarted.", "success");
        setTimeout(fetchTailscale, 2000);
      } catch (e) {
        showToast('Tailscale restart error: ' + e.message, 'error');
      }
    }

export async function applyTailscalePrefs() {
      const getChk = (id, def) => document.getElementById(id) ? !!document.getElementById(id).checked : def;
      const getVal = (id, def) => document.getElementById(id) ? (document.getElementById(id).value || def) : def;
      const payload = {
        action: 'set_prefs',
        share_lan: getChk('tsShareLan', false),
        subnet_prefix: getVal('tsSubnetPrefix', 'auto'),
        custom_routes: document.getElementById('tsCustomRoutes') ? (document.getElementById('tsCustomRoutes').value || '') : '',
        snat_subnet_routes: getChk('tsSnatRoutes', true),
        stateful_filtering: getChk('tsStatefulFilt', false),
        exit_node: getChk('tsExitNode', false),
        exit_node_ip: document.getElementById('tsExitNodeIp') ? (document.getElementById('tsExitNodeIp').value || '') : '',
        exit_node_allow_lan: getChk('tsExitAllowLan', false),
        accept_routes: getChk('tsAcceptRoutes', false),
        accept_dns: getChk('tsAcceptDns', true),
        ssh: getChk('tsSshMode', false),
        shields_up: getChk('tsShieldsUp', false),
        advertise_connector: getChk('tsAdvertiseConnector', false),
        webclient: getChk('tsWebclient', false),
        netfilter_mode: getVal('tsNetfilterMode', 'on'),
        tun_mode: getVal('tsTunMode', 'userspace'),
        hostname: getVal('tsHostname', 'MAXNET')
      };

      try {
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || (data && data.status === 'error')) {
          showToast((data && data.message) || 'Failed to apply Tailscale preferences', 'error');
        } else if (data && data.message) {
          showToast(data.message, data.deferred ? 'info' : 'success');
        }
        await fetchTailscale();
      } catch (e) {
        console.error("applyTailscalePrefs error", e);
        showToast('Failed to save Tailscale settings', 'error');
      }
    }

export function tsFunnelNormalizeProto(mode) {
      if (mode === 'http' || mode === 'custom_http') return 'http';
      if (mode === 'tcp' || mode === 'custom_tcp') return 'tcp';
      return 'https';
    }

export function tsFunnelSelectedProto() {
      return document.querySelector('input[name="tsFunnelProtoRadio"]:checked')?.value || 'https';
    }

export function tsFunnelSelectedTargetMode() {
      return document.querySelector('input[name="tsFunnelTargetRadio"]:checked')?.value || 'router';
    }

export function onTsFunnelTargetRadioChange() {
      const targetMode = tsFunnelSelectedTargetMode();
      const hostRow = document.getElementById('tsFunnelHostRow');
      const hostEl = document.getElementById('tsFunnelTargetHost');
      const routerIp = window._tsFunnelRouterIp || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '';
      const isCustom = targetMode === 'custom';
      if (hostRow) hostRow.style.display = isCustom ? 'flex' : 'none';
      if (hostEl) {
        if (!isCustom) {
          hostEl.value = routerIp;
        } else if (!hostEl.value || hostEl.value === routerIp) {
          hostEl.value = '';
          hostEl.placeholder = routerIp ? `e.g. ${routerIp}` : 'LAN IP';
        }
      }
    }

export function onTsFunnelProtoRadioChange() {
      const proto = tsFunnelSelectedProto();
      const portEl = document.getElementById('tsFunnelTargetPort');
      if (portEl) {
        const cur = String(portEl.value || '').trim();
        if (!cur || cur === '443' || cur === '80') {
          portEl.value = proto === 'http' ? '80' : '443';
        }
      }
    }

export function onTsFunnelSubdomainInput(el) {
      if (!el) return;
      const cleaned = String(el.value || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (el.value !== cleaned) el.value = cleaned;
    }

export function onTsFunnelCustomPortToggle(checked) {
      const portWrap = document.getElementById('tsFunnelPortWrap');
      const portEl = document.getElementById('tsFunnelPort');
      const portSub = document.getElementById('tsFunnelPortSub');
      if (portWrap) portWrap.style.display = checked ? 'flex' : 'none';
      if (!checked && portEl) portEl.value = '443';
      if (portSub) {
        portSub.textContent = checked ? 'Custom public port' : 'Default: 443';
      }
    }

export function renderTailscaleFunnelUI(data) {
      const funnel = (data && data.funnel) ? data.funnel : {};
      const toggle = document.getElementById('tsFunnelToggle');
      const badge = document.getElementById('tsFunnelBadge');
      const urlRow = document.getElementById('tsFunnelUrlRow');
      const urlText = document.getElementById('tsFunnelUrlText');
      const openLink = document.getElementById('tsFunnelOpenLink');
      const routerHint = document.getElementById('tsFunnelRouterIpHint');
      const radioRouter = document.getElementById('tsFunnelTargetRouter');
      const radioCustom = document.getElementById('tsFunnelTargetCustom');
      const protoHttps = document.getElementById('tsFunnelProtoHttps');
      const protoHttp = document.getElementById('tsFunnelProtoHttp');
      const protoTcp = document.getElementById('tsFunnelProtoTcp');
      const customPortToggle = document.getElementById('tsFunnelCustomPortToggle');
      const portEl = document.getElementById('tsFunnelPort');
      const hostEl = document.getElementById('tsFunnelTargetHost');
      const targetPortEl = document.getElementById('tsFunnelTargetPort');
      const subEl = document.getElementById('tsFunnelSub');

      const enabled = !!funnel.enabled;
      const active = !!funnel.active;
      const allowed = funnel.acl_capable !== undefined ? !!funnel.acl_capable : (funnel.allowed !== undefined ? !!funnel.allowed : true);
      const url = (funnel.public_url || funnel.url || '').trim();
      const routerIp = (funnel.router_ip || (data && data.lan_ip) || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '').trim();
      window._tsFunnelRouterIp = routerIp;
      window._tsFunnelPublicUrl = url;

      if (routerHint) routerHint.textContent = routerIp || 'Auto IP';

      if (toggle) {
        toggle.checked = enabled;
        toggle.disabled = !allowed && !enabled;
      }
      if (badge) {
        if (active && url) {
          badge.className = 'mn-pill mn-pill-mono mn-pill-ok';
          badge.textContent = 'LIVE';
        } else if (enabled && !active) {
          badge.className = 'mn-pill mn-pill-mono mn-pill-warn';
          badge.textContent = 'PENDING';
        } else if (!allowed) {
          badge.className = 'mn-pill mn-pill-mono mn-pill-danger';
          badge.textContent = 'ACL OFF';
        } else {
          badge.className = 'mn-pill mn-pill-mono mn-pill-neutral';
          badge.textContent = 'OFF';
        }
      }

      const proto = tsFunnelNormalizeProto(funnel.mode);
      if (protoHttps) protoHttps.checked = proto === 'https';
      if (protoHttp) protoHttp.checked = proto === 'http';
      if (protoTcp) protoTcp.checked = proto === 'tcp';

      const fPort = String(funnel.https_port || funnel.port || '443');
      const useCustomPort = funnel.custom_port !== undefined ? !!funnel.custom_port : (fPort !== '443');
      if (customPortToggle) customPortToggle.checked = useCustomPort;
      if (portEl) portEl.value = fPort;
      onTsFunnelCustomPortToggle(useCustomPort);

      const th = (funnel.target_host || routerIp || '').trim();
      const useCustomLan = funnel.custom_lan !== undefined ? !!funnel.custom_lan : (!!th && th !== routerIp && th !== '127.0.0.1');
      if (radioRouter) radioRouter.checked = !useCustomLan;
      if (radioCustom) radioCustom.checked = useCustomLan;
      if (hostEl) hostEl.value = useCustomLan ? th : routerIp;
      onTsFunnelTargetRadioChange();

      if (targetPortEl) {
        targetPortEl.value = funnel.target_port ? String(funnel.target_port) : (proto === 'http' ? '80' : '443');
      }

      const subRow = document.getElementById('tsFunnelSubdomainRow');
      const subInput = document.getElementById('tsFunnelSubdomainInput');
      const domSuffixEl = document.getElementById('tsFunnelDomainSuffix');
      const rawDns = String(funnel.dns_name || (data && data.dns_name) || '').replace(/\.$/, '');
      let curSub = String(funnel.subdomain || '').trim();
      let curSuffix = String(funnel.domain_suffix || '').trim();
      if (!curSuffix && rawDns.includes('.')) {
        const dotIdx = rawDns.indexOf('.');
        curSub = curSub || rawDns.slice(0, dotIdx);
        curSuffix = rawDns.slice(dotIdx);
      } else if (!curSuffix && data && data.tailnet) {
        const tn = String(data.tailnet).replace(/^\.+|\.+$/g, '');
        if (tn) curSuffix = `.${tn}`;
      }
      if (!curSub && data && data.hostname) {
        curSub = String(data.hostname).trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
      }
      if (subRow) {
        subRow.style.display = curSuffix ? 'flex' : 'none';
      }
      if (subInput && document.activeElement !== subInput) {
        subInput.value = curSub;
      }
      if (domSuffixEl && curSuffix) {
        domSuffixEl.textContent = curSuffix;
      }
      window._tsFunnelSubdomain = curSub;

      if (urlRow) {
        if (active && url) {
          urlRow.style.display = 'flex';
          if (urlText) urlText.textContent = url;
          if (openLink) {
            const safeFunnel = safeHttpUrl(url);
            if (safeFunnel) { openLink.href = safeFunnel; } else { openLink.removeAttribute('href'); }
          }
        } else {
          urlRow.style.display = 'none';
        }
      }

      if (subEl) {
        if (!allowed) {
          subEl.textContent = 'Enable funnel nodeAttr in Tailscale Admin ACL';
        } else if (funnel.error || funnel.last_error) {
          subEl.textContent = String(funnel.error || funnel.last_error);
        } else if (active) {
          subEl.textContent = `Active on port ${fPort}`;
        } else if (enabled) {
          subEl.textContent = 'Starting...';
        } else {
          subEl.textContent = 'Disabled';
        }
      }
    }

export async function saveTailscaleFunnelConfig(enabledOverride) {
      const toggle = document.getElementById('tsFunnelToggle');
      const enabled = (enabledOverride !== undefined) ? !!enabledOverride : !!(toggle && toggle.checked);
      const mode = tsFunnelSelectedProto();
      const customPort = !!document.getElementById('tsFunnelCustomPortToggle')?.checked;
      const port = customPort ? String(parseInt(document.getElementById('tsFunnelPort')?.value || '443', 10) || 443) : '443';
      const customLan = tsFunnelSelectedTargetMode() === 'custom';
      const routerIp = window._tsFunnelRouterIp || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '';
      const targetHost = customLan ? ((document.getElementById('tsFunnelTargetHost')?.value || '').trim()) : routerIp;
      const defaultPort = mode === 'http' ? 80 : 443;
      const targetPort = parseInt(document.getElementById('tsFunnelTargetPort')?.value || String(defaultPort), 10) || defaultPort;
      const subRowEl = document.getElementById('tsFunnelSubdomainRow');
      const subRaw = (subRowEl && subRowEl.style.display !== 'none')
        ? (document.getElementById('tsFunnelSubdomainInput')?.value || '').trim().toLowerCase()
        : '';
      if (subRaw && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(subRaw)) {
        showToast('Subdomain: letters, digits, hyphens only', 'error');
        return;
      }

      if (customLan && !targetHost) {
        showToast('Enter device IP address', 'error');
        return;
      }

      if (toggle) toggle.disabled = true;
      showToast(enabled ? 'Applying Tailscale Funnel...' : 'Disabling Tailscale Funnel...', 'info');
      try {
        const bodyPayload = {
          action: 'funnel_set',
          enabled,
          mode,
          custom_port: customPort,
          https_port: port,
          custom_lan: customLan,
          target_host: targetHost,
          target_port: targetPort
        };
        if (subRaw && subRaw !== (window._tsFunnelSubdomain || '')) {
          bodyPayload.subdomain = subRaw;
        }
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (data.funnel) renderTailscaleFunnelUI({ funnel: data.funnel });
          showToast(data.message || (enabled ? 'Tailscale Funnel is live' : 'Tailscale Funnel disabled'), 'success');
          if (typeof fetchTailscale === 'function') fetchTailscale();
        } else {
          showToast((data && data.message) || 'Failed to configure Tailscale Funnel', 'error');
          if (typeof fetchTailscale === 'function') fetchTailscale();
        }
      } catch (e) {
        console.error('saveTailscaleFunnelConfig error', e);
        showToast('Failed to reach Tailscale Funnel API', 'error');
      } finally {
        if (toggle) toggle.disabled = false;
      }
    }

export async function toggleTailscaleFunnel(checked) {
      await saveTailscaleFunnelConfig(!!checked);
    }

export function copyTailscaleFunnelUrl() {
      const url = window._tsFunnelPublicUrl || document.getElementById('tsFunnelUrlText')?.textContent || '';
      if (!url || url === '--') {
        showToast('Funnel URL not active yet', 'info');
        return;
      }
      copyTextToClipboard(url, 'Public Funnel URL copied');
    }

export async function runTailscaleNetcheck(alreadyOpen = false) {
      if (!alreadyOpen) {
        openSettingModal('ts_netcheck');
        return;
      }
      const box = document.getElementById('tsNetcheckModalBody');
      if (box) box.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-dim); font-family:var(--font-mono); font-size:12px;">Probing Tailscale DERP relays &amp; STUN NAT traversal...</div>';
      try {
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'netcheck' })
        });
        const d = await res.json();
        if (!res.ok || d.status !== 'ok') {
          if (box) box.innerHTML = `<div style="color:#ef4444; font-size:12px; font-family:var(--font-mono); padding:10px;">${escapeHtml(d.message || 'Netcheck failed')}</div>`;
          return;
        }
        const pref = d.preferred_region;
        const prefStr = pref ? `${(pref.code || '').toUpperCase()} (${pref.name}) · ${pref.latency_ms ?? '--'} ms` : `Region ${d.preferred_derp || '--'}`;
        const pill = (ok, yesLbl, noLbl) => `<span class="mn-pill ${ok ? 'mn-pill-good' : 'mn-pill-neutral'}">${escapeHtml(ok ? yesLbl : noLbl)}</span>`;
        const regs = Array.isArray(d.regions) ? d.regions : [];
        if (box) {
          box.innerHTML = `
            <div style="text-align:left; display:flex; flex-direction:column; gap:10px;">
              <div style="padding:10px 12px; border-radius:10px; background:var(--surface-sub, rgba(148,163,184,0.08)); border:1px solid var(--border-color, rgba(148,163,184,0.2));">
                <div style="font-size:10.5px; color:var(--text-dim); font-weight:700; text-transform:uppercase;">Nearest DERP Relay</div>
                <div style="font-size:14px; font-weight:800; color:var(--text-main); margin-top:2px;">${escapeHtml(prefStr)}</div>
                <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
                  ${pill(d.udp, 'UDP OK', 'No UDP')}
                  ${pill(d.ipv4, 'IPv4 Direct', 'No IPv4')}
                  ${pill(d.ipv6, 'IPv6 Direct', 'No IPv6')}
                  ${pill(!d.mapping_varies, 'Easy NAT', 'Hard NAT')}
                </div>
                ${d.global_v4 || d.global_v6 ? `<div style="font-size:11px; color:var(--text-dim); font-family:var(--font-mono); margin-top:8px;">${d.global_v4 ? 'v4: ' + escapeHtml(d.global_v4) : ''}${d.global_v4 && d.global_v6 ? ' • ' : ''}${d.global_v6 ? 'v6: ' + escapeHtml(d.global_v6) : ''}</div>` : ''}
              </div>
              <div style="font-size:10.5px; color:var(--text-dim); font-weight:700; text-transform:uppercase;">Lowest Latency Relays</div>
              <div style="max-height:200px; overflow-y:auto; display:flex; flex-direction:column; gap:4px;">
                ${regs.map(r => `
                  <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; border-radius:8px; border:1px solid var(--border-color, rgba(148,163,184,0.16)); font-size:12px;">
                    <span style="font-weight:600; color:var(--text-main);">${escapeHtml((r.code || '').toUpperCase())} <span style="color:var(--text-dim); font-weight:400;">· ${escapeHtml(r.name)}</span></span>
                    <span class="mn-pill mn-pill-mono ${r.latency_ms < 80 ? 'mn-pill-good' : (r.latency_ms < 180 ? 'mn-pill-fair' : 'mn-pill-neutral')}">${r.latency_ms} ms</span>
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }
      } catch (e) {
        if (box) box.innerHTML = `<div style="color:#ef4444; font-size:12px;">Netcheck error: ${escapeHtml(e.message)}</div>`;
      }
    }

export async function pingTailscalePeer(target, name) {
      if (!target) return;
      showToast(`Pinging ${name || target} via Tailscale...`, 'info');
      try {
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'ping', target })
        });
        const d = await res.json();
        const firstLine = String(d.output || '').split('\n').map(s => s.trim()).filter(Boolean).pop() || d.message || 'No response';
        showToast(`${name || target}: ${firstLine}`, d.status === 'ok' ? 'success' : 'error', 5000);
      } catch (e) {
        showToast(`Ping failed: ${e.message}`, 'error');
      }
    }

export async function reauthTailscale() {
      if (!(await customConfirm('Generate a fresh authentication link to switch Tailscale account or refresh node key?', 'Re-Authenticate Tailscale', 'Continue', false))) return;
      try {
        const res = await apiFetch('/cgi-bin/tailscale', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reauth' })
        });
        const d = await res.json();
        if (d.status !== 'ok') {
          showToast(d.message || 'Re-auth failed', 'error');
          return;
        }
        showToast('Generating fresh login link...', 'info');
        const token = ++S.tailscaleLoginPollToken;
        S.tailscaleLoginPollCount = 0;
        clearTimeout(S.tailscaleLoginPollTimer);
        S.tailscaleLoginPollTimer = setTimeout(() => checkTailscaleAuthUrl(token), 1200);
      } catch (e) {
        showToast(`Re-auth failed: ${e.message}`, 'error');
      }
    }

export async function fetchSmbConfig() {
      try {
        const res = await apiFetch('/cgi-bin/smb_config');
        const data = await res.json();
        if (data.status === 'ok') {
          const isUp = !!(data.running !== undefined ? data.running : data.smb_running);
          const userEl = document.getElementById('smbUsernameInput');
          if (userEl && data.username) userEl.value = data.username;

          const badge = document.getElementById('smbStatusBadge');
          if (badge) {
            if (isUp) {
              badge.className = 'card-badge emerald';
              badge.innerText = 'ONLINE (' + (data.mounted ? (data.device || 'MOUNTED') : 'READY') + ')';
            } else {
              badge.className = 'card-badge';
              badge.innerText = 'STOPPED';
            }
          }

          const toggleBtn = document.getElementById('btnToggleSmbSettings');
          if (toggleBtn) {
            toggleBtn.innerText = isUp ? 'STOP SMB' : 'START SMB';
            toggleBtn.className = isUp ? 'mh-btn btn-ghost' : 'mh-btn';
          }
          const devEl = document.getElementById('smbDevState');
          if (devEl) devEl.innerText = data.mounted ? (data.device || 'Mounted') : 'No drive mounted';

          const capEl = document.getElementById('smbTotalSpace');
          if (capEl) capEl.innerText = data.total_space || '--';

          const freeEl = document.getElementById('smbFreeSpace');
          if (freeEl) freeEl.innerText = data.free_space || '--';

          const pathEl = document.getElementById('smbMountPath');
          if (pathEl) pathEl.innerText = data.share_path || '/mnt/storage';

          const devStateEl = document.getElementById('smbDevState');
          const devTitleEl = document.getElementById('smbDevTitle');
          const capBadge = document.getElementById('smbCapacityBadge');
          const drives = Array.isArray(data.drives) ? data.drives : [];
          if (devStateEl) {
            if (data.mounted) {
              const rawFs = String(data.fs_type || (drives[0] && drives[0].fs) || '').trim().toUpperCase();
              if (drives.length > 1) {
                if (devTitleEl) devTitleEl.textContent = `${drives.length} USB Drives Connected`;
                devStateEl.textContent = drives.map(d => '/' + (d.partition || 'usb')).join(', ');
                if (capBadge) capBadge.textContent = '';
              } else {
                const d0 = drives[0] || {};
                const part = d0.partition || String(data.device || 'sda').replace(/^\/dev\//, '');
                if (devTitleEl) devTitleEl.textContent = d0.label ? `${d0.label} (/${part})` : `/${part}`;
                devStateEl.textContent = `${rawFs && rawFs !== '--' ? rawFs + ' • ' : ''}${data.free_space || '--'} free of ${data.total_space || '--'}`;
                if (capBadge) capBadge.textContent = data.total_space || '--';
              }
            } else {
              if (devTitleEl) devTitleEl.textContent = 'Connected USB';
              devStateEl.textContent = 'No USB Pendrive or SSD detected';
              if (capBadge) capBadge.textContent = '--';
            }
          }
          const extraList = document.getElementById('smbExtraDrivesList');
          if (extraList) {
            if (drives.length > 1) {
              extraList.style.display = 'flex';
              extraList.innerHTML = drives.map(d => {
                const dFs = String(d.fs || '').trim().toUpperCase();
                const part = d.partition || 'usb';
                const lbl = d.label && d.label !== part ? `${d.label} (/${part})` : `/${part}`;
                const subParts = [dFs && dFs !== 'UNKNOWN' ? dFs : '', `${d.free_space || '--'} free of ${d.total_space || '--'}`].filter(Boolean).join(' • ');
                return `
                  <div class="setting-row-item">
                    <div style="display:flex; align-items:center; gap:10px; min-width:0; flex:1;">
                      <div style="width:28px; height:28px; border-radius:8px; background:rgba(16,185,129,0.1); color:#10b981; display:flex; align-items:center; justify-content:center; flex-shrink:0;" aria-hidden="true">
                        <svg viewBox="0 0 24 24" style="width:15px; height:15px; fill:none; stroke:currentColor; stroke-width:2;"><rect x="7" y="8" width="10" height="12" rx="2"/><path d="M9 8V4h6v4"/></svg>
                      </div>
                      <div class="setting-label-col">
                        <span class="setting-label-bold" style="font-size:13px;">${escapeHtml(lbl)}</span>
                        <span class="setting-label-sub">${escapeHtml(subParts)}</span>
                      </div>
                    </div>
                  </div>
                `;
              }).join('');
            } else {
              extraList.style.display = 'none';
              extraList.innerHTML = '';
            }
          }
          const shareAddrEl = document.getElementById('smbShareAddressText');
          if (shareAddrEl) {
            const ip = data.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || window.location.hostname || '10.0.0.1';
            const shareName = data.share_name || 'Pendrive';
            shareAddrEl.textContent = data.share_url || `smb://${ip}/${shareName}`;
          }
          window._smbConfigCache = data;
          const activePass = (data.password !== undefined && data.password !== '') ? data.password : (!data.is_custom_pass && data.default_key ? data.default_key : '');
          const smbUserInput = document.getElementById('smbUsernameInput');
          if (smbUserInput) smbUserInput.value = data.username || 'maxnet';
          const smbPassInput = document.getElementById('smbPasswordInput');
          if (smbPassInput) smbPassInput.value = activePass;
          const smbInlineUser = document.getElementById('smbInlineUserInput');
          if (smbInlineUser && document.activeElement !== smbInlineUser) smbInlineUser.value = data.username || 'maxnet';
          const smbInlinePass = document.getElementById('smbInlinePassInput');
          if (smbInlinePass && document.activeElement !== smbInlinePass) smbInlinePass.value = activePass;
          const guestToggle = document.getElementById('smbGuestToggle');
          if (guestToggle && data.guest_ok !== undefined) guestToggle.checked = !!data.guest_ok;
          const autoMountToggle = document.getElementById('smbAutoMountToggle');
          if (autoMountToggle && data.auto_mount !== undefined) autoMountToggle.checked = !!data.auto_mount;
          const userDescEl = document.getElementById('disp_smb_user_desc');
          if (userDescEl) {
            userDescEl.textContent = data.guest_ok
              ? `Guest Access Enabled • User "${data.username || 'maxnet'}"`
              : `User "${data.username || 'maxnet'}" • Expand to view or edit`;
          }
          const masterToggle = document.getElementById('smbMasterToggle');
          if (masterToggle) masterToggle.checked = isUp;
        }
      } catch (e) {
        console.error('fetchSmbConfig error', e);
      }
    }

export async function toggleSmbService(arg) {
      let enabled;
      if (typeof arg === 'boolean') {
        enabled = arg;
      } else if (arg && typeof arg === 'object' && arg.target) {
        if (arg.stopPropagation) arg.stopPropagation();
        if (arg.target.type === 'checkbox') {
          enabled = !!arg.target.checked;
        } else {
          const m = document.getElementById('smbMasterToggle');
          enabled = m ? !m.checked : true;
        }
      } else {
        const m = document.getElementById('smbMasterToggle');
        enabled = m ? !m.checked : true;
      }
      showToast(enabled ? 'Starting Samba 4 service...' : 'Stopping Samba service...', 'info');
      try {
        const res = await apiFetch('/cgi-bin/smb_config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle', enable: enabled })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || data.status === 'error') {
          const masterToggle = document.getElementById('smbMasterToggle');
          if (masterToggle) masterToggle.checked = !enabled;
          showToast((data && data.message) || `Failed to toggle SMB (HTTP ${res.status})`, 'error');
          fetchSmbConfig();
          return;
        }
        const isUp = !!(data.running !== undefined ? data.running : data.smb_running);
        showToast(data.message || (isUp ? 'Samba service running' : 'Samba service stopped'), 'success');
        fetchSmbConfig();
        if (typeof fetchData === 'function') fetchData();
      } catch (e) {
        const masterToggle = document.getElementById('smbMasterToggle');
        if (masterToggle) masterToggle.checked = !enabled;
        showToast('Failed to toggle SMB: ' + e.message, 'error');
      }
    }

export async function saveSmbGuestSetting(enabled) {
      try {
        const res = await apiFetch('/cgi-bin/smb_config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_guest', guest_ok: !!enabled })
        });
        const d = await res.json();
        showToast(d.message || (enabled ? 'Guest access enabled' : 'Guest access disabled'), d.status === 'ok' ? 'success' : 'error');
        await Promise.all([fetchSmbConfig(), loadDufsConfig()]);
      } catch (e) {
        showToast('Failed to update guest policy: ' + e.message, 'error');
        await Promise.all([fetchSmbConfig(), loadDufsConfig()]);
      }
    }

export async function saveSmbAutoMount(enabled) {
      try {
        const res = await apiFetch('/cgi-bin/smb_config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_automount', auto_mount: !!enabled })
        });
        const d = await res.json();
        showToast(d.message || (enabled ? 'Auto-mount enabled' : 'Auto-mount disabled'), d.status === 'ok' ? 'success' : 'error');
        await fetchSmbConfig();
      } catch (e) {
        showToast('Failed to update auto-mount: ' + e.message, 'error');
        await fetchSmbConfig();
      }
    }

export function onSmbCredsExpandOpen() {
      const sc = window._smbConfigCache || {};
      const activePass = (sc.password !== undefined && sc.password !== '') ? sc.password : (!sc.is_custom_pass && sc.default_key ? sc.default_key : '');
      const uEl = document.getElementById('smbInlineUserInput');
      const pEl = document.getElementById('smbInlinePassInput');
      if (uEl) uEl.value = sc.username || document.getElementById('smbUsernameInput')?.value || 'maxnet';
      if (pEl) pEl.value = activePass || document.getElementById('smbPasswordInput')?.value || '';
    }

export function copySmbPassword() {
      const sc = window._smbConfigCache || {};
      const pass = document.getElementById('smbInlinePassInput')?.value
        || sc.password
        || (!sc.is_custom_pass ? sc.default_key : '')
        || document.getElementById('smbPasswordInput')?.value
        || '';
      if (!pass) {
        if (typeof showToast === 'function') showToast('Save a Samba password first', 'info');
        return;
      }
      copyTextToClipboard(pass, 'Samba password copied');
    }

export async function saveSmbCredentials() {
      const inlineUserEl = document.getElementById('dufsInlineUserInput') || document.getElementById('smbInlineUserInput');
      const inlinePassEl = document.getElementById('dufsInlinePassInput') || document.getElementById('smbInlinePassInput');
      const hiddenUserEl = document.getElementById('smbUsernameInput');
      const hiddenPassEl = document.getElementById('smbPasswordInput');
      const statusEl = document.getElementById('smbActionStatus');
      const user = (inlineUserEl?.value || hiddenUserEl?.value || '').trim();
      const pass = inlinePassEl ? inlinePassEl.value : (hiddenPassEl ? hiddenPassEl.value : '');

      if (!user || !pass) {
        if (statusEl) {
          statusEl.style.color = '#ef4444';
          statusEl.innerText = 'Please specify both username and password';
        }
        return;
      }

      if (statusEl) {
        statusEl.style.color = 'var(--text-dim)';
        statusEl.innerText = 'Saving credentials...';
      }

      try {
        const res = await apiFetch('/cgi-bin/smb_config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set', username: user, password: pass })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          const savedPass = data.password || pass;
          if (hiddenUserEl) hiddenUserEl.value = user;
          if (hiddenPassEl) hiddenPassEl.value = savedPass;
          if (inlineUserEl) inlineUserEl.value = user;
          if (inlinePassEl) inlinePassEl.value = savedPass;
          if (statusEl) {
            statusEl.style.color = '#10b981';
            statusEl.innerText = data.message || 'Credentials saved and Samba restarted';
          }
          if (typeof showToast === 'function') showToast('Samba credentials updated', 'success');
        } else {
          if (statusEl) {
            statusEl.style.color = '#ef4444';
            statusEl.innerText = data.message || 'Failed to update Samba credentials';
          }
          if (typeof showToast === 'function') showToast(data.message || 'Failed to update Samba credentials', 'error');
        }
        await Promise.all([fetchSmbConfig(), loadDufsConfig()]);
      } catch (e) {
        if (statusEl) {
          statusEl.style.color = '#ef4444';
          statusEl.innerText = 'Update failed: ' + e.message;
        }
      }
    }

export async function resetSmbDefaultPassword() {
      try {
        const res = await apiFetch('/cgi-bin/smb_config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reset_default' })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          const statusEl = document.getElementById('smbActionStatus');
          if (statusEl) {
            statusEl.style.color = '#10b981';
            statusEl.innerText = data.message || 'Storage credentials reset to default';
          }
          if (typeof showToast === 'function') showToast(data.message || 'Storage credentials reset to default', 'success');
          await Promise.all([fetchSmbConfig(), loadDufsConfig()]);
        } else {
          if (typeof showToast === 'function') showToast(data?.message || 'Failed to reset credentials', 'error');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Reset failed: ' + e.message, 'error');
      }
    }

export function copySmbPath(type) {
      const displayed = (document.getElementById('smbShareAddressText')?.textContent || '').trim();
      const ip = (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || window.location.hostname || '10.0.0.1';
      const path = (displayed && displayed.startsWith('smb://')) ? displayed : `smb://${ip}/Pendrive`;
      copyTextToClipboard(path, `Copied ${path}`);
    }

export function fallbackCopyText(text, msg) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        if (typeof showToast === 'function') showToast(msg || 'Copied to clipboard', 'success');
      } catch (e) {}
    }

export function onSelectMultiLinkSlot(slotNum) {
      switchTab('settings');
      toggleAccordion('acc-adb-device');
      const dropdown = document.getElementById('adbDeviceDropdown');
      if (dropdown && dropdown.options.length > 0) {
        fetchDeviceTelemetry();
      }
    }

export async function changeAdminPassword() {
      const oldP = (document.getElementById('oldPasswordInput')?.value || '').trim();
      const newP = (document.getElementById('newPasswordInput')?.value || '').trim();
      const confP = (document.getElementById('confirmPasswordInput')?.value || '').trim();

      if (!newP) {
        showToast('Please enter a new password.', 'error');
        return;
      }
      if (window._rootHasPassword === true && !oldP) {
        showToast('Please enter your current administrator password.', 'error');
        return;
      }
      if (newP !== confP) {
        showToast('New password and confirmation do not match.', 'error');
        return;
      }
      if (newP.length < 8) {
        showToast('Password must be at least 8 characters long.', 'error');
        return;
      }

      try {
        const res = await apiFetch('/cgi-bin/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'change_password', user: 'root', old_pass: oldP, new_pass: newP })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          window._rootHasPassword = true;
          showToast('Root administrator password updated successfully!', 'success');
          if (typeof closeSettingModal === 'function') closeSettingModal();
        } else {
          showToast('Error updating password: ' + (data.message || 'Invalid current password.'), 'error');
        }
      } catch (e) {
        showToast('Network request failed: ' + e.message, 'error');
      }
    }

export function initVpnSuite() {
  S._cfState = { installed: false, running: false, enabled: false, mode: 'token', protocol: 'auto', edge_ip_version: 'auto', has_token: false, token_hint: '', quick_target: 'http://127.0.0.1:8080', quick_url: '', version: '' };
  S._v2rayState = { installed: false, running: false, mode: 'off', version: '', detected_host: '', client: { protocol: 'vless', address: '', port: 443, id: '', security: 'tls', sni: '', network: 'ws', path: '/', lan_proxy: false }, server: { protocol: 'vless', port: 8443, uuid: '', network: 'ws', path: '/maxnet-ws', host: '', remarks: 'MAXNET-Router' } };
  S._v2rayCamStream = null;
  S._v2rayCamTimer = null;
  S._cfPollTimer = null;
  S._cfPollInflight = false;
  S._v2rayPendingClientSetup = false;
  S._v2rayIpCheckInflight = false;
  S._v2raySelectedMode = (() => {
        try {
          const saved = localStorage.getItem('maxnet_v2ray_last_mode');
          return saved === 'server' ? 'server' : 'client';
        } catch (e) { return 'client'; }
      })();
  S._v2raySubFilter = 'all';
  S._v2raySubNodes = [];
  S._tsInflightFetch = null;
  S.tailscaleLoginPollToken = 0;
  S.tailscaleLoginPollCount = 0;
  S.tailscaleLoginPollTimer = null;
}
