// MAXNET Router OS — Topology Tree & Layer Editor
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

import { S } from '../app/store.js';
import { apiFetch } from './01-core-auth.js';
import { fetchData } from './04-navigation-search.js';
import { buildUsbBwSvg, classifyLanDevice, closeModalOverlay, formatDurationShort, formatRelativeAgo, getMaxnetModeMeta, getTopologyPrefs, getTopologyThemeColors, isTopoEntityOnline, openModalOverlay, setTopoLoadingState } from './05-topology.js';
import { fetchBlockedList, isGatewayDevice, renderClientsCards } from './06-clients-dhcp.js';
import { fetchNetworkConfig, loadWanInterfaceConfig, updateWanAsLanUI } from './12-network-pppoe-gaming.js';
import { customConfirm, customPrompt, showToast } from './18-firmware-backup.js';
import { escapeHtml } from './21-wifi-radar-webui.js';
import { renderTopologyOperationsLegend } from './24-daypart-adblock.js';

export function getAvailableNetworkClients() {
      const clients = (window._lastDataCache && Array.isArray(window._lastDataCache.clients))
        ? window._lastDataCache.clients
        : (Array.isArray(window._lastClientsCache) ? window._lastClientsCache : []);

      let filtered = clients.filter(c => c && c.ip && !isGatewayDevice(c) && !c.is_tether && (!c.port || !c.port.toLowerCase().includes('tether')));

      const map = new Map();
      filtered.forEach(c => {
        if (!map.has(c.ip)) map.set(c.ip, c);
      });

      return Array.from(map.values());
    }

export function getTopologyDiscoveryMode(tree = window._topoTree) {
      const legacyMode = localStorage.getItem('maxnet_topo_auto_mode') === 'false' ? 'manual' : 'live';
      const mode = tree?.discovery_mode || localStorage.getItem('maxnet_topology_discovery_mode') || legacyMode;
      return Object.prototype.hasOwnProperty.call(S.TOPOLOGY_DISCOVERY_MODES, mode) ? mode : 'live';
    }

export function updateTopologyDiscoveryModeSummary() {
      const summary = document.getElementById('topologyDiscoveryModeSummary');
      if (summary) summary.textContent = S.TOPOLOGY_DISCOVERY_MODES[getTopologyDiscoveryMode()] || S.TOPOLOGY_DISCOVERY_MODES.live;
    }

export function setTopologyDiscoveryMode(mode) {
      if (!Object.prototype.hasOwnProperty.call(S.TOPOLOGY_DISCOVERY_MODES, mode)) return;
      if (!window._topoTree) window._topoTree = createDefaultTopologyTree();
      window._topoTree.discovery_mode = mode;
      localStorage.setItem('maxnet_topology_discovery_mode', mode);
      localStorage.removeItem('maxnet_topo_auto_mode');
      updateTopologyDiscoveryModeSummary();
      if (mode !== 'manual') syncRealClientsToTopology(window._topoTree, window._lastDataCache);
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      triggerTopologyAutoSave();
      if (typeof showToast === 'function') showToast(`Topology type: ${S.TOPOLOGY_DISCOVERY_MODES[mode]}`, 'success');
    }

export function markTopologyPortManual(port) {
      if (!port) return;
      port.locked = true;
      if (port.child) port.child.manual = true;
    }

export function lockTopologyNodeParent(nodeId) {
      function walk(node) {
        for (const port of (node?.ports || [])) {
          if (port.child?.id === nodeId) {
            markTopologyPortManual(port);
            return true;
          }
          if (port.child && port.child.type !== 'device' && walk(port.child)) return true;
        }
        return false;
      }
      if (window._topoTree) walk(window._topoTree);
    }

export function excludeTopologyClient(node, client) {
      const identity = String(client?.mac || client?.ip || '').trim().toLowerCase();
      if (!identity) return;
      if (!Array.isArray(node.discovery_exclusions)) node.discovery_exclusions = [];
      if (!node.discovery_exclusions.includes(identity)) node.discovery_exclusions.push(identity);
    }

export function createDefaultTopologyTree(lanIp, routerMac) {
      const ip = lanIp || (window.location && window.location.hostname) || '10.0.0.1';
      const mac = routerMac || '--';
      return {
        id: 'root',
        type: 'router',
        name: 'MAXNET',
        ip: ip,
        mac: mac,
        uplinkPort: null,
        numPorts: 4,
        wan_mode: 'standard',
        wan_speed: '1000',
        usb_config: {
          mode: 'hub',
          num_ports: 0,
          speed_std: 'usb3',
          ports: []
        },
        ports: [
          { id: 'root-lan1', label: 'LAN 1', role: 'empty', child: null },
          { id: 'root-lan2', label: 'LAN 2', role: 'empty', child: null },
          { id: 'root-lan3', label: 'LAN 3', role: 'empty', child: null },
          { id: 'root-lan4', label: 'LAN 4', role: 'empty', child: null }
        ],
        wireless_clients: []
      };
    }

export function syncRealClientsToTopology(tree, d) {
      if (!tree || !d) return;

      const clients = Array.isArray(d.clients) ? d.clients.filter(c => !c.is_self) : [];
      const wifiClients = Array.isArray(d.wifi_clients) ? d.wifi_clients : [];
      const usbDevices = Array.isArray(d.usb_devices) ? d.usb_devices : [];

      const apByKey = new Map();
      const remoteApStationMacs = new Set();
      const remoteApStationIps = new Set();
      const remoteApWiredMacs = new Set();
      const remoteApWiredIps = new Set();
      const meshNodesList = Array.isArray(d.mesh_nodes) && d.mesh_nodes.length > 0 ? d.mesh_nodes : (S._apDevicesCache || []);
      const clientByMac = new Map();
      clients.forEach(c => {
        const cm = String(c.mac || '').toLowerCase();
        if (cm) clientByMac.set(cm, c);
        if (c.mesh_wifi && cm) remoteApStationMacs.add(cm);
        if (c.mesh_wired && cm) remoteApWiredMacs.add(cm);
      });

      const rootMacLow = String(tree.mac || d.network?.lan_mac || '').toLowerCase();
      const rootIpStr = String(tree.ip || d.network?.lan_ip || '').trim();
      const onlineMaxnetPeers = [];
      meshNodesList.forEach(ap => {
        if (!ap || !ap.online) return;
        const mNorm = String(ap.mode || 'ap').toLowerCase();
        if (!['ap', 'mesh_node', 'repeater', 'bridge', 'wisp', 'router'].includes(mNorm)) return;
        const macKey = String(ap.device_id || '').toLowerCase();
        const ipKey = String(ap.telemetry?.lan_ip || ap.ip || '').trim();
        if ((macKey && macKey === rootMacLow) || (ipKey && rootIpStr && ipKey === rootIpStr)) return;
        onlineMaxnetPeers.push(ap);
        if (macKey) apByKey.set(macKey, ap);
        if (ipKey) apByKey.set(ipKey, ap);
        const staMacList = Array.isArray(ap.sta_macs) ? ap.sta_macs : (Array.isArray(ap.telemetry?.sta_macs) ? ap.telemetry.sta_macs : []);
        staMacList.forEach(sm => {
          const low = String(sm || '').toLowerCase();
          if (low) apByKey.set(low, ap);
        });
        (ap.telemetry?.wifi_stations || []).forEach(st => {
          if (st?.mac) remoteApStationMacs.add(String(st.mac).toLowerCase());
          if (st?.ip) remoteApStationIps.add(String(st.ip).trim());
        });
        (ap.telemetry?.local_topology?.wired_clients || []).forEach(wc => {
          if (wc?.mac) remoteApWiredMacs.add(String(wc.mac).toLowerCase());
          if (wc?.ip) remoteApWiredIps.add(String(wc.ip).trim());
        });
      });
      const findApFor = (node) => {
        if (!node) return null;
        const macKey = String(node.mac || '').toLowerCase();
        const ipKey = String(node.ip || '');
        if (macKey && apByKey.get(macKey)) return apByKey.get(macKey);
        if (ipKey && apByKey.get(ipKey)) return apByKey.get(ipKey);
        if (Array.isArray(node.sta_macs)) {
          for (const sm of node.sta_macs) {
            const hit = apByKey.get(String(sm || '').toLowerCase());
            if (hit) return hit;
          }
        }
        return null;
      };
      const formatApStations = (ap) => {
        const list = Array.isArray(ap?.telemetry?.wifi_stations) ? ap.telemetry.wifi_stations.slice() : [];
        const seenMacs = new Set(list.map(st => String(st?.mac || '').toLowerCase()).filter(Boolean));
        const apMacKey = String(ap?.device_id || '').toLowerCase();
        const apIpKey = String(ap?.telemetry?.lan_ip || ap?.ip || '').trim();
        const apIdKey = String(ap?.id || '').toLowerCase();
        // Also merge any station reported in top-level wifi_clients/clients bound to this mesh node
        const matchesAp = (obj) => {
          const aid = String(obj?.ap_id || obj?.ap_mac || '').toLowerCase();
          if (!aid || aid === 'root') return false;
          return (apMacKey && aid === apMacKey) || (apIdKey && aid === apIdKey) || (apIpKey && aid === apIpKey);
        };
        wifiClients.forEach(wc => {
          const m = String(wc?.mac || '').toLowerCase();
          if (!m || seenMacs.has(m) || !matchesAp(wc)) return;
          seenMacs.add(m);
          list.push(wc);
        });
        clients.forEach(cl => {
          const m = String(cl?.mac || '').toLowerCase();
          if (!m || seenMacs.has(m) || cl.connected === false || !matchesAp(cl)) return;
          seenMacs.add(m);
          list.push(cl);
        });
        return list.map(st => {
          const smac = String(st.mac || '').toLowerCase();
          const c = clientByMac.get(smac) || {};
          const rawName = c.name || c.hostname || st.name || '';
          const finalName = (rawName && rawName !== '*' && rawName.toLowerCase() !== 'device')
            ? rawName
            : (c.ip ? `WiFi (${c.ip})` : 'Wi-Fi client');
          return {
            id: `wdev-${smac.replace(/[:]/g, '')}`,
            name: finalName,
            ip: c.ip || st.ip || '',
            mac: smac,
            status: 'online',
            band: st.band || c.band || '',
            signal: st.signal_dbm ?? st.signal ?? st.rssi ?? c.signal ?? null,
            uptime: st.connected_sec ? formatDurationShort(st.connected_sec) : (st.connected_time || st.uptime || ''),
            linkSpeed: st.tx_bitrate || st.rx_bitrate || st.link_speed || c.link_speed || '',
            _parentName: ap.telemetry?.hostname || ap.hostname || 'AP'
          };
        });
      };

      const applyApLocalTopology = (targetNode, ap, depth, seenIds) => {
        if (!targetNode || !ap || depth > 5) return;
        const apMac = String(ap.device_id || '').toLowerCase();
        const modeMeta = getMaxnetModeMeta(ap.mode);
        const nextSeen = new Set(seenIds);
        if (apMac) nextSeen.add(apMac);
        const staMacs = Array.isArray(ap.sta_macs) ? ap.sta_macs : (Array.isArray(ap.telemetry?.sta_macs) ? ap.telemetry.sta_macs : []);
        staMacs.forEach(sm => { if (sm) nextSeen.add(String(sm).toLowerCase()); });

        targetNode.type = modeMeta.type;
        targetNode.mode = ap.mode || targetNode.mode || 'mesh_node';
        targetNode.name = ap.telemetry?.hostname || ap.hostname || targetNode.name;
        targetNode.model = ap.model || ap.telemetry?.model || targetNode.model || '';
        targetNode.ip = ap.telemetry?.lan_ip || ap.ip || targetNode.ip || '';
        targetNode.mac = apMac || targetNode.mac || '';
        targetNode.sta_macs = staMacs;
        targetNode.paired_to_self = !!ap.paired_to_self;
        targetNode.status = ap.online ? 'online' : 'offline';
        targetNode.cpu_pct = ap.telemetry?.cpu_pct ?? targetNode.cpu_pct ?? 0;
        targetNode.ram_pct = ap.telemetry?.ram_pct ?? targetNode.ram_pct ?? 0;
        targetNode.temp_c = ap.telemetry?.temp_c ?? targetNode.temp_c ?? 0;
        targetNode.wifi = ap.telemetry?.wifi || targetNode.wifi || {};
        targetNode.backhaul = ap.telemetry?.backhaul || ap.backhaul || targetNode.backhaul || null;
        targetNode.wireless_clients = formatApStations(ap);

        const localPorts = ap.telemetry?.local_topology?.ports;
        if (!Array.isArray(localPorts) || localPorts.length === 0) return;

        const filteredPorts = localPorts.filter(p =>
          /^lan[1-8]$/i.test(p.name || '') || p.link_up || p.is_uplink || (Array.isArray(p.clients) && p.clients.length > 0)
        );
        const existingPorts = Array.isArray(targetNode.ports) ? targetNode.ports : [];
        targetNode.numPorts = filteredPorts.length || targetNode.numPorts || 4;
        targetNode.ports = filteredPorts.map((lp, pIdx) => {
          const pid = `${targetNode.id}-${lp.name || ('p' + (pIdx + 1))}`;
          const prevPort = existingPorts.find(ep => ep.id === pid);
          if (prevPort && (prevPort.locked || (prevPort.child && (prevPort.child.manual || prevPort.child.isCustom)))) {
            return prevPort;
          }
          if (lp.is_uplink) {
            return {
              id: pid,
              label: lp.label || lp.name || `LAN ${pIdx + 1}`,
              role: 'uplink',
              uplink: true,
              link_up: lp.link_up !== false,
              speed_mbps: Number(lp.speed_mbps) || 0,
              child: null
            };
          }
          const nodeWifiMacs = new Set((targetNode.wireless_clients || []).map(w => String(w.mac || '').toLowerCase()).filter(Boolean));
          const nodeWifiIps = new Set((targetNode.wireless_clients || []).map(w => String(w.ip || '')).filter(Boolean));
          const rawClients = (Array.isArray(lp.clients) ? lp.clients : []).filter(cl => {
            const cm = String(cl.mac || '').toLowerCase();
            const cip = String(cl.ip || '');
            return cm && !nextSeen.has(cm) && !remoteApStationMacs.has(cm) && !nodeWifiMacs.has(cm) && !(cip && nodeWifiIps.has(cip));
          });
          const subMeshItem = rawClients.find(cl => {
            const m = findApFor(cl);
            return m && !nextSeen.has(String(m.device_id || '').toLowerCase());
          });
          if (subMeshItem) {
            const subAp = findApFor(subMeshItem);
            const subMac = String(subAp.device_id || '').toLowerCase();
            const subNode = (prevPort?.child && prevPort.child.type !== 'device')
              ? prevPort.child
              : { id: `ap-${subMac.replace(/[:]/g, '')}`, uplinkPort: pid, ports: [], wireless_clients: [] };
            applyApLocalTopology(subNode, subAp, depth + 1, nextSeen);
            return {
              id: pid,
              label: lp.label || lp.name || `LAN ${pIdx + 1}`,
              role: 'node',
              link_up: !!lp.link_up,
              speed_mbps: Number(lp.speed_mbps) || 0,
              child: subNode
            };
          }
          if (rawClients.length === 1) {
            const cl = rawClients[0];
            const cm = String(cl.mac || '').toLowerCase();
            const liveC = clientByMac.get(cm) || {};
            return {
              id: pid,
              label: lp.label || lp.name || `LAN ${pIdx + 1}`,
              role: 'device',
              link_up: !!lp.link_up,
              speed_mbps: Number(lp.speed_mbps) || 0,
              child: {
                id: `dev-${cm.replace(/[:]/g, '')}`,
                type: 'device',
                name: liveC.name || cl.name || 'Wired Client',
                ip: liveC.ip || cl.ip || '',
                mac: cm,
                status: 'online',
                speed_mbps: Number(cl.speed_mbps || lp.speed_mbps) || 0,
                uplinkPort: pid
              }
            };
          }
          if (rawClients.length > 1) {
            return {
              id: pid,
              label: lp.label || lp.name || `LAN ${pIdx + 1}`,
              role: 'node',
              link_up: !!lp.link_up,
              speed_mbps: Number(lp.speed_mbps) || 0,
              child: {
                id: `${pid}-sw`,
                type: 'switch',
                name: `${lp.label || 'LAN'} Switch`,
                ip: '',
                mac: '',
                status: 'online',
                uplinkPort: pid,
                numPorts: rawClients.length,
                ports: rawClients.map((cl, si) => {
                  const cm = String(cl.mac || '').toLowerCase();
                  const liveC = clientByMac.get(cm) || {};
                  const spid = `${pid}-sw-p${si + 1}`;
                  return {
                    id: spid,
                    label: `Port ${si + 1}`,
                    role: 'device',
                    child: {
                      id: `dev-${cm.replace(/[:]/g, '')}`,
                      type: 'device',
                      name: liveC.name || cl.name || 'Wired Client',
                      ip: liveC.ip || cl.ip || '',
                      mac: cm,
                      status: 'online',
                      speed_mbps: Number(cl.speed_mbps || lp.speed_mbps) || 0,
                      uplinkPort: spid
                    }
                  };
                }),
                wireless_clients: []
              }
            };
          }
          return {
            id: pid,
            label: lp.label || lp.name || `LAN ${pIdx + 1}`,
            role: 'empty',
            link_up: !!lp.link_up,
            speed_mbps: Number(lp.speed_mbps) || 0,
            child: null
          };
        });
      };

      if (d.operation_mode) tree.operation_mode = d.operation_mode;
      if (d.operation_mode && ['mesh_node', 'ap', 'repeater', 'bridge', 'wisp', 'router'].includes(d.operation_mode)) {
        tree.type = getMaxnetModeMeta(d.operation_mode).type;
      }

      // 0. Sync WAN uplink carrier & speed from live telemetry (supports array or object ports map)
      if (d.network) {
        if (d.network.wan_speed) tree.wan_speed = String(d.network.wan_speed);
        const rawPorts = d.network.ports;
        const wanPortObj = Array.isArray(rawPorts)
          ? rawPorts.find(p => p && (p.id === 'wan' || p.id === 'wan0' || p.name === 'WAN'))
          : (rawPorts && rawPorts.wan ? rawPorts.wan : null);
        const uplink = d.network.uplink || tree.active_uplink || {};
        const upMode = String(uplink.mode || '').toLowerCase();
        const upConn = uplink.connected === true || uplink.connected === 1 || uplink.connected === 'true';
        const isEthOrPppoeUp = upConn && !['usb_tether', 'repeater', 'disconnected'].includes(upMode);
        if (wanPortObj) {
          const portUp = String(wanPortObj.status || '').toLowerCase() === 'up' || wanPortObj.link_up === true || !!wanPortObj.carrier;
          tree.wan_carrier = portUp || isEthOrPppoeUp;
          const negotiated = Number(wanPortObj.speed_mbps || wanPortObj.speed || uplink.speed_mbps || d.network.wan_speed || 0);
          if (negotiated > 0) tree.wan_speed = String(negotiated);
          if (wanPortObj.duplex) tree.wan_duplex = String(wanPortObj.duplex);
        } else if (isEthOrPppoeUp) {
          tree.wan_carrier = true;
          const negotiated = Number(uplink.speed_mbps || d.network.wan_speed || 0);
          if (negotiated > 0) tree.wan_speed = String(negotiated);
        }
      }

      const discoveryMode = getTopologyDiscoveryMode(tree);
      if (discoveryMode === 'manual') return;

      // 1. Sync Physical LAN Ports using the router's live bridge-port telemetry.
      if (discoveryMode !== 'wireless' && Array.isArray(tree.ports)) {
        tree.ports.forEach((port, pIdx) => {
          if (port.locked || port.link_type === 'wifi_backhaul' || port.role === 'uplink' || (port.child && (port.child.manual || port.child.isCustom))) {
            if (port.child && ['mesh_node', 'ap', 'repeater', 'bridge', 'wisp', 'router'].includes(port.child.type)) {
              const lockedAp = findApFor(port.child);
              if (lockedAp) applyApLocalTopology(port.child, lockedAp, 1, [String(tree.mac || '').toLowerCase()]);
            }
            return;
          }

          const portNum = pIdx + 1;
          const portTag = `LAN ${portNum}`;
          const attachedClients = clients.filter(c => {
            const macLow = String(c.mac || '').toLowerCase();
            if (macLow && (remoteApStationMacs.has(macLow) || remoteApWiredMacs.has(macLow))) return false;
            return c.connected && (c.port === portTag || c.port === `lan${portNum}`);
          });
          const candidates = discoveryMode === 'mac' ? attachedClients.filter(c => c.mac) : attachedClients;
          const stableValue = port.child ? (discoveryMode === 'ip' ? port.child.ip : port.child.mac) : '';

          // Prefer upstream switch/router/AP first if multiple LAN infrastructure nodes share a port, else Maxnet AP
          let routerCandidate = candidates.find(c => {
            if (findApFor(c)) return false;
            const n = (c.name || '').toLowerCase();
            const vend = (c.vendor || '').toLowerCase();
            return /asus|router|gateway|openwrt|mesh|switch|\bap\b|^ap[-_]|[-_]ap$/i.test(n) ||
              /asus|tp-link|netgear|cisco/i.test(vend) ||
              c.device_type === 'router' || c.device_type === 'switch' || c.device_type === 'ap';
          }) || candidates.find(c => !!findApFor(c) || c.device_type === 'ap');

          const existingHeadClient = (port.child && port.child.type !== 'device' && port.child.mac)
            ? candidates.find(c => c.mac && c.mac.toLowerCase() === port.child.mac.toLowerCase())
            : null;
          const matchedClient = routerCandidate || existingHeadClient || candidates.find(c => stableValue && String(discoveryMode === 'ip' ? c.ip : (c.mac || '')).toLowerCase() === String(stableValue).toLowerCase()) || candidates[0];

          if (matchedClient) {
            const matchedAp = findApFor(matchedClient) || (port.child?.type === 'ap' ? findApFor(port.child) : null);
            const hasMultiple = candidates.length > 1;
            const isNetworkNode = !!matchedAp || hasMultiple || matchedClient.device_type === 'router' || matchedClient.device_type === 'switch' || matchedClient.device_type === 'ap' ||
              /asus|router|switch|repeater|access point|mesh|gateway|maxnet|\bap\b|^ap[-_]|[-_]ap$/i.test(matchedClient.name || '') ||
              /asus|router|switch|repeater/i.test(matchedClient.model || '');

            if (isNetworkNode) {
              port.role = 'node';
              const isApHead = !!matchedAp || port.child?.type === 'ap' || port.child?.type === 'mesh_node' || /\bap\b|^ap[-_]|[-_]ap$/i.test(matchedClient.name || '');
              const isMeshChild = (matchedAp?.mode === 'mesh_node') || port.child?.type === 'mesh_node';
              const nodeName = (matchedAp && (matchedAp.telemetry?.hostname || matchedAp.hostname)) ||
                (((routerCandidate || existingHeadClient) && matchedClient.name && !/poco|motorola|oppo|vivo|iphone|samsung|pixel|device/i.test(matchedClient.name)) ? matchedClient.name : (port.child?.name || `LAN ${portNum} Switch / AP`));
              if (!port.child || port.child.role === 'device' || port.child.type === 'device') {
                port.child = {
                  id: `${isApHead ? 'ap' : 'node'}-lan${portNum}-${(matchedClient.mac || '').replace(/[:]/g, '')}`,
                  type: isMeshChild ? 'mesh_node' : (isApHead ? 'ap' : 'router'),
                  mode: matchedAp?.mode || (isMeshChild ? 'mesh_node' : undefined),
                  name: nodeName,
                  model: matchedAp?.model || '',
                  ip: matchedAp?.telemetry?.lan_ip || matchedClient.ip || '',
                  mac: matchedClient.mac || '',
                  status: matchedAp ? (matchedAp.online ? 'online' : 'offline') : 'online',
                  uplinkPort: port.id,
                  numPorts: 4,
                  wifi: matchedAp?.telemetry?.wifi || {},
                  ports: [
                    { id: `node-lan${portNum}-p1`, label: 'LAN 1', role: 'empty', child: null },
                    { id: `node-lan${portNum}-p2`, label: 'LAN 2', role: 'empty', child: null },
                    { id: `node-lan${portNum}-p3`, label: 'LAN 3', role: 'empty', child: null },
                    { id: `node-lan${portNum}-p4`, label: 'LAN 4', role: 'empty', child: null }
                  ],
                  wireless_clients: matchedAp ? formatApStations(matchedAp) : []
                };
              } else {
                if (isMeshChild) port.child.type = 'mesh_node';
                else if (isApHead) port.child.type = 'ap';
                port.child.name = nodeName;
                port.child.model = matchedAp?.model || port.child.model || '';
                port.child.ip = matchedAp?.telemetry?.lan_ip || matchedClient.ip || port.child.ip;
                port.child.mac = matchedClient.mac || port.child.mac;
                port.child.status = matchedAp ? (matchedAp.online ? 'online' : 'offline') : 'online';
                if (matchedAp) {
                  port.child.cpu_pct = matchedAp.telemetry?.cpu_pct ?? port.child.cpu_pct ?? null;
                  port.child.ram_pct = matchedAp.telemetry?.ram_pct ?? port.child.ram_pct ?? null;
                  port.child.temp_c = matchedAp.telemetry?.temp_c ?? port.child.temp_c ?? null;
                  port.child.wifi = matchedAp.telemetry?.wifi || port.child.wifi || {};
                  port.child.wireless_clients = formatApStations(matchedAp);
                } else if (!Array.isArray(port.child.wireless_clients)) {
                  port.child.wireless_clients = [];
                }
                if (!Array.isArray(port.child.ports)) {
                  port.child.ports = [
                    { id: `node-lan${portNum}-p1`, label: 'LAN 1', role: 'empty', child: null },
                    { id: `node-lan${portNum}-p2`, label: 'LAN 2', role: 'empty', child: null },
                    { id: `node-lan${portNum}-p3`, label: 'LAN 3', role: 'empty', child: null },
                    { id: `node-lan${portNum}-p4`, label: 'LAN 4', role: 'empty', child: null }
                  ];
                }
              }

              // If the Mesh Node self-reported its local topology, apply it recursively instead of guessing from trunk FDB
              if (matchedAp && matchedAp.telemetry?.local_topology && Array.isArray(matchedAp.telemetry.local_topology.ports)) {
                applyApLocalTopology(port.child, matchedAp, 1, [String(tree.mac || '').toLowerCase()]);
              } else {
                // Fallback for unmanaged third-party AP/switch trunk
                const headMacLow = String(matchedClient.mac || port.child?.mac || '').toLowerCase();
                const subClients = (routerCandidate || existingHeadClient || (headMacLow && headMacLow === String(port.child?.mac || '').toLowerCase()))
                  ? candidates.filter(c => c.mac && c.mac.toLowerCase() !== headMacLow)
                  : candidates;
                if (Array.isArray(port.child.ports)) {
                  const existingWifiMacs = new Set((port.child.wireless_clients || []).map(w => String(w.mac || '').toLowerCase()).filter(Boolean));
                  const existingWifiIps = new Set((port.child.wireless_clients || []).map(w => String(w.ip || '')).filter(Boolean));
                  let subWiredIdx = 0;
                  subClients.forEach(sc => {
                    const scMac = (sc.mac || '').toLowerCase();
                    const scIp = String(sc.ip || '');
                    if (remoteApStationMacs.has(scMac) || remoteApWiredMacs.has(scMac)) return;
                    if ((scMac && existingWifiMacs.has(scMac)) || (scIp && existingWifiIps.has(scIp))) return;
                    const subAp = findApFor(sc) || (port.child.ports[subWiredIdx]?.child?.type === 'ap' ? findApFor(port.child.ports[subWiredIdx].child) : null);
                    const scClass = typeof classifyLanDevice === 'function' ? classifyLanDevice(sc) : { type: 'client' };
                    const isScWifi = !subAp && (scClass.type === 'phone' || sc.is_wifi === true || sc.is_wifi === 1);
                    if (isScWifi) {
                      if (!port.child.wireless_clients.some(wc => wc.mac && wc.mac.toLowerCase() === scMac)) {
                        port.child.wireless_clients.push({
                          id: `wdev-${scMac.replace(/[:]/g, '')}`,
                          name: sc.name || 'Wireless Device',
                          ip: sc.ip || '',
                          mac: sc.mac || '',
                          status: 'online',
                          band: sc.band || '',
                          linkSpeed: sc.link_speed || ''
                        });
                      }
                    } else if (subWiredIdx < port.child.ports.length) {
                      const pSlot = port.child.ports[subWiredIdx];
                      if (subAp || pSlot.child?.type === 'ap' || pSlot.child?.type === 'mesh_node') {
                        const subMode = subAp?.mode || pSlot.child?.mode || (pSlot.child?.type === 'mesh_node' ? 'mesh_node' : 'ap');
                        pSlot.role = 'node';
                        pSlot.child = {
                          id: `ap-${scMac.replace(/[:]/g, '')}`,
                          type: subMode === 'mesh_node' ? 'mesh_node' : 'ap',
                          mode: subMode,
                          name: subAp?.telemetry?.hostname || subAp?.hostname || pSlot.child?.name || sc.name || (subMode === 'mesh_node' ? 'Mesh Node' : 'Access Point'),
                          model: subAp?.model || pSlot.child?.model || '',
                          ip: subAp?.telemetry?.lan_ip || sc.ip || pSlot.child?.ip || '',
                          mac: sc.mac || pSlot.child?.mac || '',
                          status: subAp ? (subAp.online ? 'online' : 'offline') : 'online',
                          uplinkPort: pSlot.id,
                          numPorts: 4,
                          wifi: subAp?.telemetry?.wifi || pSlot.child?.wifi || {},
                          ports: Array.isArray(pSlot.child?.ports) ? pSlot.child.ports : [
                            { id: `${pSlot.id}-p1`, label: 'LAN 1', role: 'empty', child: null },
                            { id: `${pSlot.id}-p2`, label: 'LAN 2', role: 'empty', child: null },
                            { id: `${pSlot.id}-p3`, label: 'LAN 3', role: 'empty', child: null },
                            { id: `${pSlot.id}-p4`, label: 'LAN 4', role: 'empty', child: null }
                          ],
                          wireless_clients: subAp ? formatApStations(subAp) : (pSlot.child?.wireless_clients || [])
                        };
                        if (subAp) applyApLocalTopology(pSlot.child, subAp, 2, [String(tree.mac || '').toLowerCase(), scMac]);
                      } else {
                        pSlot.role = 'device';
                        pSlot.child = {
                          id: `dev-${scMac.replace(/[:]/g, '')}`,
                          type: 'device',
                          name: sc.name || 'Wired Host',
                          ip: sc.ip || '',
                          mac: sc.mac || '',
                          status: 'online',
                          uplinkPort: pSlot.id
                        };
                      }
                      subWiredIdx++;
                    }
                  });
                  for (let pi = subWiredIdx; pi < port.child.ports.length; pi++) {
                    if (!port.child.ports[pi].child || !port.child.ports[pi].child.isCustom) {
                      port.child.ports[pi].role = 'empty';
                      port.child.ports[pi].child = null;
                    }
                  }
                }
              }
            } else {
              port.role = 'device';
              if (!port.child || port.child.mac !== matchedClient.mac) {
                port.child = {
                  id: `dev-lan${portNum}-${(matchedClient.mac || '').replace(/[:]/g, '')}`,
                  type: 'device',
                  name: matchedClient.name || matchedClient.dns_name || 'Device',
                  ip: matchedClient.ip || '',
                  mac: matchedClient.mac || '',
                  status: 'online',
                  uplinkPort: port.id
                };
              } else {
                port.child.name = matchedClient.name || matchedClient.dns_name || port.child.name;
                port.child.ip = matchedClient.ip || port.child.ip;
                port.child.status = 'online';
              }
            }
          } else if ((port.role === 'device' || port.role === 'node') && (!port.child || !port.child.isCustom)) {
            port.role = 'empty';
            port.child = null;
          }
        });
      }

      // 1b. Attach any online wireless-backhaul MAXNET Peer (Repeater, Mesh Node, AP, WISP) not already placed on a LAN port
      if (Array.isArray(tree.ports)) {
        const placedPeerIDs = new Set();
        const markPlaced = (n) => {
          if (!n) return;
          if (n.mac) placedPeerIDs.add(String(n.mac).toLowerCase());
          if (n.ip) placedPeerIDs.add(String(n.ip).trim());
          if (Array.isArray(n.sta_macs)) n.sta_macs.forEach(s => { if (s) placedPeerIDs.add(String(s).toLowerCase()); });
          if (Array.isArray(n.ports)) n.ports.forEach(pp => { if (pp.child) markPlaced(pp.child); });
        };
        tree.ports.forEach(p => { if (p.child) markPlaced(p.child); });

        onlineMaxnetPeers.forEach((ap, idx) => {
          const bh = ap.telemetry?.backhaul || ap.backhaul || {};
          if (bh.type !== 'wifi') return;
          const apMac = String(ap.device_id || '').toLowerCase();
          const apIp = String(ap.telemetry?.lan_ip || ap.ip || '').trim();
          const staList = Array.isArray(ap.sta_macs) ? ap.sta_macs : (Array.isArray(ap.telemetry?.sta_macs) ? ap.telemetry.sta_macs : []);
          const alreadyPlaced = (apMac && placedPeerIDs.has(apMac)) || (apIp && placedPeerIDs.has(apIp)) || staList.some(s => placedPeerIDs.has(String(s).toLowerCase()));
          if (alreadyPlaced) return;

          const mm = getMaxnetModeMeta(ap.mode);
          const wpid = `root-wmesh-${apMac ? apMac.replace(/[:]/g, '') : (idx + 1)}`;
          const childNode = {
            id: `ap-${apMac ? apMac.replace(/[:]/g, '') : (idx + 1)}`,
            type: mm.type,
            mode: ap.mode || mm.type,
            name: ap.telemetry?.hostname || ap.hostname || mm.modelLabel,
            ip: apIp,
            mac: apMac,
            uplinkPort: wpid,
            ports: [],
            wireless_clients: []
          };
          applyApLocalTopology(childNode, ap, 1, [rootMacLow]);
          tree.ports.push({
            id: wpid,
            label: `${mm.modelLabel}`,
            short_label: mm.chip,
            role: 'node',
            link_type: 'wifi_backhaul',
            link_up: true,
            speed_mbps: Number(bh.link_mbps) || 866,
            child: childNode
          });
          if (apMac) placedPeerIDs.add(apMac);
        });
      }

      // 2. Sync Direct Wireless Clients on Host Gateway (excluding clients & MACs owned by remote MAXNET peers)
      if (!Array.isArray(tree.wireless_clients)) tree.wireless_clients = [];

      const activeWifi = [];
      clients.forEach(c => {
        const macLow = String(c.mac || '').toLowerCase();
        const ipStr = String(c.ip || '').trim();
        if (macLow && (remoteApStationMacs.has(macLow) || remoteApWiredMacs.has(macLow) || apByKey.has(macLow))) return;
        if (ipStr && (apByKey.has(ipStr) || remoteApStationIps.has(ipStr) || remoteApWiredIps.has(ipStr))) return;
        const isWifi = c.port === 'WiFi' || (c.conn_type && c.conn_type.includes('WiFi')) || c.is_wifi || (!c.port?.startsWith('LAN ') && c.port !== 'LOCAL (Router)');
        if (isWifi && c.connected === true) {
          activeWifi.push(c);
        }
      });
      wifiClients.forEach(wc => {
        if (wc.ap_id && wc.ap_id !== 'root') return;
        const wcMac = String(wc.mac || '').toLowerCase();
        const wcIp = String(wc.ip || '').trim();
        if (wcMac && (remoteApStationMacs.has(wcMac) || remoteApWiredMacs.has(wcMac) || apByKey.has(wcMac))) return;
        if (wcIp && (apByKey.has(wcIp) || remoteApStationIps.has(wcIp) || remoteApWiredIps.has(wcIp))) return;
        if (!activeWifi.some(c => c.mac && c.mac.toLowerCase() === wcMac)) {
          activeWifi.push(wc);
        }
      });

      // Update or add active wireless clients
      activeWifi.forEach(wc => {
        const identity = String(wc.mac || wc.ip || '').toLowerCase();
        if (Array.isArray(tree.discovery_exclusions) && tree.discovery_exclusions.includes(identity)) return;
        const existing = tree.wireless_clients.find(item =>
          (wc.mac && item.mac && item.mac.toLowerCase() === wc.mac.toLowerCase()) ||
          (!wc.mac && wc.ip && item.ip === wc.ip)
        );
        if (existing) {
          existing.status = 'online';
          if (!existing.manual) {
            existing.name = wc.name || existing.name || 'Wi-Fi Device';
            existing.ip = wc.ip || existing.ip;
            existing.band = wc.band || existing.band || '';
            existing.linkSpeed = wc.link_speed || existing.linkSpeed || '';
          }
        } else {
          tree.wireless_clients.push({
            id: `wdev-${(wc.mac || '').replace(/[:]/g, '')}`,
            name: wc.name || 'Wi-Fi Device',
            ip: wc.ip || '',
            mac: wc.mac || '',
            status: 'online',
            band: wc.band || '',
            linkSpeed: wc.link_speed || '',
            discovered: true
          });
        }
      });

      // Mark disconnected clients as offline (keep cached/manual entries so Settings clearly distinguishes Online vs Offline)
      tree.wireless_clients.forEach(item => {
        const hit = activeWifi.some(wc =>
          (wc.mac && item.mac && wc.mac.toLowerCase() === item.mac.toLowerCase()) ||
          (!wc.mac && wc.ip && item.ip === wc.ip)
        );
        item.status = hit ? 'online' : 'offline';
      });
      tree.wireless_clients = tree.wireless_clients.filter(item => {
        if (item.manual || item.status === 'online') return true;
        const iMac = String(item.mac || '').toLowerCase();
        const iIp = String(item.ip || '').trim();
        return clients.some(c => (iMac && c.mac && c.mac.toLowerCase() === iMac) || (iIp && c.ip === iIp));
      });

      // 3. Sync USB Ports dynamically from real hardware detection (No 4 empty USB ports pre-filled)
      if (tree.usb_config && !tree.usb_config.locked) {
        const detectedUsb = [];
        usbDevices.forEach((u, uIdx) => {
          if (u.status === 'online' || u.product || u.connected) {
            const isStorage = (u.device_type === 'storage' || u.device_type === 'ssd' || u.device_type === 'pendrive' || u.has_storage);
            detectedUsb.push({
              id: `usb-${uIdx + 1}`,
              label: `USB ${uIdx + 1}`,
              role: isStorage ? 'storage' : 'phone',
              name: u.product || (isStorage ? 'NVMe SSD Storage' : 'USB 3.0 Mobile Modem'),
              speed: (u.speed_mbps && u.speed_mbps < 1000) ? 'usb2' : 'usb3'
            });
          }
        });
        tree.usb_config.ports = detectedUsb;
        tree.usb_config.num_ports = detectedUsb.length;
      }
    }

export function normalizeTopologyTree(rawData, defaultLanIp, defaultMac) {
      if (!rawData) return createDefaultTopologyTree(defaultLanIp, defaultMac);

      const stripLayoutJsonClone = (obj) => JSON.parse(JSON.stringify(obj, (k, v) => k === '_layout' ? undefined : v));

      if (rawData.tree && rawData.tree.id === 'root') {
        const tree = stripLayoutJsonClone(rawData.tree);
        if (tree.ip) tree.ip = String(tree.ip).split(/[\s,]+/)[0].replace(/\/\d+$/, '');
        validateAndFixNodeTree(tree);
        return tree;
      }

      if (rawData.id === 'root' && Array.isArray(rawData.ports)) {
        const tree = stripLayoutJsonClone(rawData);
        if (tree.ip) tree.ip = String(tree.ip).split(/[\s,]+/)[0].replace(/\/\d+$/, '');
        validateAndFixNodeTree(tree);
        return tree;
      }

      const legacyPorts = rawData.ports || rawData;
      const tree = createDefaultTopologyTree(defaultLanIp, defaultMac);

      if (legacyPorts && typeof legacyPorts === 'object') {
        [1, 2, 3, 4].forEach(idx => {
          const key = 'lan' + idx;
          const lp = legacyPorts[key];
          if (!lp) return;
          const port = tree.ports[idx - 1];
          if (!port) return;

          if (lp.mode === 'empty') {
            port.role = 'empty';
            port.child = null;
          } else if (lp.mode === 'direct' && lp.device) {
            port.role = 'device';
            port.child = {
              id: 'dev-' + idx + '-' + Date.now().toString(36),
              type: 'device',
              name: lp.device.name || 'Device',
              ip: lp.device.ip || '',
              mac: lp.device.mac || '',
              uplinkPort: port.id
            };
          } else if (lp.mode === 'layer2_ap') {
            port.role = 'node';
            const ap = lp.ap || {};
            const childNode = {
              id: 'node-' + (ap.name ? ap.name.replace(/\s+/g, '-').toLowerCase() : 'ap-' + idx),
              type: 'ap',
              name: ap.name || 'Access Point',
              ip: ap.ip || '--',
              mac: ap.mac || '',
              uplinkPort: port.id,
              numPorts: 4,
              ports: [],
              wireless_clients: []
            };
            for (let p = 1; p <= 4; p++) {
              childNode.ports.push({
                id: childNode.id + '-lan' + p,
                label: 'LAN ' + p,
                role: 'empty',
                child: null
              });
            }

            const l3List = Array.isArray(lp.layer3_devices) ? lp.layer3_devices : [];
            let wiredPortIdx = 0;
            l3List.forEach((item, iIdx) => {
              const isWifi = (item.conn_type && (item.conn_type.includes('WiFi') || item.conn_type.includes('wifi') || item.conn_type.includes('GHz')));
              const isRouter = !!(item.is_router || (item.name && item.name.toLowerCase().includes('router')) || item.conn_type === 'Router / Sub-AP');

              if (isWifi && !isRouter) {
                childNode.wireless_clients.push({
                  name: item.name || 'Wireless Client',
                  ip: item.ip || '',
                  mac: item.mac || '',
                  band: (item.conn_type && item.conn_type.includes('5G')) ? '5G' : '2.4G',
                  linkSpeed: item.link_speed || (item.conn_type && item.conn_type.includes('5G') ? '433 Mbps' : '72 Mbps')
                });
              } else if (isRouter) {
                if (wiredPortIdx < childNode.ports.length) {
                  const targetPort = childNode.ports[wiredPortIdx++];
                  targetPort.role = 'node';
                  const subNode = {
                    id: 'node-sub-' + iIdx,
                    type: 'router',
                    name: item.name || 'Sub-Router',
                    ip: item.ip || '',
                    mac: item.mac || '',
                    uplinkPort: targetPort.id,
                    numPorts: 4,
                    ports: [],
                    wireless_clients: []
                  };
                  for (let sp = 1; sp <= 4; sp++) {
                    subNode.ports.push({ id: subNode.id + '-lan' + sp, label: 'LAN ' + sp, role: 'empty', child: null });
                  }
                  targetPort.child = subNode;
                }
              } else {
                if (wiredPortIdx < childNode.ports.length) {
                  const targetPort = childNode.ports[wiredPortIdx++];
                  targetPort.role = 'device';
                  targetPort.child = {
                    id: 'dev-l3-' + iIdx,
                    type: 'device',
                    name: item.name || 'Wired Client',
                    ip: item.ip || '',
                    mac: item.mac || '',
                    uplinkPort: targetPort.id
                  };
                }
              }
            });

            port.child = childNode;
          }
        });
      }

      validateAndFixNodeTree(tree);
      return tree;
    }

export function validateAndFixNodeTree(node) {
      if (!node || typeof node !== 'object') return;
      if (!node.id) node.id = 'node-' + Math.random().toString(36).substr(2, 6);
      if (!node.type) node.type = (node.id === 'root' ? 'router' : 'device');

      if (node.id === 'root') {
        if (!node.wan_mode) node.wan_mode = 'standard';
        if (!node.wan_speed) node.wan_speed = '1000';
        if (!node.usb_config || typeof node.usb_config !== 'object') {
          node.usb_config = { mode: 'hub', num_ports: 0, speed_std: 'usb3', ports: [] };
        }
      }

      if (node.type !== 'device') {
        if (!node.numPorts || typeof node.numPorts !== 'number' || node.numPorts < 1) {
          node.numPorts = Array.isArray(node.ports) && node.ports.length > 0 ? node.ports.length : 4;
        }
        if (node.numPorts > 48) node.numPorts = 48;

        if (!Array.isArray(node.ports)) node.ports = [];

        const hasVirtualMeshPorts = node.ports.some(p => p && p.link_type === 'wifi_backhaul');
        if (hasVirtualMeshPorts && node.ports.length > node.numPorts) {
          node.numPorts = Math.min(48, node.ports.length);
        }

        while (node.ports.length < node.numPorts) {
          const idx = node.ports.length + 1;
          node.ports.push({
            id: node.id + '-lan' + idx,
            label: 'LAN ' + idx,
            role: 'empty',
            child: null
          });
        }
        if (node.ports.length > node.numPorts) {
          node.ports = node.ports.slice(0, node.numPorts);
        }

        node.ports.forEach((p, idx) => {
          if (!p.id) p.id = node.id + '-lan' + (idx + 1);
          if (!p.label) p.label = 'LAN ' + (idx + 1);
          if (!p.role) p.role = p.child ? (p.child.type === 'device' ? 'device' : 'node') : 'empty';
          if (p.child) {
            p.child.uplinkPort = p.id;
            validateAndFixNodeTree(p.child);
          }
        });

        if (!Array.isArray(node.wireless_clients)) {
          node.wireless_clients = [];
        }


      }
    }

export function collectUsedIps(tree, excludeSlotId) {
      const ips = new Set();
      function walk(node) {
        if (!node) return;
        if (node.ip && node.id !== excludeSlotId) ips.add(node.ip.trim());
        if (Array.isArray(node.wireless_clients)) {
          node.wireless_clients.forEach((wc, i) => {
            const slotId = node.id + '-wifi-' + i;
            if (wc.ip && slotId !== excludeSlotId) ips.add(wc.ip.trim());
          });
        }
        if (Array.isArray(node.ports)) {
          node.ports.forEach(port => {
            if (port.child) {
              if (port.child.type === 'device') {
                if (port.child.ip && port.id !== excludeSlotId && port.child.id !== excludeSlotId) {
                  ips.add(port.child.ip.trim());
                }
              } else {
                walk(port.child);
              }
            }
          });
        }
      }
      walk(tree);
      return ips;
    }

export function findNodeById(tree, id) {
      if (!tree) return null;
      if (tree.id === id) return tree;
      if (Array.isArray(tree.ports)) {
        for (const p of tree.ports) {
          if (p.child) {
            if (p.child.id === id) return p.child;
            const found = findNodeById(p.child, id);
            if (found) return found;
          }
        }
      }
      return null;
    }

export function findPortById(tree, portId) {
      if (!tree) return null;
      if (Array.isArray(tree.ports)) {
        for (const p of tree.ports) {
          if (p.id === portId) return { port: p, parentNode: tree };
          if (p.child && p.child.type !== 'device') {
            const found = findPortById(p.child, portId);
            if (found) return found;
          }
        }
      }
      return null;
    }

export function validateTopologyTree(tree) {
      if (!tree) return { valid: false, error: 'Empty topology tree' };
      const seenIps = new Map();
      let errorMsg = null;

      function checkIp(ip, ownerDesc) {
        if (!ip) return;
        const clean = String(ip).trim();
        if (!clean || clean === '--' || clean === '0.0.0.0') return;
        if (seenIps.has(clean)) {
          errorMsg = `Duplicate IP address ${clean} used by "${ownerDesc}" and "${seenIps.get(clean)}"`;
          return false;
        }
        seenIps.set(clean, ownerDesc);
        return true;
      }

      function walk(node, path) {
        if (errorMsg) return;
        if (!node) return;
        const desc = `${node.name || node.type} (${path})`;
        if (node.ip) checkIp(node.ip, desc);
        if (errorMsg) return;

        if (Array.isArray(node.wireless_clients)) {
          node.wireless_clients.forEach((wc, i) => {
            if (errorMsg) return;
            checkIp(wc.ip, `Wireless Client ${wc.name || i + 1} on ${node.name || path}`);
          });
        }
        if (errorMsg) return;

        if (Array.isArray(node.ports)) {
          node.ports.forEach((p, idx) => {
            if (errorMsg) return;
            if (p.role === 'device' && p.child) {
              checkIp(p.child.ip, `Device ${p.child.name || 'Device'} on ${path} -> ${p.label}`);
            } else if (p.role === 'node' && p.child) {
              walk(p.child, `${path} -> ${p.label}`);
            }
          });
        }
      }

      walk(tree, tree.name || 'Root Router');
      if (errorMsg) return { valid: false, error: errorMsg };
      return { valid: true };
    }

export function synthesizeLegacyPorts(tree) {
      const ports = {};
      [1, 2, 3, 4].forEach(idx => {
        const key = 'lan' + idx;
        const p = (tree && tree.ports && tree.ports[idx - 1]) || null;
        if (!p || p.role === 'empty' || !p.child) {
          ports[key] = { portIndex: idx, mode: 'empty', device: null };
        } else if (p.role === 'device') {
          ports[key] = {
            portIndex: idx,
            mode: 'direct',
            device: {
              name: p.child.name || 'Direct Client',
              ip: p.child.ip || '',
              mac: p.child.mac || ''
            }
          };
        } else if (p.role === 'node') {
          const child = p.child;
          const l3Devices = [];
          if (Array.isArray(child.ports)) {
            child.ports.forEach(cp => {
              if (cp.role === 'device' && cp.child) {
                l3Devices.push({
                  name: cp.child.name || 'Wired Device',
                  ip: cp.child.ip || '',
                  mac: cp.child.mac || '',
                  conn_type: 'LAN Port'
                });
              } else if (cp.role === 'node' && cp.child) {
                l3Devices.push({
                  name: cp.child.name || 'Cascaded Router',
                  ip: cp.child.ip || '',
                  mac: cp.child.mac || '',
                  conn_type: 'Router / Sub-AP',
                  is_router: true
                });
              }
            });
          }
          if (Array.isArray(child.wireless_clients)) {
            child.wireless_clients.forEach(wc => {
              l3Devices.push({
                name: wc.name || 'Wireless Device',
                ip: wc.ip || '',
                mac: wc.mac || '',
                conn_type: (wc.band === '5G' ? '5GHz WiFi' : '2.4GHz WiFi')
              });
            });
          }
          ports[key] = {
            portIndex: idx,
            mode: 'layer2_ap',
            ap: {
              name: child.name || 'Access Point',
              ip: child.ip || '',
              mac: child.mac || '',
              model: child.type === 'switch' ? 'Ethernet Switch' : 'Access Point'
            },
            layer3_devices: l3Devices
          };
        }
      });
      return ports;
    }

export function renderUsbPortsSettingList(node, layerColor) {
      if (!node.usb_config || !Array.isArray(node.usb_config.ports) || node.usb_config.ports.length === 0) {
        return `
          <div style="font-size:11.5px; color:var(--text-dim); padding:10px 14px; font-style:italic; background:rgba(255,255,255,0.02); border-radius:6px; margin:6px 0;">
            No external USB devices detected on host port.
          </div>
        `;
      }
      const ports = node.usb_config.ports;
      return ports.map((p, pIdx) => {
        const isConn = p.role && p.role !== 'empty';
        const isPhone = p.role === 'phone';
        const isStorage = p.role === 'storage';
        const isTailscale = p.role === 'tailscale';
        const isUsb3 = (p.speed === 'usb3' || (!p.speed && pIdx !== 1));
        const speedLabel = isUsb3 ? '5 Gbps (SuperSpeed)' : '480 Mbps (HighSpeed)';

        let roleDesc = 'Empty / Disconnected Port';
        if (isPhone) roleDesc = `Tethered Phone / 5G Modem &bull; ${escapeHtml(p.name || 'Cellular Modem')} &bull; ${speedLabel}`;
        else if (isStorage) roleDesc = `External NVMe/SSD Storage &bull; ${escapeHtml(p.name || 'Storage Drive')} &bull; ${speedLabel}`;
        else if (isTailscale) roleDesc = `Remote Tailscale / WireGuard Node &bull; ${escapeHtml(p.name || 'Mesh Peer')}`;
        else if (isConn) roleDesc = `Connected USB Peripheral &bull; ${escapeHtml(p.name || 'USB Device')} &bull; ${speedLabel}`;

        return `
          <div class="setting-row-item" id="topoUsbRow_${escapeHtml(p.id || ('usb-' + (pIdx + 1)))}" style="flex-direction:column; align-items:stretch; gap:8px; border-bottom:1px solid rgba(255,255,255,0.035); padding:10px 14px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
              <div class="setting-label-col" style="flex:1; min-width:0;">
                <div style="display:flex; align-items:center; gap:6px;">
                  <span class="setting-label-bold" style="color:#38bdf8; font-weight:700;">${escapeHtml(p.label || ('USB ' + (pIdx + 1)))}</span>
                  <span class="card-badge" style="font-size:8.5px; ${isUsb3 ? 'color:#38bdf8; border-color:#38bdf8;' : 'color:#a1a1aa; border-color:#a1a1aa;'}">${isUsb3 ? 'USB 3.0 (5 Gbps)' : 'USB 2.0 (480 Mbps)'}</span>
                </div>
                <span class="setting-label-sub">${roleDesc}</span>
              </div>
              ${isConn ? `
                <button type="button" class="topo-remove-btn" onclick="onUsbPortChange(${pIdx}, 'role', 'empty')" title="Disconnect USB Port">
                  <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  <span>Remove</span>
                </button>
              ` : ''}
            </div>

            <div style="display:flex; flex-direction:column; gap:8px; width:100%;">
              <select class="mh-input" onchange="onUsbPortChange(${pIdx}, 'role', this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                <option value="empty" ${p.role === 'empty' ? 'selected' : ''}>Empty (Disconnected)</option>
                <option value="phone" ${p.role === 'phone' ? 'selected' : ''}>Tethered Phone / 5G Modem (5 Gbps)</option>
                <option value="storage" ${p.role === 'storage' ? 'selected' : ''}>External NVMe/SSD Storage (5 Gbps)</option>
                <option value="tailscale" ${p.role === 'tailscale' ? 'selected' : ''}>Tailscale / WireGuard Remote Node</option>
                <option value="device" ${(p.role === 'device' || p.role === 'custom') ? 'selected' : ''}>Custom USB Peripheral</option>
              </select>

              ${isConn ? `
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; width:100%;">
                  <input type="text" class="mh-input" placeholder="Device Label" value="${escapeHtml(p.name || '')}" oninput="onUsbPortChange(${pIdx}, 'name', this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                  <select class="mh-input" onchange="onUsbPortChange(${pIdx}, 'speed', this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                    <option value="usb3" ${isUsb3 ? 'selected' : ''}>USB 3.0 (5 Gbps SuperSpeed)</option>
                    <option value="usb2" ${!isUsb3 ? 'selected' : ''}>USB 2.0 (480 Mbps HighSpeed)</option>
                  </select>
                </div>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');
    }

export async function onWanModeChange(newMode, forceApply = false) {
      if (S._wanModeInflight && !forceApply) return;
      S._wanModeInflight = true;
      const selEl = document.getElementById('topoWanModeSelect');
      if (selEl) selEl.disabled = true;
      const prevMode = (window._topoTree && window._topoTree.wan_mode) || 'standard';
      const restoreWanSelect = () => {
        if (selEl) selEl.value = prevMode;
        if (window._topoTree) {
          window._topoTree.wan_mode = prevMode;
          renderTopologyLayersUI(window._topoTree);
        }
      };
      const modeLabels = {
        'standard': 'Standard WAN Uplink',
        'wan_as_lan': 'WAN as LAN (5th LAN port)',
        'lan_as_wan_1': 'LAN 1 as Secondary WAN Failover',
        'lan_as_wan_4': 'LAN 4 as Secondary WAN Failover'
      };
      if (typeof showToast === 'function') {
        showToast(`Applying ${modeLabels[newMode] || newMode}...`, 'info');
      }
      try {
        const res = await apiFetch('/cgi-bin/network', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'set_wan_mode',
            mode: newMode,
            force: forceApply,
            auto_rollback: true
          })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const resp = await res.json();
        if (resp.confirm_required) {
          const proceed = await customConfirm(
            resp.message || `Confirm remapping ${resp.port || 'port'}?`,
            'Active Port Disconnect Warning',
            'Apply Anyway',
            true
          );
          if (proceed) {
            return await onWanModeChange(newMode, true);
          }
          restoreWanSelect();
          return;
        }
        if (resp.status !== 'ok') {
          if (typeof showToast === 'function') {
            showToast(resp.message || 'Failed to remap WAN/LAN port.', 'error');
          }
          restoreWanSelect();
          return;
        }

        const appliedMode = resp.wan_mode || newMode;
        if (window._topoTree) {
          window._topoTree.wan_mode = appliedMode;
          renderTopologyLayersUI(window._topoTree);
        }
        updateWanAsLanUI(appliedMode === 'wan_as_lan');
        const wanToggle = document.getElementById('netWanAsLanToggle');
        if (wanToggle) wanToggle.checked = (appliedMode === 'wan_as_lan');
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();

        if (resp.rollback_pending) {
          const keep = await customConfirm(
            `Port mapping switched to ${modeLabels[appliedMode] || appliedMode}. Keep this configuration? (Auto-reverts in 45s if unconfirmed.)`,
            'Confirm Port Mapping',
            'Keep Mapping'
          );
          const cbAction = keep ? 'confirm_wan_mode' : 'rollback_wan_mode';
          const cbHttp = await apiFetch('/cgi-bin/network', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: cbAction })
          });
          if (!cbHttp.ok) throw new Error(`HTTP ${cbHttp.status}`);
          const cbRes = await cbHttp.json();
          const finalMode = cbRes.wan_mode || (keep ? appliedMode : prevMode);
          const keptActual = keep && finalMode === appliedMode;
          if (window._topoTree) {
            window._topoTree.wan_mode = finalMode;
            renderTopologyLayersUI(window._topoTree);
          }
          if (selEl) selEl.value = finalMode;
          updateWanAsLanUI(finalMode === 'wan_as_lan');
          if (wanToggle) wanToggle.checked = (finalMode === 'wan_as_lan');
          if (typeof showToast === 'function') {
            if (keep && !keptActual) {
              showToast(`Confirmation timed out; hardware remained at ${modeLabels[finalMode] || finalMode}.`, 'warning');
            } else {
              showToast(cbRes.message || (keptActual ? 'Port mapping confirmed!' : 'Reverted port mapping.'), keptActual ? 'success' : 'info');
            }
          }
        } else if (typeof showToast === 'function') {
          showToast(resp.message || 'WAN/LAN port mode applied!', 'success');
        }

        if (typeof loadWanInterfaceConfig === 'function') loadWanInterfaceConfig();
        if (typeof fetchNetworkConfig === 'function') fetchNetworkConfig();
        if (typeof fetchTopologyLayers === 'function') fetchTopologyLayers();
      } catch (err) {
        if (typeof showToast === 'function') showToast('Error applying WAN port mode: ' + err.message, 'error');
        restoreWanSelect();
      } finally {
        if (!forceApply) S._wanModeInflight = false;
        if (selEl && !forceApply) selEl.disabled = false;
      }
    }

export function onWanSpeedChange(newSpeed) {
      if (!window._topoTree) return;
      window._topoTree.wan_speed = newSpeed;
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onUsbModeChange(newMode) {
      if (!window._topoTree) return;
      if (!window._topoTree.usb_config) window._topoTree.usb_config = { mode: newMode, num_ports: 4, ports: [] };
      window._topoTree.usb_config.mode = newMode;
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onUsbPortCountChange(count) {
      if (!window._topoTree) return;
      if (isNaN(count) || count < 0) count = 0;
      if (count > 8) count = 8;
      if (!window._topoTree.usb_config) window._topoTree.usb_config = { mode: 'hub', num_ports: count, ports: [] };
      const usbCfg = window._topoTree.usb_config;
      usbCfg.locked = true;
      usbCfg.num_ports = count;
      usbCfg.ports = usbCfg.ports || [];
      while (usbCfg.ports.length < count) {
        const idx = usbCfg.ports.length + 1;
        usbCfg.ports.push({
          id: 'usb-' + idx,
          label: 'USB ' + idx,
          role: 'empty',
          name: '',
          speed: 'usb3'
        });
      }
      if (usbCfg.ports.length > count) {
        usbCfg.ports = usbCfg.ports.slice(0, count);
      }
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onUsbPortChange(pIdx, field, val) {
      if (!window._topoTree || !window._topoTree.usb_config) return;
      const usbCfg = window._topoTree.usb_config;
      if (!Array.isArray(usbCfg.ports) || !usbCfg.ports[pIdx]) return;
      usbCfg.locked = true;
      usbCfg.ports[pIdx][field] = val;
      if (field === 'role' && val === 'empty') {
        usbCfg.ports[pIdx].name = '';
      } else if (field === 'role' && val === 'phone' && !usbCfg.ports[pIdx].name) {
        usbCfg.ports[pIdx].name = 'Samsung Galaxy S21 FE 5G';
        usbCfg.ports[pIdx].speed = 'usb3';
      } else if (field === 'role' && val === 'storage' && !usbCfg.ports[pIdx].name) {
        usbCfg.ports[pIdx].name = 'NVMe SSD Storage';
        usbCfg.ports[pIdx].speed = 'usb3';
      }
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function triggerTopologyAutoSave() {
      window._topoLocalSaveUntil = Date.now() + 8000;
      clearTimeout(S._topoAutoSaveTimer);
      S._topoAutoSaveTimer = setTimeout(() => {
        saveTopologyLayersConfig(true);
      }, 1200);
    }

export function onNodePortCountChange(nodeId, newCount) {
      if (!window._topoTree) return;
      const node = findNodeById(window._topoTree, nodeId);
      if (!node || node.type === 'device') return;
      let count = parseInt(newCount, 10);
      if (isNaN(count) || count < 1) count = 1;
      if (count > 48) count = 48;
      node.numPorts = count;
      node.manual = true;
      lockTopologyNodeParent(nodeId);
      validateAndFixNodeTree(node);
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onPortRoleChange(portId, newRole) {
      if (!window._topoTree) return;
      const res = findPortById(window._topoTree, portId);
      if (!res) return;
      const { port } = res;
      port.role = newRole;
      port.locked = true;

      if (newRole === 'empty') {
        port.child = null;
      } else if (newRole === 'device') {
        port.child = {
          id: 'dev-' + Date.now().toString(36),
          type: 'device',
          manual: true,
          name: 'New device',
          ip: '',
          mac: '',
          uplinkPort: port.id
        };
      } else if (newRole === 'node') {
        const childNode = {
          id: 'node-' + Date.now().toString(36),
          type: 'router',
          manual: true,
          name: 'New router',
          ip: '',
          mac: '',
          uplinkPort: port.id,
          numPorts: 4,
          ports: [],
          wireless_clients: []
        };
        for (let p = 1; p <= 4; p++) {
          childNode.ports.push({
            id: childNode.id + '-lan' + p,
            label: 'LAN ' + p,
            role: 'empty',
            child: null
          });
        }
        port.child = childNode;
      }
      markTopologyPortManual(port);
      if (res.parentNode && res.parentNode.id !== 'root') {
        lockTopologyNodeParent(res.parentNode.id);
      }

      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onSelectPortDevice(portId, chosenIp) {
      if (!window._topoTree) return;
      const res = findPortById(window._topoTree, portId);
      if (!res || !res.port.child) return;
      const child = res.port.child;

      if (chosenIp === '__manual__') {
        markTopologyPortManual(res.port);
        renderTopologyLayersUI(window._topoTree);
        return;
      }
      const avail = getAvailableNetworkClients();
      const c = avail.find(item => item.ip === chosenIp);
      if (c) {
        child.name = c.name || c.model || 'Device';
        child.ip = c.ip || '';
        child.mac = c.mac || '';
      } else if (chosenIp) {
        child.ip = chosenIp;
      }
      markTopologyPortManual(res.port);
      if (res.parentNode && res.parentNode.id !== 'root') lockTopologyNodeParent(res.parentNode.id);
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onCustomPortDeviceChange(portId, field, value) {
      if (!window._topoTree) return;
      const res = findPortById(window._topoTree, portId);
      if (!res || !res.port.child) return;
      res.port.child[field] = value;
      markTopologyPortManual(res.port);
      if (res.parentNode && res.parentNode.id !== 'root') lockTopologyNodeParent(res.parentNode.id);
      updateValidationNotice();
      triggerTopologyAutoSave();
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onSelectPortNodeClient(portId, chosenIp) {
      if (!window._topoTree) return;
      const res = findPortById(window._topoTree, portId);
      if (!res || !res.port.child) return;
      const child = res.port.child;
      const avail = getAvailableNetworkClients();
      const c = avail.find(item => item.ip === chosenIp);
      if (c) {
        child.name = c.name || 'Access Point';
        child.ip = c.ip || '';
        child.mac = c.mac || '';
      } else if (chosenIp) {
        child.ip = chosenIp;
      }
      markTopologyPortManual(res.port);
      if (res.parentNode && res.parentNode.id !== 'root') lockTopologyNodeParent(res.parentNode.id);
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function onNodeFieldChange(nodeId, field, value) {
      if (!window._topoTree) return;
      const node = findNodeById(window._topoTree, nodeId);
      if (!node) return;
      node[field] = value;
      node.manual = true;
      window._topoTree.discovery_mode = 'manual';
      localStorage.setItem('maxnet_topology_discovery_mode', 'manual');
      lockTopologyNodeParent(nodeId);
      const titleEl = document.getElementById('topoNodeTitle_' + nodeId);
      if (titleEl) {
        titleEl.textContent = node.name || (nodeId === 'root' ? 'Host Gateway' : 'Device');
      }
      const subEl = document.getElementById('topoNodeSub_' + nodeId);
      if (subEl) {
        subEl.textContent = [node.ip || '', node.mac || '', subEl.dataset.linkInfo || ''].filter(Boolean).join(' • ');
      }
      updateValidationNotice();
      triggerTopologyAutoSave();
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export async function onRemoveTopologyNode(nodeId) {
      if (!window._topoTree) return;
      const targetNode = findNodeById(window._topoTree, nodeId);
      const ok = await customConfirm(
        `Remove "${targetNode?.name || 'this node'}" from the topology diagram?`,
        'Remove Node',
        'Remove',
        false,
        { cancelText: 'Cancel', tone: 'danger' }
      );
      if (!ok) return;
      function removeFrom(tree) {
        if (!tree || !Array.isArray(tree.ports)) return false;
        for (const port of tree.ports) {
          if (port.child && port.child.id === nodeId) {
            port.role = 'empty';
            port.child = null;
            port.locked = true;
            return true;
          }
          if (port.child && port.child.type !== 'device') {
            if (removeFrom(port.child)) return true;
          }
        }
        return false;
      }
      if (removeFrom(window._topoTree)) {
        triggerTopologyAutoSave();
        renderTopologyLayersUI(window._topoTree);
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
        if (typeof showToast === 'function') showToast('Node removed from topology', 'info');
      }
    }

export function onAddWirelessClient(nodeId) {
      if (!window._topoTree) return;
      const node = findNodeById(window._topoTree, nodeId);
      if (!node) return;
      if (!Array.isArray(node.wireless_clients)) node.wireless_clients = [];
      const avail = getAvailableNetworkClients();
      const usedIps = collectUsedIps(window._topoTree);
      const freeClient = avail.find(c => !usedIps.has(c.ip)) || { name: 'WiFi Device', ip: '', mac: '' };
      node.wireless_clients.push({
        name: freeClient.name || 'Wireless Device',
        ip: freeClient.ip || '',
        mac: freeClient.mac || '',
        band: '5G',
        linkSpeed: '433 Mbps',
        manual: true
      });
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export async function onRemoveWirelessClient(nodeId, clientIdx) {
      if (!window._topoTree) return;
      const node = findNodeById(window._topoTree, nodeId);
      if (!node || !Array.isArray(node.wireless_clients) || !node.wireless_clients[clientIdx]) return;
      const wc = node.wireless_clients[clientIdx];
      const ok = await customConfirm(
        `Remove "${wc.name || wc.ip || 'this client'}" from the topology diagram?`,
        'Remove Client',
        'Remove',
        false,
        { cancelText: 'Cancel', tone: 'danger' }
      );
      if (!ok) return;
      excludeTopologyClient(node, wc);
      node.wireless_clients.splice(clientIdx, 1);
      triggerTopologyAutoSave();
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      if (typeof showToast === 'function') showToast('Client removed from topology', 'info');
    }

export function onWirelessClientChange(nodeId, clientIdx, field, value) {
      if (!window._topoTree) return;
      const node = findNodeById(window._topoTree, nodeId);
      if (!node || !Array.isArray(node.wireless_clients) || !node.wireless_clients[clientIdx]) return;
      const wc = node.wireless_clients[clientIdx];
      wc.manual = true;
      wc[field] = value;
      if (field === 'ip') {
        const avail = getAvailableNetworkClients();
        const found = avail.find(c => c.ip === value);
        if (found) {
          if (!wc.name || wc.name === 'Wireless Device') wc.name = found.name || 'WiFi Device';
          wc.mac = found.mac || '';
        }
      }
      updateValidationNotice();
      triggerTopologyAutoSave();
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function updateValidationNotice() {
      const el = document.getElementById('topoValidationNotice');
      const btn = document.getElementById('btnSaveTopo');
      if (!el || !window._topoTree) return;
      const val = validateTopologyTree(window._topoTree);
      if (!val.valid) {
        el.style.display = 'flex';
        el.className = 'topo-validation-box invalid';
        el.innerHTML = `
          <svg class="svg-icon" viewBox="0 0 24 24" style="width:16px; height:16px; stroke:currentColor; fill:none; stroke-width:2;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span><strong>Validation Warning:</strong> ${escapeHtml(val.error || 'Duplicate or invalid IP address detected.')}</span>
        `;
        if (btn) btn.disabled = true;
      } else {
        // DO NOT ADD VALID TOPOLOGY GREEN BOX!
        el.style.display = 'none';
        el.innerHTML = '';
        if (btn) btn.disabled = false;
      }
    }

export function renderTopoPrefPills(prefKey, curVal, options) {
      return `<div class="topo-pref-pills">` +
        options.map(opt => {
          const active = String(curVal) === String(opt.value);
          return `<button type="button" class="topo-pref-pill${active ? ' is-active' : ''}" onclick="updateTopologyPref('${prefKey}', '${opt.value}')">${opt.dot ? `<span class="topo-pref-dot" style="background:${opt.dot};"></span>` : ''}<span>${opt.label}</span></button>`;
        }).join('') + `</div>`;
    }

export function buildTopoMiniPreviewSvg(prefs) {
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const cols = getTopologyThemeColors(isLight, prefs.theme || 'cyan');
      const cardBg = isLight ? '#ffffff' : '#0f131b';
      const border = isLight ? '#cbd5e1' : '#262f3d';
      const txtMain = isLight ? '#0f172a' : '#f1f5f9';
      const txtSub = isLight ? '#64748b' : '#94a3b8';
      const spdMap = { fast: '1.1s', normal: '2.0s', slow: '3.2s' };
      const dur = spdMap[prefs.animSpeed] || '2.0s';
      const gridCls = prefs.gridStyle === 'lines' ? 'is-lines' : (prefs.gridStyle === 'none' ? 'is-none' : 'is-dots');
      const linkD = prefs.lineStyle === 'bezier'
        ? 'M 122 68 C 156 68, 156 46, 180 46 C 204 46, 204 68, 238 68'
        : 'M 122 68 L 154 68 Q 160 68 160 62 L 160 52 Q 160 46 166 46 L 194 46 Q 200 46 200 52 L 200 62 Q 200 68 206 68 L 238 68';
      const halo = (prefs.animMode === 'glow' || prefs.animMode === 'flowing')
        ? `<path d="${linkD}" fill="none" stroke="${cols.accent}" stroke-width="5.2" style="opacity:${isLight ? '0.12' : '0.16'};"/>`
        : '';
      const dotAnim = prefs.animMode === 'flowing'
        ? `<circle r="3.2" fill="${cols.accent}"><animateMotion dur="${dur}" repeatCount="indefinite" path="${linkD}"/></circle><circle r="2.5" fill="#10b981"><animateMotion dur="${dur}" repeatCount="indefinite" keyPoints="1;0" keyTimes="0;1" calcMode="linear" path="${linkD}"/></circle>`
        : '';
      const anchors = prefs.showAnchors !== false
        ? `<circle cx="122" cy="68" r="2.6" fill="${cols.accent}"/><circle cx="238" cy="68" r="2.6" fill="${cols.accent}"/>`
        : '';
      return `<div class="topo-mini-preview-card ${gridCls}" style="height:132px;">
        <div class="topo-mini-head-row">
          <span class="topo-mini-preview-lbl" style="position:static;">Live Preview</span>
          <button type="button" class="topo-mini-reset-btn" onclick="resetTopologyPrefsDefaults()">Reset Style</button>
        </div>
        <svg viewBox="0 0 360 118" style="width:100%; height:100%;" aria-hidden="true">
          ${halo}
          <path d="${linkD}" fill="none" stroke="${cols.accent}" stroke-width="1.9" style="opacity:${prefs.animMode === 'off' ? '0.68' : '0.96'};"/>
          ${dotAnim}
          ${anchors}
          ${prefs.showSpeeds ? `<rect x="158" y="38" width="44" height="16" rx="4" fill="${cardBg}" stroke="${cols.accent}" stroke-width="0.9"/><text x="180" y="49" text-anchor="middle" style="font-size:8px; font-weight:700; font-family:var(--font-mono); fill:${cols.accent};">1 Gbps</text>` : ''}
          <rect x="22" y="46" width="100" height="44" rx="10" fill="${cardBg}" stroke="${cols.l1}" stroke-width="1.2"/>
          <rect x="30" y="46" width="84" height="2.6" rx="1.3" fill="${cols.l1}"/>
          <circle cx="112" cy="56" r="2.6" fill="#10b981"/>
          <text x="34" y="65" style="font-size:10px; font-weight:700; font-family:var(--font-family); fill:${txtMain};">Gateway</text>
          <text x="34" y="78" style="font-size:8.5px; font-family:var(--font-mono); fill:${txtSub};">10.0.0.1</text>
          <rect x="238" y="46" width="100" height="44" rx="10" fill="${cardBg}" stroke="${border}" stroke-width="1.2"/>
          <rect x="246" y="46" width="84" height="2.6" rx="1.3" fill="${cols.accent}"/>
          <circle cx="328" cy="56" r="2.6" fill="#10b981"/>
          <text x="250" y="65" style="font-size:10px; font-weight:700; font-family:var(--font-family); fill:${txtMain};">Client</text>
          <text x="250" y="78" style="font-size:8.5px; font-family:var(--font-mono); fill:${txtSub};">${prefs.infoDensity === 'compact' ? 'Online' : '10.0.0.142'}</text>
        </svg>
      </div>`;
    }

export function renderTopologyPreferencesUI() {
      // Visual Preferences moved into the 3-dot quick-settings menu; single curated animated UI is default.
      return;
    }

export function toggleTopoPreferences() {
      return;
    }

export function toggleTopoFoldCard(cardKey) {
      if (!cardKey) return;
      const wasOpen = window._topoExpandedCards.has(cardKey);
      // Single-accordion: collapse any previously opened device card
      document.querySelectorAll('#topoLayerPortsContainer .topo-fold-card.is-open').forEach(el => {
        el.classList.remove('is-open');
        const b = el.querySelector('.topo-fold-body');
        if (b) b.style.display = 'none';
        const h = el.querySelector('.topo-fold-head');
        if (h) h.setAttribute('aria-expanded', 'false');
      });
      window._topoExpandedCards.clear();
      if (!wasOpen) {
        window._topoExpandedCards.add(cardKey);
        const card = document.getElementById('topoFoldCard_' + cardKey);
        const body = document.getElementById('topoFoldBody_' + cardKey);
        const btn = card ? card.querySelector('.topo-fold-head') : null;
        if (card) card.classList.add('is-open');
        if (body) body.style.display = 'flex';
        if (btn) btn.setAttribute('aria-expanded', 'true');
      }
    }

export function expandTopoTopSearch() {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('topoTopSearchWrap');
      const inp = document.getElementById('topoDevSearchInput');
      if (!bar || !wrap) return;
      window._topoSearchOpen = true;
      bar.classList.add('tr-search-expanded');
      wrap.style.display = 'flex';
      if (!window.location.hash.includes('&search=1')) {
        try {
          history.pushState({ tab: 'settings', page: 'topo-search', settingId: 'acc-topo-layers' }, '', '#setting=acc-topo-layers&search=1');
        } catch (e) {}
      }
      if (inp) {
        setTimeout(() => { try { inp.focus(); } catch (e) {} }, 20);
      }
    }

export function collapseTopoTopSearch(silent = false, fromPopstate = false) {
      const bar = document.getElementById('settingsSubnavBar');
      const wrap = document.getElementById('topoTopSearchWrap');
      const inp = document.getElementById('topoDevSearchInput');
      const wasOpen = !!window._topoSearchOpen;
      window._topoSearchOpen = false;
      if (bar && !window._trafficSearchOpen && !window._notifSearchOpen) bar.classList.remove('tr-search-expanded');
      if (wrap) wrap.style.display = 'none';
      if (!fromPopstate && window.location.hash.includes('&search=1') && window._currentSettingPage === 'acc-topo-layers') {
        try {
          if (history.state && history.state.page === 'topo-search') history.back();
          else history.replaceState({ tab: 'settings', page: 'setting-detail', settingId: 'acc-topo-layers' }, '', '#setting=acc-topo-layers');
        } catch (e) {}
      }
      if (!silent && inp && inp.value) {
        onTopoDevSearch('');
      } else if (!silent && wasOpen) {
        renderTopologyLayersUI(window._topoTree);
      }
    }

export function onTopoDevSearch(val) {
      window._topoDevSearch = String(val || '');
      const inp = document.getElementById('topoDevSearchInput');
      if (inp && inp.value !== window._topoDevSearch) inp.value = window._topoDevSearch;
      const clr = document.getElementById('topoDevSearchClear');
      if (clr) clr.style.display = window._topoDevSearch.trim() ? 'inline-flex' : 'none';
      const dot = document.getElementById('topoSearchCollapsedDot');
      if (dot) dot.style.display = window._topoDevSearch.trim() ? 'inline-block' : 'none';
      renderTopologyLayersUI(window._topoTree);
    }

export function setTopoDevFilter(flt) {
      window._topoDevFilter = flt || 'all';
      document.querySelectorAll('#topoDevFilterStrip .notif-chip').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.tdf === window._topoDevFilter);
      });
      renderTopologyLayersUI(window._topoTree);
    }

export function renderTopoReadonlyBox(val, label) {
      const safe = escapeHtml(String(val || '--'));
      const copyBtn = (val && val !== '--')
        ? `<button type="button" class="topo-readonly-copy" data-c="${safe}" data-label="${escapeHtml(label)}" onclick="navigator.clipboard.writeText(this.dataset.c||''); if(typeof showToast==='function') showToast('Copied '+(this.dataset.label||'value'),'success',1200);" title="Copy ${escapeHtml(label)}" aria-label="Copy ${escapeHtml(label)}"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg></button>`
        : '';
      return `<div class="topo-readonly-field" title="Auto-detected (read-only)"><span class="topo-readonly-val"><svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>${safe}</span>${copyBtn}</div>`;
    }

export async function runTopologyAutoDetectNow() {
      const ok = await customConfirm(
        'Auto-Detect will re-scan all ports, Wi-Fi links, mesh hops and ping latencies. Any manually edited device names or parent links will be reset.',
        'Reset & Auto-Detect Topology',
        'Continue',
        false,
        { cancelText: 'Discard', tone: 'warning' }
      );
      if (!ok) return;

      const btn = document.getElementById('btnTopoAutoDetect');
      const sub = document.getElementById('topologyAutoDetectSub');
      if (btn) { btn.disabled = true; btn.classList.add('is-installing'); }
      if (sub) sub.innerHTML = '<span class="topo-scan-spinner"></span>Scanning bridge ports, Wi-Fi links &amp; ping RTT...';
      try {
        const res = await apiFetch('/cgi-bin/topology_layers?action=auto_scan', { method: 'POST' });
        const data = await res.json();
        if (data && data.tree) {
          const scanTs = Date.now();
          try { localStorage.setItem('maxnet_topo_last_scan_ts', String(scanTs)); } catch (e) {}
          localStorage.setItem('maxnet_topology_discovery_mode', 'live');
          window._topoLocalSaveUntil = 0;
          window._topoTree = normalizeTopologyTree(data);
          window._topoTree.discovery_mode = 'live';
          window._topoTree.scan_timestamp = data.scan_timestamp || Math.floor(scanTs / 1000);
          window._topologyLayers = data;
          renderTopologyLayersUI(window._topoTree);
          if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
          if (sub) sub.textContent = 'Last detected: just now';
          showToast('Topology auto-detected with ping analysis', 'success');
        } else {
          showToast('Auto-detect returned no topology data', 'error');
        }
      } catch (e) {
        showToast('Auto-detect failed: ' + e.message, 'error');
      } finally {
        if (btn) { btn.disabled = false; btn.classList.remove('is-installing'); }
      }
    }

export function collectTopoParentOptions(tree) {
      const opts = [];
      const walk = (n) => {
        if (!n) return;
        const nName = n.name || (n.id === 'root' ? 'Host Gateway' : 'Node');
        opts.push({ value: `wifi:${n.id}`, label: `${nName} • Wi-Fi` });
        if (Array.isArray(n.ports)) {
          n.ports.forEach((p, idx) => {
            opts.push({ value: `port:${n.id}:${p.id}`, label: `${nName} • ${p.label || ('LAN ' + (idx + 1))}` });
            if (p.role === 'node' && p.child && p.child.type !== 'device') walk(p.child);
          });
        }
      };
      walk(tree);
      return opts;
    }

export function onTopoClientReparent(clientKey, targetSpec, isWired, srcNodeId, srcPortId, srcWcIdx) {
      if (!window._topoTree || !targetSpec) return;
      let moved = null;
      if (isWired) {
        const res = findPortById(window._topoTree, srcPortId);
        if (!res || !res.port || !res.port.child) return;
        moved = { ...res.port.child, manual: true };
        res.port.role = 'empty';
        res.port.child = null;
      } else {
        const srcNode = findNodeById(window._topoTree, srcNodeId);
        if (!srcNode || !Array.isArray(srcNode.wireless_clients) || !srcNode.wireless_clients[srcWcIdx]) return;
        moved = { ...srcNode.wireless_clients[srcWcIdx], manual: true };
        srcNode.wireless_clients.splice(srcWcIdx, 1);
      }
      if (!moved) return;
      const parts = String(targetSpec).split(':');
      if (parts[0] === 'wifi') {
        const dstNode = findNodeById(window._topoTree, parts[1]);
        if (dstNode) {
          dstNode.wireless_clients = dstNode.wireless_clients || [];
          dstNode.wireless_clients.push(moved);
        }
      } else if (parts[0] === 'port') {
        const dstRes = findPortById(window._topoTree, parts[2]);
        if (dstRes && dstRes.port) {
          dstRes.port.role = 'device';
          dstRes.port.child = {
            id: moved.id || ('dev-' + Date.now().toString(36)),
            type: 'device',
            manual: true,
            name: moved.name || 'Device',
            ip: moved.ip || '',
            mac: moved.mac || '',
            ping_avg_ms: moved.ping_avg_ms,
            uplinkPort: dstRes.port.id
          };
        }
      }
      window._topoTree.discovery_mode = 'manual';
      localStorage.setItem('maxnet_topology_discovery_mode', 'manual');
      renderTopologyLayersUI(window._topoTree);
      triggerTopologyAutoSave();
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      showToast(`Moved ${moved.name || 'device'}`, 'success');
    }

export function onTopoClientFieldEdit(isWired, srcNodeId, srcPortId, srcWcIdx, field, value) {
      if (!window._topoTree) return;
      let dev = null;
      if (isWired) {
        const res = findPortById(window._topoTree, srcPortId);
        if (res && res.port && res.port.child) dev = res.port.child;
      } else {
        const n = findNodeById(window._topoTree, srcNodeId);
        if (n && Array.isArray(n.wireless_clients) && n.wireless_clients[srcWcIdx]) dev = n.wireless_clients[srcWcIdx];
      }
      if (!dev) return;
      dev[field] = value;
      dev.manual = true;
      window._topoTree.discovery_mode = 'manual';
      localStorage.setItem('maxnet_topology_discovery_mode', 'manual');
      const cardId = isWired ? `port_${srcPortId}` : `wc_${srcNodeId}_${srcWcIdx}`;
      const tEl = document.getElementById('topoClientTitle_' + cardId);
      if (tEl && field === 'name') tEl.textContent = value || 'Device';
      triggerTopologyAutoSave();
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
    }

export function flattenTopologyNodes(rootNode, depth = 1, parentNode = null, uplinkPort = null) {
      if (!rootNode) return [];
      const result = [{ node: rootNode, depth, parentNode, uplinkPort }];
      if (Array.isArray(rootNode.ports)) {
        rootNode.ports.forEach(port => {
          if (port.role === 'node' && port.child) {
            result.push(...flattenTopologyNodes(port.child, depth + 1, rootNode, port));
          }
        });
      }
      return result;
    }

export function renderTopologyLayersUI(topoData) {
      const container = document.getElementById('topoLayerPortsContainer');
      if (!container) return;

      const currentLanIp = (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_ip) || (window.location && window.location.hostname) || '10.0.0.1';
      const currentMac = (window._lastDataCache && window._lastDataCache.network && window._lastDataCache.network.lan_mac) || '2e:dd:4c:b2:8c:fa';

      if (!window._topoTree || topoData) {
        window._topoTree = normalizeTopologyTree(topoData || window._topologyLayers, currentLanIp, currentMac);
      }
      const tree = window._topoTree;
      tree.discovery_mode = getTopologyDiscoveryMode(tree);
      updateValidationNotice();
      renderTopologyPreferencesUI();
      if (typeof renderTopologyOperationsLegend === 'function') {
        renderTopologyOperationsLegend();
      }

      const flatNodes = flattenTopologyNodes(tree);
      const parentOpts = collectTopoParentOptions(tree);
      const subEl = document.getElementById('topologyAutoDetectSub');
      if (subEl && !document.getElementById('btnTopoAutoDetect')?.disabled) {
        const rawScanTs = Number(tree.scan_timestamp || localStorage.getItem('maxnet_topo_last_scan_ts') || 0);
        const ago = rawScanTs > 0 ? formatRelativeAgo(rawScanTs) : '';
        const modeTxt = tree.discovery_mode === 'manual' ? 'Custom edits' : 'Auto-Detect';
        subEl.textContent = ago
          ? `${modeTxt} • Last detected: ${ago} • ${flatNodes.length} node${flatNodes.length === 1 ? '' : 's'}`
          : `${modeTxt} • ${flatNodes.length} node${flatNodes.length === 1 ? '' : 's'} • Tap refresh to scan`;
      }

      const q = String(window._topoDevSearch || '').trim().toLowerCase();
      const flt = window._topoDevFilter || 'all';
      const matchEntry = (name, ip, mac, isOnline, isInfra) => {
        if (flt === 'online' && !isOnline) return false;
        if (flt === 'infra' && !isInfra) return false;
        if (flt === 'clients' && isInfra) return false;
        if (!q) return true;
        return `${name || ''} ${ip || ''} ${mac || ''}`.toLowerCase().includes(q);
      };

      const cards = [];
      let onlineTotal = 0;
      let offlineTotal = 0;
      flatNodes.forEach(({ node, depth, parentNode, uplinkPort }) => {
        if (!node) return;
        const isRoot = (depth === 1);
        const isNodeOnline = isRoot ? true : isTopoEntityOnline(node);
        if (isNodeOnline) onlineTotal += 1; else offlineTotal += 1;
        const cardKey = `node_${node.id}`;
        const isOpen = window._topoExpandedCards.has(cardKey);
        const isUnlocked = !!node.manual || window._topoUnlockedKeys.has(cardKey);
        const roleTxt = isRoot ? 'GATEWAY' : String(node.type || 'AP').replace('_', ' ').toUpperCase();
        const rttTxt = (node.ping_avg_ms && Number(node.ping_avg_ms) > 0) ? `${Number(node.ping_avg_ms).toFixed(1)}ms` : '';
        const linkInfo = uplinkPort ? `via ${parentNode?.name || 'Gateway'} ${uplinkPort.label || ''}`.trim() : 'Primary Router';
        const subLine = [node.ip || '--', node.mac || '', linkInfo, rttTxt].filter(Boolean).join(' • ');

        // Gather child wired + Wi-Fi clients, sort Online above Offline
        const childEntries = [];
        (node.ports || []).forEach((port, pIdx) => {
          if (port.role !== 'device' || !port.child) return;
          const dev = port.child;
          const online = isTopoEntityOnline(dev);
          if (online) onlineTotal += 1; else offlineTotal += 1;
          if (!matchEntry(dev.name, dev.ip, dev.mac, online, false)) return;
          childEntries.push({ kind: 'wired', online, port, pIdx, dev });
        });
        (node.wireless_clients || []).forEach((wc, wcIdx) => {
          const online = isTopoEntityOnline(wc);
          if (online) onlineTotal += 1; else offlineTotal += 1;
          if (!matchEntry(wc.name, wc.ip, wc.mac, online, false)) return;
          childEntries.push({ kind: 'wifi', online, wc, wcIdx });
        });
        childEntries.sort((a, b) => Number(b.online) - Number(a.online));

        const showNodeCard = matchEntry(node.name, node.ip, node.mac, isNodeOnline, true);
        if (showNodeCard) {
          cards.push(`
            <div class="topo-fold-card${isOpen ? ' is-open' : ''}" id="topoFoldCard_${escapeHtml(cardKey)}">
              <button type="button" class="topo-fold-head" data-card-key="${escapeHtml(cardKey)}" onclick="toggleTopoFoldCard(this.dataset.cardKey)" aria-expanded="${isOpen ? 'true' : 'false'}">
                <div class="topo-fold-head-left">
                  <div class="topo-fold-title-row">
                    <span class="topo-status-dot ${isNodeOnline ? 'is-online' : 'is-offline'}" title="${isNodeOnline ? 'Online' : 'Offline'}"></span>
                    <span class="setting-label-bold" id="topoNodeTitle_${escapeHtml(node.id)}">${escapeHtml(node.name || (isRoot ? 'Host Gateway' : 'Node'))}</span>
                    <span class="topo-role-pill">${escapeHtml(roleTxt)}</span>
                    ${!isNodeOnline ? '<span class="topo-offline-tag">Offline</span>' : ''}
                  </div>
                  <span class="setting-label-sub" id="topoNodeSub_${escapeHtml(node.id)}" data-link-info="${escapeHtml(linkInfo)}" style="font-family:var(--font-mono); font-size:10.5px;">${escapeHtml(subLine)}</span>
                </div>
                <svg class="topo-fold-chev" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
              </button>
              <div class="topo-fold-body" id="topoFoldBody_${escapeHtml(cardKey)}" style="display:${isOpen ? 'flex' : 'none'}; flex-direction:column; gap:8px;">
                <div>
                  <label class="topo-field-lbl">Device Name</label>
                  <input type="text" class="mh-input" value="${escapeHtml(node.name || '')}" data-node-id="${escapeHtml(node.id)}" oninput="onNodeFieldChange(this.dataset.nodeId, 'name', this.value)">
                </div>
                ${!isRoot ? `
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                  <div>
                    <label class="topo-field-lbl">Role</label>
                    <select class="mh-input" data-node-id="${escapeHtml(node.id)}" onchange="onNodeFieldChange(this.dataset.nodeId, 'type', this.value)">
                      <option value="mesh_node" ${node.type === 'mesh_node' ? 'selected' : ''}>Mesh Node</option>
                      <option value="ap" ${node.type === 'ap' ? 'selected' : ''}>Access Point</option>
                      <option value="repeater" ${node.type === 'repeater' ? 'selected' : ''}>Repeater</option>
                      <option value="bridge" ${node.type === 'bridge' ? 'selected' : ''}>Bridge</option>
                      <option value="wisp" ${node.type === 'wisp' ? 'selected' : ''}>WISP</option>
                      <option value="router" ${node.type === 'router' ? 'selected' : ''}>Router</option>
                      <option value="switch" ${node.type === 'switch' ? 'selected' : ''}>Switch</option>
                    </select>
                  </div>
                  <div>
                    <label class="topo-field-lbl">LAN Ports</label>
                    <input type="number" min="1" max="48" class="mh-input" value="${Array.isArray(node.ports) ? node.ports.length : (node.numPorts || 4)}" data-node-id="${escapeHtml(node.id)}" onchange="onNodePortCountChange(this.dataset.nodeId, parseInt(this.value, 10))">
                  </div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                  <div>
                    <label class="topo-field-lbl">IP Address</label>
                    ${isUnlocked ? `<input type="text" class="mh-input" value="${escapeHtml(node.ip || '')}" placeholder="10.0.0.x" data-node-id="${escapeHtml(node.id)}" oninput="onNodeFieldChange(this.dataset.nodeId, 'ip', this.value)" style="font-family:var(--font-mono);">` : renderTopoReadonlyBox(node.ip || '--', 'IP')}
                  </div>
                  <div>
                    <label class="topo-field-lbl">MAC Address</label>
                    ${isUnlocked ? `<input type="text" class="mh-input" value="${escapeHtml(node.mac || '')}" placeholder="00:11:22:..." data-node-id="${escapeHtml(node.id)}" oninput="onNodeFieldChange(this.dataset.nodeId, 'mac', this.value)" style="font-family:var(--font-mono);">` : renderTopoReadonlyBox(node.mac || '--', 'MAC')}
                  </div>
                </div>
                ` : `
                <div>
                  <label class="topo-field-lbl">LAN Ports Count</label>
                  <input type="number" min="1" max="48" class="mh-input" value="${Array.isArray(node.ports) ? node.ports.length : (node.numPorts || 4)}" data-node-id="${escapeHtml(node.id)}" onchange="onNodePortCountChange(this.dataset.nodeId, parseInt(this.value, 10))">
                </div>
                `}
                <div class="topo-fold-actions">
                  <button type="button" class="mn-btn mn-btn-primary" style="height:30px; padding:0 12px; font-size:11.5px; border-radius:999px;" onclick="saveTopologyLayersConfig(false)">Save</button>
                  ${!isRoot ? `<button type="button" class="mn-btn mn-btn-secondary" style="height:30px; padding:0 11px; font-size:11.5px; border-radius:999px;" data-topo-act="toggle-unlock" data-card-key="${escapeHtml(cardKey)}">${isUnlocked ? 'Lock IP/MAC' : 'Edit IP/MAC'}</button>` : ''}
                  ${!isRoot ? `<button type="button" class="mn-btn mn-btn-danger" style="height:30px; padding:0 12px; font-size:11.5px; border-radius:999px; margin-left:auto;" data-node-id="${escapeHtml(node.id)}" onclick="onRemoveTopologyNode(this.dataset.nodeId)">Remove</button>` : ''}
                </div>
              </div>
            </div>
          `);
        }

        // Render child clients visually grouped & indented beneath parent node
        if (childEntries.length > 0) {
          const childHtml = [];
          childEntries.forEach(entry => {
            if (entry.kind === 'wired') {
              const { port, pIdx, dev, online } = entry;
              const cKey = `port_${port.id}`;
              const cOpen = window._topoExpandedCards.has(cKey);
              const cUnlock = !!dev.manual || window._topoUnlockedKeys.has(cKey);
              const pLbl = port.label || (`LAN ${pIdx + 1}`);
              const curSpec = `port:${node.id}:${port.id}`;
              const cRtt = (dev.ping_avg_ms && Number(dev.ping_avg_ms) > 0) ? `${Number(dev.ping_avg_ms).toFixed(1)}ms` : '';
              const cSub = [dev.ip || '--', `via ${node.name || 'Gateway'} ${pLbl}`, cRtt].filter(Boolean).join(' • ');
              childHtml.push(`
                <div class="topo-fold-card${cOpen ? ' is-open' : ''}" id="topoFoldCard_${escapeHtml(cKey)}">
                  <button type="button" class="topo-fold-head" data-topo-act="toggle-fold" data-card-key="${escapeHtml(cKey)}" aria-expanded="${cOpen ? 'true' : 'false'}">
                    <div class="topo-fold-head-left">
                      <div class="topo-fold-title-row">
                        <span class="topo-status-dot ${online ? 'is-online' : 'is-offline'}" title="${online ? 'Online' : 'Offline'}"></span>
                        <span class="setting-label-bold" id="topoClientTitle_${escapeHtml(cKey)}">${escapeHtml(dev.name || 'Wired Device')}</span>
                        <span class="topo-role-pill">LAN</span>
                        ${!online ? '<span class="topo-offline-tag">Offline</span>' : ''}
                      </div>
                      <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:10.5px;">${escapeHtml(cSub)}</span>
                    </div>
                    <svg class="topo-fold-chev" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="topo-fold-body" id="topoFoldBody_${escapeHtml(cKey)}" style="display:${cOpen ? 'flex' : 'none'}; flex-direction:column; gap:8px;">
                    <div>
                      <label class="topo-field-lbl">Device Name</label>
                      <input type="text" class="mh-input" value="${escapeHtml(dev.name || '')}" data-topo-act="client-edit" data-wired="1" data-node-id="${escapeHtml(node.id)}" data-port-id="${escapeHtml(port.id)}" data-wc-idx="0" data-field="name">
                    </div>
                    <div>
                      <label class="topo-field-lbl">Connected To</label>
                      <select class="mh-input" data-topo-act="client-reparent" data-card-key="${escapeHtml(cKey)}" data-wired="1" data-node-id="${escapeHtml(node.id)}" data-port-id="${escapeHtml(port.id)}" data-wc-idx="0">
                        ${parentOpts.map(o => `<option value="${escapeHtml(o.value)}" ${o.value === curSpec ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                      </select>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                      <div>
                        <label class="topo-field-lbl">IP Address</label>
                        ${cUnlock ? `<input type="text" class="mh-input" value="${escapeHtml(dev.ip || '')}" data-topo-act="client-edit" data-wired="1" data-node-id="${escapeHtml(node.id)}" data-port-id="${escapeHtml(port.id)}" data-wc-idx="0" data-field="ip" style="font-family:var(--font-mono);">` : renderTopoReadonlyBox(dev.ip || '--', 'IP')}
                      </div>
                      <div>
                        <label class="topo-field-lbl">MAC Address</label>
                        ${cUnlock ? `<input type="text" class="mh-input" value="${escapeHtml(dev.mac || '')}" data-topo-act="client-edit" data-wired="1" data-node-id="${escapeHtml(node.id)}" data-port-id="${escapeHtml(port.id)}" data-wc-idx="0" data-field="mac" style="font-family:var(--font-mono);">` : renderTopoReadonlyBox(dev.mac || '--', 'MAC')}
                      </div>
                    </div>
                    <div class="topo-fold-actions">
                      <button type="button" class="mn-btn mn-btn-primary" style="height:30px; padding:0 12px; font-size:11.5px; border-radius:999px;" data-topo-act="save">Save</button>
                      <button type="button" class="mn-btn mn-btn-secondary" style="height:30px; padding:0 11px; font-size:11.5px; border-radius:999px;" data-topo-act="toggle-unlock" data-card-key="${escapeHtml(cKey)}">${cUnlock ? 'Lock' : 'Edit'}</button>
                      <button type="button" class="mn-btn mn-btn-danger" style="height:30px; padding:0 12px; font-size:11.5px; border-radius:999px; margin-left:auto;" data-topo-act="port-empty" data-port-id="${escapeHtml(port.id)}" data-name="${escapeHtml(dev.name || 'device')}">Remove</button>
                    </div>
                  </div>
                </div>
              `);
            } else {
              const { wc, wcIdx, online } = entry;
              const cKey = `wc_${node.id}_${wcIdx}`;
              const cOpen = window._topoExpandedCards.has(cKey);
              const cUnlock = !!wc.manual || window._topoUnlockedKeys.has(cKey);
              const curSpec = `wifi:${node.id}`;
              const cRtt = (wc.ping_avg_ms && Number(wc.ping_avg_ms) > 0) ? `${Number(wc.ping_avg_ms).toFixed(1)}ms` : '';
              const cSub = [wc.ip || '--', `via ${node.name || 'Gateway'} Wi-Fi`, cRtt].filter(Boolean).join(' • ');
              childHtml.push(`
                <div class="topo-fold-card${cOpen ? ' is-open' : ''}" id="topoFoldCard_${escapeHtml(cKey)}">
                  <button type="button" class="topo-fold-head" data-topo-act="toggle-fold" data-card-key="${escapeHtml(cKey)}" aria-expanded="${cOpen ? 'true' : 'false'}">
                    <div class="topo-fold-head-left">
                      <div class="topo-fold-title-row">
                        <span class="topo-status-dot ${online ? 'is-online' : 'is-offline'}" title="${online ? 'Online' : 'Offline'}"></span>
                        <span class="setting-label-bold" id="topoClientTitle_${escapeHtml(cKey)}">${escapeHtml(wc.name || 'Wi-Fi Device')}</span>
                        <span class="topo-role-pill">Wi-Fi</span>
                        ${!online ? '<span class="topo-offline-tag">Offline</span>' : ''}
                      </div>
                      <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:10.5px;">${escapeHtml(cSub)}</span>
                    </div>
                    <svg class="topo-fold-chev" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
                  </button>
                  <div class="topo-fold-body" id="topoFoldBody_${escapeHtml(cKey)}" style="display:${cOpen ? 'flex' : 'none'}; flex-direction:column; gap:8px;">
                    <div>
                      <label class="topo-field-lbl">Device Name</label>
                      <input type="text" class="mh-input" value="${escapeHtml(wc.name || '')}" data-topo-act="client-edit" data-wired="0" data-node-id="${escapeHtml(node.id)}" data-port-id="" data-wc-idx="${wcIdx}" data-field="name">
                    </div>
                    <div>
                      <label class="topo-field-lbl">Connected To</label>
                      <select class="mh-input" data-topo-act="client-reparent" data-card-key="${escapeHtml(cKey)}" data-wired="0" data-node-id="${escapeHtml(node.id)}" data-port-id="" data-wc-idx="${wcIdx}">
                        ${parentOpts.map(o => `<option value="${escapeHtml(o.value)}" ${o.value === curSpec ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
                      </select>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                      <div>
                        <label class="topo-field-lbl">IP Address</label>
                        ${cUnlock ? `<input type="text" class="mh-input" value="${escapeHtml(wc.ip || '')}" data-topo-act="client-edit" data-wired="0" data-node-id="${escapeHtml(node.id)}" data-port-id="" data-wc-idx="${wcIdx}" data-field="ip" style="font-family:var(--font-mono);">` : renderTopoReadonlyBox(wc.ip || '--', 'IP')}
                      </div>
                      <div>
                        <label class="topo-field-lbl">MAC Address</label>
                        ${cUnlock ? `<input type="text" class="mh-input" value="${escapeHtml(wc.mac || '')}" data-topo-act="client-edit" data-wired="0" data-node-id="${escapeHtml(node.id)}" data-port-id="" data-wc-idx="${wcIdx}" data-field="mac" style="font-family:var(--font-mono);">` : renderTopoReadonlyBox(wc.mac || '--', 'MAC')}
                      </div>
                    </div>
                    <div class="topo-fold-actions">
                      <button type="button" class="mn-btn mn-btn-primary" style="height:30px; padding:0 12px; font-size:11.5px; border-radius:999px;" data-topo-act="save">Save</button>
                      <button type="button" class="mn-btn mn-btn-secondary" style="height:30px; padding:0 11px; font-size:11.5px; border-radius:999px;" data-topo-act="toggle-unlock" data-card-key="${escapeHtml(cKey)}">${cUnlock ? 'Lock' : 'Edit'}</button>
                      <button type="button" class="mn-btn mn-btn-danger" style="height:30px; padding:0 12px; font-size:11.5px; border-radius:999px; margin-left:auto;" data-topo-act="wc-remove" data-node-id="${escapeHtml(node.id)}" data-wc-idx="${wcIdx}">Remove</button>
                    </div>
                  </div>
                </div>
              `);
            }
          });
          cards.push(showNodeCard ? `<div class="topo-child-group">${childHtml.join('')}</div>` : childHtml.join(''));
        }
      });

      if (!container._topoDelegated) {
        container._topoDelegated = true;
        container.addEventListener('click', async (e) => {
          const btn = e.target.closest('[data-topo-act]');
          if (!btn || !container.contains(btn)) return;
          const act = btn.dataset.topoAct;
          if (act === 'toggle-fold') toggleTopoFoldCard(btn.dataset.cardKey || '');
          else if (act === 'toggle-unlock') {
            const k = btn.dataset.cardKey || '';
            if (window._topoUnlockedKeys.has(k)) window._topoUnlockedKeys.delete(k);
            else window._topoUnlockedKeys.add(k);
            renderTopologyLayersUI(window._topoTree);
          }
          else if (act === 'save') saveTopologyLayersConfig(false);
          else if (act === 'port-empty') {
            const ok = await customConfirm(
              `Remove "${btn.dataset.name || 'this device'}" from the topology diagram?`,
              'Remove Client',
              'Remove',
              false,
              { cancelText: 'Cancel', tone: 'danger' }
            );
            if (ok) onPortRoleChange(btn.dataset.portId || '', 'empty');
          }
          else if (act === 'wc-remove') onRemoveWirelessClient(btn.dataset.nodeId || '', parseInt(btn.dataset.wcIdx || '0', 10));
        });
        container.addEventListener('input', (e) => {
          const el = e.target.closest('[data-topo-act="client-edit"]');
          if (!el || !container.contains(el)) return;
          onTopoClientFieldEdit(el.dataset.wired === '1', el.dataset.nodeId || '', el.dataset.portId || '', parseInt(el.dataset.wcIdx || '0', 10), el.dataset.field || 'name', el.value);
        });
        container.addEventListener('change', (e) => {
          const el = e.target.closest('[data-topo-act="client-reparent"]');
          if (!el || !container.contains(el)) return;
          onTopoClientReparent(el.dataset.cardKey || '', el.value, el.dataset.wired === '1', el.dataset.nodeId || '', el.dataset.portId || '', parseInt(el.dataset.wcIdx || '0', 10));
        });
      }
      const totalShown = onlineTotal + offlineTotal;
      container.innerHTML = cards.length
        ? `<div class="mn-notif-day-section"><div class="dm-group-hdr-wrap"><div class="dm-group-header"><span class="dm-group-title">Devices</span><span class="dm-group-count">${totalShown}</span></div></div><div class="dm-group-list">${cards.join('')}</div></div>`
        : `<div class="mn-notif-day-section"><div class="dm-group-hdr-wrap"><div class="dm-group-header"><span class="dm-group-title">Devices</span><span class="dm-group-count">0</span></div></div><div class="dm-group-list"><div style="padding:20px; text-align:center; font-size:12.5px; color:var(--text-dim);">No matching devices found.</div></div></div>`;
    }

export function renderNodeCard(node, depth, availClients, usedIps, isRoot) {
      return renderSingleNodeSettingCard(node, depth || 1, null, null, availClients, usedIps);
    }

export function renderNodeSettingGroups(node, depth, availClients, usedIps, isRoot) {
      return renderSingleNodeSettingCard(node, depth || 1, null, null, availClients, usedIps);
    }

export function renderSingleNodeSettingCard(node, depth, parentNode, uplinkPort, availClients, usedIps) {
      if (!node) return '';
      const isRoot = (depth === 1);
      const numPorts = Array.isArray(node.ports) ? node.ports.length : (node.numPorts || 4);
      const isRouter = node.type === 'router';
      const isMeshNode = node.type === 'mesh_node' || node.mode === 'mesh_node';
      const isAp = node.type === 'ap';
      const isSwitch = node.type === 'switch';
      const hasWifi = (isRouter || isAp || isMeshNode);
      const wClients = node.wireless_clients || [];

      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      const prefs = getTopologyPrefs();
      const colors = getTopologyThemeColors(isLight, prefs.theme);
      // Layer distinct color: Layer 1, Layer 2, Layer 3, Layer 4
      const layerColor = (depth === 1) ? colors.l1 : ((depth === 2) ? colors.l2 : ((depth === 3) ? colors.l3 : colors.l4));

      const uplinkDesc = uplinkPort ? ` (via ${escapeHtml(parentNode.name || 'Host')} &rarr; ${escapeHtml(uplinkPort.label || 'Port')})` : '';

      let html = `
        <div class="topo-node-setting-block" id="topoNodeCard_${escapeHtml(node.id)}" style="display:flex; flex-direction:column;">
          ${!isRoot ? '<div class="setting-section-divider"></div>' : ''}
          <!-- NODE IDENTITY & HARDWARE HEADER -->
          <div class="setting-section-header" style="display:flex; justify-content:space-between; align-items:center;">
            <span id="topoNodeTitle_${escapeHtml(node.id)}">${isRoot ? 'Host Gateway' : escapeHtml(node.name || 'Subordinate Node')} (${escapeHtml(node.ip || '--')})</span>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="card-badge" style="color:${layerColor}; border-color:${layerColor}; font-size:10px;">
                LAYER ${depth} &bull; ${isRoot ? 'ROOT ROUTER' : (node.type || 'AP').toUpperCase()}${uplinkDesc}
              </span>
              ${!isRoot ? `
                <button type="button" class="topo-remove-btn" data-node-id="${escapeHtml(node.id)}" onclick="onRemoveTopologyNode(this.dataset.nodeId)" title="Delete this subordinate node from tree" style="padding:4px 10px; font-size:11px; display:inline-flex; align-items:center; gap:4px; color:#ef4444; border:1px solid rgba(239,68,68,0.3); background:rgba(239,68,68,0.08); cursor:pointer;">
                  <svg viewBox="0 0 24 24" style="width:12px; height:12px; stroke:currentColor; fill:none; stroke-width:2;"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                  <span>Delete</span>
                </button>
              ` : ''}
            </div>
          </div>

          <!-- Row: Node Name -->
          <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
            <div class="setting-label-col">
              <span class="setting-label-bold">Device Name</span>
              <span class="setting-label-sub">Network host identifier label for Layer ${depth} node</span>
            </div>
            <div>
              <input type="text" class="mh-input" value="${escapeHtml(node.name || '')}" data-node-id="${escapeHtml(node.id)}" oninput="onNodeFieldChange(this.dataset.nodeId, 'name', this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
            </div>
          </div>

          <!-- Row: Node Role / Type (Only for non-root nodes) -->
          ${!isRoot ? `
            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">Node Role</span>
                <span class="setting-label-sub">Infrastructure hardware tier</span>
              </div>
              <div>
                <select class="mh-input" data-node-id="${escapeHtml(node.id)}" onchange="onNodeFieldChange(this.dataset.nodeId, 'type', this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                  <option value="mesh_node" ${node.type === 'mesh_node' ? 'selected' : ''}>Mesh Node</option>
                  <option value="ap" ${node.type === 'ap' ? 'selected' : ''}>Access Point (AP)</option>
                  <option value="router" ${node.type === 'router' ? 'selected' : ''}>Router</option>
                  <option value="switch" ${node.type === 'switch' ? 'selected' : ''}>Ethernet Switch</option>
                </select>
              </div>
            </div>

            <!-- Row: Management IPv4 -->
            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">Management IPv4 Address</span>
                <span class="setting-label-sub">Static or DHCP assigned IPv4 address for Layer ${depth} hardware</span>
              </div>
              <div>
                <input type="text" class="mh-input" placeholder="e.g. 10.0.0.2" value="${escapeHtml(node.ip || '')}" data-node-id="${escapeHtml(node.id)}" oninput="onNodeFieldChange(this.dataset.nodeId, 'ip', this.value)" style="width:100%; box-sizing:border-box; font-size:12px; font-family:var(--font-mono);">
              </div>
            </div>

            <!-- Row: MAC Hardware Address -->
            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">MAC Hardware Address</span>
                <span class="setting-label-sub">Physical Ethernet / BSSID hardware identifier</span>
              </div>
              <div>
                <input type="text" class="mh-input" placeholder="e.g. 00:11:22:33:44:55" value="${escapeHtml(node.mac || '')}" data-node-id="${escapeHtml(node.id)}" oninput="onNodeFieldChange(this.dataset.nodeId, 'mac', this.value)" style="width:100%; box-sizing:border-box; font-size:12px; font-family:var(--font-mono);">
              </div>
            </div>
          ` : ''}

          <!-- Row: Physical LAN Ports Count -->
          <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
            <div class="setting-label-col">
              <span class="setting-label-bold">LAN Ports Count</span>
              <span class="setting-label-sub">Number of physical Ethernet ports on this hardware (1 to 48)</span>
            </div>
            <div>
              <input type="number" min="1" max="48" class="mh-input" value="${numPorts}" data-node-id="${escapeHtml(node.id)}" onchange="onNodePortCountChange(this.dataset.nodeId, parseInt(this.value, 10))" style="width:100%; box-sizing:border-box; font-size:12px;">
            </div>
          </div>

          ${isRoot ? `
            <!-- WAN UPLINK & PORT ASSIGNMENT (WAN AS LAN / LAN AS WAN) -->
            <div class="setting-section-divider"></div>
            <div class="setting-section-header" style="display:flex; justify-content:space-between; align-items:center;">
              <span>Host Gateway WAN Interface & Port Mapping</span>
              <span class="card-badge" style="color:${layerColor}; border-color:${layerColor}; font-size:9.5px;">LAYER 1 WAN</span>
            </div>

            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">WAN Port Mode</span>
                <span class="setting-label-sub">Configure physical WAN port uplink or remap port role (WAN as LAN / LAN as WAN)</span>
              </div>
              <div>
                <select class="mh-input" onchange="onWanModeChange(this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                  <option value="standard" ${(node.wan_mode === 'standard' || !node.wan_mode) ? 'selected' : ''}>Standard WAN Uplink (ISP / ONT / Cable Gateway)</option>
                  <option value="wan_as_lan" ${node.wan_mode === 'wan_as_lan' ? 'selected' : ''}>WAN as LAN (Remap WAN Port to 5th LAN Switch Port)</option>
                  <option value="lan_as_wan_1" ${node.wan_mode === 'lan_as_wan_1' ? 'selected' : ''}>LAN as WAN (Remap LAN 1 as Secondary WAN Failover)</option>
                  <option value="lan_as_wan_4" ${node.wan_mode === 'lan_as_wan_4' ? 'selected' : ''}>LAN as WAN (Remap LAN 4 as Secondary WAN Failover)</option>
                </select>
              </div>
            </div>

            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">WAN Uplink Speed Standard</span>
                <span class="setting-label-sub">Negotiated physical Ethernet interface throughput</span>
              </div>
              <div>
                <select class="mh-input" onchange="onWanSpeedChange(this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                  <option value="1000" ${(node.wan_speed === '1000' || !node.wan_speed) ? 'selected' : ''}>1 Gbps Gigabit Ethernet</option>
                  <option value="2500" ${node.wan_speed === '2500' ? 'selected' : ''}>2.5 Gbps Multi-Gigabit Ethernet</option>
                  <option value="100" ${node.wan_speed === '100' ? 'selected' : ''}>100 Mbps Fast Ethernet</option>
                </select>
              </div>
            </div>

            <!-- USB ARCHITECTURE & HUB PORTS EXPANSION -->
            <div class="setting-section-divider"></div>
            <div class="setting-section-header" style="display:flex; justify-content:space-between; align-items:center;">
              <span>Host Gateway USB Architecture & Hub Ports</span>
              <span class="card-badge" style="color:#38bdf8; border-color:#38bdf8; font-size:9.5px;">USB 3.0 (5 Gbps)</span>
            </div>

            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">USB Hub Expansion Mode</span>
                <span class="setting-label-sub">Configure external multi-port USB 3.0 SuperSpeed hub</span>
              </div>
              <div>
                <select class="mh-input" onchange="onUsbModeChange(this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                  <option value="hub" ${(node.usb_config && node.usb_config.mode !== 'direct') ? 'selected' : ''}>Multi-Port USB 3.0 SuperSpeed Hub (5 Gbps)</option>
                  <option value="direct" ${(node.usb_config && node.usb_config.mode === 'direct') ? 'selected' : ''}>Direct Host USB 3.0 Port (Single Device)</option>
                </select>
              </div>
            </div>

            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold">USB Hub Ports Count</span>
                <span class="setting-label-sub">Number of physical USB ports on the hub (0 to 8)</span>
              </div>
              <div>
                <input type="number" min="0" max="8" class="mh-input" value="${(node.usb_config && node.usb_config.ports) ? node.usb_config.ports.length : 0}" onchange="onUsbPortCountChange(parseInt(this.value, 10))" style="width:100%; box-sizing:border-box; font-size:12px;">
              </div>
            </div>

            <!-- USB Hub Ports List -->
            ${renderUsbPortsSettingList(node, layerColor)}
          ` : ''}

          <!-- PHYSICAL ETHERNET PORTS LIST -->
          <div class="setting-section-divider"></div>
          <div class="setting-section-header" style="display:flex; justify-content:space-between; align-items:center;">
            <span>${isRoot ? 'Host Gateway' : escapeHtml(node.name || 'Node')} Ethernet Ports (${(node.ports || []).length})</span>
            <span class="card-badge" style="color:${layerColor}; border-color:${layerColor}; font-size:9.5px;">LAYER ${depth} PORTS</span>
          </div>

          ${(node.ports || []).map((port, pIdx) => {
            const isUplink = port.role === 'uplink' || port.uplink === true;
            const isConnected = port.role !== 'empty';
            const isDevice = port.role === 'device';
            const isNode = port.role === 'node';
            const child = port.child || {};
            const devIp = child.ip || '';
            const devName = child.name || '';
            const devMac = child.mac || '';

            let portLabel = port.label || ('LAN ' + (pIdx + 1));
            if (isRoot) {
              if (node.wan_mode === 'lan_as_wan_1' && pIdx === 0) portLabel = 'LAN 1 [WAN 2 Failover]';
              else if (node.wan_mode === 'lan_as_wan_4' && pIdx === 3) portLabel = 'LAN 4 [WAN 2 Failover]';
            }

            let infoText = `${node.name || (isRoot ? 'Host Gateway' : 'Router')} &bull; ${portLabel}: Disconnected / Empty`;
            if (isUplink) {
              const spdTxt = port.speed_mbps ? `${port.speed_mbps >= 1000 ? (port.speed_mbps / 1000) + ' Gbps' : port.speed_mbps + ' Mbps'}` : 'Active';
              infoText = `${node.name || 'Node'} &bull; Uplink Backhaul to Upstream (${spdTxt})`;
            } else if (isDevice) {
              infoText = `${node.name || 'Router'} &bull; Connected Client: ${devName || 'Device'} (${devIp || '--'})`;
            } else if (isNode) {
              infoText = `${node.name || 'Router'} &bull; Downstream Node: ${child.name || 'Subordinate Node'} (${child.ip || '--'}) &bull; Managed below as Layer ${depth + 1}`;
            }

            return `
              <div class="setting-row-item" id="topoPortRow_${escapeHtml(port.id)}" style="flex-direction:column; align-items:stretch; gap:8px; border-bottom:1px solid rgba(255,255,255,0.035); padding:10px 14px;">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                  <div class="setting-label-col" style="flex:1; min-width:0;">
                    <span class="setting-label-bold" style="color:${layerColor}; font-weight:700;">${escapeHtml(portLabel)}</span>
                    <span class="setting-label-sub">${infoText}</span>
                  </div>
                  ${(isDevice && devIp) ? `
                    <button type="button" class="topo-remove-btn" data-port-id="${escapeHtml(port.id)}" onclick="onPortRoleChange(this.dataset.portId, 'empty')" title="Remove device from ${escapeHtml(port.label || 'this port')}">
                      <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      <span>Remove</span>
                    </button>
                  ` : ''}
                  ${(isNode && child.id) ? `
                    <button type="button" class="topo-remove-btn" data-port-id="${escapeHtml(port.id)}" onclick="onPortRoleChange(this.dataset.portId, 'empty')" title="Disconnect subordinate device from ${escapeHtml(port.label || 'this port')}">
                      <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      <span>Disconnect</span>
                    </button>
                  ` : ''}
                </div>

                <div style="display:flex; flex-direction:column; gap:8px; width:100%;">
                  <select class="mh-input" data-port-id="${escapeHtml(port.id)}" onchange="onPortRoleChange(this.dataset.portId, this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                    ${isUplink ? `<option value="uplink" selected>Uplink Backhaul (Upstream Parent)</option>` : ''}
                    <option value="empty" ${port.role === 'empty' ? 'selected' : ''}>Empty (Disconnected)</option>
                    <option value="device" ${port.role === 'device' ? 'selected' : ''}>Direct End-Device</option>
                    <option value="node" ${port.role === 'node' ? 'selected' : ''}>Subordinate Router / AP / Switch</option>
                  </select>

                  ${isDevice ? `
                    <select class="mh-input" data-port-id="${escapeHtml(port.id)}" onchange="onSelectPortDevice(this.dataset.portId, this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                      <option value="">-- Choose a live client or enter manually --</option>
                      ${availClients.map(c => {
                        const isUsedElsewhere = usedIps.has(c.ip) && c.ip !== devIp;
                        const disAttr = isUsedElsewhere ? 'disabled style="color:var(--text-dim); opacity:0.45;"' : '';
                        const disTag = isUsedElsewhere ? ' [In use]' : '';
                        return `<option value="${escapeHtml(c.ip)}" ${devIp === c.ip ? 'selected' : ''} ${disAttr}>${escapeHtml(c.name || 'Device')} &bull; ${escapeHtml(c.ip)}${disTag}</option>`;
                      }).join('')}
                      <option value="__manual__" ${!availClients.some(c => c.ip === devIp) ? 'selected' : ''}>+ Enter device details manually</option>
                    </select>
                    ${!availClients.some(c => c.ip === devIp) ? `
                      <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; width:100%;">
                        <input type="text" class="mh-input" placeholder="Device Name" value="${escapeHtml(devName)}" data-port-id="${escapeHtml(port.id)}" oninput="onCustomPortDeviceChange(this.dataset.portId, 'name', this.value)" style="width:100%; box-sizing:border-box; font-size:11px;">
                        <input type="text" class="mh-input" placeholder="IPv4 Address" value="${escapeHtml(devIp)}" data-port-id="${escapeHtml(port.id)}" oninput="onCustomPortDeviceChange(this.dataset.portId, 'ip', this.value)" style="width:100%; box-sizing:border-box; font-size:11px; font-family:var(--font-mono);">
                        <input type="text" class="mh-input" placeholder="MAC (optional)" value="${escapeHtml(devMac)}" data-port-id="${escapeHtml(port.id)}" oninput="onCustomPortDeviceChange(this.dataset.portId, 'mac', this.value)" style="width:100%; box-sizing:border-box; font-size:11px; font-family:var(--font-mono);">
                      </div>
                    ` : ''}
                  ` : ''}

                  ${isNode ? `
                    <select class="mh-input" data-port-id="${escapeHtml(port.id)}" onchange="onSelectPortNodeClient(this.dataset.portId, this.value)" style="width:100%; box-sizing:border-box; font-size:12px;">
                      <option value="">-- Choose a live node or enter details manually --</option>
                      ${availClients.map(c => {
                        const isUsedElsewhere = usedIps.has(c.ip) && c.ip !== child.ip;
                        const disAttr = isUsedElsewhere ? 'disabled style="color:var(--text-dim); opacity:0.45;"' : '';
                        const disTag = isUsedElsewhere ? ' [In use]' : '';
                        return `<option value="${escapeHtml(c.ip)}" ${child.ip === c.ip ? 'selected' : ''} ${disAttr}>${escapeHtml(c.name || 'Network device')} &bull; ${escapeHtml(c.ip)}${disTag}</option>`;
                      }).join('')}
                    </select>
                    ${!availClients.some(c => c.ip === child.ip) ? `
                      <div class="topo-manual-device-fields">
                        <input type="text" class="mh-input" placeholder="Node name" value="${escapeHtml(child.name || '')}" data-child-id="${escapeHtml(child.id)}" oninput="onNodeFieldChange(this.dataset.childId, 'name', this.value)">
                        <input type="text" class="mh-input" placeholder="Management IPv4 (optional)" value="${escapeHtml(child.ip || '')}" data-child-id="${escapeHtml(child.id)}" oninput="onNodeFieldChange(this.dataset.childId, 'ip', this.value)">
                        <input type="text" class="mh-input" placeholder="MAC address (optional)" value="${escapeHtml(child.mac || '')}" data-child-id="${escapeHtml(child.id)}" oninput="onNodeFieldChange(this.dataset.childId, 'mac', this.value)">
                      </div>
                    ` : ''}
                  ` : ''}
                </div>
              </div>
            `;
          }).join('')}

          <!-- WI-FI CLIENTS SECTION -->
          ${hasWifi ? `
            <div class="setting-section-divider"></div>
            <div class="setting-section-header" style="display:flex; justify-content:space-between; align-items:center;">
              <span>${isRoot ? 'Host Gateway' : escapeHtml(node.name || 'AP')} <span style="color:${layerColor}; font-weight:700;">Wi-Fi</span> Clients (${wClients.length})</span>
              <span class="card-badge" style="color:${layerColor}; border-color:${layerColor}; font-size:9.5px;">LAYER ${depth} WI-FI</span>
            </div>

            <div class="setting-row-item" style="flex-direction:column; align-items:stretch; gap:6px;">
              <div class="setting-label-col">
                <span class="setting-label-bold" style="color:${layerColor};">Add Wi-Fi Client</span>
                <span class="setting-label-sub">Connect a wireless client to ${escapeHtml(node.name || (isRoot ? 'Host Router' : 'AP'))} Wi-Fi</span>
              </div>
              <div>
                <select class="mh-input" data-node-id="${escapeHtml(node.id)}" onchange="onQuickAddWifiClient(this.dataset.nodeId, 'WiFi', this.value); this.value='';" style="width:100%; box-sizing:border-box; font-size:12px;">
                  <option value="">+ Connect Device to Wi-Fi...</option>
                  <option value="__manual__">+ Add Custom IP Device...</option>
                  ${availClients.map(c => {
                    const isUsed = usedIps.has(c.ip);
                    const disAttr = isUsed ? 'disabled style="color:var(--text-dim); opacity:0.45;"' : '';
                    const disTag = isUsed ? ' [In use]' : '';
                    return `<option value="${escapeHtml(c.ip)}" ${disAttr}>${escapeHtml(c.name || 'Device')} &bull; ${escapeHtml(c.ip)}${disTag}</option>`;
                  }).join('')}
                </select>
              </div>
            </div>

            ${wClients.length > 0 ? wClients.map(wc => `
              <div class="setting-row-item" style="align-items:center; justify-content:space-between; gap:12px; padding:10px 14px;">
                <div class="setting-label-col" style="flex:1; min-width:0;">
                  <div style="display:flex; align-items:center; gap:6px;">
                    <span class="setting-label-bold" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(wc.name || 'Wireless Device')}</span>
                    <span class="csc-dot connected" style="width:6px; height:6px; border-radius:50%; flex-shrink:0;"></span>
                  </div>
                  <span class="setting-label-sub" style="font-family:var(--font-mono); font-size:11px;">IP: ${escapeHtml(wc.ip || '--')} &bull; MAC: ${escapeHtml(wc.mac || '--')} &bull; <span style="color:${layerColor}; font-weight:700;">Wi-Fi</span></span>
                </div>
                <button type="button" class="topo-remove-btn" data-node-id="${escapeHtml(node.id)}" data-wc-id="${escapeHtml(wc.id || wc.ip)}" onclick="onRemoveWifiClient(this.dataset.nodeId, this.dataset.wcId)" title="Remove device from Wi-Fi">
                  <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  <span>Remove</span>
                </button>
              </div>
            `).join('') : `
              <div class="setting-row-item">
                <div class="setting-label-col">
                  <span class="setting-label-sub" style="font-style:italic;">No devices connected to ${escapeHtml(node.name || (isRoot ? 'Host Router' : 'AP'))} Wi-Fi</span>
                </div>
              </div>
            `}
          ` : ''}
        </div>
      `;

      return html;
    }

export async function onQuickAddWifiClient(nodeId, band, clientIp) {
  if (!clientIp) return;
  if (!window._topoTree) return;

  function findNode(root, id) {
    if (!root) return null;
    if (root.id === id) return root;
    if (Array.isArray(root.ports)) {
      for (const p of root.ports) {
        if (p.role === 'node' && p.child) {
          const res = findNode(p.child, id);
          if (res) return res;
        }
      }
    }
    return null;
  }

  const target = findNode(window._topoTree, nodeId);
  if (!target) return;
  target.wireless_clients = target.wireless_clients || [];

  if (clientIp === '__manual__') {
    const ip = await customPrompt('Enter device IP address:', '', 'Add Wireless Device');
    if (!ip) return;
    const name = (await customPrompt('Enter device name (optional):', 'Device ' + ip.split('.').pop(), 'Device Name')) || ('Device ' + ip.split('.').pop());
    target.wireless_clients.push({
      id: 'wc-' + Date.now() + Math.random().toString(36).substr(2, 4),
      name: name,
      ip: ip.trim(),
      band: band,
      manual: true
    });
  } else {
    const all = (window._lastDataCache && Array.isArray(window._lastDataCache.clients)) ? window._lastDataCache.clients : [];
    const found = all.find(c => c && c.ip === clientIp);
    const name = (found && found.name) || ('Device ' + clientIp.split('.').pop());
    const mac = (found && found.mac) || '';

    // Check duplicate
    if (!target.wireless_clients.some(wc => wc.ip === clientIp)) {
      target.wireless_clients.push({
        id: 'wc-' + Date.now() + Math.random().toString(36).substr(2, 4),
        name: name,
        ip: clientIp,
        mac: mac,
        band: band,
        manual: true
      });
    }
  }

  triggerTopologyAutoSave();
  renderTopologyLayersUI(window._topoTree);
  if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
}

export function onRemoveWifiClient(nodeId, clientIdent) {
  if (!window._topoTree) return;
  function findNode(root, id) {
    if (!root) return null;
    if (root.id === id) return root;
    if (Array.isArray(root.ports)) {
      for (const p of root.ports) {
        if (p.role === 'node' && p.child) {
          const res = findNode(p.child, id);
          if (res) return res;
        }
      }
    }
    return null;
  }

  const target = findNode(window._topoTree, nodeId);
  if (!target || !Array.isArray(target.wireless_clients)) return;
  const removed = target.wireless_clients.find(wc => wc.id === clientIdent || wc.ip === clientIdent);
  excludeTopologyClient(window._topoTree, removed);
  target.wireless_clients = target.wireless_clients.filter(wc => wc.id !== clientIdent && wc.ip !== clientIdent);

  triggerTopologyAutoSave();
  renderTopologyLayersUI(window._topoTree);
  if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
}

export function sanitizeTopologyNode(node) {
      if (!node || typeof node !== 'object') return null;
      const clean = {
        id: String(node.id || ''),
        type: String(node.type || 'router'),
        mode: node.mode ? String(node.mode) : undefined,
        discovery_mode: node.discovery_mode ? String(node.discovery_mode) : undefined,
        name: String(node.name || ''),
        model: node.model ? String(node.model) : undefined,
        ip: String(node.ip || ''),
        mac: String(node.mac || ''),
        status: node.status ? String(node.status) : undefined,
        uplinkPort: node.uplinkPort || null,
        numPorts: Number(node.numPorts) || (Array.isArray(node.ports) ? node.ports.length : 4),
        wan_mode: node.wan_mode || 'standard',
        wan_speed: node.wan_speed || '1000',
        manual: !!node.manual
      };
      if (node.backhaul) clean.backhaul = node.backhaul;
      if (node.roaming) clean.roaming = node.roaming;
      if (node.wifi) clean.wifi = node.wifi;
      if (node.usb_config) {
        clean.usb_config = {
          mode: node.usb_config.mode || 'hub',
          num_ports: Number(node.usb_config.num_ports) || 0,
          speed_std: node.usb_config.speed_std || 'usb3',
          locked: !!node.usb_config.locked,
          ports: Array.isArray(node.usb_config.ports) ? node.usb_config.ports.map(up => ({
            id: up.id,
            label: up.label,
            role: up.role,
            name: up.name || '',
            speed: up.speed || 'usb3'
          })) : []
        };
      }
      if (node.active_uplink) clean.active_uplink = { ...node.active_uplink };
      if (node.repeater_uplink) clean.repeater_uplink = { ...node.repeater_uplink };

      if (Array.isArray(node.ports)) {
        clean.ports = node.ports.map(p => ({
          id: String(p.id || ''),
          label: String(p.label || ''),
          role: String(p.role || 'empty'),
          locked: !!p.locked,
          uplink: !!p.uplink || p.role === 'uplink',
          link_up: p.link_up,
          speed_mbps: p.speed_mbps,
          link_type: p.link_type,
          child: p.child ? (p.child.type === 'device' ? {
            id: String(p.child.id || ''),
            type: 'device',
            name: String(p.child.name || ''),
            ip: String(p.child.ip || ''),
            mac: String(p.child.mac || ''),
            status: String(p.child.status || 'online'),
            speed_mbps: p.child.speed_mbps,
            manual: !!p.child.manual,
            uplinkPort: String(p.id || '')
          } : sanitizeTopologyNode(p.child)) : null
        }));
      }
      if (Array.isArray(node.wireless_clients)) {
        clean.wireless_clients = node.wireless_clients.map(wc => ({
          id: String(wc.id || ''),
          name: String(wc.name || ''),
          ip: String(wc.ip || ''),
          mac: String(wc.mac || ''),
          status: String(wc.status || 'online'),
          band: String(wc.band || 'WiFi'),
          linkSpeed: String(wc.linkSpeed || ''),
          manual: !!wc.manual
        }));
      }
      return clean;
    }

export async function saveTopologyLayersConfig(silent = false) {
      if (!window._topoTree) return;
      const val = validateTopologyTree(window._topoTree);
      if (!val.valid) {
        if (!silent) showToast('Cannot save topology: ' + val.error, 'error');
        updateValidationNotice();
        return;
      }

      const cleanTree = sanitizeTopologyNode(window._topoTree);
      const discMode = getTopologyDiscoveryMode(cleanTree);
      cleanTree.discovery_mode = discMode;
      const payload = {
        status: "ok",
        version: 2,
        discovery_mode: discMode,
        tree: cleanTree,
        ports: synthesizeLegacyPorts(cleanTree)
      };

      try {
        const res = await apiFetch('/cgi-bin/topology_layers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const result = await res.json();
        if (result && result.status === 'ok') {
          window._topologyLayers = payload;
          window._topoLocalSaveUntil = Date.now() + 3000;
          if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
          if (!silent) showSaveSuccessNotification('Topology configuration saved & verified successfully!');
        } else if (!silent) {
          showToast('Error saving topology configuration: ' + (result ? result.message : 'Unknown error'), 'error');
        }
      } catch (err) {
        console.error('Error saving topology:', err);
        window._topologyLayers = payload;
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
        showSaveSuccessNotification('Topology updated live in local session!');
      }
    }

export async function resetTopologyLayersConfig() {
      if (!(await customConfirm('Reset network topology to default hierarchy?', 'Reset Topology', 'Reset', true))) return;
      try {
        const res = await apiFetch('/cgi-bin/topology_layers?action=reset', { method: 'POST' });
        const result = await res.json();
        const tree = normalizeTopologyTree(result);
        tree.discovery_mode = 'live';
        localStorage.setItem('maxnet_topology_discovery_mode', 'live');
        localStorage.removeItem('maxnet_topo_auto_mode');
        window._topoLocalSaveUntil = 0;
        window._topoTree = tree;
        window._topologyLayers = result;
        renderTopologyLayersUI(tree);
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
        showSaveSuccessNotification('Topology reset to default hierarchy!');
      } catch (err) {
        console.error('Error resetting topology:', err);
        const def = createDefaultTopologyTree();
        def.discovery_mode = 'live';
        localStorage.setItem('maxnet_topology_discovery_mode', 'live');
        localStorage.removeItem('maxnet_topo_auto_mode');
        window._topoTree = def;
        renderTopologyLayersUI(def);
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      }
    }

export async function fetchTopologyLayers() {
      try {
        const res = await apiFetch('/cgi-bin/topology_layers', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && data.tree) {
            window._topologyLayers = data;
            const tree = normalizeTopologyTree(data);
            window._topoTree = tree;
            tree.discovery_mode = getTopologyDiscoveryMode(tree);
            if (!window._lastDataCache) {
              window._lastDataCache = {
                topology_layers: data,
                network: { lan_ip: tree.ip || window.location.hostname || '10.0.0.1', lan_mac: tree.mac || '--', uplink: tree.active_uplink || {} },
                clients: [],
                usb_devices: [],
                multilink: {}
              };
            }
            try {
              const snapRaw = localStorage.getItem('maxnet_instant_snap_v1');
              const snap = snapRaw ? JSON.parse(snapRaw) : {};
              snap.topology_layers = data;
              localStorage.setItem('maxnet_instant_snap_v1', JSON.stringify(snap));
            } catch (e) {}
            updateTopologyDiscoveryModeSummary();
            renderTopologyLayersUI(tree);
            if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
            if (typeof setTopoLoadingState === 'function') setTopoLoadingState(false);
          }
        }
      } catch (err) {
        console.error('Error fetching topology layers:', err);
      }
    }

export async function autoMapNetworkTopology() {
      if (!window._topoTree) window._topoTree = createDefaultTopologyTree();
      if (getTopologyDiscoveryMode() === 'manual') {
        if (typeof showToast === 'function') showToast('Choose an automatic topology type before refreshing discovery.', 'info');
        return;
      }
      try {
        const res = await apiFetch('/cgi-bin/topology_layers?action=auto_scan', { method: 'POST' });
        if (res && res.ok) {
          const fresh = await res.json();
          if (fresh && fresh.tree) {
            window._topologyLayers = fresh;
            window._topoTree = normalizeTopologyTree(fresh);
            if (window._lastDataCache) syncRealClientsToTopology(window._topoTree, window._lastDataCache);
            renderTopologyLayersUI(window._topoTree);
            if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
            showSaveSuccessNotification('Router topology tree rebuilt from live mesh & switch FDB telemetry!');
            return;
          }
        }
      } catch (e) {}
      syncRealClientsToTopology(window._topoTree, window._lastDataCache);
      renderTopologyLayersUI(window._topoTree);
      if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
      triggerTopologyAutoSave();
      showSaveSuccessNotification('Topology discovery refreshed; manually locked links were preserved.');
    }

export function openExportTopologyModal() {
      const modal = document.getElementById('topoJsonModalOverlay');
      const title = document.getElementById('topoJsonModalTitle');
      const desc = document.getElementById('topoJsonModalDesc');
      const area = document.getElementById('topoJsonTextarea');
      const btnApply = document.getElementById('topoJsonModalApplyBtn');
      const err = document.getElementById('topoJsonError');
      if (!modal || !area) return;
      if (modal.parentElement !== document.body) {
        document.body.appendChild(modal);
      }

      if (title) title.textContent = 'Export Topology JSON';
      if (desc) desc.textContent = 'Current recursive tree JSON configuration:';
      if (err) err.style.display = 'none';
      if (btnApply) btnApply.style.display = 'none';

      const cleanTree = sanitizeTopologyNode(window._topoTree || createDefaultTopologyTree());
      const payload = {
        status: "ok",
        version: 2,
        tree: cleanTree
      };
      area.value = JSON.stringify(payload, null, 2);
      openModalOverlay(modal);
    }

export function openImportTopologyModal() {
      const modal = document.getElementById('topoJsonModalOverlay');
      const title = document.getElementById('topoJsonModalTitle');
      const desc = document.getElementById('topoJsonModalDesc');
      const area = document.getElementById('topoJsonTextarea');
      const btnApply = document.getElementById('topoJsonModalApplyBtn');
      const err = document.getElementById('topoJsonError');
      if (!modal || !area) return;
      if (modal.parentElement !== document.body) {
        document.body.appendChild(modal);
      }

      if (title) title.textContent = 'Import Topology JSON';
      if (desc) desc.textContent = 'Paste exported topology JSON below to restore network structure:';
      if (err) err.style.display = 'none';
      if (btnApply) btnApply.style.display = 'inline-block';

      area.value = '';
      area.placeholder = 'Paste {"status":"ok","version":2,"tree":{...}} JSON here...';
      openModalOverlay(modal);
    }

export function closeTopoJsonModal() {
      closeModalOverlay(document.getElementById('topoJsonModalOverlay'));
    }

export function copyTopoJsonToClipboard() {
      const area = document.getElementById('topoJsonTextarea');
      const btn = document.getElementById('btnCopyTopoJson');
      if (!area) return;
      area.select();
      navigator.clipboard.writeText(area.value).then(() => {
        if (btn) {
          const orig = btn.textContent;
          btn.textContent = 'COPIED!';
          setTimeout(() => { btn.textContent = orig; }, 1800);
        }
      }).catch(err => {
        document.execCommand('copy');
      });
    }

export function applyImportedTopoJson() {
      const area = document.getElementById('topoJsonTextarea');
      const err = document.getElementById('topoJsonError');
      if (!area) return;
      try {
        const parsed = JSON.parse(area.value.trim());
        const tree = normalizeTopologyTree(parsed);
        const val = validateTopologyTree(tree);
        if (!val.valid) {
          if (err) {
            err.textContent = 'Validation error: ' + val.error;
            err.style.display = 'block';
          }
          return;
        }
        window._topoTree = tree;
        renderTopologyLayersUI(tree);
        if (typeof buildUsbBwSvg === 'function') buildUsbBwSvg();
        closeTopoJsonModal();
        showSaveSuccessNotification('Topology JSON imported & applied successfully!');
      } catch (e) {
        if (err) {
          err.textContent = 'Invalid JSON: ' + e.message;
          err.style.display = 'block';
        }
      }
    }

export function showSaveSuccessNotification(msg) {
      const el = document.getElementById('deviceActionStatus');
      if (el) {
        el.textContent = msg;
        el.style.color = '#10b981';
        setTimeout(() => { el.textContent = ''; }, 3500);
      }
    }

export function renderBlockedCards(list) {
      const container = document.getElementById('blockedClientsCards');
      const badge = document.getElementById('blockedCountBadge');
      if (badge) badge.innerText = `${list.length} BLOCKED`;

      if (!container) return;
      if (!list || list.length === 0) {
        container.innerHTML = '<div style="text-align:center; color:var(--text-dim); padding:10px; font-size:12px;">No clients currently blocked.</div>';
        return;
      }

      container.innerHTML = list.map(item => `
        <div class="client-cyber-card is-blocked">
          <div class="client-card-inner">
            <div class="client-meta-left">
              <div class="client-ip-heading">
                <span class="client-ip-text" style="color:var(--mh-rose);">${escapeHtml(item.ip || '--')}</span>
              </div>
              <div class="client-status-sub">
                <span class="client-badge blocked">RESTRICTED</span>
              </div>
            </div>
            <div class="client-meta-right">
              <div class="client-host-label" style="color:var(--mh-rose);">${escapeHtml(item.name || 'Restricted Device')}</div>
              <div class="client-mac-mono">${escapeHtml(item.mac || '--')}</div>
              <div class="client-action-box">
                <button class="mh-btn btn-sm btn-ghost" data-ip="${escapeHtml(item.ip || '')}" data-mac="${escapeHtml(item.mac || '')}" onclick="unblockDevice(this.dataset.ip, this.dataset.mac)">UNBLOCK</button>
              </div>
            </div>
          </div>
        </div>
      `).join('');
    }

export async function updateClientBlock(action, ip, mac, name) {
      const res = await apiFetch('/cgi-bin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ip, mac, name })
      });
      const result = await res.json();
      if (!res.ok || result.status !== 'ok') throw new Error(result.message || `${action} request failed`);
      await fetchBlockedList();
      if (typeof fetchData === 'function') await fetchData();
      return result;
    }

export async function blockDevice(ip, mac, name) {
      if (isGatewayDevice({ ip, mac, name })) {
        if (typeof showToast === 'function') showToast('Cannot block router gateway host.', 'error');
        return;
      }
      if (!(await customConfirm(`Are you sure you want to block internet access for ${name || ip}?`, 'Block Internet Access', 'Block Client', true))) return;
      try {
        await updateClientBlock('block', ip, mac, name);
        if (typeof showToast === 'function') showToast(`Internet access blocked for ${name || ip}`, 'success');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error blocking client: ' + e.message, 'error');
      }
    }

export async function unblockDevice(ip, mac) {
      try {
        await updateClientBlock('unblock', ip, mac, '');
        if (typeof showToast === 'function') showToast(`Device ${ip || mac} unblocked`, 'success');
      } catch (e) {
        if (typeof showToast === 'function') showToast('Error unblocking client: ' + e.message, 'error');
      }
    }

export async function submitManualBlock() {
      const ipEl = document.getElementById('manualBlockIp');
      const macEl = document.getElementById('manualBlockMac');
      const ip = (ipEl?.value || '').trim();
      const mac = (macEl?.value || '').trim();
      if (!ip && !mac) {
        showToast('Please enter an IP or MAC address to block.', 'warning');
        return;
      }
      if (isGatewayDevice({ ip, mac })) {
        if (typeof showToast === 'function') showToast('Cannot block router gateway host.', 'error');
        return;
      }
      await blockDevice(ip, mac, 'Firewall Blocked Device');
      if (ipEl) ipEl.value = '';
      if (macEl) macEl.value = '';
    }

export function initTopologyLayers() {
  window._topoTree = null;
  window._topoCollapsed = new Set();
  window._topoActiveLayer = 'all';
  S.TOPOLOGY_DISCOVERY_MODES = {
        live: 'Live bridge & Wi-Fi discovery',
        mac: 'MAC address map',
        ip: 'IP / DHCP neighbor map',
        wireless: 'Wi-Fi associations only',
        manual: 'Manual topology'
      };
  window.setTopologyDiscoveryMode = setTopologyDiscoveryMode;
  S._wanModeInflight = false;
  S._topoAutoSaveTimer = null;
  window.onRemoveTopologyNode = onRemoveTopologyNode;
  window._topoExpandedCards = window._topoExpandedCards || new Set();
  window._topoUnlockedKeys = window._topoUnlockedKeys || new Set();
  window._topoDevSearch = '';
  window._topoDevFilter = 'all';
  window.renderClientCards = renderClientsCards;
}
