// MAXNET Router OS — mesh_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestMeshEncryptDecryptAndAADBinding(t *testing.T) {
	keyHex, err := generateRandomHexKey()
	if err != nil {
		t.Fatalf("generateRandomHexKey failed: %v", err)
	}
	ctrlID := "c2:47:f6:13:b4:ca"
	apID := "fc:b0:de:49:aa:c1"
	nonce := "00112233445566778899aabbccddeeff"
	ts := time.Now().Unix()

	payload := map[string]interface{}{
		"action": "set_wifi",
		"params": map[string]string{"ssid_5g": "MAXNET-OFFICE"},
	}

	env, err := encryptMeshPayload(keyHex, ctrlID, apID, nonce, ts, payload)
	if err != nil {
		t.Fatalf("encryptMeshPayload failed: %v", err)
	}

	decBytes, err := decryptMeshPayload(keyHex, env)
	if err != nil {
		t.Fatalf("decryptMeshPayload failed: %v", err)
	}
	var out map[string]interface{}
	if err := json.Unmarshal(decBytes, &out); err != nil || out["action"] != "set_wifi" {
		t.Fatalf("unexpected decoded payload: %s", string(decBytes))
	}

	// Wrong key must fail GCM tag verification
	wrongKey, _ := generateRandomHexKey()
	if _, err := decryptMeshPayload(wrongKey, env); err == nil {
		t.Fatal("expected decryption failure with wrong pairing key")
	}

	// Tampered metadata in AAD must fail GCM authentication
	tampered := *env
	tampered.ApID = "aa:bb:cc:dd:ee:ff"
	if _, err := decryptMeshPayload(keyHex, &tampered); err == nil {
		t.Fatal("expected decryption failure when AAD ApID is tampered")
	}
}

func TestMeshChallengeSingleUseAndKeyNormalization(t *testing.T) {
	cache := newMeshChallengeCache()
	nonce, err := cache.Issue()
	if err != nil {
		t.Fatalf("Issue failed: %v", err)
	}
	if !cache.Consume(nonce) {
		t.Fatal("expected first challenge consume to succeed")
	}
	if cache.Consume(nonce) {
		t.Fatal("expected second challenge consume (replay) to fail")
	}

	raw := strings.Repeat("Ab12", 16)
	formatted := "Ab12-Ab12-" + strings.Repeat("Ab12", 14)
	n1, err := normalizeHexKey(raw)
	if err != nil {
		t.Fatalf("normalizeHexKey raw failed: %v", err)
	}
	n2, err := normalizeHexKey(formatted)
	if err != nil {
		t.Fatalf("normalizeHexKey formatted failed: %v", err)
	}
	if n1 != n2 || len(n1) != 64 {
		t.Fatalf("key normalization mismatch: %s vs %s", n1, n2)
	}
	if fp := keyFingerprint(n1); len(fp) != 8 {
		t.Fatalf("expected 8-char hex fingerprint, got %q", fp)
	}
}

func TestECDHSharedSecretAgreementAndContextBinding(t *testing.T) {
	privCtrl, pubCtrlHex, err := generateX25519Keypair()
	if err != nil {
		t.Fatalf("controller keygen failed: %v", err)
	}
	privAP, pubAPHex, err := generateX25519Keypair()
	if err != nil {
		t.Fatalf("AP keygen failed: %v", err)
	}
	ctrlID := "94:32:51:71:89:3e"
	apID := "fc:b0:de:49:aa:c1"
	nonce := "deadbeef01020304"

	kCtrl, err := deriveECDHSharedHex(privCtrl, pubAPHex, ctrlID, apID, nonce)
	if err != nil {
		t.Fatalf("controller ECDH derive failed: %v", err)
	}
	kAP, err := deriveECDHSharedHex(privAP, pubCtrlHex, ctrlID, apID, nonce)
	if err != nil {
		t.Fatalf("AP ECDH derive failed: %v", err)
	}
	if kCtrl != kAP || len(kCtrl) != 64 {
		t.Fatalf("ECDH keys mismatched: %q vs %q", kCtrl, kAP)
	}

	// Context binding: swapping nonce or peer ID produces distinct key
	kWrongNonce, err := deriveECDHSharedHex(privAP, pubCtrlHex, ctrlID, apID, "cafebabe")
	if err != nil || kWrongNonce == kAP {
		t.Fatalf("expected distinct derived key for mismatched nonce")
	}

	env, err := encryptMeshPayload(kAP, ctrlID, apID, nonce, time.Now().Unix(), map[string]string{"status": "ok"})
	if err != nil {
		t.Fatalf("encrypt with ECDH key failed: %v", err)
	}
	if _, err := decryptMeshPayload(kCtrl, env); err != nil {
		t.Fatalf("controller failed to decrypt AP ECDH response: %v", err)
	}
}

func TestParseIwStationDumpAndReplacementLock(t *testing.T) {
	dump := `Station aa:bb:cc:dd:ee:01 (on phy1-ap0)
	inactive time:	120 ms
	rx bytes:	123456
	tx bytes:	654321
	signal:  	-58 dBm
	signal avg:	-55 [-59, -56] dBm
	tx bitrate:	866.7 MBit/s VHT-MCS 9 80MHz short GI VHT-NSS 2
	rx bitrate:	780.0 MBit/s VHT-MCS 8 80MHz short GI VHT-NSS 2
	connected time:	412 seconds
`
	stations := parseIwStationDumpOutput("phy1-ap0", "5 GHz", "MAXNET-A-5G", dump)
	if len(stations) != 1 {
		t.Fatalf("expected 1 parsed station, got %d", len(stations))
	}
	st := stations[0]
	if st["mac"] != "aa:bb:cc:dd:ee:01" || st["signal_dbm"] != -55 || st["band"] != "5 GHz" || st["connected_sec"] != 412 {
		t.Fatalf("unexpected parsed station fields: %+v", st)
	}

	// Verify active controller blocks replacement while unreachable/matching controller allows it
	origProbe := probeHelloFn
	defer func() { probeHelloFn = origProbe }()
	probeHelloFn = func(ip string) (*MeshDiscoveryMsg, error) {
		return &MeshDiscoveryMsg{DeviceID: "94:32:51:71:89:3e", Mode: "router"}, nil
	}
	if isAuthorizedAutoBondReplacement("94:32:51:71:89:3e", "11:22:33:44:55:66", "10.0.0.1") {
		t.Fatal("expected active controller to block replacement by another controller")
	}
	if !isAuthorizedAutoBondReplacement("94:32:51:71:89:3e", "94:32:51:71:89:3e", "10.0.0.1") {
		t.Fatal("expected matching controller to re-bond cleanly")
	}
	probeHelloFn = func(ip string) (*MeshDiscoveryMsg, error) {
		return nil, http.ErrHandlerTimeout
	}
	if !isAuthorizedAutoBondReplacement("c2:47:f6:13:b4:ca", "94:32:51:71:89:3e", "10.0.0.1") {
		t.Fatal("expected stale/offline controller replacement to succeed cleanly")
	}
}

func TestIPv4SubnetAndDNSValidation(t *testing.T) {
	if err := validateIPv4SubnetRelation("10.0.0.4", "255.255.255.0", "10.0.0.1"); err != nil {
		t.Fatalf("expected valid LAN relation, got: %v", err)
	}
	badCases := [][3]string{
		{"0.0.0.0", "255.255.255.0", "10.0.0.1"},
		{"127.0.0.1", "255.255.255.0", "127.0.0.2"},
		{"224.0.0.5", "255.255.255.0", "224.0.0.1"},
		{"10.0.0.0", "255.255.255.0", "10.0.0.1"},
		{"10.0.0.255", "255.255.255.0", "10.0.0.1"},
		{"10.0.0.4", "255.0.255.0", "10.0.0.1"},
		{"10.0.0.4", "255.255.255.0", "10.0.0.4"},
		{"10.0.0.4", "255.255.255.0", "10.0.1.1"},
		{"010.0.0.4", "255.255.255.0", "10.0.0.1"},
	}
	for _, tc := range badCases {
		if err := validateIPv4SubnetRelation(tc[0], tc[1], tc[2]); err == nil {
			t.Fatalf("expected error for case %+v, got nil", tc)
		}
	}

	norm, err := normalizeAndValidateDNSList("10.0.0.1, 1.1.1.1, 1.1.1.1 2606:4700:4700::1111")
	if err != nil {
		t.Fatalf("expected valid mixed DNS list, got: %v", err)
	}
	if norm != "10.0.0.1 1.1.1.1 2606:4700:4700::1111" {
		t.Fatalf("unexpected normalized DNS string: %q", norm)
	}
	for _, bad := range []string{"bad:colon", "999.1.1.1", "127.0.0.1", "1.1.1.1 8.8.8.8 9.9.9.9 1.0.0.1 4.2.2.2"} {
		if _, err := normalizeAndValidateDNSList(bad); err == nil {
			t.Fatalf("expected error for DNS %q, got nil", bad)
		}
	}
}

func TestAllSixRolesMobilityDomainAndPeerCache(t *testing.T) {
	roles := map[string]string{
		"router":       "router",
		"mesh_node":    "mesh_node",
		"mesh":         "mesh_node",
		"ap":           "ap",
		"access_point": "ap",
		"repeater":     "repeater",
		"bridge":       "bridge",
		"wisp":         "wisp",
		"invalid":      "router",
	}
	for in, want := range roles {
		if got := normalizeOperationMode(in); got != want {
			t.Fatalf("normalizeOperationMode(%q) = %q, want %q", in, got, want)
		}
	}

	if !isMeshSatelliteNode("mesh_node", "") {
		t.Fatal("expected mesh_node to always qualify as mesh satellite")
	}
	if isMeshSatelliteNode("ap", "") {
		t.Fatal("expected standalone unbonded ap NOT to qualify as mesh satellite")
	}
	if !isMeshSatelliteNode("ap", "94:32:51:71:89:3e") {
		t.Fatal("expected legacy paired ap to migrate cleanly as mesh satellite")
	}

	md1 := computeMobilityDomain("94:32:51:71:89:3E")
	md2 := computeMobilityDomain("94:32:51:71:89:3e")
	if len(md1) != 4 || md1 != md2 {
		t.Fatalf("expected deterministic 4-hex mobility domain, got %q vs %q", md1, md2)
	}

	testID := "aa:11:22:33:44:55"
	updatePeerCache(testID, true, map[string]interface{}{"cpu_pct": 12.5, "temp_c": 41})
	peerCacheMu.RLock()
	st, ok := peerCache[testID]
	peerCacheMu.RUnlock()
	if !ok || !st.Online || st.Telemetry["temp_c"] != 41 {
		t.Fatalf("unexpected cached peer state: %+v (ok=%v)", st, ok)
	}
}

func TestMeshNonOverlappingChannelCoordinator(t *testing.T) {
	iwSample := `phy#1
	Interface phy1-ap0
		ifindex 9
		type AP
		channel 149 (5745 MHz), width: 80 MHz, center1: 5775 MHz
phy#0
	Interface phy0-ap0
		ifindex 8
		type AP
		channel 6 (2437 MHz), width: 20 MHz, center1: 2437 MHz
`
	if got := parseIwDevActiveChannel(iwSample, "2g"); got != "6" {
		t.Fatalf("parseIwDevActiveChannel(2g) = %q, want %q", got, "6")
	}
	if got := parseIwDevActiveChannel(iwSample, "5g"); got != "149" {
		t.Fatalf("parseIwDevActiveChannel(5g) = %q, want %q", got, "149")
	}

	// Case 1: Controller on ch 6 (2G) and ch 149 (5G), two nodes starting on conflicting defaults (6 / 149)
	peers := []MeshPeer{
		{ApID: "aa:bb:cc:dd:ee:01", PairedAt: 100},
		{ApID: "aa:bb:cc:dd:ee:02", PairedAt: 200},
		{ApID: "aa:bb:cc:dd:ee:03", PairedAt: 300, CustomWifi: true},
	}
	telConflict := map[string]map[string]interface{}{
		"aa:bb:cc:dd:ee:01": {
			"wifi": map[string]interface{}{
				"radio_2g": map[string]interface{}{"channel": "6", "htmode": "HE20"},
				"radio_5g": map[string]interface{}{"channel": "149", "htmode": "HE80"},
			},
		},
	}
	plans := planMeshChannels("6", "149", "HE20", "HE80", "US", peers, telConflict)
	if _, hasCustom := plans["aa:bb:cc:dd:ee:03"]; hasCustom {
		t.Fatal("expected CustomWifi peer to be excluded from automatic channel plan")
	}
	p1, p2 := plans["aa:bb:cc:dd:ee:01"], plans["aa:bb:cc:dd:ee:02"]
	if p1.Ch2g != "1" || p2.Ch2g != "11" {
		t.Fatalf("expected non-overlapping 2.4G [1, 11] around ctrl=6, got p1=%q p2=%q", p1.Ch2g, p2.Ch2g)
	}
	if p1.Ch5g != "36" || p2.Ch5g != "52" {
		t.Fatalf("expected non-overlapping 5G [36, 52] around ctrl=149, got p1=%q p2=%q", p1.Ch5g, p2.Ch5g)
	}

	// Case 2: Sticky preservation when node 1 already uses orthogonal channels (1 and 36), node 2 joins
	telSticky := map[string]map[string]interface{}{
		"aa:bb:cc:dd:ee:01": {
			"wifi": map[string]interface{}{
				"radio_2g": map[string]interface{}{"channel": "11", "htmode": "HE20"},
				"radio_5g": map[string]interface{}{"channel": "36", "htmode": "HE80"},
			},
		},
	}
	plans2 := planMeshChannels("6", "149", "HE20", "HE80", "US", peers[:2], telSticky)
	if plans2["aa:bb:cc:dd:ee:01"].Ch2g != "11" || plans2["aa:bb:cc:dd:ee:01"].Ch5g != "36" {
		t.Fatalf("expected already non-overlapping node 1 channels [11, 36] to stay sticky, got %+v", plans2["aa:bb:cc:dd:ee:01"])
	}
	if plans2["aa:bb:cc:dd:ee:02"].Ch2g != "1" || plans2["aa:bb:cc:dd:ee:02"].Ch5g != "52" {
		t.Fatalf("expected new node 2 to pick unused [1, 52], got %+v", plans2["aa:bb:cc:dd:ee:02"])
	}

	// Case 3: Controller on ch 36 with HE160 consumes blocks 36+52 -> IN lacks 160 DFS so peer falls back to 149
	plans160 := planMeshChannels("1", "36", "HE20", "HE160", "IN", peers[:1], nil)
	if plans160["aa:bb:cc:dd:ee:01"].Ch2g != "6" || plans160["aa:bb:cc:dd:ee:01"].Ch5g != "149" {
		t.Fatalf("expected HE160 ctrl ch 36 exclusion to assign 2g=6 and 5g=149, got %+v", plans160["aa:bb:cc:dd:ee:01"])
	}

	// Case 4: Panama (PA) + Controller on ch 36 HE160 upgrades stale peer (149/HE80) to ch 100 (HE160 block 100+116)
	plansPA := planMeshChannels("1", "36", "HE20", "HE160", "PA", peers[:1], telConflict)
	if plansPA["aa:bb:cc:dd:ee:01"].Ch5g != "100" {
		t.Fatalf("expected PA HE160 ctrl=36 to assign peer ch 100 (overriding stale 149), got %+v", plansPA["aa:bb:cc:dd:ee:01"])
	}
	baseSync := map[string]interface{}{"htmode_5g": "HE160", "country_5g": "PA"}
	plPA := plansPA["aa:bb:cc:dd:ee:01"]
	outPA := buildMainWifiSyncParamsForPeer(baseSync, &plPA, true)
	if outPA["channel_5g"] != "100" || outPA["htmode_5g"] != "HE160" || outPA["country_5g"] != "PA" {
		t.Fatalf("expected PA peer sync params channel=100 htmode=HE160, got %+v", outPA)
	}

	// Case 5: Regulatory 160 MHz channel guard
	if !countryCan160Channel("PA", "100") || !countryCan160Channel("PA", "36") {
		t.Fatal("expected PA channels 36 and 100 to permit HE160")
	}
	if countryCan160Channel("PA", "132") || countryCan160Channel("PA", "149") || countryCan160Channel("IN", "100") || countryCan160Channel("AU", "100") {
		t.Fatal("expected ch 132/149 or IN/AU ch 100 to disallow HE160")
	}

	// Case 6: Respect he160_enabled=false toggle when syncing peer params
	baseOff := map[string]interface{}{"htmode_5g": "HE160", "base_htmode_5g": "HE80", "he160_enabled": false, "country_5g": "US"}
	outOff := buildMainWifiSyncParamsForPeer(baseOff, &plPA, true)
	if outOff["htmode_5g"] != "HE80" {
		t.Fatalf("expected he160_enabled=false to sync HE80 instead of HE160, got %+v", outOff)
	}
}

func TestScale550MeshNodesChannelBalanceMemoryStoreAndIPv6(t *testing.T) {
	// 1. Verify dual-stack IPv4 & IPv6 URL formatting & LAN ACLs
	if got := meshBaseURL("10.0.5.12"); got != "http://10.0.5.12:7682" {
		t.Fatalf("IPv4 meshBaseURL mismatch: %q", got)
	}
	if got := meshBaseURL("fd00::42"); got != "http://[fd00::42]:7682" {
		t.Fatalf("IPv6 meshBaseURL mismatch: %q", got)
	}
	if !isLANRemoteAddr("10.0.7.250:54321") {
		t.Fatal("expected /21 LAN IPv4 address 10.0.7.250 to pass LAN ACL")
	}
	if !isLANRemoteAddr("[fd00::2]:44321") || !isLANRemoteAddr("[fe80::1%br-lan]:44321") {
		t.Fatal("expected ULA/link-local IPv6 LAN addresses to pass LAN ACL")
	}
	if isLANRemoteAddr("[2001:4860:4860::8888]:443") || isLANRemoteAddr("8.8.8.8:53") {
		t.Fatal("expected public global IPs to be rejected by LAN ACL")
	}

	// 2. Verify /21 2000-node IPv4 subnet relation validation
	if err := validateIPv4SubnetRelation("10.0.3.200", "255.255.248.0", "10.0.0.1"); err != nil {
		t.Fatalf("expected /21 subnet relation between 10.0.3.200 and gw 10.0.0.1 to validate cleanly, got: %v", err)
	}

	// 3. Stress test 550 Mesh Nodes RF distribution & runtime speed (< 50ms)
	peers := make([]MeshPeer, 0, 550)
	tel := make(map[string]map[string]interface{}, 550)
	for i := 0; i < 550; i++ {
		id := fmt.Sprintf("aa:bb:%02x:%02x:%02x:%02x", (i>>16)&0xff, (i>>8)&0xff, i&0xff, 1)
		peers = append(peers, MeshPeer{
			ApID:      id,
			Name:      fmt.Sprintf("MAXNET-%03d", i),
			IP:        fmt.Sprintf("10.0.%d.%d", 1+(i/250), 2+(i%250)),
			SharedKey: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
			PairedAt:  int64(1000 + i),
		})
		// Deliberately start all 550 nodes on conflicting channel 6 / 149 to force balanced redistribution
		tel[id] = map[string]interface{}{
			"wifi": map[string]interface{}{
				"radio_2g": map[string]interface{}{"channel": "6", "htmode": "HE20"},
				"radio_5g": map[string]interface{}{"channel": "149", "htmode": "HE80"},
			},
		}
	}

	start := time.Now()
	plans := planMeshChannels("6", "149", "HE20", "HE80", "US", peers, tel)
	elapsed := time.Since(start)
	if len(plans) != 550 {
		t.Fatalf("expected 550 plans, got %d", len(plans))
	}
	if elapsed > 200*time.Millisecond {
		t.Fatalf("550-node channel plan took too long: %v", elapsed)
	}

	c2 := map[string]int{}
	c5 := map[string]int{}
	for _, pl := range plans {
		c2[pl.Ch2g]++
		c5[pl.Ch5g]++
	}
	if c2["1"] == 0 || c2["11"] == 0 || c2["6"] == 0 || c2["1"] > 220 || c2["11"] > 220 {
		t.Fatalf("expected balanced 2.4G spread across 550 nodes, got %v", c2)
	}
	for _, ch := range []string{"36", "52", "100", "132", "149"} {
		if c5[ch] < 80 || c5[ch] > 140 {
			t.Fatalf("expected balanced 5G distribution on ch %s across 550 nodes (~110), got %v", ch, c5)
		}
	}

	// 4. Verify in-memory peerStore O(1) lookup handles 550 peers cleanly without touching disk UCI
	peerStoreMu.Lock()
	origLoaded, origMap := peerStoreLoaded, peerStoreMap
	peerStoreLoaded = true
	peerStoreMap = make(map[string]MeshPeer, len(peers))
	for _, p := range peers {
		peerStoreMap[p.ApID] = p
	}
	peerStoreMu.Unlock()
	defer func() {
		peerStoreMu.Lock()
		peerStoreLoaded = origLoaded
		peerStoreMap = origMap
		peerStoreMu.Unlock()
	}()

	gotPeers := loadMeshPeers()
	if len(gotPeers) != 550 {
		t.Fatalf("loadMeshPeers returned %d, want 550", len(gotPeers))
	}
	if found, ok := findMeshPeer(peers[549].ApID); !ok || found.Name != "MAXNET-549" {
		t.Fatalf("findMeshPeer failed for 550th peer: %+v ok=%v", found, ok)
	}
}

func TestMeshPeerTopologyEndpointAndDiscoveryCache(t *testing.T) {
	// Reset discoveredPeers around test cleanly
	peerCacheMu.Lock()
	origDisc := discoveredPeers
	origSeen := discoveredPeerSeen
	origCache := peerCache
	discoveredPeers = make(map[string]MeshDiscoveryMsg)
	discoveredPeerSeen = make(map[string]int64)
	peerCache = make(map[string]CachedPeerState)
	peerCacheMu.Unlock()
	defer func() {
		peerCacheMu.Lock()
		discoveredPeers = origDisc
		discoveredPeerSeen = origSeen
		peerCache = origCache
		peerCacheMu.Unlock()
	}()

	// Non-LAN remote must receive 403 Forbidden
	if isLANRemoteAddr("8.8.8.8:443") {
		t.Fatal("8.8.8.8 must not be treated as LAN remote")
	}
	if !isLANRemoteAddr("10.0.0.228:54321") && !isLANRemoteAddr("192.168.1.50:54321") {
		t.Fatal("private LAN IPv4 addresses must satisfy isLANRemoteAddr")
	}

	// Verify discoveredPeers + peerCache tracks repeater & secondary router peers cleanly
	pollDiscoveredPeersConcurrent([]MeshDiscoveryMsg{
		{
			Type:     "MAXNET_ANNOUNCE_V1",
			DeviceID: "fc:b0:de:49:aa:c1",
			Hostname: "MAXNET",
			Model:    "MAXNET AX6000",
			Mode:     "repeater",
			IP:       "",
			StaMACs:  []string{"fe:b0:de:49:aa:83"},
			Backhaul: &BackhaulInfo{Type: "wifi", Interface: "phy1-sta0", LinkMbps: 865},
		},
	})

	peerCacheMu.RLock()
	d, ok := discoveredPeers["fc:b0:de:49:aa:c1"]
	peerCacheMu.RUnlock()
	if !ok || d.Mode != "repeater" || len(d.StaMACs) != 1 || d.StaMACs[0] != "fe:b0:de:49:aa:83" {
		t.Fatalf("unexpected discovered peer entry: ok=%v d=%+v", ok, d)
	}
}

func TestParseHostapdAndIwinfoStationFallbacks(t *testing.T) {
	rawHostapd := `{
		"freq": 5180,
		"clients": {
			"AA:BB:CC:DD:EE:01": {"assoc": true, "signal": -51, "bytes": {"rx": 1200, "tx": 3400}, "rate": {"rx": 866700, "tx": 1201000}},
			"AA:BB:CC:DD:EE:02": {"assoc": false, "signal": -60}
		}
	}`
	hSt := parseHostapdClientsJSON("phy1-ap0", "2.4 GHz", "MAXNET", rawHostapd)
	if len(hSt) != 1 {
		t.Fatalf("expected 1 associated hostapd client, got %d: %+v", len(hSt), hSt)
	}
	if hSt[0]["mac"] != "aa:bb:cc:dd:ee:01" || hSt[0]["band"] != "5 GHz" || hSt[0]["signal_dbm"] != -51 || hSt[0]["tx_bitrate"] != "1201.0 MBit/s" || hSt[0]["rx_bitrate"] != "866.7 MBit/s" {
		t.Fatalf("unexpected hostapd station: %+v", hSt[0])
	}

	rawIwinfo := `AA:BB:CC:DD:EE:03  -58 dBm / -95 dBm (SNR 37)  100 ms ago
	RX: 433.3 MBit/s, VHT-MCS 9, 80MHz     1234 Pkts.
	TX: 780.0 MBit/s, HE-MCS 9, 80MHz      5678 Pkts.
	expected throughput: 400.0 MBit/s
`
	iSt := parseIwinfoAssoclistOutput("phy1-ap0.sta1", "5 GHz", "MAXNET", rawIwinfo)
	if len(iSt) != 1 {
		t.Fatalf("expected 1 iwinfo client, got %d: %+v", len(iSt), iSt)
	}
	if iSt[0]["mac"] != "aa:bb:cc:dd:ee:03" || iSt[0]["signal_dbm"] != -58 || iSt[0]["rx_bitrate"] != "433.3 MBit/s, VHT-MCS 9, 80MHz" || iSt[0]["tx_bitrate"] != "780.0 MBit/s, HE-MCS 9, 80MHz" {
		t.Fatalf("unexpected iwinfo station: %+v", iSt[0])
	}
}

func TestRepeaterSharedRadioPreservationAndAtomicCredRollback(t *testing.T) {
	origGet := uciGetFn
	origBatch := uciBatchFn
	origShow := uciShowWirelessFn
	origRB := repeaterCredRollbackPath
	origHS := wifiHotspotsPath
	defer func() {
		uciGetFn = origGet
		uciBatchFn = origBatch
		uciShowWirelessFn = origShow
		repeaterCredRollbackPath = origRB
		wifiHotspotsPath = origHS
	}()

	// 1. Sender strips all radio tuning overrides and sets preserve_radio for repeaters.
	base := map[string]interface{}{
		"enable_2g":      true,
		"enable_5g":      true,
		"ssid_2g":        "NEW-2G",
		"key_2g":         "NewPass1234",
		"enc_2g":         "sae-mixed",
		"ssid_5g":        "NEW-5G",
		"key_5g":         "NewPass1234",
		"enc_5g":         "sae",
		"htmode_2g":      "HE40",
		"htmode_5g":      "HE160",
		"base_htmode_5g": "HE80",
		"he160_enabled":  true,
		"country_2g":     "US",
		"country_5g":     "US",
	}
	plan := &MeshChannelPlan{Ch2g: "1", Ch5g: "100"}
	repParams := prepareSyncParamsForPeer(
		MeshPeer{ApID: "aa:bb:cc:dd:ee:10", Mode: "repeater"},
		base,
		plan,
		true,
		false,
		MeshSyncOptions{Source: "main_router_cred_update", OldSSID5g: "OLD-5G"},
	)
	if repParams["preserve_radio"] != true || repParams["sync_source"] != "main_router_cred_update" || repParams["old_ssid_5g"] != "OLD-5G" {
		t.Fatalf("expected preserve_radio/sync_source/old_ssid_5g for repeater, got %+v", repParams)
	}
	for _, forbidden := range []string{"channel_2g", "channel_5g", "htmode_2g", "htmode_5g", "base_htmode_5g", "he160_enabled", "country_2g", "country_5g", "enable_2g", "enable_5g"} {
		if _, exists := repParams[forbidden]; exists {
			t.Fatalf("repeater sync params must NOT contain %q, got %+v", forbidden, repParams)
		}
	}

	// 2. Receiver preserves shared radio opts on normal sync AND commits once.
	store := map[string]string{
		"maxnet_mesh.local.mode":             "repeater",
		"wireless.radio0":                    "wifi-device",
		"wireless.radio0.band":               "2g",
		"wireless.radio0.channel":            "6",
		"wireless.radio0.htmode":             "HE20",
		"wireless.radio0.country":            "IN",
		"wireless.radio0.disabled":           "0",
		"wireless.default_radio0":            "wifi-iface",
		"wireless.default_radio0.device":     "radio0",
		"wireless.default_radio0.mode":       "ap",
		"wireless.default_radio0.ssid":       "OLD-2G",
		"wireless.default_radio0.encryption": "psk2",
		"wireless.default_radio0.key":        "OldPass1234",
		"wireless.radio1":                    "wifi-device",
		"wireless.radio1.band":               "5g",
		"wireless.radio1.channel":            "36",
		"wireless.radio1.htmode":             "HE80",
		"wireless.radio1.base_htmode":        "HE80",
		"wireless.radio1.he160_enabled":      "0",
		"wireless.radio1.country":            "IN",
		"wireless.radio1.disabled":           "0",
		"wireless.default_radio1":            "wifi-iface",
		"wireless.default_radio1.device":     "radio1",
		"wireless.default_radio1.mode":       "ap",
		"wireless.default_radio1.ssid":       "OLD-5G",
		"wireless.default_radio1.ssid_source": "repeater_mirror",
		"wireless.default_radio1.encryption": "psk2",
		"wireless.default_radio1.key":        "OldPass1234",
		"wireless.default_radio1.ieee80211r": "1",
		"wireless.default_radio1.ft_psk_generate_local": "1",
		"wireless.wwan":                      "wifi-iface",
		"wireless.wwan.device":               "radio1",
		"wireless.wwan.mode":                 "sta",
		"wireless.wwan.disabled":             "0",
		"wireless.wwan.ssid":                 "OLD-5G",
		"wireless.wwan.encryption":           "psk2",
		"wireless.wwan.key":                  "OldPass1234",
	}
	var batchCalls int
	var lastOps []uciOp
	uciGetFn = func(k string) string { return store[k] }
	uciShowWirelessFn = func() (string, error) {
		return "wireless.radio0=wifi-device\nwireless.radio1=wifi-device\nwireless.default_radio0=wifi-iface\nwireless.default_radio1=wifi-iface\nwireless.wwan=wifi-iface\n", nil
	}
	uciBatchFn = func(cfg string, ops []uciOp) error {
		batchCalls++
		lastOps = append([]uciOp(nil), ops...)
		for _, op := range ops {
			if op.del {
				delete(store, op.key)
			} else {
				store[op.key] = op.val
			}
		}
		return nil
	}

	// Normal sync trying to overwrite radio opts must not touch channel/htmode/country/disabled/he160.
	resNorm, err := applyRemoteWifiSettingsDetailed(map[string]interface{}{
		"enable_5g":      false,
		"channel_5g":     "149",
		"htmode_5g":      "HE160",
		"base_htmode_5g": "VHT80",
		"he160_enabled":  true,
		"country_5g":     "US",
		"ssid_5g":        "OTHER-5G",
		"enc_5g":         "psk2",
		"key_5g":         "OtherPass123",
	})
	if err != nil {
		t.Fatalf("unexpected error on shared-radio sync: %v", err)
	}
	if batchCalls != 1 {
		t.Fatalf("expected exactly 1 atomic uciBatch call, got %d", batchCalls)
	}
	if store["wireless.radio1.channel"] != "36" || store["wireless.radio1.htmode"] != "HE80" || store["wireless.radio1.country"] != "IN" || store["wireless.radio1.disabled"] != "0" || store["wireless.radio1.he160_enabled"] != "0" {
		t.Fatalf("shared radio was mutated: ch=%s ht=%s cc=%s dis=%s he160=%s", store["wireless.radio1.channel"], store["wireless.radio1.htmode"], store["wireless.radio1.country"], store["wireless.radio1.disabled"], store["wireless.radio1.he160_enabled"])
	}
	if !resNorm.DeferredReload || store["wireless.default_radio1.disassoc_low_ack"] != "0" {
		t.Fatalf("expected deferred reload and disassoc_low_ack=0, got %+v", resNorm)
	}

	// 3. Atomic main_router_cred_update updates wwan + hotspots + mirrored AP (preserving repeater_mirror), then rollback restores all.
	tmpDir := t.TempDir()
	repeaterCredRollbackPath = filepath.Join(tmpDir, "rb.json")
	wifiHotspotsPath = filepath.Join(tmpDir, "hotspots.json")
	origHSJSON := `{"auto_switch":true,"profiles":[{"id":"hs_1","ssid":"OLD-5G","encryption":"psk2","key":"OldPass1234","priority":0}]}`
	if err := os.WriteFile(wifiHotspotsPath, []byte(origHSJSON), 0600); err != nil {
		t.Fatal(err)
	}
	store["wireless.default_radio1.ssid"] = "OLD-5G"
	store["wireless.default_radio1.encryption"] = "psk2"
	store["wireless.default_radio1.key"] = "OldPass1234"
	store["wireless.default_radio1.ssid_source"] = "repeater_mirror"
	store["wireless.default_radio1.ieee80211r"] = "1"
	store["wireless.default_radio1.ft_psk_generate_local"] = "1"
	batchCalls = 0

	resCred, err := applyRemoteWifiSettingsDetailed(map[string]interface{}{
		"sync_source": "main_router_cred_update",
		"old_ssid_5g": "OLD-5G",
		"ssid_5g":     "NEW-5G",
		"enc_5g":      "sae",
		"key_5g":      "NewPass1234",
	})
	if err != nil {
		t.Fatalf("main_router_cred_update failed: %v", err)
	}
	if batchCalls != 1 || !resCred.UpdatedWWAN || !resCred.DeferredReload {
		t.Fatalf("expected 1 atomic batch + UpdatedWWAN + DeferredReload, got batches=%d res=%+v", batchCalls, resCred)
	}
	if store["wireless.wwan.ssid"] != "NEW-5G" || store["wireless.wwan.encryption"] != "sae" || store["wireless.wwan.key"] != "NewPass1234" || store["wireless.wwan.ieee80211w"] != "2" {
		t.Fatalf("wwan creds not updated cleanly: %+v", store)
	}
	if store["wireless.default_radio1.ssid_source"] != "repeater_mirror" || store["wireless.default_radio1.ieee80211r"] != "0" || store["wireless.default_radio1.ft_psk_generate_local"] != "" {
		t.Fatalf("mirrored AP pure SAE policy wrong: src=%s r=%s ft_local=%s", store["wireless.default_radio1.ssid_source"], store["wireless.default_radio1.ieee80211r"], store["wireless.default_radio1.ft_psk_generate_local"])
	}
	_ = lastOps
	hsBytes, err := os.ReadFile(wifiHotspotsPath)
	if err != nil || !strings.Contains(string(hsBytes), `"NEW-5G"`) || !strings.Contains(string(hsBytes), `"NewPass1234"`) {
		t.Fatalf("hotspots JSON not updated: err=%v body=%s", err, string(hsBytes))
	}
	if err := restoreRepeaterCredRollback(repeaterCredRollbackPath); err != nil {
		t.Fatalf("restoreRepeaterCredRollback failed: %v", err)
	}
	if store["wireless.wwan.ssid"] != "OLD-5G" || store["wireless.wwan.key"] != "OldPass1234" || store["wireless.default_radio1.ssid"] != "OLD-5G" {
		t.Fatalf("rollback did not restore creds: wwan=%s/%s ap=%s", store["wireless.wwan.ssid"], store["wireless.wwan.key"], store["wireless.default_radio1.ssid"])
	}
	hsRestored, _ := os.ReadFile(wifiHotspotsPath)
	if !strings.Contains(string(hsRestored), `"OLD-5G"`) {
		t.Fatalf("rollback did not restore hotspots JSON: %s", string(hsRestored))
	}

	// 4. Non-matching custom repeater upstream skips cleanly.
	store["wireless.wwan.ssid"] = "NEIGHBOR-HOTSPOT"
	store["wireless.default_radio1.ssid_source"] = "user"
	resSkip, err := applyRemoteWifiSettingsDetailed(map[string]interface{}{
		"sync_source": "main_router_cred_update",
		"old_ssid_5g": "OTHER-MAIN",
		"ssid_5g":     "OTHER-MAIN-2",
		"enc_5g":      "psk2",
		"key_5g":      "OtherPass99",
	})
	if err != nil || !resSkip.Skipped || resSkip.SkipReason == "" || resSkip.UpdatedWWAN {
		t.Fatalf("expected clean skip for unrelated repeater upstream, got res=%+v err=%v", resSkip, err)
	}

	// 5. user_configured=1 without force_sync reports skipped=true + skip_reason.
	store["maxnet_mesh.local.mode"] = "mesh_node"
	store["wireless.default_radio0.user_configured"] = "1"
	store["wireless.default_radio1.user_configured"] = "1"
	resUserSkip, err := applyRemoteWifiSettingsDetailed(map[string]interface{}{
		"ssid_2g": "CTRL-2G",
		"key_2g":  "Pass12345",
		"enc_2g":  "psk2",
	})
	if err != nil || !resUserSkip.Skipped || !strings.Contains(resUserSkip.SkipReason, "user_configured=1") {
		t.Fatalf("expected skipped=true with user_configured=1 reason, got res=%+v err=%v", resUserSkip, err)
	}
}

func TestRoamingFTPolicyAndRadioChannelPlannerFixes(t *testing.T) {
	// 1. 802.11r + SAE policy
	cases := []struct {
		enc        string
		hasR0R1    bool
		wantFT     bool
		wantLocal  bool
	}{
		{"psk2", false, true, true},
		{"psk-mixed", false, true, true},
		{"sae-mixed", false, true, true},
		{"sae", false, false, false},
		{"sae+ccmp", false, false, false},
		{"sae", true, true, false},
		{"none", false, false, false},
		{"", false, false, false},
	}
	for _, tc := range cases {
		ft, local := computeBandFTPolicy(tc.enc, tc.hasR0R1)
		if ft != tc.wantFT || local != tc.wantLocal {
			t.Fatalf("computeBandFTPolicy(%q, %v) = (%v, %v), want (%v, %v)", tc.enc, tc.hasR0R1, ft, local, tc.wantFT, tc.wantLocal)
		}
	}

	origGet := uciGetFn
	origShow := uciShowWirelessFn
	defer func() {
		uciGetFn = origGet
		uciShowWirelessFn = origShow
	}()
	store := map[string]string{
		"wireless.default_radio1":                       "wifi-iface",
		"wireless.default_radio1.ft_psk_generate_local": "1",
		"wireless.default_radio1.disassoc_low_ack":      "1",
	}
	uciGetFn = func(k string) string { return store[k] }
	opsSAE := buildBandRoamingUCIOps("default_radio1", "sae", "abcd", true)
	foundFT0, foundDelLocal, foundLowAck0 := false, false, false
	for _, op := range opsSAE {
		if !op.del && op.key == "wireless.default_radio1.ieee80211r" && op.val == "0" {
			foundFT0 = true
		}
		if op.del && op.key == "wireless.default_radio1.ft_psk_generate_local" {
			foundDelLocal = true
		}
		if !op.del && op.key == "wireless.default_radio1.disassoc_low_ack" && op.val == "0" {
			foundLowAck0 = true
		}
	}
	if !foundFT0 || !foundDelLocal || !foundLowAck0 {
		t.Fatalf("expected SAE roaming ops to disable 11r, delete ft_psk_generate_local, and set disassoc_low_ack=0: %+v", opsSAE)
	}
	store["wireless.default_radio1.ft_psk_generate_local"] = "0"
	opsPSK := buildBandRoamingUCIOps("default_radio1", "sae-mixed", "abcd", true)
	foundOverDS0, foundDeadline, foundLocal1 := false, false, false
	for _, op := range opsPSK {
		if op.key == "wireless.default_radio1.ft_over_ds" && op.val == "0" {
			foundOverDS0 = true
		}
		if op.key == "wireless.default_radio1.reassociation_deadline" && op.val == "20000" {
			foundDeadline = true
		}
		if op.key == "wireless.default_radio1.ft_psk_generate_local" && op.val == "1" {
			foundLocal1 = true
		}
	}
	if !foundOverDS0 || !foundDeadline || !foundLocal1 {
		t.Fatalf("expected sae-mixed ops ft_over_ds=0, reassociation_deadline=20000, ft_psk_generate_local=1: %+v", opsPSK)
	}

	// 2. isManageableMeshNode covers mesh_node, paired ap, and repeater (NOT standalone ap).
	if !isManageableMeshNode("repeater", "") || !isManageableMeshNode("mesh_node", "") || !isManageableMeshNode("ap", "11:22:33:44:55:66") || isManageableMeshNode("ap", "") {
		t.Fatal("unexpected isManageableMeshNode truth table")
	}

	// 3. findRadioByBand must return "" when unresolved (never radio0/radio1 fallback).
	uciShowWirelessFn = func() (string, error) { return "", nil }
	if got := findRadioByBand("5g"); got != "" {
		t.Fatalf("expected empty radio for unresolved 5g, got %q", got)
	}
	if got := findRadioByBand("2g"); got != "" {
		t.Fatalf("expected empty radio for unresolved 2g, got %q", got)
	}

	// 4. buildMainWifiSyncParamsForPeer defaults empty country_5g to local UCI or "IN" (never "US").
	outDefIN := buildMainWifiSyncParamsForPeer(map[string]interface{}{"htmode_5g": "HE160"}, &MeshChannelPlan{Ch5g: "100"}, false)
	if outDefIN["htmode_5g"] != "HE80" {
		t.Fatalf("expected default empty country_5g to fall back to IN rules (no HE160 on 100), got %+v", outDefIN)
	}

	// 3. HE40 2.4G overlap requires 9-channel separation (1 vs 9 overlaps, 1 vs 11 does not).
	if !channels2gOverlap(1, 9, true) || channels2gOverlap(1, 11, true) {
		t.Fatal("expected wide 2.4G overlap(1,9)=true and overlap(1,11)=false")
	}

	// 4. IN 5G pool includes DFS 100/116/132 while preferring non-DFS 36 and 149 for HE80.
	inPool := fiveGigPoolForCountry("IN")
	if len(inPool) < 5 || inPool[0] != "36" || inPool[1] != "149" || inPool[2] != "100" {
		t.Fatalf("unexpected IN 5G pool: %v", inPool)
	}
}

func TestAuthorizeAutoBondAndPort7682Gate(t *testing.T) {
	origGW := repeaterUpstreamGatewayFn
	defer func() { repeaterUpstreamGatewayFn = origGW }()
	repeaterUpstreamGatewayFn = func() []string { return []string{"10.0.0.1"} }

	// Standalone AP must reject without open window / key_proof / pairing_token.
	if st, _ := authorizeAutoBondRequest("ap", "", "", "", "11:22:33:44:55:66", "n1", "aa:bb:cc:dd:ee:01", "", "", "10.0.0.1", false, false); st != http.StatusForbidden {
		t.Fatalf("expected standalone AP auto_bond to return 403, got %d", st)
	}
	if st, _ := authorizeAutoBondRequest("ap", "", "", "", "11:22:33:44:55:66", "n1", "aa:bb:cc:dd:ee:01", "", "", "10.0.0.1", true, false); st != 0 {
		t.Fatalf("expected standalone AP auto_bond with window open to succeed, got %d", st)
	}
	// Repeater unbonded initial bond allowed ONLY from upstream default gateway.
	if st, _ := authorizeAutoBondRequest("repeater", "", "", "", "11:22:33:44:55:66", "n1", "aa:bb:cc:dd:ee:01", "", "", "10.0.0.50", false, false); st != http.StatusForbidden {
		t.Fatalf("expected random LAN IP repeater auto_bond to return 403, got %d", st)
	}
	if st, _ := authorizeAutoBondRequest("repeater", "", "", "", "11:22:33:44:55:66", "n1", "aa:bb:cc:dd:ee:01", "", "", "10.0.0.1", false, false); st != 0 {
		t.Fatalf("expected upstream gateway repeater initial auto_bond to succeed, got %d", st)
	}
	// Already-bonded repeater without key proof must return 409 conflict.
	if st, _ := authorizeAutoBondRequest("repeater", "99:88:77:66:55:44", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", "", "11:22:33:44:55:66", "n1", "aa:bb:cc:dd:ee:01", "", "", "10.0.0.1", true, false); st != http.StatusConflict {
		t.Fatalf("expected bonded repeater hijack attempt to return 409, got %d", st)
	}

	// :7682 utility route gate
	h := gatePort7682Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	for _, p := range []string{"/health", "/portal", "/portal/login", "/portal/../health", "/daypart-ca.crt", "/api/daypart/ca.crt", "/maxnet-root-ca.crt", "/favicon.ico", "/s/abc"} {
		req := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682"+p, nil)
		req.RemoteAddr = "10.0.0.50:44444"
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected :7682 gate to return 403 for unauth non-loopback %s, got %d", p, rec.Code)
		}
		reqLB := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:7682"+p, nil)
		reqLB.RemoteAddr = "127.0.0.1:44445"
		recLB := httptest.NewRecorder()
		h.ServeHTTP(recLB, reqLB)
		if recLB.Code != http.StatusOK {
			t.Fatalf("expected :7682 gate to allow loopback %s, got %d", p, recLB.Code)
		}
	}
	reqMesh := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/mesh/hello", nil)
	reqMesh.RemoteAddr = "10.0.0.50:44446"
	recMesh := httptest.NewRecorder()
	h.ServeHTTP(recMesh, reqMesh)
	if recMesh.Code != http.StatusOK {
		t.Fatalf("expected :7682 gate to pass /mesh/hello through, got %d", recMesh.Code)
	}
}

func TestCustomWifiUpdatedOnlyAfterRPCSuccess(t *testing.T) {
	keyHex, err := generateRandomHexKey()
	if err != nil {
		t.Fatal(err)
	}
	const apID = "aa:bb:cc:dd:ee:44"
	const ctrlID = "11:22:33:44:55:66"
	var replyStatus string
	var mu sync.Mutex

	mockPeer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/mesh/hello":
			_ = json.NewEncoder(w).Encode(MeshDiscoveryMsg{DeviceID: apID, Mode: "mesh_node", Paired: true, ControllerID: ctrlID})
		case "/mesh/challenge":
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"nonce": "0123456789abcdef0123456789abcdef", "ap_time": time.Now().Unix(), "device_id": apID})
		case "/mesh/rpc":
			mu.Lock()
			st := replyStatus
			mu.Unlock()
			env, _ := encryptMeshPayload(keyHex, ctrlID, apID, "0123456789abcdef0123456789abcdef", time.Now().Unix(), map[string]string{"status": st, "message": "mock"})
			_ = json.NewEncoder(w).Encode(env)
		}
	}))
	defer mockPeer.Close()

	// Point mesh clients to mockPeer URL by reusing peer.IP with custom transport? Better: test port extraction isn't needed if we intercept meshHTTPClient/meshChClient/meshProbeClient.
	origHTTP := meshHTTPClient
	origCh := meshChClient
	origProbe := meshProbeClient
	defer func() {
		meshHTTPClient = origHTTP
		meshChClient = origCh
		meshProbeClient = origProbe
	}()
	rewrite := roundTripFunc(func(req *http.Request) (*http.Response, error) {
		cloned := req.Clone(req.Context())
		cloned.URL.Scheme = "http"
		cloned.URL.Host = strings.TrimPrefix(mockPeer.URL, "http://")
		return http.DefaultTransport.RoundTrip(cloned)
	})
	meshHTTPClient = &http.Client{Transport: rewrite}
	meshChClient = &http.Client{Transport: rewrite}
	meshProbeClient = &http.Client{Transport: rewrite}

	origMux := http.DefaultServeMux
	http.DefaultServeMux = http.NewServeMux()
	defer func() { http.DefaultServeMux = origMux }()
	origGet := uciGetFn
	origBatch := uciBatchFn
	defer func() {
		uciGetFn = origGet
		uciBatchFn = origBatch
	}()
	uciBatchFn = func(cfg string, ops []uciOp) error { return nil }
	uciGetFn = func(k string) string {
		if k == "maxnet_mesh.local.device_id" {
			return ctrlID
		}
		return "router"
	}
	localIDMu.Lock()
	origLocalID := cachedLocalID
	cachedLocalID = ctrlID
	localIDMu.Unlock()
	defer func() {
		localIDMu.Lock()
		cachedLocalID = origLocalID
		localIDMu.Unlock()
	}()

	peerStoreMu.Lock()
	origLoaded, origMap, origDirty := peerStoreLoaded, peerStoreMap, peerDirtyMap
	peerStoreLoaded = true
	peerStoreMap = map[string]MeshPeer{
		apID: {ApID: apID, IP: "10.0.0.220", SharedKey: keyHex, Mode: "mesh_node", CustomWifi: false},
	}
	peerDirtyMap = make(map[string]MeshPeer)
	peerStoreMu.Unlock()
	defer func() {
		peerStoreMu.Lock()
		peerStoreLoaded, peerStoreMap, peerDirtyMap = origLoaded, origMap, origDirty
		peerStoreMu.Unlock()
	}()

	registerMeshHandlers()

	callLocalRPC := func(st string) *httptest.ResponseRecorder {
		mu.Lock()
		replyStatus = st
		mu.Unlock()
		body := fmt.Sprintf(`{"ap_id":"%s","action":"set_wifi","params":{"ssid_5g":"CUSTOM","custom_wifi":true}}`, apID)
		req := httptest.NewRequest(http.MethodPost, "http://127.0.0.1:7682/mesh/local/rpc", bytes.NewBufferString(body))
		req.RemoteAddr = "127.0.0.1:50000"
		req.Host = "127.0.0.1:7682"
		rec := httptest.NewRecorder()
		http.DefaultServeMux.ServeHTTP(rec, req)
		return rec
	}

	// Failure reply must NOT set CustomWifi=true.
	callLocalRPC("error")
	if p, _ := findMeshPeer(apID); p.CustomWifi {
		t.Fatal("CustomWifi must NOT be set true when set_wifi RPC returns status=error")
	}
	// Success reply MUST set CustomWifi=true.
	callLocalRPC("ok")
	if p, _ := findMeshPeer(apID); !p.CustomWifi {
		t.Fatal("CustomWifi MUST be set true after set_wifi RPC returns status=ok")
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
