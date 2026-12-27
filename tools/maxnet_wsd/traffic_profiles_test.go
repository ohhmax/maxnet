// MAXNET Router OS — traffic_profiles_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"strings"
	"testing"
	"time"
)

func TestMbpsToNftRate(t *testing.T) {
	kb, burst := mbpsToNftRate(5)
	if kb != 625 || burst < 32 {
		t.Fatalf("expected 625 kbytes/s for 5 Mbps, got kb=%d burst=%d", kb, burst)
	}
	kb0, _ := mbpsToNftRate(0)
	if kb0 != 0 {
		t.Fatalf("expected 0 for unlimited, got %d", kb0)
	}
}

func TestCollectStrictestProfileCapsAndNft(t *testing.T) {
	mgr := &daypartManager{
		cfg: daypartConfig{
			Enabled: true,
			Templates: []daypartTemplate{
				{
					ID:          "p1",
					Name:        "Guest",
					Enabled:     true,
					Mode:        "block_window",
					AllDay:      true,
					DownMbps:    10,
					UpMbps:      4,
					DataLimitMB: 2048,
					Devices:     []daypartDevice{{MAC: "aa:bb:cc:dd:ee:11", IP: "10.0.0.50", Name: "Phone"}},
				},
				{
					ID:          "p2",
					Name:        "Strict",
					Enabled:     true,
					Mode:        "block_window",
					AllDay:      true,
					DownMbps:    5,
					UpMbps:      2,
					DataLimitMB: 1024,
					Devices:     []daypartDevice{{MAC: "aa:bb:cc:dd:ee:11", IP: "10.0.0.50", Name: "Phone"}},
				},
			},
		},
		macToIP:  map[string]string{"aa:bb:cc:dd:ee:11": "10.0.0.50"},
		macToIP6: map[string][]string{},
	}
	caps := mgr.collectEffectiveProfileCaps(time.Now())
	c := caps["mac:aa:bb:cc:dd:ee:11"]
	if c == nil || c.DownMbps != 5 || c.UpMbps != 2 || c.DataLimitMB != 1024 {
		t.Fatalf("expected strictest caps (5/2/1024), got %+v", c)
	}
	script, cnt := mgr.buildBandwidthNftScript(caps)
	if cnt != 2 || !strings.Contains(script, "625 kbytes/second") || !strings.Contains(script, "250 kbytes/second") {
		t.Fatalf("unexpected bw nft script (cnt=%d): %s", cnt, script)
	}
}

func TestDisabledDeviceSkippedInProfileAndMatching(t *testing.T) {
	tpl := daypartTemplate{
		ID:          "p_shared",
		Name:        "Shared Guest",
		Enabled:     true,
		Mode:        "block_window",
		AllDay:      true,
		DownMbps:    5,
		UpMbps:      2,
		DataLimitMB: 1024,
		Domains:     []string{"example.com"},
		Devices: []daypartDevice{
			{MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.51", Name: "Paused", Disabled: true},
			{MAC: "aa:bb:cc:dd:ee:02", IP: "10.0.0.52", Name: "Active", Disabled: false},
		},
	}
	mgr := &daypartManager{
		cfg: daypartConfig{Enabled: true, Templates: []daypartTemplate{tpl}},
		macToIP: map[string]string{
			"aa:bb:cc:dd:ee:01": "10.0.0.51",
			"aa:bb:cc:dd:ee:02": "10.0.0.52",
		},
		macToIP6:   map[string][]string{},
		neighCache: map[string]neighEntry{},
		sharedMACs: map[string]bool{},
		ip6ToMAC:   map[string]string{},
	}
	caps := mgr.collectEffectiveProfileCaps(time.Now())
	if caps["mac:aa:bb:cc:dd:ee:01"] != nil {
		t.Fatalf("disabled device must not receive bandwidth/quota caps")
	}
	if caps["mac:aa:bb:cc:dd:ee:02"] == nil || caps["mac:aa:bb:cc:dd:ee:02"].DownMbps != 5 {
		t.Fatalf("active device should still receive caps, got %+v", caps)
	}
	if matched, _ := mgr.deviceMatchesTemplateLocked("10.0.0.51", "aa:bb:cc:dd:ee:01", tpl); matched {
		t.Fatalf("disabled device must not match template domain block")
	}
	if matched, _ := mgr.deviceMatchesTemplateLocked("10.0.0.52", "aa:bb:cc:dd:ee:02", tpl); !matched {
		t.Fatalf("active device must still match template domain block")
	}
}

func TestBlockInternetProfileNft(t *testing.T) {
	tpl := daypartTemplate{
		ID:            "p_blockall",
		Name:          "Full Internet Block",
		Enabled:       true,
		BlockInternet: true,
		Mode:          "block_window",
		Days:          []int{1, 2, 3, 4, 5, 6, 7},
		AllDay:        true,
		Devices: []daypartDevice{
			{MAC: "aa:bb:cc:dd:ee:03", IP: "10.0.0.53", Name: "Blocked", Disabled: false},
			{MAC: "aa:bb:cc:dd:ee:04", IP: "10.0.0.54", Name: "Off", Disabled: true},
		},
	}
	mgr := &daypartManager{
		cfg: daypartConfig{Enabled: true, Templates: []daypartTemplate{tpl}},
		macToIP: map[string]string{
			"aa:bb:cc:dd:ee:03": "10.0.0.53",
			"aa:bb:cc:dd:ee:04": "10.0.0.54",
		},
		macToIP6:   map[string][]string{},
		neighCache: map[string]neighEntry{},
		sharedMACs: map[string]bool{},
		ip6ToMAC:   map[string]string{},
		lanIface:   "br-lan",
	}
	if !isTemplateBlockingAt(true, tpl, time.Now()) {
		t.Fatalf("expected BlockInternet profile to be active without domains")
	}
	script, cnt := mgr.buildNftScript(time.Now())
	if cnt == 0 || !strings.Contains(script, "ip saddr 10.0.0.53 counter drop") || strings.Contains(script, "10.0.0.54") {
		t.Fatalf("unexpected block_internet nft script (cnt=%d): %s", cnt, script)
	}
	if !strings.Contains(script, "tcp dport 80 counter redirect to :8099") {
		t.Fatalf("expected HTTP :80 redirect to :8099 block page, got: %s", script)
	}
	if daypartMaxLogsBytes != 1024*1024 {
		t.Fatalf("expected 1MB log cap, got %d", daypartMaxLogsBytes)
	}
}

func TestRepeaterPrivacyIPv6AndBlockedClients(t *testing.T) {
	mgr := &daypartManager{
		cfg: daypartConfig{
			Enabled: true,
			Templates: []daypartTemplate{
				{
					ID:            "p_block",
					Name:          "Full Internet Block",
					Enabled:       true,
					BlockInternet: true,
					Mode:          "block_window",
					Days:          []int{1, 2, 3, 4, 5, 6, 7},
					AllDay:        true,
					Devices:       []daypartDevice{{MAC: "ae:fb:66:81:8e:f6", IP: "10.0.0.130", Name: "POCO-X6-5G"}},
				},
			},
		},
		peerIP6Cache: map[string][]string{
			"ae:fb:66:81:8e:f6": {"2409:40c1:5429:9277:76c6:162c:989f:f453"},
		},
		ip6NeighFn: func() string {
			return "2409:40c1:5429:9277:acfb:66ff:fe81:8ef6 dev br-lan lladdr fe:b0:de:49:aa:83 STALE\n"
		},
		lanIface:   "br-lan",
		configPath: t.TempDir() + "/daypart.json",
		nowFn:      time.Now,
	}
	mgr.refreshNeighWithIP6Locked(mgr.ip6NeighFn(), time.Now().Unix())
	script, cnt := mgr.buildNftScript(time.Now())
	if cnt == 0 || !strings.Contains(script, "2409:40c1:5429:9277:76c6:162c:989f:f453") {
		t.Fatalf("expected repeater privacy IPv6 to be blocked, got cnt=%d script=%s", cnt, script)
	}
}
