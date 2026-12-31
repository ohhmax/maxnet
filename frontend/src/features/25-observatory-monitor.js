// MAXNET Router OS — Monitor & Observatory Sub-Views
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { canonicalCountryName, focusObsGlobeCountry, initObsGlobe, resetObsGlobeView, setObsGlobeAutoRotate, setObsGlobeMode, setObsGlobePaused, stopObsGlobe, updateObsGlobeData, zoomObsGlobeIn, zoomObsGlobeOut } from '../core/obs-globe.js';
import { renderObsAppIcon, renderObsDeviceIcon } from '../core/obs-icons.js';
import { apiFetch } from './01-core-auth.js';
import { openSettingPage, resetSettingsScroll, updateSettingsPageActions } from './02-settings-shell.js';
import { applyDashboardMode, applyTopologyZoom, buildUsbBwSvg, closeModalOverlay, getDashboardMode, getTopologyPrefs, openModalOverlay, selectDashboardMode, syncTopoDisplayToggles, syncTopoMoreMenuToggles } from './05-topology.js';
import { countryCodeToFlag } from './17-vpn-suite.js';
import { showToast } from './18-firmware-backup.js';
import { fetchWifiConfig } from './19-wifi-repeater.js';
import { _buildMeshNodeLookup, _getFocusedNodeInfo, _renderWifiBroadcastWaves, escapeHtml, fetchWifiClients } from './21-wifi-radar-webui.js';
import { fetchAdblockSettings, formatObsBytes, formatObsClock, formatObsRate, formatObsRelTime, formatObsUptime, renderDeviceBlockFormHtml, renderDeviceBlockRulesListHtml, setHtmlIfChanged } from './24-daypart-adblock.js';

export function unblockDomainFromHistory(domain) {
      if (!domain) return;
      postAdblockAction({ action: 'add_allow', domain }, `Allowed ${domain}`);
    }

export async function postAdblockAction(payload, okMsg) {
      try {
        const res = await apiFetch('/api/adblock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const j = await res.json();
        if (j && j.status === 'ok') {
          if (payload.action === 'remove_block' && j.still_blocked_by) {
            const labels = { ads: 'Ads & Popups', trackers: 'Trackers', malware: 'Malware', adult: 'Custom Restricted List', social_video: 'Social & Short Video' };
            const cat = labels[j.still_blocked_by] || j.still_blocked_by;
            if (typeof showToast === 'function') showToast(`Removed ${payload.domain} — still blocked by ${cat}. Add to Whitelist to allow.`, 'warning');
          } else if (okMsg && typeof showToast === 'function') {
            showToast(okMsg, 'success');
          }
          fetchAdblockSettings();
        } else {
          if (typeof showToast === 'function') showToast((j && j.message) || 'Action failed', 'error');
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to update Ad Blocker', 'error');
      }
    }

export function toggleAdblockMaster(on) { postAdblockAction({ action: 'set_enabled', enabled: !!on }, on ? 'Ad Blocker enabled' : 'Ad Blocker disabled'); }

export function toggleAdblockPreset(preset, on) { postAdblockAction({ action: 'toggle_preset', preset, enabled: !!on }, on ? 'Category enabled' : 'Category disabled'); }

export function updateAdblockLists() { postAdblockAction({ action: 'update_lists' }, 'Updating filter lists in background...'); setTimeout(() => { if (window._currentSettingPage === 'acc-adblock') fetchAdblockSettings(); }, 4000); }

export function addAdblockDomain(kind) {
      const id = kind === 'allow' ? 'abCustomAllowInput' : 'abCustomBlockInput';
      const el = document.getElementById(id);
      const domain = String(el ? el.value : '').trim();
      if (!domain) return;
      postAdblockAction({ action: kind === 'allow' ? 'add_allow' : 'add_block', domain }, kind === 'allow' ? `Allowed ${domain}` : `Blocked ${domain}`);
    }

export function removeAdblockDomain(kind, domain) {
      postAdblockAction({ action: kind === 'allow' ? 'remove_allow' : 'remove_block', domain }, `Removed ${domain}`);
    }

export function openDeviceCountryOnMap(cc, ip) {
      window._settingsFocusCC = cc || '';
      window._trafficSubTab = 'map';
      if (typeof openSettingPage === 'function') openSettingPage('acc-live-traffic');
      if (typeof switchTrafficSubTab === 'function') switchTrafficSubTab('map');
      if (cc) {
        setTimeout(() => {
          if (typeof renderSettingsGlobeView === 'function') renderSettingsGlobeView(true);
          if (typeof focusObsGlobeCountry === 'function') focusObsGlobeCountry(cc);
        }, 420);
      }
    }

export function switchWifiSubTab(tab) {
      const wantsClients = (tab === 'clients');
      const t = (tab === 'settings') ? 'settings' : 'overview';
      window._wifiSubTab = t;
      document.querySelectorAll('#wifiViewTabs .tr-view-tab').forEach(b => {
        b.classList.toggle('is-active', b.dataset.wifiTab === t);
      });
      const pOv = document.getElementById('wifiTabOverview');
      const pSt = document.getElementById('wifiTabSettings');
      if (pOv) pOv.style.display = t === 'overview' ? 'flex' : 'none';
      if (pSt) pSt.style.display = t === 'settings' ? 'flex' : 'none';
      if (t === 'overview') {
        if (typeof renderWifiChannelMap === 'function') {
          renderWifiChannelMap(window._settingsObsSnap && Array.isArray(window._settingsObsSnap.radios) ? window._settingsObsSnap.radios : null);
        }
        if (typeof startSettingsObsPoll === 'function') startSettingsObsPoll('acc-wifi');
        if (typeof fetchWifiClients === 'function') fetchWifiClients();
        if (wantsClients) {
          setTimeout(() => {
            const card = document.getElementById('wifiClientsCard');
            if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 120);
          return;
        }
      } else {
        if (window._settingsObsPage === 'acc-wifi' && typeof stopSettingsObsPoll === 'function') stopSettingsObsPoll();
        if (t === 'settings' && typeof fetchWifiConfig === 'function') fetchWifiConfig();
      }
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function startSettingsObsPoll(pageId) {
      stopSettingsObsPoll();
      window._settingsObsPage = pageId || '';
      if (pageId === 'acc-live-traffic') {
        const tab = window._trafficSubTab || 'connections';
        if (tab === 'map') {
          const inst = initObsGlobe('settingsGlobeCanvas', onGlobeCountryTapped, {
            onZoomChange: onGlobeZoomChanged,
            onRotateChange: syncGlobeRotateUI,
          });
          if (inst) {
            inst.setAutoRotate(window._globeAutoRotate);
            inst.setMode(window._globeMode);
            inst.setPaused(window._globeLivePaused);
            onGlobeZoomChanged(inst.zoom);
          }
          syncGlobeRotateUI(window._globeAutoRotate);
          fetchSettingsObsOnce();
        } else {
          pollActiveTrafficSubTab(tab);
        }
        window._settingsTrafficTimer = setInterval(() => {
          if (window._currentSettingPage !== 'acc-live-traffic' || document.hidden || window._settingsFlowDetailOpen) return;
          pollActiveTrafficSubTab(window._trafficSubTab || 'connections');
        }, 4000);
        return;
      }
      fetchSettingsObsOnce();
      const interval = pageId === 'acc-wifi' ? 5000 : 4000;
      let lastWifiCliTs = pageId === 'acc-wifi' ? Date.now() : 0;
      window._settingsObsTimer = setInterval(() => {
        if (window._currentSettingPage !== window._settingsObsPage || document.hidden) return;
        if (window._settingsObsPage === 'acc-wifi' && window._wifiSubTab !== 'overview') return;
        fetchSettingsObsOnce();
        if (window._settingsObsPage === 'acc-wifi' && window._wifiSubTab === 'overview' && typeof fetchWifiClients === 'function') {
          const now = Date.now();
          if (now - lastWifiCliTs >= 10000) {
            lastWifiCliTs = now;
            fetchWifiClients();
          }
        }
      }, interval);
    }

export function stopSettingsObsPoll() {
      if (window._settingsTrafficTimer) {
        clearInterval(window._settingsTrafficTimer);
        window._settingsTrafficTimer = null;
      }
      if (window._settingsObsTimer) {
        clearInterval(window._settingsObsTimer);
        window._settingsObsTimer = null;
      }
      window._settingsObsPage = '';
      stopObsGlobe();
    }

export function startSettingsTrafficPoll() { startSettingsObsPoll('acc-live-traffic'); }

export function stopSettingsTrafficPoll() { stopSettingsObsPoll(); }

export function setSettingsObsRange(rng) {
      const r = (rng === '1h' || rng === '24h' || rng === '7d') ? rng : 'live';
      window._settingsObsRange = r;
      ['setTrRangeSeg', 'settingsPerfRangeSeg'].forEach(id => {
        document.querySelectorAll(`#${id} button`).forEach(b => {
          b.classList.toggle('is-active', b.dataset.setRange === r);
        });
      });
      fetchSettingsObsOnce();
    }

export function syncGlobeRotateUI(enabled) {
      window._globeAutoRotate = !!enabled;
      const btn = document.getElementById('gmapRotateToggleBtn');
      const lbl = document.getElementById('gmapRotateLbl');
      const ic = document.getElementById('gmapRotateIcon');
      const is2d = window._globeMode === '2d';
      if (btn) {
        btn.classList.toggle('is-active', !is2d && window._globeAutoRotate);
        btn.classList.toggle('is-disabled', is2d);
        btn.setAttribute('aria-pressed', window._globeAutoRotate ? 'true' : 'false');
      }
      if (lbl) lbl.textContent = window._globeAutoRotate ? 'Spin' : 'Stopped';
      if (ic) {
        ic.innerHTML = window._globeAutoRotate
          ? '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'
          : '<polygon points="6,4 20,12 6,20"/>';
      }
    }

export function onGlobeZoomChanged(z) {
      const val = Math.max(1.0, Math.min(6.0, Number(z) || 1.0));
      window._globeZoom = val;
      const lbl = document.getElementById('gmapZoomLabel');
      const zin = document.getElementById('gmapZoomInBtn');
      const zout = document.getElementById('gmapZoomOutBtn');
      const stage = document.getElementById('settingsGlobeStage');
      if (lbl) lbl.textContent = `${val.toFixed(1)}×`;
      if (zin) zin.disabled = val >= 5.95;
      if (zout) zout.disabled = val <= 1.02;
      if (stage) stage.classList.toggle('is-pan-zoom', window._globeMode === '2d' && val > 1.04);
    }

export function toggleGlobeAutoRotate() {
      const next = !window._globeAutoRotate;
      window._globeAutoRotate = next;
      try { localStorage.setItem('maxnet_gmap_rotate', next ? '1' : '0'); } catch (e) {}
      setObsGlobeAutoRotate(next);
      syncGlobeRotateUI(next);
      renderSettingsGlobeView(true);
    }

export function zoomGlobeIn() { zoomObsGlobeIn(); }

export function zoomGlobeOut() { zoomObsGlobeOut(); }

export function setGlobeViewMode(mode) {
      window._globeMode = mode === '2d' ? '2d' : '3d';
      document.querySelectorAll('#gmapModeSeg button').forEach(b => {
        b.classList.toggle('is-active', b.dataset.gmMode === window._globeMode);
      });
      setObsGlobeMode(window._globeMode);
      syncGlobeRotateUI(window._globeAutoRotate);
      onGlobeZoomChanged(window._globeZoom);
      renderSettingsGlobeView(true);
    }

export function toggleGlobeLivePause() {
      window._globeLivePaused = !window._globeLivePaused;
      setObsGlobePaused(window._globeLivePaused);
      const btn = document.getElementById('gmapLiveToggleBtn');
      const lbl = document.getElementById('gmapLiveBtnLabel');
      if (btn) btn.classList.toggle('is-live', !window._globeLivePaused);
      if (lbl) lbl.textContent = window._globeLivePaused ? 'Paused' : 'Live';
      if (!window._globeLivePaused) fetchSettingsObsOnce();
    }

export function resetGlobeMapView() {
      window._settingsFocusCC = '';
      resetObsGlobeView();
      onGlobeZoomChanged(1.0);
      renderSettingsGlobeView(true);
    }

export function setGlobeTimeRange(rng) {
      const r = (rng === '15m' || rng === '1h' || rng === '24h') ? rng : 'live';
      window._settingsObsRange = r;
      document.querySelectorAll('#gmapRangeSeg button').forEach(b => {
        b.classList.toggle('is-active', b.dataset.gmRange === r);
      });
      fetchSettingsObsOnce();
    }

export function setGlobeCountrySort(sortKey) {
      window._globeCountrySort = (sortKey === 'flows' || sortKey === 'devices') ? sortKey : 'bytes';
      document.querySelectorAll('#gmapSortSeg button').forEach(b => {
        b.classList.toggle('is-active', b.dataset.gmSort === window._globeCountrySort);
      });
      renderSettingsGlobeView(true);
    }

export function toggleGlobeCountrySearch() {
      window._globeSearchOpen = !window._globeSearchOpen;
      const wrap = document.getElementById('gmapSearchWrap');
      const btn = document.getElementById('gmapSearchToggleBtn');
      const inp = document.getElementById('gmapCountrySearchInput');
      if (wrap) wrap.style.display = window._globeSearchOpen ? 'block' : 'none';
      if (btn) btn.classList.toggle('is-active', window._globeSearchOpen);
      if (window._globeSearchOpen && inp) {
        setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
      } else if (inp && inp.value) {
        inp.value = '';
        renderSettingsGlobeView(true);
      }
    }

export function togglePinGlobeCountry(cc) {
      if (!cc) return;
      if (window._globePinnedCC.has(cc)) window._globePinnedCC.delete(cc);
      else window._globePinnedCC.add(cc);
      try { localStorage.setItem('maxnet_gmap_pins', JSON.stringify(Array.from(window._globePinnedCC))); } catch (e) {}
      renderSettingsGlobeView(true);
    }

export function onGlobeCountryTapped(cc) {
      if (!cc) return;
      window._settingsFocusCC = cc;
      renderSettingsGlobeView(true);
      setTimeout(() => {
        const row = document.querySelector(`#settingsGlobeCountryList .obs-country-row[data-cc="${cc}"]`);
        if (row) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }

export function focusSettingsGlobeCountry(cc) {
      const next = window._settingsFocusCC === cc ? '' : (cc || '');
      window._settingsFocusCC = next;
      renderSettingsGlobeView(true);
      if (next) {
        setTimeout(() => focusObsGlobeCountry(next), 40);
        // Keep globe cleanly visible below the sticky top bar when selecting lower rows.
        const card = document.getElementById('settingsGlobeCard');
        if (card) {
          const r = card.getBoundingClientRect();
          if (r.top < 64) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }

export async function fetchSettingsObsOnce() {
      if (window._settingsObsInflight || !window._settingsObsPage || document.hidden) return;
      if (window._settingsObsPage === 'acc-live-traffic' && window._trafficSubTab === 'map' && window._globeLivePaused) return;
      window._settingsObsInflight = true;
      try {
        const rng = window._settingsObsRange || 'live';
        const res = await apiFetch(`/api/observatory?start=1&range=${encodeURIComponent(rng)}`);
        const data = await res.json();
        if (data && data.status === 'ok') {
          window._settingsObsSnap = data;
          const pg = window._settingsObsPage;
          if (pg === 'acc-live-traffic') {
            if (window._trafficSubTab === 'map') renderSettingsGlobeView(false);
            else renderTrafficInsights(data);
          } else if (pg === 'acc-wifi') {
            renderSettingsWifiAnalytics(data);
          } else if (pg === 'acc-perf-monitor') {
            renderSettingsPerfView(data);
          }
        }
      } catch (err) {} finally {
        window._settingsObsInflight = false;
      }
    }

export function renderSettingsTrafficSummary(d) {
      const setTxt = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== v) e.textContent = v; };
      setTxt('setTrNowRx', formatObsRate(d.rx_mbps));
      setTxt('setTrNowTx', formatObsRate(d.tx_mbps));
      const countries = Array.isArray(d.countries) ? d.countries : [];
      const rg = d.router_geo || {};
      setTxt('setTrMapCount', `${countries.length}`);
      setTxt('setTrMapDesc', rg.country
        ? `${countryCodeToFlag(rg.country_code)} ${rg.city ? rg.city + ', ' : ''}${rg.country} · ${countries.length} countries`
        : 'View 3D globe & destination countries');

      const rngTxt = d.range === '24h' ? 'Last 24h' : (d.range === '1h' ? 'Last 1h' : 'Live');
      const pkTxt = Number(d.peak_mbps) > 0 ? ` · Peak ${Number(d.peak_mbps).toFixed(1)} Mbps` : '';
      setTxt('setTrSummarySub', `${rngTxt} · ↓ ${formatObsBytes(d.rx_today_bytes || 0)} ↑ ${formatObsBytes(d.tx_today_bytes || 0)}${pkTxt}`);

      const svg = document.getElementById('settingsTrafficChart');
      const hist = Array.isArray(d.history) ? d.history : [];
      if (svg) {
        const W = 760, H = 180, padT = 16, padB = 16, padR = 44, plotW = W - padR;
        const rawMax = Math.max(1, ...hist.map(p => Math.max(Number(p.rx_mbps) || 0, Number(p.tx_mbps) || 0)));
        const maxV = rawMax <= 2 ? 2 : (rawMax <= 5 ? 5 : (rawMax <= 10 ? 10 : Math.ceil(rawMax / 10) * 10));
        const sig = `${d.range}|${hist.length}|${hist.length ? hist[hist.length - 1].ts : 0}|${maxV}`;
        if (svg.dataset.obsSig !== sig) {
          svg.dataset.obsSig = sig;
          const grid = [0, 0.5, 1].map(f => {
            const y = padT + (H - padT - padB) * (1 - f);
            const lbl = maxV * f >= 10 ? Math.round(maxV * f) : (maxV * f).toFixed(1);
            return `<line x1="0" y1="${y.toFixed(1)}" x2="${plotW}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.18)"/><text x="${plotW + 6}" y="${(y + 3).toFixed(1)}" fill="var(--text-dim)" font-size="10" font-family="var(--font-mono)">${lbl}</text>`;
          }).join('');
          if (hist.length < 2) {
            svg.innerHTML = grid + `<text x="${plotW/2}" y="${H/2}" text-anchor="middle" fill="var(--text-dim)" font-size="12">Collecting live speed data...</text>`;
          } else {
            const step = plotW / (hist.length - 1);
            const yOf = (v) => padT + (H - padT - padB) * (1 - Math.min(1, v / maxV));
            const rxPts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.rx_mbps) || 0).toFixed(1)}`).join(' ');
            const txPts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.tx_mbps) || 0).toFixed(1)}`).join(' ');
            const rxArea = `M 0,${H - padB} L ${hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.rx_mbps) || 0).toFixed(1)}`).join(' L ')} L ${plotW},${H - padB} Z`;
            svg.innerHTML = `${grid}<path d="${rxArea}" fill="#10b981" fill-opacity="0.12"/><polyline points="${rxPts}" fill="none" stroke="#10b981" stroke-width="2" stroke-linejoin="round"/><polyline points="${txPts}" fill="none" stroke="#0ea5e9" stroke-width="1.7" stroke-linejoin="round"/>`;
          }
          const axisEl = document.getElementById('settingsTrafficAxis');
          if (axisEl && hist.length >= 2) {
            const marks = [0, Math.floor(hist.length * 0.5), hist.length - 1];
            setHtmlIfChanged(axisEl, sig, marks.map((idx, k) => `<span>${k === marks.length - 1 ? 'Now' : escapeHtml(formatObsClock(hist[idx].ts))}</span>`).join(''));
          }
        }
      }

      const apps = Array.isArray(d.top_apps) ? d.top_apps : [];
      const ta = document.getElementById('settingsTopAppsGrid');
      if (ta) {
        const aSig = apps.slice(0, 12).map(a => `${a.app_key}:${a.device_count}`).join('|');
        setHtmlIfChanged(ta, aSig, apps.length ? apps.slice(0, 12).map(a => `
          <button type="button" class="obs-app-pill" data-app="${escapeHtml(a.app_name)}" onclick="const s=document.getElementById('settingsTrafficSearch');if(s){s.value=this.dataset.app||'';renderSettingsTrafficList(true);}">
            ${renderObsAppIcon(a.app_key, a.domain, a.app_name, 26)}
            <div><b>${escapeHtml(a.app_name)}</b><span>${a.device_count || 0} dev</span></div>
          </button>
        `).join('') : `<div class="obs-empty">Visited websites will show here</div>`);
      }
    }

export function renderSettingsGlobeView(force = false) {
      const d = window._settingsObsSnap || {};
      const allCountries = Array.isArray(d.countries) ? d.countries : [];
      const rg = d.router_geo || {};
      const totalBytes = allCountries.reduce((s, c) => s + (Number(c.bytes) || 0), 0);
      const totalFlows = allCountries.reduce((s, c) => s + (Number(c.flows) || 0), 0);
      const badge = document.getElementById('settingsGlobeCountBadge');
      if (badge) {
        const cTxt = `${allCountries.length} ${allCountries.length === 1 ? 'country' : 'countries'}`;
        const rTag = (d.range && d.range !== 'live') ? `${d.range} · ` : '';
        badge.textContent = `${rTag}${cTxt} · ${formatObsBytes(totalBytes)} · ${totalFlows} ${totalFlows === 1 ? 'flow' : 'flows'}`;
      }
      const sub = document.getElementById('settingsGlobeOriginSub');
      if (sub) {
        const origName = canonicalCountryName(rg.country, rg.country_code);
        const orig = [rg.city, origName].filter(Boolean).join(', ') || 'Router';
        const hint = window._globeMode === '2d'
          ? (window._globeZoom > 1.05 ? 'Drag to pan · Pinch/scroll zoom' : 'Pinch or scroll to zoom')
          : (window._globeAutoRotate ? 'Drag to spin · Scroll zoom' : 'Rotation stopped · Drag/zoom');
        sub.textContent = `From ${countryCodeToFlag(rg.country_code)} ${orig} · ${hint}`;
      }
      const inst = initObsGlobe('settingsGlobeCanvas', onGlobeCountryTapped, {
        onZoomChange: onGlobeZoomChanged,
        onRotateChange: syncGlobeRotateUI,
      });
      if (inst) inst.setAutoRotate(window._globeAutoRotate);
      const globeDataSig = `${rg.country_code || ''}:${rg.lat || ''}:${rg.lon || ''}|` + allCountries.map(c => `${c.country_code}:${c.bytes || 0}:${c.flows || 0}`).join(',');
      if (force || window._lastGlobeDataSig !== globeDataSig) {
        window._lastGlobeDataSig = globeDataSig;
        updateObsGlobeData(rg, allCountries);
      }

      const box = document.getElementById('settingsGlobeCountryList');
      if (!box) return;
      if (!allCountries.length) {
        setHtmlIfChanged(box, 'empty', `<div class="obs-empty">Finding destination countries...</div>`);
        return;
      }

      const q = String(document.getElementById('gmapCountrySearchInput')?.value || '').trim().toLowerCase();
      const sortKey = window._globeCountrySort || 'bytes';
      let countries = allCountries.filter(ct => {
        if (!q) return true;
        const cname = canonicalCountryName(ct.country, ct.country_code);
        const doms = (ct.top_domains || []).join(' ');
        return `${cname} ${ct.country_code} ${ct.city || ''} ${ct.sample_ip || ''} ${doms}`.toLowerCase().includes(q);
      });
      countries.sort((a, b) => {
        const ap = window._globePinnedCC.has(a.country_code) ? 1 : 0;
        const bp = window._globePinnedCC.has(b.country_code) ? 1 : 0;
        if (ap !== bp) return bp - ap;
        if (sortKey === 'flows') return (Number(b.flows) || 0) - (Number(a.flows) || 0);
        if (sortKey === 'devices') return (Number(b.device_count) || 0) - (Number(a.device_count) || 0);
        return (Number(b.bytes) || 0) - (Number(a.bytes) || 0);
      });

      const sig = force ? String(Date.now()) : `${sortKey}|${q}|${window._settingsFocusCC}|` + countries.map(c => `${c.country_code}:${c.flows}:${c.bytes}:${c.device_count || 0}:${window._globePinnedCC.has(c.country_code) ? 1 : 0}`).join('|');
      if (!force && box.dataset.obsSig === sig) return;
      box.dataset.obsSig = sig;
      if (!countries.length) {
        box.innerHTML = `<div class="obs-empty">No matching countries</div>`;
        return;
      }

      const maxBytes = Math.max(1, ...allCountries.map(c => Number(c.bytes) || 0));
      const logMax = Math.log10(maxBytes + 10);
      box.innerHTML = countries.map(ct => {
        const bTot = Number(ct.bytes) || 0;
        const bIn = Number(ct.bytes_in) || 0;
        const bOut = Number(ct.bytes_out) || 0;
        const pctLog = bTot > 0 ? Math.max(4, Math.min(100, Math.round((Math.log10(bTot + 10) / logMax) * 100))) : 0;
        const displayName = canonicalCountryName(ct.country, ct.country_code);
        const hi = window._settingsFocusCC === ct.country_code ? ' is-active' : '';
        const isOpen = window._settingsFocusCC === ct.country_code;
        const isPinned = window._globePinnedCC.has(ct.country_code);
        const rawDoms = Array.isArray(ct.top_domains) ? ct.top_domains.filter(x => x && x.toLowerCase() !== displayName.toLowerCase()) : [];
        let domTxt = '';
        if (rawDoms.length > 0) {
          const shown = rawDoms.slice(0, 2);
          const extra = Math.max(0, (Number(ct.domain_count) || rawDoms.length) - shown.length);
          domTxt = shown.join(', ') + (extra > 0 ? ` +${extra} more` : '');
        } else {
          domTxt = ct.sample_ip ? `Direct IP · ${ct.sample_ip}` : 'Direct IP';
        }
        const devCount = Number(ct.device_count) || 0;
        const devTxt = devCount > 0 ? ` · ${devCount} ${devCount === 1 ? 'device' : 'devices'}` : '';
        const shareTxt = Number(ct.share_pct) > 0 ? `${Number(ct.share_pct).toFixed(1)}%` : '';
        const protos = Array.isArray(ct.top_protos) ? ct.top_protos : [];
        return `
          <button type="button" class="obs-country-row${hi}" data-cc="${escapeHtml(ct.country_code)}" onclick="focusSettingsGlobeCountry(this.dataset.cc)">
            <div class="obs-row-between" style="gap:8px;">
              <span style="display:inline-flex;align-items:center;gap:8px;min-width:0;">
                <span style="font-size:18px;line-height:1;">${countryCodeToFlag(ct.country_code)}</span>
                <b class="snc-title" style="font-size:13.5px;">${isPinned ? '★ ' : ''}${escapeHtml(displayName)}</b>
                ${shareTxt ? `<span class="obs-country-meta" style="font-size:11px;">${shareTxt}</span>` : ''}
              </span>
              <span style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                <span class="obs-row-val">${formatObsBytes(bTot)}</span>
                <svg class="snc-arrow" viewBox="0 0 24 24" style="transform:rotate(${isOpen ? 90 : 0}deg);transition:transform 0.15s;"><polyline points="9 18 15 12 9 6"/></svg>
              </span>
            </div>
            <div class="obs-country-bar"><i style="width:${pctLog}%;${bTot > 0 ? 'min-width:6px;' : ''}"></i></div>
            <div class="obs-row-between" style="gap:8px;">
              <span class="obs-country-meta" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(domTxt)}</span>
              <span class="obs-country-meta" style="font-family:var(--font-mono);flex-shrink:0;">${ct.flows || 0} ${ct.flows === 1 ? 'flow' : 'flows'}${devTxt}</span>
            </div>
          </button>
          ${isOpen ? `
            <div class="tr-map-expand">
              <div class="obs-row-between" style="gap:8px;flex-wrap:wrap;">
                <span style="display:inline-flex;gap:12px;font-size:12px;font-weight:600;">
                  <span style="color:#10b981;">↓ ${formatObsBytes(bIn)}</span>
                  <span style="color:#0ea5e9;">↑ ${formatObsBytes(bOut)}</span>
                </span>
                <span class="obs-country-meta">${escapeHtml(ct.city || 'Location estimated via IP')}</span>
              </div>
              ${protos.length ? `<div class="gmap-proto-tags">${protos.map(p => `<span class="gmap-proto-tag">${escapeHtml(p)}</span>`).join('')}</div>` : ''}
              <div class="gmap-actions-row">
                <button type="button" class="gmap-cta-btn" data-cc="${escapeHtml(ct.country_code)}" onclick="filterTrafficByCountry(this.dataset.cc)">
                  <span>View Connections</span>
                  <svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
                </button>
                <button type="button" class="gmap-pin-btn${isPinned ? ' is-pinned' : ''}" data-cc="${escapeHtml(ct.country_code)}" onclick="togglePinGlobeCountry(this.dataset.cc)">${isPinned ? 'Pinned' : 'Pin'}</button>
              </div>
            </div>
          ` : ''}
        `;
      }).join('');
    }

export function _getWifiChannelGuide(band, ch) {
      const is5 = band === '5g';
      const n = Number(ch);
      if (!is5) {
        const freq = n === 14 ? 2484 : (2407 + n * 5);
        const nonOverlap = (n === 1 || n === 6 || n === 11);
        if (nonOverlap) {
          return {
            freq,
            grade: 'Best Choice',
            gradeCls: 'is-2g',
            bestFor: 'Smart home, CCTV, far rooms & thick walls',
            tip: `Non-overlapping channel — use 20 MHz width so it never clashes with neighbor Wi-Fi.`
          };
        }
        return {
          freq,
          grade: 'Overlaps',
          gradeCls: 'is-warn',
          bestFor: 'Only if Ch 1, 6 & 11 are heavily congested',
          tip: `Overlaps with neighboring channels and can cause extra retries. Prefer Ch 1, 6, or 11 for clean speed.`
        };
      }
      const freq = 5000 + n * 5;
      const isDfs = n >= 52 && n <= 144;
      const isLow = n >= 36 && n <= 48;
      const isHigh = n >= 149 && n <= 165;
      if (isLow) {
        return {
          freq,
          grade: 'Best Universal',
          gradeCls: '',
          bestFor: 'Gaming, 4K streaming, phones & laptops (zero radar wait)',
          tip: `Works on every 5 GHz device instantly with no DFS pause. Great for 80 MHz & HE160 (paired with Ch 52–64).`
        };
      }
      if (isHigh) {
        return {
          freq,
          grade: 'Low Crowding',
          gradeCls: '',
          bestFor: 'High speed & low latency in busy apartment areas',
          tip: `Strong transmit power with zero DFS radar pause. Ideal when Ch 36–48 are crowded.`
        };
      }
      if (isDfs) {
        return {
          freq,
          grade: 'DFS • Radar',
          gradeCls: 'is-warn',
          bestFor: 'Ultra-clean interference-free speed (incl. HE160)',
          tip: `Shared with weather/airport radar. Router pauses ~60s on boot to check radar and switches away automatically if detected.`
        };
      }
      return {
        freq,
        grade: '5 GHz',
        gradeCls: '',
        bestFor: 'Fast wireless throughput & low latency',
        tip: 'Keep Auto or pick Ch 36–48 / 149–161 for widest device compatibility.'
      };
    }

export function inspectWifiChannel(band, ch) {
      S._wifiSelectedChanInfo = { band: band === '5g' ? '5g' : '2g', ch: Number(ch) };
      renderWifiChannelMap(S._wifiLastRadios);
    }

export function _getFallbackWifiRadios() {
      const ch2El = document.getElementById('wifi2gChannel');
      const bw2El = document.getElementById('wifi2gHtmode');
      const ch5El = document.getElementById('wifi5gChannel');
      const bw5El = document.getElementById('wifi5gHtmode');
      const he160 = document.getElementById('wifi5gHe160Enabled')?.value === '1';
      const en2 = document.getElementById('wifi2gEnable')?.checked !== false;
      const en5 = document.getElementById('wifi5gEnable')?.checked !== false;
      const parseBw = (v, def) => {
        const m = String(v || '').match(/(\d+)/);
        return m ? Number(m[1]) : def;
      };
      const out = [];
      if (en2) {
        out.push({
          band: '2.4 GHz',
          channel: Number(ch2El?.value) || 0,
          width_mhz: parseBw(bw2El?.value, 20),
          ssid: document.getElementById('wifi2gSsid')?.value || 'MAXNET',
          clients: (S._wifiAllClients || []).filter(s => !String(s.band || s.radio || '').toLowerCase().includes('5')).length
        });
      }
      if (en5) {
        out.push({
          band: '5 GHz',
          channel: Number(ch5El?.value) || 0,
          width_mhz: he160 ? 160 : parseBw(bw5El?.value, 80),
          ssid: document.getElementById('wifi5gSsid')?.value || 'MAXNET-5G',
          clients: (S._wifiAllClients || []).filter(s => String(s.band || s.radio || '').toLowerCase().includes('5')).length
        });
      }
      return out;
    }

export function renderWifiChannelMap(radiosInput) {
      const chanRows = document.getElementById('wifiRadarChanRows');
      const learnCard = document.getElementById('wifiChanLearnCard');
      if (!chanRows) return;

      const rawList = Array.isArray(radiosInput) && radiosInput.length > 0 ? radiosInput : _getFallbackWifiRadios();
      S._wifiLastRadios = rawList;
      const r2 = rawList.find(r => String(r.band || '').toLowerCase().includes('2'));
      const r5 = rawList.find(r => String(r.band || '').toLowerCase().includes('5'));

      const dfsSet = new Set([52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144]);
      const best2 = new Set([1, 6, 11]);
      const best5 = new Set([36, 40, 44, 48, 149, 153, 157, 161]);
      const c2List = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
      const c5List = [36, 40, 44, 48, 52, 56, 60, 64, 100, 108, 116, 132, 149, 153, 157, 161];

      // Auto-select the active router channel so learning card is always useful right away
      if (!S._wifiSelectedChanInfo) {
        if (r5 && Number(r5.channel) > 0) S._wifiSelectedChanInfo = { band: '5g', ch: Number(r5.channel) };
        else if (r2 && Number(r2.channel) > 0) S._wifiSelectedChanInfo = { band: '2g', ch: Number(r2.channel) };
        else S._wifiSelectedChanInfo = { band: '5g', ch: 36 };
      }

      const buildRow = (r, is5) => {
        const bandKey = is5 ? '5g' : '2g';
        const list = is5 ? c5List : c2List;
        const pri = r ? Number(r.channel) : 0;
        const width = r ? (Number(r.width_mhz) || (is5 ? 80 : 20)) : 0;
        const spanRange = is5 ? (width >= 160 ? 28 : (width >= 80 ? 12 : (width >= 40 ? 4 : 0))) : (width >= 40 ? 2 : 0);
        const cells = list.map(ch => {
          const isPri = pri > 0 && ch === pri;
          const isSpan = !isPri && pri > 0 && Math.abs(ch - pri) <= spanRange && ((is5 && (ch < 149) === (pri < 149)) || !is5);
          const isBest = is5 ? best5.has(ch) : best2.has(ch);
          const isInspected = S._wifiSelectedChanInfo && S._wifiSelectedChanInfo.band === bandKey && S._wifiSelectedChanInfo.ch === ch;
          const cls = [
            'wr-ch-cell',
            is5 && dfsSet.has(ch) ? 'is-dfs' : '',
            isBest ? (is5 ? 'is-best-5g' : 'is-best-2g') : '',
            isPri ? (is5 ? 'is-pri-5g' : 'is-pri-2g') : (isSpan ? (is5 ? 'is-span-5g' : 'is-span-2g') : ''),
            isInspected ? 'is-inspected' : ''
          ].filter(Boolean).join(' ');
          return `<button type="button" class="${cls}" onclick="inspectWifiChannel('${bandKey}', ${ch})" title="Learn about Ch ${ch}${is5 && dfsSet.has(ch) ? ' (DFS)' : ''}">${ch}</button>`;
        }).join('');
        const chLbl = r && Number(r.channel) > 0 ? `Ch ${r.channel}` : 'Auto';
        const meta = r ? `${chLbl} • ${width} MHz • ${r.clients || 0} dev` : 'Radio off';
        return `
          <div class="wr-chan-row${is5 ? ' is-5g' : ''}">
            <div class="wr-chan-row-top"><b>${is5 ? '5 GHz Spectrum' : '2.4 GHz Spectrum'}</b><span>${escapeHtml(meta)}</span></div>
            <div class="wr-chan-grid${is5 ? ' is-5g' : ''}">${cells}</div>
          </div>
        `;
      };
      chanRows.innerHTML = buildRow(r2, false) + buildRow(r5, true);

      if (learnCard && S._wifiSelectedChanInfo) {
        const { band, ch } = S._wifiSelectedChanInfo;
        const is5 = band === '5g';
        const g = _getWifiChannelGuide(band, ch);
        const activeRadio = is5 ? r5 : r2;
        const isLiveActive = activeRadio && Number(activeRadio.channel) === ch;
        learnCard.style.display = 'flex';
        learnCard.innerHTML = `
          <div class="wr-learn-top">
            <b>${is5 ? '5 GHz' : '2.4 GHz'} &bull; Ch ${ch} (${g.freq} MHz)</b>
            <div class="wr-learn-badges">
              ${isLiveActive ? '<span class="wr-learn-pill">Active Now</span>' : ''}
              <span class="wr-learn-pill ${g.gradeCls}">${escapeHtml(g.grade)}</span>
            </div>
          </div>
          <div class="wr-learn-line"><strong>Best for:</strong> ${escapeHtml(g.bestFor)}</div>
          <div class="wr-learn-line"><strong>Tip:</strong> ${escapeHtml(g.tip)}</div>
        `;
      }
    }

export function renderSettingsWifiAnalytics(d) {
      const wh = (d && d.wifi_health) || {};
      const healthEl = document.getElementById('wifiStatHealth');
      if (healthEl) {
        const pct = Math.max(0, Math.min(100, Math.round(Number(wh.score_pct ?? 100))));
        healthEl.textContent = `${pct}%`;
        healthEl.style.color = pct >= 85 ? 'var(--mn-ok)' : (pct >= 65 ? 'var(--mn-info)' : (pct >= 45 ? 'var(--mn-warn)' : 'var(--mn-bad)'));
      }
      const radios = Array.isArray(d && d.radios) ? d.radios : [];
      const effRadios = radios.length > 0 ? radios : _getFallbackWifiRadios();
      const bandsBar = document.getElementById('wifiRadarBandsBar');
      if (bandsBar) {
        const r2 = effRadios.find(r => String(r.band || '').toLowerCase().includes('2'));
        const r5 = effRadios.find(r => String(r.band || '').toLowerCase().includes('5'));
        const pillHtml = (r, is5) => {
          const title = is5 ? '5 GHz' : '2.4 GHz';
          const tag = is5 ? 'Max Speed' : 'Long Range';
          const ch = r && Number(r.channel) > 0 ? `Ch ${r.channel}` : 'Auto';
          const w = r && r.width_mhz ? `${r.width_mhz} MHz` : '-- MHz';
          const pwr = r && r.tx_power_dbm ? ` • ${r.tx_power_dbm} dBm` : '';
          const sub = r ? `${r.ssid || r.iface || ''}${pwr}` : 'Off / Unavailable';
          const clickAttr = is5 ? ' role="button" tabindex="0" onclick="openSettingModal(\'wifi5_runtime_diag\')" title="View 5 GHz runtime status"' : '';
          return `
            <div class="wr-band-pill ${is5 ? 'is-5g' : 'is-2g'}"${clickAttr}>
              <div class="wr-band-head"><b>${title}</b><span>${tag}</span></div>
              <div class="wr-band-meta">${escapeHtml(ch)} &bull; ${escapeHtml(w)}</div>
              <div class="wr-band-sub">${escapeHtml(sub)}</div>
            </div>
          `;
        };
        const sig = `${r2 ? r2.channel + ':' + r2.width_mhz + ':' + r2.tx_power_dbm + ':' + r2.ssid : 'off'}|${r5 ? r5.channel + ':' + r5.width_mhz + ':' + r5.tx_power_dbm + ':' + r5.ssid : 'off'}`;
        setHtmlIfChanged(bandsBar, sig, pillHtml(r2, false) + pillHtml(r5, true));
      }
      renderWifiChannelMap(effRadios);
      if (typeof _renderWifiBroadcastWaves === 'function') {
        const meshLookup = _buildMeshNodeLookup();
        const focusNode = _getFocusedNodeInfo(meshLookup);
        if (!focusNode) _renderWifiBroadcastWaves(effRadios, null);
      }
    }

export function renderSettingsPerfView(d) {
      const h = (d && d.health) || {};
      const hist = Array.isArray(d && d.history) ? d.history : [];
      const kpis = document.getElementById('settingsPerfKpis');
      if (kpis) {
        const kSig = `${Math.round(h.cpu_pct || 0)}:${h.mem_used_mb || 0}:${h.temp_c || 0}`;
        setHtmlIfChanged(kpis, kSig, `
          <div><span class="obs-muted">CPU</span><b>${Math.round(Number(h.cpu_pct) || 0)}%</b><span class="obs-muted">${h.cores || 1} cores · ${h.load1 || '0.00'}</span></div>
          <div><span class="obs-muted">Memory</span><b>${h.mem_pct || 0}%</b><span class="obs-muted">${h.mem_used_mb || 0}/${h.mem_total_mb || 0} MB</span></div>
          <div><span class="obs-muted">Temp</span><b>${h.temp_c > 0 ? h.temp_c + '°C' : '--'}</b><span class="obs-muted">Core temp</span></div>
        `);
      }
      const hk = document.getElementById('settingsHealthKvs');
      if (hk) {
        const hkSig = `${h.conns}:${h.flash_free_mb}:${h.tmp_used_mb}:${h.zram_used_mb}`;
        setHtmlIfChanged(hk, hkSig, `
          <div class="obs-static-row"><span class="obs-kv-k">Active connections</span><span class="obs-kv-v">${(h.conns || 0).toLocaleString()} / ${(h.conns_max || 0).toLocaleString()}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Storage free</span><span class="obs-kv-v">${h.flash_free_mb || 0} / ${h.flash_total_mb || 0} MB</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Temp memory</span><span class="obs-kv-v">${h.tmp_used_mb || 0} / ${h.tmp_total_mb || 0} MB</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Compressed RAM</span><span class="obs-kv-v">${h.zram_used_mb || 0} / ${h.zram_total_mb || 0} MB</span></div>
        `);
      }
      const cpuSvg = document.getElementById('settingsCpuStackedChart');
      if (cpuSvg) {
        const W = 760, H = 180, padT = 14, padB = 16, padR = 40, plotW = W - padR;
        const maxCpu = Math.max(20, Math.min(100, Math.ceil(Math.max(10, ...hist.map(p => Number(p.cpu_pct) || 0)) / 10) * 10 + 10));
        const grid = [0, 0.5, 1].map(f => {
          const y = padT + (H - padT - padB) * (1 - f);
          return `<line x1="0" y1="${y.toFixed(1)}" x2="${plotW}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.18)"/><text x="${plotW + 5}" y="${(y + 3).toFixed(1)}" fill="var(--text-dim)" font-size="10" font-family="var(--font-mono)">${Math.round(maxCpu * f)}%</text>`;
        }).join('');
        if (hist.length < 2) {
          cpuSvg.innerHTML = grid + `<text x="${plotW/2}" y="${H/2}" text-anchor="middle" fill="var(--text-dim)" font-size="12">Collecting CPU data...</text>`;
        } else {
          const layers = [
            { k: 'svc_net', col: '#06b6d4' },
            { k: 'svc_wifi', col: '#f59e0b' },
            { k: 'svc_v2ray', col: '#10b981' },
            { k: 'svc_cf', col: '#8b5cf6' },
            { k: 'svc_maxnet', col: '#eab308' },
            { k: 'svc_other', col: '#64748b' }
          ];
          const step = plotW / (hist.length - 1);
          const yOf = (v) => padT + (H - padT - padB) * (1 - Math.min(1, v / maxCpu));
          const acc = hist.map(() => 0);
          const paths = layers.map(ly => {
            const bot = acc.slice();
            const top = hist.map((p, i) => { acc[i] += Number(p[ly.k]) || 0; return acc[i]; });
            const dTop = top.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i * step).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
            const dBot = bot.reverse().map((v, idx) => `L ${((hist.length - 1 - idx) * step).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
            return `<path d="${dTop} ${dBot} Z" fill="${ly.col}" fill-opacity="0.72"/>`;
          }).join('');
          cpuSvg.innerHTML = grid + paths;
        }
      }
      const memSvg = document.getElementById('settingsMemChart');
      const memMaxEl = document.getElementById('settingsMemChartMax');
      if (memMaxEl) memMaxEl.textContent = `${h.mem_total_mb || 0} MB`;
      if (memSvg) {
        const W = 760, H = 125, padT = 14, padB = 14, padR = 44, plotW = W - padR;
        const tot = Math.max(64, Number(h.mem_total_mb) || 512);
        const line = `<line x1="0" y1="${padT}" x2="${plotW}" y2="${padT}" stroke="rgba(148,163,184,0.45)" stroke-dasharray="4 4"/><text x="${plotW + 5}" y="${padT + 3}" fill="var(--text-dim)" font-size="9" font-family="var(--font-mono)">${tot}MB</text>`;
        if (hist.length < 2) {
          memSvg.innerHTML = line;
        } else {
          const step = plotW / (hist.length - 1);
          const yOfPct = (pct) => padT + (H - padT - padB) * (1 - Math.min(1, pct / 100));
          const pts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOfPct(Number(p.ram_pct) || 0).toFixed(1)}`).join(' ');
          const area = `M 0,${H - padB} L ${hist.map((p, i) => `${(i * step).toFixed(1)},${yOfPct(Number(p.ram_pct) || 0).toFixed(1)}`).join(' L ')} L ${plotW},${H - padB} Z`;
          memSvg.innerHTML = `${line}<path d="${area}" fill="#0ea5e9" fill-opacity="0.14"/><polyline points="${pts}" fill="none" stroke="#0ea5e9" stroke-width="2"/>`;
        }
      }
    }

export async function fetchSettingsTrafficOnce() {
      try {
        const res = await apiFetch('/api/observatory/live?start=1');
        const data = await res.json();
        if (data && data.status === 'ok') {
          window._settingsTrafficItems = Array.isArray(data.items) ? data.items : [];
          renderSettingsTrafficList(false);
        }
      } catch (err) {}
    }

export function expandTrafficTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('trafficTopSearchWrap');
      const inp = document.getElementById('settingsTrafficSearch');
      if (!bar || !wrap) return;
      window._trafficSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (!window.location.hash.includes('&search=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'traffic-search', settingId: 'acc-live-traffic' }, '', '#setting=acc-live-traffic&search=1');
        } catch (e) {}
      }
      if (inp) {
        setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
      }
    }

export function collapseTrafficTopSearch(silent = false, fromPopstate = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('trafficTopSearchWrap');
      const inp = document.getElementById('settingsTrafficSearch');
      const wasOpen = !!window._trafficSearchOpen;
      window._trafficSearchOpen = false;
      if (bar) bar.classList.remove('tr-search-expanded');
      if (wrap) wrap.style.display = 'none';
      if (!fromPopstate && window.location.hash.includes('&search=1')) {
        try {
          if (history.state && history.state.page === 'traffic-search') history.back();
          else history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-live-traffic' }, '', '#setting=acc-live-traffic');
        } catch (e) {}
      }
      if (inp && !silent && inp.value) {
        inp.value = '';
        renderSettingsTrafficList(true);
      } else if (wasOpen && !silent) {
        renderSettingsTrafficList(true);
      }
    }

export function fmtFriendlyProto(proto, port) {
      const p = String(proto || 'TCP').toUpperCase();
      const n = Number(port) || 0;
      if (n === 443 && p === 'UDP') return { label: 'QUIC', full: 'QUIC / HTTP3 (UDP · 443)', cls: 'is-quic', encrypted: true };
      if (n === 443) return { label: 'HTTPS', full: 'HTTPS / TLS (TCP · 443)', cls: 'is-https', encrypted: true };
      if (n === 8443) return { label: 'HTTPS-Alt', full: 'HTTPS Alt (TCP · 8443)', cls: 'is-https', encrypted: true };
      if (n === 80 || n === 8080) return { label: n === 80 ? 'HTTP' : 'HTTP-Alt', full: `Plain HTTP (${p} · ${n})`, cls: 'is-http', encrypted: false };
      if (n === 53) return { label: 'DNS', full: `DNS (${p} · 53)`, cls: 'is-dns', encrypted: false };
      if (n === 853) return { label: 'DoT', full: `DNS over TLS (${p} · 853)`, cls: 'is-https', encrypted: true };
      if (n === 22) return { label: 'SSH', full: `SSH (${p} · 22)`, cls: 'is-other', encrypted: true };
      if (n === 123) return { label: 'NTP', full: `NTP Time (${p} · 123)`, cls: 'is-dns', encrypted: false };
      if (n === 5228) return { label: 'FCM', full: `Google Push (${p} · 5228)`, cls: 'is-https', encrypted: true };
      if (n === 5353) return { label: 'mDNS', full: `Bonjour / mDNS (${p} · 5353)`, cls: 'is-dns', encrypted: false };
      if (n === 3478 || n === 19302) return { label: 'STUN', full: `WebRTC STUN (${p} · ${n})`, cls: 'is-quic', encrypted: true };
      return { label: p + (n ? `:${n}` : ''), full: `${p}${n ? ' · Port ' + n : ''}`, cls: 'is-other', encrypted: n === 443 || n === 853 || n === 22 };
    }

export function pollActiveTrafficSubTab(tab) {
      if (tab === 'dns') fetchSettingsDnsOnce();
      else if (tab === 'sites') fetchSettingsSitesOnce();
      else if (tab === 'map') {
        if (!window._globeLivePaused) fetchSettingsObsOnce();
      } else if (tab === 'insights') {
        const prev = window._settingsObsRange;
        window._settingsObsRange = window._trafficInsightsRange || '1h';
        fetchSettingsObsOnce().finally(() => { window._settingsObsRange = prev; });
      } else {
        fetchSettingsTrafficOnce();
      }
    }

export function switchTrafficSubTab(tab) {
      const t = (tab === 'dns' || tab === 'insights' || tab === 'sites' || tab === 'map') ? tab : 'connections';
      window._trafficSubTab = t;
      document.querySelectorAll('#trViewTabs .tr-view-tab').forEach(b => {
        b.classList.toggle('is-active', b.dataset.trTab === t);
      });
      const pConn = document.getElementById('trafficTabConnections');
      const pSites = document.getElementById('trafficTabSites');
      const pDns = document.getElementById('trafficTabDns');
      const pMap = document.getElementById('trafficTabMap');
      const pIns = document.getElementById('trafficTabInsights');
      if (pConn) pConn.style.display = t === 'connections' ? 'flex' : 'none';
      if (pSites) pSites.style.display = t === 'sites' ? 'flex' : 'none';
      if (pDns) pDns.style.display = t === 'dns' ? 'flex' : 'none';
      if (pMap) pMap.style.display = t === 'map' ? 'flex' : 'none';
      if (pIns) pIns.style.display = t === 'insights' ? 'flex' : 'none';
      if (t === 'map') {
        window._settingsObsPage = 'acc-live-traffic';
        const inst = initObsGlobe('settingsGlobeCanvas', onGlobeCountryTapped, {
          onZoomChange: onGlobeZoomChanged,
          onRotateChange: syncGlobeRotateUI,
        });
        if (inst) {
          inst.setAutoRotate(window._globeAutoRotate);
          inst.setMode(window._globeMode);
          inst.setPaused(window._globeLivePaused);
          onGlobeZoomChanged(inst.zoom);
        }
        syncGlobeRotateUI(window._globeAutoRotate);
        if (window._settingsObsSnap) renderSettingsGlobeView(true);
      } else {
        stopObsGlobe();
      }
      if (window._currentSettingPage === 'acc-live-traffic' && !window._settingsTrafficTimer) {
        startSettingsObsPoll('acc-live-traffic');
        if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
        return;
      }
      pollActiveTrafficSubTab(t);
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export async function fetchSettingsSitesOnce() {
      const box = document.getElementById('settingsSitesList');
      if (!box) return;
      const q = String(document.getElementById('settingsTrafficSearch')?.value || '').trim();
      const ipMatch = /^(\d{1,3}\.){3}\d{1,3}$/.test(q) ? q : '';
      try {
        if (ipMatch) {
          const res = await apiFetch(`/api/observatory/device?start=1&ip=${encodeURIComponent(ipMatch)}`);
          const data = await res.json();
          if (data && data.status === 'ok') {
            const devName = (data.device && data.device.name) || ipMatch;
            const flows = Array.isArray(data.flows) ? data.flows : [];
            const doms = (Array.isArray(data.domains) ? data.domains : []).map(d => {
              const matchingFlows = flows.filter(f => f.domain === d.domain || (f.domain && d.domain && (f.domain.endsWith('.' + d.domain) || d.domain.endsWith('.' + f.domain))));
              const protos = [];
              const pSeen = new Set();
              matchingFlows.forEach(f => {
                const fp = fmtFriendlyProto(f.proto, f.port);
                if (!pSeen.has(fp.label)) { pSeen.add(fp.label); protos.push(fp); }
              });
              return { ...d, client_ip: ipMatch, client_name: devName, flows: matchingFlows, protos };
            });
            window._settingsSitesItems = doms;
            window._settingsSitesDeviceLabel = `${devName} (${ipMatch})`;
            renderSettingsSitesList(true);
            return;
          }
        }
        const [obsRes, liveRes] = await Promise.all([
          apiFetch('/api/observatory?start=1'),
          apiFetch('/api/observatory/live?start=1')
        ]);
        const obs = await obsRes.json();
        const live = await liveRes.json();
        const liveItems = (live && Array.isArray(live.items)) ? live.items : [];
        const domMap = new Map();
        const apps = (obs && Array.isArray(obs.top_apps)) ? obs.top_apps : [];
        for (const a of apps) {
          const dom = String(a.domain || a.app_name || '').trim();
          if (!dom) continue;
          domMap.set(dom, {
            domain: dom, app_key: a.app_key || '', app_name: a.app_name || dom,
            count: Number(a.queries) || 0, bytes: Number(a.bytes) || 0,
            bytes_in: 0, bytes_out: 0, blocked: (Number(a.blocked) || 0) > 0,
            last_ts: 0, client_name: (Array.isArray(a.devices) && a.devices.length) ? a.devices.join(', ') : '',
            client_ip: '', flows: [], protos: []
          });
        }
        for (const f of liveItems) {
          const dom = String(f.domain || '').trim();
          if (!dom) continue;
          if (!domMap.has(dom)) {
            domMap.set(dom, {
              domain: dom, app_key: f.app_key || '', app_name: f.app_name || dom,
              count: 1, bytes: 0, bytes_in: 0, bytes_out: 0, blocked: !!f.blocked,
              last_ts: 0, client_name: f.client_name || f.client_ip || '', client_ip: f.client_ip || '',
              flows: [], protos: []
            });
          }
          const entry = domMap.get(dom);
          entry.bytes = Math.max(entry.bytes, Number(f.bytes) || 0);
          entry.bytes_in += Number(f.bytes_in) || 0;
          entry.bytes_out += Number(f.bytes_out) || 0;
          if ((Number(f.ts) || 0) > entry.last_ts) entry.last_ts = Number(f.ts) || 0;
          entry.flows.push(f);
          const fp = fmtFriendlyProto(f.proto, f.port);
          if (!entry.protos.some(x => x.label === fp.label)) entry.protos.push(fp);
        }
        window._settingsSitesItems = [...domMap.values()].sort((a, b) => (b.last_ts - a.last_ts) || (b.bytes - a.bytes) || (b.count - a.count));
        window._settingsSitesDeviceLabel = '';
        renderSettingsSitesList(true);
      } catch (e) {
        box.innerHTML = `<div class="obs-empty">Failed to load visited websites</div>`;
      }
    }

export function renderSettingsSitesList(force = false) {
      const box = document.getElementById('settingsSitesList');
      const meta = document.getElementById('trSitesMeta');
      if (!box) return;
      const q = String(document.getElementById('settingsTrafficSearch')?.value || '').trim().toLowerCase();
      const isIpQ = /^(\d{1,3}\.){3}\d{1,3}$/.test(q);
      const sortBy = String(window._trafficSortBy || 'latest');
      let rows = [...(window._settingsSitesItems || [])];
      if (q && !isIpQ) {
        rows = rows.filter(d => `${d.domain} ${d.app_name || ''} ${d.client_name || ''} ${d.client_ip || ''}`.toLowerCase().includes(q));
      }
      if (sortBy === 'bytes') rows.sort((a, b) => (Number(b.bytes) || 0) - (Number(a.bytes) || 0));
      else if (sortBy === 'download') rows.sort((a, b) => (Number(b.bytes_in) || 0) - (Number(a.bytes_in) || 0));
      else if (sortBy === 'upload') rows.sort((a, b) => (Number(b.bytes_out) || 0) - (Number(a.bytes_out) || 0));
      else if (sortBy === 'domain') rows.sort((a, b) => String(a.domain || '').localeCompare(String(b.domain || '')));
      else rows.sort((a, b) => (Number(b.last_ts) || 0) - (Number(a.last_ts) || 0) || (Number(b.bytes) || 0) - (Number(a.bytes) || 0));
      window._settingsSitesShown = rows;
      if (meta) {
        const scope = window._settingsSitesDeviceLabel ? ` · ${window._settingsSitesDeviceLabel}` : '';
        meta.textContent = `${rows.length} visited ${rows.length === 1 ? 'site' : 'sites'}${scope}`;
      }
      if (!rows.length) {
        box.innerHTML = `<div class="obs-empty">${q ? 'No visited sites recorded for this device yet.' : 'No visited sites recorded yet.'}</div>`;
        return;
      }
      box.innerHTML = rows.slice(0, 120).map((d, i) => {
        const rx = Number(d.bytes_in) || 0;
        const tx = Number(d.bytes_out) || 0;
        const bytesTxt = (rx + tx) > 0 ? `↓ ${formatObsBytes(rx)}` : formatObsBytes(d.bytes || 0);
        const protoBadge = (d.protos && d.protos.length)
          ? `<span class="tr-proto-pill ${d.protos[0].cls}">${escapeHtml(d.protos[0].label)}</span>`
          : (d.blocked ? `<span class="tr-proto-pill is-blocked">BLOCKED</span>` : `<span class="tr-proto-pill is-dns">DNS</span>`);
        const rel = d.last_ts ? formatObsRelTime(d.last_ts) : '';
        const metaParts = [];
        if (d.client_name && !window._settingsSitesDeviceLabel) metaParts.push(d.client_name);
        if (d.count > 0) metaParts.push(`${d.count} ${d.count === 1 ? 'hit' : 'hits'}`);
        if (rel) metaParts.push(rel);
        return `
          <button type="button" class="obs-live-row" onclick="openSettingsSiteDetail(${i})">
            <div class="obs-live-left">
              ${renderObsAppIcon(d.app_key, d.domain, d.app_name || d.domain, 28)}
              <div class="obs-live-text">
                <span class="obs-live-dom">${escapeHtml(d.domain)}</span>
                <span class="obs-live-meta">${escapeHtml(metaParts.join(' · ') || 'Visited site')}</span>
              </div>
            </div>
            <div class="obs-live-right" style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
              <div style="text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap:3px;">
                <span class="obs-live-bytes">${bytesTxt}</span>
                ${protoBadge}
              </div>
              <svg class="snc-arrow" viewBox="0 0 24 24" style="flex-shrink:0;"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </button>
        `;
      }).join('');
    }

export function openSettingsSiteDetail(idx) {
      const d = (window._settingsSitesShown || [])[idx];
      if (!d) return;
      window._settingsFlowDetailOpen = true;
      collapseTrafficTopSearch(true);
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions(window._currentSettingPage);
      const listView = document.getElementById('trafficListView');
      const detView = document.getElementById('trafficFlowDetailView');
      if (listView) listView.style.display = 'none';
      const flows = Array.isArray(d.flows) ? d.flows : [];
      const protos = Array.isArray(d.protos) ? d.protos : [];
      const hasEncrypted = protos.some(p => p.encrypted) || protos.length === 0;
      const protoBadgesHtml = protos.length
        ? protos.map(p => `<span class="tr-proto-pill ${p.cls}">${escapeHtml(p.full)}</span>`).join(' ')
        : `<span class="tr-proto-pill is-dns">DNS Metadata</span>`;
      const headerNote = hasEncrypted
        ? 'HTTPS / QUIC traffic is end-to-end encrypted — HTTP headers & full URL paths cannot be viewed by the router. Only domain (SNI/DNS), protocol, port, IP & data volume are visible.'
        : 'Plain HTTP detected — raw request headers are not stored to protect privacy and router RAM.';
      const sampleDst = (flows[0] && flows[0].dst_ip) || '';
      if (detView) {
        detView.style.display = 'flex';
        detView.innerHTML = `
          <div class="mn-surface-group obs-pad-md">
            <div style="display:flex;align-items:center;gap:12px;">
              ${renderObsAppIcon(d.app_key, d.domain, d.app_name || d.domain, 40)}
              <div style="min-width:0;flex:1;">
                <div class="snc-title" style="font-size:16px;word-break:break-all;">${escapeHtml(d.domain)}</div>
                <div class="obs-muted">${escapeHtml(d.app_name || 'Website')} · ${d.count || 0} ${d.count === 1 ? 'visit' : 'visits'}${d.last_ts ? ' · ' + escapeHtml(formatObsRelTime(d.last_ts)) : ''}</div>
              </div>
              <span class="tr-state-pill ${d.blocked ? 'is-closed' : 'is-active'}">${d.blocked ? 'Blocked' : 'Allowed'}</span>
            </div>
            <div class="obs-speed-row" style="margin-top:12px;">
              <div class="obs-spd-item"><span class="obs-spd-lbl">Download</span><b style="color:#10b981;">↓ ${formatObsBytes(d.bytes_in || 0)}</b></div>
              <div class="obs-spd-item"><span class="obs-spd-lbl">Upload</span><b style="color:#0ea5e9;">↑ ${formatObsBytes(d.bytes_out || 0)}</b></div>
              <div class="obs-spd-item"><span class="obs-spd-lbl">Total</span><b>${formatObsBytes(d.bytes || Math.max(0, (d.bytes_in || 0) + (d.bytes_out || 0)))}</b></div>
            </div>
          </div>
          <div class="setting-section-header">Protocol &amp; Header Visibility</div>
          <div class="mn-surface-group obs-pad-md" style="display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;flex-wrap:wrap;gap:6px;">${protoBadgesHtml}</div>
            <div style="font-size:11.5px;color:var(--text-muted);line-height:1.45;">${escapeHtml(headerNote)}</div>
          </div>
          ${flows.length ? `
            <div class="setting-section-header">Active Connections (${flows.length})</div>
            <div class="mn-surface-group">
              ${flows.slice(0, 12).map(f => {
                const fp = fmtFriendlyProto(f.proto, f.port);
                return `<div class="obs-static-row" style="padding:9px 12px;gap:8px;">
                  <div class="obs-live-text" style="min-width:0;flex:1;">
                    <span class="obs-live-dom" style="font-size:12.5px;font-family:var(--font-mono);">${escapeHtml(f.dst_ip || '--')}</span>
                    <span class="obs-live-meta">${escapeHtml(f.country_code ? countryCodeToFlag(f.country_code) + ' ' + (f.country || f.country_code) + ' · ' : '')}${formatObsDuration(f.duration_sec || 0)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    <span class="tr-proto-pill ${fp.cls}">${escapeHtml(fp.label)}</span>
                    <span class="obs-live-bytes" style="font-size:12px;">${formatObsBytes(f.bytes || 0)}</span>
                  </div>
                </div>`;
              }).join('')}
            </div>
          ` : ''}
          ${sampleDst ? `
            <div class="setting-section-header">Domain Intelligence</div>
            <div class="mn-surface-group" id="setSiteIntelBox">
              <div class="obs-empty" style="padding:12px;">Looking up ASN, ISP &amp; reverse DNS...</div>
            </div>
          ` : ''}
          ${d.client_ip ? `
            <div class="setting-section-header">Quick Block</div>
            <div class="mn-surface-group">
              ${renderDeviceBlockFormHtml('setFlow', d.client_ip, '', d.client_name || d.client_ip, d.domain)}
              <div id="setFlowBlockRulesBox"></div>
            </div>
          ` : ''}
        `;
      }
      if (sampleDst) fetchFlowIntel(sampleDst, d.domain, 'setSiteIntelBox');
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = d.app_name || d.domain || 'Site Detail';
      if (!window.location.hash.includes('&flow=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'traffic-flow', settingId: 'acc-live-traffic' }, '', '#setting=acc-live-traffic&flow=1');
        } catch (e) {}
      }
      window.scrollTo(0, 0);
    }

export function filterTrafficByCountry(cc) {
      window._trafficCountryFilter = cc || '';
      window._trafficSubTab = 'connections';
      openSettingPage('acc-live-traffic');
      switchTrafficSubTab('connections');
      renderSettingsTrafficList(true);
      setTimeout(() => { renderSettingsTrafficList(true); }, 180);
    }

export function setDnsStatusFilter(st) {
      window._trafficDnsStatus = st || 'all';
      document.querySelectorAll('#trDnsStatusChips button').forEach(b => {
        b.classList.toggle('is-active', b.dataset.dnsSt === window._trafficDnsStatus);
      });
      renderSettingsDnsList(true);
    }

export async function fetchSettingsDnsOnce() {
      try {
        const res = await apiFetch('/api/observatory/dns?start=1');
        const data = await res.json();
        if (data && data.status === 'ok') {
          window._trafficDnsItems = Array.isArray(data.items) ? data.items : [];
          window._trafficDnsMeta = data;
          renderSettingsDnsList(false);
        }
      } catch (err) {}
    }

export function renderSettingsDnsList(force = false) {
      const box = document.getElementById('settingsDnsList');
      if (!box) return;
      const meta = window._trafficDnsMeta || {};
      const stObj = meta.stats || {};
      const kpis = document.getElementById('trDnsKpis');
      if (kpis) {
        const pct = stObj.lookups_today > 0 ? Math.min(100, Math.round(((stObj.cache_hits || 0) * 100) / stObj.lookups_today)) : 0;
        kpis.innerHTML = `
          <div><span class="obs-muted">Queries</span><b>${(stObj.lookups_today || 0).toLocaleString()}</b></div>
          <div><span class="obs-muted">Cache Hits</span><b>${pct}%</b><span class="obs-muted">${stObj.cache_hits || 0}</span></div>
          <div><span class="obs-muted">Blocked</span><b style="color:${stObj.blocked_today ? '#f87171' : 'inherit'};">${stObj.blocked_today || 0}</b></div>
        `;
      }
      const notice = document.getElementById('trDnsNotice');
      if (notice) {
        if (meta.v2ray_dns_bypass) {
          notice.style.display = 'block';
          notice.innerHTML = `<strong>V2Ray DNS Shield active:</strong> LAN DNS bypasses dnsmasq, so live DNS query capture is unavailable while V2Ray DNS redirect is on.`;
        } else if (meta.query_log_enabled === false) {
          notice.style.display = 'block';
          notice.innerHTML = `<strong>DNS query log initializing:</strong> Waiting for dnsmasq query stream to start.`;
        } else {
          notice.style.display = 'none';
        }
      }
      const q = String(document.getElementById('settingsTrafficSearch')?.value || '').trim().toLowerCase();
      const stF = String(window._trafficDnsStatus || 'all').toLowerCase();
      const rows = (window._trafficDnsItems || []).filter(e => {
        if (stF !== 'all' && e.status !== stF) return false;
        if (!q) return true;
        return `${e.domain} ${e.client_name} ${e.client_ip} ${e.qtype} ${e.answer || ''} ${e.status}`.toLowerCase().includes(q);
      });
      const dnsMetaEl = document.getElementById('trDnsMeta');
      if (dnsMetaEl) {
        const fltLabel = stF === 'all' ? 'All' : stF.toUpperCase();
        dnsMetaEl.textContent = `${rows.length} DNS ${rows.length === 1 ? 'query' : 'queries'} · ${fltLabel}`;
      }
      const sig = force ? String(Date.now()) : `${stF}|${q}|${rows.length}|${rows[0] ? rows[0].ts + ':' + rows[0].domain + ':' + rows[0].status : ''}`;
      if (!force && box.dataset.obsSig === sig) return;
      box.dataset.obsSig = sig;
      if (!rows.length) {
        box.innerHTML = `<div class="obs-empty">${stF !== 'all' || q ? 'No matching DNS queries' : 'No DNS queries captured yet'}</div>`;
        return;
      }
      box.innerHTML = rows.slice(0, 150).map(e => {
        const stCls = `is-${e.status || 'pending'}`;
        const ans = e.answer ? ` · ${escapeHtml(e.answer)}` : '';
        const actionBtn = e.status === 'blocked'
          ? `<button type="button" class="mn-btn" style="padding:3px 8px;font-size:11px;flex-shrink:0;" data-dom="${escapeHtml(e.domain)}" onclick="unblockDomainFromHistory(this.dataset.dom)">Allow</button>`
          : `<button type="button" class="mn-btn mn-btn-danger" style="padding:3px 8px;font-size:11px;flex-shrink:0;" data-dom="${escapeHtml(e.domain)}" onclick="quickBlockDomainFromDns(this.dataset.dom)">Block</button>`;
        return `
          <div class="obs-static-row" style="padding:9px 12px; gap:8px;">
            <div class="obs-live-text" style="min-width:0; flex:1;">
              <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                <span class="tr-qtype-badge">${escapeHtml(e.qtype || 'A')}</span>
                <span class="obs-live-dom" style="min-width:0;">${escapeHtml(e.domain)}</span>
              </div>
              <span class="obs-live-meta">${escapeHtml(e.client_name || e.client_ip || 'Unknown')} · ${escapeHtml(e.time || '')}${ans}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span class="tr-dns-pill ${stCls}">${escapeHtml(e.status || 'pending')}</span>
              ${actionBtn}
            </div>
          </div>
        `;
      }).join('');
    }

export function quickBlockDomainFromDns(domain) {
      if (!domain) return;
      postAdblockAction({ action: 'add_block', domain }, `Blocked ${domain}`);
      setTimeout(() => { if (window._trafficSubTab === 'dns') fetchSettingsDnsOnce(); }, 900);
    }

export function setTrafficInsightsRange(rng) {
      const r = (rng === '24h' || rng === '7d') ? rng : '1h';
      window._trafficInsightsRange = r;
      document.querySelectorAll('#trHistRangeSeg button').forEach(b => {
        b.classList.toggle('is-active', b.dataset.trHr === r);
      });
      const lbl = document.getElementById('trExportRangeLbl');
      if (lbl) lbl.textContent = r;
      pollActiveTrafficSubTab('insights');
    }

export function setTrafficRankTarget(tgt) {
      window._trafficRankTarget = tgt === 'domains' ? 'domains' : 'devices';
      document.querySelectorAll('#trRankTargetSeg button').forEach(b => {
        b.classList.toggle('is-active', b.dataset.rkTgt === window._trafficRankTarget);
      });
      if (window._settingsObsSnap) renderTrafficInsights(window._settingsObsSnap);
    }

export function setTrafficRankMetric(m) {
      window._trafficRankMetric = (m === 'download' || m === 'upload') ? m : 'total';
      document.querySelectorAll('#trRankMetricSeg button').forEach(b => {
        b.classList.toggle('is-active', b.dataset.rkM === window._trafficRankMetric);
      });
      if (window._settingsObsSnap) renderTrafficInsights(window._settingsObsSnap);
    }

export function renderTrafficInsights(d) {
      const hist = Array.isArray(d.history) ? d.history : [];
      const rng = window._trafficInsightsRange || d.range || '1h';
      const subEl = document.getElementById('trHistSub');
      if (subEl) {
        const avgRx = hist.length ? hist.reduce((s, p) => s + (Number(p.rx_mbps) || 0), 0) / hist.length : 0;
        const pk = hist.length ? Math.max(...hist.map(p => Math.max(Number(p.rx_mbps) || 0, Number(p.tx_mbps) || 0))) : 0;
        subEl.textContent = hist.length < 2
          ? `Collecting ${rng} samples (${hist.length} recorded so far)`
          : `${rng} view · Avg ↓ ${avgRx.toFixed(1)} Mbps · Peak ${pk.toFixed(1)} Mbps · ↓ ${formatObsBytes(d.rx_today_bytes || 0)} ↑ ${formatObsBytes(d.tx_today_bytes || 0)}`;
      }
      const svg = document.getElementById('trHistChart');
      if (svg) {
        const W = 760, H = 180, padT = 16, padB = 16, padR = 44, plotW = W - padR;
        const rawMax = Math.max(1, ...hist.map(p => Math.max(Number(p.rx_mbps) || 0, Number(p.tx_mbps) || 0)));
        const maxV = rawMax <= 2 ? 2 : (rawMax <= 5 ? 5 : (rawMax <= 10 ? 10 : Math.ceil(rawMax / 10) * 10));
        const grid = [0, 0.5, 1].map(f => {
          const y = padT + (H - padT - padB) * (1 - f);
          const lbl = maxV * f >= 10 ? Math.round(maxV * f) : (maxV * f).toFixed(1);
          return `<line x1="0" y1="${y.toFixed(1)}" x2="${plotW}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.18)"/><text x="${plotW + 6}" y="${(y + 3).toFixed(1)}" fill="var(--text-dim)" font-size="10" font-family="var(--font-mono)">${lbl}</text>`;
        }).join('');
        if (hist.length < 2) {
          svg.innerHTML = grid + `<text x="${plotW/2}" y="${H/2}" text-anchor="middle" fill="var(--text-dim)" font-size="12">Collecting ${rng} traffic history...</text>`;
        } else {
          const step = plotW / (hist.length - 1);
          const yOf = (v) => padT + (H - padT - padB) * (1 - Math.min(1, v / maxV));
          const rxPts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.rx_mbps) || 0).toFixed(1)}`).join(' ');
          const txPts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.tx_mbps) || 0).toFixed(1)}`).join(' ');
          const rxArea = `M 0,${H - padB} L ${hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.rx_mbps) || 0).toFixed(1)}`).join(' L ')} L ${plotW},${H - padB} Z`;
          svg.innerHTML = `${grid}<path d="${rxArea}" fill="#10b981" fill-opacity="0.12"/><polyline points="${rxPts}" fill="none" stroke="#10b981" stroke-width="2" stroke-linejoin="round"/><polyline points="${txPts}" fill="none" stroke="#0ea5e9" stroke-width="1.7" stroke-linejoin="round"/>`;
        }
        const axisEl = document.getElementById('trHistAxis');
        if (axisEl) {
          if (hist.length >= 2) {
            const marks = [0, Math.floor(hist.length * 0.5), hist.length - 1];
            axisEl.innerHTML = marks.map((idx, k) => `<span>${k === marks.length - 1 ? 'Now' : escapeHtml(formatObsClock(hist[idx].ts))}</span>`).join('');
          } else {
            axisEl.innerHTML = '';
          }
        }
      }

      // Usage Ranking (Devices / Domains by Total / Download / Upload)
      const rankBox = document.getElementById('trRankList');
      if (rankBox) {
        const tgt = window._trafficRankTarget || 'devices';
        const metric = window._trafficRankMetric || 'total';
        const pick = (o) => metric === 'download' ? (Number(o.bytes_in) || 0) : (metric === 'upload' ? (Number(o.bytes_out) || 0) : (Number(o.bytes_total ?? o.bytes) || 0));
        let entries = [];
        if (tgt === 'domains') {
          entries = (Array.isArray(d.domain_rank) ? d.domain_rank : []).map(x => ({
            label: x.domain || x.app_name,
            sub: `${x.device_count || 0} dev · ${x.queries || 0} DNS`,
            val: pick(x),
            inB: Number(x.bytes_in) || 0,
            outB: Number(x.bytes_out) || 0,
            icon: renderObsAppIcon(x.app_key, x.domain, x.app_name, 22)
          }));
        } else {
          entries = (Array.isArray(d.top_devices) ? d.top_devices : []).map(x => ({
            label: x.name || x.ip,
            sub: `${x.ip} · ${x.conns || 0} conns`,
            val: pick(x),
            inB: Number(x.bytes_in) || 0,
            outB: Number(x.bytes_out) || 0,
            icon: renderObsDeviceIcon(x.device_type, 20)
          }));
        }
        entries.sort((a, b) => b.val - a.val);
        entries = entries.slice(0, 12);
        const maxV = Math.max(1, ...entries.map(e => e.val));
        rankBox.innerHTML = entries.length ? entries.map((e, idx) => {
          const pct = Math.max(3, Math.round((e.val / maxV) * 100));
          const col = metric === 'upload' ? '#0ea5e9' : '#10b981';
          return `
            <div class="tr-rank-row">
              <div class="obs-row-between" style="gap:8px;">
                <span style="display:inline-flex;align-items:center;gap:8px;min-width:0;flex:1;">
                  <span class="obs-muted" style="font-family:var(--font-mono);width:16px;">${idx + 1}</span>
                  ${e.icon}
                  <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><b style="font-size:13px;">${escapeHtml(e.label)}</b> <span class="obs-muted" style="font-size:11px;">${escapeHtml(e.sub)}</span></span>
                </span>
                <span class="obs-row-val" style="flex-shrink:0;">${formatObsBytes(e.val)}</span>
              </div>
              <div class="tr-rank-bar"><i style="width:${pct}%;background:${col};"></i></div>
            </div>
          `;
        }).join('') : `<div class="obs-empty" style="padding:10px;">No usage data yet</div>`;
      }

      // Country Analytics summary linking to existing Global Internet Traffic Map
      const cBox = document.getElementById('trInsightsCountryList');
      if (cBox) {
        const cts = Array.isArray(d.countries) ? d.countries.slice(0, 6) : [];
        cBox.innerHTML = (cts.length ? cts.map(ct => `
          <button type="button" class="obs-nav-row" data-cc="${escapeHtml(ct.country_code)}" onclick="filterTrafficByCountry(this.dataset.cc)">
            <div class="snc-left">
              <span style="font-size:18px;width:28px;text-align:center;">${countryCodeToFlag(ct.country_code)}</span>
              <div class="snc-info">
                <span class="snc-title">${escapeHtml(ct.country || ct.country_code)}${ct.share_pct > 0 ? ` · ${ct.share_pct}%` : ''}</span>
                <span class="snc-desc">${ct.flows || 0} flows · ↓ ${formatObsBytes(ct.bytes_in || 0)} ↑ ${formatObsBytes(ct.bytes_out || 0)}</span>
              </div>
            </div>
            <div class="snc-right">
              <span class="obs-row-val">${formatObsBytes(ct.bytes || 0)}</span>
              <svg class="snc-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </button>
        `).join('') : `<div class="obs-empty" style="padding:12px;">No destination countries resolved yet</div>`) + `
          <button type="button" class="obs-nav-row" onclick="switchTrafficSubTab('map')">
            <div class="snc-left">
              <div class="snc-icon-box" style="color:#8b5cf6;"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg></div>
              <div class="snc-info"><span class="snc-title">Open Traffic Map</span><span class="snc-desc">Interactive 3D globe &amp; country details</span></div>
            </div>
            <svg class="snc-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        `;
      }
    }

export async function exportTrafficData(format, scope) {
      const fmt = format === 'csv' ? 'csv' : 'json';
      const sc = (scope === 'dns' || scope === 'history') ? scope : 'connections';
      const rng = window._trafficInsightsRange || '24h';
      try {
        const res = await apiFetch(`/api/observatory/export?format=${fmt}&scope=${sc}&range=${encodeURIComponent(rng)}`);
        if (!res.ok) throw new Error('export failed');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `maxnet-${sc}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${fmt}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        if (typeof showToast === 'function') showToast(`Exported ${sc} (${fmt.toUpperCase()})`, 'success');
      } catch (err) {
        if (typeof showToast === 'function') showToast('Export failed', 'error');
      }
    }

export function toggleTrafficDomainGroup(key) {
      if (window._trafficExpandedGroups.has(key)) window._trafficExpandedGroups.delete(key);
      else window._trafficExpandedGroups.add(key);
      renderSettingsTrafficList(true);
    }

export function formatObsDuration(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      if (s < 60) return `${s}s`;
      const m = Math.floor(s / 60);
      if (m < 60) return `${m}m ${s % 60}s`;
      const h = Math.floor(m / 60);
      return `${h}h ${m % 60}m`;
    }

export function obsRootDomainClient(d) {
      const s = String(d || '').toLowerCase().replace(/\.$/, '');
      if (!s || /^\d+\.\d+\.\d+\.\d+$/.test(s) || s.includes(':')) return s;
      const p = s.split('.');
      if (p.length <= 2) return s;
      const last2 = p[p.length - 2] + '.' + p[p.length - 1];
      if (['co.in', 'co.uk', 'com.au', 'net.in', 'org.in'].includes(last2) && p.length >= 3) {
        return p[p.length - 3] + '.' + last2;
      }
      return last2;
    }

export async function fetchFlowIntel(ip, domain, targetId) {
      const box = document.getElementById(targetId);
      if (!box || !ip) return;
      try {
        const res = await apiFetch(`/api/observatory/intel?ip=${encodeURIComponent(ip)}&domain=${encodeURIComponent(domain || '')}`);
        const d = await res.json();
        if (!box.isConnected) return;
        const val = (v) => (v && String(v).trim()) ? escapeHtml(v) : '<span class="obs-muted">Unavailable</span>';
        const hostTxt = d.available ? (d.hosting ? 'Yes (Cloud / Hosting)' : 'No (ISP / Residential)') : '<span class="obs-muted">Unavailable</span>';
        box.innerHTML = `
          <div class="obs-static-row"><span class="obs-kv-k">ASN</span><span class="obs-kv-v">${val(d.asn)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">ISP</span><span class="obs-kv-v">${val(d.isp)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Organization</span><span class="obs-kv-v">${val(d.org)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Hosting / Cloud</span><span class="obs-kv-v">${hostTxt}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Reverse DNS</span><span class="obs-kv-v" style="word-break:break-all;text-align:right;">${val(d.reverse_dns)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Source</span><span class="obs-kv-v obs-muted">${escapeHtml(d.source || 'unavailable')}</span></div>
          <div style="padding:8px 14px;font-size:11px;color:var(--text-dim);border-top:1px solid var(--border-main);">${escapeHtml(d.data_note || 'HTTPS page URLs and contents are encrypted and not visible.')}</div>
        `;
      } catch (err) {
        if (box.isConnected) box.innerHTML = `<div class="obs-empty" style="padding:12px;">Intelligence lookup unavailable</div>`;
      }
    }

export function openTrafficSortFilterModal() {
      const ov = document.getElementById('trafficSortFilterModal');
      if (!ov) return;
      window._trafficDraftSort = window._trafficSortBy || 'latest';
      window._trafficDraftProto = window._trafficProtoFilter || 'ALL';
      syncTrafficModalChips();
      const grpEl = document.getElementById('trGroupDomainToggle');
      if (grpEl) grpEl.checked = !!window._trafficGroupByDomain;
      const items = window._settingsTrafficItems || [];
      const devSel = document.getElementById('trDeviceFilterSelect');
      if (devSel) {
        const devs = Array.from(new Set(items.map(r => (r.client_name || r.client_ip || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
        devSel.innerHTML = `<option value="">All Devices</option>` + devs.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
        devSel.value = window._trafficDeviceFilter || '';
      }
      const cSel = document.getElementById('trCountryFilterSelect');
      if (cSel) {
        const cMap = new Map();
        items.forEach(r => {
          if (r.country_code) cMap.set(r.country_code, r.country || r.country_code);
        });
        const list = Array.from(cMap.entries()).sort((a, b) => a[1].localeCompare(b[1]));
        cSel.innerHTML = `<option value="">All Countries</option>` + list.map(([cc, name]) => `<option value="${escapeHtml(cc)}">${countryCodeToFlag(cc)} ${escapeHtml(name)}</option>`).join('');
        cSel.value = window._trafficCountryFilter || '';
      }
      openModalOverlay(ov);
      if (!window.location.hash.includes('&filter=1')) {
        try {
          const base = '#setting=acc-live-traffic' + (window._trafficSearchOpen ? '&search=1' : '');
          history.pushState({ tab: 'settings', page: 'traffic-filter', settingId: 'acc-live-traffic' }, '', base + '&filter=1');
        } catch (e) {}
      }
    }

export function closeTrafficSortFilterModal(fromPopstate = false) {
      const ov = document.getElementById('trafficSortFilterModal');
      if (ov) closeModalOverlay(ov);
      if (!fromPopstate && window.location.hash.includes('&filter=1')) {
        try {
          const base = '#setting=acc-live-traffic' + (window._trafficSearchOpen ? '&search=1' : '');
          history.replaceState({ tab: 'settings', page: window._trafficSearchOpen ? 'traffic-search' : 'setting-detail', settingId: 'acc-live-traffic' }, '', base);
        } catch (e) {}
      }
    }

export function syncTrafficModalChips() {
      document.querySelectorAll('#trSortChipGrid .tr-filter-chip').forEach(b => {
        b.classList.toggle('is-active', b.dataset.trSort === window._trafficDraftSort);
      });
      document.querySelectorAll('#trProtoChipGrid .tr-filter-chip').forEach(b => {
        b.classList.toggle('is-active', b.dataset.trProto === window._trafficDraftProto);
      });
    }

export function setTrafficSortOption(sortKey) {
      window._trafficDraftSort = sortKey || 'latest';
      syncTrafficModalChips();
    }

export function setTrafficProtoFilter(proto) {
      window._trafficDraftProto = proto || 'ALL';
      syncTrafficModalChips();
    }

export function applyTrafficSortFilter() {
      window._trafficSortBy = window._trafficDraftSort || 'latest';
      window._trafficProtoFilter = window._trafficDraftProto || 'ALL';
      window._trafficDeviceFilter = String(document.getElementById('trDeviceFilterSelect')?.value || '');
      window._trafficCountryFilter = String(document.getElementById('trCountryFilterSelect')?.value || '');
      window._trafficGroupByDomain = !!document.getElementById('trGroupDomainToggle')?.checked;
      closeTrafficSortFilterModal();
      renderSettingsTrafficList(true);
    }

export function resetTrafficSortFilter() {
      window._trafficDraftSort = 'latest';
      window._trafficDraftProto = 'ALL';
      const devSel = document.getElementById('trDeviceFilterSelect');
      const cSel = document.getElementById('trCountryFilterSelect');
      const grpEl = document.getElementById('trGroupDomainToggle');
      if (devSel) devSel.value = '';
      if (cSel) cSel.value = '';
      if (grpEl) grpEl.checked = false;
      syncTrafficModalChips();
      window._trafficSortBy = 'latest';
      window._trafficProtoFilter = 'ALL';
      window._trafficDeviceFilter = '';
      window._trafficCountryFilter = '';
      window._trafficGroupByDomain = false;
      closeTrafficSortFilterModal();
      renderSettingsTrafficList(true);
    }

export function renderSettingsTrafficList(force = false) {
      const box = document.getElementById('settingsTrafficList');
      if (!box) return;
      const q = String(document.getElementById('settingsTrafficSearch')?.value || '').trim().toLowerCase();
      const proto = String(window._trafficProtoFilter || 'ALL').toUpperCase();
      const devF = String(window._trafficDeviceFilter || '');
      const ccF = String(window._trafficCountryFilter || '').toUpperCase();
      const sortBy = String(window._trafficSortBy || 'latest');

      const hasFilter = sortBy !== 'latest' || proto !== 'ALL' || !!devF || !!ccF || !!window._trafficGroupByDomain;
      const dot = document.getElementById('trSortFilterDot');
      const collapsedDot = document.getElementById('trSearchCollapsedDot');
      const btn = document.getElementById('trSortFilterBtn');
      if (dot) dot.style.display = hasFilter ? 'block' : 'none';
      if (collapsedDot) collapsedDot.style.display = hasFilter ? 'block' : 'none';
      if (btn) btn.classList.toggle('is-active', hasFilter);

      if (window._trafficSubTab === 'dns') {
        renderSettingsDnsList(force);
      } else if (window._trafficSubTab === 'sites') {
        fetchSettingsSitesOnce();
      }

      let rows = (window._settingsTrafficItems || []).filter(r => {
        if (proto === 'BLOCKED' && !r.blocked) return false;
        if (proto !== 'ALL' && proto !== 'BLOCKED' && String(r.proto || '').toUpperCase() !== proto) return false;
        if (devF && (r.client_name || r.client_ip || '').trim() !== devF) return false;
        if (ccF && String(r.country_code || '').toUpperCase() !== ccF) return false;
        if (!q) return true;
        return `${r.client_name} ${r.client_ip} ${r.domain} ${r.app_name} ${r.dst_ip} ${r.country || ''} ${r.country_code || ''}`.toLowerCase().includes(q);
      });

      if (sortBy === 'bytes') rows.sort((a, b) => (Number(b.bytes) || 0) - (Number(a.bytes) || 0));
      else if (sortBy === 'download') rows.sort((a, b) => (Number(b.bytes_in) || 0) - (Number(a.bytes_in) || 0));
      else if (sortBy === 'upload') rows.sort((a, b) => (Number(b.bytes_out) || 0) - (Number(a.bytes_out) || 0));
      else if (sortBy === 'device') rows.sort((a, b) => String(a.client_name || a.client_ip || '').localeCompare(String(b.client_name || b.client_ip || '')));
      else if (sortBy === 'domain') rows.sort((a, b) => String(a.domain || a.dst_ip || '').localeCompare(String(b.domain || b.dst_ip || '')));
      else rows.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));

      const sortLabels = { latest: 'Latest', bytes: 'Highest Data', download: 'Download', upload: 'Upload', device: 'Device', domain: 'Website' };
      const parts = [`${rows.length} ${rows.length === 1 ? 'connection' : 'connections'}`, `Sort: ${sortLabels[sortBy] || 'Latest'}`];
      if (window._trafficGroupByDomain) parts.push('Grouped');
      if (proto !== 'ALL') parts.push(proto);
      if (devF) parts.push(devF);
      if (ccF) parts.push(ccF);
      const meta = document.getElementById('trActiveMeta');
      if (meta) meta.textContent = parts.join(' · ');

      const sig = force ? String(Date.now()) : `${q}|${proto}|${devF}|${ccF}|${sortBy}|${window._trafficGroupByDomain}|${rows.length}|${rows[0] ? rows[0].ts + ':' + rows[0].dst_ip + ':' + rows[0].bytes : ''}`;
      if (!force && box.dataset.obsSig === sig) return;
      box.dataset.obsSig = sig;
      window._settingsTrafficShown = rows;
      if (!rows.length) {
        box.innerHTML = `<div class="obs-empty">${hasFilter || q ? 'No matching traffic found' : 'No live traffic right now'}</div>`;
        return;
      }
      if (window._trafficGroupByDomain) {
        const grpMap = new Map();
        rows.forEach((r, i) => {
          const gKey = obsRootDomainClient(r.domain || r.dst_ip) || r.dst_ip;
          if (!grpMap.has(gKey)) {
            grpMap.set(gKey, { key: gKey, app_key: r.app_key, app_name: r.app_name, domain: gKey, bytes: 0, bytes_in: 0, bytes_out: 0, devs: new Set(), items: [], lastTS: 0, time: r.time });
          }
          const g = grpMap.get(gKey);
          g.bytes += Number(r.bytes) || 0;
          g.bytes_in += Number(r.bytes_in) || 0;
          g.bytes_out += Number(r.bytes_out) || 0;
          if (r.client_ip) g.devs.add(r.client_ip);
          if ((Number(r.ts) || 0) > g.lastTS) { g.lastTS = Number(r.ts) || 0; g.time = r.time; }
          g.items.push({ r, i });
        });
        const groups = Array.from(grpMap.values());
        if (sortBy === 'bytes') groups.sort((a, b) => b.bytes - a.bytes);
        else if (sortBy === 'download') groups.sort((a, b) => b.bytes_in - a.bytes_in);
        else if (sortBy === 'upload') groups.sort((a, b) => b.bytes_out - a.bytes_out);
        else if (sortBy === 'domain') groups.sort((a, b) => a.domain.localeCompare(b.domain));
        else groups.sort((a, b) => b.lastTS - a.lastTS);
        box.innerHTML = groups.map(g => {
          const open = window._trafficExpandedGroups.has(g.key);
          const val = sortBy === 'download' ? `↓ ${formatObsBytes(g.bytes_in)}` : (sortBy === 'upload' ? `↑ ${formatObsBytes(g.bytes_out)}` : formatObsBytes(g.bytes));
          return `
            <div style="border-bottom:1px solid var(--border-main);">
              <button type="button" class="obs-live-row" style="border-bottom:none;" data-gkey="${escapeHtml(g.key)}" onclick="toggleTrafficDomainGroup(this.dataset.gkey)">
                <div class="obs-live-left">
                  ${renderObsAppIcon(g.app_key, g.domain, g.app_name || g.domain, 28)}
                  <div class="obs-live-text">
                    <span class="obs-live-dom">${escapeHtml(g.domain)}</span>
                    <span class="obs-live-meta">${g.items.length} ${g.items.length === 1 ? 'conn' : 'conns'} · ${g.devs.size} ${g.devs.size === 1 ? 'dev' : 'devs'} · ${escapeHtml(g.time || '')}</span>
                  </div>
                </div>
                <div class="obs-live-right" style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                  <div style="text-align:right;">
                    <div class="obs-live-bytes">${val}</div>
                    <div class="obs-live-proto">↓ ${formatObsBytes(g.bytes_in)}</div>
                  </div>
                  <svg class="snc-arrow" viewBox="0 0 24 24" style="flex-shrink:0;transform:rotate(${open ? 90 : 0}deg);transition:transform 0.15s;"><polyline points="9 18 15 12 9 6"/></svg>
                </div>
              </button>
              ${open ? `<div class="tr-group-children">${g.items.map(({ r, i }) => `
                <button type="button" class="obs-live-row tr-group-child-row" onclick="openSettingsFlowDetail(${i})">
                  <div class="obs-live-text" style="min-width:0;flex:1;">
                    <span class="obs-live-dom" style="font-size:12.5px;">${escapeHtml(r.client_name || r.client_ip)} → ${escapeHtml(r.dst_ip)}</span>
                    <span class="obs-live-meta">${escapeHtml(r.state || 'active')} · ${formatObsDuration(r.duration_sec || 0)} · ${escapeHtml(r.proto)}:${Number(r.port || 0)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                    <span class="obs-live-bytes" style="font-size:12px;">${formatObsBytes(r.bytes || 0)}</span>
                    <svg class="snc-arrow" viewBox="0 0 24 24" style="flex-shrink:0;"><polyline points="9 18 15 12 9 6"/></svg>
                  </div>
                </button>`).join('')}</div>` : ''}
            </div>
          `;
        }).join('');
        return;
      }
      box.innerHTML = rows.map((r, i) => {
        const flag = r.country_code ? `${countryCodeToFlag(r.country_code)} ${escapeHtml(r.country || r.country_code)} · ` : '';
        const val = sortBy === 'download'
          ? `↓ ${formatObsBytes(r.bytes_in || 0)}`
          : (sortBy === 'upload' ? `↑ ${formatObsBytes(r.bytes_out || 0)}` : formatObsBytes(r.bytes || 0));
        const fp = fmtFriendlyProto(r.proto, r.port);
        return `
          <button type="button" class="obs-live-row" onclick="openSettingsFlowDetail(${i})">
            <div class="obs-live-left">
              ${renderObsAppIcon(r.app_key, r.domain, r.app_name || r.domain, 28)}
              <div class="obs-live-text">
                <span class="obs-live-dom">${escapeHtml(r.domain || r.dst_ip)}</span>
                <span class="obs-live-meta">${escapeHtml(r.client_name || r.client_ip)} · ${flag}${escapeHtml(r.time || '')}</span>
              </div>
            </div>
            <div class="obs-live-right" style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
              <div style="text-align:right; display:flex; flex-direction:column; align-items:flex-end; gap:3px;">
                <div class="obs-live-bytes">${val}</div>
                <span class="tr-proto-pill ${r.blocked ? 'is-blocked' : fp.cls}">${r.blocked ? 'BLOCKED' : escapeHtml(fp.label)}</span>
              </div>
              <svg class="snc-arrow" viewBox="0 0 24 24" style="flex-shrink:0;"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </button>
        `;
      }).join('');
    }

export function buildFlowDetailHtml(r, prefix) {
      const flag = r.country_code ? `${countryCodeToFlag(r.country_code)} ${escapeHtml(r.country || r.country_code)}${r.city ? ' · ' + escapeHtml(r.city) : ''}` : 'Unknown';
      const domForBlock = (r.domain && !/^\d+\.\d+\.\d+\.\d+$/.test(r.domain)) ? r.domain : '';
      const st = String(r.state || 'active').toLowerCase();
      const stLbl = st === 'closed' ? 'Closed' : (st === 'idle' ? 'Idle' : 'Active');
      const startTxt = r.start_ts ? formatObsClock(r.start_ts) : (r.time || '--');
      const lastTxt = r.last_ts ? formatObsClock(r.last_ts) : (r.time || '--');
      const intelBoxId = `${prefix}IntelBox`;
      return `
        <div class="mn-surface-group obs-pad-md">
          <div style="display:flex;align-items:center;gap:12px;">
            ${renderObsAppIcon(r.app_key, r.domain, r.app_name || r.domain, 40)}
            <div style="min-width:0;flex:1;">
              <div class="snc-title" style="font-size:16px;word-break:break-all;">${escapeHtml(r.domain || r.dst_ip)}</div>
              <div class="obs-muted">${escapeHtml(r.app_name || 'Website / Service')} · ${escapeHtml(r.time || '')}</div>
            </div>
            <span class="tr-state-pill is-${escapeHtml(st)}">${stLbl}</span>
          </div>
          <div class="obs-speed-row" style="margin-top:12px;">
            <div class="obs-spd-item"><span class="obs-spd-lbl">Download</span><b style="color:#10b981;">↓ ${formatObsBytes(r.bytes_in || 0)}</b></div>
            <div class="obs-spd-item"><span class="obs-spd-lbl">Upload</span><b style="color:#0ea5e9;">↑ ${formatObsBytes(r.bytes_out || 0)}</b></div>
            <div class="obs-spd-item"><span class="obs-spd-lbl">Total</span><b>${formatObsBytes(r.bytes || 0)}</b></div>
          </div>
        </div>
        <div class="setting-section-header">Connection Timeline</div>
        <div class="mn-surface-group">
          <div class="obs-static-row"><span class="obs-kv-k">Lifecycle</span><span class="obs-kv-v"><span class="tr-state-pill is-${escapeHtml(st)}">${stLbl}</span></span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Started</span><span class="obs-kv-v">${escapeHtml(startTxt)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Last Activity</span><span class="obs-kv-v">${escapeHtml(lastTxt)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Duration</span><span class="obs-kv-v">${formatObsDuration(r.duration_sec || 0)}</span></div>
        </div>
        <div class="setting-section-header">Connection Info</div>
        <div class="mn-surface-group">
          <div class="obs-static-row"><span class="obs-kv-k">Device</span><span class="obs-kv-v">${escapeHtml(r.client_name || r.client_ip)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Device IP</span><span class="obs-kv-v">${escapeHtml(r.client_ip || '--')}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Destination IP</span><span class="obs-kv-v">${escapeHtml(r.dst_ip || '--')}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Country</span><span class="obs-kv-v">${flag}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Protocol / Port</span><span class="obs-kv-v">${escapeHtml(fmtFriendlyProto(r.proto, r.port).full)}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Headers / URL</span><span class="obs-kv-v" style="font-size:11.5px;color:var(--text-muted);text-align:right;">${fmtFriendlyProto(r.proto, r.port).encrypted ? 'Encrypted (TLS/QUIC — hidden)' : 'Plain HTTP (not stored)'}</span></div>
        </div>
        <div class="setting-section-header">Domain Intelligence</div>
        <div class="mn-surface-group" id="${intelBoxId}">
          <div class="obs-empty" style="padding:12px;">Looking up ASN, ISP &amp; reverse DNS...</div>
        </div>
        ${domForBlock ? `
          <div class="setting-section-header">Block Website for This Device</div>
          <div class="mn-surface-group">
            ${renderDeviceBlockFormHtml(prefix, r.client_ip || '', '', r.client_name || r.client_ip || '', domForBlock)}
            <div id="${prefix}BlockRulesBox"></div>
          </div>
        ` : ''}
      `;
    }

export function openSettingsFlowDetail(idx) {
      const r = (window._settingsTrafficShown || [])[idx];
      if (!r) return;
      window._settingsFlowDetailOpen = true;
      collapseTrafficTopSearch(true);
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions(window._currentSettingPage);
      const listView = document.getElementById('trafficListView');
      const detView = document.getElementById('trafficFlowDetailView');
      if (listView) listView.style.display = 'none';
      if (detView) {
        detView.style.display = 'flex';
        detView.innerHTML = buildFlowDetailHtml(r, 'setFlow');
      }
      fetchFlowIntel(r.dst_ip || '', r.domain || '', 'setFlowIntelBox');
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = r.app_name || r.domain || 'Connection Detail';
      if (!window.location.hash.includes('&flow=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'traffic-flow', settingId: 'acc-live-traffic' }, '', '#setting=acc-live-traffic&flow=1');
        } catch (e) {}
      }
      window.scrollTo(0, 0);
    }

export function closeSettingsFlowDetail(fromPopstate = false) {
      window._settingsFlowDetailOpen = false;
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions(window._currentSettingPage);
      const listView = document.getElementById('trafficListView');
      const detView = document.getElementById('trafficFlowDetailView');
      if (detView) detView.style.display = 'none';
      if (listView) listView.style.display = 'flex';
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle && window._currentSettingPage === 'acc-live-traffic') navTitle.textContent = 'Internet Traffic';
      if (!fromPopstate && window.location.hash.includes('&flow=1')) {
        try {
          if (history.state && history.state.page === 'traffic-flow') history.back();
          else history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-live-traffic' }, '', '#setting=acc-live-traffic');
        } catch (e) {}
      }
    }

export function setObsView(tab) {
      const valid = ['home', 'globe', 'live', 'devices', 'radios', 'perf', 'deviceDetail', 'flowDetail'];
      const t = valid.includes(tab) ? tab : 'home';
      if (window._obsView && window._obsView !== t && t !== 'deviceDetail' && t !== 'flowDetail') {
        window._obsPrevView = window._obsView;
      }
      window._obsView = t;
      const map = {
        home: 'loViewHome',
        globe: 'loViewGlobe',
        live: 'loViewLive',
        devices: 'loViewDevices',
        radios: 'loViewRadios',
        perf: 'loViewPerf',
        deviceDetail: 'loViewDeviceDetail',
        flowDetail: 'loViewFlowDetail'
      };
      Object.keys(map).forEach(k => {
        const el = document.getElementById(map[k]);
        if (el) el.style.display = k === t ? 'flex' : 'none';
      });
      if (t === 'globe') {
        initObsGlobe('mxMainGlobeCanvas');
      } else {
        stopObsGlobe();
      }
      window.scrollTo(0, 0);
      if (window._obsSnap && t !== 'deviceDetail' && t !== 'flowDetail') {
        renderObsActiveView(window._obsSnap, true);
      }
    }

export function goBackFromObsDeviceDetail() {
      const back = window._obsDeviceBackView || 'devices';
      setObsView(back === 'deviceDetail' ? 'home' : back);
    }

export function goBackFromObsFlowDetail() {
      const back = window._obsFlowBackView || 'live';
      setObsView(back === 'flowDetail' ? 'home' : back);
    }

export function focusGlobeCountry(cc) {
      window._obsFocusCC = cc || '';
      if (window._obsView !== 'globe') setObsView('globe');
      setTimeout(() => focusObsGlobeCountry(cc), 40);
      document.querySelectorAll('.obs-country-row').forEach(el => {
        el.classList.toggle('is-active', el.dataset.cc === cc);
      });
    }

export function setObsRange(rng) {
      const r = ['live', '1h', '24h'].includes(rng) ? rng : 'live';
      window._obsRange = r;
      document.querySelectorAll('#loRangeSeg button, #loPerfRangeSeg button').forEach(b => b.classList.toggle('is-active', b.dataset.loRange === r));
      fetchObservatoryOnce();
    }

export function setObsMetric(m) {
      window._obsMetric = m === 'conns' ? 'conns' : 'internet';
      if (window._obsSnap) renderLoTrafficCharts(window._obsSnap);
    }

export function setObsDevFilter(f) {
      window._obsDevFilter = f || 'all';
      document.querySelectorAll('#loDevicesFilters button').forEach(b => b.classList.toggle('is-active', b.dataset.loDf === window._obsDevFilter));
      renderObsDevicesView(true);
    }

export function renderLoTrafficCharts(d) {
      const svg = document.getElementById('loTrafficChart');
      if (!svg) return;
      const hist = Array.isArray(d.history) ? d.history : [];
      const W = 760, H = 180, padT = 16, padB = 16, padR = 44, plotW = W - padR;

      const totalToday = (Number(d.rx_today_bytes) || 0) + (Number(d.tx_today_bytes) || 0);
      const totEl = document.getElementById('loTrafficTotal');
      if (totEl) totEl.textContent = formatObsBytes(totalToday);
      const subEl = document.getElementById('loTrafficSub');
      if (subEl) {
        const rngTxt = d.range === '24h' ? 'Last 24h' : (d.range === '1h' ? 'Last 1h' : 'Live');
        const pkTxt = Number(d.peak_mbps) > 0 ? ` · Peak ${Number(d.peak_mbps).toFixed(1)} Mbps` : '';
        subEl.textContent = `${rngTxt} · ↓ ${formatObsBytes(d.rx_today_bytes || 0)} ↑ ${formatObsBytes(d.tx_today_bytes || 0)}${pkTxt}`;
      }

      const rawMax = Math.max(1, ...hist.map(p => Math.max(Number(p.rx_mbps) || 0, Number(p.tx_mbps) || 0)));
      const maxV = rawMax <= 2 ? 2 : (rawMax <= 5 ? 5 : (rawMax <= 10 ? 10 : Math.ceil(rawMax / 10) * 10));
      const sig = `${d.range}|${hist.length}|${hist.length ? hist[hist.length - 1].ts : 0}|${maxV}`;
      if (svg.dataset.obsSig === sig) return;
      svg.dataset.obsSig = sig;

      const grid = [0, 0.5, 1].map(f => {
        const y = padT + (H - padT - padB) * (1 - f);
        const lbl = maxV * f >= 10 ? Math.round(maxV * f) : (maxV * f).toFixed(1);
        return `<line x1="0" y1="${y.toFixed(1)}" x2="${plotW}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.18)"/><text x="${plotW + 6}" y="${(y + 3).toFixed(1)}" fill="var(--text-dim)" font-size="10" font-family="var(--font-mono)">${lbl}</text>`;
      }).join('');
      if (hist.length < 2) {
        svg.innerHTML = grid + `<text x="${plotW/2}" y="${H/2}" text-anchor="middle" fill="var(--text-dim)" font-size="12">Collecting live speed data...</text>`;
      } else {
        const step = plotW / (hist.length - 1);
        const yOf = (v) => padT + (H - padT - padB) * (1 - Math.min(1, v / maxV));
        const rxPts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.rx_mbps) || 0).toFixed(1)}`).join(' ');
        const txPts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.tx_mbps) || 0).toFixed(1)}`).join(' ');
        const rxArea = `M 0,${H - padB} L ${hist.map((p, i) => `${(i * step).toFixed(1)},${yOf(Number(p.rx_mbps) || 0).toFixed(1)}`).join(' L ')} L ${plotW},${H - padB} Z`;
        svg.innerHTML = `${grid}<path d="${rxArea}" fill="#10b981" fill-opacity="0.12"/><polyline points="${rxPts}" fill="none" stroke="#10b981" stroke-width="2" stroke-linejoin="round"/><polyline points="${txPts}" fill="none" stroke="#0ea5e9" stroke-width="1.7" stroke-linejoin="round"/>`;
      }

      const axisEl = document.getElementById('loAxisTimes');
      if (axisEl && hist.length >= 2) {
        const marks = [0, Math.floor(hist.length * 0.5), hist.length - 1];
        setHtmlIfChanged(axisEl, sig, marks.map((idx, k) => `<span>${k === marks.length - 1 ? 'Now' : escapeHtml(formatObsClock(hist[idx].ts))}</span>`).join(''));
      }
    }

export function renderLoSignalScatter(stations, showEmpty = true) {
      const list = Array.isArray(stations) ? stations.filter(s => s && s.signal_dbm < 0) : [];
      if (!list.length) return showEmpty ? `<div class="obs-empty">No Wi-Fi devices connected</div>` : '';
      const dots = list.map((s, idx) => {
        const clamped = Math.max(-85, Math.min(-35, Number(s.signal_dbm) || -60));
        const pct = ((clamped + 85) / 50) * 100;
        const rowTop = 17 + (idx % 2) * 20;
        return `<span class="lo-sig-dot" style="left:${pct.toFixed(1)}%; top:${rowTop}px;" title="${escapeHtml(s.name || s.mac)} (${s.signal_dbm} dBm)" onclick="openSettingPage('acc-lan-clients')">${renderObsDeviceIcon(s.device_type, 15)}</span>`;
      }).join('');
      return `<div class="lo-sig-wrap">${dots}</div><div class="lo-sig-scale"><span>−85</span><span>−70</span><span>−60</span><span>−50</span><span>−35 dBm</span></div>`;
    }

export function renderLoRetryBuckets(stations) {
      const list = Array.isArray(stations) ? stations : [];
      const labels = ['0%', '5%', '10%', '15%', '20%', '25%', '35%+'];
      const counts = [0, 0, 0, 0, 0, 0, 0];
      list.forEach(s => {
        const r = Number(s.retry_pct) || 0;
        const bi = r >= 35 ? 6 : (r >= 25 ? 5 : (r >= 20 ? 4 : (r >= 15 ? 3 : (r >= 10 ? 2 : (r >= 5 ? 1 : 0)))));
        counts[bi]++;
      });
      return `<div class="lo-retry-buckets">${labels.map((lbl, i) => {
        const n = counts[i];
        const cls = n > 0 ? (i >= 2 ? ' is-high' : ' has-dots') : '';
        const dots = n > 0 ? Array.from({ length: Math.min(n, 6) }).map(() => '<span class="lo-rb-dot"></span>').join('') : '';
        return `<div class="lo-rb"><span>${lbl}</span><div class="lo-rb-box${cls}">${dots}</div></div>`;
      }).join('')}</div>`;
    }

export function renderLoHome(d) {
      const h = d.health || {};
      const setTxt = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== v) e.textContent = v; };
      // NOTE: Deliberately do NOT display router hardware model name here.
      setTxt('loRouterUptime', `up ${formatObsUptime(h.uptime_sec)}`);
      setTxt('loNowRx', formatObsRate(d.rx_mbps));
      setTxt('loNowTx', formatObsRate(d.tx_mbps));

      const pings = Array.isArray(d.pings) ? d.pings : [];
      const primary = pings.find(p => p.key === 'cf' && p.online) || pings.find(p => p.online);
      setTxt('loHeroPingNum', primary ? Math.round(primary.rtt_ms).toString() : '--');
      setTxt('loRouterSub', primary ? 'Smooth connection · Low delay' : 'Checking uplink...');
      const netLine = document.getElementById('loNetStatusLine');
      if (netLine) {
        const stSig = primary ? 'ok' : 'down';
        setHtmlIfChanged(netLine, stSig, primary
          ? `<span class="obs-dot"></span><span>Internet is Online</span>`
          : `<span class="obs-dot" style="background:#ef4444;"></span><span>Checking / Offline</span>`);
      }
      const pillsEl = document.getElementById('loPingPills');
      if (pillsEl) {
        const pSig = pings.map(p => `${p.key}:${p.online ? Math.round(p.rtt_ms) : 'x'}`).join('|');
        setHtmlIfChanged(pillsEl, pSig, pings.map(p => {
          const lbl = p.key === 'cf' ? 'CF' : (p.key === 'gg' ? 'Google' : 'GW');
          return `<span class="obs-ping-chip${p.online ? '' : ' is-down'}"><span>${lbl}</span><b>${p.online ? Math.round(p.rtt_ms) + ' ms' : '—'}</b></span>`;
        }).join(''));
      }

      renderLoTrafficCharts(d);

      const notice = document.getElementById('loDnsNotice');
      if (notice) {
        const bypass = !!(d.dns && d.dns.v2ray_dns_bypass);
        notice.style.display = bypass ? 'block' : 'none';
        if (bypass) {
          setHtmlIfChanged(notice, 'bypass', `<strong>V2Ray DNS Shield is on:</strong> Traffic speed, devices, Wi-Fi &amp; world map stay live.`);
        }
      }

      const devs = Array.isArray(d.top_devices) ? d.top_devices : [];
      const topDev = devs.find(c => c.online);
      setTxt('obsRowDevVal', `${d.online_count || 0} online`);
      setTxt('obsRowDevDesc', topDev ? `Most active: ${topDev.name}` : 'See connected devices & websites');

      const liveArr = Array.isArray(d.live_conns) ? d.live_conns : [];
      setTxt('obsRowLiveVal', `${h.conns || liveArr.length} active`);
      setTxt('obsRowLiveDesc', liveArr[0] && liveArr[0].domain ? `Latest: ${liveArr[0].domain}` : 'Apps and websites active right now');

      const countries = Array.isArray(d.countries) ? d.countries : [];
      const rg = d.router_geo || {};
      setTxt('obsRowGlobeVal', `${countries.length}`);
      setTxt('obsRowGlobeDesc', rg.country ? `${countryCodeToFlag(rg.country_code)} ${rg.city ? rg.city + ', ' : ''}${rg.country} · ${countries.length} countries` : 'Countries receiving your traffic');
      updateObsGlobeData(rg, countries);

      const dns = d.dns || {};
      const ab = d.adblock || {};
      const dnsPill = document.getElementById('loDnsPill');
      if (dnsPill) {
        dnsPill.textContent = ab.enabled ? `On · ${dns.blocked_today || 0}` : 'Off';
        dnsPill.className = `obs-pill${ab.enabled ? '' : ' is-off'}`;
      }
      setTxt('obsRowDnsDesc', ab.enabled
        ? `${ab.rule_count || 0} rules active · ${ab.device_block_count || 0} device blocks`
        : 'Tap to enable Ad Blocker & site schedules');

      const apps = Array.isArray(d.top_apps) ? d.top_apps : [];
      const ta = document.getElementById('loTopAppsGrid');
      if (ta) {
        const aSig = apps.slice(0, 12).map(a => `${a.app_key}:${a.device_count}`).join('|');
        setHtmlIfChanged(ta, aSig, apps.length ? apps.slice(0, 12).map(a => `
          <button type="button" class="obs-app-pill" data-app="${escapeHtml(a.app_name)}" onclick="setObsView('live'); const s=document.getElementById('loLiveSearch'); if(s){s.value=this.dataset.app||''; renderObsLiveTable(true);}">
            ${renderObsAppIcon(a.app_key, a.domain, a.app_name, 26)}
            <div><b>${escapeHtml(a.app_name)}</b><span>${a.device_count || 0} dev</span></div>
          </button>
        `).join('') : `<div class="obs-empty">${dns.v2ray_dns_bypass ? 'DNS routed through V2Ray' : 'Visited websites will show here'}</div>`);
      }

      const radios = Array.isArray(d.radios) ? d.radios : [];
      const hr = document.getElementById('loHomeRadios');
      if (hr) {
        const rSig = radios.map(r => `${r.iface}:${r.channel}:${r.width_mhz}:${r.clients}`).join('|') + `|w:${d.wired_count || 0}`;
        setHtmlIfChanged(hr, rSig, radios.map(r => `
          <button type="button" class="obs-nav-row" onclick="setObsView('radios')">
            <div class="snc-left">
              <div class="snc-icon-box" style="color:${r.band === '2.4 GHz' ? '#f59e0b' : '#0ea5e9'};">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49"/></svg>
              </div>
              <div class="snc-info">
                <span class="snc-title">${escapeHtml(r.band)}</span>
                <span class="snc-desc">${escapeHtml(r.ssid || r.iface)} · Ch ${r.channel || '--'} · ${r.width_mhz || '--'} MHz</span>
              </div>
            </div>
            <div class="snc-right">
              <span class="obs-row-val">${r.clients || 0}</span>
              <svg class="snc-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </button>
        `).join('') + `
          <div class="obs-static-row">
            <div class="snc-left">
              <div class="snc-icon-box" style="color:#10b981;">
                <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9z"/></svg>
              </div>
              <div class="snc-info">
                <span class="snc-title">Cable (LAN)</span>
                <span class="snc-desc">Wired devices</span>
              </div>
            </div>
            <div class="snc-right"><span class="obs-row-val">${d.wired_count || 0}</span></div>
          </div>
        `);
      }

      const tempTxt = h.temp_c > 0 ? ` · ${h.temp_c}°C` : '';
      setTxt('obsRowSysDesc', `CPU ${Math.round(Number(h.cpu_pct) || 0)}% · RAM ${h.mem_pct || 0}%${tempTxt}`);
      setTxt('obsRowWanDesc', `${h.wan_ip || '--'} · Gateway ${h.gateway_ip || '--'}`);
      setTxt('loRouterFoot', `MAXNET OS · ${h.maxnet_version || window._lastDataCache?.system?.version || S._lastFirmwareUpdateData?.current || 'v3.7.75'}`);

      const aps = Array.isArray(d.access_points) ? d.access_points : [];
      const apsSec = document.getElementById('loApsSection');
      const apsGrid = document.getElementById('loApsGrid');
      if (apsSec && apsGrid) {
        apsSec.style.display = aps.length ? 'block' : 'none';
        if (aps.length) {
          const apSig = aps.map(a => `${a.ip}:${a.online}:${a.clients}`).join('|');
          setHtmlIfChanged(apsGrid, apSig, aps.map(a => `
            <div class="obs-static-row">
              <div class="snc-left">
                <div class="snc-icon-box" style="color:${a.online ? '#10b981' : '#ef4444'};">
                  <svg viewBox="0 0 24 24"><rect x="2" y="13" width="20" height="7" rx="2"/><path d="M7 13V6M17 13V6"/></svg>
                </div>
                <div class="snc-info">
                  <span class="snc-title">${escapeHtml(a.name || a.ip)}</span>
                  <span class="snc-desc">${escapeHtml(a.ip)} · ${escapeHtml(a.mode || 'AP')}</span>
                </div>
              </div>
              <div class="snc-right"><span class="obs-row-val">${a.online ? (a.clients || 0) + ' dev' : 'Offline'}</span></div>
            </div>
          `).join(''));
        }
      }
    }

export function renderObsLiveTable(force = false) {
      const box = document.getElementById('loLiveList');
      if (!box) return;
      const d = window._obsSnap || {};
      const q = String(document.getElementById('loLiveSearch')?.value || '').trim().toLowerCase();
      const proto = String(document.getElementById('loLiveProto')?.value || 'ALL').toUpperCase();
      const rows = (Array.isArray(d.live_conns) ? d.live_conns : []).filter(r => {
        if (proto !== 'ALL' && r.proto !== proto) return false;
        if (!q) return true;
        return `${r.client_name} ${r.client_ip} ${r.domain} ${r.app_name} ${r.dst_ip} ${r.country || ''} ${r.country_code || ''}`.toLowerCase().includes(q);
      }).slice(0, 60);
      const cntEl = document.getElementById('loLiveCountLabel');
      if (cntEl) cntEl.textContent = `${rows.length}`;
      const sig = force ? String(Date.now()) : `${q}|${proto}|${rows.length}|${rows[0] ? rows[0].ts + ':' + rows[0].dst_ip : ''}|${rows[rows.length - 1] ? rows[rows.length - 1].bytes : ''}`;
      if (!force && box.dataset.obsSig === sig) return;
      box.dataset.obsSig = sig;
      window._obsLiveShown = rows;
      if (!rows.length) {
        box.innerHTML = `<div class="obs-empty">No matching live traffic yet</div>`;
        return;
      }
      box.innerHTML = rows.map((r, i) => {
        const flag = r.country_code ? `${countryCodeToFlag(r.country_code)} ${escapeHtml(r.country || r.country_code)} · ` : '';
        return `
          <button type="button" class="obs-live-row" onclick="openObsFlowDetail(${i})">
            <div class="obs-live-left">
              ${renderObsAppIcon(r.app_key, r.domain, r.app_name || r.domain, 30)}
              <div class="obs-live-text">
                <span class="obs-live-dom">${escapeHtml(r.domain || r.dst_ip)}</span>
                <span class="obs-live-meta">${escapeHtml(r.client_name || r.client_ip)} · ${flag}${escapeHtml(r.time || '')}</span>
              </div>
            </div>
            <div class="obs-live-right">
              <div class="obs-live-bytes">${formatObsBytes(r.bytes || 0)}</div>
              <div class="obs-live-proto">${escapeHtml(r.proto)}:${Number(r.port || 0)}</div>
            </div>
          </button>
        `;
      }).join('');
    }

export function openObsFlowDetail(idx) {
      const r = (window._obsLiveShown || [])[idx];
      if (!r) return;
      window._obsFlowBackView = window._obsView && window._obsView !== 'flowDetail' ? window._obsView : 'live';
      const title = document.getElementById('obsFlowDetailTitle');
      if (title) title.textContent = r.app_name || r.domain || 'Connection Detail';
      const body = document.getElementById('obsFlowDetailBody');
      if (body) {
        body.innerHTML = buildFlowDetailHtml(r, 'obsFlow') + `
          <div style="margin-top:12px;">
            <button type="button" class="obs-nav-row mn-surface-group" style="border:1px solid var(--border-main);border-radius:14px;" data-ip="${escapeHtml(r.client_ip)}" onclick="openObsDeviceModal(this.dataset.ip)">
              <div class="snc-left">
                <div class="snc-icon-box" style="color:#10b981;">${renderObsDeviceIcon(r.device_type, 20)}</div>
                <div class="snc-info">
                  <span class="snc-title">View ${escapeHtml(r.client_name || r.client_ip)}</span>
                  <span class="snc-desc">All websites visited &amp; device schedule</span>
                </div>
              </div>
              <svg class="snc-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        `;
      }
      setObsView('flowDetail');
    }

export function renderObsGlobeView(force = false) {
      const d = window._obsSnap || {};
      const countries = Array.isArray(d.countries) ? d.countries : [];
      const rg = d.router_geo || {};
      const badge = document.getElementById('mxGlobeCountBadge');
      if (badge) badge.textContent = `${countries.length} ${countries.length === 1 ? 'country' : 'countries'}`;
      const sub = document.getElementById('mxGlobeOriginSub');
      if (sub) {
        const orig = [rg.city, rg.country].filter(Boolean).join(', ') || 'Router';
        sub.textContent = `From ${countryCodeToFlag(rg.country_code)} ${orig} · Drag to spin`;
      }
      updateObsGlobeData(rg, countries);
      initObsGlobe('mxMainGlobeCanvas');
      const box = document.getElementById('mxGlobeCountryList');
      if (!box) return;
      if (!countries.length) {
        setHtmlIfChanged(box, 'empty', `<div class="obs-empty">Finding destination countries...</div>`);
        return;
      }
      const sig = force ? String(Date.now()) : countries.map(c => `${c.country_code}:${c.flows}:${c.bytes}`).join('|') + `|hi:${window._obsFocusCC || ''}`;
      if (!force && box.dataset.obsSig === sig) return;
      box.dataset.obsSig = sig;
      const maxBytes = Math.max(1, ...countries.map(c => Number(c.bytes) || 0));
      box.innerHTML = countries.map(ct => {
        const pct = Math.max(4, Math.round(((Number(ct.bytes) || 0) / maxBytes) * 100));
        const hi = window._obsFocusCC === ct.country_code ? ' is-active' : '';
        const doms = Array.isArray(ct.top_domains) && ct.top_domains.length ? ct.top_domains.slice(0, 2).join(', ') : (ct.city || 'Direct IP');
        return `
          <button type="button" class="obs-country-row${hi}" data-cc="${escapeHtml(ct.country_code)}" onclick="focusGlobeCountry(this.dataset.cc)">
            <div class="obs-row-between">
              <span style="display:inline-flex;align-items:center;gap:8px;"><span style="font-size:18px;line-height:1;">${countryCodeToFlag(ct.country_code)}</span><b class="snc-title" style="font-size:13.5px;">${escapeHtml(ct.country || ct.country_code)}</b></span>
              <span class="obs-row-val">${formatObsBytes(ct.bytes || 0)}</span>
            </div>
            <div class="obs-country-bar"><i style="width:${pct}%;"></i></div>
            <div class="obs-row-between">
              <span class="obs-muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(doms)}</span>
              <span class="obs-muted" style="font-family:var(--font-mono);flex-shrink:0;">${ct.flows || 0} ${ct.flows === 1 ? 'flow' : 'flows'}</span>
            </div>
          </button>
        `;
      }).join('');
    }

export function renderObsDevicesView(force = false) {
      const box = document.getElementById('loDevicesList');
      if (!box) return;
      const d = window._obsSnap || {};
      const q = String(document.getElementById('loDevicesSearch')?.value || '').trim().toLowerCase();
      const f = window._obsDevFilter || 'all';
      const all = Array.isArray(d.top_devices) ? d.top_devices : [];
      const list = all.filter(c => {
        if (f === 'online' && !c.online) return false;
        if (f === 'offline' && c.online) return false;
        if (f === '5G' && c.connection !== '5 GHz') return false;
        if (f === '2.4G' && c.connection !== '2.4 GHz') return false;
        if (f === 'Wired' && c.connection !== 'Wired') return false;
        if (!q) return true;
        return `${c.name} ${c.ip} ${c.mac} ${c.active_domain || ''}`.toLowerCase().includes(q);
      });
      const cntEl = document.getElementById('loDevCountLabel');
      if (cntEl) cntEl.textContent = `${list.length}`;
      const sig = force ? String(Date.now()) : `${f}|${q}|` + list.map(c => `${c.ip}:${c.online}:${c.rx_mbps}:${c.domain_count}`).join('|');
      if (!force && box.dataset.obsSig === sig) return;
      box.dataset.obsSig = sig;
      if (!list.length) {
        box.innerHTML = `<div class="obs-empty">No matching devices</div>`;
        return;
      }
      box.innerHTML = list.map(c => {
        const badge = c.active_app_key ? `<span class="obs-tile-badge">${renderObsAppIcon(c.active_app_key, c.active_domain, c.active_app, 16)}</span>` : '';
        const meta = `${c.ip} · ${c.connection || 'Wired'}${c.domain_count ? ` · ${c.domain_count} sites` : ''}`;
        return `
          <button type="button" class="obs-nav-row" data-ip="${escapeHtml(c.ip)}" onclick="openObsDeviceModal(this.dataset.ip)">
            <div class="snc-left">
              <div class="obs-dev-icon-wrap">${renderObsDeviceIcon(c.device_type, 22)}${badge}</div>
              <div class="snc-info">
                <span class="snc-title" style="display:flex;align-items:center;gap:6px;"><span class="obs-dot" style="width:7px;height:7px;background:${c.online ? '#10b981' : '#71717a'};"></span>${escapeHtml(c.name)}</span>
                <span class="snc-desc">${escapeHtml(meta)}</span>
              </div>
            </div>
            <div class="snc-right">
              <span class="obs-row-val">${c.rx_mbps >= 0.01 ? formatObsRate(c.rx_mbps) + ' Mbps' : formatObsBytes(c.bytes_total || 0)}</span>
              <svg class="snc-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </button>
        `;
      }).join('');
    }

export function renderObsRadiosView() {
      const d = window._obsSnap || {};
      const wh = d.wifi_health || {};
      const whb = document.getElementById('loWifiHealthBody');
      if (whb) {
        const wSig = `${wh.score_pct}:${wh.good_signal}:${wh.weak_signal}:${wh.retries_high}:${wh.total_wireless}`;
        setHtmlIfChanged(whb, wSig, `
          <div class="obs-row-between" style="margin-bottom:10px;">
            <div>
              <b style="font-size:26px;font-variant-numeric:tabular-nums;">${wh.score_pct ?? 100}%</b>
              <span class="obs-muted" style="margin-left:6px;">${wh.weak_signal > 0 ? `${wh.weak_signal} weak signal` : 'Good signal'}</span>
            </div>
            <span class="obs-pill${wh.weak_signal > 0 ? ' is-warn' : ''}">${wh.total_wireless || 0} Wi-Fi</span>
          </div>
          <div class="obs-kv-list">
            <div class="obs-kv"><span class="obs-kv-k">Strong signal</span><span class="obs-kv-v">${wh.good_signal || 0} / ${wh.total_wireless || 0}</span></div>
            <div class="obs-kv"><span class="obs-kv-k">High retries</span><span class="obs-kv-v">${wh.retries_high || 0}</span></div>
          </div>
        `);
      }
      const box = document.getElementById('loRadiosFullGrid');
      if (!box) return;
      const radios = Array.isArray(d.radios) ? d.radios : [];
      const rSig = radios.map(r => `${r.iface}:${r.channel}:${r.width_mhz}:${r.clients}:${r.avg_signal_dbm}`).join('|');
      if (!radios.length) {
        setHtmlIfChanged(box, 'empty', `<div class="mn-surface-group"><div class="obs-empty">No Wi-Fi radios active</div></div>`);
        return;
      }
      setHtmlIfChanged(box, rSig, radios.map(r => {
        const is5 = r.band !== '2.4 GHz';
        const widths = is5 ? [20, 40, 80, 160] : [20, 40];
        const chs = is5 ? [36, 40, 44, 48, 52, 56, 60, 64, 100, 149, 153, 157, 161] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
        const inUse = (ch) => is5 ? (Math.abs(ch - r.channel) <= Math.round(r.width_mhz / 10)) : (Math.abs(ch - r.channel) <= (r.width_mhz === 40 ? 2 : 1));
        return `
          <div class="mn-surface-group obs-radio-card">
            <div class="obs-row-between">
              <div><b class="snc-title">${escapeHtml(r.band)}</b> <span class="obs-muted">${escapeHtml(r.ssid || r.iface)}</span></div>
              <div class="obs-width-pills">${widths.map(w => `<span class="${Number(r.width_mhz) === w ? 'is-on' : ''}">${w}</span>`).join('')}<span>MHz</span></div>
            </div>
            <div class="obs-radio-metrics">
              <div><span class="obs-muted">Channel</span><b>${r.channel || '--'}</b></div>
              <div><span class="obs-muted">Power</span><b>${r.tx_power_dbm || '--'} dBm</b></div>
              <div><span class="obs-muted">Devices</span><b>${r.clients || 0}</b></div>
              <div><span class="obs-muted">Signal</span><b>${r.avg_signal_dbm || '--'} dBm</b></div>
              <div><span class="obs-muted">Noise</span><b>${r.noise_dbm || '--'} dBm</b></div>
              <div><span class="obs-muted">Speed</span><b>${r.bitrate_mbps ? Math.round(r.bitrate_mbps) : 'Auto'}</b></div>
            </div>
            <div class="obs-chan-map">${chs.map(c => `<div class="obs-ch-bar${c === r.channel ? ' is-primary' : (inUse(c) ? ' is-inuse' : '')}">${c}</div>`).join('')}</div>
            ${renderLoSignalScatter(r.stations, true)}
            ${renderLoRetryBuckets(r.stations)}
          </div>
        `;
      }).join(''));
    }

export function renderObsPerfView() {
      const d = window._obsSnap || {};
      const h = d.health || {};
      const hist = Array.isArray(d.history) ? d.history : [];
      const kpis = document.getElementById('loPerfKpis');
      if (kpis) {
        const kSig = `${Math.round(h.cpu_pct || 0)}:${h.mem_used_mb || 0}:${h.temp_c || 0}`;
        setHtmlIfChanged(kpis, kSig, `
          <div><span class="obs-muted">CPU</span><b>${Math.round(Number(h.cpu_pct) || 0)}%</b><span class="obs-muted">${h.cores || 1} cores · ${h.load1 || '0.00'}</span></div>
          <div><span class="obs-muted">Memory</span><b>${h.mem_pct || 0}%</b><span class="obs-muted">${h.mem_used_mb || 0}/${h.mem_total_mb || 0} MB</span></div>
          <div><span class="obs-muted">Temp</span><b>${h.temp_c > 0 ? h.temp_c + '°C' : '--'}</b><span class="obs-muted">Core temp</span></div>
        `);
      }
      const hk = document.getElementById('loHealthKvs');
      if (hk) {
        const hkSig = `${h.conns}:${h.flash_free_mb}:${h.tmp_used_mb}:${h.zram_used_mb}`;
        setHtmlIfChanged(hk, hkSig, `
          <div class="obs-static-row"><span class="obs-kv-k">Active connections</span><span class="obs-kv-v">${(h.conns || 0).toLocaleString()} / ${(h.conns_max || 0).toLocaleString()}</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Storage free</span><span class="obs-kv-v">${h.flash_free_mb || 0} / ${h.flash_total_mb || 0} MB</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Temp memory</span><span class="obs-kv-v">${h.tmp_used_mb || 0} / ${h.tmp_total_mb || 0} MB</span></div>
          <div class="obs-static-row"><span class="obs-kv-k">Compressed RAM</span><span class="obs-kv-v">${h.zram_used_mb || 0} / ${h.zram_total_mb || 0} MB</span></div>
        `);
      }
      const cpuSvg = document.getElementById('loCpuStackedChart');
      if (cpuSvg) {
        const W = 760, H = 180, padT = 14, padB = 16, padR = 40, plotW = W - padR;
        const maxCpu = Math.max(20, Math.min(100, Math.ceil(Math.max(10, ...hist.map(p => Number(p.cpu_pct) || 0)) / 10) * 10 + 10));
        const grid = [0, 0.5, 1].map(f => {
          const y = padT + (H - padT - padB) * (1 - f);
          return `<line x1="0" y1="${y.toFixed(1)}" x2="${plotW}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.18)"/><text x="${plotW + 5}" y="${(y + 3).toFixed(1)}" fill="var(--text-dim)" font-size="10" font-family="var(--font-mono)">${Math.round(maxCpu * f)}%</text>`;
        }).join('');
        if (hist.length < 2) {
          cpuSvg.innerHTML = grid + `<text x="${plotW/2}" y="${H/2}" text-anchor="middle" fill="var(--text-dim)" font-size="12">Collecting CPU data...</text>`;
        } else {
          const layers = [
            { k: 'svc_net', col: '#06b6d4' },
            { k: 'svc_wifi', col: '#f59e0b' },
            { k: 'svc_v2ray', col: '#10b981' },
            { k: 'svc_cf', col: '#8b5cf6' },
            { k: 'svc_maxnet', col: '#eab308' },
            { k: 'svc_other', col: '#64748b' }
          ];
          const step = plotW / (hist.length - 1);
          const yOf = (v) => padT + (H - padT - padB) * (1 - Math.min(1, v / maxCpu));
          const acc = hist.map(() => 0);
          const paths = layers.map(ly => {
            const bot = acc.slice();
            const top = hist.map((p, i) => { acc[i] += Number(p[ly.k]) || 0; return acc[i]; });
            const dTop = top.map((v, i) => `${i === 0 ? 'M' : 'L'} ${(i * step).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
            const dBot = bot.reverse().map((v, idx) => `L ${((hist.length - 1 - idx) * step).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
            return `<path d="${dTop} ${dBot} Z" fill="${ly.col}" fill-opacity="0.72"/>`;
          }).join('');
          cpuSvg.innerHTML = grid + paths;
        }
      }
      const memSvg = document.getElementById('loMemChart');
      const memMaxEl = document.getElementById('loMemChartMax');
      if (memMaxEl) memMaxEl.textContent = `${h.mem_total_mb || 0} MB`;
      if (memSvg) {
        const W = 760, H = 125, padT = 14, padB = 14, padR = 44, plotW = W - padR;
        const tot = Math.max(64, Number(h.mem_total_mb) || 512);
        const line = `<line x1="0" y1="${padT}" x2="${plotW}" y2="${padT}" stroke="rgba(148,163,184,0.45)" stroke-dasharray="4 4"/><text x="${plotW + 5}" y="${padT + 3}" fill="var(--text-dim)" font-size="9" font-family="var(--font-mono)">${tot}MB</text>`;
        if (hist.length < 2) {
          memSvg.innerHTML = line;
        } else {
          const step = plotW / (hist.length - 1);
          const yOfPct = (pct) => padT + (H - padT - padB) * (1 - Math.min(1, pct / 100));
          const pts = hist.map((p, i) => `${(i * step).toFixed(1)},${yOfPct(Number(p.ram_pct) || 0).toFixed(1)}`).join(' ');
          const area = `M 0,${H - padB} L ${hist.map((p, i) => `${(i * step).toFixed(1)},${yOfPct(Number(p.ram_pct) || 0).toFixed(1)}`).join(' L ')} L ${plotW},${H - padB} Z`;
          memSvg.innerHTML = `${line}<path d="${area}" fill="#0ea5e9" fill-opacity="0.14"/><polyline points="${pts}" fill="none" stroke="#0ea5e9" stroke-width="2"/>`;
        }
      }
    }

export function renderObsActiveView(snap, force = false) {
      if (!snap) return;
      if (window._obsView === 'home') renderLoHome(snap);
      else if (window._obsView === 'globe') renderObsGlobeView(force);
      else if (window._obsView === 'live') renderObsLiveTable(force);
      else if (window._obsView === 'devices') renderObsDevicesView(force);
      else if (window._obsView === 'radios') renderObsRadiosView();
      else if (window._obsView === 'perf') renderObsPerfView();
    }

export async function openObsDeviceDetail(ip, recordBack = true) {
      if (!ip) return;
      if (recordBack && window._obsView !== 'deviceDetail') {
        window._obsDeviceBackView = window._obsView || 'devices';
      }
      window._obsDetailDeviceIp = ip;
      const title = document.getElementById('obsDevDetailTitle');
      const body = document.getElementById('obsDevDetailBody');
      if (title) title.textContent = ip;
      if (body) body.innerHTML = `<div class="obs-empty">Loading websites for ${escapeHtml(ip)}...</div>`;
      setObsView('deviceDetail');
      try {
        const res = await apiFetch(`/api/observatory/device?start=1&ip=${encodeURIComponent(ip)}`);
        const data = await res.json();
        const dev = data.device || { name: ip, ip, mac: '' };
        const doms = Array.isArray(data.domains) ? data.domains : [];
        const flows = Array.isArray(data.flows) ? data.flows : [];
        const blocks = Array.isArray(data.blocks) ? data.blocks : [];
        window._obsDeviceFlows = flows.slice(0, 20);
        if (title) title.textContent = dev.name || ip;
        if (!body) return;
        body.innerHTML = `
          <div class="mn-surface-group obs-pad-md">
            <div style="display:flex;align-items:center;gap:12px;">
              <div class="obs-dev-icon-wrap" style="width:42px;height:42px;">${renderObsDeviceIcon(dev.device_type, 24)}</div>
              <div style="min-width:0;flex:1;">
                <div class="snc-title" style="font-size:15.5px;">${escapeHtml(dev.name || ip)}</div>
                <div class="obs-muted" style="font-family:var(--font-mono);">${escapeHtml(dev.ip || ip)}${dev.mac ? ' · ' + escapeHtml(dev.mac) : ''} · ${escapeHtml(dev.connection || 'Wired')}</div>
              </div>
            </div>
            <div class="obs-speed-row" style="margin-top:12px;">
              <div class="obs-spd-item"><span class="obs-spd-lbl">Speed</span><b>${formatObsRate(dev.rx_mbps)} <small>Mbps</small></b></div>
              <div class="obs-spd-item"><span class="obs-spd-lbl">Total Data</span><b>${formatObsBytes(dev.bytes_total || 0)}</b></div>
              <div class="obs-spd-item"><span class="obs-spd-lbl">Signal</span><b>${dev.signal_dbm ? dev.signal_dbm + ' dBm' : 'Cable'}</b></div>
            </div>
          </div>

          <div class="setting-section-header">Websites Visited (${doms.length})</div>
          <div class="mn-surface-group">
            ${doms.length ? doms.slice(0, 30).map(dm => {
              const rx = Number(dm.bytes_in) || 0;
              const tx = Number(dm.bytes_out) || 0;
              const spdTxt = rx + tx > 0 ? `↓ ${formatObsBytes(rx)} ↑ ${formatObsBytes(tx)}` : formatObsBytes(dm.bytes || 0);
              return `
                <div class="obs-static-row" style="padding:10px 14px;">
                  <div class="obs-live-left">
                    ${renderObsAppIcon(dm.app_key, dm.domain, dm.app_name || dm.domain, 26)}
                    <div class="obs-live-text">
                      <b class="obs-live-dom">${escapeHtml(dm.domain)}</b>
                      <span class="obs-live-meta">${formatObsRelTime(dm.last_ts)}${dm.count > 0 ? ` · ${dm.count} ${dm.count === 1 ? 'visit' : 'visits'}` : ''}</span>
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
                    <span class="obs-row-val" style="font-size:11px;">${spdTxt}</span>
                    <button type="button" class="mn-btn mn-btn-danger" style="padding:4px 9px;font-size:11px;" data-dom="${escapeHtml(dm.domain)}" onclick="prefillDeviceBlockDomain('obsDev', this.dataset.dom)">Block</button>
                  </div>
                </div>
              `;
            }).join('') : `<div class="obs-empty">No websites recorded yet</div>`}
          </div>

          <div class="setting-section-header">Blocked Websites &amp; Schedule</div>
          <div class="mn-surface-group">
            ${renderDeviceBlockFormHtml('obsDev', dev.ip || ip, dev.mac || '', dev.name || ip)}
            ${renderDeviceBlockRulesListHtml(blocks, 'obsDev')}
          </div>

          <div class="setting-section-header">Active Connections (${flows.length})</div>
          <div class="mn-surface-group">
            ${flows.length ? flows.slice(0, 20).map((fl, i) => `
              <button type="button" class="obs-live-row" onclick="window._obsLiveShown = window._obsDeviceFlows || []; openObsFlowDetail(${i});">
                <div class="obs-live-left">
                  ${renderObsAppIcon(fl.app_key, fl.domain, fl.app_name || fl.domain, 24)}
                  <div class="obs-live-text">
                    <span class="obs-live-dom">${escapeHtml(fl.domain || fl.dst_ip)}</span>
                    <span class="obs-live-meta">${fl.country_code ? countryCodeToFlag(fl.country_code) + ' ' + escapeHtml(fl.country || fl.country_code) + ' · ' : ''}${escapeHtml(fl.proto)}:${fl.port}</span>
                  </div>
                </div>
                <span class="obs-row-val">${formatObsBytes(fl.bytes || 0)}</span>
              </button>
            `).join('') : `<div class="obs-empty">No active connections</div>`}
          </div>

          <div style="margin-top:12px;">
            <button type="button" class="obs-nav-row mn-surface-group" style="border:1px solid var(--border-main);border-radius:14px;" data-ip="${escapeHtml(dev.ip || ip)}" onclick="const targetIp=this.dataset.ip; openSettingPage('acc-lan-clients'); setTimeout(()=>openDhcpClientDetail(targetIp, true), 120);">
              <div class="snc-left">
                <div class="snc-info">
                  <span class="snc-title">Open in DHCP Clients</span>
                  <span class="snc-desc">Static IP, MAC info &amp; internet access switch</span>
                </div>
              </div>
              <svg class="snc-arrow" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        `;
      } catch (err) {
        if (body) body.innerHTML = `<div class="obs-empty">Failed to load device activity</div>`;
      }
    }

export function openObsDeviceModal(ip) { openObsDeviceDetail(ip, true); }

export function closeObsDeviceModal() { goBackFromObsDeviceDetail(); }

export function renderObservatoryClients() {
      renderObsDevicesView();
    }

export async function fetchObservatoryOnce() {
      if (window._mainPageMode !== 'observatory' || window._obsInflight || document.hidden) return;
      if (!localStorage.getItem('maxnet_token')) return;
      window._obsInflight = true;
      try {
        const rng = window._obsRange || 'live';
        const res = await apiFetch(`/api/observatory?start=1&range=${encodeURIComponent(rng)}`);
        const data = await res.json();
        if (data && data.status === 'ok') {
          window._obsSnap = data;
          renderObsActiveView(data);
        }
      } catch (err) {} finally {
        window._obsInflight = false;
      }
    }

export function stopObservatoryPoll() {
      if (window._obsPollTimer) {
        clearInterval(window._obsPollTimer);
        window._obsPollTimer = null;
      }
      stopObsGlobe();
    }

export function startObservatoryPoll() {
      stopObservatoryPoll();
      if (window._mainPageMode !== 'observatory') return;
      fetchObservatoryOnce();
      if (localStorage.getItem('maxnet_lite_mode') === '1') return;
      window._obsPollTimer = setInterval(() => {
        if (window._mainPageMode !== 'observatory') { stopObservatoryPoll(); return; }
        const tabOv = document.getElementById('tabOverview');
        if (!tabOv || tabOv.style.display === 'none' || document.hidden) return;
        fetchObservatoryOnce();
      }, 4000);
    }

export function applyMainPageMode() {
      const curMode = (typeof getDashboardMode === 'function') ? getDashboardMode() : 'topology';
      const isCustom = (curMode === 'custom');
      window._mainPageMode = isCustom ? 'custom' : 'topology';
      try { localStorage.removeItem('maxnet_main_page_mode'); } catch (e) {}
      const topoView = document.getElementById('topoMainView');
      const obsView = document.getElementById('observatoryMainView');
      const resetBtn = document.getElementById('btnResetTopoView');
      if (topoView) topoView.style.display = isCustom ? '' : 'flex';
      if (obsView) obsView.style.display = 'none';
      if (resetBtn) resetBtn.style.display = isCustom ? 'none' : '';
      document.body.classList.remove('obs-mode-active');
      stopObservatoryPoll();
      if (typeof applyDashboardMode === 'function') applyDashboardMode(curMode);
      if (typeof syncTopoDisplayToggles === 'function') syncTopoDisplayToggles();
      window.scrollTo(0, 0);
      if (window._lastAppliedMainPageMode !== curMode) {
        window._lastAppliedMainPageMode = curMode;
        S._topoZoom = 1.0;
        S._topoPanX = 0;
        S._topoPanY = 0;
        window._topoUserInteracted = false;
      }
      if (!isCustom) {
        requestAnimationFrame(() => {
          if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
          if (typeof applyTopologyZoom === 'function') applyTopologyZoom();
        });
      }
    }

export async function selectMainPageMode(mode) {
      selectDashboardMode(mode === 'custom' ? 'custom' : 'topology');
    }

export async function loadMainPageModeFromRouter(force = false) {
      applyMainPageMode();
      if (!localStorage.getItem('maxnet_token')) return;
      if (window._hvLoadInFlight) return window._hvLoadInFlight;
      if (!force && (Date.now() - window._hvLastLoadAt < 2500)) return;
      window._hvLastLoadAt = Date.now();
      window._hvLoadInFlight = (async () => {
      try {
        let j = null;
        try {
          const hvRes = await apiFetch('/cgi-bin/home_view');
          if (hvRes && hvRes.ok) j = await hvRes.json();
        } catch (e) {}
        if (!j || j.status !== 'ok') {
          const res = await apiFetch('/cgi-bin/system_settings');
          j = await res.json();
        }
        if (j && j.status === 'ok') {
          const d = j.data;
          if (d && typeof d === 'object') {
            if (d.topo_prefs && typeof d.topo_prefs === 'object') {
              const merged = Object.assign({}, getTopologyPrefs(), d.topo_prefs);
              try { localStorage.setItem('maxnet_topo_prefs', JSON.stringify(merged)); } catch (e) {}
              window._topoPrefs = merged;
              if (typeof syncTopoDisplayToggles === 'function') syncTopoDisplayToggles();
              if (typeof syncTopoMoreMenuToggles === 'function') syncTopoMoreMenuToggles();
              if (typeof buildUsbBwSvg === 'function' && !document.body.classList.contains('mn-clean-dashboard')) {
                requestAnimationFrame(buildUsbBwSvg);
              }
            }
            if (typeof window.cwHydrateFromRouter === 'function') {
              window.cwHydrateFromRouter(d, typeof j.rev === 'number' ? j.rev : 0);
            }
          } else if (typeof window.cwHydrateFromRouter === 'function') {
            window.cwHydrateFromRouter(null, typeof j.rev === 'number' ? j.rev : 0);
          }
          if (j.main_page_mode === 'custom') {
            try { localStorage.setItem('maxnet_dashboard_mode', 'custom'); } catch (e) {}
            if (typeof applyDashboardMode === 'function') applyDashboardMode('custom');
          } else if (j.main_page_mode === 'topology') {
            try { localStorage.setItem('maxnet_dashboard_mode', 'topology'); } catch (e) {}
            if (typeof applyDashboardMode === 'function') applyDashboardMode('topology');
          } else if (j.main_page_mode === 'observatory') {
            apiFetch('/cgi-bin/system_settings', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'set_main_page_mode', mode: 'topology' })
            }).catch(() => {});
          }
        }
      } catch (e) {}
      finally { window._hvLoadInFlight = null; }
      })();
      return window._hvLoadInFlight;
    }

export function initObservatoryMonitor() {
  window._settingsTrafficItems = [];
  window._settingsFlowDetailOpen = false;
  window._settingsTrafficTimer = null;
  window._settingsObsPage = '';
  window._settingsObsTimer = null;
  window._settingsObsInflight = false;
  window._settingsObsRange = 'live';
  window._settingsObsSnap = null;
  window._settingsFocusCC = '';
  window._globeMode = '3d';
  window._globeLivePaused = false;
  window._globeAutoRotate = localStorage.getItem('maxnet_gmap_rotate') !== '0';
  window._globeZoom = 1.0;
  window._globeCountrySort = 'bytes';
  window._globeSearchOpen = false;
  try {
        const savedPins = JSON.parse(localStorage.getItem('maxnet_gmap_pins') || '[]');
        window._globePinnedCC = new Set(Array.isArray(savedPins) ? savedPins.filter(x => typeof x === 'string' && x) : []);
      } catch (e) {
        window._globePinnedCC = new Set();
      }
  S._wifiLastRadios = [];
  S._wifiSelectedChanInfo = null;
  window._trafficSearchOpen = false;
  window._trafficSortBy = 'latest';
  window._trafficProtoFilter = 'ALL';
  window._trafficDeviceFilter = '';
  window._trafficCountryFilter = '';
  window._trafficDraftSort = 'latest';
  window._trafficDraftProto = 'ALL';
  window._trafficSubTab = 'connections';
  window._trafficDnsItems = [];
  window._trafficDnsStatus = 'all';
  window._trafficInsightsRange = '1h';
  window._trafficRankTarget = 'devices';
  window._trafficRankMetric = 'total';
  window._trafficGroupByDomain = false;
  window._trafficExpandedGroups = new Set();
  window._obsPrevView = 'home';
  window._obsDetailDeviceIp = '';
  window._obsLiveShown = [];
  window._mainPageModeSeq = 0;
  window._hvLoadInFlight = null;
  window._hvLastLoadAt = 0;
  window.loadMainPageModeFromRouter = loadMainPageModeFromRouter;
}
