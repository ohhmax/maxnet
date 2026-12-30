// MAXNET Router OS — regression_fixes_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestRegressionNftPriorities(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	dm := &daypartManager{
		cfg: daypartConfig{
			Version: 2,
			Enabled: true,
			Templates: []daypartTemplate{
				{
					ID:            "t_prio",
					Name:          "Prio",
					Enabled:       true,
					Mode:          "block_window",
					AllDay:        true,
					Days:          []int{1, 2, 3, 4, 5, 6, 7},
					BlockInternet: true,
					Devices:       []daypartDevice{{MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.42", Name: "Dev"}},
				},
			},
		},
		neighCache: map[string]neighEntry{"10.0.0.42": {ip: "10.0.0.42", mac: "aa:bb:cc:dd:ee:01"}},
		macToIP:    map[string]string{"aa:bb:cc:dd:ee:01": "10.0.0.42"},
		nowFn:      func() time.Time { return now },
	}
	script, cnt := dm.buildNftScript(now)
	if cnt == 0 || !strings.Contains(script, "priority dstnat - 10;") || !strings.Contains(script, "priority filter - 10;") {
		t.Fatalf("unexpected daypart nft priorities: cnt=%d script=%s", cnt, script)
	}

	var gotBlockScript string
	bm := &deviceBlockManager{
		rules: []deviceBlockRule{
			{ID: "r1", MAC: "aa:bb:cc:dd:ee:01", Domain: "example.com", Enabled: true, Always: true},
		},
		resolvedIPs: map[string][]net.IP{"example.com": {net.ParseIP("93.184.216.34")}},
		nftExecFn: func(args []string, stdin string) error {
			gotBlockScript = stdin
			return nil
		},
	}
	bm.syncNftNow(true)
	if !strings.Contains(gotBlockScript, "priority filter - 8;") {
		t.Fatalf("expected maxnet_blocks forward priority filter - 8, got: %s", gotBlockScript)
	}
}

func TestRegressionPrivateRequestClientLANProxyHeaders(t *testing.T) {
	for _, hdr := range []string{"CF-Connecting-IP", "Forwarded", "True-Client-IP"} {
		req := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:5000/", nil)
		req.RemoteAddr = "10.0.0.20:54321"
		req.Header.Set(hdr, "203.0.113.55")
		if isPrivateRequestClient(req) {
			t.Fatalf("expected LAN request with %s header to be rejected", hdr)
		}
	}
	reqXFF := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:5000/", nil)
	reqXFF.RemoteAddr = "10.0.0.20:54321"
	reqXFF.Header.Set("X-Forwarded-For", "198.51.100.7")
	if isPrivateRequestClient(reqXFF) {
		t.Fatal("expected LAN request with public X-Forwarded-For to be rejected")
	}
	reqXRI := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:5000/", nil)
	reqXRI.RemoteAddr = "10.0.0.20:54321"
	reqXRI.Header.Set("X-Real-Ip", "198.51.100.8")
	if isPrivateRequestClient(reqXRI) {
		t.Fatal("expected LAN request with public X-Real-Ip to be rejected")
	}
}

func TestRegressionPortalLogoutPOSTOnlyAndLoginMaxBytes(t *testing.T) {
	mgr := &daypartManager{
		cfg:          daypartConfig{Version: 2, Enabled: true},
		portalAuthOK: map[string]portalPass{"ip:10.0.0.5|t1": {CredHash: "x", ExpiresTS: time.Now().Unix() + 60}},
		nowFn:        time.Now,
	}
	reqGet := httptest.NewRequest(http.MethodGet, "http://10.0.0.1/portal/logout", nil)
	reqGet.RemoteAddr = "10.0.0.5:12345"
	recGet := httptest.NewRecorder()
	mgr.handlePortalLogout(recGet, reqGet)
	if recGet.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET /portal/logout, got %d", recGet.Code)
	}
	if len(mgr.portalAuthOK) != 1 {
		t.Fatal("GET /portal/logout must not clear portal session")
	}

	reqPost := httptest.NewRequest(http.MethodPost, "http://10.0.0.1/portal/logout", nil)
	reqPost.RemoteAddr = "10.0.0.5:12345"
	recPost := httptest.NewRecorder()
	mgr.handlePortalLogout(recPost, reqPost)
	if recPost.Code != http.StatusSeeOther {
		t.Fatalf("expected 303 for POST /portal/logout, got %d", recPost.Code)
	}

	bigBody := "username=a&password=" + strings.Repeat("b", 8192)
	reqBig := httptest.NewRequest(http.MethodPost, "http://10.0.0.1/portal/login", strings.NewReader(bigBody))
	reqBig.RemoteAddr = "10.0.0.5:12346"
	reqBig.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	recBig := httptest.NewRecorder()
	mgr.handlePortalLogin(recBig, reqBig)
	if recBig.Code != http.StatusSeeOther || !strings.Contains(recBig.Header().Get("Location"), "err=invalid") {
		t.Fatalf("expected oversized login form to be rejected with err=invalid, got %d loc=%q", recBig.Code, recBig.Header().Get("Location"))
	}
}

func TestRegressionDNSServfailReply(t *testing.T) {
	query := []byte{
		0xab, 0xcd, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
		0x07, 'e', 'x', 'a', 'm', 'p', 'l', 'e', 0x03, 'c', 'o', 'm', 0x00, 0x00, 0x01, 0x00, 0x01,
	}
	_, _, qend, ok := parseDNSQuestion(query)
	if !ok {
		t.Fatal("failed to parse test DNS query")
	}
	resp := buildDNSServfailReply(query, qend)
	if len(resp) != qend {
		t.Fatalf("unexpected servfail length %d != %d", len(resp), qend)
	}
	if resp[0] != 0xab || resp[1] != 0xcd {
		t.Fatal("TXID mismatch")
	}
	if (resp[2]&0x80) == 0 || (resp[3]&0x0f) != 2 {
		t.Fatalf("expected QR=1 and RCODE=2 (SERVFAIL), got %02x %02x", resp[2], resp[3])
	}
	if binary.BigEndian.Uint16(resp[4:6]) != 1 || binary.BigEndian.Uint16(resp[6:8]) != 0 {
		t.Fatal("unexpected section counts in SERVFAIL reply")
	}
}

func TestRegressionRelayBidirectionalClosesOnHalfError(t *testing.T) {
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	ln2, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln2.Close()

	c1, err := net.Dial("tcp4", ln.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	s1, err := ln.Accept()
	if err != nil {
		t.Fatal(err)
	}
	c2, err := net.Dial("tcp4", ln2.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	s2, err := ln2.Accept()
	if err != nil {
		t.Fatal(err)
	}
	defer c1.Close()
	defer c2.Close()

	done := make(chan struct{})
	go func() {
		relayBidirectional(s1, s2)
		close(done)
	}()
	// Force abrupt RST on c1 while c2 stays open indefinitely.
	if tc, ok := c1.(*net.TCPConn); ok {
		_ = tc.SetLinger(0)
	}
	_ = c1.Close()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("relayBidirectional hung after abrupt peer error")
	}
}

func TestRegressionMeshDiscoveryClosesCleanly(t *testing.T) {
	pc, err := net.ListenPacket("udp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan struct{})
	go func() {
		serveMeshDiscoveryPacket(pc)
		close(done)
	}()
	_ = pc.Close()
	select {
	case <-done:
	case <-time.After(1 * time.Second):
		t.Fatal("serveMeshDiscoveryPacket did not exit on net.ErrClosed")
	}
}

func TestRegressionPeerTopologyRequiresPairedAuth(t *testing.T) {
	origMux := http.DefaultServeMux
	origLoop := allowLoopbackAutoBondForTest
	origStoreLoaded := peerStoreLoaded
	origStoreMap := peerStoreMap
	http.DefaultServeMux = http.NewServeMux()
	allowLoopbackAutoBondForTest = false
	defer func() {
		http.DefaultServeMux = origMux
		allowLoopbackAutoBondForTest = origLoop
		peerStoreMu.Lock()
		peerStoreLoaded = origStoreLoaded
		peerStoreMap = origStoreMap
		peerStoreMu.Unlock()
	}()

	var keyRaw [32]byte
	_, _ = rand.Read(keyRaw[:])
	sharedHex := hex.EncodeToString(keyRaw[:])
	peerStoreMu.Lock()
	peerStoreLoaded = true
	peerStoreMap = map[string]MeshPeer{
		"aa:bb:cc:dd:ee:10": {ApID: "aa:bb:cc:dd:ee:10", IP: "10.0.0.20", SharedKey: sharedHex},
	}
	peerStoreMu.Unlock()

	registerMeshHandlers()

	// Unauthenticated LAN request must fail 401.
	reqUnauth := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/mesh/peer_topology", nil)
	reqUnauth.RemoteAddr = "10.0.0.99:50000"
	recUnauth := httptest.NewRecorder()
	http.DefaultServeMux.ServeHTTP(recUnauth, reqUnauth)
	if recUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauth /mesh/peer_topology, got %d", recUnauth.Code)
	}

	// Valid paired peer HMAC + fresh challenge nonce must succeed 200.
	nonce, err := challengeStore.Issue()
	if err != nil {
		t.Fatal(err)
	}
	ts := time.Now().Unix()
	sig, err := computePeerTopologySig(sharedHex, "aa:bb:cc:dd:ee:10", nonce, ts)
	if err != nil {
		t.Fatal(err)
	}
	reqOK := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/mesh/peer_topology", nil)
	reqOK.RemoteAddr = "10.0.0.20:50001"
	reqOK.Header.Set("X-Maxnet-Peer-Id", "aa:bb:cc:dd:ee:10")
	reqOK.Header.Set("X-Maxnet-Nonce", nonce)
	reqOK.Header.Set("X-Maxnet-Ts", strconv.FormatInt(ts, 10))
	reqOK.Header.Set("X-Maxnet-Sig", sig)
	recOK := httptest.NewRecorder()
	http.DefaultServeMux.ServeHTTP(recOK, reqOK)
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected 200 for paired /mesh/peer_topology, got %d (%s)", recOK.Code, recOK.Body.String())
	}
}

func TestRegressionObservatoryMultipleDropinDirs(t *testing.T) {
	base := t.TempDir()
	d1 := filepath.Join(base, "dnsmasq.cfg01.d")
	d2 := filepath.Join(base, "dnsmasq.cfg02.d")
	if err := os.MkdirAll(d1, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(d2, 0755); err != nil {
		t.Fatal(err)
	}
	col := &observatoryCollector{
		dnsmasqDropinGlob: filepath.Join(base, "dnsmasq.*.d"),
		dnsmasqReloadFn:   func() error { return nil },
		nowFn:             time.Now,
	}
	dirs := col.findDnsmasqDropinDirs()
	if len(dirs) != 2 {
		t.Fatalf("expected 2 dropin dirs, got %v", dirs)
	}
	col.ensureDnsDropin()
	for _, d := range dirs {
		if _, err := os.Stat(filepath.Join(d, obsDnsDropinConfName)); err != nil {
			t.Fatalf("expected %s in %s: %v", obsDnsDropinConfName, d, err)
		}
	}
	col.removeDnsDropinNow()
	for _, d := range dirs {
		if _, err := os.Stat(filepath.Join(d, obsDnsDropinConfName)); !os.IsNotExist(err) {
			t.Fatalf("expected %s removed from %s, err=%v", obsDnsDropinConfName, d, err)
		}
	}
}
