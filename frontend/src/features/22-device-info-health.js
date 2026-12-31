// MAXNET Router OS — Device Info, Health & Sensors
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { apiFetch } from './01-core-auth.js';
import { getMaxnetLoadErrorHtml, getMaxnetLoaderHtml } from './06-clients-dhcp.js';
import { checkForSystemFirmwareUpdates } from './14-notifications-webhooks.js';
import { showToast } from './18-firmware-backup.js';
import { copyTextToClipboard, escapeHtml, initAboutSupportLink } from './21-wifi-radar-webui.js';

export function updateAboutMenuVersionLabel(rawVer) {
      const el = document.getElementById('aboutMenuVerSub');
      if (!el) return;
      const v = String(rawVer || '').trim();
      if (!v) return;
      el.textContent = `MaxNet Version ${v.toLowerCase().startsWith('v') ? v : 'v' + v}`;
    }

export function copyAboutSystemInfo() {
      const info = window._lastAboutSysSnapshot;
      if (!info) {
        if (typeof showToast === 'function') showToast('System info is still loading', 'warning');
        return;
      }
      const lines = [
        `MaxNet Version: ${info.version}`,
        info.tag ? `Release Tag: ${info.tag}` : '',
        info.channel ? `Release Channel: ${info.channel}` : '',
        info.buildTime ? `Build Date: ${info.buildTime}` : '',
        info.openwrtBase ? `OpenWrt Base: ${info.openwrtBase}` : '',
        `Kernel Version: ${info.kernel}`,
        `Router Model: ${info.model}`,
        info.platformSoc ? `Platform / SoC: ${info.platformSoc}` : '',
        info.arch ? `Architecture: ${info.arch}` : '',
        info.boardName ? `Board Name: ${info.boardName}` : '',
        info.hostname ? `Hostname: ${info.hostname}` : '',
        info.baseMac ? `Base MAC: ${info.baseMac}` : '',
        info.uptime ? `Uptime: ${info.uptime}` : ''
      ].filter(Boolean).join('\n');
      copyTextToClipboard(lines, 'System info copied');
    }

export function toggleCustomCursor(enabled) {
      const on = !!enabled;
      document.documentElement.dataset.customCursor = on ? 'on' : 'off';
      try { localStorage.setItem('maxnet_custom_cursor', on ? '1' : '0'); } catch(e){}
      if (typeof showToast === 'function') showToast(on ? 'Custom cursor enabled' : 'System cursor enabled', 'success');
    }

export function toggleHapticFeedback(enabled) {
      S._hapticEnabled = !!enabled;
      try { localStorage.setItem('maxnet_haptic_feedback', enabled ? '1' : '0'); } catch(e){}
      if (enabled) triggerHaptic([15, 30, 15]);
      showToast(enabled ? 'Haptic feedback enabled' : 'Haptic feedback disabled', 'info');
    }

export function triggerHaptic(pattern = 10) {
      try {
        if (S._hapticEnabled && navigator.vibrate) {
          navigator.vibrate(pattern);
        }
      } catch(e){}
    }

export async function fetchDeviceInfo() {
      const setAboutBuildFallback = (label = 'Unavailable') => {
        ['aboutBuildVersion', 'aboutHeroVersion', 'aboutBuildTag', 'aboutReleaseChannel', 'aboutBuildTime', 'aboutOpenWrtBase', 'aboutPlatformSoc', 'aboutArch', 'aboutBoardName', 'aboutHostname', 'aboutBaseMac', 'aboutBuildModel', 'aboutBuildSoc', 'aboutBuildKernel'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.textContent = label;
        });
      };
      const _diLoadIds = ['sysThermalsContainer', 'sysStorageContainer', 'sysPortsContainer', 'sysNetworkContainer'];
      const _miniLoader = '<span class="mn-mini-loader"><svg class="maxnet-router-mark" viewBox="85 50 310 245" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="M 108 248 L 130 112 L 160 112 L 240 196 L 320 112 L 350 112 L 372 248 L 340 248 L 324 148 L 240 230 L 156 148 L 140 248 Z"/><rect fill="currentColor" x="94" y="244" width="292" height="38" rx="19"/></svg>Loading...</span>';
      if (!window._diLoadedOnce) {
        _diLoadIds.forEach(id => {
          const el = document.getElementById(id);
          if (el && !el.dataset.mnInitLoaded) {
            el.innerHTML = getMaxnetLoaderHtml('Loading...');
          }
        });
        ['diKpiCpu', 'diKpiRam', 'diKpiZram', 'diKpiTemp', 'diProtScoreVal'].forEach(id => {
          const el = document.getElementById(id);
          if (el && (!el.textContent || el.textContent.includes('--'))) el.innerHTML = _miniLoader;
        });
        const subEl = document.getElementById('deviceHealthSummarySub');
        if (subEl && !window._diLoadedOnce) subEl.innerHTML = _miniLoader;
        // Hydrate fast live KPIs from in-memory Go /api/health-history (<10ms) while full device_info completes
        apiFetch('/api/health-history?range=live').then(r => r.ok ? r.json() : null).then(hd => {
          if (!hd || window._diLoadedOnce) return;
          const pts = Array.isArray(hd.points) ? hd.points : [];
          const last = pts[pts.length - 1];
          if (!last) return;
          const setK = (id, v) => { const el = document.getElementById(id); if (el && el.querySelector('.mn-mini-loader')) el.textContent = v; };
          if (last.cpu != null) setK('diKpiCpu', `${Math.round(Number(last.cpu))}%`);
          if (last.mem != null) setK('diKpiRam', `${Math.round(Number(last.mem))}%`);
          if (last.temp != null) setK('diKpiTemp', `${Math.round(Number(last.temp))}°C`);
        }).catch(() => {});
      }
      try {
        const res = await apiFetch('/cgi-bin/device_info');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data || data.status !== 'ok') {
          setAboutBuildFallback();
          if (!window._diLoadedOnce) {
            _diLoadIds.forEach(id => {
              const el = document.getElementById(id);
              if (el) el.innerHTML = getMaxnetLoadErrorHtml('Something went wrong', 'fetchDeviceInfo()');
            });
          }
          return;
        }
        window._diLoadedOnce = true;

        // CPU & SoC
        const cpu = data.cpu || {};
        const sys = data.system || {};
        const mem = data.memory || {};

        const cpuModelEl = document.getElementById('sysCpuModel');
        if (cpuModelEl) cpuModelEl.textContent = [cpu.model, cpu.cores ? `${cpu.cores} Cores` : '', cpu.architecture].filter(Boolean).join(' • ') || 'CPU data unavailable';

        const hwFlowTitle = document.getElementById('netHwFlowTitle');
        const hwFlowSub = document.getElementById('netHwFlowSub');
        if (hwFlowTitle && hwFlowSub && cpu.model) {
          if (/mediatek|mt7986|filogic/i.test(cpu.model)) {
            hwFlowTitle.textContent = 'Hardware Flow Offloading (MediaTek PPE)';
            hwFlowSub.textContent = 'Bypass CPU entirely for established flows using MediaTek Filogic Packet Processing Engine';
          } else {
            hwFlowTitle.textContent = 'Hardware Flow Offloading (Qualcomm PPE)';
            hwFlowSub.textContent = 'Bypass CPU entirely for established flows using Qualcomm Packet Processing Engine';
          }
        }

        const cpuPctVal = Math.min(100, Math.max(0, Number(cpu.usage_pct) || 0));
        const diCpuEl = document.getElementById('diKpiCpu');
        const diCpuPill = document.getElementById('diCpuPctPill');
        const diCpuBar = document.getElementById('diCpuBarFill');
        if (diCpuEl) diCpuEl.textContent = `${Math.round(cpuPctVal)}%`;
        if (diCpuPill) {
          diCpuPill.textContent = `${cpuPctVal.toFixed(cpuPctVal % 1 ? 1 : 0)}%`;
          diCpuPill.className = `di-val-pill ${cpuPctVal > 85 ? 'is-rose' : (cpuPctVal > 60 ? 'is-amber' : 'is-sky')}`;
        }
        if (diCpuBar) {
          diCpuBar.style.width = `${Math.max(2, cpuPctVal)}%`;
          diCpuBar.className = cpuPctVal > 85 ? 'is-rose' : (cpuPctVal > 60 ? 'is-amber' : 'is-sky');
        }
        const diFreqVal = document.getElementById('diCpuFreqVal');
        const diFreqSub = document.getElementById('diCpuFreqSub');
        const fMhz = Number(cpu.freq_mhz) || 0;
        const fMax = Number(cpu.max_freq_mhz) || 0;
        if (diFreqVal) {
          diFreqVal.textContent = fMhz >= 1000 ? `${(fMhz / 1000).toFixed(2)} GHz` : (fMhz > 0 ? `${fMhz} MHz` : 'Fixed');
        }
        if (diFreqSub) {
          diFreqSub.textContent = fMhz > 0
            ? (fMax > 0 ? `${fMhz} MHz current • Max ${(fMax / 1000).toFixed(2)} GHz` : `${fMhz} MHz current clock`)
            : 'Scaling frequency not reported by kernel';
        }
        const diCoresVal = document.getElementById('diCpuCoresVal');
        const diCoresSub = document.getElementById('diCpuCoresSub');
        if (diCoresVal) diCoresVal.textContent = `${cpu.cores || 4} Cores`;
        if (diCoresSub) diCoresSub.textContent = `${cpu.architecture || 'aarch64'} • BogoMIPS ${cpu.bogomips || '--'}`;
        const loadAvgEl = document.getElementById('sysLoadAvg');
        if (loadAvgEl) loadAvgEl.textContent = `1m: ${cpu.load_1m || '0.00'} • 5m: ${cpu.load_5m || '0.00'} • 15m: ${cpu.load_15m || '0.00'}`;

        // Memory (Combined RAM + ZRAM), Physical Memory, and Compressed Memory (ZRAM)
        const ramSubEl = document.getElementById('sysRamSub');
        const pTot = Number(mem.phys_total_mb || mem.total_mb) || 0;
        const pFree = mem.phys_free_mb || mem.free_mb || 0;
        const pCache = mem.phys_cached_mb || mem.cached_mb || 0;
        const pAvail = mem.phys_avail_mb || mem.avail_mb || 0;
        const pUsed = mem.phys_used_mb || Math.max(0, pTot - pFree - pCache);
        const pPct = mem.phys_used_pct !== undefined ? mem.phys_used_pct : (pTot > 0 ? Math.round((pUsed * 100) / pTot) : 0);
        const diRamEl = document.getElementById('diKpiRam');
        if (diRamEl) diRamEl.textContent = pTot > 0 ? `${pPct}%` : '--%';
        if (ramSubEl) {
          ramSubEl.textContent = pTot > 0 ? `${pUsed} / ${pTot} MB • Free: ${pAvail} MB • Cache: ${pCache} MB` : 'Physical RAM data unavailable';
        }
        const diRamPill = document.getElementById('diRamPctPill');
        const diRamBar = document.getElementById('diRamBarFill');
        if (diRamPill) {
          diRamPill.textContent = `${pPct}%`;
          diRamPill.className = `di-val-pill ${pPct > 88 ? 'is-rose' : (pPct > 70 ? 'is-amber' : 'is-emerald')}`;
        }
        if (diRamBar) {
          diRamBar.style.width = `${Math.max(2, Math.min(100, pPct))}%`;
          diRamBar.className = pPct > 88 ? 'is-rose' : (pPct > 70 ? 'is-amber' : 'is-emerald');
        }

        const zram = data.zram || {};
        const zramSubEl = document.getElementById('sysZramSub');
        const zTot = Number(zram.total_mb || mem.zram_total_mb) || 0;
        const zUsed = zram.used_mb !== undefined ? zram.used_mb : (mem.zram_used_mb || 0);
        const zFree = zram.free_mb !== undefined ? zram.free_mb : (zTot - zUsed);
        const zPct = zram.used_pct !== undefined ? zram.used_pct : (zTot > 0 ? Math.round((zUsed * 100) / zTot) : 0);
        const zAlgo = (zram.algorithm || 'lzo').toUpperCase();
        const zRatio = zram.ratio || '--';
        const diZramKpi = document.getElementById('diKpiZram');
        if (diZramKpi) diZramKpi.textContent = zTot > 0 ? `${zPct}%` : 'Off';
        if (zramSubEl) {
          zramSubEl.textContent = zTot > 0 ? `${zUsed} / ${zTot} MB • Free: ${zFree} MB • ${zRatio} (${zAlgo})` : 'ZRAM disabled or unavailable';
        }
        const diZramPill = document.getElementById('diZramPctPill');
        const diZramBar = document.getElementById('diZramBarFill');
        if (diZramPill) diZramPill.textContent = `${zPct}%`;
        if (diZramBar) diZramBar.style.width = `${Math.max(2, Math.min(100, zPct))}%`;

        const poolSubEl = document.getElementById('sysMemPoolSub');
        const poolTot = mem.total_mb || (pTot + zTot);
        const poolAvail = mem.avail_mb || (pAvail + zFree);
        const poolUsed = mem.used_mb || (poolTot - poolAvail);
        const poolPct = mem.used_pct !== undefined ? mem.used_pct : (poolTot > 0 ? Math.round((poolUsed * 100) / poolTot) : 0);
        if (poolSubEl) {
          poolSubEl.textContent = `Memory Usage: ${poolUsed} / ${poolTot} MB • Available Memory: ${poolAvail} MB (RAM + ZRAM)`;
        }
        const diMemEl = document.getElementById('diKpiMem');
        const diMemPill = document.getElementById('diMemPoolPill');
        const diMemBar = document.getElementById('diMemPoolBarFill');
        if (diMemEl) diMemEl.textContent = `${poolPct}%`;
        if (diMemPill) {
          diMemPill.textContent = `${poolPct}%`;
          diMemPill.className = `di-val-pill ${poolPct > 88 ? 'is-rose' : (poolPct > 70 ? 'is-amber' : 'is-sky')}`;
        }
        if (diMemBar) {
          diMemBar.style.width = `${Math.max(2, Math.min(100, poolPct))}%`;
          diMemBar.className = poolPct > 88 ? 'is-rose' : (poolPct > 70 ? 'is-amber' : 'is-sky');
        }

        // Thermals & Device Health Status Gauge
        const thermals = data.thermals || [];
        let maxTemp = 0;
        let avgTemp = 0;
        if (thermals.length > 0) {
          let sum = 0;
          thermals.forEach(t => {
            const v = parseFloat(t.temp_c) || 0;
            if (v > maxTemp) maxTemp = v;
            sum += v;
          });
          avgTemp = sum / thermals.length;
        } else {
          maxTemp = 0;
          avgTemp = 0;
        }

        // Determine health state based on temperature:
        // cool: < 38°C
        // healthy: 38°C - 44°C
        // normal: 44.1°C - 50°C
        // warm: 50.1°C - 60°C
        // critical: > 60°C
        let healthState = 'NORMAL';
        let healthColor = '#10b981';
        let healthBg = 'rgba(16,185,129,0.1)';
        let healthBorder = 'rgba(16,185,129,0.25)';

        if (maxTemp < 38) {
          healthState = 'COOL';
          healthColor = '#06b6d4';
          healthBg = 'rgba(6,182,212,0.1)';
          healthBorder = 'rgba(6,182,212,0.25)';
        } else if (maxTemp <= 44) {
          healthState = 'HEALTHY';
          healthColor = '#10b981';
          healthBg = 'rgba(16,185,129,0.1)';
          healthBorder = 'rgba(16,185,129,0.25)';
        } else if (maxTemp <= 50) {
          healthState = 'NORMAL';
          healthColor = '#38bdf8';
          healthBg = 'rgba(56,189,248,0.1)';
          healthBorder = 'rgba(56,189,248,0.25)';
        } else if (maxTemp <= 60) {
          healthState = 'WARM';
          healthColor = '#f59e0b';
          healthBg = 'rgba(245,158,11,0.1)';
          healthBorder = 'rgba(245,158,11,0.25)';
        } else {
          healthState = 'CRITICAL';
          healthColor = '#ef4444';
          healthBg = 'rgba(239,68,68,0.1)';
          healthBorder = 'rgba(239,68,68,0.25)';
        }

        // Update Device Health row dynamically from CPU, RAM, and Thermals
        const cpuPct = parseFloat(cpu.usage_pct) || 0;
        const ramPct = parseFloat(mem.used_pct) || 0;
        const healthBadge = document.getElementById("deviceHealthStatusBadge");
        const healthSub = document.getElementById("deviceHealthSummarySub");

        const healthIssues = [];
        if (cpuPct > 85) healthIssues.push(`High CPU load (${cpuPct}%)`);
        if (ramPct > 90) healthIssues.push(`High memory usage (${ramPct}%)`);
        if (maxTemp > 75) healthIssues.push(`Elevated thermal temperature (${maxTemp.toFixed(1)}°C)`);

        let overallSub = `${maxTemp > 0 ? maxTemp.toFixed(1) + '°C • ' : ''}${healthState}` || 'System, power & sensor status';
        if (healthSub) healthSub.textContent = overallSub;
        // Dedicated CPU Temperature row (highest cpu* thermal zone, fallback to peak zone).
        const cpuZones = thermals.filter(t => /cpu/i.test(`${t.name || ''} ${t.type || ''}`));
        let cpuTempMax = 0;
        let cpuTempSrc = '';
        (cpuZones.length ? cpuZones : thermals).forEach(t => {
          const v = parseFloat(t.temp_c) || 0;
          if (v > cpuTempMax) { cpuTempMax = v; cpuTempSrc = t.name || t.type || ''; }
        });
        const diCpuTempVal = document.getElementById('diCpuTempVal');
        const diCpuTempSub = document.getElementById('diCpuTempSub');
        if (diCpuTempVal) {
          diCpuTempVal.textContent = cpuTempMax > 0 ? `${cpuTempMax.toFixed(1)}°C` : 'N/A';
          diCpuTempVal.className = `di-val-pill ${cpuTempMax > 65 ? 'is-rose' : (cpuTempMax > 52 ? 'is-amber' : (cpuTempMax > 0 && cpuTempMax < 38 ? 'is-cyan' : 'is-emerald'))}`;
        }
        if (diCpuTempSub) {
          diCpuTempSub.textContent = cpuTempSrc ? `Peak sensor: ${cpuTempSrc}` : 'No CPU thermal zone reported';
        }
        // Main dashboard KPI tiles: CPU · Memory · Storage · Uptime
        const storList = Array.isArray(data.storage) ? data.storage : [];
        const ovStor = storList.find(s => s.mount === '/overlay') || storList.find(s => s.mount === '/') || storList[0];
        const diKpiTempEl = document.getElementById('diKpiTemp');
        if (diKpiTempEl) diKpiTempEl.textContent = cpuTempMax > 0 ? `${cpuTempMax.toFixed(0)}°C` : '--';
        const diStorEl = document.getElementById('diKpiStorage');
        if (diStorEl) diStorEl.textContent = ovStor ? String(ovStor.use_pct || '--') : '--';
        const diUptimeEl = document.getElementById('diKpiUptime');
        if (diUptimeEl) diUptimeEl.textContent = String(sys.uptime_str || '--').replace(/\s+/g, ' ').trim();
        const diHeroBoard = document.getElementById('diHeroBoardTitle');
        if (diHeroBoard) diHeroBoard.textContent = 'Device & Hardware';
        // Thermals
        renderDeviceInfoThermals(data.thermals || []);

        // Storage Partitions
        renderDeviceInfoStorage(data.storage || []);

        // Physical Ports
        renderDeviceInfoPorts(data.ports || []);

        // Network & IP Addressing
        renderDeviceInfoNetwork(data.network || {});

        // System & About Info (reuses authenticated /cgi-bin/device_info)
        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        const ver = String(sys.maxnet_version || '').trim();
        const bld = String(sys.maxnet_build || '').trim();
        const tag = String(sys.maxnet_tag || '').trim();
        const chanRaw = String(sys.maxnet_channel || '').trim();
        const chanLabel = chanRaw ? (chanRaw.charAt(0).toUpperCase() + chanRaw.slice(1).toLowerCase()) : 'Unknown';
        const buildTs = String(sys.maxnet_build_timestamp || '').trim();
        const owRel = String(sys.openwrt_release || '').trim();
        const owTgt = String(sys.openwrt_target || '').trim();
        const owArch = String(sys.openwrt_arch || '').trim();
        const owBase = [owRel, owTgt].filter(Boolean).join(' • ') || 'OpenWrt';
        const boardName = String(sys.board_name || '').trim();
        const modelStr = String(sys.model || 'MAXNET Gateway AX6000').trim();
        const kernelStr = String(sys.kernel || 'Linux 6.18').trim();
        const socStr = String(cpu.model || 'Unavailable').trim();
        const archStr = [cpu.architecture, owArch].filter((v, i, a) => v && a.indexOf(v) === i).join(' • ') || 'aarch64';
        const platLabel = String(sys.platform_family || '').trim() || (/mediatek|mt7986|filogic/i.test(socStr) ? 'MediaTek' : (/qualcomm|ipq95/i.test(socStr) ? 'Qualcomm' : 'Linux ARM64'));
        const hostStr = String(sys.hostname || '').trim();
        const baseMacStr = String(sys.base_mac || '').trim();
        const verLabel = ver && bld ? `${ver} (build #${bld})` : (ver || (bld ? `build #${bld}` : 'Unavailable'));

        setTxt('sysBoardModel', modelStr);
        setTxt('sysKernelVersion', kernelStr);
        setTxt('sysUptimeClock', `Uptime: ${sys.uptime_str || '--'} • Time: ${sys.local_time || '--'}`);
        setTxt('aboutBuildVersion', verLabel);
        setTxt('aboutHeroVersion', ver || verLabel);
        setTxt('aboutHeroChannel', chanRaw ? chanRaw.toUpperCase() : 'UNKNOWN');
        const heroChanEl = document.getElementById('aboutHeroChannel');
        if (heroChanEl) {
          const isBetaChan = chanRaw.toLowerCase() === 'beta';
          heroChanEl.classList.toggle('is-beta', isBetaChan);
          heroChanEl.style.color = '';
        }
        setTxt('aboutHeroBuild', bld ? `Build #${bld}` : 'Build --');
        setTxt('aboutHeroPlatform', platLabel);
        setTxt('aboutBuildTag', tag || (ver && bld ? `${ver}-b${bld}` : '--'));
        setTxt('aboutReleaseChannel', chanLabel);
        setTxt('aboutBuildTime', buildTs || 'Unavailable');
        setTxt('aboutOpenWrtBase', owBase);
        setTxt('aboutPlatformSoc', socStr);
        setTxt('aboutArch', archStr);
        setTxt('aboutBoardName', boardName || 'Unavailable');
        setTxt('aboutHostname', hostStr || 'Unavailable');
        setTxt('aboutBaseMac', baseMacStr || 'Unavailable');
        setTxt('aboutBuildModel', modelStr);
        setTxt('aboutBuildSoc', socStr);
        setTxt('aboutBuildKernel', kernelStr);
        if (ver) updateAboutMenuVersionLabel(ver);
        window._lastAboutSysSnapshot = {
          version: verLabel,
          tag: tag || (ver && bld ? `${ver}-b${bld}` : ''),
          channel: chanLabel,
          buildTime: buildTs,
          openwrtBase: owBase,
          kernel: kernelStr,
          model: modelStr,
          platformSoc: socStr,
          arch: archStr,
          boardName,
          hostname: hostStr,
          baseMac: baseMacStr,
          uptime: sys.uptime_str || ''
        };
        initAboutSupportLink();

      } catch (e) {
        console.error('fetchDeviceInfo error', e);
        setAboutBuildFallback();
        if (!window._diLoadedOnce) {
          _diLoadIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = getMaxnetLoadErrorHtml('Something went wrong', 'fetchDeviceInfo()');
          });
        }
      }
    }

export function renderDeviceInfoThermals(thermals) {
      const container = document.getElementById('sysThermalsContainer');
      const countEl = document.getElementById('sysThermalCount');
      if (!container) return;

      if (countEl) countEl.textContent = `${thermals.length} Zones`;

      if (thermals.length === 0) {
        container.innerHTML = '<div style="grid-column:1/-1; padding:12px 14px; color:var(--text-dim); font-size:11.5px;">No thermal zones detected.</div>';
        return;
      }

      container.innerHTML = thermals.map(t => {
        const val = parseFloat(t.temp_c);
        const hasVal = !Number.isNaN(val);
        const cls = !hasVal ? 'is-sky' : (val < 38 ? 'is-cyan' : (val <= 44 ? 'is-emerald' : (val <= 50 ? 'is-sky' : (val <= 60 ? 'is-amber' : 'is-rose'))));
        const pct = hasVal ? Math.min(100, Math.max(8, Math.round((val / 85) * 100))) : 0;
        return `
          <div class="di-thermal-card mn-reveal-enter">
            <div class="di-thermal-top">
              <span class="di-thermal-name" title="${escapeHtml(t.name || t.type)}">${escapeHtml(t.name || t.type)}</span>
              <span class="di-val-pill ${cls}">${hasVal ? `${val.toFixed(0)}&deg;C` : '--'}</span>
            </div>
            <div class="di-meter-track" style="margin-top:0;"><i class="${cls}" style="width:${pct}%;"></i></div>
            <span class="di-thermal-sub">${escapeHtml(t.type || 'sensor')}</span>
          </div>
        `;
      }).join('');
    }

export function renderDeviceInfoStorage(storage) {
      const container = document.getElementById('sysStorageContainer');
      if (!container) return;

      if (storage.length === 0) {
        container.innerHTML = '<div style="padding:10px 14px; color:var(--text-dim); font-size:11.5px;">No storage partitions available.</div>';
        return;
      }

      container.innerHTML = storage.map(s => {
        const pctNum = Math.min(100, Math.max(0, parseInt(String(s.use_pct || '0').replace(/[^0-9]/g, ''), 10) || 0));
        const cls = pctNum > 85 ? 'is-rose' : (pctNum > 65 ? 'is-amber' : 'is-emerald');
        return `
          <div class="setting-row-item pkg-expand-row">
            <div class="pkg-home-row-left" style="width:100%;">
              <span class="pkg-color-ico is-amber is-sm" aria-hidden="true">
                <svg viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>
              </span>
              <div class="setting-label-col" style="flex:1; min-width:0;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                  <span class="setting-label-bold" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.mount)}</span>
                  <span class="di-val-pill ${cls}">${escapeHtml(s.use_pct || `${pctNum}%`)}</span>
                </div>
                <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:11px;">${escapeHtml(s.used)} / ${escapeHtml(s.size)} &bull; ${escapeHtml(s.avail)} free &bull; ${escapeHtml(s.fs)}</span>
                <div class="di-meter-track"><i class="${cls}" style="width:${Math.max(2, pctNum)}%;"></i></div>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

export function renderDeviceInfoPorts(ports) {
      const container = document.getElementById('sysPortsContainer');
      if (!container) return;

      if (ports.length === 0) {
        container.innerHTML = '<div style="padding:10px 14px; color:var(--text-dim); font-size:11.5px;">No network ports detected.</div>';
        return;
      }

      container.innerHTML = ports.map(p => {
        const isUp = (p.status === 'UP');
        const speedStr = isUp ? `${p.speed || 'UP'}${p.duplex === 'full' ? ' FD' : ''}` : 'DOWN';
        const rxMb = (p.rx_bytes / 1048576).toFixed(1);
        const txMb = (p.tx_bytes / 1048576).toFixed(1);
        const isWan = /wan/i.test(p.label || p.iface || '');
        const icoCls = isUp ? (isWan ? 'is-cyan' : 'is-emerald') : 'is-indigo';

        return `
          <div class="setting-row-item">
            <div class="pkg-home-row-left" style="width:100%;">
              <span class="pkg-color-ico ${icoCls} is-sm" aria-hidden="true" style="${isUp ? '' : 'opacity:0.55;'}">
                <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 18v3M12 18v3M16 18v3M7 9h2M11 9h2M15 9h2"/></svg>
              </span>
              <div class="setting-label-col" style="flex:1; min-width:0;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                  <span class="setting-label-bold">${escapeHtml(p.label)}</span>
                  <span class="svc-state-pill ${isUp ? 'is-run' : 'is-stop'}">${escapeHtml(speedStr)}</span>
                </div>
                <div class="di-port-chips">
                  <span class="di-port-chip">${escapeHtml(p.iface)}</span>
                  ${p.ip ? `<span class="di-port-chip">${escapeHtml(p.ip)}</span>` : ''}
                  ${p.mac ? `<span class="di-port-chip">${escapeHtml(p.mac)}</span>` : ''}
                  <span class="di-port-chip">RX ${rxMb} MB</span>
                  <span class="di-port-chip">TX ${txMb} MB</span>
                </div>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }

export function renderDeviceInfoNetwork(net) {
      const container = document.getElementById('sysNetworkContainer');
      if (!container) return;
      if (!net || typeof net !== 'object' || Object.keys(net).length === 0) {
        container.innerHTML = '<div style="padding:10px 14px; color:var(--text-dim); font-size:11.5px;">Network addressing unavailable.</div>';
        return;
      }

      const subnetsList = Array.isArray(net.subnets) ? net.subnets : [];
      const subnetsSummary = subnetsList.length
        ? subnetsList.map(s => `${s.cidr} (${s.ip} / ${s.netmask})`).join(', ')
        : (net.lan_cidr ? `${net.lan_cidr} (${net.lan_ipv4 || '--'} / ${net.lan_netmask || '--'})` : (net.lan_ipv4 || '--'));

      const v6Addrs = Array.isArray(net.ipv6_global_addrs) ? net.ipv6_global_addrs : [];
      const v6Prefixes = Array.isArray(net.ipv6_prefixes) ? net.ipv6_prefixes : [];
      const lanV6Summary = [
        v6Addrs.length ? v6Addrs.join(', ') : '',
        net.lan_ipv6_ula ? `ULA: ${net.lan_ipv6_ula}` : '',
        v6Prefixes.length ? `Prefixes: ${v6Prefixes.join(', ')}` : ''
      ].filter(Boolean).join(' • ') || 'Not assigned';

      const dnsV4 = Array.isArray(net.dns_v4) && net.dns_v4.length ? net.dns_v4.join(', ') : '';
      const dnsV6 = Array.isArray(net.dns_v6) && net.dns_v6.length ? net.dns_v6.join(', ') : '';
      const dnsSummary = [dnsV4, dnsV6].filter(Boolean).join(' • ') || 'Auto / System Default';
      const gwSummary = [net.gateway_v4 ? `IPv4: ${net.gateway_v4}` : '', net.gateway_v6 ? `IPv6: ${net.gateway_v6}` : ''].filter(Boolean).join(' • ') || 'Offline';

      const globeSvg = '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>';
      const shieldSvg = '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>';
      const rows = [
        { cls: 'is-cyan', svg: globeSvg, label: 'Public IPv4 Address', value: net.public_ipv4 || '', display: net.public_ipv4 || 'Unavailable (Offline / NAT)', sub: 'External internet IPv4 visible to public servers' },
        { cls: 'is-violet', svg: globeSvg, label: 'Public IPv6 Address', value: net.public_ipv6 || '', display: net.public_ipv6 || 'Unavailable (IPv4 Only)', sub: 'Globally reachable router IPv6 address (2000::/3)' },
        { cls: 'is-emerald', svg: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>', label: 'WAN Uplink Interface IP', value: net.wan_ipv4 || '', display: net.wan_ipv4 ? `${net.wan_ipv4}${net.wan_dev ? ' (' + net.wan_dev + ')' : ''}` : 'Disconnected', sub: 'Active upstream carrier or ISP WAN IPv4' },
        { cls: 'is-sky', svg: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>', label: 'LAN IPv4 & Subnets', value: subnetsSummary, display: subnetsSummary, sub: `Gateway LAN IP: ${net.lan_ipv4 || '--'} • Mask: ${net.lan_netmask || '--'}` },
        { cls: 'is-indigo', svg: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>', label: 'LAN IPv6 & Routed Prefixes', value: v6Addrs.join(', ') || net.lan_ipv6_ula || '', display: lanV6Summary, sub: 'Assigned global IPv6 addresses, ULA & delegated /64 prefixes' },
        { cls: 'is-blue', svg: '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>', label: 'Default Gateways', value: [net.gateway_v4, net.gateway_v6].filter(Boolean).join(', '), display: gwSummary, sub: 'Upstream IPv4 & IPv6 next-hop gateways' },
        { cls: 'is-amber', svg: shieldSvg, label: 'DNS Resolvers', value: [dnsV4, dnsV6].filter(Boolean).join(', '), display: dnsSummary, sub: 'Upstream recursive DNS servers in use' },
        { cls: 'is-rose', svg: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/>', label: 'Bridge MAC Address', value: net.lan_mac || '', display: net.lan_mac || '--', sub: `Operating Mode: ${(net.mode || 'router').toUpperCase()}` }
      ];

      container.innerHTML = rows.map(row => {
        const copyVal = row.value || '';
        const copyAttrs = copyVal
          ? `class="setting-row-item setting-clickable-row" role="button" tabindex="0" data-copy="${escapeHtml(copyVal)}" data-label="${escapeHtml(row.label)}" onclick="copyTextToClipboard(this.getAttribute('data-copy'), this.getAttribute('data-label') + ' copied')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();copyTextToClipboard(this.getAttribute('data-copy'), this.getAttribute('data-label') + ' copied');}" style="cursor:pointer;"`
          : 'class="setting-row-item"';
        const copyBtn = copyVal
          ? `<div class="setting-control-col"><button type="button" class="round-action-btn" data-copy="${escapeHtml(copyVal)}" data-label="${escapeHtml(row.label)}" onclick="event.stopPropagation(); copyTextToClipboard(this.getAttribute('data-copy'), this.getAttribute('data-label') + ' copied')" title="Copy ${escapeHtml(row.label)}"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button></div>`
          : '';
        return `
          <div ${copyAttrs}>
            <div class="pkg-home-row-left" style="min-width:0; flex:1;">
              <span class="pkg-color-ico ${row.cls} is-sm" aria-hidden="true"><svg viewBox="0 0 24 24">${row.svg}</svg></span>
              <div class="setting-label-col" style="min-width:0; flex:1;">
                <span class="setting-label-bold">${escapeHtml(row.label)}</span>
                <span class="setting-label-sub" style="font-family:var(--font-mono); color:${copyVal ? 'var(--text-main)' : 'var(--text-dim)'}; word-break:break-all; margin-top:2px;">${escapeHtml(row.display)}</span>
                <span class="setting-label-sub" style="font-size:10.5px; opacity:0.8;">${escapeHtml(row.sub)}</span>
              </div>
            </div>
            ${copyBtn}
          </div>
        `;
      }).join('');
    }

export function toggleSysInfoMoreMenu(ev) {
        if (ev) ev.stopPropagation();
        const dd = document.getElementById('sysInfoMoreMenuDropdown');
        const btn = document.getElementById('sysInfoMoreMenuAction');
        if (!dd) return;
        const open = dd.style.display !== 'block';
        dd.style.display = open ? 'block' : 'none';
        if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
          setTimeout(() => document.addEventListener('click', _sysInfoOutsideMenuClick, { once: true }), 0);
        }
      }

export function _sysInfoOutsideMenuClick(e) {
        const wrap = document.getElementById('sysInfoMoreMenuWrap');
        if (wrap && e.target && wrap.contains(e.target)) {
          document.addEventListener('click', _sysInfoOutsideMenuClick, { once: true });
          return;
        }
        closeSysInfoMoreMenu();
      }

export function closeSysInfoMoreMenu() {
        const dd = document.getElementById('sysInfoMoreMenuDropdown');
        const btn = document.getElementById('sysInfoMoreMenuAction');
        if (dd) dd.style.display = 'none';
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }

export function startHealthHistoryPoll() {
        stopHealthHistoryPoll();
        fetchHealthHistory();
        window._healthPollTimer = setInterval(() => {
          if (window._currentSettingPage !== 'acc-sys-info') { stopHealthHistoryPoll(); return; }
          if (document.hidden) return;
          fetchHealthHistory();
        }, 5000);
      }

export function stopHealthHistoryPoll() {
        if (window._healthPollTimer) { clearInterval(window._healthPollTimer); window._healthPollTimer = null; }
      }

export function switchDeviceHwTab(tab) {
        const t = (tab === 'settings') ? 'settings' : 'overview';
        window._deviceHwTab = t;
        document.querySelectorAll('#dhwViewTabs .tr-view-tab').forEach(b => {
          const active = b.dataset.dhwTab === t;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        const pOv = document.getElementById('dhwTabOverview');
        const pSt = document.getElementById('dhwTabSettings');
        if (pOv) pOv.style.display = t === 'overview' ? 'flex' : 'none';
        if (pSt) pSt.style.display = t === 'settings' ? 'flex' : 'none';
        if (typeof window.resetSettingsScroll === 'function') window.resetSettingsScroll();
      }
window.switchDeviceHwTab = switchDeviceHwTab;

export function refreshDeviceAndHealth() {
        if (typeof fetchDeviceInfo === 'function') fetchDeviceInfo();
        fetchHealthHistory();
        fetchHardwareInfoPanel();
        if (typeof window.fetchHwGesturesConfig === 'function') window.fetchHwGesturesConfig();
        if (typeof window.loadUsbVbusStatus === 'function') window.loadUsbVbusStatus();
        if (typeof window.fetchKernelTuning === 'function') window.fetchKernelTuning();
      }

export function setHealthHistoryRange(rng) {
        window._healthRange = (rng === '1h' || rng === '24h' || rng === '7d') ? rng : 'live';
        document.querySelectorAll('#diHealthRangeSeg button').forEach(b => {
          b.classList.toggle('is-active', b.dataset.hrange === window._healthRange);
        });
        fetchHealthHistory();
      }

export function toggleHealthSeries(key) {
        if (!window._healthSeriesVis) window._healthSeriesVis = { cpu: true, mem: true, zram: true, temp: true, net: true };
        window._healthSeriesVis[key] = !window._healthSeriesVis[key];
        document.querySelectorAll('#diMultiLegend .di-leg-pill').forEach(b => {
          b.classList.toggle('is-active', !!window._healthSeriesVis[b.dataset.series]);
        });
        if (window._lastHealthSnap) renderHealthHistoryCharts(window._lastHealthSnap);
      }

export async function fetchHealthHistory() {
        try {
          const res = await apiFetch(`/api/health-history?range=${encodeURIComponent(window._healthRange || 'live')}`);
          if (!res.ok) return;
          const d = await res.json();
          if (!d || d.status !== 'ok') return;
          window._lastHealthSnap = d;
          renderHealthHistoryCharts(d);
        } catch (e) {}
      }

export async function runProtectionScan() {
        try {
          const res = await apiFetch('/api/health-history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'scan' }) });
          const d = await res.json();
          if (d && d.status === 'ok') {
            window._lastHealthSnap = d;
            renderHealthHistoryCharts(d);
            if (typeof showToast === 'function') showToast(`MAXNET Protection: ${d.protection?.score || '--'}% (${d.protection?.grade || 'OK'})`, 'success');
          }
        } catch (e) {}
      }

export async function dropRouterRamCaches() {
        try {
          const res = await apiFetch('/api/health-history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'drop_caches' }) });
          const d = await res.json();
          if (d && d.status === 'ok') {
            window._lastHealthSnap = d;
            renderHealthHistoryCharts(d);
            if (typeof fetchDeviceInfo === 'function') fetchDeviceInfo();
            if (typeof showToast === 'function') showToast('RAM page caches cleared safely', 'success');
          }
        } catch (e) {
          if (typeof showToast === 'function') showToast('Cache clear failed', 'error');
        }
      }

export function exportHealthHistoryJson() {
        const rng = window._healthRange || '7d';
        window.open(`/api/health-history/export?range=${encodeURIComponent(rng)}`, '_blank', 'noopener,noreferrer');
      }

export async function clearHealthHistory() {
        try {
          const res = await apiFetch('/api/health-history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clear_history' }) });
          const d = await res.json();
          if (d && d.status === 'ok') {
            window._lastHealthSnap = d;
            renderHealthHistoryCharts(d);
            if (typeof showToast === 'function') showToast('7-day history reset', 'success');
          }
        } catch (e) {}
      }

export function _buildMiniLineSvg(elId, vals, color, maxVal, extraVals = null, extraColor = '') {
        const svg = document.getElementById(elId);
        if (!svg) return;
        const vb = (svg.getAttribute('viewBox') || '0 0 320 78').split(/\s+/).map(Number);
        const W = vb[2] || 320, H = vb[3] || 78, padT = 8, padB = 8;
        const grid = `<line x1="0" y1="${padT}" x2="${W}" y2="${padT}" stroke="rgba(148,163,184,0.13)"/><line x1="0" y1="${(H/2).toFixed(1)}" x2="${W}" y2="${(H/2).toFixed(1)}" stroke="rgba(148,163,184,0.10)"/><line x1="0" y1="${H-padB}" x2="${W}" y2="${H-padB}" stroke="rgba(148,163,184,0.16)"/>`;
        if (!vals || vals.length < 2) {
          svg.innerHTML = grid + `<text x="${W/2}" y="${H/2+4}" text-anchor="middle" fill="var(--text-dim)" font-size="10.5">Collecting...</text>`;
          return;
        }
        const m = Math.max(1, maxVal);
        const step = W / (vals.length - 1);
        const yOf = (v) => padT + (H - padT - padB) * (1 - Math.min(1, Math.max(0, Number(v) || 0) / m));
        const pts = vals.map((v, i) => `${(i * step).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
        const area = `M 0,${H - padB} L ${vals.map((v, i) => `${(i * step).toFixed(1)},${yOf(v).toFixed(1)}`).join(' L ')} L ${W},${H - padB} Z`;
        let extra = '';
        if (extraVals && extraVals.length === vals.length) {
          const ePts = extraVals.map((v, i) => `${(i * step).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
          extra = `<polyline points="${ePts}" fill="none" stroke="${extraColor}" stroke-width="1.8" stroke-dasharray="4 2" opacity="0.9"/>`;
        }
        svg.innerHTML = `${grid}<path d="${area}" fill="${color}" fill-opacity="0.16"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${extra}`;
      }

export function renderHealthHistoryCharts(d) {
        const prot = d.protection || {};
        const score = Math.max(0, Math.min(100, Number(prot.score) || 0));
        const ringColor = score >= 88 ? '#10b981' : (score >= 72 ? '#38bdf8' : (score >= 50 ? '#f59e0b' : '#ef4444'));
        const ringFg = document.getElementById('diProtRingFg');
        const scoreEl = document.getElementById('diProtScoreVal');
        if (ringFg) {
          ringFg.style.stroke = ringColor;
          ringFg.style.strokeDashoffset = (188.5 * (1 - score / 100)).toFixed(1);
        }
        if (scoreEl) { scoreEl.textContent = `${score}%`; scoreEl.style.color = ringColor; }
        const stPill = document.getElementById('diHistStoragePill');
        if (stPill) {
          const usedK = ((Number(d.storage_used_bytes) || 0) / 1024).toFixed(1);
          const limK = Math.round((Number(d.storage_limit_bytes) || 98304) / 1024);
          stPill.textContent = `tmpfs · ${usedK} / ${limK} KB`;
        }
        const hist = Array.isArray(d.history) ? d.history : [];
        const latest = d.latest || {};
        const setTxt = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; };
        const latestPhysVal = latest.phys !== undefined ? Number(latest.phys) : Number(latest.mem);
        const rxNow = Number(latest.rx) || 0;
        const txNow = Number(latest.tx) || 0;
        setTxt('diLegValCpu', `${Math.round(Number(latest.cpu) || 0)}%`);
        setTxt('diLegValMem', `${Math.round(latestPhysVal || 0)}%`);
        setTxt('diLegValZram', `${Math.round(Number(latest.zram) || 0)}%`);
        setTxt('diLegValTemp', latest.temp > 0 ? `${Number(latest.temp).toFixed(1)}°C` : '--');
        setTxt('diLegValNet', `↓${rxNow.toFixed(1)} ↑${txNow.toFixed(1)}`);

        // SINGLE UNIFIED PROFESSIONAL MULTI-SERIES CHART (CPU, RAM, ZRAM, TEMP, NET RX/TX)
        const mSvg = document.getElementById('diMultiChartSvg');
        if (mSvg) {
          const W = 680, H = 192, padL = 28, padR = 8, padT = 14, padB = 22;
          const plotW = W - padL - padR, plotH = H - padT - padB;
          const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
            const y = padT + plotH * (1 - f);
            const lbl = f === 0 || f === 0.5 || f === 1 ? `<text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--text-dim)" font-size="9" font-family="var(--font-mono)">${Math.round(f * 100)}%</text>` : '';
            return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,${f === 0 ? '0.22' : '0.11'})" stroke-dasharray="${f === 0 || f === 1 ? 'none' : '3 4'}"/>${lbl}`;
          }).join('');
          if (hist.length < 2) {
            mSvg.innerHTML = grid + `<text x="${(padL + W - padR)/2}" y="${padT + plotH/2 + 4}" text-anchor="middle" fill="var(--text-dim)" font-size="12">Collecting live telemetry samples...</text>`;
          } else {
            const vis = window._healthSeriesVis || { cpu: true, mem: true, zram: true, temp: true, net: true };
            const step = plotW / (hist.length - 1);
            const maxNet = Math.max(5, ...hist.map(p => Math.max(Number(p.rx) || 0, Number(p.tx) || 0))) * 1.15;
            const yPct = (v) => padT + plotH * (1 - Math.min(1, Math.max(0, v) / 100));
            const defs = `<defs>
              <linearGradient id="mnCpuGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></linearGradient>
              <linearGradient id="mnMemGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10b981" stop-opacity="0.18"/><stop offset="100%" stop-color="#10b981" stop-opacity="0"/></linearGradient>
              <linearGradient id="mnNetGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#06b6d4" stop-opacity="0.18"/><stop offset="100%" stop-color="#06b6d4" stop-opacity="0"/></linearGradient>
            </defs>`;
            const mkSeries = (arr, col, gradId = '', dashed = false) => {
              const coords = arr.map((v, i) => `${(padL + i * step).toFixed(1)},${yPct(v).toFixed(1)}`);
              const area = gradId ? `<path d="M ${padL},${padT + plotH} L ${coords.join(' L ')} L ${W - padR},${padT + plotH} Z" fill="url(#${gradId})"/>` : '';
              const lastPt = coords[coords.length - 1].split(',');
              const dot = dashed ? '' : `<circle cx="${lastPt[0]}" cy="${lastPt[1]}" r="3" fill="${col}" stroke="var(--bg-card,#0b1120)" stroke-width="1.2"/>`;
              return `${area}<polyline points="${coords.join(' ')}" fill="none" stroke="${col}" stroke-width="${dashed ? '1.6' : '2.05'}" ${dashed ? 'stroke-dasharray="4 3"' : ''} stroke-linejoin="round" stroke-linecap="round" opacity="${dashed ? '0.88' : '0.96'}"/>${dot}`;
            };
            const parts = [];
            if (vis.net) {
              parts.push(mkSeries(hist.map(p => ((Number(p.rx) || 0) / maxNet) * 100), '#06b6d4', 'mnNetGrad'));
              parts.push(mkSeries(hist.map(p => ((Number(p.tx) || 0) / maxNet) * 100), '#fb7185', '', true));
            }
            if (vis.zram) parts.push(mkSeries(hist.map(p => Number(p.zram) || 0), '#a855f7'));
            if (vis.temp) parts.push(mkSeries(hist.map(p => Number(p.temp) || 0), '#f59e0b'));
            if (vis.mem) parts.push(mkSeries(hist.map(p => Number(p.phys !== undefined ? p.phys : p.mem) || 0), '#10b981', 'mnMemGrad'));
            if (vis.cpu) parts.push(mkSeries(hist.map(p => Number(p.cpu) || 0), '#38bdf8', 'mnCpuGrad'));
            const tFmt = (ts) => {
              const dt = new Date((Number(ts) || 0) * 1000);
              return (window._healthRange === '7d') ? `${dt.getDate()}/${dt.getMonth()+1}` : dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            };
            const lbls = `<text x="${padL}" y="${H-5}" fill="var(--text-dim)" font-size="9.5" font-family="var(--font-mono)">${tFmt(hist[0].ts)}</text><text x="${(padL + W - padR)/2}" y="${H-5}" text-anchor="middle" fill="var(--text-dim)" font-size="9" font-family="var(--font-mono)">Net scale: ${maxNet.toFixed(0)} Mbps (TX dashed)</text><text x="${W-padR}" y="${H-5}" text-anchor="end" fill="var(--text-dim)" font-size="9.5" font-family="var(--font-mono)">${tFmt(hist[hist.length-1].ts)}</text>`;
            mSvg.innerHTML = defs + grid + parts.join('') + lbls;
          }
        }
      }

export function startHardwarePoll() {
        stopHardwarePoll();
        fetchHardwareInfoPanel();
        window._hwPollTimer = setInterval(() => {
          if (window._currentSettingPage !== 'acc-sys-info') { stopHardwarePoll(); return; }
          if (document.hidden) return;
          fetchHardwareInfoPanel();
        }, 5000);
      }

export function stopHardwarePoll() {
        if (window._hwPollTimer) { clearInterval(window._hwPollTimer); window._hwPollTimer = null; }
      }

export function setHwHistoryRange(rng) {
        window._hwRange = (rng === '1h') ? '1h' : 'live';
        document.querySelectorAll('#hwRangeSeg button').forEach(b => b.classList.toggle('is-active', b.dataset.hwrange === window._hwRange));
        fetchHardwareInfoPanel();
      }

export function toggleHwRailSeries(name) {
        if (!window._hwRailVis) window._hwRailVis = {};
        const cur = window._hwRailVis[name];
        window._hwRailVis[name] = (cur === false);
        if (window._lastHwSnap) renderHardwareTelemetry(window._lastHwSnap);
      }

export async function ackHardwareOutage() {
        try {
          const res = await apiFetch('/api/hardware-info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ack_outage', range: window._hwRange || 'live' }) });
          const hw = await res.json();
          if (hw && hw.status === 'ok') {
            window._lastHwSnap = hw;
            renderHardwareTelemetry(hw);
            if (typeof showToast === 'function') showToast('Power outage alert acknowledged', 'success');
          }
        } catch (e) {}
      }

export async function clearHardwarePowerLog() {
        try {
          const res = await apiFetch('/api/hardware-info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clear_power_events', range: window._hwRange || 'live' }) });
          const hw = await res.json();
          if (hw && hw.status === 'ok') {
            window._lastHwSnap = hw;
            renderHardwareTelemetry(hw);
            if (typeof showToast === 'function') showToast('Power outage log cleared', 'success');
          }
        } catch (e) {}
      }

export function _fmtHwUptime(sec) {
        sec = Math.max(0, Math.floor(Number(sec) || 0));
        const d = Math.floor(sec / 86400);
        const h = Math.floor((sec % 86400) / 3600);
        const m = Math.floor((sec % 3600) / 60);
        if (d > 0) return `${d}d ${h}h ${m}m`;
        if (h > 0) return `${h}h ${m}m`;
        return `${m}m`;
      }

export function renderHardwareTelemetry(hw) {
        const setTxt = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; };
        const leds = Array.isArray(hw.leds) ? hw.leds : [];
        const usbs = Array.isArray(hw.usb_devices) ? hw.usb_devices : [];
        const radios = Array.isArray(hw.radios) ? hw.radios : [];
        const regs = Array.isArray(hw.regulators) ? hw.regulators : [];
        const ps = Array.isArray(hw.power_sensors) ? hw.power_sensors : [];
        const btns = Array.isArray(hw.buttons) ? hw.buttons : [];
        const health = hw.health || {};
        const pwr = hw.power_state || {};
        const faults = hw.usb_faults || {};
        const hist = Array.isArray(hw.history) ? hw.history : [];
        const railNames = Array.isArray(hw.rail_names) ? hw.rail_names : [];

        // Hero ring & summary (NO device name shown)
        const score = Math.max(0, Math.min(100, Number(health.score) || 0));
        const ringColor = score >= 88 ? '#10b981' : (score >= 72 ? '#38bdf8' : (score >= 50 ? '#f59e0b' : '#ef4444'));
        const heroCard = document.getElementById('hwHealthHeroCard');
        if (heroCard) {
          heroCard.classList.toggle('is-warn', score < 72 && score >= 50);
          heroCard.classList.toggle('is-crit', score < 50);
        }
        const ringFg = document.getElementById('hwHealthRingFg');
        if (ringFg) {
          ringFg.style.stroke = ringColor;
          ringFg.style.strokeDashoffset = (188.5 * (1 - score / 100)).toFixed(1);
        }
        const scoreEl = document.getElementById('hwHealthScoreVal');
        if (scoreEl) { scoreEl.textContent = `${score}%`; scoreEl.style.color = ringColor; }
        setTxt('hwOverviewBoard', 'Hardware Health');
        const outageCnt = Number(pwr.outage_count) || 0;
        const railFaults = Number(hw.rail_fault_count) || 0;
        const pwrShort = pwr.unacked_outage ? 'Outage' : (railFaults > 0 || faults.over_current ? 'Fault' : 'Stable');
        setTxt('hwHeroSummarySub', `Uptime ${_fmtHwUptime(hw.uptime_sec)}`);
        setTxt('hwKpiPower', pwrShort);
        setTxt('hwKpiOutages', String(outageCnt));
        setTxt('hwKpiRails', railFaults > 0 ? `${railFaults} Fault` : `${regs.length} OK`);
        const latestS = hist.length ? hist[hist.length - 1] : {};
        const drawMA = hw.current_supported ? (Number(latestS.curr_ma) || 0) : (Number(hw.usb_power_budget_ma) || 0);
        setTxt('hwKpiUsbDraw', `${Math.round(drawMA)} mA`);

        // Power cut history (simple, human-readable timeline: day, off -> on time, duration)
        const _fmtCutDur = (sec) => {
          sec = Math.max(0, Math.floor(Number(sec) || 0));
          if (sec < 60) return `${sec}s`;
          const d = Math.floor(sec / 86400);
          const h = Math.floor((sec % 86400) / 3600);
          const m = Math.floor((sec % 3600) / 60);
          if (d > 0) return `${d}d ${h}h ${m}m`;
          if (h > 0) return `${h}h ${m}m`;
          return `${m}m`;
        };
        const _fmtCutTime = (ts) => {
          const dt = new Date(ts * 1000);
          if (isNaN(dt.getTime())) return '--';
          return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        };
        const _fmtCutDay = (ts) => {
          const dt = new Date(ts * 1000);
          if (isNaN(dt.getTime())) return '--';
          return dt.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
        };
        setTxt('hwPowerStatusMeta', `${outageCnt} cut${outageCnt === 1 ? '' : 's'} · ${Number(pwr.clean_reboot_count) || 0} restart${(Number(pwr.clean_reboot_count) || 0) === 1 ? '' : 's'}`);
        const pwrBox = document.getElementById('hwPowerStateContainer');
        if (pwrBox) {
          const lastType = pwr.last_boot_type || 'baseline';
          const isOutage = lastType === 'power_outage' || lastType === 'watchdog_reset' || lastType === 'kernel_crash' || !!pwr.unacked_outage;
          const statusTitle = isOutage ? 'Power Cut Detected' : 'Power Steady';
          const statusPill = isOutage ? 'is-stop' : 'is-run';
          const statusLabel = isOutage ? 'CUT' : 'OK';
          const iconCol = isOutage ? 'is-rose' : 'is-emerald';
          const evs = Array.isArray(pwr.events) ? pwr.events.slice(0, 8) : [];
          const evRows = evs.map(ev => {
            const onTs = Number(ev.on_ts || ev.ts) || 0;
            let offTs = Number(ev.off_ts) || 0;
            let durSec = Number(ev.duration_sec) || 0;
            if (!durSec && ev.detail) {
              const m = String(ev.detail).match(/off\s*~?\s*(\d+)s/i);
              if (m) durSec = Number(m[1]) || 0;
            }
            if (!offTs && durSec > 0 && onTs > durSec) offTs = onTs - durSec;
            const dayTxt = onTs > 0 ? _fmtCutDay(onTs) : '--';
            const isCut = ev.type === 'power_outage' || ev.type === 'watchdog_reset' || ev.type === 'kernel_crash';
            const isBase = ev.type === 'baseline';
            const kindTxt = ev.type === 'power_outage' ? 'Light / power cut'
              : ev.type === 'clean_reboot' ? 'Clean restart'
              : ev.type === 'watchdog_reset' ? 'Watchdog reset'
              : ev.type === 'kernel_crash' ? 'Crash restart'
              : 'Monitoring started';
            const spanHtml = isBase
              ? `Since ${_fmtCutTime(onTs)}`
              : (offTs > 0 && onTs > 0 ? `${_fmtCutTime(offTs)} → ${_fmtCutTime(onTs)}` : `Back at ${_fmtCutTime(onTs)}`);
            const subHtml = isBase
              ? 'New power cuts will appear here'
              : (offTs > 0 ? kindTxt : `${kindTxt} · exact off time unavailable`);
            const durCls = isCut ? 'is-outage' : (ev.type === 'clean_reboot' ? 'is-reboot' : 'is-ok');
            const durLbl = isBase ? 'ACTIVE' : (durSec > 0 ? `${_fmtCutDur(durSec)} off` : (isCut ? 'CUT' : 'OK'));
            return `<div class="hw-cut-row"><div class="hw-cut-main"><span class="hw-cut-day">${escapeHtml(dayTxt)}</span><span class="hw-cut-span">${escapeHtml(spanHtml)}</span><span class="hw-cut-sub">${escapeHtml(subHtml)}</span></div><span class="hw-cut-dur ${durCls}">${escapeHtml(durLbl)}</span></div>`;
          }).join('');
          pwrBox.innerHTML = `
            <div class="mn-reveal-enter">
              <div class="setting-row-item" style="gap:10px; flex-wrap:wrap;">
                <div class="pkg-home-row-left" style="flex:1; min-width:190px;">
                  <span class="pkg-color-ico ${iconCol} is-sm"><svg viewBox="0 0 24 24"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg></span>
                  <div class="setting-label-col">
                    <span class="setting-label-bold">${escapeHtml(statusTitle)}</span>
                    <span class="setting-label-sub">${outageCnt} power cut${outageCnt === 1 ? '' : 's'} recorded · ${Number(pwr.clean_reboot_count) || 0} clean restart${(Number(pwr.clean_reboot_count) || 0) === 1 ? '' : 's'}</span>
                  </div>
                </div>
                <div class="hw-pwr-actions">
                  <span class="svc-state-pill ${statusPill}">${statusLabel}</span>
                  ${pwr.unacked_outage ? `<button type="button" class="hw-mini-btn" onclick="ackHardwareOutage()">Acknowledge</button>` : ''}
                  ${evs.length > 1 ? `<button type="button" class="hw-mini-btn is-danger" onclick="clearHardwarePowerLog()">Clear</button>` : ''}
                </div>
              </div>
              ${evRows}
            </div>
          `;
        }

        // Tmpfs usage pill
        const stPill = document.getElementById('hwHistStoragePill');
        if (stPill) {
          const usedK = ((Number(hw.storage_used_bytes) || 0) / 1024).toFixed(1);
          const limK = Math.round((Number(hw.storage_limit_bytes) || 32768) / 1024);
          stPill.textContent = `tmpfs · ${usedK} / ${limK} KB`;
        }

        // Voltage rails multi-line SVG chart
        const palette = ['#f59e0b', '#38bdf8', '#10b981', '#a855f7', '#fb7185', '#06b6d4'];
        if (!window._hwRailVis) window._hwRailVis = {};
        const legEl = document.getElementById('hwRailLegend');
        if (legEl) {
          legEl.innerHTML = railNames.map((nm, i) => {
            const col = palette[i % palette.length];
            const active = window._hwRailVis[nm] !== false;
            const curV = (regs.find(r => r.name === nm) || {}).volts;
            const vTxt = curV !== undefined ? ` ${Number(curV).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}V` : '';
            return `<button type="button" class="di-leg-pill${active ? ' is-active' : ''}" data-rail="${escapeHtml(nm)}" onclick="toggleHwRailSeries(this.dataset.rail)"><i style="background:${col};"></i>${escapeHtml(nm)}${vTxt}</button>`;
          }).join('');
        }
        const vSvg = document.getElementById('hwVoltChartSvg');
        if (vSvg) {
          const W = 680, H = 132, padT = 12, padB = 18;
          const grid = [0, 0.5, 1].map(f => {
            const y = padT + (H - padT - padB) * (1 - f);
            return `<line x1="0" y1="${y.toFixed(1)}" x2="${W}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.14)"/>`;
          }).join('');
          const activeRails = railNames.filter(n => window._hwRailVis[n] !== false);
          if (hist.length < 2 || !activeRails.length) {
            vSvg.innerHTML = grid + `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="var(--text-dim)" font-size="12">Collecting live voltage samples...</text>`;
            setTxt('hwVoltRangeVal', '--');
          } else {
            let minV = Infinity, maxV = -Infinity;
            activeRails.forEach(n => hist.forEach(p => {
              const v = p.rails ? Number(p.rails[n]) : NaN;
              if (!isNaN(v) && v > 0) { if (v < minV) minV = v; if (v > maxV) maxV = v; }
            }));
            if (!isFinite(minV)) { minV = 0; maxV = 5; }
            const span = Math.max(0.4, maxV - minV);
            const lo = Math.max(0, minV - span * 0.12);
            const hi = maxV + span * 0.12;
            const step = W / (hist.length - 1);
            const yV = (v) => padT + (H - padT - padB) * (1 - Math.min(1, Math.max(0, (v - lo) / (hi - lo))));
            const lines = railNames.map((n, idx) => {
              if (window._hwRailVis[n] === false) return '';
              const pts = hist.map((p, i) => {
                const v = p.rails ? Number(p.rails[n]) : 0;
                return `${(i * step).toFixed(1)},${yV(v || lo).toFixed(1)}`;
              }).join(' ');
              return `<polyline points="${pts}" fill="none" stroke="${palette[idx % palette.length]}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>`;
            }).join('');
            const tFmt = (ts) => new Date((Number(ts) || 0) * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const lbls = `<text x="2" y="${H-3}" fill="var(--text-dim)" font-size="9.5" font-family="var(--font-mono)">${tFmt(hist[0].ts)}</text><text x="${W-2}" y="${H-3}" text-anchor="end" fill="var(--text-dim)" font-size="9.5" font-family="var(--font-mono)">${tFmt(hist[hist.length-1].ts)}</text>`;
            vSvg.innerHTML = grid + lines + lbls;
            setTxt('hwVoltRangeVal', `${minV.toFixed(2)}V – ${maxV.toFixed(2)}V`);
          }
        }

        // Current / USB Power Budget chart (honest source labeling)
        const cTitle = document.getElementById('hwCurrChartTitle');
        const cNote = document.getElementById('hwCurrChartNote');
        if (hw.current_supported) {
          if (cTitle) cTitle.textContent = 'Live Current Draw';
          if (cNote) cNote.textContent = 'Real-time hwmon current sensor reading (mA).';
          setTxt('hwCurrLatestVal', `${Math.round(Number(latestS.curr_ma) || 0)} mA`);
          const cVals = hist.map(p => Number(p.curr_ma) || 0);
          _buildMiniLineSvg('hwCurrChartSvg', cVals, '#06b6d4', Math.max(500, ...cVals) * 1.2);
        } else {
          const curBudget = Number(hw.usb_power_budget_ma) || 0;
          const hasExtUsb = (usbs || []).some(u => u && !u.is_root_hub);
          if (cTitle) cTitle.textContent = 'USB Power Budget';
          if (cNote) {
            cNote.textContent = (hasExtUsb && curBudget === 0)
              ? 'No inline current sensor on this router board; connected USB device reported 0 mA bMaxPower (common for HDD enclosures / self-powered drives).'
              : 'Max negotiated USB budget (bMaxPower mA), not live current draw; router hardware has no inline current/wattage meter.';
          }
          setTxt('hwCurrLatestVal', (hasExtUsb && curBudget === 0) ? 'N/A (No sensor)' : `${curBudget} mA`);
          const cVals = hist.map(p => Number(p.usb_ma) || 0);
          _buildMiniLineSvg('hwCurrChartSvg', cVals, '#06b6d4', Math.max(500, ...cVals, curBudget) * 1.25);
        }

        // Blended live RGB LED orb inside Overview hero card (shows mixed colors: Purple, Cyan, Amber, White, etc.)
        const heroOrb = document.getElementById('diHeroRgbLed');
        const heroTxt = document.getElementById('diHeroRgbText');
        if (heroOrb && leds.length) {
          const { col, label, anyBlink } = computeRgbLedState(leds);
          heroOrb.style.background = col;
          heroOrb.style.boxShadow = 'none';
          heroOrb.classList.toggle('is-blink', anyBlink);
          if (heroTxt) heroTxt.textContent = anyBlink ? `${label} · Pulse` : label;
        }

        // Voltage, current & power rails list
        const railsBox = document.getElementById('hwPowerRailsContainer');
        if (railsBox) {
          const rows = [];
          regs.forEach(r => {
            const bad = r.ok === false;
            rows.push(`
              <div class="setting-row-item">
                <div class="pkg-home-row-left">
                  <span class="pkg-color-ico ${bad ? 'is-rose' : 'is-amber'} is-sm"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span>
                  <div class="setting-label-col">
                    <span class="setting-label-bold">${escapeHtml(r.name)}</span>
                    <span class="setting-label-sub">${escapeHtml(r.id)} &bull; ${bad ? escapeHtml(r.fault || 'Fault') : `Regulator ${escapeHtml(r.state || 'enabled')}`}</span>
                  </div>
                </div>
                <span class="di-val-pill ${bad ? 'is-rose' : 'is-amber'}">${Number(r.volts).toFixed(3).replace(/0+$/, '').replace(/\.$/, '')} V</span>
              </div>
            `);
          });
          ps.forEach(p => {
            rows.push(`
              <div class="setting-row-item">
                <div class="pkg-home-row-left">
                  <span class="pkg-color-ico is-cyan is-sm"><svg viewBox="0 0 24 24"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg></span>
                  <div class="setting-label-col">
                    <span class="setting-label-bold">${escapeHtml(p.name)}</span>
                    <span class="setting-label-sub">Live hwmon ${escapeHtml(p.kind)}</span>
                  </div>
                </div>
                <span class="di-val-pill is-cyan">${escapeHtml(String(p.value))} ${escapeHtml(p.unit)}</span>
              </div>
            `);
          });
          if (!hw.current_supported && !hw.power_supported) {
            rows.push(`
              <div class="setting-row-item">
                <span class="setting-label-sub" style="margin:0;">Current (mA) / Wattage meter is not exposed by this router board's hardware sensors.</span>
              </div>
            `);
          }
          railsBox.innerHTML = rows.length ? rows.join('') : `<div class="setting-row-item"><span class="setting-label-sub">No voltage or current sensors reported by kernel.</span></div>`;
        }

        // USB buses & devices
        const usbBox = document.getElementById('hwUsbDevicesContainer');
        if (usbBox) {
          usbBox.innerHTML = usbs.length ? usbs.map(u => `
            <div class="setting-row-item">
              <div class="pkg-home-row-left">
                <span class="pkg-color-ico ${u.is_root_hub ? 'is-indigo' : 'is-emerald'} is-sm"><svg viewBox="0 0 24 24"><path d="M12 2v14"/><polyline points="8 6 12 2 16 6"/><circle cx="12" cy="19" r="3"/></svg></span>
                <div class="setting-label-col">
                  <span class="setting-label-bold">${escapeHtml(u.product || (u.is_root_hub ? `USB Root Hub (${u.port})` : u.port))}</span>
                  <span class="setting-label-sub" style="font-family:var(--font-mono);">${escapeHtml([u.port, u.vid_pid, u.speed_mbps ? u.speed_mbps + ' Mbps' : '', u.max_power ? 'Max ' + u.max_power : ''].filter(Boolean).join(' · '))}</span>
                </div>
              </div>
              <span class="svc-state-pill ${u.is_root_hub ? 'is-boot' : 'is-run'}">${u.is_root_hub ? 'HUB' : 'DEVICE'}</span>
            </div>
          `).join('') : `<div class="setting-row-item"><span class="setting-label-sub">No USB buses detected.</span></div>`;
        }

        // Radios, LEDs & GPIOs
        const invBox = document.getElementById('hwInventoryContainer');
        if (invBox) {
          const rows = [];
          rows.push(`<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Wi-Fi Radios</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${radios.length ? escapeHtml(radios.join(', ')) : 'None'}</span></div><span class="di-val-pill is-sky">${radios.length}</span></div>`);
          rows.push(`<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">LED Channels</span><span class="setting-label-sub" style="font-family:var(--font-mono);">${leds.length ? escapeHtml(leds.map(l => `${l.name} [${l.trigger}]`).join(' · ')) : 'None'}</span></div><span class="di-val-pill is-emerald">${leds.length}</span></div>`);
          if (btns.length) {
            rows.push(`<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-bold">Detected Button / VBUS GPIOs</span><span class="setting-label-sub" style="font-family:var(--font-mono); font-size:10.5px;">${escapeHtml(btns.map(b => b.raw).join(' | '))}</span></div></div>`);
          }
          invBox.innerHTML = rows.join('');
        }
      }

export function computeRgbLedState(leds) {
      if (!Array.isArray(leds) || !leds.length) {
        return { col: '#475569', glow: 'rgba(71,85,105,0.2)', label: 'Off', anyBlink: false };
      }
      let rOn = false, gOn = false, bOn = false, anyBlink = false;
      leds.forEach(l => {
        if (!l) return;
        const nm = String(l.name || '');
        const trig = String(l.trigger || '');
        const bl = /timer|heartbeat|tpt|netdev/i.test(trig);
        const on = Number(l.brightness) > 0 || bl;
        if (!on) return;
        if (bl) anyBlink = true;
        if (/red/i.test(nm)) rOn = true;
        else if (/blue/i.test(nm)) bOn = true;
        else if (/amber|yellow|orange/i.test(nm)) { rOn = true; gOn = true; }
        else gOn = true;
      });
      let col = '#475569', glow = 'rgba(71,85,105,0.2)', label = 'Off';
      if (rOn && gOn && bOn) { col = '#f8fafc'; glow = 'rgba(248,250,252,0.8)'; label = 'White'; }
      else if (rOn && bOn) { col = '#c026d3'; glow = 'rgba(192,38,211,0.82)'; label = 'Purple'; }
      else if (gOn && bOn) { col = '#06b6d4'; glow = 'rgba(6,182,212,0.8)'; label = 'Cyan'; }
      else if (rOn && gOn) { col = '#f59e0b'; glow = 'rgba(245,158,11,0.8)'; label = 'Amber'; }
      else if (rOn) { col = '#ef4444'; glow = 'rgba(239,68,68,0.8)'; label = 'Red'; }
      else if (gOn) { col = '#10b981'; glow = 'rgba(16,185,129,0.8)'; label = 'Green'; }
      else if (bOn) { col = '#38bdf8'; glow = 'rgba(56,189,248,0.8)'; label = 'Blue'; }
      return { col, glow, label, anyBlink };
    }

export async function fetchHardwareInfoPanel() {
        const pwrBox = document.getElementById('hwPowerStateContainer');
        try {
          const res = await apiFetch(`/api/hardware-info?range=${encodeURIComponent(window._hwRange || 'live')}`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const hw = await res.json();
          if (!hw || hw.status !== 'ok') throw new Error('Invalid response');
          window._lastHwSnap = hw;
          renderHardwareTelemetry(hw);
        } catch (e) {
          if (pwrBox && !window._lastHwSnap) {
            pwrBox.innerHTML = getMaxnetLoadErrorHtml('Something went wrong', 'fetchHardwareInfoPanel()');
          }
        }
      }

export function initDeviceInfoHealth() {
  document.addEventListener('click', (e) => {
        const btn = e.target.closest('button, .round-action-btn, .setting-clickable-row, .settings-nav-card, .toggle-switch, .tri-btn, .mh-btn');
        if (btn) {
          triggerHaptic(12);
        }
      }, { passive: true });
  if (typeof fetchDeviceInfo === 'function') {
          // Keep existing fetchDeviceInfo running, and append Device & Health + Hardware panel helpers below.
        }
  window._healthRange = window._healthRange || 'live';
  window._healthSeriesVis = window._healthSeriesVis || { cpu: true, mem: true, temp: true, net: true };
  window._healthPollTimer = null;
  window._lastHealthSnap = null;
  if (window._fwAutoCheckTimer) clearInterval(window._fwAutoCheckTimer);
  window._fwAutoCheckTimer = setInterval(() => {
        if (document.hidden || !localStorage.getItem('maxnet_token')) return;
        if (typeof checkForSystemFirmwareUpdates === 'function') checkForSystemFirmwareUpdates();
      }, 30 * 60 * 1000);
}
