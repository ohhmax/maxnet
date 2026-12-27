// MAXNET Router OS — Main Mode, Daypart & Adblock
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { renderObsAppIcon } from '../core/obs-icons.js';
import { _safePopHistory, apiFetch } from './01-core-auth.js';
import { resetSettingsScroll, updateSettingsPageActions } from './02-settings-shell.js';
import { _fmtProfileDataCap, _fmtProfileSpeedCap, getClientHostOrDnsName, renderDmDefaultProfileBanner, showCustomBodyModal } from './06-clients-dhcp.js';
import { flattenTopologyNodes } from './07-topology-layers.js';
import { closeSettingModal } from './09-settings-modals.js';
import { showToast } from './18-firmware-backup.js';
import { escapeHtml } from './21-wifi-radar-webui.js';
import { openObsDeviceDetail } from './25-observatory-monitor.js';

export function renderTopologyOperationsLegend() {
      const el = document.getElementById('topoOperationsLegend');
      if (!el) return;
      const d = window._lastDataCache || {};
      const tree = window._topoTree || {};
      const opMode = String(d.operation_mode || d.mesh?.mode || tree.operation_mode || 'router').toLowerCase();
      const uplinkMode = String(d.network?.uplink?.mode || '').toLowerCase();
      const usbDevs = Array.isArray(d.usb_devices) ? d.usb_devices : [];
      const hasUsb3 = usbDevs.some(u => Number(u.speed_mbps || 0) >= 1000) || Number(d.router?.usb?.speed_mbps || 0) >= 1000;
      const hasUsb2 = usbDevs.some(u => { const s = Number(u.speed_mbps || 0); return s > 0 && s < 1000; });
      const ports = d.network?.ports || [];
      const hasWanUp = ports.some(p => (p.id === 'wan' || p.name === 'WAN') && p.status === 'up') || uplinkMode === 'ethernet' || uplinkMode === 'pppoe' || uplinkMode === 'dhcp';
      const hasLanUp = ports.some(p => String(p.id || '').startsWith('lan') && p.status === 'up') || (Array.isArray(tree.ports) && tree.ports.some(p => p.child));
      const nodes = (typeof flattenTopologyNodes === 'function' && tree.id) ? flattenTopologyNodes(tree) : [];
      const hasMesh = opMode === 'mesh_node' || opMode === 'mesh' || nodes.some(x => x.node?.type === 'mesh_node');
      const hasRep = opMode === 'repeater' || uplinkMode === 'repeater' || !!(d.repeater?.connected) || nodes.some(x => x.node?.type === 'repeater');
      const hasAp = opMode === 'ap' || nodes.some(x => x.node?.type === 'ap');
      const hasBridge = opMode === 'bridge' || nodes.some(x => x.node?.type === 'bridge');
      const hasWisp = opMode === 'wisp' || nodes.some(x => x.node?.type === 'wisp');
      const ops = [
        { label: 'WAN',      color: '#10b981', active: hasWanUp },
        { label: 'LAN',      color: '#38bdf8', active: hasLanUp },
        { label: 'USB 2.0',  color: '#c084fc', active: hasUsb2 },
        { label: 'USB 3.0',  color: '#00d2ff', active: hasUsb3 },
        { label: 'Repeater', color: '#38bdf8', active: hasRep },
        { label: 'Mesh',     color: '#a855f7', active: hasMesh },
        { label: 'AP',       color: '#10b981', active: hasAp },
        { label: 'Bridge',   color: '#f59e0b', active: hasBridge },
        { label: 'WISP',     color: '#3b82f6', active: hasWisp }
      ];
      el.innerHTML = ops.map(o =>
        `<span class="topo-op-chip${o.active ? ' is-active' : ''}" title="${o.label}${o.active ? ' (Active)' : ''}"><span class="topo-op-dot" style="background:${o.active ? o.color : 'rgba(148,163,184,0.45)'};"></span>${o.label}</span>`
      ).join('');
    }

export function syncMainPageModeUi() {
      // Main page selector removed from Interface & Notifications; homepage stays Network Topology.
    }

export function toggleMainPageDisplayPicker() {}

export function formatObsBytes(bytes) {
      const b = Math.max(0, Number(bytes) || 0);
      if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
      if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
      if (b >= 1024) return (b / 1024).toFixed(0) + ' KB';
      return b + ' B';
    }

export function formatObsUptime(sec) {
      const s = Math.max(0, parseInt(sec, 10) || 0);
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = Math.floor((s % 3600) / 60);
      if (d > 0) return `${d}d ${h}h`;
      if (h > 0) return `${h}h ${m}m`;
      return `${m}m`;
    }

export function formatObsRate(mbps) {
      const v = Math.max(0, Number(mbps) || 0);
      if (v >= 100) return Math.round(v).toString();
      if (v >= 10) return v.toFixed(1);
      if (v >= 1) return v.toFixed(1);
      if (v >= 0.01) return v.toFixed(2);
      return '0';
    }

export function formatObsClock(ts) {
      if (!ts) return '';
      try {
        return new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      } catch (e) { return ''; }
    }

export function setHtmlIfChanged(el, sig, html) {
      if (!el) return;
      if (el.dataset.obsSig === sig) return;
      el.dataset.obsSig = sig;
      el.innerHTML = html;
    }

export function formatObsRelTime(ts) {
      if (!ts) return '';
      const diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(ts));
      const clk = formatObsClock(ts);
      if (diff < 60) return `just now${clk ? ' · ' + clk : ''}`;
      if (diff < 3600) return `${Math.floor(diff / 60)}m ago${clk ? ' · ' + clk : ''}`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}h ago${clk ? ' · ' + clk : ''}`;
      return clk || `${Math.floor(diff / 86400)}d ago`;
    }

export function renderDeviceBlockFormHtml(prefix, ip, mac, devName, defaultDomain = '') {
      return `
        <div class="mn-block-form" style="border-bottom:1px solid var(--border-main);">
          <div class="mn-block-row">
            <input type="text" id="${prefix}BlockDomain" class="obs-input" value="${escapeHtml(defaultDomain)}" placeholder="Website to block (e.g. youtube.com)">
            <button type="button" class="mn-btn mn-btn-danger" data-prefix="${escapeHtml(prefix)}" data-ip="${escapeHtml(ip)}" data-mac="${escapeHtml(mac)}" data-name="${escapeHtml(devName)}" onclick="submitDeviceBlockForm(this.dataset.prefix, this.dataset.ip, this.dataset.mac, this.dataset.name)">Block</button>
          </div>
          <div class="mn-block-row">
            <label style="display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--text-muted);cursor:pointer;">
              <span class="toggle-switch" style="transform:scale(0.85);transform-origin:left center;">
                <input type="checkbox" id="${prefix}BlockAlways" checked onchange="const w=document.getElementById('${prefix}BlockTimes');if(w)w.style.display=this.checked?'none':'inline-flex';">
                <span class="toggle-slider"></span>
              </span>
              Block all day
            </label>
            <span id="${prefix}BlockTimes" style="display:none;align-items:center;gap:6px;font-size:12px;color:var(--text-muted);">
              <input type="time" id="${prefix}BlockStart" class="mn-time-input" value="22:00">
              <span>to</span>
              <input type="time" id="${prefix}BlockEnd" class="mn-time-input" value="06:00">
            </span>
          </div>
        </div>
      `;
    }

export function renderDeviceBlockRulesListHtml(rules, refreshCtx) {
      if (!Array.isArray(rules) || !rules.length) {
        return `<div class="obs-empty" style="padding:12px;">No blocked websites for this device</div>`;
      }
      return rules.map(r => {
        const sched = r.always || !r.start_time || !r.end_time ? 'Always blocked' : `${escapeHtml(r.start_time)} – ${escapeHtml(r.end_time)}`;
        const badge = r.enabled ? (r.active_now ? '<span class="obs-pill is-warn">Blocked now</span>' : '<span class="obs-pill is-off">Scheduled</span>') : '<span class="obs-pill is-off">Paused</span>';
        return `
          <div class="obs-static-row" style="padding:10px 14px;">
            <div class="obs-live-left">
              ${renderObsAppIcon('', r.domain, r.domain, 24)}
              <div class="obs-live-text">
                <b class="obs-live-dom">${escapeHtml(r.domain)}</b>
                <span class="obs-live-meta">${sched}${r.device_name ? ' · ' + escapeHtml(r.device_name) : ''}</span>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
              ${badge}
              <label class="toggle-switch" style="flex-shrink:0;">
                <input type="checkbox" ${r.enabled ? 'checked' : ''} data-rule-id="${escapeHtml(r.id)}" data-ctx="${escapeHtml(refreshCtx)}" onchange="toggleDeviceBlockRule(this.dataset.ruleId, this.checked, this.dataset.ctx)">
                <span class="toggle-slider"></span>
              </label>
              <button type="button" class="round-action-btn" title="Remove rule" style="width:28px;height:28px;min-width:28px;" data-rule-id="${escapeHtml(r.id)}" data-ctx="${escapeHtml(refreshCtx)}" onclick="deleteDeviceBlockRule(this.dataset.ruleId, this.dataset.ctx)">
                <svg viewBox="0 0 24 24" style="width:13px;height:13px;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

export async function submitDeviceBlockForm(prefix, ip, mac, devName) {
      const domEl = document.getElementById(prefix + 'BlockDomain');
      const alwaysEl = document.getElementById(prefix + 'BlockAlways');
      const stEl = document.getElementById(prefix + 'BlockStart');
      const etEl = document.getElementById(prefix + 'BlockEnd');
      const domain = String(domEl ? domEl.value : '').trim();
      if (!domain) {
        if (typeof showToast === 'function') showToast('Enter a website domain like youtube.com', 'warning');
        return;
      }
      const always = alwaysEl ? !!alwaysEl.checked : true;
      const body = {
        action: 'add',
        ip: ip || '',
        mac: mac || '',
        device_name: devName || ip || '',
        domain,
        always,
        start_time: always ? '' : (stEl ? stEl.value : '22:00'),
        end_time: always ? '' : (etEl ? etEl.value : '06:00')
      };
      try {
        const res = await apiFetch('/api/device-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const j = await res.json();
        if (j && j.status === 'ok') {
          if (domEl) domEl.value = '';
          if (typeof showToast === 'function') showToast(`Blocked ${domain} for ${devName || ip}`, 'success');
          if (prefix === 'dhcp' && window._currentDhcpClientDetail) {
            loadDhcpDeviceActivity(ip, mac, devName);
          } else if (prefix === 'obsDev') {
            openObsDeviceDetail(ip, false);
          } else if (prefix === 'obsFlow') {
            const box = document.getElementById('obsFlowBlockRulesBox');
            if (box) box.innerHTML = renderDeviceBlockRulesListHtml(j.rules || [], 'obsFlow');
          } else if (prefix === 'setFlow') {
            const box = document.getElementById('setFlowBlockRulesBox');
            if (box) box.innerHTML = renderDeviceBlockRulesListHtml(j.rules || [], 'setFlow');
          }
          if (window._currentSettingPage === 'acc-adblock') fetchAdblockSettings();
        } else {
          if (typeof showToast === 'function') showToast((j && j.message) || 'Could not add block rule', 'error');
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to save block rule', 'error');
      }
    }

export async function toggleDeviceBlockRule(id, enabled, ctx) {
      try {
        const res = await apiFetch('/api/device-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle', id, enabled: !!enabled })
        });
        const j = await res.json().catch(() => null);
        if (res.ok && j && j.status === 'ok') {
          if (typeof showToast === 'function') showToast(enabled ? 'Rule enabled' : 'Rule paused — unblocked', 'success');
          refreshBlockRuleContext(ctx, j.rules || []);
        } else {
          if (typeof showToast === 'function') showToast((j && j.message) || 'Failed to update rule', 'error');
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to update rule', 'error');
      }
    }

export async function deleteDeviceBlockRule(id, ctx) {
      try {
        const res = await apiFetch('/api/device-blocks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', id })
        });
        const j = await res.json().catch(() => null);
        if (res.ok && j && j.status === 'ok') {
          if (typeof showToast === 'function') showToast('Rule removed — unblocked', 'success');
          refreshBlockRuleContext(ctx, j.rules || []);
        } else {
          if (typeof showToast === 'function') showToast((j && j.message) || 'Failed to remove rule', 'error');
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to remove rule', 'error');
      }
    }

export function refreshBlockRuleContext(ctx, rules) {
      if (ctx === 'adblock' || window._currentSettingPage === 'acc-adblock') {
        fetchAdblockSettings();
      }
      if (ctx && ctx.startsWith('dhcp:')) {
        const ip = ctx.slice(5);
        const cl = (S.cachedClients || []).find(x => x.ip === ip) || { ip };
        loadDhcpDeviceActivity(ip, cl.mac || '', getClientHostOrDnsName(cl) || ip);
      }
      if (ctx === 'obsDev' && window._obsDetailDeviceIp) {
        openObsDeviceDetail(window._obsDetailDeviceIp, false);
      }
      if (ctx === 'obsFlow') {
        const box = document.getElementById('obsFlowBlockRulesBox');
        if (box) box.innerHTML = renderDeviceBlockRulesListHtml(rules || [], 'obsFlow');
      }
      if (ctx === 'setFlow') {
        const box = document.getElementById('setFlowBlockRulesBox');
        if (box) box.innerHTML = renderDeviceBlockRulesListHtml(rules || [], 'setFlow');
      }
    }

export function prefillDeviceBlockDomain(prefix, dom) {
      const el = document.getElementById(prefix + 'BlockDomain');
      if (el) {
        el.value = dom || '';
        el.focus();
        try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      }
    }

export async function loadDhcpDeviceActivity(ip, mac, devName) {
      const vBox = document.getElementById('dhcpDevVisitsContainer');
      if (!vBox) return;
      try {
        const res = await apiFetch(`/api/observatory/device?start=1&ip=${encodeURIComponent(ip || '')}&mac=${encodeURIComponent(mac || '')}`);
        const data = await res.json();
        const doms = Array.isArray(data.domains) ? data.domains : [];
        vBox.innerHTML = doms.length ? doms.slice(0, 30).map(dm => {
          const rx = Number(dm.bytes_in) || 0;
          const tx = Number(dm.bytes_out) || 0;
          const tot = rx + tx > 0 ? `↓ ${formatObsBytes(rx)}  ↑ ${formatObsBytes(tx)}` : formatObsBytes(dm.bytes || 0);
          return `
            <div class="obs-static-row" style="padding:10px 14px;">
              <div class="obs-live-left">
                ${renderObsAppIcon(dm.app_key, dm.domain, dm.app_name || dm.domain, 26)}
                <div class="obs-live-text">
                  <b class="obs-live-dom">${escapeHtml(dm.domain)}</b>
                  <span class="obs-live-meta">${formatObsRelTime(dm.last_ts)}${dm.count > 0 ? ` · ${dm.count} ${dm.count === 1 ? 'visit' : 'visits'}` : ''}</span>
                </div>
              </div>
              <div class="obs-live-right" style="flex-shrink:0;">
                <div class="obs-live-bytes" style="font-size:11.5px;">${tot}</div>
              </div>
            </div>
          `;
        }).join('') : `<div class="obs-empty" style="padding:14px;">No website visits recorded yet. Open a website on this device and refresh.</div>`;
      } catch (err) {
        vBox.innerHTML = `<div class="obs-empty" style="padding:12px;">Unable to load web visits right now</div>`;
      }
    }

export function dpProfileTypeMeta(t) {
      if (t && t.block_random_mac) return { cls: 'is-blockall', svg: S.DP_SVG.shield };
      if (t && t.detection_enabled) return { cls: 'is-night', svg: S.DP_SVG.alert };
      if (t && t.block_internet) {
        const nmB = String((t.id + ' ' + t.name) || '').toLowerCase();
        if (nmB.includes('bed') || nmB.includes('night')) return { cls: 'is-night', svg: S.DP_SVG.moon };
        return { cls: 'is-blockall', svg: S.DP_SVG.lock };
      }
      const nm = String((t && (t.id + ' ' + t.name)) || '').toLowerCase();
      if (nm.includes('guest') || nm.includes('visitor')) return { cls: 'is-guest', svg: S.DP_SVG.users };
      if (nm.includes('kid') || nm.includes('child') || nm.includes('safe')) return { cls: 'is-kids', svg: S.DP_SVG.shield };
      if (nm.includes('night') || nm.includes('bed') || nm.includes('sleep')) return { cls: 'is-night', svg: S.DP_SVG.moon };
      if (nm.includes('study') || nm.includes('school') || nm.includes('exam')) return { cls: 'is-study', svg: S.DP_SVG.book };
      if (nm.includes('work') || nm.includes('office') || nm.includes('focus')) return { cls: 'is-work', svg: S.DP_SVG.briefcase };
      if (nm.includes('slow')) return { cls: 'is-guest', svg: S.DP_SVG.gauge };
      if (nm.includes('social')) return { cls: 'is-work', svg: S.DP_SVG.globe };
      if (nm.includes('shop')) return { cls: 'is-guest', svg: S.DP_SVG.briefcase };
      if (nm.includes('adult') || nm.includes('gambl')) return { cls: 'is-blockall', svg: S.DP_SVG.lock };
      if (nm.includes('video') || nm.includes('ott') || nm.includes('media') || nm.includes('gam')) return { cls: 'is-study', svg: S.DP_SVG.devices };
      if (t && t.auth_enabled) return { cls: 'is-kids', svg: S.DP_SVG.key };
      if (t && t.greeting_enabled) return { cls: 'is-guest', svg: S.DP_SVG.sparkles };
      return { cls: 'is-custom', svg: S.DP_SVG.sliders };
    }

export function dpProfileShortSummary(t) {
      const parts = [];
      if (t && t.block_random_mac) parts.push('Random/Invalid MAC');
      if (t && t.block_internet) parts.push('Full Block');
      if (t && t.detection_enabled && Array.isArray(t.detection_domains) && t.detection_domains.length) {
        const actMap = { alert_only: 'Alert', block_site: 'Block Site', block_internet: 'Block All' };
        const dur = Number(t.detection_duration_min) > 0 ? ` ${t.detection_duration_min}m` : '';
        parts.push(`Detect (${t.detection_domains.length}) → ${actMap[t.detection_action] || 'Alert'}${dur}`);
      }
      if (t && t.block_https === false) parts.push('HTTPS Page Off');
      if (t && t.auth_enabled) parts.push('Sign-in');
      if (t && t.greeting_enabled) parts.push('Greeting');
      const spd = (typeof _fmtProfileSpeedCap === 'function') ? _fmtProfileSpeedCap(t.down_mbps, t.up_mbps) : '';
      const dat = (typeof _fmtProfileDataCap === 'function') ? _fmtProfileDataCap(t.data_limit_mb) : '';
      const domCnt = Array.isArray(t.domains) ? t.domains.length : 0;
      if (spd) parts.push(spd);
      if (dat) parts.push(dat);
      if (!t.block_internet && domCnt > 0) parts.push(`${domCnt} ${domCnt === 1 ? 'site' : 'sites'}`);
      parts.push(formatDaypartSchedule(t));
      return parts.join(' · ');
    }

export function confirmDeleteDaypartProfileById(id, name) {
      if (!id) return;
      const html = `
        <div style="display:flex; flex-direction:column; gap:10px;">
          <button type="button" class="mn-btn mn-btn-danger" style="width:100%; justify-content:center; padding:11px; font-weight:700;" data-tid="${escapeHtml(id)}" onclick="closeSettingModal(false); deleteDaypartTemplate(this.dataset.tid);">Delete Profile</button>
          <button type="button" class="mn-btn" style="width:100%; justify-content:center; padding:10px;" onclick="closeSettingModal(false);">Cancel</button>
        </div>
      `;
      showCustomBodyModal('Delete Profile?', `Remove "${name || 'this profile'}" from Traffic Rules?`, html, 'daypart_delete_confirm');
    }

export function formatDaypartSchedule(t) {
      const days = Array.isArray(t.days) ? t.days.filter(d => d >= 1 && d <= 7) : [];
      const dayLbl = (days.length === 0 || days.length === 7)
        ? 'Every day'
        : days.map(d => S.DP_DAY_NAMES[d]).join(', ');
      const timeLbl = (t.all_day || !t.start_time || !t.end_time || t.start_time === t.end_time)
        ? 'All day'
        : `${t.start_time} - ${t.end_time}`;
      return `${dayLbl} · ${timeLbl}`;
    }

export async function fetchDaypartSettings() {
      try {
        const res = await apiFetch('/api/daypart');
        const data = await res.json();
        if (!data || data.status !== 'ok') throw new Error('bad status');
        window._daypartState = data;
        const tpls = Array.isArray(data.templates) ? data.templates : [];
        const cardDesc = document.getElementById('descCardDaypart');
        if (cardDesc) {
          cardDesc.textContent = tpls.length
            ? `${tpls.length} ${tpls.length === 1 ? 'profile' : 'profiles'} · Apply in Device Manager`
            : 'Reusable profiles for speed, data & websites';
        }
        renderDaypartMain();
      } catch (err) {
        const tBox = document.getElementById('daypartTabTemplates');
        if (tBox) tBox.innerHTML = `<div class="obs-empty">Failed to load Day Parting Limit</div>`;
      }
    }

export function toggleDaypartSettingsMenu(ev) {
      if (ev) ev.stopPropagation();
      const dd = document.getElementById('daypartSettingsDropdown');
      const btn = document.getElementById('daypartSettingsAction');
      if (!dd) return;
      const open = dd.style.display !== 'block';
      dd.style.display = open ? 'block' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        setTimeout(() => {
          document.addEventListener('click', _dpOutsideMenuClick, { once: true });
        }, 0);
      }
    }

export function _dpOutsideMenuClick(e) {
      const wrap = document.getElementById('daypartSettingsBtnWrap');
      if (wrap && e.target && wrap.contains(e.target)) {
        document.addEventListener('click', _dpOutsideMenuClick, { once: true });
        return;
      }
      closeDaypartSettingsMenu();
    }

export function closeDaypartSettingsMenu() {
      const dd = document.getElementById('daypartSettingsDropdown');
      const btn = document.getElementById('daypartSettingsAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export function switchDaypartTab(tab) {
      window._daypartTab = (tab === 'templates' || tab === 'attempts') ? tab : 'overview';
      document.querySelectorAll('#dpViewTabs .tr-view-tab').forEach(b => {
        b.classList.toggle('is-active', b.dataset.dpTab === window._daypartTab);
      });
      const oBox = document.getElementById('daypartTabOverview');
      const tBox = document.getElementById('daypartTabTemplates');
      const aBox = document.getElementById('daypartTabAttempts');
      if (oBox) oBox.style.display = window._daypartTab === 'overview' ? 'flex' : 'none';
      if (tBox) tBox.style.display = window._daypartTab === 'templates' ? 'flex' : 'none';
      if (aBox) aBox.style.display = window._daypartTab === 'attempts' ? 'flex' : 'none';
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export function formatDpBytes(b) {
      const n = Number(b) || 0;
      if (n < 1024) return `${n} B`;
      if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n % (1024 * 1024) === 0 ? 0 : 1)} MB`;
      return `${(n / 1024).toFixed(1)} KB`;
    }

export function formatDpRelativeTime(ts, serverTs) {
      const t = Number(ts) || 0;
      if (t <= 0) return '';
      const nowS = (Number(serverTs) > 0 ? Number(serverTs) : Math.floor(Date.now() / 1000));
      const diff = Math.max(0, nowS - t);
      if (diff < 45) return 'Just now';
      if (diff < 3600) return `${Math.max(1, Math.floor(diff / 60))}m ago`;
      if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
      return `${Math.floor(diff / 86400)}d ago`;
    }

export function dpRootDomain(dom) {
      const clean = String(dom || '').trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
      const parts = clean.split('.').filter(Boolean);
      if (parts.length <= 2) return clean;
      const tail2 = parts.slice(-2).join('.');
      if (parts.length >= 3 && ['co.in', 'org.in', 'net.in', 'gov.in', 'co.uk', 'org.uk', 'com.au'].includes(tail2)) {
        return parts.slice(-3).join('.');
      }
      return tail2;
    }

export function dpFaviconHtml(dom) {
      const root = dpRootDomain(dom);
      if (!root) {
        return `<span class="dp-site-ico is-fallback">${S.DP_SVG.globe}</span>`;
      }
      const url = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(root)}&sz=64`;
      return `<span class="dp-site-ico"><img src="${url}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('is-fallback')">${S.DP_SVG.globe}</span>`;
    }

export function dpIsPhoneHint(ds) {
      const txt = `${ds.latest_os || ''} ${ds.latest_model || ''} ${ds.device_name || ''}`.toLowerCase();
      return /android|ios|iphone|ipad|poco|redmi|xiaomi|mi-?a\d|oneplus|pixel|samsung|galaxy|vivo|oppo|realme|iqoo|motorola|phone|mobile/.test(txt);
    }

export function dpDeviceIconSvg(ds) {
      return dpIsPhoneHint(ds)
        ? '<svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="2.5"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>'
        : '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><line x1="2" y1="20" x2="22" y2="20"/></svg>';
    }

export function dpAttemptDevKey(a) {
      return String(a.device_mac || a.device_ip || a.device_name || '').toLowerCase();
    }

export function selectDaypartAttemptDevice(key, pushHistory = true) {
      window._daypartAttemptDevice = key ? String(key).toLowerCase() : null;
      window._daypartAttSig = '';
      if (window._daypartTab !== 'attempts') switchDaypartTab('attempts');
      if (pushHistory && window._daypartAttemptDevice) {
        try {
          history.pushState({ tab: 'settings', page: 'daypart-device', settingId: 'acc-daypart' }, '', '#setting=acc-daypart&dev=' + encodeURIComponent(window._daypartAttemptDevice));
        } catch (e) {}
      }
      renderDaypartMain();
    }

export function closeDaypartAttemptDevice(triggerHistoryBack = true) {
      if (!window._daypartAttemptDevice) return;
      window._daypartAttemptDevice = null;
      window._daypartAttSig = '';
      renderDaypartMain();
      if (triggerHistoryBack && window.location.hash.includes('&dev=')) {
        _safePopHistory(['daypart-device'], '#setting=acc-daypart', { tab: 'settings', page: 'setting-detail', settingId: 'acc-daypart' });
      }
    }

export function renderDaypartMain() {
      const data = window._daypartState;
      const oBox = document.getElementById('daypartTabOverview');
      const tBox = document.getElementById('daypartTabTemplates');
      const aBox = document.getElementById('daypartTabAttempts');
      if (!data || !tBox || !aBox) return;
      const tpls = Array.isArray(data.templates) ? data.templates : [];
      const attempts = Array.isArray(data.attempts) ? data.attempts : [];
      const srvTs = Number(data.server_ts) || Math.floor(Date.now() / 1000);
      const totalTries = Number(data.total_attempts) || 0;
      const activeBlk = Number(data.active_blocking_count) || 0;
      const enabledCnt = Number(data.enabled_count != null ? data.enabled_count : tpls.filter(t => t.enabled).length) || 0;
      const protDevs = Number(data.protected_devices != null ? data.protected_devices : 0) || 0;
      const blkSites = Number(data.blocked_sites != null ? data.blocked_sites : 0) || 0;
      const srvTime = data.server_time || '';
      const usedB = Number(data.storage_used_bytes) || 0;
      const limB = Number(data.storage_limit_bytes) || (256 * 1024);
      const logCnt = Number(data.log_count != null ? data.log_count : attempts.length) || 0;
      const maxLogCnt = Number(data.max_log_count) || 250;
      const pct = Math.min(100, Math.round((usedB / Math.max(1, limB)) * 100));
      const activeDets = Array.isArray(data.active_detections) ? data.active_detections : [];

      if (oBox) {
        const ovSig = `${tpls.length}|${protDevs}|${blkSites}|${totalTries}|${srvTime}|${usedB}|${limB}|${logCnt}|${maxLogCnt}|${activeDets.length}`;
        if (window._daypartOvSig !== ovSig) {
          window._daypartOvSig = ovSig;
          oBox.innerHTML = `
            <div class="mn-grp-block">
            <div class="setting-section-header">Overview</div>
            <div class="dp-overview-card" id="dpOverviewCard">
              <div class="dp-ov-head">
                <div class="dp-ov-status">
                  <span class="dp-tpl-badge is-kids" style="width:36px; height:36px; border-radius:11px; flex-shrink:0;">${S.DP_SVG.sliders}</span>
                  <div style="min-width:0;">
                    <div class="dp-ov-title">Traffic Rules</div>
                    <div class="dp-ov-sub">Reusable speed, data &amp; website profiles${srvTime ? ` · ${escapeHtml(srvTime)}` : ''}</div>
                  </div>
                </div>
              </div>
              <div class="dp-ov-grid">
                <div class="dp-kpi-tile is-clickable" onclick="switchDaypartTab('templates')">
                  <span class="dp-kpi-ico is-emerald">${S.DP_SVG.sliders}</span>
                  <div class="dp-kpi-text"><b>${tpls.length}</b><span>Profiles</span></div>
                </div>
                <div class="dp-kpi-tile is-clickable" onclick="switchDaypartTab('templates')">
                  <span class="dp-kpi-ico is-sky">${S.DP_SVG.devices}</span>
                  <div class="dp-kpi-text"><b>${protDevs}</b><span>Devices Using</span></div>
                </div>
                <div class="dp-kpi-tile is-clickable" onclick="switchDaypartTab('templates')">
                  <span class="dp-kpi-ico is-amber">${S.DP_SVG.globe}</span>
                  <div class="dp-kpi-text"><b>${blkSites}</b><span>Blocked Sites</span></div>
                </div>
                <div class="dp-kpi-tile is-clickable" onclick="switchDaypartTab('attempts')">
                  <span class="dp-kpi-ico is-rose">${S.DP_SVG.alert}</span>
                  <div class="dp-kpi-text"><b>${totalTries}</b><span>Blocked Tries</span></div>
                </div>
              </div>
              <div style="display:flex; flex-direction:column; gap:5px; margin-top:2px; padding-top:10px; border-top:1px solid var(--border-subtle, rgba(148,163,184,0.12));">
                <div style="display:flex; align-items:center; justify-content:space-between; font-size:11px; color:var(--text-dim); font-family:var(--font-mono);">
                  <span>Logs</span>
                  <span>${formatDpBytes(usedB)} / ${formatDpBytes(limB)} &bull; ${logCnt}/${maxLogCnt}</span>
                </div>
                <div class="dp-storage-bar" style="margin:0;"><i style="width:${Math.max(2, pct)}%;"></i></div>
              </div>
              ${activeDets.length ? `
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding-top:8px; border-top:1px solid var(--border-subtle, rgba(148,163,184,0.12));">
                  <span style="font-size:11.5px; color:#fb7185; font-weight:650;">${activeDets.length} temporary detection ${activeDets.length === 1 ? 'block' : 'blocks'} active</span>
                  <button type="button" class="mn-btn" style="padding:3px 10px; font-size:11px;" onclick="clearActiveDetectionBlocks()">Clear All</button>
                </div>
              ` : ''}
            </div>
            </div>
          `;
        }
      }

      tBox.innerHTML = `
        <div class="mn-grp-block">
        <div class="setting-section-header">
          <span>Profiles (${tpls.length})</span>
          <button type="button" class="dp-add-plain-btn" onclick="openDaypartEditor(null, true)" title="Create new profile" aria-label="Create new profile" style="text-transform:none; letter-spacing:0;">
            <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            <span>New</span>
          </button>
        </div>
        <div class="mn-surface-group">
          ${tpls.length ? tpls.map(t => {
            const meta = dpProfileTypeMeta(t);
            const infoTxt = dpProfileShortSummary(t);
            return `
              <div class="dp-tpl-row" data-tid="${escapeHtml(t.id)}" onclick="openDaypartEditor(this.dataset.tid, true)">
                <span class="dp-tpl-badge ${meta.cls}">${meta.svg}</span>
                <div class="dp-tpl-main">
                  <div class="dp-tpl-title-row">
                    <span class="dp-tpl-name">${escapeHtml(t.name)}</span>
                  </div>
                  <span class="dp-tpl-meta">${escapeHtml(infoTxt)}</span>
                </div>
                <div class="dp-tpl-right" onclick="event.stopPropagation();" style="gap:7px;">
                  <button type="button" class="dp-del-btn" title="Delete profile" aria-label="Delete profile" data-tid="${escapeHtml(t.id)}" data-name="${escapeHtml(t.name || '')}" onclick="confirmDeleteDaypartProfileById(this.dataset.tid, this.dataset.name)">
                    ${S.DP_SVG.trash}
                  </button>
                  <button type="button" class="dp-edit-btn" title="Edit profile" aria-label="Edit profile" data-tid="${escapeHtml(t.id)}" onclick="openDaypartEditor(this.dataset.tid, true)">
                    ${S.DP_SVG.edit}
                  </button>
                </div>
              </div>
            `;
          }).join('') : `
            <div style="padding:26px 16px; text-align:center; display:flex; flex-direction:column; align-items:center; gap:10px;">
              <span class="setting-label-bold">No profiles yet</span>
              <span class="setting-label-sub" style="max-width:260px;">Tap + New to create a reusable profile with speed, data, schedule &amp; site rules.</span>
            </div>
          `}
        </div>
        </div>
      `;

      // Build device-grouped summaries in O(N) (prefer backend device_summary).
      let devList = Array.isArray(data.device_summary) && data.device_summary.length ? data.device_summary : [];
      if (!devList.length && attempts.length) {
        const dmap = new Map();
        for (const a of attempts) {
          const dk = dpAttemptDevKey(a);
          if (!dk) continue;
          const cnt = Math.max(1, Number(a.count) || 1);
          if (!dmap.has(dk)) {
            dmap.set(dk, {
              device_key: dk,
              device_mac: a.device_mac || '',
              device_ip: a.device_ip || '',
              device_name: a.device_name || a.device_ip || a.device_mac || 'Device',
              total_count: cnt,
              sites: new Set(a.domain ? [a.domain] : []),
              last_ts: Number(a.ts) || 0,
              last_time: a.time || '',
              last_date: a.date || '',
              last_source: a.source || 'dns',
              last_domain: a.domain || '',
              latest_model: a.device_model || '',
              latest_browser: a.browser || '',
              latest_os: a.os_version || a.os || '',
              latest_battery: a.battery || ''
            });
          } else {
            const ds = dmap.get(dk);
            ds.total_count += cnt;
            if (a.domain) ds.sites.add(a.domain);
            if ((Number(a.ts) || 0) > ds.last_ts) {
              ds.last_ts = Number(a.ts) || 0;
              ds.last_time = a.time || '';
              ds.last_date = a.date || '';
              ds.last_domain = a.domain || '';
            }
            if (!ds.latest_model && a.device_model) ds.latest_model = a.device_model;
            if (!ds.latest_battery && a.battery) ds.latest_battery = a.battery;
          }
        }
        devList = [...dmap.values()].map(x => ({ ...x, unique_sites: x.sites.size })).sort((x, y) => y.last_ts - x.last_ts);
      }

      const selDevKey = window._daypartAttemptDevice ? String(window._daypartAttemptDevice).toLowerCase() : '';
      const selDev = selDevKey ? devList.find(d => String(d.device_key || d.device_mac || d.device_ip || d.device_name || '').toLowerCase() === selDevKey) : null;
      if (selDevKey && !selDev) {
        window._daypartAttemptDevice = null;
      }
      const attSig = `${selDevKey}|${totalTries}|${attempts.length}|${usedB}|${Math.floor(srvTs / 30)}|${attempts[0] ? attempts[0].id + ':' + attempts[0].count + ':' + (attempts[0].battery || '') + ':' + (attempts[0].device_model || '') + ':' + (attempts[0].screen || '') : ''}`;
      if (window._daypartAttSig === attSig) return;
      window._daypartAttSig = attSig;

      if (selDev) {
        const devAttempts = attempts.filter(a => dpAttemptDevKey(a) === selDevKey);
        const devChips = [];
        if (selDev.latest_model) devChips.push(`<span class="dp-diag-tag is-model">${escapeHtml(selDev.latest_model)}</span>`);
        if (selDev.latest_os && selDev.latest_os !== 'Unknown') devChips.push(`<span class="dp-diag-tag">${escapeHtml(selDev.latest_os)}</span>`);
        if (selDev.latest_browser && selDev.latest_browser !== 'Unknown') devChips.push(`<span class="dp-diag-tag">${escapeHtml(selDev.latest_browser)}</span>`);
        if (selDev.latest_battery) devChips.push(`<span class="dp-diag-tag is-batt">Battery ${escapeHtml(selDev.latest_battery)}</span>`);
        aBox.innerHTML = `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <button type="button" class="dp-back-chip" onclick="closeDaypartAttemptDevice(true)">
              <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>
              <span>All Devices</span>
            </button>
            <span class="dp-pill is-block">${selDev.total_count}x total</span>
          </div>
          <div class="mn-surface-group" style="padding:12px 14px;">
            <div style="display:flex; align-items:center; gap:11px;">
              <span class="dp-dev-ico">${dpDeviceIconSvg(selDev)}</span>
              <div class="dp-dev-main">
                <span class="dp-dev-name">${escapeHtml(selDev.device_name || selDev.device_ip || selDev.device_mac)}</span>
                <span class="dp-dev-meta">${escapeHtml([selDev.device_ip, selDev.device_mac].filter(Boolean).join(' · '))}</span>
              </div>
              <span class="dp-tl-time">${escapeHtml(formatDpRelativeTime(selDev.last_ts, srvTs))}</span>
            </div>
            ${devChips.length ? `<div class="dp-diag-grid" style="margin-top:9px;">${devChips.join('')}</div>` : ''}
          </div>
          <div class="dp-sec-head">${S.DP_SVG.clock}<span>Website Timeline (${devAttempts.length})</span></div>
          <div class="mn-surface-group">
            ${devAttempts.length ? devAttempts.slice(0, 100).map(a => {
              const tags = [];
              if (a.device_model) tags.push({ cls: 'is-model', txt: a.device_model });
              if (a.battery) tags.push({ cls: 'is-batt', txt: `Battery ${a.battery}` });
              if (a.browser && a.browser !== 'Unknown') tags.push({ cls: '', txt: a.browser });
              const osLbl = a.os_version || (a.os && a.os !== 'Unknown' ? a.os : '');
              if (osLbl) tags.push({ cls: '', txt: osLbl });
              if (a.screen) tags.push({ cls: '', txt: `Screen ${a.screen}` });
              if (a.viewport) tags.push({ cls: '', txt: `VP ${a.viewport}` });
              if (a.hardware) tags.push({ cls: '', txt: a.hardware });
              if (a.language) tags.push({ cls: '', txt: a.language });
              if (a.timezone) tags.push({ cls: '', txt: a.timezone });
              if (a.path) tags.push({ cls: '', txt: a.path });
              const rel = formatDpRelativeTime(a.ts, srvTs);
              return `
                <div class="obs-static-row" style="padding:11px 14px; gap:10px; align-items:flex-start;">
                  ${dpFaviconHtml(a.domain)}
                  <div class="obs-live-text" style="min-width:0; flex:1;">
                    <div class="dp-tl-head">
                      <b class="obs-live-dom" style="min-width:0; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(a.domain)}</b>
                      <span class="dp-tl-time">${escapeHtml(rel || a.time || '')}</span>
                    </div>
                    <span class="obs-live-meta">${escapeHtml(a.date || '')} ${escapeHtml(a.time || '')} · ${escapeHtml((a.source || 'dns').toUpperCase())}${a.count > 1 ? ` · ${a.count} hits` : ''} · ${escapeHtml(a.template_name || 'Rule')}</span>
                    ${tags.length ? `<div class="dp-diag-grid">${tags.map(tgObj => `<span class="dp-diag-tag ${tgObj.cls}">${escapeHtml(tgObj.txt)}</span>`).join('')}</div>` : ''}
                    ${a.referrer ? `<span class="obs-live-meta" style="margin-top:3px; word-break:break-all;">From: ${escapeHtml(a.referrer)}</span>` : ''}
                  </div>
                </div>
              `;
            }).join('') : `<div class="obs-empty" style="padding:18px;">No attempts recorded for this device</div>`}
          </div>
        `;
      } else {
        aBox.innerHTML = `
          <div class="mn-surface-group">
            <div class="obs-static-row">
              <div class="setting-label-col">
                <span class="setting-label-bold">Blocked Attempts</span>
                <span class="setting-label-sub">${devList.length ? `${devList.length} ${devList.length === 1 ? 'device' : 'devices'} · ${totalTries} total tries` : 'No blocked site attempts logged yet'}</span>
              </div>
              ${attempts.length ? `<button type="button" class="mn-btn" onclick="clearDaypartLogs('')">Clear Logs</button>` : ''}
            </div>
          </div>
          <div class="dp-sec-head">${S.DP_SVG.devices}<span>By Device (${devList.length})</span></div>
          <div class="mn-surface-group">
            ${devList.length ? devList.map(ds => {
              const dk = String(ds.device_key || ds.device_mac || ds.device_ip || ds.device_name || '').toLowerCase();
              const rel = formatDpRelativeTime(ds.last_ts, srvTs);
              const metaParts = [rel || `${ds.last_date || ''} ${ds.last_time || ''}`.trim()];
              if (ds.unique_sites) metaParts.push(`${ds.unique_sites} ${ds.unique_sites === 1 ? 'site' : 'sites'}`);
              if (ds.latest_model) metaParts.push(ds.latest_model);
              return `
                <div class="dp-dev-row" data-dk="${escapeHtml(dk)}" onclick="selectDaypartAttemptDevice(this.dataset.dk, true)">
                  <span class="dp-dev-ico">${dpDeviceIconSvg(ds)}</span>
                  <div class="dp-dev-main">
                    <span class="dp-dev-name">${escapeHtml(ds.device_name || ds.device_ip || ds.device_mac || 'Device')}</span>
                    <span class="dp-dev-meta">${escapeHtml(metaParts.filter(Boolean).join(' · '))}</span>
                  </div>
                  <div class="dp-dev-right">
                    <span class="dp-pill is-block">${ds.total_count}x</span>
                    <svg class="dp-dev-chev" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
                  </div>
                </div>
              `;
            }).join('') : `<div class="obs-empty" style="padding:18px;">No attempts recorded yet</div>`}
          </div>
        `;
      }
    }

export async function ensureDaypartClientsLoaded() {
      if (Array.isArray(S.cachedClients) && S.cachedClients.length > 0) return S.cachedClients;
      try {
        const res = await apiFetch('/cgi-bin/wifi?action=clients');
        const data = await res.json();
        if (data && Array.isArray(data.clients)) {
          S.cachedClients = data.clients;
          return S.cachedClients;
        }
      } catch (e) {}
      return [];
    }

export function daypartDraftSnapshot(d) {
      if (!d) return '';
      return JSON.stringify({
        name: String(d.name || '').trim(),
        block_internet: !!d.block_internet,
        block_https: d.block_https !== false,
        block_random_mac: !!d.block_random_mac,
        detection_enabled: !!d.detection_enabled,
        detection_domains: [...(Array.isArray(d.detection_domains) ? d.detection_domains : [])].sort(),
        detection_action: String(d.detection_action || 'alert_only'),
        detection_duration_min: Number(d.detection_duration_min) || 0,
        mode: d.mode === 'allow_window' ? 'allow_window' : 'block_window',
        days: [...(Array.isArray(d.days) ? d.days : [])].sort((a, b) => a - b),
        all_day: !!d.all_day,
        start_time: String(d.start_time || ''),
        end_time: String(d.end_time || ''),
        domains: [...(Array.isArray(d.domains) ? d.domains : [])].sort(),
        custom_message: String(d.custom_message || '').trim(),
        down_mbps: Number(d.down_mbps) || 0,
        up_mbps: Number(d.up_mbps) || 0,
        data_limit_mb: Number(d.data_limit_mb) || 0,
        auth_enabled: !!d.auth_enabled,
        auth_username: String(d.auth_username || '').trim(),
        auth_password: String(d.auth_password || '').trim(),
        greeting_enabled: !!d.greeting_enabled,
        greeting_message: String(d.greeting_message || '').trim()
      });
    }

export function isDaypartDraftDirty() {
      if (!window._daypartEditorOpen || !window._daypartDraft) return false;
      syncDaypartDraftInputs();
      return daypartDraftSnapshot(window._daypartDraft) !== String(window._daypartOrigSnapshot || '');
    }

export function requestCloseDaypartEditor(triggerHistoryBack = true) {
      if (!window._daypartEditorOpen) return;
      if (!isDaypartDraftDirty()) {
        closeDaypartEditor(triggerHistoryBack, true);
        return;
      }
      window._daypartPendingBack = !!triggerHistoryBack;
      const html = `
        <div style="display:flex; flex-direction:column; gap:10px;">
          <button type="button" class="mn-btn mn-btn-primary" style="width:100%; justify-content:center; padding:11px; font-weight:700;" onclick="closeSettingModal(false); saveDaypartTemplate();">Save Changes</button>
          <button type="button" class="mn-btn mn-btn-danger" style="width:100%; justify-content:center; padding:11px; font-weight:700;" onclick="discardDaypartEditorChanges();">Discard Changes</button>
          <button type="button" class="mn-btn" style="width:100%; justify-content:center; padding:10px;" onclick="closeSettingModal(false);">Keep Editing</button>
        </div>
      `;
      showCustomBodyModal('Unsaved Changes', 'Save your changes to this profile before leaving, or discard them?', html, 'daypart_unsaved');
    }

export function discardDaypartEditorChanges() {
      const goBack = !!window._daypartPendingBack;
      closeSettingModal(false);
      closeDaypartEditor(goBack, true);
    }

export async function openDaypartEditor(id, pushHistory = true) {
      const data = window._daypartState || { templates: [], attempts: [] };
      const existing = id ? (data.templates || []).find(t => t.id === id) : null;
      window._daypartDraft = existing ? JSON.parse(JSON.stringify(existing)) : {
        id: '',
        name: '',
        enabled: false,
        block_internet: false,
        block_https: true,
        block_random_mac: false,
        detection_enabled: false,
        detection_domains: [],
        detection_action: 'block_internet',
        detection_duration_min: 30,
        mode: 'block_window',
        days: [1, 2, 3, 4, 5, 6, 7],
        all_day: true,
        start_time: '22:00',
        end_time: '06:00',
        domains: [],
        devices: [],
        down_mbps: 0,
        up_mbps: 0,
        data_limit_mb: 0,
        auth_enabled: false,
        auth_username: 'max',
        auth_password: '123',
        greeting_enabled: false,
        greeting_message: 'Welcome to MaxNet Wi-Fi! Enjoy your connection.',
        custom_message: 'Blocked by Admin',
        custom_html: ''
      };
      if (!Array.isArray(window._daypartDraft.days)) window._daypartDraft.days = [];
      if (!Array.isArray(window._daypartDraft.domains)) window._daypartDraft.domains = [];
      if (!Array.isArray(window._daypartDraft.detection_domains)) window._daypartDraft.detection_domains = [];
      if (window._daypartDraft.block_https == null) window._daypartDraft.block_https = true;
      if (!window._daypartDraft.detection_action) window._daypartDraft.detection_action = 'alert_only';
      if (window._daypartDraft.detection_duration_min == null) window._daypartDraft.detection_duration_min = 30;
      if (!Array.isArray(window._daypartDraft.devices)) window._daypartDraft.devices = [];
      window._daypartPageMode = (window._daypartDraft.custom_html && window._daypartDraft.custom_html.trim()) ? 'custom' : 'default';
      window._daypartStep = 1;
      window._daypartStepVisited = existing ? new Set([1, 2, 3, 4, 5, 6]) : new Set([1]);
      window._daypartOrigSnapshot = daypartDraftSnapshot(window._daypartDraft);

      window._daypartEditorOpen = true;
      const mainView = document.getElementById('daypartMainView');
      const editorView = document.getElementById('daypartEditorView');
      if (mainView) mainView.style.display = 'none';
      if (editorView) editorView.style.display = 'flex';
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) navTitle.textContent = existing ? (existing.name || 'Edit Profile') : 'New Profile';
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-daypart');
      if (pushHistory) {
        try {
          history.pushState({ tab: 'settings', page: 'daypart-editor', settingId: 'acc-daypart' }, '', '#setting=acc-daypart&tpl=' + encodeURIComponent(id || 'new'));
        } catch (e) {}
      }
      renderDaypartEditor();
      await ensureDaypartClientsLoaded();
      if (window._daypartEditorOpen) renderDaypartEditor();
    }

export function closeDaypartEditor(triggerHistoryBack = true, force = false) {
      if (!window._daypartEditorOpen) return;
      if (!force && isDaypartDraftDirty()) {
        requestCloseDaypartEditor(triggerHistoryBack);
        return;
      }
      window._daypartEditorOpen = false;
      window._daypartDraft = null;
      window._daypartOrigSnapshot = '';
      const mainView = document.getElementById('daypartMainView');
      const editorView = document.getElementById('daypartEditorView');
      if (editorView) editorView.style.display = 'none';
      if (mainView) mainView.style.display = 'flex';
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle && window._currentSettingPage === 'acc-daypart') navTitle.textContent = 'Traffic Rules';
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions(window._currentSettingPage);
      if (triggerHistoryBack && window.location.hash.includes('&tpl=')) {
        _safePopHistory(['daypart-editor'], '#setting=acc-daypart', { tab: 'settings', page: 'setting-detail', settingId: 'acc-daypart' });
      }
    }

export function syncDaypartDraftInputs() {
      const d = window._daypartDraft;
      if (!d) return;
      const nm = document.getElementById('dpTplName');
      const msg = document.getElementById('dpTplMsg');
      const st = document.getElementById('dpTplStart');
      const et = document.getElementById('dpTplEnd');
      const ch = document.getElementById('dpCustomHtml');
      if (nm) d.name = nm.value;
      if (msg) d.custom_message = msg.value;
      if (ch) d.custom_html = ch.value;
      const dlEl = document.getElementById('dpTplDownMbps');
      const ulEl = document.getElementById('dpTplUpMbps');
      const dataEl = document.getElementById('dpTplDataMb');
      if (dlEl) d.down_mbps = Math.max(0, parseFloat(dlEl.value) || 0);
      if (ulEl) d.up_mbps = Math.max(0, parseFloat(ulEl.value) || 0);
      if (dataEl) d.data_limit_mb = Math.max(0, parseFloat(dataEl.value) || 0);
      const authU = document.getElementById('dpTplAuthUser');
      const authP = document.getElementById('dpTplAuthPass');
      const gMsg = document.getElementById('dpTplGreetingMsg');
      const detAct = document.getElementById('dpTplDetectAction');
      const detDur = document.getElementById('dpTplDetectDur');
      if (authU) d.auth_username = authU.value;
      if (authP) d.auth_password = authP.value;
      if (gMsg) d.greeting_message = gMsg.value;
      if (detAct) d.detection_action = detAct.value || 'alert_only';
      if (detDur) d.detection_duration_min = Math.max(0, Math.min(10080, parseInt(detDur.value, 10) || 0));
      if (st) d.start_time = st.value || '22:00';
      if (et) d.end_time = et.value || '06:00';
    }

export function dpUtf8Bytes(s) {
      const str = String(s || '');
      try { return new TextEncoder().encode(str).length; } catch (e) { return str.length; }
    }

export function dpIsRandomizedMac(mac) {
      const m = String(mac || '').trim().toLowerCase();
      if (!/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(m)) return false;
      return (parseInt(m.slice(0, 2), 16) & 0x02) !== 0;
    }

export function highlightDpHtml(raw) {
      const src = String(raw || '');
      if (!src) return '';
      const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const tokenRe = /(<!--[\s\S]*?-->|\{\{[A-Z_]+\}\}|<\/?[a-zA-Z][a-zA-Z0-9-]*|\/?>|\s+[a-zA-Z_:][a-zA-Z0-9_.:-]*(?=\s*=)|\s*="[^"]*"|="[^"]*"|='[^']*')/g;
      let out = '';
      let last = 0;
      let m;
      while ((m = tokenRe.exec(src)) !== null) {
        if (m.index > last) out += esc(src.slice(last, m.index));
        const tk = m[0];
        if (tk.startsWith('<!--')) out += `<span class="dp-tok-cmt">${esc(tk)}</span>`;
        else if (tk.startsWith('{{')) out += `<span class="dp-tok-ph">${esc(tk)}</span>`;
        else if (tk.startsWith('<') || tk === '>' || tk === '/>') out += `<span class="dp-tok-tag">${esc(tk)}</span>`;
        else if (tk.trimStart().startsWith('="') || tk.trimStart().startsWith("='")) {
          const eq = tk.indexOf('=');
          out += esc(tk.slice(0, eq + 1)) + `<span class="dp-tok-str">${esc(tk.slice(eq + 1))}</span>`;
        } else {
          out += `<span class="dp-tok-attr">${esc(tk)}</span>`;
        }
        last = tokenRe.lastIndex;
      }
      if (last < src.length) out += esc(src.slice(last));
      return out + (src.endsWith('\n') ? ' ' : '');
    }

export function syncDpHtmlHighlight(ta) {
      const pre = document.getElementById('dpCustomHtmlHL');
      const meter = document.getElementById('dpHtmlMeter');
      const bar = document.getElementById('dpHtmlMeterBar');
      if (!ta) return;
      if (window._daypartDraft) window._daypartDraft.custom_html = ta.value;
      if (pre) {
        pre.innerHTML = highlightDpHtml(ta.value);
        if (pre.parentElement) {
          pre.parentElement.scrollTop = ta.scrollTop;
          pre.parentElement.scrollLeft = ta.scrollLeft;
        }
      }
      const bytes = dpUtf8Bytes(ta.value);
      const pct = Math.min(100, Math.round((bytes / S.DP_MAX_HTML_BYTES) * 100));
      if (meter) {
        meter.textContent = `${(bytes / 1024).toFixed(1)} KB / ${(S.DP_MAX_HTML_BYTES / 1024).toFixed(0)} KB`;
        meter.className = 'dp-html-meter' + (bytes > S.DP_MAX_HTML_BYTES ? ' is-over' : (pct >= 80 ? ' is-warn' : ''));
      }
      if (bar) {
        bar.style.width = `${Math.max(2, pct)}%`;
        bar.className = bytes > S.DP_MAX_HTML_BYTES ? 'is-over' : (pct >= 80 ? 'is-warn' : '');
      }
    }

export function setDaypartStep(step) {
      syncDaypartDraftInputs();
      const s = Math.min(6, Math.max(1, Number(step) || 1));
      window._daypartStep = s;
      if (!(window._daypartStepVisited instanceof Set)) window._daypartStepVisited = new Set();
      window._daypartStepVisited.add(s);
      renderDaypartEditor();
    }

export function nextDaypartStep(cur) {
      syncDaypartDraftInputs();
      const d = window._daypartDraft;
      if (!d) return;
      if (cur === 1 && !String(d.name || '').trim()) {
        if (typeof showToast === 'function') showToast('Enter a profile name first', 'warning');
        const el = document.getElementById('dpTplName');
        if (el) el.focus();
        return;
      }
      if (cur === 4) {
        const pendingDom = document.getElementById('dpDomInput');
        if (pendingDom && pendingDom.value.trim()) addDaypartDraftDomain();
      }
      if (!(window._daypartStepVisited instanceof Set)) window._daypartStepVisited = new Set();
      window._daypartStepVisited.add(cur);
      window._daypartStepVisited.add(Math.min(6, cur + 1));
      window._daypartStep = Math.min(6, cur + 1);
      renderDaypartEditor();
    }

export function openDaypartRandMacModal() {
      const html = `
        <div style="display:flex; flex-direction:column; gap:10px; font-size:12.5px; color:var(--text-muted); line-height:1.5;">
          <div style="padding:10px 12px; border-radius:11px; background:rgba(245,158,11,0.1); border:1px solid rgba(245,158,11,0.32); color:#fbbf24;">
            Phones with <b>Randomized / Private MAC</b> can change their MAC address and bypass Day Parting rules. Turn it off for this Wi-Fi so the real device MAC stays fixed.
          </div>
          <div><b style="color:var(--text-main);">Android:</b> Settings → Wi-Fi → tap gear next to this network → Privacy → choose <b>Use device MAC</b>.</div>
          <div><b style="color:var(--text-main);">iPhone / iPad:</b> Settings → Wi-Fi → tap <b>(i)</b> next to this network → set <b>Private Wi-Fi Address</b> to <b>Off</b>.</div>
          <div><b style="color:var(--text-main);">Windows / PC:</b> Settings → Network → Wi-Fi → this network → turn off <b>Random hardware addresses</b>.</div>
        </div>
      `;
      showCustomBodyModal('Randomized MAC Warning', 'Use each device\'s original MAC for reliable blocking.', html, 'daypart_rand_mac');
    }

export function confirmDeleteCurrentDaypartTemplate() {
      const d = window._daypartDraft;
      if (!d || !d.id) return;
      const html = `
        <div style="display:flex; flex-direction:column; gap:10px;">
          <button type="button" class="mn-btn mn-btn-danger" style="width:100%; justify-content:center; padding:11px; font-weight:700;" data-tid="${escapeHtml(d.id)}" onclick="closeSettingModal(false); deleteDaypartTemplate(this.dataset.tid);">Delete Profile</button>
          <button type="button" class="mn-btn" style="width:100%; justify-content:center; padding:10px;" onclick="closeSettingModal(false);">Cancel</button>
        </div>
      `;
      showCustomBodyModal('Delete Profile?', `Remove "${d.name || 'this profile'}" from Traffic Rules?`, html, 'daypart_delete_confirm');
    }

export function _dpFmtDataHint(mb) {
      const n = Number(mb) || 0;
      if (n <= 0) return 'Unlimited';
      return n >= 1024 ? `${(n / 1024).toFixed(n % 1024 === 0 ? 0 : 2)} GB` : `${Math.round(n)} MB`;
    }

export function setDaypartSpeedPreset(dl, ul) {
      const d = window._daypartDraft;
      if (!d) return;
      d.down_mbps = Number(dl) || 0;
      d.up_mbps = Number(ul) || 0;
      const dlEl = document.getElementById('dpTplDownMbps');
      const ulEl = document.getElementById('dpTplUpMbps');
      if (dlEl) dlEl.value = String(d.down_mbps);
      if (ulEl) ulEl.value = String(d.up_mbps);
      document.querySelectorAll('[data-dp-spd]').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.dpSpd === `${d.down_mbps}:${d.up_mbps}`);
      });
    }

export function setDaypartDataPreset(mb) {
      const d = window._daypartDraft;
      if (!d) return;
      d.data_limit_mb = Number(mb) || 0;
      const inp = document.getElementById('dpTplDataMb');
      const rd = document.getElementById('dpDataReadout');
      if (inp) inp.value = String(d.data_limit_mb);
      if (rd) rd.textContent = `= ${_dpFmtDataHint(d.data_limit_mb)}`;
      document.querySelectorAll('[data-dp-data]').forEach(btn => {
        btn.classList.toggle('is-active', Number(btn.dataset.dpData) === d.data_limit_mb);
      });
    }

export function onDaypartDataInput(val) {
      const d = window._daypartDraft;
      if (!d) return;
      d.data_limit_mb = Math.max(0, parseFloat(val) || 0);
      const rd = document.getElementById('dpDataReadout');
      if (rd) rd.textContent = `= ${_dpFmtDataHint(d.data_limit_mb)}`;
      document.querySelectorAll('[data-dp-data]').forEach(btn => {
        btn.classList.toggle('is-active', Number(btn.dataset.dpData) === d.data_limit_mb);
      });
    }

export function _dpSchedPresetActive(d, key) {
      const daysKey = [...(Array.isArray(d.days) ? d.days : [])].sort((a, b) => a - b).join(',');
      if (key === 'all_day') return d.all_day && daysKey === '1,2,3,4,5,6,7';
      if (key === 'weekdays') return d.all_day && daysKey === '1,2,3,4,5';
      if (key === 'weekends') return d.all_day && daysKey === '6,7';
      if (key === 'study') return !d.all_day && daysKey === '1,2,3,4,5' && d.start_time === '16:00' && d.end_time === '19:00';
      if (key === 'night') return !d.all_day && daysKey === '1,2,3,4,5,6,7' && d.start_time === '22:00' && d.end_time === '06:00';
      if (key === 'office') return !d.all_day && daysKey === '1,2,3,4,5' && d.start_time === '09:00' && d.end_time === '18:00';
      return false;
    }

export function renderDaypartEditor() {
      const d = window._daypartDraft;
      const box = document.getElementById('daypartEditorView');
      if (!d || !box) return;
      const isAllow = d.mode === 'allow_window';
      const isFullBlock = !!d.block_internet;
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-daypart');
      const curSpdKey = `${Number(d.down_mbps) || 0}:${Number(d.up_mbps) || 0}`;
      const curDataMb = Number(d.data_limit_mb) || 0;
      const schedSummary = formatDaypartSchedule(d);

      box.innerHTML = `
        <div class="dp-unfolded-editor ${isAllow && !isFullBlock ? 'dp-editor-allow' : 'dp-editor-block'}">
          <!-- GROUP 1: PROFILE NAME & BLOCK INTERNET -->
          <div class="dp-group-card">
            <div class="dp-group-head">
              <span class="dp-group-ico ${isFullBlock ? 'is-rose' : ''}">${isFullBlock ? S.DP_SVG.lock : S.DP_SVG.sliders}</span>
              <div class="dp-group-head-text">
                <b>Profile Name &amp; Type</b>
                <span>Name this profile or turn ON Full Internet Block</span>
              </div>
            </div>
            <div class="dp-group-body">
              <div class="dp-field">
                <span class="setting-label-bold">Profile Name</span>
                <input type="text" id="dpTplName" class="dp-input" value="${escapeHtml(d.name || '')}" placeholder="e.g. Guest Wi-Fi, Kids Safe, Bedtime Block" oninput="window._daypartDraft && (window._daypartDraft.name=this.value)">
                <span class="dp-guide-text">Simple name shown inside Device Manager → Access.</span>
              </div>
              <div class="obs-static-row" style="border-bottom:1px solid var(--border-main);">
                <div class="setting-label-col">
                  <span class="setting-label-bold">Block All Internet</span>
                  <span class="setting-label-sub">Stop ALL internet on assigned devices during this schedule</span>
                </div>
                <label class="toggle-switch toggle-switch-danger" style="flex-shrink:0;">
                  <input type="checkbox" ${isFullBlock ? 'checked' : ''} onchange="syncDaypartDraftInputs(); window._daypartDraft.block_internet=this.checked; renderDaypartEditor();">
                  <span class="toggle-slider"></span>
                </label>
              </div>
              <div class="obs-static-row" style="border-bottom:1px solid var(--border-main);">
                <div class="setting-label-col">
                  <span class="setting-label-bold">HTTPS Block Page</span>
                  <span class="setting-label-sub">Enabled by default. Shows custom block page on HTTPS sites (requires CA cert on device).</span>
                </div>
                <label class="toggle-switch" style="flex-shrink:0;">
                  <input type="checkbox" ${d.block_https !== false ? 'checked' : ''} onchange="syncDaypartDraftInputs(); window._daypartDraft.block_https=this.checked;">
                  <span class="toggle-slider"></span>
                </label>
              </div>
              <div class="obs-static-row" style="border-bottom:${isFullBlock ? 'none' : '1px solid var(--border-main)'};">
                <div class="setting-label-col">
                  <span class="setting-label-bold">Block Invalid / Random MAC</span>
                  <span class="setting-label-sub">Only applies to devices where this profile is added in Device Manager → Access (router &amp; repeaters are always safe)</span>
                </div>
                <label class="toggle-switch toggle-switch-danger" style="flex-shrink:0;">
                  <input type="checkbox" ${d.block_random_mac ? 'checked' : ''} onchange="syncDaypartDraftInputs(); window._daypartDraft.block_random_mac=this.checked; renderDaypartEditor();">
                  <span class="toggle-slider"></span>
                </label>
              </div>
              ${isFullBlock ? '' : `
                <div class="dp-field">
                  <span class="setting-label-bold">Website Rule Mode</span>
                  <div class="dp-mode-grid">
                    <button type="button" class="dp-mode-opt ${!isAllow ? 'is-active' : ''}" onclick="setDaypartDraftMode('block_window')">
                      <b>Block at Set Times</b>
                      <span>Pause chosen sites during the schedule</span>
                    </button>
                    <button type="button" class="dp-mode-opt is-allow-opt ${isAllow ? 'is-active' : ''}" onclick="setDaypartDraftMode('allow_window')">
                      <b>Allow at Set Times</b>
                      <span>Allow chosen sites only during the schedule</span>
                    </button>
                  </div>
                </div>
              `}
            </div>
          </div>

          <!-- GROUP 2: EASY SCHEDULE -->
          <div class="dp-group-card">
            <div class="dp-group-head">
              <span class="dp-group-ico is-amber">${S.DP_SVG.clock}</span>
              <div class="dp-group-head-text">
                <b>Schedule</b>
                <span>Choose when this profile runs automatically</span>
              </div>
            </div>
            <div class="dp-group-body">
              <div class="dp-field">
                <div class="dp-sched-preview-pill">${S.DP_SVG.clock}<span>Active: <b>${escapeHtml(schedSummary)}</b></span></div>
                <div class="dp-preset-row" style="margin-top:8px;">
                  ${[
                    ['all_day', 'Every Day'],
                    ['weekdays', 'Weekdays'],
                    ['weekends', 'Weekends'],
                    ['study', 'Study 4–7 PM'],
                    ['night', 'Night 10–6 AM'],
                    ['office', 'Office 9–6 PM']
                  ].map(([k, lbl]) => `
                    <button type="button" class="dp-preset-chip ${_dpSchedPresetActive(d, k) ? 'is-active' : ''}" onclick="applyDaypartSchedulePreset('${k}')">${lbl}</button>
                  `).join('')}
                </div>
              </div>
              <div class="dp-field">
                <span class="setting-label-bold">Days</span>
                <div class="dp-days-grid">
                  ${[1,2,3,4,5,6,7].map(wd => `
                    <button type="button" class="dp-day-chip ${(d.days || []).includes(wd) ? 'is-active' : ''}" onclick="toggleDaypartDraftDay(${wd})">${S.DP_DAY_NAMES[wd]}</button>
                  `).join('')}
                </div>
              </div>
              <div class="obs-static-row" style="border-bottom:${d.all_day ? 'none' : '1px solid var(--border-main)'};">
                <div class="setting-label-col">
                  <span class="setting-label-bold">All Day (24 hrs)</span>
                  <span class="setting-label-sub">Turn OFF to pick exact start and end hours</span>
                </div>
                <label class="toggle-switch" style="flex-shrink:0;">
                  <input type="checkbox" ${d.all_day ? 'checked' : ''} onchange="syncDaypartDraftInputs(); window._daypartDraft.all_day=this.checked; renderDaypartEditor();">
                  <span class="toggle-slider"></span>
                </label>
              </div>
              ${d.all_day ? '' : `
                <div class="dp-field">
                  <div class="dm-time-pair">
                    <div class="dm-time-field"><label>From</label><input type="time" id="dpTplStart" class="mn-time-input" style="min-height:42px; width:100%;" value="${escapeHtml(d.start_time || '22:00')}" onchange="syncDaypartDraftInputs(); renderDaypartEditor();"></div>
                    <div class="dm-time-field"><label>To</label><input type="time" id="dpTplEnd" class="mn-time-input" style="min-height:42px; width:100%;" value="${escapeHtml(d.end_time || '06:00')}" onchange="syncDaypartDraftInputs(); renderDaypartEditor();"></div>
                  </div>
                  <span class="dp-guide-text">Overnight works too (e.g. 22:00 to 06:00).</span>
                </div>
              `}
            </div>
          </div>

          ${isFullBlock ? `
            <div class="dp-note" style="padding:0 4px;">Full Internet Block is ON — speed, data, and website lists are paused while this profile blocks all internet.</div>
          ` : `
            <!-- GROUP 3: SPEED & DATA LIMITS -->
            <div class="dp-group-card">
              <div class="dp-group-head">
                <span class="dp-group-ico is-sky">${S.DP_SVG.gauge}</span>
                <div class="dp-group-head-text">
                  <b>Speed &amp; Data Limits</b>
                  <span>Tap a quick button or type your own limit (0 = Unlimited)</span>
                </div>
              </div>
              <div class="dp-group-body">
                <div class="dp-field">
                  <span class="setting-label-bold">Speed Limit (Mbps)</span>
                  <div class="dp-preset-row">
                    ${[[2,1,'2M'],[5,2,'5M'],[8,3,'8M'],[10,4,'10M'],[20,10,'20M'],[50,25,'50M'],[0,0,'Unlimited']].map(([dl, ul, lbl]) => `
                      <button type="button" data-dp-spd="${dl}:${ul}" class="dp-preset-chip ${curSpdKey === `${dl}:${ul}` ? 'is-active' : ''}" onclick="setDaypartSpeedPreset(${dl}, ${ul})">${lbl}</button>
                    `).join('')}
                  </div>
                  <div class="dm-time-pair" style="margin-top:6px;">
                    <div class="dm-time-field"><label>Download (Mbps)</label><input type="number" id="dpTplDownMbps" class="dp-input" min="0" step="0.5" value="${Number(d.down_mbps) || 0}" oninput="window._daypartDraft && (window._daypartDraft.down_mbps=Math.max(0,parseFloat(this.value)||0)); document.querySelectorAll('[data-dp-spd]').forEach(b=>b.classList.toggle('is-active',b.dataset.dpSpd===((window._daypartDraft?.down_mbps||0)+':'+(window._daypartDraft?.up_mbps||0))));"></div>
                    <div class="dm-time-field"><label>Upload (Mbps)</label><input type="number" id="dpTplUpMbps" class="dp-input" min="0" step="0.5" value="${Number(d.up_mbps) || 0}" oninput="window._daypartDraft && (window._daypartDraft.up_mbps=Math.max(0,parseFloat(this.value)||0)); document.querySelectorAll('[data-dp-spd]').forEach(b=>b.classList.toggle('is-active',b.dataset.dpSpd===((window._daypartDraft?.down_mbps||0)+':'+(window._daypartDraft?.up_mbps||0))));"></div>
                  </div>
                </div>
                <div class="dp-field">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <span class="setting-label-bold">Data Limit (MB)</span>
                    <span class="dp-data-readout" id="dpDataReadout">= ${_dpFmtDataHint(curDataMb)}</span>
                  </div>
                  <div class="dp-preset-row">
                    ${[[500,'500 MB'],[1024,'1 GB'],[2048,'2 GB'],[5120,'5 GB'],[10240,'10 GB'],[0,'Unlimited']].map(([mb, lbl]) => `
                      <button type="button" data-dp-data="${mb}" class="dp-preset-chip ${curDataMb === mb ? 'is-active' : ''}" onclick="setDaypartDataPreset(${mb})">${lbl}</button>
                    `).join('')}
                  </div>
                  <input type="number" id="dpTplDataMb" class="dp-input" min="0" step="100" value="${curDataMb}" placeholder="0 for unlimited" style="margin-top:6px;" oninput="onDaypartDataInput(this.value)">
                  <span class="dp-guide-text">1024 MB = 1 GB. Internet stops automatically when total DL + UL hits this limit.</span>
                </div>
              </div>
            </div>

            <!-- GROUP 4: WEBSITES -->
            <div class="dp-group-card">
              <div class="dp-group-head">
                <span class="dp-group-ico is-rose">${S.DP_SVG.globe}</span>
                <div class="dp-group-head-text">
                  <b>Websites (${d.domains.length})</b>
                  <span>Optional sites to ${isAllow ? 'allow' : 'block'} in this schedule</span>
                </div>
              </div>
              <div class="dp-group-body">
                <div class="dp-field">
                  <div class="dp-preset-row">
                    ${Object.entries(S.DP_SITE_PRESETS).map(([k, p]) => `
                      <button type="button" class="dp-preset-chip" onclick="applyDaypartSitePreset('${k}')">+ ${escapeHtml(p.label)}</button>
                    `).join('')}
                  </div>
                  <div style="display:flex; align-items:center; gap:8px; margin-top:6px;">
                    <input type="text" id="dpDomInput" class="dp-input" style="flex:1; min-width:0;" placeholder="e.g. youtube.com, instagram.com" onkeydown="if(event.key==='Enter'){event.preventDefault();addDaypartDraftDomain();}">
                    <button type="button" class="mn-btn" style="min-height:44px; padding:0 16px; flex-shrink:0;" onclick="addDaypartDraftDomain()">Add</button>
                  </div>
                  ${d.domains.length ? `
                    <div class="dp-chips-wrap">
                      ${d.domains.map(dom => `
                        <span class="dp-site-chip">
                          <span>${escapeHtml(dom)}</span>
                          <button type="button" aria-label="Remove ${escapeHtml(dom)}" data-dom="${escapeHtml(dom)}" onclick="removeDaypartDraftDomain(this.dataset.dom)">×</button>
                        </span>
                      `).join('')}
                    </div>
                  ` : `<span class="dp-guide-text">Add domains separated by comma or space, or tap a preset above.</span>`}
                </div>
              </div>
            </div>
          `}

          <!-- GROUP 5: SIGN-IN & GREETING PORTAL -->
          ${isFullBlock ? '' : `
            <div class="dp-group-card">
              <div class="dp-group-head">
                <span class="dp-group-ico">${S.DP_SVG.key}</span>
                <div class="dp-group-head-text">
                  <b>Sign-In &amp; Greeting</b>
                  <span>Prompt devices on connect with login or a welcome message</span>
                </div>
              </div>
              <div class="dp-group-body">
                <div class="obs-static-row" style="border-bottom:${d.auth_enabled ? 'none' : '1px solid var(--border-main)'};">
                  <div class="setting-label-col">
                    <span class="setting-label-bold">Sign in with username and password</span>
                    <span class="setting-label-sub">Show a "Sign in to access internet" notification on connect (includes CA download)</span>
                  </div>
                  <label class="toggle-switch" style="flex-shrink:0;">
                    <input type="checkbox" ${d.auth_enabled ? 'checked' : ''} onchange="syncDaypartDraftInputs(); window._daypartDraft.auth_enabled=this.checked; if(this.checked){if(!String(window._daypartDraft.auth_username||'').trim()) window._daypartDraft.auth_username='max'; if(!String(window._daypartDraft.auth_password||'').trim()) window._daypartDraft.auth_password='123';} renderDaypartEditor();">
                    <span class="toggle-slider"></span>
                  </label>
                </div>
                ${d.auth_enabled ? `
                  <div class="dp-field" style="padding-top:2px;">
                    <div class="dm-time-pair">
                      <div class="dm-time-field">
                        <label>Username</label>
                        <input type="text" id="dpTplAuthUser" class="dp-input" maxlength="64" autocapitalize="none" placeholder="max" value="${escapeHtml(d.auth_username || 'max')}" oninput="if(window._daypartDraft){window._daypartDraft.auth_username=this.value;}">
                      </div>
                      <div class="dm-time-field">
                        <label>Password</label>
                        <div class="dp-pass-wrap">
                          <input type="password" id="dpTplAuthPass" class="dp-input" maxlength="64" placeholder="123" value="${escapeHtml(d.auth_password || '123')}" oninput="if(window._daypartDraft){window._daypartDraft.auth_password=this.value;}">
                          <button type="button" class="dp-pass-eye" onclick="toggleDpAuthPassVis()" title="Show or hide password" aria-label="Show or hide password">${S.DP_SVG.eye}</button>
                        </div>
                      </div>
                    </div>
                    <span class="dp-guide-text">Default: username <b>max</b>, password <b>123</b>. Sign-in page includes a CA certificate download button.</span>
                  </div>
                ` : ''}
                <div class="obs-static-row" style="border-bottom:${d.greeting_enabled ? 'none' : 'none'}; border-top:${d.auth_enabled ? '1px solid var(--border-main)' : 'none'};">
                  <div class="setting-label-col">
                    <span class="setting-label-bold">Greeting Message</span>
                    <span class="setting-label-sub">Show a welcome message when a new device connects</span>
                  </div>
                  <label class="toggle-switch" style="flex-shrink:0;">
                    <input type="checkbox" ${d.greeting_enabled ? 'checked' : ''} onchange="syncDaypartDraftInputs(); window._daypartDraft.greeting_enabled=this.checked; if(this.checked && !String(window._daypartDraft.greeting_message||'').trim()){window._daypartDraft.greeting_message='Welcome to MaxNet Wi-Fi! Enjoy your connection.';} renderDaypartEditor();">
                    <span class="toggle-slider"></span>
                  </label>
                </div>
                ${d.greeting_enabled ? `
                  <div class="dp-field" style="padding-top:2px;">
                    <div class="dp-preset-row">
                      <button type="button" class="dp-preset-chip" onclick="setDaypartDraftGreeting('Welcome to MaxNet Wi-Fi! Enjoy your connection.')">Welcome Home</button>
                      <button type="button" class="dp-preset-chip" onclick="setDaypartDraftGreeting('Welcome Guest! Feel free to use our Wi-Fi.')">Guest Wi-Fi</button>
                      <button type="button" class="dp-preset-chip" onclick="setDaypartDraftGreeting('Welcome to Office Wi-Fi. Stay safe and connected.')">Office Wi-Fi</button>
                    </div>
                    <textarea id="dpTplGreetingMsg" class="dp-textarea" maxlength="320" placeholder="Welcome to MaxNet Wi-Fi! Enjoy your connection." oninput="if(window._daypartDraft){window._daypartDraft.greeting_message=this.value;}">${escapeHtml(d.greeting_message || '')}</textarea>
                    <span class="dp-guide-text">Shown on the welcome screen when a device joins this network.</span>
                  </div>
                ` : ''}
              </div>
            </div>
          `}

          <!-- GROUP 5.5: SITE DETECTION & AUTO-ACTION -->
          <div class="dp-group-card">
            <div class="dp-group-head">
              <span class="dp-group-ico is-amber">${S.DP_SVG.alert}</span>
              <div class="dp-group-head-text">
                <b>Site Detection Mode</b>
                <span>Detect chosen websites and automatically alert or block the device</span>
              </div>
            </div>
            <div class="dp-group-body">
              <div class="obs-static-row" style="border-bottom:${d.detection_enabled ? '1px solid var(--border-main)' : 'none'};">
                <div class="setting-label-col">
                  <span class="setting-label-bold">Enable Site Detection</span>
                  <span class="setting-label-sub">Triggers on DNS, HTTP, or HTTPS visit only for devices where this profile is added in Device Manager → Access</span>
                </div>
                <label class="toggle-switch" style="flex-shrink:0;">
                  <input type="checkbox" ${d.detection_enabled ? 'checked' : ''} onchange="syncDaypartDraftInputs(); window._daypartDraft.detection_enabled=this.checked; renderDaypartEditor();">
                  <span class="toggle-slider"></span>
                </label>
              </div>
              ${d.detection_enabled ? `
                <div class="dp-field">
                  <span class="setting-label-bold">Trigger Websites (${(d.detection_domains || []).length})</span>
                  <div class="dp-preset-row">
                    ${['example.com','instagram.com','youtube.com','facebook.com','reddit.com'].map(dom => `
                      <button type="button" class="dp-preset-chip" onclick="applyDaypartDetectPreset('${dom}')">+ ${dom}</button>
                    `).join('')}
                  </div>
                  <div style="display:flex; align-items:center; gap:8px; margin-top:6px;">
                    <input type="text" id="dpDetDomInput" class="dp-input" style="flex:1; min-width:0;" placeholder="e.g. example.com, mysite.com" onkeydown="if(event.key==='Enter'){event.preventDefault();addDaypartDetectDomain();}">
                    <button type="button" class="mn-btn" style="min-height:44px; padding:0 16px; flex-shrink:0;" onclick="addDaypartDetectDomain()">Add</button>
                  </div>
                  ${(d.detection_domains || []).length ? `
                    <div class="dp-chips-wrap">
                      ${d.detection_domains.map(dom => `
                        <span class="dp-site-chip">
                          <span>${escapeHtml(dom)}</span>
                          <button type="button" aria-label="Remove ${escapeHtml(dom)}" data-dom="${escapeHtml(dom)}" onclick="removeDaypartDetectDomain(this.dataset.dom)">×</button>
                        </span>
                      `).join('')}
                    </div>
                  ` : `<span class="dp-guide-text">Add websites that should trigger an action when opened.</span>`}
                </div>
                <div class="dp-field">
                  <span class="setting-label-bold">When Detected</span>
                  <select id="dpTplDetectAction" class="dp-input" onchange="syncDaypartDraftInputs(); renderDaypartEditor();">
                    <option value="alert_only" ${d.detection_action === 'alert_only' ? 'selected' : ''}>Alert Only (Notification + Attempt Log)</option>
                    <option value="block_site" ${d.detection_action === 'block_site' ? 'selected' : ''}>Block That Website Temporarily</option>
                    <option value="block_internet" ${d.detection_action === 'block_internet' ? 'selected' : ''}>Block Full Device Internet Temporarily</option>
                  </select>
                </div>
                ${d.detection_action !== 'alert_only' ? `
                  <div class="dp-field">
                    <span class="setting-label-bold">Block Duration (Minutes)</span>
                    <div class="dp-preset-row">
                      ${[[5,'5m'],[15,'15m'],[30,'30m'],[60,'1h'],[1440,'24h'],[0,'Until cleared']].map(([m, lbl]) => `
                        <button type="button" class="dp-preset-chip ${(Number(d.detection_duration_min) || 0) === m ? 'is-active' : ''}" onclick="setDaypartDetectDuration(${m})">${lbl}</button>
                      `).join('')}
                    </div>
                    <input type="number" id="dpTplDetectDur" class="dp-input" min="0" max="10080" value="${Number(d.detection_duration_min) || 0}" style="margin-top:6px;" oninput="if(window._daypartDraft){window._daypartDraft.detection_duration_min=Math.max(0,parseInt(this.value,10)||0);}">
                    <span class="dp-guide-text">0 = keep blocked until cleared in Traffic Rules → Overview.</span>
                  </div>
                ` : ''}
              ` : ''}
            </div>
          </div>

          <!-- GROUP 6: BLOCK MESSAGE (SIMPLE TEXT ONLY) -->
          <div class="dp-group-card">
            <div class="dp-group-head">
              <span class="dp-group-ico is-violet">${S.DP_SVG.msg}</span>
              <div class="dp-group-head-text">
                <b>Block Message</b>
                <span>Short text shown when a blocked site opens</span>
              </div>
            </div>
            <div class="dp-group-body">
              <div class="dp-field">
                <div class="dp-preset-row">
                  <button type="button" class="dp-preset-chip" onclick="setDaypartDraftMsg('Blocked by Admin')">Blocked by Admin</button>
                  <button type="button" class="dp-preset-chip" onclick="setDaypartDraftMsg('Internet is paused by Admin.')">Internet Paused</button>
                  <button type="button" class="dp-preset-chip" onclick="setDaypartDraftMsg('Study time! Apps are paused right now.')">Study Time</button>
                  <button type="button" class="dp-preset-chip" onclick="setDaypartDraftMsg('Bedtime! Reopens in the morning.')">Bedtime</button>
                </div>
                <textarea id="dpTplMsg" class="dp-textarea" maxlength="240" placeholder="Blocked by Admin" oninput="if(window._daypartDraft){window._daypartDraft.custom_message=this.value;}">${escapeHtml(d.custom_message || '')}</textarea>
                <span class="dp-guide-text">Shown cleanly on the device screen when blocked.</span>
              </div>
            </div>
          </div>
        </div>
        <div class="dp-note" style="text-align:center;">Tap top-right <b>✓</b> to save${d.id ? ' or trash to delete' : ''}. Assign inside <b>Device Manager → Access</b>.</div>
      `;
    }

export function setDaypartDraftMode(mode) {
      syncDaypartDraftInputs();
      if (!window._daypartDraft) return;
      window._daypartDraft.mode = (mode === 'allow_window') ? 'allow_window' : 'block_window';
      renderDaypartEditor();
    }

export function applyDaypartSchedulePreset(preset) {
      syncDaypartDraftInputs();
      const d = window._daypartDraft;
      if (!d) return;
      if (preset === 'study') {
        d.days = [1, 2, 3, 4, 5]; d.all_day = false; d.start_time = '16:00'; d.end_time = '19:00';
      } else if (preset === 'night') {
        d.days = [1, 2, 3, 4, 5, 6, 7]; d.all_day = false; d.start_time = '22:00'; d.end_time = '06:00';
      } else if (preset === 'office' || preset === 'school') {
        d.days = [1, 2, 3, 4, 5]; d.all_day = false; d.start_time = '09:00'; d.end_time = '18:00';
      } else if (preset === 'weekdays') {
        d.days = [1, 2, 3, 4, 5]; d.all_day = true;
      } else if (preset === 'weekends') {
        d.days = [6, 7]; d.all_day = true;
      } else if (preset === 'all_day') {
        d.days = [1, 2, 3, 4, 5, 6, 7]; d.all_day = true;
      }
      renderDaypartEditor();
    }

export function applyDaypartSitePreset(key) {
      syncDaypartDraftInputs();
      const d = window._daypartDraft;
      const p = S.DP_SITE_PRESETS[key];
      if (!d || !p) return;
      let added = 0;
      p.domains.forEach(dom => {
        if (!d.domains.includes(dom)) { d.domains.push(dom); added++; }
      });
      d.domains.sort();
      renderDaypartEditor();
      if (typeof showToast === 'function') showToast(added ? `Added ${added} ${p.label} sites` : `${p.label} sites already added`, 'success');
    }

export function setDaypartDraftMsg(msg) {
      syncDaypartDraftInputs();
      if (!window._daypartDraft) return;
      window._daypartDraft.custom_message = msg;
      renderDaypartEditor();
    }

export function setDaypartDraftGreeting(msg) {
      syncDaypartDraftInputs();
      if (!window._daypartDraft) return;
      window._daypartDraft.greeting_message = msg;
      renderDaypartEditor();
    }

export function toggleDpAuthPassVis() {
      const inp = document.getElementById('dpTplAuthPass');
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
    }

export function setDaypartPageMode(mode) {
      syncDaypartDraftInputs();
      window._daypartPageMode = (mode === 'custom') ? 'custom' : 'default';
      if (window._daypartPageMode === 'default' && window._daypartDraft) {
        window._daypartDraft.custom_html = '';
      } else if (window._daypartPageMode === 'custom' && window._daypartDraft && !String(window._daypartDraft.custom_html || '').trim()) {
        window._daypartDraft.custom_html = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<title>Access Restricted</title>\n<style>\n  :root { color-scheme: dark light; }\n  html, body { margin:0; width:100%; min-height:100vh; min-height:100dvh; }\n  body { display:grid; place-items:center; padding:20px; background:#070b12; color:#f1f5f9; font-family:system-ui,sans-serif; box-sizing:border-box; }\n  @media (prefers-color-scheme: light) { body { background:#f3f6fb; color:#0f172a; } .box { background:#fff !important; border-color:#e2e8f0 !important; } }\n  .box { width:min(100%,440px); background:#0e1420; border:1px solid #1e293b; border-radius:22px; padding:28px; text-align:center; }\n  h1 { margin:0 0 8px; font-size:22px; }\n  p { color:#fb7185; font-weight:600; }\n  small { color:#64748b; }\n</style>\n</head>\n<body>\n  <div class="box">\n    <h1>Access Restricted</h1>\n    <p>{{MESSAGE}}</p>\n    <small>{{DOMAIN}} &middot; {{TEMPLATE}} &middot; {{TIME}}</small>\n  </div>\n</body>\n</html>';
      }
      renderDaypartEditor();
    }

export function insertDaypartPlaceholder(ph) {
      const ta = document.getElementById('dpCustomHtml');
      if (!ta || !window._daypartDraft) return;
      const start = ta.selectionStart || ta.value.length;
      const end = ta.selectionEnd || ta.value.length;
      ta.value = ta.value.slice(0, start) + ph + ta.value.slice(end);
      window._daypartDraft.custom_html = ta.value;
      syncDpHtmlHighlight(ta);
      ta.focus();
    }

export function resetDaypartCustomHTML() {
      syncDaypartDraftInputs();
      if (window._daypartDraft) window._daypartDraft.custom_html = '';
      window._daypartPageMode = 'default';
      renderDaypartEditor();
    }

export function previewDaypartBlockPage() {
      syncDaypartDraftInputs();
      const d = window._daypartDraft || {};
      const msg = escapeHtml(d.custom_message || 'Blocked by Admin');
      const dom = escapeHtml((d.domains && d.domains[0]) || 'example.com');
      const tpl = escapeHtml(d.name || 'Study Rule');
      const tm = escapeHtml((window._daypartState && window._daypartState.server_time) || '18:00');
      const sched = escapeHtml(formatDaypartSchedule(d));
      const doc = (window._daypartPageMode === 'custom' && String(d.custom_html || '').trim())
        ? String(d.custom_html)
            .replaceAll('{{MESSAGE}}', msg)
            .replaceAll('{{DOMAIN}}', dom)
            .replaceAll('{{TEMPLATE}}', tpl)
            .replaceAll('{{SCHEDULE}}', sched)
            .replaceAll('{{DEVICE}}', 'Demo Phone')
            .replaceAll('{{IP}}', '10.0.0.140')
            .replaceAll('{{TIME}}', tm)
        : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><style>:root{color-scheme:dark light;--bg:#070b12;--card:#0e1420;--text:#f1f5f9;--muted:#94a3b8;--bd:rgba(255,255,255,.1);--ac:#fb7185;--abg:rgba(244,63,94,.14)}@media(prefers-color-scheme:light){:root{--bg:#f3f6fb;--card:#fff;--text:#0f172a;--muted:#475569;--bd:rgba(15,23,42,.1);--ac:#e11d48;--abg:rgba(225,29,72,.08)}}*{box-sizing:border-box}html,body{margin:0;width:100%;min-height:100vh;min-height:100dvh}body{display:grid;place-items:center;padding:16px;background:var(--bg);color:var(--text);font-family:system-ui,sans-serif}.card{width:min(100%,340px);background:var(--card);border:1px solid var(--bd);border-radius:18px;padding:20px;text-align:center}.msg{padding:10px;border-radius:12px;background:var(--abg);color:var(--ac);font-weight:600;margin:10px 0 14px;font-size:13px}.row{display:flex;justify-content:space-between;font-size:11.5px;padding:6px 0;border-top:1px solid var(--bd)}.k{color:var(--muted)}</style></head><body><div class="card"><div style="font-size:11px;font-weight:800;letter-spacing:1px;color:#10b981;margin-bottom:8px;">MAXNET</div><h2 style="margin:0;font-size:18px;">Access Restricted</h2><div class="msg">${msg}</div><div class="row"><span class="k">Website</span><b>${dom}</b></div><div class="row"><span class="k">Rule</span><b>${tpl}</b></div><div class="row"><span class="k">Schedule</span><b>${sched}</b></div><div class="row"><span class="k">Time</span><b>${tm}</b></div></div></body></html>`;
      const html = `<iframe class="dp-preview-frame" sandbox="" srcdoc="${escapeHtml(doc)}"></iframe>`;
      showCustomBodyModal('Block Page Preview', 'Sandboxed preview (auto light/dark follows browser theme).', html, 'daypart_preview');
    }

export function toggleDaypartDraftDay(wd) {
      syncDaypartDraftInputs();
      const d = window._daypartDraft;
      if (!d) return;
      const idx = d.days.indexOf(wd);
      if (idx >= 0) d.days.splice(idx, 1);
      else d.days.push(wd);
      d.days.sort((a, b) => a - b);
      renderDaypartEditor();
    }

export function addDaypartDraftDomain() {
      syncDaypartDraftInputs();
      const inp = document.getElementById('dpDomInput');
      const d = window._daypartDraft;
      if (!inp || !d) return;
      const parts = String(inp.value || '').split(/[\s,;]+/).map(s => s.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '')).filter(Boolean);
      if (!parts.length) return;
      parts.forEach(dom => {
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dom) && !d.domains.includes(dom)) {
          d.domains.push(dom);
        }
      });
      d.domains.sort();
      inp.value = '';
      renderDaypartEditor();
    }

export function removeDaypartDraftDomain(dom) {
      syncDaypartDraftInputs();
      if (!window._daypartDraft) return;
      window._daypartDraft.domains = window._daypartDraft.domains.filter(x => x !== dom);
      renderDaypartEditor();
    }

export function toggleDaypartDraftDevice(mac, ip, name) {
      syncDaypartDraftInputs();
      const d = window._daypartDraft;
      if (!d) return;
      const key = String(mac || ip || '').toLowerCase();
      if (!key) return;
      const idx = d.devices.findIndex(x => String(x.mac || x.ip || '').toLowerCase() === key);
      if (idx >= 0) d.devices.splice(idx, 1);
      else d.devices.push({ mac: String(mac || '').toLowerCase(), ip: ip || '', name: name || ip || mac });
      renderDaypartEditor();
    }

export function addDaypartManualDevice() {
      syncDaypartDraftInputs();
      const inp = document.getElementById('dpManualDevInput');
      const d = window._daypartDraft;
      if (!inp || !d) return;
      const raw = String(inp.value || '').trim().toLowerCase();
      if (!raw) return;
      const isMac = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(raw);
      const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(raw);
      if (!isMac && !isIp) {
        if (typeof showToast === 'function') showToast('Enter a valid IP or MAC address', 'warning');
        return;
      }
      const exists = d.devices.some(x => (isMac ? x.mac === raw : x.ip === raw));
      if (!exists) {
        d.devices.push({ mac: isMac ? raw : '', ip: isIp ? raw : '', name: raw });
      }
      inp.value = '';
      renderDaypartEditor();
    }

export async function postDaypartAction(payload, okMsg) {
      try {
        const res = await apiFetch('/api/daypart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const j = await res.json();
        if (j && j.status === 'ok') {
          window._daypartState = j;
          if (okMsg && typeof showToast === 'function') showToast(okMsg, 'success');
          renderDaypartMain();
          if (typeof renderDmDefaultProfileBanner === 'function') renderDmDefaultProfileBanner();
          const tpls = Array.isArray(j.templates) ? j.templates : [];
          const cardDesc = document.getElementById('descCardDaypart');
          if (cardDesc) {
            cardDesc.textContent = tpls.length
              ? `${tpls.length} ${tpls.length === 1 ? 'profile' : 'profiles'} · Apply in Device Manager`
              : 'Reusable profiles for speed, data & websites';
          }
          return j;
        }
        if (typeof showToast === 'function') showToast((j && j.message) || 'Action failed', 'error');
      } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to update Traffic Rules', 'error');
      }
      return null;
    }

export async function saveDaypartTemplate() {
      syncDaypartDraftInputs();
      const d = window._daypartDraft;
      if (!d) return;
      const pendingDom = document.getElementById('dpDomInput');
      if (pendingDom && pendingDom.value.trim()) addDaypartDraftDomain();
      const pendingDet = document.getElementById('dpDetDomInput');
      if (pendingDet && pendingDet.value.trim()) addDaypartDetectDomain();
      if (!String(d.name || '').trim()) {
        const el = document.getElementById('dpTplName');
        if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus(); }
        if (typeof showToast === 'function') showToast('Enter a profile name', 'warning');
        return;
      }
      const hasDetect = !!(d.detection_enabled && Array.isArray(d.detection_domains) && d.detection_domains.length);
      const hasAnyCap = !!d.block_internet || !!d.block_random_mac || hasDetect || !!d.auth_enabled || !!d.greeting_enabled || d.domains.length > 0 || (Number(d.down_mbps) > 0) || (Number(d.up_mbps) > 0) || (Number(d.data_limit_mb) > 0);
      if (!hasAnyCap) {
        const el = document.getElementById('dpTplDownMbps');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (typeof showToast === 'function') showToast('Enable Full Block, Random MAC Block, Site Detection, Sign-in, Greeting, or add speed, data, or a website', 'warning');
        return;
      }
      const payloadTpl = JSON.parse(JSON.stringify(d));
      payloadTpl.custom_html = '';
      if (!payloadTpl.id) {
        payloadTpl.enabled = false;
        payloadTpl.devices = [];
      }
      const res = await postDaypartAction({ action: 'save_template', preserve_devices: true, template: payloadTpl }, d.id ? 'Profile updated' : 'Profile created');
      if (res) closeDaypartEditor(true, true);
    }

export function addDaypartDetectDomain() {
      syncDaypartDraftInputs();
      const inp = document.getElementById('dpDetDomInput');
      const d = window._daypartDraft;
      if (!inp || !d) return;
      if (!Array.isArray(d.detection_domains)) d.detection_domains = [];
      const parts = String(inp.value || '').split(/[\s,;]+/).map(s => s.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '')).filter(Boolean);
      if (!parts.length) return;
      parts.forEach(dom => {
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(dom) && !d.detection_domains.includes(dom)) d.detection_domains.push(dom);
      });
      d.detection_domains.sort();
      inp.value = '';
      renderDaypartEditor();
    }

export function removeDaypartDetectDomain(dom) {
      syncDaypartDraftInputs();
      if (!window._daypartDraft) return;
      window._daypartDraft.detection_domains = (window._daypartDraft.detection_domains || []).filter(x => x !== dom);
      renderDaypartEditor();
    }

export function applyDaypartDetectPreset(dom) {
      syncDaypartDraftInputs();
      const d = window._daypartDraft;
      if (!d) return;
      if (!Array.isArray(d.detection_domains)) d.detection_domains = [];
      if (!d.detection_domains.includes(dom)) d.detection_domains.push(dom);
      d.detection_domains.sort();
      renderDaypartEditor();
    }

export function setDaypartDetectDuration(min) {
      syncDaypartDraftInputs();
      if (!window._daypartDraft) return;
      window._daypartDraft.detection_duration_min = Math.max(0, Number(min) || 0);
      renderDaypartEditor();
    }

export function confirmRestoreDefaultTemplates() {
      const html = `
        <div style="display:flex; flex-direction:column; gap:10px;">
          <button type="button" class="mn-btn mn-btn-primary" style="width:100%; justify-content:center; padding:11px; font-weight:700;" onclick="closeSettingModal(false); restoreDefaultDaypartTemplates();">Restore Missing Templates</button>
          <button type="button" class="mn-btn" style="width:100%; justify-content:center; padding:10px;" onclick="closeSettingModal(false);">Cancel</button>
        </div>
      `;
      showCustomBodyModal('Restore MaxNet Templates?', 'Re-adds any deleted default templates (Full Internet Block, Social Media, Games, Shopping, Video, Random MAC, Site Detection, etc.) without touching your custom profiles.', html, 'daypart_restore_defaults');
    }

export async function restoreDefaultDaypartTemplates() {
      const res = await postDaypartAction({ action: 'restore_defaults' }, '');
      if (res) {
        const cnt = Number(res.restored_count) || 0;
        if (typeof showToast === 'function') {
          showToast(cnt > 0 ? `Restored ${cnt} default MaxNet ${cnt === 1 ? 'template' : 'templates'}` : 'All default MaxNet templates are already present', 'success');
        }
      }
    }

export async function clearActiveDetectionBlocks() {
      window._daypartOvSig = '';
      await postDaypartAction({ action: 'clear_detections' }, 'Temporary detection blocks cleared');
    }

export function toggleDaypartMaster(on) { postDaypartAction({ action: 'set_enabled', enabled: !!on }, on ? 'Traffic Rules enabled' : 'Traffic Rules paused'); }

export function toggleDaypartHTTPSPage(on) { postDaypartAction({ action: 'set_https_block_page', enabled: !!on }, on ? 'HTTPS Block Page enabled — install CA cert on devices' : 'HTTPS Block Page turned off'); }

export function toggleDaypartTemplate(id, on) { postDaypartAction({ action: 'toggle_template', id, enabled: !!on }, on ? 'Profile enabled' : 'Profile paused'); }

export function openDaypartCAModal() {
      const html = `
        <div style="display:flex; flex-direction:column; gap:12px;">
          <a href="/daypart-ca.crt" download="maxnet-block-ca.crt" class="mn-btn mn-btn-primary" style="width:100%; justify-content:center; padding:11px; font-weight:700; text-decoration:none; box-sizing:border-box;">Download MAXNET Block CA (.crt)</a>
          <div style="background:var(--card-inner); border:1px solid var(--border-main); border-radius:12px; padding:11px 13px; display:flex; flex-direction:column; gap:8px; font-size:12px; color:var(--text-muted); line-height:1.45;">
            <div><b style="color:var(--text-main);">Android:</b> Settings → Security → Encryption &amp; credentials → Install a certificate → CA certificate → pick <code>maxnet-block-ca.crt</code>.</div>
            <div><b style="color:var(--text-main);">iPhone / iPad:</b> Open downloaded profile → Settings → General → VPN &amp; Device Management → Install, then Settings → General → About → Certificate Trust Settings → Enable.</div>
            <div><b style="color:var(--text-main);">Firefox (PC):</b> Settings → Privacy &amp; Security → Certificates → View Certificates → Authorities → Import → check "Trust to identify websites".</div>
            <div><b style="color:var(--text-main);">Chrome / Edge (PC):</b> Settings → Privacy &amp; security → Security → Manage certificates → Authorities → Import.</div>
          </div>
          <div style="font-size:11px; color:var(--text-dim); line-height:1.4;">Only used to show your custom message on <b>blocked</b> HTTPS sites. Normal allowed websites stay end-to-end encrypted and are never intercepted.</div>
        </div>
      `;
      showCustomBodyModal('Install Block Page CA', 'One-time setup to show your custom block message on HTTPS websites without "Secure Connection Failed".', html, 'daypart_ca_guide');
    }

export async function deleteDaypartTemplate(id) {
      if (!id) return;
      const res = await postDaypartAction({ action: 'delete_template', id }, 'Template deleted');
      if (res) closeDaypartEditor(true, true);
    }

export async function clearDaypartLogs(templateId) {
      window._daypartAttemptDevice = null;
      window._daypartAttSig = '';
      window._daypartOvSig = '';
      const res = await postDaypartAction({ action: 'clear_logs', template_id: templateId || '' }, 'Logs cleared');
      if (res && window._daypartEditorOpen) renderDaypartEditor();
    }

export async function fetchAdblockSettings() {
      const body = document.getElementById('adblockSettingsBody');
      try {
        const [abRes, blkRes] = await Promise.all([
          apiFetch('/api/adblock'),
          apiFetch('/api/device-blocks')
        ]);
        const ab = await abRes.json();
        const blk = await blkRes.json();
        window._adblockState = ab;
        renderAdblockSettings(ab, (blk && Array.isArray(blk.rules)) ? blk.rules : []);
        const cardDesc = document.getElementById('descCardAdblock');
        if (cardDesc) {
          cardDesc.textContent = ab.enabled
            ? `Active · ${ab.rule_count || 0} rules · ${ab.blocked_today || 0} blocked today`
            : `Off · ${ab.device_block_count || 0} device rules`;
        }
      } catch (err) {
        if (body) body.innerHTML = `<div class="obs-empty">Failed to load Ad Blocker status</div>`;
      }
    }

export function renderAdblockSettings(ab, allRules) {
      const body = document.getElementById('adblockSettingsBody');
      if (!body || !ab) return;
      const presets = ab.presets || {};
      const presetMeta = [
        { k: 'ads', title: 'Ads & Popups', desc: 'Banner ads, popups & video ad networks' },
        { k: 'trackers', title: 'Trackers & Telemetry', desc: 'Analytics beacons & cross-site tracking' },
        { k: 'malware', title: 'Malware & Scams', desc: 'Phishing, crypto miners & bad links' },
        { k: 'adult', title: 'Custom Restricted List', desc: 'No built-in URLs; add your own domains below' },
        { k: 'social_video', title: 'Social & Short Video', desc: 'Instagram, TikTok, Facebook & Reddit' }
      ];
      const custBlk = Array.isArray(ab.custom_blocked) ? ab.custom_blocked : [];
      const custAllow = Array.isArray(ab.custom_allowed) ? ab.custom_allowed : [];
      const updTxt = ab.update_status ? ab.update_status : (ab.last_updated ? `Updated ${formatObsRelTime(ab.last_updated)}` : 'Built-in lists ready');
      body.innerHTML = `
        <div class="setting-section-header" style="margin-top:0;">Protection</div>
        <div class="mn-surface-group">
          <div class="obs-static-row">
            <div class="setting-label-col">
              <span class="setting-label-bold">Enable Ad Blocker</span>
              <span class="setting-label-sub">${ab.enabled ? `Blocking ${ab.rule_count || 0} domains · ${ab.blocked_today || 0} blocked today` : 'Protect every device on your Wi-Fi & LAN'}</span>
            </div>
            <label class="toggle-switch" style="flex-shrink:0;">
              <input type="checkbox" ${ab.enabled ? 'checked' : ''} onchange="toggleAdblockMaster(this.checked)">
              <span class="toggle-slider"></span>
            </label>
          </div>
          <div class="obs-static-row">
            <div class="setting-label-col">
              <span class="setting-label-bold">Filter Lists</span>
              <span class="setting-label-sub">${escapeHtml(updTxt)}</span>
            </div>
            <button type="button" class="mn-btn" onclick="updateAdblockLists()">${ab.updating ? 'Updating...' : 'Update'}</button>
          </div>
        </div>
        ${ab.v2ray_dns_bypass ? `<div class="obs-notice" style="margin-top:10px;"><strong>Note:</strong> V2Ray DNS Shield redirects LAN DNS directly to V2Ray (:1053), bypassing router DNS Ad Blocker.</div>` : ''}

        <div class="setting-section-header">Block Categories</div>
        <div class="mn-surface-group">
          ${presetMeta.map(p => `
            <div class="obs-static-row">
              <div class="setting-label-col">
                <span class="setting-label-bold">${escapeHtml(p.title)}</span>
                <span class="setting-label-sub">${escapeHtml(p.desc)}</span>
              </div>
              <label class="toggle-switch" style="flex-shrink:0;">
                <input type="checkbox" ${presets[p.k] ? 'checked' : ''} onchange="toggleAdblockPreset('${p.k}', this.checked)">
                <span class="toggle-slider"></span>
              </label>
            </div>
          `).join('')}
        </div>

        <div class="setting-section-header">Custom Blocked Websites</div>
        <div class="mn-surface-group">
          <div class="mn-block-form" style="border-bottom:${custBlk.length ? '1px solid var(--border-main)' : 'none'};">
            <div class="mn-block-row">
              <input type="text" id="abCustomBlockInput" class="obs-input" placeholder="Add website to block (e.g. ads.example.com)">
              <button type="button" class="mn-btn mn-btn-danger" onclick="addAdblockDomain('block')">Block</button>
            </div>
          </div>
          ${custBlk.map(d => `
            <div class="obs-static-row" style="padding:9px 14px;">
              <span class="obs-live-dom">${escapeHtml(d)}</span>
              <button type="button" class="round-action-btn" style="width:28px;height:28px;min-width:28px;" data-dom="${escapeHtml(d)}" onclick="removeAdblockDomain('block', this.dataset.dom)">
                <svg viewBox="0 0 24 24" style="width:13px;height:13px;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          `).join('')}
        </div>

        <div class="setting-section-header">Allowed Websites (Whitelist)</div>
        <div class="mn-surface-group">
          <div class="mn-block-form" style="border-bottom:${custAllow.length ? '1px solid var(--border-main)' : 'none'};">
            <div class="mn-block-row">
              <input type="text" id="abCustomAllowInput" class="obs-input" placeholder="Allow website (never block)">
              <button type="button" class="mn-btn" onclick="addAdblockDomain('allow')">Allow</button>
            </div>
          </div>
          ${custAllow.map(d => `
            <div class="obs-static-row" style="padding:9px 14px;">
              <span class="obs-live-dom">${escapeHtml(d)}</span>
              <button type="button" class="round-action-btn" style="width:28px;height:28px;min-width:28px;" data-dom="${escapeHtml(d)}" onclick="removeAdblockDomain('allow', this.dataset.dom)">
                <svg viewBox="0 0 24 24" style="width:13px;height:13px;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          `).join('')}
        </div>

        <div class="setting-section-header">Per-Device Scheduled Blocks (${allRules.length})</div>
        <div class="mn-surface-group">
          ${renderDeviceBlockRulesListHtml(allRules, 'adblock')}
        </div>

        <div class="setting-section-header">Recent Blocked History (${Array.isArray(ab.blocked_history) ? ab.blocked_history.length : 0})</div>
        <div class="mn-surface-group">
          ${Array.isArray(ab.blocked_history) && ab.blocked_history.length ? ab.blocked_history.slice(0, 40).map(h => `
            <div class="obs-static-row" style="padding:9px 14px; gap:8px;">
              <div class="obs-live-text" style="min-width:0; flex:1;">
                <span class="obs-live-dom">${escapeHtml(h.domain)}</span>
                <span class="obs-live-meta">${escapeHtml(h.client_name || h.client_ip || 'Unknown')} · ${escapeHtml(h.time || '')}${h.reason ? ' · ' + escapeHtml(h.reason) : ''}</span>
              </div>
              <button type="button" class="mn-btn" style="padding:4px 10px; font-size:11.5px; flex-shrink:0;" data-dom="${escapeHtml(h.domain)}" onclick="unblockDomainFromHistory(this.dataset.dom)">Allow</button>
            </div>
          `).join('') : `<div class="obs-empty" style="padding:12px;">No blocked requests recorded yet</div>`}
        </div>
      `;
    }

export function initDaypartAdblock() {
  window._mainPageMode = 'topology';
  try { localStorage.removeItem('maxnet_main_page_mode'); } catch (e) {}
  window._obsPollTimer = null;
  window._obsInflight = false;
  window._obsLastCounter = null;
  window._obsHistory = [];
  window._obsClients = [];
  window._obsPickerOpen = false;
  window._obsView = 'home';
  window._obsRange = 'live';
  window._obsMetric = 'internet';
  window._obsDevFilter = 'all';
  window._obsSnap = null;
  window._daypartState = null;
  window._daypartTab = 'overview';
  window._daypartEditorOpen = false;
  window._daypartDraft = null;
  window._daypartPageMode = 'default';
  S.DP_DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  S.DP_SITE_PRESETS = {
        indian_social: {
          label: 'Indian Social',
          domains: ['facebook.com', 'instagram.com', 'joshapp.in', 'linkedin.com', 'mojapp.in', 'pinterest.com', 'reddit.com', 'sharechat.com', 'snapchat.com', 'telegram.org', 'threads.net', 'twitter.com', 'whatsapp.com', 'x.com']
        },
        video: {
          label: 'Video & Reels',
          domains: ['hotstar.com', 'instagram.com', 'jiocinema.com', 'netflix.com', 'snapchat.com', 'youtube.com']
        },
        gaming: {
          label: 'Gaming',
          domains: ['epicgames.com', 'krafton.com', 'roblox.com', 'steampowered.com', 'supercell.com']
        },
        shopping: {
          label: 'Shopping',
          domains: ['amazon.in', 'flipkart.com', 'meesho.com', 'myntra.com']
        }
      };
  S.DP_SVG = {
        shield: '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
        clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
        devices: '<svg viewBox="0 0 24 24"><rect x="2" y="3" width="14" height="10" rx="2"/><rect x="16" y="7" width="6" height="14" rx="1.5"/><line x1="6" y1="17" x2="12" y2="17"/></svg>',
        globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18"/></svg>',
        alert: '<svg viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
        msg: '<svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
        edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
        trash: '<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
        lock: '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
        check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
        sliders: '<svg viewBox="0 0 24 24"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg>',
        gauge: '<svg viewBox="0 0 24 24"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>',
        users: '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
        moon: '<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"/></svg>',
        book: '<svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
        briefcase: '<svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
        key: '<svg viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="5.5"/><path d="M21 2l-9.6 9.6"/><path d="M15.5 7.5l3 3"/></svg>',
        sparkles: '<svg viewBox="0 0 24 24"><path d="M12 3l1.9 4.9L19 9.8l-4 3.4 1.2 5.2L12 15.7 7.8 18.4 9 13.2 5 9.8l5.1-1.9L12 3z"/></svg>',
        eye: '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
      };
  S.DP_MAX_HTML_BYTES = 12 * 1024;
  window._adblockState = null;
}
