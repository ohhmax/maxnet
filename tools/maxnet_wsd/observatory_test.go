// MAXNET Router OS — observatory_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestObsClassifyDomainAndRoot(t *testing.T) {
	k, n := obsClassifyDomain("rr4---sn-ci5gup.googlevideo.com")
	if k != "youtube" || n != "YouTube" {
		t.Fatalf("expected youtube/YouTube, got %q/%q", k, n)
	}
	k2, n2 := obsClassifyDomain("i.instagram.com.")
	if k2 != "instagram" || n2 != "Instagram" {
		t.Fatalf("expected instagram/Instagram, got %q/%q", k2, n2)
	}
	k3, n3 := obsClassifyDomain("api.customsite.co.in")
	if k3 != "domain:customsite.co.in" || n3 != "Customsite" {
		t.Fatalf("unexpected custom domain classification: %q/%q", k3, n3)
	}
}

func TestObsDnsLogCorrelation(t *testing.T) {
	c := newObservatoryCollector()
	ts := time.Now().Unix()
	c.parseDnsLineLocked("Dec 19 19:20:01 dnsmasq[123]: 44 10.0.0.223/51234 query[A] www.youtube.com from 10.0.0.223", ts)
	c.parseDnsLineLocked("Dec 19 19:20:01 dnsmasq[123]: 44 10.0.0.223/51234 reply www.youtube.com is 142.251.150.120", ts)
	c.parseDnsLineLocked("Dec 19 19:20:02 dnsmasq[123]: 45 10.0.0.223/51235 cached i.instagram.com is 157.240.23.174", ts)
	c.parseDnsLineLocked("Dec 19 19:20:03 dnsmasq[123]: 46 10.0.0.223/51236 config doubleclick.net is 0.0.0.0", ts)

	if c.dnsLookups != 1 {
		t.Fatalf("expected 1 lookup, got %d", c.dnsLookups)
	}
	if c.dnsCacheHits != 1 {
		t.Fatalf("expected 1 cache hit, got %d", c.dnsCacheHits)
	}
	if c.dnsBlocked != 1 {
		t.Fatalf("expected 1 blocked, got %d", c.dnsBlocked)
	}
	meta, ok := c.ipToDomain["142.251.150.120"]
	if !ok || meta.AppKey != "youtube" {
		t.Fatalf("expected youtube mapping for 142.251.150.120, got %+v ok=%v", meta, ok)
	}
	if len(c.devDomains["10.0.0.223"]) != 1 {
		t.Fatalf("expected 1 client domain entry, got %+v", c.devDomains["10.0.0.223"])
	}
}

func TestObsRingBufferCap(t *testing.T) {
	var arr []obsHistPoint
	for i := 0; i < 80; i++ {
		arr = appendLimitHist(arr, obsHistPoint{TS: int64(i)}, 60)
	}
	if len(arr) != 60 || arr[0].TS != 20 || arr[59].TS != 79 {
		t.Fatalf("unexpected ring buffer state: len=%d first=%d last=%d", len(arr), arr[0].TS, arr[len(arr)-1].TS)
	}
}

func TestObsCountryAggregation(t *testing.T) {
	c := newObservatoryCollector()
	ts := time.Now().Unix()
	c.putIPDomainLocked("142.251.150.120", "www.google.com", ts)
	c.putIPDomainLocked("1.1.1.1", "one.one.one.one", ts)
	c.geoCache["142.251.150.120"] = obsGeoInfo{Country: "United States", CountryCode: "US", City: "Mountain View", Lat: 37.4, Lon: -122.0, TS: ts}
	c.geoCache["1.1.1.1"] = obsGeoInfo{Country: "Australia", CountryCode: "AU", City: "Sydney", Lat: -33.8, Lon: 151.2, TS: ts}
	flows := []rawConnFlow{
		{SrcIP: "10.0.0.10", DstIP: "142.251.150.120", Proto: "TCP", Port: 443, Bytes: 5000},
		{SrcIP: "10.0.0.11", DstIP: "142.251.150.120", Proto: "TCP", Port: 443, Bytes: 3000},
		{SrcIP: "10.0.0.10", DstIP: "1.1.1.1", Proto: "UDP", Port: 53, Bytes: 1200},
	}
	res := c.aggregateCountriesLocked(flows)
	if len(res) != 2 {
		t.Fatalf("expected 2 countries, got %d: %+v", len(res), res)
	}
	if res[0].CountryCode != "US" || res[0].Flows != 2 || res[0].Bytes != 8000 {
		t.Fatalf("unexpected top country: %+v", res[0])
	}
	if res[1].CountryCode != "AU" || res[1].Flows != 1 {
		t.Fatalf("unexpected second country: %+v", res[1])
	}
}

func TestAdblockAndDeviceScheduleRules(t *testing.T) {
	if got := sanitizeDomain("https://www.YouTube.com/watch?v=1"); got != "youtube.com" {
		t.Fatalf("expected youtube.com, got %q", got)
	}
	if sanitizeDomain("bad;rm -rf /") != "" {
		t.Fatal("unsafe domain should be rejected")
	}
	if sanitizeMAC("AA:BB:CC:DD:EE:FF") != "aa:bb:cc:dd:ee:ff" {
		t.Fatal("valid MAC rejected")
	}
	// Overnight window: 22:00 -> 06:00
	rule := deviceBlockRule{Enabled: true, Always: false, StartTime: "22:00", EndTime: "06:00"}
	if !isRuleActiveAt(rule, time.Date(2026, 12, 19, 23, 30, 0, 0, time.UTC)) {
		t.Fatal("expected overnight rule active at 23:30")
	}
	if !isRuleActiveAt(rule, time.Date(2026, 12, 19, 2, 15, 0, 0, time.UTC)) {
		t.Fatal("expected overnight rule active at 02:15")
	}
	if isRuleActiveAt(rule, time.Date(2026, 12, 19, 14, 0, 0, 0, time.UTC)) {
		t.Fatal("expected overnight rule inactive at 14:00")
	}
	// Same-day window: 09:00 -> 17:00
	dayRule := deviceBlockRule{Enabled: true, Always: false, StartTime: "09:00", EndTime: "17:00"}
	if !isRuleActiveAt(dayRule, time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)) {
		t.Fatal("expected day rule active at 12:00")
	}
	if isRuleActiveAt(dayRule, time.Date(2026, 12, 19, 19, 0, 0, 0, time.UTC)) {
		t.Fatal("expected day rule inactive at 19:00")
	}
	// Expansion includes companion CDN
	exp := expandBlockDomains("youtube.com")
	foundVideo := false
	for _, d := range exp {
		if d == "googlevideo.com" {
			foundVideo = true
		}
	}
	if !foundVideo {
		t.Fatalf("expected googlevideo.com expansion, got %v", exp)
	}
}

func TestAdblockWhitelistAndImmediateUnblock(t *testing.T) {
	// 1. Whitelisted subdomain must emit server=/sub/# to override parent address= block.
	conf := buildAdblockConfContent([]string{"facebook.com"}, []string{"m.facebook.com"})
	if !strings.Contains(conf, "address=/facebook.com/0.0.0.0\n") || !strings.Contains(conf, "address=/facebook.com/::\n") {
		t.Fatalf("missing parent block lines in conf:\n%s", conf)
	}
	if !strings.Contains(conf, "server=/m.facebook.com/#\n") {
		t.Fatalf("missing whitelist override line in conf:\n%s", conf)
	}

	// 2. Preset overlap detection catches exact and subdomain matches, cleared by whitelist.
	m := &adblockManager{
		cfg: adblockConfig{
			Enabled:       true,
			Presets:       map[string]bool{"social_video": true},
			CustomBlocked: []string{"instagram.com"},
			CustomAllowed: []string{},
		},
		remoteCache: map[string][]string{},
	}
	if got := m.presetBlockingDomainLocked("m.instagram.com"); got != "social_video" {
		t.Fatalf("expected social_video overlap for m.instagram.com, got %q", got)
	}
	m.cfg.CustomAllowed = []string{"m.instagram.com"}
	if got := m.presetBlockingDomainLocked("m.instagram.com"); got != "" {
		t.Fatalf("expected empty overlap once whitelisted, got %q", got)
	}

	// 3. syncNftNow(true) must delete inet maxnet_blocks unconditionally even when lastNftSig is empty.
	var calls [][]string
	bm := &deviceBlockManager{
		rules:       []deviceBlockRule{},
		resolvedIPs: map[string][]net.IP{},
		lastNftSig:  "",
		nftExecFn: func(args []string, stdin string) error {
			calls = append(calls, args)
			return nil
		},
	}
	bm.syncNftNow(true)
	if len(calls) != 1 || strings.Join(calls[0], " ") != "delete table inet maxnet_blocks" {
		t.Fatalf("expected unconditional delete table call, got %+v", calls)
	}

	// 4. syncNftNow(true) must also delete stale table if remaining active rule has no resolved IPs.
	calls = nil
	bm.rules = []deviceBlockRule{{ID: "r1", MAC: "aa:bb:cc:dd:ee:ff", Domain: "example.org", Enabled: true, Always: true}}
	bm.lastNftSig = "stale"
	bm.syncNftNow(true)
	if len(calls) != 1 || strings.Join(calls[0], " ") != "delete table inet maxnet_blocks" {
		t.Fatalf("expected delete table when active rule has zero resolved IPs, got %+v", calls)
	}

	// 5. syncNftNow applies cached IPs synchronously without DNS lookup.
	calls = nil
	bm.resolvedIPs["example.org"] = []net.IP{net.ParseIP("93.184.216.34")}
	bm.syncNftNow(true)
	if len(calls) != 1 || strings.Join(calls[0], " ") != "-f -" {
		t.Fatalf("expected immediate nft -f - apply, got %+v", calls)
	}
}

func TestTrafficFeaturesDnsHistoryExportAndCountry(t *testing.T) {
	c := newObservatoryCollector()
	ts := time.Now().Unix()
	c.ipToClientName["10.0.0.50"] = "Pixel-9"
	// DNS query -> reply correlation by dnsmasq query ID
	c.parseDnsLineLocked("Dec 20 00:30:01 dnsmasq[123]: 99 10.0.0.50/55123 query[AAAA] api.github.com from 10.0.0.50", ts)
	c.parseDnsLineLocked("Dec 20 00:30:01 dnsmasq[123]: 99 10.0.0.50/55123 reply api.github.com is 20.207.73.82", ts)
	// Blocked DNS query -> blockedHistory
	c.parseDnsLineLocked("Dec 20 00:30:02 dnsmasq[123]: 100 10.0.0.50/55124 query[A] ads.doubleclick.net from 10.0.0.50", ts)
	c.parseDnsLineLocked("Dec 20 00:30:02 dnsmasq[123]: 100 10.0.0.50/55124 config ads.doubleclick.net is 0.0.0.0", ts)
	// NXDOMAIN
	c.parseDnsLineLocked("Dec 20 00:30:03 dnsmasq[123]: 101 10.0.0.50/55125 query[A] nonexistent.example.org from 10.0.0.50", ts)
	c.parseDnsLineLocked("Dec 20 00:30:03 dnsmasq[123]: 101 10.0.0.50/55125 reply nonexistent.example.org is NXDOMAIN", ts)

	if len(c.dnsQueries) != 3 {
		t.Fatalf("expected 3 correlated dns queries, got %d: %+v", len(c.dnsQueries), c.dnsQueries)
	}
	if c.dnsQueries[0].Status != "nxdomain" || c.dnsQueries[0].ClientName != "Pixel-9" {
		t.Fatalf("unexpected nxdomain entry: %+v", c.dnsQueries[0])
	}
	if c.dnsQueries[1].Status != "blocked" || c.dnsQueries[1].Answer != "0.0.0.0" {
		t.Fatalf("unexpected blocked entry: %+v", c.dnsQueries[1])
	}
	if c.dnsQueries[2].Status != "resolved" || c.dnsQueries[2].QType != "AAAA" || c.dnsQueries[2].ClientName != "Pixel-9" {
		t.Fatalf("unexpected resolved entry: %+v", c.dnsQueries[2])
	}
	if len(c.blockedHistory) != 1 || c.blockedHistory[0].Domain != "ads.doubleclick.net" || c.blockedHistory[0].ClientName != "Pixel-9" {
		t.Fatalf("unexpected blockedHistory: %+v", c.blockedHistory)
	}

	// Country analytics enrichment (BytesIn, BytesOut, DeviceCount, SharePct)
	c.geoCache["20.207.73.82"] = obsGeoInfo{Country: "India", CountryCode: "IN", City: "Mumbai", TS: ts}
	c.geoCache["1.1.1.1"] = obsGeoInfo{Country: "Australia", CountryCode: "AU", City: "Sydney", TS: ts}
	cts := c.aggregateCountriesLocked([]rawConnFlow{
		{SrcIP: "10.0.0.50", DstIP: "20.207.73.82", Proto: "TCP", Port: 443, Bytes: 300, BytesIn: 200, BytesOut: 100},
		{SrcIP: "10.0.0.51", DstIP: "20.207.73.82", Proto: "TCP", Port: 443, Bytes: 500, BytesIn: 400, BytesOut: 100},
		{SrcIP: "10.0.0.50", DstIP: "1.1.1.1", Proto: "UDP", Port: 53, Bytes: 200, BytesIn: 120, BytesOut: 80},
	})
	if len(cts) != 2 || cts[0].CountryCode != "IN" || cts[0].DeviceCount != 2 || cts[0].BytesIn != 600 || cts[0].BytesOut != 200 || cts[0].SharePct != 80 {
		t.Fatalf("unexpected country enrichment: %+v", cts)
	}

	// 7d snapshot range uses weekHist
	c.weekHist = []obsHistPoint{{TS: ts - 7200, RxMbps: 12}, {TS: ts - 3600, RxMbps: 24}}
	snap := c.snapshot("7d")
	if snap.Range != "7d" || len(snap.History) != 2 || snap.History[1].RxMbps != 24 {
		t.Fatalf("unexpected 7d snapshot: range=%s len=%d", snap.Range, len(snap.History))
	}

	// CSV formula injection escaping
	if got := csvSafe("=CMD|'/C calc'!A0"); got != "'=CMD|'/C calc'!A0" {
		t.Fatalf("expected formula escaped, got %q", got)
	}
	if got := csvSafe("hello,world"); got != `"hello,world"` {
		t.Fatalf("expected quoted csv value, got %q", got)
	}

	// Multi-IP cached DNS answer deduplicates to 1 row & counts 1 cache hit
	c.parseDnsLineLocked("Dec 20 00:30:04 dnsmasq[123]: 102 10.0.0.50/55126 query[A] one.one.one.one from 10.0.0.50", ts)
	c.parseDnsLineLocked("Dec 20 00:30:04 dnsmasq[123]: 102 10.0.0.50/55126 cached one.one.one.one is 1.1.1.1", ts)
	c.parseDnsLineLocked("Dec 20 00:30:04 dnsmasq[123]: 102 10.0.0.50/55126 cached one.one.one.one is 1.0.0.1", ts)
	if c.dnsCacheHits != 1 {
		t.Fatalf("expected 1 cache hit for multi-IP answer, got %d", c.dnsCacheHits)
	}
	if len(c.dnsQueries) != 4 || c.dnsQueries[0].Answer != "1.1.1.1, 1.0.0.1" {
		t.Fatalf("expected deduplicated multi-IP row, got len=%d top=%+v", len(c.dnsQueries), c.dnsQueries[0])
	}

	// Largest-remainder country percentage sums to exactly 100.0%, canonical name, protos & sample IP fallback
	c.geoCache["100.0.0.1"] = obsGeoInfo{Country: "The Netherlands", CountryCode: "NL", City: "Amsterdam", TS: ts}
	c.geoCache["100.0.0.2"] = obsGeoInfo{Country: "Singapore", CountryCode: "SG", City: "Singapore", TS: ts}
	c.geoCache["100.0.0.3"] = obsGeoInfo{Country: "Australia", CountryCode: "AU", City: "Sydney", TS: ts}
	pctCts := c.aggregateCountriesLocked([]rawConnFlow{
		{SrcIP: "10.0.0.50", DstIP: "100.0.0.1", Proto: "TCP", Port: 443, Bytes: 999, BytesIn: 1, BytesOut: 0},
		{SrcIP: "10.0.0.50", DstIP: "100.0.0.2", Proto: "UDP", Port: 443, Bytes: 1, BytesIn: 1, BytesOut: 0},
		{SrcIP: "10.0.0.50", DstIP: "100.0.0.3", Proto: "UDP", Port: 53, Bytes: 1, BytesIn: 1, BytesOut: 0},
	})
	sumTenths := 0
	for _, ct := range pctCts {
		sumTenths += int(ct.SharePct*10 + 0.5)
		if ct.Bytes != ct.BytesIn+ct.BytesOut {
			t.Fatalf("bytes mismatch for %s: %d != %d+%d", ct.CountryCode, ct.Bytes, ct.BytesIn, ct.BytesOut)
		}
		if ct.CountryCode == "NL" && ct.Country != "Netherlands" {
			t.Fatalf("expected canonical Netherlands, got %q", ct.Country)
		}
		if ct.SampleIP == "" || len(ct.TopProtos) == 0 {
			t.Fatalf("expected sample_ip and top_protos for %s, got %+v", ct.CountryCode, ct)
		}
	}
	if sumTenths != 1000 {
		t.Fatalf("expected percentages to sum to 100.0%%, got %.1f%% (%+v)", float64(sumTenths)/10, pctCts)
	}

	// Country window buckets distinguish 15m vs 1h vs 24h cleanly
	nowU := time.Now().Unix()
	c.recordCountryBucketLocked(nowU-180, obsGeoInfo{Country: "India", CountryCode: "IN", City: "Mumbai", Lat: 19.07, Lon: 72.87}, "10.0.0.50", "103.21.244.1", "TCP", 443, "example.in", 300, 100, true)
	c.recordCountryBucketLocked(nowU-2400, obsGeoInfo{Country: "Germany", CountryCode: "DE", City: "Frankfurt", Lat: 50.11, Lon: 8.68}, "10.0.0.50", "18.194.0.1", "TCP", 443, "example.de", 500, 100, true)
	c.recordCountryBucketLocked(nowU-7200, obsGeoInfo{Country: "Japan", CountryCode: "JP", City: "Tokyo", Lat: 35.67, Lon: 139.65}, "10.0.0.50", "52.192.0.1", "TCP", 443, "example.jp", 900, 100, true)
	s15 := c.snapshot("15m")
	if len(s15.Countries) != 1 || s15.Countries[0].CountryCode != "IN" || s15.Countries[0].SharePct != 100.0 {
		t.Fatalf("expected only IN in 15m window, got %+v", s15.Countries)
	}
	s1h := c.snapshot("1h")
	if len(s1h.Countries) != 2 {
		t.Fatalf("expected IN+DE in 1h window, got %+v", s1h.Countries)
	}
	s24 := c.snapshot("24h")
	if len(s24.Countries) != 3 {
		t.Fatalf("expected IN+DE+JP in 24h window, got %+v", s24.Countries)
	}
	sum24 := 0
	for _, ct := range s24.Countries {
		sum24 += int(ct.SharePct*10 + 0.5)
	}
	if sum24 != 1000 {
		t.Fatalf("expected 24h country share sum 100.0%%, got %.1f%%", float64(sum24)/10)
	}
}

func TestObsDnsDropinDebounceAndNoChurn(t *testing.T) {
	tmpRoot := t.TempDir()
	dropinDir := filepath.Join(tmpRoot, "dnsmasq.cfg01.d")
	if err := os.MkdirAll(dropinDir, 0755); err != nil {
		t.Fatalf("mkdir failed: %v", err)
	}
	confPath := filepath.Join(dropinDir, obsDnsDropinConfName)

	now := time.Date(2026, 12, 25, 20, 0, 0, 0, time.UTC)
	reloads := 0
	c := newObservatoryCollector()
	c.nowFn = func() time.Time { return now }
	c.dnsmasqDropinGlob = filepath.Join(tmpRoot, "dnsmasq.*.d")
	c.dnsmasqReloadFn = func() error {
		reloads++
		return nil
	}
	c.dnsDropinGrace = 60 * time.Second
	c.dnsDropinCooldown = 60 * time.Second

	// 1. Startup when disabled and no drop-in exists: never reloads dnsmasq even after grace elapses.
	c.reconcileDnsDropin(false)
	now = now.Add(65 * time.Second)
	c.reconcileDnsDropin(false)
	if reloads != 0 {
		t.Fatalf("expected 0 reloads when disabled with no drop-in, got %d", reloads)
	}

	// 2. Enabling creates drop-in and reloads once; repeated ensure calls do not reload again.
	c.mu.Lock()
	c.enabled = true
	c.mu.Unlock()
	c.ensureDnsDropinIfEnabled()
	c.ensureDnsDropinIfEnabled()
	c.reconcileDnsDropin(true)
	if reloads != 1 {
		t.Fatalf("expected 1 reload on initial create, got %d", reloads)
	}
	if cur, err := os.ReadFile(confPath); err != nil || string(cur) != obsDnsDropinContent {
		t.Fatalf("unexpected drop-in content: err=%v cur=%q", err, string(cur))
	}

	// 3. Transient disable + re-enable within grace window keeps drop-in and causes 0 extra reloads.
	c.mu.Lock()
	c.enabled = false
	c.mu.Unlock()
	c.reconcileDnsDropin(false) // starts grace timer at now
	now = now.Add(30 * time.Second)
	c.reconcileDnsDropin(false) // still within 60s grace
	if _, err := os.Stat(confPath); err != nil {
		t.Fatalf("drop-in should stay during grace window: %v", err)
	}
	if reloads != 1 {
		t.Fatalf("expected 0 reloads during grace window, got %d", reloads)
	}
	// Re-open Observatory before grace expires: cancels pending removal, 0 reloads.
	c.mu.Lock()
	c.enabled = true
	c.mu.Unlock()
	c.reconcileDnsDropin(true)
	c.ensureDnsDropinIfEnabled()
	now = now.Add(90 * time.Second)
	c.reconcileDnsDropin(true)
	if reloads != 1 {
		t.Fatalf("expected 1 total reload after transient reopen, got %d", reloads)
	}

	// 4. Steady-state disable past grace window removes drop-in and reloads exactly once.
	c.mu.Lock()
	c.enabled = false
	c.mu.Unlock()
	c.reconcileDnsDropin(false) // starts grace timer
	now = now.Add(59 * time.Second)
	c.reconcileDnsDropin(false)
	if _, err := os.Stat(confPath); err != nil {
		t.Fatalf("drop-in removed too early at 59s: %v", err)
	}
	if reloads != 1 {
		t.Fatalf("expected still 1 reload at 59s inactive, got %d", reloads)
	}
	now = now.Add(1 * time.Second) // 60s elapsed
	c.reconcileDnsDropin(false)
	if _, err := os.Stat(confPath); !os.IsNotExist(err) {
		t.Fatalf("expected drop-in removed at 60s inactive, err=%v", err)
	}
	if reloads != 2 {
		t.Fatalf("expected 2 reloads after steady-state removal, got %d", reloads)
	}

	// 5. Re-enabling immediately after removal respects cooldown, then creates drop-in once cooldown expires.
	now = now.Add(15 * time.Second)
	c.mu.Lock()
	c.enabled = true
	c.mu.Unlock()
	c.ensureDnsDropinIfEnabled()
	if _, err := os.Stat(confPath); !os.IsNotExist(err) {
		t.Fatalf("expected create deferred during cooldown, err=%v", err)
	}
	if reloads != 2 {
		t.Fatalf("expected still 2 reloads during cooldown, got %d", reloads)
	}
	c.mu.RLock()
	ready := c.dnsDropinReady
	c.mu.RUnlock()
	if ready {
		t.Fatal("expected dnsDropinReady=false while create is deferred by cooldown")
	}
	now = now.Add(45 * time.Second) // 60s since removal reload
	c.reconcileDnsDropin(true)
	if _, err := os.Stat(confPath); err != nil {
		t.Fatalf("expected drop-in recreated after cooldown, err=%v", err)
	}
	if reloads != 3 {
		t.Fatalf("expected 3 reloads after cooldown elapsed, got %d", reloads)
	}

	// 6. Calling ensureDnsDropinIfEnabled while disabled never creates or reloads.
	if err := os.Remove(confPath); err != nil {
		t.Fatalf("remove setup failed: %v", err)
	}
	now = now.Add(120 * time.Second)
	c.mu.Lock()
	c.enabled = false
	c.dnsDropinReady = false
	c.mu.Unlock()
	c.ensureDnsDropinIfEnabled()
	if _, err := os.Stat(confPath); !os.IsNotExist(err) {
		t.Fatalf("expected no drop-in created while disabled, err=%v", err)
	}
	if reloads != 3 {
		t.Fatalf("expected still 3 reloads, got %d", reloads)
	}

	// 7. Active lease prevents removal even past grace window.
	if err := os.WriteFile(confPath, []byte(obsDnsDropinContent), 0644); err != nil {
		t.Fatalf("seed drop-in failed: %v", err)
	}
	c.mu.Lock()
	c.leaseUntil = now.Unix() + 120
	c.dnsDropinInactiveSince = now.Add(-120 * time.Second)
	c.mu.Unlock()
	c.removeDnsDropinIfDue()
	if _, err := os.Stat(confPath); err != nil {
		t.Fatalf("expected active lease to preserve drop-in: %v", err)
	}
	if reloads != 3 {
		t.Fatalf("expected still 3 reloads with active lease, got %d", reloads)
	}

	// 8. Startup race: stale drop-in exists before rules load; flips true at 5s -> 0 reloads.
	c.mu.Lock()
	c.leaseUntil = 0
	c.enabled = false
	c.dnsDropinInactiveSince = time.Time{}
	c.mu.Unlock()
	c.reconcileDnsDropin(false) // t=0 startup before devBlockMgr/daypartMgr load
	now = now.Add(5 * time.Second)
	c.mu.Lock()
	c.enabled = true // devBlockMgr/daypartMgr finished loading
	c.mu.Unlock()
	c.ensureDnsDropinIfEnabled()
	if reloads != 3 {
		t.Fatalf("expected 0 reloads on startup race with matching stale drop-in, got %d", reloads)
	}
	if cur, err := os.ReadFile(confPath); err != nil || string(cur) != obsDnsDropinContent {
		t.Fatalf("expected stale matching drop-in preserved, err=%v", err)
	}
}

func TestBuildDeviceTopDomainsCap7(t *testing.T) {
	dm := map[string]*obsDeviceDomain{
		"a.com": {Domain: "a.com", AppKey: "a", AppName: "A", Count: 1, Bytes: 100},
		"b.com": {Domain: "b.com", AppKey: "b", AppName: "B", Count: 2, Bytes: 900},
		"c.com": {Domain: "c.com", AppKey: "c", AppName: "C", Count: 3, Bytes: 800},
		"d.com": {Domain: "d.com", AppKey: "d", AppName: "D", Count: 4, Bytes: 700},
		"e.com": {Domain: "e.com", AppKey: "e", AppName: "E", Count: 5, Bytes: 600},
		"f.com": {Domain: "f.com", AppKey: "f", AppName: "F", Count: 6, Bytes: 500},
		"g.com": {Domain: "g.com", AppKey: "g", AppName: "G", Count: 7, Bytes: 400},
		"h.com": {Domain: "h.com", AppKey: "h", AppName: "H", Count: 8, Bytes: 300},
		"i.com": {Domain: "i.com", AppKey: "i", AppName: "I", Count: 9, Bytes: 200},
	}
	got := buildDeviceTopDomains(dm)
	if len(got) != 7 {
		t.Fatalf("expected 7 top domains, got %d: %+v", len(got), got)
	}
	if got[0].Domain != "b.com" || got[6].Domain != "h.com" {
		t.Fatalf("unexpected top domains order/cutoff: first=%+v last=%+v", got[0], got[6])
	}
}
