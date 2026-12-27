// MAXNET Router OS — daypart_portal_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestDaypartPortalAuthGreetingAndCACert(t *testing.T) {
	dir := t.TempDir()
	now := time.Date(2026, 12, 21, 10, 0, 0, 0, time.UTC)
	mgr := &daypartManager{
		cfg: daypartConfig{
			Version: 2,
			Enabled: true,
			Templates: []daypartTemplate{
				{
					ID:              "dpt_portal_test",
					Name:            "Guest Portal",
					Enabled:         true,
					Mode:            "block_window",
					Days:            []int{1, 2, 3, 4, 5, 6, 7},
					AllDay:          true,
					AuthEnabled:     true,
					AuthUsername:    "guestuser",
					AuthPassword:    "S3cr3tPass!",
					GreetingEnabled: true,
					Devices: []daypartDevice{
						{MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.77", Name: "GuestPhone"},
					},
				},
			},
		},
		neighCache: map[string]neighEntry{
			"10.0.0.77": {ip: "10.0.0.77", mac: "aa:bb:cc:dd:ee:01", name: "GuestPhone"},
		},
		neighCacheTS:   now.Unix(),
		peerIP6CacheTS: now.Unix(),
		macToIP:        map[string]string{"aa:bb:cc:dd:ee:01": "10.0.0.77"},
		sharedMACs: map[string]bool{},
		macToIP6:   map[string][]string{},
		ip6ToMAC:   map[string]string{},
		configPath: filepath.Join(dir, "daypart.json"),
		logsPath:   filepath.Join(dir, "logs.json"),
		nowFn:      func() time.Time { return now },
		nftExecFn:  func(args []string, stdin string) (string, error) { return "", nil },
	}
	normalizeTemplateFields(&mgr.cfg.Templates[0])
	if mgr.cfg.Templates[0].AuthUsername != "guestuser" || mgr.cfg.Templates[0].AuthPassword != "S3cr3tPass!" {
		t.Fatalf("expected explicit credentials preserved, got %q/%q", mgr.cfg.Templates[0].AuthUsername, mgr.cfg.Templates[0].AuthPassword)
	}
	if !hasProfileAnyLimit(mgr.cfg.Templates[0]) {
		t.Fatal("portal-only template must pass hasProfileAnyLimit")
	}
	// Ensure unset credentials never fall back to weak hardcoded defaults (max/123).
	unsetTpl := daypartTemplate{ID: "dpt_unset", Enabled: true, AuthEnabled: true, AllDay: true, Days: []int{1, 2, 3, 4, 5, 6, 7}, Devices: []daypartDevice{{MAC: "aa:bb:cc:dd:ee:02"}}}
	normalizeTemplateFields(&unsetTpl)
	if unsetTpl.AuthUsername != "" || unsetTpl.AuthPassword != "" {
		t.Fatalf("expected empty unset credentials, got %q/%q", unsetTpl.AuthUsername, unsetTpl.AuthPassword)
	}
	if isTemplatePortalActiveAt(true, unsetTpl, now) {
		t.Fatal("expected portal login to stay disabled when credentials are unset")
	}

	// 1. Before sign-in, nftables redirects port 80 & 53 and rejects WAN 443.
	script, cnt := mgr.buildNftScript(now)
	if cnt == 0 || !strings.Contains(script, "tcp dport 80 counter redirect to :8099") || !strings.Contains(script, "tcp dport 443 counter reject with tcp reset") {
		t.Fatalf("expected portal auth nft rules, got cnt=%d script=%s", cnt, script)
	}

	// 2. Android captive portal probe triggers 302 to /portal.
	probeReq := httptest.NewRequest(http.MethodGet, "http://connectivitycheck.gstatic.com/generate_204", nil)
	probeReq.RemoteAddr = "10.0.0.77:54321"
	probeRec := httptest.NewRecorder()
	if !mgr.servePortalIfNeeded(probeRec, probeReq) {
		t.Fatal("expected captive portal probe to be intercepted")
	}
	if probeRec.Code != http.StatusFound || !strings.Contains(probeRec.Header().Get("Location"), "/portal") {
		t.Fatalf("expected 302 to /portal, got %d loc=%q", probeRec.Code, probeRec.Header().Get("Location"))
	}

	// 3. Portal page includes Sign-in form, greeting text, and CA cert download link.
	pageReq := httptest.NewRequest(http.MethodGet, "http://10.0.0.1/portal", nil)
	pageReq.RemoteAddr = "10.0.0.77:54322"
	pageRec := httptest.NewRecorder()
	mgr.handlePortalPage(pageRec, pageReq)
	body := pageRec.Body.String()
	if pageRec.Code != http.StatusOK || !strings.Contains(body, "Sign in to Access Internet") || !strings.Contains(body, "/daypart-ca.crt") || !strings.Contains(body, "Welcome to MaxNet Wi-Fi") {
		t.Fatalf("unexpected portal page code=%d", pageRec.Code)
	}

	// 4. Wrong password (including old hardcoded max/123) rejected.
	badForm := url.Values{"username": {"max"}, "password": {"123"}}
	badReq := httptest.NewRequest(http.MethodPost, "http://10.0.0.1/portal/login", strings.NewReader(badForm.Encode()))
	badReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	badReq.RemoteAddr = "10.0.0.77:54323"
	badRec := httptest.NewRecorder()
	mgr.handlePortalLogin(badRec, badReq)
	if badRec.Code != http.StatusSeeOther || !strings.Contains(badRec.Header().Get("Location"), "err=invalid") {
		t.Fatalf("expected invalid redirect, got %d loc=%q", badRec.Code, badRec.Header().Get("Location"))
	}

	// 5. Valid explicit credentials unlock internet immediately.
	okForm := url.Values{"username": {"guestuser"}, "password": {"S3cr3tPass!"}}
	okReq := httptest.NewRequest(http.MethodPost, "http://10.0.0.1/portal/login", strings.NewReader(okForm.Encode()))
	okReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	okReq.RemoteAddr = "10.0.0.77:54324"
	okRec := httptest.NewRecorder()
	mgr.handlePortalLogin(okRec, okReq)
	if okRec.Code != http.StatusOK || !strings.Contains(okRec.Body.String(), "You're Connected!") {
		t.Fatalf("expected connected confirmation, got %d", okRec.Code)
	}
	scriptAfter, cntAfter := mgr.buildNftScript(now)
	if cntAfter != 0 || scriptAfter != "" {
		t.Fatalf("expected no portal nft rules after sign-in, got cnt=%d script=%s", cntAfter, scriptAfter)
	}

	// 6. Changing password immediately invalidates existing session.
	mgr.mu.Lock()
	mgr.cfg.Templates[0].AuthPassword = "999"
	mgr.mu.Unlock()
	if _, cntRe := mgr.buildNftScript(now); cntRe == 0 {
		t.Fatal("expected password change to require re-authentication")
	}

	// 7. Blocked page includes CA certificate download link.
	blkHTML := renderBlockPageHTML(daypartTemplate{Name: "Full Block", BlockInternet: true, AllDay: true}, "GuestPhone", "10.0.0.77", "All Internet", now)
	if !strings.Contains(blkHTML, `href="/daypart-ca.crt"`) || !strings.Contains(blkHTML, "Download CA Certificate") {
		t.Fatal("expected blocked page to include CA certificate download button")
	}

	// 8. Greeting-only template redirects probe without dropping HTTPS 443.
	mgr.mu.Lock()
	mgr.cfg.Templates[0].AuthEnabled = false
	mgr.cfg.Templates[0].GreetingMessage = "Hello Guest!"
	mgr.mu.Unlock()
	gScript, gCnt := mgr.buildNftScript(now)
	if gCnt == 0 || !strings.Contains(gScript, "tcp dport 80 counter redirect to :8099") || strings.Contains(gScript, "tcp dport 443 counter reject") {
		t.Fatalf("expected greeting-only redirect without 443 reject, got cnt=%d script=%s", gCnt, gScript)
	}
	ackReq := httptest.NewRequest(http.MethodPost, "http://10.0.0.1/portal/greeting", nil)
	ackReq.RemoteAddr = "10.0.0.77:54325"
	ackRec := httptest.NewRecorder()
	mgr.handlePortalGreetingAck(ackRec, ackReq)
	if ackRec.Code != http.StatusOK {
		t.Fatalf("expected 200 after greeting ack, got %d", ackRec.Code)
	}
	if sc, gAfter := mgr.buildNftScript(now); gAfter != 0 {
		t.Fatalf("expected greeting rules cleared after Continue, got cnt=%d script=%s", gAfter, sc)
	}
}
