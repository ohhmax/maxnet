// MAXNET Router OS — Storage, Dufs & Samba
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { generateQrSvg } from '../core/qr.js';
import { apiFetch, safeHttpUrl } from './01-core-auth.js';
import { fetchSmbConfig } from './17-vpn-suite.js';
import { customConfirm, showToast } from './18-firmware-backup.js';
import { copyTextToClipboard, escapeHtml } from './21-wifi-radar-webui.js';

export function toggleStorageExpandPanel(panelId, chevronId, onOpenCb) {
      const panel = document.getElementById(panelId);
      if (!panel) return;
      const isClosed = panel.style.display === 'none' || panel.style.display === '';
      panel.style.display = isClosed ? 'flex' : 'none';
      const chev = chevronId ? document.getElementById(chevronId) : null;
      if (chev) chev.classList.toggle('expanded', isClosed);
      if (isClosed && typeof onOpenCb === 'function') onOpenCb();
    }

export function toggleSecretInputEye(inputId, btn) {
      const el = document.getElementById(inputId);
      if (!el) return;
      const show = el.type === 'password';
      el.type = show ? 'text' : 'password';
      if (btn) {
        btn.title = show ? 'Hide Password' : 'Show Password';
        btn.innerHTML = show
          ? '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
          : '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
      }
    }

export function toggleModalSecretVisibility(inputId, btn) {
      const el = document.getElementById(inputId);
      if (!el) return;
      const toText = el.type === 'password';
      el.type = toText ? 'text' : 'password';
      if (btn) btn.textContent = toText ? 'Hide' : 'Show';
    }

export function copyModalSecretValue(inputId, msg) {
      const el = document.getElementById(inputId);
      const val = el ? String(el.value || '') : '';
      if (!val) {
        if (typeof showToast === 'function') showToast('Nothing to copy yet', 'info');
        return;
      }
      copyTextToClipboard(val, msg || 'Copied to clipboard');
    }

export function updateDufsPermSummary(allowUp, allowDel) {
      const dispPerm = document.getElementById('disp_dufs_permissions');
      if (!dispPerm) return;
      const parts = ['Read'];
      if (allowUp) parts.push('Write');
      if (allowDel) parts.push('Delete');
      dispPerm.textContent = parts.length === 1 ? 'Read-Only' : parts.join(' \u2022 ');
    }

export function onDufsPermCheckboxChange() {
      const writeChk = document.getElementById('dufsPermWriteChk');
      const delChk = document.getElementById('dufsPermDeleteChk');
      const allowUp = writeChk ? !!writeChk.checked : true;
      const allowDel = delChk ? !!delChk.checked : true;
      if (document.getElementById('dufsAllowUpload')) document.getElementById('dufsAllowUpload').value = allowUp ? 'true' : 'false';
      if (document.getElementById('dufsAllowDelete')) document.getElementById('dufsAllowDelete').value = allowDel ? 'true' : 'false';
      updateDufsPermSummary(allowUp, allowDel);
      saveDufsConfig({ allow_upload: allowUp, allow_delete: allowDel });
    }

export function renderDufsUsbPathPresets(drives) {
      const wrap = document.getElementById('dufsUsbPathPresets');
      if (!wrap) return;
      const btns = [
        `<button type="button" class="dns-preset-pill" onclick="selectDufsPathInlinePreset('/mnt/storage')">All USB (/mnt/storage)</button>`
      ];
      const seen = new Set(['/mnt/storage']);
      if (Array.isArray(drives)) {
        drives.forEach(d => {
          const mnt = String(d && d.mount || '').trim();
          if (!mnt || seen.has(mnt) || !mnt.startsWith('/mnt/storage/')) return;
          seen.add(mnt);
          const part = String(d.partition || mnt.split('/').pop() || 'USB').trim();
          const lbl = String(d.volume_label || d.label || '').trim();
          const disp = (lbl && lbl !== part) ? `${part} (${lbl})` : part;
          const fs = d.fs ? ` \u2022 ${String(d.fs).toUpperCase()}` : '';
          btns.push(`<button type="button" class="dns-preset-pill" data-mnt="${escapeHtml(mnt)}" onclick="selectDufsPathInlinePreset(this.dataset.mnt)">/${escapeHtml(disp)}${escapeHtml(fs)}</button>`);
        });
      }
      wrap.innerHTML = btns.join('');
    }

export async function loadDufsConfig() {
      try {
        const res = await apiFetch('/cgi-bin/device?action=dufs_get');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.status === 'ok') {
          window._dufsConfigCache = data;
          const port = 5000;
          const rawPath = data.path || '/mnt/storage';
          const path = isAllowedUsbPathUi(rawPath) ? rawPath : '/mnt/storage';
          const allowUp = data.allow_upload !== false;
          const allowDel = data.allow_delete !== false;
          const user = data.user || '';
          const pass = data.pass || '';
          const hasAuth = !!data.has_auth;

          if (document.getElementById('dufsPortInput')) document.getElementById('dufsPortInput').value = port;
          if (document.getElementById('dufsPathInput')) document.getElementById('dufsPathInput').value = path;
          if (document.getElementById('dufsAllowUpload')) document.getElementById('dufsAllowUpload').value = allowUp ? 'true' : 'false';
          if (document.getElementById('dufsAllowDelete')) document.getElementById('dufsAllowDelete').value = allowDel ? 'true' : 'false';
          if (document.getElementById('dufsUserInput')) document.getElementById('dufsUserInput').value = user;
          if (document.getElementById('dufsPassInput')) document.getElementById('dufsPassInput').value = pass;

          const writeChk = document.getElementById('dufsPermWriteChk');
          if (writeChk) writeChk.checked = allowUp;
          const delChk = document.getElementById('dufsPermDeleteChk');
          if (delChk) delChk.checked = allowDel;
          updateDufsPermSummary(allowUp, allowDel);

          renderDufsUsbPathPresets(data.drives || (window._smbConfigCache && window._smbConfigCache.drives) || []);

          const inlinePathEl = document.getElementById('dufsInlinePathInput');
          if (inlinePathEl && document.activeElement !== inlinePathEl) {
            inlinePathEl.value = path;
            onDufsPathInlineChange(path);
          }
          const inlineUserEl = document.getElementById('dufsInlineUserInput');
          if (inlineUserEl && document.activeElement !== inlineUserEl) {
            inlineUserEl.value = user || 'maxnet';
          }
          const inlinePassEl = document.getElementById('dufsInlinePassInput');
          if (inlinePassEl && document.activeElement !== inlinePassEl) {
            inlinePassEl.value = pass;
          }

          const dispPath = document.getElementById('disp_dufs_path');
          if (dispPath) {
            dispPath.textContent = data.custom_path
              ? `${path} (USB Drive)`
              : `${data.mount_path || path} (Auto USB)`;
          }

          const dispAuth = document.getElementById('disp_dufs_auth');
          if (dispAuth) {
            if (data.allow_open) {
              dispAuth.textContent = `${user || 'maxnet'} \u2022 Guest Open (Personal Cloud & Samba)`;
            } else {
              dispAuth.textContent = hasAuth
                ? `${user || 'maxnet'} \u2022 Protected (Personal Cloud & Samba)`
                : 'Open Access';
            }
          }
          const guestToggle = document.getElementById('smbGuestToggle');
          if (guestToggle && data.allow_open !== undefined) guestToggle.checked = !!data.allow_open;

          const host = window.location.hostname || data.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '';
          const hostFmt = String(host).includes(':') && !String(host).startsWith('[') ? `[${host}]` : host;
          const dufsScheme = ((data.url && String(data.url).startsWith('https://')) || window.location.protocol === 'https:') ? 'https' : 'http';
          const locPort = String(window.location.port || '');
          const webdavUrl = (locPort === String(port)) ? `${window.location.origin}/` : (hostFmt ? `${dufsScheme}://${hostFmt}:${port}/` : (data.url || '/'));
          const quickLoginUrl = (hasAuth && data.quick_token && !data.allow_open && hostFmt)
            ? `${webdavUrl.replace(/\/$/, '')}/_auth/quick?t=${encodeURIComponent(data.quick_token)}`
            : webdavUrl;
          const directAuthUrl = (hasAuth && user && pass && hostFmt)
            ? `${dufsScheme}://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${hostFmt}:${port}/`
            : webdavUrl;
          window._dufsQuickLoginUrl = quickLoginUrl;
          window._dufsUrlWithCreds = directAuthUrl;
          window._dufsPlainUrl = webdavUrl;

          renderStorageAccessEndpoints(data, port, dufsScheme, hasAuth);

          const isEnabled = !!data.enabled;
          const isRunning = data.running !== undefined ? !!data.running : isEnabled;
          const dufsToggle = document.getElementById('dufsMasterToggle');
          if (dufsToggle) dufsToggle.checked = isEnabled && isRunning;

          const subBanner = document.getElementById('dufsServiceSub');
          if (subBanner) {
            if (isEnabled && isRunning) {
              subBanner.textContent = `Live :${port}${data.allow_open ? ' (Guest Open)' : ''}`;
            } else if (isEnabled && !isRunning) {
              subBanner.textContent = data.mounted === false ? 'Waiting for USB storage' : 'Stopped';
            } else {
              subBanner.textContent = `Off (Port ${port})`;
            }
          }
        }
      } catch (e) {
        console.warn('loadDufsConfig error:', e);
      }
    }

export function openDufsPortal() {
      const cfg = window._dufsConfigCache || {};
      const selEp = getSelectedDufsEndpoint();
      const host = window.location.hostname || cfg.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '';
      const hostFmt = String(host).includes(':') && !String(host).startsWith('[') ? `[${host}]` : host;
      const dufsScheme = ((cfg.url && String(cfg.url).startsWith('https://')) || window.location.protocol === 'https:') ? 'https' : 'http';
      const port = Number(cfg.port) > 0 ? Number(cfg.port) : 5000;
      const plainUrl = hostFmt ? `${dufsScheme}://${hostFmt}:${port}/` : '/';
      const rawTargetUrl = (selEp && (selEp.openUrl || selEp.url)) || window._dufsQuickLoginUrl || cfg.quick_login_url || plainUrl;
      const targetUrl = safeHttpUrl(rawTargetUrl) || plainUrl;
      if (cfg.running === false && !cfg.enabled) {
        if (typeof customConfirm === 'function') {
          customConfirm(
            `Dufs Port ${port} explorer is stopped. Start the service now and open ${targetUrl}?`,
            'Start Dufs Explorer',
            'Start Service'
          ).then(async (ok) => {
            if (!ok) return;
            await toggleDufsService(true);
            const w = targetUrl ? window.open(targetUrl, '_blank', 'noopener,noreferrer') : null;
            if (!w && typeof showToast === 'function') {
              showToast(`Dufs started — open ${targetUrl}`, 'success');
            }
          });
          return;
        }
      }
      if (targetUrl) window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }

export async function toggleDufsService(enabled) {
      if (typeof showToast === 'function') {
        showToast(enabled ? 'Starting Dufs WebDAV service...' : 'Stopping Dufs WebDAV service...', 'info');
      }
      try {
        const res = await apiFetch('/cgi-bin/device?action=dufs_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !!enabled, port: 5000 })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (typeof showToast === 'function') {
            showToast(enabled ? 'Dufs WebDAV service started' : 'Dufs WebDAV service stopped', 'success');
          }
        } else {
          if (typeof showToast === 'function') showToast(data?.message || 'Failed to update Dufs state', 'error');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error toggling Dufs: ' + e.message, 'error');
      }
      await loadDufsConfig();
    }

export async function saveDufsConfig(extraPayload = null) {
      const port = 5000;
      const path = (document.getElementById('dufsPathInput')?.value || '/mnt/storage').trim();
      const allow_upload = document.getElementById('dufsAllowUpload')?.value === 'true';
      const allow_delete = document.getElementById('dufsAllowDelete')?.value === 'true';
      const payload = { port, path, allow_upload, allow_delete };
      if (extraPayload && typeof extraPayload === 'object') {
        Object.assign(payload, extraPayload);
      }

      try {
        const res = await apiFetch('/cgi-bin/device?action=dufs_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (typeof showToast === 'function') showToast('Storage settings synced for Personal Cloud & Samba', 'success');
          await Promise.all([loadDufsConfig(), fetchSmbConfig()]);
        } else {
          if (typeof showToast === 'function') showToast(data?.message || 'Failed to save storage settings', 'error');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error saving storage settings: ' + e.message, 'error');
      }
    }

export function isAllowedUsbPathUi(p) {
      const c = String(p || '').trim().replace(/\/+$/, '');
      return c === '/mnt/storage' || c.startsWith('/mnt/storage/');
    }

export function isRiskyRouterPathUi(p) {
      return !isAllowedUsbPathUi(p);
    }

export function onDufsPathExpandOpen() {
      const cfg = window._dufsConfigCache || {};
      const raw = (document.getElementById('dufsPathInput')?.value || cfg.path || '/mnt/storage') || '/mnt/storage';
      const curPath = isAllowedUsbPathUi(raw) ? raw : '/mnt/storage';
      const inp = document.getElementById('dufsInlinePathInput');
      if (inp) inp.value = curPath;
      renderDufsUsbPathPresets(cfg.drives || (window._smbConfigCache && window._smbConfigCache.drives) || []);
      onDufsPathInlineChange(curPath);
    }

export function onDufsPathInlineChange(val) {
      const err = document.getElementById('dufsInlinePathErr');
      if (err) err.style.display = isAllowedUsbPathUi(val) ? 'none' : 'block';
    }

export function selectDufsPathInlinePreset(path) {
      const inp = document.getElementById('dufsInlinePathInput');
      if (inp) {
        inp.value = path;
        onDufsPathInlineChange(path);
      }
    }

export async function saveInlineDufsPath() {
      let path = (document.getElementById('dufsInlinePathInput')?.value || '/mnt/storage').trim();
      if (path.length > 1) path = path.replace(/\/+$/, '');
      if (!isAllowedUsbPathUi(path)) {
        if (typeof showToast === 'function') showToast('Only USB storage paths (/mnt/storage or /mnt/storage/<dev>) are allowed', 'error');
        onDufsPathInlineChange(path);
        return;
      }
      if (document.getElementById('dufsPathInput')) document.getElementById('dufsPathInput').value = path;
      await saveDufsConfig({ path, custom_path: (path !== '/mnt/storage') });
    }

export function onDufsPathModalChange(val) {
      onDufsPathInlineChange(val);
    }

export function selectDufsPathPreset(path) {
      selectDufsPathInlinePreset(path);
    }

export function onDufsCredsExpandOpen() {
      const cfg = window._dufsConfigCache || {};
      const uEl = document.getElementById('dufsInlineUserInput');
      const pEl = document.getElementById('dufsInlinePassInput');
      if (uEl) uEl.value = cfg.user || document.getElementById('dufsUserInput')?.value || 'maxnet';
      if (pEl) pEl.value = cfg.pass || document.getElementById('dufsPassInput')?.value || '';
    }

export async function saveInlineDufsAuth() {
      const user = (document.getElementById('dufsInlineUserInput')?.value || '').trim();
      const pass = (document.getElementById('dufsInlinePassInput')?.value || '').trim();
      if (!user && !pass) {
        await disableDufsAuth();
        return;
      }
      if (!user || !pass) {
        if (typeof showToast === 'function') showToast('Both username and password are required', 'error');
        return;
      }
      if (document.getElementById('dufsUserInput')) document.getElementById('dufsUserInput').value = user;
      if (document.getElementById('dufsPassInput')) document.getElementById('dufsPassInput').value = pass;
      await saveDufsConfig({ auth_action: 'set', user, pass });
    }

export function copyDufsPassword() {
      const inlinePass = document.getElementById('dufsInlinePassInput')?.value;
      const cfg = window._dufsConfigCache || {};
      const pass = inlinePass || cfg.pass || document.getElementById('dufsPassInput')?.value || '';
      if (!pass) {
        if (typeof showToast === 'function') showToast('Dufs password is not set (Open Access active)', 'info');
        return;
      }
      copyTextToClipboard(pass, 'Dufs password copied');
    }

export function applyStorageProbeDots(probeRes) {
      if (!probeRes || probeRes.status !== 'ok') return;
      const setDot = (key, ok, titleTxt) => {
        document.querySelectorAll(`[data-pub-dot="${key}"]`).forEach((dot) => {
          dot.classList.remove('is-probing', 'is-online', 'is-offline');
          dot.classList.add(ok ? 'is-online' : 'is-offline');
          dot.title = titleTxt;
          dot.setAttribute('aria-label', titleTxt);
        });
      };
      setDot('ipv6', !!probeRes.ipv6_ok, probeRes.ipv6_ok ? 'Reachable on IPv6' : (probeRes.ipv6_reason || 'IPv6 unreachable'));
      setDot('funnel', !!probeRes.funnel_ok, probeRes.funnel_ok ? 'Tailscale Funnel live' : `Funnel unreachable (HTTP ${probeRes.funnel_http || '000'})`);
      setDot('cf', !!probeRes.cf_ok, probeRes.cf_ok ? 'Cloudflare Tunnel reachable' : `Cloudflare unreachable (HTTP ${probeRes.cf_http || '000'})`);
    }

export async function probeStoragePublicEndpoints(force = false) {
      const hasPubDots = !!document.querySelector('[data-pub-dot]');
      if (!hasPubDots) return;
      const now = Date.now();
      if (!force && S._storageProbeCache && (now - S._storageProbeLastMs) < 12000) {
        applyStorageProbeDots(S._storageProbeCache);
        return;
      }
      if (S._storageProbeInflight) return;
      S._storageProbeInflight = true;
      try {
        const res = await apiFetch('/cgi-bin/device?action=dufs_probe');
        if (res.ok) {
          const j = await res.json();
          if (j && j.status === 'ok') {
            S._storageProbeCache = j;
            S._storageProbeLastMs = Date.now();
            applyStorageProbeDots(j);
          }
        }
      } catch (e) {
        // leave indicator state untouched on transient probe errors
      } finally {
        S._storageProbeInflight = false;
      }
    }

export function getSelectedDufsEndpoint() {
      const rows = Array.isArray(window._storageEndpointRows) ? window._storageEndpointRows : [];
      if (!rows.length) return null;
      if (window._selectedDufsEndpointKey) {
        const found = rows.find(r => r.key === window._selectedDufsEndpointKey);
        if (found) return found;
      }
      return rows.find(r => r.isCurrent) || rows[0];
    }

export function syncSelectedDufsEndpointUi() {
      const ep = getSelectedDufsEndpoint();
      const urlText = document.getElementById('dufsWebdavUrlText');
      if (urlText && ep) {
        urlText.textContent = ep.url;
        urlText.title = ep.url;
      }
      if (ep) {
        window._selectedDufsEndpointKey = ep.key;
        window._dufsQuickLoginUrl = ep.openUrl || ep.url;
        window._dufsPlainUrl = ep.url;
      }
    }

export function renderStorageEndpointDropdownHtml(rows) {
      const curEp = getSelectedDufsEndpoint();
      const localItems = [];
      const pubItems = [];
      rows.forEach((ep, idx) => {
        if (ep.isPublic) pubItems.push({ ep, idx });
        else localItems.push({ ep, idx });
      });
      const renderOpt = ({ ep, idx }) => {
        const isSel = !!(curEp && curEp.key === ep.key);
        const dotHtml = ep.isPublic
          ? `<span data-pub-dot="${escapeHtml(ep.probeKey)}" class="mn-reach-dot is-probing" title="Checking reachability..."></span>`
          : '';
        const badgeHtml = ep.badge ? `<span class="mn-qa-opt-badge">${escapeHtml(ep.badge)}</span>` : '';
        return `
          <button type="button" class="mn-qa-opt${isSel ? ' is-selected' : ''}" role="option" aria-selected="${isSel ? 'true' : 'false'}" onclick="selectDufsEndpointRow(${idx}, event)">
            <div class="mn-qa-opt-top">
              ${dotHtml}
              <span class="mn-qa-opt-lbl">${escapeHtml(ep.label)}</span>
              ${badgeHtml}
            </div>
            <div class="mn-qa-opt-url" title="${escapeHtml(ep.url)}">${escapeHtml(ep.url)}</div>
          </button>
        `;
      };
      let html = '';
      if (localItems.length) {
        html += `<div class="mn-qa-opt-group">Local &amp; Subnets</div>` + localItems.map(renderOpt).join('');
      }
      if (pubItems.length) {
        html += `<div class="mn-qa-opt-group">Public Access</div>` + pubItems.map(renderOpt).join('');
      }
      return html;
    }

export function getOrCreateDufsEndpointMenu() {
      let menu = document.getElementById('dufsEndpointMenu');
      if (!menu && typeof document !== 'undefined' && document.body) {
        menu = document.createElement('div');
        menu.id = 'dufsEndpointMenu';
        menu.className = 'mn-qa-popover';
        menu.setAttribute('role', 'listbox');
        menu.style.display = 'none';
        document.body.appendChild(menu);
      } else if (menu && menu.parentElement !== document.body && document.body) {
        document.body.appendChild(menu);
      }
      return menu;
    }

export function positionDufsEndpointMenu(menu, trig) {
      if (!menu || !trig) return;
      const r = trig.getBoundingClientRect();
      const vw = window.innerWidth || 390;
      const vh = window.innerHeight || 800;
      const width = Math.min(340, Math.max(240, vw - 24));
      menu.style.width = `${width}px`;
      let left = r.left;
      if (left + width > vw - 12) left = Math.max(12, vw - width - 12);
      if (left < 12) left = 12;
      menu.style.left = `${Math.round(left)}px`;
      const spaceBelow = vh - r.bottom - 16;
      const placeBelow = (spaceBelow >= 170 || spaceBelow >= r.top);
      const availH = placeBelow ? spaceBelow : (r.top - 16);
      const maxH = Math.min(280, Math.max(120, availH));
      menu.style.maxHeight = `${Math.round(maxH)}px`;
      if (placeBelow) {
        menu.style.top = `${Math.round(r.bottom + 6)}px`;
        menu.style.bottom = 'auto';
      } else {
        menu.style.top = 'auto';
        menu.style.bottom = `${Math.round(vh - r.top + 6)}px`;
      }
    }

export function closeDufsEndpointMenu() {
      const menu = document.getElementById('dufsEndpointMenu');
      const trig = document.getElementById('dufsQuickHostTrigger');
      if (menu) menu.style.display = 'none';
      if (trig) trig.setAttribute('aria-expanded', 'false');
    }

export function toggleDufsEndpointMenu(ev) {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      const menu = getOrCreateDufsEndpointMenu();
      const trig = document.getElementById('dufsQuickHostTrigger');
      if (!menu || !trig) return;
      const isOpen = menu.style.display === 'block';
      if (isOpen) {
        closeDufsEndpointMenu();
        return;
      }
      const rows = Array.isArray(window._storageEndpointRows) ? window._storageEndpointRows : [];
      if (!rows.length) {
        showToast('Loading available host URLs...', 'info', 1600);
        if (typeof loadDufsConfig === 'function') loadDufsConfig();
        return;
      }
      menu.innerHTML = renderStorageEndpointDropdownHtml(rows);
      positionDufsEndpointMenu(menu, trig);
      menu.style.display = 'block';
      trig.setAttribute('aria-expanded', 'true');
      if (S._storageProbeCache) applyStorageProbeDots(S._storageProbeCache);
      if (rows.some(r => r.isPublic)) probeStoragePublicEndpoints(false);
    }

export function selectDufsEndpointRow(idx, ev) {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      const rows = Array.isArray(window._storageEndpointRows) ? window._storageEndpointRows : [];
      const ep = rows[idx];
      if (!ep) return;
      window._selectedDufsEndpointKey = ep.key;
      syncSelectedDufsEndpointUi();
      closeDufsEndpointMenu();
      showToast(`Selected ${ep.label}`, 'info', 1800);
    }

export function renderStorageAccessEndpoints(data, port, dufsScheme, hasAuth) {
      const rows = [];
      const seenKeys = new Set();
      const makeAuthOpenUrl = (baseUrl) => (!data.allow_open && hasAuth && data.quick_token)
        ? `${baseUrl.replace(/\/$/, '')}/_auth/quick?t=${encodeURIComponent(data.quick_token)}`
        : baseUrl;
      const addRow = (item) => {
        if (!item || !item.url || seenKeys.has(item.key)) return;
        seenKeys.add(item.key);
        rows.push(item);
      };

      const curHostRaw = String(window.location.hostname || data.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '').trim();
      const curHostFmt = curHostRaw.includes(':') && !curHostRaw.startsWith('[') ? `[${curHostRaw}]` : curHostRaw;
      const locPort = String(window.location.port || '');
      const curBase = (locPort === String(port)) ? `${window.location.origin}/` : (curHostFmt ? `${dufsScheme}://${curHostFmt}:${port}/` : '');
      const curBare = curHostRaw.replace(/^\[|\]$/g, '');
      if (curBase) {
        const curPublic = curBare.includes(':') || curBare.endsWith('.ts.net') || curBare.endsWith('.trycloudflare.com');
        addRow({
          key: `host:${curBase}`,
          label: 'Current Web Host',
          badge: 'Default',
          url: curBase,
          openUrl: makeAuthOpenUrl(curBase),
          hostBare: curBare,
          isCurrent: true,
          isPublic: curPublic,
          probeKey: curBare.includes(':') ? 'ipv6' : (curBare.endsWith('.ts.net') ? 'funnel' : 'cf')
        });
      }

      const lanIp = String(data.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '').trim();
      if (lanIp) {
        const lanFmt = lanIp.includes(':') && !lanIp.startsWith('[') ? `[${lanIp}]` : lanIp;
        const lanUrl = `${dufsScheme}://${lanFmt}:${port}/`;
        addRow({
          key: `host:${lanUrl}`,
          label: 'Local LAN',
          badge: curBare === lanIp ? 'Active' : '',
          url: lanUrl,
          openUrl: makeAuthOpenUrl(lanUrl),
          hostBare: lanIp,
          isCurrent: curBare === lanIp,
          isPublic: false
        });
      }

      const tsIp = String(data.tailscale_ip || '').trim();
      if (tsIp) {
        const tsFmt = tsIp.includes(':') && !tsIp.startsWith('[') ? `[${tsIp}]` : tsIp;
        const tsUrl = `${dufsScheme}://${tsFmt}:${port}/`;
        addRow({
          key: `host:${tsUrl}`,
          label: 'Tailscale Mesh',
          badge: '100.x',
          url: tsUrl,
          openUrl: makeAuthOpenUrl(tsUrl),
          hostBare: tsIp,
          isCurrent: curBare === tsIp,
          isPublic: false
        });
      }

      const hostAddrs = Array.isArray(data.host_addrs) ? data.host_addrs : [];
      hostAddrs.forEach((ha) => {
        const ip = String((ha && ha.ip) || '').trim();
        const iface = String((ha && ha.iface) || '').trim();
        const cidr = String((ha && ha.cidr) || '').trim();
        const fam = String((ha && ha.family) || '').trim();
        if (!ip || ip === '127.0.0.1' || ip === '::1') return;
        const ipFmt = ip.includes(':') && !ip.startsWith('[') ? `[${ip}]` : ip;
        const u = `${dufsScheme}://${ipFmt}:${port}/`;
        const isV6 = fam === 'ipv6' || ip.includes(':');
        if (isV6) {
          const isUla = /^f[cd][0-9a-f]{2}:/i.test(ip);
          addRow({
            key: `host:${u}`,
            label: iface ? `${isUla ? 'IPv6 Local' : 'IPv6'} (${iface})` : (isUla ? 'IPv6 ULA' : 'IPv6 Direct'),
            badge: isUla ? 'ULA' : 'Public',
            url: u,
            openUrl: isUla ? makeAuthOpenUrl(u) : u,
            hostBare: ip,
            isCurrent: curBare === ip,
            isPublic: !isUla,
            probeKey: isUla ? '' : 'ipv6'
          });
        } else {
          const subnetBadge = cidr.includes('/') ? `/${cidr.split('/')[1]}` : '';
          addRow({
            key: `host:${u}`,
            label: iface ? `Subnet (${iface})` : 'Local Subnet',
            badge: subnetBadge,
            url: u,
            openUrl: makeAuthOpenUrl(u),
            hostBare: ip,
            isCurrent: curBare === ip,
            isPublic: false
          });
        }
      });

      const ipv6Raw = String(data.share_ipv6 || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.public_ipv6) || '').trim();
      if (ipv6Raw) {
        const ipv6Fmt = ipv6Raw.startsWith('[') ? ipv6Raw : `[${ipv6Raw}]`;
        const v6Url = `${dufsScheme}://${ipv6Fmt}:${port}/`;
        addRow({
          key: `host:${v6Url}`,
          label: 'IPv6 Direct',
          badge: 'Public',
          url: v6Url,
          openUrl: v6Url,
          hostBare: ipv6Raw,
          isCurrent: curBare === ipv6Raw,
          isPublic: true,
          probeKey: 'ipv6'
        });
      }

      const funnelUrl = String(data.funnel_url || '').trim();
      if (data.funnel_active && funnelUrl) {
        const fClean = funnelUrl.endsWith('/') ? funnelUrl : `${funnelUrl}/`;
        addRow({
          key: `host:${fClean}`,
          label: 'Tailscale Funnel',
          badge: 'Public',
          url: fClean,
          openUrl: fClean,
          isPublic: true,
          probeKey: 'funnel'
        });
      }

      const cfUrl = String(data.cf_quick_url || '').trim();
      const cfTarget = String(data.cf_quick_target || '').trim();
      if (cfUrl && cfTarget.includes(`:${port}`)) {
        const cfClean = cfUrl.endsWith('/') ? cfUrl : `${cfUrl}/`;
        addRow({
          key: `host:${cfClean}`,
          label: 'Cloudflare Tunnel',
          badge: 'Public',
          url: cfClean,
          openUrl: cfClean,
          isPublic: true,
          probeKey: 'cf'
        });
      }

      window._storageEndpointRows = rows;
      syncSelectedDufsEndpointUi();
      const menu = document.getElementById('dufsEndpointMenu');
      if (menu && menu.style.display === 'block') {
        menu.innerHTML = renderStorageEndpointDropdownHtml(rows);
        if (S._storageProbeCache) applyStorageProbeDots(S._storageProbeCache);
      }
      if (rows.some(r => r.isPublic)) {
        probeStoragePublicEndpoints(false);
      }
    }

export function copyDufsIpv4Url() {
      copyDufsQuickLoginUrl();
    }

export function copyDufsIpv6Url() {
      const ep = Array.isArray(window._storageEndpointRows) ? window._storageEndpointRows.find(r => r.probeKey === 'ipv6') : null;
      if (!ep || !ep.url) {
        showToast('Public IPv6 address not active', 'info');
        return;
      }
      copyTextToClipboard(ep.url, 'IPv6 URL copied');
    }

export function copyDufsQuickLoginUrl() {
      const ep = getSelectedDufsEndpoint();
      const cfg = window._dufsConfigCache || {};
      const host = window.location.hostname || cfg.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '';
      const hostFmt = String(host).includes(':') && !String(host).startsWith('[') ? `[${host}]` : host;
      const dufsScheme = ((cfg.url && String(cfg.url).startsWith('https://')) || window.location.protocol === 'https:') ? 'https' : 'http';
      const targetUrl = (ep && (ep.openUrl || ep.url)) || window._dufsQuickLoginUrl || cfg.quick_login_url || (hostFmt ? `${dufsScheme}://${hostFmt}:5000/` : '/');
      copyTextToClipboard(targetUrl, `${ep && ep.label ? ep.label : 'Quick Access'} URL copied`);
    }

export function copyDufsUrlWithCreds() {
      const cfg = window._dufsConfigCache || {};
      const host = window.location.hostname || cfg.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '';
      const hostFmt = String(host).includes(':') && !String(host).startsWith('[') ? `[${host}]` : host;
      const dufsScheme = ((cfg.url && String(cfg.url).startsWith('https://')) || window.location.protocol === 'https:') ? 'https' : 'http';
      const user = (document.getElementById('dufsInlineUserInput')?.value || cfg.user || document.getElementById('dufsUserInput')?.value || '').trim();
      const pass = (document.getElementById('dufsInlinePassInput')?.value || cfg.pass || document.getElementById('dufsPassInput')?.value || '').trim();
      const targetUrl = (user && pass && hostFmt)
        ? `${dufsScheme}://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${hostFmt}:5000/`
        : (window._dufsUrlWithCreds || cfg.url || (hostFmt ? `${dufsScheme}://${hostFmt}:5000/` : '/'));
      copyTextToClipboard(targetUrl, 'WebDAV URL copied');
    }

export function toggleDufsQrCreds(includeCreds) {
      const urls = window._dufsModalQrUrls || {};
      const box = document.getElementById('dufsModalQrBox');
      if (!box) return;
      const target = includeCreds ? (urls.quickUrl || urls.plainUrl || '') : (urls.plainUrl || '');
      box.innerHTML = generateQrSvg(target, 240);
    }

export async function setDufsReadOnly() {
      if (document.getElementById('dufsAllowUpload')) document.getElementById('dufsAllowUpload').value = 'false';
      if (document.getElementById('dufsAllowDelete')) document.getElementById('dufsAllowDelete').value = 'false';
      await saveDufsConfig({ allow_upload: false, allow_delete: false });
    }

export async function resetDufsDefaultAuth() {
      const statusEl = document.getElementById('smbActionStatus');
      try {
        const res = await apiFetch('/cgi-bin/device?action=dufs_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ auth_action: 'reset_default' })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (statusEl) {
            statusEl.style.color = '#10b981';
            statusEl.textContent = 'Credentials reset to default (Personal Cloud & Samba)';
          }
          if (typeof showToast === 'function') showToast('Storage credentials reset to default', 'success');
          await Promise.all([loadDufsConfig(), fetchSmbConfig()]);
        } else {
          if (typeof showToast === 'function') showToast(data?.message || 'Failed to reset storage key', 'error');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error resetting storage auth: ' + e.message, 'error');
      }
    }

export async function disableDufsAuth() {
      const ok = await customConfirm(
        'Enable Guest Anonymous Access on both Personal Cloud (:5000) and Samba? LAN devices will access storage without a login prompt.',
        'Enable Guest Access?',
        'Enable Guest',
        true
      );
      if (!ok) return;
      try {
        const res = await apiFetch('/cgi-bin/device?action=dufs_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ auth_action: 'open' })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (typeof showToast === 'function') showToast('Guest anonymous access enabled', 'info');
          await Promise.all([loadDufsConfig(), fetchSmbConfig()]);
        } else {
          if (typeof showToast === 'function') showToast(data?.message || 'Failed to update guest access', 'error');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error updating guest access: ' + e.message, 'error');
      }
    }

export function initStorageDufsSmb() {
  window._storageEndpointRows = [];
  window._selectedDufsEndpointKey = window._selectedDufsEndpointKey || '';
  S._storageProbeLastMs = 0;
  S._storageProbeInflight = false;
  S._storageProbeCache = null;
  if (typeof document !== 'undefined' && !window._dufsEndpointMenuBound) {
        window._dufsEndpointMenuBound = true;
        document.addEventListener('click', (e) => {
          const trig = document.getElementById('dufsQuickHostTrigger');
          const menu = document.getElementById('dufsEndpointMenu');
          if (menu && menu.style.display === 'block' && !menu.contains(e.target) && (!trig || !trig.contains(e.target))) {
            closeDufsEndpointMenu();
          }
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') closeDufsEndpointMenu();
        });
        window.addEventListener('resize', () => {
          const menu = document.getElementById('dufsEndpointMenu');
          const trig = document.getElementById('dufsQuickHostTrigger');
          if (menu && menu.style.display === 'block' && trig) positionDufsEndpointMenu(menu, trig);
        });
        document.addEventListener('scroll', (e) => {
          const menu = document.getElementById('dufsEndpointMenu');
          if (!menu || menu.style.display !== 'block') return;
          const tgt = e.target;
          if (tgt && (menu.contains(tgt) || (tgt.classList && tgt.classList.contains('dufs-ep-scroll')))) return;
          if (tgt === document || tgt === window || tgt === document.documentElement || tgt === document.body || (tgt && tgt.id && (tgt.id === 'tabSettings' || tgt.id === 'acc-storage'))) {
            closeDufsEndpointMenu();
          }
        }, true);
      }
}
