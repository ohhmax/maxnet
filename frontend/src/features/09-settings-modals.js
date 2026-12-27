// MAXNET Router OS — Settings Edit & Save Modals
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { generateQrSvg } from '../core/qr.js';
import { apiFetch } from './01-core-auth.js';
import { showRouterTransitionModal, updateRouterTransitionModal, closeRouterTransitionModal, waitForRouterAndRedirect } from './00-router-transition.js';
import { getRoleDisplayLabel, onModalLiveValidate, openSettingPage, validateStaticLeaseModalInputs } from './02-settings-shell.js';
import { fmtUptimeShort, loadUsbWanConfig, saveUsbWanConfig, triggerModalInitialValidation } from './03-usb-wan.js';
import { buildUsbBwSvg, closeModalOverlay, openModalOverlay } from './05-topology.js';
import { findPortById, markTopologyPortManual, renderTopologyLayersUI, setTopologyDiscoveryMode, triggerTopologyAutoSave, validateAndFixNodeTree } from './07-topology-layers.js';
import { addPppoeUserFromModal, fetchNetworkConfig, savePppoeClientAc, savePppoeClientCreds, savePppoeClientMac, savePppoeClientPort, savePppoeServerConfig, savePppoeServerPorts, saveWanInterfaceConfig, updateWanInterfaceDisplays } from './12-network-pppoe-gaming.js';
import { getSelectedDufsEndpoint } from './13-storage-dufs-smb.js';
import { loadNotificationsPage, saveWebhooksConfig } from './14-notifications-webhooks.js';
import { installPackage } from './15-logs-services-packages.js';
import { calcIpv4NetworkCidr, formatTsPrefixSummary, normalizeTsRoutesCsv } from './16-terminal-cli.js';
import { applyTailscalePrefs, buildNodeExportUri, changeAdminPassword, importV2rayUri, loginTailscaleWithKey, onCfDashUrlInput, renderV2raySubNodesList, runTailscaleNetcheck, saveCloudflareConfig, saveV2rayConfig } from './17-vpn-suite.js';
import { ensureSelectHasOption, showToast } from './18-firmware-backup.js';
import { addSystemNtpServer, build5gBandwidthOptions, build5gChannelOptions, buildCountrySelectOptions, buildTopologyParentPortOptions, buildWifi5DiagRowsHtml, confirmRegulatoryOverride, fetchWifiConfig, getEffective5gCaps, preview5gCaps, refreshWifi5DiagModal, renderSystemTimezoneOptions, saveScheduledAutoReboot, saveSystemSettingsPage, startRepeaterStatusPolling, updateWifiDisplayLabels } from './19-wifi-repeater.js';
import { buildResetGestureOptionsHtml, fetchHwGesturesConfig, formatLedProfileLabel, formatResetGestureLabel } from './20-edns-hardware-kernel.js';
import { escapeHtml, saveWifiSettings } from './21-wifi-radar-webui.js';
import { applyLocalApIpSettings, loadOperationModePage, openRemNodeFieldModal, saveRemNodeFieldModal, updateBridgeVlanSetting } from './23-opmode-mesh.js';

export function handleRestoreFileChosen(input) {
      const file = input.files && input.files[0];
      const lbl = document.getElementById('restoreFileLabel');
      const sub = document.getElementById('restoreFileSub');
      const btn = document.getElementById('btnRestoreSubmit');
      if (file) {
        const sz = (file.size / 1024).toFixed(1) + ' KB';
        if (lbl) lbl.innerHTML = `<span style="color:var(--mh-emerald);">[Selected] ${escapeHtml(file.name)}</span>`;
        if (sub) sub.innerText = `Size: ${sz} • Ready to restore`;
        if (btn) btn.style.display = 'inline-flex';
        const box = document.getElementById('restoreConfirmBox');
        if (box) box.style.display = 'flex';
      } else {
        if (lbl) lbl.innerText = 'Select or Drag & Drop Backup Archive (.tar.gz)';
        if (sub) sub.innerText = 'Click to browse your device for archive';
        if (btn) btn.style.display = 'none';
      }
    }

export function initDropzoneHandlers() {
      const dropzone = document.getElementById('backupDropzone');
      const fileInput = document.getElementById('backupFileInput');
      if (!dropzone || !fileInput) return;

      ['dragenter', 'dragover'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.add('dragover');
        }, false);
      });

      ['dragleave', 'drop'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
          e.preventDefault();
          e.stopPropagation();
          dropzone.classList.remove('dragover');
        }, false);
      });

      dropzone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files && files.length > 0) {
          fileInput.files = files;
          handleRestoreFileChosen(fileInput);
        }
      }, false);
    }

export function toggleDiagRawLog() {
      const box = document.getElementById('diagOutputBox');
      const btn = document.getElementById('btnToggleDiagRaw');
      if (!box || !btn) return;
      if (box.style.display === 'none') {
        box.style.display = 'block';
        btn.innerText = 'HIDE RAW CONSOLE';
      } else {
        box.style.display = 'none';
        btn.innerText = 'SHOW RAW CONSOLE';
      }
    }

export function setSettingSaveStatus(state, msg) {
      const pill = document.getElementById('settingsSaveStatusPill');
      const txt = document.getElementById('settingsSaveStatusText');
      if (!pill || !txt) return;

      pill.className = 'setting-save-pill';
      if (state === 'pending' || state === 'saving') {
        pill.style.display = 'inline-flex';
        txt.textContent = msg || 'Applying changes...';
      } else if (state === 'saved') {
        pill.classList.add('saved');
        pill.style.display = 'inline-flex';
        txt.textContent = msg || 'Saved';
        setTimeout(() => {
          if (pill.classList.contains('saved')) pill.style.display = 'none';
        }, 2200);
      } else if (state === 'error') {
        pill.classList.add('error');
        pill.style.display = 'inline-flex';
        txt.textContent = msg || 'Save failed';
        setTimeout(() => {
          if (pill.classList.contains('error')) pill.style.display = 'none';
        }, 3000);
      } else {
        pill.style.display = 'none';
      }
    }

export function scheduleNetworkAutoSave(delayMs = 600) {
      if (S.networkAutoSaveTimer) clearTimeout(S.networkAutoSaveTimer);
      setSettingSaveStatus('pending', 'Pending changes (tap Apply Changes)');
      if (typeof stageSettingChange === 'function') {
        stageSettingChange('network');
      }
    }

export async function saveNetworkSettingsAuto() {
      if (S.isNetworkSaving) {
        S.networkAutoSaveTimer = setTimeout(() => saveNetworkSettingsAuto(), 800);
        return;
      }
      S.isNetworkSaving = true;
      setSettingSaveStatus('saving', 'Applying configuration...');

      const ipEl = document.getElementById('netLanIp');
      const maskEl = document.getElementById('netMask');
      const gwEl = document.getElementById('netGateway');
      const dnsEl = document.getElementById('netDns');
      const mtuEl = document.getElementById('netMtu');
      const startEl = document.getElementById('netDhcpStart');
      const limitEl = document.getElementById('netDhcpLimit');
      const leaseEl = document.getElementById('netDhcpLease');
      const toggleEl = document.getElementById('netDhcpMasterToggle');

      const payload = {
        action: 'set',
        hostname: document.getElementById('netDeviceHostname') ? document.getElementById('netDeviceHostname').value.trim() : '',
        custom_mac: document.getElementById('netCustomMac') ? document.getElementById('netCustomMac').value.trim() : '',
        reset_mac: (document.getElementById('netCustomMac') && document.getElementById('netCustomMac').dataset.reset === '1') ? 1 : 0,
        lan_ip: ipEl ? ipEl.value.trim() : '10.0.0.1',
        netmask: maskEl ? maskEl.value.trim() : '255.255.255.0',
        gateway: gwEl ? gwEl.value.trim() : '',
        mtu: mtuEl ? mtuEl.value.trim() : '1500',
        dns: dnsEl ? dnsEl.value.trim() : '',
        dhcp_start: startEl ? startEl.value.trim() : '100',
        dhcp_limit: limitEl ? limitEl.value.trim() : '150',
        dhcp_leasetime: leaseEl ? leaseEl.value.trim() : '12h',
        dhcp_ignore: (toggleEl && toggleEl.checked) ? 0 : 1,
        ipv6_enabled: (document.getElementById('netIpv6MasterToggle') && document.getElementById('netIpv6MasterToggle').checked) ? 1 : 0,
        ipv6_wan_mode: document.getElementById('netIpv6WanMode') ? document.getElementById('netIpv6WanMode').value : 'dhcpv6',
        ipv6_ra: (document.getElementById('netIpv6RaToggle') && document.getElementById('netIpv6RaToggle').checked) ? 1 : 0,
        ipv6_dhcp6: (document.getElementById('netIpv6Dhcp6Toggle') && document.getElementById('netIpv6Dhcp6Toggle').checked) ? 1 : 0,
        ipv6_ula: document.getElementById('netIpv6Ula') ? document.getElementById('netIpv6Ula').value : 'fd00::/48',
        ipv6_privacy: (document.getElementById('netIpv6PrivacyToggle') && document.getElementById('netIpv6PrivacyToggle').checked) ? 1 : 0,
        flow_offloading: (document.getElementById('netSwFlowToggle') && document.getElementById('netSwFlowToggle').checked) ? 1 : 0,
        flow_offloading_hw: (document.getElementById('netHwFlowToggle') && document.getElementById('netHwFlowToggle').checked) ? 1 : 0,
        mss_clamping: (document.getElementById('netMssClampToggle') && document.getElementById('netMssClampToggle').checked) ? 1 : 0,
        dns_rebind: (document.getElementById('netDnsRebindToggle') && document.getElementById('netDnsRebindToggle').checked) ? 1 : 0,
        strict_dns: (document.getElementById('netStrictDnsToggle') && document.getElementById('netStrictDnsToggle').checked) ? 1 : 0
      };

      try {
        const res = await apiFetch('/cgi-bin/network', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data && data.status === 'error') {
          setSettingSaveStatus('error', 'Validation Failed');
          if (typeof showToast === 'function') showToast(data.message || 'Invalid network configuration', 'error');
          throw new Error(data.message || 'Validation failed');
        }
        setSettingSaveStatus('saved', 'Configuration Saved');
        if (data && data.redirect_ip && data.redirect_ip !== window.location.hostname) {
          clearLocalRebootPendingState();
          showRouterTransitionModal({
            mode: 'ip_change',
            title: 'Updating LAN IP Address',
            desc: `LAN IP changed to ${data.redirect_ip}. Renew your DHCP lease if needed — reconnecting automatically.`,
            initialStage: 'Applying new LAN IP & DHCP settings…',
            pct: 18,
            estimatedSeconds: 20,
            dismissible: false
          });
          waitForRouterAndRedirect({
            candidates: [data.redirect_ip, window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
            hashPath: '#setting=acc-network',
            minWaitMs: 3500,
            timeoutMs: 75000,
            pollIntervalMs: 2000
          });
          return data;
        }
        if (data && data.reboot_required === true) {
          markRebootRequired(data.reboot_reason || data.message || 'Network reconfiguration requires a gateway reboot.');
        } else {
          clearLocalRebootPendingState();
        }
        return data;
      } catch (e) {
        console.error("Auto-save network error:", e);
        setSettingSaveStatus('error', 'Update Failed');
        throw e;
      } finally {
        S.isNetworkSaving = false;
      }
    }

export function setModalSaveLabel(button, label) {
      if (!button) return;
      const raw = String(label || 'Save').trim();
      const pretty = raw.length <= 4 ? (raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()) : raw;
      const icon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
      button.innerHTML = `${icon}<span>${escapeHtml(pretty)}</span>`;
      button.setAttribute('aria-label', pretty);
      button.title = pretty;
    }

export function openSettingModal(key, extra = null) {
      if (key === 'pppoe_server_users') {
        openSettingPage('acc-pppoe-users');
        return;
      }
      if (S._opModeState && ['mesh_node', 'ap', 'bridge'].includes(S._opModeState.mode)) {
        if (key === 'lan_ip') { openSettingModal('node_static_ip'); return; }
        if (key === 'net_mask') { openSettingModal('node_static_mask'); return; }
        if (key === 'net_gateway') { openSettingModal('node_static_gateway'); return; }
        if (['dhcp_pool', 'client_history_days', 'ipv6_wan_mode', 'ipv6_ula', 'dhcp_retention_days', 'add_static_lease', 'edit_static_lease'].includes(key)) {
          if (typeof showToast === 'function') showToast(`Managed by Main Router in ${getRoleDisplayLabel(S._opModeState.mode)} Mode`, 'info');
          return;
        }
      }
      S.currentModalKey = key;
      const overlay = document.getElementById('settingEditModalOverlay');
      const titleEl = document.getElementById('settingModalTitle');
      const descEl = document.getElementById('settingModalDesc');
      const bodyEl = document.getElementById('settingModalBody');
      const saveBtn = document.getElementById('btnModalSave');
      const cancelBtn = document.getElementById('btnModalCancel');
      if (!overlay || !bodyEl) return;

      if (cancelBtn) cancelBtn.style.display = '';
      if (saveBtn) { saveBtn.style.display = ''; saveBtn.disabled = false; setModalSaveLabel(saveBtn, 'SAVE'); }

      if (key === 'topology_add_node') {
        titleEl.textContent = 'Add Network Device';
        descEl.textContent = '';
        setModalSaveLabel(saveBtn, 'ADD');
        bodyEl.innerHTML = `
          <div class="topo-add-node-note">Choose the parent device and its LAN port. This manual link works even when DHCP cannot reveal the physical path.</div>
          <label class="mh-label" for="modalTopoNodeName">Device name</label>
          <input id="modalTopoNodeName" class="mh-input" type="text" maxlength="64" placeholder="e.g. Office Router">
          <label class="mh-label" for="modalTopoNodeType">Device type</label>
          <select id="modalTopoNodeType" class="mh-input">
            <option value="router">Router</option>
            <option value="ap">Access point</option>
            <option value="switch">Ethernet switch</option>
          </select>
          <label class="mh-label" for="modalTopoParentPort">Connected from</label>
          <select id="modalTopoParentPort" class="mh-input">${buildTopologyParentPortOptions()}</select>
          <label class="mh-label" for="modalTopoNodeIp">Management IP <span class="topo-add-node-note">optional</span></label>
          <input id="modalTopoNodeIp" class="mh-input" type="text" inputmode="decimal" placeholder="Learned by DHCP or enter manually">
          <label class="mh-label" for="modalTopoNodeMac">MAC address <span class="topo-add-node-note">optional</span></label>
          <input id="modalTopoNodeMac" class="mh-input" type="text" placeholder="AA:BB:CC:DD:EE:FF">
        `;
      } else if (key === 'topology_type') {
        titleEl.textContent = 'Topology Type';
        descEl.textContent = '';
        setModalSaveLabel(saveBtn, 'APPLY');
        const selected = window._topoTree?.discovery_mode || 'live';
        const discoveryModes = [
          ['live', 'Live bridge & Wi-Fi', 'Use live router port data, client MAC addresses, and Wi-Fi associations.'],
          ['mac', 'MAC address map', 'Match clients by hardware address; clients without a MAC are not auto-mapped.'],
          ['ip', 'IP / DHCP neighbor map', 'Map clients using their current IP and LAN port information.'],
          ['wireless', 'Wi-Fi associations only', 'Auto-update Wi-Fi clients while leaving wired port placement alone.'],
          ['manual', 'Manual topology', 'Pause discovery and keep your edited topology exactly as configured.']
        ];
        bodyEl.innerHTML = `<div class="topology-type-options">${discoveryModes.map(([value, label, info]) => `
          <label class="topology-type-option">
            <input type="radio" name="topologyDiscoveryMode" value="${value}" ${selected === value ? 'checked' : ''}>
            <span class="topology-type-option-copy"><strong>${label}</strong><small>${info}</small></span>
          </label>
        `).join('')}</div>`;
      } else if (key === 'pppoe_user_add' || key === 'pppoe_user_edit') {
        const isEdit = key === 'pppoe_user_edit';
        const editUser = isEdit ? (window._editingPppoeUser || {}) : {};
        titleEl.textContent = isEdit ? 'Edit Subscriber' : 'Add Subscriber';
        descEl.textContent = isEdit
          ? `Update settings for ${editUser.user || 'subscriber'}. Leave password blank to keep current.`
          : 'Create a local PPPoE subscriber account for LAN dial-in access.';
        setModalSaveLabel(saveBtn, isEdit ? 'SAVE' : 'ADD');
        const curIp = editUser.ip && editUser.ip !== '*' ? editUser.ip : '';
        const curAuth = editUser.auth || 'any';
        const curEn = editUser.enabled !== false;
        const curDown = editUser.down_mbps || '';
        const curUp = editUser.up_mbps || '';
        const curPlan = editUser.plan || '';
        const curExpiry = editUser.expiry || '';
        const curNote = editUser.note || '';
        bodyEl.innerHTML = `
          <div class="pppoe-user-add-fields" style="display:flex; flex-direction:column; gap:10px;">
            <div>
              <label class="mh-label" for="modalInput_new_pppoe_u">Username</label>
              <input type="text" id="modalInput_new_pppoe_u" class="mh-input" maxlength="128" autocomplete="username" value="${escapeHtml(editUser.user || '')}" ${isEdit ? 'readonly style="opacity:0.7;"' : ''} placeholder="e.g. home_user">
            </div>
            <div>
              <label class="mh-label" for="modalInput_new_pppoe_p">Password</label>
              <div class="pppoe-password-input-wrap">
                <input type="password" id="modalInput_new_pppoe_p" class="mh-input" maxlength="256" autocomplete="new-password" placeholder="${isEdit ? 'Leave blank to keep saved password' : 'Enter subscriber password'}">
                <button type="button" class="pppoe-password-reveal" onclick="togglePppoePasswordInput('modalInput_new_pppoe_p', this)" title="Show password" aria-label="Show password">
                  <svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <label class="mh-label" for="modalInput_new_pppoe_ip">Static IPv4 (optional)</label>
                <input type="text" id="modalInput_new_pppoe_ip" class="mh-input" value="${escapeHtml(curIp)}" placeholder="Auto Pool (*)" style="font-family:var(--font-mono);">
              </div>
              <div>
                <label class="mh-label" for="modalInput_new_pppoe_auth">Auth Protocol</label>
                <select id="modalInput_new_pppoe_auth" class="mh-input">
                  <option value="any" ${curAuth === 'any' ? 'selected' : ''}>CHAP + PAP</option>
                  <option value="chap" ${curAuth === 'chap' ? 'selected' : ''}>CHAP Only</option>
                  <option value="pap" ${curAuth === 'pap' ? 'selected' : ''}>PAP Only</option>
                </select>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <label class="mh-label" for="modalInput_new_pppoe_down">Download (Mbps)</label>
                <input type="number" id="modalInput_new_pppoe_down" class="mh-input" min="0" max="10000" value="${escapeHtml(String(curDown))}" placeholder="0 = Unlimited">
              </div>
              <div>
                <label class="mh-label" for="modalInput_new_pppoe_up">Upload (Mbps)</label>
                <input type="number" id="modalInput_new_pppoe_up" class="mh-input" min="0" max="10000" value="${escapeHtml(String(curUp))}" placeholder="0 = Unlimited">
              </div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <label class="mh-label" for="modalInput_new_pppoe_plan">Plan / Label</label>
                <input type="text" id="modalInput_new_pppoe_plan" class="mh-input" maxlength="48" value="${escapeHtml(curPlan)}" placeholder="e.g. Home 100M">
              </div>
              <div>
                <label class="mh-label" for="modalInput_new_pppoe_expiry">Expiry Date</label>
                <input type="date" id="modalInput_new_pppoe_expiry" class="mh-input" value="${escapeHtml(curExpiry)}">
              </div>
            </div>
            <div>
              <label class="mh-label" for="modalInput_new_pppoe_note">Note (optional)</label>
              <input type="text" id="modalInput_new_pppoe_note" class="mh-input" maxlength="120" value="${escapeHtml(curNote)}" placeholder="e.g. Floor 2 Apt B">
            </div>
            <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 12px; border-radius:10px; border:1px solid var(--border-main); background:var(--card-inner); cursor:pointer;">
              <span style="font-size:12.5px; font-weight:600; color:var(--text-main);">Account Enabled</span>
              <input type="checkbox" id="modalInput_new_pppoe_enabled" ${curEn ? 'checked' : ''} style="width:16px; height:16px;">
            </label>
          </div>
        `;
      } else if (key === 'ntp_server') {
        titleEl.textContent = 'Add NTP Server';
        descEl.textContent = 'Enter a hostname for the router time synchronization server.';
        setModalSaveLabel(saveBtn, 'ADD SERVER');
        bodyEl.innerHTML = `<div><label for="modalInput_ntp_server" style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block;">Server hostname</label><input type="text" id="modalInput_ntp_server" class="mh-input" maxlength="253" autocomplete="off" spellcheck="false" placeholder="time.cloudflare.com" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);"></div>`;
      } else if (key === 'system_date') {
        titleEl.textContent = 'Set Date & Time';
        descEl.textContent = '';
        setModalSaveLabel(saveBtn, 'SAVE');
        const currentValue = document.getElementById('systemDateTimeInput')?.value || '';
        bodyEl.innerHTML = `<input type="datetime-local" id="modalInput_system_date" class="mh-input" aria-label="Choose date and time" value="${escapeHtml(currentValue)}" style="width:100%; box-sizing:border-box;">`;
      } else if (key === 'system_timezone') {
        titleEl.textContent = 'Select Timezone';
        descEl.textContent = '';
        setModalSaveLabel(saveBtn, 'SAVE');
        bodyEl.innerHTML = `<input type="search" id="systemTimezoneSearch" class="mh-input" aria-label="Search timezones" placeholder="Search timezone" oninput="filterSystemTimezoneOptions(this.value)"><div id="systemTimezoneOptions" class="system-timezone-options"></div>`;
      } else if (key === 'device_hostname') {
        titleEl.textContent = 'Device Hostname';
        descEl.textContent = 'System hostname of this router across local network, DNS queries, and DHCP announcements.';
        const curHost = (document.getElementById('netDeviceHostname') ? document.getElementById('netDeviceHostname').value : 'Maxnet-Gateway') || 'Maxnet-Gateway';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Router Hostname</label>
            <input type="text" id="modalInput_device_hostname" class="mh-input" value="${escapeHtml(curHost)}" placeholder="Maxnet-Gateway" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Quick Suggestions:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_device_hostname').value='Maxnet-Gateway'">Maxnet-Gateway</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_device_hostname').value='MAXNET-GATEWAY'">MAXNET-GATEWAY</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_device_hostname').value='Router-Main'">Router-Main</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_device_hostname').value='Home-Gateway'">Home-Gateway</button>
            </div>
          </div>
        `;
      } else if (key === 'custom_mac') {
        titleEl.textContent = 'Custom MAC Address (Hardware Cloning)';
        descEl.textContent = 'Override the bridge interface (br-lan) MAC address. Useful for ISP clone requirements or privacy.';
        const curMac = (document.getElementById('netCustomMac') ? document.getElementById('netCustomMac').value : '') || '';
        const hwMac = (document.getElementById('netHwMac') ? document.getElementById('netHwMac').value : '--') || '--';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Custom MAC Address (XX:XX:XX:XX:XX:XX)</label>
            <input type="text" id="modalInput_custom_mac" class="mh-input" value="${escapeHtml(curMac)}" placeholder="${escapeHtml(hwMac)} (Default Hardware)" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="font-size:11px; color:var(--text-dim); font-family:var(--font-mono); line-height:1.4;">
            Hardware Factory MAC: <span style="color:var(--text-main); font-weight:700;">${escapeHtml(hwMac)}</span>
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:4px;">
            <button type="button" class="dns-preset-pill" data-mac="${escapeHtml(hwMac)}" onclick="document.getElementById('modalInput_custom_mac').value=this.dataset.mac||''">Use Factory Hardware MAC</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_custom_mac').value=''">Reset to Default (No Override)</button>
            <button type="button" class="dns-preset-pill" onclick="generateRandomMacInModal()">Generate Random MAC</button>
          </div>
        `;
      } else if (key === 'client_history_days') {
        titleEl.textContent = 'Client History Retention';
        descEl.textContent = 'Select duration to retain per-device bandwidth and DHCP client logs';
        bodyEl.innerHTML = `
          <div class="mh-form-group">
            <label class="mh-label">Retention Period (Days)</label>
            <select id="modalSelect_client_history" class="mh-input" style="width:100%; box-sizing:border-box;">
              <option value="7">7 Days</option>
              <option value="15" selected>15 Days (Default)</option>
              <option value="30">30 Days (1 Month)</option>
              <option value="60">60 Days (2 Months)</option>
              <option value="90">90 Days (Quarterly)</option>
            </select>
          </div>
        `;
      } else if (key === 'ap_ip_config' || key === 'node_ip_mode') {
        titleEl.textContent = 'Management IP Mode';
        descEl.textContent = 'Choose how this router gets its local management IP address.';
        const st = S._opModeState || {};
        S._localApIpType = st.ap_ip_mode === 'static' ? 'static' : 'dhcp';
        bodyEl.innerHTML = `
          <div class="opmode-radio-group" role="radiogroup" aria-label="IP Mode" style="margin-bottom:0;">
            <button type="button" class="opmode-radio-row${S._localApIpType === 'dhcp' ? ' active' : ''}" id="btnModalApIpDhcp" role="radio" aria-checked="${S._localApIpType === 'dhcp'}" onclick="setModalApIpType('dhcp')" style="padding:11px 13px;">
              <div class="opmode-radio-copy">
                <span class="setting-label-bold">Auto IP (Main Router DHCP)</span>
                <span class="setting-label-sub">Recommended &bull; Automatic IP assignment</span>
              </div>
              <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
            </button>
            <button type="button" class="opmode-radio-row${S._localApIpType === 'static' ? ' active' : ''}" id="btnModalApIpStatic" role="radio" aria-checked="${S._localApIpType === 'static'}" onclick="setModalApIpType('static')" style="padding:11px 13px;">
              <div class="opmode-radio-copy">
                <span class="setting-label-bold">Static IP Address</span>
                <span class="setting-label-sub">Edit IP, subnet mask, gateway &amp; DNS individually</span>
              </div>
              <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
            </button>
          </div>
        `;
      } else if (key === 'node_static_ip') {
        const st = S._opModeState || {};
        titleEl.textContent = 'Static IPv4 Address';
        descEl.textContent = 'Fixed management IPv4 address for this node on the LAN.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">IPv4 Address</label>
            <input type="text" id="modalInput_node_ip" class="mh-input" value="${escapeHtml(st.lan_ip || '')}" placeholder="10.0.0.2" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'node_static_mask') {
        const st = S._opModeState || {};
        titleEl.textContent = 'Subnet Mask';
        descEl.textContent = 'Contiguous IPv4 subnet mask matching Main Router LAN.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Subnet Mask</label>
            <input type="text" id="modalInput_node_mask" class="mh-input" value="${escapeHtml(st.netmask || '255.255.255.0')}" placeholder="255.255.255.0" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_node_mask').value='255.255.255.0'; document.getElementById('modalInput_node_mask').dispatchEvent(new Event('input'))">255.255.255.0 (/24)</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_node_mask').value='255.255.248.0'; document.getElementById('modalInput_node_mask').dispatchEvent(new Event('input'))">255.255.248.0 (/21)</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_node_mask').value='255.255.0.0'; document.getElementById('modalInput_node_mask').dispatchEvent(new Event('input'))">255.255.0.0 (/16)</button>
          </div>
        `;
      } else if (key === 'node_static_gateway') {
        const st = S._opModeState || {};
        const gwDef = st.gateway || st.paired_controller?.ip || '10.0.0.1';
        titleEl.textContent = 'Default Gateway IP';
        descEl.textContent = 'Main Router IP address used as upstream gateway.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Gateway IPv4</label>
            <input type="text" id="modalInput_node_gw" class="mh-input" value="${escapeHtml(gwDef)}" placeholder="10.0.0.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'node_static_dns') {
        const st = S._opModeState || {};
        const gwDef = st.gateway || st.paired_controller?.ip || '10.0.0.1';
        titleEl.textContent = 'Node DNS Servers';
        descEl.textContent = 'Optional space-separated DNS resolvers.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">DNS Servers</label>
            <input type="text" id="modalInput_node_dns" class="mh-input" value="${escapeHtml(st.dns || gwDef)}" placeholder="10.0.0.1 1.1.1.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            <button type="button" class="dns-preset-pill" data-dns="${escapeHtml(gwDef)} 1.1.1.1" onclick="const el=document.getElementById('modalInput_node_dns'); el.value=this.dataset.dns||''; el.dispatchEvent(new Event('input'))">Main Router + Cloudflare</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_node_dns').value='1.1.1.1 8.8.8.8'; document.getElementById('modalInput_node_dns').dispatchEvent(new Event('input'))">1.1.1.1 8.8.8.8</button>
          </div>
        `;
      } else if (key === 'repeater_password') {
        const ww = (S._opModeState && S._opModeState.wwan) || {};
        titleEl.textContent = 'Uplink Wi-Fi Password';
        descEl.textContent = `Update Wi-Fi password for ${ww.ssid || 'upstream Wi-Fi'}.`;
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Wi-Fi Password</label>
            <div style="display:flex; gap:6px;">
              <input type="password" id="modalInput_rep_key" class="mh-input" placeholder="Enter new uplink password" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <button type="button" class="mh-btn btn-ghost btn-sm" onclick="togglePasswordVisibility('modalInput_rep_key', this)" style="padding:0 10px; font-size:11px;">Show</button>
            </div>
          </div>
        `;
      } else if (key === 'bridge_ports') {
        const br = (S._opModeState && S._opModeState.bridge) || {};
        const curPorts = new Set(String(br.ports || '').split(/\s+/).filter(Boolean));
        const hwPorts = Array.isArray(br.switch_ports) && br.switch_ports.length > 0
          ? br.switch_ports
          : [{ port: 'wan', up: false, speed_mbps: 0 }, { port: 'lan1', up: false, speed_mbps: 0 }, { port: 'lan2', up: false, speed_mbps: 0 }, { port: 'lan3', up: false, speed_mbps: 0 }, { port: 'lan4', up: false, speed_mbps: 0 }];
        titleEl.textContent = 'WAN / LAN Bridge Ports';
        descEl.textContent = 'Select physical Ethernet switch ports included in br-lan.';
        bodyEl.innerHTML = `
          <div class="bridge-port-grid">
            ${hwPorts.map(p => {
              const nm = String(p.port || '').toLowerCase();
              const checked = curPorts.size === 0 || curPorts.has(nm) || !!p.bridged;
              const spd = p.up ? `${p.speed_mbps || 1000}M` : 'Down';
              return `
                <label class="bridge-port-chip">
                  <span>${escapeHtml(nm.toUpperCase())} <small style="color:var(--text-dim);">(${spd})</small></span>
                  <input type="checkbox" class="modal-bridge-port-chk" value="${escapeHtml(nm)}" ${checked ? 'checked' : ''}>
                </label>
              `;
            }).join('')}
          </div>
        `;
      } else if (key === 'bridge_vlan_id') {
        const br = (S._opModeState && S._opModeState.bridge) || {};
        titleEl.textContent = '802.1Q VLAN ID';
        descEl.textContent = 'Assign IEEE 802.1Q bridge VLAN ID (1 - 4094).';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">VLAN ID (1 - 4094)</label>
            <input type="number" id="modalInput_bridge_vlan_id" class="mh-input" min="1" max="4094" value="${escapeHtml(br.vlan_id || '1')}" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'bridge_vlan_tags') {
        const br = (S._opModeState && S._opModeState.bridge) || {};
        const ports = String(br.ports || 'lan1 lan2 lan3 lan4 wan').split(/\s+/).filter(Boolean);
        const taggedSet = new Set(String(br.tagged_ports || '').split(/\s+/).filter(Boolean));
        titleEl.textContent = 'Port VLAN Tagging';
        descEl.textContent = 'Mark uplink trunk ports Tagged (:t) or access ports Untagged.';
        bodyEl.innerHTML = `
          <div class="bridge-port-grid">
            ${ports.map(p => `
              <label class="bridge-port-chip">
                <span>${escapeHtml(p.toUpperCase())} Tagged</span>
                <input type="checkbox" class="modal-bridge-tag-chk" value="${escapeHtml(p)}" ${taggedSet.has(p) ? 'checked' : ''}>
              </label>
            `).join('')}
          </div>
        `;
      } else if (key === 'lan_ip') {
        titleEl.textContent = 'Gateway IP Address';
        descEl.textContent = 'Primary IPv4 address for the bridge router interface (br-lan). Default is 10.0.0.1.';
        const curVal = document.getElementById('netLanIp').value || '10.0.0.1';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">IPv4 Address</label>
            <input type="text" id="modalInput_lan_ip" class="mh-input" value="${escapeHtml(curVal)}" placeholder="10.0.0.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'net_mask') {
        titleEl.textContent = 'Subnet Mask / CIDR';
        descEl.textContent = 'Subnet mask and network prefix length for local DHCP and address allocation.';
        const curMask = document.getElementById('netMask').value || '255.255.255.0';
        const curCidr = document.getElementById('netCidrSelect').value || '24';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Subnet Mask</label>
            <input type="text" id="modalInput_net_mask" class="mh-input" value="${escapeHtml(curMask)}" placeholder="255.255.255.0" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);" oninput="onModalMaskInput(this.value)">
          </div>
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Prefix Size (CIDR)</label>
            <select id="modalSelect_cidr" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);" onchange="onModalCidrChange(this.value)">
              <option value="24" ${curCidr === '24' ? 'selected' : ''}>/24 (255.255.255.0 &bull; 254 hosts)</option>
              <option value="22" ${curCidr === '22' ? 'selected' : ''}>/22 (255.255.252.0 &bull; 1022 hosts)</option>
              <option value="21" ${curCidr === '21' ? 'selected' : ''}>/21 (255.255.248.0 &bull; 2046 hosts)</option>
              <option value="16" ${curCidr === '16' ? 'selected' : ''}>/16 (255.255.0.0 &bull; 65534 hosts)</option>
              <option value="8" ${curCidr === '8' ? 'selected' : ''}>/8 (255.0.0.0 &bull; Class A)</option>
              <option value="custom" ${curCidr === 'custom' ? 'selected' : ''}>Custom</option>
            </select>
          </div>
        `;
      } else if (key === 'net_gateway') {
        titleEl.textContent = 'Default Upstream Gateway';
        descEl.textContent = 'Optional static upstream gateway IP (br-lan). Leave blank for auto or direct modem routing.';
        const curVal = document.getElementById('netGateway').value || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Gateway IPv4</label>
            <input type="text" id="modalInput_gateway" class="mh-input" value="${escapeHtml(curVal)}" placeholder="Optional (e.g. 10.0.0.254)" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'net_mtu') {
        titleEl.textContent = 'Interface MTU Size';
        descEl.textContent = 'Maximum Transmission Unit in bytes. Standard Ethernet MTU is 1500 (range: 576 - 9000).';
        const curVal = document.getElementById('netMtu').value || '1500';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">MTU Bytes</label>
            <input type="number" id="modalInput_mtu" class="mh-input" min="576" max="9000" value="${escapeHtml(curVal)}" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'dhcp_pool') {
        titleEl.textContent = 'DHCP Address Pool';
        descEl.textContent = 'Configure dynamic IP allocation range and lease duration for connected DHCP clients.';
        const curStart = document.getElementById('netDhcpStart').value || '100';
        const curLimit = document.getElementById('netDhcpLimit').value || '150';
        const curLease = document.getElementById('netDhcpLease').value || '12h';
        bodyEl.innerHTML = `
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Start Offset</label>
              <input type="number" id="modalInput_dhcp_start" class="mh-input" min="2" max="250" value="${escapeHtml(curStart)}" style="width:100%; padding:8px 10px; font-size:12px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Pool Limit</label>
              <input type="number" id="modalInput_dhcp_limit" class="mh-input" min="5" max="250" value="${escapeHtml(curLimit)}" style="width:100%; padding:8px 10px; font-size:12px; font-family:var(--font-mono);">
            </div>
          </div>
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Lease Duration</label>
            <select id="modalSelect_dhcp_lease" class="mh-input" style="width:100%; padding:8px 10px; font-size:12px; font-family:var(--font-mono);">
              <option value="12h" ${curLease === '12h' ? 'selected' : ''}>12 Hours (12h - Recommended)</option>
              <option value="24h" ${curLease === '24h' ? 'selected' : ''}>24 Hours (24h)</option>
              <option value="48h" ${curLease === '48h' ? 'selected' : ''}>48 Hours (48h)</option>
              <option value="7d" ${curLease === '7d' ? 'selected' : ''}>7 Days (7d)</option>
              <option value="infinite" ${curLease === 'infinite' ? 'selected' : ''}>Infinite Lease</option>
            </select>
          </div>
        `;
      } else if (key === 'custom_dns') {
        titleEl.textContent = 'Custom DNS Nameservers';
        descEl.textContent = 'Upstream resolvers for router DNS forwarding (leave blank for automatic ISP/WAN DNS).';
        const curVal = document.getElementById('netDns').value || '';
        const strictChecked = !!(document.getElementById('netStrictDnsToggle') && document.getElementById('netStrictDnsToggle').checked);
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">DNS Resolvers (Space Separated)</label>
            <input type="text" id="modalInput_dns" class="mh-input" value="${escapeHtml(curVal)}" placeholder="Blank = Automatic ISP/WAN DNS" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <label style="display:flex; align-items:center; gap:8px; margin-top:10px; font-size:12px; color:var(--text-main); cursor:pointer;">
            <input type="checkbox" id="modalCheck_strict_dns" ${strictChecked ? 'checked' : ''}>
            <span><strong>Only these resolvers</strong> (disable fallback mixing with ISP DNS)</span>
          </label>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin:8px 0 6px; display:block;">Quick Presets:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_dns').value='94.140.14.14 94.140.15.15'; document.getElementById('modalCheck_strict_dns').checked=true; onModalLiveValidate('custom_dns', document.getElementById('modalInput_dns').value);">AdGuard Block</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_dns').value='1.1.1.1 1.0.0.1'; onModalLiveValidate('custom_dns', document.getElementById('modalInput_dns').value);">Cloudflare (1.1.1.1)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_dns').value='8.8.8.8 8.8.4.4'; onModalLiveValidate('custom_dns', document.getElementById('modalInput_dns').value);">Google (8.8.8.8)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_dns').value='9.9.9.9 149.112.112.112'; onModalLiveValidate('custom_dns', document.getElementById('modalInput_dns').value);">Quad9 Secure</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_dns').value=''; document.getElementById('modalCheck_strict_dns').checked=false; onModalLiveValidate('custom_dns', '');">Auto (ISP DNS)</button>
            </div>
          </div>
        `;
      } else if (key === 'add_static_lease' || key === 'edit_static_lease') {
        const isEdit = key === 'edit_static_lease';
        const init = (isEdit && extra && typeof extra === 'object') ? extra : {};
        S._editingStaticLeaseOldMac = isEdit ? String(init.old_mac || init.mac || '').trim() : '';
        titleEl.textContent = isEdit ? 'Edit Static IP Reservation' : 'Add Static IP Reservation';
        descEl.textContent = isEdit
          ? 'Update the device name, MAC address, or reserved IPv4 address for this client.'
          : 'Bind a static IPv4 address to a client MAC hardware address for consistent network addressing.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Device Name / Hostname</label>
            <input type="text" id="modalInput_lease_name" class="mh-input" value="${escapeHtml(init.name || '')}" placeholder="e.g. Synology-NAS" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">MAC Address (AA:BB:CC:DD:EE:FF)</label>
            <input type="text" id="modalInput_lease_mac" class="mh-input" value="${escapeHtml(init.mac || '')}" placeholder="00:11:22:33:44:55" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Static IPv4 Address</label>
            <input type="text" id="modalInput_lease_ip" class="mh-input" value="${escapeHtml(init.ip || '')}" placeholder="10.0.0.50" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'ts_hostname') {
        titleEl.textContent = 'Router Name on Tailscale';
        descEl.textContent = 'Set the friendly name shown for this router in your Tailscale device list.';
        const curHost = document.getElementById('tsHostname') ? document.getElementById('tsHostname').value : 'MAXNET';
        bodyEl.innerHTML = `
          <div>
            <label class="mh-label" for="modalInput_ts_hostname">Device Name</label>
            <input type="text" id="modalInput_ts_hostname" class="mh-input" value="${escapeHtml(curHost)}" placeholder="MAXNET" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="font-size:11px; color:var(--text-dim); margin-top:6px;">Use letters, numbers, hyphens (-), or dots (up to 63 characters).</div>
        `;
      } else if (key === 'ts_subnet') {
        const tsData = window._lastTailscaleData || {};
        const lanIp = tsData.lan_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || window.location.hostname || '10.0.0.1';
        const lanPfx = Number(tsData.lan_prefix) || 24;
        const curPrefix = (document.getElementById('tsSubnetPrefix')?.value || tsData.subnet_prefix || 'auto').trim();
        const curCustom = (document.getElementById('tsCustomRoutes')?.value || tsData.custom_routes || '').trim();
        const isShared = document.getElementById('tsShareLan') ? document.getElementById('tsShareLan').checked : !!tsData.share_lan;
        window._tsModalSubnetState = { lanIp, lanPfx, prefix: curPrefix, custom: curCustom };
        const initialRoute = curPrefix === 'custom'
          ? (curCustom || calcIpv4NetworkCidr(lanIp, lanPfx))
          : calcIpv4NetworkCidr(lanIp, curPrefix === 'auto' ? lanPfx : Number(curPrefix));

        const presets = [
          { val: 'auto', label: `Auto (/${lanPfx})` },
          { val: '24', label: '/24' },
          { val: '22', label: '/22' },
          { val: '20', label: '/20' },
          { val: '16', label: '/16' },
          { val: '8', label: '/8' },
          { val: '25', label: '/25' },
          { val: '26', label: '/26' },
          { val: '28', label: '/28' },
          { val: 'custom', label: 'Custom Only' }
        ];
        const pillsHtml = presets.map(p =>
          `<button type="button" class="dns-preset-pill${curPrefix === p.val ? ' active' : ''}" data-ts-prefix="${p.val}" onclick="selectTsSubnetPrefixPreset('${p.val}')">${escapeHtml(p.label)}</button>`
        ).join('');

        titleEl.textContent = 'Router Network Size';
        descEl.textContent = 'Choose how much of your router network to share (/24 for standard LAN, /16 for wide range, or Auto).';
        bodyEl.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:10px 12px; border-radius:10px; background:var(--surface-sub, rgba(148,163,184,0.08)); border:1px solid var(--border-color, rgba(148,163,184,0.2)); flex-wrap:wrap;">
            <div>
              <div style="font-size:10.5px; color:var(--text-dim); font-weight:600; text-transform:uppercase; letter-spacing:0.4px;">Current Router IP</div>
              <div style="font-size:13px; font-weight:700; font-family:var(--font-mono); color:var(--text-main);">${escapeHtml(lanIp)}/${lanPfx}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:10.5px; color:var(--text-dim); font-weight:600; text-transform:uppercase; letter-spacing:0.4px;">Shared Range</div>
              <div id="tsSubnetPreviewText" style="font-size:13px; font-weight:700; font-family:var(--font-mono); color:#10b981;">${escapeHtml(initialRoute)}</div>
            </div>
          </div>
          <div>
            <label class="mh-label" style="margin-bottom:6px; display:block;">Select Range Size</label>
            <div id="tsSubnetPresetGroup" style="display:flex; flex-wrap:wrap; gap:6px;">${pillsHtml}</div>
          </div>
          <div>
            <label class="mh-label" for="modalInput_ts_custom_routes">Network Range(s)</label>
            <input type="text" id="modalInput_ts_custom_routes" class="mh-input" value="${escapeHtml(initialRoute)}" placeholder="192.168.1.0/24, 10.0.0.0/16" oninput="onTsCustomRoutesInput(this.value)" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            <div id="tsSubnetHostSummary" style="font-size:11px; color:var(--text-dim); margin-top:5px; font-family:var(--font-mono);">${escapeHtml(formatTsPrefixSummary(curPrefix === 'auto' ? lanPfx : curPrefix, initialRoute))}</div>
          </div>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 10px; border-radius:10px; border:1px solid var(--border-color, rgba(148,163,184,0.2)); cursor:pointer;">
            <span style="font-size:12px; font-weight:600; color:var(--text-main);">Share this network now</span>
            <input type="checkbox" id="modalInput_ts_share_enable" ${isShared ? 'checked' : ''} style="width:16px; height:16px; accent-color:var(--primary, #10b981);">
          </label>
        `;
      } else if (key === 'ts_add_route') {
        const tsData = window._lastTailscaleData || {};
        const lanIp = tsData.lan_ip || window.location.hostname || '10.0.0.1';
        const parts = String(lanIp).split('.');
        const hintIp = parts.length === 4 ? `${parts[0]}.${parts[1]}.${Math.min(254, Number(parts[2] || 0) + 1)}.0` : '192.168.10.0';
        window._tsModalAddRoutePrefix = '24';
        if (saveBtn) setModalSaveLabel(saveBtn, 'ADD ROUTE');
        const initialCidr = calcIpv4NetworkCidr(hintIp, 24);
        const maskPills = [
          { pfx: '24', label: '/24 (254 devices)' },
          { pfx: '16', label: '/16 (65K devices)' },
          { pfx: '22', label: '/22 (1,022 devices)' },
          { pfx: '8', label: '/8 (16M devices)' },
          { pfx: '28', label: '/28 (14 devices)' },
          { pfx: '32', label: '/32 (Single IP)' }
        ];
        titleEl.textContent = 'Add Network Route';
        descEl.textContent = 'Share another network IP range (like an office or lab subnet) over Tailscale.';
        bodyEl.innerHTML = `
          <div>
            <label class="mh-label" for="modalInput_ts_route_ip">Network IP or CIDR</label>
            <input type="text" id="modalInput_ts_route_ip" class="mh-input" value="" placeholder="e.g. ${escapeHtml(hintIp)} or 192.168.50.0/24" oninput="onTsAddRouteInput(this.value)" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <label class="mh-label" style="margin-bottom:6px; display:block;">Mask Size (/24 or /16)</label>
            <div id="tsAddRoutePrefixGroup" style="display:flex; flex-wrap:wrap; gap:6px;">
              ${maskPills.map(m => `<button type="button" class="dns-preset-pill${m.pfx === '24' ? ' active' : ''}" data-add-pfx="${m.pfx}" onclick="selectTsAddRoutePrefix('${m.pfx}')">${escapeHtml(m.label)}</button>`).join('')}
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:10px 12px; border-radius:10px; background:var(--surface-sub, rgba(148,163,184,0.08)); border:1px solid var(--border-color, rgba(148,163,184,0.2));">
            <div>
              <div style="font-size:10.5px; color:var(--text-dim); font-weight:600; text-transform:uppercase;">Route to Add</div>
              <div id="tsAddRoutePreview" style="font-size:13.5px; font-weight:700; font-family:var(--font-mono); color:#10b981;">${escapeHtml(initialCidr)}</div>
            </div>
            <div id="tsAddRouteHostSummary" style="font-size:11px; color:var(--text-dim); font-family:var(--font-mono); text-align:right;">254 devices</div>
          </div>
          <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 10px; border-radius:10px; border:1px solid var(--border-color, rgba(148,163,184,0.2)); cursor:pointer;">
            <span style="font-size:12px; font-weight:600; color:var(--text-main);">Share local routes now</span>
            <input type="checkbox" id="modalInput_ts_add_share_now" checked style="width:16px; height:16px; accent-color:var(--primary, #10b981);">
          </label>
        `;
      } else if (key === 'ts_exit_node') {
        const tsData = window._lastTailscaleData || {};
        const curExit = (document.getElementById('tsExitNodeIp')?.value || tsData.exit_node_ip || '').trim();
        const nodes = Array.isArray(tsData.exit_nodes) ? tsData.exit_nodes : [];
        window._tsModalExitChoice = curExit;
        const knownIps = ['', 'auto:any', ...nodes.map(n => n.ip).filter(Boolean)];
        const isCustomExit = curExit && !knownIps.includes(curExit);

        const peerRows = nodes.map(n => {
          const active = curExit && (curExit === n.ip || curExit === n.name || curExit === n.id);
          return `
            <button type="button" class="opmode-radio-row${active ? ' active' : ''}" data-ts-exit="${escapeHtml(n.ip)}" onclick="selectTsExitNodeChoice(this.dataset.tsExit)" style="padding:10px 13px;">
              <div class="opmode-radio-copy">
                <span class="setting-label-bold">${escapeHtml(n.name || n.ip)} <span class="mn-pill ${n.online ? 'mn-pill-good' : 'mn-pill-neutral'}" style="margin-left:4px;">${n.online ? 'Online' : 'Offline'}</span></span>
                <span class="setting-label-sub">${escapeHtml(n.ip)} &bull; ${escapeHtml((n.os || 'linux').toUpperCase())}</span>
              </div>
              <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
            </button>
          `;
        }).join('');

        titleEl.textContent = 'Choose Internet Exit Node';
        descEl.textContent = 'Route this router\'s internet traffic through another Tailscale device, or use direct internet.';
        bodyEl.innerHTML = `
          <div id="tsExitNodeRadioGroup" class="opmode-radio-group" role="radiogroup" style="margin-bottom:4px;">
            <button type="button" class="opmode-radio-row${curExit === '' ? ' active' : ''}" data-ts-exit="" onclick="selectTsExitNodeChoice('')" style="padding:10px 13px;">
              <div class="opmode-radio-copy">
                <span class="setting-label-bold">Direct WAN (No Exit Node)</span>
                <span class="setting-label-sub">Normal local ISP routing without remote tunnel</span>
              </div>
              <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
            </button>
            <button type="button" class="opmode-radio-row${curExit === 'auto:any' ? ' active' : ''}" data-ts-exit="auto:any" onclick="selectTsExitNodeChoice('auto:any')" style="padding:10px 13px;">
              <div class="opmode-radio-copy">
                <span class="setting-label-bold">Auto Select Nearest (auto:any)</span>
                <span class="setting-label-sub">Let Tailscale pick the fastest available tailnet exit node</span>
              </div>
              <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
            </button>
            ${peerRows}
          </div>
          ${nodes.length === 0 ? '<div style="font-size:11px; color:var(--text-dim); margin:4px 0 8px;">No connected peers are currently advertising Exit Node capability.</div>' : ''}
          <div>
            <label class="mh-label" for="modalInput_ts_exit_node_custom">Custom Exit Node IP / MagicDNS Name (optional)</label>
            <input type="text" id="modalInput_ts_exit_node_custom" class="mh-input" value="${escapeHtml(isCustomExit ? curExit : '')}" placeholder="100.x.y.z or peer-name" oninput="window._tsModalExitChoice=this.value.trim(); if(this.value.trim()) document.querySelectorAll('#tsExitNodeRadioGroup .opmode-radio-row').forEach(r=>r.classList.remove('active'));" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'ts_netfilter') {
        const curNf = (document.getElementById('tsNetfilterMode')?.value || 'on').trim();
        window._tsModalNetfilterChoice = curNf;
        const modes = [
          { val: 'on', title: 'Automatic (Recommended)', sub: 'Tailscale sets up firewall rules automatically' },
          { val: 'nodivert', title: 'Keep Existing Rules', sub: 'Add Tailscale rules alongside your current router firewall' },
          { val: 'off', title: 'Off (Manual Setup)', sub: 'Do not change firewall rules automatically' }
        ];
        titleEl.textContent = 'Firewall Mode';
        descEl.textContent = 'Choose how Tailscale works with your router firewall.';
        bodyEl.innerHTML = `
          <div id="tsNetfilterRadioGroup" class="opmode-radio-group" role="radiogroup">
            ${modes.map(m => `
              <button type="button" class="opmode-radio-row${curNf === m.val ? ' active' : ''}" data-ts-nf="${m.val}" onclick="selectTsNetfilterChoice('${m.val}')" style="padding:10px 13px;">
                <div class="opmode-radio-copy">
                  <span class="setting-label-bold">${escapeHtml(m.title)}</span>
                  <span class="setting-label-sub">${escapeHtml(m.sub)}</span>
                </div>
                <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
              </button>
            `).join('')}
          </div>
        `;
      } else if (key === 'ts_netcheck') {
        titleEl.textContent = 'Connection Health Check';
        descEl.textContent = 'Check internet connection type, direct link support, and nearest relay servers.';
        if (saveBtn) setModalSaveLabel(saveBtn, 'RE-RUN');
        bodyEl.innerHTML = '<div id="tsNetcheckModalBody" style="padding:14px; text-align:center; color:var(--text-dim); font-family:var(--font-mono); font-size:12px;">Checking Tailscale connection...</div>';
        setTimeout(() => runTailscaleNetcheck(true), 20);
      } else if (key === 'ts_authkey') {
        titleEl.textContent = 'Setup Key Login';
        descEl.textContent = 'Paste a Tailscale setup key (tskey-auth-...) to link this router without opening a browser.';
        if (saveBtn) setModalSaveLabel(saveBtn, 'CONNECT');
        bodyEl.innerHTML = `
          <div>
            <label class="mh-label" for="modalInput_ts_authkey">Auth Key</label>
            <input type="password" id="modalInput_ts_authkey" class="mh-input" placeholder="tskey-auth-..." style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'change_password') {
        const hasPwd = (window._rootHasPassword !== false);
        titleEl.textContent = hasPwd ? 'Change Admin Password' : 'Set Admin Password';
        descEl.textContent = hasPwd
          ? 'Update the login password for this router dashboard and SSH terminal.'
          : 'Create an administrator password to protect this router dashboard and SSH terminal.';

        const oldPwdField = hasPwd ? `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Current Password</label>
            <input type="password" id="modalInput_pwd_old" class="mh-input" autocomplete="current-password" data-lpignore="true" placeholder="Existing password" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        ` : '';

        bodyEl.innerHTML = `
          ${oldPwdField}
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">New Password</label>
            <input type="password" id="modalInput_pwd_new" class="mh-input" autocomplete="new-password" data-lpignore="true" placeholder="Enter new password (min. 4 chars)" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="margin-top:10px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Confirm New Password</label>
            <input type="password" id="modalInput_pwd_confirm" class="mh-input" autocomplete="new-password" data-lpignore="true" placeholder="Re-enter new password" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;

        // Async probe router shadow password state
        fetch('/cgi-bin/auth?action=check_root_pass').then(r => r.json()).then(data => {
          if (data && data.status === 'ok') {
            const serverHasPwd = !!data.has_password;
            if (serverHasPwd !== window._rootHasPassword) {
              window._rootHasPassword = serverHasPwd;
              if (window._isSettingModalOpen && window._currentSettingModalKey === 'change_password') {
                openSettingModal('change_password');
              }
            }
          }
        }).catch(() => {});
      } else if (key === 'pkg_install') {
        titleEl.textContent = 'Install Gateway Package';
        descEl.textContent = 'Enter package name (e.g. htop, tcpdump, curl, iperf3, wireguard-tools) to install from MAXNET package repository.';
        if (saveBtn) setModalSaveLabel(saveBtn, 'INSTALL');
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Package Name</label>
            <input type="text" id="modalInput_pkg_name" class="mh-input" placeholder="e.g. htop" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'diag_ping_size') {
        titleEl.textContent = 'Ping Packet Size';
        descEl.textContent = 'Set the test packet size in bytes (default: 56 bytes, max: 65507).';
        const curSize = (document.getElementById('diagPingSize') ? document.getElementById('diagPingSize').value : '56') || '56';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Payload Size (Bytes)</label>
            <input type="number" id="modalInput_ping_size" class="mh-input" min="0" max="65507" value="${escapeHtml(curSize)}" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'diag_dns_server') {
        titleEl.textContent = 'DNS Resolver Nameserver';
        descEl.textContent = 'Upstream DNS server IPv4 address to inspect and trace queries (default: router br-lan 10.0.0.1).';
        const curDns = (document.getElementById('diagDnsServerInput') ? document.getElementById('diagDnsServerInput').value : '10.0.0.1') || '10.0.0.1';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">DNS Server IPv4</label>
            <input type="text" id="modalInput_dns_server" class="mh-input" value="${escapeHtml(curDns)}" placeholder="10.0.0.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'diag_ports_list') {
        titleEl.textContent = 'Custom Audit Ports List';
        descEl.textContent = 'Specify comma-separated TCP/UDP ports to scan (e.g. 21, 22, 80, 443, 8080).';
        const curPorts = (document.getElementById('diagPortsListInput') ? document.getElementById('diagPortsListInput').value : '') || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Target Ports</label>
            <textarea id="modalTextarea_ports_list" class="mh-input" rows="5" style="width:100%; font-size:11.5px; font-family:var(--font-mono); resize:vertical; padding:8px 10px; line-height:1.4;">${escapeHtml(curPorts)}</textarea>
          </div>
        `;
      } else if (key === 'ipv6_wan_mode') {
        titleEl.textContent = 'WAN IPv6 Address Assignment';
        descEl.textContent = 'Select how the router requests and delegates public IPv6 prefixes from the upstream ISP or tethered modem.';
        const curMode = (document.getElementById('netIpv6WanMode') ? document.getElementById('netIpv6WanMode').value : 'dhcpv6') || 'dhcpv6';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Assignment Protocol</label>
            <select id="modalSelect_ipv6_wan_mode" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="dhcpv6" ${curMode === 'dhcpv6' ? 'selected' : ''}>DHCPv6-PD &amp; SLAAC (Automatic Stateful Prefix Delegation)</option>
              <option value="slaac" ${curMode === 'slaac' ? 'selected' : ''}>SLAAC Only (Stateless Autoconfiguration)</option>
              <option value="static" ${curMode === 'static' ? 'selected' : ''}>Static IPv6 Address</option>
              <option value="disabled" ${curMode === 'disabled' ? 'selected' : ''}>Disabled (No WAN IPv6)</option>
            </select>
          </div>
        `;
      } else if (key === 'ipv6_ula') {
        titleEl.textContent = 'Unique Local IPv6 Prefix (ULA)';
        descEl.textContent = 'Configure RFC 4193 Unique Local Address prefix for private local routing (e.g. fd00::/48 or fd80:beef::/48).';
        const curUla = (document.getElementById('netIpv6Ula') ? document.getElementById('netIpv6Ula').value : 'fd00::/48') || 'fd00::/48';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">ULA Network Prefix</label>
            <input type="text" id="modalInput_ipv6_ula" class="mh-input" value="${escapeHtml(curUla)}" placeholder="fd00::/48" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'wan_proto') {
        titleEl.textContent = 'WAN Connection Protocol';
        descEl.textContent = 'Select upstream carrier ISP protocol used by physical or USB WAN.';
        const curProto = (document.getElementById('wanProtoSelect') ? document.getElementById('wanProtoSelect').value : 'dhcp') || 'dhcp';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Protocol Type</label>
            <select id="modalSelect_wan_proto" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);" onchange="const n=document.getElementById('wanProtoPppoeNotice'); if(n)n.style.display=this.value==='pppoe'?'block':'none';">
              <option value="dhcp" ${curProto === 'dhcp' ? 'selected' : ''}>DHCP Client (Dynamic IPv4 - Standard)</option>
              <option value="pppoe" ${curProto === 'pppoe' ? 'selected' : ''}>PPPoE (Fiber / DSL Session Dial-up)</option>
              <option value="static" ${curProto === 'static' ? 'selected' : ''}>Static IPv4 (Fixed Gateway Address)</option>
            </select>
          </div>
          <div id="wanProtoPppoeNotice" style="display:${curProto === 'pppoe' ? 'block' : 'none'}; padding:8px 10px; background:rgba(6,182,212,0.08); border-radius:6px; border:1px solid rgba(6,182,212,0.2); font-size:11px; color:#38bdf8; font-family:var(--font-mono);">
            PPPoE ISP credentials, client dialer, and AC settings are managed in the dedicated PPPoE Broadband panel.
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Quick Presets:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalSelect_wan_proto').value='dhcp'; const n=document.getElementById('wanProtoPppoeNotice'); if(n)n.style.display='none';">DHCP Dynamic</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalSelect_wan_proto').value='pppoe'; const n=document.getElementById('wanProtoPppoeNotice'); if(n)n.style.display='block';">PPPoE Fiber</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalSelect_wan_proto').value='static'; const n=document.getElementById('wanProtoPppoeNotice'); if(n)n.style.display='none';">Static IPv4</button>
            </div>
          </div>
        `;
      } else if (key === 'webhook_tg_token') {
        titleEl.textContent = 'Telegram Bot Token';
        descEl.textContent = 'Enter API bot token generated by @BotFather on Telegram (e.g. 123456:ABC-DEF...).';
        const cur = (window._cachedWebhooksConfig?.telegram?.bot_token) || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Bot Token</label>
            <input type="text" id="modalInput_tg_token" class="mh-input" value="${escapeHtml(cur)}" placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'webhook_tg_chat_id') {
        titleEl.textContent = 'Telegram Chat ID';
        descEl.textContent = 'Target Telegram Chat ID or Channel ID where alert messages will be dispatched.';
        const cur = (window._cachedWebhooksConfig?.telegram?.chat_id) || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Chat ID (Numeric or @channel)</label>
            <input type="text" id="modalInput_tg_chat_id" class="mh-input" value="${escapeHtml(cur)}" placeholder="e.g. 987654321 or -100..." style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'webhook_discord_url') {
        titleEl.textContent = 'Discord Webhook URL';
        descEl.textContent = 'Webhook URL from Discord Channel Settings -> Integrations -> Webhooks.';
        const cur = (window._cachedWebhooksConfig?.discord?.webhook_url) || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Webhook URL</label>
            <input type="text" id="modalInput_discord_url" class="mh-input" value="${escapeHtml(cur)}" placeholder="https://discord.com/api/webhooks/..." style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'webhook_ntfy_url') {
        titleEl.textContent = 'ntfy.sh Topic URL';
        descEl.textContent = 'ntfy.sh server or topic endpoint for instant push alerts to phone/desktop.';
        const cur = (window._cachedWebhooksConfig?.ntfy?.topic_url) || 'https://ntfy.sh/maxnet-alerts';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Topic URL</label>
            <input type="text" id="modalInput_ntfy_url" class="mh-input" value="${escapeHtml(cur)}" placeholder="https://ntfy.sh/maxnet-alerts" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'webhook_data_quota') {
        titleEl.textContent = 'Data Quota Alert Threshold';
        descEl.textContent = 'Specify bandwidth consumption limit in Megabytes. When any client exceeds this threshold, an alert notification is dispatched.';
        const cur = (window._cachedWebhooksConfig?.data_quota_mb) || 1024;
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Threshold Limit (MB)</label>
            <input type="number" id="modalInput_data_quota" class="mh-input" value="${escapeHtml(cur)}" placeholder="1024" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Quick Presets:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_data_quota').value='500'">500 MB</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_data_quota').value='1024'">1024 MB (1 GB)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_data_quota').value='2048'">2048 MB (2 GB)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_data_quota').value='5120'">5120 MB (5 GB)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_data_quota').value='10240'">10240 MB (10 GB)</button>
            </div>
          </div>
        `;
      } else if (key === 'webhook_custom_ip') {
        titleEl.textContent = 'Monitored Watchdog Target IP';
        descEl.textContent = 'Enter local or remote IPv4 address to monitor for online/offline reachability alerts.';
        const cur = (window._cachedWebhooksConfig?.custom_ip_target) || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Target Host IP</label>
            <input type="text" id="modalInput_custom_ip_target" class="mh-input" value="${escapeHtml(cur)}" placeholder="e.g. 1.1.1.1 or LAN host IP" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Quick Suggestions:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_custom_ip_target').value='1.1.1.1'">1.1.1.1 (Cloudflare)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_custom_ip_target').value='8.8.8.8'">8.8.8.8 (Google DNS)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_custom_ip_target').value='9.9.9.9'">9.9.9.9 (Quad9 DNS)</button>
            </div>
          </div>
        `;
      } else if (key === 'restart_usb_modem') {
        titleEl.textContent = 'USB Modem Recovery';
        descEl.textContent = 'Progressive recovery tools for USB tethering: renew DHCP, restart tethering, reset USB endpoint or reboot phone.';
        if (saveBtn) setModalSaveLabel(saveBtn, 'EXECUTE');
        const devs = (window._cachedUsbWanData?.devices) || [];
        const preSel = window._preselectUsbRecoveryIface || '';
        window._preselectUsbRecoveryIface = '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Target USB Interface</label>
            <select id="modalSelect_restart_target" class="mh-input" style="width:100%; box-sizing:border-box;">
              <option value="all" ${!preSel ? 'selected' : ''}>All Connected USB Modems</option>
              ${devs.map(d => `<option value="${escapeHtml(d.id)}" ${preSel === d.id ? 'selected' : ''}>${escapeHtml(d.id)} (${escapeHtml(d.ip || '--')}) - ${escapeHtml(d.name || 'Modem')}</option>`).join('')}
            </select>
          </div>
          <div style="margin-top:14px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:8px; display:block; font-family:var(--font-mono);">Recovery Level (Least to Most Disruptive)</label>
            <div style="display:flex; flex-direction:column; gap:7px;" onchange="const rb=document.querySelector('input[name=usb_restart_mode]:checked')?.value==='adb_reboot'; const cw=document.getElementById('usbRebootConfirmWrap'); if(cw) cw.style.display=rb?'block':'none';">
              <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:12px;">
                <input type="radio" name="usb_restart_mode" value="renew_dhcp" checked style="margin-top:2px;">
                <span><strong>1. Renew DHCP Lease</strong><br><span style="color:var(--text-dim);">Non-destructive DHCP renew on active interface.</span></span>
              </label>
              <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:12px;">
                <input type="radio" name="usb_restart_mode" value="restart_iface" style="margin-top:2px;">
                <span><strong>2. Restart Network Interface</strong><br><span style="color:var(--text-dim);">Cycles netifd wan_usb / IPv6 relay cleanly.</span></span>
              </label>
              <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:12px;">
                <input type="radio" name="usb_restart_mode" value="restart_tether" style="margin-top:2px;">
                <span><strong>3. Restart USB Tethering (ADB)</strong><br><span style="color:var(--text-dim);">Re-arms Android CDC-NCM / RNDIS gadget function.</span></span>
              </label>
              <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:12px;">
                <input type="radio" name="usb_restart_mode" value="reinit_usb" style="margin-top:2px;">
                <span><strong>4. Reinitialize USB Port</strong><br><span style="color:var(--text-dim);">Hardware USB controller re-authorization (0 &rarr; 1).</span></span>
              </label>
              <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:12px;">
                <input type="radio" name="usb_restart_mode" value="adb_recover" style="margin-top:2px;">
                <span><strong>5. ADB Modem Recovery</strong><br><span style="color:var(--text-dim);">Clears protocol caches, re-applies keep-awake &amp; tether profile.</span></span>
              </label>
              <label style="display:flex; align-items:flex-start; gap:8px; cursor:pointer; font-size:12px; color:#f87171;">
                <input type="radio" name="usb_restart_mode" value="adb_reboot" style="margin-top:2px;">
                <span><strong>6. Reboot Phone Hardware (Destructive)</strong><br><span style="color:var(--text-dim);">Restarts the attached smartphone via ADB. Disconnects tethering for ~45s.</span></span>
              </label>
            </div>
          </div>
          <div id="usbRebootConfirmWrap" style="display:none; margin-top:10px; padding:10px; border-radius:8px; background:rgba(248,113,113,0.08); border:1px solid rgba(248,113,113,0.35);">
            <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:12px; color:#fca5a5;">
              <input type="checkbox" id="modalCheck_usb_reboot_confirm">
              <span><strong>Confirm Phone Reboot</strong> &mdash; I understand active internet and calls on the phone will drop temporarily.</span>
            </label>
          </div>
          <div id="usbRestartModalStatus" style="margin-top:12px; font-size:12px; font-family:var(--font-mono); color:var(--primary); min-height:18px;"></div>
          <div style="margin-top:14px; padding-top:10px; border-top:1px solid var(--border-sub);">
            <a href="javascript:void(0)" onclick="closeSettingModal(); openSettingPage('acc-adb-device');" style="color:var(--primary, #0ea5e9); font-size:12px; text-decoration:none; font-weight:600;">Manage Phone Hardware Controls in ADB Devices &rarr;</a>
          </div>
        `;
      } else if (key === 'wan_static_ip') {
        titleEl.textContent = 'Static IPv4 Address';
        descEl.textContent = 'Fixed IPv4 address assigned to the router by your upstream provider.';
        const curIp = (document.getElementById('wanStaticIp') ? document.getElementById('wanStaticIp').value : '192.168.1.2') || '192.168.1.2';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Static IPv4 Address</label>
            <input type="text" id="modalInput_wan_static_ip" class="mh-input" value="${escapeHtml(curIp)}" placeholder="192.168.1.2" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Common Suggestions:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_ip').value='192.168.1.2'">192.168.1.2</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_ip').value='192.168.0.2'">192.168.0.2</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_ip').value='10.0.1.2'">10.0.1.2</button>
            </div>
          </div>
        `;
      } else if (key === 'wan_static_netmask') {
        titleEl.textContent = 'Subnet Netmask';
        descEl.textContent = 'IPv4 subnet mask for static WAN.';
        const curMask = (document.getElementById('wanStaticNetmask') ? document.getElementById('wanStaticNetmask').value : '255.255.255.0') || '255.255.255.0';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Subnet Mask</label>
            <input type="text" id="modalInput_wan_static_netmask" class="mh-input" value="${escapeHtml(curMask)}" placeholder="255.255.255.0" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Mask Presets:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_netmask').value='255.255.255.0'">255.255.255.0 (/24)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_netmask').value='255.255.0.0'">255.255.0.0 (/16)</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_netmask').value='255.255.255.240'">255.255.255.240 (/28)</button>
            </div>
          </div>
        `;
      } else if (key === 'wan_static_gateway') {
        titleEl.textContent = 'Default Gateway Router';
        descEl.textContent = 'IP address of upstream carrier router or gateway modem.';
        const curGw = (document.getElementById('wanStaticGateway') ? document.getElementById('wanStaticGateway').value : '192.168.1.1') || '192.168.1.1';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Gateway IP</label>
            <input type="text" id="modalInput_wan_static_gateway" class="mh-input" value="${escapeHtml(curGw)}" placeholder="192.168.1.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Common Gateways:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_gateway').value='192.168.1.1'">192.168.1.1</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_gateway').value='192.168.0.1'">192.168.0.1</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_static_gateway').value='10.0.1.1'">10.0.1.1</button>
            </div>
          </div>
        `;
      } else if (key === 'wan_custom_dns') {
        titleEl.textContent = 'Custom WAN DNS Resolvers';
        descEl.textContent = 'Override upstream WAN resolvers (works for DHCP, PPPoE, and Static WAN). Leave blank to use ISP DNS.';
        const curWanDns = document.getElementById('wanCustomDnsInput')?.value || '';
        const strictOn = (document.getElementById('wanStrictDnsVal')?.value || '0') === '1';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">WAN DNS Servers (Space Separated)</label>
            <input type="text" id="modalInput_wan_dns" class="mh-input" value="${escapeHtml(curWanDns)}" placeholder="e.g. 94.140.14.14 94.140.15.15" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <label style="display:flex; align-items:center; gap:8px; margin-top:10px; font-size:12px; color:var(--text-main); cursor:pointer;">
            <input type="checkbox" id="modalCheck_wan_strict_dns" ${strictOn ? 'checked' : ''}>
            <span><strong>Only these resolvers</strong> (ignore ISP peer DNS via <code>noresolv</code>)</span>
          </label>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_dns').value='94.140.14.14 94.140.15.15'; document.getElementById('modalCheck_wan_strict_dns').checked=true; onModalLiveValidate('wan_custom_dns', document.getElementById('modalInput_wan_dns').value);">AdGuard DNS</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_dns').value='1.1.1.1 1.0.0.1'; document.getElementById('modalCheck_wan_strict_dns').checked=true; onModalLiveValidate('wan_custom_dns', document.getElementById('modalInput_wan_dns').value);">Cloudflare</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_dns').value=''; document.getElementById('modalCheck_wan_strict_dns').checked=false; onModalLiveValidate('wan_custom_dns', '');">Automatic ISP DNS</button>
          </div>
        `;
      } else if (key === 'wan_custom_mac') {
        titleEl.textContent = 'WAN Cloned MAC Address';
        descEl.textContent = 'Override WAN interface MAC address. Useful for ISPs that bind connectivity to a specific router or PC MAC.';
        const curMac = (document.getElementById('wanCustomMacInput') ? document.getElementById('wanCustomMacInput').value : '') || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Cloned MAC Address (XX:XX:XX:XX:XX:XX)</label>
            <input type="text" id="modalInput_wan_custom_mac" class="mh-input" value="${escapeHtml(curMac)}" placeholder="Default Hardware (No Override)" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:4px;">
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wan_custom_mac').value=''">Reset to Default (No Override)</button>
            <button type="button" class="dns-preset-pill" onclick="cloneCurrentPcMacToModal()">Clone Current PC MAC</button>
            <button type="button" class="dns-preset-pill" onclick="generateRandomWanMacInModal()">Generate Random MAC</button>
          </div>
        `;
      } else if (key === 'dufs_url') {
        const selEp = (typeof getSelectedDufsEndpoint === 'function') ? getSelectedDufsEndpoint() : null;
        titleEl.textContent = (extra && extra.title)
          ? extra.title
          : (selEp && selEp.label ? `Personal Cloud QR • ${selEp.label}` : 'Personal Cloud QR');
        descEl.textContent = '';
        const cfg = window._dufsConfigCache || {};
        const smbCfg = window._smbConfigCache || {};
        const host = window.location.hostname || cfg.share_ip || (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || '';
        const hostFmt = String(host).includes(':') && !String(host).startsWith('[') ? `[${host}]` : host;
        const port = Number(cfg.port) > 0 ? Number(cfg.port) : 5000;
        const dufsScheme = ((cfg.url && String(cfg.url).startsWith('https://')) || window.location.protocol === 'https:') ? 'https' : 'http';
        const locPort = String(window.location.port || '');
        const useLocOrigin = (locPort === String(port));
        const defaultPlain = useLocOrigin ? `${window.location.origin}/` : (hostFmt ? `${dufsScheme}://${hostFmt}:${port}/` : '/');
        const user = (cfg.user || smbCfg.username || document.getElementById('dufsUserInput')?.value || 'maxnet').trim();
        const pass = (cfg.pass || smbCfg.password || smbCfg.default_key || document.getElementById('dufsPassInput')?.value || '').trim();
        const allowOpen = !!(cfg.allow_open || smbCfg.guest_ok);
        const hasAuth = !!(user && pass);
        const defaultQuick = (!allowOpen && hasAuth && cfg.quick_token && hostFmt)
          ? `${defaultPlain.replace(/\/$/, '')}/_auth/quick?t=${encodeURIComponent(cfg.quick_token)}`
          : defaultPlain;
        const explicitUrl = (extra && extra.url) ? String(extra.url).trim() : (selEp ? String(selEp.openUrl || selEp.url || '').trim() : '');
        const qrUrl = explicitUrl || defaultQuick;
        const hintText = (extra && extra.subtitle)
          ? String(extra.subtitle)
          : (selEp ? selEp.url : (hostFmt ? `${hostFmt}:${port}` : 'Current Browser Host'));
        const isPublicQr = (extra && extra.isPublic !== undefined) ? !!extra.isPublic : !!(selEp && selEp.isPublic);
        const warnText = isPublicQr
          ? 'Public Endpoint QR: Requires valid storage credentials unless Guest Anonymous Access is enabled.'
          : 'Private QR: Do not share in public. Anyone scanning it can access your storage. Save it in a private place.';
        const directUrl = hasAuth ? `${dufsScheme}://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${hostFmt}:${port}/` : defaultPlain;
        window._dufsModalQrUrls = { plainUrl: explicitUrl || defaultPlain, quickUrl: qrUrl, directUrl, hasAuth };
        if (cancelBtn) cancelBtn.style.display = 'none';
        if (saveBtn) {
          saveBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Download QR</span>';
          saveBtn.setAttribute('aria-label', 'Download QR');
          saveBtn.title = 'Download QR';
        }
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; padding:4px;">
            <div id="dufsModalQrBox" style="background:#ffffff; padding:14px; border-radius:18px; display:inline-flex; align-items:center; justify-content:center;">${generateQrSvg(qrUrl, 240)}</div>
            <p id="dufsModalQrModeHint" style="margin:0; font-size:11px; color:var(--text-dim); font-family:var(--font-mono); text-align:center; max-width:300px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(hintText)}">${escapeHtml(hintText)}</p>
            <p style="margin:0; font-size:11.5px; line-height:1.45; text-align:center; color:#f59e0b; max-width:300px; font-weight:600;">
              ${escapeHtml(warnText)}
            </p>
          </div>
        `;
      } else if (key === 'pppoe_client_creds') {
        titleEl.textContent = 'PPPoE Client Credentials';
        descEl.textContent = 'Configure broadband account username and password assigned by your ISP. Credentials are saved even while PPPoE is disabled.';
        const curUser = (window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.username) || '';
        const hasPass = !!(window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.has_password);
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">PPPoE Username</label>
            <input type="text" id="modalInput_pppoe_user" class="mh-input" value="${escapeHtml(curUser)}" placeholder="e.g. broadband@isp.com" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="margin-top:10px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">PPPoE Password</label>
            <div class="pppoe-password-input-wrap">
              <input type="password" id="modalInput_pppoe_pass" class="mh-input" value="${hasPass ? '•'.repeat(Math.max(6, Math.min(24, Number(window._cachedPppoeData?.client?.password_length) || 8))) : ''}" data-has-saved="${hasPass ? '1' : '0'}" data-is-masked="${hasPass ? '1' : '0'}" onfocus="handlePppoeMaskedPassFocus(this)" onblur="handlePppoeMaskedPassBlur(this)" oninput="this.dataset.isMasked='0'" style="width:100%; padding:9px 40px 9px 12px; font-size:13px; font-family:var(--font-mono);">
              <button type="button" class="pppoe-password-reveal" onclick="togglePppoeClientPasswordReveal(this, 'modalInput_pppoe_pass')" title="Show password" aria-label="Show password">
                <svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>
        `;
      } else if (key === 'pppoe_client_ac') {
        titleEl.textContent = 'Access Concentrator & Service';
        descEl.textContent = 'Optional Access Concentrator (AC) name and Service Name. Leave empty for automatic discovery.';
        const curAc = (window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.ac) || '';
        const curService = (window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.service) || '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Access Concentrator (AC) Name (Optional)</label>
            <input type="text" id="modalInput_pppoe_ac" class="mh-input" value="${escapeHtml(curAc)}" placeholder="Auto / Any AC" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="margin-top:10px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Service Name (Optional)</label>
            <input type="text" id="modalInput_pppoe_service" class="mh-input" value="${escapeHtml(curService)}" placeholder="Auto / Default Service" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'pppoe_client_mac') {
        titleEl.textContent = 'Custom MAC Clone & MTU Size';
        descEl.textContent = 'Override the WAN MAC address for ISP hardware binding, and configure PPPoE MTU (Standard 1492).';
        const curMac = (window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.macaddr) || '';
        const curMtu = (window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.mtu) || '1492';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Cloned WAN MAC Address</label>
            <input type="text" id="modalInput_pppoe_mac" class="mh-input" value="${escapeHtml(curMac)}" placeholder="Default Hardware MAC" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;">
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_pppoe_mac').value=''">Clear (Default HW)</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_pppoe_mac').value='7e:85:7d:a7:58:58'">Hardware MAC</button>
            <button type="button" class="dns-preset-pill" onclick="generateRandomPppoeMac()">Randomize MAC</button>
          </div>
          <div style="margin-top:12px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">PPPoE MTU Packet Size</label>
            <input type="number" id="modalInput_pppoe_mtu" class="mh-input" value="${escapeHtml(curMtu)}" placeholder="1492" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            <div style="font-size:10.5px; color:var(--text-dim); margin-top:4px;">Standard PPPoE MTU is 1492 bytes (1500 - 8 bytes PPPoE header).</div>
          </div>
        `;
      } else if (key === 'pppoe_client_port') {
        titleEl.textContent = 'Select Broadband Dialer Port';
        descEl.textContent = 'Choose which physical router port carries your ISP broadband line (WAN or any LAN port).';
        const data = window._cachedPppoeData || {};
        const curDev = (data.client && data.client.device) || 'wan';
        const ports = (data.available_ports || []).filter(p => p.name !== 'br-lan');
        const list = ports.length ? ports : [
          { name: 'wan', label: 'WAN Port (wan)', link_up: false },
          { name: 'lan1', label: 'LAN 1', link_up: false },
          { name: 'lan2', label: 'LAN 2', link_up: false },
          { name: 'lan3', label: 'LAN 3', link_up: false },
          { name: 'lan4', label: 'LAN 4', link_up: false }
        ];
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${list.map(p => `
              <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid ${curDev === p.name ? '#06b6d4' : 'rgba(255,255,255,0.1)'}; border-radius:8px; cursor:pointer;">
                <span style="display:flex; align-items:center; gap:10px;">
                  <input type="radio" name="modal_pppoe_client_port" value="${escapeHtml(p.name)}" ${curDev === p.name ? 'checked' : ''}>
                  <span>
                    <strong style="display:block; font-size:13px; color:var(--text-main);">${escapeHtml(p.label)}</strong>
                    <span style="font-size:11px; color:var(--text-dim); font-family:var(--font-mono);">${escapeHtml(p.name)}</span>
                  </span>
                </span>
                <span class="mn-pill ${p.link_up ? 'mn-pill-ok' : 'mn-pill-neutral'}" style="font-size:10px;">${p.link_up ? 'Link Up' : 'No Cable'}</span>
              </label>
            `).join('')}
          </div>
          <div style="font-size:11px; color:var(--text-dim); margin-top:10px;">If you choose a LAN port (e.g. LAN 4), MAXNET automatically moves it out of the LAN bridge for isolated WAN dial-in.</div>
        `;
      } else if (key === 'pppoe_server_ports') {
        titleEl.textContent = 'PPPoE Server Listen Ports';
        descEl.textContent = 'Choose which LAN, Wi-Fi, or WAN ports subscribers can dial PPPoE from.';
        const data = window._cachedPppoeData || {};
        const srv = data.server || {};
        const activeList = Array.isArray(srv.listen_ifaces) && srv.listen_ifaces.length
          ? srv.listen_ifaces
          : String(srv.listen_iface || 'br-lan').split(/\s+/).filter(Boolean);
        const ports = data.available_ports && data.available_ports.length ? data.available_ports : [
          { name: 'br-lan', label: 'All LAN Ports & Wi-Fi (br-lan)', link_up: true },
          { name: 'wan', label: 'WAN Port (wan)', link_up: false },
          { name: 'lan1', label: 'LAN 1', link_up: false },
          { name: 'lan2', label: 'LAN 2', link_up: false },
          { name: 'lan3', label: 'LAN 3', link_up: false },
          { name: 'lan4', label: 'LAN 4', link_up: false }
        ];
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${ports.map(p => {
              const checked = activeList.includes(p.name);
              const badge = p.name === 'br-lan' ? 'Recommended' : (p.link_up ? 'Link Up' : 'Unplugged');
              const cls = p.name === 'br-lan' || p.link_up ? 'mn-pill-ok' : 'mn-pill-neutral';
              return `
                <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid ${checked ? '#06b6d4' : 'rgba(255,255,255,0.1)'}; border-radius:8px; cursor:pointer;">
                  <span style="display:flex; align-items:center; gap:10px;">
                    <input type="checkbox" class="pppoe-srv-port-chk" value="${escapeHtml(p.name)}" ${checked ? 'checked' : ''} onchange="onPppoeSrvPortChange(this)">
                    <span>
                      <strong style="display:block; font-size:13px; color:var(--text-main);">${escapeHtml(p.label)}</strong>
                      <span style="font-size:11px; color:var(--text-dim); font-family:var(--font-mono);">${escapeHtml(p.name)}</span>
                    </span>
                  </span>
                  <span class="mn-pill ${cls}" style="font-size:10px;">${badge}</span>
                </label>
              `;
            }).join('')}
          </div>
          <div style="font-size:11px; color:var(--text-dim); margin-top:10px;">Select "All LAN Ports &amp; Wi-Fi" for normal access, or pick specific LAN / WAN ports for subscriber handoff.</div>
        `;
      } else if (key === 'pppoe_server_config') {
        titleEl.textContent = 'PPPoE Server IP & ISP Network';
        descEl.textContent = 'Configure ISP-style gateway IP, subnet mask (/16 default), subscriber IP pool, and DNS.';
        const srv = (window._cachedPppoeData && window._cachedPppoeData.server) || {};
        const curMask = srv.netmask || '255.255.0.0';
        bodyEl.innerHTML = `
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
            <button type="button" class="dns-preset-pill" onclick="applyPppoeServerPreset('isp16')">ISP Default (172.0.0.1/16)</button>
            <button type="button" class="dns-preset-pill" onclick="applyPppoeServerPreset('isp24')">Small /24 Pool (172.0.0.1/24)</button>
            <button type="button" class="dns-preset-pill" onclick="applyPppoeServerPreset('cgnat')">ISP CGNAT (100.64.0.1/16)</button>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Server Gateway IP</label>
              <input type="text" id="modalInput_pppoe_srv_ip" class="mh-input" value="${escapeHtml(srv.server_ip || '172.0.0.1')}" placeholder="172.0.0.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Subnet Mask / Prefix</label>
              <select id="modalInput_pppoe_srv_mask" class="mh-input" style="width:100%; padding:9px 10px; font-size:12.5px; font-family:var(--font-mono);">
                <option value="255.255.0.0" ${curMask === '255.255.0.0' ? 'selected' : ''}>/16 (255.255.0.0 ISP)</option>
                <option value="255.255.255.0" ${curMask === '255.255.255.0' ? 'selected' : ''}>/24 (255.255.255.0)</option>
                <option value="255.0.0.0" ${curMask === '255.0.0.0' ? 'selected' : ''}>/8 (255.0.0.0)</option>
              </select>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Pool Start IP</label>
              <input type="text" id="modalInput_pppoe_srv_start" class="mh-input" value="${escapeHtml(srv.pool_start || '172.0.0.10')}" placeholder="172.0.0.10" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Pool End IP</label>
              <input type="text" id="modalInput_pppoe_srv_end" class="mh-input" value="${escapeHtml(srv.pool_end || '172.0.1.254')}" placeholder="172.0.1.254" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Primary DNS</label>
              <input type="text" id="modalInput_pppoe_srv_dns1" class="mh-input" value="${escapeHtml(srv.dns1 || '172.0.0.1')}" placeholder="172.0.0.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Secondary DNS</label>
              <input type="text" id="modalInput_pppoe_srv_dns2" class="mh-input" value="${escapeHtml(srv.dns2 || '1.1.1.1')}" placeholder="1.1.1.1" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Max Concurrent Sessions</label>
              <input type="number" id="modalInput_pppoe_srv_max" class="mh-input" value="${escapeHtml(srv.max_sessions || '128')}" placeholder="128" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Service / AC Name</label>
              <input type="text" id="modalInput_pppoe_srv_name" class="mh-input" value="${escapeHtml(srv.service_name || 'MAXNET')}" placeholder="MAXNET" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
          </div>
        `;
      } else if (key === 'usb_lb_mode') {
        titleEl.textContent = 'Multi-Device Load Balancing Strategy';
        descEl.textContent = 'Configure traffic distribution across multiple connected USB tethering modems or dongles.';
        const curMode = (window._cachedUsbWanData && window._cachedUsbWanData.load_balancing) ? window._cachedUsbWanData.load_balancing.mode : 'balanced';
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1); border-radius:8px; cursor:pointer;">
              <input type="radio" name="modal_usb_mode" value="balanced" ${curMode === 'balanced' ? 'checked' : ''}>
              <div>
                <strong style="color:#38bdf8; display:block; font-size:12.5px;">Balanced Multi-WAN (Weighted Round-Robin)</strong>
                <span style="font-size:11px; color:var(--text-dim);">Distribute active internet connections across all active USB modems for doubled throughput.</span>
              </div>
            </label>
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1); border-radius:8px; cursor:pointer;">
              <input type="radio" name="modal_usb_mode" value="failover" ${curMode === 'failover' ? 'checked' : ''}>
              <div>
                <strong style="color:#38bdf8; display:block; font-size:12.5px;">Active Failover (Hot Standby)</strong>
                <span style="font-size:11px; color:var(--text-dim);">Route 100% traffic through primary modem (usb0). Automatically switch to secondary if primary fails.</span>
              </div>
            </label>
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1); border-radius:8px; cursor:pointer;">
              <input type="radio" name="modal_usb_mode" value="broadcast" ${curMode === 'broadcast' ? 'checked' : ''}>
              <div>
                <strong style="color:#f59e0b; display:block; font-size:12.5px;">Broadcast Duplication (Ultra-Low Latency)</strong>
                <span style="font-size:11px; color:var(--text-dim);">Duplicate packets across both USB links to eliminate packet loss and jitter for gaming and streaming.</span>
              </div>
            </label>
          </div>
        `;
      } else if (key === 'usb_ping_target') {
        titleEl.textContent = 'Health Check Ping Hosts (ICMP)';
        descEl.textContent = 'IP addresses used ONLY for ICMP ping health checks (separate from DNS resolvers).';
        const lb = (window._cachedUsbWanData && window._cachedUsbWanData.load_balancing) || {};
        const curV4 = lb.ping_targets_v4 || lb.ping_target || '1.1.1.1 8.8.8.8';
        const curV6 = lb.ping_targets_v6 || '';
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">IPv4 Ping Host IPs (space separated)</label>
              <input type="text" id="modalInput_usb_ping_v4" class="mh-input" value="${escapeHtml(curV4)}" placeholder="1.1.1.1 8.8.8.8" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">IPv6 Ping Host IPs (optional)</label>
              <input type="text" id="modalInput_usb_ping_v6" class="mh-input" value="${escapeHtml(curV6)}" placeholder="2606:4700:4700::1111" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
            </div>
          </div>
          <div style="margin-top:10px;">
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Quick ICMP Presets:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" onclick="const i=document.getElementById('modalInput_usb_ping_v4'); i.value='1.1.1.1 8.8.8.8'; document.getElementById('modalInput_usb_ping_v6').value=''; onModalLiveValidate(i,'usb_ping_target');">1.1.1.1 &amp; 8.8.8.8</button>
              <button type="button" class="dns-preset-pill" onclick="const i=document.getElementById('modalInput_usb_ping_v4'); i.value='9.9.9.9 1.1.1.1'; document.getElementById('modalInput_usb_ping_v6').value=''; onModalLiveValidate(i,'usb_ping_target');">9.9.9.9 &amp; 1.1.1.1</button>
            </div>
          </div>
        `;
      } else if (key === 'usb_thresholds') {
        titleEl.textContent = 'Failover & Recovery Thresholds';
        descEl.textContent = 'Hysteresis, cooldown, and gradual restore timers prevent routing flaps on noisy cellular links.';
        const lb = (window._cachedUsbWanData && window._cachedUsbWanData.load_balancing) || {};
        bodyEl.innerHTML = `
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Fail Threshold (1-10)</label>
              <input type="number" id="modalInput_usb_fail_th" class="mh-input" value="${lb.fail_threshold || 2}" min="1" max="10" style="width:100%; padding:8px 10px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Recover Threshold (1-10)</label>
              <input type="number" id="modalInput_usb_rec_th" class="mh-input" value="${lb.recover_threshold || 2}" min="1" max="10" style="width:100%; padding:8px 10px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Cooldown (5-300s)</label>
              <input type="number" id="modalInput_usb_cooldown" class="mh-input" value="${lb.cooldown_sec || 45}" min="5" max="300" style="width:100%; padding:8px 10px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Restore Grace (0-300s)</label>
              <input type="number" id="modalInput_usb_grace" class="mh-input" value="${lb.grace_sec || 20}" min="0" max="300" style="width:100%; padding:8px 10px; font-size:13px; font-family:var(--font-mono);">
            </div>
          </div>
        `;
      } else if (key === 'usb_ping_interval') {
        titleEl.textContent = 'Watchdog Ping Interval';
        descEl.textContent = 'How often in seconds the gateway sends ICMP health check packets to the target.';
        const curInt = (window._cachedUsbWanData && window._cachedUsbWanData.load_balancing) ? window._cachedUsbWanData.load_balancing.ping_interval : 15;
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Interval (5 to 120 Seconds)</label>
            <input type="number" id="modalInput_usb_ping_interval" class="mh-input" value="${curInt}" min="5" max="120" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key === 'usb_dns_override') {
        titleEl.textContent = 'USB Tethering DNS & Leak Guard';
        descEl.textContent = 'Space-separated DNS nameservers pushed to USB Tethering interfaces with optional peer-DNS lock.';
        const lb = (window._cachedUsbWanData && window._cachedUsbWanData.load_balancing) || {};
        const curDns = lb.dns_override || '1.1.1.1 8.8.8.8';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Nameservers (e.g. 1.1.1.1 8.8.8.8)</label>
            <input type="text" id="modalInput_usb_dns" class="mh-input" value="${escapeHtml(curDns)}" placeholder="1.1.1.1 8.8.8.8" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <label style="display:flex; align-items:center; gap:8px; margin-top:12px; font-size:12px; cursor:pointer;">
            <input type="checkbox" id="modalCheck_usb_dns_strict" ${lb.dns_strict ? 'checked' : ''}>
            <span><strong>Strict DNS Leak Guard</strong> (Ignore upstream DHCP/peer DNS resolvers)</span>
          </label>
        `;
      } else if (key === 'usb_tether_proto') {
        titleEl.textContent = 'Tethering Protocol Driver';
        descEl.textContent = 'Choose automatic detection (with safe fallback) or pin RNDIS, CDC-NCM, or CDC-ECM.';
        const curP = (window._cachedUsbWanData && window._cachedUsbWanData.load_balancing) ? (window._cachedUsbWanData.load_balancing.tether_proto || 'auto') : 'auto';
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:rgba(16,185,129,0.06); border:1px solid rgba(16,185,129,0.3); border-radius:8px; cursor:pointer;">
              <input type="radio" name="modal_usb_proto" value="auto" ${curP === 'auto' ? 'checked' : ''}>
              <div>
                <strong style="color:#10b981; display:block; font-size:12.5px;">Auto (Recommended &mdash; Smart NCM / RNDIS)</strong>
                <span style="font-size:11px; color:var(--text-dim);">Automatically selects fastest Gigabit CDC-NCM on supported phones and safely falls back to RNDIS.</span>
              </div>
            </label>
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1); border-radius:8px; cursor:pointer;">
              <input type="radio" name="modal_usb_proto" value="ncm" ${curP === 'ncm' ? 'checked' : ''}>
              <div>
                <strong style="color:#10b981; display:block; font-size:12.5px;">CDC-NCM (Low-Latency Gigabit)</strong>
                <span style="font-size:11px; color:var(--text-dim);">Best upload speed, bidirectional throughput, and lowest ping on Pixel and supported Samsung phones.</span>
              </div>
            </label>
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1); border-radius:8px; cursor:pointer;">
              <input type="radio" name="modal_usb_proto" value="rndis" ${curP === 'rndis' ? 'checked' : ''}>
              <div>
                <strong style="color:#38bdf8; display:block; font-size:12.5px;">RNDIS (Universal Fallback)</strong>
                <span style="font-size:11px; color:var(--text-dim);">Compatible with all Android phones &amp; modems; fast download bursts with higher latency under load.</span>
              </div>
            </label>
            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.1); border-radius:8px; cursor:pointer;">
              <input type="radio" name="modal_usb_proto" value="ecm" ${curP === 'ecm' ? 'checked' : ''}>
              <div>
                <strong style="color:#a78bfa; display:block; font-size:12.5px;">CDC-ECM (USB Dongles / Ethernet)</strong>
                <span style="font-size:11px; color:var(--text-dim);">For USB Ethernet adapters and specialized embedded LTE/5G dongles.</span>
              </div>
            </label>
          </div>
        `;
      } else if (key === 'usb_device_edit') {
        const devId = window._editingUsbDevId;
        const devs = (S._cachedUsbWanData && S._cachedUsbWanData.devices) || [];
        const dev = devs.find(d => d.id === devId);
        const onlineCnt = devs.filter(x => x && x.present && x.status === 'connected').length;
        const effW = (onlineCnt === 1 && dev && dev.status === 'connected') ? 100 : (dev ? (dev.effective_weight || dev.weight || 50) : 50);
        const cfgW = dev ? (dev.weight || 50) : 50;
        const latVal = dev ? Number(dev.latency_ms || 0) : 0;
        const upSec = dev ? Number(dev.uptime_sec || 0) : 0;
        titleEl.textContent = dev ? `${dev.name} (${dev.interface})` : 'Edit USB Interface';
        descEl.textContent = 'Detailed link diagnostics and traffic weighting for this USB modem.';
        const diagBox = dev && dev.present ? `
          <div style="padding:10px 12px; border-radius:10px; background:var(--panel-inner, rgba(255,255,255,0.03)); border:1px solid var(--border-main, rgba(255,255,255,0.1)); font-size:11.5px; line-height:1.55; display:grid; grid-template-columns:1fr 1fr; gap:6px 12px;">
            <div><span style="color:var(--text-dim);">IPv4 / Gateway</span><br><strong style="font-family:var(--font-mono);">${escapeHtml(dev.ip || '--')} / ${escapeHtml(dev.gw || '--')}</strong></div>
            <div><span style="color:var(--text-dim);">DHCP &amp; Driver</span><br><strong style="font-family:var(--font-mono);">${escapeHtml(dev.dhcp_status || 'none')} &bull; ${escapeHtml(dev.protocol || '--')} (${escapeHtml(dev.driver || '--')})</strong></div>
            <div><span style="color:var(--text-dim);">USB Hardware</span><br><strong style="font-family:var(--font-mono);">${escapeHtml(dev.vid_pid || '--')} &bull; ${escapeHtml(dev.speed || '--')}</strong></div>
            <div><span style="color:var(--text-dim);">Health &amp; Loss</span><br><strong style="font-family:var(--font-mono);">${latVal > 0 ? latVal + 'ms \u00B1' + (dev.jitter_ms || 0) + 'ms' : '--'} &bull; ${dev.loss_pct || 0}% loss</strong></div>
            <div><span style="color:var(--text-dim);">IP Stack &amp; Uptime</span><br><strong style="font-family:var(--font-mono);">${dev.ipv4_up ? 'v4 OK' : 'v4 --'} / ${dev.ipv6_up ? 'v6 OK' : 'v6 --'} &bull; ${upSec > 0 ? fmtUptimeShort(upSec) : 'Active'}</strong></div>
            <div><span style="color:var(--text-dim);">Traffic Weight</span><br><strong style="font-family:var(--font-mono);">Eff ${effW}% (Cfg ${cfgW}%)</strong></div>
          </div>
        ` : '';
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            ${diagBox}
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Configured Weight (1% - 100%)${onlineCnt === 1 && dev && dev.status === 'connected' ? ' &bull; Effective now: 100%' : ''}</label>
              <input type="number" id="modalInput_usb_dev_weight" class="mh-input" value="${cfgW}" min="1" max="100" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <span style="font-size:10px; color:var(--text-dim); margin-top:3px; display:block;">Used for Weighted Round-Robin when 2 or more WAN links are active.</span>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Route Metric Priority</label>
              <input type="number" id="modalInput_usb_dev_metric" class="mh-input" value="${dev ? (dev.metric || 100) : 100}" min="1" max="999" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <span style="font-size:10px; color:var(--text-dim); margin-top:3px; display:block;">Lower metric numbers take routing priority (e.g. 100 before 110).</span>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Interface MTU</label>
              <input type="number" id="modalInput_usb_dev_mtu" class="mh-input" value="${dev ? (dev.mtu || 1400) : 1400}" min="576" max="1500" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <div id="modalInputValidationMsg" style="font-size:11px; font-family:var(--font-mono); min-height:18px; margin-top:4px;"></div>
            </div>
            ${dev && dev.present ? `<button type="button" class="mn-btn" style="align-self:flex-start;" data-usb-id="${escapeHtml(dev.id)}" onclick="closeSettingModal(); openUsbDeviceRecovery(this.dataset.usbId)">Troubleshooting &amp; Recovery (${escapeHtml(dev.interface)})</button>` : ''}
          </div>
        `;
      } else if (key === 'wifi24_ssid') {
        titleEl.textContent = '2.4 GHz Network Name (SSID)';
        descEl.textContent = 'Set wireless broadcast network name for the 2.4 GHz band.';
        const def2 = window._wifiDefaultSsid2g || 'MAXNET';
        const cur = (document.getElementById('wifi2gSsid')?.value || def2);
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">SSID Network Name</label>
            <input type="text" id="modalInput_wifi24_ssid" class="mh-input" value="${escapeHtml(cur)}" placeholder="${escapeHtml(def2)}" maxlength="32" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Quick Presets:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" data-ssid="${escapeHtml(def2)}" onclick="document.getElementById('modalInput_wifi24_ssid').value=this.dataset.ssid">${escapeHtml(def2)}</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wifi24_ssid').value='MAXNET'">MAXNET</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wifi24_ssid').value='MAXNET-2.4G'">MAXNET-2.4G</button>
            </div>
          </div>
        `;
      } else if (key === 'wifi24_enc') {
        titleEl.textContent = '2.4 GHz Security Mode';
        descEl.textContent = 'Select wireless authentication and encryption protocol for 2.4 GHz band.';
        const cur = (document.getElementById('wifi2gEnc')?.value || 'sae-mixed');
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Encryption Protocol</label>
            <select id="modalSelect_wifi24_enc" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="sae-mixed" ${cur === 'sae-mixed' ? 'selected' : ''}>WPA2/WPA3 Mixed (Recommended)</option>
              <option value="sae" ${cur === 'sae' ? 'selected' : ''}>WPA3-SAE Only (Modern Secure)</option>
              <option value="psk2" ${cur === 'psk2' ? 'selected' : ''}>WPA2-PSK (AES)</option>
              <option value="none" ${cur === 'none' ? 'selected' : ''}>Open (No Security)</option>
            </select>
          </div>
        `;
      } else if (key === 'wifi24_key') {
        titleEl.textContent = '2.4 GHz Wi-Fi Password';
        descEl.textContent = 'Pre-shared network security key (minimum 8 characters for WPA2/WPA3).';
        const cur = (document.getElementById('wifi2gKey')?.value || '');
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Pre-Shared Key (Password)</label>
            <div style="position:relative;">
              <input type="password" id="modalInput_wifi24_key" class="mh-input" value="${escapeHtml(cur)}" maxlength="64" placeholder="8-63 chars or 64 hex" style="width:100%; padding:9px 40px 9px 12px; font-size:13px; font-family:var(--font-mono);">
              <button type="button" onclick="const p=document.getElementById('modalInput_wifi24_key'); p.type=p.type==='password'?'text':'password';" style="position:absolute; right:8px; top:50%; transform:translateY(-50%); background:none; border:none; color:var(--text-dim); cursor:pointer; padding:4px;">
                <svg viewBox="0 0 24 24" style="width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>
        `;
      } else if (key === 'wifi24_channel') {
        titleEl.textContent = '2.4 GHz Operating Channel';
        descEl.textContent = 'Channels 1, 6 and 11 are non-overlapping and give the longest range.';
        const cur = (document.getElementById('wifi2gChannel')?.value || 'auto');
        const ch2List = [
          ['auto', 'Auto Select (Best Clean Channel)'],
          ['1', 'Channel 1 (2412 MHz) • Recommended / Best Range'],
          ['6', 'Channel 6 (2437 MHz) • Recommended / Best Range'],
          ['11', 'Channel 11 (2462 MHz) • Recommended / Best Range'],
          ['2', 'Channel 2 (2417 MHz)'],
          ['3', 'Channel 3 (2422 MHz)'],
          ['4', 'Channel 4 (2427 MHz)'],
          ['5', 'Channel 5 (2432 MHz)'],
          ['7', 'Channel 7 (2442 MHz)'],
          ['8', 'Channel 8 (2447 MHz)'],
          ['9', 'Channel 9 (2452 MHz)'],
          ['10', 'Channel 10 (2457 MHz)'],
          ['12', 'Channel 12 (2467 MHz)'],
          ['13', 'Channel 13 (2472 MHz)']
        ];
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Radio Channel</label>
            <select id="modalSelect_wifi24_channel" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${ch2List.map(([v, lbl]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${lbl}</option>`).join('')}
            </select>
          </div>
        `;
      } else if (key === 'wifi24_bandwidth') {
        titleEl.textContent = '2.4 GHz Channel Bandwidth';
        descEl.textContent = 'HE20 (20 MHz) is recommended for longest range and lowest interference.';
        const cur = (document.getElementById('wifi2gHtmode')?.value || 'HE20');
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Bandwidth (HT Mode)</label>
            <select id="modalSelect_wifi24_bandwidth" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="HE20" ${cur === 'HE20' ? 'selected' : ''}>HE20 (20 MHz • Recommended / Best Range)</option>
              <option value="HE40" ${cur === 'HE40' ? 'selected' : ''}>HE40 (40 MHz • High Throughput)</option>
              <option value="HT20" ${cur === 'HT20' ? 'selected' : ''}>HT20 (20 MHz • Legacy Wi-Fi 4)</option>
              <option value="HT40" ${cur === 'HT40' ? 'selected' : ''}>HT40 (40 MHz • Legacy Wi-Fi 4)</option>
            </select>
          </div>
        `;
      } else if (key === 'wifi5_ssid') {
        titleEl.textContent = '5 GHz Network Name (SSID)';
        descEl.textContent = 'Set high-speed wireless broadcast network name for the 5 GHz band.';
        const def5 = window._wifiDefaultSsid5g || 'MAXNET-5G';
        const cur = (document.getElementById('wifi5gSsid')?.value || def5);
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">SSID Network Name</label>
            <input type="text" id="modalInput_wifi5_ssid" class="mh-input" value="${escapeHtml(cur)}" placeholder="${escapeHtml(def5)}" maxlength="32" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div>
            <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim); margin-bottom:6px; display:block;">Quick Presets:</span>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <button type="button" class="dns-preset-pill" data-ssid="${escapeHtml(def5)}" onclick="document.getElementById('modalInput_wifi5_ssid').value=this.dataset.ssid">${escapeHtml(def5)}</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wifi5_ssid').value='MAXNET-5G'">MAXNET-5G</button>
              <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_wifi5_ssid').value='MAXNET-Gaming'">MAXNET-Gaming</button>
            </div>
          </div>
        `;
      } else if (key === 'wifi5_enc') {
        titleEl.textContent = '5 GHz Security Mode';
        descEl.textContent = 'Select wireless authentication and encryption protocol for 5 GHz ultra-speed band.';
        const cur = (document.getElementById('wifi5gEnc')?.value || 'sae-mixed');
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Encryption Protocol</label>
            <select id="modalSelect_wifi5_enc" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="sae-mixed" ${cur === 'sae-mixed' ? 'selected' : ''}>WPA2/WPA3 Mixed (Recommended)</option>
              <option value="sae" ${cur === 'sae' ? 'selected' : ''}>WPA3-SAE Only (Ultra Secure)</option>
              <option value="psk2" ${cur === 'psk2' ? 'selected' : ''}>WPA2-PSK (AES)</option>
              <option value="none" ${cur === 'none' ? 'selected' : ''}>Open (No Security)</option>
            </select>
          </div>
        `;
      } else if (key === 'wifi5_key') {
        titleEl.textContent = '5 GHz Wi-Fi Password';
        descEl.textContent = 'Pre-shared network security key (minimum 8 characters for WPA2/WPA3).';
        const cur = (document.getElementById('wifi5gKey')?.value || '');
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Pre-Shared Key (Password)</label>
            <div style="position:relative;">
              <input type="password" id="modalInput_wifi5_key" class="mh-input" value="${escapeHtml(cur)}" maxlength="64" placeholder="8-63 chars or 64 hex" style="width:100%; padding:9px 40px 9px 12px; font-size:13px; font-family:var(--font-mono);">
              <button type="button" onclick="const p=document.getElementById('modalInput_wifi5_key'); p.type=p.type==='password'?'text':'password';" style="position:absolute; right:8px; top:50%; transform:translateY(-50%); background:none; border:none; color:var(--text-dim); cursor:pointer; padding:4px;">
                <svg viewBox="0 0 24 24" style="width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:2;"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>
        `;
      } else if (key === 'wifi_country') {
        titleEl.textContent = 'Country / Regulatory Region';
        descEl.textContent = 'Select wireless regulatory country code. Controls legal 5 GHz channels, DFS rules, TX power, and 160 MHz support.';
        const cur = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
        const opts = buildCountrySelectOptions(cur);
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Regulatory Country Code</label>
            <select id="modalSelect_wifi_country" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${opts.map(([code, label]) => `<option value="${escapeHtml(code)}" ${cur === code ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}
            </select>
            <div id="wifiCountryPreviewHint" style="font-size:11px; color:var(--text-dim); margin-top:8px; line-height:1.45;">Checking installed regulatory database rules for ${escapeHtml(cur)}...</div>
          </div>
        `;
        const refreshCountryHint = async (targetCode) => {
          const hintEl = document.getElementById('wifiCountryPreviewHint');
          if (!hintEl) return;
          hintEl.textContent = `Checking regulatory rules for ${targetCode}...`;
          const curCh = document.getElementById('wifi5gChannel')?.value || 'auto';
          const pCaps = await preview5gCaps(targetCode, curCh);
          const curHint = document.getElementById('wifiCountryPreviewHint');
          if (!curHint || (document.getElementById('modalSelect_wifi_country')?.value || '').toUpperCase() !== targetCode) return;
          if (!pCaps) {
            curHint.textContent = `Region ${targetCode}: Regulatory check unavailable offline.`;
            return;
          }
          const blks = (pCaps.blocks_160 || []).filter(b => b.usable).map(b => b.id + (b.dfs_required ? ' (DFS)' : ' (No DFS)'));
          if (pCaps.supports_160) {
            curHint.textContent = `Region ${targetCode} (DFS: ${pCaps.dfs_region || 'UNSET'}): HE160 permitted on ${blks.join(', ') || 'supported 160 MHz channels'}.`;
          } else {
            curHint.textContent = `Region ${targetCode} (DFS: ${pCaps.dfs_region || 'UNSET'}): ${pCaps.reason_message || 'Max 80 MHz permitted.'}`;
          }
        };
        const selEl = document.getElementById('modalSelect_wifi_country');
        if (selEl) selEl.addEventListener('change', (e) => refreshCountryHint(String(e.target.value || 'IN').toUpperCase()));
        refreshCountryHint(cur);
      } else if (key === 'wifi5_channel') {
        titleEl.textContent = '5 GHz Operating Channel';
        descEl.textContent = `Select radio frequency channel for ${window._wifi5HardwareLabel || '5 GHz Wi-Fi 6 radio'}.`;
        const cur = (document.getElementById('wifi5gChannel')?.value || 'auto');
        const curCC = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
        const eff = getEffective5gCaps(curCC, window._wifi5Capabilities);
        const chanOpts = build5gChannelOptions(eff, cur);
        const regHint = eff.supports160
          ? `Region ${escapeHtml(curCC)}: 160 MHz supported on channels ${eff.channels160.join(', ') || '36-64, 100-128'}${eff.dfsChannels.length === 0 ? ' (No DFS wait)' : ''}.`
          : `Region ${escapeHtml(curCC)}: Regulatory rules permit up to ${eff.supports80 === false ? '40' : '80'} MHz.`;
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Radio Channel (${escapeHtml(curCC)})</label>
            <select id="modalSelect_wifi5_channel" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${chanOpts.map(([v, lbl]) => `<option value="${escapeHtml(v)}" ${cur === v ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}
            </select>
            <div style="font-size:11px; color:var(--text-dim); margin-top:8px; line-height:1.45;">${regHint}</div>
          </div>
        `;
      } else if (key === 'wifi5_bandwidth') {
        titleEl.textContent = '5 GHz Channel Bandwidth';
        const he160On = document.getElementById('wifi5gHe160Enabled')?.value === '1';
        const curBase = (document.getElementById('wifi5gBaseHtmode')?.value || 'HE80');
        const curCh = (document.getElementById('wifi5gChannel')?.value || 'auto');
        const curCC = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
        const eff = getEffective5gCaps(curCC, window._wifi5Capabilities);
        const can160Reg = !!(eff.hwSupports160 && eff.supports160);
        const can160Show = eff.hwSupports160 !== false;
        const bwOpts = build5gBandwidthOptions(eff, curCh, curCC, can160Show);
        const curHt = (document.getElementById('wifi5gHtmode')?.value || '');
        const curSel = (he160On && can160Show)
          ? ((curHt === 'VHT160' || curBase.startsWith('VHT')) ? 'VHT160' : 'HE160')
          : curBase;
        descEl.textContent = can160Reg
          ? `Select 5 GHz channel bandwidth for region ${curCC} (160 MHz supported).`
          : `Select 5 GHz channel bandwidth for region ${curCC} (160 MHz requires risk confirmation).`;
        const he160Note = (he160On && can160Show)
          ? `<div style="font-size:11px; color:var(--mn-info, #06b6d4); margin-top:8px; line-height:1.45;">160 MHz is enabled. Choose 80 / 40 / 20 MHz to switch back anytime.</div>`
          : '';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Channel Bandwidth (${escapeHtml(curCC)})</label>
            <select id="modalSelect_wifi5_bandwidth" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${bwOpts.map(o => `<option value="${escapeHtml(o.value)}" ${curSel === o.value ? 'selected' : ''} ${o.disabled ? 'disabled' : ''}>${escapeHtml(o.label)}</option>`).join('')}
            </select>
            ${he160Note}
          </div>
        `;
      } else if (key === 'wifi5_runtime_diag') {
        titleEl.textContent = '5 GHz Runtime & Regulatory Status';
        descEl.textContent = 'Live radio parameters, DFS radar state and regulatory capabilities reported by iw, hostapd and regulatory.db.';
        if (saveBtn) {
          saveBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><polyline points="21 3 21 8 16 8"/></svg><span>REFRESH</span>';
          saveBtn.setAttribute('aria-label', 'Refresh diagnostics');
          saveBtn.title = 'Refresh runtime diagnostics';
        }
        bodyEl.innerHTML = `<div id="wifi5DiagModalList" class="wifi5-diag-popup-list">${buildWifi5DiagRowsHtml(window._wifi5Diagnostics, window._wifi5Capabilities)}</div>`;
      } else if (key === 'notif_retention') {
        titleEl.textContent = 'Notification Storage & Retention';
        descEl.textContent = 'Set maximum alert count and auto-pruning duration to protect flash storage from filling.';
        const curMax = String(window._notifRetentionMax || 50);
        const curDays = String(window._notifRetentionDays || 30);
        const maxOpts = [
          ['25', '25 Alerts', '12 KB Flash'],
          ['50', '50 Alerts', 'Recommended · 24 KB'],
          ['100', '100 Alerts', 'Extended · 48 KB'],
          ['200', '200 Alerts', 'Deep Archive · 96 KB']
        ];
        const dayOpts = [
          ['7', '7 Days'],
          ['15', '15 Days'],
          ['30', '30 Days'],
          ['60', '60 Days']
        ];
        bodyEl.innerHTML = `
          <input type="hidden" id="modalSelect_notif_max" value="${curMax}">
          <input type="hidden" id="modalSelect_notif_days" value="${curDays}">
          <div style="display:flex; flex-direction:column; gap:14px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:8px; display:block; font-family:var(--font-mono); text-transform:uppercase;">Max Stored Alerts</label>
              <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:8px;" id="notifMaxPillGroup">
                ${maxOpts.map(([val, title, sub]) => `
                  <button type="button" class="opmode-radio-chip${curMax === val ? ' is-active' : ''}" data-val="${val}" onclick="document.getElementById('modalSelect_notif_max').value='${val}'; document.querySelectorAll('#notifMaxPillGroup button').forEach(b=>{const a=b.dataset.val==='${val}'; b.classList.toggle('is-active',a); b.style.borderColor=a?'var(--mn-accent, #10b981)':'var(--border-subtle, rgba(128,128,128,0.22))'; b.style.background=a?'rgba(16,185,129,0.12)':'var(--bg-pill, rgba(128,128,128,0.08))';});" style="text-align:left; padding:10px 12px; border-radius:10px; border:1px solid ${curMax === val ? 'var(--mn-accent, #10b981)' : 'var(--border-subtle, rgba(128,128,128,0.22))'}; background:${curMax === val ? 'rgba(16,185,129,0.12)' : 'var(--bg-pill, rgba(128,128,128,0.08))'}; color:var(--text-main); cursor:pointer;">
                    <div style="font-size:12.5px; font-weight:700;">${title}</div>
                    <div style="font-size:10.5px; color:var(--text-dim); margin-top:2px;">${sub}</div>
                  </button>
                `).join('')}
              </div>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:8px; display:block; font-family:var(--font-mono); text-transform:uppercase;">Auto-Prune Retention Days</label>
              <div style="display:flex; flex-wrap:wrap; gap:8px;" id="notifDaysPillGroup">
                ${dayOpts.map(([val, label]) => `
                  <button type="button" class="opmode-radio-chip${curDays === val ? ' is-active' : ''}" data-val="${val}" onclick="document.getElementById('modalSelect_notif_days').value='${val}'; document.querySelectorAll('#notifDaysPillGroup button').forEach(b=>{const a=b.dataset.val==='${val}'; b.classList.toggle('is-active',a); b.style.borderColor=a?'var(--mn-accent, #10b981)':'var(--border-subtle, rgba(128,128,128,0.22))'; b.style.background=a?'var(--mn-accent, #10b981)':'var(--bg-pill, rgba(128,128,128,0.08))'; b.style.color=a?'#fff':'var(--text-muted)';});" style="padding:7px 14px; font-size:12px; font-weight:700; border-radius:999px; border:1px solid ${curDays === val ? 'var(--mn-accent, #10b981)' : 'var(--border-subtle, rgba(128,128,128,0.22))'}; background:${curDays === val ? 'var(--mn-accent, #10b981)' : 'var(--bg-pill, rgba(128,128,128,0.08))'}; color:${curDays === val ? '#fff' : 'var(--text-muted)'}; cursor:pointer;">${label}</button>
                `).join('')}
              </div>
            </div>
          </div>
        `;
      } else if (key === 'led_profile') {
        const curProf = S._cachedHwGestures?.led_profile || 'auto';
        titleEl.textContent = 'RGB LED Theme & Profile';
        descEl.textContent = 'Choose a live RGB color theme or smart status policy for your router LEDs.';
        const ledOpts = [
          ['auto', 'Auto Gateway Intelligence', 'Red boot • blue blink wait • green online', 'linear-gradient(135deg,#ef4444,#38bdf8,#10b981)'],
          ['purple', 'Cyber Purple', 'Red + Blue mixed solid glow', '#c026d3'],
          ['cyan', 'Ocean Cyan', 'Green + Blue mixed solid glow', '#06b6d4'],
          ['amber', 'Warm Amber', 'Red + Green mixed solid glow', '#f59e0b'],
          ['white', 'Pure White', 'All RGB LEDs ON together', '#f8fafc'],
          ['blue_solid', 'Arctic Blue', 'Solid calm blue light', '#38bdf8'],
          ['green_solid', 'Emerald Calm', 'Solid soft green light', '#10b981'],
          ['red_solid', 'Crimson Alert', 'Solid deep red light', '#ef4444'],
          ['rainbow', 'RGB Spectrum Cycle', 'Cycles Red → Amber → Green → Cyan → Blue → Purple', 'conic-gradient(#ef4444,#f59e0b,#10b981,#06b6d4,#38bdf8,#c026d3,#ef4444)'],
          ['traffic', 'Live WAN Traffic Activity', 'Netdev RX/TX real-time blink pulse', '#10b981'],
          ['thermal', 'Thermal Monitor', 'Green normal • red warning above 75°C', 'linear-gradient(135deg,#10b981,#ef4444)'],
          ['heartbeat', 'System Heartbeat Pulse', 'Periodic green load heartbeat', '#22c55e'],
          ['stealth', 'Stealth Dark Mode', 'All hardware status LEDs turned off', '#334155']
        ];
        bodyEl.innerHTML = `
          <input type="hidden" id="modalSelect_led_profile" value="${escapeHtml(curProf)}">
          <div class="mn-radio-list" role="radiogroup" aria-label="RGB LED Theme" style="max-height:56vh; overflow-y:auto;">
            ${ledOpts.map(([val, lbl, sub, swatch]) => `
              <button type="button" class="opmode-radio-row ${curProf === val ? 'active' : ''}" role="radio" aria-checked="${curProf === val ? 'true' : 'false'}" onclick="document.getElementById('modalSelect_led_profile').value='${val}'; this.parentElement.querySelectorAll('.opmode-radio-row').forEach(r=>{r.classList.remove('active');r.setAttribute('aria-checked','false');}); this.classList.add('active'); this.setAttribute('aria-checked','true');">
                <span class="mn-led-swatch" style="background:${swatch}; box-shadow:${val === 'stealth' ? 'none' : '0 0 10px rgba(192,38,211,0.28)'};" aria-hidden="true"></span>
                <div class="opmode-radio-copy" style="flex:1; min-width:0;">
                  <span class="setting-label-bold">${escapeHtml(lbl)}</span>
                  <span class="setting-label-sub">${escapeHtml(sub)}</span>
                </div>
                <span class="opmode-radio-indicator" aria-hidden="true"><span class="opmode-radio-dot"></span></span>
              </button>
            `).join('')}
          </div>
        `;
      } else if (key === 'led_quiet_hours') {
        const q = S._cachedHwGestures?.led_quiet || { enabled: false, start: '23:00', end: '06:00' };
        titleEl.textContent = 'LED Quiet Hours (Night Off)';
        descEl.textContent = 'Automatically turn off router status LEDs during a persistent daily time window.';
        bodyEl.innerHTML = `
          <label style="display:flex; align-items:center; gap:8px; margin-bottom:12px; font-size:12.5px; color:var(--text-main); cursor:pointer;">
            <input type="checkbox" id="modalCheck_led_quiet_en" ${q.enabled ? 'checked' : ''}>
            <span><strong>Enable Persistent LED Quiet Hours</strong></span>
          </label>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Start Time (24h)</label>
              <input type="time" id="modalInput_led_quiet_start" class="mh-input" value="${escapeHtml(q.start || '23:00')}" style="width:100%; padding:8px 10px; font-size:13px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">End Time (24h)</label>
              <input type="time" id="modalInput_led_quiet_end" class="mh-input" value="${escapeHtml(q.end || '06:00')}" style="width:100%; padding:8px 10px; font-size:13px; font-family:var(--font-mono);">
            </div>
          </div>
        `;
      } else if (key === 'reset_press_10s') {
        const curAct = S._cachedHwGestures?.press_25s || S._cachedHwGestures?.press_10s || 'factory_reset';
        titleEl.textContent = '25s Long Press Reset Gesture';
        descEl.textContent = 'Safety action triggered when the physical reset button is held for 25 seconds or longer (cannot be disabled).';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Trigger Action</label>
            <select id="modalSelect_reset_press_10s" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="factory_reset" ${curAct !== 'reboot' ? 'selected' : ''}>Factory Reset (Default - Erase overlay & restore defaults)</option>
              <option value="reboot" ${curAct === 'reboot' ? 'selected' : ''}>Reboot Gateway (Soft Restart)</option>
            </select>
          </div>
        `;
      } else if (key === 'reset_single_click' || key === 'reset_double_click' || key === 'reset_triple_click') {
        const clickMeta = {
          reset_single_click: ['single_click', 'Single Click (< 2s) Gesture', 'Action triggered on quick physical reset button tap.', 'disabled'],
          reset_double_click: ['double_click', 'Double Click (2x Push) Gesture', 'Action triggered when physical reset button is pushed twice within 2 seconds.', 'toggle_ap_mode'],
          reset_triple_click: ['triple_click', 'Triple Click (3x Push) Gesture', 'Action triggered when physical reset button is pushed 3 times within 2 seconds.', 'disabled']
        }[key];
        const [field, t, d, defVal] = clickMeta;
        const curAct = S._cachedHwGestures?.[field] || defVal;
        titleEl.textContent = t;
        descEl.textContent = d;
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Trigger Action</label>
            <select id="modalSelect_${key}" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              ${buildResetGestureOptionsHtml(curAct)}
            </select>
          </div>
        `;
      } else if (key === 'auto_reboot_time') {
        titleEl.textContent = 'Scheduled Auto Reboot Time';
        descEl.textContent = 'Choose the daily local router time (24-hour clock) when automatic maintenance reboot runs.';
        const curRaw = /^([01]\d|2[0-3]):([0-5]\d)$/.test(S.systemSettingsState.auto_reboot_time || '')
          ? S.systemSettingsState.auto_reboot_time
          : (document.getElementById('autoRebootTime')?.value || '04:00');
        const [curH, curM] = (curRaw || '04:00').split(':');
        const presets = [
          ['00:00', '00:00 · Midnight'],
          ['02:00', '02:00 · 2:00 AM'],
          ['03:00', '03:00 · 3:00 AM'],
          ['04:00', '04:00 · 4:00 AM'],
          ['05:00', '05:00 · 5:00 AM'],
          ['06:00', '06:00 · 6:00 AM']
        ];
        const hoursOpts = Array.from({ length: 24 }, (_, h) => {
          const hs = String(h).padStart(2, '0');
          const h12 = h % 12 === 0 ? 12 : (h % 12);
          const ampm = h >= 12 ? 'PM' : 'AM';
          return `<option value="${hs}" ${curH === hs ? 'selected' : ''}>${hs} (${h12} ${ampm})</option>`;
        }).join('');
        const minsOpts = Array.from({ length: 60 }, (_, m) => {
          const ms = String(m).padStart(2, '0');
          return `<option value="${ms}" ${curM === ms ? 'selected' : ''}>:${ms}</option>`;
        }).join('');
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:14px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:8px; display:block; font-family:var(--font-mono); text-transform:uppercase;">Quick Maintenance Windows</label>
              <div style="display:flex; flex-wrap:wrap; gap:7px;" id="autoRebootPresetPills">
                ${presets.map(([val, lbl]) => {
                  const act = curRaw === val;
                  return `<button type="button" class="opmode-radio-chip${act ? ' is-active' : ''}" data-time="${val}" onclick="const [h,m]='${val}'.split(':'); document.getElementById('modalAutoRebootHour').value=h; document.getElementById('modalAutoRebootMin').value=m; document.querySelectorAll('#autoRebootPresetPills button').forEach(b=>{const a=b.dataset.time==='${val}'; b.classList.toggle('is-active',a); b.style.borderColor=a?'var(--mn-accent, #10b981)':'var(--border-subtle, rgba(128,128,128,0.22))'; b.style.background=a?'var(--mn-accent, #10b981)':'var(--bg-pill, rgba(128,128,128,0.1))'; b.style.color=a?'#fff':'var(--text-muted)';});" style="padding:6px 12px; font-size:11.5px; font-weight:700; border-radius:999px; border:1px solid ${act ? 'var(--mn-accent, #10b981)' : 'var(--border-subtle, rgba(128,128,128,0.22))'}; background:${act ? 'var(--mn-accent, #10b981)' : 'var(--bg-pill, rgba(128,128,128,0.1))'}; color:${act ? '#fff' : 'var(--text-muted)'}; cursor:pointer;">${lbl}</button>`;
                }).join('')}
              </div>
            </div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
              <div>
                <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Hour (24h)</label>
                <select id="modalAutoRebootHour" class="mh-input" onchange="document.querySelectorAll('#autoRebootPresetPills button').forEach(b=>b.classList.remove('is-active'))" style="width:100%; height:40px; font-size:13px; font-family:var(--font-mono);">${hoursOpts}</select>
              </div>
              <div>
                <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Minute</label>
                <select id="modalAutoRebootMin" class="mh-input" onchange="document.querySelectorAll('#autoRebootPresetPills button').forEach(b=>b.classList.remove('is-active'))" style="width:100%; height:40px; font-size:13px; font-family:var(--font-mono);">${minsOpts}</select>
              </div>
            </div>
          </div>
        `;
      } else if (key === 'dhcp_retention_days') {
        titleEl.textContent = 'DHCP Client History Retention';
        descEl.textContent = 'Configure how long historical offline DHCP clients and data usage consumption totals are retained.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Retention Duration</label>
            <select id="modalSelect_dhcp_retention_days" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="7">7 Days (Minimal Storage Footprint)</option>
              <option value="15">15 Days (Bi-weekly History)</option>
              <option value="30" selected>30 Days (1 Month - Recommended)</option>
              <option value="60">60 Days (Extended 2 Months)</option>
            </select>
          </div>
        `;
      } else if (key === 'cf_token') {
        titleEl.textContent = 'Cloudflare Tunnel Token';
        descEl.textContent = 'Paste your Zero Trust connector token or the full cloudflared install command.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Tunnel Token</label>
            <input type="password" id="modalInput_cf_token" class="mh-input" value="" placeholder="${S._cfState.has_token ? '•••••••• (Saved — paste new to replace)' : 'eyJhIjoi... or cloudflared service install ...'}" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:10px;">
            <a href="https://one.dash.cloudflare.com/" target="_blank" rel="noopener noreferrer" class="dns-preset-pill" style="text-decoration:none; color:var(--mn-accent); border-color:rgba(16,185,129,0.4);">Get Token (Zero Trust) ↗</a>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_cf_token').value=''; window._cfClearToken=true;">Clear Saved Token</button>
          </div>
        `;
        window._cfClearToken = false;
      } else if (key === 'cf_token_help') {
        titleEl.textContent = 'Get Cloudflare Tunnel Token';
        descEl.textContent = 'Log in to Cloudflare in your browser, paste your dashboard URL below, and jump straight to your token.';
        if (cancelBtn) cancelBtn.style.display = 'none';
        if (saveBtn) { saveBtn.textContent = 'Done'; saveBtn.setAttribute('aria-label', 'Done'); }
        const savedDash = (localStorage.getItem('maxnet_cf_dash_url') || '').trim();
        const fallbackDash = savedDash || ((S._cfState.account_id && S._cfState.tunnel_id) ? `https://dash.cloudflare.com/${S._cfState.account_id}/tunnels/${S._cfState.tunnel_id}/overview` : '');
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px; font-size:12px; line-height:1.45; color:var(--text-main);">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Paste Your Cloudflare Browser URL</label>
              <input type="text" id="cfDashUrlInput" class="mh-input" value="${escapeHtml(fallbackDash)}" oninput="onCfDashUrlInput(this.value)" placeholder="https://dash.cloudflare.com/<account>/tunnels/<id>/overview" style="width:100%; padding:8px 10px; font-size:12px; font-family:var(--font-mono);">
            </div>
            <div id="cfDashResolvedBox" style="padding:10px 12px; border-radius:12px; background:var(--card-inner); border:1px solid var(--border-main);"></div>
            <div style="padding:8px 10px; border-radius:10px; background:var(--card-inner); border:1px solid var(--border-main); font-size:11.5px; color:var(--text-muted);">
              <strong>Steps:</strong> Zero Trust → <strong>Networks → Connectors / Tunnels</strong> → Select or Create Tunnel → <strong>Configure / Overview</strong> → Copy token or <code>cloudflared service install ...</code> command.
            </div>
          </div>
        `;
        setTimeout(() => { if (typeof onCfDashUrlInput === 'function') onCfDashUrlInput(fallbackDash); }, 10);
      } else if (key === 'cf_protocol') {
        titleEl.textContent = 'Tunnel Transport Protocol';
        descEl.textContent = 'Choose QUIC for lower latency or HTTP/2 if UDP 7844 is blocked.';
        const p = S._cfState.protocol || 'auto';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Protocol</label>
            <select id="modalSelect_cf_protocol" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="auto" ${p === 'auto' ? 'selected' : ''}>Auto (Recommended)</option>
              <option value="quic" ${p === 'quic' ? 'selected' : ''}>QUIC (UDP 7844)</option>
              <option value="http2" ${p === 'http2' ? 'selected' : ''}>HTTP/2 (TCP 443)</option>
            </select>
          </div>
        `;
      } else if (key === 'cf_edge_ip') {
        titleEl.textContent = 'Cloudflare Edge IP';
        descEl.textContent = 'Select IP family used to connect to Cloudflare edge.';
        const ev = String(S._cfState.edge_ip_version || '');
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Edge IP Version</label>
            <select id="modalSelect_cf_edge_ip" class="mh-input" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
              <option value="" ${ev === '' ? 'selected' : ''}>Auto (IPv4 + IPv6)</option>
              <option value="4" ${ev === '4' ? 'selected' : ''}>IPv4 Only</option>
              <option value="6" ${ev === '6' ? 'selected' : ''}>IPv6 Only</option>
            </select>
          </div>
        `;
      } else if (key === 'cf_quick_target') {
        titleEl.textContent = 'Quick Tunnel Target';
        descEl.textContent = 'Local HTTP or HTTPS service exposed via trycloudflare.com.';
        const qt = S._cfState.quick_target || 'https://127.0.0.1:443';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Local Target URL</label>
            <input type="text" id="modalInput_cf_quick_target" class="mh-input" value="${escapeHtml(qt)}" placeholder="https://127.0.0.1:443" style="width:100%; padding:9px 12px; font-size:13px; font-family:var(--font-mono);">
          </div>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_cf_quick_target').value='https://127.0.0.1:443'">Router HTTPS (:443)</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_cf_quick_target').value='http://127.0.0.1:8080'">Router HTTP (:8080)</button>
          </div>
        `;
      } else if (key === 'cf_quick_qr') {
        const qUrl = S._cfState.quick_url || '';
        titleEl.textContent = 'Quick Tunnel QR';
        descEl.textContent = '';
        if (cancelBtn) cancelBtn.style.display = 'none';
        if (saveBtn) { saveBtn.textContent = 'Done'; saveBtn.setAttribute('aria-label', 'Done'); }
        bodyEl.innerHTML = qUrl ? `
          <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:8px 0;">
            <div class="vpn-qr-svg-frame">${generateQrSvg(qUrl, 230)}</div>
          </div>
        ` : `<div style="font-size:12.5px; color:var(--text-dim); text-align:center; padding:12px 0;">Enable Quick Tunnel to generate a trycloudflare.com URL.</div>`;
      } else if (key === 'v2ray_sub_add') {
        const savedSub = (S._v2rayState.client && S._v2rayState.client.sub_url) || '';
        titleEl.textContent = 'Add Subscription URL';
        descEl.textContent = 'Import VLESS, VMess, Trojan or Shadowsocks server lists.';
        if (cancelBtn) cancelBtn.style.display = 'none';
        if (saveBtn) { saveBtn.textContent = 'Done'; saveBtn.setAttribute('aria-label', 'Done'); }
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            <input type="text" id="modalInput_v2ray_sub_url" class="mh-input" value="${escapeHtml(savedSub)}" placeholder="https://raw.githubusercontent.com/.../servers.txt" style="width:100%; padding:9px 11px; font-size:12px; font-family:var(--font-mono);">
            <button type="button" id="v2rayFetchSubBtn" class="mn-btn mn-btn-primary" style="height:36px; border-radius:10px; font-size:12.5px; font-weight:700;" onclick="fetchV2raySubscription(document.getElementById('modalInput_v2ray_sub_url')?.value, true)">Fetch &amp; Open Server List</button>
          </div>
        `;
      } else if (key === 'v2ray_ping_url') {
        const curPing = (S._v2rayState.client && S._v2rayState.client.ping_test_url) || 'http://www.gstatic.com/generate_204';
        titleEl.textContent = 'Ping Test URL';
        descEl.textContent = 'URL probed through each proxy before switching.';
        bodyEl.innerHTML = `
          <input type="text" id="modalInput_v2ray_ping_url" class="mh-input" value="${escapeHtml(curPing)}" placeholder="http://www.gstatic.com/generate_204" style="width:100%; padding:9px 11px; font-size:12px; font-family:var(--font-mono);">
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_v2ray_ping_url').value='http://www.gstatic.com/generate_204'">Google 204</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_v2ray_ping_url').value='http://cp.cloudflare.com/generate_204'">Cloudflare 204</button>
            <button type="button" class="dns-preset-pill" onclick="document.getElementById('modalInput_v2ray_ping_url').value='https://1.1.1.1'">1.1.1.1</button>
          </div>
        `;
      } else if (key === 'v2ray_node_export') {
        const node = (extra && extra.node) || {};
        const uri = buildNodeExportUri(node);
        const jsonTxt = JSON.stringify(node, null, 2);
        titleEl.textContent = (node.remarks || node.address || 'Node Config').slice(0, 32);
        descEl.textContent = 'View config JSON or copy/export share link.';
        if (cancelBtn) cancelBtn.style.display = 'none';
        if (saveBtn) { saveBtn.textContent = 'Done'; saveBtn.setAttribute('aria-label', 'Done'); }
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${uri ? `<button type="button" class="mn-btn mn-btn-primary" style="height:34px; border-radius:10px; font-size:12px;" onclick="copyTextToClipboard(window._v2rayExportUriCache || '', 'Share URI copied')">Copy Share URI</button>` : ''}
            <button type="button" class="mn-btn mn-btn-secondary" style="height:34px; border-radius:10px; font-size:12px;" onclick="copyTextToClipboard(window._v2rayExportJsonCache || '', 'Node JSON copied')">Copy JSON Config</button>
            <pre style="max-height:220px; overflow:auto; padding:10px; border-radius:10px; background:var(--card-inner); border:1px solid var(--border-main); font-size:10.5px; font-family:var(--font-mono); margin:0; white-space:pre-wrap; word-break:break-all;">${escapeHtml(jsonTxt)}</pre>
          </div>
        `;
        window._v2rayExportUriCache = uri;
        window._v2rayExportJsonCache = jsonTxt;
      } else if (key === 'v2ray_sub_url') {
        const savedSub = (S._v2rayState.client && S._v2rayState.client.sub_url) || '';
        titleEl.textContent = 'Subscription & Servers';
        descEl.textContent = 'Fetch, test latency, and switch to verified working V2Ray servers.';
        if (cancelBtn) cancelBtn.style.display = 'none';
        if (saveBtn) { saveBtn.textContent = 'Done'; saveBtn.setAttribute('aria-label', 'Done'); }
        bodyEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Subscription URL</label>
              <input type="text" id="modalInput_v2ray_sub_url" class="mh-input" value="${escapeHtml(savedSub)}" placeholder="https://raw.githubusercontent.com/.../@TFMTProto" style="width:100%; padding:8px 10px; font-size:12px; font-family:var(--font-mono);">
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" id="v2rayFetchSubModalBtn" class="mn-btn mn-btn-primary" style="flex:1; height:35px; border-radius:10px; font-size:12px; font-weight:700;" onclick="fetchV2raySubscription(document.getElementById('modalInput_v2ray_sub_url')?.value)">Fetch Servers</button>
              <button type="button" id="v2rayTestSubBtn" class="mn-btn mn-btn-secondary" style="height:35px; padding:0 12px; border-radius:10px; font-size:12px; font-weight:700;" onclick="testV2raySubNodesBatch(8)">Test Top 8</button>
            </div>
            <div id="v2raySubMetaBar" style="font-size:11px; color:var(--text-dim); display:flex; align-items:center; justify-content:space-between; gap:6px;">
              <span>${S._v2raySubNodes.length ? `${S._v2raySubNodes.length} saved servers` : 'No servers loaded yet'}</span>
            </div>
            <input type="text" id="v2raySubSearchInput" class="mh-input" placeholder="Filter servers by name, host or protocol..." oninput="renderV2raySubNodesList(this.value)" style="width:100%; padding:7px 10px; font-size:11.5px; display:${S._v2raySubNodes.length > 5 ? 'block' : 'none'};">
            <div id="v2raySubNodesList" style="max-height:260px; overflow-y:auto; display:flex; flex-direction:column; gap:6px;"></div>
          </div>
        `;
        if (S._v2raySubNodes.length > 0) setTimeout(() => renderV2raySubNodesList(''), 10);
      } else if (key === 'v2ray_import_uri') {
        titleEl.textContent = 'Import V2Ray Link';
        descEl.textContent = 'Paste a vless://, vmess://, trojan:// or ss:// share URI.';
        bodyEl.innerHTML = `
          <div>
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:5px; display:block; font-family:var(--font-mono);">Share Link / URI</label>
            <textarea id="modalInput_v2ray_uri" class="mh-input" rows="4" placeholder="vless://uuid@server:443?type=ws&security=tls#Name" style="width:100%; padding:9px 12px; font-size:12px; font-family:var(--font-mono);"></textarea>
          </div>
        `;
      } else if (key === 'v2ray_client_manual') {
        titleEl.textContent = 'V2Ray Client Server';
        descEl.textContent = 'Configure upstream V2Ray server parameters.';
        const c = S._v2rayState.client || {};
        const proto = c.protocol || 'vless';
        const net = c.network || 'tcp';
        const sec = c.security || 'none';
        bodyEl.innerHTML = `
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Protocol</label>
              <select id="modalSelect_v2c_proto" class="mh-input" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
                <option value="vless" ${proto==='vless'?'selected':''}>VLESS</option>
                <option value="vmess" ${proto==='vmess'?'selected':''}>VMess</option>
                <option value="trojan" ${proto==='trojan'?'selected':''}>Trojan</option>
                <option value="shadowsocks" ${proto==='shadowsocks'?'selected':''}>Shadowsocks</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Port</label>
              <input type="number" id="modalInput_v2c_port" class="mh-input" value="${Number(c.port || 443)}" min="1" max="65535" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
            </div>
          </div>
          <div style="margin-top:8px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Server Host / IP</label>
            <input type="text" id="modalInput_v2c_host" class="mh-input" value="${escapeHtml(c.address || '')}" placeholder="vpn.example.com" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
          </div>
          <div style="margin-top:8px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">UUID / Password</label>
            <input type="text" id="modalInput_v2c_id" class="mh-input" value="${escapeHtml(c.id || c.password || '')}" placeholder="UUID or password" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Transport</label>
              <select id="modalSelect_v2c_net" class="mh-input" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
                <option value="tcp" ${net==='tcp'?'selected':''}>TCP</option>
                <option value="ws" ${net==='ws'?'selected':''}>WebSocket</option>
                <option value="grpc" ${net==='grpc'?'selected':''}>gRPC</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">TLS</label>
              <select id="modalSelect_v2c_sec" class="mh-input" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
                <option value="none" ${sec==='none'?'selected':''}>None</option>
                <option value="tls" ${sec==='tls'?'selected':''}>TLS</option>
              </select>
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">WS Path / Service</label>
              <input type="text" id="modalInput_v2c_path" class="mh-input" value="${escapeHtml(c.path || '/')}" placeholder="/ws" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">SNI / Host</label>
              <input type="text" id="modalInput_v2c_sni" class="mh-input" value="${escapeHtml(c.sni || '')}" placeholder="Optional" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
            </div>
          </div>
        `;
      } else if (key === 'v2ray_server_cfg') {
        titleEl.textContent = 'V2Ray Server Settings';
        descEl.textContent = 'Expose router VLESS/VMess server and generate client QR.';
        const s = S._v2rayState.server || {};
        const proto = s.protocol || 'vless';
        const net = s.network || 'ws';
        const fallbackHost = s.host || S._v2rayState.detected_host || window.location.hostname || '';
        bodyEl.innerHTML = `
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Protocol</label>
              <select id="modalSelect_v2s_proto" class="mh-input" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
                <option value="vless" ${proto==='vless'?'selected':''}>VLESS (Recommended)</option>
                <option value="vmess" ${proto==='vmess'?'selected':''}>VMess</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Listen Port</label>
              <input type="number" id="modalInput_v2s_port" class="mh-input" value="${Number(s.port || 8443)}" min="1" max="65535" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:8px;">
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Transport</label>
              <select id="modalSelect_v2s_net" class="mh-input" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
                <option value="ws" ${net==='ws'?'selected':''}>WebSocket</option>
                <option value="tcp" ${net==='tcp'?'selected':''}>TCP</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">WS Path</label>
              <input type="text" id="modalInput_v2s_path" class="mh-input" value="${escapeHtml(s.path || '/maxnet-ws')}" placeholder="/maxnet-ws" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
            </div>
          </div>
          <div style="margin-top:8px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Public Host / Domain / IP (Shown in QR)</label>
            <input type="text" id="modalInput_v2s_host" class="mh-input" value="${escapeHtml(fallbackHost)}" placeholder="your.domain.com or Public IP" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
          </div>
          <div style="margin-top:8px;">
            <label style="font-size:11px; font-weight:700; color:var(--text-dim); margin-bottom:4px; display:block; font-family:var(--font-mono);">Share Name</label>
            <input type="text" id="modalInput_v2s_remark" class="mh-input" value="${escapeHtml(s.remarks || 'MAXNET-Router')}" placeholder="MAXNET-Router" style="width:100%; padding:8px 10px; font-size:12.5px; font-family:var(--font-mono);">
          </div>
        `;
      } else if (key.startsWith('rem_node_')) {
        openRemNodeFieldModal(key, titleEl, descEl, bodyEl);
      }

      openModalOverlay(overlay);
      window._isSettingModalOpen = true;
      triggerModalInitialValidation(key);

      try {
        history.pushState({ modalOpen: true, modalKey: key }, '', window.location.hash);
        S._settingModalPushed = true;
      } catch (e) {}

      if (key === 'system_timezone') renderSystemTimezoneOptions('');
      const firstInp = bodyEl.querySelector('input, select, textarea');
      if (firstInp) {
        setTimeout(() => {
          firstInp.focus();
          if (firstInp.select) firstInp.select();
          try {
            firstInp.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          } catch (e) {}
        }, 100);
      }
    }

export function onModalMaskInput(mask) {
      const sel = document.getElementById('modalSelect_cidr');
      if (!sel) return;
      if (mask === '255.255.255.0') sel.value = '24';
      else if (mask === '255.255.252.0') sel.value = '22';
      else if (mask === '255.255.248.0') sel.value = '21';
      else if (mask === '255.255.0.0') sel.value = '16';
      else if (mask === '255.0.0.0') sel.value = '8';
      else sel.value = 'custom';
    }

export function onModalCidrChange(cidr) {
      const inp = document.getElementById('modalInput_net_mask');
      if (!inp) return;
      if (cidr === '24') inp.value = '255.255.255.0';
      else if (cidr === '22') inp.value = '255.255.252.0';
      else if (cidr === '21') inp.value = '255.255.248.0';
      else if (cidr === '16') inp.value = '255.255.0.0';
      else if (cidr === '8') inp.value = '255.0.0.0';
      onModalLiveValidate(inp, 'net_mask');
    }

export function closeSettingModal(triggerHistoryBack = true) {
      const card = document.getElementById('settingEditModalCard');
      if (card) card.classList.remove('is-custom-body-modal');
      const saveBtn = document.getElementById('btnModalSave');
      if (saveBtn) saveBtn.style.removeProperty('display');
      const overlay = document.getElementById('settingEditModalOverlay');
      window._isSettingModalOpen = false;
      S.currentModalKey = null;
      if (overlay) {
        overlay.querySelectorAll('video, audio').forEach(el => {
          try {
            el.pause();
            el.removeAttribute('src');
            el.load();
          } catch (e) {}
        });
        closeModalOverlay(overlay, () => {
          const bodyEl = document.getElementById('settingModalBody');
          if (bodyEl && !window._isSettingModalOpen) bodyEl.innerHTML = '';
        });
      }

      if (triggerHistoryBack && S._settingModalPushed) {
        S._settingModalPushed = false;
        try {
          history.back();
        } catch (e) {}
      } else {
        S._settingModalPushed = false;
      }
    }

export function onModalOverlayClick(e) {
      if (e.target && e.target.id === 'settingEditModalOverlay') {
        closeSettingModal();
      }
    }

export function updateRebootTopbarBadge() {
      const isPending = !!(window._rebootPending || (localStorage.getItem('maxnet_reboot_pending') === '1'));
      const modalOpen = document.body.classList.contains('reboot-modal-open');
      const showBanner = isPending && !modalOpen;
      const reason = localStorage.getItem('maxnet_reboot_reason') || 'Some configuration changes require a gateway restart.';

      // Settings Home banner
      const banner = document.getElementById('settingsRebootBanner');
      const reasonEl = document.getElementById('settingsRebootReason');
      if (banner) {
        banner.style.display = showBanner ? 'flex' : 'none';
        if (reasonEl && reason) reasonEl.textContent = reason;
      }

      // Settings Detail banner
      const detailBanner = document.getElementById('settingsDetailRebootBanner');
      const detailReasonEl = document.getElementById('settingsDetailRebootReason');
      if (detailBanner) {
        detailBanner.style.display = showBanner ? 'flex' : 'none';
        if (detailReasonEl && reason) detailReasonEl.textContent = reason;
      }

      // Settings Maintenance card badge
      const maintBadge = document.getElementById('maintenanceRebootBadge');
      if (maintBadge) {
        maintBadge.style.display = isPending ? 'inline-block' : 'none';
      }
    }

export function stageSettingChange(section) {
      if (!section) return;
      window._stagedChanges.add(section);
      updateStagedChangesTopbar();
    }

export function updateStagedChangesTopbar() {
      const count = (window._stagedChanges && window._stagedChanges.size) || 0;
      const stagedList = Array.from(window._stagedChanges || []);
      const summaryText = count > 0 
        ? `${count} setting${count > 1 ? 's' : ''} modified (${stagedList.map(s => s.toUpperCase()).join(', ')})`
        : 'Modified settings ready to apply';

      // Settings Home Staged Bar
      const homeBar = document.getElementById('settingsStagedBar');
      const homeCount = document.getElementById('settingsStagedCount');
      const homeSummary = document.getElementById('settingsStagedSummary');
      if (homeBar) {
        homeBar.style.display = count > 0 ? 'flex' : 'none';
        if (homeCount) homeCount.textContent = count;
        if (homeSummary) homeSummary.textContent = summaryText;
      }

      // Settings Detail Staged Bar
      const detailBar = document.getElementById('settingsDetailStagedBar');
      const detailCount = document.getElementById('settingsDetailStagedCount');
      const detailSummary = document.getElementById('settingsDetailStagedSummary');
      if (detailBar) {
        detailBar.style.display = count > 0 ? 'flex' : 'none';
        if (detailCount) detailCount.textContent = count;
        if (detailSummary) detailSummary.textContent = summaryText;
      }
      const tabSettingsEl = document.getElementById('tabSettings');
      if (tabSettingsEl) tabSettingsEl.classList.toggle('has-staged-changes', count > 0);
    }

export async function applyStagedChanges() {
      if (!window._stagedChanges || window._stagedChanges.size === 0) return;
      const stagedList = Array.from(window._stagedChanges);
      showToast(`Applying pending changes (${stagedList.join(', ')})...`, 'info', 4000);
      let hasError = false;

      if (window._stagedChanges.has('wifi')) {
        try {
          await saveWifiSettings();
        } catch (e) {
          hasError = true;
          showToast('Failed to apply Wi-Fi settings: ' + (e.message || e), 'error');
        }
      }

      if (window._stagedChanges.has('network')) {
        try {
          await saveNetworkSettingsAuto();
        } catch (e) {
          hasError = true;
          showToast('Failed to apply Network settings: ' + (e.message || e), 'error');
        }
      }

      if (!hasError) {
        window._stagedChanges.clear();
        updateStagedChangesTopbar();
        showToast('All staged settings applied successfully!', 'success');
      }
    }

export async function discardStagedChanges() {
      if (!window._stagedChanges || window._stagedChanges.size === 0) return;
      showToast('Reverting staged changes...', 'info');

      if (window._stagedChanges.has('wifi')) {
        if (typeof fetchWifiConfig === 'function') await fetchWifiConfig();
      }
      if (window._stagedChanges.has('network')) {
        if (typeof loadNetworkSettings === 'function') await loadNetworkSettings();
      }

      window._stagedChanges.clear();
      updateStagedChangesTopbar();
      showToast('Staged changes discarded. Restored saved configuration.', 'info');
    }

export function markRebootRequired(reason) {
      window._rebootPending = true;
      try {
        localStorage.setItem('maxnet_reboot_pending', '1');
        if (reason) localStorage.setItem('maxnet_reboot_reason', reason);
        const rtr = window._lastDataCache && window._lastDataCache.router;
        if (rtr) {
          if (rtr.boot_id) localStorage.setItem('maxnet_reboot_boot_id', String(rtr.boot_id).trim());
          if (rtr.uptime_seconds) localStorage.setItem('maxnet_reboot_pending_uptime', String(rtr.uptime_seconds));
        }
      } catch (e) {}
      updateRebootTopbarBadge();
      promptPendingRebootModal(reason);
    }

export function promptPendingRebootModal(customReason) {
      const overlay = document.getElementById('rebootRequiredModalOverlay');
      if (!overlay) return;
      document.body.classList.add('reboot-modal-open');
      if (typeof updateRebootTopbarBadge === 'function') updateRebootTopbarBadge();
      const reasonEl = document.getElementById('rebootModalReason');
      const reason = customReason || localStorage.getItem('maxnet_reboot_reason') || 'Some network and system settings have been modified that require a gateway reboot to take effect.';
      if (reasonEl) reasonEl.textContent = reason;
      openModalOverlay(overlay);
    }

export function clearLocalRebootPendingState() {
      window._rebootPending = false;
      try {
        localStorage.removeItem('maxnet_reboot_pending');
        localStorage.removeItem('maxnet_reboot_reason');
        localStorage.removeItem('maxnet_reboot_boot_id');
        localStorage.removeItem('maxnet_reboot_pending_uptime');
      } catch (e) {}
      if (typeof updateRebootTopbarBadge === 'function') updateRebootTopbarBadge();
    }

export async function waitForRouterReachableAndRedirect(targetIp, hashPath = '') {
      const cleanIp = String(targetIp || '').trim();
      return waitForRouterAndRedirect({
        candidates: cleanIp ? [cleanIp] : [],
        hashPath: hashPath || '',
        minWaitMs: 2500,
        timeoutMs: 60000,
        pollIntervalMs: 2000
      });
    }

export function closeRebootRequiredModal(dismissPending = false) {
      document.body.classList.remove('reboot-modal-open');
      closeModalOverlay(document.getElementById('rebootRequiredModalOverlay'));
      if (dismissPending) {
        clearLocalRebootPendingState();
      } else if (typeof updateRebootTopbarBadge === 'function') {
        updateRebootTopbarBadge();
      }
    }

export async function confirmRebootNow() {
      const prevBootId = window._lastDataCache?.router?.boot_id ? String(window._lastDataCache.router.boot_id).trim() : '';
      closeRebootRequiredModal(true);
      showRouterTransitionModal({
        mode: 'reboot',
        title: 'Rebooting Router…',
        desc: 'Applying changes and restarting MAXNET Gateway. Your browser will reconnect automatically.',
        initialStage: 'Sending reboot command…',
        pct: 10,
        estimatedSeconds: 35,
        dismissible: false
      });
      try {
        const res = await apiFetch('/cgi-bin/restore?action=reboot', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.status === 'error') {
          closeRouterTransitionModal();
          if (typeof showToast === 'function') showToast(data.message || 'Reboot failed (please log in again)', 'error');
          return;
        }
      } catch (_e) {
        // Router may drop the connection immediately while starting reboot — proceed to polling
      }
      updateRouterTransitionModal({
        stage: 'Router is restarting…',
        pct: 18
      });
      waitForRouterAndRedirect({
        candidates: [window.location.hostname, 'maxnet.local', '10.0.0.1', '10.0.0.254'],
        hashPath: window.location.hash || '',
        minWaitMs: 12000,
        timeoutMs: 120000,
        pollIntervalMs: 2500,
        expectedBootId: prevBootId
      });
    }

export function isValidIpv4(ip) {
      if (typeof ip !== 'string') return false;
      const parts = ip.trim().split('.');
      if (parts.length !== 4) return false;
      return parts.every(p => {
        if (!/^\d+$/.test(p)) return false;
        const n = parseInt(p, 10);
        return n >= 0 && n <= 255 && (p === '0' || !p.startsWith('0'));
      });
    }

export function ipv4ToInt(ip) {
      const p = String(ip).trim().split('.').map(n => parseInt(n, 10));
      return (((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0);
    }

export function isValidUsableIpv4(ip) {
      if (!isValidIpv4(ip)) return false;
      const octs = ip.trim().split('.').map(n => parseInt(n, 10));
      if (octs[0] === 0 || octs[0] === 127 || octs[0] >= 224) return false;
      if (octs[0] === 169 && octs[1] === 254) return false;
      return true;
    }

export function isValidSubnetMask(mask) {
      if (!isValidIpv4(mask)) return false;
      const m = ipv4ToInt(mask);
      if (m === 0) return true;
      const inv = (~m) >>> 0;
      return (inv & (inv + 1)) === 0;
    }

export function isValidHostNetmask(mask) {
      if (!isValidSubnetMask(mask)) return false;
      const m = ipv4ToInt(mask);
      return m >= 0xff000000 && m <= 0xfffffffc;
    }

export function isValidNetmask(mask) {
      return isValidHostNetmask(mask);
    }

export function isValidIpv6(ip) {
      if (typeof ip !== 'string') return false;
      const s = ip.trim().toLowerCase();
      if (!s || s === '::' || s === '::1' || s.length > 45) return false;
      if (/[^0-9a-f:]/.test(s) || s.includes(':::')) return false;
      const dbl = s.split('::');
      if (dbl.length > 2) return false;
      if ((s.startsWith(':') && !s.startsWith('::')) || (s.endsWith(':') && !s.endsWith('::'))) return false;
      const groups = s.split(':');
      if (dbl.length === 1 && groups.length !== 8) return false;
      if (dbl.length === 2 && groups.length > 8) return false;
      let nonEmpty = 0;
      for (const g of groups) {
        if (g === '') continue;
        if (!/^[0-9a-f]{1,4}$/.test(g)) return false;
        nonEmpty++;
      }
      return nonEmpty > 0;
    }

export function parseAndValidateDnsList(raw, { required = false, allowIpv6 = true } = {}) {
      const cleaned = String(raw || '').replace(/,/g, ' ').trim();
      if (!cleaned) {
        return required
          ? { valid: false, normalized: '', servers: [], error: 'Enter at least one DNS server IP' }
          : { valid: true, normalized: '', servers: [], error: '' };
      }
      const tokens = cleaned.split(/\s+/).filter(Boolean);
      if (tokens.length > 4) {
        return { valid: false, normalized: '', servers: [], error: 'Maximum 4 DNS servers supported' };
      }
      const dedup = [];
      for (const tok of tokens) {
        const isV4 = isValidUsableIpv4(tok);
        const isV6 = allowIpv6 && isValidIpv6(tok);
        if (!isV4 && !isV6) {
          return {
            valid: false,
            normalized: '',
            servers: [],
            error: `Invalid DNS server IP: ${tok}`
          };
        }
        const norm = isV6 ? tok.toLowerCase() : tok;
        if (!dedup.includes(norm)) dedup.push(norm);
      }
      return { valid: true, normalized: dedup.join(' '), servers: dedup, error: '' };
    }

export function validateIPv4NetworkRelation(ip, mask, gw = '') {
      if (!isValidUsableIpv4(ip)) {
        return 'Enter a valid unicast IPv4 host address';
      }
      const effMask = (mask || '255.255.255.0').trim();
      if (!isValidHostNetmask(effMask)) {
        return 'Enter a valid contiguous subnet mask (e.g. 255.255.255.0)';
      }
      const ipInt = ipv4ToInt(ip);
      const maskInt = ipv4ToInt(effMask);
      const netInt = (ipInt & maskInt) >>> 0;
      const bcastInt = (netInt | ((~maskInt) >>> 0)) >>> 0;
      if (ipInt === netInt || ipInt === bcastInt) {
        return 'IP address cannot be the subnet network or broadcast address';
      }
      const gwTrim = (gw || '').trim();
      if (gwTrim) {
        if (!isValidUsableIpv4(gwTrim)) {
          return 'Enter a valid unicast Gateway IPv4 address';
        }
        const gwInt = ipv4ToInt(gwTrim);
        if (gwInt === ipInt) {
          return 'Gateway IP cannot be the same as the device IP';
        }
        if (gwInt === netInt || gwInt === bcastInt) {
          return 'Gateway IP cannot be the subnet network or broadcast address';
        }
        if (((gwInt & maskInt) >>> 0) !== netInt) {
          return 'Gateway IP must lie inside the same subnet';
        }
      }
      return '';
    }

export function isValidMac(mac) {
      return /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/.test((mac || '').trim());
    }

export function generateRandomMacInModal() {
      const hex = '0123456789abcdef';
      const secondNibbles = ['2', '6', 'a', 'e'];
      let mac = hex[Math.floor(Math.random() * 16)] + secondNibbles[Math.floor(Math.random() * 4)];
      for (let i = 1; i < 6; i++) {
        mac += ':' + hex[Math.floor(Math.random() * 16)] + hex[Math.floor(Math.random() * 16)];
      }
      const inp = document.getElementById('modalInput_custom_mac');
      if (inp) inp.value = mac;
    }

export async function saveSettingModal() {
      if (!S.currentModalKey) { closeSettingModal(); return; }
      if (S.currentModalKey === 'dufs_url') {
        const svg = document.querySelector('#dufsModalQrBox svg');
        if (svg) {
          const svgStr = new XMLSerializer().serializeToString(svg);
          const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
          const objUrl = URL.createObjectURL(svgBlob);
          const img = new Image();
          img.onload = () => {
            try {
              const size = 560;
              const pad = 40;
              const canvas = document.createElement('canvas');
              canvas.width = size;
              canvas.height = size;
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, size, size);
              ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
              canvas.toBlob((pngBlob) => {
                URL.revokeObjectURL(objUrl);
                const dlUrl = URL.createObjectURL(pngBlob || svgBlob);
                const a = document.createElement('a');
                a.href = dlUrl;
                a.download = pngBlob ? 'maxnet-personal-cloud-qr.png' : 'maxnet-personal-cloud-qr.svg';
                document.body.appendChild(a);
                a.click();
                setTimeout(() => { a.remove(); URL.revokeObjectURL(dlUrl); }, 250);
              }, 'image/png');
            } catch {
              URL.revokeObjectURL(objUrl);
            }
          };
          img.onerror = () => {
            URL.revokeObjectURL(objUrl);
            const a = document.createElement('a');
            a.href = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
            a.download = 'maxnet-personal-cloud-qr.svg';
            document.body.appendChild(a);
            a.click();
            setTimeout(() => a.remove(), 200);
          };
          img.src = objUrl;
          if (typeof showToast === 'function') showToast('Downloading QR image...', 'success');
        }
        return;
      }
      if (S.currentModalKey === 'wifi5_runtime_diag') {
        await refreshWifi5DiagModal();
        return;
      }

      if (S.currentModalKey === 'topology_add_node') {
        const name = (document.getElementById('modalTopoNodeName')?.value || '').trim();
        const type = document.getElementById('modalTopoNodeType')?.value || 'router';
        const portId = document.getElementById('modalTopoParentPort')?.value || '';
        const ip = (document.getElementById('modalTopoNodeIp')?.value || '').trim();
        const mac = (document.getElementById('modalTopoNodeMac')?.value || '').trim();
        const portRef = findPortById(window._topoTree, portId);
        if (!name) {
          if (typeof showToast === 'function') showToast('Enter a name for this network device', 'error');
          document.getElementById('modalTopoNodeName')?.focus();
          return;
        }
        if (!portRef || portRef.port.role !== 'empty' || portRef.port.child) {
          if (typeof showToast === 'function') showToast('Choose an unused LAN port on the parent device', 'error');
          return;
        }
        if (ip && !isValidIpv4(ip)) {
          if (typeof showToast === 'function') showToast('Enter a valid management IPv4 address', 'error');
          return;
        }
        if (mac && !isValidMac(mac)) {
          if (typeof showToast === 'function') showToast('Enter a valid device MAC address', 'error');
          return;
        }
        const id = `node-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const child = { id, type, name, ip, mac, uplinkPort: portId, numPorts: 4, ports: [], wireless_clients: [] };
        for (let idx = 1; idx <= child.numPorts; idx++) {
          child.ports.push({ id: `${id}-lan${idx}`, label: `LAN ${idx}`, role: 'empty', child: null });
        }
        child.manual = true;
        portRef.port.role = 'node';
        portRef.port.child = child;
        markTopologyPortManual(portRef.port);
        validateAndFixNodeTree(window._topoTree);
        triggerTopologyAutoSave();
        renderTopologyLayersUI(window._topoTree);
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
        if (typeof showToast === 'function') showToast(`${name} added under ${portRef.parentNode.name} · ${portRef.port.label}`, 'success');
        closeSettingModal();
        return;
      } else if (S.currentModalKey === 'pppoe_user_add' || S.currentModalKey === 'pppoe_user_edit') {
        if (!(await addPppoeUserFromModal(S.currentModalKey === 'pppoe_user_edit'))) return;
      } else if (S.currentModalKey === 'topology_type') {
        const mode = document.querySelector('input[name="topologyDiscoveryMode"]:checked')?.value || 'live';
        setTopologyDiscoveryMode(mode);
        closeSettingModal();
        return;
      } else if (S.currentModalKey === 'system_date') {
        if (document.getElementById('systemNtpEnabled')?.checked) {
          if (typeof showToast === 'function') showToast('Automatic time sync is enabled. Turn it off to set the date and time manually.', 'info');
          return;
        }
        const value = document.getElementById('modalInput_system_date')?.value || '';
        if (!value) {
          if (typeof showToast === 'function') showToast('Choose a valid date and time', 'error');
          return;
        }
        const dateInput = document.getElementById('systemDateTimeInput');
        if (dateInput) dateInput.value = value;
        if (!(await saveSystemSettingsPage())) return;
      } else if (S.currentModalKey === 'system_timezone') {
        if (!(document.getElementById('systemTimezoneInput')?.value || '').trim()) {
          if (typeof showToast === 'function') showToast('Select a timezone', 'error');
          return;
        }
        if (!(await saveSystemSettingsPage())) return;
      } else if (S.currentModalKey === 'ntp_server') {
        const input = document.getElementById('modalInput_ntp_server');
        const server = (input?.value || '').trim().toLowerCase();
        if (!/^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/.test(server)) {
          if (typeof showToast === 'function') showToast('Enter a valid NTP hostname', 'error');
          input?.focus();
          return;
        }
        const existing = Array.from(document.querySelectorAll('#systemNtpServersList .system-ntp-value')).map(item => item.textContent.toLowerCase());
        if (existing.includes(server)) {
          if (typeof showToast === 'function') showToast('That NTP server is already in the list', 'info');
          input?.focus();
          return;
        }
        addSystemNtpServer(server);
        if (!(await saveSystemSettingsPage())) return;
      } else if (S.currentModalKey === 'device_hostname') {
        const val = (document.getElementById('modalInput_device_hostname').value || '').trim();
        if (!val) {
          showToast('Device hostname cannot be empty', 'error');
          const el = document.getElementById('modalInput_device_hostname');
          if (el) el.focus();
          return;
        }
        if (!/^[a-zA-Z0-9][-a-zA-Z0-9_]{0,62}$/.test(val)) {
          showToast('Hostname must start with alphanumeric character and contain only letters, numbers, hyphens, and underscores (max 63 chars)', 'error');
          const el = document.getElementById('modalInput_device_hostname');
          if (el) el.focus();
          return;
        }
        const hostEl = document.getElementById('netDeviceHostname');
        if (hostEl) hostEl.value = val;
        const disp = document.getElementById('disp_device_hostname');
        const hLow = val.toLowerCase();
        if (disp) disp.textContent = `${val} • ${hLow}.lan / ${hLow}.local`;
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'custom_mac') {
        const val = (document.getElementById('modalInput_custom_mac').value || '').trim();
        const hwMac = (document.getElementById('netHwMac') ? document.getElementById('netHwMac').value : '').toLowerCase();
        const macEl = document.getElementById('netCustomMac');

        if (val && val.toLowerCase() !== hwMac) {
          if (!isValidMac(val)) {
            showToast('Invalid MAC address format (e.g. 00:11:22:33:44:55)', 'error');
            const el = document.getElementById('modalInput_custom_mac');
            if (el) el.focus();
            return;
          }
          if (macEl) {
            macEl.value = val.toLowerCase();
            macEl.dataset.reset = '0';
          }
          const disp = document.getElementById('disp_custom_mac');
          if (disp) disp.textContent = `Custom: ${val.toLowerCase()} • Hardware: ${hwMac}`;
        } else {
          // Reset or identical to hardware default
          if (macEl) {
            macEl.value = '';
            macEl.dataset.reset = '1';
          }
          const disp = document.getElementById('disp_custom_mac');
          if (disp) disp.textContent = `Default: ${hwMac} • Hardware MAC in use`;
        }
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'client_history_days') {
        const selVal = document.getElementById('modalSelect_client_history').value;
        const disp = document.getElementById('disp_client_history_days');
        if (disp) disp.textContent = `${selVal} Days Retention • Click to change duration`;
        showToast(`Client history retention set to ${selVal} days`, 'success');
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'ap_ip_config' || S.currentModalKey === 'node_ip_mode') {
        const st = S._opModeState || {};
        const gwDef = st.gateway || st.paired_controller?.ip || '10.0.0.1';
        const ipDef = st.lan_ip || gwDef.replace(/\.\d+$/, '.200');
        const applied = await applyLocalApIpSettings(S._localApIpType, {
          lan_ip: ipDef,
          netmask: st.netmask || '255.255.255.0',
          gateway: gwDef,
          dns: st.dns || gwDef
        });
        if (!applied) return;
      } else if (S.currentModalKey === 'node_static_ip' || S.currentModalKey === 'node_static_mask' || S.currentModalKey === 'node_static_gateway' || S.currentModalKey === 'node_static_dns') {
        const st = S._opModeState || {};
        const gwDef = st.gateway || st.paired_controller?.ip || '10.0.0.1';
        const vals = {
          lan_ip: S.currentModalKey === 'node_static_ip' ? (document.getElementById('modalInput_node_ip')?.value || '').trim() : (st.lan_ip || ''),
          netmask: S.currentModalKey === 'node_static_mask' ? (document.getElementById('modalInput_node_mask')?.value || '').trim() : (st.netmask || '255.255.255.0'),
          gateway: S.currentModalKey === 'node_static_gateway' ? (document.getElementById('modalInput_node_gw')?.value || '').trim() : gwDef,
          dns: S.currentModalKey === 'node_static_dns' ? (document.getElementById('modalInput_node_dns')?.value || '').trim() : (st.dns || '')
        };
        const applied = await applyLocalApIpSettings('static', vals);
        if (!applied) return;
      } else if (S.currentModalKey === 'repeater_password') {
        const keyVal = (document.getElementById('modalInput_rep_key')?.value || '').trim();
        const st = S._opModeState || {};
        const ww = st.wwan || {};
        if (!ww.ssid) { showToast('Select a Wi-Fi Uplink SSID first', 'error'); return; }
        const encLow = String(ww.encryption || 'psk2').toLowerCase();
        const isOpen = encLow === 'none' || encLow.includes('open');
        const validRepKey = (keyVal.length >= 8 && keyVal.length <= 63) || /^[0-9a-fA-F]{64}$/.test(keyVal);
        if (!isOpen && !validRepKey) {
          showToast('Wi-Fi password must be 8-63 characters (or 64 hex)', 'error');
          return;
        }
        const mirrorSsid = (ww.mirror_ssid === true || ww.mirror_ssid === 1 || ww.mirror_ssid === '1')
          ? true
          : ((ww.mirror_ssid === false || ww.mirror_ssid === 0 || ww.mirror_ssid === '0')
            ? false
            : (st.mode === 'repeater'));
        try {
          const res = await apiFetch('/cgi-bin/wifi_connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'connect',
              ssid: ww.ssid,
              key: keyVal,
              encryption: ww.encryption || 'psk2',
              proto: ww.proto || 'dhcp',
              device: ww.device || 'auto',
              band: ww.band || '',
              channel: ww.channel || '',
              htmode: ww.htmode || '',
              mirror_ssid: mirrorSsid,
              mirror_band: ww.mirror_band || 'all',
              bssid: ww.bssid || undefined
            })
          });
          const data = await res.json();
          if (!data || data.status !== 'ok') {
            showToast(data?.message || 'Failed to update Wi-Fi password', 'error');
            return;
          }
          showToast(data.message || 'Updating Wi-Fi Uplink password...', 'info');
          if (typeof startRepeaterStatusPolling === 'function') startRepeaterStatusPolling(ww.ssid);
          else setTimeout(loadOperationModePage, 3500);
        } catch (e) {
          showToast('Error: ' + e.message, 'error');
          return;
        }
      } else if (S.currentModalKey === 'bridge_ports') {
        const chosen = Array.from(document.querySelectorAll('.modal-bridge-port-chk:checked')).map(el => el.value).filter(Boolean);
        if (chosen.length === 0) { showToast('Select at least one bridge port', 'error'); return; }
        const ok = await updateBridgeVlanSetting({ ports: chosen.join(' ') });
        if (!ok) return;
      } else if (S.currentModalKey === 'bridge_vlan_id') {
        const vid = parseInt(document.getElementById('modalInput_bridge_vlan_id')?.value || '1', 10);
        if (isNaN(vid) || vid < 1 || vid > 4094) { showToast('VLAN ID must be between 1 and 4094', 'error'); return; }
        const ok = await updateBridgeVlanSetting({ vlan_enabled: true, vlan_id: String(vid) });
        if (!ok) return;
      } else if (S.currentModalKey === 'bridge_vlan_tags') {
        const br = (S._opModeState && S._opModeState.bridge) || {};
        const allPorts = String(br.ports || 'lan1 lan2 lan3 lan4 wan').split(/\s+/).filter(Boolean);
        const tagged = Array.from(document.querySelectorAll('.modal-bridge-tag-chk:checked')).map(el => el.value).filter(Boolean);
        const untagged = allPorts.filter(p => !tagged.includes(p));
        const ok = await updateBridgeVlanSetting({
          vlan_enabled: true,
          tagged_ports: tagged.join(' '),
          untagged_ports: untagged.join(' ')
        });
        if (!ok) return;
      } else if (S.currentModalKey === 'lan_ip') {
        const val = (document.getElementById('modalInput_lan_ip').value || '').trim();
        const curMask = (document.getElementById('netMask')?.value || '255.255.255.0').trim();
        const curGw = (document.getElementById('netGateway')?.value || '').trim();
        const relErr = validateIPv4NetworkRelation(val, curMask, '');
        if (relErr) {
          showToast(relErr, 'error');
          const el = document.getElementById('modalInput_lan_ip');
          if (el) el.focus();
          return;
        }
        if (curGw && curGw === val) {
          showToast('Router LAN IP cannot be the same as the upstream gateway', 'error');
          const el = document.getElementById('modalInput_lan_ip');
          if (el) el.focus();
          return;
        }
        document.getElementById('netLanIp').value = val;
        const disp = document.getElementById('disp_lan_ip');
        if (disp) disp.textContent = val;
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'net_mask') {
        const maskVal = (document.getElementById('modalInput_net_mask').value || '').trim();
        if (!isValidHostNetmask(maskVal)) {
          showToast('Invalid subnet mask (e.g. 255.255.255.0, /8 - /30)', 'error');
          const el = document.getElementById('modalInput_net_mask');
          if (el) el.focus();
          return;
        }
        const cidrVal = document.getElementById('modalSelect_cidr').value;
        document.getElementById('netMask').value = maskVal;
        document.getElementById('netCidrSelect').value = cidrVal;
        const disp = document.getElementById('disp_net_mask');
        if (disp) disp.textContent = `${maskVal} (/${cidrVal})`;
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'net_gateway') {
        const val = (document.getElementById('modalInput_gateway').value || '').trim();
        if (val) {
          const curIp = (document.getElementById('netLanIp')?.value || '10.0.0.1').trim();
          const curMask = (document.getElementById('netMask')?.value || '255.255.255.0').trim();
          const relErr = validateIPv4NetworkRelation(curIp, curMask, val);
          if (relErr) {
            showToast(relErr, 'error');
            const el = document.getElementById('modalInput_gateway');
            if (el) el.focus();
            return;
          }
        }
        document.getElementById('netGateway').value = val;
        const disp = document.getElementById('disp_net_gateway');
        if (disp) disp.textContent = val ? val : 'None (Direct br-lan)';
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'net_mtu') {
        const val = parseInt(document.getElementById('modalInput_mtu').value, 10);
        if (isNaN(val) || val < 576 || val > 9000) {
          showToast('MTU must be between 576 and 9000 bytes', 'error');
          const el = document.getElementById('modalInput_mtu');
          if (el) el.focus();
          return;
        }
        document.getElementById('netMtu').value = val;
        const disp = document.getElementById('disp_net_mtu');
        if (disp) disp.textContent = `${val} bytes`;
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'dhcp_pool') {
        const start = parseInt(document.getElementById('modalInput_dhcp_start').value, 10);
        const limit = parseInt(document.getElementById('modalInput_dhcp_limit').value, 10);
        if (isNaN(start) || start < 2 || start > 254) {
          showToast('DHCP Pool start must be between 2 and 254', 'error');
          const el = document.getElementById('modalInput_dhcp_start');
          if (el) el.focus();
          return;
        }
        if (isNaN(limit) || limit < 1 || start + limit > 255) {
          showToast('Invalid pool limit (start + limit must be <= 254)', 'error');
          const el = document.getElementById('modalInput_dhcp_limit');
          if (el) el.focus();
          return;
        }
        const lease = document.getElementById('modalSelect_dhcp_lease').value || '12h';
        document.getElementById('netDhcpStart').value = start;
        document.getElementById('netDhcpLimit').value = limit;
        document.getElementById('netDhcpLease').value = lease;
        const disp = document.getElementById('disp_dhcp_pool');
        if (disp) disp.textContent = `Start ${start} • Limit ${limit} • Lease ${lease}`;
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'custom_dns') {
        const val = (document.getElementById('modalInput_dns').value || '').trim();
        const dnsRes = parseAndValidateDnsList(val, { required: false, allowIpv6: true });
        if (!dnsRes.valid) {
          showToast(dnsRes.error || 'Invalid DNS server IP', 'error');
          const el = document.getElementById('modalInput_dns');
          if (el) el.focus();
          return;
        }
        const finalDns = dnsRes.normalized || '';
        const strictChk = document.getElementById('modalCheck_strict_dns');
        const strictTog = document.getElementById('netStrictDnsToggle');
        if (strictChk && strictTog) strictTog.checked = !!(strictChk.checked && finalDns);
        document.getElementById('netDns').value = finalDns;
        const disp = document.getElementById('disp_custom_dns');
        if (disp) disp.textContent = finalDns ? (strictTog && strictTog.checked ? `${finalDns} (Strict Only)` : finalDns) : 'ISP / WAN Automatic';
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'add_static_lease' || S.currentModalKey === 'edit_static_lease') {
        const isEdit = S.currentModalKey === 'edit_static_lease';
        const name = (document.getElementById('modalInput_lease_name').value || 'Client').trim();
        const mac = (document.getElementById('modalInput_lease_mac').value || '').trim();
        const ip = (document.getElementById('modalInput_lease_ip').value || '').trim();
        const oldMac = isEdit ? String(S._editingStaticLeaseOldMac || '').trim() : '';

        if (!isValidMac(mac)) {
          showToast('Invalid MAC address (format XX:XX:XX:XX:XX:XX)', 'error');
          const el = document.getElementById('modalInput_lease_mac');
          if (el) el.focus();
          return;
        }
        if (!validateStaticLeaseModalInputs()) {
          const el = document.getElementById('modalInput_lease_ip');
          showToast(document.getElementById('modalInputValidationMsg')?.textContent?.replace(/^[^\s]+\s*Error:\s*/i, '') || 'Invalid static IPv4 address', 'error');
          if (el) el.focus();
          return;
        }

        try {
          setSettingSaveStatus('saving', isEdit ? 'Updating reservation...' : 'Adding reservation...');
          const leasePayload = { action: 'add_lease', name, mac, ip };
          if (oldMac) leasePayload.old_mac = oldMac;
          const res = await apiFetch('/cgi-bin/network', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(leasePayload)
          });
          const data = await res.json();
          if (data && data.status === 'error') {
            setSettingSaveStatus('error', 'Validation Failed');
            showToast(data.message || 'Invalid reservation IP', 'error');
            return;
          }
          S._editingStaticLeaseOldMac = '';
          setSettingSaveStatus('saved', isEdit ? 'Reservation Updated' : 'Reservation Added');
          await fetchNetworkConfig();
        } catch (e) {
          setSettingSaveStatus('error', isEdit ? 'Update failed' : 'Add failed');
          console.error(e);
        }
      } else if (S.currentModalKey === 'ts_hostname') {
        const newHost = (document.getElementById('modalInput_ts_hostname').value || '').trim();
        if (!newHost || /[^A-Za-z0-9.-]/.test(newHost) || newHost.length > 63) {
          showToast('Hostname can only use letters, numbers, hyphens, dots (max 63 chars)', 'error');
          return;
        }
        if (document.getElementById('tsHostname')) document.getElementById('tsHostname').value = newHost;
        const disp = document.getElementById('disp_ts_hostname');
        if (disp) disp.textContent = newHost;
        if (typeof applyTailscalePrefs === 'function') await applyTailscalePrefs();
      } else if (S.currentModalKey === 'ts_subnet') {
        const st = window._tsModalSubnetState || {};
        const pfxMode = st.prefix || 'auto';
        const rawRoutes = (document.getElementById('modalInput_ts_custom_routes')?.value || '').trim();
        let customRoutes = document.getElementById('tsCustomRoutes')?.value || '';
        if (pfxMode === 'custom') {
          const parsed = normalizeTsRoutesCsv(rawRoutes);
          if (!parsed.ok) {
            showToast(parsed.error || 'Enter valid comma-separated ranges (e.g. 192.168.10.0/24)', 'error');
            return;
          }
          customRoutes = parsed.csv;
        }
        if (document.getElementById('tsSubnetPrefix')) document.getElementById('tsSubnetPrefix').value = pfxMode;
        if (document.getElementById('tsCustomRoutes')) document.getElementById('tsCustomRoutes').value = customRoutes;
        const shareEnable = document.getElementById('modalInput_ts_share_enable');
        if (shareEnable && document.getElementById('tsShareLan')) {
          document.getElementById('tsShareLan').checked = !!shareEnable.checked;
        }
        if (typeof applyTailscalePrefs === 'function') await applyTailscalePrefs();
      } else if (S.currentModalKey === 'ts_add_route') {
        const raw = (document.getElementById('modalInput_ts_route_ip')?.value || '').trim();
        const pfx = window._tsModalAddRoutePrefix || '24';
        const candidate = raw.includes('/') ? raw : `${raw}/${pfx}`;
        const parsed = normalizeTsRoutesCsv(candidate);
        if (!parsed.ok) {
          showToast(parsed.error || 'Enter a valid IP or range (e.g. 192.168.10.0/24)', 'error');
          return;
        }
        const existingRaw = (document.getElementById('tsCustomRoutes')?.value || '').trim();
        const existingTokens = existingRaw ? existingRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
        parsed.csv.split(',').forEach(r => {
          if (r && !existingTokens.includes(r)) existingTokens.push(r);
        });
        if (document.getElementById('tsCustomRoutes')) {
          document.getElementById('tsCustomRoutes').value = existingTokens.join(',');
        }
        const shareChk = document.getElementById('modalInput_ts_add_share_now');
        if (shareChk && shareChk.checked && document.getElementById('tsShareLan')) {
          document.getElementById('tsShareLan').checked = true;
        }
        if (typeof applyTailscalePrefs === 'function') await applyTailscalePrefs();
      } else if (S.currentModalKey === 'ts_exit_node') {
        const customInput = (document.getElementById('modalInput_ts_exit_node_custom')?.value || '').trim();
        const chosen = customInput || window._tsModalExitChoice || '';
        if (document.getElementById('tsExitNodeIp')) document.getElementById('tsExitNodeIp').value = chosen;
        if (typeof applyTailscalePrefs === 'function') await applyTailscalePrefs();
      } else if (S.currentModalKey === 'ts_netfilter') {
        const nf = window._tsModalNetfilterChoice || 'on';
        if (document.getElementById('tsNetfilterMode')) document.getElementById('tsNetfilterMode').value = nf;
        if (typeof applyTailscalePrefs === 'function') await applyTailscalePrefs();
      } else if (S.currentModalKey === 'ts_netcheck') {
        runTailscaleNetcheck(true);
        return;
      } else if (S.currentModalKey === 'ts_authkey') {
        const keyVal = (document.getElementById('modalInput_ts_authkey').value || '').trim();
        if (document.getElementById('tsAuthKeyInput')) document.getElementById('tsAuthKeyInput').value = keyVal;
        const disp = document.getElementById('disp_ts_authkey');
        if (disp) disp.textContent = keyVal ? 'Key Configured (Connecting...)' : 'tskey-auth-... (Click to update key)';
        const dispUnlogged = document.getElementById('disp_ts_authkey_unlogged');
        if (dispUnlogged) dispUnlogged.textContent = keyVal ? 'Key Configured (Connecting...)' : 'Connect using pre-authenticated key (tskey-auth-...)';
        if (typeof loginTailscaleWithKey === 'function') loginTailscaleWithKey();
      } else if (S.currentModalKey === 'change_password') {
        const oldInp = document.getElementById('modalInput_pwd_old');
        const oldP = oldInp ? oldInp.value : '';
        const newP = document.getElementById('modalInput_pwd_new') ? document.getElementById('modalInput_pwd_new').value : '';
        const confP = document.getElementById('modalInput_pwd_confirm') ? document.getElementById('modalInput_pwd_confirm').value : '';

        if (oldInp && !oldP && window._rootHasPassword !== false) {
          showToast('Please enter your existing administrator password', 'error');
          if (oldInp.focus) oldInp.focus();
          return;
        }
        if (!newP) { showToast('New password cannot be empty', 'error'); return; }
        if (newP !== confP) { showToast('New password and confirm password do not match', 'error'); return; }
        if (newP.length < 8) { showToast('Password must be at least 8 characters long', 'error'); return; }

        if (document.getElementById('oldPasswordInput')) document.getElementById('oldPasswordInput').value = oldP;
        if (document.getElementById('newPasswordInput')) document.getElementById('newPasswordInput').value = newP;
        if (document.getElementById('confirmPasswordInput')) document.getElementById('confirmPasswordInput').value = confP;
        if (typeof changeAdminPassword === 'function') changeAdminPassword();
      } else if (S.currentModalKey === 'pkg_install') {
        const pkg = (document.getElementById('modalInput_pkg_name').value || '').trim();
        if (pkg && typeof installPackage === 'function') {
          installPackage(pkg);
        }
      } else if (S.currentModalKey === 'diag_ping_size') {
        const sz = parseInt(document.getElementById('modalInput_ping_size').value, 10) || 56;
        if (document.getElementById('diagPingSize')) document.getElementById('diagPingSize').value = sz;
        const disp = document.getElementById('disp_diag_ping_size');
        if (disp) disp.textContent = `${sz} bytes (ICMP payload buffer)`;
      } else if (S.currentModalKey === 'diag_dns_server') {
        const srv = (document.getElementById('modalInput_dns_server').value || '10.0.0.1').trim();
        if (document.getElementById('diagDnsServerInput')) document.getElementById('diagDnsServerInput').value = srv;
        const disp = document.getElementById('disp_diag_dns_server');
        if (disp) disp.textContent = `${srv} (Resolver)`;
      } else if (S.currentModalKey === 'diag_ports_list') {
        const val = (document.getElementById('modalTextarea_ports_list').value || '').trim();
        if (document.getElementById('diagPortsListInput')) document.getElementById('diagPortsListInput').value = val;
        const count = val.split(',').filter(x => x.trim().length > 0).length;
        const disp = document.getElementById('disp_diag_ports_count');
        if (disp) disp.textContent = `${count} Custom Ports Configured (Click to edit)`;
      } else if (S.currentModalKey === 'ipv6_wan_mode') {
        const val = document.getElementById('modalSelect_ipv6_wan_mode').value;
        if (document.getElementById('netIpv6WanMode')) document.getElementById('netIpv6WanMode').value = val;
        const disp = document.getElementById('disp_ipv6_wan_mode');
        if (disp) {
          const map = {
            dhcpv6: 'DHCPv6-PD & SLAAC (Automatic)',
            slaac: 'SLAAC Only (Stateless Autoconfiguration)',
            static: 'Static IPv6 Address',
            disabled: 'Disabled (No WAN IPv6)'
          };
          disp.textContent = map[val] || val;
        }
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'ipv6_ula') {
        const val = (document.getElementById('modalInput_ipv6_ula').value || '').trim();
        if (val && !val.includes(':')) {
          showToast('Invalid IPv6 ULA prefix (e.g. fd00::/48)', 'error');
          return;
        }
        if (document.getElementById('netIpv6Ula')) document.getElementById('netIpv6Ula').value = val || 'fd00::/48';
        const disp = document.getElementById('disp_ipv6_ula');
        if (disp) disp.textContent = `${val || 'fd00::/48'} • Unique local address scope`;
        scheduleNetworkAutoSave();
      } else if (S.currentModalKey === 'wan_proto') {
        const sel = document.getElementById('modalSelect_wan_proto');
        const val = sel ? sel.value : 'dhcp';
        if (document.getElementById('wanProtoSelect')) document.getElementById('wanProtoSelect').value = val;
        updateWanInterfaceDisplays();
        saveWanInterfaceConfig();
        if (val === 'pppoe') {
          setTimeout(() => {
            if (typeof openSettingPage === 'function') openSettingPage('acc-pppoe');
          }, 350);
        }
      } else if (S.currentModalKey === 'webhook_tg_token') {
        const tok = (document.getElementById('modalInput_tg_token')?.value || '').trim();
        window._cachedWebhooksConfig = window._cachedWebhooksConfig || {};
        window._cachedWebhooksConfig.telegram = window._cachedWebhooksConfig.telegram || {};
        window._cachedWebhooksConfig.telegram.bot_token = tok;
        window._cachedWebhooksConfig.clear_telegram_token = tok === '';
        const disp = document.getElementById('disp_webhook_tg_token');
        if (disp) disp.textContent = tok ? `${tok.substring(0, 10)}••••••••` : 'Click to configure Bot Token from @BotFather';
        saveWebhooksConfig();
      } else if (S.currentModalKey === 'webhook_tg_chat_id') {
        const cid = (document.getElementById('modalInput_tg_chat_id')?.value || '').trim();
        window._cachedWebhooksConfig = window._cachedWebhooksConfig || {};
        window._cachedWebhooksConfig.telegram = window._cachedWebhooksConfig.telegram || {};
        window._cachedWebhooksConfig.telegram.chat_id = cid;
        window._cachedWebhooksConfig.clear_telegram_chat_id = cid === '';
        const disp = document.getElementById('disp_webhook_tg_chat_id');
        if (disp) disp.textContent = cid ? `Chat ID: ${cid}` : 'Click to configure Chat or Channel ID';
        saveWebhooksConfig();
      } else if (S.currentModalKey === 'webhook_discord_url') {
        const url = (document.getElementById('modalInput_discord_url')?.value || '').trim();
        window._cachedWebhooksConfig = window._cachedWebhooksConfig || {};
        window._cachedWebhooksConfig.discord = window._cachedWebhooksConfig.discord || {};
        window._cachedWebhooksConfig.discord.webhook_url = url;
        const disp = document.getElementById('disp_webhook_discord_url');
        if (disp) disp.textContent = url ? `${url.substring(0, 35)}...` : 'Click to configure Discord Webhook URL';
        saveWebhooksConfig();
      } else if (S.currentModalKey === 'webhook_ntfy_url') {
        const url = (document.getElementById('modalInput_ntfy_url')?.value || '').trim();
        window._cachedWebhooksConfig = window._cachedWebhooksConfig || {};
        window._cachedWebhooksConfig.ntfy = window._cachedWebhooksConfig.ntfy || {};
        window._cachedWebhooksConfig.ntfy.topic_url = url;
        const disp = document.getElementById('disp_webhook_ntfy_url');
        if (disp) disp.textContent = url || 'https://ntfy.sh/maxnet-alerts';
        saveWebhooksConfig();
      } else if (S.currentModalKey === 'webhook_data_quota') {
        const val = parseInt((document.getElementById('modalInput_data_quota')?.value || '1024').trim()) || 1024;
        window._cachedWebhooksConfig = window._cachedWebhooksConfig || {};
        window._cachedWebhooksConfig.data_quota_mb = val;
        const disp = document.getElementById('disp_webhook_data_quota');
        if (disp) disp.textContent = `${val} MB (${(val/1024).toFixed(1)} GB)`;
        saveWebhooksConfig();
      } else if (S.currentModalKey === 'webhook_custom_ip') {
        const ip = (document.getElementById('modalInput_custom_ip_target')?.value || '').trim();
        window._cachedWebhooksConfig = window._cachedWebhooksConfig || {};
        window._cachedWebhooksConfig.custom_ip_target = ip;
        const disp = document.getElementById('disp_webhook_custom_ip');
        if (disp) disp.textContent = ip || 'Not configured';
        saveWebhooksConfig();
      } else if (S.currentModalKey === 'restart_usb_modem') {
        const target = document.getElementById('modalSelect_restart_target')?.value || 'all';
        const mode = document.querySelector('input[name="usb_restart_mode"]:checked')?.value || 'renew_dhcp';
        const confirmReboot = !!document.getElementById('modalCheck_usb_reboot_confirm')?.checked;
        const statusEl = document.getElementById('usbRestartModalStatus');
        const saveBtn = document.getElementById('btnModalSave');

        if (mode === 'adb_reboot' && !confirmReboot) {
          if (statusEl) statusEl.textContent = 'Check "Confirm Phone Reboot" before rebooting hardware.';
          if (typeof showToast === 'function') showToast('Explicit confirmation required to reboot phone', 'error');
          return;
        }
        if (saveBtn) { saveBtn.disabled = true; setModalSaveLabel(saveBtn, 'WORKING'); }
        if (statusEl) statusEl.textContent = `Running recovery (${mode}) on ${target}...`;

        try {
          const res = await fetch('/cgi-bin/usb_wan?action=recover', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ iface: target, mode, confirm: confirmReboot })
          });
          const data = await res.json();
          if (data.status === 'ok') {
            if (statusEl) statusEl.textContent = data.message || 'Recovery action dispatched!';
            if (typeof showToast === 'function') showToast(data.message || 'USB recovery executed', 'success');
            setTimeout(() => {
              closeSettingModal();
              loadUsbWanConfig();
            }, 1400);
          } else {
            if (statusEl) statusEl.textContent = 'Error: ' + (data.message || 'Action rejected');
            if (typeof showToast === 'function') showToast(data.message || 'Recovery failed', 'error');
            if (saveBtn) { saveBtn.disabled = false; setModalSaveLabel(saveBtn, 'EXECUTE'); }
          }
        } catch (e) {
          if (statusEl) statusEl.textContent = 'Error: ' + e.message;
          if (typeof showToast === 'function') showToast('Recovery error: ' + e.message, 'error');
          if (saveBtn) { saveBtn.disabled = false; setModalSaveLabel(saveBtn, 'EXECUTE'); }
        }
        return;
      } else if (S.currentModalKey === 'wan_static_ip') {
        const ip = (document.getElementById('modalInput_wan_static_ip')?.value || '').trim();
        if (document.getElementById('wanStaticIp')) document.getElementById('wanStaticIp').value = ip;
        updateWanInterfaceDisplays();
        saveWanInterfaceConfig();
      } else if (S.currentModalKey === 'wan_static_netmask') {
        const mask = (document.getElementById('modalInput_wan_static_netmask')?.value || '').trim();
        if (document.getElementById('wanStaticNetmask')) document.getElementById('wanStaticNetmask').value = mask;
        updateWanInterfaceDisplays();
        saveWanInterfaceConfig();
      } else if (S.currentModalKey === 'wan_static_gateway') {
        const gw = (document.getElementById('modalInput_wan_static_gateway')?.value || '').trim();
        if (document.getElementById('wanStaticGateway')) document.getElementById('wanStaticGateway').value = gw;
        updateWanInterfaceDisplays();
        saveWanInterfaceConfig();
      } else if (S.currentModalKey === 'wan_custom_dns') {
        const val = (document.getElementById('modalInput_wan_dns')?.value || '').trim();
        const dnsRes = parseAndValidateDnsList(val, { required: false, allowIpv6: true });
        if (!dnsRes.valid) {
          showToast(dnsRes.error || 'Invalid WAN DNS server IP', 'error');
          return;
        }
        const finalDns = dnsRes.normalized || '';
        const strictOn = !!(document.getElementById('modalCheck_wan_strict_dns')?.checked && finalDns);
        if (document.getElementById('wanCustomDnsInput')) document.getElementById('wanCustomDnsInput').value = finalDns;
        if (document.getElementById('wanStrictDnsVal')) document.getElementById('wanStrictDnsVal').value = strictOn ? '1' : '0';
        updateWanInterfaceDisplays();
        saveWanInterfaceConfig();
      } else if (S.currentModalKey === 'wan_custom_mac') {
        const mac = (document.getElementById('modalInput_wan_custom_mac')?.value || '').trim();
        if (mac && !isValidMac(mac)) {
          showToast('Invalid MAC address format (e.g. 00:11:22:33:44:55)', 'error');
          return;
        }
        if (document.getElementById('wanCustomMacInput')) document.getElementById('wanCustomMacInput').value = mac;
        updateWanInterfaceDisplays();
        saveWanInterfaceConfig();
      } else if (S.currentModalKey === 'dufs_url') {
        // Just closed modal
      } else if (S.currentModalKey === 'pppoe_client_creds') {
        const u = (document.getElementById('modalInput_pppoe_user')?.value || '').trim();
        const passEl = document.getElementById('modalInput_pppoe_pass');
        const p = (passEl && passEl.dataset.isMasked === '1') ? '' : (passEl?.value || '');
        savePppoeClientCreds(u, p);
      } else if (S.currentModalKey === 'pppoe_client_ac') {
        const ac = (document.getElementById('modalInput_pppoe_ac')?.value || '').trim();
        const serv = (document.getElementById('modalInput_pppoe_service')?.value || '').trim();
        savePppoeClientAc(ac, serv);
      } else if (S.currentModalKey === 'pppoe_client_mac') {
        const mac = (document.getElementById('modalInput_pppoe_mac')?.value || '').trim();
        const mtu = parseInt(document.getElementById('modalInput_pppoe_mtu')?.value, 10) || 1492;
        savePppoeClientMac(mac, mtu);
      } else if (S.currentModalKey === 'pppoe_client_port') {
        const sel = document.querySelector('input[name="modal_pppoe_client_port"]:checked');
        if (sel) savePppoeClientPort(sel.value);
      } else if (S.currentModalKey === 'pppoe_server_ports') {
        const picked = Array.from(document.querySelectorAll('.pppoe-srv-port-chk:checked')).map(el => el.value).filter(Boolean);
        if (!picked.length) {
          showToast('Pick at least one port (or All LAN & Wi-Fi)', 'error');
          return;
        }
        savePppoeServerPorts(picked);
      } else if (S.currentModalKey === 'pppoe_server_config') {
        const srv_ip = (document.getElementById('modalInput_pppoe_srv_ip')?.value || '172.0.0.1').trim();
        const netmask = (document.getElementById('modalInput_pppoe_srv_mask')?.value || '255.255.0.0').trim();
        const pool_start = (document.getElementById('modalInput_pppoe_srv_start')?.value || '172.0.0.10').trim();
        const pool_end = (document.getElementById('modalInput_pppoe_srv_end')?.value || '172.0.1.254').trim();
        const dns1 = (document.getElementById('modalInput_pppoe_srv_dns1')?.value || srv_ip).trim();
        const dns2 = (document.getElementById('modalInput_pppoe_srv_dns2')?.value || '1.1.1.1').trim();
        const max_sess = parseInt(document.getElementById('modalInput_pppoe_srv_max')?.value, 10) || 128;
        const service_name = (document.getElementById('modalInput_pppoe_srv_name')?.value || 'MAXNET').trim();
        savePppoeServerConfig(srv_ip, pool_start, pool_end, dns1, dns2, max_sess, netmask, service_name);
      } else if (S.currentModalKey === 'usb_lb_mode') {
        const sel = document.querySelector('input[name="modal_usb_mode"]:checked');
        if (sel && window._cachedUsbWanData) {
          window._cachedUsbWanData.load_balancing.mode = sel.value;
          saveUsbWanConfig();
        }
      } else if (S.currentModalKey === 'usb_ping_target') {
        const v4Inp = document.getElementById('modalInput_usb_ping_v4');
        const v6Inp = document.getElementById('modalInput_usb_ping_v6');
        const v4Parts = (v4Inp?.value || '').trim().split(/[\s,]+/).filter(Boolean);
        if (!v4Parts.length || v4Parts.some(p => !isValidUsableIpv4(p))) {
          showToast('Enter valid space-separated IPv4 ping host(s)', 'error');
          return;
        }
        const v6Parts = (v6Inp?.value || '').trim().split(/[\s,]+/).filter(Boolean);
        if (v6Parts.some(p => !/^[0-9a-fA-F:]+$/.test(p) || !p.includes(':'))) {
          showToast('Enter valid IPv6 ping host(s) or leave blank', 'error');
          return;
        }
        if (window._cachedUsbWanData) {
          const v4s = v4Parts.join(' ');
          const v6s = v6Parts.join(' ');
          window._cachedUsbWanData.load_balancing.ping_targets_v4 = v4s;
          window._cachedUsbWanData.load_balancing.ping_targets_v6 = v6s;
          window._cachedUsbWanData.load_balancing.ping_target = v4Parts[0];
          saveUsbWanConfig();
        }
      } else if (S.currentModalKey === 'usb_thresholds') {
        if (window._cachedUsbWanData) {
          const lb = window._cachedUsbWanData.load_balancing;
          lb.fail_threshold = parseInt(document.getElementById('modalInput_usb_fail_th')?.value, 10) || 2;
          lb.recover_threshold = parseInt(document.getElementById('modalInput_usb_rec_th')?.value, 10) || 2;
          lb.cooldown_sec = parseInt(document.getElementById('modalInput_usb_cooldown')?.value, 10) || 45;
          lb.grace_sec = parseInt(document.getElementById('modalInput_usb_grace')?.value, 10) || 20;
          saveUsbWanConfig();
        }
      } else if (S.currentModalKey === 'usb_ping_interval') {
        const inp = document.getElementById('modalInput_usb_ping_interval');
        if (inp && window._cachedUsbWanData) {
          window._cachedUsbWanData.load_balancing.ping_interval = parseInt(inp.value, 10) || 15;
          saveUsbWanConfig();
        }
      } else if (S.currentModalKey === 'usb_dns_override') {
        const inp = document.getElementById('modalInput_usb_dns');
        const strictChk = document.getElementById('modalCheck_usb_dns_strict');
        const dnsRes = parseAndValidateDnsList((inp?.value || '').trim(), { required: false, allowIpv6: true });
        if (!dnsRes.valid) {
          showToast(dnsRes.error || 'Invalid DNS server IP(s)', 'error');
          return;
        }
        if (inp && window._cachedUsbWanData) {
          window._cachedUsbWanData.load_balancing.dns_override = dnsRes.normalized || '';
          if (strictChk) window._cachedUsbWanData.load_balancing.dns_strict = strictChk.checked && !!dnsRes.normalized;
          saveUsbWanConfig();
        }
      } else if (S.currentModalKey === 'usb_tether_proto') {
        const sel = document.querySelector('input[name="modal_usb_proto"]:checked');
        if (sel && window._cachedUsbWanData) {
          window._cachedUsbWanData.load_balancing.tether_proto = sel.value;
          saveUsbWanConfig();
        }
      } else if (S.currentModalKey === 'usb_device_edit') {
        const devId = window._editingUsbDevId;
        const dev = (window._cachedUsbWanData && window._cachedUsbWanData.devices) ? window._cachedUsbWanData.devices.find(d => d.id === devId) : null;
        if (dev) {
          const w = parseInt(document.getElementById('modalInput_usb_dev_weight')?.value, 10) || 50;
          const m = parseInt(document.getElementById('modalInput_usb_dev_metric')?.value, 10) || 100;
          const mtu = parseInt(document.getElementById('modalInput_usb_dev_mtu')?.value, 10) || 1400;
          dev.weight = w;
          dev.metric = m;
          dev.mtu = mtu;
          saveUsbWanConfig();
        }
      } else if (S.currentModalKey === 'wifi24_ssid') {
        const val = (document.getElementById('modalInput_wifi24_ssid')?.value || '').trim();
        if (!val) { showToast('SSID cannot be empty', 'error'); return; }
        const el = document.getElementById('wifi2gSsid');
        if (el) el.value = val;
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi24_enc') {
        const val = document.getElementById('modalSelect_wifi24_enc')?.value || 'sae-mixed';
        const curKey = (document.getElementById('wifi2gKey')?.value || '').trim();
        const validKey = (curKey.length >= 8 && curKey.length <= 63) || /^[0-9a-fA-F]{64}$/.test(curKey);
        if (val !== 'none' && !validKey) {
          showToast('Set an 8-63 character (or 64 hex) password before enabling WPA2/WPA3', 'error');
          return;
        }
        const el = document.getElementById('wifi2gEnc');
        if (el) el.value = val;
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi24_key') {
        const val = (document.getElementById('modalInput_wifi24_key')?.value || '').trim();
        const enc = document.getElementById('wifi2gEnc')?.value || 'sae-mixed';
        const validKey = (val.length >= 8 && val.length <= 63) || /^[0-9a-fA-F]{64}$/.test(val);
        if (enc !== 'none' && !validKey) {
          showToast('Wi-Fi password must be 8-63 characters (or 64 hex)', 'error');
          return;
        }
        if (enc === 'none' && val.length > 0 && !validKey) {
          showToast('Wi-Fi password must be 8-63 characters (or 64 hex)', 'error');
          return;
        }
        const el = document.getElementById('wifi2gKey');
        if (el) el.value = val;
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi24_channel') {
        const val = document.getElementById('modalSelect_wifi24_channel')?.value || 'auto';
        const el = document.getElementById('wifi2gChannel');
        if (el) {
          ensureSelectHasOption(el, val, val === 'auto' ? 'Auto Select' : `Channel ${val}`);
          el.value = val;
        }
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi24_bandwidth') {
        const val = document.getElementById('modalSelect_wifi24_bandwidth')?.value || 'HE20';
        const el = document.getElementById('wifi2gHtmode');
        if (el) el.value = val;
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi5_ssid') {
        const val = (document.getElementById('modalInput_wifi5_ssid')?.value || '').trim();
        if (!val) { showToast('SSID cannot be empty', 'error'); return; }
        const el = document.getElementById('wifi5gSsid');
        if (el) el.value = val;
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi5_enc') {
        const val = document.getElementById('modalSelect_wifi5_enc')?.value || 'sae-mixed';
        const curKey = (document.getElementById('wifi5gKey')?.value || '').trim();
        const validKey = (curKey.length >= 8 && curKey.length <= 63) || /^[0-9a-fA-F]{64}$/.test(curKey);
        if (val !== 'none' && !validKey) {
          showToast('Set an 8-63 character (or 64 hex) password before enabling WPA2/WPA3', 'error');
          return;
        }
        const el = document.getElementById('wifi5gEnc');
        if (el) el.value = val;
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi5_key') {
        const val = (document.getElementById('modalInput_wifi5_key')?.value || '').trim();
        const enc = document.getElementById('wifi5gEnc')?.value || 'sae-mixed';
        const validKey = (val.length >= 8 && val.length <= 63) || /^[0-9a-fA-F]{64}$/.test(val);
        if (enc !== 'none' && !validKey) {
          showToast('Wi-Fi password must be 8-63 characters (or 64 hex)', 'error');
          return;
        }
        if (enc === 'none' && val.length > 0 && !validKey) {
          showToast('Wi-Fi password must be 8-63 characters (or 64 hex)', 'error');
          return;
        }
        const el = document.getElementById('wifi5gKey');
        if (el) el.value = val;
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi_country') {
        const val = (document.getElementById('modalSelect_wifi_country')?.value || 'IN').toUpperCase();
        const ccEl = document.getElementById('wifiCountry');
        if (ccEl) ccEl.value = val;
        const pCaps = await preview5gCaps(val, 'auto');
        if (pCaps) window._wifi5Capabilities = pCaps;
        const eff = getEffective5gCaps(val, window._wifi5Capabilities);
        const htEl = document.getElementById('wifi5gHtmode');
        const baseEl = document.getElementById('wifi5gBaseHtmode');
        const heEl = document.getElementById('wifi5gHe160Enabled');
        const tglEl = document.getElementById('wifi5gHe160Toggle');
        const chEl = document.getElementById('wifi5gChannel');
        const curCh = chEl?.value || 'auto';
        const baseHt = baseEl?.value || 'HE80';
        const heOn = heEl?.value === '1';

        if (!eff.channels.includes(curCh) && curCh !== 'auto' && chEl) {
          ensureSelectHasOption(chEl, 'auto', 'Auto Select');
          chEl.value = 'auto';
        }
        const effChAfter = chEl?.value || curCh;
        if (heOn && (!eff.supports160 || (effChAfter !== 'auto' && !eff.channels160.includes(effChAfter)))) {
          if (heEl) heEl.value = '0';
          if (tglEl) tglEl.checked = false;
          if (htEl) {
            ensureSelectHasOption(htEl, baseHt, baseHt);
            htEl.value = baseHt;
          }
          showToast(pCaps?.reason_message || `Region ${val} restricted 5 GHz width to ${baseHt} on channel ${effChAfter}`, 'info');
        }
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi5_channel') {
        const val = document.getElementById('modalSelect_wifi5_channel')?.value || 'auto';
        const curCC = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
        const pCaps = await preview5gCaps(curCC, val);
        const eff = getEffective5gCaps(curCC, pCaps || window._wifi5Capabilities);
        const isDfsCh = ['52','56','60','64','100','104','108','112','116','120','124','128','132','136','140','144'].includes(String(val));
        if (val !== 'auto' && (!eff.channels.includes(String(val)) || (curCC === 'IN' && isDfsCh))) {
          const accepted = await confirmRegulatoryOverride(`Channel ${val}${isDfsCh ? ' (DFS)' : ''}`, curCC);
          if (!accepted) return;
        }
        const el = document.getElementById('wifi5gChannel');
        if (el) {
          ensureSelectHasOption(el, val, val === 'auto' ? 'Auto Select' : `Channel ${val}`);
          el.value = val;
        }
        const htEl = document.getElementById('wifi5gHtmode');
        const baseEl = document.getElementById('wifi5gBaseHtmode');
        const heEl = document.getElementById('wifi5gHe160Enabled');
        const tglEl = document.getElementById('wifi5gHe160Toggle');
        const baseHt = baseEl?.value || 'HE80';
        if (heEl?.value === '1' && val !== 'auto' && !eff.channels160.includes(val) && document.getElementById('wifi5gRegOverrideAck')?.value !== '1') {
          heEl.value = '0';
          if (tglEl) tglEl.checked = false;
          if (htEl) {
            ensureSelectHasOption(htEl, baseHt, baseHt);
            htEl.value = baseHt;
          }
          showToast(`Channel ${val} supports up to ${baseHt}; HE160 disabled`, 'info');
        }
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'wifi5_bandwidth') {
        const val = document.getElementById('modalSelect_wifi5_bandwidth')?.value || 'HE80';
        const baseEl = document.getElementById('wifi5gBaseHtmode');
        const heEl = document.getElementById('wifi5gHe160Enabled');
        const confEl = document.getElementById('wifi5gHe160Confirmed');
        const tglEl = document.getElementById('wifi5gHe160Toggle');
        const chEl = document.getElementById('wifi5gChannel');
        const curCC = (document.getElementById('wifiCountry')?.value || 'IN').toUpperCase();
        const eff = getEffective5gCaps(curCC, window._wifi5Capabilities);
        const is160Req = (val === 'HE160' || val === 'VHT160');
        let want160 = is160Req && eff.hwSupports160 !== false;
        if (want160 && !eff.supports160) {
          const accepted = await confirmRegulatoryOverride(`${val} (160 MHz)`, curCC);
          if (!accepted) return;
        }
        if (want160) {
          const curCh = chEl?.value || 'auto';
          if (eff.supports160 && curCh !== 'auto' && !eff.channels160.includes(curCh) && chEl) {
            const recCh = String(eff.recommended160Channel || eff.channels160[0] || 'auto');
            ensureSelectHasOption(chEl, recCh, recCh === 'auto' ? 'Auto Select' : `Channel ${recCh}`);
            chEl.value = recCh;
          }
          if (baseEl) baseEl.value = val.startsWith('VHT') ? 'VHT80' : 'HE80';
          if (heEl) heEl.value = '1';
          if (confEl) confEl.value = '1';
          if (tglEl) tglEl.checked = true;
          if (eff.dfsRequiredFor160 !== false) {
            showToast(`${val} selected — 60s DFS radar scan runs on apply.`, 'info');
          }
        } else {
          if (baseEl) baseEl.value = val;
          if (heEl) heEl.value = '0';
          if (tglEl) tglEl.checked = false;
        }
        const el = document.getElementById('wifi5gHtmode');
        if (el) {
          const targetHt = want160 ? val : (is160Req ? (val.startsWith('VHT') ? 'VHT80' : 'HE80') : val);
          ensureSelectHasOption(el, targetHt, targetHt);
          el.value = targetHt;
        }
        updateWifiDisplayLabels();
        stageSettingChange('wifi');
      } else if (S.currentModalKey === 'notif_retention') {
        const max = parseInt(document.getElementById('modalSelect_notif_max')?.value || '50', 10);
        const days = parseInt(document.getElementById('modalSelect_notif_days')?.value || '30', 10);
        window._notifRetentionMax = max;
        window._notifRetentionDays = days;
        try {
          await apiFetch('/cgi-bin/webhooks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'set_retention', max_count: max, retention_days: days })
          });
          const disp = document.getElementById('disp_notif_retention');
          if (disp) disp.textContent = `Capped at ${max} records • Auto-pruned at ${days} days`;
          const dispW = document.getElementById('disp_webui_notif_retention');
          if (dispW) dispW.textContent = `${max} Alerts (Auto-prunes oldest)`;
          showToast(`Retention policy updated (${max} alerts, ${days} days)`, 'success');
          loadNotificationsPage();
        } catch (e) {}
      } else if (S.currentModalKey === 'led_profile') {
        const val = document.getElementById('modalSelect_led_profile')?.value || 'auto';
        try {
          await fetch('/cgi-bin/hardware_gestures', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'set_led', led_profile: val, led_auto: val === 'auto' })
          });
          S._cachedHwGestures = { ...(S._cachedHwGestures || {}), led_profile: val };
          const disp = document.getElementById('disp_led_profile');
          if (disp) disp.textContent = formatLedProfileLabel(val);
          const autoToggle = document.getElementById('hwLedAutoToggle');
          if (autoToggle) autoToggle.checked = (val === 'auto');
          showToast(`LED profile updated: ${val.toUpperCase()}`, 'success');
          fetchHwGesturesConfig();
        } catch (e) {
          showToast('Error updating LED profile: ' + e.message, 'error');
        }
      } else if (S.currentModalKey === 'led_quiet_hours') {
        const qEn = !!(document.getElementById('modalCheck_led_quiet_en')?.checked);
        const qStart = document.getElementById('modalInput_led_quiet_start')?.value || '23:00';
        const qEnd = document.getElementById('modalInput_led_quiet_end')?.value || '06:00';
        if (qEn && qStart === qEnd) {
          showToast('Start and End time cannot be identical for Quiet Hours', 'error');
          return;
        }
        try {
          const res = await fetch('/cgi-bin/hardware_gestures', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'set_led', led_quiet: { enabled: qEn, start: qStart, end: qEnd } })
          });
          const resp = await res.json();
          if (!res.ok || !resp || resp.status !== 'ok') {
            showToast(resp?.message || 'Failed to save LED Quiet Hours', 'error');
            return;
          }
          showToast(qEn ? `LED Quiet Hours enabled (${qStart} - ${qEnd})` : 'LED Quiet Hours disabled', 'success');
          fetchHwGesturesConfig();
        } catch (e) {
          showToast('Error saving LED Quiet Hours: ' + e.message, 'error');
        }
      } else if (S.currentModalKey === 'reset_press_10s') {
        const val = document.getElementById('modalSelect_reset_press_10s')?.value || 'factory_reset';
        try {
          await fetch('/cgi-bin/hardware_gestures', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'set_gestures', reset_gestures: { press_25s: val, press_10s: val } })
          });
          S._cachedHwGestures = { ...(S._cachedHwGestures || {}), press_25s: val, press_10s: val };
          const disp = document.getElementById('disp_reset_press_10s');
          if (disp) disp.textContent = val === 'reboot' ? 'Reboot Gateway (25s hold)' : 'Factory Reset (25s hold • Cannot be disabled)';
          showToast('25-second reset gesture updated', 'success');
        } catch (e) {}
      } else if (S.currentModalKey === 'reset_single_click' || S.currentModalKey === 'reset_double_click' || S.currentModalKey === 'reset_triple_click') {
        const clickMap = {
          reset_single_click: ['single_click', 'disp_reset_single_click', 'Single-click', 'disabled'],
          reset_double_click: ['double_click', 'disp_reset_double_click', 'Double-click', 'toggle_ap_mode'],
          reset_triple_click: ['triple_click', 'disp_reset_triple_click', 'Triple-click', 'disabled']
        }[S.currentModalKey];
        const [field, dispId, label, defVal] = clickMap;
        const val = document.getElementById(`modalSelect_${S.currentModalKey}`)?.value || defVal;
        try {
          await fetch('/cgi-bin/hardware_gestures', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'set_gestures', reset_gestures: { [field]: val } })
          });
          S._cachedHwGestures = { ...(S._cachedHwGestures || {}), [field]: val };
          const disp = document.getElementById(dispId);
          if (disp) disp.textContent = formatResetGestureLabel(val);
          showToast(`${label} gesture updated`, 'success');
        } catch (e) {}
      } else if (S.currentModalKey === 'dhcp_retention_days') {
        const days = parseInt(document.getElementById('modalSelect_dhcp_retention_days')?.value || '30', 10);
        try {
          await fetch('/cgi-bin/hardware_gestures', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'set_dhcp_retention', retention_days: days })
          });
          const disp = document.getElementById('disp_dhcp_retention_days');
          if (disp) disp.textContent = `${days} Days (${days === 30 ? '1 Month' : Math.round(days/30) + ' Months'}) • Compact Flash Footprint`;
          showToast(`DHCP history retention set to ${days} days`, 'success');
        } catch (e) {}
      } else if (S.currentModalKey === 'auto_reboot_time') {
        const hh = document.getElementById('modalAutoRebootHour')?.value || '04';
        const mm = document.getElementById('modalAutoRebootMin')?.value || '00';
        const chosen = `${hh}:${mm}`;
        const hidden = document.getElementById('autoRebootTime');
        if (hidden) hidden.value = chosen;
        await saveScheduledAutoReboot(true, chosen);
      } else if (S.currentModalKey === 'cf_token_help' || S.currentModalKey === 'cf_quick_qr' || S.currentModalKey === 'v2ray_sub_url' || S.currentModalKey === 'v2ray_sub_add' || S.currentModalKey === 'v2ray_node_export') {
        closeSettingModal();
        return;
      } else if (S.currentModalKey === 'v2ray_ping_url') {
        const pu = (document.getElementById('modalInput_v2ray_ping_url')?.value || 'http://www.gstatic.com/generate_204').trim();
        await saveV2rayConfig({ mode: S._v2rayState.mode || 'off', client: { ...(S._v2rayState.client || {}), ping_test_url: pu } });
      } else if (S.currentModalKey === 'cf_token') {
        let tok = (document.getElementById('modalInput_cf_token')?.value || '').trim().replace(/['"]/g, '');
        if (tok) {
          const m = tok.match(/(?:--token(?:=|\s+)|service\s+install\s+)([A-Za-z0-9+/=._-]+)/i);
          if (m && m[1]) tok = m[1];
          else if (/\s/.test(tok)) tok = tok.split(/\s+/).pop() || tok;
        }
        await saveCloudflareConfig({ mode: 'token', ...(tok ? { token: tok } : (window._cfClearToken ? { clear_token: true } : {})) });
      } else if (S.currentModalKey === 'cf_protocol') {
        const protocol = document.getElementById('modalSelect_cf_protocol')?.value || 'auto';
        await saveCloudflareConfig({ protocol });
      } else if (S.currentModalKey === 'cf_edge_ip') {
        const edge_ip_version = document.getElementById('modalSelect_cf_edge_ip')?.value || '';
        await saveCloudflareConfig({ edge_ip_version });
      } else if (S.currentModalKey === 'cf_quick_target') {
        const quick_target = (document.getElementById('modalInput_cf_quick_target')?.value || 'https://127.0.0.1:443').trim();
        await saveCloudflareConfig({ mode: 'quick', quick_target });
      } else if (S.currentModalKey === 'v2ray_import_uri') {
        const uri = (document.getElementById('modalInput_v2ray_uri')?.value || '').trim();
        if (!uri) { showToast('Paste a V2Ray URI link first', 'error'); return; }
        const ok = await importV2rayUri(uri);
        if (!ok) return;
      } else if (S.currentModalKey === 'v2ray_client_manual') {
        const host = (document.getElementById('modalInput_v2c_host')?.value || '').trim();
        const idVal = (document.getElementById('modalInput_v2c_id')?.value || '').trim();
        if (!host || !idVal) { showToast('Server host and UUID/password are required', 'error'); return; }
        const proto = document.getElementById('modalSelect_v2c_proto')?.value || 'vless';
        const clientPatch = {
          ...(S._v2rayState.client || {}),
          protocol: proto,
          address: host,
          port: parseInt(document.getElementById('modalInput_v2c_port')?.value || '443', 10) || 443,
          id: idVal,
          network: document.getElementById('modalSelect_v2c_net')?.value || 'tcp',
          security: document.getElementById('modalSelect_v2c_sec')?.value || 'none',
          path: (document.getElementById('modalInput_v2c_path')?.value || '/').trim() || '/',
          sni: (document.getElementById('modalInput_v2c_sni')?.value || '').trim()
        };
        await saveV2rayConfig({ mode: 'client', client: clientPatch });
      } else if (S.currentModalKey === 'v2ray_server_cfg') {
        const sPatch = {
          ...(S._v2rayState.server || {}),
          protocol: document.getElementById('modalSelect_v2s_proto')?.value || 'vless',
          port: parseInt(document.getElementById('modalInput_v2s_port')?.value || '8443', 10) || 8443,
          network: document.getElementById('modalSelect_v2s_net')?.value || 'ws',
          path: (document.getElementById('modalInput_v2s_path')?.value || '/maxnet-ws').trim() || '/maxnet-ws',
          host: (document.getElementById('modalInput_v2s_host')?.value || '').trim(),
          remarks: (document.getElementById('modalInput_v2s_remark')?.value || 'MAXNET-Router').trim()
        };
        await saveV2rayConfig({ server: sPatch });
      } else if (S.currentModalKey.startsWith('rem_node_')) {
        const ok = await saveRemNodeFieldModal(S.currentModalKey);
        if (!ok) return;
      }

      closeSettingModal();
    }

export function initSettingsModals() {
  window.addEventListener('load', initDropzoneHandlers);
  S.currentModalKey = null;
  S.networkAutoSaveTimer = null;
  S.isNetworkSaving = false;
  S._settingModalPushed = false;
  window._rebootPending = (localStorage.getItem('maxnet_reboot_pending') === '1');
  window.updateRebootTopbarBadge = updateRebootTopbarBadge;
  window._stagedChanges = window._stagedChanges || new Set();
  window.stageSettingChange = stageSettingChange;
  window.updateStagedChangesTopbar = updateStagedChangesTopbar;
  window.applyStagedChanges = applyStagedChanges;
  window.discardStagedChanges = discardStagedChanges;
  window.markRebootRequired = markRebootRequired;
  window.promptPendingRebootModal = promptPendingRebootModal;
  window.closeRebootRequiredModal = closeRebootRequiredModal;
  window.confirmRebootNow = confirmRebootNow;
}
