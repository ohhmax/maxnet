// MAXNET Router OS — USB WAN & Multi-Link Fleet
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { _safePopHistory, apiFetch } from './01-core-auth.js';
import { getValidationTypeForKey, onModalLiveValidate, switchUsbWanMainTab, switchUsbWanSubTab, validateApIpModalInputs, validateStaticLeaseModalInputs } from './02-settings-shell.js';
import { closeModalOverlay, openModalOverlay } from './05-topology.js';
import { showToast } from './18-firmware-backup.js';
import { copyTextToClipboard, escapeHtml } from './21-wifi-radar-webui.js';

export function triggerModalInitialValidation(key) {
      setTimeout(() => {
        const bodyEl = document.getElementById('settingModalBody');
        if (!bodyEl) return;

        if (key === 'ap_ip_config') {
          ['modalApStaticIp', 'modalApStaticMask', 'modalApStaticGw', 'modalApStaticDns'].forEach(id => {
            const el = document.getElementById(id);
            if (el && !el.dataset.mnValidated) {
              el.dataset.mnValidated = '1';
              el.addEventListener('input', validateApIpModalInputs);
            }
          });
          validateApIpModalInputs();
          return;
        }

        const vType = getValidationTypeForKey(key);
        const isLeaseModal = key === 'add_static_lease' || key === 'edit_static_lease';
        const needsMsgBar = vType !== 'text' || isLeaseModal;
        if (needsMsgBar && !document.getElementById('modalInputValidationMsg')) {
          const msgDiv = document.createElement('div');
          msgDiv.id = 'modalInputValidationMsg';
          msgDiv.style.cssText = 'font-size:11px; font-family:var(--font-mono); min-height:18px; margin-top:4px;';
          bodyEl.appendChild(msgDiv);
        }

        if (isLeaseModal) {
          ['modalInput_lease_mac', 'modalInput_lease_ip'].forEach(id => {
            const el = document.getElementById(id);
            if (el && !el.dataset.mnValidated) {
              el.dataset.mnValidated = '1';
              el.addEventListener('input', validateStaticLeaseModalInputs);
            }
          });
          validateStaticLeaseModalInputs();
          return;
        }

        if (vType === 'text') return;
        const inp = bodyEl.querySelector('input.mh-input');
        if (inp && !inp.dataset.mnValidated) {
          inp.dataset.mnValidated = '1';
          inp.addEventListener('input', () => onModalLiveValidate(inp, key));
          inp.addEventListener('keyup', () => onModalLiveValidate(inp, key));
        }
        if (inp) onModalLiveValidate(inp, key);
      }, 60);
    }

export function fmtUptimeShort(sec) {
      sec = Number(sec) || 0;
      if (sec <= 0) return '0s';
      const d = Math.floor(sec / 86400);
      const h = Math.floor((sec % 86400) / 3600);
      const m = Math.floor((sec % 3600) / 60);
      if (d > 0) return `${d}d ${h}h`;
      if (h > 0) return `${h}h ${m}m`;
      if (m > 0) return `${m}m`;
      return `${Math.floor(sec)}s`;
    }

export async function loadUsbWanConfig(opts = {}) {
      const silent = !!(opts && opts.silent);
      if (silent && S._usbWanWatchBusy) return;
      if (silent) S._usbWanWatchBusy = true;
      try {
        const res = await apiFetch('/cgi-bin/usb_wan?action=status', { cache: 'no-store', noDedup: true });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        S._cachedUsbWanData = data;
        const lb = data.load_balancing || {};
        const rec = data.recovery_state || {};

        let devList = Array.isArray(data.devices) ? data.devices.slice() : [];
        // Only fall back to dashboard cache when CGI response lacks a devices array (avoid resurrecting unplugged devices)
        if (!Array.isArray(data.devices) && window._lastDataCache) {
          const cacheDevs = Array.isArray(window._lastDataCache.usb_devices) ? window._lastDataCache.usb_devices : [];
          const netModems = cacheDevs.filter(u => u && !u.has_storage && u.device_type !== 'storage' && u.device_type !== 'pendrive' && u.device_type !== 'ssd');
          if (netModems.length > 0) {
            devList = netModems.map((u, idx) => ({
              id: u.net_interface || `usb${idx}`,
              name: u.net_interface || `usb${idx}`,
              interface: u.net_interface || `usb${idx}`,
              ip: u.dhcp_ip || u.ip || u.virtual_ip || window._lastDataCache?.network?.wan_ip || '--',
              weight: 100,
              metric: 100 + idx * 10,
              speed: u.standard || (u.speed_mbps >= 5000 ? 'USB 3.0' : 'USB 2.0'),
              link_speed_mbps: Number(u.link_speed_mbps || 0),
              present: true,
              status: 'connected'
            }));
          } else if (window._lastDataCache?.network?.uplink?.mode === 'usb_tether' && window._lastDataCache?.network?.uplink?.connected) {
            const up = window._lastDataCache.network.uplink;
            devList = [{
              id: up.iface || 'usb0',
              name: up.iface || 'usb0',
              interface: up.iface || 'usb0',
              ip: window._lastDataCache?.network?.wan_ip || up.ip || '--',
              weight: 100,
              metric: 100,
              speed: up.speed_mbps >= 5000 ? 'USB 3.0' : 'USB 2.0',
              link_speed_mbps: Number(up.speed_mbps || 0),
              present: true,
              status: 'connected'
            }];
          }
        }
        // Detect real-time USB device attach / detach transitions
        const nextPresenceMap = {};
        devList.forEach(d => {
          if (!d || !d.id) return;
          nextPresenceMap[d.id] = {
            present: !!d.present,
            label: d.interface || d.id,
            proto: (d.protocol && d.protocol !== 'Disconnected') ? d.protocol : ''
          };
        });
        let presenceChanged = false;
        if (S._usbWanPrevPresenceMap && typeof showToast === 'function') {
          const prevMap = S._usbWanPrevPresenceMap;
          const allIds = new Set([...Object.keys(prevMap), ...Object.keys(nextPresenceMap)]);
          allIds.forEach(id => {
            const was = !!(prevMap[id] && prevMap[id].present);
            const now = !!(nextPresenceMap[id] && nextPresenceMap[id].present);
            if (!was && now) {
              presenceChanged = true;
              const info = nextPresenceMap[id];
              showToast(`USB device connected: ${info.label}${info.proto ? ' (' + info.proto + ')' : ''}`, 'success');
            } else if (was && !now) {
              presenceChanged = true;
              const label = (nextPresenceMap[id] && nextPresenceMap[id].label) || (prevMap[id] && prevMap[id].label) || id;
              showToast(`USB device disconnected: ${label}`, 'warning');
            }
          });
        }
        S._usbWanPrevPresenceMap = nextPresenceMap;
        if (presenceChanged && typeof window.loadUsbVbusStatus === 'function') {
          window.loadUsbVbusStatus();
        }
        // Persist normalized device list so detail view & back navigation never revert to offline!
        S._cachedUsbWanData.devices = devList;
        window._lastUsbDevList = devList;

        const globalBadge = document.getElementById('usbWanGlobalBadge');
        const activeDevs = devList.filter(d => d && d.present && (d.status === 'connected' || d.status === 'degraded'));
        const activeCount = lb.active_count || activeDevs.length || 0;
        if (globalBadge) {
          globalBadge.textContent = activeDevs.length > 0 ? `${activeDevs.length} CONNECTED` : 'STANDBY';
          globalBadge.className = 'card-badge';
          globalBadge.style.background = activeDevs.length > 0 ? 'rgba(16,185,129,0.14)' : 'var(--card-inner)';
          globalBadge.style.color = activeDevs.length > 0 ? 'var(--mn-accent, #10b981)' : 'var(--text-dim)';
          globalBadge.style.borderColor = activeDevs.length > 0 ? 'rgba(16,185,129,0.32)' : 'var(--border-main)';
        }

        if (typeof syncUsbLbRadioUI === 'function') {
          syncUsbLbRadioUI(String(lb.mode || 'failover').toLowerCase(), activeCount);
        }
        if (typeof renderWanPrioritiesAndPins === 'function') {
          renderWanPrioritiesAndPins(data.wan_priorities || [], data.device_pins || []);
        }

        const wdToggle = document.getElementById('usbWatchdogToggle');
        const wdVal = document.getElementById('usbWatchdogVal');
        if (wdToggle) {
          wdToggle.checked = !!lb.watchdog;
          if (wdVal) wdVal.textContent = wdToggle.checked
            ? 'Automatically monitors link health & triggers failover'
            : 'Paused \u2022 Manual link recovery only';
        }

        const ptVal = document.getElementById('usbPingTargetVal');
        if (ptVal) {
          const v4t = String(lb.ping_targets_v4 || lb.ping_target || '1.1.1.1 8.8.8.8').trim().replace(/\s+/g, ', ');
          const v6t = String(lb.ping_targets_v6 || '').trim();
          ptVal.textContent = v6t ? `ICMP v4: ${v4t} \u2022 v6 ready` : `ICMP: ${v4t}`;
        }

        const thVal = document.getElementById('usbThresholdsVal');
        if (thVal) {
          thVal.textContent = `Fail ${lb.fail_threshold || 2} / Recover ${lb.recover_threshold || 2} \u2022 Cooldown ${lb.cooldown_sec || 45}s \u2022 Grace ${lb.grace_sec || 20}s`;
        }

        const piVal = document.getElementById('usbPingIntervalVal');
        if (piVal) piVal.textContent = `${lb.ping_interval || 15} Seconds`;

        const dnsVal = document.getElementById('usbDnsOverrideVal');
        if (dnsVal) {
          const dStr = lb.dns_override || 'Auto (Carrier Peer DNS)';
          dnsVal.textContent = lb.dns_strict ? `${dStr} \u2022 Strict Leak Guard` : dStr;
        }

        const arToggle = document.getElementById('usbAutoReconnectToggle');
        const arVal = document.getElementById('usbAutoReconnectVal');
        if (arToggle) {
          arToggle.checked = !!lb.auto_reconnect;
          if (arVal) arVal.textContent = arToggle.checked
            ? 'Automatically re-arms USB tethering if phone disconnects'
            : 'Disabled \u2022 Manual tethering activation on phone';
        }

        const recVal = document.getElementById('usbRecoveryStatusVal');
        if (recVal) {
          if (rec.loop_guard_active) {
            recVal.textContent = `Cooldown Guard Active \u2022 Last: ${rec.last_recovery_action || '--'} (${rec.last_recovery_reason || 'repeated failures'})`;
          } else if (rec.last_recovery_action && rec.last_recovery_action !== 'none') {
            const ago = rec.last_recovery_ts ? `${fmtUptimeShort(Math.max(0, Math.floor(Date.now()/1000) - rec.last_recovery_ts))} ago` : '';
            recVal.textContent = `Last recovery: ${rec.last_recovery_action}${ago ? ' (' + ago + ')' : ''} \u2022 ${rec.last_recovery_reason || 'OK'}`;
          } else if (rec.last_error) {
            recVal.textContent = `Notice: ${rec.last_error}`;
          } else {
            recVal.textContent = 'Healthy \u2022 No recent recoveries';
          }
        }

        const primaryDev = devList.find(d => d && d.present && d.id === window._currentUsbWanDeviceDetail)
          || devList.find(d => d && d.present)
          || null;
        const confProto = String(lb.tether_proto || 'auto').toLowerCase();
        const runDrv = String((primaryDev && primaryDev.driver) || (rec && rec.active_driver) || '').toLowerCase();
        const runProtoKey = runDrv === 'cdc_ncm' ? 'ncm' : (runDrv === 'rndis_host' ? 'rndis' : (runDrv === 'cdc_ether' ? 'ecm' : ''));
        const runProtoLabel = (primaryDev && primaryDev.protocol && primaryDev.protocol !== 'Disconnected')
          ? primaryDev.protocol
          : (rec && rec.active_protocol && rec.active_protocol !== 'Disconnected' ? rec.active_protocol : '');

        if (typeof syncUsbProtoRadioUI === 'function') {
          syncUsbProtoRadioUI(confProto, runProtoKey, runProtoLabel);
        }

        if (typeof updateUsbWanOverviewCard === 'function') {
          updateUsbWanOverviewCard(primaryDev, devList, runProtoLabel);
        }
        const activeInSettings = (() => {
          const setCont = document.getElementById('usbWanDeviceSettingsContainer');
          return !!(setCont && document.activeElement && setCont.contains(document.activeElement));
        })();
        renderUsbWanDevices(devList, { skipSettingsRender: silent && (!!window._expandedUsbDevId || activeInSettings) });
      } catch (e) {
        if (!silent) console.warn('loadUsbWanConfig error:', e);
      } finally {
        if (silent) S._usbWanWatchBusy = false;
      }
    }

export function startUsbWanLiveWatch() {
      stopUsbWanLiveWatch();
      S._usbWanWatchTimer = setInterval(() => {
        if (window._currentSettingPage !== 'acc-usb-wan') {
          stopUsbWanLiveWatch();
          return;
        }
        if (document.hidden) return;
        loadUsbWanConfig({ silent: true });
      }, 2500);
    }

export function stopUsbWanLiveWatch() {
      if (S._usbWanWatchTimer) {
        clearInterval(S._usbWanWatchTimer);
        S._usbWanWatchTimer = null;
      }
      S._usbWanWatchBusy = false;
    }

export function setUsbProtoSelectorExpanded(expanded) {
      S._usbProtoExpanded = !!expanded;
      const row = document.getElementById('usbProtoToggleRow');
      const wrap = document.getElementById('usbProtoGroupWrap');
      if (row) row.setAttribute('aria-expanded', S._usbProtoExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._usbProtoExpanded);
    }

export function toggleUsbProtoSelector() {
      setUsbProtoSelectorExpanded(!S._usbProtoExpanded);
    }

export function syncUsbProtoRadioUI(confProto, runProtoKey, runProtoLabel) {
      const protoMap = {
        auto: 'usbProtoBtnAuto',
        ncm: 'usbProtoBtnNcm',
        rndis: 'usbProtoBtnRndis',
        ecm: 'usbProtoBtnEcm'
      };
      const protoLabels = {
        auto: 'Auto (Default)',
        ncm: 'CDC-NCM',
        rndis: 'RNDIS',
        ecm: 'CDC-ECM'
      };
      const sumEl = document.getElementById('usbTetherProtoVal');
      if (sumEl) {
        const base = protoLabels[confProto] || 'Auto (Default)';
        const actPart = runProtoLabel
          ? (confProto === 'auto' ? ` \u2022 Active: ${runProtoLabel}` : ' \u2022 Active')
          : '';
        sumEl.textContent = `${base}${actPart} \u2022 Tap to change`;
      }
      Object.entries(protoMap).forEach(([key, btnId]) => {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        const isSelected = confProto === key;
        btn.classList.toggle('active', isSelected);
        btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
        const activeBadge = btn.querySelector('.usbproto-active-badge');
        if (activeBadge) activeBadge.style.display = isSelected ? 'inline-flex' : 'none';
      });
    }

export async function selectUsbTetherProto(proto) {
      const target = ['auto', 'ncm', 'rndis', 'ecm'].includes(proto) ? proto : 'auto';
      if (!S._cachedUsbWanData) S._cachedUsbWanData = { load_balancing: {}, devices: [] };
      S._cachedUsbWanData.load_balancing = S._cachedUsbWanData.load_balancing || {};
      S._cachedUsbWanData.load_balancing.tether_proto = target;
      syncUsbProtoRadioUI(target, '', '');
      setUsbProtoSelectorExpanded(false);
      await saveUsbWanConfig();
    }

export function setUsbLbSelectorExpanded(expanded) {
      S._usbLbExpanded = !!expanded;
      const row = document.getElementById('usbLbToggleRow');
      const wrap = document.getElementById('usbLbGroupWrap');
      if (row) row.setAttribute('aria-expanded', S._usbLbExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._usbLbExpanded);
    }

export function toggleUsbLbSelector() {
      setUsbLbSelectorExpanded(!S._usbLbExpanded);
    }

export function syncUsbLbRadioUI(mode, activeCount) {
      const m = ['balanced', 'failover', 'broadcast'].includes(mode) ? mode : 'failover';
      const map = { balanced: 'usbLbBtnBalanced', failover: 'usbLbBtnFailover', broadcast: 'usbLbBtnBroadcast' };
      const lbVal = document.getElementById('usbLbModeVal');
      if (lbVal) {
        if (m === 'failover') lbVal.textContent = 'Active Failover (Strict Priority)';
        else if (m === 'broadcast') lbVal.textContent = 'Broadcast Duplication';
        else lbVal.textContent = activeCount > 1 ? 'Balanced (Split IPs) \u2022 Multi-WAN' : 'Balanced (Split IPs)';
      }
      Object.entries(map).forEach(([k, id]) => {
        const btn = document.getElementById(id);
        if (!btn) return;
        const active = k === m;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

export function renderWanPrioritiesAndPins(wanPrios, pins) {
      const pCont = document.getElementById('wanPriorityListContainer');
      if (pCont) {
        const list = (Array.isArray(wanPrios) && wanPrios.length > 0 ? wanPrios.slice() : [
          { id: 'wan', label: 'Ethernet WAN (wan)', priority: 1, metric: 10, ip: '--', present: false },
          { id: 'usb0', label: 'USB WAN 1 (usb0)', priority: 2, metric: 20, ip: '--', present: false },
          { id: 'usb1', label: 'USB WAN 2 (usb1)', priority: 3, metric: 30, ip: '--', present: false }
        ]).sort((a, b) => Number(a.priority || 9) - Number(b.priority || 9));
        pCont.innerHTML = list.map(w => {
          const curP = Number(w.priority || 1);
          const sub = `${w.present ? (w.ip && w.ip !== '--' ? w.ip : 'Connected') : 'Standby'} \u2022 Metric ${curP * 10}`;
          const opts = [1, 2, 3, 4, 5].map(n => `<option value="${n}" ${n === curP ? 'selected' : ''}>Priority ${n}</option>`).join('');
          return `
            <div class="setting-row-item">
              <div class="setting-label-col">
                <span class="setting-label-bold">${escapeHtml(w.label || w.id)}</span>
                <span class="setting-label-sub">${escapeHtml(sub)}</span>
              </div>
              <select class="mn-kern-select" data-wan-id="${escapeHtml(w.id)}" onchange="saveWanPriority(this.dataset.wanId, Number(this.value))">${opts}</select>
            </div>
          `;
        }).join('');
      }

      const sel = document.getElementById('wanPinClientSel');
      if (sel) {
        const prevVal = sel.value;
        const devs = (S.cachedClients || []).filter(c => c && (c.ip || c.mac));
        const optHtml = ['<option value="">Select Device</option>'].concat(
          devs.map(c => {
            const label = `${c.hostname || c.name || c.ip || c.mac} (${c.ip || c.mac})`;
            const val = `${c.ip || ''}|${c.mac || ''}|${String(c.hostname || c.name || '').replace(/\|/g, ' ')}`;
            return `<option value="${escapeHtml(val)}">${escapeHtml(label)}</option>`;
          })
        );
        sel.innerHTML = optHtml.join('');
        if (prevVal) sel.value = prevVal;
      }

      const pinCont = document.getElementById('wanPinListContainer');
      if (pinCont) {
        const plist = Array.isArray(pins) ? pins : [];
        if (plist.length === 0) {
          pinCont.innerHTML = `<div class="setting-row-item"><span class="setting-label-sub">No manual overrides &bull; All devices follow WAN Priority 1</span></div>`;
        } else {
          pinCont.innerHTML = plist.map(p => `
            <div class="setting-row-item">
              <div class="setting-label-col">
                <span class="setting-label-bold">${escapeHtml(p.name || p.ip || p.mac)}</span>
                <span class="setting-label-sub">${escapeHtml(p.ip || p.mac)} &rarr; ${escapeHtml(String(p.wan || 'auto').toUpperCase())}</span>
              </div>
              <button type="button" class="mh-btn btn-ghost" data-pin-id="${escapeHtml(p.id)}" onclick="removeDeviceWanPin(this.dataset.pinId)" style="font-size:11px; padding:5px 10px;">Remove</button>
            </div>
          `).join('');
        }
      }
    }

export async function saveWanPriority(wanId, prio) {
      if (!wanId || !Number.isFinite(prio)) return;
      if (!S._cachedUsbWanData) S._cachedUsbWanData = { load_balancing: {}, devices: [], wan_priorities: [] };
      const curList = Array.isArray(S._cachedUsbWanData.wan_priorities) ? S._cachedUsbWanData.wan_priorities.slice() : [];
      const found = curList.find(x => x.id === wanId);
      if (found) found.priority = prio;
      else curList.push({ id: wanId, priority: prio });
      S._cachedUsbWanData.wan_priorities = curList;
      await saveUsbWanConfig();
    }

export async function assignDeviceWanPin() {
      const sel = document.getElementById('wanPinClientSel');
      const tgt = document.getElementById('wanPinTargetSel');
      if (!sel || !sel.value) {
        showToast('Select a LAN device first', 'error');
        return;
      }
      const [ip, mac, name] = sel.value.split('|');
      const wan = (tgt && tgt.value) || 'auto';
      try {
        const res = await apiFetch('/cgi-bin/usb_wan?action=set_pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ip: ip || '', mac: mac || '', name: name || '', wan })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast(data.message || 'Device WAN assignment saved', 'success');
          loadUsbWanConfig();
        } else {
          showToast((data && data.message) || 'Failed to assign WAN', 'error');
        }
      } catch (e) {
        showToast('Error assigning WAN: ' + e.message, 'error');
      }
    }

export async function removeDeviceWanPin(pinId) {
      if (!pinId) return;
      try {
        const res = await apiFetch('/cgi-bin/usb_wan?action=delete_pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: pinId })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast('Device returned to Priority routing', 'success');
          loadUsbWanConfig();
        } else {
          showToast((data && data.message) || 'Failed to remove pin', 'error');
        }
      } catch (e) {
        showToast('Error removing pin: ' + e.message, 'error');
      }
    }

export async function selectUsbLbMode(mode) {
      const target = ['balanced', 'failover', 'broadcast'].includes(mode) ? mode : 'failover';
      if (!S._cachedUsbWanData) S._cachedUsbWanData = { load_balancing: {}, devices: [] };
      S._cachedUsbWanData.load_balancing = S._cachedUsbWanData.load_balancing || {};
      S._cachedUsbWanData.load_balancing.mode = target;
      syncUsbLbRadioUI(target, (S._cachedUsbWanData.devices || []).filter(d => d && d.present && d.status === 'connected').length);
      setUsbLbSelectorExpanded(false);
      await saveUsbWanConfig();
    }

export function getUsbRoleLabel(dev, allPresent) {
      const sorted = (allPresent || []).slice().sort((a, b) => (Number(a.metric || 100) - Number(b.metric || 100)) || String(a.interface || a.id).localeCompare(String(b.interface || b.id)));
      const idx = sorted.findIndex(x => x && x.id === dev.id);
      return idx === 0 ? 'Primary' : 'Secondary';
    }

export function getUsbShortLabel(dev) {
      if (!dev) return 'usb0';
      return String(dev.interface || dev.id || 'usb0');
    }

export function openUsbWanDeviceDetail(devId, pushHistory = true, defaultTab = 'overview') {
      if (!devId || devId === 'all') {
        closeUsbWanDeviceDetail(false);
        if (typeof switchUsbWanMainTab === 'function') switchUsbWanMainTab(defaultTab === 'settings' ? 'settings' : 'devices');
        return;
      }
      const target = devId;
      window._currentUsbWanDeviceDetail = target;
      const listView = document.getElementById('usbWanListView');
      const detailView = document.getElementById('usbWanDetailView');
      if (listView) listView.style.display = 'none';
      if (detailView) detailView.style.display = 'flex';
      if (typeof switchUsbWanSubTab === 'function') switchUsbWanSubTab(defaultTab === 'settings' ? 'settings' : 'overview');

      const devs = (window._cachedUsbWanData && Array.isArray(window._cachedUsbWanData.devices) && window._cachedUsbWanData.devices.length > 0)
        ? window._cachedUsbWanData.devices
        : (Array.isArray(window._lastUsbDevList) ? window._lastUsbDevList : []);
      const dev = devs.find(d => d && (d.id === target || d.interface === target)) || null;
      // Keep Device Tuning folded by default when opening device detail
      window._expandedUsbDevId = null;

      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) {
        navTitle.textContent = dev ? getUsbShortLabel(dev) : target;
      }

      const protoLbl = (dev && dev.protocol && dev.protocol !== 'Disconnected') ? dev.protocol : '';
      if (typeof updateUsbWanOverviewCard === 'function') updateUsbWanOverviewCard(dev, devs, protoLbl);
      renderUsbWanDevices(devs);

      if (pushHistory) {
        try {
          history.pushState({ tab: 'settings', page: 'usb-wan-detail', usbdev: target }, '', '#setting=acc-usb-wan&usbdev=' + encodeURIComponent(target));
        } catch (e) {}
      }
    }

export function closeUsbWanDeviceDetail(triggerHistoryBack = true) {
      if (typeof stopUsbLivePing === 'function') stopUsbLivePing();
      window._currentUsbWanDeviceDetail = null;
      const listView = document.getElementById('usbWanListView');
      const detailView = document.getElementById('usbWanDetailView');
      if (detailView) detailView.style.display = 'none';
      if (listView) listView.style.display = 'flex';
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle && window._currentSettingPage === 'acc-usb-wan') {
        navTitle.textContent = 'USB Tethering';
      }
      if (triggerHistoryBack && (window.location.hash || '').includes('&usbdev=')) {
        _safePopHistory(['usb-wan-detail'], '#setting=acc-usb-wan', { tab: 'settings', page: 'setting-detail', settingId: 'acc-usb-wan' });
      }
    }

export function formatUsbLinkSpeed(dev) {
      if (!dev) return { primary: '--', sub: 'Offline' };
      const ls = Number(dev.link_speed_mbps || 0);
      const busRaw = String(dev.speed || '');
      const busTag = busRaw.replace(/\s*\([^)]*\)/g, '').trim() || 'USB';
      const fmtRate = (m) => (m >= 1000 ? `${+(m / 1000).toFixed(2)} Gbps` : `${Math.round(m)} Mbps`);
      if (ls > 0) {
        return { primary: fmtRate(ls), sub: busTag };
      }
      return { primary: busTag, sub: 'Link Up' };
    }

export function applyUsbLivePingUI(ms, online) {
      const el = document.getElementById('usbLivePingVal');
      const subEl = document.getElementById('usbCardDevSub');
      const dotEl = document.getElementById('usbCardStatusDot');
      const icoEl = document.getElementById('usbCardDevIcon');
      if (!el) return;
      if (online && Number(ms) > 0) {
        const v = Math.round(Number(ms));
        el.textContent = `${v} ms`;
        el.className = `usb-live-ping ${v < 60 ? 'is-good' : (v <= 150 ? 'is-warn' : 'is-bad')}`;
        if (subEl) subEl.textContent = 'Internet is online';
        if (dotEl) dotEl.className = 'usb-ico-dot is-online';
        if (icoEl) icoEl.style.color = '#10b981';
      } else if (online === false) {
        el.textContent = '--';
        el.className = 'usb-live-ping';
      }
    }

export async function pollUsbLivePingOnce(iface) {
      if (S._usbLivePingBusy || document.hidden || !iface || iface === 'all') return;
      if (window._currentSettingPage !== 'acc-usb-wan' || window._currentUsbWanDeviceDetail !== iface || window._usbWanSubTab !== 'overview') {
        stopUsbLivePing();
        return;
      }
      S._usbLivePingBusy = true;
      try {
        const res = await apiFetch(`/cgi-bin/usb_wan?action=ping&iface=${encodeURIComponent(iface)}`, { cache: 'no-store', noDedup: true });
        if (!res.ok) return;
        const d = await res.json();
        if (d && d.online && Number(d.latency_ms) > 0) {
          applyUsbLivePingUI(d.latency_ms, true);
        } else {
          const el = document.getElementById('usbLivePingVal');
          if (el) { el.textContent = 'Timeout'; el.className = 'usb-live-ping is-bad'; }
        }
      } catch (e) {
      } finally {
        S._usbLivePingBusy = false;
      }
    }

export function startUsbLivePing(iface) {
      stopUsbLivePing();
      if (!iface || iface === 'all') return;
      pollUsbLivePingOnce(iface);
      S._usbLivePingTimer = setInterval(() => pollUsbLivePingOnce(iface), 3000);
    }

export function stopUsbLivePing() {
      if (S._usbLivePingTimer) {
        clearInterval(S._usbLivePingTimer);
        S._usbLivePingTimer = null;
      }
      S._usbLivePingBusy = false;
    }

export function copyUsbOvField(el, label) {
      const val = el && el.getAttribute('data-copy');
      if (!val || val === '--' || val === 'Not assigned') return;
      copyTextToClipboard(val, `${label} copied`);
    }

export function updateUsbWanOverviewCard(dev, allDevs, runProtoLabel) {
      const devList = Array.isArray(allDevs) ? allDevs : [];
      const activeOnlineCount = devList.filter(d => d && d.present && d.status === 'connected').length;

      const subEl = document.getElementById('usbCardDevSub');
      const icoEl = document.getElementById('usbCardDevIcon');
      const dotEl = document.getElementById('usbCardStatusDot');
      const pingEl = document.getElementById('usbLivePingVal');
      const spVal = document.getElementById('usbCardSpeedVal');
      const v4Val = document.getElementById('usbCardIpv4Val');
      const gwVal = document.getElementById('usbCardGwVal');
      const prVal = document.getElementById('usbCardProtoVal');
      const upVal = document.getElementById('usbCardUptimeVal');
      const infoV6 = document.getElementById('usbInfoIpv6Val');
      const infoLink = document.getElementById('usbInfoLinkVal');
      const copyV4Row = document.getElementById('usbCopyIpv4Row');
      const copyGwRow = document.getElementById('usbCopyGwRow');
      const copyV6Row = document.getElementById('usbCopyIpv6Row');
      const copyHwRow = document.getElementById('usbCopyHwRow');

      if (!dev || !dev.present) {
        if (subEl) subEl.textContent = 'Internet is offline';
        if (icoEl) icoEl.style.color = '#64748b';
        if (dotEl) dotEl.className = 'usb-ico-dot is-offline';
        if (pingEl) { pingEl.textContent = '--'; pingEl.className = 'usb-live-ping'; }
        [spVal, v4Val, gwVal, prVal, upVal].forEach(el => { if (el) el.textContent = '--'; });
        if (infoV6) infoV6.textContent = 'Not assigned';
        if (infoLink) infoLink.textContent = 'Not connected';
        [copyV4Row, copyGwRow, copyV6Row, copyHwRow].forEach(r => { if (r) r.setAttribute('data-copy', ''); });
        return;
      }

      const isConn = dev.status === 'connected' || dev.status === 'degraded';
      const isDeg = dev.health_state === 'DOWN' || dev.status === 'degraded';
      const protoTxt = runProtoLabel || (dev.protocol && dev.protocol !== 'Disconnected' ? dev.protocol : '') || dev.driver || 'USB';
      const cfgW = Number(dev.weight || 50);
      const effW = (activeOnlineCount === 1 && dev.status === 'connected') ? 100 : Number(dev.effective_weight || cfgW);
      const latNum = Number(dev.latency_ms || 0);
      const upSec = Number(dev.uptime_sec || 0);

      if (subEl) subEl.textContent = isDeg ? 'Internet is degraded' : (isConn ? 'Internet is online' : 'Internet is offline');
      if (icoEl) icoEl.style.color = isDeg ? '#f59e0b' : (isConn ? '#10b981' : '#64748b');
      if (dotEl) dotEl.className = `usb-ico-dot ${isDeg ? 'is-degraded' : (isConn ? 'is-online' : 'is-offline')}`;

      if (latNum > 0) {
        applyUsbLivePingUI(latNum, true);
      } else if (pingEl) {
        pingEl.textContent = isConn ? '...' : '--';
        pingEl.className = 'usb-live-ping';
      }

      const ip4 = (dev.ip && dev.ip !== '--') ? dev.ip : '';
      const gw4 = (dev.gw && dev.gw !== '--') ? dev.gw : '';
      const ip6 = (dev.ipv6_addr && dev.ipv6_addr !== '--') ? dev.ipv6_addr : '';

      if (v4Val) v4Val.textContent = ip4 || (dev.ipv4_up ? 'Assigned' : 'Not assigned');
      if (copyV4Row) copyV4Row.setAttribute('data-copy', ip4);

      if (gwVal) gwVal.textContent = gw4 || 'Not assigned';
      if (copyGwRow) copyGwRow.setAttribute('data-copy', gw4);

      if (infoV6) infoV6.textContent = ip6 || (dev.ipv6_up ? 'Prefix active' : 'Not assigned');
      if (copyV6Row) copyV6Row.setAttribute('data-copy', ip6);

      const spd = formatUsbLinkSpeed(dev);
      if (spVal) spVal.textContent = spd.sub && spd.sub !== 'Link Up' ? `${spd.primary} \u2022 ${spd.sub}` : spd.primary;

      if (prVal) prVal.textContent = `${protoTxt} \u2022 ${dev.driver || '--'} \u2022 DHCP ${dev.dhcp_status || 'none'}`;

      const upTxt = upSec > 0 && typeof fmtUptimeShort === 'function' ? fmtUptimeShort(upSec) : (isConn ? 'Active' : '--');
      if (upVal) upVal.textContent = `${upTxt} \u2022 Wt ${cfgW}% \u2022 Eff ${effW}%`;

      const vp = dev.vid_pid ? `${dev.vid_pid}` : '';
      if (infoLink) infoLink.textContent = `${vp ? vp + ' \u2022 ' : ''}Metric ${dev.metric || 100} \u2022 MTU ${dev.mtu || 1400}`;
      if (copyHwRow) copyHwRow.setAttribute('data-copy', vp);
    }

export function toggleUsbDeviceSettings(devId) {
      if (!devId) return;
      const next = (window._expandedUsbDevId === devId) ? null : devId;
      window._expandedUsbDevId = next;
      const setCont = document.getElementById('usbWanDeviceSettingsContainer');
      if (!setCont) return;
      setCont.querySelectorAll('.usb-dev-toggle-row').forEach(row => {
        const isOpen = row.getAttribute('data-usb-id') === next;
        row.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
      setCont.querySelectorAll('.usb-dev-expand-panel').forEach(panel => {
        const isOpen = panel.getAttribute('data-usb-id') === next;
        panel.classList.toggle('is-open', isOpen);
      });
    }

export async function saveUsbDeviceInline(devId, btn) {
      if (!S._cachedUsbWanData || !devId) return;
      const dev = (S._cachedUsbWanData.devices || []).find(d => d.id === devId);
      if (!dev) return;
      const safeId = String(devId).replace(/[^a-zA-Z0-9_-]/g, '_');
      const wRaw = parseInt(document.getElementById(`usbInlineWeight_${safeId}`)?.value, 10);
      const mRaw = parseInt(document.getElementById(`usbInlineMetric_${safeId}`)?.value, 10);
      const mtuRaw = parseInt(document.getElementById(`usbInlineMtu_${safeId}`)?.value, 10);
      const w = Number.isFinite(wRaw) ? Math.min(100, Math.max(1, wRaw)) : 50;
      const m = Number.isFinite(mRaw) ? Math.min(999, Math.max(1, mRaw)) : 100;
      const mtu = Number.isFinite(mtuRaw) ? Math.min(1500, Math.max(576, mtuRaw)) : 1400;
      dev.weight = w;
      dev.metric = m;
      dev.mtu = mtu;
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Saving...';
      }
      try {
        await saveUsbWanConfig();
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Save';
        }
      }
    }

export function promptUsbRecoveryConfirm(mode) {
      const meta = S.USB_RECOVERY_META[mode];
      if (!meta) return;
      const target = (window._currentUsbWanDeviceDetail && window._currentUsbWanDeviceDetail !== 'all')
        ? window._currentUsbWanDeviceDetail
        : 'all';
      const devs = (window._cachedUsbWanData && Array.isArray(window._cachedUsbWanData.devices)) ? window._cachedUsbWanData.devices : [];
      const devObj = target !== 'all' ? devs.find(d => d && d.id === target) : null;
      const targetLabel = devObj ? getUsbShortLabel(devObj) : 'All USB Links';

      window._pendingUsbRecovery = { mode, target };
      const overlay = document.getElementById('usbRecoverConfirmModal');
      const titleEl = document.getElementById('usbRecoverConfirmTitle');
      const descEl = document.getElementById('usbRecoverConfirmDesc');
      const iconWrap = document.getElementById('usbRecoverConfirmIcon');
      const confirmBtn = document.getElementById('usbRecoverConfirmBtn');

      if (titleEl) titleEl.textContent = meta.title;
      if (descEl) descEl.textContent = `${targetLabel} — ${meta.desc}`;
      if (iconWrap) {
        iconWrap.style.color = meta.tone;
        iconWrap.style.background = `${meta.tone}1f`;
        iconWrap.style.borderColor = `${meta.tone}44`;
      }
      if (confirmBtn) {
        confirmBtn.textContent = meta.btn;
        confirmBtn.style.background = meta.tone;
        confirmBtn.style.borderColor = meta.tone;
        confirmBtn.style.color = (mode === 'restart_tether' || mode === 'reinit_usb') ? '#1c1917' : '#ffffff';
        confirmBtn.disabled = false;
      }
      if (overlay) openModalOverlay(overlay);
    }

export function closeUsbRecoveryConfirm() {
      window._pendingUsbRecovery = null;
      const overlay = document.getElementById('usbRecoverConfirmModal');
      if (overlay) closeModalOverlay(overlay);
    }

export async function executeConfirmedUsbRecovery() {
      const pending = window._pendingUsbRecovery;
      if (!pending || !pending.mode) return;
      const confirmBtn = document.getElementById('usbRecoverConfirmBtn');
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Running...';
      }
      try {
        const res = await apiFetch('/cgi-bin/usb_wan?action=recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ iface: pending.target, mode: pending.mode, confirm: true })
        });
        const data = await res.json();
        closeUsbRecoveryConfirm();
        if (data && data.status === 'ok') {
          if (typeof showToast === 'function') showToast(data.message || 'USB recovery executed', 'success');
          setTimeout(() => loadUsbWanConfig(), 1200);
        } else {
          if (typeof showToast === 'function') showToast((data && data.message) || 'Recovery failed', 'error');
        }
      } catch (e) {
        closeUsbRecoveryConfirm();
        if (typeof showToast === 'function') showToast('Recovery error: ' + e.message, 'error');
      }
    }

export function renderUsbWanDevices(devices, opts = {}) {
      const skipSettingsRender = !!(opts && opts.skipSettingsRender);
      const cont = document.getElementById('usbWanDeviceListContainer');
      const setCont = skipSettingsRender ? null : document.getElementById('usbWanDeviceSettingsContainer');
      const physicalDevs = (devices || []).filter(d => d && d.present);

      if (physicalDevs.length === 0) {
        if (cont) {
          cont.innerHTML = `
            <div class="setting-row-item">
              <div class="snc-icon-box" style="color:#64748b; width:34px; height:34px; min-width:34px; margin-right:12px;">
                <svg viewBox="0 0 24 24"><circle cx="10" cy="7" r="1.2"/><circle cx="4" cy="20" r="1.2"/><path d="M4.8 19.2 19 5"/><path d="m21 3-3 1 2 2Z"/></svg>
              </div>
              <div class="setting-label-col">
                <span class="setting-label-bold">No USB Modems Connected</span>
                <span class="setting-label-sub">Plug in a phone with USB tethering enabled or a 4G/5G dongle</span>
                <div style="margin-top:4px;"><span class="mn-pill mn-pill-neutral">Offline</span></div>
              </div>
            </div>
          `;
        }
        if (setCont) {
          setCont.innerHTML = `
            <div class="setting-row-item">
              <div class="setting-label-col">
                <span class="setting-label-sub">Connect a USB modem to tune weight, metric &amp; MTU</span>
              </div>
            </div>
          `;
        }
        return;
      }

      const activeOnlineCount = physicalDevs.filter(d => d.status === 'connected').length;

      // LIST VIEW: clean usb0/usb1/usb2 label + Primary/Secondary sub + USB logo with status dot (no Online pill)
      if (cont) {
        cont.innerHTML = physicalDevs.map(d => {
          const isConn = d.status === 'connected' || d.status === 'degraded';
          const isDeg = d.health_state === 'DOWN' || d.status === 'degraded';
          const shortLbl = getUsbShortLabel(d);
          const roleTxt = getUsbRoleLabel(d, physicalDevs);
          const spd = formatUsbLinkSpeed(d);
          const ipPart = d.ip && d.ip !== '--' ? ` &bull; ${escapeHtml(d.ip)}` : '';
          const latNum = Number(d.latency_ms || 0);
          const pingPart = latNum > 0 ? ` &bull; ${Math.round(latNum)}ms` : '';
          const dotCls = isDeg ? 'is-degraded' : (isConn ? 'is-online' : 'is-offline');
          const icoCol = isDeg ? '#f59e0b' : (isConn ? '#10b981' : '#64748b');

          return `
            <div class="setting-row-item setting-clickable-row" data-usb-id="${escapeHtml(d.id)}" onclick="openUsbWanDeviceDetail(this.dataset.usbId, true, 'overview')">
              <div class="usb-ico-wrap" style="margin-right:12px;">
                <div class="snc-icon-box" style="color:${icoCol}; width:34px; height:34px; min-width:34px;">
                  <svg viewBox="0 0 24 24"><circle cx="10" cy="7" r="1.4"/><circle cx="4" cy="20" r="1.4"/><path d="M4.8 19.2 19 5"/><path d="m21 3-3 1 2 2Z"/><path d="M9.3 7.7 5 12l2 5"/><path d="m10 14 5 2 3.5-3.5"/></svg>
                </div>
                <span class="usb-ico-dot ${dotCls}"></span>
              </div>
              <div class="setting-label-col">
                <span class="setting-label-bold">${escapeHtml(shortLbl)}</span>
                <span class="setting-label-sub" style="font-size:11px; color:var(--text-dim);">${escapeHtml(roleTxt)}</span>
                <span class="setting-label-sub" style="font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(spd.primary)}${ipPart}${pingPart}</span>
              </div>
              <div class="setting-arrow-col">
                <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
              </div>
            </div>
          `;
        }).join('');
      }

      // SETTINGS TAB: folded expandable per-device tuning card (collapsed by default)
      if (setCont) {
        const selectedOnly = (window._currentUsbWanDeviceDetail && window._currentUsbWanDeviceDetail !== 'all')
          ? physicalDevs.filter(d => d.id === window._currentUsbWanDeviceDetail)
          : physicalDevs;
        const listForSettings = selectedOnly.length > 0 ? selectedOnly : physicalDevs;
        const renderedForId = setCont.getAttribute('data-rendered-usb-id') || '';
        const targetSig = listForSettings.map(d => d.id).join(',');
        // Do not overwrite inputs while user is actively typing for the same device
        if (renderedForId === targetSig && document.activeElement && setCont.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') {
          return;
        }
        setCont.setAttribute('data-rendered-usb-id', targetSig);
        const expId = window._expandedUsbDevId;
        setCont.innerHTML = listForSettings.map(d => {
          const safeId = String(d.id).replace(/[^a-zA-Z0-9_-]/g, '_');
          const isOpen = expId === d.id;
          const shortLbl = getUsbShortLabel(d);
          const roleTxt = getUsbRoleLabel(d, physicalDevs);
          const cfgWeight = Number(d.weight || 50);
          const effWeight = (activeOnlineCount === 1 && d.status === 'connected') ? 100 : Number(d.effective_weight || cfgWeight);
          const metricVal = Number(d.metric || 100);
          const mtuVal = Number(d.mtu || 1400);
          return `
            <div class="usb-dev-settings-item">
              <div class="setting-row-item setting-clickable-row usb-dev-toggle-row" data-usb-id="${escapeHtml(d.id)}" aria-expanded="${isOpen ? 'true' : 'false'}" role="button" tabindex="0" onclick="toggleUsbDeviceSettings(this.dataset.usbId)">
                <div class="snc-icon-box" style="color:#0ea5e9; width:34px; height:34px; min-width:34px; margin-right:12px;">
                  <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                </div>
                <div class="setting-label-col">
                  <span class="setting-label-bold">${escapeHtml(shortLbl)}</span>
                  <span class="setting-label-sub">${escapeHtml(roleTxt)} &bull; Weight ${cfgWeight}% (Eff ${effWeight}%) &bull; Metric ${metricVal} &bull; MTU ${mtuVal}</span>
                </div>
                <div class="setting-arrow-col">
                  <svg class="usb-dev-chevron" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
                </div>
              </div>
              <div class="usb-dev-expand-panel${isOpen ? ' is-open' : ''}" data-usb-id="${escapeHtml(d.id)}">
                <div class="usb-dev-expand-inner">
                  <div>
                    <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Configured Weight (1% - 100%)</label>
                    <input type="number" id="usbInlineWeight_${safeId}" class="mh-input" value="${cfgWeight}" min="1" max="100" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
                    <span style="font-size:10px; color:var(--text-dim); margin-top:3px; display:block;">Used for Weighted Round-Robin when 2+ WAN links are active.</span>
                  </div>
                  <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                    <div>
                      <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Route Metric</label>
                      <input type="number" id="usbInlineMetric_${safeId}" class="mh-input" value="${metricVal}" min="1" max="999" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
                      <span style="font-size:10px; color:var(--text-dim); margin-top:3px; display:block;">Lower = higher priority</span>
                    </div>
                    <div>
                      <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Interface MTU</label>
                      <input type="number" id="usbInlineMtu_${safeId}" class="mh-input" value="${mtuVal}" min="576" max="1500" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
                      <span style="font-size:10px; color:var(--text-dim); margin-top:3px; display:block;">576 - 1500 bytes</span>
                    </div>
                  </div>
                  <div style="display:flex; align-items:center; justify-content:flex-end; padding-top:2px;">
                    <button type="button" class="mn-btn mn-btn-primary" style="height:34px; padding:0 18px; font-size:12px;" data-usb-id="${escapeHtml(d.id)}" onclick="saveUsbDeviceInline(this.dataset.usbId, this)">Save</button>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join('');
      }
    }

export function openUsbDeviceRecovery(devId) {
      if (devId) window._currentUsbWanDeviceDetail = devId;
      openUsbWanDeviceDetail(devId || 'all', true, 'settings');
      setTimeout(() => {
        const el = document.getElementById('usbRecoveryActionsSection');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }

export async function saveUsbWanConfig() {
      if (!S._cachedUsbWanData) return;
      S._cachedUsbWanData.load_balancing = S._cachedUsbWanData.load_balancing || {};
      const lb = S._cachedUsbWanData.load_balancing;
      const wdToggle = document.getElementById('usbWatchdogToggle');
      const arToggle = document.getElementById('usbAutoReconnectToggle');
      const wdVal = document.getElementById('usbWatchdogVal');
      const arVal = document.getElementById('usbAutoReconnectVal');
      if (wdToggle) {
        lb.watchdog = wdToggle.checked;
        if (wdVal) wdVal.textContent = wdToggle.checked
          ? 'Automatically monitors link health & triggers failover'
          : 'Paused \u2022 Manual link recovery only';
      }
      if (arToggle) {
        lb.auto_reconnect = arToggle.checked;
        if (arVal) arVal.textContent = arToggle.checked
          ? 'Automatically re-arms USB tethering if phone disconnects'
          : 'Disabled \u2022 Manual tethering activation on phone';
      }

      const payload = {
        mode: lb.mode || 'failover',
        watchdog: lb.watchdog ? 1 : 0,
        ping_target: lb.ping_target || '1.1.1.1',
        ping_targets_v4: lb.ping_targets_v4 || lb.ping_target || '1.1.1.1 8.8.8.8',
        ping_targets_v6: lb.ping_targets_v6 || '2606:4700:4700::1111 2001:4860:4860::8888',
        ping_interval: lb.ping_interval || 15,
        fail_threshold: lb.fail_threshold || 2,
        recover_threshold: lb.recover_threshold || 2,
        cooldown_sec: lb.cooldown_sec || 45,
        grace_sec: lb.grace_sec || 20,
        dns_override: lb.dns_override !== undefined ? lb.dns_override : '',
        dns_strict: lb.dns_strict ? 1 : 0,
        auto_reconnect: lb.auto_reconnect ? 1 : 0,
        tether_proto: lb.tether_proto || 'auto',
        wan_priorities: Array.isArray(S._cachedUsbWanData.wan_priorities) ? S._cachedUsbWanData.wan_priorities : [],
        devices: S._cachedUsbWanData.devices || []
      };

      try {
        const res = await apiFetch('/cgi-bin/usb_wan?action=save_config', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.status === 'ok') {
          showToast('USB Tethering configuration updated', 'success');
          loadUsbWanConfig();
        } else {
          showToast('Failed to save USB Tethering config: ' + (data.message || data.error || 'Unknown'), 'error');
        }
      } catch (e) {
        showToast('Error saving USB Tethering config: ' + e.message, 'error');
      }
    }

export function initUsbWan() {
  S._cachedUsbWanData = null;
  S._usbProtoExpanded = false;
  S._usbLbExpanded = false;
  window._expandedUsbDevId = window._expandedUsbDevId || null;
  window._currentUsbWanDeviceDetail = window._currentUsbWanDeviceDetail || null;
  window._pendingUsbRecovery = null;
  S._usbLivePingTimer = null;
  S._usbLivePingBusy = false;
  S._usbWanWatchTimer = null;
  S._usbWanWatchBusy = false;
  S._usbWanPrevPresenceMap = null;
  S.USB_RECOVERY_META = {
        renew_dhcp: { title: 'Renew DHCP Lease?', desc: 'Requests a fresh IPv4 lease without resetting the USB link. Internet may pause for 1–2 seconds.', btn: 'Confirm', tone: '#10b981' },
        restart_iface: { title: 'Restart Network Interface?', desc: 'Cycles netifd wan_usb and IPv6 relay cleanly. Active connections will reconnect.', btn: 'Confirm', tone: '#38bdf8' },
        restart_tether: { title: 'Restart USB Tethering?', desc: 'Re-arms the Android CDC-NCM / RNDIS gadget via ADB. Link will drop briefly.', btn: 'Confirm', tone: '#f59e0b' },
        reinit_usb: { title: 'Reinitialize USB Port?', desc: 'Toggles hardware USB authorization (0 \u2192 1). Device will re-enumerate.', btn: 'Confirm', tone: '#fb923c' },
        adb_recover: { title: 'Run ADB Modem Recovery?', desc: 'Clears USB protocol caches and re-applies keep-awake & tether profile via ADB.', btn: 'Confirm', tone: '#a855f7' },
        adb_reboot: { title: 'Reboot Phone Hardware?', desc: 'Restarts the attached smartphone via ADB. Internet and calls on the phone will drop for ~45 seconds.', btn: 'Confirm', tone: '#ef4444' }
      };
}
