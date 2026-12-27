// MAXNET Router OS — daypart_detect_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestIsInvalidOrRandomMAC(t *testing.T) {
	cases := []struct {
		mac  string
		want bool
	}{
		{"", false},
		{"04:c8:07:1b:53:ce", false}, // Mi-A3 hardware MAC
		{"10:65:30:7a:9c:02", false}, // maxos hardware MAC
		{"62:d0:d6:8e:91:18", true},  // POCO-X6-5G random MAC (0x62 & 0x02 != 0)
		{"fe:b0:de:49:aa:83", true},  // locally administered (excluded via meshPeerMACsFn)
		{"52:0e:ba:0d:70:1e", true},  // OPPO random MAC
		{"01:00:5e:00:00:01", true},  // multicast
		{"00:00:00:00:00:00", true},  // all zero
		{"ff:ff:ff:ff:ff:ff", true},  // broadcast
		{"not-a-mac", true},          // invalid
	}
	for _, tc := range cases {
		if got := isInvalidOrRandomMAC(tc.mac); got != tc.want {
			t.Errorf("isInvalidOrRandomMAC(%q) = %v, want %v", tc.mac, got, tc.want)
		}
	}
}

func TestRandomMACNftSkipsRepeaterAndHardwareMAC(t *testing.T) {
	mgr := &daypartManager{
		cfg: daypartConfig{
			Enabled: true,
			Templates: []daypartTemplate{
				{
					ID:             "dpt_profile_random_mac",
					Name:           "Block Invalid / Random MAC",
					Enabled:        true,
					Mode:           "block_window",
					Days:           []int{1, 2, 3, 4, 5, 6, 7},
					AllDay:         true,
					BlockInternet:  true,
					BlockRandomMAC: true,
				},
			},
		},
		neighCache: map[string]neighEntry{
			"10.0.0.133": {ip: "10.0.0.133", mac: "62:d0:d6:8e:91:18", name: "POCO-X6-5G"},
			"10.0.0.142": {ip: "10.0.0.142", mac: "04:c8:07:1b:53:ce", name: "Mi-A3"},
			"10.0.0.228": {ip: "10.0.0.228", mac: "fe:b0:de:49:aa:83", name: "MAXNET-Repeater"},
		},
		macToIP: map[string]string{
			"62:d0:d6:8e:91:18": "10.0.0.133",
			"04:c8:07:1b:53:ce": "10.0.0.142",
			"fe:b0:de:49:aa:83": "10.0.0.228",
		},
		sharedMACs: map[string]bool{},
		macToIP6:   map[string][]string{},
		ip6ToMAC:   map[string]string{},
		lanIface:   "br-lan",
		configPath: t.TempDir() + "/daypart.json",
		meshPeerMACsFn: func(mac string) bool {
			return mac == "fe:b0:de:49:aa:83"
		},
		nowFn: time.Now,
	}
	script, cnt := mgr.buildNftScript(time.Now())
	if cnt != 0 {
		t.Fatalf("random MAC template with NO assigned devices must NOT activate globally, got cnt=%d script:\n%s", cnt, script)
	}
	// Once assigned to devices in Device Manager, only random MAC devices (not hardware MAC or repeater) are blocked.
	mgr.cfg.Templates[0].Devices = []daypartDevice{
		{MAC: "62:d0:d6:8e:91:18", IP: "10.0.0.133", Name: "POCO-X6-5G"},
		{MAC: "04:c8:07:1b:53:ce", IP: "10.0.0.142", Name: "Mi-A3"},
		{MAC: "fe:b0:de:49:aa:83", IP: "10.0.0.228", Name: "MAXNET-Repeater"},
	}
	script, cnt = mgr.buildNftScript(time.Now())
	if cnt == 0 {
		t.Fatalf("expected nft rules for assigned random MAC device")
	}
	if !strings.Contains(script, "10.0.0.133") {
		t.Fatalf("expected POCO random MAC to be blocked, script:\n%s", script)
	}
	if strings.Contains(script, "10.0.0.142") {
		t.Fatalf("hardware MAC Mi-A3 must NOT be blocked, script:\n%s", script)
	}
	if strings.Contains(script, "10.0.0.228") {
		t.Fatalf("mesh repeater must NOT be blocked, script:\n%s", script)
	}
}

func TestBlockHTTPSDefaultTrueAndDomainDnsGuardWithoutIPs(t *testing.T) {
	tpl := daypartTemplate{
		ID:      "t_social",
		Name:    "Social",
		Enabled: true,
		Mode:    "block_window",
		AllDay:  true,
		Domains: []string{"instagram.com"},
		Devices: []daypartDevice{{MAC: "04:c8:07:1b:53:ce", IP: "10.0.0.142", Name: "Mi-A3"}},
	}
	normalizeTemplateFields(&tpl)
	if !templateBlockHTTPS(tpl) {
		t.Fatalf("expected BlockHTTPS default true")
	}
	f := false
	tplOff := tpl
	tplOff.BlockHTTPS = &f
	if templateBlockHTTPS(tplOff) {
		t.Fatalf("expected explicit BlockHTTPS=false to be respected")
	}

	mgr := &daypartManager{
		cfg:        daypartConfig{Enabled: true, Templates: []daypartTemplate{tpl}},
		macToIP:    map[string]string{"04:c8:07:1b:53:ce": "10.0.0.142"},
		macToIP6:   map[string][]string{},
		sharedMACs: map[string]bool{},
		neighCache: map[string]neighEntry{},
		ip6ToMAC:   map[string]string{},
		lanIface:   "br-lan",
		configPath: t.TempDir() + "/daypart.json",
		nowFn:      time.Now,
	}
	script, cnt := mgr.buildNftScript(time.Now())
	if cnt == 0 || !strings.Contains(script, "th dport 53 counter redirect to :5354") || !strings.Contains(script, "tcp dport 853 counter reject") {
		t.Fatalf("expected DNS :5354 redirect and DoT :853 reject even when resolvedIPs empty, got cnt=%d script:\n%s", cnt, script)
	}
}

func TestSiteDetectionTriggerAndExpiry(t *testing.T) {
	var nowSec atomic.Int64
	nowSec.Store(1800000000)
	mgr := &daypartManager{
		cfg: daypartConfig{
			Enabled: true,
			Templates: []daypartTemplate{
				{
					ID:                   "dpt_det",
					Name:                 "Guard",
					Enabled:              true,
					Mode:                 "block_window",
					AllDay:               true,
					Days:                 []int{1, 2, 3, 4, 5, 6, 7},
					DetectionEnabled:     true,
					DetectionDomains:     []string{"flagged-test.example"},
					DetectionAction:      "block_internet",
					DetectionDurationMin: 10,
				},
			},
		},
		neighCache: map[string]neighEntry{
			"10.0.0.142": {ip: "10.0.0.142", mac: "04:c8:07:1b:53:ce", name: "Mi-A3"},
		},
		macToIP:         map[string]string{"04:c8:07:1b:53:ce": "10.0.0.142"},
		macToIP6:        map[string][]string{},
		sharedMACs:      map[string]bool{},
		ip6ToMAC:        map[string]string{},
		detectionBlocks: map[string]detectionBlockEntry{},
		lanIface:        "br-lan",
		configPath:      t.TempDir() + "/daypart.json",
		logsPath:        t.TempDir() + "/logs.json",
		nftExecFn:       func(args []string, stdin string) (string, error) { return "", nil },
		alertDispatchFn: func(tpl daypartTemplate, devName, srcIP, dom, proto string) {},
		nowFn:           func() time.Time { return time.Unix(nowSec.Load(), 0) },
	}
	if mgr.checkAndTriggerDetection("10.0.0.142", "www.flagged-test.example", "dns") {
		t.Fatalf("detection template with NO assigned devices must NOT trigger globally")
	}
	mgr.mu.Lock()
	mgr.cfg.Templates[0].Devices = []daypartDevice{{MAC: "04:c8:07:1b:53:ce", IP: "10.0.0.142", Name: "Mi-A3"}}
	mgr.mu.Unlock()
	if !mgr.checkAndTriggerDetection("10.0.0.142", "www.flagged-test.example", "dns") {
		t.Fatalf("expected detection trigger on www.flagged-test.example for assigned device")
	}
	mgr.mu.RLock()
	if det, ok := mgr.matchActiveDetectionLocked("10.0.0.142", "", "", nowSec.Load()); !ok || det.Action != "block_internet" {
		mgr.mu.RUnlock()
		t.Fatalf("expected active block_internet detection entry")
	}
	mgr.mu.RUnlock()

	nowSec.Add(int64((11 * time.Minute).Seconds()))
	mgr.mu.Lock()
	expired := mgr.pruneDetectionBlocksLocked(nowSec.Load())
	mgr.mu.Unlock()
	if !expired {
		t.Fatalf("expected detection entry to expire after 10 minutes")
	}
}

func TestSeedTrafficRuleProfilesIntegrity(t *testing.T) {
	list := seedTrafficRuleProfiles(1800000000)
	byID := map[string]daypartTemplate{}
	for _, p := range list {
		byID[p.ID] = p
		if !templateBlockHTTPS(p) {
			t.Errorf("template %s should default BlockHTTPS=true", p.ID)
		}
		if p.Locked {
			t.Errorf("template %s must not be locked", p.ID)
		}
		if p.Enabled || len(p.Devices) > 0 {
			t.Errorf("seeded template %s must start disabled with no devices", p.ID)
		}
		for _, d := range p.Domains {
			if strings.Contains(d, "tiktok") {
				t.Errorf("template %s must not contain excluded domain %q", p.ID, d)
			}
		}
	}
	if _, ok := byID["dpt_profile_adult_block"]; ok {
		t.Errorf("dpt_profile_adult_block must be removed from default seeds")
	}
	for _, reqID := range []string{
		"dpt_profile_block_all",
		"dpt_profile_social_block",
		"dpt_profile_games_block",
		"dpt_profile_shopping_block",
		"dpt_profile_video_block",
		"dpt_profile_random_mac",
		"dpt_profile_detect_alert",
	} {
		if _, ok := byID[reqID]; !ok {
			t.Errorf("missing built-in template %s", reqID)
		}
	}
	if len(byID["dpt_profile_social_block"].Domains) < 50 {
		t.Errorf("expected comprehensive social block list (>=50 domains), got %d", len(byID["dpt_profile_social_block"].Domains))
	}
}
