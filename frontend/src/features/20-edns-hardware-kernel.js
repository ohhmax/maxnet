// MAXNET Router OS — Encrypted DNS, GPIO & Kernel Tuning
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { apiFetch } from './01-core-auth.js';
import { openSettingPage } from './02-settings-shell.js';
import { openModalOverlay } from './05-topology.js';
import { loadUsbVbusStatus } from './10-security-sessions.js';
import { showToast } from './18-firmware-backup.js';
import { escapeHtml } from './21-wifi-radar-webui.js';

export function openEncryptedDnsFromNetwork() {
      window._ednsReturnToNetwork = true;
      openSettingPage('acc-encrypted-dns', true);
    }

export function _syncEdnsRadio(el, on) {
      if (!el) return;
      el.classList.toggle('is-selected', !!on);
      const ind = el.querySelector('.opmode-radio-indicator');
      if (ind) ind.classList.toggle('is-selected', !!on);
      const dot = el.querySelector('.opmode-radio-dot');
      if (dot) dot.style.opacity = on ? '1' : '0';
    }

export function _syncEdnsFormVisibility() {
      const cfgSec = document.getElementById('ednsConfigSections');
      if (cfgSec) cfgSec.style.display = S._ednsSelMode === 'off' ? 'none' : 'block';
      _syncEdnsRadio(document.getElementById('ednsModeOff'), S._ednsSelMode === 'off');
      _syncEdnsRadio(document.getElementById('ednsModeDoh'), S._ednsSelMode === 'doh');
      _syncEdnsRadio(document.getElementById('ednsModeDot'), S._ednsSelMode === 'dot');

      document.querySelectorAll('[data-edns-prov]').forEach(el => {
        _syncEdnsRadio(el, el.getAttribute('data-edns-prov') === S._ednsSelProv);
      });

      const nidWrap = document.getElementById('ednsNextDnsWrap');
      const cusWrap = document.getElementById('ednsCustomWrap');
      const cusDoh = document.getElementById('ednsCustomDohField');
      const cusDot = document.getElementById('ednsCustomDotField');
      if (nidWrap) nidWrap.style.display = S._ednsSelProv === 'nextdns' ? 'block' : 'none';
      if (cusWrap) cusWrap.style.display = S._ednsSelProv === 'custom' ? 'block' : 'none';
      if (cusDoh) cusDoh.style.display = S._ednsSelMode === 'doh' ? 'block' : 'none';
      if (cusDot) cusDot.style.display = S._ednsSelMode === 'dot' ? 'block' : 'none';
    }

export function selectEdnsMode(mode) {
      S._ednsSelMode = (mode === 'doh' || mode === 'dot') ? mode : 'off';
      _syncEdnsFormVisibility();
    }

export function selectEdnsProvider(prov) {
      S._ednsSelProv = prov || 'cloudflare';
      _syncEdnsFormVisibility();
    }

export function _renderEdnsSummary(data) {
      const el = document.getElementById('disp_encrypted_dns');
      if (!el || !data) return;
      if (data.mode === 'doh') {
        el.textContent = `DoH · ${data.provider_label || data.provider}${data.active ? ' (Active)' : ' (Stopped)'}`;
      } else if (data.mode === 'dot') {
        el.textContent = `DoT · ${data.provider_label || data.provider}${data.active ? ' (Active)' : ' (Stopped)'}`;
      } else {
        el.textContent = 'Off · Standard UDP DNS';
      }
    }

export function _renderEdnsUI(data) {
      if (!data) return;
      S._ednsState = data;
      S._ednsSelMode = data.mode || 'off';
      S._ednsSelProv = data.provider || 'cloudflare';
      _renderEdnsSummary(data);

      const badge = document.getElementById('ednsHeaderBadge');
      const title = document.getElementById('ednsStatusTitle');
      const sub = document.getElementById('ednsStatusSub');
      const pill = document.getElementById('ednsStatusPill');
      const disBtn = document.getElementById('btnEdnsDisable');

      if (data.mode === 'doh' || data.mode === 'dot') {
        const proto = data.mode === 'doh' ? 'DoH (HTTPS :443)' : 'DoT (TLS :853)';
        if (title) title.textContent = `${proto} · ${data.provider_label || data.provider}`;
        if (sub) sub.textContent = data.active
          ? `Active via 127.0.0.1#${data.active_port} · Adblock compatible`
          : `Configured but engine is not running yet`;
        if (pill) {
          pill.textContent = data.active ? 'ACTIVE' : 'STOPPED';
          pill.className = `mn-pill mn-pill-mono ${data.active ? 'mn-pill-ok' : 'mn-pill-warn'}`;
        }
        if (badge) badge.textContent = data.mode.toUpperCase();
        if (disBtn) disBtn.style.display = '';
      } else {
        if (title) title.textContent = 'Standard Unencrypted DNS';
        if (sub) sub.textContent = 'DNS queries are sent over plain UDP port 53';
        if (pill) {
          pill.textContent = 'OFF';
          pill.className = 'mn-pill mn-pill-mono mn-pill-neutral';
        }
        if (badge) badge.textContent = 'OFF';
        if (disBtn) disBtn.style.display = 'none';
      }

      const dohSub = document.getElementById('ednsDohEngineSub');
      const dohPill = document.getElementById('ednsDohEnginePill');
      const dohBtn = document.getElementById('btnInstallDoh');
      if (dohSub) dohSub.textContent = data.doh_installed ? (data.doh_running ? 'Installed · Running on :5053' : 'Installed · Ready (87 KiB)') : 'Not installed (~87 KiB package)';
      if (dohPill) {
        dohPill.textContent = data.doh_installed ? (data.doh_running ? 'RUNNING' : 'READY') : 'MISSING';
        dohPill.style.display = data.doh_installed ? '' : 'none';
      }
      if (dohBtn) dohBtn.style.display = data.doh_installed ? 'none' : '';

      const dotSub = document.getElementById('ednsDotEngineSub');
      const dotPill = document.getElementById('ednsDotEnginePill');
      const dotBtn = document.getElementById('btnInstallDot');
      if (dotSub) dotSub.textContent = data.dot_installed ? (data.dot_running ? 'Installed · Running on :5453' : 'Installed · Ready (61 KiB)') : 'Not installed (~61 KiB package)';
      if (dotPill) {
        dotPill.textContent = data.dot_installed ? (data.dot_running ? 'RUNNING' : 'READY') : 'MISSING';
        dotPill.style.display = data.dot_installed ? '' : 'none';
      }
      if (dotBtn) dotBtn.style.display = data.dot_installed ? 'none' : '';

      const nid = document.getElementById('ednsNextDnsId');
      const cUrl = document.getElementById('ednsCustomDohUrl');
      const cHost = document.getElementById('ednsCustomDotHost');
      const cIps = document.getElementById('ednsCustomIps');
      const fTog = document.getElementById('ednsForceToggle');
      const fbTog = document.getElementById('ednsFallbackToggle');
      if (nid) nid.value = data.nextdns_id || '';
      if (cUrl) cUrl.value = data.custom_doh_url || '';
      if (cHost) cHost.value = data.custom_dot_host || '';
      if (cIps) cIps.value = data.custom_ips || '';
      if (fTog) fTog.checked = !!data.force_dns;
      if (fbTog) fbTog.checked = !!data.fallback_plain;

      _syncEdnsFormVisibility();
    }

export async function loadEncryptedDnsSummary() {
      try {
        const res = await apiFetch('/cgi-bin/encrypted_dns', { cache: 'no-store' });
        const data = await res.json();
        if (data && data.status === 'ok') _renderEdnsSummary(data);
      } catch (e) {}
    }

export async function loadEncryptedDns() {
      try {
        const res = await apiFetch('/cgi-bin/encrypted_dns', { cache: 'no-store' });
        const data = await res.json();
        if (data && data.status === 'ok') _renderEdnsUI(data);
      } catch (e) {
        showToast('Failed to load Encrypted DNS: ' + e.message, 'error');
      }
    }

export async function installEdnsEngine(engine) {
      const btn = document.getElementById(engine === 'doh' ? 'btnInstallDoh' : 'btnInstallDot');
      const pkgLabel = engine === 'doh' ? 'https-dns-proxy (DoH)' : 'stubby (DoT)';
      if (btn) { btn.disabled = true; btn.textContent = 'Installing...'; }
      showToast(`Installing ${pkgLabel}...`, 'info', 8000);
      try {
        const res = await apiFetch('/cgi-bin/encrypted_dns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'install_engine', engine })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderEdnsUI(data);
          showToast(`${pkgLabel} installed!`, 'success');
        } else {
          showToast(data?.message || 'Install failed', 'error', 6000);
        }
      } catch (e) {
        showToast('Install error: ' + e.message, 'error');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Install'; }
      }
    }

export async function applyEncryptedDns() {
      const btn = document.getElementById('btnEdnsApply');
      const payload = {
        action: 'apply',
        mode: S._ednsSelMode,
        provider: S._ednsSelProv,
        nextdns_id: (document.getElementById('ednsNextDnsId')?.value || '').trim(),
        custom_doh_url: (document.getElementById('ednsCustomDohUrl')?.value || '').trim(),
        custom_dot_host: (document.getElementById('ednsCustomDotHost')?.value || '').trim(),
        custom_ips: (document.getElementById('ednsCustomIps')?.value || '').trim(),
        force_dns: !!document.getElementById('ednsForceToggle')?.checked,
        fallback_plain: !!document.getElementById('ednsFallbackToggle')?.checked
      };
      if (btn) { btn.disabled = true; btn.textContent = 'Applying...'; }
      try {
        const res = await apiFetch('/cgi-bin/encrypted_dns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderEdnsUI(data);
          showToast(data.mode === 'off' ? 'Standard DNS restored' : `Encrypted DNS (${data.mode.toUpperCase()}) enabled`, 'success');
        } else {
          showToast(data?.message || 'Apply failed', 'error', 6000);
        }
      } catch (e) {
        showToast('Apply error: ' + e.message, 'error');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Apply DNS'; }
      }
    }

export async function disableEncryptedDns() {
      try {
        const res = await apiFetch('/cgi-bin/encrypted_dns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'disable' })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderEdnsUI(data);
          showToast('Encrypted DNS turned off', 'success');
        } else {
          showToast(data?.message || 'Failed to turn off', 'error');
        }
      } catch (e) {
        showToast('Error: ' + e.message, 'error');
      }
    }

export async function testEncryptedDns() {
      const btn = document.getElementById('btnEdnsTest');
      const out = document.getElementById('ednsTestResult');
      if (btn) { btn.disabled = true; btn.textContent = 'Testing...'; }
      if (out) { out.style.display = 'block'; out.textContent = 'Running DNS query test...'; out.style.color = 'var(--text-muted)'; }
      try {
        const res = await apiFetch('/cgi-bin/encrypted_dns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'test' })
        });
        const data = await res.json();
        if (out) {
          if (data && data.ok) {
            out.textContent = `PASS · ${data.host} -> ${data.resolved_ip} (${data.latency_ms} ms)`;
            out.style.color = '#10b981';
          } else {
            out.textContent = `FAIL · Unable to resolve ${data?.host || 'cloudflare.com'} (${data?.latency_ms || 0} ms)`;
            out.style.color = '#f87171';
          }
        }
      } catch (e) {
        if (out) { out.textContent = 'Test error: ' + e.message; out.style.color = '#f87171'; }
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Test DNS Latency'; }
      }
    }

export function formatLedProfileLabel(profile) {
      const map = {
        auto: 'Auto Gateway Intelligence • Dynamic network & boot state',
        purple: 'Cyber Purple • Red + Blue solid glow',
        cyan: 'Ocean Cyan • Green + Blue solid glow',
        amber: 'Warm Amber • Red + Green solid glow',
        white: 'Pure White • All RGB channels ON',
        blue_solid: 'Arctic Blue • Solid blue indicator',
        green_solid: 'Emerald Calm • Solid green indicator',
        red_solid: 'Crimson Alert • Solid red indicator',
        rainbow: 'RGB Spectrum Cycle • Smooth 6-color cycle',
        traffic: 'Live WAN Traffic • Netdev RX/TX activity pulse',
        thermal: 'Thermal Monitor • Red warning above 75°C',
        heartbeat: 'System Heartbeat • Periodic green load pulse',
        stealth: 'Stealth Dark Mode • All status LEDs disabled',
        custom_rgb: 'Custom RGB Mixer • Individual R/G/B control'
      };
      return map[profile] || map.auto;
    }

export function formatResetGestureLabel(act) {
      if (act === 'toggle_ap_mode') return 'Switch Main Router <-> AP Mode (Default)';
      if (act === 'wifi_toggle') return 'Toggle Wi-Fi Radios (On/Off)';
      if (act === 'led_stealth') return 'Toggle LED Stealth Mode (Lights On/Off)';
      if (act === 'reboot') return 'Reboot Router';
      return 'Disabled';
    }

export function buildResetGestureOptionsHtml(selectedAct) {
      const norm = (!selectedAct || selectedAct === 'none') ? 'disabled' : selectedAct;
      return S.RESET_GESTURE_OPTIONS.map(([val, label]) =>
        `<option value="${val}" ${norm === val ? 'selected' : ''}>${escapeHtml(label)}</option>`
      ).join('');
    }

export async function fetchHwGesturesConfig() {
      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures?action=get');
        const data = await res.json();
        if (!data || data.status !== 'ok') return;

        const g = data.reset_gestures || {};
        const q = data.led_quiet || { enabled: false, start: '23:00', end: '06:00' };
        S._cachedHwGestures = {
          led_profile: data.led_profile || 'auto',
          led_quiet: { enabled: !!q.enabled, start: q.start || '23:00', end: q.end || '06:00' },
          press_10s: g.press_10s || 'factory_reset',
          single_click: g.single_click || 'disabled',
          double_click: g.double_click || 'toggle_ap_mode',
          triple_click: g.triple_click || 'disabled'
        };

        const autoToggle = document.getElementById('hwLedAutoToggle');
        if (autoToggle) autoToggle.checked = (data.led_auto !== false);

        const dispProf = document.getElementById('disp_led_profile');
        if (dispProf) dispProf.textContent = formatLedProfileLabel(S._cachedHwGestures.led_profile);

        const dispQuiet = document.getElementById('disp_led_quiet_hours');
        if (dispQuiet) {
          dispQuiet.textContent = S._cachedHwGestures.led_quiet.enabled
            ? `Active daily ${S._cachedHwGestures.led_quiet.start} - ${S._cachedHwGestures.led_quiet.end}`
            : 'Disabled • LEDs active 24/7';
        }

        const badge = document.getElementById('ledStatusBadge');
        if (badge) badge.textContent = (S._cachedHwGestures.led_profile !== 'auto') ? S._cachedHwGestures.led_profile.toUpperCase() : ((data.led_auto !== false) ? 'AUTOMATIC' : 'MANUAL');

        const p10 = document.getElementById('disp_reset_press_10s');
        if (p10) {
          const act = S._cachedHwGestures.press_10s || g.press_25s || 'factory_reset';
          p10.textContent = act === 'reboot' ? 'Reboot Gateway (25s hold)' : 'Factory Reset (25s hold • Cannot be disabled)';
        }

        const s1 = document.getElementById('disp_reset_single_click');
        if (s1) s1.textContent = formatResetGestureLabel(S._cachedHwGestures.single_click);

        const d2 = document.getElementById('disp_reset_double_click');
        if (d2) d2.textContent = formatResetGestureLabel(S._cachedHwGestures.double_click);

        const t3 = document.getElementById('disp_reset_triple_click');
        if (t3) t3.textContent = formatResetGestureLabel(S._cachedHwGestures.triple_click);

        const mmToggle = document.getElementById('hwMultiModeToggle');
        if (mmToggle) mmToggle.checked = (g.multi_mode_switch === true);

        const gm = data.gpio_map || {};
        const dg = data.detected_gpio || {};
        const setIn = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v !== null && v !== undefined && v !== '') ? String(v) : ''; };
        setIn('hwGpioVbusInput', gm.vbus_gpio);
        setIn('hwGpioRedInput', gm.led_red_gpio);
        setIn('hwGpioGreenInput', gm.led_green_gpio);
        setIn('hwGpioBlueInput', gm.led_blue_gpio);
        window._hwGpioVbusActiveLow = (gm.vbus_active_low === true);
        const vHint = document.getElementById('hwGpioVbusHint');
        if (vHint) vHint.textContent = dg.vbus_gpio ? `Detected: GPIO ${dg.vbus_gpio} (${dg.vbus_source || 'auto'})` : 'Auto: xHCI Port Power (optional custom GPIO override)';
        const rHint = document.getElementById('hwGpioRedHint');
        if (rHint) rHint.textContent = dg.led_red_path ? `Detected: ${dg.led_red_path}` : 'Not detected';
        const gHint = document.getElementById('hwGpioGreenHint');
        if (gHint) gHint.textContent = dg.led_green_path ? `Detected: ${dg.led_green_path}` : 'Not detected';
        const bHint = document.getElementById('hwGpioBlueHint');
        if (bHint) bHint.textContent = dg.led_blue_path ? `Detected: ${dg.led_blue_path}` : 'Not detected';
        const cHint = document.getElementById('hwGpioChipsHint');
        if (cHint && Array.isArray(dg.gpio_chips) && dg.gpio_chips.length > 0) {
          cHint.textContent = dg.gpio_chips.map(c => `${c.label}: base ${c.base} (${c.ngpio} pins)`).join(' • ');
        }
        const gs = data.gpio_states || {};
        const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = !!v; };
        setChk('hwGpioTestRed', gs.red);
        setChk('hwGpioTestGreen', gs.green);
        setChk('hwGpioTestBlue', gs.blue);
        const rstBtn = document.getElementById('hwGpioRestoreBtn');
        if (rstBtn) rstBtn.style.display = data.gpio_test_active ? 'inline-flex' : 'none';

        const dhcpRet = document.getElementById('disp_dhcp_retention_days');
        const days = data.dhcp_history?.retention_days || 30;
        if (dhcpRet) dhcpRet.textContent = `${days} Days (${days === 30 ? '1 Month' : Math.round(days/30) + ' Months'}) • Compact Flash Footprint`;

        const devCountEl = document.getElementById('dispHwDhcpDevCount');
        if (devCountEl) devCountEl.textContent = `${data.dhcp_tracked_count || 0} Devices Recorded over past ${days} days`;

      } catch (e) {
        console.warn('fetchHwGesturesConfig error:', e);
      }
    }

export async function toggleHwLedAuto(checked) {
      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_led', led_auto: checked })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || (data && data.status !== 'ok')) {
          showToast((data && data.message) || 'Failed to update LED mode', 'error');
        } else {
          showToast(checked ? 'Intelligent LED automation enabled' : 'Manual LED mode enabled', 'success');
        }
        fetchHwGesturesConfig();
      } catch (e) {
        showToast('LED config error: ' + e.message, 'error');
        fetchHwGesturesConfig();
      }
    }

export async function toggleMultiModeSwitch(checked) {
      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_gestures', reset_gestures: { multi_mode_switch: !!checked } })
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data && data.status === 'ok') {
          showToast(checked ? 'Multi-Push Mode Switcher enabled (1x–6x)' : 'Multi-Push Mode Switcher disabled', 'success');
        } else {
          showToast((data && data.message) || 'Failed to update gesture setting', 'error');
        }
        fetchHwGesturesConfig();
      } catch (e) {
        showToast('Gesture config error: ' + e.message, 'error');
        fetchHwGesturesConfig();
      }
    }

export async function saveHwGpioMap() {
      const parseOpt = (id) => {
        const raw = document.getElementById(id)?.value?.trim() || '';
        return raw === '' ? null : Number(raw);
      };
      const payload = {
        action: 'set_gpio_map',
        gpio_map: {
          vbus_gpio: parseOpt('hwGpioVbusInput'),
          vbus_active_low: Boolean(window._hwGpioVbusActiveLow),
          led_red_gpio: parseOpt('hwGpioRedInput'),
          led_green_gpio: parseOpt('hwGpioGreenInput'),
          led_blue_gpio: parseOpt('hwGpioBlueInput')
        }
      };
      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures?action=set_gpio_map', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('GPIO pin mapping saved & applied', 'success');
          fetchHwGesturesConfig();
          if (typeof loadUsbVbusStatus === 'function') loadUsbVbusStatus();
        } else {
          showToast((data && data.message) || 'Invalid GPIO mapping', 'error');
        }
      } catch (e) {
        showToast('GPIO save error: ' + e.message, 'error');
      }
    }

export async function testHwGpioPin(role, checked, inputEl) {
      const pinMap = { vbus: 'hwGpioVbusInput', red: 'hwGpioRedInput', green: 'hwGpioGreenInput', blue: 'hwGpioBlueInput' };
      const rawPin = document.getElementById(pinMap[role])?.value?.trim() || '';
      const payload = {
        action: 'test_gpio_pin',
        role,
        pin: rawPin === '' ? null : Number(rawPin),
        state: !!checked,
        active_low: Boolean(window._hwGpioVbusActiveLow)
      };
      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures?action=test_gpio_pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          const rstBtn = document.getElementById('hwGpioRestoreBtn');
          if (rstBtn && role !== 'vbus') rstBtn.style.display = 'inline-flex';
          showToast(`${role.toUpperCase()} test → ${checked ? 'ON' : 'OFF'} (raw=${data.raw_value})`, 'success', 1400);
        } else {
          if (inputEl) inputEl.checked = !checked;
          showToast((data && data.message) || 'GPIO test failed', 'error');
        }
      } catch (e) {
        if (inputEl) inputEl.checked = !checked;
        showToast('GPIO test error: ' + e.message, 'error');
      }
    }

export async function stopHwGpioTest() {
      try {
        await apiFetch('/cgi-bin/hardware_gestures?action=stop_gpio_test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stop_gpio_test' }) });
        showToast('LED profile restored', 'success', 1400);
        fetchHwGesturesConfig();
      } catch (e) { showToast('Restore error: ' + e.message, 'error'); }
    }

export async function resetHwGpioMap() {
      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures?action=set_gpio_map', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'set_gpio_map',
            gpio_map: { vbus_gpio: null, vbus_active_low: false, led_red_gpio: null, led_green_gpio: null, led_blue_gpio: null }
          })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('Reset GPIO pins to auto-detect', 'success');
          fetchHwGesturesConfig();
          if (typeof loadUsbVbusStatus === 'function') loadUsbVbusStatus();
        }
      } catch (e) {
        showToast('GPIO reset error: ' + e.message, 'error');
      }
    }

export function _fmtMb(kb) {
      const n = Number(kb || 0);
      return `${(n / 1024).toFixed(1)} MiB`;
    }

export function _renderKernelTuning(d) {
      const infoBox = document.getElementById('hwKernelTelemetryInfo');
      if (infoBox) {
        infoBox.innerHTML = `
          <div class="mn-kern-grid mn-reveal-enter">
            <div class="mn-kern-stat"><span class="mn-kern-stat-lbl">Slab / Unreclaim</span><span class="mn-kern-stat-val">${_fmtMb(d.slab_kb)} / ${_fmtMb(d.sunreclaim_kb)}</span></div>
            <div class="mn-kern-stat"><span class="mn-kern-stat-lbl">DMA Remap</span><span class="mn-kern-stat-val">${Number(d.dma_remap_mb || 0).toFixed(1)} MiB</span></div>
            <div class="mn-kern-stat"><span class="mn-kern-stat-lbl">PCIe Link</span><span class="mn-kern-stat-val">${escapeHtml(d.pcie_link || 'n/a')}</span></div>
            <div class="mn-kern-stat"><span class="mn-kern-stat-lbl">ath11k FW / Mode</span><span class="mn-kern-stat-val">mem:${escapeHtml(String(d.ath11k_fw_mem_mode || 'n/a'))} fm:${escapeHtml(String(d.ath11k_frame_mode || 'n/a'))}</span></div>
            <div class="mn-kern-stat"><span class="mn-kern-stat-lbl">pstore Logs</span><span class="mn-kern-stat-val">${escapeHtml(String(d.pstore_count ?? 0))}</span></div>
          </div>
        `;
      }
      const box = document.getElementById('hwKernelTuningContainer');
      if (!box) return;
      const govOpts = String(d.governors_available || d.governor || 'schedutil').trim().split(/\s+/).filter(Boolean);
      const aspmOpts = String(d.pcie_aspm_available || d.pcie_aspm || 'default').trim().split(/\s+/).filter(Boolean);
      const tcpOpts = String(d.tcp_available || d.tcp_congestion || 'cubic').trim().split(/\s+/).filter(Boolean);
      const optHtml = (list, cur) => list.map(v => `<option value="${escapeHtml(v)}" ${v === cur ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('');
      box.innerHTML = `
        <div class="setting-row-item">
          <div class="setting-label-col"><span class="setting-label-bold">CPU Governor</span><span class="setting-label-sub">Kernel frequency scaling policy</span></div>
          <select id="kernGovSel" class="mn-kern-select">${optHtml(govOpts, d.governor)}</select>
        </div>
        <div class="setting-row-item">
          <div class="setting-label-col"><span class="setting-label-bold">PCIe ASPM</span><span class="setting-label-sub">Link power vs latency policy</span></div>
          <select id="kernAspmSel" class="mn-kern-select">${optHtml(aspmOpts, d.pcie_aspm)}</select>
        </div>
        <div class="setting-row-item">
          <div class="setting-label-col"><span class="setting-label-bold">TCP Congestion</span><span class="setting-label-sub">Kernel socket pacing algorithm</span></div>
          <select id="kernTcpSel" class="mn-kern-select">${optHtml(tcpOpts, d.tcp_congestion)}</select>
        </div>
        <div class="setting-row-item">
          <div class="setting-label-col"><span class="setting-label-bold">Packet Steering</span><span class="setting-label-sub">Multi-core RPS/XPS flow balance</span></div>
          <select id="kernPsSel" class="mn-kern-select">
            <option value="0" ${String(d.packet_steering) === '0' ? 'selected' : ''}>Off</option>
            <option value="1" ${String(d.packet_steering) === '1' ? 'selected' : ''}>Enabled</option>
            <option value="2" ${String(d.packet_steering) === '2' ? 'selected' : ''}>All CPUs</option>
          </select>
        </div>
        <div class="setting-row-item">
          <div class="setting-label-col"><span class="setting-label-bold">Swappiness (10–200)</span><span class="setting-label-sub">ZRAM reclaim aggressiveness</span></div>
          <input id="kernSwpInput" type="number" min="10" max="200" class="mn-kern-select" style="width:82px; text-align:right;" value="${Number(d.swappiness || 60)}">
        </div>
        <div class="mn-kern-actions">
          <button type="button" class="mn-btn mn-btn-primary" onclick="applyKernelTuning()" style="font-size:12px; height:34px; padding:0 16px;">Apply Tuning</button>
          <button type="button" class="mh-btn btn-ghost" onclick="runKernelMemoryAction('drop_caches')" style="font-size:11.5px; padding:7px 12px;">Drop Caches</button>
          <button type="button" class="mh-btn btn-ghost" onclick="runKernelMemoryAction('compact_memory')" style="font-size:11.5px; padding:7px 12px;">Compact Memory</button>
          <button type="button" class="mh-btn btn-ghost" onclick="fetchKernelTuning()" style="font-size:11.5px; padding:7px 12px;">Refresh</button>
        </div>
      `;
    }

export async function fetchKernelTuning() {
      const infoBox = document.getElementById('hwKernelTelemetryInfo');
      const box = document.getElementById('hwKernelTuningContainer');
      if (!infoBox && !box) return;
      try {
        const res = await apiFetch('/cgi-bin/kernel_tuning?action=get');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!data || data.status !== 'ok') throw new Error((data && data.message) || 'Unavailable');
        _renderKernelTuning(data);
      } catch (e) {
        const errHtml = `<div class="mn-load-error"><span>Something went wrong</span><button type="button" class="mh-btn btn-ghost" onclick="fetchKernelTuning()" style="font-size:11px; padding:5px 12px;">Retry</button></div>`;
        if (infoBox) infoBox.innerHTML = errHtml;
        if (box) box.innerHTML = errHtml;
      }
    }

export async function applyKernelTuning() {
      const payload = {
        action: 'set',
        governor: document.getElementById('kernGovSel')?.value || '',
        pcie_aspm: document.getElementById('kernAspmSel')?.value || '',
        tcp_congestion: document.getElementById('kernTcpSel')?.value || '',
        packet_steering: document.getElementById('kernPsSel')?.value ?? '',
        swappiness: Number(document.getElementById('kernSwpInput')?.value || 60)
      };
      try {
        const res = await apiFetch('/cgi-bin/kernel_tuning?action=set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderKernelTuning(data);
          showToast('Kernel tuning applied & saved', 'success');
        } else {
          showToast((data && data.message) || 'Failed to apply tuning', 'error');
        }
      } catch (e) {
        showToast('Kernel tuning error: ' + e.message, 'error');
      }
    }

export async function runKernelMemoryAction(action) {
      if (action !== 'drop_caches' && action !== 'compact_memory') return;
      try {
        const res = await apiFetch(`/cgi-bin/kernel_tuning?action=${action}`, { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderKernelTuning(data);
          showToast(action === 'drop_caches' ? 'Page caches dropped' : 'Memory compaction complete', 'success');
        }
      } catch (e) {
        showToast('Kernel action error: ' + e.message, 'error');
      }
    }

export async function openDhcpHistoryModal() {
      const overlay = document.getElementById('dhcpHistoryModalOverlay');
      const listEl = document.getElementById('dhcpHistoryModalList');
      if (!overlay || !listEl) return;

      listEl.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-dim); font-size:12px; font-family:var(--font-mono);"><span class="m-spinner" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:6px;"></span> Reading DHCP history ledger...</div>';
      openModalOverlay(overlay);

      try {
        const res = await apiFetch('/cgi-bin/hardware_gestures?action=get_dhcp_history');
        const data = await res.json();
        const devices = data.devices || {};
        const macs = Object.keys(devices);

        if (macs.length === 0) {
          listEl.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-muted); font-size:12px;">No historical devices recorded in past retention cycle.</div>';
          return;
        }

        // Sort by total bytes descending
        macs.sort((a, b) => (devices[b].total_bytes || 0) - (devices[a].total_bytes || 0));

        listEl.innerHTML = macs.map(mac => {
          const dev = devices[mac];
          const name = dev.name || 'Network Client';
          const ip = dev.ip || '--';
          const totMb = dev.total_mb || '0.00';
          const firstSeen = dev.first_seen ? new Date(dev.first_seen * 1000).toLocaleDateString() : '--';
          const lastSeen = dev.last_seen ? new Date(dev.last_seen * 1000).toLocaleDateString() : '--';

          return `
            <div class="setting-row-item" style="padding:10px 12px; border-bottom:1px solid var(--border-sub); display:flex; align-items:center; justify-content:space-between; gap:10px;">
              <div style="flex:1; min-width:0;">
                <div style="display:flex; align-items:center; gap:8px;">
                  <span class="setting-label-bold" style="font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(name)}</span>
                  <span class="card-badge sky" style="font-size:9px; font-weight:700;">${escapeHtml(ip)}</span>
                </div>
                <div class="setting-label-sub" style="font-size:10.5px; margin-top:2px;">
                  MAC: ${escapeHtml(mac)} &bull; First: ${escapeHtml(firstSeen)} &bull; Last: ${escapeHtml(lastSeen)}
                </div>
              </div>
              <div style="text-align:right; flex-shrink:0;">
                <span style="font-size:12px; font-weight:800; font-family:var(--font-mono); color:#10b981;">${totMb} MB</span>
              </div>
            </div>
          `;
        }).join('');

      } catch (e) {
        listEl.innerHTML = `<div style="padding:20px; text-align:center; color:#ef4444; font-size:12px;">Failed to load history: ${escapeHtml(e.message)}</div>`;
      }
    }

export function initEdnsHardwareKernel() {
  S._ednsState = { mode: 'off', provider: 'cloudflare', doh_installed: false, dot_installed: false };
  S._ednsSelMode = 'off';
  S._ednsSelProv = 'cloudflare';
  S._cachedHwGestures = {
        led_profile: 'auto',
        press_10s: 'factory_reset',
        single_click: 'disabled',
        double_click: 'toggle_ap_mode',
        triple_click: 'disabled'
      };
  S.RESET_GESTURE_OPTIONS = [
        ['toggle_ap_mode', 'Switch Main Router <-> AP Mode (Default)'],
        ['wifi_toggle', 'Toggle Wi-Fi Radios (2.4G & 5G ON/OFF)'],
        ['led_stealth', 'Toggle LED Stealth Mode (Lights ON/OFF)'],
        ['reboot', 'Reboot Router'],
        ['disabled', 'Disabled']
      ];
}
