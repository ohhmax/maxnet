// MAXNET Router OS — Network, WAN, PPPoE & Gaming
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { apiFetch } from './01-core-auth.js';
import { openSettingPage, resetSettingsScroll } from './02-settings-shell.js';
import { fetchData } from './04-navigation-search.js';
import { closeModalOverlay, openModalOverlay } from './05-topology.js';
import { fetchTopologyLayers, renderTopologyLayersUI } from './07-topology-layers.js';
import { isValidIpv4, openSettingModal, scheduleNetworkAutoSave, setSettingSaveStatus } from './09-settings-modals.js';
import { customConfirm, showToast } from './18-firmware-backup.js';
import { escapeHtml } from './21-wifi-radar-webui.js';
import { applyApModeRestrictions } from './23-opmode-mesh.js';

export function maskToCidr(mask) {
      if (!mask) return '24';
      const map = {
        '255.255.255.0': '24',
        '255.255.252.0': '22',
        '255.255.248.0': '21',
        '255.255.0.0': '16',
        '255.0.0.0': '8'
      };
      return map[mask] || 'custom';
    }

export function cidrToMask(cidr) {
      const map = {
        '24': '255.255.255.0',
        '22': '255.255.252.0',
        '21': '255.255.248.0',
        '16': '255.255.0.0',
        '8': '255.0.0.0'
      };
      return map[cidr] || '255.255.255.0';
    }

export function syncCidrFromMask(mask) {
      const select = document.getElementById('netCidrSelect');
      if (!select) return;
      const trimmed = mask.trim();
      if (['255.255.255.0', '255.255.252.0', '255.255.248.0', '255.255.0.0', '255.0.0.0'].includes(trimmed)) {
        select.value = maskToCidr(trimmed);
      } else {
        select.value = 'custom';
      }
    }

export function syncMaskFromCidr(cidr) {
      const maskInput = document.getElementById('netMask');
      if (!maskInput) return;
      if (cidr !== 'custom') {
        maskInput.value = cidrToMask(cidr);
      }
    }

export function toggleDhcpControls(enabled) {
      const poolRow = document.getElementById('rowDhcpPool');
      if (poolRow) poolRow.classList.toggle('is-row-disabled', !enabled);
    }

export function toggleIpv6Master(enabled, fromUser = false) {
      if (enabled && fromUser) {
        const raEl = document.getElementById('netIpv6RaToggle');
        const dhcpEl = document.getElementById('netIpv6Dhcp6Toggle');
        const wanEl = document.getElementById('netIpv6WanMode');
        if (raEl && !raEl.checked && (!dhcpEl || !dhcpEl.checked)) {
          raEl.checked = true;
        }
        if (dhcpEl && !dhcpEl.checked) {
          dhcpEl.checked = true;
        }
        if (wanEl && wanEl.value === 'disabled') {
          wanEl.value = 'dhcpv6';
          const disp = document.getElementById('disp_ipv6_wan_mode');
          if (disp) disp.textContent = 'DHCPv6-PD & SLAAC (Automatic)';
          if (typeof _syncIpv6WanModeRadioVisuals === 'function') _syncIpv6WanModeRadioVisuals('dhcpv6');
        }
      }
      const rows = ['rowIpv6WanMode', 'rowIpv6Ra', 'rowIpv6Dhcp6', 'rowIpv6Ula', 'rowIpv6Privacy'];
      rows.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('is-row-disabled', !enabled);
      });
      const badge = document.getElementById('badgeIpv6Status');
      if (badge) {
        if (enabled) {
          badge.textContent = 'DUAL-STACK ONLINE';
          badge.className = 'setting-status-badge badge-active';
        } else {
          badge.textContent = 'IPV6 DISABLED';
          badge.className = 'setting-status-badge badge-disabled';
        }
      }
    }

export function setDnsPreset(presetString) {
      const dnsInput = document.getElementById('netDns');
      if (dnsInput) {
        dnsInput.value = presetString;
        dnsInput.style.borderColor = 'var(--mh-emerald)';
      }
    }

export function renderStaticLeases(leases = []) {
      S.cachedStaticLeases = leases;
      const container = document.getElementById('staticLeasesListContainer');
      const badge = document.getElementById('staticLeasesCountBadge');
      if (badge) badge.textContent = `${leases.length} RESERVED`;
      const dispCount = document.getElementById('disp_static_leases_count');
      if (dispCount) dispCount.textContent = `${leases.length} Devices Configured • Permanent DHCP IPv4 reservation`;

      if (!container) return;

      if (!leases || leases.length === 0) {
        container.innerHTML = `<div class="mn-empty-state">No static DHCP leases registered. Tap Add Reservation to create one.</div>`;
        return;
      }

      container.innerHTML = leases.map(l => `
        <div class="setting-row-item">
          <div class="setting-label-col">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="setting-label-bold" style="color:var(--text-main); font-size:12px;">${escapeHtml(l.name || 'Client')}</span>
              <span style="font-size:11px; color:#38bdf8; font-weight:700; font-family:var(--font-mono);">${escapeHtml(l.ip || '')}</span>
            </div>
            <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:11px; color:var(--text-dim);">MAC: ${escapeHtml(l.mac || '')}</span>
          </div>
          <div class="setting-control-col" style="display:flex; align-items:center; gap:6px;">
            <button type="button" class="round-action-btn" title="Edit Reservation" aria-label="Edit Reservation" data-name="${escapeHtml(l.name || '')}" data-mac="${escapeHtml(l.mac || '')}" data-ip="${escapeHtml(l.ip || '')}" onclick="openSettingModal('edit_static_lease', { name: this.dataset.name, mac: this.dataset.mac, ip: this.dataset.ip, old_mac: this.dataset.mac })">
              <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="round-action-btn btn-danger-action" title="Delete Reservation" aria-label="Delete Reservation" data-mac="${escapeHtml(l.mac)}" onclick="delStaticLease(this.dataset.mac)">
              <svg viewBox="0 0 24 24"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      `).join('');
    }

export async function addStaticLeaseFromUI() {
      const nameEl = document.getElementById('newLeaseName');
      const macEl = document.getElementById('newLeaseMac');
      const ipEl = document.getElementById('newLeaseIp');

      const name = (nameEl ? nameEl.value.trim() : '');
      const mac = (macEl ? macEl.value.trim() : '');
      const ip = (ipEl ? ipEl.value.trim() : '');

      if (!mac || !ip) {
        showToast('Please enter both MAC address and IP for the reservation.', 'warning');
        return;
      }

      try {
        const res = await apiFetch('/cgi-bin/network', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'add_lease',
            name: name || 'client',
            mac: mac,
            ip: ip
          })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          if (nameEl) nameEl.value = '';
          if (macEl) macEl.value = '';
          if (ipEl) ipEl.value = '';
          await fetchNetworkConfig();
        } else {
          showToast('Failed to add lease: ' + (data.message || 'Unknown error'), 'error');
        }
      } catch (e) {
        showToast('Error adding lease: ' + e.message, 'error');
      }
    }

export async function delStaticLease(mac) {
      if (!(await customConfirm(`Remove DHCP reservation for MAC ${mac}?`, 'Remove Reservation', 'Remove', true))) return;
      try {
        setSettingSaveStatus('saving', 'Removing reservation...');
        const res = await apiFetch('/cgi-bin/network', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'del_lease',
            mac: mac
          })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          setSettingSaveStatus('saved', 'Reservation Removed');
          await fetchNetworkConfig();
        } else {
          setSettingSaveStatus('error', 'Removal failed');
        }
      } catch (e) {
        setSettingSaveStatus('error', 'Delete error');
        console.error(e);
      }
    }

export async function toggleUsbTethering(enabled) {
      S.usbTetherEnabled = enabled;
      const stateEl = document.getElementById('dispUsbTetherState');
      const badgeEl = document.getElementById('dispUsbTetherBadge');
      if (enabled) {
        if (stateEl) stateEl.textContent = 'State: Active (usb0) • Primary upstream internet gateway over USB';
        if (badgeEl) { badgeEl.className = 'setting-status-badge badge-active'; badgeEl.textContent = '5G SA ONLINE'; }
        showToast('USB Tethering enabled', 'success');
      } else {
        if (stateEl) stateEl.textContent = 'State: Disabled • USB tethering interface usb0 brought down';
        if (badgeEl) { badgeEl.className = 'setting-status-badge badge-disabled'; badgeEl.textContent = 'DISCONNECTED'; }
        showToast('USB Tethering disabled', 'info');
      }
      try {
        const res = await apiFetch('/cgi-bin/device?action=settings_tether&enabled=' + (enabled ? '1' : '0'), { method: 'POST' });
        const data = await res.json().catch(() => null);
        if (!res.ok || (data && data.status === 'error')) {
          throw new Error((data && data.message) || `HTTP ${res.status}`);
        }
      } catch (e) {
        const tog = document.getElementById('usbTetherToggle');
        if (tog) tog.checked = !enabled;
        if (enabled) {
          if (stateEl) stateEl.textContent = 'State: Disabled • USB tethering interface usb0 brought down';
          if (badgeEl) { badgeEl.className = 'setting-status-badge badge-disabled'; badgeEl.textContent = 'DISCONNECTED'; }
        } else {
          if (stateEl) stateEl.textContent = 'State: Active (usb0) • Primary upstream internet gateway over USB';
          if (badgeEl) { badgeEl.className = 'setting-status-badge badge-active'; badgeEl.textContent = '5G SA ONLINE'; }
        }
        showToast('Failed to toggle USB tethering: ' + (e && e.message ? e.message : 'error'), 'error');
      }
    }

export async function toggleUsbTetherDns(enabled) {
      S.usbTetherDnsEnabled = enabled;
      showToast('Tethering DNS Forwarding ' + (enabled ? 'Enabled' : 'Disabled'), 'info');
    }

export async function fetchNetworkConfig() {
      try {
        const res = await apiFetch('/cgi-bin/network');
        const data = await res.json();

        if (data.hostname && document.getElementById('netDeviceHostname')) {
          document.getElementById('netDeviceHostname').value = data.hostname;
          const disp = document.getElementById('disp_device_hostname');
          const hLow = data.hostname.toLowerCase();
          if (disp) disp.textContent = `${data.hostname} • ${hLow}.lan / ${hLow}.local`;
        }
        if (document.getElementById('netCustomMac')) {
          document.getElementById('netCustomMac').value = data.custom_mac || '';
          if (data.hw_mac && document.getElementById('netHwMac')) {
            document.getElementById('netHwMac').value = data.hw_mac;
          }
          const disp = document.getElementById('disp_custom_mac');
          if (disp) {
            disp.textContent = data.custom_mac
              ? `Custom: ${data.custom_mac} • Hardware: ${data.hw_mac || '--'}`
              : `Default: ${data.hw_mac || '--'} • Hardware MAC in use`;
          }
        }
        if (data.lan_ip) {
          if (document.getElementById('netLanIp')) document.getElementById('netLanIp').value = data.lan_ip;
          const disp = document.getElementById('disp_lan_ip');
          if (disp) disp.textContent = data.lan_ip;
        }
        if (data.netmask) {
          if (document.getElementById('netMask')) {
            document.getElementById('netMask').value = data.netmask;
            syncCidrFromMask(data.netmask);
          }
          const disp = document.getElementById('disp_net_mask');
          if (disp) disp.textContent = `${data.netmask} (/${maskToCidr(data.netmask)})`;
        }
        if (data.gateway !== undefined && document.getElementById('netGateway')) {
          document.getElementById('netGateway').value = data.gateway || '';
          const disp = document.getElementById('disp_net_gateway');
          if (disp) disp.textContent = data.gateway ? data.gateway : 'None (Direct br-lan)';
        }
        if (data.mtu && document.getElementById('netMtu')) {
          document.getElementById('netMtu').value = data.mtu;
          const disp = document.getElementById('disp_net_mtu');
          if (disp) disp.textContent = `${data.mtu} bytes`;
        }
        if (document.getElementById('netDns')) document.getElementById('netDns').value = data.dns || '';
        const dispDns = document.getElementById('disp_custom_dns');
        if (dispDns) {
          dispDns.textContent = data.dns ? (data.strict_dns ? `${data.dns} (Strict Only)` : data.dns) : 'ISP / WAN Automatic';
        }
        if (document.getElementById('netStrictDnsToggle')) {
          document.getElementById('netStrictDnsToggle').checked = !!data.strict_dns;
        }
        if (data.dhcp_start && document.getElementById('netDhcpStart')) document.getElementById('netDhcpStart').value = data.dhcp_start;
        if (data.dhcp_limit && document.getElementById('netDhcpLimit')) document.getElementById('netDhcpLimit').value = data.dhcp_limit;
        if (data.dhcp_leasetime && document.getElementById('netDhcpLease')) document.getElementById('netDhcpLease').value = data.dhcp_leasetime;

        if (document.getElementById('netDhcpMasterToggle')) {
          const isDhcpActive = (data.dhcp_ignore !== 1 && data.dhcp_ignore !== '1');
          document.getElementById('netDhcpMasterToggle').checked = isDhcpActive;
          toggleDhcpControls(isDhcpActive);
        }

        const netBadge = document.getElementById('netLanBadge');
        if (netBadge && data.lan_ip) {
          netBadge.textContent = `${data.lan_ip}/${maskToCidr(data.netmask || '255.255.255.0')}`;
        }

        // WAN Status Overview
        if (data.wan) {
          const wanDot = document.getElementById('wanStatusDot');
          const wanProto = document.getElementById('wanProtoBadge');
          const wanIp = document.getElementById('wanIpBadge');
          const wanState = document.getElementById('wanStateBadge');

          if (wanProto) wanProto.textContent = (data.wan.proto || 'DHCP').toUpperCase();
          if (wanIp) wanIp.textContent = data.wan.ip || '--';

          if (data.wan.up) {
            if (wanDot) wanDot.style.background = '#10b981';
            if (wanState) {
              wanState.className = 'toggle-status-badge on';
              wanState.textContent = 'CONNECTED';
            }
          } else {
            if (wanDot) wanDot.style.background = '#71717a';
            if (wanState) {
              wanState.className = 'toggle-status-badge off';
              wanState.textContent = 'DISCONNECTED';
            }
          }
        }

        // Static Leases
        renderStaticLeases(data.static_leases || []);

        // IPv6 Dual-Stack Settings
        if (document.getElementById('netIpv6MasterToggle')) {
          const isIpv6On = data.ipv6_enabled === undefined || data.ipv6_enabled === 1 || data.ipv6_enabled === '1';
          document.getElementById('netIpv6MasterToggle').checked = isIpv6On;
          toggleIpv6Master(isIpv6On);
        }
        if (data.ipv6_wan_mode && document.getElementById('netIpv6WanMode')) {
          document.getElementById('netIpv6WanMode').value = data.ipv6_wan_mode;
          const disp = document.getElementById('disp_ipv6_wan_mode');
          if (disp) {
            const map = {
              auto: 'DHCPv6-PD & SLAAC (Automatic)',
              dhcpv6: 'DHCPv6-PD & SLAAC (Automatic)',
              slaac: 'SLAAC Only (Stateless Autoconfiguration)',
              static: 'Static IPv6 Address',
              disabled: 'Disabled (No WAN IPv6)'
            };
            disp.textContent = map[data.ipv6_wan_mode] || data.ipv6_wan_mode;
          }
        }
        if (document.getElementById('netIpv6RaToggle')) {
          document.getElementById('netIpv6RaToggle').checked = (data.ipv6_ra === undefined || data.ipv6_ra === 1 || data.ipv6_ra === '1');
        }
        if (document.getElementById('netIpv6Dhcp6Toggle')) {
          document.getElementById('netIpv6Dhcp6Toggle').checked = (data.ipv6_dhcp6 === 1 || data.ipv6_dhcp6 === '1');
        }
        if (data.ipv6_ula && document.getElementById('netIpv6Ula')) {
          document.getElementById('netIpv6Ula').value = data.ipv6_ula;
          const disp = document.getElementById('disp_ipv6_ula');
          if (disp) disp.textContent = `${data.ipv6_ula} • Unique local address scope`;
        }
        if (document.getElementById('netIpv6PrivacyToggle')) {
          document.getElementById('netIpv6PrivacyToggle').checked = (data.ipv6_privacy === 1 || data.ipv6_privacy === '1');
        }
        const dispAddrs = document.getElementById('disp_ipv6_addrs');
        if (dispAddrs) {
          const lanAddr = data.ipv6_lan_addr || 'fd00::1/60';
          const wanAddr = data.ipv6_wan_addr || 'None';
          dispAddrs.textContent = `LAN: ${lanAddr} • WAN: ${wanAddr}`;
        }

        // Performance & Hardware Acceleration
        if (document.getElementById('netHwFlowToggle')) {
          document.getElementById('netHwFlowToggle').checked = (data.flow_offloading_hw === undefined || data.flow_offloading_hw === 1 || data.flow_offloading_hw === '1');
        }
        if (document.getElementById('netSwFlowToggle')) {
          document.getElementById('netSwFlowToggle').checked = (data.flow_offloading === undefined || data.flow_offloading === 1 || data.flow_offloading === '1');
        }
        if (document.getElementById('netMssClampToggle')) {
          document.getElementById('netMssClampToggle').checked = (data.mss_clamping === undefined || data.mss_clamping === 1 || data.mss_clamping === '1');
        }
        if (document.getElementById('netDnsRebindToggle')) {
          document.getElementById('netDnsRebindToggle').checked = (data.dns_rebind === undefined || data.dns_rebind === 1 || data.dns_rebind === '1');
        }

        if (typeof loadWanInterfaceConfig === 'function') {
          loadWanInterfaceConfig(data);
        }
        const effectiveRole = data.operation_mode || S._opModeState?.mode || 'router';
        applyApModeRestrictions(effectiveRole, {
          ...(S._opModeState || {}),
          lan_ip: data.lan_ip || S._opModeState?.lan_ip,
          netmask: data.netmask || S._opModeState?.netmask,
          gateway: data.gateway !== undefined ? data.gateway : S._opModeState?.gateway,
          upstream_managed: !!data.upstream_managed
        });
      } catch (e) {
        console.error("fetchNetworkConfig error", e);
      }
    }

export async function saveNetworkSettings() {
      scheduleNetworkAutoSave(50);
    }

export function onWanProtoChange() {
      updateWanInterfaceDisplays();
    }

export function _syncWanProtoRadioVisuals(proto) {
      const map = { dhcp: 'wanProtoBtnDhcp', static: 'wanProtoBtnStatic', pppoe: 'wanProtoBtnPppoe' };
      for (const k in map) {
        const btn = document.getElementById(map[k]);
        if (!btn) continue;
        const active = (k === proto);
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      }
    }

export function setWanProtoSelectorExpanded(expanded) {
      S._wanProtoExpanded = !!expanded;
      const row = document.getElementById('wanProtoToggleRow');
      const wrap = document.getElementById('wanProtoGroupWrap');
      const chev = document.getElementById('wanProtoChevron');
      if (row) row.setAttribute('aria-expanded', S._wanProtoExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._wanProtoExpanded);
      if (chev) chev.style.transform = S._wanProtoExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
    }

export function toggleWanProtoSelector() {
      setWanProtoSelectorExpanded(!S._wanProtoExpanded);
    }

export function selectWanProtoInline(proto) {
      const val = (proto === 'static' || proto === 'pppoe') ? proto : 'dhcp';
      const sel = document.getElementById('wanProtoSelect');
      if (sel) sel.value = val;
      _syncWanProtoRadioVisuals(val);
      updateWanInterfaceDisplays();
      setWanProtoSelectorExpanded(false);
      if (typeof saveWanInterfaceConfig === 'function') saveWanInterfaceConfig();
      if (val === 'pppoe') {
        setTimeout(() => {
          if (typeof openSettingPage === 'function') openSettingPage('acc-pppoe');
        }, 350);
      }
    }

export function _syncIpv6WanModeRadioVisuals(mode) {
      const map = { dhcpv6: 'ipv6ModeBtnDhcpv6', slaac: 'ipv6ModeBtnSlaac', static: 'ipv6ModeBtnStatic', disabled: 'ipv6ModeBtnDisabled' };
      for (const k in map) {
        const btn = document.getElementById(map[k]);
        if (!btn) continue;
        const active = (k === mode);
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      }
    }

export function setIpv6WanModeSelectorExpanded(expanded) {
      S._ipv6WanModeExpanded = !!expanded;
      const row = document.getElementById('rowIpv6WanMode');
      const wrap = document.getElementById('ipv6WanModeGroupWrap');
      if (row) row.setAttribute('aria-expanded', S._ipv6WanModeExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._ipv6WanModeExpanded);
      if (S._ipv6WanModeExpanded) {
        const cur = (document.getElementById('netIpv6WanMode')?.value || 'dhcpv6').toLowerCase();
        _syncIpv6WanModeRadioVisuals(cur);
      }
    }

export function toggleIpv6WanModeSelector() {
      setIpv6WanModeSelectorExpanded(!S._ipv6WanModeExpanded);
    }

export function selectIpv6WanModeInline(mode) {
      const allowed = ['dhcpv6', 'slaac', 'static', 'disabled'];
      const val = allowed.includes(mode) ? mode : 'dhcpv6';
      const el = document.getElementById('netIpv6WanMode');
      if (el) el.value = val;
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
      _syncIpv6WanModeRadioVisuals(val);
      setIpv6WanModeSelectorExpanded(false);
      if (typeof scheduleNetworkAutoSave === 'function') scheduleNetworkAutoSave();
    }

export function updateWanInterfaceDisplays() {
      const proto = (document.getElementById('wanProtoSelect') ? document.getElementById('wanProtoSelect').value : 'dhcp') || 'dhcp';
      _syncWanProtoRadioVisuals(proto);
      const dispProto = document.getElementById('disp_wan_proto');
      if (dispProto) {
        if (proto === 'pppoe') dispProto.textContent = 'PPPoE (Fiber / DSL Dial-up Session)';
        else if (proto === 'static') dispProto.textContent = 'Static IPv4 (Fixed Gateway Address)';
        else dispProto.textContent = 'DHCP Client (Dynamic IPv4 from ISP)';
      }

      const pppoeRow = document.getElementById('pppoeRedirectRow');
      const staticBox = document.getElementById('wanStaticConfigFields');
      if (pppoeRow) pppoeRow.style.display = (proto === 'pppoe') ? 'flex' : 'none';
      if (staticBox) staticBox.style.display = (proto === 'static') ? 'flex' : 'none';

      const sIp = document.getElementById('wanStaticIp') ? document.getElementById('wanStaticIp').value : '';
      const dispSIp = document.getElementById('disp_wan_static_ip');
      if (dispSIp) dispSIp.textContent = sIp ? `${sIp} • Fixed Address` : '192.168.1.2 (Tap to configure)';

      const sMask = document.getElementById('wanStaticNetmask') ? document.getElementById('wanStaticNetmask').value : '';
      const dispSMask = document.getElementById('disp_wan_static_netmask');
      if (dispSMask) dispSMask.textContent = sMask ? `${sMask}` : '255.255.255.0 (/24)';

      const sGw = document.getElementById('wanStaticGateway') ? document.getElementById('wanStaticGateway').value : '';
      const dispSGw = document.getElementById('disp_wan_static_gateway');
      if (dispSGw) dispSGw.textContent = sGw ? `${sGw} • Upstream Gateway` : '192.168.1.1 (Tap to configure)';

      const mac = document.getElementById('wanCustomMacInput') ? document.getElementById('wanCustomMacInput').value : '';
      const dispMac = document.getElementById('disp_wan_custom_mac');
      if (dispMac) dispMac.textContent = mac ? `Custom: ${mac.toLowerCase()} • Hardware override active` : 'Default Hardware MAC in use';

      const wDns = document.getElementById('wanCustomDnsInput') ? document.getElementById('wanCustomDnsInput').value.trim() : '';
      const wStrict = (document.getElementById('wanStrictDnsVal') ? document.getElementById('wanStrictDnsVal').value : '0') === '1';
      const dispWDns = document.getElementById('disp_wan_custom_dns');
      if (dispWDns) dispWDns.textContent = wDns ? (wStrict ? `${wDns} (Strict Only)` : wDns) : 'Automatic from ISP / WAN DHCP';
    }

export async function toggleWanAsLan(enabled) {
      const toggle = document.getElementById('netWanAsLanToggle');
      if (toggle) toggle.checked = enabled;

      updateWanAsLanUI(enabled);

      try {
        if (typeof showToast === 'function') {
          showToast(enabled ? 'Bridging WAN port into LAN switch (br-lan)...' : 'Restoring WAN uplink port...', 'info');
        }
        const res = await apiFetch('/cgi-bin/network', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_wan_as_lan', enabled: enabled })
        });
        const resp = await res.json();
        if (resp.status === 'ok') {
          const nextMode = resp.wan_mode || (enabled ? 'wan_as_lan' : 'standard');
          if (window._topoTree) {
            window._topoTree.wan_mode = nextMode;
            renderTopologyLayersUI(window._topoTree);
          }
          if (typeof showToast === 'function') {
            showToast(enabled ? 'WAN port is now 5th LAN port (br-lan)!' : 'Standard WAN uplink restored!', 'success');
          }
          if (typeof loadWanInterfaceConfig === 'function') loadWanInterfaceConfig();
          if (typeof fetchNetworkConfig === 'function') fetchNetworkConfig();
          if (typeof fetchTopologyLayers === 'function') fetchTopologyLayers();
        } else {
          if (typeof showToast === 'function') {
            showToast('Failed to switch WAN mode: ' + (resp.message || 'Error'), 'error');
          }
          if (toggle) toggle.checked = !enabled;
          updateWanAsLanUI(!enabled);
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast('Network error: ' + err.message, 'error');
        if (toggle) toggle.checked = !enabled;
        updateWanAsLanUI(!enabled);
      }
    }

export function updateWanAsLanUI(enabled) {
      const badge = document.getElementById('badgeWanAsLan');
      if (badge) {
        badge.textContent = enabled ? 'BRIDGED TO LAN' : 'STANDALONE WAN';
        badge.className = 'card-badge ' + (enabled ? 'sky' : 'gray');
      }
      const netSub = document.getElementById('disp_net_wan_as_lan_sub');
      if (netSub) {
        const lanIp = (document.getElementById('netLanIp')?.value || window._lastDataCache?.network?.lan_ip || '').trim();
        const lanMask = (document.getElementById('netMask')?.value || window._lastDataCache?.network?.netmask || '255.255.255.0').trim();
        const cidrLbl = lanIp ? `${lanIp}/${maskToCidr(lanMask)}` : 'br-lan';
        netSub.textContent = enabled
          ? `WAN port is bridged into br-lan (${cidrLbl}) as 5th switch port. WAN uplink routing disabled.`
          : 'Convert physical WAN port into a 5th Gigabit LAN switch port (bridged into br-lan). Default: Disabled (WAN Uplink).';
      }
      const protoBox = document.getElementById('wanProtocolSection');
      if (protoBox) {
        protoBox.style.opacity = enabled ? '0.4' : '1';
        protoBox.style.pointerEvents = enabled ? 'none' : 'auto';
      }
      const ethWanState = document.getElementById('ifaceEthWanState');
      if (ethWanState && enabled) {
        ethWanState.textContent = 'Bridged (LAN 5)';
      }
    }

export function switchNetSubTab(tab) {
      const t = (tab === 'ipv6' || tab === 'more') ? tab : 'ipv4';
      window._netSubTab = t;
      const panes = {
        ipv4: document.getElementById('netTabPaneIpv4'),
        ipv6: document.getElementById('netTabPaneIpv6'),
        more: document.getElementById('netTabPaneMore')
      };
      for (const k in panes) {
        if (panes[k]) panes[k].style.display = (k === t) ? 'flex' : 'none';
      }
      const tabsEl = document.getElementById('netViewTabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('.tr-view-tab').forEach(btn => {
          const active = btn.getAttribute('data-net-tab') === t;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      }
      if (typeof resetSettingsScroll === 'function') resetSettingsScroll();
    }

export async function loadWanInterfaceConfig(preloadedData) {
      try {
        const data = preloadedData || await (await apiFetch('/cgi-bin/network')).json();
        const wan = data.wan || {};

        const isWanAsLan = !!(data.wan_as_lan || (data.wan && data.wan.as_lan));
        const toggle = document.getElementById('netWanAsLanToggle');
        if (toggle) toggle.checked = isWanAsLan;
        updateWanAsLanUI(isWanAsLan);

        if (document.getElementById('wanProtoSelect')) {
          document.getElementById('wanProtoSelect').value = wan.proto || 'dhcp';
        }
        if (document.getElementById('wanPppoeUser')) {
          document.getElementById('wanPppoeUser').value = wan.username || '';
        }
        if (document.getElementById('wanPppoePass')) {
          document.getElementById('wanPppoePass').value = wan.password || '';
        }
        if (document.getElementById('wanPppoeService')) {
          document.getElementById('wanPppoeService').value = wan.service || '';
        }
        if (document.getElementById('wanPppoeMtu')) {
          document.getElementById('wanPppoeMtu').value = wan.mtu || 1492;
        }
        if (document.getElementById('wanCustomMacInput')) {
          document.getElementById('wanCustomMacInput').value = wan.custom_mac || '';
        }
        if (document.getElementById('wanCustomDnsInput')) {
          document.getElementById('wanCustomDnsInput').value = wan.dns || '';
        }
        if (document.getElementById('wanStrictDnsVal')) {
          const isStrict = (wan.peerdns === 0 || wan.peerdns === '0');
          document.getElementById('wanStrictDnsVal').value = isStrict ? '1' : '0';
        }
        if (wan.ip && document.getElementById('wanStaticIp') && !document.getElementById('wanStaticIp').value) {
          document.getElementById('wanStaticIp').value = wan.ip;
        }
        if (wan.netmask && document.getElementById('wanStaticNetmask')) {
          document.getElementById('wanStaticNetmask').value = wan.netmask;
        }
        if (wan.gateway && document.getElementById('wanStaticGateway')) {
          document.getElementById('wanStaticGateway').value = wan.gateway;
        }

        updateWanInterfaceDisplays();

        const wanBadge = document.getElementById('wanStatusBadge');
        if (wanBadge) {
          const isUp = wan.up || (wan.ip && wan.ip !== '0.0.0.0');
          wanBadge.textContent = isUp ? `${(wan.proto || 'DHCP').toUpperCase()} ACTIVE` : 'DISCONNECTED';
          wanBadge.className = 'card-badge ' + (isUp ? 'emerald' : 'gray');
        }

        if (data.interfaces && Array.isArray(data.interfaces)) {
          const usb = data.interfaces.find(i => i.id === 'usb0' || i.device === 'usb0' || i.ifname === 'usb0' || i.name === 'usb0');
          if (usb && document.getElementById('ifaceUsbIp')) {
            document.getElementById('ifaceUsbIp').textContent = usb.ip || '--';
          }
          const ethWan = data.interfaces.find(i => i.id === 'wan' || i.device === 'wan' || i.name === 'wan' || i.ifname === 'eth0');
          if (ethWan && document.getElementById('ifaceEthWanState')) {
            document.getElementById('ifaceEthWanState').textContent = ethWan.up ? (ethWan.ip || 'Connected') : 'Link Down / Ready';
          }
        }
      } catch (e) {
        console.error('loadWanInterfaceConfig error:', e);
      }
    }

export async function saveWanInterfaceConfig() {
      const proto = document.getElementById('wanProtoSelect') ? document.getElementById('wanProtoSelect').value : 'dhcp';
      const username = (document.getElementById('wanPppoeUser')?.value || '').trim();
      const password = document.getElementById('wanPppoePass')?.value || '';
      const service = (document.getElementById('wanPppoeService')?.value || '').trim();
      const mtu = parseInt(document.getElementById('wanPppoeMtu')?.value, 10) || 1492;
      const custom_mac = (document.getElementById('wanCustomMacInput')?.value || '').trim();
      const ip = (document.getElementById('wanStaticIp')?.value || '').trim();
      const netmask = (document.getElementById('wanStaticNetmask')?.value || '255.255.255.0').trim();
      const gateway = (document.getElementById('wanStaticGateway')?.value || '').trim();
      const dns = (document.getElementById('wanCustomDnsInput')?.value || '').trim();
      const strict_dns = (document.getElementById('wanStrictDnsVal')?.value || '0') === '1';

      if (custom_mac && !/^([0-9a-fA-F]{2}[:\-]){5}[0-9a-fA-F]{2}$/.test(custom_mac)) {
        showToast('Invalid MAC address format (XX:XX:XX:XX:XX:XX)', 'error');
        return;
      }

      try {
        const dnsEl = document.getElementById('netDns');
        const strictEl = document.getElementById('netStrictDnsToggle');
        const wanDnsEl = document.getElementById('wanCustomDnsInput');
        if (strictEl && strictEl.checked && !(dnsEl && dnsEl.value.trim()) && !(wanDnsEl && wanDnsEl.value.trim())) {
          strictEl.checked = false;
          if (typeof showToast === 'function') showToast('Configure custom LAN or WAN DNS servers before enabling Strict Custom DNS.', 'warning');
          S.isNetworkSaving = false;
          setSettingSaveStatus('idle', '');
          return null;
        }
        const payload = {
          action: 'set_wan',
          proto,
          username,
          password,
          service,
          mtu,
          custom_mac,
          ip,
          netmask,
          gateway,
          dns,
          strict_dns: strict_dns ? 1 : 0,
          peerdns: strict_dns ? 0 : 1
        };
        const res = await apiFetch('/cgi-bin/network', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const resp = await res.json();
        if (resp.status === 'ok') {
          if (typeof showToast === 'function') showToast('WAN Interface configuration applied successfully!', 'success');
          loadWanInterfaceConfig();
          if (typeof fetchData === 'function') fetchData();
        } else {
          if (typeof showToast === 'function') showToast('Failed to apply WAN config: ' + (resp.message || resp.error || 'Unknown error'), 'error');
        }
      } catch (err) {
        if (typeof showToast === 'function') showToast('Error saving WAN interface: ' + err.message, 'error');
      }
    }

export function cloneCurrentPcMac() {
      cloneCurrentPcMacToModal();
      if (document.getElementById('wanCustomMacInput') && document.getElementById('modalInput_wan_custom_mac')) {
        document.getElementById('wanCustomMacInput').value = document.getElementById('modalInput_wan_custom_mac').value;
        updateWanInterfaceDisplays();
      }
    }

export function cloneCurrentPcMacToModal() {
      const cache = window._lastDataCache || {};
      const clients = Array.isArray(cache.clients) ? cache.clients : [];
      let detectedMac = '';
      for (const c of clients) {
        if (c.connected && !c.is_self && c.mac) {
          detectedMac = c.mac;
          break;
        }
      }
      const inp = document.getElementById('modalInput_wan_custom_mac');
      if (inp) {
        inp.value = (detectedMac && detectedMac !== '--') ? detectedMac : '';
        if (typeof showToast === 'function') showToast('Cloned MAC: ' + inp.value, 'info');
      }
    }

export function generateRandomWanMacInModal() {
      const hex = '0123456789ABCDEF';
      let mac = '02';
      for (let i = 1; i < 6; i++) {
        mac += ':' + hex[Math.floor(Math.random() * 16)] + hex[Math.floor(Math.random() * 16)];
      }
      const inp = document.getElementById('modalInput_wan_custom_mac');
      if (inp) inp.value = mac.toLowerCase();
    }

export function resetWanMacToDefault() {
      const macInput = document.getElementById('wanCustomMacInput');
      if (macInput) {
        macInput.value = '';
        updateWanInterfaceDisplays();
        if (typeof showToast === 'function') showToast('Custom MAC cleared. Hardware default will be used.', 'info');
      }
    }

export function renderPppoeSubscribers() {
      const container = document.getElementById('pppoeSubscribersList');
      if (!container) return;
      const users = window._cachedPppoeData?.server?.users || [];
      if (!users.length) {
        container.innerHTML = '<div class="setting-row-item"><div class="setting-label-col"><span class="setting-label-sub">No subscriber accounts configured.</span></div></div>';
        return;
      }
      container.innerHTML = users.map((user, index) => {
        const isEn = user.enabled !== false;
        const ipTxt = user.ip && user.ip !== '*' ? user.ip : 'Auto Pool';
        const authTxt = user.auth === 'chap' ? 'CHAP' : (user.auth === 'pap' ? 'PAP' : 'CHAP+PAP');
        const spdTxt = (Number(user.down_mbps) > 0 || Number(user.up_mbps) > 0)
          ? ` &bull; ${Number(user.down_mbps) || '\u221e'}\u2193/${Number(user.up_mbps) || '\u221e'}\u2191 Mbps`
          : '';
        const expTxt = user.expiry ? ` &bull; Exp: ${escapeHtml(user.expiry)}` : '';
        const planBadge = user.plan ? ` <span class="mn-pill mn-pill-neutral" style="font-size:9.5px;">${escapeHtml(user.plan)}</span>` : '';
        const noteLine = user.note ? `<span class="setting-label-sub" style="font-size:10.5px; opacity:0.85;">${escapeHtml(user.note)}</span>` : '';
        return `
          <div class="setting-row-item pppoe-subscriber-row">
            <div class="setting-label-col pppoe-subscriber-details">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span class="setting-label-bold">${escapeHtml(user.user || 'Subscriber')}</span>
                <span class="mn-pill ${isEn ? 'mn-pill-good' : 'mn-pill-warn'}" style="font-size:9.5px;">${isEn ? 'Active' : 'Disabled'}</span>
                ${planBadge}
              </div>
              <span class="setting-label-sub">IP: ${escapeHtml(ipTxt)} &bull; ${authTxt}${spdTxt}${expTxt}</span>
              ${noteLine}
              <span class="setting-label-sub pppoe-subscriber-password">Password: <code id="pppoeSubscriberPassword_${index}" data-revealed="false">••••••••</code>
                <button type="button" class="pppoe-password-reveal" onclick="togglePppoeSubscriberPassword(${index}, this)" title="Show password" aria-label="Show password">
                  <svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
              </span>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
              <button type="button" class="round-action-btn" data-user="${escapeHtml(user.user || '')}" onclick="openEditPppoeUserModal(this.dataset.user)" title="Edit ${escapeHtml(user.user || 'subscriber')}" aria-label="Edit ${escapeHtml(user.user || 'subscriber')}">
                <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="round-action-btn btn-danger-action pppoe-subscriber-delete" data-user="${escapeHtml(user.user || '')}" onclick="deletePppoeUser(this.dataset.user)" title="Delete ${escapeHtml(user.user || 'subscriber')}" aria-label="Delete ${escapeHtml(user.user || 'subscriber')}">
                <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

export function openEditPppoeUserModal(username) {
      const users = window._cachedPppoeData?.server?.users || [];
      const u = users.find(x => x && x.user === username);
      if (!u) return;
      window._editingPppoeUser = u;
      openSettingModal('pppoe_user_edit');
    }

export function togglePppoeSubscriberPassword(index, button) {
      const user = window._cachedPppoeData?.server?.users?.[index];
      const output = document.getElementById(`pppoeSubscriberPassword_${index}`);
      if (!user || !output) return;
      const reveal = output.dataset.revealed !== 'true';
      output.textContent = reveal ? (user.password === undefined ? '(unavailable)' : (user.password || '(empty)')) : '••••••••';
      output.dataset.revealed = reveal ? 'true' : 'false';
      if (button) {
        button.title = reveal ? 'Hide password' : 'Show password';
        button.setAttribute('aria-label', button.title);
      }
    }

export function togglePppoePasswordInput(inputId, button) {
      const input = document.getElementById(inputId);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      if (button) {
        button.title = show ? 'Hide password' : 'Show password';
        button.setAttribute('aria-label', button.title);
        button.innerHTML = show
          ? '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
          : '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
      }
    }

export function getPppoeMaskDots(len) {
      const n = Math.max(6, Math.min(24, Number(len) || 8));
      return '•'.repeat(n);
    }

export function handlePppoeMaskedPassFocus(input) {
      if (!input || input.dataset.isMasked !== '1') return;
      requestAnimationFrame(() => {
        try { if (input.dataset.isMasked === '1') input.select(); } catch (e) {}
      });
    }

export function handlePppoeMaskedPassBlur(input) {
      if (!input || input.type !== 'password') return;
      if (!input.value && input.dataset.hasSaved === '1') {
        const len = window._cachedPppoeData?.client?.password_length;
        input.value = getPppoeMaskDots(len);
        input.dataset.isMasked = '1';
      }
    }

export async function togglePppoeClientPasswordReveal(button, inputId = 'pppoeInlinePass') {
      const input = document.getElementById(inputId);
      if (!input) return;
      const needsFetch = input.type === 'password' && input.dataset.hasSaved === '1' && (!input.value || input.dataset.isMasked === '1');
      if (needsFetch) {
        try {
          const res = await apiFetch('/cgi-bin/pppoe?action=get_client_pass', { method: 'POST' });
          const data = await res.json();
          if (data && data.status === 'ok' && typeof data.password === 'string') {
            input.value = data.password;
            input.dataset.hasSaved = '0';
            input.dataset.isMasked = '0';
          }
        } catch (e) {
          if (typeof showToast === 'function') showToast('Unable to load saved password', 'warning');
          return;
        }
      }
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      if (button) {
        button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        button.innerHTML = show
          ? '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
          : '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
      }
    }

export function setPppoeCredsExpanded(expanded) {
      S._pppoeCredsExpanded = !!expanded;
      const row = document.getElementById('pppoeCredsToggleRow');
      const wrap = document.getElementById('pppoeCredsGroupWrap');
      if (row) row.setAttribute('aria-expanded', S._pppoeCredsExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._pppoeCredsExpanded);
    }

export function togglePppoeCredsSelector() {
      setPppoeCredsExpanded(!S._pppoeCredsExpanded);
    }

export async function savePppoeClientCredsInline(btn) {
      const u = (document.getElementById('pppoeInlineUser')?.value || '').trim();
      const passEl = document.getElementById('pppoeInlinePass');
      const p = (passEl && passEl.dataset.isMasked === '1') ? '' : (passEl?.value || '');
      if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
      try {
        await savePppoeClientCreds(u, p);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
      }
    }

export function formatPppoePortsSummary(ifaces, portsMeta) {
      const list = Array.isArray(ifaces) && ifaces.length ? ifaces : ['br-lan'];
      const map = {};
      (portsMeta || []).forEach(p => { map[p.name] = p.label; });
      return list.map(n => map[n] || (n === 'br-lan' ? 'All LAN & Wi-Fi (br-lan)' : n.toUpperCase())).join(', ');
    }

export function pppoeNetmaskToCidr(mask) {
      if (mask === '255.0.0.0') return '/8';
      if (mask === '255.255.0.0') return '/16';
      if (mask === '255.255.255.0') return '/24';
      return '';
    }

export function onPppoeSrvPortChange(chk) {
      if (!chk || !chk.checked) return;
      const allBoxes = Array.from(document.querySelectorAll('.pppoe-srv-port-chk'));
      if (chk.value === 'br-lan') {
        allBoxes.forEach(b => { if (b.value !== 'br-lan') b.checked = false; });
      } else {
        allBoxes.forEach(b => { if (b.value === 'br-lan') b.checked = false; });
      }
    }

export function applyPppoeServerPreset(kind) {
      const presets = {
        isp16: { ip: '172.24.0.1', mask: '255.255.0.0', start: '172.24.0.10', end: '172.24.1.254', dns1: '172.24.0.1', dns2: '1.1.1.1', max: 128 },
        isp24: { ip: '172.24.0.1', mask: '255.255.255.0', start: '172.24.0.10', end: '172.24.0.250', dns1: '172.24.0.1', dns2: '1.1.1.1', max: 64 },
        cgnat: { ip: '100.64.0.1', mask: '255.255.0.0', start: '100.64.0.10', end: '100.64.1.254', dns1: '100.64.0.1', dns2: '1.1.1.1', max: 128 }
      };
      const p = presets[kind] || presets.isp16;
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      setVal('modalInput_pppoe_srv_ip', p.ip);
      setVal('modalInput_pppoe_srv_mask', p.mask);
      setVal('modalInput_pppoe_srv_start', p.start);
      setVal('modalInput_pppoe_srv_end', p.end);
      setVal('modalInput_pppoe_srv_dns1', p.dns1);
      setVal('modalInput_pppoe_srv_dns2', p.dns2);
      setVal('modalInput_pppoe_srv_max', String(p.max));
    }

export function setPppoeModeSelectorExpanded(expanded) {
      S._pppoeModeExpanded = !!expanded;
      const row = document.getElementById('pppoeModeToggleRow');
      const wrap = document.getElementById('pppoeModeGroupWrap');
      if (row) row.setAttribute('aria-expanded', S._pppoeModeExpanded ? 'true' : 'false');
      if (wrap) wrap.classList.toggle('is-open', S._pppoeModeExpanded);
    }

export function togglePppoeModeSelector() {
      setPppoeModeSelectorExpanded(!S._pppoeModeExpanded);
    }

export function selectPppoeUiMode(mode, collapse = true) {
      const m = (mode === 'server') ? 'server' : 'client';
      window._pppoeUiMode = m;
      const cliWrap = document.getElementById('pppoeClientSectionWrap');
      const srvWrap = document.getElementById('pppoeServerSectionWrap');
      if (cliWrap) cliWrap.style.display = (m === 'client') ? 'flex' : 'none';
      if (srvWrap) srvWrap.style.display = (m === 'server') ? 'flex' : 'none';
      const subEl = document.getElementById('pppoeModeValSub');
      const icoEl = document.getElementById('pppoeModeIcon');
      if (subEl) subEl.textContent = m === 'server' ? 'Server \u00B7 LAN Access Concentrator' : 'Client \u00B7 ISP Broadband Dialer';
      if (icoEl) icoEl.style.color = m === 'server' ? '#8b5cf6' : '#06b6d4';
      const btnC = document.getElementById('pppoeModeBtnClient');
      const btnS = document.getElementById('pppoeModeBtnServer');
      if (btnC) { btnC.classList.toggle('active', m === 'client'); btnC.setAttribute('aria-checked', m === 'client' ? 'true' : 'false'); }
      if (btnS) { btnS.classList.toggle('active', m === 'server'); btnS.setAttribute('aria-checked', m === 'server' ? 'true' : 'false'); }
      if (collapse) setPppoeModeSelectorExpanded(false);
    }

export function setGamingProfileExpanded(expanded) {
      const row = document.getElementById('gamingProfileToggleRow');
      const wrap = document.getElementById('gamingProfileGroupWrap');
      const chev = document.getElementById('gamingProfileChevron');
      const open = !!expanded;
      if (wrap) wrap.classList.toggle('is-open', open);
      if (chev) chev.classList.toggle('is-open', open);
      if (row) row.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

export function toggleGamingProfileSelector() {
      const wrap = document.getElementById('gamingProfileGroupWrap');
      setGamingProfileExpanded(!(wrap && wrap.classList.contains('is-open')));
    }

export function syncGamingProfileUI(profile) {
      const p = S.GS_PROFILE_LABELS[profile] ? profile : 'balanced';
      S._gsCurrentProfile = p;
      const subEl = document.getElementById('gsProfileValSub');
      if (subEl) subEl.textContent = S.GS_PROFILE_LABELS[p];
      Object.keys(S.GS_PROFILE_BTNS).forEach(k => {
        const btn = document.getElementById(S.GS_PROFILE_BTNS[k]);
        if (!btn) return;
        const active = k === p;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      });
    }

export function _gsGradeClass(grade) {
      const g = String(grade || '').toLowerCase();
      if (g === 'great') return 'is-great';
      if (g === 'good') return 'is-good';
      if (g === 'average') return 'is-average';
      if (g === 'poor') return 'is-poor';
      if (g === 'bad') return 'is-bad';
      return 'is-idle';
    }

export function _gsScoreToGrade(score) {
      if (score >= 85) return 'Great';
      if (score >= 70) return 'Good';
      if (score >= 50) return 'Average';
      if (score >= 30) return 'Poor';
      return 'Bad';
    }

export function _gsSetMetric(id, text) {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    }

export function renderGamingTestCard(res) {
      const btn = document.getElementById('btnRunGamingTest');
      const overallEl = document.getElementById('gsOverallGrade');
      const scoreEl = document.getElementById('gsOverallScore');
      const hintEl = document.getElementById('gsTestHint');
      const pills = {
        gaming: document.getElementById('gsGradeGaming'),
        live_streaming: document.getElementById('gsGradeLive'),
        video_streaming: document.getElementById('gsGradeVideo'),
        video_calls: document.getElementById('gsGradeVideoCalls'),
        voice_calls: document.getElementById('gsGradeVoiceCalls')
      };

      if (!res || (!res.overall && !res.gaming)) {
        if (btn) btn.className = 'gs-round-btn is-idle';
        if (overallEl) { overallEl.className = 'gs-overall-grade is-idle'; overallEl.textContent = 'TEST'; }
        if (scoreEl) scoreEl.textContent = 'Tap to run';
        if (hintEl) hintEl.textContent = 'Run a 6–8s test for gaming, streaming & calls';
        _gsSetMetric('gsValPing', '--');
        _gsSetMetric('gsValJitter', '--');
        _gsSetMetric('gsValLoss', '--');
        _gsSetMetric('gsValBB', '--');
        _gsSetMetric('gsValDown', '--');
        _gsSetMetric('gsValUp', '--');
        Object.values(pills).forEach(el => {
          if (!el) return;
          el.className = 'gs-grade-pill is-idle';
          el.textContent = '--';
        });
        return;
      }

      const overallScore = res.overall && res.overall.score != null ? Number(res.overall.score) : 0;
      const overallGrade = (res.overall && res.overall.grade) || _gsScoreToGrade(overallScore);
      const gCls = _gsGradeClass(overallGrade);

      if (btn) btn.className = 'gs-round-btn ' + gCls;
      if (overallEl) {
        overallEl.className = 'gs-overall-grade ' + gCls;
        overallEl.textContent = overallGrade;
      }
      if (scoreEl) scoreEl.textContent = `${overallScore}/100`;
      if (hintEl) hintEl.textContent = 'Tap circle to re-test';

      _gsSetMetric('gsValPing', res.idle_ms != null ? `${Number(res.idle_ms).toFixed(0)} ms` : '--');
      _gsSetMetric('gsValJitter', res.jitter_ms != null ? `${Number(res.jitter_ms).toFixed(1)} ms` : '--');
      _gsSetMetric('gsValLoss', res.loss_pct != null ? `${Number(res.loss_pct).toFixed(0)}%` : '--');
      _gsSetMetric('gsValBB', res.bufferbloat_ms != null ? `+${Number(res.bufferbloat_ms).toFixed(0)} ms` : '--');
      _gsSetMetric('gsValDown', res.download_mbps != null ? `${Number(res.download_mbps).toFixed(1)} Mbps` : '--');
      _gsSetMetric('gsValUp', res.upload_mbps != null ? `${Number(res.upload_mbps).toFixed(1)} Mbps` : '--');

      // Fallback voice_calls rating if reading an older cached result before backend upgrade
      let voiceRow = res.voice_calls;
      if (!voiceRow && res.idle_ms != null) {
        let vc = 100;
        const jit = Number(res.jitter_ms || 0), loss = Number(res.loss_pct || 0), ping = Number(res.idle_ms || 0), bb = Number(res.bufferbloat_ms || 0);
        if (jit > 6) vc -= (jit - 6) * 2.2;
        vc -= loss * 14;
        if (ping > 80) vc -= (ping - 80) * 0.35;
        if (bb > 20) vc -= (bb - 20) * 0.25;
        vc = Math.max(0, Math.min(100, Math.round(vc)));
        voiceRow = { score: vc, grade: _gsScoreToGrade(vc) };
      }

      const rowMap = {
        gaming: res.gaming,
        live_streaming: res.live_streaming,
        video_streaming: res.video_streaming,
        video_calls: res.video_calls,
        voice_calls: voiceRow
      };
      Object.keys(pills).forEach(k => {
        const el = pills[k];
        const row = rowMap[k];
        if (!el || !row) return;
        el.className = 'gs-grade-pill ' + _gsGradeClass(row.grade);
        el.textContent = row.grade;
      });
    }

export function applyGamingStateToUI(data) {
      if (!data || !data.config) return;
      const cfg = data.config;
      const rt = data.runtime || {};

      syncGamingProfileUI(cfg.profile || 'balanced');

      const mapBool = {
        gameMasterToggle: cfg.enabled,
        gameBbloatToggle: cfg.bufferbloat_guard,
        gameCakeToggle: cfg.cake_enabled,
        gameQosToggle: cfg.dscp_priority,
        gameUdpToggle: cfg.udp_keepalive,
        gameTcpToggle: cfg.tcp_bbr,
        gameTfoToggle: cfg.tcp_fastopen,
        gameEcnToggle: cfg.tcp_ecn,
        gameRpsToggle: cfg.rps_steering
      };
      Object.keys(mapBool).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = !!mapBool[id];
      });

      const capWrap = document.getElementById('gsCakeCapWrap');
      if (capWrap) capWrap.style.display = cfg.cake_enabled ? 'block' : 'none';
      const upInp = document.getElementById('gsUpMbpsInput');
      const downInp = document.getElementById('gsDownMbpsInput');
      if (upInp && document.activeElement !== upInp) upInp.value = Number(cfg.up_mbps || 0);
      if (downInp && document.activeElement !== downInp) downInp.value = Number(cfg.down_mbps || 0);

      const qdiscSub = document.getElementById('gsQdiscSub');
      if (qdiscSub) {
        const q = rt.qdisc || 'fq_codel';
        qdiscSub.textContent = rt.wan_iface ? `Active on ${rt.wan_iface}: ${q}` : `Active queue: ${q}`;
      }
      const cakeSub = document.getElementById('gsCakeSub');
      if (cakeSub) {
        if (rt.has_cake === false) {
          cakeSub.textContent = 'sch_cake module not installed (falls back to fq_codel)';
        } else if (cfg.cake_enabled && Number(cfg.up_mbps || 0) > 0) {
          cakeSub.textContent = `Active upload cap: ${cfg.up_mbps} Mbps (${cfg.profile === 'video' ? 'besteffort' : 'diffserv4'})`;
        } else {
          cakeSub.textContent = 'Optional upload cap for true bufferbloat control';
        }
      }
      const dscpSub = document.getElementById('gsDscpSub');
      if (dscpSub) {
        dscpSub.textContent = rt.dscp_active
          ? 'Active \u00B7 Calls (EF), Gaming UDP (CS5), RTMP/SRT (AF41)'
          : 'Marks calls (EF), gaming UDP (CS5) & RTMP/SRT (AF41)';
      }
      const udpSub = document.getElementById('gsUdpSub');
      if (udpSub && rt.udp_timeout) {
        udpSub.textContent = `NAT timeout: ${rt.udp_timeout}s idle / ${rt.udp_stream_timeout || 240}s stream`;
      }
      const bbrSub = document.getElementById('gsBbrSub');
      if (bbrSub) {
        bbrSub.textContent = rt.tcp_cc
          ? `Active TCP congestion control: ${rt.tcp_cc.toUpperCase()}`
          : 'Higher throughput & lower latency than CUBIC on lossy links';
      }
      const rpsSub = document.getElementById('gsRpsSub');
      if (rpsSub && rt.cpu_cores) {
        rpsSub.textContent = `Distributes packet processing across ${rt.cpu_cores} CPU cores`;
      }

      if (data.last_test !== undefined) {
        renderGamingTestCard(data.last_test);
      }
    }

export async function loadGamingSettings() {
      try {
        const res = await apiFetch('/cgi-bin/gaming?action=get');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.status === 'ok') applyGamingStateToUI(data);
      } catch (e) {
        console.warn('loadGamingSettings error:', e);
      }
    }

export async function saveGamingSetting(key, value) {
      if (key === 'cake_enabled') {
        const capWrap = document.getElementById('gsCakeCapWrap');
        if (capWrap) capWrap.style.display = value ? 'block' : 'none';
      }
      try {
        const body = {};
        body[key] = value;
        const res = await apiFetch('/cgi-bin/gaming?action=save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          applyGamingStateToUI(data);
          if (typeof showToast === 'function') showToast('Gaming & Streaming updated', 'success');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Failed to save setting: ' + e.message, 'error');
      }
    }

export async function selectGamingProfile(profile) {
      syncGamingProfileUI(profile);
      setGamingProfileExpanded(false);
      await saveGamingSetting('profile', profile);
    }

export async function saveGamingCakeCap(btn) {
      const upInp = document.getElementById('gsUpMbpsInput');
      const downInp = document.getElementById('gsDownMbpsInput');
      const up = Math.max(0, parseInt((upInp && upInp.value) || '0', 10) || 0);
      const down = Math.max(0, parseInt((downInp && downInp.value) || '0', 10) || 0);
      const origTxt = btn ? btn.textContent : 'Apply';
      if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
      try {
        const res = await apiFetch('/cgi-bin/gaming?action=save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cake_enabled: true, up_mbps: up, down_mbps: down })
        });
        const data = await res.json();
        if (data && data.status === 'ok') {
          applyGamingStateToUI(data);
          if (typeof showToast === 'function') showToast(up > 0 ? `CAKE upload cap set to ${up} Mbps` : 'CAKE saved (0 = fq_codel fallback)', 'success');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Failed to apply CAKE cap: ' + e.message, 'error');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = origTxt; }
      }
    }

function _renderGsLiveChart(pts) {
      const svg = document.getElementById('gsLiveChartSvg');
      if (!svg) return;
      const W = 380, H = 112, padT = 8, padB = 10, plotH = H - padT - padB;
      if (!pts || !pts.length) {
        svg.innerHTML = `<line x1="0" y1="${padT}" x2="${W}" y2="${padT}" stroke="var(--border-sub)" stroke-dasharray="3 3"/><line x1="0" y1="${padT + plotH / 2}" x2="${W}" y2="${padT + plotH / 2}" stroke="var(--border-sub)" stroke-dasharray="3 3"/><line x1="0" y1="${H - padB}" x2="${W}" y2="${H - padB}" stroke="var(--border-sub)"/>`;
        return;
      }
      const maxX = Math.max(2, pts.length - 1);
      const xOf = (i) => (i / maxX) * W;
      const maxSpd = Math.max(10, ...pts.map(p => Math.max(p.dl || 0, p.ul || 0))) * 1.15;
      const maxPing = Math.max(20, ...pts.map(p => p.ping || 0)) * 1.2;
      const ySpd = (v) => padT + plotH - (Math.max(0, Math.min(maxSpd, v)) / maxSpd) * plotH;
      const yPing = (v) => padT + plotH - (Math.max(0, Math.min(maxPing, v)) / maxPing) * plotH;
      let out = `<line x1="0" y1="${padT}" x2="${W}" y2="${padT}" stroke="var(--border-sub)" stroke-dasharray="3 3"/><line x1="0" y1="${padT + plotH / 2}" x2="${W}" y2="${padT + plotH / 2}" stroke="var(--border-sub)" stroke-dasharray="3 3"/><line x1="0" y1="${H - padB}" x2="${W}" y2="${H - padB}" stroke="var(--border-sub)"/>`;
      const draw = (k, col, yFn, fill) => {
        const coords = [];
        pts.forEach((p, i) => { if (p[k] != null && Number.isFinite(p[k])) coords.push([xOf(i), yFn(p[k])]); });
        if (coords.length === 1) {
          out += `<circle cx="${coords[0][0].toFixed(1)}" cy="${coords[0][1].toFixed(1)}" r="3" fill="${col}"/>`;
          return;
        }
        if (coords.length < 2) return;
        const ls = coords.map(c => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
        if (fill) out += `<path d="M ${coords[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L ${ls.replace(/ /g, ' L ')} L ${coords[coords.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z" fill="${col}" fill-opacity="0.14"/>`;
        out += `<polyline points="${ls}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      };
      draw('ping', '#f59e0b', yPing, false);
      draw('ul', '#0ea5e9', ySpd, true);
      draw('dl', '#10b981', ySpd, true);
      svg.innerHTML = out;
    }

function _gsCalcMos(rtt, jit, lossPct) {
      const effLat = rtt + jit * 2 + 10;
      let r = 93.2 - (effLat < 160 ? effLat / 40 : (effLat - 120) / 10) - (lossPct * 2.5);
      r = Math.max(0, Math.min(100, r));
      const mos = Math.max(1, Math.min(4.5, 1 + 0.035 * r + 7e-6 * r * (r - 60) * (100 - r)));
      return mos;
    }

function _gsGrade(s) {
      if (s >= 85) return 'Great';
      if (s >= 70) return 'Good';
      if (s >= 50) return 'Average';
      if (s >= 30) return 'Poor';
      return 'Bad';
    }

function _getGsTestSource() {
      const v = S._gsTestSource || (() => { try { return localStorage.getItem('maxnet_gs_source'); } catch (e) { return 'router'; } })();
      return v === 'device' ? 'device' : 'router';
    }

function _getGsTestDepth() {
      const v = S._gsTestDepth || (() => { try { return localStorage.getItem('maxnet_gs_depth'); } catch (e) { return 'fast'; } })();
      return v === 'deep' ? 'deep' : 'fast';
    }

function _syncGsOptionUI() {
      const src = _getGsTestSource();
      const dep = _getGsTestDepth();
      document.querySelectorAll('#gsSourceBar .adv-mode-btn').forEach(btn => {
        btn.classList.toggle('is-active', btn.getAttribute('data-gs-source') === src);
      });
      document.querySelectorAll('#gsDepthBar .adv-mode-btn').forEach(btn => {
        btn.classList.toggle('is-active', btn.getAttribute('data-gs-depth') === dep);
      });
      const hintEl = document.getElementById('gsTestHint');
      if (hintEl && !S._gsTestBusy) {
        const srcLbl = src === 'device' ? 'This Device' : 'Router WAN';
        const durLbl = dep === 'deep' ? 'Deep (~18s, multi-stream)' : 'Fast (~6s)';
        hintEl.textContent = `${srcLbl} · ${durLbl}`;
      }
    }

function _calcPingStats(samples, sentCount) {
      const valid = samples.filter(v => Number.isFinite(v) && v > 0);
      const sent = Math.max(sentCount || valid.length, valid.length);
      const lossPct = sent > 0 ? Math.max(0, Math.min(100, ((sent - valid.length) / sent) * 100)) : 100;
      if (!valid.length) return { count: 0, loss_pct: 100, min_ms: 0, avg_ms: 0, p50_ms: 0, p95_ms: 0, max_ms: 0, rfc3550_jitter_ms: 0, samples: [] };
      const sorted = [...valid].sort((a, b) => a - b);
      const sum = valid.reduce((a, b) => a + b, 0);
      let rfcj = 0;
      for (let i = 1; i < valid.length; i++) {
        const d = Math.abs(valid[i] - valid[i - 1]);
        rfcj += (d - rfcj) / 16;
      }
      const p50 = sorted[Math.floor((sorted.length - 1) / 2)];
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.95))];
      return {
        count: valid.length, loss_pct: Number(lossPct.toFixed(1)),
        min_ms: sorted[0], avg_ms: sum / valid.length, p50_ms: p50, p95_ms: p95, max_ms: sorted[sorted.length - 1],
        rfc3550_jitter_ms: rfcj, samples: valid
      };
    }

async function _runDevicePingProbe(count, signal, onSample) {
      const samples = [];
      for (let i = 0; i < count; i++) {
        if (signal && signal.aborted) break;
        const t0 = performance.now();
        try {
          const r = await fetch(`https://speed.cloudflare.com/__down?bytes=0&_=${Date.now()}_${i}`, { cache: 'no-store', signal });
          await r.arrayBuffer();
          const ms = performance.now() - t0;
          samples.push(ms);
          if (onSample) onSample(ms);
        } catch (_e) {
          if (signal && signal.aborted) break;
        }
        if (i + 1 < count) await new Promise(res => setTimeout(res, 120));
      }
      return _calcPingStats(samples, count);
    }

async function _runDeviceDownload(isDeep, onTick) {
      const streams = isDeep ? 3 : 1;
      const bytesPerStream = isDeep ? 50000000 : 25000000;
      const maxMs = isDeep ? 7500 : 3500;
      const ac = new AbortController();
      const loadedSamples = [];
      let totalBytes = 0;
      const t0 = performance.now();
      const timer = setTimeout(() => ac.abort(), maxMs);
      let pingStop = false;
      const pingTask = (async () => {
        for (let i = 0; i < (isDeep ? 10 : 5) && !pingStop && !ac.signal.aborted; i++) {
          const pt0 = performance.now();
          try {
            const pr = await fetch(`https://speed.cloudflare.com/__down?bytes=0&_p=${Date.now()}_${i}`, { cache: 'no-store', signal: ac.signal });
            await pr.arrayBuffer();
            loadedSamples.push(performance.now() - pt0);
          } catch (_e) { break; }
          await new Promise(res => setTimeout(res, 550));
        }
      })();
      const tickId = setInterval(() => {
        const dt = Math.max(0.1, (performance.now() - t0) / 1000);
        if (onTick) onTick((totalBytes * 8) / (dt * 1e6), loadedSamples[loadedSamples.length - 1] ?? null);
      }, 220);
      await Promise.all(Array.from({ length: streams }, async (_, idx) => {
        try {
          const r = await fetch(`https://speed.cloudflare.com/__down?bytes=${bytesPerStream}&_s=${idx}_${Date.now()}`, { cache: 'no-store', signal: ac.signal });
          if (!r.ok || !r.body) return;
          const reader = r.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) totalBytes += value.byteLength;
          }
        } catch (_e) {}
      }));
      pingStop = true;
      clearTimeout(timer);
      clearInterval(tickId);
      await pingTask.catch(() => {});
      const elapsedS = Math.max(0.1, (performance.now() - t0) / 1000);
      return { download_mbps: totalBytes > 0 ? (totalBytes * 8) / (elapsedS * 1e6) : 0, bytes: totalBytes, loaded_ping: _calcPingStats(loadedSamples, loadedSamples.length) };
    }

async function _runDeviceUpload(isDeep, onTick) {
      const streams = isDeep ? 2 : 1;
      const chunkSize = isDeep ? 2097152 : 1048576;
      const maxMs = isDeep ? 7500 : 3500;
      const payload = new Uint8Array(chunkSize);
      const t0 = performance.now();
      const endAt = t0 + maxMs;
      const ac = new AbortController();
      const loadedSamples = [];
      let totalBytes = 0;
      const timer = setTimeout(() => ac.abort(), maxMs + 150);
      let pingStop = false;
      const pingTask = (async () => {
        for (let i = 0; i < (isDeep ? 10 : 5) && !pingStop && !ac.signal.aborted; i++) {
          const pt0 = performance.now();
          try {
            const pr = await fetch(`https://speed.cloudflare.com/__down?bytes=0&_u=${Date.now()}_${i}`, { cache: 'no-store', signal: ac.signal });
            await pr.arrayBuffer();
            loadedSamples.push(performance.now() - pt0);
          } catch (_e) { break; }
          await new Promise(res => setTimeout(res, 550));
        }
      })();
      const tickId = setInterval(() => {
        const dt = Math.max(0.1, (performance.now() - t0) / 1000);
        if (onTick) onTick((totalBytes * 8) / (dt * 1e6), loadedSamples[loadedSamples.length - 1] ?? null);
      }, 220);
      await Promise.all(Array.from({ length: streams }, async () => {
        while (performance.now() < endAt && !ac.signal.aborted) {
          try {
            const r = await fetch(`https://speed.cloudflare.com/__up?_=${Date.now()}`, {
              method: 'POST', body: payload, headers: { 'Content-Type': 'application/octet-stream' }, cache: 'no-store', signal: ac.signal
            });
            if (!r.ok) break;
            totalBytes += chunkSize;
          } catch (_e) { break; }
        }
      }));
      pingStop = true;
      clearTimeout(timer);
      clearInterval(tickId);
      await pingTask.catch(() => {});
      const elapsedS = Math.max(0.1, (performance.now() - t0) / 1000);
      return { upload_mbps: totalBytes > 0 ? (totalBytes * 8) / (elapsedS * 1e6) : 0, bytes: totalBytes, loaded_ping: _calcPingStats(loadedSamples, loadedSamples.length) };
    }

export async function runGamingQualityTest(btn) {
      if (S._gsTestBusy) return;
      S._gsTestBusy = true;
      const src = _getGsTestSource();
      const depth = _getGsTestDepth();
      const isDeep = depth === 'deep';
      const isDevice = src === 'device';
      const srcTag = isDevice ? 'This Device' : 'Router';
      const modeTag = isDeep ? 'Deep' : 'Fast';
      const b = btn || document.getElementById('btnRunGamingTest');
      const overallEl = document.getElementById('gsOverallGrade');
      const scoreEl = document.getElementById('gsOverallScore');
      const hintEl = document.getElementById('gsTestHint');
      const progEl = document.getElementById('gsProgFill');
      const metaEl = document.getElementById('gsChartMeta');
      const chartPts = [];
      _renderGsLiveChart(chartPts);
      const setP = (p, txt) => { if (progEl) progEl.style.width = `${p}%`; if (hintEl) hintEl.textContent = txt; };
      if (b) { b.disabled = true; b.className = 'gs-round-btn is-testing'; }
      if (overallEl) { overallEl.className = 'gs-overall-grade is-testing'; overallEl.textContent = '1/3'; }
      if (scoreEl) scoreEl.textContent = 'Ping';
      setP(10, `${srcTag} · ${modeTag} — Phase 1/3: Measuring idle RTT, jitter & loss...`);
      try {
        const postPhase = async (payload) => {
          const r = await apiFetch('/cgi-bin/gaming?action=test_phase', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, depth })
          });
          const j = await r.json();
          if (!r.ok || !j || j.status !== 'ok') throw new Error((j && j.message) || 'Phase failed');
          return j;
        };
        let host = 'speed.cloudflare.com';
        let iface = isDevice ? 'browser' : '';
        let ipg = {};
        let dlMbps = 0, ulMbps = 0, dlP = {}, ulP = {};

        if (isDevice) {
          ipg = await _runDevicePingProbe(isDeep ? 12 : 6, null, (ms) => {
            chartPts.push({ ping: ms });
            _renderGsLiveChart(chartPts);
            _gsSetMetric('gsValPing', `${ms.toFixed(1)} ms`);
          });
          if (!ipg.count) throw new Error('Browser could not reach Cloudflare speed test (check internet or adblocker, or switch to Router)');
        } else {
          const pIdle = await postPhase({ phase: 'idle' });
          host = pIdle.host || '1.1.1.1';
          iface = pIdle.iface || '';
          ipg = pIdle.ping || {};
          (ipg.samples || []).forEach(v => chartPts.push({ ping: Number(v) }));
          _renderGsLiveChart(chartPts);
        }
        _gsSetMetric('gsValPing', `${Number(ipg.p50_ms || ipg.avg_ms || 0).toFixed(1)} ms`);
        _gsSetMetric('gsValJitter', `${Number(ipg.rfc3550_jitter_ms || 0).toFixed(2)} ms`);
        _gsSetMetric('gsValLoss', `${Number(ipg.loss_pct || 0).toFixed(0)}%`);
        if (metaEl) metaEl.textContent = `${srcTag} · ${modeTag} · Min ${Number(ipg.min_ms || 0).toFixed(1)} / P50 ${Number(ipg.p50_ms || 0).toFixed(1)} / Max ${Number(ipg.max_ms || 0).toFixed(1)} ms`;

        if (overallEl) overallEl.textContent = '2/3';
        if (scoreEl) scoreEl.textContent = 'DL';
        setP(42, `${srcTag} · ${modeTag} — Phase 2/3: Measuring download throughput + loaded ping...`);
        if (isDevice) {
          const pDl = await _runDeviceDownload(isDeep, (mbps, pingSample) => {
            _gsSetMetric('gsValDown', `${mbps.toFixed(1)} Mbps`);
            chartPts.push({ dl: mbps, ping: pingSample });
            if (chartPts.length > 80) chartPts.shift();
            _renderGsLiveChart(chartPts);
          });
          dlMbps = Number(pDl.download_mbps || 0);
          dlP = pDl.loaded_ping || {};
        } else {
          const pDl = await postPhase({ phase: 'dl', host });
          dlMbps = Number(pDl.download_mbps || 0);
          dlP = pDl.loaded_ping || {};
          ((dlP.samples || []).length ? dlP.samples : [null]).forEach(v => chartPts.push({ dl: dlMbps, ping: v != null ? Number(v) : null }));
          _renderGsLiveChart(chartPts);
        }
        _gsSetMetric('gsValDown', `${dlMbps.toFixed(1)} Mbps`);

        if (overallEl) overallEl.textContent = '3/3';
        if (scoreEl) scoreEl.textContent = 'UL';
        setP(74, `${srcTag} · ${modeTag} — Phase 3/3: Measuring upload throughput + loaded ping...`);
        if (isDevice) {
          const pUl = await _runDeviceUpload(isDeep, (mbps, pingSample) => {
            _gsSetMetric('gsValUp', `${mbps.toFixed(1)} Mbps`);
            chartPts.push({ ul: mbps, ping: pingSample });
            if (chartPts.length > 80) chartPts.shift();
            _renderGsLiveChart(chartPts);
          });
          ulMbps = Number(pUl.upload_mbps || 0);
          ulP = pUl.loaded_ping || {};
        } else {
          const pUl = await postPhase({ phase: 'ul', host });
          ulMbps = Number(pUl.upload_mbps || 0);
          ulP = pUl.loaded_ping || {};
          ((ulP.samples || []).length ? ulP.samples : [null]).forEach(v => chartPts.push({ ul: ulMbps, ping: v != null ? Number(v) : null }));
          _renderGsLiveChart(chartPts);
        }
        _gsSetMetric('gsValUp', `${ulMbps.toFixed(1)} Mbps`);

        const idleMs = Number(ipg.p50_ms || ipg.avg_ms || 0);
        const jitMs = Number(ipg.rfc3550_jitter_ms || 0);
        const lossPct = Number(ipg.loss_pct || 0);
        const dlLoad = Number(dlP.p50_ms || dlP.avg_ms || 0);
        const ulLoad = Number(ulP.p50_ms || ulP.avg_ms || 0);
        const dlBb = dlLoad > 0 && idleMs > 0 ? Math.max(0, dlLoad - idleMs) : 0;
        const ulBb = ulLoad > 0 && idleMs > 0 ? Math.max(0, ulLoad - idleMs) : 0;
        const bb = Math.max(dlBb, ulBb);
        const loadedMed = Math.max(idleMs, (dlLoad && ulLoad) ? (dlLoad + ulLoad) / 2 : (dlLoad || ulLoad || idleMs));
        const rpm = loadedMed > 0 ? Math.round(60000 / loadedMed) : 0;
        const mos = _gsCalcMos(idleMs, jitMs, lossPct);
        const clamp = (x) => Math.max(0, Math.min(100, Math.round(x)));
        let g = 0, l = 0, v = 0, c = 0, vc = 0, o = 0;
        if ((ipg.count || 0) > 0) {
          g = clamp(100 - Math.max(0, idleMs - 25) * 0.45 - Math.max(0, jitMs - 3) * 2.2 - lossPct * 12 - Math.max(0, bb - 10) * 0.35);
          c = clamp(100 - Math.max(0, jitMs - 5) * 2.5 - lossPct * 10 - Math.max(0, idleMs - 60) * 0.35 - Math.max(0, bb - 15) * 0.3 - (dlMbps < 2 ? 25 : 0) - (ulMbps < 1.5 ? 25 : (ulMbps < 3 ? 10 : 0)));
          vc = clamp(100 - Math.max(0, jitMs - 6) * 2.2 - lossPct * 14 - Math.max(0, idleMs - 80) * 0.35 - Math.max(0, bb - 20) * 0.25 - (dlMbps < 0.3 ? 40 : 0) - (ulMbps < 0.3 ? 40 : 0));
          l = clamp(100 - (ulMbps < 2 ? 55 : ulMbps < 4 ? 32 : ulMbps < 6 ? 16 : ulMbps < 10 ? 6 : 0) - Math.max(0, jitMs - 5) * 2.0 - lossPct * 14 - Math.max(0, ulBb - 15) * 0.35 - (dlMbps < 3 ? 15 : 0));
          v = clamp(100 - (dlMbps < 2 ? 70 : dlMbps < 5 ? 45 : dlMbps < 12 ? 22 : dlMbps < 25 ? 8 : 0) - lossPct * 6 - (dlBb > 50 ? 10 : 0));
          o = clamp(g * 0.24 + l * 0.19 + v * 0.19 + c * 0.19 + vc * 0.19);
        }
        const data = {
          status: 'ok', ts: Math.floor(Date.now() / 1000), host, iface, source: src, depth,
          idle_ms: idleMs, min_ms: Number(ipg.min_ms || 0), avg_ms: Number(ipg.avg_ms || 0),
          max_ms: Number(ipg.max_ms || 0), p95_ms: Number(ipg.p95_ms || 0),
          jitter_ms: jitMs, loss_pct: lossPct, loaded_ms: loadedMed,
          bufferbloat_ms: bb, dl_bufferbloat_ms: dlBb, ul_bufferbloat_ms: ulBb,
          download_mbps: dlMbps, upload_mbps: ulMbps, rpm, mos: Number(mos.toFixed(2)),
          overall: { score: o, grade: _gsGrade(o) },
          gaming: { score: g, grade: _gsGrade(g) },
          live_streaming: { score: l, grade: _gsGrade(l) },
          video_streaming: { score: v, grade: _gsGrade(v) },
          video_calls: { score: c, grade: _gsGrade(c) },
          voice_calls: { score: vc, grade: _gsGrade(vc) }
        };
        if (!isDevice) postPhase({ phase: 'save', result: data }).catch(() => {});
        renderGamingTestCard(data);
        if (metaEl) metaEl.textContent = `${srcTag} · ${modeTag} · P50 ${idleMs.toFixed(1)} · P95 ${Number(ipg.p95_ms || 0).toFixed(1)} ms · ${rpm} RPM · MOS ${mos.toFixed(2)}`;
        setP(100, `Done (${srcTag} · ${modeTag}) via ${host} · ↓${dlMbps.toFixed(1)} ↑${ulMbps.toFixed(1)} Mbps · MOS ${mos.toFixed(2)}`);
        if (typeof showToast === 'function') showToast(`Network Quality (${srcTag} · ${modeTag}): ${data.overall.grade} (${o}/100)`, 'success');
      } catch (e) {
        if (b) b.className = 'gs-round-btn is-bad';
        if (overallEl) { overallEl.className = 'gs-overall-grade is-bad'; overallEl.textContent = 'Failed'; }
        if (scoreEl) scoreEl.textContent = 'Retry';
        setP(0, 'Test failed: ' + e.message);
        if (typeof showToast === 'function') showToast('Quality test failed: ' + e.message, 'error');
      } finally {
        S._gsTestBusy = false;
        if (b) b.disabled = false;
      }
    }

export async function loadPppoeConfig() {
      try {
        const res = await apiFetch('/cgi-bin/pppoe?action=get');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.status === 'ok') {
          try {
            const secretsRes = await apiFetch('/cgi-bin/pppoe?action=get_users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const secrets = await secretsRes.json();
            if (secretsRes.ok && secrets.status === 'ok' && Array.isArray(secrets.users)) {
              data.server = data.server || {};
              data.server.users = secrets.users;
            }
          } catch (secretError) {
            console.warn('Unable to load subscriber passwords:', secretError);
          }
          window._cachedPppoeData = data;
          const client = data.client || {};
          const server = data.server || {};

          // Update Client Displays
          const clientToggle = document.getElementById('pppoeClientMasterToggle');
          if (clientToggle) clientToggle.checked = !!client.enabled;

          const clientSub = document.getElementById('pppoeClientStatusSub');
          if (clientSub) {
            clientSub.textContent = client.enabled
              ? (client.connected ? `Connected • Assigned IP: ${client.ip || '--'} • ISP Dialer Active` : 'Connecting to ISP Access Concentrator...')
              : 'Disabled • ISP Broadband dialer over WAN Ethernet';
          }

          const ipText = document.getElementById('pppoeClientIpText');
          if (ipText) {
            ipText.textContent = client.connected 
              ? `IP: ${client.ip || '--'} • Gateway: ${client.gateway || '--'} • DNS: ${client.dns || '--'}`
              : (client.enabled ? 'Dialing PPPoE session...' : 'Disconnected • Gateway: -- • DNS: --');
          }

          const uptimeEl = document.getElementById('pppoeClientUptime');
          if (uptimeEl) {
            if (client.connected) {
              const _upNum = Number(client.uptime);
              uptimeEl.textContent = Number.isFinite(_upNum) && _upNum >= 0 ? `UP (${Math.floor(_upNum / 60)}m)` : 'UP';
              uptimeEl.style.color = '#10b981';
            } else {
              uptimeEl.textContent = client.enabled ? 'Connecting...' : 'Offline';
              uptimeEl.style.color = client.enabled ? '#06b6d4' : 'var(--text-dim)';
            }
          }

          const userDesc = document.getElementById('disp_pppoe_user_desc');
          if (userDesc) {
            userDesc.textContent = client.username ? `${client.username}` : 'Not configured';
          }
          const inlineUser = document.getElementById('pppoeInlineUser');
          if (inlineUser && document.activeElement !== inlineUser) {
            inlineUser.value = client.username || '';
          }
          const inlinePass = document.getElementById('pppoeInlinePass');
          if (inlinePass && document.activeElement !== inlinePass) {
            if (client.has_password) {
              inlinePass.dataset.hasSaved = '1';
              if (!inlinePass.value || inlinePass.dataset.isMasked === '1') {
                inlinePass.value = getPppoeMaskDots(client.password_length);
                inlinePass.dataset.isMasked = '1';
                inlinePass.type = 'password';
              }
            } else {
              inlinePass.dataset.hasSaved = '0';
              if (inlinePass.dataset.isMasked === '1') {
                inlinePass.value = '';
                inlinePass.dataset.isMasked = '0';
              }
            }
          }

          const acDesc = document.getElementById('disp_pppoe_ac_desc');
          if (acDesc) {
            acDesc.textContent = (client.ac || client.service) ? `AC: ${client.ac || 'Auto'} • Service: ${client.service || 'Default'}` : 'Auto Discovery • Optional ISP AC and Service Name';
          }

          const cPortDesc = document.getElementById('disp_pppoe_client_port');
          if (cPortDesc) {
            const dev = client.device || 'wan';
            cPortDesc.textContent = `Port: ${formatPppoePortsSummary([dev], data.available_ports)} • Tap to choose WAN or LAN port`;
          }

          const macDesc = document.getElementById('disp_pppoe_mac_desc');
          if (macDesc) {
            macDesc.textContent = `MTU: ${client.mtu || 1492} • ${client.macaddr ? `Cloned MAC: ${client.macaddr.toLowerCase()}` : 'Hardware Default MAC'}`;
          }

          // Update Server Displays
          const serverToggle = document.getElementById('pppoeServerMasterToggle');
          if (serverToggle) serverToggle.checked = !!server.server_enabled;

          const srvPortsArr = Array.isArray(server.listen_ifaces) && server.listen_ifaces.length
            ? server.listen_ifaces
            : String(server.listen_iface || 'br-lan').split(/\s+/).filter(Boolean);
          const srvPortsText = formatPppoePortsSummary(srvPortsArr, data.available_ports);

          const serverSub = document.getElementById('pppoeServerStatusSub');
          if (serverSub) {
            serverSub.textContent = server.server_enabled
              ? (server.running ? `Running on ${srvPortsText} • ${server.sessions ? server.sessions.length : 0} active subscribers` : 'Starting server daemon...')
              : `Disabled • Ready for ${srvPortsText}`;
          }

          const srvPortsDesc = document.getElementById('disp_pppoe_srv_ports');
          if (srvPortsDesc) {
            srvPortsDesc.textContent = `${srvPortsText} • Tap to choose LAN or WAN ports`;
          }

          const srvNetDesc = document.getElementById('disp_pppoe_srv_network');
          if (srvNetDesc) {
            const cidr = pppoeNetmaskToCidr(server.netmask || '255.255.0.0');
            srvNetDesc.textContent = `Gateway: ${server.server_ip || '172.24.0.1'}${cidr} • Pool: ${server.pool_start || '172.24.0.10'} - ${server.pool_end || '172.24.1.254'} • DNS: ${server.dns1 || '172.24.0.1'}`;
          }

          const srvUsersDesc = document.getElementById('disp_pppoe_users_count');
          if (srvUsersDesc) {
            const count = (server.users && server.users.length) || 0;
            srvUsersDesc.textContent = `${count} subscriber account${count === 1 ? '' : 's'} configured • Tap to manage`;
          }
          if (window._currentSettingPage === 'acc-pppoe-users') renderPppoeSubscribers();

          const sessionsText = document.getElementById('pppoeActiveSessionsText');
          if (sessionsText) {
            const sessions = server.sessions || [];
            if (sessions.length === 0) {
              sessionsText.textContent = server.server_enabled ? 'Server listening • No subscribers currently connected' : 'Server is disabled';
            } else {
              sessionsText.textContent = sessions.map(s => `${s.interface} (${s.client_ip})`).join(', ');
            }
          }
        }
      } catch (e) {
        console.warn('loadPppoeConfig error:', e);
      }
    }

export async function togglePppoeClient(enabled) {
      if (typeof showToast === 'function') {
        showToast(enabled ? 'Enabling PPPoE WAN dialer...' : 'Disabling PPPoE client (reverting to DHCP)...', 'info');
      }
      try {
        const curUser = (window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.username) || '';
        const res = await apiFetch('/cgi-bin/pppoe?action=client_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !!enabled, username: curUser })
        });
        const data = await res.json();
        if (typeof showToast === 'function') showToast(data.message || 'PPPoE Client state updated', data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('PPPoE client toggle error: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export async function savePppoeClientPort(device) {
      if (typeof showToast === 'function') showToast(`Switching broadband port to ${device}...`, 'info');
      try {
        const isEn = window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.enabled;
        const res = await apiFetch('/cgi-bin/pppoe?action=client_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !!isEn, device })
        });
        const data = await res.json();
        if (typeof showToast === 'function') showToast(data.message || 'Broadband port updated', data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error changing port: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export async function savePppoeClientCreds(username, password) {
      if (typeof showToast === 'function') showToast('Saving PPPoE credentials...', 'info');
      try {
        const isEn = window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.enabled;
        const res = await apiFetch('/cgi-bin/pppoe?action=client_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !!isEn, username, password })
        });
        const data = await res.json();
        if (typeof showToast === 'function') showToast(data.message || 'Credentials updated', res.ok && data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error saving credentials: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export async function savePppoeClientAc(ac, service) {
      if (typeof showToast === 'function') showToast('Saving Access Concentrator options...', 'info');
      try {
        const isEn = window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.enabled;
        const res = await apiFetch('/cgi-bin/pppoe?action=client_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !!isEn, ac, service })
        });
        const data = await res.json();
        if (typeof showToast === 'function') showToast(data.message || 'AC options updated', res.ok && data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error saving AC options: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export async function savePppoeClientMac(macaddr, mtu) {
      if (typeof showToast === 'function') showToast('Saving MAC & MTU settings...', 'info');
      try {
        const isEn = window._cachedPppoeData && window._cachedPppoeData.client && window._cachedPppoeData.client.enabled;
        const res = await apiFetch('/cgi-bin/pppoe?action=client_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: !!isEn, macaddr, mtu })
        });
        const data = await res.json();
        if (typeof showToast === 'function') showToast(data.message || 'MAC & MTU updated', res.ok && data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error saving MAC: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export function generateRandomPppoeMac() {
      const hex = '0123456789abcdef';
      let mac = '02';
      for (let i = 1; i < 6; i++) {
        mac += ':' + hex[Math.floor(Math.random() * 16)] + hex[Math.floor(Math.random() * 16)];
      }
      const inp = document.getElementById('modalInput_pppoe_mac');
      if (inp) inp.value = mac;
    }

export function buildPppoeServerPayload(overrides = {}) {
      const srv = (window._cachedPppoeData && window._cachedPppoeData.server) || {};
      const listenIfaces = Array.isArray(overrides.listen_ifaces) && overrides.listen_ifaces.length
        ? overrides.listen_ifaces
        : (Array.isArray(srv.listen_ifaces) && srv.listen_ifaces.length
            ? srv.listen_ifaces
            : String(srv.listen_iface || 'br-lan').split(/\s+/).filter(Boolean));
      return {
        server_enabled: overrides.server_enabled !== undefined ? !!overrides.server_enabled : !!srv.server_enabled,
        listen_iface: listenIfaces.join(' '),
        listen_ifaces: listenIfaces,
        server_ip: overrides.server_ip || srv.server_ip || '172.24.0.1',
        netmask: overrides.netmask || srv.netmask || '255.255.0.0',
        pool_start: overrides.pool_start || srv.pool_start || '172.24.0.10',
        pool_end: overrides.pool_end || srv.pool_end || '172.24.1.254',
        dns1: overrides.dns1 || srv.dns1 || '172.24.0.1',
        dns2: overrides.dns2 || srv.dns2 || '1.1.1.1',
        max_sessions: overrides.max_sessions || srv.max_sessions || 128,
        service_name: overrides.service_name || srv.service_name || 'MAXNET'
      };
    }

export function openPppoePkgInstallModal() {
      const overlay = document.getElementById('pppoePkgInstallModal');
      const desc = document.getElementById('pppoePkgInstallDesc');
      const instBtn = document.getElementById('pppoePkgInstallBtn');
      const discBtn = document.getElementById('pppoePkgDiscardBtn');
      if (desc) desc.innerHTML = 'PPPoE Access Server requires <strong>rp-pppoe-server</strong>. Install it now to start the server?';
      if (instBtn) { instBtn.disabled = false; instBtn.textContent = 'Install Now'; }
      if (discBtn) discBtn.disabled = false;
      if (overlay) openModalOverlay(overlay);
    }

export function closePppoePkgInstallModal() {
      const overlay = document.getElementById('pppoePkgInstallModal');
      if (overlay) closeModalOverlay(overlay);
    }

export async function confirmInstallPppoeServer() {
      const desc = document.getElementById('pppoePkgInstallDesc');
      const instBtn = document.getElementById('pppoePkgInstallBtn');
      const discBtn = document.getElementById('pppoePkgDiscardBtn');
      if (instBtn) { instBtn.disabled = true; instBtn.textContent = 'Installing...'; }
      if (discBtn) discBtn.disabled = true;
      if (desc) desc.textContent = 'Installing rp-pppoe-server on router... Please wait.';
      try {
        const res = await apiFetch('/cgi-bin/pppoe?action=install_server', { method: 'POST' });
        const data = await res.json();
        if (data && data.status === 'ok') {
          closePppoePkgInstallModal();
          if (typeof showToast === 'function') showToast(data.message || 'rp-pppoe-server installed!', 'success');
          await togglePppoeServer(true);
        } else {
          if (desc) desc.textContent = (data && data.message) || 'Package installation failed.';
          if (instBtn) { instBtn.disabled = false; instBtn.textContent = 'Install Now'; }
          if (discBtn) discBtn.disabled = false;
          if (typeof showToast === 'function') showToast((data && data.message) || 'Install failed', 'error');
        }
      } catch (e) {
        if (desc) desc.textContent = 'Install error: ' + e.message;
        if (instBtn) { instBtn.disabled = false; instBtn.textContent = 'Install Now'; }
        if (discBtn) discBtn.disabled = false;
        if (typeof showToast === 'function') showToast('Install error: ' + e.message, 'error');
      }
    }

export async function togglePppoeServer(enabled) {
      if (typeof showToast === 'function') {
        showToast(enabled ? 'Starting PPPoE Access Server...' : 'Stopping PPPoE Access Server...', 'info');
      }
      try {
        const res = await apiFetch('/cgi-bin/pppoe?action=server_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildPppoeServerPayload({ server_enabled: !!enabled }))
        });
        const data = await res.json();
        if (enabled && data && (data.code === 'package_missing' || /rp-pppoe-server.*not installed/i.test(data.message || ''))) {
          const tog = document.getElementById('pppoeServerMasterToggle');
          if (tog) tog.checked = false;
          openPppoePkgInstallModal();
          return;
        }
        if (typeof showToast === 'function') showToast(data.message || 'PPPoE Server state updated', data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('PPPoE server toggle error: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export async function savePppoeServerPorts(listen_ifaces) {
      if (typeof showToast === 'function') showToast('Updating PPPoE server listen ports...', 'info');
      try {
        const res = await apiFetch('/cgi-bin/pppoe?action=server_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildPppoeServerPayload({ listen_ifaces }))
        });
        const data = await res.json();
        if (typeof showToast === 'function') showToast(data.message || 'PPPoE ports updated', data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('PPPoE ports save error: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export async function savePppoeServerConfig(server_ip, pool_start, pool_end, dns1, dns2, max_sessions, netmask, service_name) {
      if (typeof showToast === 'function') showToast('Saving PPPoE Server configuration...', 'info');
      try {
        const res = await apiFetch('/cgi-bin/pppoe?action=server_set', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildPppoeServerPayload({
            server_ip,
            netmask: netmask || '255.255.0.0',
            pool_start,
            pool_end,
            dns1,
            dns2,
            max_sessions,
            service_name: service_name || 'MAXNET'
          }))
        });
        const data = await res.json();
        if (typeof showToast === 'function') showToast(data.message || 'PPPoE Server updated', data.status === 'ok' ? 'success' : 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('PPPoE server save error: ' + e.message, 'error');
      }
      loadPppoeConfig();
    }

export async function addPppoeUserFromModal(isEdit = false) {
      const u = (document.getElementById('modalInput_new_pppoe_u')?.value || '').trim();
      const p = document.getElementById('modalInput_new_pppoe_p')?.value || '';
      const ip = (document.getElementById('modalInput_new_pppoe_ip')?.value || '').trim() || '*';
      const auth = document.getElementById('modalInput_new_pppoe_auth')?.value || 'any';
      const down_mbps = parseInt(document.getElementById('modalInput_new_pppoe_down')?.value || '0', 10) || 0;
      const up_mbps = parseInt(document.getElementById('modalInput_new_pppoe_up')?.value || '0', 10) || 0;
      const plan = (document.getElementById('modalInput_new_pppoe_plan')?.value || '').trim();
      const expiry = (document.getElementById('modalInput_new_pppoe_expiry')?.value || '').trim();
      const note = (document.getElementById('modalInput_new_pppoe_note')?.value || '').trim();
      const enabled = !!document.getElementById('modalInput_new_pppoe_enabled')?.checked;
      if (!u || (!isEdit && !p)) {
        if (typeof showToast === 'function') showToast(isEdit ? 'Username is required' : 'Username and password are required', 'error');
        return false;
      }
      if (ip !== '*' && !isValidIpv4(ip)) {
        if (typeof showToast === 'function') showToast('Static IP must be a valid IPv4 address or leave blank for Auto Pool', 'error');
        return false;
      }
      try {
        const res = await apiFetch(`/cgi-bin/pppoe?action=${isEdit ? 'update_user' : 'add_user'}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user: u, pass: p, ip, auth, down_mbps, up_mbps, plan, expiry, note, enabled })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          if (typeof showToast === 'function') showToast(data.message || `Subscriber ${u} saved!`, 'success');
          await loadPppoeConfig();
          renderPppoeSubscribers();
          return true;
        }
        if (typeof showToast === 'function') showToast(data.message || 'Failed to save subscriber', 'error');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Subscriber save error: ' + e.message, 'error');
      }
      return false;
    }

export async function deletePppoeUser(user) {
      if (!(await customConfirm(`Are you sure you want to delete subscriber ${user}?`, 'Delete Subscriber', 'Delete', true))) return;
      try {
        const res = await apiFetch('/cgi-bin/pppoe?action=del_user', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user })
        });
        const data = await res.json();
        if (data.status === 'ok') {
          if (typeof showToast === 'function') showToast(`Subscriber ${user} deleted`, 'success');
          await loadPppoeConfig();
          renderPppoeSubscribers();
        } else {
          if (typeof showToast === 'function') showToast(data.message || 'Failed to delete user', 'error');
        }
      } catch (e) {
        if (typeof showToast === 'function') showToast('Delete user error: ' + e.message, 'error');
      }
    }

export function initNetworkPppoeGaming() {
  S.cachedStaticLeases = [];
  S.usbTetherEnabled = true;
  S.usbTetherDnsEnabled = true;
  S._wanProtoExpanded = false;
  S._ipv6WanModeExpanded = false;
  window._netSubTab = 'ipv4';
  window._cachedPppoeData = null;
  S._pppoeCredsExpanded = false;
  window._pppoeUiMode = 'client';
  S._pppoeModeExpanded = false;
  S.GS_PROFILE_LABELS = {
        balanced: 'Balanced \u00B7 Safe low-latency defaults',
        gaming: 'Online Gaming \u00B7 2ms queue target for competitive UDP',
        streaming: 'Live Streaming \u00B7 Steady upload pacing for RTMP / SRT',
        video: 'Video Streaming \u00B7 Smooth 4K / HDR download buffering',
        calls: 'Voice & Video Calls \u00B7 2ms jitter control + EF priority'
      };
  S.GS_PROFILE_BTNS = {
        balanced: 'gsProfBtnBalanced',
        gaming: 'gsProfBtnGaming',
        streaming: 'gsProfBtnStreaming',
        video: 'gsProfBtnVideo',
        calls: 'gsProfBtnCalls'
      };
  S._gsCurrentProfile = 'balanced';
  S._gsTestBusy = false;
  S._gsTestSource = null;
  S._gsTestDepth = null;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _syncGsOptionUI);
    } else {
      _syncGsOptionUI();
    }
  }
}
