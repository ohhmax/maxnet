// MAXNET Router OS — perf_bench_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestParseUsableBenchPeerIP(t *testing.T) {
	valid := []string{"10.0.0.2", "192.168.1.50", "172.16.0.10", "fd00::1", "169.254.1.2"}
	for _, ip := range valid {
		if _, ok := parseUsableBenchPeerIP(ip); !ok {
			t.Fatalf("expected %q to be usable", ip)
		}
	}
	invalid := []string{"", "not-an-ip", "8.8.8.8", "127.0.0.1", "::1", "fe80::1%br-lan", "fe80::1"}
	for _, ip := range invalid {
		if _, ok := parseUsableBenchPeerIP(ip); ok {
			t.Fatalf("expected %q to be rejected", ip)
		}
	}
}

func TestBuildBenchNodesListHostnameAndController(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{
			"status": "ok",
			"devices": [
				{
					"device_id": "aa:bb:cc:dd:ee:01",
					"hostname": "Office-AP",
					"ip": "fe80::1%br-lan",
					"mode": "mesh_node",
					"online": true,
					"backhaul": {"type": "ethernet"},
					"telemetry": {"hostname": "Office-AP-Live", "lan_ip": "10.0.0.11"}
				},
				{
					"device_id": "aa:bb:cc:dd:ee:02",
					"hostname": "ZoneOnly-Node",
					"ip": "fe80::2%br-lan",
					"mode": "mesh_node",
					"online": true
				},
				{
					"device_id": "aa:bb:cc:dd:ee:03",
					"name": "Legacy-Name-Node",
					"ip": "10.0.0.13",
					"mode": "ap",
					"online": true
				}
			]
		}`))
	}))
	defer srv.Close()

	nodes := buildBenchNodesList(benchNodesDeps{
		meshListURL:   srv.URL,
		selfHost:      "Bedroom-Node",
		selfID:        "aa:bb:cc:dd:ee:ff",
		selfIP:        "10.0.0.20",
		localMode:     "mesh_node",
		ctrlIP:        "10.0.0.1",
		ctrlID:        "aa:bb:cc:dd:ee:00",
		ctrlName:      "Main-Router",
		localBackhaul: func() BackhaulInfo { return BackhaulInfo{Type: "wifi"} },
	})
	if len(nodes) != 4 {
		t.Fatalf("expected 4 nodes (self + 2 mesh_list + controller), got %d: %+v", len(nodes), nodes)
	}
	if nodes[1].Name != "Office-AP-Live" || nodes[1].IP != "10.0.0.11" || nodes[1].Backhaul != "ethernet" {
		t.Fatalf("unexpected telemetry-preferred node: %+v", nodes[1])
	}
	if nodes[2].Name != "Legacy-Name-Node" || nodes[2].IP != "10.0.0.13" {
		t.Fatalf("unexpected legacy-name node: %+v", nodes[2])
	}
	if nodes[3].Name != "Main-Router" || nodes[3].IP != "10.0.0.1" || nodes[3].Role != "router" || nodes[3].Backhaul != "wifi" {
		t.Fatalf("unexpected paired controller node: %+v", nodes[3])
	}
}

func TestBuildBenchNodesListGatewayAndDiscoverFallback(t *testing.T) {
	// Satellite with no paired_controller_ip falls back to default gateway + /mesh/hello probe
	nodes := buildBenchNodesList(benchNodesDeps{
		selfHost:      "Sat-AP",
		selfID:        "11:22:33:44:55:66",
		selfIP:        "10.0.0.25",
		localMode:     "ap",
		defaultGW:     func() string { return "10.0.0.1" },
		probeHello:    func(ip string) (*MeshDiscoveryMsg, error) { return &MeshDiscoveryMsg{DeviceID: "00:11:22:33:44:55", Hostname: "GW-MaxNet", Mode: "router"}, nil },
		localBackhaul: func() BackhaulInfo { return BackhaulInfo{Type: "ethernet"} },
	})
	if len(nodes) != 2 || nodes[1].IP != "10.0.0.1" || nodes[1].Name != "GW-MaxNet" || nodes[1].Role != "router" {
		t.Fatalf("unexpected gateway fallback nodes: %+v", nodes)
	}

	// Empty mesh_list and no controller triggers discoverLAN fallback, skipping self & zone link-local
	nodes2 := buildBenchNodesList(benchNodesDeps{
		selfHost:  "Unpaired-Node",
		selfID:    "11:22:33:44:55:66",
		selfIP:    "10.0.0.30",
		localMode: "mesh_node",
		discoverLAN: func() []MeshDiscoveryMsg {
			return []MeshDiscoveryMsg{
				{DeviceID: "11:22:33:44:55:66", Hostname: "Self", IP: "10.0.0.30", Mode: "mesh_node"},
				{DeviceID: "22:33:44:55:66:77", Hostname: "ZoneOnly", IP: "fe80::9%br-lan", Mode: "mesh_node"},
				{DeviceID: "33:44:55:66:77:88", Hostname: "Sibling-Router", IP: "10.0.0.1", Mode: "router", Backhaul: &BackhaulInfo{Type: "ethernet"}},
			}
		},
	})
	if len(nodes2) != 2 || nodes2[1].IP != "10.0.0.1" || nodes2[1].Name != "Sibling-Router" || nodes2[1].Role != "router" {
		t.Fatalf("unexpected discover fallback nodes: %+v", nodes2)
	}
}
