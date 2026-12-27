// MAXNET Router OS — Direct Root Web Terminal
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { safeHttpUrl } from './01-core-auth.js';
import { applyTailscalePrefs } from './17-vpn-suite.js';
import { showToast } from './18-firmware-backup.js';
import { escapeHtml } from './21-wifi-radar-webui.js';

export function getTerminalResponsiveFontSize() {
      const w = window.innerWidth;
      if (w <= 420) return 7;
      if (w <= 540) return 7.5;
      if (w <= 768) return 8.5;
      if (w <= 1024) return 10;
      return 11.5;
    }

function _getAccentHex() {
      try {
        const v = getComputedStyle(document.documentElement).getPropertyValue('--mn-accent').trim();
        if (v) return v;
      } catch (e) {}
      return '#f97316';
    }

export function getTerminalTheme(isDark) {
      if (isDark) {
        return {
          background: 'rgba(0, 0, 0, 0)',
          foreground: '#f4f4f5',
          cursor: _getAccentHex(),
          cursorAccent: '#000000',
          selectionBackground: 'rgba(56, 189, 248, 0.4)',
          black: '#27272a',
          red: '#ef4444',
          green: '#10b981',
          yellow: '#f59e0b',
          blue: '#60a5fa',
          magenta: '#c084fc',
          cyan: '#38bdf8',
          white: '#f4f4f5',
          brightBlack: '#a1a1aa',
          brightRed: '#f87171',
          brightGreen: '#34d399',
          brightYellow: '#fbbf24',
          brightBlue: '#93c5fd',
          brightMagenta: '#d8b4fe',
          brightCyan: '#67e8f9',
          brightWhite: '#ffffff'
        };
      } else {
        return {
          background: 'rgba(0, 0, 0, 0)',
          foreground: '#000000',
          cursor: '#000000',
          cursorAccent: '#ffffff',
          selectionBackground: 'rgba(56, 189, 248, 0.35)',
          black: '#000000',
          red: '#b91c1c',
          green: '#047857',
          yellow: '#b45309',
          blue: '#1d4ed8',
          magenta: '#7e22ce',
          cyan: '#0e7490',
          white: '#18181b',
          brightBlack: '#27272a',
          brightRed: '#dc2626',
          brightGreen: '#059669',
          brightYellow: '#d97706',
          brightBlue: '#2563eb',
          brightMagenta: '#9333ea',
          brightCyan: '#0891b2',
          brightWhite: '#000000'
        };
      }
    }

export function updateTerminalTheme() {
      if (!S._nativeTerminal) return;
      const isDark = (typeof S.currentTheme !== 'undefined' && S.currentTheme === 'dark') ||
                     (document.documentElement.getAttribute('data-theme') !== 'light');
      S._nativeTerminal.options.theme = getTerminalTheme(isDark);
      S._nativeTerminal.options.fontWeight = isDark ? '500' : '600';
      try {
        S._nativeTerminal.refresh(0, S._nativeTerminal.rows - 1);
      } catch (e) {}
    }

export function loadResource(tag, attrs) {
      return new Promise((resolve, reject) => {
        const el = document.createElement(tag);
        Object.assign(el, attrs);
        el.onload = () => resolve(el);
        el.onerror = () => {
          try { el.remove(); } catch (e) {}
          reject(new Error(`Failed to load ${attrs.src || attrs.href}`));
        };
        document.head.appendChild(el);
      });
    }

export async function ensureTerminalEngine() {
      if (typeof Terminal !== 'undefined' && typeof FitAddon !== 'undefined') {
        return true;
      }
      if (S._termLoadingPromise) return S._termLoadingPromise;

      S._termLoadingPromise = (async () => {
        try {
          if (!document.querySelector('link[href*="xterm.css"]')) {
            await loadResource('link', { rel: 'stylesheet', href: '/js/xterm/xterm.css' });
          }
          if (typeof Terminal === 'undefined') {
            await loadResource('script', { src: '/js/xterm/xterm.js' });
          }
          if (typeof FitAddon === 'undefined') {
            await loadResource('script', { src: '/js/xterm/xterm-addon-fit.js' });
          }
          return true;
        } catch (err) {
          S._termLoadingPromise = null;
          throw err;
        }
      })();
      return S._termLoadingPromise;
    }

function fitTerminalSafe() {
      if (!S._nativeFitAddon || !S._nativeTerminal) return;
      try { S._nativeFitAddon.fit(); } catch (e) { return; }
      const cont = document.getElementById('terminalContainer');
      const xtermEl = cont && cont.querySelector('.xterm');
      const rowsEl = cont && cont.querySelector('.xterm-rows');
      if (xtermEl && rowsEl && xtermEl.clientHeight > 24) {
        let guard = 0;
        while (guard < 6 && S._nativeTerminal.rows > 4 && rowsEl.getBoundingClientRect().height > xtermEl.clientHeight - 2) {
          S._nativeTerminal.resize(S._nativeTerminal.cols, S._nativeTerminal.rows - 1);
          guard++;
        }
      }
    }

export function flushPendingTermInputs() {
      if (!S._nativeTermWs || S._nativeTermWs.readyState !== WebSocket.OPEN) return;
      while (S._pendingTermInputs.length > 0) {
        const str = S._pendingTermInputs.shift();
        const bytes = new TextEncoder().encode(str);
        const msg = new Uint8Array(1 + bytes.length);
        msg[0] = 48; // '0' for pty input
        msg.set(bytes, 1);
        S._nativeTermWs.send(msg);
      }
    }

export function sendRawToTerminal(str) {
      if (!S._nativeTermWs || (S._nativeTermWs.readyState !== WebSocket.OPEN && S._nativeTermWs.readyState !== WebSocket.CONNECTING)) {
        S._pendingTermInputs.push(str);
        if (S._nativeTerminal) {
          try { S._nativeTerminal.writeln('\r\n\x1b[36m[Reconnecting terminal session...]\x1b[0m'); } catch (e) {}
        }
        S._nativeTermWs = null;
        connectTerminalWebSocket();
        return;
      }
      if (S._nativeTermWs.readyState === WebSocket.CONNECTING) {
        S._pendingTermInputs.push(str);
        return;
      }
      const bytes = new TextEncoder().encode(str);
      const msg = new Uint8Array(1 + bytes.length);
      msg[0] = 48; // '0'
      msg.set(bytes, 1);
      S._nativeTermWs.send(msg);
    }

export async function initNativeTerminal() {
      const container = document.getElementById('terminalContainer');
      if (!container) return;
      document.body.classList.add('terminal-active');

      if (S._nativeTerminal) {
        if (!S._userZoomedTerm) {
          S._nativeTerminal.options.fontSize = getTerminalResponsiveFontSize();
        }
        updateTerminalTheme();
        if (!S._nativeTermWs || (S._nativeTermWs.readyState !== WebSocket.OPEN && S._nativeTermWs.readyState !== WebSocket.CONNECTING)) {
          S._nativeTermWs = null;
          connectTerminalWebSocket();
        }
        if (typeof window._updateTerminalLayout === 'function') {
          setTimeout(() => window._updateTerminalLayout(), 60);
        } else if (S._nativeFitAddon) {
          fitTerminalSafe();
        }
        setTimeout(() => { try { S._nativeTerminal.focus(); } catch (e) {} }, 100);
        return;
      }

      if (typeof Terminal === 'undefined' || typeof FitAddon === 'undefined') {
        container.innerHTML = `
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;min-height:220px;gap:12px;color:var(--text-sub);font-family:var(--font-mono);font-size:12px;">
            <div class="m-spinner" style="width:28px;height:28px;border-width:2.5px;"></div>
            <span>Loading Root Terminal Engine...</span>
          </div>`;
        try {
          await ensureTerminalEngine();
        } catch (err) {
          container.innerHTML = '<div style="padding:14px; color:#ef4444; font-family:var(--font-mono); font-size:12px;">Failed to load terminal engine. Check network connection.</div>';
          return;
        }
      }

      const isDark = (typeof S.currentTheme !== 'undefined' && S.currentTheme === 'dark') ||
                     (document.documentElement.getAttribute('data-theme') !== 'light');
      const termFs = getTerminalResponsiveFontSize();

      S._nativeTerminal = new Terminal({
        allowTransparency: true,
        cursorBlink: true,
        scrollback: 5000,
        scrollOnUserInput: true,
        fontSize: termFs,
        lineHeight: 1.15,
        fontWeight: isDark ? '500' : '600',
        fontWeightBold: '700',
        fontFamily: 'Consolas, "Liberation Mono", Menlo, Courier, monospace',
        theme: getTerminalTheme(isDark)
      });

      if (typeof FitAddon !== 'undefined' && FitAddon.FitAddon) {
        S._nativeFitAddon = new FitAddon.FitAddon();
        S._nativeTerminal.loadAddon(S._nativeFitAddon);
      }

      container.innerHTML = '';
      S._nativeTerminal.open(container);

      // Tap container anywhere to refocus terminal & auto-reconnect if disconnected
      container.addEventListener('click', () => {
        if (!S._nativeTermWs || (S._nativeTermWs.readyState !== WebSocket.OPEN && S._nativeTermWs.readyState !== WebSocket.CONNECTING)) {
          S._nativeTermWs = null;
          connectTerminalWebSocket();
        }
        if (S._nativeTerminal) {
          try {
            S._nativeTerminal.scrollToBottom();
            S._nativeTerminal.focus();
          } catch (e) {}
        }
      });

      // Pinch to zoom gesture support for mobile
      let _touchStartDist = 0;
      let _baseFontSize = termFs;

      container.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          _touchStartDist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          _baseFontSize = S._nativeTerminal.options.fontSize || getTerminalResponsiveFontSize();
        }
      }, { passive: true });

      container.addEventListener('touchmove', (e) => {
        if (e.touches.length === 2 && _touchStartDist > 0) {
          const dist = Math.hypot(
            e.touches[0].clientX - e.touches[1].clientX,
            e.touches[0].clientY - e.touches[1].clientY
          );
          const scale = dist / _touchStartDist;
          let newFs = Math.round((_baseFontSize * scale) * 2) / 2;
          newFs = Math.max(6, Math.min(18, newFs));
          if (S._nativeTerminal.options.fontSize !== newFs) {
            S._userZoomedTerm = true;
            S._nativeTerminal.options.fontSize = newFs;
            if (S._nativeFitAddon) {
              fitTerminalSafe();
              S._nativeTerminal.scrollToBottom();
              if (S._nativeTermWs && S._nativeTermWs.readyState === WebSocket.OPEN) {
                const resMsg = new TextEncoder().encode('1' + JSON.stringify({ columns: S._nativeTerminal.cols, rows: S._nativeTerminal.rows }));
                S._nativeTermWs.send(resMsg);
              }
            }
          }
        }
      }, { passive: true });

      setTimeout(() => {
        if (S._nativeFitAddon) {
          try {
            fitTerminalSafe();
            S._nativeTerminal.scrollToBottom();
          } catch (e) {}
        }
        try { S._nativeTerminal.focus(); } catch (e) {}
      }, 50);

      connectTerminalWebSocket();

      function _termHostname() {
        const h = (S.lastStatus && S.lastStatus.router && S.lastStatus.router.hostname)
          || (window._lastDataCache && window._lastDataCache.router && window._lastDataCache.router.hostname)
          || 'maxnet';
        return String(h).trim() || 'maxnet';
      }

      function updateTerminalLayout() {
        if (!document.body.classList.contains('terminal-active')) {
          document.documentElement.style.removeProperty('--vv-h');
          document.documentElement.style.removeProperty('--vv-top');
          return;
        }
        const panel = document.getElementById('acc-terminal-cli');
        if (!panel || (!panel.classList.contains('active') && !panel.classList.contains('page-active'))) return;

        // Lock visualViewport height & offsetTop so mobile soft keyboard never pushes top bar off-screen
        const vv = window.visualViewport;
        const vvH = vv ? Math.max(180, Math.round(vv.height)) : window.innerHeight;
        const vvTop = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
        document.documentElement.style.setProperty('--vv-h', `${vvH}px`);
        document.documentElement.style.setProperty('--vv-top', `${vvTop}px`);
        if (window.scrollY !== 0 || window.scrollX !== 0) {
          try { window.scrollTo(0, 0); } catch (e) {}
        }

        panel.style.removeProperty('top');
        panel.style.removeProperty('bottom');
        panel.style.removeProperty('position');
        panel.style.removeProperty('height');
        panel.style.removeProperty('width');

        const hostEl = document.getElementById('termHostTitle');
        if (hostEl) hostEl.textContent = `root@${_termHostname()}:~#`;
        const shellEl = document.getElementById('mnTermShell');
        if (shellEl) shellEl.style.removeProperty('max-height');
        container.style.removeProperty('height');

        if (S._nativeFitAddon && S._nativeTerminal) {
          try {
            if (!S._userZoomedTerm) {
              S._nativeTerminal.options.fontSize = getTerminalResponsiveFontSize();
            }
            fitTerminalSafe();
            S._nativeTerminal.scrollToBottom();
            const vp = container.querySelector('.xterm-viewport');
            if (vp) vp.scrollTop = vp.scrollHeight;
            if (S._nativeTermWs && S._nativeTermWs.readyState === WebSocket.OPEN) {
              const resMsg = new TextEncoder().encode('1' + JSON.stringify({ columns: S._nativeTerminal.cols, rows: S._nativeTerminal.rows }));
              S._nativeTermWs.send(resMsg);
            }
          } catch (e) {}
        }
      }

      window._updateTerminalLayout = updateTerminalLayout;
      if (!window._termLayoutListenersBound) {
        window._termLayoutListenersBound = true;
        const _onTermLayout = () => {
          if (typeof window._updateTerminalLayout === 'function') window._updateTerminalLayout();
        };
        if (window.visualViewport) {
          window.visualViewport.addEventListener('resize', _onTermLayout);
          window.visualViewport.addEventListener('scroll', _onTermLayout);
        }
        window.addEventListener('resize', _onTermLayout);
        window.addEventListener('scroll', () => {
          if (document.body.classList.contains('terminal-active') && (window.scrollY !== 0 || window.scrollX !== 0)) {
            window.scrollTo(0, 0);
            _onTermLayout();
          }
        }, { passive: true });
      }
      setTimeout(updateTerminalLayout, 50);
      setTimeout(updateTerminalLayout, 200);
      setTimeout(updateTerminalLayout, 450);
    }

export function clearTerminalScreen() {
      if (S._nativeTerminal) {
        try {
          S._nativeTerminal.clear();
          S._nativeTerminal.scrollToBottom();
          const vp = document.querySelector('#terminalContainer .xterm-viewport');
          if (vp) vp.scrollTop = vp.scrollHeight;
        } catch (e) {}
      }
      sendTerminalKey('CLEAR');
    }

export function toggleTermMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('termMoreMenuDropdown'), btn = document.getElementById('termMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display === 'none' || !dd.style.display;
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeTermMoreMenu() {
      const dd = document.getElementById('termMoreMenuDropdown'), btn = document.getElementById('termMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function copyTerminalOutput() {
      if (!S._nativeTerminal || !S._nativeTerminal.buffer) return;
      try {
        const b = S._nativeTerminal.buffer.active, lines = [];
        for (let i = 0; i < b.length; i++) { const l = b.getLine(i); if (l) lines.push(l.translateToString(true)); }
        navigator.clipboard.writeText(lines.join('\n').trim()).then(() => showToast('Terminal output copied', 'success', 1200)).catch(() => showToast('Copy failed', 'error'));
      } catch (e) { showToast('Copy unavailable', 'error'); }
    }

export function adjustTerminalFontSize(delta) {
      if (!S._nativeTerminal) return;
      S._userZoomedTerm = true;
      const cur = Number(S._nativeTerminal.options.fontSize || 13);
      S._nativeTerminal.options.fontSize = Math.max(9, Math.min(22, cur + delta));
      fitTerminalSafe();
      if (S._nativeTermWs && S._nativeTermWs.readyState === WebSocket.OPEN) {
        try { S._nativeTermWs.send(new TextEncoder().encode('1' + JSON.stringify({ columns: S._nativeTerminal.cols, rows: S._nativeTerminal.rows }))); } catch (e) {}
      }
      showToast(`Terminal text: ${S._nativeTerminal.options.fontSize}px`, 'info', 900);
    }

export function reconnectTerminalSession() {
      try { if (S._nativeTermWs) S._nativeTermWs.close(); } catch (e) {}
      if (typeof openTerminalSession === 'function') openTerminalSession();
      else if (typeof initNativeTerminal === 'function') initNativeTerminal(true);
      showToast('Reconnecting shell...', 'info', 1000);
    }

function _syncTermModUI() {
      const cBtn = document.getElementById('termKeyCtrl');
      const aBtn = document.getElementById('termKeyAlt');
      if (cBtn) { cBtn.classList.toggle('is-active', !!S._termCtrlMod); cBtn.setAttribute('aria-pressed', S._termCtrlMod ? 'true' : 'false'); }
      if (aBtn) { aBtn.classList.toggle('is-active', !!S._termAltMod); aBtn.setAttribute('aria-pressed', S._termAltMod ? 'true' : 'false'); }
    }

function _applyTermModifiers(data) {
      if (!data || (!S._termCtrlMod && !S._termAltMod)) return data;
      let out = '';
      if (S._termCtrlMod && data.length === 1) {
        const ch = data.charCodeAt(0);
        if (ch >= 64 && ch <= 95) out = String.fromCharCode(ch - 64);
        else if (ch >= 97 && ch <= 122) out = String.fromCharCode(ch - 96);
        else if (data === ' ') out = '\x00';
        else out = data;
      } else {
        out = data;
      }
      if (S._termAltMod) out = '\x1b' + out;
      S._termCtrlMod = false;
      S._termAltMod = false;
      _syncTermModUI();
      return out;
    }

export function sendTerminalKey(key) {
      if (key === 'CTRL') {
        S._termCtrlMod = !S._termCtrlMod;
        _syncTermModUI();
        if (S._nativeTerminal) { try { S._nativeTerminal.focus(); } catch (e) {} }
        return;
      }
      if (key === 'ALT') {
        S._termAltMod = !S._termAltMod;
        _syncTermModUI();
        if (S._nativeTerminal) { try { S._nativeTerminal.focus(); } catch (e) {} }
        return;
      }
      let code = '';
      if (key === 'ESC') code = '\x1b';
      else if (key === 'TAB') code = '\t';
      else if (key === 'CTRL_C') code = '\x03';
      else if (key === 'UP') code = '\x1b[A';
      else if (key === 'DOWN') code = '\x1b[B';
      else if (key === 'RIGHT') code = '\x1b[C';
      else if (key === 'LEFT') code = '\x1b[D';
      else if (key === 'HOME') code = '\x1b[H';
      else if (key === 'END') code = '\x1b[F';
      else if (key === 'PGUP') code = '\x1b[5~';
      else if (key === 'PGDN') code = '\x1b[6~';
      else if (key === 'CLEAR') code = 'clear\r';
      else if (key === 'ENTER') code = '\r';
      else code = key;

      if (code.length === 1 && (S._termCtrlMod || S._termAltMod)) {
        code = _applyTermModifiers(code);
      }

      sendRawToTerminal(code);
      if (S._nativeTerminal) {
        try {
          S._nativeTerminal.scrollToBottom();
          S._nativeTerminal.focus();
          const vp = document.querySelector('#terminalContainer .xterm-viewport');
          if (vp) vp.scrollTop = vp.scrollHeight;
        } catch (e) {}
      }
    }

export function submitMobileTermCmd(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      const input = document.getElementById('termQuickInput');
      if (!input) return;
      const cmd = input.value;
      const payloadStr = (cmd !== null && cmd !== undefined && cmd.trim() !== '') ? (cmd + '\r') : '\r';
      sendRawToTerminal(payloadStr);
      input.value = '';
      if (S._nativeTerminal) {
        try {
          S._nativeTerminal.scrollToBottom();
          const vp = document.querySelector('#terminalContainer .xterm-viewport');
          if (vp) vp.scrollTop = vp.scrollHeight;
        } catch (err) {}
      }
    }

export function connectTerminalWebSocket(attempt = 0) {
      if (S._nativeTermWs && (S._nativeTermWs.readyState === WebSocket.OPEN || S._nativeTermWs.readyState === WebSocket.CONNECTING)) return;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = (typeof localStorage !== 'undefined' ? localStorage.getItem('maxnet_token') : '') || '';
      const endpoints = [
        `${wsProtocol}//${window.location.host}/ws/terminal`,
        `${wsProtocol}//${window.location.hostname}:7682/ws/terminal`,
        `${wsProtocol}//${window.location.hostname}:7681/ws`
      ];
      const wsUrl = endpoints[Math.min(attempt, endpoints.length - 1)];

      try {
        const ws = new WebSocket(wsUrl, ['tty']);
        let openedOnce = false;
        S._nativeTermWs = ws;
        ws.binaryType = 'arraybuffer';

        ws.onopen = () => {
          openedOnce = true;
          const hostEl = document.getElementById('termHostTitle');
          const hName = (S.lastStatus && S.lastStatus.router && S.lastStatus.router.hostname)
            || (window._lastDataCache && window._lastDataCache.router && window._lastDataCache.router.hostname)
            || 'maxnet';
          if (hostEl) hostEl.textContent = `root@${hName}:~#`;
          ws.send(new TextEncoder().encode(JSON.stringify({ AuthToken: token })));
          if (S._nativeTerminal) {
            const cols = S._nativeTerminal.cols || 80;
            const rows = S._nativeTerminal.rows || 24;
            const resMsg = new TextEncoder().encode('1' + JSON.stringify({ columns: cols, rows: rows }));
            ws.send(resMsg);
            try { S._nativeTerminal.scrollToBottom(); } catch (e) {}
          }
          flushPendingTermInputs();
        };

        ws.onmessage = (e) => {
          const u8 = new Uint8Array(e.data);
          const cmd = String.fromCharCode(u8[0]);
          if (cmd === '0' && S._nativeTerminal) {
            S._nativeTerminal.write(u8.slice(1), () => {
              try {
                S._nativeTerminal.scrollToBottom();
                const vp = document.querySelector('#terminalContainer .xterm-viewport');
                if (vp) vp.scrollTop = vp.scrollHeight;
              } catch (e) {}
            });
          }
        };

        ws.onclose = () => {
          if (S._nativeTermWs === ws) S._nativeTermWs = null;
          if (!openedOnce && attempt < endpoints.length - 1) {
            connectTerminalWebSocket(attempt + 1);
            return;
          }
          const hostEl = document.getElementById('termHostTitle');
          const hName = (S.lastStatus && S.lastStatus.router && S.lastStatus.router.hostname)
            || (window._lastDataCache && window._lastDataCache.router && window._lastDataCache.router.hostname)
            || 'maxnet';
          if (hostEl) hostEl.textContent = `root@${hName} (offline)`;
          if (S._nativeTerminal && openedOnce) {
            S._nativeTerminal.writeln('\r\n\x1b[33m[Session disconnected. Tap terminal or press Enter to reconnect]\x1b[0m');
          }
        };

        ws.onerror = () => {
          if (!openedOnce && attempt < endpoints.length - 1) return;
          if (S._nativeTerminal) {
            S._nativeTerminal.writeln('\r\n\x1b[31m[WebSocket terminal connection failed: ensure maxnet_wsd terminal service is running]\x1b[0m');
          }
        };

        if (S._nativeTerminal && !S._nativeTerminal._maxnetDataBound) {
          S._nativeTerminal._maxnetDataBound = true;
          S._nativeTerminal.onData((data) => {
            if (S._nativeTerminal) {
              try {
                S._nativeTerminal.scrollToBottom();
                const vp = document.querySelector('#terminalContainer .xterm-viewport');
                if (vp) vp.scrollTop = vp.scrollHeight;
              } catch (e) {}
            }
            sendRawToTerminal(_applyTermModifiers(data));
          });
        }
      } catch (err) {
        S._nativeTermWs = null;
        if (S._nativeTerminal) {
          S._nativeTerminal.writeln('\r\n\x1b[31mFailed to establish terminal WebSocket: ' + err.message + '\x1b[0m');
        }
      }
    }

export function calcIpv4NetworkCidr(ip, prefix) {
      const pfx = Math.min(32, Math.max(1, parseInt(prefix, 10) || 24));
      const parts = String(ip || '').trim().split('.');
      if (parts.length !== 4 || parts.some(x => !/^\d+$/.test(x) || Number(x) < 0 || Number(x) > 255)) {
        return `10.0.0.0/${pfx}`;
      }
      const ipInt = (((Number(parts[0]) << 24) >>> 0) + (Number(parts[1]) << 16) + (Number(parts[2]) << 8) + Number(parts[3])) >>> 0;
      const mask = pfx === 32 ? 0xffffffff : ((0xffffffff << (32 - pfx)) >>> 0);
      const net = (ipInt & mask) >>> 0;
      return `${(net >>> 24) & 255}.${(net >>> 16) & 255}.${(net >>> 8) & 255}.${net & 255}/${pfx}`;
    }

export function formatTsPrefixSummary(pfxOrMode, routeStr) {
      const pfx = parseInt(pfxOrMode, 10);
      if (pfxOrMode === 'custom' || String(routeStr || '').includes(',')) {
        const count = String(routeStr || '').split(',').map(s => s.trim()).filter(Boolean).length;
        return `${count || 0} custom route${count === 1 ? '' : 's'} will be advertised via Tailscale`;
      }
      if (!Number.isFinite(pfx) || pfx < 1 || pfx > 32) return '';
      const total = Math.pow(2, 32 - pfx);
      const hosts = pfx >= 31 ? total : Math.max(0, total - 2);
      const fmtHosts = hosts >= 1000000 ? `${(hosts / 1000000).toFixed(2)}M` : hosts.toLocaleString();
      return `Mask /${pfx} covers ${fmtHosts} usable LAN addresses (${routeStr})`;
    }

export function normalizeTsRoutesCsv(raw) {
      const tokens = String(raw || '').split(/[\s,]+/).map(s => s.trim()).filter(Boolean);
      if (tokens.length === 0) return { ok: false, error: 'Enter at least one CIDR subnet (e.g. 192.168.10.0/24).' };
      const out = [];
      const seen = new Set();
      for (const item of tokens) {
        if (item === '0.0.0.0/0' || item === '::/0') {
          return { ok: false, error: 'Use "Advertise as Exit Node" toggle instead of 0.0.0.0/0 or ::/0.' };
        }
        const slashIdx = item.lastIndexOf('/');
        if (slashIdx <= 0) return { ok: false, error: `Missing /prefix in "${item}".` };
        const addr = item.slice(0, slashIdx);
        const pfxStr = item.slice(slashIdx + 1);
        if (!/^\d+$/.test(pfxStr)) return { ok: false, error: `Invalid prefix "/${pfxStr}" in "${item}".` };
        const pfx = Number(pfxStr);
        let canon = item;
        if (addr.includes('.')) {
          const octets = addr.split('.');
          if (octets.length !== 4 || octets.some(o => !/^\d+$/.test(o) || Number(o) > 255) || pfx < 1 || pfx > 32) {
            return { ok: false, error: `Invalid IPv4 CIDR "${item}".` };
          }
          canon = calcIpv4NetworkCidr(addr, pfx);
        } else if (addr.includes(':')) {
          if (pfx < 1 || pfx > 128) return { ok: false, error: `Invalid IPv6 CIDR "${item}".` };
        } else {
          return { ok: false, error: `Invalid CIDR "${item}".` };
        }
        if (!seen.has(canon)) { seen.add(canon); out.push(canon); }
      }
      return { ok: true, csv: out.join(',') };
    }

export function selectTsSubnetPrefixPreset(preset) {
      const st = window._tsModalSubnetState || {};
      st.prefix = preset;
      window._tsModalSubnetState = st;
      document.querySelectorAll('#tsSubnetPresetGroup .dns-preset-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tsPrefix === preset);
      });
      const inp = document.getElementById('modalInput_ts_custom_routes');
      const preview = document.getElementById('tsSubnetPreviewText');
      const summary = document.getElementById('tsSubnetHostSummary');
      if (preset !== 'custom') {
        const effPfx = preset === 'auto' ? (st.lanPfx || 24) : Number(preset);
        const cidr = calcIpv4NetworkCidr(st.lanIp || '10.0.0.1', effPfx);
        if (inp) inp.value = cidr;
        if (preview) preview.textContent = cidr;
        if (summary) summary.textContent = formatTsPrefixSummary(effPfx, cidr);
      } else {
        const cur = (st.custom || (inp ? inp.value : '') || '').trim();
        if (inp && cur) inp.value = cur;
        if (preview) preview.textContent = cur || '--';
        if (summary) summary.textContent = formatTsPrefixSummary('custom', cur);
      }
    }

export function onTsCustomRoutesInput(val) {
      const st = window._tsModalSubnetState || {};
      const trimmed = String(val || '').trim();
      const autoCidr = calcIpv4NetworkCidr(st.lanIp || '10.0.0.1', st.lanPfx || 24);
      const matchingPreset = ['24', '22', '20', '16', '8', '25', '26', '28'].find(
        p => calcIpv4NetworkCidr(st.lanIp || '10.0.0.1', Number(p)) === trimmed
      );
      let nextPreset = 'custom';
      if (trimmed === autoCidr) nextPreset = 'auto';
      else if (matchingPreset) nextPreset = matchingPreset;

      st.prefix = nextPreset;
      if (nextPreset === 'custom') st.custom = trimmed;
      window._tsModalSubnetState = st;
      document.querySelectorAll('#tsSubnetPresetGroup .dns-preset-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tsPrefix === nextPreset);
      });
      const parsed = normalizeTsRoutesCsv(trimmed);
      const preview = document.getElementById('tsSubnetPreviewText');
      const summary = document.getElementById('tsSubnetHostSummary');
      if (preview) {
        preview.textContent = parsed.ok ? parsed.csv : (trimmed || '--');
        preview.style.color = parsed.ok ? '#10b981' : '#ef4444';
      }
      if (summary) {
        summary.textContent = parsed.ok ? formatTsPrefixSummary(nextPreset === 'auto' ? st.lanPfx : nextPreset, parsed.csv) : (parsed.error || '');
      }
    }

export function selectTsExitNodeChoice(choice) {
      window._tsModalExitChoice = choice || '';
      document.querySelectorAll('#tsExitNodeRadioGroup .opmode-radio-row').forEach(btn => {
        btn.classList.toggle('active', (btn.dataset.tsExit || '') === (choice || ''));
      });
      const customInp = document.getElementById('modalInput_ts_exit_node_custom');
      if (customInp) customInp.value = '';
    }

export function selectTsNetfilterChoice(mode) {
      window._tsModalNetfilterChoice = mode || 'on';
      document.querySelectorAll('#tsNetfilterRadioGroup .opmode-radio-row').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tsNf === (mode || 'on'));
      });
    }

export function countHostsInCidr(cidr) {
      const pfx = parseInt(String(cidr || '').split('/')[1], 10);
      if (!Number.isFinite(pfx) || pfx < 1 || pfx > 32) return '--';
      if (pfx === 32) return '1 IP';
      const total = Math.pow(2, 32 - pfx);
      const hosts = pfx === 31 ? 2 : Math.max(0, total - 2);
      return hosts >= 1000000 ? `${(hosts / 1000000).toFixed(1)}M devices` : `${hosts.toLocaleString()} devices`;
    }

export function selectTsAddRoutePrefix(pfx) {
      window._tsModalAddRoutePrefix = String(pfx || '24');
      document.querySelectorAll('#tsAddRoutePrefixGroup .dns-preset-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.addPfx === window._tsModalAddRoutePrefix);
      });
      const inp = document.getElementById('modalInput_ts_route_ip');
      if (inp) {
        const cur = inp.value.trim();
        if (cur.includes('/')) {
          inp.value = `${cur.split('/')[0]}/${window._tsModalAddRoutePrefix}`;
        }
        onTsAddRouteInput(inp.value);
      } else {
        onTsAddRouteInput('');
      }
    }

export function onTsAddRouteInput(val) {
      const raw = String(val || '').trim();
      let pfx = window._tsModalAddRoutePrefix || '24';
      let ipPart = raw;
      if (raw.includes('/')) {
        const split = raw.split('/');
        ipPart = split[0].trim();
        if (/^\d+$/.test(split[1].trim())) {
          const parsedPfx = Number(split[1].trim());
          if (parsedPfx >= 1 && parsedPfx <= 32) {
            pfx = String(parsedPfx);
            window._tsModalAddRoutePrefix = pfx;
            document.querySelectorAll('#tsAddRoutePrefixGroup .dns-preset-pill').forEach(btn => {
              btn.classList.toggle('active', btn.dataset.addPfx === pfx);
            });
          }
        }
      }
      const previewEl = document.getElementById('tsAddRoutePreview');
      const summaryEl = document.getElementById('tsAddRouteHostSummary');
      if (!ipPart) {
        if (previewEl) { previewEl.textContent = '--'; previewEl.style.color = 'var(--text-dim)'; }
        if (summaryEl) summaryEl.textContent = countHostsInCidr(`0.0.0.0/${pfx}`);
        return;
      }
      const candidate = `${ipPart}/${pfx}`;
      const parsed = normalizeTsRoutesCsv(candidate);
      if (previewEl) {
        previewEl.textContent = parsed.ok ? parsed.csv : 'Enter valid IP';
        previewEl.style.color = parsed.ok ? '#10b981' : '#ef4444';
      }
      if (summaryEl) {
        summaryEl.textContent = parsed.ok ? countHostsInCidr(parsed.csv) : (parsed.error || '');
      }
    }

export async function quickSwitchTsPrefix(prefix) {
      const pfx = String(prefix || 'auto');
      const pfxEl = document.getElementById('tsSubnetPrefix');
      if (pfxEl) pfxEl.value = pfx;
      document.querySelectorAll('#tsQuickPrefixBar .dns-preset-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.quickPfx === pfx);
      });
      await applyTailscalePrefs();
    }

export async function removeTsCustomRoute(cidr) {
      const target = String(cidr || '').trim();
      if (!target) return;
      const customEl = document.getElementById('tsCustomRoutes');
      if (!customEl) return;
      const tokens = customEl.value.split(',').map(s => s.trim()).filter(Boolean).filter(s => s !== target);
      customEl.value = tokens.join(',');
      if ((document.getElementById('tsSubnetPrefix')?.value || '') === 'custom' && tokens.length === 0) {
        document.getElementById('tsSubnetPrefix').value = 'auto';
      }
      await applyTailscalePrefs();
    }

export function renderTsRoutesTable(data) {
      const tbody = document.getElementById('tsRoutesTableBody');
      if (!tbody) return;
      const lanIp = data.lan_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || window.location.hostname || '10.0.0.1';
      const lanPfx = Number(data.lan_prefix) || 24;
      const subPrefix = data.subnet_prefix || 'auto';
      const customRaw = (data.custom_routes || '').trim();
      const customList = customRaw ? customRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
      const rows = [];

      let primaryCidr = '';
      if (subPrefix !== 'custom') {
        const effPfx = subPrefix === 'auto' ? lanPfx : (Number(subPrefix) || lanPfx);
        primaryCidr = calcIpv4NetworkCidr(lanIp, effPfx);
        rows.push({ cidr: primaryCidr, kind: 'primary' });
      }
      customList.forEach(c => {
        if (c && c !== primaryCidr) rows.push({ cidr: c, kind: 'custom' });
      });

      const hintSub = document.getElementById('tsRoutesHintSub');
      if (hintSub) {
        const statusTxt = data.share_lan ? 'Active on Tailscale' : 'Saved (Turn on Share Local Network above)';
        hintSub.textContent = `${rows.length} route${rows.length === 1 ? '' : 's'} configured • ${statusTxt}`;
      }

      if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-dim); padding:10px;">No custom routes added yet. Click + Add Route.</td></tr>';
        return;
      }

      tbody.innerHTML = rows.map(r => {
        const badge = r.kind === 'primary'
          ? '<span class="mn-pill mn-pill-info">Router LAN</span>'
          : '<span class="mn-pill mn-pill-good">Custom</span>';
        const act = r.kind === 'primary'
          ? '<span style="font-size:10.5px; color:var(--text-dim);">Auto</span>'
          : `<button type="button" class="round-action-btn" title="Remove route" data-cidr="${escapeHtml(r.cidr)}" onclick="removeTsCustomRoute(this.dataset.cidr)" style="width:26px; height:26px; min-width:26px; color:#ef4444;"><svg viewBox="0 0 24 24" style="width:13px; height:13px;"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>`;
        return `
          <tr>
            <td style="font-family:var(--font-mono); font-weight:700;">${escapeHtml(r.cidr)}</td>
            <td>${badge}</td>
            <td style="color:var(--text-dim);">${escapeHtml(countHostsInCidr(r.cidr))}</td>
            <td style="text-align:right;">${act}</td>
          </tr>
        `;
      }).join('');
    }

export function setTailscaleLoginState(isLoggedIn) {
      const loggedOutSec = document.getElementById('tsLoggedOutSettings');
      const connectedSec = document.getElementById('tsConnectedSettings');
      const connActionsSec = document.getElementById('tsConnectedServiceActions');
      if (loggedOutSec) loggedOutSec.style.display = isLoggedIn ? 'none' : 'block';
      if (connectedSec) connectedSec.style.display = isLoggedIn ? 'block' : 'none';
      if (connActionsSec) connActionsSec.style.display = isLoggedIn ? 'block' : 'none';
    }

export function updateTailscaleWebLoginUrl(url) {
      S._currentTsAuthUrl = url || '';
      const subEl = document.getElementById('tsWebLoginSub');
      const openBtn = document.getElementById('btnTsOpenLink');
      const copyBtn = document.getElementById('btnTsCopyLink');

      if (url) {
        if (subEl) {
          subEl.innerHTML = `Link ready: <span style="color:#38bdf8; font-family:var(--font-mono); word-break:break-all;">${escapeHtml(url)}</span>`;
        }
        const safeUrl = safeHttpUrl(url);
        if (openBtn && safeUrl) { openBtn.href = safeUrl; openBtn.style.display = 'inline-flex'; }
        else if (openBtn) { openBtn.removeAttribute('href'); openBtn.style.display = 'none'; }
        if (copyBtn) copyBtn.style.display = 'inline-flex';
      } else {
        if (subEl) {
          subEl.textContent = 'Generate authentication link to sign in via browser';
        }
        if (openBtn) openBtn.style.display = 'none';
        if (copyBtn) copyBtn.style.display = 'none';
      }
    }

export function renderTailscaleAccount(data) {
      if (!data) return;
      const user = data.user || {};
      const nameEl = document.getElementById('tsUserDisplayName');
      const emailEl = document.getElementById('tsUserLoginName');
      const domainEl = document.getElementById('tsTailnetDomain');
      const meshNodesBadge = document.getElementById('tsMeshNodesBadge');
      const avatarImg = document.getElementById('tsUserAvatarImg');
      const avatarBlank = document.getElementById('tsUserAvatarBlank');

      const isRunning = (data.backend_state === 'Running');
      const hasUser = isRunning && user && (user.DisplayName || user.LoginName);
      const isLoggedIn = isRunning && (hasUser || !!data.tailscale_ip);

      setTailscaleLoginState(isLoggedIn);

      if (hasUser) {
        if (nameEl) nameEl.textContent = user.DisplayName || user.LoginName;
        if (emailEl) emailEl.textContent = user.LoginName || 'Tailscale Operator';
      } else {
        if (nameEl) nameEl.textContent = 'Not Signed In';
        if (emailEl) emailEl.textContent = 'Disconnected from tailnet';
      }

      if (domainEl) {
        domainEl.textContent = (isRunning && data.tailnet) ? data.tailnet : 'Disconnected';
      }

      const onlineCount = isRunning ? (data.devices_online || 0) : 0;
      const totalCount = isRunning ? (data.devices_total || 0) : 0;

      if (meshNodesBadge) {
        meshNodesBadge.innerHTML = `<span id="tsOnlineCountBadge">${onlineCount} Online</span> / <span id="tsTotalCountBadge">${totalCount} Total</span>`;
        meshNodesBadge.className = isRunning ? 'setting-status-badge badge-active' : 'setting-status-badge badge-disabled';
      }

      // Profile picture or blank avatar silhouette
      const picUrl = safeHttpUrl(user.ProfilePicURL || data.profile_pic_url || '');
      if (avatarImg && avatarBlank) {
        if (picUrl && hasUser) {
          avatarImg.src = picUrl;
          avatarImg.style.display = 'block';
          avatarBlank.style.display = 'none';
        } else {
          avatarImg.style.display = 'none';
          avatarBlank.style.display = 'block';
        }
      }
    }

export function renderTailscaleDevices(data) {
      const container = document.getElementById('tsDevicesContainer');
      const foldCount = document.getElementById('tsFoldDevCount');
      if (!container) return;

      const isRunning = (data && data.backend_state === 'Running');
      if (!isRunning) {
        if (foldCount) foldCount.textContent = '0 online';
        container.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-dim); font-size:11.5px; font-family:var(--font-mono); border-radius:8px;">No connected devices. Sign in to Tailscale first.</div>';
        return;
      }

      const peers = data.peers || [];
      const onlineNum = peers.filter(p => !!p.online).length;
      if (foldCount) foldCount.textContent = `${onlineNum} online / ${peers.length}`;
      if (peers.length === 0) {
        container.innerHTML = `
          <div class="setting-row-item" style="color:var(--text-dim); font-size:11.5px; font-family:var(--font-mono); padding:10px 14px;">
            No other devices connected yet.
          </div>
        `;
        return;
      }

      let html = '';
      peers.forEach(p => {
        const pName = p.name || p.hostname || 'Mesh Peer';
        const pIp = p.ip || '--';
        const pOs = (p.os || 'linux').toUpperCase();
        const isOnline = !!p.online;
        const lastSeen = p.last_seen && p.last_seen !== '0001-01-01T00:00:00Z' ? p.last_seen.split('T')[0] : '';
        const pathLabel = p.cur_addr ? `Direct (${p.cur_addr})` : (p.relay ? `Relay: ${p.relay}` : '');
        const routesList = Array.isArray(p.routes) && p.routes.length > 0 ? p.routes.join(', ') : '';
        const badges = [];
        if (p.exit_node) badges.push('<span class="mn-pill mn-pill-info" style="margin-left:5px;">Active Exit</span>');
        else if (p.exit_node_option) badges.push('<span class="mn-pill mn-pill-neutral" style="margin-left:5px;">Exit Node</span>');

        const metaParts = [escapeHtml(pIp), escapeHtml(pOs)];
        if (isOnline && pathLabel) metaParts.push(escapeHtml(pathLabel));
        if (!isOnline && lastSeen) metaParts.push(`Seen ${escapeHtml(lastSeen)}`);
        const routeLine = routesList ? `<div style="font-size:10.5px; color:var(--text-dim); font-family:var(--font-mono); margin-top:2px;">Subnets: ${escapeHtml(routesList)}</div>` : '';

        html += `
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">${escapeHtml(pName)}${badges.join('')}</span>
              <span class="setting-label-sub">${metaParts.join(' &bull; ')}</span>
              ${routeLine}
            </div>
            <div class="setting-control-col" style="display:flex; align-items:center; gap:6px;">
              ${isOnline && pIp !== '--' ? `<button type="button" class="round-action-btn" title="Ping peer over Tailscale" data-ip="${escapeHtml(pIp)}" data-name="${escapeHtml(pName)}" onclick="pingTailscalePeer(this.dataset.ip, this.dataset.name)" style="width:28px; height:28px; min-width:28px;"><svg viewBox="0 0 24 24" style="width:13px; height:13px;"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></button>` : ''}
              ${pIp !== '--' ? `<button type="button" class="round-action-btn" title="Copy Peer IP" data-copy="${escapeHtml(pIp)}" onclick="navigator.clipboard?.writeText(this.dataset.copy||''); if(typeof showToast==='function')showToast('Copied '+(this.dataset.copy||''),'success');" style="width:28px; height:28px; min-width:28px;"><svg viewBox="0 0 24 24" style="width:13px; height:13px;"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>` : ''}
              <span class="mn-pill ${isOnline ? 'mn-pill-good' : 'mn-pill-neutral'}">${isOnline ? 'Online' : 'Offline'}</span>
            </div>
          </div>
        `;
      });

      container.innerHTML = html;
    }

export function applyTailscaleControlsAvailability(installed) {
      const toggle = document.getElementById('tsMasterToggle');
      if (toggle) {
        toggle.disabled = !installed;
        if (!installed) toggle.checked = false;
      }
      const ctrlSec = document.getElementById('tsControlsSection');
      if (ctrlSec) {
        ctrlSec.classList.toggle('setting-ap-disabled', !installed);
        ctrlSec.querySelectorAll('input, button, select').forEach(el => {
          el.disabled = !installed;
        });
      }
    }

export function initTerminalCli() {
  S._nativeTerminal = null;
  S._nativeFitAddon = null;
  S._nativeTermWs = null;
  S._userZoomedTerm = false;
  S._termLoadingPromise = null;
  S._pendingTermInputs = [];
  window.clearTerminalScreen = clearTerminalScreen;
  window.toggleTermMoreMenu = toggleTermMoreMenu;
  window.closeTermMoreMenu = closeTermMoreMenu;
  window.copyTerminalOutput = copyTerminalOutput;
  window.adjustTerminalFontSize = adjustTerminalFontSize;
  window.reconnectTerminalSession = reconnectTerminalSession;
  window.sendTerminalKey = sendTerminalKey;
  window.submitMobileTermCmd = submitMobileTermCmd;
  S._currentTsAuthUrl = '';
}
