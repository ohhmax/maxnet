// MAXNET Router OS — audit_fixes_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"crypto/tls"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestWebSecurityHeadersAndUnknownAPI404(t *testing.T) {
	handler := buildUnifiedWebHandler()

	// HTTP response: no HSTS, security headers present, camera=(self) preserved, no restrictive script-src.
	reqHTTP := httptest.NewRequest(http.MethodGet, "http://10.0.0.1/api/status", nil)
	reqHTTP.Host = "10.0.0.1"
	recHTTP := httptest.NewRecorder()
	handler.ServeHTTP(recHTTP, reqHTTP)

	if recHTTP.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown /api/status, got %d body=%s", recHTTP.Code, recHTTP.Body.String())
	}
	var errBody map[string]string
	if err := json.Unmarshal(recHTTP.Body.Bytes(), &errBody); err != nil || errBody["status"] != "error" {
		t.Fatalf("expected JSON error body, got %q", recHTTP.Body.String())
	}
	if recHTTP.Header().Get("Strict-Transport-Security") != "" {
		t.Fatal("HSTS must not be emitted on plain HTTP")
	}
	if recHTTP.Header().Get("X-Frame-Options") != "DENY" ||
		recHTTP.Header().Get("X-Content-Type-Options") != "nosniff" ||
		recHTTP.Header().Get("Referrer-Policy") != "same-origin" ||
		!strings.Contains(recHTTP.Header().Get("Permissions-Policy"), "camera=(self)") {
		t.Fatalf("missing expected security headers: %+v", recHTTP.Header())
	}
	csp := recHTTP.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "frame-ancestors 'none'") || strings.Contains(csp, "script-src") {
		t.Fatalf("unexpected CSP %q", csp)
	}

	// HTTPS response: emits HSTS.
	reqHTTPS := httptest.NewRequest(http.MethodGet, "https://10.0.0.1/api/unknown", nil)
	reqHTTPS.Host = "10.0.0.1"
	reqHTTPS.TLS = &tls.ConnectionState{}
	recHTTPS := httptest.NewRecorder()
	handler.ServeHTTP(recHTTPS, reqHTTPS)
	if recHTTPS.Header().Get("Strict-Transport-Security") != "max-age=31536000" {
		t.Fatalf("expected HSTS header on HTTPS, got %q", recHTTPS.Header().Get("Strict-Transport-Security"))
	}
}

func TestGoAPICSRFGuard(t *testing.T) {
	okHandler := withGoAPICSRFGuard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// Cookie-auth cross-origin POST blocked.
	reqBad := httptest.NewRequest(http.MethodPost, "https://10.0.0.1/api/adblock", strings.NewReader(`{}`))
	reqBad.Host = "10.0.0.1"
	reqBad.AddCookie(&http.Cookie{Name: "maxnet_token", Value: "0123456789abcdef0123456789abcdef"})
	reqBad.Header.Set("Origin", "https://evil.example")
	recBad := httptest.NewRecorder()
	okHandler.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-origin cookie POST, got %d", recBad.Code)
	}

	// Bad Referer blocked.
	reqRef := httptest.NewRequest(http.MethodPost, "https://10.0.0.1/api/adblock", strings.NewReader(`{}`))
	reqRef.Host = "10.0.0.1"
	reqRef.AddCookie(&http.Cookie{Name: "maxnet_token", Value: "0123456789abcdef0123456789abcdef"})
	reqRef.Header.Set("Referer", "https://evil.example/attack")
	recRef := httptest.NewRecorder()
	okHandler.ServeHTTP(recRef, reqRef)
	if recRef.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-origin Referer POST, got %d", recRef.Code)
	}

	// Same-origin POST allowed.
	reqSame := httptest.NewRequest(http.MethodPost, "https://10.0.0.1/api/adblock", strings.NewReader(`{}`))
	reqSame.Host = "10.0.0.1"
	reqSame.Header.Set("Origin", "https://10.0.0.1")
	reqSame.Header.Set("Content-Type", "application/json")
	recSame := httptest.NewRecorder()
	okHandler.ServeHTTP(recSame, reqSame)
	if recSame.Code != http.StatusOK {
		t.Fatalf("expected 200 for same-origin POST, got %d", recSame.Code)
	}

	// Bearer-header POST allowed even with foreign Origin.
	reqBearer := httptest.NewRequest(http.MethodPost, "https://10.0.0.1/api/adblock", strings.NewReader(`{}`))
	reqBearer.Host = "10.0.0.1"
	reqBearer.Header.Set("Authorization", "Bearer 0123456789abcdef0123456789abcdef")
	reqBearer.Header.Set("Origin", "https://evil.example")
	recBearer := httptest.NewRecorder()
	okHandler.ServeHTTP(recBearer, reqBearer)
	if recBearer.Code != http.StatusOK {
		t.Fatalf("expected 200 for Bearer POST, got %d", recBearer.Code)
	}
}

func TestIsLoopbackRequestRejectsProxyAndCrossOrigin(t *testing.T) {
	okReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:7682/mesh/local/status", nil)
	okReq.RemoteAddr = "127.0.0.1:54321"
	okReq.Host = "127.0.0.1:7682"
	if !isLoopbackRequest(okReq) {
		t.Fatal("expected clean loopback request to be allowed")
	}

	for name, mod := range map[string]func(*http.Request){
		"x-real-ip":       func(r *http.Request) { r.Header.Set("X-Real-IP", "10.0.0.50") },
		"x-forwarded-for": func(r *http.Request) { r.Header.Set("X-Forwarded-For", "1.2.3.4") },
		"origin":          func(r *http.Request) { r.Header.Set("Origin", "http://evil.example") },
		"sec-fetch-site":  func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") },
		"bad-host":        func(r *http.Request) { r.Host = "evil.example" },
		"non-loopback-ip": func(r *http.Request) { r.RemoteAddr = "10.0.0.50:54321" },
	} {
		req := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:7682/mesh/local/status", nil)
		req.RemoteAddr = "127.0.0.1:54321"
		req.Host = "127.0.0.1:7682"
		mod(req)
		if isLoopbackRequest(req) {
			t.Fatalf("expected isLoopbackRequest to reject %s", name)
		}
	}
}

func TestTerminalPreUpgradeAuthAndBind(t *testing.T) {
	if termWSPort != "127.0.0.1:7681" {
		t.Fatalf("expected loopback-only terminal port, got %q", termWSPort)
	}
	req := httptest.NewRequest(http.MethodGet, "https://10.0.0.1/ws/terminal", nil)
	req.Host = "10.0.0.1"
	req.Header.Set("Upgrade", "websocket")
	req.Header.Set("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")
	rec := httptest.NewRecorder()
	handleTerminalWebSocket(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 before 101 upgrade when unauthenticated, got %d", rec.Code)
	}
}

func TestShareOpaqueSessionCookieAndRealIPRateLimit(t *testing.T) {
	origFile := publicSharesFile
	dir := t.TempDir()
	publicSharesFile = filepath.Join(dir, "shares.json")
	defer func() { publicSharesFile = origFile }()

	targetFile := filepath.Join(dir, "secret.txt")
	if err := os.WriteFile(targetFile, []byte("topsecret"), 0o600); err != nil {
		t.Fatal(err)
	}
	tok := "sharetok1234567890"
	pinHash := hashSharePin(tok, "4321")
	shareMu.Lock()
	_ = savePublicSharesLocked([]storedShareEntry{{
		publicShareEntry: publicShareEntry{
			Token:     tok,
			RootPath:  dir,
			RelPath:   "secret.txt",
			Name:      "secret.txt",
			Size:      9,
			CreatedAt: time.Now().UnixMilli(),
			HasPin:    true,
		},
		PinHash: pinHash,
	}})
	shareMu.Unlock()

	// Unlock via POST over proxied HTTPS.
	postReq := httptest.NewRequest(http.MethodPost, "http://127.0.0.1/s/"+tok+"/secret.txt", strings.NewReader("pin=4321"))
	postReq.RemoteAddr = "127.0.0.1:44444"
	postReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	postReq.Header.Set("X-Real-IP", "10.0.0.77")
	postReq.Header.Set("X-Forwarded-Proto", "https")
	postRec := httptest.NewRecorder()
	handlePublicShareDownload(postRec, postReq)
	if postRec.Code != http.StatusSeeOther {
		t.Fatalf("expected 303 redirect after PIN unlock, got %d", postRec.Code)
	}
	cookies := postRec.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("expected 1 session cookie, got %d", len(cookies))
	}
	ck := cookies[0]
	if ck.Value == pinHash {
		t.Fatal("cookie must NOT contain raw PinHash")
	}
	if !ck.HttpOnly || !ck.Secure || ck.SameSite != http.SameSiteLaxMode {
		t.Fatalf("unexpected cookie attributes: %+v", ck)
	}

	// Pass-the-hash using raw PinHash must be rejected.
	pthReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1/s/"+tok+"/secret.txt", nil)
	pthReq.AddCookie(&http.Cookie{Name: ck.Name, Value: pinHash})
	pthRec := httptest.NewRecorder()
	handlePublicShareDownload(pthRec, pthReq)
	if pthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected raw PinHash cookie to be rejected with 401, got %d", pthRec.Code)
	}

	// Opaque session cookie works.
	okReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1/s/"+tok+"/secret.txt", nil)
	okReq.AddCookie(ck)
	okRec := httptest.NewRecorder()
	handlePublicShareDownload(okRec, okReq)
	if okRec.Code != http.StatusOK || okRec.Body.String() != "topsecret" {
		t.Fatalf("expected opaque cookie download success, got %d %q", okRec.Code, okRec.Body.String())
	}

	// Distinct proxied clients must not collide in the same rate-limit bucket.
	rA := httptest.NewRequest(http.MethodPost, "http://127.0.0.1/s/"+tok+"/secret.txt", nil)
	rA.RemoteAddr = "127.0.0.1:40001"
	rA.Header.Set("X-Real-IP", "10.0.0.10")
	rB := httptest.NewRequest(http.MethodPost, "http://127.0.0.1/s/"+tok+"/secret.txt", nil)
	rB.RemoteAddr = "127.0.0.1:40002"
	rB.Header.Set("X-Real-IP", "10.0.0.20")
	if shareClientIPKey(rA, tok) == shareClientIPKey(rB, tok) {
		t.Fatal("expected distinct loopback-proxied X-Real-IPs to use separate rate-limit keys")
	}
}

func TestAutoBondKeyProofAndIPv6Helpers(t *testing.T) {
	secret := "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	proof := computeAutoBondKeyProof(secret, "nonce1", "aa:bb:cc:dd:ee:01", "aa:bb:cc:dd:ee:02")
	if !verifyAutoBondKeyProof(secret, "nonce1", "aa:bb:cc:dd:ee:01", "aa:bb:cc:dd:ee:02", proof) {
		t.Fatal("expected valid key proof to verify")
	}
	if verifyAutoBondKeyProof(secret, "nonce2", "aa:bb:cc:dd:ee:01", "aa:bb:cc:dd:ee:02", proof) {
		t.Fatal("expected mismatched nonce to fail key proof")
	}
	if isUsableIPv6NeighState("INCOMPLETE") || isUsableIPv6NeighState("FAILED") || isUsableIPv6NeighState("") {
		t.Fatal("expected INCOMPLETE/FAILED/empty IPv6 neighbor states filtered out")
	}
	if !isUsableIPv6NeighState("REACHABLE") || !isUsableIPv6NeighState("STALE") {
		t.Fatal("expected REACHABLE/STALE states to be usable")
	}
	if !isUSBTetherIfaceName("usb0") || !isUSBTetherIfaceName("ncm0") || !isUSBTetherIfaceName("rndis0") || isUSBTetherIfaceName("eth0") {
		t.Fatal("unexpected isUSBTetherIfaceName classification")
	}
}
