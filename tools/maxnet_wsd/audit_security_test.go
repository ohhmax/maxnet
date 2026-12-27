// MAXNET Router OS — audit_security_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bytes"
	"crypto/tls"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestAuditOriginSchemeEnforcement(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "https://10.0.0.1:7682/api/test", nil)
	req.Host = "10.0.0.1:7682"
	req.TLS = &tls.ConnectionState{}
	if isTrustedStorageOrigin(req, "http://10.0.0.1:7682") {
		t.Fatal("expected http origin to be rejected on TLS request")
	}
	if !isTrustedStorageOrigin(req, "https://10.0.0.1:7682") {
		t.Fatal("expected matching https origin to be allowed on TLS request")
	}
}

func TestAuditPrivateRequestClientProxyHeaders(t *testing.T) {
	for _, hdr := range []string{"CF-Connecting-IP", "Forwarded", "True-Client-IP"} {
		req := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:5000/", nil)
		req.RemoteAddr = "127.0.0.1:54321"
		req.Header.Set(hdr, "203.0.113.10")
		if isPrivateRequestClient(req) {
			t.Fatalf("expected loopback request with %s header to be rejected as non-private", hdr)
		}
	}
}

func TestAuditCleanTSVField(t *testing.T) {
	in := "phone\t10.0.0.99\tevil\r\nline\x00"
	out := cleanTSVField(in)
	if strings.ContainsAny(out, "\t\r\n\x00") {
		t.Fatalf("cleanTSVField left control/delimiter chars: %q", out)
	}
}

func TestAuditProbeHTTPTitleNoRedirectSSRF(t *testing.T) {
	var hitSecret atomic.Bool
	secretSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hitSecret.Store(true)
		_, _ = w.Write([]byte("<title>SECRET_LOCAL</title>"))
	}))
	defer secretSrv.Close()

	redirSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, secretSrv.URL, http.StatusFound)
	}))
	defer redirSrv.Close()

	hostPort := strings.TrimPrefix(redirSrv.URL, "http://")
	title := probeHTTPTitle(hostPort, 2*time.Second)
	if hitSecret.Load() {
		t.Fatal("probeHTTPTitle followed HTTP redirect to secret loopback endpoint")
	}
	if title != "" {
		t.Fatalf("expected empty title on 302 redirect, got %q", title)
	}
}

func TestAuditPeerBenchAuthAndLinkLocalReject(t *testing.T) {
	reqLL := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/bench/peer/ping", nil)
	reqLL.RemoteAddr = "169.254.10.20:12345"
	if peerBenchAllowed(reqLL) {
		t.Fatal("expected IPv4 link-local peer to be denied")
	}
	reqLANNoAuth := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:7682/bench/peer/ping", nil)
	reqLANNoAuth.RemoteAddr = "10.0.0.55:12345"
	if peerBenchAllowed(reqLANNoAuth) {
		t.Fatal("expected unauthenticated LAN peer without mesh secret or session to be denied")
	}
}

func TestAuditAutoBondEmptyOldIPFailsClosed(t *testing.T) {
	if isAuthorizedAutoBondReplacement("aa:bb:cc:dd:ee:ff", "11:22:33:44:55:66", "") {
		t.Fatal("expected replacement with empty oldCtrlIP to fail closed")
	}
}

func TestAuditRateLimitEvictsOldestAtCap(t *testing.T) {
	sharePinMu.Lock()
	origPin := sharePinAttempts
	sharePinAttempts = make(map[string]*sharePinAttemptState)
	base := time.Now().Add(-10 * time.Second)
	for i := 0; i < 512; i++ {
		sharePinAttempts["k"+string(rune('a'+(i%26)))+http.StatusText(200)+string(rune(i))] = &sharePinAttemptState{
			WindowStart: base.Add(time.Duration(i) * time.Millisecond),
			Failures:    1,
		}
	}
	sharePinMu.Unlock()
	defer func() {
		sharePinMu.Lock()
		sharePinAttempts = origPin
		sharePinMu.Unlock()
	}()

	req := httptest.NewRequest(http.MethodGet, "http://10.0.0.1:5000/s/tok", nil)
	req.RemoteAddr = "10.0.0.200:5555"
	recordSharePinFailure(req, "tok")

	sharePinMu.Lock()
	n := len(sharePinAttempts)
	_, tracked := sharePinAttempts[shareClientIPKey(req, "tok")]
	sharePinMu.Unlock()
	if n > 512 || !tracked {
		t.Fatalf("expected cap<=512 and new key tracked, got len=%d tracked=%v", n, tracked)
	}
}

func TestAuditTLSRateLimitNoDeadlockAtCap(t *testing.T) {
	var buf bytes.Buffer
	w := &tlsRateLimitLogWriter{
		out:      &buf,
		window:   10 * time.Minute,
		lastSeen: make(map[string]time.Time),
	}
	for i := 0; i < 600; i++ {
		msg := fmt.Sprintf("http: TLS handshake error from 10.0.%d.%d:12345: remote error: tls: unknown certificate\n", i/256, i%256)
		if _, err := w.Write([]byte(msg)); err != nil {
			t.Fatalf("unexpected write error: %v", err)
		}
	}
}

func TestAuditHubTryReserveAtomicCap(t *testing.T) {
	h := &Hub{clients: make(map[*WSClient]bool)}
	var reserved []*WSClient
	for i := 0; i < 40; i++ {
		c, ok := h.TryReserve(32)
		if ok {
			reserved = append(reserved, c)
		}
	}
	if len(reserved) != 32 {
		t.Fatalf("expected exactly 32 reserved clients, got %d", len(reserved))
	}
	h.Remove(reserved[0])
	if _, ok := h.TryReserve(32); !ok {
		t.Fatal("expected reservation to succeed after removing one client")
	}
}
