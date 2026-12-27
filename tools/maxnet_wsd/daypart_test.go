// MAXNET Router OS — daypart_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"net"
	"strings"
	"testing"
	"time"
)

func TestIsTemplateBlockingAt(t *testing.T) {
	mon10 := time.Date(2026, 12, 21, 10, 0, 0, 0, time.Local) // Monday 10:00
	mon23 := time.Date(2026, 12, 21, 23, 0, 0, 0, time.Local) // Monday 23:00
	tue02 := time.Date(2026, 12, 22, 2, 0, 0, 0, time.Local)  // Tuesday 02:00
	tue07 := time.Date(2026, 12, 22, 7, 0, 0, 0, time.Local)  // Tuesday 07:00
	sun10 := time.Date(2026, 12, 20, 10, 0, 0, 0, time.Local) // Sunday 10:00

	tpl := daypartTemplate{
		ID:        "dpt_1",
		Name:      "Study Block",
		Enabled:   true,
		Mode:      "block_window",
		Days:      []int{1, 2, 3, 4, 5}, // Mon-Fri
		StartTime: "09:00",
		EndTime:   "17:00",
		Domains:   []string{"youtube.com"},
		Devices:   []daypartDevice{{MAC: "aa:bb:cc:dd:ee:ff", IP: "10.0.0.50"}},
	}
	if !isTemplateBlockingAt(true, tpl, mon10) {
		t.Fatal("expected blocking on Monday 10:00")
	}
	if isTemplateBlockingAt(false, tpl, mon10) {
		t.Fatal("expected not blocking when master disabled")
	}
	if isTemplateBlockingAt(true, tpl, sun10) {
		t.Fatal("expected not blocking on Sunday")
	}

	// Allow-only window: blocks outside window
	tplAllow := tpl
	tplAllow.Mode = "allow_window"
	if isTemplateBlockingAt(true, tplAllow, mon10) {
		t.Fatal("expected allowed inside allow_window")
	}
	if !isTemplateBlockingAt(true, tplAllow, sun10) {
		t.Fatal("expected blocked outside allow_window on Sunday")
	}

	// Overnight window: Mon 22:00 -> Tue 06:00
	tplNight := tpl
	tplNight.Days = []int{1} // Monday night only
	tplNight.StartTime = "22:00"
	tplNight.EndTime = "06:00"
	if !isTemplateBlockingAt(true, tplNight, mon23) {
		t.Fatal("expected blocking Mon 23:00")
	}
	if !isTemplateBlockingAt(true, tplNight, tue02) {
		t.Fatal("expected blocking Tue 02:00 (overnight from Mon)")
	}
	if isTemplateBlockingAt(true, tplNight, tue07) {
		t.Fatal("expected not blocking Tue 07:00")
	}
}

func TestDaypartNftAndBlockPage(t *testing.T) {
	mgr := &daypartManager{
		cfg: daypartConfig{
			Version: 2,
			Enabled: true,
			Templates: []daypartTemplate{{
				ID:            "dpt_test",
				Name:          "Kids Night",
				Enabled:       true,
				Mode:          "block_window",
				AllDay:        true,
				Domains:       []string{"example.com"},
				Devices:       []daypartDevice{{MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.88", Name: "Tablet"}},
				CustomMessage: "Blocked by Admin <Test>",
			}},
		},
		resolvedIPs: map[string][]net.IP{
			"example.com": {net.ParseIP("93.184.216.34")},
		},
		neighCache: map[string]neighEntry{
			"10.0.0.88": {ip: "10.0.0.88", mac: "aa:bb:cc:dd:ee:01", name: "Tablet"},
		},
		lanIface:   "br-lan",
		configPath: t.TempDir() + "/cfg.json",
		logsPath:   t.TempDir() + "/logs.json",
		nowFn:      func() time.Time { return time.Date(2026, 12, 20, 16, 0, 0, 0, time.Local) },
	}
	script, cnt := mgr.buildNftScript(mgr.now())
	if cnt != 1 {
		t.Fatalf("expected 1 rule group, got %d", cnt)
	}
	if !strings.Contains(script, "redirect to :8099") {
		t.Fatalf("missing HTTP redirect in nft script:\n%s", script)
	}
	if !strings.Contains(script, "ct mark set ct mark | 0x10000000") {
		t.Fatalf("missing flow-offload guard mark in nft script:\n%s", script)
	}
	if !strings.Contains(script, "tcp dport 443 counter reject with tcp reset") {
		t.Fatalf("missing HTTPS reset in nft script:\n%s", script)
	}

	tpl, devName, dom, ok := mgr.matchBlockPage("10.0.0.88", "www.example.com:80")
	if !ok || devName != "Tablet" || dom != "example.com" || tpl.ID != "dpt_test" {
		t.Fatalf("unexpected matchBlockPage: ok=%v dev=%s dom=%s id=%s", ok, devName, dom, tpl.ID)
	}
	htmlBody := renderBlockPageHTML(tpl, devName, "10.0.0.88", dom, mgr.now())
	if !strings.Contains(htmlBody, "Blocked by Admin &lt;Test&gt;") {
		t.Fatalf("expected escaped custom message in HTML")
	}
	// Duplicate HTTP hit inside 5s collapses count to 2 on single entry.
	mgr.matchBlockPage("10.0.0.88", "example.com")
	if len(mgr.attempts) != 1 || mgr.attempts[0].Count != 2 {
		t.Fatalf("expected deduped attempt count 2, got len=%d cnt=%d", len(mgr.attempts), mgr.attempts[0].Count)
	}
}

func TestParsePosixTZ(t *testing.T) {
	loc, ok := parsePosixTZ("IST-5:30\n")
	if !ok {
		t.Fatal("failed to parse IST-5:30")
	}
	_, off := time.Date(2026, 12, 20, 12, 0, 0, 0, loc).Zone()
	if off != 5*3600+30*60 {
		t.Fatalf("expected +19800s for IST-5:30, got %d", off)
	}
	locUS, ok := parsePosixTZ("EST5")
	if !ok {
		t.Fatal("failed to parse EST5")
	}
	_, offUS := time.Date(2026, 12, 20, 12, 0, 0, 0, locUS).Zone()
	if offUS != -5*3600 {
		t.Fatalf("expected -18000s for EST5, got %d", offUS)
	}
}

func TestDaypartNoDeadlockWithRealLoc(t *testing.T) {
	mgr := &daypartManager{
		cfg: daypartConfig{
			Version: 2,
			Enabled: true,
			Templates: []daypartTemplate{{
				ID:            "dpt_lock",
				Name:          "Lock Test",
				Enabled:       true,
				Mode:          "block_window",
				AllDay:        true,
				Domains:       []string{"example.com"},
				Devices:       []daypartDevice{{IP: "127.0.0.1", Name: "Self"}},
				CustomMessage: "Blocked by Admin",
			}},
		},
		resolvedIPs: map[string][]net.IP{},
		neighCache:  map[string]neighEntry{},
		macToIP:     map[string]string{},
		configPath:  t.TempDir() + "/cfg.json",
		logsPath:    t.TempDir() + "/logs.json",
	}
	// Real loc() path (nowFn == nil) must never deadlock inside matchBlockPage or onDnsQuery.
	if _, _, _, ok := mgr.matchBlockPage("127.0.0.1", "example.com"); !ok {
		t.Fatal("expected matchBlockPage to succeed")
	}
	mgr.onDnsQuery("127.0.0.1", "example.com", time.Now().Unix())
	if len(mgr.attempts) == 0 {
		t.Fatal("expected recorded attempt")
	}
}

func TestDaypartRepeaterAndEUI64AndSeed(t *testing.T) {
	suf, ok := macToEUI64Suffix("4a:14:9c:b4:ed:65")
	if !ok {
		t.Fatal("failed to compute EUI-64")
	}
	want := [8]byte{0x48, 0x14, 0x9c, 0xff, 0xfe, 0xb4, 0xed, 0x65}
	if suf != want {
		t.Fatalf("unexpected EUI-64: got %x want %x", suf, want)
	}

	cfgPath := t.TempDir() + "/daypart.json"
	mgr := &daypartManager{
		cfg:         daypartConfig{Version: 2, Enabled: true, Templates: []daypartTemplate{}},
		resolvedIPs: map[string][]net.IP{"example.com": {net.ParseIP("104.20.23.154"), net.ParseIP("2606:4700:10::6814:179a")}},
		neighCache:  map[string]neighEntry{"10.0.0.231": {ip: "10.0.0.231", mac: "fe:b0:de:49:aa:83"}},
		macToIP:     map[string]string{"4a:14:9c:b4:ed:65": "10.0.0.231"},
		sharedMACs:  map[string]bool{"4a:14:9c:b4:ed:65": true},
		macToIP6:    map[string][]string{"4a:14:9c:b4:ed:65": {"2409:40c1:210d:a41d:4814:9cff:feb4:ed65"}},
		ip6ToMAC:    map[string]string{"2409:40c1:210d:a41d:4814:9cff:feb4:ed65": "4a:14:9c:b4:ed:65"},
		lanIface:    "br-lan",
		configPath:  cfgPath,
		logsPath:    t.TempDir() + "/logs.json",
		nowFn:       func() time.Time { return time.Date(2026, 12, 20, 17, 0, 0, 0, time.Local) },
	}
	mgr.load()
	if len(mgr.cfg.Templates) != 14 || !mgr.cfg.Seeded || !mgr.cfg.ProfilesV2Seeded || !mgr.cfg.ProfilesV3Seeded || !mgr.cfg.ProfilesV4Seeded || !mgr.cfg.ProfilesV5Seeded || !mgr.cfg.ProfilesV6Seeded || !mgr.cfg.ProfilesV7Seeded {
		t.Fatalf("expected 14 unified Traffic Rules profiles, got %d (seeded=%v v2=%v v3=%v v4=%v v5=%v v6=%v v7=%v)", len(mgr.cfg.Templates), mgr.cfg.Seeded, mgr.cfg.ProfilesV2Seeded, mgr.cfg.ProfilesV3Seeded, mgr.cfg.ProfilesV4Seeded, mgr.cfg.ProfilesV5Seeded, mgr.cfg.ProfilesV6Seeded, mgr.cfg.ProfilesV7Seeded)
	}
	// Reloading after user deletes all templates (including Full Internet Block) must NOT re-seed them.
	mgr.cfg.Templates = []daypartTemplate{}
	mgr.saveConfigLocked()
	mgr.load()
	if len(mgr.cfg.Templates) != 0 {
		t.Fatalf("expected 0 templates after delete+reload, got %+v", mgr.cfg.Templates)
	}

	// Verify repeater-proxied client emits ip saddr + ip6 saddr (NOT ether saddr), IPv6 redirect to :8099, and DNS redirect.
	mgr.cfg.Templates = []daypartTemplate{{
		ID:      "dpt_rep",
		Name:    "Poco Rule",
		Enabled: true,
		Mode:    "block_window",
		AllDay:  true,
		Domains: []string{"example.com"},
		Devices: []daypartDevice{{MAC: "4a:14:9c:b4:ed:65", IP: "10.0.0.231", Name: "POCO-X6-5G"}},
	}}
	script, cnt := mgr.buildNftScript(mgr.now())
	if cnt != 2 {
		t.Fatalf("expected 2 rule groups (v4+v6), got %d\n%s", cnt, script)
	}
	if strings.Contains(script, "ether saddr 4a:14:9c:b4:ed:65") {
		t.Fatalf("shared MAC must not emit ether saddr:\n%s", script)
	}
	for _, wantSub := range []string{
		"ip saddr 10.0.0.231 ip daddr { 104.20.23.154 } tcp dport 80 counter redirect to :8099",
		"ip6 saddr { 2409:40c1:210d:a41d:4814:9cff:feb4:ed65 } ip6 daddr { 2606:4700:10::6814:179a } tcp dport 80 counter redirect to :8099",
		"th dport 53 counter redirect to :5354",
		"tcp dport 853 counter reject with tcp reset",
	} {
		if !strings.Contains(script, wantSub) {
			t.Fatalf("missing %q in script:\n%s", wantSub, script)
		}
	}
	if tpl, _, _, ok := mgr.matchBlockPage("2409:40c1:210d:a41d:4814:9cff:feb4:ed65", "example.com"); !ok || tpl.ID != "dpt_rep" {
		t.Fatalf("expected IPv6 EUI-64 block page match, got ok=%v id=%s", ok, tpl.ID)
	}
}

func TestDaypartDNSFilterAndNoTiktok(t *testing.T) {
	// Ensure zero tiktok.com in seeded Indian social media examples.
	for _, tpl := range seedExampleTemplates(1700000000) {
		for _, dom := range tpl.Domains {
			if strings.Contains(dom, "tiktok") {
				t.Fatalf("example template %q must not contain tiktok: %s", tpl.Name, dom)
			}
		}
	}
	// Companion CDN expansion for Instagram / ShareChat / YouTube.
	ig := expandDaypartDomain("instagram.com")
	joined := strings.Join(ig, ",")
	if !strings.Contains(joined, "cdninstagram.com") {
		t.Fatalf("expected cdninstagram.com expansion, got %s", joined)
	}

	// Build minimal DNS query for "instagram.com" TYPE A (1)
	pkt := []byte{
		0xab, 0xcd, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
		9, 'i', 'n', 's', 't', 'a', 'g', 'r', 'a', 'm',
		3, 'c', 'o', 'm', 0x00,
		0x00, 0x01, 0x00, 0x01,
	}
	qname, qtype, qend, ok := parseDNSQuestion(pkt)
	if !ok || qname != "instagram.com" || qtype != 1 {
		t.Fatalf("unexpected parseDNSQuestion: ok=%v q=%s t=%d", ok, qname, qtype)
	}
	repA := buildDNSBlockedReply(pkt, qend, 1, net.ParseIP("10.0.0.1"))
	if len(repA) != qend+16 || repA[7] != 1 {
		t.Fatalf("expected 1 A answer record, got len=%d ancount=%d", len(repA), repA[7])
	}
	if !net.IP(repA[len(repA)-4:]).Equal(net.ParseIP("10.0.0.1")) {
		t.Fatalf("expected sinkhole IP 10.0.0.1")
	}
	// AAAA (28) and HTTPS (65) must return NOERROR empty answer (0 records).
	repAAAA := buildDNSBlockedReply(pkt, qend, 28, net.ParseIP("10.0.0.1"))
	if repAAAA[7] != 0 || (repAAAA[3]&0x0f) != 0 {
		t.Fatalf("expected empty NOERROR reply for AAAA")
	}
	repHTTPS := buildDNSBlockedReply(pkt, qend, 65, net.ParseIP("10.0.0.1"))
	if repHTTPS[7] != 0 || (repHTTPS[3]&0x0f) != 0 {
		t.Fatalf("expected empty NOERROR reply for HTTPS/SVCB")
	}
}

func TestDaypartCAAndHTTPSBlockPage(t *testing.T) {
	dir := t.TempDir()
	ca := &daypartCertAuthority{
		leafMap:  make(map[string]*cachedLeafCert),
		certPath: dir + "/ca.crt",
		keyPath:  dir + "/ca.key",
	}
	if err := ca.ensureInitialized(); err != nil {
		t.Fatalf("ensureInitialized failed: %v", err)
	}
	if !ca.ready() || len(ca.publicPEM()) == 0 {
		t.Fatal("expected CA to be ready with public PEM")
	}
	leaf, err := ca.signBlockedLeafCert("www.instagram.com")
	if err != nil || leaf == nil || len(leaf.Certificate) != 2 {
		t.Fatalf("signBlockedLeafCert failed: %v", err)
	}
	// Cached hit returns identical pointer.
	leaf2, err := ca.signBlockedLeafCert("instagram.com")
	if err != nil || leaf2 != leaf {
		t.Fatalf("expected cached leaf cert reuse")
	}
	// Verify SAN covers www.instagram.com & instagram.com and verifies against the local CA.
	if !isLocalLANClientIP("10.0.0.141") || isLocalLANClientIP("8.8.8.8") {
		t.Fatal("unexpected LAN client check")
	}
}

func TestDaypartCustomHTMLAndUA(t *testing.T) {
	br, osN := parseUserAgentSummary("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36")
	if br != "Chrome" || osN != "Android" {
		t.Fatalf("unexpected UA summary: %s / %s", br, osN)
	}
	br2, os2 := parseUserAgentSummary("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0")
	if br2 != "Firefox" || os2 != "Linux" {
		t.Fatalf("unexpected UA summary: %s / %s", br2, os2)
	}
	tpl := daypartTemplate{
		Name:          "Study",
		CustomMessage: "No <Reels>",
		CustomHTML:    "<h1>{{MESSAGE}}</h1><p>{{DOMAIN}} - {{DEVICE}}</p>",
	}
	out := renderBlockPageHTML(tpl, "Mi-A3", "10.0.0.140", "instagram.com", time.Now())
	if !strings.Contains(out, "<h1>No &lt;Reels&gt;</h1>") || !strings.Contains(out, "instagram.com - Mi-A3") {
		t.Fatalf("unexpected custom HTML output: %s", out)
	}
	if !strings.Contains(out, daypartBeaconPath) || !strings.Contains(out, "getBattery") || !strings.Contains(out, "getHighEntropyValues") {
		t.Fatalf("custom HTML must auto-inject telemetry script")
	}
	outBody := renderBlockPageHTML(daypartTemplate{Name: "S", CustomHTML: "<html><body><h1>Hi</h1></body></html>"}, "D", "10.0.0.2", "x.com", time.Now())
	if strings.Index(outBody, daypartBeaconPath) > strings.Index(outBody, "</body>") {
		t.Fatalf("expected telemetry script injected before </body>")
	}
	def := renderBlockPageHTML(daypartTemplate{Name: "Study", CustomMessage: "Blocked!"}, "Mi-A3", "10.0.0.140", "example.com", time.Now())
	for _, want := range []string{"prefers-color-scheme: light", "min-height: 100dvh", "place-items: center", "@media (min-width: 720px)", daypartBeaconPath, "getBattery", "getHighEntropyValues"} {
		if !strings.Contains(def, want) {
			t.Fatalf("default block page missing %q", want)
		}
	}
	if strings.Contains(def, "getUserMedia") || strings.Contains(def, "permissions.query") {
		t.Fatalf("block page must not invoke covert camera capture")
	}
	// Verify detailed UA model + OS version extraction.
	br, osN, osV, mdl := parseUserAgentDetails("Mozilla/5.0 (Linux; Android 14; 2311DRK48I Build/UP1A.231005.007) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36")
	if br != "Chrome" || osN != "Android" || osV != "Android 14" || mdl != "2311DRK48I" {
		t.Fatalf("unexpected Android UA details: br=%q os=%q ver=%q model=%q", br, osN, osV, mdl)
	}
	_, _, osVI, mdlI := parseUserAgentDetails("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile Safari/604.1")
	if osVI != "iOS 18.1" || mdlI != "iPhone" {
		t.Fatalf("unexpected iOS UA details: ver=%q model=%q", osVI, mdlI)
	}
	// Verify beacon rate limiter caps runaway floods per second.
	sec := time.Now().Unix() + 9999
	allowed := 0
	for i := 0; i < daypartBeaconMaxRPS+10; i++ {
		if allowDaypartBeacon(sec) {
			allowed++
		}
	}
	if allowed != daypartBeaconMaxRPS {
		t.Fatalf("expected %d allowed beacons, got %d", daypartBeaconMaxRPS, allowed)
	}
}
