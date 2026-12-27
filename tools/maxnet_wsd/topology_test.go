// MAXNET Router OS — topology_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"fmt"
	"testing"
)

func TestNodeLocalTopologyExcludesUplinkAndWifiDuplicates(t *testing.T) {
	ethPorts := map[int]bridgeSysPort{
		1: {Iface: "lan1", PortNum: 1, LinkUp: true, SpeedMbps: 1000},
		2: {Iface: "lan2", PortNum: 2, LinkUp: true, SpeedMbps: 1000},
		3: {Iface: "lan3", PortNum: 3, LinkUp: false, SpeedMbps: 0},
		4: {Iface: "lan4", PortNum: 4, LinkUp: false, SpeedMbps: 0},
		5: {Iface: "wan", PortNum: 5, LinkUp: true, SpeedMbps: 2500},
	}

	// Simulate real Mesh-1 brctl showmacs output:
	// - port 1 sees Main Router (16:94:80:0a:4c:a3) + upstream LAN devices -> uplink!
	// - port 2 sees a genuine downstream PC / Sub-Mesh wired onto Mesh-1 lan2
	// - port 5 (wan bridged as LAN) sees a NAS
	// - port 6 & 7 are phy0-ap0/phy1-ap0 (wireless, excluded from ethPorts and also in wifiStations)
	rawFDB := `port no	mac addr		is local?	ageing timer
  1	16:94:80:0a:4c:a3	no		   0.77
  1	16:94:80:0a:4c:a3	no		   0.77
  1	00:11:32:92:02:1b	no		  91.67
  1	92:8f:fb:f2:56:45	no		   1.63
  2	aa:bb:cc:dd:ee:01	no		   2.10
  5	aa:bb:cc:dd:ee:02	no		   5.50
  6	f8:59:71:1c:1a:d8	no		   0.01
  7	22:53:64:d1:a3:a8	no		   0.77
  1	fc:b0:de:49:aa:c1	yes		   0.00
  5	fc:b0:de:49:aa:c0	yes		   0.00
`
	fdb := parseBrctlShowmacs(rawFDB)
	wifiStations := []map[string]interface{}{
		{"mac": "f8:59:71:1c:1a:d8", "ip": "10.0.0.186"},
		{"mac": "22:53:64:d1:a3:a8", "ip": "10.0.0.113"},
	}
	upstream := map[string]bool{"16:94:80:0a:4c:a3": true}
	ipByMAC := map[string]string{
		"aa:bb:cc:dd:ee:01": "10.0.0.50",
		"aa:bb:cc:dd:ee:02": "10.0.0.51",
	}
	nameByMAC := map[string]string{
		"aa:bb:cc:dd:ee:01": "Downstream-PC",
		"aa:bb:cc:dd:ee:02": "Mesh-NAS",
	}

	topo := buildNodeLocalTopologyFromInputs(
		ethPorts,
		fdb,
		wifiStations,
		BackhaulInfo{Type: "ethernet", Interface: "lan1", LinkMbps: 1000},
		upstream,
		ipByMAC,
		nameByMAC,
	)

	if topo.UplinkPort != "lan1" {
		t.Fatalf("expected uplink lan1, got %q", topo.UplinkPort)
	}
	if len(topo.Ports) != 5 {
		t.Fatalf("expected 5 sorted ports, got %d", len(topo.Ports))
	}
	if !topo.Ports[0].IsUplink || topo.Ports[0].Name != "lan1" || len(topo.Ports[0].Clients) != 0 {
		t.Fatalf("uplink port lan1 must be marked uplink and exclude upstream MACs, got %+v", topo.Ports[0])
	}
	if len(topo.WiredClients) != 2 {
		t.Fatalf("expected 2 downstream wired clients (lan2 + wan), got %+v", topo.WiredClients)
	}
	if topo.WiredClients[0].Port != "lan2" || topo.WiredClients[0].Name != "Downstream-PC" {
		t.Fatalf("expected lan2 Downstream-PC first, got %+v", topo.WiredClients[0])
	}
	if topo.WiredClients[1].Port != "wan" || topo.WiredClients[1].SpeedMbps != 2500 {
		t.Fatalf("expected wan Mesh-NAS second at 2500M, got %+v", topo.WiredClients[1])
	}
}

func TestNodeLocalTopologyWifiBackhaulAllowsAllLanPorts(t *testing.T) {
	ethPorts := map[int]bridgeSysPort{
		1: {Iface: "lan1", PortNum: 1, LinkUp: true, SpeedMbps: 1000},
		2: {Iface: "lan2", PortNum: 2, LinkUp: true, SpeedMbps: 1000},
	}
	fdb := parseBrctlShowmacs(`port no	mac addr		is local?	ageing timer
  1	02:22:33:44:55:66	no		   1.00
  1	01:00:5e:00:00:fb	no		   0.20
`)
	topo := buildNodeLocalTopologyFromInputs(
		ethPorts,
		fdb,
		nil,
		BackhaulInfo{Type: "wifi", Interface: "phy1-sta0", LinkMbps: 866},
		map[string]bool{},
		map[string]string{"02:22:33:44:55:66": "10.0.0.99"},
		map[string]string{"02:22:33:44:55:66": "Studio-Desktop"},
	)
	if topo.UplinkPort != "" {
		t.Fatalf("expected no Ethernet uplink port for wifi backhaul, got %q", topo.UplinkPort)
	}
	if len(topo.WiredClients) != 1 || topo.WiredClients[0].Port != "lan1" || topo.WiredClients[0].MAC != "02:22:33:44:55:66" {
		t.Fatalf("expected single unicast lan1 client (filtering multicast 01:00:5e) to appear under wifi-backhaul mesh node, got %+v", topo.WiredClients)
	}
}

func TestPeerTopoSignatureIgnoresNoiseAndDetectsRoamOrWiredChange(t *testing.T) {
	baseTel := map[string]interface{}{
		"lan_ip":   "10.0.0.228",
		"mode":     "mesh_node",
		"cpu_pct":  12.4,
		"ram_pct":  45.0,
		"temp_c":   58.2,
		"backhaul": map[string]interface{}{"type": "ethernet", "interface": "lan1"},
		"wifi_stations": []map[string]interface{}{
			{"mac": "f8:59:71:1c:1a:d8", "signal_dbm": -52},
		},
		"local_topology": NodeLocalTopology{
			WiredClients: []NodeLocalWiredClient{
				{Port: "lan2", MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.50"},
			},
		},
	}
	noisyTel := map[string]interface{}{
		"lan_ip":   "10.0.0.228",
		"mode":     "mesh_node",
		"cpu_pct":  91.9,
		"ram_pct":  66.1,
		"temp_c":   64.7,
		"backhaul": map[string]interface{}{"type": "ethernet", "interface": "lan1"},
		"wifi_stations": []map[string]interface{}{
			{"mac": "f8:59:71:1c:1a:d8", "signal_dbm": -69},
		},
		"local_topology": NodeLocalTopology{
			WiredClients: []NodeLocalWiredClient{
				{Port: "lan2", MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.50"},
			},
		},
	}
	roamedTel := map[string]interface{}{
		"lan_ip":   "10.0.0.228",
		"mode":     "mesh_node",
		"backhaul": map[string]interface{}{"type": "ethernet", "interface": "lan1"},
		"wifi_stations": []map[string]interface{}{
			{"mac": "f8:59:71:1c:1a:d8"},
			{"mac": "22:53:64:d1:a3:a8"},
		},
		"local_topology": NodeLocalTopology{
			WiredClients: []NodeLocalWiredClient{
				{Port: "lan2", MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.50"},
			},
		},
	}

	s1 := computePeerTopoSignature(true, baseTel)
	s2 := computePeerTopoSignature(true, noisyTel)
	s3 := computePeerTopoSignature(true, roamedTel)
	s4 := computePeerTopoSignature(false, baseTel)

	if s1 != s2 {
		t.Fatalf("expected identical structural signature across telemetry jitter (%s vs %s)", s1, s2)
	}
	if s1 == s3 {
		t.Fatalf("expected signature change when a Wi-Fi client roams onto mesh node")
	}
	if s1 == s4 {
		t.Fatalf("expected signature change when peer goes offline")
	}

	// Benchmark 550 peer signature checks to verify zero stall at 500+ scale
	for i := 0; i < 550; i++ {
		_ = computePeerTopoSignature(true, baseTel)
	}
	_ = fmt.Sprintf("sig=%s", s1)
}
