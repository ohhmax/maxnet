// MAXNET Router OS — Router Transition & Reconnect Modal
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { safeHttpUrl } from './01-core-auth.js';

const MODE_META = {
  reboot: {
    pill: 'REBOOT',
    accent: '#f59e0b',
    accentSoft: 'rgba(245, 158, 11, 0.14)',
    accentBorder: 'rgba(245, 158, 11, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>'
  },
  flash: {
    pill: 'FIRMWARE',
    accent: '#0ea5e9',
    accentSoft: 'rgba(14, 165, 233, 0.14)',
    accentBorder: 'rgba(14, 165, 233, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>'
  },
  flash_clean: {
    pill: 'CLEAN FLASH',
    accent: '#ef4444',
    accentSoft: 'rgba(239, 68, 68, 0.14)',
    accentBorder: 'rgba(239, 68, 68, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
  },
  factory_reset: {
    pill: 'FACTORY RESET',
    accent: '#ef4444',
    accentSoft: 'rgba(239, 68, 68, 0.14)',
    accentBorder: 'rgba(239, 68, 68, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/></svg>'
  },
  ip_change: {
    pill: 'IP CHANGE',
    accent: '#10b981',
    accentSoft: 'rgba(16, 185, 129, 0.14)',
    accentBorder: 'rgba(16, 185, 129, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8M3.6 15h16.8"/><path d="M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18"/></svg>'
  },
  opmode: {
    pill: 'OPERATION MODE',
    accent: '#8b5cf6',
    accentSoft: 'rgba(139, 92, 246, 0.14)',
    accentBorder: 'rgba(139, 92, 246, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>'
  },
  repeater: {
    pill: 'WI-FI UPLINK',
    accent: '#10b981',
    accentSoft: 'rgba(16, 185, 129, 0.14)',
    accentBorder: 'rgba(16, 185, 129, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1.2"/></svg>'
  },
  https_switch: {
    pill: 'HTTPS',
    accent: '#0ea5e9',
    accentSoft: 'rgba(14, 165, 233, 0.14)',
    accentBorder: 'rgba(14, 165, 233, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>'
  },
  disconnect: {
    pill: 'RECONNECTING',
    accent: '#f59e0b',
    accentSoft: 'rgba(245, 158, 11, 0.14)',
    accentBorder: 'rgba(245, 158, 11, 0.35)',
    icon: '<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;"><line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>'
  }
};

let _runId = 0;
let _elapsedTimer = null;
let _startedAt = 0;
let _estimatedSec = 0;
let _currentMode = 'reboot';
let _lastWaitOpts = null;
let _retryCallback = null;
let _consecutiveNetFailures = 0;
let _disconnectDismissedAt = 0;
let _closeTimer = null;

function _esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _normalizeCandidateHost(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0].trim();
  if (!s) return '';
  // Allow IPv4, hostname, or bracketed IPv6 with optional :port
  const ok = /^(\[[0-9a-fA-F:]+\]|[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?::([1-9][0-9]{0,4}))?$/.test(s);
  if (!ok) return '';
  const portMatch = s.match(/:([0-9]+)$/);
  if (portMatch) {
    const p = parseInt(portMatch[1], 10);
    if (!Number.isFinite(p) || p < 1 || p > 65535) return '';
  }
  return s;
}

function _normalizeHashPath(rawHash) {
  const h = String(rawHash || '').trim();
  if (!h) return '';
  if (/^[a-z]+:/i.test(h)) return '';
  const stripped = h.replace(/^\/+/, '');
  return stripped.startsWith('#') ? stripped : `#${stripped.replace(/^#/, '')}`;
}

function _buildCandidateList(opts = {}) {
  const rawList = [];
  if (Array.isArray(opts.candidates)) {
    rawList.push(...opts.candidates);
  } else if (typeof opts.candidates === 'string' && opts.candidates) {
    rawList.push(opts.candidates);
  }
  if (opts.allowOldHost !== false && typeof window !== 'undefined' && window.location) {
    const hostWithPort = window.location.port ? window.location.host : window.location.hostname;
    if (hostWithPort) rawList.push(hostWithPort);
  }
  const dynamicHost = (opts.redirectHost || (typeof S !== 'undefined' && S.lastStatus?.router?.hostname ? `${String(S.lastStatus.router.hostname).toLowerCase()}.local` : '') || '');
  if (dynamicHost) rawList.push(dynamicHost);
  rawList.push('maxnet.local', '10.0.0.1');

  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    const host = _normalizeCandidateHost(item);
    if (!host) continue;
    const key = host.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(host);
  }
  return out;
}

function _formatElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function _stopElapsedTimer() {
  if (_elapsedTimer) {
    clearInterval(_elapsedTimer);
    _elapsedTimer = null;
  }
}

function _startElapsedTimer(estSec) {
  _stopElapsedTimer();
  _startedAt = Date.now();
  _estimatedSec = Number(estSec) > 0 ? Math.round(Number(estSec)) : 0;
  const update = () => {
    const el = document.getElementById('rtElapsedText');
    if (el) el.textContent = `Elapsed ${_formatElapsed(Date.now() - _startedAt)}`;
    const estEl = document.getElementById('rtEstText');
    if (estEl) estEl.textContent = _estimatedSec > 0 ? `Est. ~${_estimatedSec}s` : '';
  };
  update();
  _elapsedTimer = setInterval(update, 1000);
}

function _setDismissibleUI(dismissible) {
  const allow = !!dismissible;
  window._routerTransitionNonDismissible = !allow;
  const xBtn = document.getElementById('rtDismissBtn');
  const footerBtn = document.getElementById('rtCloseFooterBtn');
  if (xBtn) xBtn.style.display = allow ? 'inline-flex' : 'none';
  if (footerBtn) footerBtn.style.display = allow ? 'inline-flex' : 'none';
}

function _renderHostChips(hostStates) {
  const wrap = document.getElementById('rtHostSection');
  const chips = document.getElementById('rtHostChips');
  if (!wrap || !chips) return;
  if (!Array.isArray(hostStates) || hostStates.length === 0) {
    wrap.style.display = 'none';
    chips.innerHTML = '';
    return;
  }
  wrap.style.display = 'flex';
  chips.innerHTML = hostStates.map(item => {
    const host = typeof item === 'string' ? item : (item && item.host ? item.host : '');
    const st = typeof item === 'string' ? 'waiting' : String((item && item.state) || 'waiting');
    let dotColor = 'var(--text-dim, #71717a)';
    let label = 'Waiting';
    let border = 'var(--border-main)';
    let bg = 'var(--card-inner)';
    let txt = 'var(--text-muted)';
    if (st === 'probing') {
      dotColor = '#0ea5e9';
      label = 'Probing';
      border = 'rgba(14, 165, 233, 0.45)';
      bg = 'rgba(14, 165, 233, 0.1)';
      txt = 'var(--text-main)';
    } else if (st === 'online') {
      dotColor = '#10b981';
      label = 'Online';
      border = 'rgba(16, 185, 129, 0.45)';
      bg = 'rgba(16, 185, 129, 0.12)';
      txt = 'var(--text-main)';
    } else if (st === 'unreachable') {
      dotColor = '#ef4444';
      label = 'Unreachable';
      border = 'rgba(239, 68, 68, 0.35)';
      bg = 'rgba(239, 68, 68, 0.08)';
      txt = 'var(--text-muted)';
    }
    return `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;font-size:11px;font-family:var(--font-mono);border:1px solid ${border};background:${bg};color:${txt};line-height:1.25;">
      <span style="width:7px;height:7px;border-radius:50%;background:${dotColor};flex-shrink:0;"></span>
      <span>${_esc(host)}</span>
      <span style="opacity:0.75;font-size:10px;">${label}</span>
    </span>`;
  }).join('');
}

function _renderRecoveryPanel(show, candidates, proto, hashPath) {
  const panel = document.getElementById('rtRecoveryPanel');
  const linksEl = document.getElementById('rtCandidateLinks');
  const inp = document.getElementById('rtCustomHostInput');
  if (!panel) return;
  panel.style.display = show ? 'flex' : 'none';
  if (!show) return;
  if (linksEl) {
    linksEl.innerHTML = (candidates || []).map(host => {
      const safeProto = (proto === 'https:' || proto === 'http:') ? proto : 'http:';
      const safeHref = safeHttpUrl(`${safeProto}//${host}/${hashPath || ''}`) || '#';
      return `<a href="${_esc(safeHref)}" style="display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border-radius:8px;font-size:11.5px;font-family:var(--font-mono);font-weight:600;color:var(--text-main);background:var(--card-inner);border:1px solid var(--border-main);text-decoration:none;">
        <span>${_esc(host)}</span>
        <span style="color:var(--mn-accent, #10b981);font-size:12px;">&#8599;</span>
      </a>`;
    }).join('');
  }
  if (inp && !inp.value && candidates && candidates[0]) {
    inp.placeholder = candidates[0];
  }
}

function _openOverlay(overlay) {
  if (!overlay) return;
  clearTimeout(_closeTimer);
  clearTimeout(overlay._closeTimer);
  if (overlay.parentElement !== document.body) {
    document.body.appendChild(overlay);
  }
  overlay.classList.remove('closing', 'active');
  overlay.style.display = 'flex';
  void overlay.offsetWidth;
  requestAnimationFrame(() => {
    overlay.classList.add('active');
    const card = overlay.querySelector('.android-modal-card, .logout-modal-card');
    if (card && !overlay.contains(document.activeElement)) {
      if (!card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
      try { card.focus({ preventScroll: true }); } catch (e) {}
    }
  });
}

function _closeOverlay(overlay) {
  if (!overlay) return;
  clearTimeout(_closeTimer);
  clearTimeout(overlay._closeTimer);
  overlay.classList.remove('active');
  overlay.classList.add('closing');
  const animOff = document.body.classList.contains('no-anim') || document.body.classList.contains('lite-mode');
  if (animOff) {
    overlay.style.display = 'none';
    overlay.classList.remove('closing');
    return;
  }
  _closeTimer = setTimeout(() => {
    if (!overlay.classList.contains('active')) {
      overlay.style.display = 'none';
      overlay.classList.remove('closing');
    }
  }, 200);
}

export function showRouterTransitionModal(config = {}) {
  const overlay = document.getElementById('routerTransitionModalOverlay');
  if (!overlay) return null;

  const mode = MODE_META[config.mode] ? config.mode : 'reboot';
  const meta = MODE_META[mode];
  _currentMode = mode;

  const dismissible = config.dismissible !== undefined ? !!config.dismissible : (mode === 'disconnect');
  window._routerTransitionActive = true;
  window._routerTransitionMode = mode;
  _retryCallback = typeof config.onRetry === 'function' ? config.onRetry : null;

  const iconWrap = document.getElementById('rtIconWrap');
  const modePill = document.getElementById('rtModePill');
  const statusPill = document.getElementById('rtStatusPill');
  const titleEl = document.getElementById('rtTitle');
  const descEl = document.getElementById('rtDesc');
  const stageEl = document.getElementById('rtStageText');
  const pctEl = document.getElementById('rtPctText');
  const barEl = document.getElementById('rtProgressBar');
  const errBox = document.getElementById('rtErrorBox');
  const retryBtn = document.getElementById('rtRetryBtn');
  const openBtn = document.getElementById('rtOpenBtn');
  const closeFooterBtn = document.getElementById('rtCloseFooterBtn');

  if (iconWrap) {
    iconWrap.style.background = meta.accentSoft;
    iconWrap.style.color = meta.accent;
    iconWrap.style.borderColor = meta.accentBorder;
    iconWrap.innerHTML = meta.icon;
  }
  if (modePill) {
    modePill.textContent = meta.pill;
    modePill.style.background = meta.accentSoft;
    modePill.style.color = meta.accent;
    modePill.style.borderColor = meta.accentBorder;
  }
  if (statusPill) {
    statusPill.textContent = 'IN PROGRESS';
    statusPill.style.display = 'none';
  }
  if (titleEl) titleEl.textContent = config.title || 'Applying Changes…';
  if (descEl) descEl.textContent = config.desc || 'Please wait while MAXNET updates and reconnects.';
  if (stageEl) stageEl.textContent = config.initialStage || 'Preparing router transition…';

  const pct = Math.max(4, Math.min(100, Math.round(typeof config.pct === 'number' ? config.pct : 10)));
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (barEl) {
    barEl.style.width = `${pct}%`;
    barEl.style.background = meta.accent;
  }

  if (errBox) {
    errBox.style.display = 'none';
    errBox.textContent = '';
  }
  if (retryBtn) retryBtn.style.display = 'none';
  if (openBtn) {
    openBtn.style.display = 'none';
    openBtn.href = '#';
  }
  if (closeFooterBtn) closeFooterBtn.textContent = config.cancelText || (dismissible ? 'Hide' : 'Close');

  _renderHostChips(Array.isArray(config.targetHosts) ? config.targetHosts : []);
  _renderRecoveryPanel(false, [], 'http:', '');
  _setDismissibleUI(dismissible);
  _startElapsedTimer(config.estimatedSeconds || 0);
  _openOverlay(overlay);
  return overlay;
}

export function updateRouterTransitionModal(patch = {}) {
  const overlay = document.getElementById('routerTransitionModalOverlay');
  if (!overlay) return;

  if (patch.mode && MODE_META[patch.mode]) {
    _currentMode = patch.mode;
    window._routerTransitionMode = patch.mode;
    const meta = MODE_META[patch.mode];
    const iconWrap = document.getElementById('rtIconWrap');
    const modePill = document.getElementById('rtModePill');
    if (iconWrap) {
      iconWrap.style.background = meta.accentSoft;
      iconWrap.style.color = meta.accent;
      iconWrap.style.borderColor = meta.accentBorder;
      iconWrap.innerHTML = meta.icon;
    }
    if (modePill) {
      modePill.textContent = meta.pill;
      modePill.style.background = meta.accentSoft;
      modePill.style.color = meta.accent;
      modePill.style.borderColor = meta.accentBorder;
    }
  }
  if (patch.title !== undefined) {
    const el = document.getElementById('rtTitle');
    if (el) el.textContent = String(patch.title);
  }
  if (patch.desc !== undefined) {
    const el = document.getElementById('rtDesc');
    if (el) el.textContent = String(patch.desc);
  }
  if (patch.stage !== undefined) {
    const el = document.getElementById('rtStageText');
    if (el) el.textContent = String(patch.stage);
  }
  if (typeof patch.pct === 'number') {
    const p = Math.max(0, Math.min(100, Math.round(patch.pct)));
    const bar = document.getElementById('rtProgressBar');
    const pct = document.getElementById('rtPctText');
    if (bar) bar.style.width = `${p}%`;
    if (pct) pct.textContent = `${p}%`;
  }
  if (patch.barColor) {
    const bar = document.getElementById('rtProgressBar');
    if (bar) bar.style.background = patch.barColor;
  }
  if (patch.statusBadge !== undefined) {
    const pill = document.getElementById('rtStatusPill');
    if (pill) {
      if (patch.statusBadge) {
        pill.textContent = String(patch.statusBadge);
        pill.style.display = 'inline-flex';
      } else {
        pill.style.display = 'none';
      }
    }
  }
  if (Array.isArray(patch.hostStates)) {
    _renderHostChips(patch.hostStates);
  }
  if (typeof patch.onRetry === 'function') {
    _retryCallback = patch.onRetry;
  }
  if (patch.error !== undefined) {
    const errBox = document.getElementById('rtErrorBox');
    if (errBox) {
      if (patch.error) {
        errBox.textContent = String(patch.error);
        errBox.style.display = 'block';
      } else {
        errBox.textContent = '';
        errBox.style.display = 'none';
      }
    }
  }
  if (patch.showRetry !== undefined) {
    const retryBtn = document.getElementById('rtRetryBtn');
    if (retryBtn) retryBtn.style.display = patch.showRetry ? 'inline-flex' : 'none';
  }
  if (patch.openUrl) {
    const openBtn = document.getElementById('rtOpenBtn');
    const safeUrl = (typeof safeHttpUrl === 'function') ? safeHttpUrl(patch.openUrl) : '';
    if (openBtn && safeUrl) {
      openBtn.href = safeUrl;
      openBtn.textContent = patch.openLabel || 'Open Now';
      openBtn.style.display = 'inline-flex';
    } else if (openBtn) {
      openBtn.style.display = 'none';
    }
  } else if (patch.openUrl === '') {
    const openBtn = document.getElementById('rtOpenBtn');
    if (openBtn) openBtn.style.display = 'none';
  }
  if (patch.dismissible !== undefined) {
    _setDismissibleUI(patch.dismissible);
  }
  if (patch.closeLabel) {
    const closeFooterBtn = document.getElementById('rtCloseFooterBtn');
    if (closeFooterBtn) closeFooterBtn.textContent = String(patch.closeLabel);
  }
  if (patch.done) {
    _stopElapsedTimer();
    const closeFooterBtn = document.getElementById('rtCloseFooterBtn');
    if (closeFooterBtn && !patch.closeLabel) closeFooterBtn.textContent = 'Done';
    _setDismissibleUI(true);
  }
  if (patch.recoveryPanel) {
    const rp = patch.recoveryPanel;
    _renderRecoveryPanel(!!rp.show, rp.candidates || [], rp.proto || 'http:', rp.hashPath || '');
  }
}

export function closeRouterTransitionModal() {
  _runId++;
  _stopElapsedTimer();
  _retryCallback = null;
  window._routerTransitionActive = false;
  window._routerTransitionNonDismissible = false;
  window._routerTransitionMode = null;
  const overlay = document.getElementById('routerTransitionModalOverlay');
  if (overlay) _closeOverlay(overlay);
}

export function dismissRouterTransitionModal() {
  if (window._routerTransitionNonDismissible) return;
  if (_currentMode === 'disconnect') {
    _disconnectDismissedAt = Date.now();
  }
  closeRouterTransitionModal();
}

export function retryRouterTransition() {
  if (typeof _retryCallback === 'function') {
    const fn = _retryCallback;
    _retryCallback = null;
    fn();
    return;
  }
  if (_lastWaitOpts) {
    waitForRouterAndRedirect(_lastWaitOpts);
  }
}

export function connectCustomRouterHost() {
  const inp = document.getElementById('rtCustomHostInput');
  const errBox = document.getElementById('rtErrorBox');
  const raw = inp ? inp.value : '';
  const host = _normalizeCandidateHost(raw);
  if (!host) {
    if (errBox) {
      errBox.textContent = 'Enter a valid IP address or hostname (for example 10.0.0.1 or maxnet.local).';
      errBox.style.display = 'block';
    }
    if (inp) inp.focus();
    return;
  }
  if (errBox) errBox.style.display = 'none';
  const proto = (_lastWaitOpts && _lastWaitOpts.protocol) || (window.location.protocol === 'https:' ? 'https:' : 'http:');
  const hashPath = (_lastWaitOpts && _lastWaitOpts.hashPath) ? _normalizeHashPath(_lastWaitOpts.hashPath) : '';
  const nextOpts = {
    ...(_lastWaitOpts || {}),
    candidates: [host, ...((_lastWaitOpts && _lastWaitOpts.candidates) || [])],
    minWaitMs: 0,
    timeoutMs: 30000,
    pollIntervalMs: 1500,
    protocol: proto,
    hashPath
  };
  waitForRouterAndRedirect(nextOpts);
}

function _isSameOriginCandidate(host, proto) {
  if (typeof window === 'undefined' || !window.location) return false;
  const curProto = window.location.protocol === 'https:' ? 'https:' : 'http:';
  if (proto !== curProto) return false;
  const h = host.toLowerCase();
  const curHostPort = (window.location.port ? window.location.host : window.location.hostname).toLowerCase();
  const curHostname = (window.location.hostname || '').toLowerCase();
  return h === curHostPort || h === curHostname;
}

async function _probeCandidate(host, proto, expectedBootId, sawOffline, startMs, minWaitMs) {
  const url = `${proto}//${host}/cgi-bin/health?_t=${Date.now()}`;
  const sameOrigin = _isSameOriginCandidate(host, proto);
  const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (e) {} }, 2000) : null;

  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
    if (!res || !res.ok) return { ok: false, reason: 'http' };
    let data = null;
    try { data = await res.json(); } catch (e) { return { ok: false, reason: 'json' }; }
    if (!data || (data.brand !== 'MAXNET' && data.status !== 'ok')) return { ok: false, reason: 'status' };

    if (sameOrigin && expectedBootId) {
      const up = Number(data.uptime_seconds);
      if (data.boot_id) {
        const rebooted = String(data.boot_id).trim() !== String(expectedBootId).trim() || (Number.isFinite(up) && up < 90);
        if (!rebooted) return { ok: false, reason: 'same_boot', stillOld: true };
      } else if (!(Number.isFinite(up) && up < 90) && !sawOffline && (Date.now() - startMs) < Math.max(minWaitMs + 6000, 20000)) {
        return { ok: false, reason: 'awaiting_reboot', stillOld: true };
      }
    }
    return { ok: true, host, data };
  } catch (err) {
    if (!sameOrigin && err && err.name === 'TypeError') {
      // Do not treat opaque cross-origin no-cors responses as verified router identity.
      return { ok: false, reason: 'cors_unverified' };
    }
    return { ok: false, reason: err && err.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function waitForRouterAndRedirect(opts = {}) {
  const myRun = ++_runId;
  const proto = opts.protocol === 'https:' || opts.protocol === 'http:'
    ? opts.protocol
    : (window.location.protocol === 'https:' ? 'https:' : 'http:');
  const hashPath = _normalizeHashPath(opts.hashPath || '');
  const candidates = _buildCandidateList(opts);
  const minWaitMs = Math.max(0, Number(opts.minWaitMs) || 0);
  const timeoutMs = Math.max(5000, Number(opts.timeoutMs) || 90000);
  const pollIntervalMs = Math.max(800, Number(opts.pollIntervalMs) || 2000);
  const expectedBootId = opts.expectedBootId ? String(opts.expectedBootId).trim() : '';

  _lastWaitOpts = {
    ...opts,
    candidates,
    protocol: proto,
    hashPath,
    minWaitMs,
    timeoutMs,
    pollIntervalMs,
    expectedBootId
  };

  if (!window._routerTransitionActive) {
    showRouterTransitionModal({
      mode: opts.mode || 'reboot',
      title: opts.title || 'Reconnecting to Router…',
      desc: opts.desc || 'Checking available router addresses automatically.',
      initialStage: 'Preparing connection check…',
      pct: 15,
      estimatedSeconds: Math.round(timeoutMs / 1000),
      dismissible: opts.dismissible !== undefined ? opts.dismissible : false
    });
  } else {
    _renderRecoveryPanel(false, [], proto, hashPath);
    updateRouterTransitionModal({ error: '', showRetry: false, openUrl: '' });
  }

  const hostStates = candidates.map(host => ({ host, state: 'waiting' }));
  updateRouterTransitionModal({ hostStates });

  const startMs = Date.now();
  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  if (minWaitMs > 0) {
    const waitEnd = startMs + minWaitMs;
    while (Date.now() < waitEnd) {
      if (myRun !== _runId) return false;
      const elapsed = Date.now() - startMs;
      const pct = Math.min(52, 15 + Math.round((elapsed / Math.max(1, minWaitMs)) * 35));
      const remSec = Math.max(1, Math.ceil((waitEnd - Date.now()) / 1000));
      const stage = expectedBootId
        ? `Waiting for router to restart (${remSec}s)…`
        : `Applying changes (${remSec}s)…`;
      updateRouterTransitionModal({ stage, pct });
      if (typeof opts.onStage === 'function') opts.onStage({ stage, pct, elapsedMs: elapsed, hostStates });
      await sleep(Math.min(1000, waitEnd - Date.now()));
    }
  }

  let sawOffline = false;
  let round = 0;

  while (Date.now() - startMs < timeoutMs) {
    if (myRun !== _runId) return false;
    round++;

    const elapsed = Date.now() - startMs;
    const progressPct = Math.min(94, 52 + Math.round(((elapsed - minWaitMs) / Math.max(1, timeoutMs - minWaitMs)) * 42));
    const stageMsg = `Checking router reachability (attempt ${round})…`;

    hostStates.forEach(h => { if (h.state !== 'online') h.state = 'probing'; });
    updateRouterTransitionModal({
      stage: stageMsg,
      pct: Math.max(25, progressPct),
      hostStates
    });
    if (typeof opts.onStage === 'function') opts.onStage({ stage: stageMsg, pct: progressPct, elapsedMs: elapsed, hostStates });

    const results = await Promise.all(
      candidates.map(host => _probeCandidate(host, proto, expectedBootId, sawOffline, startMs, minWaitMs))
    );
    if (myRun !== _runId) return false;

    let winner = null;
    results.forEach((res, idx) => {
      if (res && res.ok) {
        hostStates[idx].state = 'online';
        if (!winner) winner = res;
      } else {
        hostStates[idx].state = 'unreachable';
        if (res && !res.stillOld) sawOffline = true;
      }
    });

    if (winner) {
      _consecutiveNetFailures = 0;
      _disconnectDismissedAt = 0;
      const targetUrl = `${proto}//${winner.host}/${hashPath || ''}`;
      const sameOriginNow = _isSameOriginCandidate(winner.host, proto);

      updateRouterTransitionModal({
        title: `Connected to ${winner.host}`,
        desc: sameOriginNow ? 'Router is back online and responding normally.' : `Router reachable at ${winner.host}. Opening management interface…`,
        stage: sameOriginNow && typeof opts.onRecovered === 'function' ? 'Resuming session…' : `Redirecting to ${winner.host}…`,
        pct: 100,
        barColor: '#10b981',
        statusBadge: `ONLINE · ${winner.host}`,
        hostStates,
        openUrl: sameOriginNow ? '' : targetUrl,
        openLabel: `Open ${winner.host}`,
        done: true
      });

      await sleep(600);
      if (myRun !== _runId) return true;

      if (sameOriginNow && typeof opts.onRecovered === 'function') {
        closeRouterTransitionModal();
        try { opts.onRecovered(winner.host, winner.data || null); } catch (e) {}
        return true;
      }

      const safeTarget = safeHttpUrl(targetUrl);
      if (!safeTarget) {
        return false;
      }
      if (sameOriginNow) {
        if (hashPath && window.location.hash !== hashPath) {
          window.location.hash = hashPath;
        }
        window.location.reload();
      } else {
        window.location.href = safeTarget;
      }
      return true;
    }

    updateRouterTransitionModal({ hostStates });
    await sleep(pollIntervalMs);
  }

  if (myRun !== _runId) return false;

  updateRouterTransitionModal({
    title: 'Router Not Reachable Yet',
    desc: 'Automatic reconnection timed out. Pick an address below, enter the router IP manually, or retry.',
    stage: 'Waiting for manual recovery',
    pct: 100,
    barColor: '#f59e0b',
    statusBadge: 'TIMED OUT',
    error: 'Could not reach any candidate router address automatically. Ensure your device is connected to the router Wi-Fi or LAN.',
    showRetry: true,
    onRetry: () => waitForRouterAndRedirect({ ...opts, minWaitMs: 0, expectedBootId: '' }),
    dismissible: true,
    closeLabel: 'Close',
    recoveryPanel: { show: true, candidates, proto, hashPath }
  });
  return false;
}

export function notifyRouterConnectionLost(reason = 'Connection to router lost', opts = {}) {
  if (typeof document !== 'undefined' && document.hidden) return;
  if (window._routerTransitionActive) return;
  if (!localStorage.getItem('maxnet_token')) return;
  const dash = document.getElementById('dashboardContainer');
  if (dash && dash.style.display === 'none') return;

  if (_disconnectDismissedAt && (Date.now() - _disconnectDismissedAt) < 20000) {
    return;
  }

  _consecutiveNetFailures++;
  const immediate = !!(opts && opts.immediate);
  if (!immediate && _consecutiveNetFailures < 2) return;

  showRouterTransitionModal({
    mode: 'disconnect',
    title: 'Connection Lost',
    desc: reason || 'Unable to reach the router. Attempting to reconnect automatically…',
    initialStage: 'Probing router health…',
    pct: 20,
    estimatedSeconds: 30,
    dismissible: true,
    cancelText: 'Hide'
  });

  waitForRouterAndRedirect({
    candidates: [window.location.port ? window.location.host : window.location.hostname],
    hashPath: window.location.hash || '',
    minWaitMs: 0,
    timeoutMs: 120000,
    pollIntervalMs: 2500,
    onRecovered: () => {
      if (typeof window.fetchData === 'function') window.fetchData();
      if (typeof window.initMaxnetWebSocket === 'function') window.initMaxnetWebSocket(0);
    }
  });
}

export function notifyRouterConnectionRestored() {
  _consecutiveNetFailures = 0;
  _disconnectDismissedAt = 0;
  if (window._routerTransitionActive && _currentMode === 'disconnect') {
    updateRouterTransitionModal({
      title: 'Connection Restored',
      desc: 'Router is reachable again.',
      stage: 'Resuming live updates…',
      pct: 100,
      barColor: '#10b981',
      statusBadge: 'ONLINE',
      done: true
    });
    _runId++;
    setTimeout(() => {
      if (_currentMode === 'disconnect') closeRouterTransitionModal();
    }, 500);
  }
}

export function initRouterTransition() {
  if (typeof window !== 'undefined') {
    Object.assign(window, {
      showRouterTransitionModal,
      updateRouterTransitionModal,
      closeRouterTransitionModal,
      waitForRouterAndRedirect,
      notifyRouterConnectionLost,
      notifyRouterConnectionRestored,
      dismissRouterTransitionModal,
      retryRouterTransition,
      connectCustomRouterHost
    });
  }
}

initRouterTransition();
