// MAXNET Router OS — ADB Devices & Phone Telemetry
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { apiFetch, showLogin } from './01-core-auth.js';
import { showRouterTransitionModal, closeRouterTransitionModal, waitForRouterAndRedirect } from './00-router-transition.js';
import { resetSettingsScroll, updateSettingsPageActions } from './02-settings-shell.js';
import { fetchData, getTempColor, getUsageColor } from './04-navigation-search.js';
import { closeModalOverlay, openModalOverlay } from './05-topology.js';
import { _syncAdbMoreMenuItems, fetchAdbDeviceList } from './10-security-sessions.js';
import { customConfirm, showToast } from './18-firmware-backup.js';
import { copyTextToClipboard, escapeHtml } from './21-wifi-radar-webui.js';

export async function fetchUsbDevicesFlow() {
      try {
        let devs = [];
        if (window._lastDataCache && Array.isArray(window._lastDataCache.usb_devices) && window._lastDataCache.usb_devices.length > 0) {
          devs = window._lastDataCache.usb_devices;
        } else {
          const res = await apiFetch("/cgi-bin/device?action=devices&include_storage=1");
          const data = await res.json();
          devs = Array.isArray(data.devices) ? data.devices : [];
        }
        const badge = document.getElementById("adbDevCountBadge");
        if (badge) badge.innerText = `${devs.length} PORTS`;
        
        renderUsbDevicesFlow(devs);
      } catch (e) {
        console.error("fetchAdbDeviceList error", e);
      }
    }

export function renderUsbDevicesFlow(devs) {
      const container = document.getElementById('usbDevicesListFlow');
      if (!container) return;
      if (!devs || devs.length === 0) {
        container.innerHTML = `
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">No USB Devices Detected</span>
              <span class="setting-label-sub">Connect 5G phone or USB storage to the USB 3.1 Hub</span>
            </div>
            <div class="setting-control-col">
              <span class="toggle-status-badge off">STANDBY</span>
            </div>
          </div>
        `;
        return;
      }

      let html = '';
      devs.forEach((d, idx) => {
        const isStorage = (d.device_type === 'storage' || d.device_type === 'pendrive' || d.device_type === 'ssd' || d.has_storage);
        const portNum = d.port || (idx + 1);
        const busStr = d.bus || `1-1.${portNum}`;
        const devTitle = escapeHtml(d.model || d.brand || (isStorage ? 'USB Storage' : `USB Device ${portNum}`));
        
        let subInfo = '';
        let controlHtml = '';
        
        if (isStorage) {
          const cap = (d.total_space && d.total_space !== '--') ? d.total_space : 'Ready';
          const mount = d.mount_point || '/mnt/storage';
          const shareIp = d.virtual_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '10.0.0.1';
          subInfo = `Storage (${escapeHtml(d.filesystem || 'ext4')}) &middot; Mount: ${escapeHtml(mount)} &middot; ${escapeHtml(cap)} &middot; Share: \\\\${escapeHtml(shareIp)}\\${escapeHtml(d.share_name || 'sda1')}`;
          const isSmbUp = d.smb_running !== false;
          controlHtml = `
            <span class="toggle-status-badge ${isSmbUp ? 'on' : 'off'}">${isSmbUp ? 'MOUNTED' : 'UNMOUNTED'}</span>
            <label class="toggle-switch" title="Toggle Samba Sharing">
              <input type="checkbox" ${isSmbUp ? 'checked' : ''} onchange="toggleSmbService(event)">
              <span class="toggle-slider"></span>
            </label>
          `;
        } else {
          // Phone
          const oper = d.operator || 'Vi India';
          const net = d.network || '4G LTE';
          const ip = d.virtual_ip || d.ip || '--';
          const isAdbUnauth = (d.adb_status === 'unauthorized');
          const batt = (d.battery_pct !== null && d.battery_pct !== undefined) ? `${d.battery_pct}%` : (isAdbUnauth ? 'Unauthorized' : (d.adb_enabled ? '--' : 'No ADB'));
          const battTemp = d.battery_temp_c ? ` (${d.battery_temp_c}°C)` : '';
          const isWan = d.is_wan !== false;
          const realLinkSpd = Number(d.link_speed_mbps || 0);
          const spd = realLinkSpd > 0
            ? (realLinkSpd >= 1000 ? `${+(realLinkSpd / 1000).toFixed(2)} Gbps` : `${Math.round(realLinkSpd)} Mbps`)
            : (d.standard || 'USB');
          subInfo = `Tethering (${escapeHtml(d.net_interface || 'usb' + idx)}) &middot; ${escapeHtml(net)} (${escapeHtml(oper)}) &middot; ${escapeHtml(ip)} &middot; Batt: ${escapeHtml(batt)}${escapeHtml(battTemp)} &middot; ${escapeHtml(spd)}`;
          
          const badgeText = isWan ? 'ACTIVE WAN' : (isAdbUnauth ? 'UNAUTHORIZED' : (d.adb_enabled ? 'STANDBY' : 'NO INTERNET'));
          const badgeCls = (isWan || d.adb_enabled) ? 'on' : 'off';
          controlHtml = `
            <span class="toggle-status-badge ${badgeCls}">${badgeText}</span>
            <button class="round-action-btn" title="Reboot ${devTitle} via ADB" onclick="runDeviceReboot()">
              <svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            </button>
          `;
        }

        html += `
          <div class="setting-row-item">
            <div class="setting-label-col">
              <span class="setting-label-bold">USB ${escapeHtml(String(portNum))} (${escapeHtml(busStr)}): ${devTitle}</span>
              <span class="setting-label-sub">${subInfo}</span>
            </div>
            <div class="setting-control-col">
              ${controlHtml}
            </div>
          </div>
        `;
      });

      container.innerHTML = html;
    }

export async function restartNetworkAndMultilink() {
      showRouterTransitionModal({
        mode: 'disconnect',
        title: 'Restarting Network Services…',
        desc: 'Restarting network interfaces and multi-link daemons. Reconnecting automatically…',
        initialStage: 'Sending restart request…',
        pct: 22,
        estimatedSeconds: 18,
        dismissible: false
      });
      let data = {};
      try {
        const res = await apiFetch('/cgi-bin/diagnostics?tool=restart_network', { method: 'POST' });
        data = await res.json().catch(() => ({}));
        if (!res.ok || data.status === 'error') {
          closeRouterTransitionModal();
          if (typeof showToast === 'function') showToast((data && data.message) || 'Failed to restart network', 'error');
          return;
        }
      } catch (_e) {
        // Network interface may drop immediately during restart
      }
      waitForRouterAndRedirect({
        candidates: [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
        hashPath: window.location.hash || '',
        minWaitMs: 3500,
        timeoutMs: 60000,
        pollIntervalMs: 2000,
        onRecovered: () => {
          if (typeof showToast === 'function') showToast(data.message || 'Network and multi-link restarted!', 'success');
          if (typeof fetchData === 'function') fetchData();
        }
      });
    }

export async function clearDnsAndConntrack() {
      if (typeof showToast === 'function') showToast('Flushing DNS cache & conntrack table...');
      try {
        const res = await apiFetch('/cgi-bin/diagnostics?tool=flush_cache', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (data && data.status === 'ok') {
          if (typeof showToast === 'function') showToast(data.message || 'DNS cache & conntrack flushed!', 'success');
        } else {
          if (typeof showToast === 'function') showToast((data && data.message) || 'Failed to flush cache', 'error');
        }
      } catch (e) {
        console.error(e);
        if (typeof showToast === 'function') showToast('Failed to flush cache: ' + (e.message || 'error'), 'error');
      }
    }

export async function downloadKernelLogs() {
      try {
        const res = await apiFetch('/cgi-bin/diagnostics?tool=dmesg_download');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'maxnet-kernel-dmesg.log';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (typeof showToast === 'function') showToast('Kernel dmesg log downloaded', 'success');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Failed to download kernel logs: ' + (e.message || 'error'), 'error');
      }
    }

export function onSelectAdbDevice(val) {
      onSelectUsbHardwareDevice(val);
    }

export function onSelectUsbHardwareDevice(val) {
      S.selectedAdbSerial = val;
      const devs = (window._lastDataCache && Array.isArray(window._lastDataCache.usb_devices)) ? window._lastDataCache.usb_devices : [];
      const dev = devs.find(d => (d.serial === val || d.bus === val || d.hostname === val));
      const storPanel = document.getElementById('storageDevicePanel');
      const phonePanel = document.getElementById('phoneDevicePanel');

      if (dev && (dev.device_type === 'storage' || dev.device_type === 'pendrive' || dev.device_type === 'ssd' || dev.has_storage)) {
        if (storPanel) storPanel.style.display = 'block';
        if (phonePanel) phonePanel.style.display = 'none';

        const sType = document.getElementById('storDevType');
        if (sType) sType.innerText = dev.device_type === 'ssd' ? 'NVMe SSD' : 'USB Flash Drive';
        const sMod = document.getElementById('storDevModel');
        if (sMod) sMod.innerText = dev.model || 'Disk 2.0';
        const sPort = document.getElementById('storDevPort');
        if (sPort) sPort.innerText = `Port ${dev.port || 3}`;
        const sSpd = document.getElementById('storDevSpeed');
        if (sSpd) sSpd.innerText = `${dev.speed_mbps || 480} Mbps (${dev.standard || 'USB 2.0'})`;
        const sIp = document.getElementById('storDevIp');
        if (sIp) sIp.innerText = dev.virtual_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '10.0.0.1';
        const sHost = document.getElementById('storDevHost');
        if (sHost) sHost.innerText = dev.hostname || 'usb3-Disk-2-0.lan';
        const sMount = document.getElementById('storDevMount');
        if (sMount) sMount.innerText = `${dev.mount_point || '/mnt/storage'} (${dev.mounted ? 'Mounted' : 'Standby'})`;
        const sCap = document.getElementById('storDevCap');
        if (sCap) sCap.innerText = (dev.total_space && dev.total_space !== '--') ? `${dev.total_space} (${dev.free_space || '0'} free)` : 'Ready (Standby)';
      } else {
        if (storPanel) storPanel.style.display = 'none';
        if (phonePanel) phonePanel.style.display = 'block';
        fetchDeviceTelemetry();
      }
    }

export async function fetchDeviceTelemetry() {
      try {
        const url = "/cgi-bin/device?action=telemetry" + (S.selectedAdbSerial ? "&serial=" + encodeURIComponent(S.selectedAdbSerial) : "");
        const res = await apiFetch(url);
        const data = await res.json();
        if (data.status === 'ok') {
          const id = data.identity || {};
          const b = data.battery || {};
          const t = data.thermals || {};
          const m = data.memory || {};
          const s = data.storage || {};
          const r = data.radio || {};
          const isAdbOff = data.adb_enabled === false;

          const devModel = document.getElementById('devModel');
          if (devModel) devModel.innerText = (id.brand ? id.brand.toUpperCase() + ' ' : '') + (id.model || '--');

          const devSoc = document.getElementById('devSoc');
          if (devSoc) devSoc.innerText = isAdbOff ? 'ADB Disabled' : (id.soc || '--');

          const devOs = document.getElementById('devOs');
          if (devOs) devOs.innerText = isAdbOff ? 'ADB Disabled' : (id.android && id.android !== '--' ? `Android ${id.android}` : '--');

          const bLvl = document.getElementById('devBattLevel');
          if (bLvl) bLvl.innerText = isAdbOff ? 'ADB Disabled' : (b.level !== undefined && b.level !== null ? `${b.level}% (${b.technology || 'Li-ion'})` : '--');

          const bVolt = document.getElementById('devBattVolt');
          if (bVolt) bVolt.innerText = isAdbOff ? '--' : (b.voltage_mv ? `${b.voltage_mv} mV` : '--');

          const cTemp = document.getElementById('devCpuTemp');
          if (cTemp) {
            cTemp.innerHTML = (!isAdbOff && t && t.cpu_c !== undefined) ? `<span style="color:${getTempColor(t.cpu_c)}">${t.cpu_c}°C</span>` : '--';
          }

          const bTemp = document.getElementById('devBattTemp');
          if (bTemp) {
            bTemp.innerHTML = (!isAdbOff && t && t.battery_c !== undefined) ? `<span style="color:${getTempColor(t.battery_c)}">${t.battery_c}°C</span>` : '--';
          }

          const uTemp = document.getElementById('devUsbTemp');
          if (uTemp) {
            uTemp.innerHTML = (!isAdbOff && t && t.usb_c !== undefined) ? `<span style="color:${getTempColor(t.usb_c)}">${t.usb_c}°C</span>` : '--';
          }

          const sTemp = document.getElementById('devSkinTemp');
          if (sTemp) {
            sTemp.innerHTML = (!isAdbOff && t && t.skin_c !== undefined) ? `<span style="color:${getTempColor(t.skin_c)}">${t.skin_c}°C</span>` : '--';
          }

          const paTemp = document.getElementById('devPaTemp');
          if (paTemp) {
            paTemp.innerHTML = (!isAdbOff && t && t.rf_pa_c !== undefined) ? `<span style="color:${getTempColor(t.rf_pa_c)}">${t.rf_pa_c}°C</span>` : '--';
          }

          const rPct = document.getElementById('devRamPct');
          if (rPct) {
            rPct.innerHTML = (!isAdbOff && m && m.total_mb > 0) ? `${m.used_mb || 0}M / ${m.total_mb}M (<span style="color:${getUsageColor(m.used_pct)}">${m.used_pct || 0}%</span>)` : '--';
          }

          const sFree = document.getElementById('devStorageFree');
          if (sFree) {
            sFree.innerText = (!isAdbOff && s && s.avail && s.avail !== '--') ? `${s.avail} FREE / ${s.total || '--'}` : '--';
          }

          const devBand = document.getElementById('devBand');
          if (devBand) {
            if (isAdbOff) {
              devBand.innerText = '--';
            } else if (r && r.has_sim === false) {
              devBand.innerText = 'No SIM Card';
            } else if (r && r.band && r.band !== '--') {
              devBand.innerText = `${r.band} (PCI ${r.pci || '--'})`;
            } else {
              devBand.innerText = '--';
            }
          }

          const devRsrp = document.getElementById('devRsrp');
          if (devRsrp) {
            if (isAdbOff) {
              devRsrp.innerText = '--';
            } else if (r && r.has_sim === false) {
              devRsrp.innerText = 'No Signal';
            } else if (r && r.rsrp_dbm) {
              devRsrp.innerText = `${r.rsrp_dbm} dBm (${r.sinr_db || 0} dB)`;
            } else {
              devRsrp.innerText = '--';
            }
          }

          const sState = document.getElementById('devScreenState');
          if (sState) sState.innerText = isAdbOff ? '--' : (data.screen_state || 'Awake');

          const devUptime = document.getElementById('devUptime');
          if (devUptime) devUptime.innerText = isAdbOff ? '--' : (data.uptime || '--');
        }
      } catch (e) {
        console.error("fetchDeviceTelemetry error", e);
      }
    }

export async function fetchDeviceSms() {
      const container = document.getElementById('smsInboxList');
      if (!container) return;
      container.innerHTML = '<div style="color:var(--text-dim); font-size:11.5px; padding:12px; text-align:center;">Fetching SMS messages from SIM card...</div>';
      try {
        const serialParam = S.selectedAdbSerial ? `&serial=${encodeURIComponent(S.selectedAdbSerial)}` : '';
        const res = await apiFetch(`/cgi-bin/device?action=sms${serialParam}`);
        const data = await res.json();
        const list = Array.isArray(data.messages) ? data.messages : (Array.isArray(data.sms) ? data.sms : []);
        if (list.length === 0) {
          container.innerHTML = '<div style="color:var(--text-dim); font-size:11.5px; padding:12px; text-align:center;">No incoming messages found.</div>';
          return;
        }
        container.innerHTML = list.map(m => {
          let timeStr = '';
          if (m.date) {
            const dt = new Date(parseInt(m.date, 10));
            timeStr = isNaN(dt.getTime()) ? '' : dt.toLocaleString();
          }
          return `
            <div class="sms-chat-bubble">
              <div class="sms-bubble-top">
                <div style="display:flex; align-items:center; gap:6px;">
                  <svg class="svg-icon" style="color:var(--mh-purple); width:13px; height:13px;" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  <span class="sms-sender">${escapeHtml(m.address || 'Unknown')}</span>
                </div>
                <div style="display:flex; align-items:center; gap:6px;">
                  <span class="sms-time">${escapeHtml(timeStr)}</span>
                  <button class="mh-btn btn-sm btn-ghost" data-copy="${escapeHtml(m.body || '')}" onclick="navigator.clipboard.writeText(this.dataset.copy||''); showToast('Copied message text', 'success');" style="font-size:9.5px; padding:2px 6px;">COPY</button>
                </div>
              </div>
              <div class="sms-body-text">${escapeHtml(m.body || '')}</div>
            </div>
          `;
        }).join('');
      } catch (e) {
        container.innerHTML = '<div style="color:var(--mh-rose); font-size:11.5px; padding:10px;">Failed to fetch messages: ' + escapeHtml(e.message) + '</div>';
      }
    }

export async function runDevicePing() {
      const box = document.getElementById('deviceToolOutput');
      if (!box) return;
      box.style.display = 'block';
      box.innerText = 'Pinging 8.8.8.8 directly from phone 5G interface...';
      try {
        const res = await fetch('/cgi-bin/device?action=ping');
        const data = await res.json();
        box.innerText = data.output || 'Ping test complete.';
      } catch (e) {
        box.innerText = 'Error running ping: ' + e.message;
      }
    }

export function saveAdbDeviceStates() {
      try {
        localStorage.setItem('maxnet_adb_states', JSON.stringify(S.adbDeviceStates));
      } catch (e) {}
    }

export function getAdbDeviceState(serial) {
      if (!serial) serial = 'default_adb';
      if (!S.adbDeviceStates.torch) S.adbDeviceStates.torch = {};
      if (!S.adbDeviceStates.screenAwake) S.adbDeviceStates.screenAwake = {};
      if (!S.adbDeviceStates.volume) S.adbDeviceStates.volume = {};
      if (!S.adbDeviceStates.radio) S.adbDeviceStates.radio = {};
      if (!S.adbDeviceStates.wirelessAdb) S.adbDeviceStates.wirelessAdb = {};

      if (S.adbDeviceStates.torch[serial] === undefined) S.adbDeviceStates.torch[serial] = false;
      if (S.adbDeviceStates.screenAwake[serial] === undefined) S.adbDeviceStates.screenAwake[serial] = true;
      if (S.adbDeviceStates.volume[serial] === undefined) S.adbDeviceStates.volume[serial] = 10;
      if (!S.adbDeviceStates.radio[serial]) S.adbDeviceStates.radio[serial] = 'active';
      if (S.adbDeviceStates.wirelessAdb[serial] === undefined) S.adbDeviceStates.wirelessAdb[serial] = false;
      return {
        torch: S.adbDeviceStates.torch[serial],
        screenAwake: S.adbDeviceStates.screenAwake[serial],
        volume: S.adbDeviceStates.volume[serial],
        radio: S.adbDeviceStates.radio[serial],
        wirelessAdb: S.adbDeviceStates.wirelessAdb[serial]
      };
    }

export function updateAdbTorchUI(isOn) {
      const btn = document.getElementById('btnTorchToggle');
      const pill = document.getElementById('dispTorchStatus');
      const sub = document.getElementById('dispTorchSub');

      if (btn) {
        if (isOn) {
          btn.classList.add('active-torch');
        } else {
          btn.classList.remove('active-torch');
        }
      }
      if (pill) {
        if (isOn) {
          pill.className = 'setting-pill pill-amber';
          pill.textContent = 'TORCH ON';
        } else {
          pill.className = 'setting-pill';
          pill.textContent = 'OFF';
        }
      }
      if (sub) {
        sub.innerHTML = `<strong style="color:${isOn ? '#f59e0b' : 'var(--text-dim)'};">State: ${isOn ? 'ON' : 'OFF'}</strong> &bull; High-intensity rear camera LED torch`;
      }
    }

export async function fetchAdbLiveTelemetry(btn) {
      if (!S.selectedAdbSerial) return;
      if (btn) btn.classList.add('rotating');
      try {
        const res = await apiFetch(`/cgi-bin/device?serial=${encodeURIComponent(S.selectedAdbSerial)}`);
        const data = await res.json();
        if (data) {
          const mTitle = document.getElementById('dispDevModelTitle');
          const mSub = document.getElementById('dispDevModelSub');
          const sigVal = document.getElementById('adbCardSignalVal');
          const sigSub = document.getElementById('adbCardSignalSub');
          const battVal = document.getElementById('adbCardBattVal');
          const bSub = document.getElementById('dispDevBatterySub');
          const cpuVal = document.getElementById('adbCardCpuVal');
          const cpuSub = document.getElementById('adbCardCpuSub');
          const ramVal = document.getElementById('adbCardRamVal');
          const ramSub = document.getElementById('adbCardRamSub');
          const storVal = document.getElementById('adbCardStorVal');
          const storSub = document.getElementById('adbCardStorSub');
          const sSub = document.getElementById('dispDevSerialSub');
          const rSub = document.getElementById('dispRadioSub');
          const uSub = document.getElementById('dispDevUptimeSub');

          const isUnauth = (data.adb_status === 'unauthorized' || (!data.adb_enabled && !data.has_adb));
          const unauthBanner = document.getElementById('adbUnauthorizedBanner');
          const authControls = document.getElementById('adbAuthorizedControls');
          if (unauthBanner) unauthBanner.style.display = isUnauth ? 'block' : 'none';
          if (authControls) authControls.style.display = isUnauth ? 'none' : 'flex';

          const vSub = document.getElementById('dispDevVirtualIpSub');
          const usb = data.usb || {};
          const virtIp = usb.virtual_ip || data.virtual_ip || '--';
          const slotNum = usb.slot || data.slot || usb.port || '1';
          const adbConn = usb.adb_connect || (virtIp !== '--' ? `${virtIp}:5555` : '--');
          const linkIface = usb.interface || data.net_interface || '';
          const linkMode = linkIface ? `1:1 Tether (${linkIface}) + ADB Proxy` : 'ADB USB All-Port Tunnel';
          window._currentAdbVirtualIp = virtIp;
          window._currentAdbConnect = (adbConn !== '--') ? `adb connect ${adbConn}` : '';
          if (vSub) {
            vSub.innerHTML = `<strong style="color:#38bdf8;">${escapeHtml(virtIp)}</strong> (Slot #${escapeHtml(String(slotNum))}) &bull; <code>adb connect ${escapeHtml(adbConn)}</code> &bull; ${escapeHtml(linkMode)}`;
          }
          const tTog = document.getElementById('adbUsbTetherToggle');
          const tSub = document.getElementById('dispAdbTetherSub');
          const isTetherActive = !!(usb.is_wan || linkIface);
          if (tTog) tTog.checked = isTetherActive;
          if (tSub) {
            tSub.innerHTML = isTetherActive
              ? `<strong style="color:#10b981;">Active (${escapeHtml(linkIface || 'usb0')})</strong> &bull; RNDIS + ADB debugging active`
              : `<strong style="color:var(--text-dim);">Disabled</strong> &bull; ADB remains online at <code>${escapeHtml(adbConn)}</code>`;
          }

          if (isUnauth) {
            const ident = data.identity || {};
            const brand = data.brand || ident.brand || '';
            const model = data.model || ident.model || 'Android Handset';
            if (mTitle) mTitle.textContent = `${brand ? brand + ' ' : ''}${model}`;
            if (mSub) mSub.textContent = `Serial: ${S.selectedAdbSerial} • UNAUTHORIZED`;
            if (sigVal) sigVal.textContent = 'Locked';
            if (sigSub) sigSub.textContent = 'Authorize phone';
            if (battVal) battVal.textContent = '--%';
            if (bSub) bSub.textContent = 'Locked';
            if (cpuVal) cpuVal.textContent = '--%';
            if (cpuSub) cpuSub.textContent = 'Locked';
            if (ramVal) ramVal.textContent = '--%';
            if (ramSub) ramSub.textContent = 'Locked';
            if (storVal) storVal.textContent = '--';
            if (storSub) storSub.textContent = 'Locked';
            if (uSub) uSub.textContent = 'Locked';
            return;
          }

          // Model & Brand
          const ident = data.identity || {};
          const brand = data.brand || ident.brand || '';
          const model = data.model || ident.model || 'Android Handset';
          const android = data.android_version || ident.android || '--';
          const patch = data.security_patch || ident.security_patch || '--';
          const soc = data.soc || ident.soc || '--';

          if (mTitle) mTitle.textContent = `${brand ? brand + ' ' : ''}${model}`;
          if (mSub) mSub.textContent = `Android ${android} • Patch ${patch} • ${soc}`;

          // Signal / Radio
          const radio = data.radio || {};
          const oper = radio.operator || data.operator || '';
          const net = radio.network || data.network_type || '';
          const band = radio.band ? ` ${radio.band}` : '';
          const rsrp = Number(radio.rsrp_dbm);
          if (sigVal) {
            if (radio.has_sim === false) sigVal.textContent = 'No SIM';
            else if (Number.isFinite(rsrp) && rsrp !== 0) sigVal.textContent = `${rsrp} dBm`;
            else sigVal.textContent = net || 'Connected';
          }
          if (sigSub) {
            const parts = [oper || (radio.has_sim === false ? 'Wi-Fi / USB' : 'Cellular'), `${net}${band}`.trim()].filter(Boolean);
            sigSub.textContent = parts.join(' • ') || '--';
          }
          if (rSub) {
            rSub.textContent = `${oper || 'Cellular'} • ${net || 'Auto'}${band}`;
          }

          // Battery
          const batt = data.battery || {};
          const bLevel = data.battery_level ?? batt.level ?? '--';
          const bTemp = data.battery_temp ?? batt.temp_c ?? '--';
          let bState = data.battery_status || batt.status;
          if (!bState) {
            if (data.battery_charging || batt.charging || batt.status_code === '2') bState = 'Charging';
            else if (batt.status_code === '4') bState = 'Protected';
            else if (batt.status_code === '5') bState = 'Full';
            else bState = 'Discharging';
          }
          if (battVal) battVal.textContent = `${bLevel}%`;
          if (bSub) bSub.textContent = `${bState} • ${bTemp}°C`;

          // CPU
          const cpu = data.cpu || {};
          const therm = data.thermals || {};
          const cPct = (cpu.pct !== undefined && cpu.pct !== null && cpu.pct !== '') ? `${cpu.pct}%` : '--%';
          if (cpuVal) cpuVal.textContent = cPct;
          if (cpuSub) {
            const tempTxt = therm.cpu_c && Number(therm.cpu_c) > 0 ? `${therm.cpu_c}°C • ` : '';
            cpuSub.textContent = `${tempTxt}Load ${cpu.load_1m || '--'}`;
          }

          // RAM
          const mem = data.memory || {};
          if (ramVal) ramVal.textContent = (mem.used_pct !== undefined && mem.used_pct !== null) ? `${mem.used_pct}%` : '--%';
          if (ramSub) {
            ramSub.textContent = (mem.total_mb > 0) ? `${mem.used_mb || 0}/${mem.total_mb} MB` : '--';
          }

          // Storage
          const stor = data.storage || {};
          if (storVal) storVal.textContent = stor.used_pct || '--';
          if (storSub) storSub.textContent = `${stor.used || '--'}/${stor.total || '--'}`;

          // Uptime
          if (uSub) uSub.textContent = data.uptime || '--';

          // Serial & USB
          const serial = data.serial || ident.serial || data.device_id || S.selectedAdbSerial;
          const speed = data.speed_mbps || usb.speed_mbps || 480;
          const std = usb.standard || (speed >= 5000 ? 'USB 3.0' : 'USB 2.0');
          const port = data.port || usb.port || '1';
          if (sSub) sSub.textContent = `Serial: ${serial} • Slot #${slotNum} • Port ${port} • ${std} (${speed} Mbps)`;
        }
      } catch (e) {
        console.error('fetchAdbLiveTelemetry error', e);
      } finally {
        if (btn) setTimeout(() => btn.classList.remove('rotating'), 600);
      }
    }

export function copyAdbSerial() {
      if (!S.selectedAdbSerial) return;
      copyTextToClipboard(S.selectedAdbSerial, `Copied serial "${S.selectedAdbSerial}"`);
    }

export function copyAdbVirtualConnect() {
      const cmd = window._currentAdbConnect || (window._currentAdbVirtualIp ? `adb connect ${window._currentAdbVirtualIp}:5555` : '');
      if (!cmd) return;
      copyTextToClipboard(cmd, `Copied "${cmd}"`);
    }

function setAdbImportBusy(busy, title, sub, btnLabel) {
      window._adbImportBusy = !!busy;
      const bar = document.getElementById('adbImportLoadingBar');
      const lt = document.getElementById('adbImportLoadingTitle');
      const ls = document.getElementById('adbImportLoadingSub');
      const dz = document.getElementById('adbKeyDropzone');
      const fi = document.getElementById('adbKeyFileInput');
      const sb = document.getElementById('btnSubmitAdbImport');
      const cb = document.getElementById('btnCancelAdbImport');
      const xb = document.getElementById('btnCloseAdbImportModal');
      if (bar) bar.style.display = busy ? 'flex' : 'none';
      if (busy && lt && title) lt.textContent = title;
      if (busy && ls && sub) ls.textContent = sub;
      if (dz) dz.classList.toggle('is-busy', !!busy);
      if (fi) fi.disabled = !!busy;
      if (cb) cb.disabled = !!busy;
      if (xb) xb.disabled = !!busy;
      if (sb) {
        sb.disabled = !!busy;
        sb.style.opacity = busy ? '0.8' : '';
        if (busy) {
          sb.innerHTML = `<span class="mn-adb-btn-spin" aria-hidden="true"></span><span>${escapeHtml(btnLabel || 'Importing…')}</span>`;
        } else if (btnLabel) {
          sb.textContent = btnLabel;
        }
      }
      document.querySelectorAll('.adb-import-dev-check, #adbSelectAllDevicesToggle').forEach(el => {
        el.disabled = !!busy;
      });
    }

function setAdbImportStatus(kind, msg) {
      const box = document.getElementById('adbImportStatusBanner');
      if (!box) return;
      if (!msg) {
        box.style.display = 'none';
        box.textContent = '';
        box.className = 'mn-adb-status';
        return;
      }
      box.textContent = msg;
      box.className = `mn-adb-status ${kind === 'success' ? 'is-success' : 'is-error'}`;
      box.style.display = 'block';
    }

export function openImportAdbKeysModal() {
      setAdbImportBusy(false);
      setAdbImportStatus('', '');
      openModalOverlay(document.getElementById('adbKeysModalOverlay'));
    }

export function closeImportAdbKeysModal() {
      if (window._adbImportBusy) return;
      closeModalOverlay(document.getElementById('adbKeysModalOverlay'), () => {
        window._pendingAdbImport = null;
        setAdbImportBusy(false);
        setAdbImportStatus('', '');
        const selector = document.getElementById('adbImportDeviceSelector');
        if (selector) selector.style.display = 'none';
        const fileIn = document.getElementById('adbKeyFileInput');
        if (fileIn) fileIn.value = '';
        const dz = document.getElementById('adbKeyDropzone');
        if (dz) dz.classList.remove('has-file', 'is-drag', 'is-busy');
        const dt = document.getElementById('adbKeyFileTitle');
        if (dt) dt.textContent = 'Choose .adbmax file';
        const dm = document.getElementById('adbKeyFileMeta');
        if (dm) dm.textContent = 'Tap or drag & drop a MaxNet .adbmax backup';
        const sb = document.getElementById('btnSubmitAdbImport');
        if (sb) { sb.disabled = false; sb.style.opacity = ''; sb.textContent = 'Import & Authorize'; }
      });
    }

export async function exportAdbKeys() {
      try {
        showToast('Exporting ADB keys package (.adbmax)...', 'info');
        const res = await apiFetch('/cgi-bin/device?action=export_keys');
        if (res.status === 401) {
          showToast('Session expired. Please log in again to export keys.', 'warning');
          showLogin();
          return;
        }
        const data = await res.json();
        if (data.status === 'ok') {
          if (!data.has_keys && (!data.adbkey || !data.adbkey.trim())) {
            showToast('No ADB keys found on router yet.', 'warning');
            return;
          }

          const connectedDevs = Array.isArray(data.devices) ? data.devices : [];
          const manifest = {
            format: "adbmax",
            version: "1.0",
            exported_at: new Date().toISOString(),
            source_router: "MAXNET Gateway (10.0.0.1)",
            device_count: connectedDevs.length,
            devices: connectedDevs.map(d => ({
              serial: d.serial || d.bus || 'unknown',
              brand: d.brand || 'Android',
              model: d.model || d.raw_model || 'Handset',
              manufacturer: d.manufacturer || '',
              adb_status: d.adb_status || (d.adb_enabled ? 'device' : 'unauthorized'),
              has_keys: true
            }))
          };

          const zipEntries = {
            'manifest.json': strToU8(JSON.stringify(manifest, null, 2)),
            'adbkey': strToU8(data.adbkey || ''),
            'adbkey.pub': strToU8(data.adbkey_pub || '')
          };

          // Also archive per-device metadata files
          manifest.devices.forEach(d => {
            if (d.serial && d.serial !== 'unknown') {
              zipEntries[`devices/${d.serial}.info`] = strToU8(JSON.stringify(d, null, 2));
            }
          });

          const zipData = zipSync(zipEntries);
          const blob = new Blob([zipData], { type: 'application/octet-stream' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const dt = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          a.download = `maxnet_adb_backup_${dt}.adbmax`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          showToast(`Exported ${manifest.devices.length || 1} device key(s) to .adbmax package!`, 'success');
        } else {
          showToast(data.message || 'Failed to export ADB keys', 'danger');
        }
      } catch (e) {
        showToast('Error exporting ADB keys: ' + e.message, 'danger');
      }
    }

export async function handleAdbKeyFileUpload(input) {
      if (!input || !input.files || !input.files[0]) return;
      const file = input.files[0];
      const selectorBox = document.getElementById('adbImportDeviceSelector');
      const countLabel = document.getElementById('adbImportDeviceCountLabel');
      const listItems = document.getElementById('adbImportDeviceListItems');
      const submitBtn = document.getElementById('btnSubmitAdbImport');
      const dz = document.getElementById('adbKeyDropzone');
      const dzTitle = document.getElementById('adbKeyFileTitle');
      const dzMeta = document.getElementById('adbKeyFileMeta');

      if (!file.name.toLowerCase().endsWith('.adbmax')) {
        window._pendingAdbImport = null;
        input.value = '';
        if (selectorBox) selectorBox.style.display = 'none';
        if (dz) dz.classList.remove('has-file');
        if (dzTitle) dzTitle.textContent = 'Choose .adbmax file';
        if (dzMeta) dzMeta.textContent = 'Tap or drag & drop a MaxNet .adbmax backup';
        if (submitBtn) submitBtn.textContent = 'Import & Authorize';
        showToast('Only .adbmax backup files are supported.', 'warning');
        return;
      }

      setAdbImportStatus('', '');
      if (dz) dz.classList.add('has-file');
      if (dzTitle) dzTitle.textContent = file.name;
      if (dzMeta) dzMeta.textContent = `${(file.size / 1024).toFixed(1)} KB • Verifying package…`;
      setAdbImportBusy(true, 'Reading .adbmax package…', 'Extracting manifest and checking RSA key integrity', 'Reading…');
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 40)));

      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const unzipped = unzipSync(buf);
        let manifest = null;
        if (unzipped['manifest.json']) {
          try {
            manifest = JSON.parse(strFromU8(unzipped['manifest.json']));
          } catch (err) {}
        }

        const keyData = unzipped['adbkey'] ? strFromU8(unzipped['adbkey']) : '';
        const pubData = unzipped['adbkey.pub'] ? strFromU8(unzipped['adbkey.pub']) : '';
        if (!keyData || !keyData.includes('PRIVATE KEY')) {
          window._pendingAdbImport = null;
          input.value = '';
          if (selectorBox) selectorBox.style.display = 'none';
          if (dz) dz.classList.remove('has-file');
          if (dzTitle) dzTitle.textContent = 'Choose .adbmax file';
          if (dzMeta) dmText(dzMeta, 'Tap or drag & drop a MaxNet .adbmax backup');
          setAdbImportBusy(false, '', '', 'Import & Authorize');
          setAdbImportStatus('error', 'Invalid .adbmax package: missing ADB private key.');
          showToast('Invalid .adbmax package: missing ADB private key.', 'danger');
          return;
        }

        window._pendingAdbImport = {
          manifest,
          keyData,
          pubData,
          unzipped,
          filename: file.name
        };

        const devices = (manifest && Array.isArray(manifest.devices) && manifest.devices.length > 0)
          ? manifest.devices
          : [{ serial: 'adb_master_keypair', model: 'Master RSA Keypair', brand: 'MAXNET / Android', adb_status: 'ready' }];

        if (countLabel) countLabel.textContent = `Detected Devices (${devices.length})`;
        if (listItems) {
          listItems.innerHTML = devices.map((d, idx) => `
            <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:7px 10px; background:var(--card, #111319); border:1px solid var(--border-sub, rgba(255,255,255,0.06)); border-radius:6px; font-size:11.5px; cursor:pointer;">
              <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                <input type="checkbox" class="adb-import-dev-check" data-idx="${idx}" checked style="accent-color:var(--mn-accent, #f97316);">
                <span style="font-weight:700; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(d.brand || 'Device')} ${escapeHtml(d.model || '')}</span>
                <span style="font-family:var(--font-mono); font-size:10px; color:var(--text-dim);">(${escapeHtml(d.serial || 'serial')})</span>
              </div>
              <span class="card-badge emerald" style="font-size:9.5px; flex-shrink:0;">READY</span>
            </label>
          `).join('');
        }

        if (dzMeta) dzMeta.textContent = `${(file.size / 1024).toFixed(1)} KB • Ready to import`;
        if (selectorBox) selectorBox.style.display = 'flex';
        setAdbImportBusy(false, '', '', `IMPORT (${devices.length} DEVICES)`);
        setAdbImportStatus('success', `Verified ${file.name} (${devices.length} device entry). Tap Import to apply.`);
        showToast(`Loaded ${devices.length} device(s) from ${file.name}.`, 'info');
      } catch (e) {
        window._pendingAdbImport = null;
        input.value = '';
        if (selectorBox) selectorBox.style.display = 'none';
        if (dz) dz.classList.remove('has-file');
        if (dzTitle) dzTitle.textContent = 'Choose .adbmax file';
        if (dzMeta) dzMeta.textContent = 'Tap or drag & drop a MaxNet .adbmax backup';
        setAdbImportBusy(false, '', '', 'Import & Authorize');
        setAdbImportStatus('error', 'Failed to read .adbmax archive: ' + e.message);
        showToast('Failed to read .adbmax archive: ' + e.message, 'danger');
      }
    }

function dmText(el, t) { if (el) el.textContent = t; }

export function toggleSelectAllAdbDevices(checked) {
      const checks = document.querySelectorAll('.adb-import-dev-check');
      checks.forEach(c => { c.checked = checked; });
      const submitBtn = document.getElementById('btnSubmitAdbImport');
      const selCount = checked ? checks.length : 0;
      if (submitBtn && !window._adbImportBusy) submitBtn.textContent = `IMPORT (${selCount} DEVICES)`;
    }

export async function submitImportAdbKeys() {
      if (window._adbImportBusy) return;
      if (!window._pendingAdbImport || !window._pendingAdbImport.keyData) {
        setAdbImportStatus('error', 'Please choose a valid .adbmax file first.');
        showToast('Please choose a valid .adbmax file first.', 'warning');
        return;
      }
      const checks = document.querySelectorAll('.adb-import-dev-check:checked');
      if (checks.length === 0) {
        setAdbImportStatus('error', 'Please select at least one device to import.');
        showToast('Please select at least one device to import.', 'warning');
        return;
      }
      const payload = {
        format: 'adbmax',
        adbkey: window._pendingAdbImport.keyData,
        adbkey_pub: window._pendingAdbImport.pubData || '',
        selected_count: checks.length
      };

      setAdbImportStatus('', '');
      setAdbImportBusy(true, 'Importing .adbmax keys…', 'Saving RSA keypair and restarting ADB server on router', 'Importing…');

      try {
        showToast('Importing .adbmax keys & restarting ADB...', 'info');
        const res = await apiFetch('/cgi-bin/device?action=import_keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.status === 'ok') {
          const working = Number(data.working_devices || 0);
          const total = Number(data.total_devices || 0);
          const okMsg = working > 0
            ? `Imported! ${working}/${total} device(s) authorized.`
            : (data.message || '.adbmax keys imported and ADB restarted.');
          setAdbImportBusy(false, '', '', 'Done');
          setAdbImportStatus('success', okMsg);
          showToast(okMsg, 'success');
          fetchAdbDeviceList();
          setTimeout(() => {
            if (!window._adbImportBusy) closeImportAdbKeysModal();
            fetchAdbDeviceList();
            fetchData();
          }, 900);
        } else {
          const errMsg = data.message || 'Failed to import .adbmax keys';
          setAdbImportBusy(false, '', '', `IMPORT (${checks.length} DEVICES)`);
          setAdbImportStatus('error', errMsg);
          showToast(errMsg, 'danger');
        }
      } catch (e) {
        const errMsg = 'Error importing .adbmax keys: ' + e.message;
        setAdbImportBusy(false, '', '', `IMPORT (${checks.length} DEVICES)`);
        setAdbImportStatus('error', errMsg);
        showToast(errMsg, 'danger');
      }
    }

export function formatAdbRelativeTime(msRaw) {
      const ms = parseInt(msRaw, 10);
      if (isNaN(ms) || ms <= 0) return '--';
      const diff = Math.floor((Date.now() - ms) / 1000);
      if (diff >= 0 && diff < 60) return 'just now';
      if (diff >= 60 && diff < 3600) return `${Math.floor(diff / 60)}m ago`;
      if (diff >= 3600 && diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
      const d = new Date(ms);
      if (isNaN(d.getTime())) return '--';
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    }

export function formatAdbFileSize(bytesRaw) {
      const b = Number(bytesRaw || 0);
      if (!Number.isFinite(b) || b <= 0) return '0 B';
      if (b < 1024) return `${b} B`;
      if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
      if (b < 1073741824) return `${(b / 1048576).toFixed(1)} MB`;
      return `${(b / 1073741824).toFixed(2)} GB`;
    }

export function cleanAdbPhoneHref(raw) {
      return String(raw || '').replace(/[^0-9+*#]/g, '');
    }

export function cleanAdbWaDigits(raw) {
      return String(raw || '').replace(/[^0-9]/g, '');
    }

export function _adbGroupWrap(title, count, innerHtml) {
      return `<div class="mn-notif-day-section"><div class="dm-group-hdr-wrap"><div class="dm-group-header"><span class="dm-group-title">${escapeHtml(title)}</span><span class="dm-group-count">${count}</span></div></div><div class="dm-group-list">${innerHtml}</div></div>`;
    }

export function expandAdbTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('adbTopSearchWrap');
      const inp = document.getElementById('adbTopSearchInput');
      if (!bar || !wrap) return;
      const view = window._currentAdbSubView || '';
      const phMap = { sms: 'Search messages...', calls: 'Search calls...', contacts: 'Search contacts...', apps: 'Search apps...', files: 'Search files...' };
      if (inp) inp.placeholder = phMap[view] || 'Search...';
      window._adbSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (inp) setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
    }

export function collapseAdbTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('adbTopSearchWrap');
      const inp = document.getElementById('adbTopSearchInput');
      const clr = document.getElementById('adbTopSearchClearBtn');
      const dot = document.getElementById('adbSearchCollapsedDot');
      window._adbSearchOpen = false;
      if (bar) bar.classList.remove('tr-search-expanded');
      if (wrap) wrap.style.display = 'none';
      const hasVal = Boolean(inp && inp.value.trim());
      if (dot) dot.style.display = hasVal ? 'block' : 'none';
      if (clr) clr.style.display = hasVal ? 'inline-flex' : 'none';
    }

export function clearAdbTopSearch() {
      const inp = document.getElementById('adbTopSearchInput');
      if (inp) inp.value = '';
      onAdbTopSearch('');
    }

export function onAdbTopSearch(val) {
      const q = String(val || '');
      const clr = document.getElementById('adbTopSearchClearBtn');
      const dot = document.getElementById('adbSearchCollapsedDot');
      if (clr) clr.style.display = q.trim() ? 'inline-flex' : 'none';
      if (dot) dot.style.display = (!window._adbSearchOpen && q.trim()) ? 'block' : 'none';
      const view = window._currentAdbSubView || '';
      if (view === 'sms') filterAdbSmsPage(q);
      else if (view === 'calls') filterAdbCallsPage(q);
      else if (view === 'contacts') filterAdbContactsPage(q);
      else if (view === 'apps') filterAdbAppsPage(q);
      else if (view === 'files') filterAdbFilesPage(q);
    }

export function refreshCurrentAdbView() {
      const view = window._currentAdbSubView || '';
      if (!window._currentAdbDeviceDetail) {
        fetchAdbDeviceList();
      } else if (view === 'sms') {
        fetchAdbSmsPage();
      } else if (view === 'calls') {
        fetchAdbCallsPage();
      } else if (view === 'contacts') {
        fetchAdbContactsPage();
      } else if (view === 'apps') {
        fetchAdbAppsPage(window._adbAppsFilter || 'user');
      } else if (view === 'files') {
        fetchAdbFilesPage(window._adbFilesPath || '/sdcard/Download');
      } else {
        fetchAdbDeviceList();
      }
    }

export function _getAdbAppIconHtml(pkg, shortName) {
      const p = String(pkg || '').toLowerCase();
      const brands = [
        [/whatsapp/, '#25D366', '<path fill="#fff" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.1 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.2-.7-2.6-1-4.3-3.7-4.4-3.9-.1-.2-1.1-1.4-1.1-2.7s.7-1.9 1-2.2c.2-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.5-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.8-1c.2-.2.4-.2.7-.1l2 .9c.3.1.5.2.5.3.1.2.1.8-.1 1.4z"/>'],
        [/youtube/, '#FF0000', '<rect x="2" y="5" width="20" height="14" rx="4" fill="#fff"/><polygon points="10,9 16,12 10,15" fill="#FF0000"/>'],
        [/instagram/, 'linear-gradient(135deg,#833AB4,#FD1D1D,#FCAF45)', '<rect x="4" y="4" width="16" height="16" rx="5" fill="none" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="3.6" fill="none" stroke="#fff" stroke-width="2"/><circle cx="17" cy="7" r="1.2" fill="#fff"/>'],
        [/telegram/, '#26A5E4', '<path fill="#fff" d="M21 4L3 11.2l5.8 2 2.2 6.8 3.2-3.6 4.7 3.4L21 4zM9.2 12.6l8-5-6.2 6.4-.3 3.2-1.5-4.6z"/>'],
        [/chrome/, 'linear-gradient(135deg,#4285F4,#34A853,#FBBC05,#EA4335)', '<circle cx="12" cy="12" r="4.5" fill="#fff"/>'],
        [/facebook|katana/, '#1877F2', '<path fill="#fff" d="M14 21v-8h2.7l.4-3H14V8.2c0-.9.3-1.5 1.6-1.5h1.6V4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1V10H8v3h2.8v8H14z"/>'],
        [/spotify/, '#1DB954', '<path fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round" d="M5 9.5c4.5-1.4 9.5-1.1 13.8.9M6 13c3.8-1 8-.8 11.5.8M7 16.5c3-.8 6.4-.6 9.2.7"/>'],
        [/netflix/, '#141414', '<path fill="#E50914" d="M7 3h3l4 11.5V3h3v18h-3l-4-11.5V21H7z"/>'],
        [/snapchat/, '#FFFC00', '<circle cx="12" cy="10" r="4.5" fill="#111" opacity=".88"/><path d="M6 17.5c1.5-.8 3-1.5 6-1.5s4.5.7 6 1.5" stroke="#111" stroke-width="2" fill="none" stroke-linecap="round"/>'],
        [/gmail|gm$/, '#EA4335', '<path fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round" d="M4 7v10h16V7l-8 6-8-6z"/>'],
        [/maps/, '#34A853', '<path fill="#fff" d="M12 3a6 6 0 0 0-6 6c0 4.5 6 12 6 12s6-7.5 6-12a6 6 0 0 0-6-6zm0 8.2a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4z"/>'],
        [/vending|play\.store/, 'linear-gradient(135deg,#00C853,#00B0FF)', '<polygon points="6,4 20,12 6,20" fill="#fff"/>'],
        [/twitter|x\.android/, '#111827', '<path fill="#fff" d="M18.2 3h3l-6.6 7.5L22.4 21h-6.1l-4.8-6.3L6 21H3l7-8L2.6 3h6.3l4.3 5.7L18.2 3z"/>'],
        [/phone|dialer|telecom/, '#16A34A', '<path fill="#fff" d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.2c1.1.4 2.3.6 3.6.6a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.4a1 1 0 0 1 1 1c0 1.3.2 2.5.6 3.6a1 1 0 0 1-.2 1l-2.2 2.2z"/>'],
        [/messaging|mms|sms/, '#2563EB', '<path fill="#fff" d="M4 5h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 4V7a2 2 0 0 1 2-2z"/>'],
        [/camera/, '#475569', '<circle cx="12" cy="12" r="4" fill="#fff"/><path fill="none" stroke="#fff" stroke-width="2" d="M4 8h3l2-2h6l2 2h3v10H4z"/>'],
        [/settings/, '#64748B', '<circle cx="12" cy="12" r="3" fill="none" stroke="#fff" stroke-width="2"/><path fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>'],
        [/jio/, '#0A2885', '<text x="12" y="15.5" text-anchor="middle" fill="#fff" font-size="9.5" font-weight="900">Jio</text>'],
        [/pay|gpay|nbu\.paisa|phonepe|paytm/, '#4F46E5', '<text x="12" y="16" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">₹</text>'],
        [/amazon|shop/, '#F59E0B', '<path fill="none" stroke="#111" stroke-width="2.2" stroke-linecap="round" d="M5 14c3.5 3.2 10.5 3.2 14 0"/>'],
        [/gallery|photos/, 'linear-gradient(135deg,#F43F5E,#F59E0B)', '<rect x="4" y="5" width="16" height="14" rx="2.5" fill="none" stroke="#fff" stroke-width="2"/><circle cx="9" cy="10" r="1.5" fill="#fff"/><path d="M5 17l5-5 3 3 3-3 3 5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>'],
        [/files|documents|myfiles/, '#0EA5E9', '<path fill="#fff" d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6z"/>'],
        [/clock|deskclock/, '#1E293B', '<circle cx="12" cy="12" r="8" fill="none" stroke="#38bdf8" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'],
        [/calc/, '#0F766E', '<rect x="5" y="3" width="14" height="18" rx="2.5" fill="none" stroke="#fff" stroke-width="2"/><line x1="8.5" y1="8" x2="15.5" y2="8" stroke="#fff" stroke-width="2"/>'],
        [/reddit/, '#FF4500', '<circle cx="12" cy="13" r="5" fill="#fff"/><circle cx="10" cy="12.5" r="1" fill="#FF4500"/><circle cx="14" cy="12.5" r="1" fill="#FF4500"/>']
      ];
      for (const [re, bg, svgInner] of brands) {
        if (re.test(p)) {
          return `<div class="adb-app-icon" style="background:${bg};"><svg viewBox="0 0 24 24">${svgInner}</svg></div>`;
        }
      }
      const palette = [
        'linear-gradient(135deg,#6366f1,#8b5cf6)',
        'linear-gradient(135deg,#0ea5e9,#06b6d4)',
        'linear-gradient(135deg,#10b981,#14b8a6)',
        'linear-gradient(135deg,#f59e0b,#f97316)',
        'linear-gradient(135deg,#ec4899,#f43f5e)',
        'linear-gradient(135deg,#3b82f6,#2563eb)',
        'linear-gradient(135deg,#8b5cf6,#d946ef)',
        'linear-gradient(135deg,#22c55e,#16a34a)'
      ];
      let h = 0;
      for (let i = 0; i < p.length; i++) h = ((h * 31) + p.charCodeAt(i)) >>> 0;
      const bg = palette[h % palette.length];
      const lbl = String(shortName || p.split('.').pop() || 'A').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'A';
      return `<div class="adb-app-icon" style="background:${bg};">${escapeHtml(lbl)}</div>`;
    }

export function switchAdbSubView(view, pushHistory = true) {
      window._currentAdbSubView = view;
      const views = {
        'controls': document.getElementById('adbDetailView'),
        'sms': document.getElementById('adbSmsPageView'),
        'calls': document.getElementById('adbCallsPageView'),
        'contacts': document.getElementById('adbContactsPageView'),
        'apps': document.getElementById('adbAppsPageView'),
        'files': document.getElementById('adbFilesPageView')
      };

      Object.values(views).forEach(v => { if (v) v.style.display = 'none'; });
      if (views[view]) views[view].style.display = 'flex';

      document.querySelectorAll('.adb-sub-tab').forEach(t => {
        t.classList.toggle('active', t.getAttribute('data-subview') === view);
      });

      const inp = document.getElementById('adbTopSearchInput');
      if (inp) inp.value = '';
      collapseAdbTopSearch();
      if (typeof updateSettingsPageActions === 'function') updateSettingsPageActions('acc-adb-device');

      const refLbl = document.getElementById('adbMenuRefreshLabel');
      const refMap = { sms: 'Refresh Messages', calls: 'Refresh Calls', contacts: 'Refresh Contacts', apps: 'Refresh Apps', files: 'Refresh Files', controls: 'Refresh Devices' };
      if (refLbl) refLbl.textContent = refMap[view] || 'Refresh Devices';
      if (typeof _syncAdbMoreMenuItems === 'function') _syncAdbMoreMenuItems();

      const devName = (document.getElementById('dispDevModelTitle') || {}).textContent || S.selectedAdbSerial || 'Device';
      const navTitle = document.getElementById('settingsDetailNavTitle');
      if (navTitle) {
        if (view === 'controls') {
          navTitle.textContent = devName;
        } else {
          const titles = { 'sms': 'Messages', 'calls': 'Calls', 'contacts': 'Contacts', 'apps': 'Apps', 'files': 'Files' };
          navTitle.textContent = titles[view] || devName;
        }
      }

      if (pushHistory && window._currentAdbDeviceDetail) {
        const ser = encodeURIComponent(window._currentAdbDeviceDetail);
        if (view && view !== 'controls') {
          const target = `#setting=acc-adb-device&dev=${ser}&sub=${encodeURIComponent(view)}`;
          if (window.location.hash !== target) {
            try {
              history.pushState({ tab: 'settings', page: 'adb-sub-view', serial: window._currentAdbDeviceDetail, sub: view }, '', target);
            } catch (e) {}
          }
        }
      }

      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();

      if (view === 'sms') {
        if (!window._cachedAdbSms || window._cachedAdbSms.length === 0) fetchAdbSmsPage();
      } else if (view === 'calls') {
        if (!window._cachedAdbCalls || window._cachedAdbCalls.length === 0) fetchAdbCallsPage();
      } else if (view === 'contacts') {
        if (!window._cachedAdbContacts || window._cachedAdbContacts.length === 0) fetchAdbContactsPage();
      } else if (view === 'apps') {
        if (!window._cachedAdbApps || window._cachedAdbApps.length === 0) fetchAdbAppsPage(window._adbAppsFilter || 'user');
      } else if (view === 'files') {
        fetchAdbFilesPage(window._adbFilesPath || '/sdcard/Download');
      }
    }

export async function fetchAdbSmsPage(btn) {
      const container = document.getElementById('adbSmsPageContainer');
      if (btn) btn.classList.add('rotating');

      if (container && (!window._cachedAdbSms || window._cachedAdbSms.length === 0)) {
        container.innerHTML = `<div style="text-align:center; padding:26px; color:var(--text-dim); font-size:12px;">Loading messages from handset...</div>`;
      }

      try {
        const res = await apiFetch(`/cgi-bin/device?action=sms&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`);
        const data = await res.json();
        const msgs = Array.isArray(data.messages) ? data.messages : [];
        window._cachedAdbSms = msgs;
        const searchInput = document.getElementById('adbTopSearchInput');
        if (searchInput && window._currentAdbSubView === 'sms') searchInput.placeholder = msgs.length > 0 ? `Search ${msgs.length} messages...` : 'Search messages...';
        renderAdbSmsPageList(msgs);
      } catch (e) {
        if (container) container.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">Failed to load messages: ${escapeHtml(e.message)}</div>`;
      } finally {
        if (btn) setTimeout(() => btn.classList.remove('rotating'), 600);
      }
    }

export async function deleteAdbSms(smsId, btn) {
      if (!smsId) {
        showToast('Cannot delete message without ID', 'warning');
        return;
      }
      if (!confirm('Delete this message from the phone?')) return;
      if (btn) btn.disabled = true;
      try {
        const res = await apiFetch(`/cgi-bin/device?action=sms_delete&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: String(smsId) })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          window._cachedAdbSms = (window._cachedAdbSms || []).filter(m => String(m.id) !== String(smsId));
          const q = (document.getElementById('adbTopSearchInput') || {}).value || '';
          filterAdbSmsPage(q);
          showToast('Message deleted', 'success');
        } else {
          showToast((data && data.message) || 'Delete failed (Android restricts non-default SMS delete)', 'warning');
        }
      } catch (e) {
        showToast('Delete error: ' + e.message, 'danger');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

export function renderAdbSmsPageList(list) {
      const container = document.getElementById('adbSmsPageContainer');
      if (!container) return;
      if (!list || list.length === 0) {
        container.innerHTML = _adbGroupWrap('Messages', 0, `<div style="text-align:center; padding:24px; color:var(--text-dim); font-size:12px;">No messages found on device.</div>`);
        return;
      }

      const rowsHtml = list.map(m => {
        const timeStr = formatAdbRelativeTime(m.date);
        const isIncoming = String(m.type) === '1';
        const addr = String(m.address || 'Unknown');
        const telAddr = cleanAdbPhoneHref(addr);
        const icoCol = isIncoming ? '#10b981' : '#38bdf8';
        const dirLabel = isIncoming ? 'Inbox' : 'Sent';
        const arrowSvg = isIncoming
          ? '<svg viewBox="0 0 24 24" style="width:14px; height:14px; stroke:currentColor; fill:none; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round;"><line x1="17" y1="7" x2="7" y2="17"/><polyline points="17 17 7 17 7 7"/></svg>'
          : '<svg viewBox="0 0 24 24" style="width:14px; height:14px; stroke:currentColor; fill:none; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round;"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>';
        const bodyTxt = String(m.body || '');

        return `
          <div class="adb-list-card">
            <div class="snc-icon-box" style="color:${icoCol}; width:32px; height:32px; min-width:32px; margin-top:2px;">
              ${arrowSvg}
            </div>
            <div style="display:flex; flex-direction:column; gap:5px; flex:1; min-width:0;">
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                <strong style="color:var(--text-main); font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(addr)}</strong>
                <span style="font-size:10.5px; color:var(--text-dim); white-space:nowrap;">${escapeHtml(timeStr)}</span>
              </div>
              <div style="font-size:12px; color:var(--text-muted); line-height:1.45; word-break:break-word; white-space:pre-wrap;">${escapeHtml(bodyTxt)}</div>
              <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-top:3px;">
                <span class="mn-pill ${isIncoming ? 'mn-pill-good' : 'mn-pill-neutral'}" style="font-size:9.5px; padding:2px 7px;">${dirLabel}</span>
                <div style="display:flex; align-items:center; gap:6px;">
                  <button type="button" class="adb-mini-btn" title="Copy text" data-copy="${escapeHtml(bodyTxt)}" onclick="copyTextToClipboard(this.getAttribute('data-copy'), 'Message copied')">
                    <svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  </button>
                  ${telAddr ? `<a class="adb-mini-btn is-sms" title="Reply SMS" href="sms:${escapeHtml(telAddr)}"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></a>` : ''}
                  ${m.id ? `<button type="button" class="adb-mini-btn is-del" title="Delete message" data-sms-id="${escapeHtml(String(m.id))}" onclick="deleteAdbSms(this.getAttribute('data-sms-id'), this)"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg></button>` : ''}
                </div>
              </div>
            </div>
          </div>
        `;
      }).join('');
      container.innerHTML = _adbGroupWrap('Messages', list.length, rowsHtml);
    }

export function filterAdbSmsPage(query) {
      const q = (query || '').toLowerCase().trim();
      const list = window._cachedAdbSms || [];
      if (!q) { renderAdbSmsPageList(list); return; }
      renderAdbSmsPageList(list.filter(m => (m.address || '').toLowerCase().includes(q) || (m.body || '').toLowerCase().includes(q)));
    }

export async function fetchAdbCallsPage(btn) {
      const container = document.getElementById('adbCallsPageContainer');
      if (btn) btn.classList.add('rotating');

      if (container && (!window._cachedAdbCalls || window._cachedAdbCalls.length === 0)) {
        container.innerHTML = `<div style="text-align:center; padding:26px; color:var(--text-dim); font-size:12px;">Loading calls from handset...</div>`;
      }

      try {
        const res = await apiFetch(`/cgi-bin/device?action=call_logs&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`);
        const data = await res.json();
        const logs = Array.isArray(data.call_logs) ? data.call_logs : [];
        window._cachedAdbCalls = logs;
        const searchInput = document.getElementById('adbTopSearchInput');
        if (searchInput && window._currentAdbSubView === 'calls') searchInput.placeholder = logs.length > 0 ? `Search ${logs.length} calls...` : 'Search calls...';
        renderAdbCallsPageList(logs);
      } catch (e) {
        if (container) container.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">Failed to load calls: ${escapeHtml(e.message)}</div>`;
      } finally {
        if (btn) setTimeout(() => btn.classList.remove('rotating'), 600);
      }
    }

export function renderAdbCallsPageList(list) {
      const container = document.getElementById('adbCallsPageContainer');
      if (!container) return;
      if (!list || list.length === 0) {
        container.innerHTML = _adbGroupWrap('Calls', 0, `<div style="text-align:center; padding:24px; color:var(--text-dim); font-size:12px;">No call logs recorded on device.</div>`);
        return;
      }

      const rowsHtml = list.map(c => {
        const timeStr = formatAdbRelativeTime(c.date);
        const typeStr = String(c.type || '');
        let icoCol = '#38bdf8';
        let typeLabel = 'Outgoing';
        let arrowSvg = '<svg viewBox="0 0 24 24" style="width:14px; height:14px; stroke:currentColor; fill:none; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round;"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>';
        if (typeStr === '1') {
          icoCol = '#10b981';
          typeLabel = 'Incoming';
          arrowSvg = '<svg viewBox="0 0 24 24" style="width:14px; height:14px; stroke:currentColor; fill:none; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round;"><line x1="17" y1="7" x2="7" y2="17"/><polyline points="17 17 7 17 7 7"/></svg>';
        } else if (typeStr === '3') {
          icoCol = '#ef4444';
          typeLabel = 'Missed';
          arrowSvg = '<svg viewBox="0 0 24 24" style="width:14px; height:14px; stroke:currentColor; fill:none; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round;"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
        }
        const durSec = parseInt(c.duration || '0', 10);
        const durFmt = durSec >= 60 ? `${Math.floor(durSec / 60)}m ${durSec % 60}s` : `${durSec}s`;
        const num = String(c.number || '');
        const telNum = cleanAdbPhoneHref(num);
        const titleTxt = (c.name && c.name !== 'NULL') ? c.name : (num || 'Private Number');
        const subLine = (c.name && c.name !== 'NULL' && num) ? `${num} • ${timeStr} • ${durFmt}` : `${typeLabel} • ${timeStr} • ${durFmt}`;

        return `
          <div class="adb-list-card" style="align-items:center;">
            <div class="snc-icon-box" style="color:${icoCol}; width:32px; height:32px; min-width:32px;">
              ${arrowSvg}
            </div>
            <div style="display:flex; flex-direction:column; gap:2px; flex:1; min-width:0;">
              <strong style="color:var(--text-main); font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(titleTxt)}</strong>
              <span style="font-size:11px; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(subLine)}</span>
            </div>
            ${telNum ? `
              <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                <a class="adb-mini-btn is-call" title="Call from browser" href="tel:${escapeHtml(telNum)}">
                  <svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                </a>
                <a class="adb-mini-btn is-sms" title="Send SMS" href="sms:${escapeHtml(telNum)}">
                  <svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                </a>
                <button type="button" class="adb-mini-btn" title="Copy number" data-copy="${escapeHtml(num)}" onclick="copyTextToClipboard(this.getAttribute('data-copy'), 'Number copied')">
                  <svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');
      container.innerHTML = _adbGroupWrap('Recent Calls', list.length, rowsHtml);
    }

export function filterAdbCallsPage(query) {
      const q = (query || '').toLowerCase().trim();
      const list = window._cachedAdbCalls || [];
      if (!q) { renderAdbCallsPageList(list); return; }
      renderAdbCallsPageList(list.filter(c => (c.number || '').toLowerCase().includes(q) || (c.name || '').toLowerCase().includes(q)));
    }

export async function fetchAdbContactsPage(btn) {
      const container = document.getElementById('adbContactsPageContainer');
      if (btn) btn.classList.add('rotating');

      if (container && (!window._cachedAdbContacts || window._cachedAdbContacts.length === 0)) {
        container.innerHTML = `<div style="text-align:center; padding:26px; color:var(--text-dim); font-size:12px;">Loading contacts from handset...</div>`;
      }

      try {
        const res = await apiFetch(`/cgi-bin/device?action=contacts&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`);
        const data = await res.json();
        const contacts = Array.isArray(data.contacts) ? data.contacts : [];
        window._cachedAdbContacts = contacts;
        const searchInput = document.getElementById('adbTopSearchInput');
        if (searchInput && window._currentAdbSubView === 'contacts') searchInput.placeholder = contacts.length > 0 ? `Search ${contacts.length} contacts...` : 'Search contacts...';
        renderAdbContactsPageList(contacts);
      } catch (e) {
        if (container) container.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">Failed to load contacts: ${escapeHtml(e.message)}</div>`;
      } finally {
        if (btn) setTimeout(() => btn.classList.remove('rotating'), 600);
      }
    }

export function renderAdbContactsPageList(list) {
      const container = document.getElementById('adbContactsPageContainer');
      if (!container) return;
      if (!list || list.length === 0) {
        container.innerHTML = _adbGroupWrap('Contacts', 0, `<div style="text-align:center; padding:24px; color:var(--text-dim); font-size:12px;">No contacts found on device.</div>`);
        return;
      }

      const rowsHtml = list.map(c => {
        const name = String(c.name || 'Unnamed Contact');
        const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('') || '?';
        const num = String(c.number || '');
        const telNum = cleanAdbPhoneHref(num);
        const waDigits = cleanAdbWaDigits(num);

        return `
          <div class="adb-list-card" style="align-items:center;">
            <div style="width:34px; height:34px; min-width:34px; border-radius:50%; background:rgba(168,85,247,0.14); border:1px solid rgba(168,85,247,0.28); color:#c084fc; font-size:12px; font-weight:700; display:flex; align-items:center; justify-content:center;">
              ${escapeHtml(initials)}
            </div>
            <div style="display:flex; flex-direction:column; gap:2px; flex:1; min-width:0;">
              <strong style="color:var(--text-main); font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(name)}</strong>
              <span style="font-size:11.5px; color:var(--text-muted); font-family:var(--font-mono); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(num || '--')}</span>
            </div>
            ${telNum ? `
              <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                <a class="adb-mini-btn is-call" title="Call from browser" href="tel:${escapeHtml(telNum)}">
                  <svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                </a>
                <a class="adb-mini-btn is-sms" title="Send SMS" href="sms:${escapeHtml(telNum)}">
                  <svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                </a>
                ${waDigits.length >= 7 ? `<a class="adb-mini-btn is-wa" title="Open in WhatsApp" href="https://wa.me/${escapeHtml(waDigits)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></a>` : ''}
                <button type="button" class="adb-mini-btn" title="Copy number" data-copy="${escapeHtml(num)}" onclick="copyTextToClipboard(this.getAttribute('data-copy'), 'Number copied')">
                  <svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');
      container.innerHTML = _adbGroupWrap('Contacts', list.length, rowsHtml);
    }

export function filterAdbContactsPage(query) {
      const q = (query || '').toLowerCase().trim();
      const list = window._cachedAdbContacts || [];
      if (!q) { renderAdbContactsPageList(list); return; }
      renderAdbContactsPageList(list.filter(c => (c.name || '').toLowerCase().includes(q) || (c.number || '').toLowerCase().includes(q)));
    }

export function switchAdbAppsFilter(filter) {
      const f = (filter === 'system') ? 'system' : 'user';
      window._adbAppsFilter = f;
      const tabsEl = document.getElementById('adbAppsFilterTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-appfilter') === f;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      fetchAdbAppsPage(f);
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export async function fetchAdbAppsPage(filter, btn) {
      const f = (filter === 'system' || filter === 'all') ? filter : 'user';
      window._adbAppsFilter = f;
      const container = document.getElementById('adbAppsPageContainer');
      if (btn) btn.classList.add('rotating');
      if (container) {
        container.innerHTML = `<div style="text-align:center; padding:26px; color:var(--text-dim); font-size:12px;">Loading ${escapeHtml(f)} apps...</div>`;
      }
      try {
        const res = await apiFetch(`/cgi-bin/device?action=apps&filter=${encodeURIComponent(f)}&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`);
        const data = await res.json();
        const apps = Array.isArray(data.apps) ? data.apps : [];
        window._cachedAdbApps = apps;
        const searchInput = document.getElementById('adbTopSearchInput');
        if (searchInput && window._currentAdbSubView === 'apps') searchInput.placeholder = apps.length > 0 ? `Search ${apps.length} ${f} apps...` : 'Search apps...';
        renderAdbAppsPageList(apps);
      } catch (e) {
        if (container) container.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">Failed to load apps: ${escapeHtml(e.message)}</div>`;
      } finally {
        if (btn) setTimeout(() => btn.classList.remove('rotating'), 600);
      }
    }

export function renderAdbAppsPageList(list) {
      const container = document.getElementById('adbAppsPageContainer');
      if (!container) return;
      const isSys = window._adbAppsFilter === 'system';
      const grpLabel = isSys ? 'System Apps' : 'User Apps';
      if (!list || list.length === 0) {
        container.innerHTML = _adbGroupWrap(grpLabel, 0, `<div style="text-align:center; padding:24px; color:var(--text-dim); font-size:12px;">No apps found.</div>`);
        return;
      }
      const rowsHtml = list.map(pkgRaw => {
        const pkg = String(pkgRaw || '');
        const shortName = pkg.split('.').slice(-1)[0] || pkg;
        const safeId = 'adbAppInfo_' + pkg.replace(/[^a-zA-Z0-9]/g, '_');
        return `
          <div class="adb-list-card">
            ${_getAdbAppIconHtml(pkg, shortName)}
            <div style="flex:1; min-width:0;">
              <div style="color:var(--text-main); font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(shortName)}</div>
              <div style="color:var(--text-muted); font-size:11px; font-family:var(--font-mono); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(pkg)}</div>
              <div class="adb-app-chip-row">
                <button type="button" class="adb-ctrl-pill is-primary" style="height:26px; padding:0 9px; font-size:11px;" data-pkg="${escapeHtml(pkg)}" data-op="start" onclick="runAdbAppAction(this.getAttribute('data-pkg'), 'start', this)">Start</button>
                <button type="button" class="adb-ctrl-pill is-warn" style="height:26px; padding:0 9px; font-size:11px;" data-pkg="${escapeHtml(pkg)}" data-op="stop" onclick="runAdbAppAction(this.getAttribute('data-pkg'), 'stop', this)">Stop</button>
                <button type="button" class="adb-ctrl-pill" style="height:26px; padding:0 9px; font-size:11px;" data-pkg="${escapeHtml(pkg)}" data-op="info" onclick="runAdbAppAction(this.getAttribute('data-pkg'), 'info', this)">Info</button>
                <button type="button" class="adb-ctrl-pill" style="height:26px; padding:0 9px; font-size:11px;" data-pkg="${escapeHtml(pkg)}" data-op="clear" onclick="runAdbAppAction(this.getAttribute('data-pkg'), 'clear', this)">Clear</button>
                <button type="button" class="adb-ctrl-pill is-danger" style="height:26px; padding:0 9px; font-size:11px;" data-pkg="${escapeHtml(pkg)}" data-op="uninstall" onclick="runAdbAppAction(this.getAttribute('data-pkg'), 'uninstall', this)">Uninstall</button>
              </div>
              <pre id="${safeId}" style="display:none; margin:6px 0 0; padding:7px 9px; border-radius:8px; background:var(--card-inner); border:1px solid var(--border-sub); font-size:10.5px; color:var(--text-muted); white-space:pre-wrap; word-break:break-all; max-height:130px; overflow:auto;"></pre>
            </div>
          </div>
        `;
      }).join('');
      container.innerHTML = _adbGroupWrap(grpLabel, list.length, rowsHtml);
    }

export function filterAdbAppsPage(query) {
      const q = (query || '').toLowerCase().trim();
      const list = window._cachedAdbApps || [];
      if (!q) { renderAdbAppsPageList(list); return; }
      renderAdbAppsPageList(list.filter(p => String(p).toLowerCase().includes(q)));
    }

export async function runAdbAppAction(pkg, op, btn) {
      if (!pkg || !op) return;
      if (op === 'uninstall' && !confirm(`Uninstall ${pkg} from phone?`)) return;
      if (op === 'clear' && !confirm(`Clear all app data for ${pkg}?`)) return;
      if (btn) btn.disabled = true;
      try {
        const res = await apiFetch(`/cgi-bin/device?action=app_action&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pkg, op })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          if (op === 'info') {
            const safeId = 'adbAppInfo_' + pkg.replace(/[^a-zA-Z0-9]/g, '_');
            const box = document.getElementById(safeId);
            if (box) {
              box.textContent = (data.output || 'No details available').trim();
              box.style.display = 'block';
            }
          } else {
            showToast(data.message || `${op} done`, 'success');
            if (op === 'uninstall') {
              window._cachedAdbApps = (window._cachedAdbApps || []).filter(p => p !== pkg);
              filterAdbAppsPage((document.getElementById('adbTopSearchInput') || {}).value || '');
            }
          }
        } else {
          showToast((data && data.message) || `App ${op} failed`, 'danger');
        }
      } catch (e) {
        showToast('App action error: ' + e.message, 'danger');
      } finally {
        if (btn) btn.disabled = false;
      }
    }

export async function installAdbApkFromInput(inputEl) {
      const file = inputEl && inputEl.files && inputEl.files[0];
      if (!file) return;
      if (!/\.apk$/i.test(file.name)) {
        showToast('Please select a valid .apk file', 'warning');
        inputEl.value = '';
        return;
      }
      if (file.size > 62914560) {
        showToast('APK exceeds 60 MB limit', 'warning');
        inputEl.value = '';
        return;
      }
      const token = localStorage.getItem('maxnet_token') || '';
      const url = `/cgi-bin/adb_files?action=install_apk&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`;
      showToast(`Installing ${file.name} (${formatAdbFileSize(file.size)})...`, 'info');
      try {
        const res = await fetch(url, {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(token ? { 'Authorization': 'Bearer ' + token, 'X-Session-Token': token } : {})
          },
          body: file
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast(data.message || 'APK installed', 'success');
          if ((window._adbAppsFilter || 'user') === 'user') fetchAdbAppsPage('user');
        } else {
          showToast((data && data.message) || 'APK install failed', 'danger');
        }
      } catch (e) {
        showToast('Install error: ' + e.message, 'danger');
      } finally {
        inputEl.value = '';
      }
    }

export async function fetchAdbFilesPage(path) {
      const input = document.getElementById('adbFilesPathInput');
      let target = (path !== undefined && path !== null && String(path).trim()) ? String(path).trim() : (input ? input.value.trim() : '/sdcard/Download');
      if (!target.startsWith('/sdcard') && !target.startsWith('/storage/emulated/0')) {
        target = '/sdcard/Download';
      }
      window._adbFilesPath = target;
      if (input) input.value = target;
      const container = document.getElementById('adbFilesPageContainer');
      if (container) {
        container.innerHTML = `<div style="text-align:center; padding:26px; color:var(--text-dim); font-size:12px;">Reading ${escapeHtml(target)}...</div>`;
      }
      try {
        const res = await apiFetch(`/cgi-bin/device?action=file_list&serial=${encodeURIComponent(S.selectedAdbSerial || '')}&path=${encodeURIComponent(target)}`);
        const data = await res.json();
        if (data && data.status === 'ok') {
          const curPath = data.path || target;
          window._adbFilesPath = curPath;
          window._cachedAdbFiles = Array.isArray(data.files) ? data.files : [];
          if (input) input.value = curPath;
          renderAdbFilesPageList(curPath, window._cachedAdbFiles);
        } else {
          if (container) container.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">${escapeHtml((data && data.message) || 'Failed to read directory')}</div>`;
        }
      } catch (e) {
        if (container) container.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">File list error: ${escapeHtml(e.message)}</div>`;
      }
    }

export function renderAdbFilesPageList(curPath, files) {
      const container = document.getElementById('adbFilesPageContainer');
      if (!container) return;
      const norm = curPath.replace(/\/+$/, '') || '/sdcard';
      const rows = [];

      if (norm !== '/sdcard' && norm !== '/storage/emulated/0') {
        const parent = norm.replace(/\/[^/]+$/, '') || '/sdcard';
        rows.push(`
          <div class="adb-list-card" style="align-items:center; cursor:pointer;" data-dir="${escapeHtml(parent)}" onclick="fetchAdbFilesPage(this.getAttribute('data-dir'))">
            <div class="snc-icon-box" style="color:#38bdf8; width:30px; height:30px; min-width:30px;">
              <svg viewBox="0 0 24 24"><polyline points="15 18 9 12 15 6"/></svg>
            </div>
            <div style="flex:1; min-width:0;">
              <strong style="color:var(--text-main); font-size:12.5px;">.. (Parent Folder)</strong>
              <div style="font-size:10.5px; color:var(--text-dim); font-family:var(--font-mono);">${escapeHtml(parent)}</div>
            </div>
          </div>
        `);
      }

      if (!files || files.length === 0) {
        rows.push(`<div style="text-align:center; padding:22px; color:var(--text-dim); font-size:12px;">Folder is empty.</div>`);
      } else {
        const sorted = files.slice().sort((a, b) => (b.is_dir ? 1 : 0) - (a.is_dir ? 1 : 0) || String(a.name).localeCompare(String(b.name)));
        sorted.forEach(f => {
          const name = String(f.name || '');
          const full = `${norm}/${name}`;
          if (f.is_dir) {
            rows.push(`
              <div class="adb-list-card" style="align-items:center; cursor:pointer;" data-dir="${escapeHtml(full)}" onclick="fetchAdbFilesPage(this.getAttribute('data-dir'))">
                <div class="snc-icon-box" style="color:#f59e0b; width:30px; height:30px; min-width:30px;">
                  <svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
                </div>
                <div style="flex:1; min-width:0;">
                  <strong style="color:var(--text-main); font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; display:block;">${escapeHtml(name)}</strong>
                  <span style="font-size:10.5px; color:var(--text-dim);">Folder</span>
                </div>
                <div class="setting-arrow-col"><svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg></div>
              </div>
            `);
          } else {
            rows.push(`
              <div class="adb-list-card" style="align-items:center;">
                <div class="snc-icon-box" style="color:#06b6d4; width:30px; height:30px; min-width:30px;">
                  <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                </div>
                <div style="flex:1; min-width:0;">
                  <strong style="color:var(--text-main); font-size:12.5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; display:block;">${escapeHtml(name)}</strong>
                  <span style="font-size:10.5px; color:var(--text-dim); font-family:var(--font-mono);">${escapeHtml(formatAdbFileSize(f.size))}</span>
                </div>
                <button type="button" class="adb-ctrl-pill is-primary" style="height:28px; padding:0 10px; font-size:11px;" data-file="${escapeHtml(full)}" onclick="pullAdbFile(this.getAttribute('data-file'))">Get</button>
              </div>
            `);
          }
        });
      }
      container.innerHTML = _adbGroupWrap(norm, (files || []).length, rows.join(''));
    }

export function filterAdbFilesPage(query) {
      const q = (query || '').toLowerCase().trim();
      const list = window._cachedAdbFiles || [];
      const curPath = window._adbFilesPath || '/sdcard/Download';
      if (!q) { renderAdbFilesPageList(curPath, list); return; }
      renderAdbFilesPageList(curPath, list.filter(f => String(f.name || '').toLowerCase().includes(q)));
    }

export async function pullAdbFile(fullPath) {
      if (!fullPath) return;
      const url = `/cgi-bin/adb_files?action=file_pull&serial=${encodeURIComponent(S.selectedAdbSerial || '')}&path=${encodeURIComponent(fullPath)}`;
      showToast('Downloading file from phone...', 'info');
      try {
        const res = await apiFetch(url);
        if (!res.ok) {
          showToast('Failed to download file from phone.', 'error');
          return;
        }
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fullPath.split('/').pop() || 'download.bin';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      } catch (e) {
        showToast('Download failed: ' + (e.message || 'error'), 'error');
      }
    }

export async function pushAdbFileFromInput(inputEl) {
      const file = inputEl && inputEl.files && inputEl.files[0];
      if (!file) return;
      if (file.size > 62914560) {
        showToast('File exceeds 60 MB limit', 'warning');
        inputEl.value = '';
        return;
      }
      const dir = window._adbFilesPath || '/sdcard/Download';
      const token = localStorage.getItem('maxnet_token') || '';
      const url = `/cgi-bin/adb_files?action=file_push&serial=${encodeURIComponent(S.selectedAdbSerial || '')}&dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(file.name)}`;
      showToast(`Uploading ${file.name} (${formatAdbFileSize(file.size)})...`, 'info');
      try {
        const res = await fetch(url, {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/octet-stream',
            ...(token ? { 'Authorization': 'Bearer ' + token, 'X-Session-Token': token } : {})
          },
          body: file
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          showToast(data.message || 'File uploaded', 'success');
          fetchAdbFilesPage(dir);
        } else {
          showToast((data && data.message) || 'Upload failed', 'danger');
        }
      } catch (e) {
        showToast('Upload error: ' + e.message, 'danger');
      } finally {
        inputEl.value = '';
      }
    }

export function openAdbSmsModal() { switchAdbSubView('sms'); }

export function openAdbCallLogsModal() { switchAdbSubView('calls'); }

export function openAdbContactsModal() { switchAdbSubView('contacts'); }

export function closeAdbSmsModal() { switchAdbSubView('controls'); }

export function closeAdbCallLogsModal() { switchAdbSubView('controls'); }

export function closeAdbContactsModal() { switchAdbSubView('controls'); }

export async function captureAdbScreenshot(btn) {
      const overlay = document.getElementById('adbScreenshotModalOverlay');
      const body = document.getElementById('adbScreenshotModalBody');
      const dlBtn = document.getElementById('btnDownloadAdbScreenshot');
      if (!overlay || !body) return;

      openModalOverlay(overlay);
      if (dlBtn) dlBtn.style.display = 'none';
      body.innerHTML = `
        <div style="text-align:center; padding:40px; color:var(--text-dim); font-size:12px; font-family:var(--font-mono);">
          <svg class="spin-icon" viewBox="0 0 24 24" style="width:24px; height:24px; stroke:#38bdf8; margin:0 auto 12px; display:block;"><circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-dashoffset="12"/></svg>
          Capturing handset screen via screencap... Please wait.
        </div>
      `;

      try {
        const res = await apiFetch(`/cgi-bin/device?action=screenshot&serial=${encodeURIComponent(S.selectedAdbSerial || '')}`);
        const data = await res.json();
        if (data && data.status === 'ok' && typeof data.image_base64 === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(data.image_base64)) {
          body.innerHTML = '';
          const capImg = document.createElement('img');
          capImg.src = data.image_base64;
          capImg.alt = 'Handset Screen';
          capImg.style.cssText = 'max-width:100%; max-height:68vh; border-radius:10px; border:1px solid rgba(255,255,255,0.12); box-shadow:0 12px 30px rgba(0,0,0,0.5); display:block; margin:0 auto;';
          body.appendChild(capImg);
          if (dlBtn) {
            dlBtn.href = data.image_base64;
            dlBtn.download = `screenshot_${(S.selectedAdbSerial || 'device').replace(/[^A-Za-z0-9._-]/g, '_')}_${Date.now()}.png`;
            dlBtn.style.display = 'inline-flex';
          }
        } else {
          body.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">Failed to capture screenshot: ${escapeHtml(data.message || 'Unknown error')}</div>`;
        }
      } catch (e) {
        body.innerHTML = `<div style="text-align:center; padding:20px; color:#ef4444; font-size:12px;">Screenshot error: ${escapeHtml(e.message)}</div>`;
      }
    }

export function closeAdbScreenshotModal() {
      closeModalOverlay(document.getElementById('adbScreenshotModalOverlay'));
    }

export async function togglePhoneTorch(btn) {
      const ser = S.selectedAdbSerial || 'default';
      const cur = !!S.adbDeviceStates.torch[ser];
      const next = !cur;
      S.adbDeviceStates.torch[ser] = next;
      saveAdbDeviceStates();

      // Update UI immediately with glowing tactile response
      updateAdbTorchUI(next);
      if (btn) {
        btn.classList.add('btn-pulse');
        setTimeout(() => btn.classList.remove('btn-pulse'), 350);
      }

      const statusMsg = next ? 'Flashlight turned ON' : 'Flashlight turned OFF';
      showToast(statusMsg, next ? 'warning' : 'info');

      try {
        await apiFetch('/cgi-bin/device?action=torch' + (S.selectedAdbSerial ? '&serial=' + encodeURIComponent(S.selectedAdbSerial) : ''), { method: 'POST' });
      } catch (e) {
        console.error('Torch error:', e);
      }
    }

export async function volumePhone(direction, btn) {
      const ser = S.selectedAdbSerial || 'default';
      if (btn) {
        btn.classList.add('btn-pulse');
        setTimeout(() => btn.classList.remove('btn-pulse'), 350);
      }

      const pill = document.getElementById('dispVolumeStatus');
      const sub = document.getElementById('dispVolumeSub');
      const silentBtn = document.getElementById('btnVolSilent');

      if (!S.adbDeviceStates.volume) S.adbDeviceStates.volume = {};
      if (!S.adbDeviceStates.silent) S.adbDeviceStates.silent = {};

      if (direction === 'silent') {
        const isSilent = !S.adbDeviceStates.silent[ser];
        S.adbDeviceStates.silent[ser] = isSilent;
        S.adbDeviceStates.volume[ser] = isSilent ? 0 : 10;
        saveAdbDeviceStates();
        if (silentBtn) {
          if (isSilent) silentBtn.classList.add('active-warning');
          else silentBtn.classList.remove('active-warning');
        }
        if (pill) {
          pill.className = isSilent ? 'setting-pill pill-amber' : 'setting-pill';
          pill.textContent = isSilent ? 'SILENT ON' : 'MEDIA';
        }
        if (sub) {
          sub.innerHTML = `<strong style="color:${isSilent ? '#f59e0b' : 'var(--text-main)'};">Level: ${isSilent ? 'MUTED' : 'Volume 10'}</strong> &bull; Speaker media audio level`;
        }
        showToast(isSilent ? 'Phone switched to Silent Mode' : 'Silent mode deactivated', 'warning');
      } else {
        let curVol = S.adbDeviceStates.volume[ser] !== undefined ? S.adbDeviceStates.volume[ser] : 10;
        if (direction === 'up') curVol = Math.min(15, curVol + 1);
        else curVol = Math.max(0, curVol - 1);
        S.adbDeviceStates.volume[ser] = curVol;
        S.adbDeviceStates.silent[ser] = (curVol === 0);
        saveAdbDeviceStates();
        if (pill) {
          pill.className = 'setting-pill pill-cyan';
          pill.textContent = direction === 'up' ? 'VOL +' : 'VOL -';
        }
        if (sub) {
          sub.innerHTML = `<strong style="color:${curVol === 0 ? '#f59e0b' : 'var(--text-main)'};">Level: ${curVol === 0 ? 'MUTED' : `Volume ${curVol}`}</strong> &bull; Speaker media audio level`;
        }
        showToast(`Volume adjusted (${direction.toUpperCase()})`, 'info');
      }

      try {
        await apiFetch('/cgi-bin/device?action=volume&cmd=' + encodeURIComponent(direction) + (S.selectedAdbSerial ? '&serial=' + encodeURIComponent(S.selectedAdbSerial) : ''), { method: 'POST' });
      } catch (e) {
        console.error('Volume error:', e);
      }
    }

export async function runDeviceWake(btn) {
      const ser = S.selectedAdbSerial || 'default';
      S.adbDeviceStates.screen[ser] = 'on';
      if (!S.adbDeviceStates.screenAwake) S.adbDeviceStates.screenAwake = {};
      S.adbDeviceStates.screenAwake[ser] = true;
      saveAdbDeviceStates();
      if (btn) {
        btn.classList.add('active-cyan', 'btn-pulse');
        setTimeout(() => btn.classList.remove('btn-pulse'), 350);
      }
      const sleepBtn = document.getElementById('btnDisplaySleep');
      if (sleepBtn) sleepBtn.classList.remove('active-cyan');

      const pill = document.getElementById('dispPowerStatus');
      const sub = document.getElementById('dispPowerSub');
      if (pill) { pill.className = 'setting-pill pill-cyan'; pill.textContent = 'AWAKE'; }
      if (sub) sub.innerHTML = `<strong style="color:#38bdf8;">State: AWAKE</strong> &bull; Handset touch display is active`;
      showToast('Waking phone screen...', 'info');

      try {
        await apiFetch('/cgi-bin/device?action=wake' + (S.selectedAdbSerial ? '&serial=' + encodeURIComponent(S.selectedAdbSerial) : ''), { method: 'POST' });
      } catch (e) {
        console.error(e);
      }
    }

export async function runDeviceSleep(btn) {
      const ser = S.selectedAdbSerial || 'default';
      S.adbDeviceStates.screen[ser] = 'off';
      if (!S.adbDeviceStates.screenAwake) S.adbDeviceStates.screenAwake = {};
      S.adbDeviceStates.screenAwake[ser] = false;
      saveAdbDeviceStates();
      if (btn) {
        btn.classList.add('active-cyan', 'btn-pulse');
        setTimeout(() => btn.classList.remove('btn-pulse'), 350);
      }
      const wakeBtn = document.getElementById('btnDisplayWake');
      if (wakeBtn) wakeBtn.classList.remove('active-cyan');

      const pill = document.getElementById('dispPowerStatus');
      const sub = document.getElementById('dispPowerSub');
      if (pill) { pill.className = 'setting-pill'; pill.textContent = 'SLEEPING'; }
      if (sub) sub.innerHTML = `<strong style="color:var(--text-dim);">State: SLEEPING</strong> &bull; Handset touch display is powered down`;
      showToast('Screen put to sleep', 'info');

      try {
        await apiFetch('/cgi-bin/device?action=sleep' + (S.selectedAdbSerial ? '&serial=' + encodeURIComponent(S.selectedAdbSerial) : ''), { method: 'POST' });
      } catch (e) {
        console.error(e);
      }
    }

export async function runDeviceAirplane(btn) {
      if (!(await customConfirm('Cycle phone cellular radio? Modem connection will temporarily drop.', 'Cycle Cellular Radio', 'Cycle Radio', true))) return;
      if (btn) {
        btn.classList.add('active-cyan', 'btn-pulse');
        const svg = btn.querySelector('svg');
        if (svg) svg.classList.add('spinning');
        setTimeout(() => {
          btn.classList.remove('active-cyan', 'btn-pulse');
          if (svg) svg.classList.remove('spinning');
        }, 1500);
      }
      const pill = document.getElementById('dispRadioStatus');
      if (pill) { pill.className = 'setting-pill pill-amber'; pill.textContent = 'CYCLING...'; }
      showToast('Cycling cellular radio (Airplane mode ON -> OFF)...', 'warning');

      try {
        await apiFetch('/cgi-bin/device?action=airplane' + (S.selectedAdbSerial ? '&serial=' + encodeURIComponent(S.selectedAdbSerial) : ''), { method: 'POST' });
        setTimeout(() => {
          if (pill) { pill.className = 'setting-pill pill-green'; pill.textContent = '5G CONNECTED'; }
          showToast('Cellular radio re-attached to network!', 'success');
        }, 2000);
      } catch (e) {
        console.error(e);
      }
    }

export async function runDeviceReboot(btn) {
      if (!(await customConfirm('Reboot connected smartphone now? Internet tethering will pause until phone boots.', 'Reboot Phone', 'Reboot Device', true))) return;
      if (btn) {
        btn.classList.add('btn-pulse');
        setTimeout(() => btn.classList.remove('btn-pulse'), 350);
      }
      showToast('ADB Reboot signal sent to phone!', 'error');

      try {
        await apiFetch('/cgi-bin/device?action=reboot' + (S.selectedAdbSerial ? '&serial=' + encodeURIComponent(S.selectedAdbSerial) : ''), { method: 'POST' });
      } catch (e) {
        console.error(e);
      }
    }

export async function runDeviceLock() {
      const statusEl = document.getElementById('deviceActionStatus');
      try {
        const res = await apiFetch('/cgi-bin/device?action=lock', { method: 'POST' });
        const data = await res.json();
        if (statusEl) statusEl.innerText = data.message || 'Power/Lock button triggered';
        setTimeout(fetchDeviceTelemetry, 1500);
      } catch (e) {
        if (statusEl) statusEl.innerText = 'Error: ' + e.message;
      }
    }

export async function openPhoneTetherSettings() {
      const statusEl = document.getElementById('deviceActionStatus');
      try {
        const res = await apiFetch('/cgi-bin/device?action=settings_tether', { method: 'POST' });
        const data = await res.json();
        if (statusEl) statusEl.innerText = data.message || 'Tether settings launched on phone';
      } catch (e) {
        if (statusEl) statusEl.innerText = 'Error: ' + e.message;
      }
    }

export async function fetchDeviceContacts() {
      const container = document.getElementById('deviceContactsList');
      const badge = document.getElementById('devContactsBadge');
      if (!container) return;
      try {
        const serialParam = S.selectedAdbSerial ? `&serial=${encodeURIComponent(S.selectedAdbSerial)}` : '';
        const res = await apiFetch(`/cgi-bin/device?action=contacts${serialParam}`);
        const data = await res.json();
        S.cachedContacts = Array.isArray(data.contacts) ? data.contacts : [];
        if (badge) badge.innerText = `${S.cachedContacts.length} CONTACTS`;
        renderContactsList(S.cachedContacts);
      } catch (e) {
        container.innerHTML = '<div style="color:var(--text-dim); padding:10px; font-size:11px;">Failed to load contacts: ' + escapeHtml(e.message) + '</div>';
      }
    }

export function filterContacts(query) {
      if (!query || !query.trim()) {
        renderContactsList(S.cachedContacts);
        return;
      }
      const q = query.trim().toLowerCase();
      const filtered = S.cachedContacts.filter(c => (c.name || '').toLowerCase().includes(q) || (c.number || '').includes(q));
      renderContactsList(filtered);
    }

export function renderContactsList(list) {
      const container = document.getElementById('deviceContactsList');
      if (!container) return;
      if (!list || list.length === 0) {
        container.innerHTML = '<div style="color:var(--text-dim); padding:12px; font-size:11.5px; text-align:center;">No contacts found.</div>';
        return;
      }
      container.innerHTML = list.map(c => {
        const initial = escapeHtml((c.name || 'C').charAt(0).toUpperCase());
        return `
          <div class="contact-item-pill">
            <div style="display:flex; align-items:center; gap:8px;">
              <div class="contact-avatar-dot">${initial}</div>
              <div>
                <div style="font-weight:700; color:var(--text-main); font-size:12px;">${escapeHtml(c.name || 'Unnamed')}</div>
                <div style="font-family:var(--font-mono); font-size:11px; color:var(--text-dim);">${escapeHtml(c.number || '--')}</div>
              </div>
            </div>
            <button class="mh-btn btn-sm btn-ghost" data-copy="${escapeHtml(c.number || '')}" onclick="navigator.clipboard.writeText(this.dataset.copy||''); showToast('Copied ' + (this.dataset.copy||''), 'success')" style="font-size:10px; padding:3px 7px;">COPY</button>
          </div>
        `;
      }).join('');
    }

export async function fetchDeviceCalls() {
      const container = document.getElementById('deviceCallsList');
      if (!container) return;
      try {
        const serialParam = S.selectedAdbSerial ? `&serial=${encodeURIComponent(S.selectedAdbSerial)}` : '';
        const res = await apiFetch(`/cgi-bin/device?action=call_logs${serialParam}`);
        const data = await res.json();
        const calls = Array.isArray(data.call_logs) ? data.call_logs : (Array.isArray(data.calls) ? data.calls : []);
        if (calls.length === 0) {
          container.innerHTML = '<div style="color:var(--text-dim); padding:12px; font-size:11.5px; text-align:center;">No recent calls found in call log.</div>';
          return;
        }
        container.innerHTML = calls.map(c => {
          const typeClass = c.type === 'Incoming' ? 'emerald' : (c.type === 'Outgoing' ? 'cyan' : 'rose');
          const durSec = parseInt(c.duration || 0, 10);
          const durFmt = durSec > 60 ? Math.floor(durSec / 60) + 'm ' + (durSec % 60) + 's' : durSec + 's';
          return `
            <div class="call-item-pill">
              <div>
                <div style="display:flex; align-items:center; gap:6px;">
                  <span class="card-badge ${typeClass}" style="font-size:9px;">${escapeHtml(c.type || '')}</span>
                  <strong style="color:var(--text-main); font-size:12px;">${escapeHtml(c.name || c.number)}</strong>
                </div>
                <div style="font-family:var(--font-mono); font-size:10.5px; color:var(--text-dim); margin-top:2px;">
                  ${escapeHtml(c.number)} • Duration: ${durFmt}
                </div>
              </div>
            </div>
          `;
        }).join('');
      } catch (e) {
        container.innerHTML = '<div style="color:var(--text-dim); padding:10px; font-size:11px;">Failed to load call log: ' + escapeHtml(e.message) + '</div>';
      }
    }

export function initAdbDevices() {
  S.selectedAdbSerial = "";
  S.adbDeviceStates = {
        torch: {},
        silent: {},
        screen: {},
        screenAwake: {},
        volume: {},
        radio: {},
        wirelessAdb: {}
      };
  try {
        const savedAdb = localStorage.getItem('maxnet_adb_states');
        if (savedAdb) S.adbDeviceStates = Object.assign(S.adbDeviceStates, JSON.parse(savedAdb));
      } catch (e) {}
  window._pendingAdbImport = null;
  window._currentAdbSubView = 'controls';
  window._adbAppsFilter = 'user';
  window._adbFilesPath = '/sdcard/Download';
  S.cachedContacts = [];
}
