// MAXNET Router OS — Wi-Fi, HE160, Repeater & Hotspots
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { apiFetch } from './01-core-auth.js';
import { showRouterTransitionModal, updateRouterTransitionModal, closeRouterTransitionModal, waitForRouterAndRedirect } from './00-router-transition.js';
import { getRoleDisplayLabel } from './02-settings-shell.js';
import { closeModalOverlay, openModalOverlay } from './05-topology.js';
import { flattenTopologyNodes } from './07-topology-layers.js';
import { closeSettingModal, openSettingModal, stageSettingChange, waitForRouterReachableAndRedirect } from './09-settings-modals.js';
import { customConfirm, customPrompt, ensureSelectHasOption, showToast } from './18-firmware-backup.js';
import { escapeHtml, getWifiClientList, renderWifiClients, saveWifiSettings } from './21-wifi-radar-webui.js';
import { applyApModeRestrictions, focusOpModeWifiUplink, loadOperationModePage, refreshOperationModeBadge, selectRouterRole, showOpModeSwitchPopup } from './23-opmode-mesh.js';

export function formatCountryLabel(cc) {
      const code = String(cc || 'IN').toUpperCase();
      const live = Array.isArray(window._wifiCountries) ? window._wifiCountries.find(c => String(c.code || '').toUpperCase() === code) : null;
      if (live?.name) return `${code} (${live.name})`;
      const hit = S.CURATED_WIFI_COUNTRIES.find(([c]) => c === code);
      return hit ? `${code} (${hit[1]})` : code;
    }

export function buildCountrySelectOptions(curCC) {
      const seen = new Set();
      const out = [];
      const add = (code, name) => {
        const c = String(code || '').toUpperCase();
        if (!c || seen.has(c)) return;
        seen.add(c);
        out.push([c, `${c} - ${name || c}`]);
      };
      const curHit = S.CURATED_WIFI_COUNTRIES.find(([c]) => c === curCC);
      if (curCC) add(curCC, curHit ? curHit[1] : (window._wifiCountries?.find(x => String(x.code || '').toUpperCase() === curCC)?.name || curCC));
      for (const [c, n] of S.CURATED_WIFI_COUNTRIES) add(c, n);
      if (Array.isArray(window._wifiCountries)) {
        for (const item of window._wifiCountries) add(item.code, item.name);
      }
      return out;
    }

export function getEffective5gCaps(countryCode, capsObj) {
      const cc = String(countryCode || 'IN').toUpperCase();
      const hwSupports160 = capsObj?.hw_supports_160 !== false;
      const hwModes = Array.isArray(capsObj?.hw_modes) ? capsObj.hw_modes : null;
      const cachedPreview = window._wifi5PreviewCaps?.[cc];
      const srcCaps = (capsObj && String(capsObj.country || capsObj.reg_country || '').toUpperCase() === cc && Array.isArray(capsObj.channels) && capsObj.channels.length > 0)
        ? capsObj
        : cachedPreview;
      if (srcCaps) {
        return {
          hwSupports160: srcCaps.hw_supports_160 !== false,
          supports160: (srcCaps.hw_supports_160 !== false) && !!srcCaps.supports_160,
          supports80: srcCaps.supports_80 !== false,
          channel160Ok: srcCaps.channel_160_ok !== false,
          recommended160Channel: Number(srcCaps.recommended_160_channel || 0),
          dfsRegion: srcCaps.dfs_region || 'UNSET',
          reasonCode: srcCaps.reason_code || '',
          reasonMessage: srcCaps.reason_message || '',
          blocks160: Array.isArray(srcCaps.blocks_160) ? srcCaps.blocks_160 : [],
          channels: (srcCaps.channels || []).map(String),
          channels80: (srcCaps.channels_80 || []).map(String),
          channels160: (srcCaps.channels_160 || []).map(String),
          dfsChannels: (srcCaps.dfs_channels || []).map(String),
          dfsRequiredFor160: srcCaps.dfs_required_for_160 !== false,
          hwVht: srcCaps.hw_vht !== false,
          hwHe: srcCaps.hw_he !== false,
          hwFeatures: srcCaps.hw_features || null,
          htmodes: (srcCaps.htmodes || srcCaps.supported_base_htmodes || []).map(String),
          hwModes
        };
      }
      const no160Country = (cc === '00' || cc === 'IN');
      const base36 = ['36', '40', '44', '48'];
      const dfs52 = ['52', '56', '60', '64'];
      const unii2e = ['100', '104', '108', '112', '116', '120', '124', '128', '132', '136', '140', '144'];
      const unii3 = ['149', '153', '157', '161', '165'];
      let channels = [];
      let channels160 = [];
      let dfsChannels = [];
      if (cc === '00') {
        channels = [...base36];
      } else if (cc === 'IN') {
        channels = [...base36, ...unii3];
      } else if (cc === 'AU') {
        channels = [...base36, ...dfs52, '100', '104', '108', '112', '132', '136', '140', '144', ...unii3];
        if (hwSupports160) channels160 = [...base36, ...dfs52];
        dfsChannels = [...dfs52, '100', '104', '108', '112', '132', '136', '140', '144'];
      } else if (cc === 'PA') {
        channels = [...base36, ...dfs52, ...unii2e, ...unii3];
        if (hwSupports160) channels160 = [...base36, ...dfs52, '100', '104', '108', '112', '116', '120', '124', '128'];
        dfsChannels = [];
      } else {
        channels = [...base36, ...dfs52, ...unii2e, ...unii3];
        if (hwSupports160 && !no160Country) channels160 = [...base36, ...dfs52, '100', '104', '108', '112', '116', '120', '124', '128'];
        dfsChannels = [...dfs52, ...unii2e];
      }
      const channels80 = [...base36, ...dfs52, '100', '104', '108', '112', '116', '120', '124', '128', '149', '153', '157', '161'].filter(c => channels.includes(c));
      const supports160 = hwSupports160 && channels160.length > 0;
      const htmodes = supports160 ? ['HE160', 'HE80', 'HE40', 'HE20'] : ['HE80', 'HE40', 'HE20'];
      return { hwSupports160, supports160, supports80: channels80.length > 0, channel160Ok: supports160, recommended160Channel: channels160[0] ? Number(channels160[0]) : 36, dfsRegion: no160Country ? 'UNSET' : 'FCC', dfsRequiredFor160: true, hwVht: true, hwHe: true, hwFeatures: null, reasonCode: no160Country ? 'REG_DFS_UNSET' : 'OK', reasonMessage: '', blocks160: [], channels, channels80, channels160, dfsChannels, htmodes, hwModes };
    }

export async function preview5gCaps(countryCode, channel) {
      const cc = String(countryCode || 'IN').toUpperCase();
      const ch = String(channel || 'auto');
      try {
        const res = await apiFetch(`/cgi-bin/wifi?action=preview_caps&country=${encodeURIComponent(cc)}&channel=${encodeURIComponent(ch)}`);
        const data = await res.json();
        if (data && data.status === 'ok' && data.capabilities) {
          window._wifi5PreviewCaps = window._wifi5PreviewCaps || {};
          window._wifi5PreviewCaps[cc] = data.capabilities;
          return data.capabilities;
        }
      } catch (e) {
        console.warn('preview5gCaps error:', e);
      }
      return null;
    }

export function channelFreqMHz5g(ch) {
      const n = Number(ch);
      return Number.isFinite(n) && n >= 36 ? (5000 + n * 5) : 0;
    }

const ALL_5G_CHANNELS = ['36', '40', '44', '48', '52', '56', '60', '64', '100', '104', '108', '112', '116', '120', '124', '128', '132', '136', '140', '144', '149', '153', '157', '161', '165'];
const ALL_5G_DFS_CHANNELS = new Set(['52', '56', '60', '64', '100', '104', '108', '112', '116', '120', '124', '128', '132', '136', '140', '144']);
const ALL_5G_160_CHANNELS = new Set(['36', '40', '44', '48', '52', '56', '60', '64', '100', '104', '108', '112', '116', '120', '124', '128']);

export async function confirmRegulatoryOverride(featureLabel, curCC) {
      const ok = await customConfirm(
        `Enabling ${featureLabel} in country ${curCC} is outside the country's default allowed configuration.`,
        'Regulatory Risk Warning',
        "Yes, I'm responsible for it",
        true,
        {
          tone: 'warning',
          cancelText: 'Discard',
          paragraphs: [
            `You are enabling ${featureLabel} in region ${curCC} at your own risk. This is NOT a MAXNET default setting.`,
            'MAXNET developers are not responsible for any legal notice, penalty, radar interference, or wireless issue caused by enabling unsupported or DFS/160 MHz modes.',
            'Select "Discard" to keep safe defaults, or confirm only if you accept full responsibility.'
          ]
        }
      );
      if (ok) {
        const ackEl = document.getElementById('wifi5gRegOverrideAck');
        if (ackEl) ackEl.value = '1';
        window._wifi5RegOverrideAck = true;
      }
      return ok;
    }

export function build5gChannelOptions(eff, curCh) {
      const list = [['auto', 'Auto Select (Best Clean Non-DFS)']];
      const allCh = [...new Set([...eff.channels, ...ALL_5G_CHANNELS])].sort((a, b) => Number(a) - Number(b));
      if (curCh && curCh !== 'auto' && !allCh.includes(curCh)) allCh.push(curCh);
      for (const ch of allCh) {
        const freq = channelFreqMHz5g(ch);
        const n = Number(ch);
        const permitted = eff.channels.includes(ch);
        const isDfs = eff.dfsChannels.includes(ch) || ALL_5G_DFS_CHANNELS.has(ch);
        const is160 = eff.channels160.includes(ch) || ALL_5G_160_CHANNELS.has(ch);
        const bandTag = n <= 48 ? 'UNII-1' : n <= 64 ? 'UNII-2a' : n <= 144 ? 'UNII-2e' : (n <= 165 ? 'UNII-3' : 'UNII-4');
        const tags = [bandTag];
        if (isDfs) tags.push('DFS');
        if (is160) tags.push('160 MHz Ready');
        else if (eff.channels80.includes(ch)) tags.push('Max 80 MHz');
        if (!permitted) tags.push('Risk Override');
        list.push([ch, `Channel ${ch}${freq ? ' (' + freq + ' MHz)' : ''} - ${tags.join(' / ')}`]);
      }
      return list;
    }

export function build5gBandwidthOptions(eff, curCh, curCC, include160 = true) {
      const canHw160 = eff.hwSupports160 !== false;
      const is160RegOk = eff.hwSupports160 && eff.supports160;
      const hasHe = eff.hwHe !== false && (eff.htmodes.some(m => m.startsWith('HE')) || !eff.htmodes.some(m => m.startsWith('VHT')));
      const hasVht = eff.hwVht !== false || eff.htmodes.some(m => m.startsWith('VHT'));
      const dfsTag = eff.dfsRequiredFor160 === false ? '' : ' • DFS';
      const opts = [];
      if (include160 && canHw160) {
        const mode160 = hasHe ? 'HE160' : 'VHT160';
        const overrideTag = is160RegOk ? '' : ' • Own Risk';
        const note = (is160RegOk && curCh && curCh !== 'auto' && !eff.channels160.includes(curCh))
          ? `, Ch ${eff.recommended160Channel || eff.channels160[0] || 'Auto'}`
          : '';
        opts.push({ value: mode160, label: `${mode160} (160 MHz${dfsTag}${overrideTag}${note})`, disabled: false });
        if (hasHe && hasVht) {
          opts.push({ value: 'VHT160', label: `VHT160 (160 MHz${dfsTag}${overrideTag}${note})`, disabled: false });
        }
      }
      if (hasHe) {
        opts.push({ value: 'HE80', label: 'HE80 (80 MHz • Default)', disabled: eff.supports80 === false });
        opts.push({ value: 'HE40', label: 'HE40 (40 MHz • Wi-Fi 6)', disabled: false });
        opts.push({ value: 'HE20', label: 'HE20 (20 MHz • Wi-Fi 6)', disabled: false });
      }
      if (hasVht) {
        opts.push({ value: 'VHT80', label: hasHe ? 'VHT80 (80 MHz • Wi-Fi 5)' : 'VHT80 (80 MHz • Default)', disabled: eff.supports80 === false });
        opts.push({ value: 'VHT40', label: 'VHT40 (40 MHz • Wi-Fi 5)', disabled: false });
        opts.push({ value: 'VHT20', label: 'VHT20 (20 MHz • Wi-Fi 5)', disabled: false });
      }
      opts.push({ value: 'HT40', label: 'HT40 (40 MHz • Legacy)', disabled: false });
      opts.push({ value: 'HT20', label: 'HT20 (20 MHz • Legacy)', disabled: false });
      return opts;
    }

export function getWifi5DiagSnapshot(diag, caps) {
      const curCC = (document.getElementById('wifiCountry')?.value || diag?.country || 'IN').toUpperCase();
      const heOn = document.getElementById('wifi5gHe160Enabled')?.value === '1';
      const baseHt = document.getElementById('wifi5gBaseHtmode')?.value || diag?.base_htmode || 'HE80';
      const uiHt = document.getElementById('wifi5gHtmode')?.value || '';
      const curHt = diag?.configured_htmode
        ? diag.configured_htmode
        : (heOn ? (baseHt.startsWith('VHT') ? 'VHT160' : 'HE160') : (uiHt || baseHt));
      const eff = getEffective5gCaps(curCC, caps);
      const cfgW = diag?.configured_width_mhz || (curHt.includes('160') ? 160 : curHt.includes('80') ? 80 : curHt.includes('40') ? 40 : 20);
      const aw = Number(diag?.actual_width_mhz || 0);
      const actHt = diag?.actual_htmode || (aw > 0 ? ('HE' + aw) : '');
      const actText = diag?.dfs_cac_active
        ? `DFS CAC Wait (${diag.dfs_cac_left || 0}s)`
        : (aw > 0 ? `${actHt} (${aw} MHz)` : 'Starting / Unavailable');
      const pch = Number(diag?.primary_channel || 0);
      const chText = pch > 0
        ? `Ch ${pch} (${diag?.frequency_mhz || channelFreqMHz5g(pch)} MHz)`
        : (diag?.configured_channel || document.getElementById('wifi5gChannel')?.value || 'auto');
      const cf = Number(diag?.center_freq1_mhz || 0);
      const cfText = cf > 0 ? `${cf} MHz` : (diag?.frequency_mhz ? `${diag.frequency_mhz} MHz` : '--');
      const dfsReg = diag?.dfs_region || eff.dfsRegion || 'UNSET';
      const regCc = diag?.reg_country && diag.reg_country !== curCC ? ` (active ${diag.reg_country})` : '';
      const countryText = `${curCC} • DFS ${dfsReg}${regCc}`;
      const dfsText = diag?.dfs_status || 'Non-DFS (Active)';
      let capText = eff.supports160 ? 'Supported' : 'Restricted';
      if (!eff.hwSupports160) capText = 'Unsupported by hardware';
      else if (!eff.supports160) capText = `Restricted in ${curCC}`;
      else if (eff.blocks160 && eff.blocks160.length) {
        const usableIds = eff.blocks160.filter(b => b.usable).map(b => b.id);
        capText = usableIds.length ? `Ready (${usableIds.join(', ')})` : 'Restricted';
      }
      const isNominalStatus = diag?.status_code === 'OK' || diag?.status_code === 'HE160_OFF';
      const statusText = isNominalStatus
        ? (diag?.status_message || diag?.fallback_reason || (eff.supports160 ? 'Nominal' : (eff.reasonMessage || 'Restricted')))
        : (diag?.fallback_reason || diag?.status_message || (eff.supports160 ? 'Nominal' : (eff.reasonMessage || 'Restricted')));
      const upstreamText = diag?.apsta_shared
        ? `${diag.upstream_ssid || 'Upstream STA'} • ${diag.upstream_width_mhz || '--'} MHz (Ch ${diag.upstream_channel || '--'})`
        : '';
      return {
        curCC, curHt, eff, cfgW, aw, pch, cf, dfsReg,
        cfgText: `${curHt} (${cfgW} MHz)`,
        actText, chText, cfText, countryText, dfsText, capText, statusText, upstreamText
      };
    }

export function buildWifi5DiagRowsHtml(diag, caps) {
      const s = getWifi5DiagSnapshot(diag, caps);
      const items = [
        ['Configured Bandwidth', s.cfgText],
        ['Actual Operating Bandwidth', s.actText],
        ['Primary Channel', s.chText],
        ['Center Frequency', s.cfText],
        ['Country Code', s.countryText],
        ['DFS Status', s.dfsText],
        ['HE160 Capability', s.capText],
        ...(s.upstreamText ? [['Upstream Repeater Link', s.upstreamText]] : []),
        ['Status / Fallback', s.statusText]
      ];
      return items.map(([k, v]) => `
        <div class="wifi5-diag-popup-row">
          <span class="wifi5-diag-popup-k">${escapeHtml(k)}</span>
          <span class="wifi5-diag-popup-v">${escapeHtml(v)}</span>
        </div>
      `).join('');
    }

export async function refreshWifi5DiagModal() {
      const saveBtn = document.getElementById('btnModalSave');
      if (saveBtn) saveBtn.disabled = true;
      try {
        const res = await apiFetch('/cgi-bin/wifi?action=diag');
        const data = await res.json();
        if (data && data.status === 'ok' && data.diagnostics) {
          window._wifi5Diagnostics = data.diagnostics;
          updateWifiDisplayLabels();
          if (typeof showToast === 'function') showToast('5 GHz runtime status refreshed', 'success');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Unable to refresh 5 GHz diagnostics', 'error');
      } finally {
        if (saveBtn) saveBtn.disabled = false;
      }
    }

export function renderWifi5He160Notice(diag, caps) {
      const rowEl = document.getElementById('wifi5gHe160Row');
      const box = document.getElementById('wifi5gHe160Notice');
      const subEl = document.getElementById('disp_wifi5_he160_sub');
      const defaultDesc = 'Enable 160 MHz channel bandwidth when supported by the hardware, driver and active regulatory domain.';
      const cc = (document.getElementById('wifiCountry')?.value || diag?.country || 'IN').toUpperCase();
      const ch = document.getElementById('wifi5gChannel')?.value || diag?.configured_channel || 'auto';
      const heOn = document.getElementById('wifi5gHe160Enabled')?.value === '1';
      const eff = getEffective5gCaps(cc, caps);
      const show160 = !!(eff.hwSupports160 !== false);
      if (rowEl) rowEl.style.display = show160 ? '' : 'none';
      if (!box) return;
      const pendingBlock = window._he160PendingChannelPrompt;

      box.className = 'he160-inline-notice';
      if (pendingBlock && pendingBlock.channel) {
        const recCh = String(pendingBlock.recommended || eff.recommended160Channel || eff.channels160[0] || '36');
        const hasRec = recCh && recCh !== '0' && eff.channels160.includes(recCh);
        if (subEl) subEl.textContent = `Fixed channel ${pendingBlock.channel} kept at 80 MHz under ${cc}.`;
        box.style.display = 'block';
        box.innerHTML = `
          <div>Channel ${escapeHtml(pendingBlock.channel)} cannot operate at 160 MHz under country ${escapeHtml(cc)}. Your fixed channel was kept at 80 MHz.</div>
          <div class="he160-inline-actions">
            ${hasRec ? `<button type="button" class="he160-quick-btn" data-ch="${escapeHtml(recCh)}" onclick="switchChannelAndEnableHe160(this.dataset.ch)">Switch to Channel ${escapeHtml(recCh)} &amp; Enable HE160</button>` : ''}
            <button type="button" class="he160-quick-btn" onclick="switchChannelAndEnableHe160('auto')">Use Auto &amp; Enable HE160</button>
          </div>
        `;
        return;
      }

      if (diag && diag.dfs_cac_active) {
        if (subEl) subEl.textContent = `DFS CAC check in progress (${Number(diag.dfs_cac_left || 0)}s left of ${Number(diag.dfs_cac_seconds || 60)}s).`;
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }

      if (diag && (diag.status_code === 'APSTA_BACKHAUL_160' || diag.status_code === 'APSTA_DFS_CAC_GUARD')) {
        const msg = diag.fallback_reason || diag.status_message || '5 GHz backhaul linked at 160 MHz; local Repeater AP operates at 80 MHz to prevent DFS CAC disconnects.';
        const apW = Number(diag.actual_width_mhz || 80);
        const badge = diag.status_code === 'APSTA_BACKHAUL_160' ? `Backhaul 160 / AP ${apW}` : `AP+STA DFS Guard (${apW} MHz)`;
        if (subEl) subEl.textContent = msg;
        box.className = 'he160-inline-notice is-info';
        box.style.display = 'block';
        box.innerHTML = `<div><strong>${escapeHtml(badge)}</strong> &mdash; ${escapeHtml(msg)}</div>`;
        return;
      }

      if (diag && (diag.status_code === 'UPSTREAM_CAPPED_80' || diag.status_code === 'UPSTREAM_CAPPED_40' || diag.status_code === 'UPSTREAM_CAPPED_20' || diag.status_code === 'UPSTREAM_NOT_160')) {
        const msg = diag.fallback_reason || diag.status_message || 'Shared AP+STA radio matched to upstream 5 GHz bandwidth.';
        const capW = Number(diag.actual_width_mhz || (diag.status_code === 'UPSTREAM_CAPPED_40' ? 40 : (diag.status_code === 'UPSTREAM_CAPPED_20' ? 20 : 80)));
        const badge = `${capW} MHz Active (Capped)`;
        if (subEl) subEl.textContent = msg;
        box.className = 'he160-inline-notice';
        box.style.display = 'block';
        box.innerHTML = `<div><strong>${escapeHtml(badge)}</strong> &mdash; ${escapeHtml(msg)}</div>`;
        return;
      }

      if (diag && (diag.status_code === 'DFS_RADAR_FALLBACK' || diag.status_code === 'DRIVER_REJECTED_HE160' || diag.status_code === 'CHANNEL_NOT_160_CAPABLE' || diag.status_code === 'REG_NO_160_SUPPORT' || diag.status_code === 'REG_DFS_UNSET') && diag.status_code !== 'HE160_OFF') {
        const fallbackBadgeMap = {
          DFS_RADAR_FALLBACK: 'DFS Radar Fallback',
          DRIVER_REJECTED_HE160: 'Driver Rejected 160 MHz',
          CHANNEL_NOT_160_CAPABLE: 'Channel Not 160 MHz Capable',
          REG_NO_160_SUPPORT: '160 MHz Restricted by Region',
          REG_DFS_UNSET: 'DFS Region Unset'
        };
        const msg = diag.fallback_reason || diag.status_message || fallbackBadgeMap[diag.status_code] || '160 MHz unavailable; running fallback width.';
        const aw = Number(diag.actual_width_mhz || 0);
        const badge = (aw > 0 && aw < 160)
          ? `${aw} MHz Active (${fallbackBadgeMap[diag.status_code] || 'Capped'})`
          : (fallbackBadgeMap[diag.status_code] || 'Fallback Active');
        if (subEl) subEl.textContent = msg;
        box.className = 'he160-inline-notice';
        box.style.display = 'block';
        box.innerHTML = `<div><strong>${escapeHtml(badge)}</strong> &mdash; ${escapeHtml(msg)}</div>`;
        return;
      }

      if (!eff.hwSupports160) {
        if (subEl) subEl.textContent = eff.reasonMessage || '5 GHz radio hardware or driver does not support 160 MHz bandwidth.';
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }

      if (!eff.supports160) {
        if (subEl) subEl.textContent = eff.reasonMessage || `Country ${cc} does not permit 160 MHz in the regulatory database.`;
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }

      if (ch !== 'auto' && !eff.channels160.includes(String(ch)) && !heOn) {
        const recCh = String(eff.recommended160Channel || eff.channels160[0] || '36');
        if (subEl) subEl.textContent = `Channel ${ch} supports max 80 MHz in ${cc}. Choose Ch ${recCh} or Auto for 160 MHz.`;
        box.style.display = 'block';
        box.classList.add('is-info');
        box.innerHTML = `
          <div>Channel ${escapeHtml(ch)} supports max 80 MHz in ${escapeHtml(cc)}. Switch to Channel ${escapeHtml(recCh)} or Auto to use HE160.</div>
          <div class="he160-inline-actions">
            ${eff.channels160.includes(recCh) ? `<button type="button" class="he160-quick-btn" data-ch="${escapeHtml(recCh)}" onclick="switchChannelAndEnableHe160(this.dataset.ch)">Switch to Ch ${escapeHtml(recCh)} &amp; Enable HE160</button>` : ''}
            <button type="button" class="he160-quick-btn" onclick="switchChannelAndEnableHe160('auto')">Use Auto &amp; Enable HE160</button>
          </div>
        `;
        return;
      }

      if (heOn && diag && Number(diag.actual_width_mhz || 0) === 160) {
        if (subEl) subEl.textContent = `Active at 160 MHz on Ch ${diag.primary_channel || ch} (Center ${diag.center_freq1_mhz || diag.frequency_mhz || '--'} MHz).`;
      } else if (subEl) {
        subEl.textContent = defaultDesc;
      }
      box.style.display = 'none';
      box.innerHTML = '';
    }

export function updateWifi5DiagnosticsUI(diag, caps) {
      const s = getWifi5DiagSnapshot(diag, caps);
      const sumEl = document.getElementById('disp_wifi5_runtime_summary');
      if (sumEl) {
        if (diag?.status_code === 'RADIO_DISABLED') {
          sumEl.textContent = '5 GHz wireless radio is currently disabled';
        } else if (diag?.dfs_cac_active) {
          sumEl.textContent = `DFS CAC Wait (${diag.dfs_cac_left || 0}s left) • Ch ${s.pch || s.chText} • ${s.curCC} (${s.dfsReg})`;
        } else if (s.aw > 0) {
          const dfsShort = diag?.dfs_channel ? (diag?.dfs_status || 'DFS Active') : 'Non-DFS';
          sumEl.textContent = `Actual: ${s.aw} MHz • Ch ${s.pch || '--'} (Center ${s.cfText}) • ${s.curCC} (${s.dfsReg}) • ${dfsShort}`;
        } else {
          sumEl.textContent = `Configured: ${s.cfgText} • ${s.countryText} • ${s.capText}`;
        }
      }
      if (window._isSettingModalOpen && S.currentModalKey === 'wifi5_runtime_diag') {
        const modalList = document.getElementById('wifi5DiagModalList');
        if (modalList) modalList.innerHTML = buildWifi5DiagRowsHtml(diag, caps);
      }
      renderWifi5He160Notice(diag, caps);
    }

export function stopWifi5DiagPolling() {
      if (window._wifi5DiagPollTimer) {
        clearTimeout(window._wifi5DiagPollTimer);
        window._wifi5DiagPollTimer = null;
      }
    }

export function startWifi5DiagPolling(maxPolls = 18) {
      stopWifi5DiagPolling();
      let attempts = 0;
      const tick = async () => {
        attempts++;
        try {
          const acc = document.getElementById('acc-wifi');
          if (acc && !acc.classList.contains('open')) {
            stopWifi5DiagPolling();
            return;
          }
          const res = await apiFetch('/cgi-bin/wifi?action=diag');
          const data = await res.json();
          if (data && data.status === 'ok' && data.diagnostics) {
            const d = data.diagnostics;
            window._wifi5Diagnostics = d;
            const hasStagedWifi = !!(window._stagedChanges && window._stagedChanges.has && window._stagedChanges.has('wifi'));
            if (!hasStagedWifi) {
              const htEl = document.getElementById('wifi5gHtmode');
              const heEl = document.getElementById('wifi5gHe160Enabled');
              const tglEl = document.getElementById('wifi5gHe160Toggle');
              if (htEl && d.configured_htmode) {
                ensureSelectHasOption(htEl, d.configured_htmode, d.configured_htmode);
                htEl.value = d.configured_htmode;
              }
              if (heEl) heEl.value = d.he160_enabled ? '1' : '0';
              if (tglEl && !window._he160ModalBusy) tglEl.checked = !!d.he160_enabled;
            }
            updateWifiDisplayLabels();
            if (d.dfs_cac_active && attempts < 40) {
              window._wifi5DiagPollTimer = setTimeout(tick, 2500);
              return;
            }
            if (d.hostapd_status === 'ENABLED' && Number(d.actual_width_mhz || 0) > 0 && attempts >= 3) {
              stopWifi5DiagPolling();
              return;
            }
          }
        } catch (e) {}
        if (attempts < maxPolls) {
          window._wifi5DiagPollTimer = setTimeout(tick, 2500);
        } else {
          stopWifi5DiagPolling();
        }
      };
      window._wifi5DiagPollTimer = setTimeout(tick, 1800);
    }

export async function onToggleHe160(checked) {
      const tgl = document.getElementById('wifi5gHe160Toggle');
      const enHidden = document.getElementById('wifi5gHe160Enabled');
      const confHidden = document.getElementById('wifi5gHe160Confirmed');
      const baseHidden = document.getElementById('wifi5gBaseHtmode');
      const htEl = document.getElementById('wifi5gHtmode');
      const curCC = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
      const curCh = document.getElementById('wifi5gChannel')?.value || 'auto';

      if (window._he160ModalBusy) return;
      window._he160PendingChannelPrompt = null;

      if (!checked) {
        if (enHidden) enHidden.value = '0';
        const baseHt = baseHidden?.value || 'HE80';
        if (htEl) {
          ensureSelectHasOption(htEl, baseHt, baseHt);
          htEl.value = baseHt;
        }
        updateWifiDisplayLabels();
        await saveWifiSettings();
        return;
      }

      window._he160ModalBusy = true;
      try {
        const confirmed = await customConfirm(
          '160 MHz uses a wider frequency range and may require DFS radar detection.',
          'Warning: 160 MHz Channel Bandwidth',
          'Enable HE160',
          false,
          {
            tone: 'warning',
            cancelText: 'Cancel',
            paragraphs: [
              '160 MHz uses a wider frequency range and may require DFS radar detection. Availability depends on your country, regulatory domain, channel and hardware capabilities. Some devices may experience channel changes or temporary disconnections during DFS channel availability checks.',
              'MAXNET will enforce the active regulatory rules. Unsupported configurations will not be applied.'
            ]
          }
        );

        if (!confirmed) {
          if (tgl) tgl.checked = false;
          if (enHidden) enHidden.value = '0';
          updateWifiDisplayLabels();
          return;
        }

        const pCaps = await preview5gCaps(curCC, curCh);
        if (pCaps) window._wifi5Capabilities = pCaps;
        const eff = getEffective5gCaps(curCC, pCaps || window._wifi5Capabilities);

        if (!eff.supports160) {
          const accepted = await confirmRegulatoryOverride('160 MHz (HE160)', curCC);
          if (!accepted) {
            if (tgl) tgl.checked = false;
            if (enHidden) enHidden.value = '0';
            updateWifiDisplayLabels();
            return;
          }
        } else if (curCh !== 'auto' && !eff.channel160Ok) {
          // Strict fixed-channel rule: preserve manual fixed channel at safe BW and show explicit quick-switch actions
          if (tgl) tgl.checked = false;
          if (enHidden) enHidden.value = '0';
          window._he160PendingChannelPrompt = {
            channel: curCh,
            recommended: eff.recommended160Channel || eff.channels160[0] || '36'
          };
          showToast(`Channel ${curCh} does not support 160 MHz under ${curCC}. Switch to a compatible channel below or Auto to enable HE160.`, 'info');
          updateWifiDisplayLabels();
          return;
        }

        if (enHidden) enHidden.value = '1';
        if (confHidden) confHidden.value = '1';
        const baseHt = baseHidden?.value || 'HE80';
        const mode160 = baseHt.startsWith('VHT') ? 'VHT160' : 'HE160';
        if (htEl) {
          ensureSelectHasOption(htEl, mode160, mode160);
          htEl.value = mode160;
        }
        updateWifiDisplayLabels();
        await saveWifiSettings({ allowChannelSwitch: false, regOverrideAck: !eff.supports160 ? 1 : undefined });
      } finally {
        window._he160ModalBusy = false;
      }
    }

export async function switchChannelAndEnableHe160(targetChannel) {
      const chEl = document.getElementById('wifi5gChannel');
      const enHidden = document.getElementById('wifi5gHe160Enabled');
      const confHidden = document.getElementById('wifi5gHe160Confirmed');
      const baseHidden = document.getElementById('wifi5gBaseHtmode');
      const htEl = document.getElementById('wifi5gHtmode');
      const tgl = document.getElementById('wifi5gHe160Toggle');
      const target = String(targetChannel || 'auto');

      window._he160PendingChannelPrompt = null;
      if (chEl) {
        ensureSelectHasOption(chEl, target, target === 'auto' ? 'Auto Select' : `Channel ${target}`);
        chEl.value = target;
      }
      if (enHidden) enHidden.value = '1';
      if (confHidden) confHidden.value = '1';
      if (tgl) tgl.checked = true;
      const baseHt = baseHidden?.value || 'HE80';
      const mode160 = baseHt.startsWith('VHT') ? 'VHT160' : 'HE160';
      if (htEl) {
        ensureSelectHasOption(htEl, mode160, mode160);
        htEl.value = mode160;
      }
      updateWifiDisplayLabels();
      const ackEl = document.getElementById('wifi5gRegOverrideAck');
      const curCC = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
      const eff = getEffective5gCaps(curCC, window._wifi5Capabilities);
      await saveWifiSettings({ allowChannelSwitch: true, regOverrideAck: (!eff.supports160 || ackEl?.value === '1') ? 1 : undefined });
    }

export function updateWifiDisplayLabels() {
      const encNames = {
        'sae-mixed': 'WPA2/WPA3 Mixed',
        'sae': 'WPA3-SAE Only',
        'psk2': 'WPA2-PSK (AES)',
        'none': 'Open (No Security)'
      };
      const ht2Names = {
        'HE20': 'HE20 (20 MHz)',
        'HE40': 'HE40 (40 MHz)',
        'HT20': 'HT20 (20 MHz Legacy)',
        'HT40': 'HT40 (40 MHz Legacy)'
      };
      const ht5Names = {
        'HE160': 'HE160 (160 MHz)',
        'VHT160': 'VHT160 (160 MHz)',
        'HE80': 'HE80 (80 MHz)',
        'VHT80': 'VHT80 (80 MHz)',
        'HE40': 'HE40 (40 MHz)',
        'VHT40': 'VHT40 (40 MHz)',
        'HT40': 'HT40 (40 MHz)',
        'HE20': 'HE20 (20 MHz)',
        'VHT20': 'VHT20 (20 MHz)',
        'HT20': 'HT20 (20 MHz)'
      };

      // 2.4 GHz
      const s2 = (document.getElementById('wifi2gSsid')?.value || 'MAXNET');
      const e2 = (document.getElementById('wifi2gEnc')?.value || 'sae-mixed');
      const k2 = (document.getElementById('wifi2gKey')?.value || '');
      const c2 = (document.getElementById('wifi2gChannel')?.value || 'auto');
      const h2 = (document.getElementById('wifi2gHtmode')?.value || 'HE20');

      const d2Ssid = document.getElementById('disp_wifi24_ssid');
      const d2Enc = document.getElementById('disp_wifi24_enc');
      const d2Key = document.getElementById('disp_wifi24_key');
      const d2Ch = document.getElementById('disp_wifi24_channel');
      const d2Bw = document.getElementById('disp_wifi24_bandwidth');

      if (d2Ssid) d2Ssid.textContent = s2;
      if (d2Enc) d2Enc.textContent = encNames[e2] || e2;
      if (d2Key) d2Key.textContent = (e2 === 'none' || !k2) ? 'None (Open Network)' : '••••••••';
      if (d2Ch) d2Ch.textContent = c2 === 'auto' ? 'Auto Select' : `Channel ${c2}`;
      if (d2Bw) d2Bw.textContent = ht2Names[h2] || h2;

      // 5 GHz
      const cc = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
      const s5 = (document.getElementById('wifi5gSsid')?.value || 'MAXNET-5G');
      const e5 = (document.getElementById('wifi5gEnc')?.value || 'sae-mixed');
      const k5 = (document.getElementById('wifi5gKey')?.value || '');
      const c5 = (document.getElementById('wifi5gChannel')?.value || 'auto');
      const h5 = (document.getElementById('wifi5gHtmode')?.value || 'HE80');
      const base5 = (document.getElementById('wifi5gBaseHtmode')?.value || 'HE80');
      const he160On = document.getElementById('wifi5gHe160Enabled')?.value === '1';

      const dCc = document.getElementById('disp_wifi_country');
      const d5Ssid = document.getElementById('disp_wifi5_ssid');
      const d5Enc = document.getElementById('disp_wifi5_enc');
      const d5Key = document.getElementById('disp_wifi5_key');
      const d5Ch = document.getElementById('disp_wifi5_channel');
      const d5Bw = document.getElementById('disp_wifi5_bandwidth');

      if (dCc) dCc.textContent = formatCountryLabel(cc);
      if (d5Ssid) d5Ssid.textContent = s5;
      if (d5Enc) d5Enc.textContent = encNames[e5] || e5;
      if (d5Key) d5Key.textContent = (e5 === 'none' || !k5) ? 'None (Open Network)' : '••••••••';
      if (d5Ch) d5Ch.textContent = c5 === 'auto' ? 'Auto Select' : `Channel ${c5}`;
      if (d5Bw) {
        const cfgLabel = ht5Names[he160On ? (base5.startsWith('VHT') ? 'VHT160' : 'HE160') : h5] || h5;
        const diag = window._wifi5Diagnostics;
        const aw = Number(diag?.actual_width_mhz || 0);
        const actLabel = diag?.dfs_cac_active
          ? `CAC Wait (${diag.dfs_cac_left || 0}s)`
          : (aw > 0 ? `${diag.actual_htmode || ('HE' + aw)} (${aw} MHz)` : '--');
        d5Bw.textContent = `Configured: ${cfgLabel} • Actual: ${actLabel}`;
      }
      updateWifi5DiagnosticsUI(window._wifi5Diagnostics, window._wifi5Capabilities);
    }

export function systemEpochToDate(epoch) {
      const value = Number(epoch);
      if (!Number.isFinite(value) || value <= 0) return null;
      const millis = value < 100000000000 ? value * 1000 : value;
      const date = new Date(millis);
      return Number.isNaN(date.getTime()) ? null : date;
    }

export function dateTimePartsInZone(date, timezone) {
      if (timezone) {
        try {
          const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
          return Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
        } catch (e) {}
      }
      return { year: String(date.getFullYear()), month: String(date.getMonth() + 1).padStart(2, '0'), day: String(date.getDate()).padStart(2, '0'), hour: String(date.getHours()).padStart(2, '0'), minute: String(date.getMinutes()).padStart(2, '0') };
    }

export function formatDateTimeInput(date) {
      const parts = dateTimePartsInZone(date, S.systemSettingsState.zonename);
      return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
    }

export function parseRouterDateTimeEpoch(value, timezone) {
      const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || '');
      if (!match) return NaN;
      const values = match.slice(1).map(Number);
      const targetUtc = Date.UTC(values[0], values[1] - 1, values[2], values[3], values[4]);
      if (!timezone) return new Date(value).getTime();
      let guess = targetUtc;
      try {
        const formatter = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
        for (let attempt = 0; attempt < 3; attempt++) {
          const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
          const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
          guess += targetUtc - represented;
        }
        return guess;
      } catch (e) {
        return new Date(value).getTime();
      }
    }

export function formatAutoRebootTimeDisplay(hhmm) {
      const m = String(hhmm || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
      if (!m) return '04:00 · 4:00 AM';
      const h24 = parseInt(m[1], 10);
      const min = m[2];
      const ampm = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 === 0 ? 12 : (h24 % 12);
      return `${m[1]}:${min} · ${h12}:${min} ${ampm}`;
    }

export function updateSystemSettingsDisplay() {
      const dateEl = document.getElementById('systemDateTimeDisplay');
      const timezoneEl = document.getElementById('systemTimezoneDisplay');
      const date = systemEpochToDate(S.systemSettingsState.epoch);
      let dateLabel = '';
      if (date) {
        try {
          dateLabel = date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', ...(S.systemSettingsState.zonename ? { timeZone: S.systemSettingsState.zonename } : {}) });
        } catch (e) { dateLabel = date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); }
      }
      if (dateEl) dateEl.textContent = date ? dateLabel : 'Router time unavailable';
      if (timezoneEl) timezoneEl.textContent = S.systemSettingsState.zonename || 'Timezone not configured';
      const dateInput = document.getElementById('systemDateTimeInput');
      const timezoneInput = document.getElementById('systemTimezoneInput');
      const ntpToggle = document.getElementById('systemNtpEnabled');
      const currentDate = systemEpochToDate(S.systemSettingsState.epoch);
      if (dateInput && currentDate && document.activeElement !== dateInput) dateInput.value = formatDateTimeInput(currentDate);
      if (timezoneInput && document.activeElement !== timezoneInput) timezoneInput.value = S.systemSettingsState.zonename || '';
      if (ntpToggle) ntpToggle.checked = !!S.systemSettingsState.ntp_enabled;
      renderSystemTimezoneOptions('');
      renderSystemNtpServers(S.systemSettingsState.ntp_servers);
      const toggle = document.getElementById('autoRebootToggle');
      const timeInput = document.getElementById('autoRebootTime');
      const timeRow = document.getElementById('autoRebootTimeRow');
      const dispTime = document.getElementById('disp_auto_reboot_time');
      const effTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(S.systemSettingsState.auto_reboot_time || '') ? S.systemSettingsState.auto_reboot_time : '04:00';
      if (toggle) toggle.checked = !!S.systemSettingsState.auto_reboot_enabled;
      if (timeInput) timeInput.value = effTime;
      if (dispTime) dispTime.textContent = formatAutoRebootTimeDisplay(effTime);
      if (timeRow) timeRow.style.display = S.systemSettingsState.auto_reboot_enabled ? 'flex' : 'none';
    }

export async function loadSystemSettings() {
      try {
        const res = await apiFetch('/cgi-bin/system_settings?action=get');
        const data = await res.json();
        if (!res.ok || data.status !== 'ok') throw new Error(data.message || 'Unable to load router settings');
        S.systemSettingsState = {
          ...S.systemSettingsState,
          epoch: data.epoch,
          timezone: data.timezone || '',
          zonename: data.zonename || '',
          ntp_enabled: data.ntp_enabled === true || data.ntp_enabled === 1 || data.ntp_enabled === '1',
          ntp_servers: Array.isArray(data.ntp_servers) ? data.ntp_servers : [],
          auto_reboot_enabled: data.auto_reboot_enabled === true || data.auto_reboot_enabled === 1 || data.auto_reboot_enabled === '1',
          auto_reboot_time: String(data.auto_reboot_time || '').slice(0, 5)
        };
        updateSystemSettingsDisplay();
      } catch (error) {
        const dateEl = document.getElementById('systemDateTimeDisplay');
        if (dateEl && dateEl.textContent === 'Loading router time...') dateEl.textContent = 'Unable to fetch router time';
        console.warn('loadSystemSettings error:', error);
      }
    }

export function buildTopologyParentPortOptions() {
      const tree = window._topoTree;
      if (!tree) return '<option value="">Topology is still loading</option>';
      const choices = flattenTopologyNodes(tree).flatMap(({ node, depth }) => {
        if (!node || node.type === 'device') return [];
        return (node.ports || []).filter(port => port.role === 'empty' && !port.child).map(port => ({
          id: port.id,
          label: `${node.name || (node.id === 'root' ? 'Main router' : 'Network device')} · ${port.label || 'LAN port'} · layer ${depth}`
        }));
      });
      if (!choices.length) return '<option value="">No free LAN ports available</option>';
      return choices.map(choice => `<option value="${escapeHtml(choice.id)}">${escapeHtml(choice.label)}</option>`).join('');
    }

export function renderSystemTimezoneOptions(query = '') {
      const container = document.getElementById('systemTimezoneOptions');
      if (!container) return;
      const normalized = String(query || '').trim().toLowerCase();
      const supportedZones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
      const zones = Array.from(new Set([...S.SYSTEM_TIMEZONE_OPTIONS.map(([zone]) => zone), ...supportedZones]));
      const options = zones.filter(zone => !normalized || zone.toLowerCase().includes(normalized));
      container.replaceChildren();
      options.forEach(zone => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'system-timezone-option';
        button.textContent = zone;
        button.addEventListener('click', () => selectSystemTimezone(zone));
        container.appendChild(button);
      });
      if (!options.length) {
        const empty = document.createElement('div');
        empty.className = 'system-timezone-empty';
        empty.textContent = 'No matching common timezones';
        container.appendChild(empty);
      }
    }

export function openSystemDateTimeEditor() {
      if (document.getElementById('systemNtpEnabled')?.checked) {
        if (typeof showToast === 'function') showToast('Automatic time sync is enabled. Turn it off to set the date and time manually.', 'info');
        return;
      }
      openSettingModal('system_date');
    }

export function openSystemTimezoneEditor() {
      openSettingModal('system_timezone');
    }

export function toggleSystemTimezoneMenu(forceOpen) {
      const overlay = document.getElementById('settingEditModalOverlay');
      if (forceOpen !== false) openSystemTimezoneEditor();
      else if (overlay?.style.display === 'flex' && S.currentModalKey === 'system_timezone') closeSettingModal();
    }

export function filterSystemTimezoneOptions(query) {
      renderSystemTimezoneOptions(query);
    }

export function selectSystemTimezone(zone) {
      const input = document.getElementById('systemTimezoneInput');
      const dateInput = document.getElementById('systemDateTimeInput');
      const timezoneDisplay = document.getElementById('systemTimezoneDisplay');
      if (input) input.value = zone;
      if (timezoneDisplay) timezoneDisplay.textContent = zone;
      const currentDate = systemEpochToDate(S.systemSettingsState.epoch);
      if (dateInput && currentDate) {
        const parts = dateTimePartsInZone(currentDate, zone);
        dateInput.value = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
      }
    }

export function applyCustomSystemTimezone() {
      openSystemTimezoneEditor();
    }

export function renderSystemNtpServers(servers) {
      const list = document.getElementById('systemNtpServersList');
      if (!list) return;
      list.replaceChildren();
      (Array.isArray(servers) ? servers : []).slice(0, 8).forEach(server => addSystemNtpServer(server, false));
    }

export async function resetSystemNtpServers() {
      const previousServers = Array.from(document.querySelectorAll('#systemNtpServersList .system-ntp-value'))
        .map(server => server.textContent.trim()).filter(Boolean);
      renderSystemNtpServers(S.DEFAULT_SYSTEM_NTP_SERVERS);
      if (!(await saveSystemSettingsPage())) {
        renderSystemNtpServers(previousServers);
        return;
      }
      if (typeof showToast === 'function') showToast('Default NTP servers restored', 'success');
    }

export function addSystemNtpServer(value = '', announceLimit = true) {
      const list = document.getElementById('systemNtpServersList');
      if (!list) return;
      if (list.children.length >= 8) {
        if (announceLimit && typeof showToast === 'function') showToast('You can add up to 8 NTP servers', 'info');
        return;
      }
      const row = document.createElement('div');
      row.className = 'system-ntp-row';
      const serverLabel = document.createElement('span');
      serverLabel.className = 'system-ntp-value';
      serverLabel.textContent = String(value || '');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'round-action-btn system-ntp-remove';
      remove.title = 'Remove NTP server';
      remove.setAttribute('aria-label', 'Remove NTP server');
      remove.innerHTML = '<svg viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/></svg>';
      remove.addEventListener('click', async () => {
        row.remove();
        if (!(await saveSystemSettingsPage())) list.appendChild(row);
      });
      row.append(serverLabel, remove);
      list.appendChild(row);
    }

export async function saveSystemSettingsPage() {
      const ntpEnabled = !!document.getElementById('systemNtpEnabled')?.checked;
      const ntpServers = Array.from(document.querySelectorAll('#systemNtpServersList .system-ntp-value'))
        .map(server => server.textContent.trim()).filter(Boolean);
      const zonename = (document.getElementById('systemTimezoneInput')?.value || '').trim();
      const timezoneOption = S.SYSTEM_TIMEZONE_OPTIONS.find(([zone]) => zone === zonename);
      const timezone = timezoneOption ? timezoneOption[1] : `:${zonename}`;
      const dateValue = document.getElementById('systemDateTimeInput')?.value || '';
      const parsed = parseRouterDateTimeEpoch(dateValue, zonename);
      if (!Number.isFinite(parsed)) {
        if (typeof showToast === 'function') showToast('Enter a valid router date and time', 'error');
        return false;
      }
      if (!zonename) {
        if (typeof showToast === 'function') showToast('Enter or select an installed timezone name', 'error');
        return false;
      }
      const epoch = Math.floor(parsed / 1000);
      try {
        const res = await apiFetch('/cgi-bin/system_settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_time', epoch, timezone, zonename, ntp_enabled: ntpEnabled, ntp_servers: ntpServers })
        });
        const data = await res.json();
        if (!res.ok || (data.status && data.status !== 'ok')) throw new Error(data.message || 'Unable to update router date/time');
        if (typeof showToast === 'function') showToast('Router date/time settings saved', 'success');
        await loadSystemSettings();
        return true;
      } catch (error) {
        if (typeof showToast === 'function') showToast(error.message || 'Unable to update router date/time', 'error');
        return false;
      }
    }

export async function saveScheduledAutoReboot(enabled, time) {
      try {
        const res = await apiFetch('/cgi-bin/system_settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_auto_reboot', enabled: !!enabled, time: time || '' })
        });
        const data = await res.json();
        if (!res.ok || (data.status && data.status !== 'ok')) throw new Error(data.message || 'Unable to save auto reboot setting');
        S.systemSettingsState.auto_reboot_enabled = !!enabled;
        S.systemSettingsState.auto_reboot_time = time || '';
        updateSystemSettingsDisplay();
        if (typeof showToast === 'function') showToast(enabled ? `Scheduled reboot set for ${time}` : 'Scheduled auto reboot disabled', 'success');
      } catch (error) {
        updateSystemSettingsDisplay();
        if (typeof showToast === 'function') showToast(error.message || 'Unable to save auto reboot setting', 'error');
      }
    }

export function toggleScheduledAutoReboot(enabled) {
      const timeRow = document.getElementById('autoRebootTimeRow');
      const timeInput = document.getElementById('autoRebootTime');
      const dispTime = document.getElementById('disp_auto_reboot_time');
      if (timeRow) timeRow.style.display = enabled ? 'flex' : 'none';
      const curTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(timeInput?.value || '')
        ? timeInput.value
        : (/^([01]\d|2[0-3]):[0-5]\d$/.test(S.systemSettingsState.auto_reboot_time || '') ? S.systemSettingsState.auto_reboot_time : '04:00');
      if (timeInput) timeInput.value = curTime;
      if (dispTime) dispTime.textContent = formatAutoRebootTimeDisplay(curTime);
      saveScheduledAutoReboot(enabled, enabled ? curTime : S.systemSettingsState.auto_reboot_time);
    }

export function saveScheduledAutoRebootTime(time) {
      if (!document.getElementById('autoRebootToggle')?.checked) return;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) {
        if (typeof showToast === 'function') showToast('Choose a valid reboot time', 'error');
        return;
      }
      saveScheduledAutoReboot(true, time);
    }

export async function fetchWifiConfig() {
      try {
        const res = await apiFetch('/cgi-bin/wifi?action=get');
        const data = await res.json();
        if (!data || data.status !== 'ok') return;

        const mToggle = document.getElementById('wifiMasterToggle');
        if (mToggle) mToggle.checked = data.master_enabled === 1;

        if (data.hardware) {
          const hw2Desc = document.getElementById('wifi2gHardwareDesc');
          const hw5Desc = document.getElementById('wifi5gHardwareDesc');
          if (hw2Desc && data.hardware.soc_wcss) {
            hw2Desc.textContent = `${data.hardware.soc_wcss} integrated wireless radio`;
          }
          if (hw5Desc && data.hardware.pcie_pine) {
            window._wifi5HardwareLabel = data.hardware.pcie_pine;
            hw5Desc.textContent = `${data.hardware.pcie_pine} 4x4 high-performance radio`;
          }
        }

        // 2.4 GHz
        const r2gEn = document.getElementById('wifi2gEnable');
        const r2gSsid = document.getElementById('wifi2gSsid');
        const r2gEnc = document.getElementById('wifi2gEnc');
        const r2gKey = document.getElementById('wifi2gKey');
        const r2gCh = document.getElementById('wifi2gChannel');
        const r2gHt = document.getElementById('wifi2gHtmode');
        const r2gHid = document.getElementById('wifi2gHidden');

        if (r2gEn && data.radio_2g) r2gEn.checked = data.radio_2g.enabled === 1;
        if (r2gSsid && data.radio_2g) r2gSsid.value = data.radio_2g.ssid || 'MAXNET';
        if (r2gEnc && data.radio_2g) r2gEnc.value = data.radio_2g.encryption || r2gEnc.value || 'sae-mixed';
        if (r2gKey && data.radio_2g) r2gKey.value = data.radio_2g.key || '';
        if (r2gCh && data.radio_2g) {
          const ch2 = data.radio_2g.channel || 'auto';
          ensureSelectHasOption(r2gCh, ch2, ch2 === 'auto' ? 'Auto Select' : `Channel ${ch2}`);
          r2gCh.value = ch2;
        }
        if (r2gHt && data.radio_2g) {
          const ht2 = data.radio_2g.htmode || 'HE20';
          ensureSelectHasOption(r2gHt, ht2, ht2);
          r2gHt.value = ht2;
        }
        if (r2gHid && data.radio_2g) r2gHid.checked = data.radio_2g.hidden === 1;

        // 5 GHz + Regulatory Capabilities & Diagnostics
        window._wifiCountries = Array.isArray(data.countries) ? data.countries : [];
        window._wifi5Capabilities = data.radio_5g?.capabilities || null;
        window._wifi5Diagnostics = data.radio_5g?.diagnostics || null;
        const ccEl = document.getElementById('wifiCountry');
        const resolvedCC = String(data.radio_5g?.country || data.country || 'IN').toUpperCase();
        window._cachedMainCountry = resolvedCC;
        if (ccEl) ccEl.value = resolvedCC;

        const r5gEn = document.getElementById('wifi5gEnable');
        const r5gSsid = document.getElementById('wifi5gSsid');
        const r5gEnc = document.getElementById('wifi5gEnc');
        const r5gKey = document.getElementById('wifi5gKey');
        const r5gCh = document.getElementById('wifi5gChannel');
        const r5gHt = document.getElementById('wifi5gHtmode');
        const r5gBaseHt = document.getElementById('wifi5gBaseHtmode');
        const r5gHeEn = document.getElementById('wifi5gHe160Enabled');
        const r5gHeConf = document.getElementById('wifi5gHe160Confirmed');
        const r5gHeTgl = document.getElementById('wifi5gHe160Toggle');
        const r5gHid = document.getElementById('wifi5gHidden');

        if (r5gEn && data.radio_5g) r5gEn.checked = data.radio_5g.enabled === 1;
        if (r5gSsid && data.radio_5g) r5gSsid.value = data.radio_5g.ssid || 'MAXNET-5G';
        if (r5gEnc && data.radio_5g) r5gEnc.value = data.radio_5g.encryption || r5gEnc.value || 'sae-mixed';
        if (r5gKey && data.radio_5g) r5gKey.value = data.radio_5g.key || '';
        if (r5gCh && data.radio_5g) {
          const ch5 = data.radio_5g.channel || 'auto';
          ensureSelectHasOption(r5gCh, ch5, ch5 === 'auto' ? 'Auto Select' : `Channel ${ch5}`);
          r5gCh.value = ch5;
        }
        if (r5gHt && data.radio_5g) {
          const ht5 = data.radio_5g.htmode || 'HE80';
          const base5 = data.radio_5g.base_htmode || (ht5.includes('160') ? (ht5.startsWith('VHT') ? 'VHT80' : 'HE80') : ht5);
          if (r5gBaseHt) r5gBaseHt.value = base5;
          ensureSelectHasOption(r5gHt, ht5, ht5);
          r5gHt.value = ht5;
        }
        if (r5gHeEn && data.radio_5g) {
          const is160On = !!data.radio_5g.he160_enabled;
          r5gHeEn.value = is160On ? '1' : '0';
          if (r5gHeConf) r5gHeConf.value = data.radio_5g.he160_confirmed ? '1' : '0';
          const r5gAck = document.getElementById('wifi5gRegOverrideAck');
          if (r5gAck) r5gAck.value = data.radio_5g.reg_override_ack ? '1' : '0';
          window._wifi5RegOverrideAck = !!data.radio_5g.reg_override_ack;
          if (r5gHeTgl && !window._he160ModalBusy) r5gHeTgl.checked = is160On;
        }
        if (r5gHid && data.radio_5g) r5gHid.checked = data.radio_5g.hidden === 1;
        window._wifiDefaultSsid2g = data.default_ssid_2g || 'MAXNET';
        window._wifiDefaultSsid5g = data.default_ssid_5g || 'MAXNET-5G';

        // Hydrate hardware-gated 5 GHz DFS & radio feature toggles
        const hwF = data.radio_5g?.capabilities?.hw_features || {};
        const bgSupp = hwF.bg_radar === true || data.radio_5g?.capabilities?.bg_radar_supported === true;
        const setToggle = (id, val) => { const el = document.getElementById(id); if (el) el.checked = !!val; };
        const setRowVis = (id, show) => { const el = document.getElementById(id); if (el) el.style.display = show ? '' : 'none'; };
        if (data.radio_5g) {
          setToggle('wifi5gAcsExcludeDfs', data.radio_5g.acs_exclude_dfs !== 0);
          setToggle('wifi5gBgRadar', data.radio_5g.background_radar === 1);
          setToggle('wifi5gSuBf', data.radio_5g.he_su_beamformer !== 0);
          setToggle('wifi5gMuBf', data.radio_5g.he_mu_beamformer !== 0);
          setToggle('wifi5gTwt', data.radio_5g.he_twt_responder !== 0);
          setToggle('wifi5gBssColor', data.radio_5g.he_bss_color_enabled !== 0);
          setToggle('wifi5gRoamingK', data.radio_5g.ieee80211k !== 0);
          setToggle('wifi5gRoamingR', data.radio_5g.ieee80211r === 1);
          setToggle('wifi5gUapsd', data.radio_5g.uapsd !== 0);
          setToggle('wifi5gDisassocLowAck', data.radio_5g.disassoc_low_ack === 1);
          setToggle('wifi5gIsolate', data.radio_5g.isolate === 1);
        }
        setRowVis('wifi5gBgRadarRow', bgSupp);
        setRowVis('wifi5gSuBfRow', hwF.su_beamformer !== false);
        setRowVis('wifi5gMuBfRow', hwF.mu_beamformer !== false);
        setRowVis('wifi5gTwtRow', hwF.twt_responder !== false);
        setRowVis('wifi5gBssColorRow', hwF.bss_color !== false);
        setRowVis('wifi5gRoamingKRow', hwF.rrm_k !== false);

        // Ensure change listeners are bound to checkboxes
        ['wifi2gEnable', 'wifi2gHidden', 'wifi5gEnable', 'wifi5gHidden'].forEach(id => {
          const el = document.getElementById(id);
          if (el && !el._hasWifiChangeListener) {
            el._hasWifiChangeListener = true;
            el.addEventListener('change', () => {
              updateWifiDisplayLabels();
              stageSettingChange('wifi');
            });
          }
        });

        // Update subtitle labels and runtime diagnostics
        updateWifiDisplayLabels();
        if (data.repeater_lock && data.repeater_lock.active) {
          const lockBand = String(data.repeater_lock.band || '').toLowerCase();
          const lockDev = data.repeater_lock.device;
          const is5gLock = lockBand ? (lockBand === '5g' || lockBand.includes('5')) : (lockDev === 'radio1');
          const lockEl = is5gLock
            ? document.getElementById('disp_wifi5_channel')
            : document.getElementById('disp_wifi24_channel');
          if (lockEl) lockEl.textContent += ` (Synced to Repeater: ${data.repeater_lock.ssid || 'Uplink'})`;
        }
        if (window._wifi5Diagnostics?.dfs_cac_active) {
          startWifi5DiagPolling(40);
        }

        // Stations are managed on the dedicated Wi-Fi Clients settings page.
        S._wifiApSources = Array.isArray(data.ap_sources) ? data.ap_sources : [];
        renderWifiClients(getWifiClientList(data));

        // Also check Wi-Fi WAN state
        checkWifiWanStatus();
        applyApModeRestrictions(S._opModeState?.mode || 'router', S._opModeState);
      } catch (err) {
        console.warn('fetchWifiConfig error:', err);
      }
    }

export async function checkWifiWanStatus() {
      try {
        const res = await apiFetch('/cgi-bin/wifi_scan?action=status');
        const data = await res.json();
        if (data && data.client_wan) {
          const isConn = data.client_wan.status === 'connected';
          const badge = document.getElementById('wifiWanStatusBadge');
          const activeInfo = document.getElementById('wifiActiveWanInfo');
          if (badge) {
            badge.textContent = isConn ? 'CONNECTED' : 'OFFLINE';
            badge.className = isConn ? 'setting-pill pill-green' : 'setting-pill pill-cyan';
          }
          if (activeInfo) {
            if (isConn) {
              activeInfo.style.display = 'flex';
              const sElem = document.getElementById('wifiActiveWanSsid');
              const iElem = document.getElementById('wifiActiveWanIp');
              if (sElem) sElem.textContent = data.client_wan.ssid || '--';
              if (iElem) iElem.textContent = data.client_wan.ip || '--';
            } else {
              activeInfo.style.display = 'none';
            }
          }
        }
      } catch (e) {
        // quiet fallback
      }
    }

export async function scanNearbyWifi() {
      if (S.isScanningWifi) return;
      S.isScanningWifi = true;
      const btn = document.getElementById('btnScanWifi');
      const resultsContainer = document.getElementById('wifiScanResults');
      const badge = document.getElementById('wifiWanStatusBadge');
      const activeInfo = document.getElementById('wifiActiveWanInfo');

      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span class="m-spinner" style="width:12px;height:12px;display:inline-block;vertical-align:middle;margin-right:4px;"></span> Scanning...`;
      }
      if (resultsContainer) {
        resultsContainer.style.display = 'flex';
        resultsContainer.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-dim); font-size:11px;">Scanning 2.4 GHz &amp; 5 GHz airwaves for nearby Wi-Fi networks...</div>';
      }

      try {
        const res = await apiFetch('/cgi-bin/wifi_scan?action=scan');
        const data = await res.json();

        if (data.status !== 'ok') throw new Error(data.message || 'Unable to scan for Wi-Fi networks');
        if (data.client_wan) {
          const isConn = data.client_wan.status === 'connected';
          if (badge) {
            badge.textContent = isConn ? 'CONNECTED' : 'OFFLINE';
            badge.className = isConn ? 'setting-pill pill-green' : 'setting-pill pill-cyan';
          }
          if (activeInfo) {
            if (isConn) {
              activeInfo.style.display = 'flex';
              const sElem = document.getElementById('wifiActiveWanSsid');
              const iElem = document.getElementById('wifiActiveWanIp');
              if (sElem) sElem.textContent = data.client_wan.ssid || '--';
              if (iElem) iElem.textContent = data.client_wan.ip || '--';
            } else {
              activeInfo.style.display = 'none';
            }
          }
        }

        const nets = data.networks || [];
        if (!resultsContainer) return;

        if (nets.length === 0) {
          resultsContainer.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-muted); font-size:11.5px;">No wireless networks detected nearby. Try clicking Scan again.</div>';
          return;
        }

        window._wifiScanCache = nets;
        resultsContainer.innerHTML = nets.map((n, nIdx) => {
          const sig = parseInt(n.signal_dbm) || -80;
          let sigColor = '#10b981';
          let sigQuality = 'Strong';
          if (sig < -75) { sigColor = '#ef4444'; sigQuality = 'Weak'; }
          else if (sig < -65) { sigColor = '#f59e0b'; sigQuality = 'Fair'; }

          const encLow = String(n.encryption || '').toLowerCase();
          const isEnc = !!encLow && !encLow.includes('none') && !encLow.includes('open');
          const hasSae = encLow.includes('sae') || encLow.includes('wpa3');
          const hasPsk = encLow.includes('psk') || encLow.includes('wpa2') || encLow.includes('mixed');
          const encBadge = isEnc ? (hasSae ? (hasPsk ? 'WPA2/3' : 'WPA3') : 'WPA2') : 'OPEN';
          const encBadgeCol = isEnc ? '#38bdf8' : '#10b981';
          const safeSsid = escapeHtml(n.ssid || 'Hidden Network');
          const is5gNet = String(n.band || '').toLowerCase().includes('5') || (parseInt(n.freq, 10) || 0) >= 5000;
          const chDisp = n.channel ? `Ch ${escapeHtml(String(n.channel))}` : (is5gNet ? 'Auto' : 'Ch 1');

          return `
            <div style="display:flex; align-items:center; justify-content:space-between; background:rgba(255,255,255,0.025); border:1px solid var(--border-sub, rgba(255,255,255,0.07)); border-radius:8px; padding:10px 14px; gap:10px;">
              <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                <div style="color:${sigColor}; display:flex; align-items:center;">
                  <svg viewBox="0 0 24 24" style="width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
                </div>
                <div style="min-width:0;">
                  <div style="font-family:var(--font-mono); font-size:12px; font-weight:700; color:var(--text-main); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                    ${safeSsid}
                  </div>
                  <div style="font-size:10px; color:var(--text-dim); display:flex; gap:8px; align-items:center;">
                    <span>${chDisp} (${escapeHtml(n.band || (is5gNet ? '5GHz' : '2.4GHz'))}${n.htmode ? ' · ' + escapeHtml(n.htmode) : ''})</span>
                    <span style="color:${sigColor};">${sig} dBm (${sigQuality})</span>
                    <span style="font-size:9px; padding:1px 4px; border-radius:3px; background:rgba(255,255,255,0.05); color:${encBadgeCol}; border:1px solid rgba(255,255,255,0.08);">${encBadge}</span>
                  </div>
                </div>
              </div>
              <div>
                <button type="button" class="mh-btn btn-sm btn-outline" onclick="connectToWifiNetwork(${nIdx})" style="font-size:11px; padding:4px 10px; border-radius:6px;">Connect</button>
              </div>
            </div>
          `;
        }).join('');

      } catch (err) {
        if (resultsContainer) {
          resultsContainer.innerHTML = `<div style="padding:14px; text-align:center; color:#ef4444; font-size:11px;">Wi-Fi Scan failed: ${escapeHtml(err.message)}</div>`;
        }
      } finally {
        S.isScanningWifi = false;
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = `<svg viewBox="0 0 24 24" style="width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:2; margin-right:4px;"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> Scan Wi-Fi`;
        }
      }
    }

export async function connectToWifiNetwork(netOrSsid, encArg) {
      const net = (typeof netOrSsid === 'number' && Array.isArray(window._wifiScanCache))
        ? window._wifiScanCache[netOrSsid]
        : (typeof netOrSsid === 'object' ? netOrSsid : { ssid: netOrSsid, encryption: encArg || 'psk2' });
      const ssid = net?.ssid || '';
      const enc = net?.encryption || 'psk2';
      if (!ssid) return;
      const isOpen = enc.toLowerCase().includes('none') || enc.toLowerCase().includes('open');
      let key = "";
      if (!isOpen) {
        key = await customPrompt(`Enter password for Wi-Fi network "${ssid}":`, '', 'Wi-Fi Password');
        if (key === null) return;
        if (key.length < 8) {
          showToast('Wi-Fi password must be at least 8 characters', 'error');
          return;
        }
      }

      showToast(`Connecting to ${ssid} as Wi-Fi WAN uplink...`, 'info');
      try {
        const res = await apiFetch('/cgi-bin/wifi_connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'connect',
            ssid: ssid,
            key: key,
            encryption: enc,
            device: net.device || 'auto',
            band: net.band || '',
            channel: net.channel || '',
            bssid: net.bssid || '',
            htmode: net.htmode || ''
          })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast(`Connecting to ${ssid}... Network interface initializing.`, 'success');
          setTimeout(scanNearbyWifi, 3500);
        } else {
          showToast(data?.message || 'Failed to connect to Wi-Fi network', 'error');
        }
      } catch (err) {
        showToast('Connection request error: ' + err.message, 'error');
      }
    }

export async function disconnectWifiWan() {
      if (!(await customConfirm('Disconnect from current Wi-Fi WAN uplink?', 'Disconnect Wi-Fi', 'Disconnect', true))) return;
      showToast('Disconnecting Wi-Fi WAN...', 'info');
      try {
        const res = await apiFetch('/cgi-bin/wifi_connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'disconnect' })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('Wi-Fi WAN disconnected', 'success');
          setTimeout(scanNearbyWifi, 1500);
        } else {
          showToast(data?.message || 'Disconnect failed', 'error');
        }
      } catch (err) {
        showToast('Disconnect error: ' + err.message, 'error');
      }
    }

export function setRepeaterScanControls(enabled) {
      S._repeaterEnabled = (enabled !== false);
      const controls = document.getElementById('repeaterScanControls');
      if (controls && !S._repeaterEnabled) controls.style.display = 'none';
    }

export function formatUplinkBitrate(rawBitrate, txMbps) {
      if (txMbps !== undefined && txMbps !== null && !isNaN(Number(txMbps)) && Number(txMbps) > 0) {
        return `${Math.round(Number(txMbps))} Mbps`;
      }
      if (!rawBitrate) return null;
      const m = String(rawBitrate).match(/([\d.]+)/);
      if (m) return `${Math.round(parseFloat(m[1]))} Mbps`;
      return String(rawBitrate);
    }

export function getSignalQualityMeta(rssi) {
      const n = parseInt(rssi, 10);
      if (isNaN(n)) return null;
      if (n >= -60) return { label: 'Strong', cls: 'mn-pill-good', dbm: n };
      if (n >= -72) return { label: 'Fair', cls: 'mn-pill-fair', dbm: n };
      return { label: 'Weak', cls: 'mn-pill-poor', dbm: n };
    }

export function stopRepeaterStatusPolling() {
      if (S._repeaterPollTimer) {
        clearInterval(S._repeaterPollTimer);
        S._repeaterPollTimer = null;
      }
    }

export function mapWpaStageProgress(wpaState, tries) {
      const s = String(wpaState || '').toUpperCase();
      if (s === 'COMPLETED') return { text: 'Authenticated • Acquiring IP from upstream router...', pct: 85 };
      if (s === '4WAY_HANDSHAKE' || s === 'GROUP_HANDSHAKE') return { text: 'Verifying Wi-Fi passphrase...', pct: 62 };
      if (s === 'ASSOCIATED' || s === 'ASSOCIATING' || s === 'AUTHENTICATING') return { text: 'Associating with upstream access point...', pct: 44 };
      if (s === 'SCANNING') return { text: tries > 10 ? 'Waiting for upstream AP (DFS check / channel beacon)...' : 'Locating upstream Wi-Fi channel...', pct: Math.min(40, 25 + Math.floor(tries / 2)) };
      return { text: tries > 2 ? 'Negotiating uplink link & DHCP lease...' : 'Applying wireless radio configuration...', pct: Math.min(78, 18 + tries * 4) };
    }

export function retryLastRepeaterConnect() {
      if (S._lastRepeaterNet) openRepeaterConnectModal(S._lastRepeaterNet);
      else focusOpModeWifiUplink(true);
    }

export function openRepeaterConnectPopup(ssid, targetMode = 'repeater', hostname = '') {
      S._repConnectTargetMode = targetMode === 'wisp' ? 'wisp' : 'repeater';
      S._repConnectTargetSsid = ssid || 'Wi-Fi';
      S._repConnectTargetHost = hostname || '';
      const modeLabel = S._repConnectTargetMode === 'wisp' ? 'WISP Router' : 'Wi-Fi Repeater';
      const hostHint = hostname ? ` · ${hostname}` : '';
      showRouterTransitionModal({
        mode: 'repeater',
        title: `Connecting to "${S._repConnectTargetSsid}"`,
        desc: `${modeLabel}${hostHint} · Preparing wireless uplink and acquiring DHCP address.`,
        initialStage: 'Checking signal & starting wireless link…',
        pct: 14,
        estimatedSeconds: 30,
        dismissible: true,
        cancelText: 'Hide'
      });
    }

export function updateRepeaterConnectPopup(opts = {}) {
      const patch = {};
      if (opts.title !== undefined) patch.title = opts.title;
      if (opts.stage !== undefined) {
        patch.stage = opts.ipText ? `${opts.stage} (${opts.ipText})` : opts.stage;
      } else if (opts.ipText !== undefined) {
        patch.stage = opts.ipText;
      }
      if (opts.hostname) patch.statusBadge = opts.hostname;
      if (typeof opts.pct === 'number') patch.pct = Math.max(5, Math.min(100, Math.round(opts.pct)));
      if (opts.barColor) patch.barColor = opts.barColor;
      if (opts.error) {
        patch.error = opts.error;
        patch.dismissible = true;
        patch.closeLabel = 'Close';
        if (opts.allowRetry) {
          patch.showRetry = true;
          patch.onRetry = () => { closeRepeaterConnectPopup(); retryLastRepeaterConnect(); };
        }
      }
      if (opts.openUrl) {
        patch.openUrl = opts.openUrl;
        patch.openLabel = opts.openLabel || `Open ${opts.openUrl}`;
      }
      if (opts.done) {
        patch.done = true;
        patch.closeLabel = 'Done';
      }
      updateRouterTransitionModal(patch);
    }

export function closeRepeaterConnectPopup() {
      closeRouterTransitionModal();
    }

export function startRepeaterStatusPolling(targetSsid, targetMode = '') {
      stopRepeaterStatusPolling();
      const effMode = targetMode || S._repConnectTargetMode || (S._opModeState?.mode === 'wisp' ? 'wisp' : 'repeater');
      let tries = 0;
      let inFlight = false;
      let consecutiveFails = 0;
      S._repeaterPollTimer = setInterval(async () => {
        if (inFlight) return;
        inFlight = true;
        tries++;
        let st = null;
        try {
          st = await fetchRepeaterStatus(tries);
        } finally {
          inFlight = false;
        }
        if (!st) {
          consecutiveFails++;
          const fakePct = Math.min(82, 20 + tries * 4);
          updateRepeaterConnectPopup({
            pct: fakePct,
            stage: 'Router applying network changes & renewing DHCP IP…'
          });
          if (consecutiveFails >= 2) {
            stopRepeaterStatusPolling();
            waitForRouterAndRedirect({
              candidates: [S._lastRepeaterRedirectIp, window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'].filter(Boolean),
              hashPath: '#setting=acc-operation-mode',
              minWaitMs: 1500,
              timeoutMs: 90000,
              pollIntervalMs: 2000,
              onRecovered: () => {
                fetchRepeaterStatus();
                if (typeof loadOperationModePage === 'function') loadOperationModePage();
              }
            });
          }
          return;
        }
        consecutiveFails = 0;
        const cw = st.client_wan || {};
        const dhcpIp = cw.ip || '';
        const redirectIp = st.redirect_ip || (st.subnet_shifted ? st.new_lan_ip : '') || ((effMode === 'repeater' && cw.status === 'connected' && dhcpIp) ? dhcpIp : '');
        if (redirectIp) S._lastRepeaterRedirectIp = redirectIp;
        const hostName = cw.hostname || S._repConnectTargetHost || '';

        if (cw.status === 'connecting') {
          const stg = mapWpaStageProgress(cw.wpa_state, tries);
          updateRepeaterConnectPopup({
            pct: Math.max(20, stg.pct),
            stage: stg.text,
            hostname: hostName,
            ipText: dhcpIp ? `DHCP IP: ${dhcpIp}` : 'Waiting for DHCP IP…'
          });
        }

        if (redirectIp && redirectIp !== window.location.hostname) {
          stopRepeaterStatusPolling();
          const targetUrl = `${window.location.protocol}//${redirectIp}/#setting=acc-operation-mode`;
          updateRepeaterConnectPopup({
            title: `Connected to "${targetSsid || cw.ssid || 'uplink'}"`,
            stage: `Got new DHCP IP ${redirectIp}. Verifying reachability…`,
            pct: 90,
            hostname: hostName,
            ipText: `Target → ${redirectIp}`,
            openUrl: targetUrl,
            openLabel: `Open ${redirectIp}`
          });
          waitForRouterAndRedirect({
            candidates: [redirectIp, window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
            hashPath: '#setting=acc-operation-mode',
            minWaitMs: 1500,
            timeoutMs: 90000,
            pollIntervalMs: 2000
          });
          return;
        }
        if (cw.status === 'auth_error') {
          stopRepeaterStatusPolling();
          const errMsg = cw.error || 'Incorrect Wi-Fi password or authentication rejected.';
          updateRepeaterConnectPopup({
            title: 'Connection Failed',
            stage: 'Please check password and try again.',
            pct: 100,
            barColor: 'var(--mn-bad, #ef4444)',
            error: errMsg,
            allowRetry: true
          });
          showToast(errMsg, 'error', 7000);
          if (typeof loadOperationModePage === 'function') loadOperationModePage();
          return;
        }
        if (cw.status === 'connected') {
          stopRepeaterStatusPolling();
          const finalIp = dhcpIp || window.location.hostname;
          updateRepeaterConnectPopup({
            title: `Connected to "${cw.ssid || targetSsid}"`,
            stage: `Uplink active${cw.gateway ? ` via ${cw.gateway}` : ''}.`,
            pct: 100,
            hostname: hostName,
            ipText: `IP: ${finalIp}`,
            done: true
          });
          showToast(`Connected to ${cw.ssid || targetSsid} (${finalIp})`, 'success');
          if (typeof loadOperationModePage === 'function') loadOperationModePage();
          return;
        }
        if (tries >= 40) {
          stopRepeaterStatusPolling();
          updateRepeaterConnectPopup({
            title: 'Connection Timed Out',
            stage: 'Still waiting for a DHCP IP from the upstream Wi-Fi.',
            pct: 100,
            barColor: 'var(--mn-warn, #f59e0b)',
            error: 'No DHCP IP received after 80 seconds. Verify signal strength, password, or retry connecting.',
            allowRetry: true
          });
          if (typeof loadOperationModePage === 'function') loadOperationModePage();
        }
      }, 2000);
    }

export async function toggleRepeaterEnabled(enabled) {
      const targetRole = enabled ? 'repeater' : 'router';
      if (typeof selectRouterRole === 'function') {
        await selectRouterRole(targetRole);
      } else {
        setRepeaterScanControls(enabled !== false);
      }
    }

export async function fetchRepeaterStatus(pollTry = 1) {
      try {
        const res = await apiFetch('/cgi-bin/wifi_scan?action=status');
        const data = await res.json();
        if (!res.ok || data.status !== 'ok') throw new Error(data.message || 'Unable to load repeater status');
        setRepeaterScanControls(true);
        const activeDot = document.getElementById('repeaterActiveDot');
        const activeCard = document.getElementById('repeaterActiveCard');
        const ssidEl = document.getElementById('repeaterConnectedSsid');
        const sigPill = document.getElementById('repeaterSignalPill');
        const infoEl = document.getElementById('repeaterConnectedInfo');
        const progWrap = document.getElementById('repeaterConnectProgressWrap');
        const progText = document.getElementById('repeaterConnectStageText');
        const progPct = document.getElementById('repeaterConnectStagePct');
        const progBar = document.getElementById('repeaterConnectProgressBar');
        const errBanner = document.getElementById('repeaterAuthErrorBanner');
        const retryBtn = document.getElementById('btnRepeaterRetryAuth');
        const passBtn = document.getElementById('btnRepeaterPass');
        const discBtn = document.getElementById('btnRepeaterDisconnect');

        if (data && data.client_wan) {
          const cw = data.client_wan;
          const ww = (S._opModeState && S._opModeState.wwan) || {};
          const activeRole = (S._opModeState && S._opModeState.mode) || 'repeater';
          const isConn = cw.status === 'connected';
          const isConnecting = cw.status === 'connecting';
          const isAuthErr = cw.status === 'auth_error';
          S._activeRepeaterUplink = {
            connected: isConn,
            ssid: cw.ssid || ww.ssid || '',
            bssid: (cw.bssid || '').toLowerCase(),
            device: cw.device || ''
          };
          if (activeDot) {
            activeDot.className = isConn ? 'opmode-status-dot online' : 'opmode-status-dot offline';
          }
          if (activeCard) {
            activeCard.style.display = 'block';
            const displaySsid = cw.ssid || ww.ssid || '';
            if (ssidEl) {
              ssidEl.textContent = (isConn || isConnecting || isAuthErr)
                ? (displaySsid || '--')
                : (displaySsid ? `${displaySsid} (Disconnected)` : 'No Uplink Selected');
            }
            const rssiVal = cw.signal_dbm ?? ww.signal_dbm;
            const sigMeta = getSignalQualityMeta(rssiVal);
            if (sigPill) {
              if (isConn && sigMeta) {
                sigPill.className = `mn-pill mn-pill-mono ${sigMeta.cls}`;
                sigPill.textContent = `${sigMeta.dbm} dBm · ${sigMeta.label}`;
              } else if (isConn) {
                sigPill.className = 'mn-pill mn-pill-good';
                sigPill.textContent = 'Connected';
              } else if (isConnecting) {
                sigPill.className = 'mn-pill mn-pill-fair';
                sigPill.textContent = 'Connecting';
              } else if (isAuthErr) {
                sigPill.className = 'mn-pill mn-pill-poor';
                sigPill.textContent = 'Auth Failed';
              } else {
                sigPill.className = 'mn-pill mn-pill-neutral';
                sigPill.textContent = 'Offline';
              }
            }
            const cwBand = String(cw.band || '').toLowerCase();
            const bandLabel = ww.band || (cwBand ? (cwBand.includes('5') ? '5 GHz' : '2.4 GHz') : ((cw.channel && Number(cw.channel) > 14) ? '5 GHz' : (cw.device === 'radio1' ? '5 GHz' : (cw.device === 'radio0' ? '2.4 GHz' : 'Wi-Fi'))));
            const chNum = cw.channel || ww.channel;
            const widthMhz = cw.actual_width_mhz > 0 ? `${cw.actual_width_mhz} MHz` : (ww.width_mhz ? `${ww.width_mhz} MHz` : (cw.htmode || ''));
            const chPart = chNum ? (widthMhz ? `Ch ${chNum} (${widthMhz})` : `Ch ${chNum}`) : (widthMhz || '--');
            const txPart = formatUplinkBitrate(cw.bitrate, ww.tx_mbps);
            const rxPart = formatUplinkBitrate(cw.rx_bitrate, ww.rx_mbps);
            const speedPlain = txPart ? (rxPart ? `${txPart} / ${rxPart}` : txPart) : 'Auto';
            const modePlain = activeRole === 'wisp' ? 'Wireless Router (WISP)' : 'Wireless Repeater Bridge';
            const metaGrid = document.getElementById('repeaterPlainMetaGrid');

            if (isConn) {
              if (infoEl) infoEl.textContent = `Connected${cw.gateway ? ` · Gateway ${cw.gateway}` : ''}`;
              if (metaGrid) {
                metaGrid.style.display = 'grid';
                metaGrid.innerHTML = `
                  <div class="rep-meta-cell"><div class="rep-meta-k">Band &amp; Channel</div><div class="rep-meta-v">${escapeHtml(bandLabel)} &bull; ${escapeHtml(chPart)}</div></div>
                  <div class="rep-meta-cell"><div class="rep-meta-k">Link Speed</div><div class="rep-meta-v">${escapeHtml(speedPlain)}</div></div>
                  <div class="rep-meta-cell"><div class="rep-meta-k">Router IP</div><div class="rep-meta-v">${escapeHtml(cw.ip || '--')}</div></div>
                  <div class="rep-meta-cell"><div class="rep-meta-k">BSSID</div><div class="rep-meta-v">${escapeHtml((cw.bssid || ww.bssid || '--').toUpperCase())}</div></div>
                `;
              }
            } else if (isConnecting || isAuthErr) {
              if (infoEl) infoEl.textContent = isAuthErr ? 'Password did not match the selected source Wi-Fi.' : `Connecting to ${displaySsid || 'source Wi-Fi'} (${bandLabel}, ${chPart})...`;
              if (metaGrid) metaGrid.style.display = 'none';
            } else {
              if (infoEl) infoEl.textContent = 'Go to Manage Hotspot to scan or add a hotspot.';
              if (metaGrid) metaGrid.style.display = 'none';
            }

            if (progWrap) {
              progWrap.style.display = isConnecting ? 'block' : 'none';
              if (isConnecting) {
                const stg = mapWpaStageProgress(cw.wpa_state, pollTry);
                if (progText) progText.textContent = stg.text;
                if (progPct) progPct.textContent = stg.pct + '%';
                if (progBar) progBar.style.width = stg.pct + '%';
              }
            }
            if (errBanner) {
              errBanner.style.display = isAuthErr ? 'block' : 'none';
              if (isAuthErr) errBanner.textContent = cw.error || 'Incorrect Wi-Fi password or authentication rejected.';
            }
            if (retryBtn) {
              retryBtn.style.display = (isAuthErr && S._lastRepeaterNet) ? 'inline-flex' : 'none';
            }
            if (passBtn) passBtn.disabled = !displaySsid;
            if (discBtn) discBtn.disabled = !(isConn || isConnecting);
          }
          if (data.subnet_shifted && data.new_lan_ip && window._lastRepeaterShiftNotified !== data.new_lan_ip) {
            window._lastRepeaterShiftNotified = data.new_lan_ip;
            if (typeof showToast === 'function') {
              showToast(`Upstream overlaps LAN subnet. LAN shifted to http://${data.new_lan_ip} cleanly.`, 'info');
            }
          }
        }
        return data;
      } catch (e) {
        console.warn('fetchRepeaterStatus error:', e);
        return null;
      }
    }

export function scoreRepeaterCandidate(net) {
      const sig = parseInt(net.signal_dbm, 10) || -90;
      const is5g = (net.band === '5GHz') || ((parseInt(net.freq, 10) || 0) > 4000);
      const w = parseInt(net.width, 10) || ((net.htmode || '').includes('160') ? 160 : ((net.htmode || '').includes('80') ? 80 : 20));
      let bonus = 0;
      if (is5g && sig >= -76) {
        bonus += 34;
        if (w >= 160) bonus += 16;
        else if (w >= 80) bonus += 10;
        if ((net.htmode || '').startsWith('HE')) bonus += 6;
      } else if (is5g && sig >= -82) {
        bonus += 14;
      }
      return sig + bonus;
    }

export async function scanRepeaterWifi() {
      if (S._isRepeaterScanning) return;
      S._isRepeaterScanning = true;
      const btn = document.getElementById('btnScanRepeater');
      const sub = document.getElementById('repeaterScanSub');
      const listContainer = document.getElementById('repeaterScanResultsList');

      if (btn) btn.classList.add('btn-scanning');
      if (sub) sub.textContent = 'Searching nearby 2.4 GHz & 5 GHz access points...';
      if (listContainer) {
        listContainer.innerHTML = '<div style="padding:20px; text-align:center; color:var(--text-dim); font-size:12px; font-family:var(--font-mono);"><span class="m-spinner" style="width:14px;height:14px;display:inline-block;vertical-align:middle;margin-right:6px;"></span> Scanning dual-band airwaves...</div>';
      }

      try {
        await fetchRepeaterStatus();
        const res = await apiFetch('/cgi-bin/wifi_scan?action=scan&source=repeater');
        const data = await res.json();
        if (!res.ok || data.status !== 'ok') throw new Error(data.message || 'Unable to scan for Wi-Fi networks');

        S._repeaterScanResults = data.networks || [];
        if (!listContainer) return;

        if (S._repeaterScanResults.length === 0) {
          listContainer.innerHTML = '<div style="padding:14px; text-align:center; color:var(--text-dim); font-size:12px;">No visible networks found. Tap Connect to Hidden Network below if needed.</div>';
          return;
        }

        // Smart ranking: prioritize connected uplink, then strong 5 GHz Wi-Fi 6 / wide channels, then signal
        S._repeaterScanResults.sort((a, b) => {
          const aConn = S._activeRepeaterUplink.connected && (((S._activeRepeaterUplink.bssid && (a.bssid || '').toLowerCase() === S._activeRepeaterUplink.bssid)) || (a.ssid === S._activeRepeaterUplink.ssid && a.device === S._activeRepeaterUplink.device));
          const bConn = S._activeRepeaterUplink.connected && (((S._activeRepeaterUplink.bssid && (b.bssid || '').toLowerCase() === S._activeRepeaterUplink.bssid)) || (b.ssid === S._activeRepeaterUplink.ssid && b.device === S._activeRepeaterUplink.device));
          if (aConn !== bConn) return aConn ? -1 : 1;
          return scoreRepeaterCandidate(b) - scoreRepeaterCandidate(a);
        });

        let recAssigned = false;
        listContainer.innerHTML = S._repeaterScanResults.map((net, idx) => {
          const sig = parseInt(net.signal_dbm, 10) || -80;
          let sigColor = '#10b981';
          if (sig < -75) sigColor = '#ef4444';
          else if (sig < -65) sigColor = '#f59e0b';

          const band = net.band || (net.freq > 4000 ? '5GHz' : '2.4GHz');
          const bandLabel = band === '5GHz' ? '5 GHz' : '2.4 GHz';
          const safeSsid = escapeHtml(net.ssid || 'Hidden Network');
          const isCurr = S._activeRepeaterUplink.connected && (((S._activeRepeaterUplink.bssid && (net.bssid || '').toLowerCase() === S._activeRepeaterUplink.bssid)) || (net.ssid === S._activeRepeaterUplink.ssid && net.device === S._activeRepeaterUplink.device));
          const showRec = !isCurr && !recAssigned && band === '5GHz' && sig >= -76;
          if (showRec) recAssigned = true;

          const htLabel = net.htmode ? escapeHtml(net.htmode) : '';
          const encStr = String(net.encryption || '').toLowerCase();
          const hasSae = encStr.includes('sae') || encStr.includes('wpa3');
          const hasPsk = encStr.includes('psk') || encStr.includes('wpa2') || encStr.includes('mixed');
          const secShort = (!encStr || /open|none/.test(encStr))
            ? 'Open'
            : (hasSae ? (hasPsk ? 'WPA2/WPA3' : 'WPA3 SAE') : 'WPA2');
          const statusPrefix = isCurr
            ? '<span style="color:#10b981; font-weight:700;">Connected</span> &bull; '
            : (showRec ? '<span style="color:#06b6d4; font-weight:700;">Best 5 GHz</span> &bull; ' : '');

          return `
            <div class="setting-row-item setting-clickable-row" onclick="openRepeaterConnectModal(${idx})">
              <div style="display:flex; align-items:center; justify-content:center; width:14px; min-width:14px; flex-shrink:0;">
                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${isCurr ? '#10b981' : sigColor};${isCurr ? ' box-shadow:0 0 0 3px rgba(16,185,129,0.18);' : ''}"></span>
              </div>
              <div class="setting-label-col" style="min-width:0; flex:1;">
                <span class="setting-label-bold" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${safeSsid}</span>
                <span class="setting-label-sub" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                  ${statusPrefix}${bandLabel} &bull; Ch ${net.channel || '--'}${htLabel ? ` &bull; ${htLabel}` : ''} &bull; <span style="color:${sigColor}; font-weight:600;">${sig} dBm</span> &bull; ${secShort}
                </span>
              </div>
              <div class="setting-arrow-col">
                <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
              </div>
            </div>
          `;
        }).join('');

      } catch (err) {
        if (listContainer) {
          listContainer.innerHTML = `<div style="padding:20px; text-align:center; color:#ef4444; font-size:12px;">Scan failed: ${escapeHtml(err.message)}</div>`;
        }
      } finally {
        S._isRepeaterScanning = false;
        if (btn) btn.classList.remove('btn-scanning');
        if (sub) sub.textContent = 'Fastest 5 GHz Wi-Fi 6 uplinks prioritized automatically';
      }
    }

export function openRepeaterConnectModal(idx) {
      const net = idx && typeof idx === 'object' ? idx : (S._repeaterScanResults[idx] || {});
      S._lastRepeaterNet = net && net.ssid ? { ...net } : S._lastRepeaterNet;
      const isHiddenNetwork = net.hidden === true;
      const overlay = document.getElementById('repeaterConnectModalOverlay');
      if (!overlay) return;

      const titleEl = document.getElementById('repModalSsidTitle');
      const subEl = document.getElementById('repModalSubtitle');
      const ssidGroup = document.getElementById('repSsidInputGroup');
      const targetSsid = document.getElementById('repTargetSsid');
      const hiddenBssid = document.getElementById('repHiddenBssid');
      const hiddenBand = document.getElementById('repHiddenBand');
      const hiddenChan = document.getElementById('repHiddenChannel');
      const hiddenHt = document.getElementById('repHiddenHtmode');
      const hiddenEnc = document.getElementById('repHiddenEnc');
      const targetKey = document.getElementById('repTargetKey');
      const keyGroup = document.getElementById('repKeyGroup');
      const radioSel = document.getElementById('repTargetRadio');
      const hiddenNetwork = document.getElementById('repHiddenNetwork');
      const hiddenTopControls = document.getElementById('repHiddenTopControls');
      const manualEncryption = document.getElementById('repManualEncryption');
      const mirrorRow = document.getElementById('repMirrorSsidRow');
      const mirrorChk = document.getElementById('repMirrorSsidToggle');
      const errBox = document.getElementById('repConnectInlineError');
      const submitBtn = document.getElementById('btnSubmitRepeaterConnect');
      const encryption = net.encryption || (isHiddenNetwork ? 'WPA2/WPA3 PSK' : '');

      if (titleEl) titleEl.textContent = isHiddenNetwork ? 'Connect to Hidden Wi-Fi' : `Connect to ${net.ssid || 'Wi-Fi Uplink'}`;
      if (subEl) subEl.textContent = isHiddenNetwork
        ? 'Enter hidden SSID, security type, and password'
        : `${net.band || 'Wi-Fi'}${net.channel ? ' • Ch ' + net.channel : ''}${net.htmode ? ' • ' + net.htmode : ''} • Auto channel & speed match`;
      if (ssidGroup) ssidGroup.style.display = isHiddenNetwork ? 'block' : 'none';
      if (targetSsid) {
        targetSsid.value = net.ssid || '';
        targetSsid.readOnly = !isHiddenNetwork;
        targetSsid.placeholder = isHiddenNetwork ? 'Enter exact hidden SSID' : 'Network Name';
      }
      if (hiddenBssid) hiddenBssid.value = net.bssid || '';
      if (hiddenBand) hiddenBand.value = net.band || '';
      if (hiddenChan) hiddenChan.value = net.channel || '';
      if (hiddenHt) hiddenHt.value = net.htmode || '';
      if (hiddenEnc) hiddenEnc.value = String(encryption || '').trim();
      if (hiddenNetwork) hiddenNetwork.value = isHiddenNetwork ? '1' : '0';
      if (targetKey) targetKey.value = '';
      if (hiddenTopControls) hiddenTopControls.style.display = isHiddenNetwork ? 'grid' : 'none';
      if (manualEncryption) manualEncryption.value = 'sae-mixed';
      if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'CONNECT'; }
      const curMode = (S._opModeState && S._opModeState.mode) || 'repeater';
      if (mirrorRow) mirrorRow.style.display = (curMode === 'repeater') ? 'flex' : 'none';
      if (mirrorChk) mirrorChk.checked = (curMode === 'repeater');

      const isEnc = encryption && !encryption.toLowerCase().includes('none') && !encryption.toLowerCase().includes('open');
      if (keyGroup) keyGroup.style.display = isEnc ? 'block' : 'none';

      if (radioSel) {
        const b = String(net.band || '').toLowerCase();
        if (b.includes('5')) radioSel.value = '5g';
        else if (b.includes('2')) radioSel.value = '2g';
        else radioSel.value = 'auto';
      }

      S._repeaterProto = (S._opModeState && S._opModeState.wwan && S._opModeState.wwan.proto) || 'dhcp';
      openModalOverlay(overlay);
      if (isHiddenNetwork && targetSsid) {
        setTimeout(() => targetSsid.focus(), 60);
      } else if (isEnc && targetKey) {
        setTimeout(() => targetKey.focus(), 60);
      }
    }

export function closeRepeaterConnectModal() {
      closeModalOverlay(document.getElementById('repeaterConnectModalOverlay'));
    }

export function setRepeaterProto(proto) {
      S._repeaterProto = proto === 'static' ? 'static' : 'dhcp';
    }

export function openRepeaterHiddenNetworkModal() {
      openRepeaterConnectModal({ ssid: '', encryption: 'WPA2/WPA3 PSK', hidden: true, band: '', channel: '', bssid: '' });
    }

export function updateRepeaterManualSecurity() {
      const encryption = document.getElementById('repManualEncryption')?.value || 'psk2';
      const hiddenEnc = document.getElementById('repHiddenEnc');
      const keyGroup = document.getElementById('repKeyGroup');
      if (hiddenEnc) hiddenEnc.value = encryption;
      if (keyGroup) keyGroup.style.display = encryption === 'none' ? 'none' : 'block';
    }

export function toggleRepeaterAdvanced() {}

export async function submitRepeaterConnect() {
      const ssid = (document.getElementById('repTargetSsid')?.value || '').trim();
      const key = (document.getElementById('repTargetKey')?.value || '').trim();
      const bssid = (document.getElementById('repHiddenBssid')?.value || '').trim();
      const band = (document.getElementById('repHiddenBand')?.value || '').trim();
      const channel = (document.getElementById('repHiddenChannel')?.value || '').trim();
      const htmode = (document.getElementById('repHiddenHtmode')?.value || '').trim();
      const enc = (document.getElementById('repHiddenEnc')?.value || '').trim();
      const radio = document.getElementById('repTargetRadio')?.value || 'auto';
      const hiddenNetwork = document.getElementById('repHiddenNetwork')?.value === '1';
      const manualEncryption = (document.getElementById('repManualEncryption')?.value || 'sae-mixed').trim();
      const mirrorSsid = !!document.getElementById('repMirrorSsidToggle')?.checked;
      const errBox = document.getElementById('repConnectInlineError');
      const submitBtn = document.getElementById('btnSubmitRepeaterConnect');
      const finalEnc = String(hiddenNetwork ? manualEncryption : enc).trim();
      const isEnc = finalEnc && !finalEnc.toLowerCase().includes('none') && !finalEnc.toLowerCase().includes('open');

      const showModalErr = (msg) => {
        if (errBox) { errBox.textContent = msg; errBox.style.display = 'block'; }
        else showToast(msg, 'error');
      };

      if (!ssid || ssid.length > 32) {
        showModalErr('Enter a Wi-Fi name between 1 and 32 characters');
        return;
      }
      if (isEnc && key.length === 0) {
        showModalErr('Enter Wi-Fi password to connect');
        document.getElementById('repTargetKey')?.focus();
        return;
      }
      if (isEnc && (key.length < 8 || key.length > 63)) {
        showModalErr('Wi-Fi password must be 8-63 characters');
        document.getElementById('repTargetKey')?.focus();
        return;
      }
      if (errBox) errBox.style.display = 'none';

      const curRole = S._opModeState?.mode || 'router';
      const targetMode = (window._opModeDetailRole === 'wisp' || curRole === 'wisp') ? 'wisp' : 'repeater';
      if (curRole !== targetMode && typeof showOpModeSwitchPopup === 'function') {
        const ok = await showOpModeSwitchPopup(targetMode, curRole);
        if (!ok) return;
      }

      S._lastRepeaterNet = { ssid, bssid, band, channel, htmode, encryption: finalEnc, hidden: hiddenNetwork };
      const payload = {
        action: 'connect',
        target_mode: targetMode,
        ssid,
        key,
        encryption: finalEnc,
        hidden: hiddenNetwork,
        proto: S._repeaterProto || 'dhcp',
        device: radio,
        band: band || (radio === '5g' ? '5GHz' : (radio === '2g' ? '2.4GHz' : '')),
        channel,
        htmode,
        mirror_ssid: mirrorSsid,
        mirror_band: 'all',
        bssid: bssid || undefined
      };

      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'CONNECTING...'; }
      try {
        const res = await apiFetch('/cgi-bin/wifi_connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          closeRepeaterConnectModal();
          openRepeaterConnectPopup(ssid, targetMode, data.hostname || '');
          setTimeout(() => fetchRepeaterStatus(1), 1200);
          startRepeaterStatusPolling(ssid, targetMode);
        } else {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'CONNECT'; }
          showModalErr(data?.message || 'Connection failed');
        }
      } catch (e) {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'CONNECT'; }
        showModalErr('Connect error: ' + e.message);
      }
    }

export async function disconnectRepeaterWifi() {
      if (!(await customConfirm('Disconnect active Wi-Fi WAN repeater uplink?', 'Disconnect Uplink', 'Disconnect', true))) return;
      stopRepeaterStatusPolling();
      showRouterTransitionModal({
        mode: 'repeater',
        title: 'Disconnecting Wi-Fi Uplink…',
        desc: 'Stopping wireless uplink and restoring local router network access.',
        initialStage: 'Sending disconnect request…',
        pct: 25,
        estimatedSeconds: 18,
        dismissible: false
      });
      let data = {};
      try {
        const res = await apiFetch('/cgi-bin/wifi_connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'disconnect' })
        });
        data = await res.json().catch(() => ({}));
        if (!res.ok || data.status === 'error') {
          closeRouterTransitionModal();
          showToast(data.message || 'Disconnect failed', 'error');
          return;
        }
      } catch (_e) {
        // Router may drop link while restoring local networking
      }
      updateRouterTransitionModal({
        stage: 'Waiting for router to respond…',
        pct: 40
      });
      waitForRouterAndRedirect({
        candidates: [data.lan_ip, window.location.hostname, '10.0.0.1', '10.0.0.254', 'maxnet.local'].filter(Boolean),
        hashPath: '#setting=acc-operation-mode',
        minWaitMs: 2500,
        timeoutMs: 60000,
        pollIntervalMs: 2000,
        onRecovered: () => {
          showToast(data.message || 'Uplink disconnected', 'success');
          fetchRepeaterStatus();
          if (typeof loadOperationModePage === 'function') loadOperationModePage();
        }
      });
    }

export function _escHs(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

export function _renderWifiHotspots(data) {
      const listEl = document.getElementById('wifiHotspotsList');
      const countEl = document.getElementById('wifiHotspotsCount');
      const autoEl = document.getElementById('opMenuAutoSwitch');
      const addBtn = document.getElementById('btnAddHotspotToggle');
      const addLabel = document.getElementById('hsAddSlotLabel');
      if (!listEl) return;

      const profiles = Array.isArray(data?.profiles) ? data.profiles : [];
      S._wifiHotspotsCache = profiles;
      S._wifiHotspotsMax = Number(data?.max_profiles || 10);
      const activeSsid = data?.active_ssid || '';
      const activeConn = !!data?.active_connected;
      const activeCh = data?.active_channel || '';

      if (countEl) countEl.textContent = `${profiles.length} / ${S._wifiHotspotsMax}`;
      if (autoEl) autoEl.checked = data?.auto_switch !== false;
      if (addBtn) {
        const isFull = profiles.length >= S._wifiHotspotsMax;
        addBtn.style.display = isFull ? 'none' : 'flex';
      }
      if (addLabel) addLabel.textContent = 'Add Hotspot';

      if (!profiles.length) {
        listEl.innerHTML = `<div style="font-size:12px; color:var(--text-dim); padding:13px 16px;">No saved hotspots yet. Tap Add Hotspot below.</div>`;
        return;
      }

      const cap = (txt) => `<span style="display:inline-flex; align-items:center; padding:1.5px 7px; border-radius:999px; font-size:9.5px; font-weight:700; font-family:var(--font-mono); letter-spacing:0.2px; background:var(--card-inner, rgba(148,163,184,0.12)); border:1px solid var(--border-sub, rgba(148,163,184,0.18)); color:var(--text-muted); line-height:1.35;">${_escHs(txt)}</span>`;

      listEl.innerHTML = profiles.map((p) => {
        const isActive = activeSsid && p.ssid === activeSsid;
        const isOnline = isActive && activeConn;
        const dotColor = isOnline ? '#10b981' : (isActive ? '#f59e0b' : 'rgba(148,163,184,0.5)');
        const encLabel = p.encryption === 'none' ? 'Open' : (p.encryption === 'sae-mixed' ? 'WPA3' : 'WPA2');
        const bandRaw = (isOnline && data?.active_band) ? data.active_band : (p.band && p.band !== 'auto' ? p.band : 'Auto');
        const bandLabel = bandRaw === '5GHz' ? '5 GHz' : (bandRaw === '2.4GHz' ? '2.4 GHz' : 'Auto');
        const ipLabel = p.ip_mode === 'static' && p.static_ip ? `Static ${p.static_ip}` : 'DHCP';
        const safeId = _escHs(p.id);
        const switchIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';
        const editIcon = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>';
        const caps = [
          cap(encLabel),
          cap(bandLabel),
          (isOnline && activeCh) ? cap(`Ch ${activeCh}`) : '',
          cap(ipLabel)
        ].filter(Boolean).join('');
        return `
          <div class="setting-row-item" style="gap:10px; align-items:center; opacity:${p.enabled ? '1' : '0.62'};">
            <div class="setting-label-col" style="min-width:0; flex:1; gap:5px;">
              <div style="display:flex; align-items:center; gap:7px; min-width:0;">
                <span style="width:8px; height:8px; border-radius:50%; background:${dotColor}; flex-shrink:0; ${isOnline ? 'box-shadow:0 0 0 3px rgba(16,185,129,0.18);' : ''}"></span>
                <span class="setting-label-bold" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${_escHs(p.ssid)}</span>
              </div>
              <div style="display:flex; flex-wrap:wrap; gap:4px; align-items:center;">${caps}</div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-shrink:0; flex-wrap:nowrap;">
              ${isOnline ? '' : `<button type="button" class="mn-btn" style="padding:5px 10px; font-size:11.5px; display:inline-flex; align-items:center; gap:5px;" data-hs-id="${safeId}" onclick="connectSavedHotspot(this.dataset.hsId)">${switchIcon}<span>Switch</span></button>`}
              <button type="button" title="Edit hotspot" aria-label="Edit hotspot" data-hs-id="${safeId}" onclick="editWifiHotspot(this.dataset.hsId)" style="width:32px; height:32px; min-width:32px; border-radius:50%; padding:0; display:inline-flex; align-items:center; justify-content:center; border:1.5px solid var(--border-main, rgba(148,163,184,0.32)); background:var(--card-inner, rgba(148,163,184,0.08)); color:var(--text-muted); cursor:pointer;">${editIcon}</button>
            </div>
          </div>`;
      }).join('');
    }

export function onHsFormNoPassToggle(checked) {
      const passGrp = document.getElementById('hsFormPassGroup');
      const encWrap = document.getElementById('hsFormEncWrap');
      const encEl = document.getElementById('hsFormEnc');
      const keyEl = document.getElementById('hsFormKey');
      if (checked) {
        if (encEl) encEl.value = 'none';
        if (passGrp) passGrp.style.display = 'none';
        if (encWrap) encWrap.style.display = 'none';
        if (keyEl) keyEl.value = '';
      } else {
        if (encEl && encEl.value === 'none') encEl.value = 'psk2';
        if (passGrp) passGrp.style.display = 'block';
        if (encWrap) encWrap.style.display = 'block';
      }
    }

export function onHsFormEncChange(val) {
      const noPassEl = document.getElementById('hsFormNoPass');
      const isNone = val === 'none';
      if (noPassEl) noPassEl.checked = isNone;
      onHsFormNoPassToggle(isNone);
    }

export function onHsFormIpModeChange(val) {
      const wrap = document.getElementById('hsFormStaticWrap');
      if (wrap) wrap.style.display = val === 'static' ? 'block' : 'none';
    }

export function toggleOpModeMoreMenu(e) {
      if (e && e.stopPropagation) e.stopPropagation();
      const dd = document.getElementById('opModeMoreMenuDropdown');
      const btn = document.getElementById('opModeMoreMenuAction');
      if (!dd) return;
      const open = dd.style.display !== 'flex';
      dd.style.display = open ? 'flex' : 'none';
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function closeOpModeMoreMenu() {
      const dd = document.getElementById('opModeMoreMenuDropdown');
      const btn = document.getElementById('opModeMoreMenuAction');
      if (dd) dd.style.display = 'none';
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }

export async function loadWifiHotspots() {
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', { cache: 'no-store' });
        const data = await res.json();
        if (data && data.status === 'ok') _renderWifiHotspots(data);
      } catch (e) {
        console.warn('loadWifiHotspots error:', e);
      }
    }

export function _stopHsQrCamera() {
      if (S._hsQrTimer) { clearInterval(S._hsQrTimer); S._hsQrTimer = null; }
      if (S._hsQrStream) {
        try { S._hsQrStream.getTracks().forEach(t => t.stop()); } catch (e) {}
        S._hsQrStream = null;
      }
      const vid = document.getElementById('hsQrVideo');
      if (vid) vid.srcObject = null;
      const box = document.getElementById('hsQrCamWrap');
      if (box) box.style.display = 'none';
    }

export function _parseWifiQrString(raw) {
      const s = String(raw || '').trim();
      if (!/^WIFI:/i.test(s)) return null;
      const body = s.slice(5);
      // Split on unescaped semicolons
      const parts = [];
      let cur = '', esc = false;
      for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (esc) { cur += ch; esc = false; continue; }
        if (ch === '\\') { esc = true; continue; }
        if (ch === ';') { if (cur) parts.push(cur); cur = ''; continue; }
        cur += ch;
      }
      if (cur) parts.push(cur);
      const kv = {};
      parts.forEach(p => {
        const idx = p.indexOf(':');
        if (idx > 0) kv[p.slice(0, idx).toUpperCase()] = p.slice(idx + 1);
      });
      const ssid = (kv.S || '').trim();
      if (!ssid) return null;
      const tRaw = (kv.T || 'WPA').toUpperCase();
      const key = kv.P || '';
      const isOpen = tRaw === 'NOPASS' || (!key && tRaw !== 'WPA' && tRaw !== 'SAE');
      const encryption = isOpen ? 'none' : (tRaw === 'SAE' ? 'sae-mixed' : 'psk2');
      const hidden = String(kv.H || '').toLowerCase() === 'true';
      return { ssid: ssid.slice(0, 32), key: isOpen ? '' : key.slice(0, 64), encryption, hidden, band: 'auto', ip_mode: 'dhcp' };
    }

export function _renderHsQrQueue() {
      const wrap = document.getElementById('hsQrQueueWrap');
      const list = document.getElementById('hsQrQueueList');
      if (!wrap || !list) return;
      if (!S._hsQrQueue.length) { wrap.style.display = 'none'; return; }
      wrap.style.display = 'block';
      list.innerHTML = S._hsQrQueue.map((item, idx) => `
        <div class="setting-row-item" style="padding:9px 12px; gap:8px;">
          <div class="setting-label-col" style="min-width:0; flex:1;">
            <span class="setting-label-bold" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${_escHs(item.ssid)}</span>
            <span class="setting-label-sub">${item.encryption === 'none' ? 'Open (No Password)' : (item.encryption === 'sae-mixed' ? 'WPA3' : 'WPA2')}${item.hidden ? ' · Hidden' : ''}</span>
          </div>
          <button type="button" class="mn-btn mn-btn-ghost" style="padding:4px 8px; color:#f87171; font-size:11px;" onclick="removeHsQrQueueItem(${idx})">Remove</button>
        </div>`).join('');
    }

export function _addDecodedQrToQueue(raw) {
      const parsed = _parseWifiQrString(raw);
      if (!parsed) {
        showToast('Not a valid Wi-Fi QR code', 'warning', 2200);
        return false;
      }
      if (S._hsQrQueue.some(q => q.ssid === parsed.ssid)) {
        showToast(`"${parsed.ssid}" already added in queue`, 'info', 1800);
        return false;
      }
      S._hsQrQueue.push(parsed);
      _renderHsQrQueue();
      showToast(`Added "${parsed.ssid}" from QR`, 'success', 1800);
      return true;
    }

export function removeHsQrQueueItem(idx) {
      S._hsQrQueue.splice(idx, 1);
      _renderHsQrQueue();
    }

export function parseHsQrPasteInput() {
      const inp = document.getElementById('hsQrPasteInput');
      if (!inp) return;
      const val = inp.value.trim();
      if (!val) { showToast('Paste a WIFI:... QR string first', 'info'); return; }
      if (_addDecodedQrToQueue(val)) inp.value = '';
    }

export async function handleHsQrFileSelect(input) {
      const file = input?.files?.[0];
      if (!file) return;
      input.value = '';
      if (!('BarcodeDetector' in window)) {
        showToast('QR image decode needs Chrome/Brave/Edge; paste WIFI:... text below', 'warning', 3200);
        return;
      }
      try {
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        const bmp = await createImageBitmap(file);
        const codes = await det.detect(bmp);
        if (!codes || !codes.length) {
          showToast('No QR code found in image', 'warning');
          return;
        }
        let added = 0;
        codes.forEach(c => { if (_addDecodedQrToQueue(c.rawValue)) added++; });
        if (!added) showToast('Image QR was not a new Wi-Fi network', 'info');
      } catch (e) {
        showToast('QR scan error: ' + e.message, 'error');
      }
    }

export async function startHsQrCamera() {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
        showToast('Camera QR scan requires HTTPS & Chrome/Brave; use Upload Image or Paste', 'warning', 3500);
        return;
      }
      _stopHsQrCamera();
      const box = document.getElementById('hsQrCamWrap');
      const vid = document.getElementById('hsQrVideo');
      if (!box || !vid) return;
      try {
        S._hsQrStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        vid.srcObject = S._hsQrStream;
        await vid.play();
        box.style.display = 'block';
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        S._hsQrTimer = setInterval(async () => {
          try {
            const codes = await det.detect(vid);
            if (codes && codes.length) {
              codes.forEach(c => _addDecodedQrToQueue(c.rawValue));
            }
          } catch (e) {}
        }, 700);
      } catch (e) {
        showToast('Camera blocked: ' + e.message, 'error');
      }
    }

export async function saveAllHsQrQueue() {
      if (!S._hsQrQueue.length) return;
      const btn = document.getElementById('btnSaveAllHsQr');
      if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
      let saved = 0;
      let lastData = null;
      for (const item of S._hsQrQueue) {
        try {
          const res = await apiFetch('/cgi-bin/wifi_hotspots', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'save', ...item })
          });
          const d = await res.json();
          if (d && d.status === 'ok') { saved++; lastData = d; }
          else showToast(d?.message || `Failed to save ${item.ssid}`, 'warning');
        } catch (e) {
          showToast(`Error saving ${item.ssid}`, 'error');
        }
      }
      if (lastData) _renderWifiHotspots(lastData);
      S._hsQrQueue = [];
      _renderHsQrQueue();
      if (btn) { btn.disabled = false; btn.textContent = 'Save All Hotspots'; }
      if (saved > 0) {
        showToast(`Saved ${saved} hotspot${saved === 1 ? '' : 's'} from QR`, 'success');
        closeHotspotModal();
      }
    }

export function _ensureHotspotModal() {
      let modal = document.getElementById('hsEditorModal');
      if (modal) return modal;
      modal = document.createElement('div');
      modal.id = 'hsEditorModal';
      modal.className = 'logout-modal-backdrop';
      modal.style.display = 'none';
      modal.innerHTML = `
        <div class="logout-modal-card hs-modal-card" style="max-width:430px; width:92vw; text-align:left; align-items:stretch; padding:20px; max-height:88vh; overflow-y:auto; background:var(--card-bg, #11131a); border:1px solid var(--border-main, rgba(255,255,255,0.12)); box-shadow:0 24px 60px rgba(0,0,0,0.55); border-radius:18px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:14px;">
            <div class="logout-modal-title" id="hsModalTitle" style="margin:0; font-size:16.5px; color:var(--text-main);">Add Hotspot</div>
            <button type="button" class="mn-btn mn-btn-ghost" style="padding:5px 8px; border-radius:10px;" onclick="closeHotspotModal()" aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <div id="hsModalTabsWrap" style="margin-bottom:12px;">
            <div class="tr-view-tabs" role="tablist" style="display:grid; grid-template-columns:repeat(3,1fr);">
              <button type="button" role="tab" class="tr-view-tab is-active" id="hsTabManualBtn" onclick="switchHsModalTab('manual')">Manual</button>
              <button type="button" role="tab" class="tr-view-tab" id="hsTabScanBtn" onclick="switchHsModalTab('scan')">Scan Wi-Fi</button>
              <button type="button" role="tab" class="tr-view-tab" id="hsTabQrBtn" onclick="switchHsModalTab('qr')">QR</button>
            </div>
          </div>

          <div id="hsModalQrPane" style="display:none;">
            <div style="display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
              <button type="button" class="mn-btn" style="flex:1; justify-content:center;" onclick="startHsQrCamera()">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
                Camera Scan
              </button>
              <label class="mn-btn" style="flex:1; justify-content:center; cursor:pointer;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
                Upload QR
                <input type="file" accept="image/*" style="display:none;" onchange="handleHsQrFileSelect(this)">
              </label>
            </div>
            <div id="hsQrCamWrap" style="display:none; position:relative; border-radius:12px; overflow:hidden; margin-bottom:10px; background:#000; border:1px solid var(--border-main);">
              <video id="hsQrVideo" playsinline muted style="width:100%; max-height:220px; object-fit:cover; display:block;"></video>
              <div style="position:absolute; bottom:6px; left:8px; right:8px; font-size:10.5px; color:#fff; background:rgba(0,0,0,0.6); padding:4px 8px; border-radius:999px; text-align:center;">Point at Wi-Fi QR codes to queue multiple hotspots</div>
            </div>
            <div style="display:flex; gap:6px; margin-bottom:10px;">
              <input type="text" id="hsQrPasteInput" class="mh-input" placeholder="WIFI:T:WPA;S:MyNet;P:Secret;;" style="flex:1; box-sizing:border-box; font-family:var(--font-mono); font-size:12px;">
              <button type="button" class="mn-btn" onclick="parseHsQrPasteInput()">Add</button>
            </div>
            <div id="hsQrQueueWrap" style="display:none;">
              <div class="setting-section-header" style="margin-top:4px;">Queued From QR</div>
              <div id="hsQrQueueList" class="mn-surface-group" style="max-height:170px; overflow-y:auto; margin-bottom:10px;"></div>
              <button type="button" class="mn-btn" id="btnSaveAllHsQr" onclick="saveAllHsQrQueue()" style="width:100%; justify-content:center; background:var(--mn-accent, #10b981); color:#04111a; border-color:transparent; font-weight:700;">Save All Hotspots</button>
            </div>
          </div>

          <div id="hsModalScanPane" style="display:none;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px;">
              <span id="hsModalScanSub" style="font-size:11.5px; color:var(--text-dim);">Nearby 2.4 GHz &amp; 5 GHz networks</span>
              <button type="button" class="mn-btn" id="btnHsModalRescan" style="padding:4px 10px; font-size:11.5px;" onclick="scanHotspotsInModal()">Rescan</button>
            </div>
            <div id="hsModalScanList" class="mn-surface-group" style="max-height:290px; overflow-y:auto;">
              <div style="font-size:12px; color:var(--text-dim); padding:16px; text-align:center;">Tap Rescan to search nearby Wi-Fi.</div>
            </div>
          </div>

          <div id="hsModalManualPane">
            <input type="hidden" id="hsFormId" value="">
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:10px;">
              <div style="grid-column:1 / -1;">
                <label class="mh-label" for="hsFormSsid" style="margin-bottom:4px; display:block;">Wi-Fi Name (SSID)</label>
                <input type="text" id="hsFormSsid" class="mh-input" maxlength="32" placeholder="e.g. Phone Hotspot" style="width:100%; box-sizing:border-box;">
              </div>
              <div style="grid-column:1 / -1;">
                <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; color:var(--text-main); font-weight:600; cursor:pointer; user-select:none;">
                  <input type="checkbox" id="hsFormNoPass" onchange="onHsFormNoPassToggle(this.checked)" style="width:16px; height:16px; accent-color:var(--mn-accent, #38bdf8);">
                  <span>No Password (Open Wi-Fi)</span>
                </label>
              </div>
              <div style="grid-column:1 / -1;" id="hsFormPassGroup">
                <label class="mh-label" for="hsFormKey" style="margin-bottom:4px; display:block;">Password <span id="hsFormKeyHint" style="font-weight:400; color:var(--text-dim);"></span></label>
                <div class="pppoe-password-input-wrap">
                  <input type="password" id="hsFormKey" class="mh-input" maxlength="64" placeholder="8-63 characters" autocomplete="new-password" style="width:100%; padding-right:40px; box-sizing:border-box; font-family:var(--font-mono);">
                  <button type="button" class="pppoe-password-reveal" onclick="const i=document.getElementById('hsFormKey'); if(i){i.type=i.type==='password'?'text':'password';}" title="Show/hide password" aria-label="Toggle hotspot password">
                    <svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
                  </button>
                </div>
              </div>
              <div id="hsFormEncWrap">
                <label class="mh-label" for="hsFormEnc" style="margin-bottom:4px; display:block;">Security</label>
                <select id="hsFormEnc" class="mh-input" style="width:100%; box-sizing:border-box;" onchange="onHsFormEncChange(this.value)">
                  <option value="psk2">WPA2</option>
                  <option value="sae-mixed">WPA3 / Mixed</option>
                  <option value="none">Open</option>
                </select>
              </div>
              <div>
                <label class="mh-label" for="hsFormBand" style="margin-bottom:4px; display:block;">Band</label>
                <select id="hsFormBand" class="mh-input" style="width:100%; box-sizing:border-box;">
                  <option value="auto">Auto</option>
                  <option value="2.4GHz">2.4 GHz</option>
                  <option value="5GHz">5 GHz</option>
                </select>
              </div>
              <div style="grid-column:1 / -1;">
                <label class="mh-label" for="hsFormIpMode" style="margin-bottom:4px; display:block;">IP Address Mode</label>
                <select id="hsFormIpMode" class="mh-input" style="width:100%; box-sizing:border-box;" onchange="onHsFormIpModeChange(this.value)">
                  <option value="dhcp">Auto / DHCP (Recommended)</option>
                  <option value="static">Custom Static IP</option>
                </select>
              </div>
              <div id="hsFormStaticWrap" style="display:none; grid-column:1 / -1; padding:10px 12px; border-radius:10px; background:var(--card-inner, rgba(148,163,184,0.08)); border:1px solid var(--border-sub);">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                  <div>
                    <label class="mh-label" for="hsFormStaticIp" style="margin-bottom:3px; display:block;">Static IP</label>
                    <input type="text" id="hsFormStaticIp" class="mh-input" placeholder="192.168.43.10" style="width:100%; box-sizing:border-box; font-family:var(--font-mono);">
                  </div>
                  <div>
                    <label class="mh-label" for="hsFormStaticGw" style="margin-bottom:3px; display:block;">Gateway</label>
                    <input type="text" id="hsFormStaticGw" class="mh-input" placeholder="192.168.43.1" style="width:100%; box-sizing:border-box; font-family:var(--font-mono);">
                  </div>
                  <div>
                    <label class="mh-label" for="hsFormStaticMask" style="margin-bottom:3px; display:block;">Netmask</label>
                    <input type="text" id="hsFormStaticMask" class="mh-input" value="255.255.255.0" style="width:100%; box-sizing:border-box; font-family:var(--font-mono);">
                  </div>
                  <div>
                    <label class="mh-label" for="hsFormStaticDns" style="margin-bottom:3px; display:block;">DNS (Optional)</label>
                    <input type="text" id="hsFormStaticDns" class="mh-input" placeholder="1.1.1.1" style="width:100%; box-sizing:border-box; font-family:var(--font-mono);">
                  </div>
                </div>
              </div>
            </div>
            <label style="display:flex; align-items:center; gap:7px; font-size:12px; color:var(--text-muted); margin-bottom:8px; cursor:pointer;">
              <input type="checkbox" id="hsFormHidden">
              <span>Hidden network (non-broadcast SSID)</span>
            </label>
            <label id="hsFormConnectNowWrap" style="display:flex; align-items:center; gap:7px; font-size:12.5px; color:var(--text-main); font-weight:600; margin-bottom:14px; cursor:pointer;">
              <input type="checkbox" id="hsFormConnectNow" checked style="width:15px; height:15px; accent-color:var(--mn-accent, #10b981);">
              <span>Connect automatically after saving</span>
            </label>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <button type="button" class="mn-btn mn-btn-danger" id="btnRemoveHotspotModal" style="display:none; padding:7px 12px;" onclick="removeHotspotFromModal()">Remove</button>
              <div style="display:flex; gap:8px; margin-left:auto;">
                <button type="button" class="mn-btn mn-btn-ghost" onclick="closeHotspotModal()">Cancel</button>
                <button type="button" class="mn-btn" id="btnSaveHotspotForm" onclick="saveWifiHotspotForm()" style="background:var(--mn-accent, #10b981); color:#ffffff; border-color:transparent; font-weight:700;">Save &amp; Connect</button>
              </div>
            </div>
          </div>
        </div>`;
      modal.addEventListener('click', (e) => { if (e.target === modal) closeHotspotModal(); });
      document.body.appendChild(modal);
      return modal;
    }

export function openHotspotModal(profile = null) {
      const modal = _ensureHotspotModal();
      const isEdit = !!(profile && profile.id);
      const titleEl = document.getElementById('hsModalTitle');
      const tabsWrap = document.getElementById('hsModalTabsWrap');
      const remBtn = document.getElementById('btnRemoveHotspotModal');
      const idEl = document.getElementById('hsFormId');
      const ssidEl = document.getElementById('hsFormSsid');
      const keyEl = document.getElementById('hsFormKey');
      const hintEl = document.getElementById('hsFormKeyHint');
      const noPassEl = document.getElementById('hsFormNoPass');
      const encEl = document.getElementById('hsFormEnc');
      const bandEl = document.getElementById('hsFormBand');
      const hidEl = document.getElementById('hsFormHidden');
      const ipModeEl = document.getElementById('hsFormIpMode');
      const sIpEl = document.getElementById('hsFormStaticIp');
      const sGwEl = document.getElementById('hsFormStaticGw');
      const sMaskEl = document.getElementById('hsFormStaticMask');
      const sDnsEl = document.getElementById('hsFormStaticDns');

      if (titleEl) titleEl.textContent = isEdit ? `Edit "${profile.ssid}"` : 'Add Hotspot';
      if (tabsWrap) tabsWrap.style.display = isEdit ? 'none' : 'block';
      if (remBtn) remBtn.style.display = isEdit ? 'inline-flex' : 'none';

      const isOpen = !!(profile && profile.encryption === 'none');
      if (idEl) idEl.value = isEdit ? profile.id : '';
      if (ssidEl) ssidEl.value = isEdit ? profile.ssid : '';
      if (keyEl) { keyEl.value = ''; keyEl.type = 'password'; }
      if (hintEl) hintEl.textContent = (isEdit && profile.has_password) ? '(leave blank to keep saved)' : '';
      if (encEl) encEl.value = isEdit ? (profile.encryption || 'psk2') : 'psk2';
      if (noPassEl) noPassEl.checked = isOpen;
      onHsFormNoPassToggle(isOpen);
      if (bandEl) bandEl.value = isEdit ? (profile.band || 'auto') : 'auto';
      if (hidEl) hidEl.checked = !!(isEdit && profile.hidden);

      const ipMode = (isEdit && profile.ip_mode === 'static') ? 'static' : 'dhcp';
      if (ipModeEl) ipModeEl.value = ipMode;
      if (sIpEl) sIpEl.value = (isEdit && profile.static_ip) || '';
      if (sGwEl) sGwEl.value = (isEdit && profile.static_gateway) || '';
      if (sMaskEl) sMaskEl.value = (isEdit && profile.static_netmask) || '255.255.255.0';
      if (sDnsEl) sDnsEl.value = (isEdit && profile.static_dns) || '';
      onHsFormIpModeChange(ipMode);

      const connNowWrap = document.getElementById('hsFormConnectNowWrap');
      const connNowEl = document.getElementById('hsFormConnectNow');
      const saveBtnEl = document.getElementById('btnSaveHotspotForm');
      if (connNowWrap) connNowWrap.style.display = isEdit ? 'none' : 'flex';
      if (connNowEl) {
        connNowEl.checked = !isEdit;
        connNowEl.onchange = () => {
          if (saveBtnEl) saveBtnEl.textContent = connNowEl.checked ? 'Save & Connect' : 'Save Hotspot';
        };
      }
      if (saveBtnEl) saveBtnEl.textContent = isEdit ? 'Save Changes' : 'Save & Connect';

      switchHsModalTab('manual');
      modal.style.display = 'flex';
      modal.classList.remove('closing');
      modal.classList.add('active');
      if (!isEdit) setTimeout(() => ssidEl?.focus(), 60);
    }

export function closeHotspotModal() {
      _stopHsQrCamera();
      const modal = document.getElementById('hsEditorModal');
      if (modal) {
        modal.classList.remove('active');
        modal.style.display = 'none';
      }
    }

export function switchHsModalTab(tab) {
      S._hsModalTab = (tab === 'scan' || tab === 'qr') ? tab : 'manual';
      if (S._hsModalTab !== 'qr') _stopHsQrCamera();
      document.getElementById('hsTabManualBtn')?.classList.toggle('is-active', S._hsModalTab === 'manual');
      document.getElementById('hsTabScanBtn')?.classList.toggle('is-active', S._hsModalTab === 'scan');
      document.getElementById('hsTabQrBtn')?.classList.toggle('is-active', S._hsModalTab === 'qr');
      const mPane = document.getElementById('hsModalManualPane');
      const sPane = document.getElementById('hsModalScanPane');
      const qPane = document.getElementById('hsModalQrPane');
      if (mPane) mPane.style.display = S._hsModalTab === 'manual' ? 'block' : 'none';
      if (sPane) sPane.style.display = S._hsModalTab === 'scan' ? 'block' : 'none';
      if (qPane) qPane.style.display = S._hsModalTab === 'qr' ? 'block' : 'none';
      if (S._hsModalTab === 'scan' && !S._hsModalScanCache.length) {
        scanHotspotsInModal();
      }
      if (S._hsModalTab === 'qr') _renderHsQrQueue();
    }

export async function scanHotspotsInModal() {
      const list = document.getElementById('hsModalScanList');
      const sub = document.getElementById('hsModalScanSub');
      const btn = document.getElementById('btnHsModalRescan');
      if (!list) return;
      if (btn) { btn.disabled = true; btn.textContent = 'Scanning...'; }
      if (sub) sub.textContent = 'Scanning nearby 2.4 GHz & 5 GHz Wi-Fi...';
      list.innerHTML = '<div style="font-size:12px; color:var(--text-dim); padding:18px; text-align:center;">Searching nearby Wi-Fi networks...</div>';
      try {
        const res = await apiFetch('/cgi-bin/wifi_scan?action=scan', { cache: 'no-store' });
        const data = await res.json();
        const nets = Array.isArray(data?.networks) ? data.networks : [];
        S._hsModalScanCache = nets;
        if (sub) sub.textContent = `Found ${nets.length} network${nets.length === 1 ? '' : 's'}`;
        if (!nets.length) {
          list.innerHTML = '<div style="font-size:12px; color:var(--text-dim); padding:18px; text-align:center;">No networks found. Tap Rescan to retry.</div>';
          return;
        }
        list.innerHTML = nets.map((n, i) => {
          const enc = String(n.encryption || 'open').toLowerCase();
          const isOpen = !enc || enc === 'none' || enc === 'open';
          const band = n.band || (Number(n.channel) >= 36 ? '5GHz' : '2.4GHz');
          const sigVal = n.signal_dbm !== undefined ? n.signal_dbm : n.signal;
          const sig = sigVal !== undefined && sigVal !== '' ? `${sigVal} dBm` : '';
          return `
            <div class="setting-row-item setting-clickable-row" onclick="pickScannedHotspot(${i})" style="padding:10px 14px;">
              <div class="setting-label-col" style="min-width:0; flex:1;">
                <span class="setting-label-bold" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${_escHs(n.ssid || '(Hidden)')}</span>
                <span class="setting-label-sub">${_escHs(band)} &middot; ${isOpen ? 'Open (No Password)' : 'Secured'} ${sig ? '&middot; ' + _escHs(sig) : ''}</span>
              </div>
              <span class="mn-pill mn-pill-mono mn-pill-neutral" style="font-size:10.5px;">Select</span>
            </div>`;
        }).join('');
      } catch (e) {
        if (sub) sub.textContent = 'Scan failed';
        list.innerHTML = `<div style="font-size:12px; color:#f87171; padding:16px; text-align:center;">Scan error: ${_escHs(e.message)}</div>`;
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Rescan'; }
      }
    }

export function pickScannedHotspot(idx) {
      const n = S._hsModalScanCache[idx];
      if (!n) return;
      const enc = String(n.encryption || '').toLowerCase();
      const isOpen = !enc || enc === 'none' || enc === 'open';
      const band = (n.band === '5GHz' || Number(n.channel) >= 36) ? '5GHz' : '2.4GHz';
      const ssidEl = document.getElementById('hsFormSsid');
      const noPassEl = document.getElementById('hsFormNoPass');
      const encEl = document.getElementById('hsFormEnc');
      const bandEl = document.getElementById('hsFormBand');
      const keyEl = document.getElementById('hsFormKey');
      if (ssidEl) ssidEl.value = n.ssid || '';
      if (bandEl) bandEl.value = band;
      if (noPassEl) noPassEl.checked = isOpen;
      if (encEl) encEl.value = isOpen ? 'none' : (enc.includes('sae') || enc.includes('wpa3') ? 'sae-mixed' : 'psk2');
      onHsFormNoPassToggle(isOpen);
      switchHsModalTab('manual');
      if (!isOpen) setTimeout(() => keyEl?.focus(), 60);
    }

export async function removeHotspotFromModal() {
      const id = (document.getElementById('hsFormId')?.value || '').trim();
      if (!id) return;
      await deleteWifiHotspot(id);
      closeHotspotModal();
    }

export function toggleHotspotAddForm(show, profile = null) {
      if (show) openHotspotModal(profile);
      else closeHotspotModal();
    }

export function editWifiHotspot(id) {
      const prof = S._wifiHotspotsCache.find(x => x.id === id);
      if (prof) openHotspotModal(prof);
    }

export async function saveWifiHotspotForm() {
      const id = (document.getElementById('hsFormId')?.value || '').trim();
      const ssid = (document.getElementById('hsFormSsid')?.value || '').trim();
      const noPass = !!document.getElementById('hsFormNoPass')?.checked;
      const key = noPass ? '' : (document.getElementById('hsFormKey')?.value || '');
      const encryption = noPass ? 'none' : (document.getElementById('hsFormEnc')?.value || 'psk2');
      const band = document.getElementById('hsFormBand')?.value || 'auto';
      const hidden = !!document.getElementById('hsFormHidden')?.checked;
      const ip_mode = document.getElementById('hsFormIpMode')?.value === 'static' ? 'static' : 'dhcp';
      const static_ip = (document.getElementById('hsFormStaticIp')?.value || '').trim();
      const static_gateway = (document.getElementById('hsFormStaticGw')?.value || '').trim();
      const static_netmask = (document.getElementById('hsFormStaticMask')?.value || '255.255.255.0').trim();
      const static_dns = (document.getElementById('hsFormStaticDns')?.value || '').trim();
      const btn = document.getElementById('btnSaveHotspotForm');

      if (!ssid || ssid.length > 32) { showToast('Enter a valid Wi-Fi SSID (1-32 chars)', 'error'); return; }
      if (!noPass && !id && (key.length < 8 || key.length > 64)) {
        showToast('Password must be 8-63 characters (or tick No Password)', 'error'); return;
      }
      if (!noPass && id && key.length > 0 && (key.length < 8 || key.length > 64)) {
        showToast('Password must be 8-63 characters', 'error'); return;
      }
      if (ip_mode === 'static' && (!static_ip || !static_gateway)) {
        showToast('Enter both Static IP and Gateway', 'error'); return;
      }

      if (btn) btn.disabled = true;
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save', id, ssid, key, encryption, band, hidden, ip_mode, static_ip, static_gateway, static_netmask, static_dns })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          const wantConnect = !id && !!document.getElementById('hsFormConnectNow')?.checked;
          const newProf = Array.isArray(data.profiles) ? data.profiles.find(p => p.ssid === ssid) : null;
          _renderWifiHotspots(data);
          toggleHotspotAddForm(false);
          if (wantConnect && newProf?.id) {
            await connectSavedHotspot(newProf.id, { fromAdd: true });
          } else {
            showToast(id ? `Updated "${ssid}"` : `Added "${ssid}"`, 'success');
          }
        } else {
          showToast(data?.message || 'Failed to save hotspot', 'error');
        }
      } catch (e) {
        showToast('Save hotspot error: ' + e.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

export async function saveCurrentWifiHotspot() {
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save_current' })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderWifiHotspots(data);
          showToast('Current Wi-Fi saved for auto-switch', 'success');
        } else {
          showToast(data?.message || 'No active Wi-Fi to save', 'warning');
        }
      } catch (e) {
        showToast('Save current error: ' + e.message, 'error');
      }
    }

export async function setHotspotAutoSwitch(enabled) {
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_auto_switch', enabled: !!enabled })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderWifiHotspots(data);
          showToast(enabled ? 'Auto-switch enabled' : 'Auto-switch paused', 'success', 1400);
        } else {
          showToast(data?.message || 'Failed to update setting', 'error');
        }
      } catch (e) {
        showToast('Auto-switch error: ' + e.message, 'error');
      }
    }

export async function toggleWifiHotspotEnabled(id, enabled) {
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle', id, enabled: !!enabled })
        });
        const data = await res.json();
        if (data && data.status === 'ok') _renderWifiHotspots(data);
        else showToast(data?.message || 'Update failed', 'error');
      } catch (e) {
        showToast('Update error: ' + e.message, 'error');
      }
    }

export async function moveWifiHotspot(id, dir) {
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'move', id, dir })
        });
        const data = await res.json();
        if (data && data.status === 'ok') _renderWifiHotspots(data);
        else showToast(data?.message || 'Reorder failed', 'error');
      } catch (e) {
        showToast('Reorder error: ' + e.message, 'error');
      }
    }

export async function deleteWifiHotspot(id) {
      const prof = S._wifiHotspotsCache.find(x => x.id === id);
      const ssid = prof?.ssid || id;
      if (!(await customConfirm(`Remove saved hotspot "${ssid}"?`, 'Delete Hotspot', 'Delete', true))) return;
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', id })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          _renderWifiHotspots(data);
          showToast(`Removed ${ssid}`, 'success');
        } else {
          showToast(data?.message || 'Delete failed', 'error');
        }
      } catch (e) {
        showToast('Delete error: ' + e.message, 'error');
      }
    }

export async function connectSavedHotspot(id, opts = {}) {
      const prof = S._wifiHotspotsCache.find(x => x.id === id);
      const ssid = prof?.ssid || 'hotspot';
      const curRole = S._opModeState?.mode || 'router';
      const targetMode = (window._opModeDetailRole === 'wisp' || curRole === 'wisp') ? 'wisp' : 'repeater';
      if (curRole !== targetMode && !opts?.fromAdd && typeof showOpModeSwitchPopup === 'function') {
        const ok = await showOpModeSwitchPopup(targetMode, curRole);
        if (!ok) return;
      }
      if (curRole !== targetMode && opts?.fromAdd && typeof showOpModeSwitchPopup === 'function') {
        const ok = await showOpModeSwitchPopup(targetMode, curRole);
        if (!ok) { showToast(`Saved "${ssid}"`, 'success'); return; }
      }
      openRepeaterConnectPopup(ssid, targetMode, '');
      updateRepeaterConnectPopup({ stage: `Checking if "${ssid}" is in range…`, pct: 18 });
      try {
        const res = await apiFetch('/cgi-bin/wifi_hotspots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'connect', id, target_mode: targetMode })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          updateRepeaterConnectPopup({
            hostname: data.hostname || '',
            stage: data.message || `Switching to "${ssid}" in ${getRoleDisplayLabel(targetMode)} mode…`,
            pct: 28
          });
          setTimeout(() => { fetchRepeaterStatus(1); loadWifiHotspots(); if (typeof refreshOperationModeBadge === 'function') refreshOperationModeBadge(); }, 2500);
          startRepeaterStatusPolling(ssid, targetMode);
        } else {
          updateRepeaterConnectPopup({
            title: 'Cannot Connect',
            stage: `"${ssid}" could not be reached right now.`,
            pct: 100,
            barColor: 'var(--mn-warn, #f59e0b)',
            error: data?.message || `"${ssid}" is not available right now`
          });
        }
      } catch (e) {
        updateRepeaterConnectPopup({
          title: 'Connection Error',
          stage: 'Failed to contact router.',
          pct: 100,
          barColor: 'var(--mn-bad, #ef4444)',
          error: 'Switch error: ' + e.message
        });
      }
    }

export function initWifiRepeater() {
  S.isScanningWifi = false;
  S._repeaterScanResults = [];
  S._repeaterProto = 'dhcp';
  S._isRepeaterScanning = false;
  S._repeaterEnabled = true;
  S._repeaterPollTimer = null;
  S._lastRepeaterNet = null;
  S._activeRepeaterUplink = { connected: false, ssid: '', bssid: '', device: '' };
  S._wifiHotspotsCache = [];
  S._wifiHotspotsMax = 10;
  document.addEventListener('click', (e) => {
        const wrap = document.getElementById('opModeMoreMenuWrap');
        if (wrap && !wrap.contains(e.target)) closeOpModeMoreMenu();
      });
  S._hsModalTab = 'manual';
  S._hsModalScanCache = [];
  S._hsQrStream = null;
  S._hsQrTimer = null;
  S._hsQrQueue = [];
}
