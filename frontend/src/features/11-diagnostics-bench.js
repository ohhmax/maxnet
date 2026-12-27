// MAXNET Router OS — Diagnostics & Local Benchmark
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { apiFetch, fmtUrlHost, safeHttpUrl } from './01-core-auth.js';
import { openSettingPage, resetSettingsScroll } from './02-settings-shell.js';
import { closeSettingModal } from './09-settings-modals.js';
import { customConfirm, showToast } from './18-firmware-backup.js';
import { copyTextToClipboard, escapeHtml } from './21-wifi-radar-webui.js';

export function switchDiagMainTab(tab) {
      const t = (tab === 'tools') ? 'tools' : (tab === 'advanced' ? 'advanced' : 'quality');
      window._diagMainTab = t;
      const paneQ = document.getElementById('diagTabPaneQuality');
      const paneT = document.getElementById('diagTabPaneTools');
      const paneA = document.getElementById('diagTabPaneAdvanced');
      if (paneQ) paneQ.style.display = (t === 'quality') ? 'flex' : 'none';
      if (paneT) paneT.style.display = (t === 'tools') ? 'flex' : 'none';
      if (paneA) paneA.style.display = (t === 'advanced') ? 'flex' : 'none';
      document.querySelectorAll('#diagMainTabs .tr-view-tab').forEach(btn => {
        const active = btn.getAttribute('data-diag-main-tab') === t;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (t !== 'tools' && S.isDiagRunning) stopDiagExecution();
      if (t === 'advanced' && typeof loadAdvBenchStatus === 'function') loadAdvBenchStatus();
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function _setAdvTxt(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }

export function _advStats(arr) {
      const vals = (arr || []).filter(v => Number.isFinite(v));
      if (!vals.length) return { min: 0, avg: 0, max: 0, p50: 0, p90: 0, p99: 0, cv: 0, n: 0 };
      const sorted = [...vals].sort((a, b) => a - b);
      const sum = vals.reduce((a, b) => a + b, 0);
      const avg = sum / vals.length;
      const pct = (p) => {
        const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
        return sorted[idx];
      };
      const variance = vals.reduce((a, b) => a + (b - avg) * (b - avg), 0) / vals.length;
      const sd = Math.sqrt(variance);
      return {
        min: sorted[0],
        avg,
        max: sorted[sorted.length - 1],
        p50: pct(50),
        p90: pct(90),
        p99: pct(99),
        cv: avg > 0 ? (sd / avg) * 100 : 0,
        n: vals.length
      };
    }

export function _advBloatGrade(deltaMs) {
      if (deltaMs < 5) return { grade: 'A+', color: '#10b981' };
      if (deltaMs < 30) return { grade: 'A', color: '#22c55e' };
      if (deltaMs < 60) return { grade: 'B', color: '#84cc16' };
      if (deltaMs < 200) return { grade: 'C', color: '#f59e0b' };
      if (deltaMs < 400) return { grade: 'D', color: '#f97316' };
      return { grade: 'F', color: '#ef4444' };
    }

export function _advScoreCalc(dlP90, ulP90, idleMed, rfcJitter, bloatMed, lossPct, cvAvg, cpuAvg) {
      const dlPts = Math.min(20, (Math.log10(1 + Math.max(0, dlP90)) / Math.log10(501)) * 20);
      const ulPts = Math.min(15, (Math.log10(1 + Math.max(0, ulP90)) / Math.log10(401)) * 15);
      const pingPts = Math.max(0, 20 - Math.max(0, idleMed - 2) * 0.35);
      const jitPts = Math.max(0, 15 - Math.max(0, rfcJitter - 0.5) * 1.1);
      let bloatPts = 0;
      if (bloatMed <= 5) bloatPts = 20;
      else if (bloatMed <= 30) bloatPts = 16 + ((30 - bloatMed) / 25) * 3;
      else if (bloatMed <= 60) bloatPts = 11 + ((60 - bloatMed) / 30) * 4;
      else if (bloatMed <= 200) bloatPts = 4 + ((200 - bloatMed) / 140) * 6;
      else if (bloatMed <= 400) bloatPts = ((400 - bloatMed) / 200) * 3;
      const stabPts = Math.max(0, 5 - Math.max(0, cvAvg - 8) * 0.14);
      const cpuPts = cpuAvg <= 80 ? 5 : Math.max(0, 5 - (cpuAvg - 80) * 0.2);
      const total = dlPts + ulPts + pingPts + jitPts + bloatPts + stabPts + cpuPts - lossPct * 2.5;
      return Math.max(0, Math.min(100, Math.round(total)));
    }

export function _makeNonCompBuf(sizeBytes) {
      const buf = new Uint8Array(sizeBytes);
      let x = 0x9e3779b9 >>> 0;
      for (let i = 0; i < sizeBytes; i++) {
        x ^= x << 13; x >>>= 0;
        x ^= x >>> 17; x >>>= 0;
        x ^= x << 5; x >>>= 0;
        buf[i] = x & 255;
      }
      return buf;
    }

export function setAdvBenchMode(mode) {
      if (S._advBenchRunning) return;
      S._advBenchMode = mode === 'deep' ? 'deep' : 'standard';
      document.querySelectorAll('#diagTabPaneAdvanced .adv-mode-btn').forEach(b => {
        b.classList.toggle('is-active', b.getAttribute('data-adv-mode') === S._advBenchMode);
      });
    }

export function toggleAdvBenchSeries(key) {
      if (!(key in S._advBenchSeriesOn)) return;
      S._advBenchSeriesOn[key] = !S._advBenchSeriesOn[key];
      document.querySelectorAll('#advBenchLegend .adv-leg-chip').forEach(b => {
        const k = b.getAttribute('data-series');
        b.classList.toggle('is-on', !!S._advBenchSeriesOn[k]);
      });
      _renderAdvBenchChart();
    }

export function _renderAdvBenchChart() {
      const svg = document.getElementById('advBenchSparkSvg');
      const scaleEl = document.getElementById('advBenchScale');
      if (!svg) return;
      const W = 380, H = 156, padT = 12, padB = 18, plotH = H - padT - padB;
      const pts = S._advBenchSeries;
      if (!pts.length) {
        svg.innerHTML = `<line x1="0" y1="${padT}" x2="${W}" y2="${padT}" stroke="var(--border-sub)" stroke-dasharray="3 3"/><line x1="0" y1="${padT + plotH / 2}" x2="${W}" y2="${padT + plotH / 2}" stroke="var(--border-sub)" stroke-dasharray="3 3"/><line x1="0" y1="${H - padB}" x2="${W}" y2="${H - padB}" stroke="var(--border-sub)"/>`;
        return;
      }
      const maxT = Math.max(1, pts[pts.length - 1].t);
      const xOf = (t) => (t / maxT) * W;
      const maxSpd = Math.max(10, ...pts.map(p => Math.max(p.dl || 0, p.ul || 0))) * 1.12;
      const maxPing = Math.max(20, ...pts.map(p => p.ping || 0)) * 1.15;
      const yPct = (v) => padT + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;
      const ySpd = (v) => padT + plotH - (Math.max(0, Math.min(maxSpd, v)) / maxSpd) * plotH;
      const yPing = (v) => padT + plotH - (Math.max(0, Math.min(maxPing, v)) / maxPing) * plotH;

      let out = '';
      // Subtle phase bands
      for (const b of S._advBenchPhaseBands) {
        const bx = xOf(b.t0), bw = Math.max(0, xOf(b.t1 ?? maxT) - bx);
        if (bw > 1) {
          out += `<rect x="${bx.toFixed(1)}" y="${padT}" width="${bw.toFixed(1)}" height="${plotH}" fill="${b.fill}" opacity="0.06"/>`;
          if (bw > 24) out += `<text x="${(bx + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" fill="var(--text-dim)" font-size="8" font-weight="700" font-family="var(--font-mono)">${b.lbl}</text>`;
        }
      }
      // Horizontal gridlines (0%, 50%, 100%)
      for (let g = 0; g <= 2; g++) {
        const gy = padT + (plotH * g) / 2;
        out += `<line x1="0" y1="${gy.toFixed(1)}" x2="${W}" y2="${gy.toFixed(1)}" stroke="var(--border-sub)" stroke-width="0.8" ${g < 2 ? 'stroke-dasharray="3 3"' : ''}/>`;
      }
      const defs = [
        { k: 'storage', c: '#14b8a6', yFn: yPct, w: 1.5, dash: '4 2' },
        { k: 'ram', c: '#ec4899', yFn: yPct, w: 1.6 },
        { k: 'cpu', c: '#8b5cf6', yFn: yPct, w: 1.8 },
        { k: 'ping', c: '#f59e0b', yFn: yPing, w: 1.6 },
        { k: 'ul', c: '#0ea5e9', yFn: ySpd, w: 2.1, fill: true },
        { k: 'dl', c: '#10b981', yFn: ySpd, w: 2.2, fill: true }
      ];
      for (const s of defs) {
        if (!S._advBenchSeriesOn[s.k]) continue;
        const coords = [];
        for (const p of pts) {
          if (p[s.k] !== null && p[s.k] !== undefined && Number.isFinite(p[s.k])) {
            coords.push([xOf(p.t), s.yFn(p[s.k])]);
          }
        }
        if (coords.length < 2) continue;
        const lineStr = coords.map(c => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
        if (s.fill) {
          const area = `M ${coords[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L ${lineStr.replace(/ /g, ' L ')} L ${coords[coords.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
          out += `<path d="${area}" fill="${s.c}" fill-opacity="0.11"/>`;
        }
        out += `<polyline points="${lineStr}" fill="none" stroke="${s.c}" stroke-width="${s.w}" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
      }
      svg.innerHTML = out;
      if (scaleEl) scaleEl.textContent = `Scale: 0–${Math.round(maxSpd)} Mbps | 0–${Math.round(maxPing)} ms | 0–100% sys`;
    }

export function _renderAdvBenchTable(rows) {
      const tb = document.getElementById('advBenchStatsBody');
      if (!tb) return;
      tb.innerHTML = rows.map(r => `<tr><td>${escapeHtml(r[0])}</td><td>${escapeHtml(r[1])}</td><td>${escapeHtml(r[2])}</td><td>${escapeHtml(r[3])}</td></tr>`).join('');
    }

export function _loadAdvBenchHistory() {
      try { return JSON.parse(localStorage.getItem(S._ADV_HIST_KEY) || '[]') || []; } catch (e) { return []; }
    }

export function _renderAdvBenchHistory() {
      const wrap = document.getElementById('advBenchHistWrap');
      const list = document.getElementById('advBenchHistList');
      const sum = document.getElementById('advBenchHistSummary');
      if (!wrap || !list) return;
      const hist = _loadAdvBenchHistory();
      if (!hist.length) { wrap.style.display = 'none'; return; }
      wrap.style.display = 'flex';
      const sc = _advStats(hist.map(h => h.score));
      const spread = ((sc.max - sc.min) / 2).toFixed(1);
      if (sum) sum.textContent = `${sc.min}/${Math.round(sc.avg)}/${sc.max} (±${spread})`;
      list.innerHTML = hist.slice(0, 5).map(h => `<div class="adv-bench-hist-row"><span>${escapeHtml(h.ts)} · ${escapeHtml(h.mode)}</span><span>↓${h.dl.toFixed(0)} ↑${h.ul.toFixed(0)} · ${h.grade}</span><b>${h.score}</b></div>`).join('');
    }

function _getAdvSelfLabel(serverSelfRole) {
      const r = String(serverSelfRole || (S._opModeState && S._opModeState.mode) || (S.lastStatus && S.lastStatus.router && S.lastStatus.router.mode) || (S.lastStatus && (S.lastStatus.mode || S.lastStatus.role)) || '').toLowerCase();
      return ['mesh_node', 'ap', 'repeater', 'bridge'].includes(r) ? 'This Node' : 'This Router';
    }

export function onAdvBenchTargetChange(val) {
      const titleEl = document.getElementById('advBenchTitle');
      if (!titleEl) return;
      const selfLbl = S._advBenchSelfLabel || _getAdvSelfLabel();
      if (!val || val === 'self') {
        titleEl.textContent = selfLbl === 'This Node' ? 'Node ↔ Device Test' : 'Router ↔ Device Test';
      } else {
        const sel = document.getElementById('advBenchTarget');
        const txt = sel && sel.selectedOptions && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : val;
        titleEl.textContent = txt;
      }
    }

export async function loadAdvBenchStatus() {
      _renderAdvBenchHistory();
      try {
        const nr = await apiFetch('/api/bench/nodes');
        if (nr.ok) {
          const nj = await nr.json();
          const sel = document.getElementById('advBenchTarget');
          const selfLbl = _getAdvSelfLabel(nj && nj.self_role);
          S._advBenchSelfLabel = selfLbl;
          if (sel && Array.isArray(nj.nodes)) {
            const prev = sel.value || 'self';
            const opts = [`<option value="self">${escapeHtml(selfLbl)} ↔ This Device</option>`];
            nj.nodes.filter(n => n.ip && n.ip !== 'self').forEach(n => {
              const roleLbl = n.role === 'mesh_node' ? 'Mesh' : (n.role === 'router' ? 'Main Router' : 'Node');
              const bh = n.backhaul ? ` · ${n.backhaul}` : '';
              opts.push(`<option value="${escapeHtml(n.ip)}">${escapeHtml(selfLbl)} ↔ ${escapeHtml(roleLbl)}: ${escapeHtml(n.name)} (${escapeHtml(n.ip)}${escapeHtml(bh)})</option>`);
            });
            sel.innerHTML = opts.join('');
            if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
            onAdvBenchTargetChange(sel.value);
          }
        }
      } catch (e) {}
      try {
        const res = await apiFetch('/api/bench/status');
        if (!res.ok) return;
        const d = await res.json();
        const s = d.sys || {};
        if (s.mem_total_kb) {
          _setAdvTxt('advBenchRam', `${Number(s.mem_used_pct || 0).toFixed(1)}%`);
          _setAdvTxt('advBenchSlabSub', `${Math.round((s.mem_avail_kb || 0) / 1024)}M free · ${Math.round((s.slab_kb || 0) / 1024)}M`);
        }
        if (s.storage_total_mb) {
          _setAdvTxt('advBenchStorage', `${Number(s.storage_pct || 0).toFixed(1)}%`);
        }
        if (s.temp_c) _setAdvTxt('advBenchTempSub', `Temp: ${Math.round(s.temp_c)}°C`);
        if (s.load1 != null) _setAdvTxt('advBenchLoad', `Load: ${Number(s.load1).toFixed(2)} / ${Number(s.load5 || 0).toFixed(2)}`);
        const stEl = document.getElementById('advIperf3Status');
        const instBtn = document.getElementById('advIperf3InstallBtn');
        const togBtn = document.getElementById('advIperf3ToggleBtn');
        if (d.iperf3_installed) {
          if (stEl) stEl.textContent = d.iperf3_running ? 'Installed • Listening on TCP 5201' : 'Installed • Stopped';
          if (instBtn) instBtn.style.display = 'none';
          if (togBtn) {
            togBtn.style.display = 'inline-flex';
            togBtn.textContent = d.iperf3_running ? 'Stop Server' : 'Start Server';
            togBtn.dataset.running = d.iperf3_running ? '1' : '0';
          }
        } else {
          if (stEl) stEl.textContent = 'Not installed (built-in test needs zero extra flash)';
          if (instBtn) instBtn.style.display = 'inline-flex';
          if (togBtn) togBtn.style.display = 'none';
        }
      } catch (e) {}
    }

export async function toggleAdvIperf3Server(btn) {
      const act = (btn && btn.dataset.running === '1') ? 'stop' : 'start';
      try {
        const res = await apiFetch('/api/bench/iperf3', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: act }) });
        const d = await res.json();
        showToast(d.status === 'ok' ? `iperf3 ${act === 'start' ? 'started on :5201' : 'stopped'}` : (d.message || 'iperf3 error'), d.status === 'ok' ? 'success' : 'error');
        loadAdvBenchStatus();
      } catch (e) { showToast('iperf3 error: ' + e.message, 'error'); }
    }

export async function installAdvIperf3(btn) {
      if (btn) btn.disabled = true;
      try {
        const res = await apiFetch('/cgi-bin/packages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'install', pkg: 'iperf3' }) });
        const d = await res.json();
        showToast((d && d.message) || (d && d.status === 'ok' ? 'iperf3 installed' : 'Install failed'), d && d.status === 'ok' ? 'success' : 'error');
        loadAdvBenchStatus();
      } catch (e) { showToast('Install failed: ' + e.message, 'error'); }
      finally { if (btn) btn.disabled = false; }
    }

export async function runAdvancedLocalBench(btn) {
      btn = btn || document.getElementById('btnRunAdvBench');
      if (S._advBenchRunning) {
        if (S._advBenchAbort) S._advBenchAbort.abort();
        for (const x of S._advBenchXhrs) { try { x.abort(); } catch (e) {} }
        S._advBenchXhrs = [];
        return;
      }
      const selTarget = document.getElementById('advBenchTarget')?.value || 'self';
      if (selTarget !== 'self') {
        S._advBenchRunning = true;
        S._advBenchSeries = [];
        S._advBenchPhaseBands = [];
        const prog = document.getElementById('advBenchProgFill');
        if (btn) { btn.disabled = true; btn.textContent = 'Testing...'; btn.classList.add('is-stop'); }
        if (prog) prog.style.width = '30%';
        _setAdvTxt('advBenchPhase', `Running router-to-router test with ${selTarget}...`);
        try {
          const r = await apiFetch('/api/bench/node_run', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target_ip: selTarget, mode: S._advBenchMode || 'standard' })
          });
          const j = await r.json();
          if (!r.ok || j.status !== 'ok') throw new Error(j.message || ('HTTP ' + r.status));
          S._advBenchSeries = Array.isArray(j.series) ? j.series : [];
          _renderAdvBenchChart();
          const dl = j.dl_st || {}, ul = j.ul_st || {}, idl = j.idle_st || {}, dd = j.dl_delta_st || {}, ud = j.ul_delta_st || {};
          const sa = j.sys_after || {};
          _setAdvTxt('advBenchScore', String(j.score || 0));
          _setAdvTxt('advBenchGradeLbl', `GRADE ${j.bloat_grade || 'A'}`);
          _setAdvTxt('advBenchScoreMmm', `Peer: ${selTarget}`);
          _setAdvTxt('advBenchTimer', `${Number(j.elapsed_s || 0).toFixed(1)}s`);
          _setAdvTxt('advBenchDl', `${Number(dl.p90 || 0).toFixed(1)} Mbps`);
          _setAdvTxt('advBenchDlSub', `${Number(dl.min || 0).toFixed(0)} / ${Number(dl.avg || 0).toFixed(0)} / ${Number(dl.max || 0).toFixed(0)}`);
          _setAdvTxt('advBenchUl', `${Number(ul.p90 || 0).toFixed(1)} Mbps`);
          _setAdvTxt('advBenchUlSub', `${Number(ul.min || 0).toFixed(0)} / ${Number(ul.avg || 0).toFixed(0)} / ${Number(ul.max || 0).toFixed(0)}`);
          _setAdvTxt('advBenchPing', `${Number(idl.p50 || 0).toFixed(2)} ms`);
          _setAdvTxt('advBenchPingSub', `${Number(idl.min || 0).toFixed(1)} / ${Number(idl.avg || 0).toFixed(1)} / ${Number(idl.max || 0).toFixed(1)}`);
          _setAdvTxt('advBenchJitter', `${Number(j.rfc3550_jitter_ms || 0).toFixed(2)} ms`);
          _setAdvTxt('advBenchLossSub', `Loss: ${Number(j.loss_pct || 0).toFixed(1)}%`);
          _setAdvTxt('advBenchBloat', `${j.bloat_grade || '--'} · +${Number(j.bloat_med_ms || 0).toFixed(1)} ms`);
          _setAdvTxt('advBenchBloatSub', `DL +${Number(dd.p50 || 0).toFixed(1)} / UL +${Number(ud.p50 || 0).toFixed(1)} · ${j.rpm || 0} RPM`);
          _setAdvTxt('advBenchCpu', `${Number(sa.cpu_pct || 0).toFixed(1)}% / ${Number(sa.sirq_pct || 0).toFixed(1)}%`);
          _setAdvTxt('advBenchTempSub', `Temp: ${Math.round(Number(sa.temp_c || 0))}°C`);
          _setAdvTxt('advBenchRam', `${Number(sa.mem_used_pct || 0).toFixed(1)}%`);
          _setAdvTxt('advBenchSlabSub', `${Math.round((sa.mem_avail_kb || 0) / 1024)}M free · ${Math.round((sa.slab_kb || 0) / 1024)}M`);
          _setAdvTxt('advBenchStorage', `${Number(sa.storage_pct || 0).toFixed(1)}%`);
          _renderAdvBenchTable([
            ['Download (Mbps)', Number(dl.min || 0).toFixed(1), Number(dl.avg || 0).toFixed(1), Number(dl.max || 0).toFixed(1)],
            ['Upload (Mbps)', Number(ul.min || 0).toFixed(1), Number(ul.avg || 0).toFixed(1), Number(ul.max || 0).toFixed(1)],
            ['Idle Ping (ms)', Number(idl.min || 0).toFixed(2), Number(idl.avg || 0).toFixed(2), Number(idl.max || 0).toFixed(2)],
            ['DL Loaded Δ (ms)', Number(dd.min || 0).toFixed(1), Number(dd.avg || 0).toFixed(1), Number(dd.max || 0).toFixed(1)],
            ['UL Loaded Δ (ms)', Number(ud.min || 0).toFixed(1), Number(ud.avg || 0).toFixed(1), Number(ud.max || 0).toFixed(1)],
            ['Score', '-', String(j.score || 0), '-']
          ]);
          if (prog) prog.style.width = '100%';
          _setAdvTxt('advBenchPhase', `Done · ${selTarget} · ↓${Number(dl.p90 || 0).toFixed(1)} ↑${Number(ul.p90 || 0).toFixed(1)} Mbps · ${j.bloat_grade}`);
          showToast(`Node test complete: ${j.score}/100 (${selTarget})`, 'success');
        } catch (e) {
          if (prog) prog.style.width = '0%';
          _setAdvTxt('advBenchPhase', 'Node test failed: ' + (e.message || e));
          showToast('Node test failed: ' + (e.message || e), 'error');
        } finally {
          S._advBenchRunning = false;
          if (btn) { btn.disabled = false; btn.textContent = 'Run Again'; btn.classList.remove('is-stop'); }
        }
        return;
      }
      S._advBenchRunning = true;
      const ac = new AbortController();
      S._advBenchAbort = ac;
      S._advBenchXhrs = [];
      S._advBenchSeries = [];
      S._advBenchPhaseBands = [];
      const prog = document.getElementById('advBenchProgFill');
      if (btn) { btn.disabled = false; btn.textContent = 'Stop Test'; btn.classList.add('is-stop'); }
      const isDeep = S._advBenchMode === 'deep';
      const cfg = isDeep
        ? { warmup: 4, idleN: 40, dlS: 14, ulS: 14, coolS: 4, warmupSkipMs: 1800, streams: 2, totalEst: 42 }
        : { warmup: 3, idleN: 25, dlS: 9, ulS: 9, coolS: 3, warmupSkipMs: 1500, streams: 2, totalEst: 26 };

      const tStart = performance.now();
      const elapsedS = () => (performance.now() - tStart) / 1000;
      const setProg = (p, txt) => {
        if (prog) prog.style.width = `${Math.min(100, Math.max(0, p))}%`;
        _setAdvTxt('advBenchPhase', txt);
        _setAdvTxt('advBenchTimer', `${elapsedS().toFixed(1)}s`);
      };
      const pushPt = (obj) => {
        S._advBenchSeries.push({ t: elapsedS(), dl: null, ul: null, ping: null, cpu: null, ram: null, storage: null, ...obj });
        if (S._advBenchSeries.length > 260) S._advBenchSeries.shift();
      };

      const cpuSamples = [], sirqSamples = [], ramSamples = [], storSamples = [];
      let lastSys = null;
      let telemAlive = true;
      let dlTicker = null;
      let ulTicker = null;
      const telemTimer = setInterval(async () => {
        if (!telemAlive || ac.signal.aborted) return;
        try {
          const r = await apiFetch('/api/bench/telemetry', { signal: ac.signal });
          if (!r.ok) return;
          const j = await r.json();
          const s = j.sys || {};
          lastSys = s;
          if (s.cpu_pct != null) cpuSamples.push(Number(s.cpu_pct));
          if (s.sirq_pct != null) sirqSamples.push(Number(s.sirq_pct));
          if (s.mem_used_pct != null) ramSamples.push(Number(s.mem_used_pct));
          if (s.storage_pct != null) storSamples.push(Number(s.storage_pct));
          pushPt({ cpu: Number(s.cpu_pct || 0), ram: Number(s.mem_used_pct || 0), storage: Number(s.storage_pct || 0) });
          _setAdvTxt('advBenchCpu', `${Number(s.cpu_pct || 0).toFixed(1)}% / ${Number(s.sirq_pct || 0).toFixed(1)}%`);
          if (s.temp_c) _setAdvTxt('advBenchTempSub', `Temp: ${Math.round(s.temp_c)}°C`);
          if (s.mem_total_kb) {
            _setAdvTxt('advBenchRam', `${Number(s.mem_used_pct || 0).toFixed(1)}%`);
            _setAdvTxt('advBenchSlabSub', `${Math.round((s.mem_avail_kb || 0) / 1024)}M free · ${Math.round((s.slab_kb || 0) / 1024)}M`);
          }
          if (s.storage_total_mb) _setAdvTxt('advBenchStorage', `${Number(s.storage_pct || 0).toFixed(1)}%`);
          if (s.load1 != null) _setAdvTxt('advBenchLoad', `Load: ${Number(s.load1).toFixed(2)} / ${Number(s.load5 || 0).toFixed(2)}`);
          _setAdvTxt('advBenchTimer', `${elapsedS().toFixed(1)}s`);
          _renderAdvBenchChart();
        } catch (e) {}
      }, 500);

      const sleep = (ms) => new Promise((res, rej) => {
        const tm = setTimeout(res, ms);
        ac.signal.addEventListener('abort', () => { clearTimeout(tm); rej(new DOMException('Aborted', 'AbortError')); }, { once: true });
      });
      const probePing = async (tag) => {
        const t0 = performance.now();
        const r = await apiFetch('/api/bench/ping?' + tag, { signal: ac.signal });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        await r.text();
        return performance.now() - t0;
      };

      try {
        // Prime telemetry baseline before Phase 1
        try { await apiFetch('/api/bench/telemetry', { signal: ac.signal }); } catch (e) {}

        // ---- PHASE 1: Warmup & Idle RTT + RFC 3550 Jitter ----
        const idleBand = { t0: elapsedS(), t1: null, lbl: 'IDLE', fill: '#f59e0b' };
        S._advBenchPhaseBands.push(idleBand);
        setProg(4, `Phase 1/4: Warming TLS/ARP (${cfg.warmup} probes)...`);
        for (let i = 0; i < cfg.warmup; i++) {
          try { await probePing('w=' + i); } catch (e) { if (ac.signal.aborted) throw e; }
          await sleep(60);
        }
        const idleRtts = [];
        let idleLoss = 0;
        let rfcJ = 0;
        const deltas = [];
        for (let i = 0; i < cfg.idleN; i++) {
          if (ac.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          try {
            const dt = await probePing('i=' + i);
            idleRtts.push(dt);
            if (idleRtts.length > 1) {
              const d = Math.abs(dt - idleRtts[idleRtts.length - 2]);
              deltas.push(d);
              rfcJ += (d - rfcJ) / 16; // RFC 3550 smoothed interarrival jitter
            }
            pushPt({ ping: dt });
          } catch (e) {
            if (ac.signal.aborted) throw e;
            idleLoss++;
          }
          setProg(6 + Math.round(((i + 1) / cfg.idleN) * 14), `Phase 1/4: Baseline Ping ${i + 1}/${cfg.idleN}...`);
          await sleep(75);
        }
        idleBand.t1 = elapsedS();
        const idleSt = _advStats(idleRtts);
        const lossPct = Math.round((idleLoss / cfg.idleN) * 1000) / 10;
        const deltaAvg = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
        _setAdvTxt('advBenchPing', `${idleSt.p50.toFixed(1)} ms`);
        _setAdvTxt('advBenchPingSub', `${idleSt.min.toFixed(1)} / ${idleSt.avg.toFixed(1)} / ${idleSt.max.toFixed(1)}`);
        _setAdvTxt('advBenchJitter', `${rfcJ.toFixed(2)} ms`);
        _setAdvTxt('advBenchLossSub', `Δ ${deltaAvg.toFixed(2)} · Loss: ${lossPct}%`);
        _renderAdvBenchChart();

        // ---- PHASE 2: Sustained 2-Stream Download + Simultaneous Loaded Ping ----
        const dlBand = { t0: elapsedS(), t1: null, lbl: 'DOWNLOAD', fill: '#10b981' };
        S._advBenchPhaseBands.push(dlBand);
        setProg(22, `Phase 2/4: Sustained Download (${cfg.streams} streams, ${cfg.dlS}s) + Loaded Ping...`);
        const dlPhaseT0 = performance.now();
        let dlTotalBytes = 0;
        const dlBuckets = [];
        let dlBucketT = dlPhaseT0, dlBucketB = 0;
        const dlLoadedRtts = [];
        let dlActive = true;

        dlTicker = setInterval(() => {
          const now = performance.now();
          const dt = now - dlBucketT;
          if (dt < 200) return;
          const mbps = ((dlTotalBytes - dlBucketB) * 8) / (dt * 1000);
          dlBucketT = now; dlBucketB = dlTotalBytes;
          const sinceStart = now - dlPhaseT0;
          if (sinceStart >= cfg.warmupSkipMs && mbps > 0) dlBuckets.push(mbps);
          pushPt({ dl: mbps });
          _setAdvTxt('advBenchDl', mbps.toFixed(1));
          const pct = Math.min(1, sinceStart / (cfg.dlS * 1000));
          setProg(22 + Math.round(pct * 32), `Phase 2/4: Download ${(sinceStart / 1000).toFixed(1)}/${cfg.dlS}s · ${(dlTotalBytes / 1048576).toFixed(1)} MB`);
          _renderAdvBenchChart();
        }, 250);

        const dlPingLoop = (async () => {
          let pi = 0;
          await sleep(800);
          while (dlActive && !ac.signal.aborted) {
            try {
              const dt = await probePing('dl=' + (pi++));
              dlLoadedRtts.push(dt);
              pushPt({ ping: dt });
            } catch (e) { if (ac.signal.aborted) break; }
            try { await sleep(350); } catch (e) { break; }
          }
        })();

        const dlStream = async (idx) => {
          const r = await apiFetch(`/api/bench/download?seconds=${cfg.dlS}&s=${idx}`, { signal: ac.signal });
          if (!r.ok) return;
          const reader = r.body && r.body.getReader ? r.body.getReader() : null;
          if (reader) {
            while (!ac.signal.aborted) {
              const { done, value } = await reader.read();
              if (done) break;
              dlTotalBytes += value.byteLength;
            }
          } else {
            const b = await r.arrayBuffer();
            dlTotalBytes += b.byteLength;
          }
        };
        await Promise.all(Array.from({ length: cfg.streams }, (_, i) => dlStream(i)));
        dlActive = false;
        clearInterval(dlTicker);
        await dlPingLoop;
        dlBand.t1 = elapsedS();
        const dlSt = _advStats(dlBuckets.length ? dlBuckets : [(dlTotalBytes * 8) / (Math.max(1, performance.now() - dlPhaseT0) * 1000)]);
        _setAdvTxt('advBenchDl', `${dlSt.p90.toFixed(1)} Mbps`);
        _setAdvTxt('advBenchDlSub', `${dlSt.min.toFixed(0)} / ${dlSt.avg.toFixed(0)} / ${dlSt.max.toFixed(0)} · ${Math.max(0, 100 - dlSt.cv).toFixed(0)}%`);

        // Brief settle between DL and UL
        await sleep(500);

        // ---- PHASE 3: Sustained 2-Stream Upload + Simultaneous Loaded Ping ----
        const ulBand = { t0: elapsedS(), t1: null, lbl: 'UPLOAD', fill: '#0ea5e9' };
        S._advBenchPhaseBands.push(ulBand);
        setProg(56, `Phase 3/4: Sustained Upload (${cfg.streams} streams, ${cfg.ulS}s) + Loaded Ping...`);
        const ulPhaseT0 = performance.now();
        const ulDeadline = ulPhaseT0 + cfg.ulS * 1000;
        const ulChunkSize = dlSt.p90 > 180 ? 2 * 1024 * 1024 : (dlSt.p90 > 40 ? 1024 * 1024 : 512 * 1024);
        const ulReusable = _makeNonCompBuf(ulChunkSize);
        const ulBlob = new Blob([ulReusable], { type: 'application/octet-stream' });
        let ulTotalBytes = 0;
        const ulBuckets = [];
        let ulBucketT = ulPhaseT0, ulBucketB = 0;
        const ulLoadedRtts = [];
        let ulActive = true;

        ulTicker = setInterval(() => {
          const now = performance.now();
          const dt = now - ulBucketT;
          if (dt < 200) return;
          const mbps = ((ulTotalBytes - ulBucketB) * 8) / (dt * 1000);
          ulBucketT = now; ulBucketB = ulTotalBytes;
          const sinceStart = now - ulPhaseT0;
          if (sinceStart >= cfg.warmupSkipMs && mbps > 0) ulBuckets.push(mbps);
          pushPt({ ul: mbps });
          _setAdvTxt('advBenchUl', mbps.toFixed(1));
          const pct = Math.min(1, sinceStart / (cfg.ulS * 1000));
          setProg(56 + Math.round(pct * 32), `Phase 3/4: Upload ${(sinceStart / 1000).toFixed(1)}/${cfg.ulS}s · ${(ulTotalBytes / 1048576).toFixed(1)} MB`);
          _renderAdvBenchChart();
        }, 250);

        const ulPingLoop = (async () => {
          let pi = 0;
          await sleep(800);
          while (ulActive && !ac.signal.aborted) {
            try {
              const dt = await probePing('ul=' + (pi++));
              ulLoadedRtts.push(dt);
              pushPt({ ping: dt });
            } catch (e) { if (ac.signal.aborted) break; }
            try { await sleep(350); } catch (e) { break; }
          }
        })();

        const tok = (() => { try { return localStorage.getItem('maxnet_token') || ''; } catch (e) { return ''; } })();
        const sendOneUlChunk = (idx) => new Promise((resolve) => {
          if (ac.signal.aborted || performance.now() >= ulDeadline) return resolve();
          const xhr = new XMLHttpRequest();
          S._advBenchXhrs.push(xhr);
          let lastLoaded = 0;
          xhr.open('POST', `/api/bench/upload?s=${idx}&t=${Date.now()}`, true);
          xhr.withCredentials = true;
          xhr.setRequestHeader('Content-Type', 'application/octet-stream');
          if (tok) xhr.setRequestHeader('Authorization', 'Bearer ' + tok);
          xhr.upload.onprogress = (ev) => {
            if (ev.loaded > lastLoaded) {
              ulTotalBytes += (ev.loaded - lastLoaded);
              lastLoaded = ev.loaded;
            }
          };
          const done = () => {
            const k = S._advBenchXhrs.indexOf(xhr);
            if (k >= 0) S._advBenchXhrs.splice(k, 1);
            resolve();
          };
          xhr.onload = done;
          xhr.onerror = done;
          xhr.onabort = done;
          xhr.send(ulBlob);
        });
        const ulWorker = async (idx) => {
          while (!ac.signal.aborted && performance.now() < ulDeadline) {
            await sendOneUlChunk(idx);
          }
        };
        await Promise.all(Array.from({ length: cfg.streams }, (_, i) => ulWorker(i)));
        ulActive = false;
        clearInterval(ulTicker);
        await ulPingLoop;
        ulBand.t1 = elapsedS();
        const ulSt = _advStats(ulBuckets.length ? ulBuckets : [(ulTotalBytes * 8) / (Math.max(1, performance.now() - ulPhaseT0) * 1000)]);
        _setAdvTxt('advBenchUl', `${ulSt.p90.toFixed(1)} Mbps`);
        _setAdvTxt('advBenchUlSub', `${ulSt.min.toFixed(0)} / ${ulSt.avg.toFixed(0)} / ${ulSt.max.toFixed(0)} · ${Math.max(0, 100 - ulSt.cv).toFixed(0)}%`);

        // ---- PHASE 4: Cooldown Recovery & Stability Sub-Windows ----
        const coolBand = { t0: elapsedS(), t1: null, lbl: 'COOL', fill: '#8b5cf6' };
        S._advBenchPhaseBands.push(coolBand);
        setProg(90, `Phase 4/4: Measuring queue recovery (${cfg.coolS}s)...`);
        const coolRtts = [];
        const coolSteps = Math.max(4, cfg.coolS * 2);
        for (let i = 0; i < coolSteps; i++) {
          try {
            const dt = await probePing('cool=' + i);
            coolRtts.push(dt);
            pushPt({ ping: dt });
          } catch (e) { if (ac.signal.aborted) throw e; }
          setProg(90 + Math.round(((i + 1) / coolSteps) * 10), `Phase 4/4: Recovery probe ${i + 1}/${coolSteps}...`);
          await sleep(450);
        }
        coolBand.t1 = elapsedS();

        // Loaded delta statistics (Waveform methodology: DL & UL medians)
        const dlDeltas = dlLoadedRtts.map(v => Math.max(0, v - idleSt.p50));
        const ulDeltas = ulLoadedRtts.map(v => Math.max(0, v - idleSt.p50));
        const dlDSt = _advStats(dlDeltas.length ? dlDeltas : [0]);
        const ulDSt = _advStats(ulDeltas.length ? ulDeltas : [0]);
        const combinedLoadedRtt = [...dlLoadedRtts, ...ulLoadedRtts];
        const loadedMedRtt = combinedLoadedRtt.length ? _advStats(combinedLoadedRtt).p50 : idleSt.p50;
        const rpm = loadedMedRtt > 0 ? Math.round(60000 / loadedMedRtt) : 0;
        const bloatMed = (dlDSt.p50 + ulDSt.p50) / 2;
        const bloatGrade = _advBloatGrade(Math.max(dlDSt.p50, ulDSt.p50));

        const cpuSt = _advStats(cpuSamples);
        const sirqSt = _advStats(sirqSamples);
        const ramSt = _advStats(ramSamples);
        const storSt = _advStats(storSamples);
        const avgCv = (dlSt.cv + ulSt.cv) / 2;

        // Compute Min / Avg / Max score across 3 steady-state sub-windows (early, mid, late)
        const split3 = (arr) => {
          if (arr.length < 3) return [arr, arr, arr];
          const k = Math.max(1, Math.floor(arr.length / 3));
          return [arr.slice(0, k), arr.slice(k, 2 * k), arr.slice(2 * k)];
        };
        const d3 = split3(dlBuckets), u3 = split3(ulBuckets);
        const winScores = [0, 1, 2].map(i => {
          const wDl = _advStats(d3[i].length ? d3[i] : dlBuckets).p90;
          const wUl = _advStats(u3[i].length ? u3[i] : ulBuckets).p90;
          return _advScoreCalc(wDl, wUl, idleSt.p50, rfcJ, bloatMed, lossPct, avgCv, cpuSt.avg);
        });
        const overallScore = _advScoreCalc(dlSt.p90, ulSt.p90, idleSt.p50, rfcJ, bloatMed, lossPct, avgCv, cpuSt.avg);
        const scMin = Math.min(overallScore, ...winScores);
        const scMax = Math.max(overallScore, ...winScores);

        _setAdvTxt('advBenchScore', String(overallScore));
        _setAdvTxt('advBenchGradeLbl', `GRADE ${bloatGrade.grade}`);
        _setAdvTxt('advBenchScoreMmm', `Score: ${scMin} / ${overallScore} / ${scMax}`);
        _setAdvTxt('advBenchBloat', `${bloatGrade.grade} · +${bloatMed.toFixed(1)} ms`);
        _setAdvTxt('advBenchBloatSub', `DL +${dlDSt.p50.toFixed(0)} / UL +${ulDSt.p50.toFixed(0)} · ${rpm} RPM`);
        _setAdvTxt('advBenchCpu', `${cpuSt.avg.toFixed(1)}% / ${sirqSt.avg.toFixed(1)}%`);
        if (lastSys) {
          _setAdvTxt('advBenchRam', `${ramSt.avg.toFixed(1)}%`);
          _setAdvTxt('advBenchSlabSub', `${Math.round((lastSys.mem_avail_kb || 0) / 1024)}M free · ${Math.round((lastSys.slab_kb || 0) / 1024)}M`);
          _setAdvTxt('advBenchStorage', `${storSt.avg.toFixed(1)}%`);
        }

        _renderAdvBenchTable([
          ['Download (Mbps)', dlSt.min.toFixed(1), dlSt.avg.toFixed(1), dlSt.max.toFixed(1)],
          ['Upload (Mbps)', ulSt.min.toFixed(1), ulSt.avg.toFixed(1), ulSt.max.toFixed(1)],
          ['Idle Ping (ms)', idleSt.min.toFixed(1), idleSt.avg.toFixed(1), idleSt.max.toFixed(1)],
          ['Jitter RFC3550 (ms)', rfcJ.toFixed(2), deltaAvg.toFixed(2), deltas.length ? Math.max(...deltas).toFixed(2) : '0.00'],
          ['DL Loaded Δ (ms)', dlDSt.min.toFixed(1), dlDSt.avg.toFixed(1), dlDSt.max.toFixed(1)],
          ['UL Loaded Δ (ms)', ulDSt.min.toFixed(1), ulDSt.avg.toFixed(1), ulDSt.max.toFixed(1)],
          ['CPU Load (%)', cpuSt.min.toFixed(1), cpuSt.avg.toFixed(1), cpuSt.max.toFixed(1)],
          ['SoftIRQ (%)', sirqSt.min.toFixed(1), sirqSt.avg.toFixed(1), sirqSt.max.toFixed(1)],
          ['RAM Used (%)', ramSt.min.toFixed(1), ramSt.avg.toFixed(1), ramSt.max.toFixed(1)],
          ['Storage Used (%)', storSt.min.toFixed(1), storSt.avg.toFixed(1), storSt.max.toFixed(1)],
          ['Score (Min/Avg/Max)', String(scMin), String(overallScore), String(scMax)]
        ]);

        // Persist last 5 runs for repeatability tracking
        try {
          const hist = _loadAdvBenchHistory();
          const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          hist.unshift({ ts: nowStr, mode: isDeep ? 'Deep' : 'Std', dl: dlSt.p90, ul: ulSt.p90, grade: bloatGrade.grade, score: overallScore });
          localStorage.setItem(S._ADV_HIST_KEY, JSON.stringify(hist.slice(0, 5)));
          _renderAdvBenchHistory();
        } catch (e) {}

        _renderAdvBenchChart();
        setProg(100, `Done in ${elapsedS().toFixed(1)}s · ↓${dlSt.p90.toFixed(1)} ↑${ulSt.p90.toFixed(1)} Mbps · Bloat ${bloatGrade.grade} · ${rpm} RPM`);
        showToast(`Benchmark complete: ${overallScore}/100 (Grade ${bloatGrade.grade})`, 'success');
      } catch (e) {
        if (e && e.name === 'AbortError') {
          setProg(0, 'Benchmark stopped by user.');
          showToast('Benchmark stopped', 'info');
        } else {
          setProg(0, 'Benchmark failed: ' + (e && e.message ? e.message : String(e)));
          showToast('Benchmark error: ' + (e && e.message ? e.message : String(e)), 'error');
        }
      } finally {
        telemAlive = false;
        clearInterval(telemTimer);
        if (dlTicker) clearInterval(dlTicker);
        if (ulTicker) clearInterval(ulTicker);
        for (const x of S._advBenchXhrs) { try { x.abort(); } catch (e) {} }
        S._advBenchXhrs = [];
        S._advBenchAbort = null;
        S._advBenchRunning = false;
        if (btn) { btn.disabled = false; btn.textContent = 'Run Again'; btn.classList.remove('is-stop'); }
      }
    }

export function switchDiagTool(tool) {
      if (S.isDiagRunning) stopDiagExecution();
      S.currentDiagTool = tool;

      // Update nav tabs
      document.querySelectorAll('.diag-nav-tab').forEach(btn => {
        const isCur = btn.getAttribute('data-tool') === tool;
        btn.classList.toggle('active', isCur);
        btn.style.background = '';
        btn.style.color = '';
      });

      // Show matching config sub-panel
      const panels = {
        ping: 'diagConfigPing',
        route: 'diagConfigRoute',
        ports: 'diagConfigPorts',
        whois: 'diagConfigWhois',
        dns: 'diagConfigDns'
      };

      Object.entries(panels).forEach(([k, id]) => {
        const el = document.getElementById(id);
        if (el) el.style.display = (k === tool) ? 'block' : 'none';
      });

      // Update default placeholder & target
      const targetInp = document.getElementById('diagTargetInput');
      if (targetInp) {
        if (tool === 'whois' && (targetInp.value === '1.1.1.1' || !targetInp.value)) {
          targetInp.value = 'google.com';
        } else if (tool === 'dns' && (targetInp.value === '1.1.1.1' || !targetInp.value)) {
          targetInp.value = 'cloudflare.com';
        }
      }
    }

export function setPortScanMode(mode) {
      S.currentPortScanMode = mode;
      const btnCommon = document.getElementById('btnPortModeCommon');
      const btnAll = document.getElementById('btnPortModeAll');
      const commonBox = document.getElementById('diagPortsCommonBox');

      if (btnCommon && btnAll) {
        btnCommon.classList.toggle('active', mode === 'common');
        btnAll.classList.toggle('active', mode === 'all');
        btnCommon.style.background = '';
        btnCommon.style.color = '';
        btnAll.style.background = '';
        btnAll.style.color = '';
      }
      if (commonBox) {
        commonBox.style.display = (mode === 'common') ? 'block' : 'none';
      }
    }

export function resetDefaultPorts() {
      const inp = document.getElementById('diagPortsListInput');
      if (inp) inp.value = S.DEFAULT_COMMON_PORTS;
    }

export function setDnsQueryType(type) {
      S.currentDnsType = type;
      document.querySelectorAll('#diagDnsTypesBar .dns-type-pill').forEach(btn => {
        const isCur = btn.textContent.trim() === type;
        btn.classList.toggle('active', isCur);
        btn.style.background = '';
        btn.style.color = '';
      });
    }

export function clearDiagResults() {
      const list = document.getElementById('diagResultsList');
      if (list) list.innerHTML = '';
      const container = document.getElementById('diagResultsContainer');
      if (container) container.style.display = 'none';
    }

export function toggleDiagExecution() {
      if (S.isDiagRunning) {
        stopDiagExecution();
      } else {
        startDiagExecution();
      }
    }

export function stopDiagExecution() {
      const wasRunning = S.isDiagRunning || !!S.diagAbortController || !!S.diagPingTimer;
      S.isDiagRunning = false;
      if (S.diagPingTimer) {
        clearTimeout(S.diagPingTimer);
        S.diagPingTimer = null;
      }
      if (S.diagAbortController) {
        try { S.diagAbortController.abort(); } catch (e) {}
        S.diagAbortController = null;
      }
      if (wasRunning) {
        apiFetch('/cgi-bin/diagnostics?tool=stop', { method: 'POST', keepalive: true }).catch(() => {});
      }
      const btn = document.getElementById('btnDiagStart');
      if (btn) {
        btn.textContent = 'START';
        btn.style.background = 'linear-gradient(135deg, #0284c7, #0369a1)';
      }
      const btnOutStop = document.getElementById('btnDiagOutputStop');
      if (btnOutStop) {
        btnOutStop.textContent = 'RE-RUN';
        btnOutStop.style.background = 'linear-gradient(135deg, #0284c7, #0369a1)';
      }
      const outBadge = document.getElementById('diagOutputStatusBadge');
      if (outBadge) { outBadge.textContent = 'STOPPED'; outBadge.className = 'card-badge amber'; }
    }

export function downloadActiveSupportReport() {
      if (!S._activeSupportReport || !S._activeSupportReport.content) return;
      const blob = new Blob([S._activeSupportReport.content], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = S._activeSupportReport.filename || 'maxnet-support-report.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      if (typeof showToast === 'function') showToast('Support report downloaded', 'success');
    }

export async function shareActiveSupportReport() {
      if (!S._activeSupportReport || !S._activeSupportReport.content) return;
      const fname = S._activeSupportReport.filename || 'maxnet-support-report.txt';
      try {
        const file = new File([S._activeSupportReport.content], fname, { type: 'text/plain' });
        if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
          await navigator.share({ title: 'MAXNET Support Report', text: fname, files: [file] });
          return;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
      if (typeof copyTextToClipboard === 'function') {
        copyTextToClipboard(S._activeSupportReport.content, 'Report text copied to clipboard for sharing');
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(S._activeSupportReport.content).catch(() => {});
        if (typeof showToast === 'function') showToast('Report copied to clipboard', 'success');
      }
    }

export function discardActiveSupportReport() {
      S._activeSupportReport = null;
      closeSettingModal();
    }

export function setSupportProblemFormExpanded(expanded) {
      S._supportFormExpanded = !!expanded;
      const row = document.getElementById('supportFormToggleRow');
      const wrap = document.getElementById('supportFormGroupWrap');
      if (row) row.setAttribute('aria-expanded', S._supportFormExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._supportFormExpanded);
    }

export function toggleSupportProblemForm() {
      setSupportProblemFormExpanded(!S._supportFormExpanded);
    }

export function buildSupportProblemFooter() {
      const area = (document.getElementById('supIssueArea')?.value || '').trim();
      const freq = (document.getElementById('supIssueFreq')?.value || '').trim();
      const title = (document.getElementById('supIssueTitle')?.value || '').trim();
      const desc = (document.getElementById('supIssueDesc')?.value || '').trim();
      const hasUserIssue = !!(title || desc);
      const lines = [
        '',
        '--- [13] WEBUI CLIENT API TRACE (LAST 50 CALLS, RAM ONLY) ---'
      ];
      const clientTrace = Array.isArray(window._mnApiClientTrace) ? window._mnApiClientTrace : [];
      if (clientTrace.length) {
        clientTrace.forEach(l => lines.push(l));
      } else {
        lines.push('No client-side API calls recorded in this session.');
      }
      lines.push('');
      lines.push('========================================================================');
      if (hasUserIssue) {
        lines.push(`Issue Area : ${area || 'Not specified'}`);
        lines.push(`Frequency  : ${freq || 'Not specified'}`);
        if (title) lines.push(`Summary    : ${title}`);
        if (desc) {
          lines.push('Details    :');
          lines.push(desc);
        }
        lines.push('');
      }
      lines.push('Think deeply and cross-check every section of this MaxNet OS report (user issue, 3-boot trace, power-outage history, DMA/slab/ZRAM memory, top RSS processes, network/IPv4/IPv6/USB/Wi-Fi, kernel dmesg, system logs, and server+client WebUI API traces).');
      lines.push('Output rules (STRICT):');
      lines.push('- Do NOT write long essays, intros, or walls of text.');
      lines.push('- Return ONLY a prioritized numbered list of exact root-cause issues and fixes:');
      lines.push('1. Issue : <1 crisp line with exact log evidence/value>');
      lines.push('   Fix   : <1 crisp line with exact safe fix or command>');
      lines.push('2. Issue : ...');
      lines.push('   Fix   : ...');
      lines.push('- Cover the user\'s reported issue FIRST, then any hidden critical risk (low DMA RAM, high SUnreclaim slab, crash loops, API failures, USB/power drops, thermal spikes).');
      lines.push('- Strictly evidence-only. Never guess or invent logs.');
      lines.push('========================================================================');
      return lines.join('\n');
    }

export function applySupportProblemFooter(rawReport) {
      if (!rawReport || !rawReport.content) return rawReport;
      const base = rawReport.content
        .split('\n--- [13] WEBUI CLIENT API TRACE')[0];
      const merged = base + buildSupportProblemFooter();
      return {
        filename: rawReport.filename || 'maxnet-report.txt',
        content: merged,
        size_bytes: merged.length
      };
    }

export function canShareSupportReportFile() {
      try {
        if (!navigator.share || !navigator.canShare || typeof File !== 'function') return false;
        const probe = new File(['ok'], 'maxnet-probe.txt', { type: 'text/plain' });
        return !!navigator.canShare({ files: [probe] });
      } catch (e) {
        return false;
      }
    }

export function updateSupportReportShareVisibility() {
      const btn = document.getElementById('btnShareSupportReport');
      if (!btn) return;
      btn.style.display = canShareSupportReportFile() ? 'inline-flex' : 'none';
    }

export function prefetchSupportReportForShare() {
      if (S._activeSupportReport && S._activeSupportReport.content) return Promise.resolve(S._activeSupportReport);
      if (S._supportReportPrefetchInflight) return S._supportReportPrefetchInflight;
      S._supportReportPrefetchInflight = apiFetch('/cgi-bin/diagnostics?tool=support_report')
        .then(r => r.json())
        .then(data => {
          if (data && data.status === 'ok' && data.content) {
            S._activeSupportReport = {
              filename: data.filename || 'maxnet-report.txt',
              content: data.content,
              size_bytes: Number(data.size_bytes || data.content.length || 0)
            };
            return S._activeSupportReport;
          }
          throw new Error((data && data.message) || 'Failed to generate report');
        })
        .catch(() => null)
        .finally(() => { S._supportReportPrefetchInflight = null; });
      return S._supportReportPrefetchInflight;
    }

export function openShareReadySheet(report) {
      let ov = document.getElementById('mnShareReadyOverlay');
      if (ov) ov.remove();
      ov = document.createElement('div');
      ov.id = 'mnShareReadyOverlay';
      ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;padding:18px;backdrop-filter:blur(4px);';
      const kb = Math.max(1, Math.round((report.size_bytes || report.content.length || 0) / 1024));
      ov.innerHTML = `
        <div style="width:100%;max-width:340px;background:var(--card-bg,#0f172a);border:1px solid var(--border-main,rgba(255,255,255,0.12));border-radius:18px;padding:18px;box-shadow:0 18px 48px rgba(0,0,0,0.45);display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="snc-icon-box" style="color:#10b981;width:36px;height:36px;min-width:36px;">
              <svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            </div>
            <div style="min-width:0;flex:1;">
              <div style="font-size:14.5px;font-weight:700;color:var(--text-main);">Report Ready</div>
              <div style="font-size:11.5px;color:var(--text-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(report.filename)} &bull; ${kb} KB</div>
            </div>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="mn-btn" id="mnShareReadyCloseBtn" style="flex:1;">Close</button>
            <button type="button" class="mn-btn" id="mnShareReadyDlBtn" style="flex:1;">Download</button>
            <button type="button" class="mn-btn mn-btn-primary" id="mnShareReadyGoBtn" style="flex:1.2;">Share</button>
          </div>
        </div>
      `;
      document.body.appendChild(ov);
      ov.addEventListener('click', (ev) => { if (ev.target === ov) ov.remove(); });
      document.getElementById('mnShareReadyCloseBtn').onclick = () => ov.remove();
      document.getElementById('mnShareReadyDlBtn').onclick = () => {
        ov.remove();
        downloadActiveSupportReport();
      };
      document.getElementById('mnShareReadyGoBtn').onclick = () => {
        const f = new File([report.content], report.filename || 'maxnet-report.txt', { type: 'text/plain' });
        ov.remove();
        const fallbackCopy = (err) => {
          if (err && err.name === 'AbortError') return;
          if (typeof copyTextToClipboard === 'function') {
            copyTextToClipboard(report.content, 'Browser blocked file share — report copied!');
          } else if (navigator.clipboard) {
            navigator.clipboard.writeText(report.content).then(
              () => showToast('Browser blocked file share — report copied!', 'success'),
              () => showToast(`Share blocked: ${(err && err.name) || 'Unsupported'}`, 'warning')
            );
          } else {
            showToast(`Share blocked: ${(err && err.name) || 'Unsupported'}`, 'warning');
          }
        };
        try {
          if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [f] }))) {
            navigator.share({ title: 'MAXNET Support Report', files: [f] }).catch(fallbackCopy);
          } else if (navigator.share) {
            navigator.share({ title: 'MAXNET Support Report', text: report.content.slice(0, 12000) }).catch(fallbackCopy);
          } else {
            fallbackCopy(null);
          }
        } catch (err) {
          fallbackCopy(err);
        }
      };
    }

export function validateSupportProblemForm() {
      const titleEl = document.getElementById('supIssueTitle');
      const descEl = document.getElementById('supIssueDesc');
      const title = (titleEl?.value || '').trim();
      const desc = (descEl?.value || '').trim();
      if (!title || !desc) {
        if (typeof setSupportProblemFormExpanded === 'function') setSupportProblemFormExpanded(true);
        if (typeof showToast === 'function') {
          showToast(!title ? 'Please enter a short problem summary first' : 'Please describe what happened first', 'warning');
        }
        try { (!title ? titleEl : descEl)?.focus(); } catch (e) {}
        return false;
      }
      return true;
    }

export async function shareSupportReport() {
      if (!validateSupportProblemForm()) return;
      const btn = document.getElementById('btnShareSupportReport');
      const prevHtml = btn ? btn.innerHTML : '';

      // Fast path: report already cached -> open native share synchronously inside gesture (works on Chrome!)
      if (S._activeSupportReport && S._activeSupportReport.content) {
        const finalReport = applySupportProblemFooter(S._activeSupportReport);
        S._activeSupportReport = finalReport;
        try {
          const fname = finalReport.filename || 'maxnet-report.txt';
          const fileObj = new File([finalReport.content], fname, { type: 'text/plain' });
          if (navigator.canShare && navigator.canShare({ files: [fileObj] })) {
            await navigator.share({ title: 'MaxNet Diagnostic Report', files: [fileObj] });
            return;
          }
          if (navigator.share) {
            await navigator.share({ title: 'MaxNet Diagnostic Report', text: finalReport.content.slice(0, 12000) });
            return;
          }
          await navigator.clipboard?.writeText(finalReport.content);
          if (typeof showToast === 'function') showToast('Report copied to clipboard', 'success');
        } catch (e) {
          if (e && e.name !== 'AbortError') openShareReadySheet(finalReport);
        }
        return;
      }

      // Prepare report with spinner, then try direct share; if Chrome blocks post-async gesture, show clean 1-tap Share sheet
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<svg viewBox="0 0 24 24" style="width:15px; height:15px; fill:none; stroke:currentColor; stroke-width:2.2; animation:spin 0.8s linear infinite;"><circle cx="12" cy="12" r="9" stroke-dasharray="40 20"/></svg>';
      }
      try {
        const rawReport = await prefetchSupportReportForShare();
        if (!rawReport || !rawReport.content) throw new Error('Failed to generate report');
        const report = applySupportProblemFooter(rawReport);
        S._activeSupportReport = report;
        const fname = report.filename || 'maxnet-report.txt';
        const fileObj = new File([report.content], fname, { type: 'text/plain' });
        try {
          if (navigator.canShare && navigator.canShare({ files: [fileObj] })) {
            await navigator.share({ title: 'MaxNet Diagnostic Report', files: [fileObj] });
            return;
          }
        } catch (shareErr) {
          if (shareErr && shareErr.name === 'AbortError') return;
          openShareReadySheet(report);
          return;
        }
        openShareReadySheet(report);
      } catch (e) {
        if (typeof showToast === 'function') showToast(`Report failed: ${e.message}`, 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          if (prevHtml) btn.innerHTML = prevHtml;
        }
      }
    }

export async function generateSupportReport() {
      if (!validateSupportProblemForm()) return;
      const btn = document.getElementById('btnGenerateSupportReport');
      const prevHtml = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<svg viewBox="0 0 24 24" style="width:15px; height:15px; fill:none; stroke:currentColor; stroke-width:2.2; animation:spin 0.8s linear infinite;"><circle cx="12" cy="12" r="9" stroke-dasharray="40 20"/></svg>';
      }
      try {
        const res = await apiFetch('/cgi-bin/diagnostics?tool=support_report');
        const data = await res.json();
        if (!data || data.status !== 'ok' || !data.content) {
          throw new Error((data && data.message) || 'Failed to generate report');
        }
        S._activeSupportReport = applySupportProblemFooter({
          filename: data.filename || 'maxnet-report.txt',
          content: data.content,
          size_bytes: Number(data.size_bytes || data.content.length || 0)
        });
        downloadActiveSupportReport();
      } catch (e) {
        if (typeof showToast === 'function') showToast(`Report failed: ${e.message}`, 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          if (prevHtml) btn.innerHTML = prevHtml;
        }
      }
    }

export async function startDiagExecution() {
      const target = (document.getElementById('diagTargetInput').value || '').trim();
      if (!target) {
        showToast('Please enter a Domain Name or IP Address.', 'warning');
        return;
      }

      if (S.diagAbortController) {
        try { S.diagAbortController.abort(); } catch (e) {}
      }
      S.diagAbortController = new AbortController();
      S.isDiagRunning = true;
      const btn = document.getElementById('btnDiagStart');
      if (btn) {
        btn.textContent = 'STOP';
        btn.style.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
      }
      const btnOutStop = document.getElementById('btnDiagOutputStop');
      if (btnOutStop) {
        btnOutStop.textContent = 'STOP';
        btnOutStop.style.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
      }

      const outBadge = document.getElementById('diagOutputStatusBadge');
      if (outBadge) { outBadge.textContent = 'RUNNING'; outBadge.className = 'card-badge sky'; }

      const outSub = document.getElementById('diagOutputTargetSubtitle');
      if (outSub) outSub.textContent = `Target: ${target} (${S.currentDiagTool.toUpperCase()})`;

      const titleEl = document.getElementById('diagResultTitle');
      if (titleEl) titleEl.textContent = `${S.currentDiagTool.toUpperCase()} RESULTS: ${target}`;

      const container = document.getElementById('diagResultsContainer');
      if (container) container.style.display = 'block';

      // Transition immediately to the new dedicated Diagnostic Output page!
      if (typeof openSettingPage === 'function') {
        openSettingPage('acc-diag-output');
      }

      const resultsList = document.getElementById('diagResultsList');

      if (S.currentDiagTool === 'ping') {
        S.diagPingSeq = 0;
        if (resultsList) resultsList.innerHTML = '';
        executeNextPing();
      } else if (S.currentDiagTool === 'route') {
        executeTraceroute(target);
      } else if (S.currentDiagTool === 'ports') {
        executePortScan(target);
      } else if (S.currentDiagTool === 'whois') {
        executeWhois(target);
      } else if (S.currentDiagTool === 'dns') {
        executeDnsQuery(target);
      }
    }

export async function executeNextPing() {
      if (!S.isDiagRunning || S.currentDiagTool !== 'ping') return;

      const target = (document.getElementById('diagTargetInput').value || '1.1.1.1').trim();
      const delaySec = parseFloat(document.getElementById('diagPingDelay').value) || 1.0;
      const payloadSize = parseInt(document.getElementById('diagPingSize').value, 10) || 56;
      const isIpv6 = !!document.getElementById('diagPingIpv6').checked;

      S.diagPingSeq++;
      const currentSeq = S.diagPingSeq;

      try {
        const url = `/cgi-bin/diagnostics?tool=ping&target=${encodeURIComponent(target)}&size=${payloadSize}&seq=${currentSeq}&ipv6=${isIpv6}`;
        const res = await fetch(url, { signal: S.diagAbortController ? S.diagAbortController.signal : undefined });
        const data = await res.json();

        if (!S.isDiagRunning) return;

        const resultsList = document.getElementById('diagResultsList');
        if (resultsList) {
          const success = !!data.success;
          const timeMs = data.time_ms;
          const ttl = data.ttl;
          const ip = data.ip || target;

          const row = document.createElement('div');
          row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:8px 12px; background:var(--card-inner, #161822); border:1px solid rgba(255,255,255,0.06); border-radius:8px; font-family:var(--font-mono); font-size:11.5px; animation:fadeIn 0.2s ease;';
          row.innerHTML = `
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="width:8px; height:8px; border-radius:50%; background:${success ? '#10b981' : '#ef4444'}; ${success ? 'box-shadow:0 0 6px rgba(16,185,129,0.8);' : ''}"></span>
              <span style="color:var(--text-dim); font-weight:700;">#${currentSeq}</span>
              <span style="color:var(--text-main); font-weight:600;">${escapeHtml(ip)}</span>
              <span style="color:var(--text-dim); font-size:10px;">${data.bytes || payloadSize} bytes</span>
            </div>
            <div style="display:flex; align-items:center; gap:12px;">
              <span style="color:${success ? '#38bdf8' : '#ef4444'}; font-weight:800;">${success ? timeMs + ' ms' : 'Request timeout'}</span>
              ${ttl > 0 ? `<span style="color:var(--text-dim); font-size:10px;">ttl=${ttl}</span>` : ''}
            </div>
          `;

          // NEWEST PING ALWAYS AT THE TOP!
          resultsList.insertBefore(row, resultsList.firstChild);
        }
      } catch (e) {
        console.error('Ping error', e);
      }

      if (S.isDiagRunning && S.currentDiagTool === 'ping') {
        S.diagPingTimer = setTimeout(executeNextPing, Math.max(200, delaySec * 1000));
      }
    }

export async function executeTraceroute(target) {
      const resultsList = document.getElementById('diagResultsList');
      if (resultsList) {
        resultsList.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-dim); font-family:var(--font-mono); font-size:12px;">Tracing route hops to ${escapeHtml(target)}...</div>`;
      }

      const maxDelay = parseFloat(document.getElementById('diagRouteMaxDelay').value) || 0.50;
      const isUdp = !!document.getElementById('diagRouteUdp').checked;
      const isIpv6 = !!document.getElementById('diagRouteIpv6').checked;

      try {
        const url = `/cgi-bin/diagnostics?tool=route&target=${encodeURIComponent(target)}&max_delay=${maxDelay}&udp=${isUdp}&ipv6=${isIpv6}`;
        const res = await fetch(url, { signal: S.diagAbortController ? S.diagAbortController.signal : undefined });
        const data = await res.json();
        const hops = data.hops || [];

        if (resultsList) {
          if (hops.length === 0) {
            resultsList.innerHTML = `<div style="padding:14px; text-align:center; color:var(--text-dim); font-family:var(--font-mono); font-size:11.5px;">No hops resolved or destination unreachable.</div>`;
          } else {
            let html = `
              <div style="width:100%; overflow-x:auto;">
                <table style="width:100%; border-collapse:collapse; font-family:var(--font-mono); font-size:11px; text-align:left;">
                  <thead>
                    <tr style="border-bottom:1px solid rgba(255,255,255,0.08); color:var(--text-dim);">
                      <th style="padding:6px 8px; width:45px;">Hop</th>
                      <th style="padding:6px 8px;">Hostname</th>
                      <th style="padding:6px 8px;">IP Address</th>
                      <th style="padding:6px 8px; text-align:right;">Latency</th>
                    </tr>
                  </thead>
                  <tbody>
            `;
            hops.forEach(h => {
              const isStar = h.host === '*' || h.ip === '*';
              html += `
                <tr style="border-bottom:1px solid rgba(255,255,255,0.04);">
                  <td style="padding:6px 8px; font-weight:700; color:var(--text-main);">#${h.hop}</td>
                  <td style="padding:6px 8px; color:${isStar ? 'var(--text-dim)' : 'var(--text-main)'};">${escapeHtml(h.host || '*')}</td>
                  <td style="padding:6px 8px; color:var(--text-dim);">${escapeHtml(h.ip || '*')}</td>
                  <td style="padding:6px 8px; text-align:right; font-weight:700; color:${isStar ? '#ef4444' : '#38bdf8'};">${isStar ? '*' : h.time_ms + ' ms'}</td>
                </tr>
              `;
            });
            html += `</tbody></table></div>`;
            resultsList.innerHTML = html;
          }
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        if (resultsList) resultsList.innerHTML = `<div style="color:#ef4444; padding:12px; font-size:12px;">Route query error: ${escapeHtml(e.message)}</div>`;
      } finally {
        stopDiagExecution();
      }
    }

export async function confirmOpenPortUrl(target, port) {
      const p = parseInt(port, 10);
      const isSsl = (p === 443 || p === 8443);
      const proto = isSsl ? 'https' : 'http';
      let host = target;
      if (host === '127.0.0.1' || host === 'localhost' || host === '0.0.0.0') {
        host = window.location.hostname;
      }
      const url = safeHttpUrl(`${proto}://${fmtUrlHost(host)}:${p}`);
      if (!url) return;
      const confirmed = await customConfirm(
        `Are you sure you want to navigate to port ${p}?\n\nTarget URL: ${url}`,
        'Open Service Port',
        'Open in New Tab',
        false
      );
      if (confirmed) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    }

export async function executePortScan(target) {
      const resultsList = document.getElementById('diagResultsList');
      const isAllMode = S.currentPortScanMode === 'all';
      const WEB_PORTS = new Set([80, 443, 8080, 8443, 7681, 3000, 5000, 5173, 8000, 8888, 9000, 9090]);
      const isIpv6 = !!document.getElementById('diagPortsIpv6')?.checked;
      const delayMs = Math.max(0, parseInt(document.getElementById('diagPortsMinDelay')?.value || '0', 10) || 0);

      let commonPorts = [];
      if (!isAllMode) {
        const inp = document.getElementById('diagPortsListInput');
        const raw = (inp && inp.value.trim()) ? inp.value.trim() : S.DEFAULT_COMMON_PORTS;
        const seen = new Set();
        raw.split(/[\s,]+/).forEach(tok => {
          const n = parseInt(tok, 10);
          if (Number.isInteger(n) && n >= 1 && n <= 65535 && !seen.has(n)) {
            seen.add(n);
            commonPorts.push(n);
          }
        });
        commonPorts.sort((a, b) => a - b);
        if (!commonPorts.length) commonPorts = [22, 53, 80, 443, 8080];
      }

      const totalPorts = isAllMode ? 65535 : commonPorts.length;
      const openMap = new Map();
      let scannedTotal = 0;
      const startedAt = Date.now();

      const buildCollapsedRows = (openSorted, spanStart, spanEnd, scannedSoFar, scanningDone) => {
        const out = [];
        const pushClosed = (a, b) => {
          if (a > b) return;
          const label = a === b ? `Port ${a}` : `Ports ${a}-${b}`;
          const spanCnt = b - a + 1;
          const sub = isAllMode
            ? (spanCnt === 1 ? 'Closed / unreachable' : `${spanCnt.toLocaleString()} closed ports`)
            : (spanCnt === 1 ? 'Closed / unreachable' : `No open ports between ${a} and ${b}`);
          out.push(`
            <div class="diag-port-range-row">
              <div style="display:flex; align-items:center; gap:10px;">
                <span style="width:8px; height:8px; border-radius:50%; background:var(--text-dim); opacity:0.55;"></span>
                <div>
                  <div style="font-weight:700; color:var(--text-muted); font-size:12px;">${label}</div>
                  <div style="font-size:10px; color:var(--text-dim);">${sub}</div>
                </div>
              </div>
              <span class="diag-port-badge is-closed">CLOSED</span>
            </div>
          `);
        };
        if (isAllMode) {
          let cursor = spanStart;
          for (const p of openSorted) {
            if (p.port > cursor) pushClosed(cursor, p.port - 1);
            const isWeb = WEB_PORTS.has(p.port);
            out.push(`
              <div class="setting-row-item" style="padding:10px 14px; background:var(--card-inner, #161822); border:1px solid rgba(16,185,129,0.35); border-radius:10px; display:flex; align-items:center; justify-content:space-between; font-family:var(--font-mono);">
                <div style="display:flex; align-items:center; gap:10px;">
                  <span style="width:8px; height:8px; border-radius:50%; background:#10b981; box-shadow:0 0 6px rgba(16,185,129,0.8);"></span>
                  <div>
                    <div style="font-weight:700; color:var(--text-main); font-size:12.5px;">Port ${p.port}</div>
                    <div style="font-size:10px; color:var(--text-dim);">${escapeHtml(p.service || 'TCP')}</div>
                  </div>
                </div>
                <div style="display:flex; align-items:center; gap:10px;">
                  <span class="diag-port-badge is-open">OPEN</span>
                  ${isWeb ? `<button type="button" class="round-action-btn" title="Open URL in new tab" data-target="${escapeHtml(target)}" data-port="${p.port}" onclick="confirmOpenPortUrl(this.dataset.target, Number(this.dataset.port))" style="width:30px; height:30px; min-width:30px; color:#38bdf8;"><svg viewBox="0 0 24 24" style="width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></button>` : ''}
                </div>
              </div>
            `);
            cursor = p.port + 1;
          }
          if (cursor <= scannedSoFar) pushClosed(cursor, scannedSoFar);
        } else {
          // Common mode: collapse ALL closed ports between two open ports into ONE range (e.g. Ports 23-138).
          let closedStart = null, closedEnd = null;
          const flush = () => {
            if (closedStart === null) return;
            pushClosed(closedStart, closedEnd);
            closedStart = null;
            closedEnd = null;
          };
          for (const pNum of commonPorts) {
            if (openMap.has(pNum)) {
              flush();
              const p = openMap.get(pNum);
              const isWeb = WEB_PORTS.has(pNum);
              out.push(`
                <div class="setting-row-item" style="padding:10px 14px; background:var(--card-inner, #161822); border:1px solid rgba(16,185,129,0.35); border-radius:10px; display:flex; align-items:center; justify-content:space-between; font-family:var(--font-mono);">
                  <div style="display:flex; align-items:center; gap:10px;">
                    <span style="width:8px; height:8px; border-radius:50%; background:#10b981; box-shadow:0 0 6px rgba(16,185,129,0.8);"></span>
                    <div>
                      <div style="font-weight:700; color:var(--text-main); font-size:12.5px;">Port ${pNum}</div>
                      <div style="font-size:10px; color:var(--text-dim);">${escapeHtml(p.service || 'TCP')}</div>
                    </div>
                  </div>
                  <div style="display:flex; align-items:center; gap:10px;">
                    <span class="diag-port-badge is-open">OPEN</span>
                    ${isWeb ? `<button type="button" class="round-action-btn" title="Open URL in new tab" data-target="${escapeHtml(target)}" data-port="${pNum}" onclick="confirmOpenPortUrl(this.dataset.target, Number(this.dataset.port))" style="width:30px; height:30px; min-width:30px; color:#38bdf8;"><svg viewBox="0 0 24 24" style="width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></button>` : ''}
                  </div>
                </div>
              `);
            } else if (scanningDone) {
              if (closedStart === null) closedStart = pNum;
              closedEnd = pNum;
            }
          }
          if (scanningDone) flush();
        }
        return out;
      };

      const renderProgress = (done, noteTxt) => {
        if (!resultsList) return;
        const pct = Math.min(100, Math.round((scannedTotal / Math.max(1, totalPorts)) * 100));
        const openSorted = [...openMap.values()].sort((a, b) => a.port - b.port);
        const closedCount = Math.max(0, scannedTotal - openSorted.length);
        const elapsedSec = Math.max(0.1, (Date.now() - startedAt) / 1000);
        const etaSec = (!done && scannedTotal > 0) ? Math.max(0, Math.round(((totalPorts - scannedTotal) / (scannedTotal / elapsedSec)))) : 0;
        const statusLine = done
          ? `Done in ${elapsedSec.toFixed(1)}s`
          : `Scanning ${scannedTotal.toLocaleString()} / ${totalPorts.toLocaleString()} (${pct}%)${etaSec > 0 ? ` · ~${etaSec}s left` : ''}`;
        const rows = buildCollapsedRows(openSorted, 1, totalPorts, scannedTotal, done);
        resultsList.innerHTML = `
          <div style="margin-bottom:10px; padding:10px 12px; background:rgba(255,255,255,0.025); border:1px solid var(--border-main); border-radius:10px; font-family:var(--font-mono); font-size:11.5px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <span>${noteTxt || statusLine}</span>
              <div style="display:flex; gap:10px;">
                <span style="color:#10b981; font-weight:700;">${openSorted.length} OPEN</span>
                <span style="color:var(--text-dim); font-weight:600;">${closedCount.toLocaleString()} CLOSED</span>
              </div>
            </div>
            ${!done ? `<div class="diag-scan-prog-wrap"><div class="diag-scan-prog-bar" style="width:${Math.max(2, pct)}%;"></div></div>` : ''}
          </div>
          <div style="display:flex; flex-direction:column; gap:6px;">${rows.length ? rows.join('') : `<div style="text-align:center; padding:16px; color:var(--text-dim); font-family:var(--font-mono); font-size:11.5px;">${done ? 'No open ports detected.' : 'Scanning ports...'}</div>`}</div>
        `;
      };

      try {
        renderProgress(false);
        if (isAllMode) {
          const chunkSize = 1024;
          for (let s = 1; s <= 65535; s += chunkSize) {
            if (!S.isDiagRunning) break;
            const e = Math.min(65535, s + chunkSize - 1);
            const url = `/api/diag/ports?target=${encodeURIComponent(target)}&start=${s}&end=${e}&ipv6=${isIpv6}`;
            const res = await apiFetch(url, { signal: S.diagAbortController ? S.diagAbortController.signal : undefined });
            const data = await res.json();
            if (!data || data.status !== 'ok') throw new Error((data && data.message) || 'Port scan failed');
            (Array.isArray(data.open_ports) ? data.open_ports : []).forEach(p => openMap.set(Number(p.port), p));
            scannedTotal = e;
            renderProgress(false);
            if (delayMs > 0) await new Promise(r => setTimeout(r, Math.min(250, delayMs)));
          }
          renderProgress(S.isDiagRunning);
        } else {
          const url = `/api/diag/ports?target=${encodeURIComponent(target)}&ports=${commonPorts.join(',')}&ipv6=${isIpv6}`;
          const res = await apiFetch(url, { signal: S.diagAbortController ? S.diagAbortController.signal : undefined });
          const data = await res.json();
          if (!data || data.status !== 'ok') throw new Error((data && data.message) || 'Port scan failed');
          (Array.isArray(data.open_ports) ? data.open_ports : []).forEach(p => openMap.set(Number(p.port), p));
          scannedTotal = Number(data.scanned_count) || commonPorts.length;
          renderProgress(true);
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        if (resultsList) resultsList.innerHTML = `<div style="color:#ef4444; padding:12px; font-size:12px;">Port scan error: ${escapeHtml(e.message)}</div>`;
      } finally {
        stopDiagExecution();
      }
    }

export async function executeWhois(target) {
      const resultsList = document.getElementById('diagResultsList');
      if (resultsList) {
        resultsList.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-dim); font-family:var(--font-mono); font-size:12px;">Querying WHOIS registry database for ${escapeHtml(target)}...</div>`;
      }

      const server = document.getElementById('diagWhoisServer').value;
      const isIpv6 = !!document.getElementById('diagWhoisIpv6').checked;

      try {
        const url = `/cgi-bin/diagnostics?tool=whois&target=${encodeURIComponent(target)}&server=${encodeURIComponent(server)}&ipv6=${isIpv6}`;
        const res = await fetch(url, { signal: S.diagAbortController ? S.diagAbortController.signal : undefined });
        const data = await res.json();

        if (resultsList) {
          let html = `
            <div style="display:flex; flex-direction:column; gap:8px;">
              <div style="padding:12px 14px; background:var(--card-inner, #161822); border:1px solid rgba(255,255,255,0.08); border-radius:10px; font-family:var(--font-mono); font-size:11px; display:flex; flex-direction:column; gap:6px;">
                <div style="display:flex; justify-content:space-between; border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:6px;">
                  <span style="color:var(--text-dim);">Registrar:</span>
                  <span style="font-weight:700; color:var(--text-main); text-align:right;">${escapeHtml(data.registrar || 'N/A')}</span>
                </div>
                <div style="display:flex; justify-content:space-between; border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:6px;">
                  <span style="color:var(--text-dim);">Creation Date:</span>
                  <span style="font-weight:700; color:var(--text-main);">${escapeHtml(data.creation_date || 'N/A')}</span>
                </div>
                <div style="display:flex; justify-content:space-between; border-bottom:1px solid rgba(255,255,255,0.06); padding-bottom:6px;">
                  <span style="color:var(--text-dim);">Expiry Date:</span>
                  <span style="font-weight:700; color:#38bdf8;">${escapeHtml(data.expiry_date || 'N/A')}</span>
                </div>
                <div style="display:flex; justify-content:space-between; padding-top:2px;">
                  <span style="color:var(--text-dim);">Name Servers:</span>
                  <span style="font-weight:600; color:var(--text-main); text-align:right;">${escapeHtml(data.nameservers || 'N/A')}</span>
                </div>
              </div>
              <div style="padding:10px 12px; background:rgba(0,0,0,0.3); border-radius:8px; font-family:var(--font-mono); font-size:10.5px; color:var(--text-dim); max-height:220px; overflow-y:auto; white-space:pre-wrap; line-height:1.4;">${escapeHtml(data.raw || 'No raw records returned')}</div>
            </div>
          `;
          resultsList.innerHTML = html;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        if (resultsList) resultsList.innerHTML = `<div style="color:#ef4444; padding:12px; font-size:12px;">Whois error: ${escapeHtml(e.message)}</div>`;
      } finally {
        stopDiagExecution();
      }
    }

export async function executeDnsQuery(target) {
      const resultsList = document.getElementById('diagResultsList');
      if (resultsList) {
        resultsList.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-dim); font-family:var(--font-mono); font-size:12px;">Querying DNS (${S.currentDnsType}) records for ${escapeHtml(target)}...</div>`;
      }

      const server = (document.getElementById('diagDnsServerInput').value || '').trim();
      const isDnssec = !!document.getElementById('diagDnsDnssec').checked;
      const allSections = !!document.getElementById('diagDnsAllSections').checked;
      const isIpv6 = !!document.getElementById('diagDnsIpv6').checked;

      try {
        const url = `/cgi-bin/diagnostics?tool=dns&target=${encodeURIComponent(target)}&type=${encodeURIComponent(S.currentDnsType)}&server=${encodeURIComponent(server)}&dnssec=${isDnssec}&all_sections=${allSections}&ipv6=${isIpv6}`;
        const res = await fetch(url, { signal: S.diagAbortController ? S.diagAbortController.signal : undefined });
        const data = await res.json();
        const answers = data.answers || [];

        if (resultsList) {
          if (answers.length === 0) {
            resultsList.innerHTML = `
              <div style="padding:14px; text-align:center; color:var(--text-dim); font-family:var(--font-mono); font-size:11.5px;">No ${S.currentDnsType} records found.</div>
              <div style="padding:10px 12px; background:rgba(0,0,0,0.3); border-radius:8px; font-family:var(--font-mono); font-size:10.5px; color:var(--text-dim); max-height:200px; overflow-y:auto; white-space:pre-wrap;">${escapeHtml(data.raw || '')}</div>
            `;
          } else {
            let html = `
              <div style="width:100%; overflow-x:auto;">
                <table style="width:100%; border-collapse:collapse; font-family:var(--font-mono); font-size:11px; text-align:left;">
                  <thead>
                    <tr style="border-bottom:1px solid rgba(255,255,255,0.08); color:var(--text-dim);">
                      <th style="padding:6px 8px;">Domain</th>
                      <th style="padding:6px 8px; width:50px;">TTL</th>
                      <th style="padding:6px 8px; width:65px;">Type</th>
                      <th style="padding:6px 8px;">Record Data / Value</th>
                    </tr>
                  </thead>
                  <tbody>
            `;
            answers.forEach(a => {
              html += `
                <tr style="border-bottom:1px solid rgba(255,255,255,0.04);">
                  <td style="padding:6px 8px; color:var(--text-dim);">${escapeHtml(a.name)}</td>
                  <td style="padding:6px 8px; color:var(--text-dim);">${escapeHtml(a.ttl)}s</td>
                  <td style="padding:6px 8px;"><span style="color:#38bdf8; font-weight:700;">${escapeHtml(a.type)}</span></td>
                  <td style="padding:6px 8px; font-weight:600; color:var(--text-main); word-break:break-all;">${escapeHtml(a.value)}</td>
                </tr>
              `;
            });
            html += `</tbody></table></div>`;
            resultsList.innerHTML = html;
          }
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        if (resultsList) resultsList.innerHTML = `<div style="color:#ef4444; padding:12px; font-size:12px;">DNS error: ${escapeHtml(e.message)}</div>`;
      } finally {
        stopDiagExecution();
      }
    }

export async function runRouterDiagnostic() {
      const toolEl = document.getElementById('diagToolSelect');
      const targetEl = document.getElementById('diagTargetInput');
      const tool = toolEl ? toolEl.value : 'ping';
      const target = (targetEl?.value || '').trim();
      const guiCard = document.getElementById('diagGuiResults');
      const rawToggle = document.getElementById('diagRawToggleBox');
      const rawBox = document.getElementById('diagOutputBox');

      if (!target) {
        showToast('Please enter a target host or IP.', 'warning');
        return;
      }

      if (guiCard) {
        guiCard.style.display = 'block';
        guiCard.innerHTML = `<div style="text-align:center; padding:16px; color:var(--text-dim); font-size:12px;">Running ${tool.toUpperCase()} to ${escapeHtml(target)}...</div>`;
      }
      if (rawToggle) rawToggle.style.display = 'none';

      try {
        const backendTool = tool === 'ping6' ? 'ping' : (tool === 'traceroute' ? 'route' : (tool === 'nslookup' ? 'dns' : tool));
        const extraParam = tool === 'ping6' ? '&ipv6=true' : '';
        const res = await apiFetch(`/cgi-bin/diagnostics?tool=${encodeURIComponent(backendTool)}&target=${encodeURIComponent(target)}${extraParam}`);
        const data = await res.json();
        const rawOutput = data.raw || data.output || '';
        if (rawBox) rawBox.innerText = rawOutput;
        if (rawToggle) rawToggle.style.display = 'block';

        renderDiagnosticGui(tool, target, rawOutput);
        const accDiag = document.getElementById('acc-diagnostics');
        if (accDiag && accDiag.classList.contains('expanded')) {
          const accContent = accDiag.querySelector('.accordion-content');
          if (accContent) {
            accContent.style.maxHeight = 'none';
            accContent.style.overflow = 'visible';
          }
        }
      } catch (e) {
        if (guiCard) {
          guiCard.innerHTML = `<div style="color:var(--mh-rose); padding:12px; font-size:12px;">Diagnostic request failed: ${escapeHtml(e.message)}</div>`;
        }
      }
    }

export function renderDiagnosticGui(tool, target, raw) {
      const guiCard = document.getElementById('diagGuiResults');
      if (!guiCard) return;

      if (tool === 'ping' || tool === 'ping6') {
        const ipMatch = raw.match(/\(([0-9a-fA-F.:]+)\)/);
        const resolvedIp = ipMatch ? ipMatch[1] : target;
        
        const lossMatch = raw.match(/(\d+)% packet loss/);
        const lossPct = lossMatch ? parseInt(lossMatch[1], 10) : 100;

        const rttMatch = raw.match(/(?:rtt|round-trip) min\/avg\/max(?:\/mdev)? = ([0-9.]+)\/([0-9.]+)\/([0-9.]+)/);
        const minMs = rttMatch ? rttMatch[1] : '--';
        const avgMs = rttMatch ? rttMatch[2] : '--';
        const maxMs = rttMatch ? rttMatch[3] : '--';

        // Extract individual packet times
        const times = [];
        const timeRegex = /time=([0-9.]+) ms/g;
        let m;
        while ((m = timeRegex.exec(raw)) !== null) {
          times.push(m[1]);
        }

        const isSuccess = lossPct === 0;
        const statusBadgeClass = isSuccess ? 'emerald' : (lossPct < 100 ? 'gold' : 'rose');
        const statusText = isSuccess ? 'ONLINE (0% LOSS)' : (lossPct < 100 ? `${lossPct}% PACKET LOSS` : 'DESTINATION UNREACHABLE');

        guiCard.innerHTML = `
          <div class="diag-gui-card">
            <div class="diag-meta-bar">
              <div class="diag-target-pill">
                <span style="color:var(--mh-${tool === 'ping6' ? 'purple' : 'cyan'}); font-size:10px; border:1px solid currentColor; padding:2px 5px; border-radius:3px;">${tool.toUpperCase()}</span>
                <span>${escapeHtml(target)}</span>
                <span style="color:var(--text-dim); font-size:11px;">→ ${escapeHtml(resolvedIp)}</span>
              </div>
              <span class="card-badge ${statusBadgeClass}">${statusText}</span>
            </div>

            <div class="diag-stat-grid">
              <div class="diag-stat-box">
                <span class="diag-stat-label">Min Latency</span>
                <span class="diag-stat-val" style="color:var(--mh-emerald);">${minMs}<small style="font-size:10px;"> ms</small></span>
              </div>
              <div class="diag-stat-box">
                <span class="diag-stat-label">Avg Latency</span>
                <span class="diag-stat-val" style="color:var(--text-main); font-weight:700;">${avgMs}<small style="font-size:10px;"> ms</small></span>
              </div>
              <div class="diag-stat-box">
                <span class="diag-stat-label">Max Latency</span>
                <span class="diag-stat-val" style="color:var(--mh-purple);">${maxMs}<small style="font-size:10px;"> ms</small></span>
              </div>
              <div class="diag-stat-box">
                <span class="diag-stat-label">Packet Loss</span>
                <span class="diag-stat-val" style="color:var(--${isSuccess ? 'mh-emerald' : 'mh-rose'});">${lossPct}%</span>
              </div>
            </div>

            ${times.length > 0 ? `
              <div>
                <span style="font-size:10px; text-transform:uppercase; font-weight:700; color:var(--text-dim); font-family:var(--font-mono);">Probe Sequence</span>
                <div class="diag-packet-row">
                  ${times.map((t, idx) => `
                    <div class="diag-packet-chip">
                      <span style="color:var(--text-dim); font-size:9.5px;">#${idx + 1}</span>
                      <strong>${t} ms</strong>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        `;
      } else if (tool === 'traceroute') {
        const lines = raw.split('\n');
        const hops = [];
        lines.forEach(line => {
          const hopMatch = line.match(/^\s*(\d+)\s+([^\s]+)(?:\s+\(([^)]+)\))?\s+([0-9.]+\s*ms|\*)/);
          if (hopMatch) {
            hops.push({
              hop: hopMatch[1],
              host: hopMatch[2],
              ip: hopMatch[3] || hopMatch[2],
              time: hopMatch[4]
            });
          }
        });

        guiCard.innerHTML = `
          <div class="diag-gui-card">
            <div class="diag-meta-bar">
              <div class="diag-target-pill">
                <span style="color:var(--mh-iris); font-size:10px; border:1px solid currentColor; padding:2px 5px; border-radius:3px;">TRACEROUTE</span>
                <span>${escapeHtml(target)}</span>
              </div>
              <span class="card-badge emerald">${hops.length} HOPS DETECTED</span>
            </div>

            <div style="width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch;">
            <table class="diag-hops-table" style="table-layout:fixed; width:100%;">
              <thead>
                <tr>
                  <th style="width:45px;">Hop</th>
                  <th style="width:35%;">Gateway / Host</th>
                  <th style="width:35%;">IP Address</th>
                  <th style="width:20%;">Latency</th>
                </tr>
              </thead>
              <tbody>
                ${hops.length > 0 ? hops.map(h => `
                  <tr>
                    <td style="color:var(--text-main); font-weight:700;">#${h.hop}</td>
                    <td style="word-break:break-all; overflow-wrap:anywhere;">${escapeHtml(h.host)}</td>
                    <td style="color:var(--text-dim); word-break:break-all; overflow-wrap:anywhere;">${escapeHtml(h.ip)}</td>
                    <td style="color:var(--mh-emerald); font-weight:700; white-space:nowrap;">${escapeHtml(h.time)}</td>
                  </tr>
                `).join('') : `<tr><td colspan="4" style="text-align:center; color:var(--text-dim); padding:10px;">No traceroute hops returned.</td></tr>`}
              </tbody>
            </table>
            </div>
          </div>
        `;
      } else if (tool === 'nslookup') {
        const addrRegex = /Address(?:\s+\d+)?:\s+([0-9a-fA-F.:]+)/g;
        const addrs = [];
        let m;
        while ((m = addrRegex.exec(raw)) !== null) {
          if (!m[1].includes('#53') && !m[1].includes(':53') && m[1] !== '127.0.0.1') {
            addrs.push(m[1]);
          }
        }
        const nameMatch = raw.match(/Name:\s+([^\s]+)/);
        const canonicalName = nameMatch ? nameMatch[1] : target;

        guiCard.innerHTML = `
          <div class="diag-gui-card">
            <div class="diag-meta-bar">
              <div class="diag-target-pill">
                <span style="color:var(--text-main); font-size:10px; border:1px solid rgba(255,255,255,0.25); padding:2px 5px; border-radius:3px;">DNS LOOKUP</span>
                <span>${escapeHtml(canonicalName)}</span>
              </div>
              <span class="card-badge">${addrs.length} RECORDS</span>
            </div>

            <div style="display:flex; flex-direction:column; gap:6px;">
              ${addrs.length > 0 ? addrs.map(addr => {
                const isIpv6 = addr.includes(':');
                return `
                  <div class="diag-dns-record">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <span class="card-badge ${isIpv6 ? 'purple' : 'cyan'}" style="font-size:9.5px;">${isIpv6 ? 'AAAA (IPv6)' : 'A (IPv4)'}</span>
                      <strong style="color:var(--text-main);">${escapeHtml(addr)}</strong>
                    </div>
                    <button class="mh-btn btn-sm btn-ghost" data-addr="${escapeHtml(addr)}" onclick="navigator.clipboard.writeText(this.dataset.addr||''); showToast('Copied ' + (this.dataset.addr||''), 'success');" style="font-size:10px; padding:2px 6px;">COPY</button>
                  </div>
                `;
              }).join('') : `<div style="color:var(--text-dim); font-size:11.5px; padding:10px; text-align:center;">No DNS address records found.</div>`}
            </div>
          </div>
        `;
      }
    }

export function initDiagnosticsBench() {
  S.currentDiagTool = 'ping';
  S.isDiagRunning = false;
  S.diagPingSeq = 0;
  S.diagPingTimer = null;
  S.currentDnsType = 'ALL';
  S.currentPortScanMode = 'common';
  S.DEFAULT_COMMON_PORTS = '20, 21, 22, 23, 25, 53, 67, 68, 69, 80, 110, 119, 123, 135, 137, 138, 139, 143, 161, 162, 389, 443, 445, 465, 514, 587, 636, 873, 993, 995, 1080, 1194, 1433, 1521, 1723, 1883, 2049, 2082, 2083, 2086, 2087, 2181, 3000, 3128, 3306, 3389, 4369, 5000, 5060, 5222, 5432, 5672, 5900, 6379, 6443, 6667, 7000, 7001, 7681, 8000, 8008, 8080, 8081, 8443, 8888, 9000, 9090, 9092, 9200, 9418, 9999, 10000, 27017, 27018, 50000, 51820';
  S._advBenchRunning = false;
  S._advBenchAbort = null;
  S._advBenchXhrs = [];
  S._advBenchMode = 'standard';
  S._advBenchSeriesOn = { dl: true, ul: true, ping: true, cpu: true, ram: true, storage: true };
  S._advBenchSeries = [];
  S._advBenchPhaseBands = [];
  S._ADV_HIST_KEY = 'maxnet_adv_bench_hist_v1';
  S.diagAbortController = null;
  S._activeSupportReport = null;
  window.addEventListener('beforeunload', () => {
        if (S.isDiagRunning) {
          try {
            if (navigator.sendBeacon) navigator.sendBeacon('/cgi-bin/diagnostics?tool=stop');
          } catch (e) {}
        }
      });
  S._supportFormExpanded = false;
  S._supportReportPrefetchInflight = null;
  window.confirmOpenPortUrl = confirmOpenPortUrl;
}
