// MAXNET Router OS — authz_matrix_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestRound4StorageAuthorizationMatrix(t *testing.T) {
	origValidator := streamTokenValidator
	defer func() { streamTokenValidator = origValidator }()
	const adminTok = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	streamTokenValidator = func(tok string) bool { return tok == adminTok }

	mux := buildStorageProxyMux()

	routes := []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodGet, "/files/drives", ""},
		{http.MethodPost, "/files/disk/rename", `{"device":"sda1","label":"x"}`},
		{http.MethodPost, "/files/disk/format", `{"device":"sda1","fs_type":"ext4","label":"x","confirm":"YES"}`},
		{http.MethodPost, "/files/disk/eject", `{"device":"sda1"}`},
		{http.MethodPost, "/files/disk/mount", `{"device":"sda1"}`},
		{http.MethodGet, "/files/trash/list", ""},
		{http.MethodPost, "/files/trash/move", `{"paths":["/a"]}`},
		{http.MethodPost, "/files/trash/restore", `{"ids":["x"]}`},
		{http.MethodPost, "/files/trash/purge", `{"ids":["x"]}`},
		{http.MethodGet, "/files/share", ""},
		{http.MethodPost, "/files/share", `{"path":"/a"}`},
		{http.MethodDelete, "/files/share?token=deadbeef", ""},
		{http.MethodGet, "/files/info?path=/a", ""},
		{http.MethodGet, "/files/hash?path=/a", ""},
		{http.MethodGet, "/files/stream?path=/a", ""},
		{http.MethodPost, "/files/transfer", `{"op":"copy","items":["/a"],"dest":"/b"}`},
	}

	// 1. Unauthenticated clients must be rejected (401/403) on every privileged storage endpoint.
	for _, rt := range routes {
		req := httptest.NewRequest(rt.method, "http://10.0.0.1:5000"+rt.path, strings.NewReader(rt.body))
		req.RemoteAddr = "10.0.0.50:40001"
		req.Host = "10.0.0.1:5000"
		req.Header.Set("Origin", "http://10.0.0.1:5000")
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized && rec.Code != http.StatusForbidden {
			t.Fatalf("unauth %s %s expected 401/403, got %d (%s)", rt.method, rt.path, rec.Code, rec.Body.String())
		}
	}

	// 2. Guest / read-only files session cannot access admin-only disk routes or delete/trash-purge routes.
	filesSessionMu.Lock()
	origSessions := filesSessions
	filesSessions = map[string]time.Time{}
	filesSessionMu.Unlock()
	defer func() {
		filesSessionMu.Lock()
		filesSessions = origSessions
		filesSessionMu.Unlock()
	}()
	fsid := issueFilesSession()
	adminOnlyDiskRoutes := []string{
		"/files/disk/rename",
		"/files/disk/format",
		"/files/disk/eject",
		"/files/disk/mount",
	}
	for _, p := range adminOnlyDiskRoutes {
		req := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:5000"+p, strings.NewReader(`{"device":"sda1"}`))
		req.RemoteAddr = "10.0.0.50:40002"
		req.Host = "10.0.0.1:5000"
		req.Header.Set("Origin", "http://10.0.0.1:5000")
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: "maxnet_files_session", Value: fsid})
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized && rec.Code != http.StatusForbidden {
			t.Fatalf("files-session %s expected 401/403, got %d", p, rec.Code)
		}
	}

	// 3. Cross-origin mutating requests must be blocked even with a valid admin token cookie.
	for _, p := range []string{"/files/disk/rename", "/files/trash/move", "/files/trash/purge", "/files/share", "/files/transfer"} {
		req := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:5000"+p, strings.NewReader(`{}`))
		req.RemoteAddr = "10.0.0.50:40003"
		req.Host = "10.0.0.1:5000"
		req.Header.Set("Origin", "https://evil.example")
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(&http.Cookie{Name: "maxnet_token", Value: adminTok})
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("cross-origin %s expected 403, got %d", p, rec.Code)
		}
	}

	// 4. WebSocket endpoints must reject unauthenticated clients and cross-origin upgrades.
	webMux := buildUnifiedWebMux()
	for _, wsPath := range []string{"/ws", "/ws/terminal"} {
		req := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682"+wsPath, nil)
		req.RemoteAddr = "10.0.0.50:40004"
		req.Host = "10.0.0.1:7682"
		req.Header.Set("Connection", "Upgrade")
		req.Header.Set("Upgrade", "websocket")
		req.Header.Set("Origin", "https://evil.example")
		rec := httptest.NewRecorder()
		webMux.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized && rec.Code != http.StatusForbidden {
			t.Fatalf("unauth/cross-origin %s expected 401/403, got %d", wsPath, rec.Code)
		}
	}
}

func TestRound4BenchNodeRunBlocksUnpairedPeer(t *testing.T) {
	// Create a temporary valid session file in /tmp/sessions and remove it on exit.
	var rb [16]byte
	if _, err := rand.Read(rb[:]); err != nil {
		t.Fatal(err)
	}
	tok := hex.EncodeToString(rb[:])
	sessDir := "/tmp/sessions"
	if err := os.MkdirAll(sessDir, 0700); err != nil {
		t.Fatal(err)
	}
	sessPath := filepath.Join(sessDir, tok)
	body := fmt.Sprintf(`{"user":"root","created":%d,"last_active":%d}`, time.Now().Unix(), time.Now().Unix())
	if err := os.WriteFile(sessPath, []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Remove(sessPath) })

	// Unauthenticated request must fail 401.
	reqUnauth := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:7682/api/bench/node_run", strings.NewReader(`{"target_ip":"10.0.0.99","mode":"quick"}`))
	recUnauth := httptest.NewRecorder()
	handleBenchNodeRun(recUnauth, reqUnauth)
	if recUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauth bench node_run, got %d", recUnauth.Code)
	}

	// Authenticated request targeting an unpaired RFC1918 IP must fail 403 and never hit network.
	origAllow := isAllowedBenchPeerIPFn
	defer func() { isAllowedBenchPeerIPFn = origAllow }()
	var called atomic.Bool
	isAllowedBenchPeerIPFn = func(ip string) bool {
		called.Store(true)
		return false
	}

	req := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:7682/api/bench/node_run", strings.NewReader(`{"target_ip":"10.0.0.99","mode":"quick"}`))
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	handleBenchNodeRun(rec, req)
	if !called.Load() {
		t.Fatal("expected isAllowedBenchPeerIPFn to be invoked")
	}
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for unpaired peer IP, got %d (%s)", rec.Code, rec.Body.String())
	}
}

func TestRound4CSRFGuardSameOriginFormAllowed(t *testing.T) {
	inner := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	h := withGoAPICSRFGuard(inner)

	// Same-origin multipart POST with cookie must NOT return 415.
	reqOK := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:7682/api/test", strings.NewReader("x=1"))
	reqOK.Host = "10.0.0.1:7682"
	reqOK.Header.Set("Origin", "http://10.0.0.1:7682")
	reqOK.Header.Set("Content-Type", "multipart/form-data; boundary=abc")
	reqOK.AddCookie(&http.Cookie{Name: "maxnet_token", Value: strings.Repeat("a", 32)})
	recOK := httptest.NewRecorder()
	h.ServeHTTP(recOK, reqOK)
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected verified same-origin multipart POST 200, got %d", recOK.Code)
	}

	// Missing Origin/Referer form POST with cookie must still return 415.
	reqForm := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:7682/api/test", strings.NewReader("x=1"))
	reqForm.Host = "10.0.0.1:7682"
	reqForm.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	reqForm.AddCookie(&http.Cookie{Name: "maxnet_token", Value: strings.Repeat("a", 32)})
	recForm := httptest.NewRecorder()
	h.ServeHTTP(recForm, reqForm)
	if recForm.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("expected 415 for unverified form POST with cookie, got %d", recForm.Code)
	}

	// Cross-origin Origin must return 403.
	reqCross := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:7682/api/test", strings.NewReader(`{}`))
	reqCross.Host = "10.0.0.1:7682"
	reqCross.Header.Set("Origin", "https://attacker.example")
	reqCross.Header.Set("Content-Type", "application/json")
	reqCross.AddCookie(&http.Cookie{Name: "maxnet_token", Value: strings.Repeat("a", 32)})
	recCross := httptest.NewRecorder()
	h.ServeHTTP(recCross, reqCross)
	if recCross.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-origin Origin, got %d", recCross.Code)
	}

	// Cross-site Sec-Fetch-Site must return 403.
	reqSFS := httptest.NewRequest(http.MethodPost, "http://10.0.0.1:7682/api/test", strings.NewReader(`{}`))
	reqSFS.Host = "10.0.0.1:7682"
	reqSFS.Header.Set("Sec-Fetch-Site", "cross-site")
	reqSFS.Header.Set("Content-Type", "application/json")
	reqSFS.AddCookie(&http.Cookie{Name: "maxnet_token", Value: strings.Repeat("a", 32)})
	recSFS := httptest.NewRecorder()
	h.ServeHTTP(recSFS, reqSFS)
	if recSFS.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-site Sec-Fetch-Site, got %d", recSFS.Code)
	}
}

func TestRound4SanitizeStorageNextPath(t *testing.T) {
	bad := []string{
		"",
		"http://evil.example",
		"//evil.example",
		`/\evil.example`,
		"/%5cevil",
		"/%5Cevil",
		"/foo\r\nSet-Cookie: a=b",
		"/foo%0d%0abar",
		"/foo%09bar",
		"/foo\x00bar",
		"/foo\x7fbar",
	}
	for _, in := range bad {
		if got := sanitizeStorageNextPath(in); got != "/" {
			t.Fatalf("expected sanitizeStorageNextPath(%q) == '/', got %q", in, got)
		}
	}
	for _, ok := range []string{"/", "/usb1/movies", "/a/b?c=1"} {
		if got := sanitizeStorageNextPath(ok); got != ok {
			t.Fatalf("expected sanitizeStorageNextPath(%q) == %q, got %q", ok, ok, got)
		}
	}
}

func TestRound4DirectBlockedPageCustomHTMLSandboxCSP(t *testing.T) {
	mgr := &daypartManager{
		cfg: daypartConfig{
			Enabled: true,
			Templates: []daypartTemplate{
				{
					ID:            "t1",
					Name:          "Custom",
					Enabled:       true,
					Mode:          "block_window",
					BlockInternet: true,
					AllDay:        true,
					Days:          []int{1, 2, 3, 4, 5, 6, 7},
					Devices:       []daypartDevice{{MAC: "aa:bb:cc:dd:ee:01", IP: "10.0.0.77", Name: "TestDev"}},
					CustomHTML:    "<html><script>alert(1)</script></html>",
				},
			},
		},
		neighCache: map[string]neighEntry{"10.0.0.77": {ip: "10.0.0.77", mac: "aa:bb:cc:dd:ee:01", name: "TestDev"}},
		macToIP:    map[string]string{"aa:bb:cc:dd:ee:01": "10.0.0.77"},
		nowFn:      func() time.Time { return time.Date(2026, 12, 27, 12, 0, 0, 0, time.UTC) },
	}
	req := httptest.NewRequest(http.MethodGet, "http://10.0.0.1/blocked", nil)
	req.RemoteAddr = "10.0.0.77:55555"
	rec := httptest.NewRecorder()
	mgr.handleDirectBlockedPage(rec, req)
	csp := rec.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "sandbox allow-scripts") {
		t.Fatalf("expected sandbox allow-scripts CSP for CustomHTML, got %q", csp)
	}
}

func TestRound4MeshChallengePerIPRateLimit(t *testing.T) {
	origMux := http.DefaultServeMux
	http.DefaultServeMux = http.NewServeMux()
	defer func() { http.DefaultServeMux = origMux }()
	registerMeshHandlers()

	var got429 bool
	for i := 0; i < 20; i++ {
		req := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/mesh/challenge", nil)
		req.RemoteAddr = "10.0.0.88:50000"
		rec := httptest.NewRecorder()
		http.DefaultServeMux.ServeHTTP(rec, req)
		if rec.Code == http.StatusTooManyRequests {
			got429 = true
			break
		}
	}
	if !got429 {
		t.Fatal("expected noisy IP to hit per-IP /mesh/challenge rate limit")
	}

	// Second legitimate LAN IP must still receive a challenge.
	req2 := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/mesh/challenge", nil)
	req2.RemoteAddr = "10.0.0.89:50001"
	rec2 := httptest.NewRecorder()
	http.DefaultServeMux.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("expected clean LAN IP to succeed with 200, got %d (%s)", rec2.Code, rec2.Body.String())
	}
	var payload map[string]interface{}
	if err := json.NewDecoder(bytes.NewReader(rec2.Body.Bytes())).Decode(&payload); err != nil {
		t.Fatal(err)
	}
	if payload["nonce"] == "" {
		t.Fatal("expected non-empty nonce")
	}
}

func TestRound4ConcurrentMuxNoDeadlock(t *testing.T) {
	origValidator := streamTokenValidator
	defer func() { streamTokenValidator = origValidator }()
	streamTokenValidator = func(tok string) bool { return false }

	webMux := withGoAPICSRFGuard(buildUnifiedWebMux())
	storageMux := buildStorageProxyMux()

	var wg sync.WaitGroup
	for g := 0; g < 16; g++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for i := 0; i < 20; i++ {
				r1 := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/api/bench/status", nil)
				r1.RemoteAddr = fmt.Sprintf("10.0.0.%d:40000", 20+id)
				webMux.ServeHTTP(httptest.NewRecorder(), r1)

				r2 := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:5000/files/drives", nil)
				r2.RemoteAddr = fmt.Sprintf("10.0.0.%d:40001", 20+id)
				storageMux.ServeHTTP(httptest.NewRecorder(), r2)
			}
		}(g)
	}
	done := make(chan struct{})
	go func() {
		wg.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("concurrent mux requests deadlocked")
	}
}
