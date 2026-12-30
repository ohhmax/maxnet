// MAXNET Router OS — api_activity_test
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestAPIActivityCapRedactionAndAuth(t *testing.T) {
	apiActivityMu.Lock()
	origEvents := apiActivityEvents
	origBytes := apiActivityBytes
	apiActivityEvents = nil
	apiActivityBytes = 0
	apiActivityMu.Unlock()
	origEnabled := apiActivityEnabled.Load()
	apiActivityEnabled.Store(true)
	t.Cleanup(func() {
		apiActivityMu.Lock()
		apiActivityEvents = origEvents
		apiActivityBytes = origBytes
		apiActivityMu.Unlock()
		apiActivityEnabled.Store(origEnabled)
	})

	red := redactQueryString("action=save&token=secret123&password=abc&api_key=xyz&page=2")
	if strings.Contains(red, "secret123") || strings.Contains(red, "abc") || strings.Contains(red, "xyz") {
		t.Fatalf("expected secrets redacted, got %q", red)
	}
	if !strings.Contains(red, "action=save") || !strings.Contains(red, "page=2") || !strings.Contains(red, "token=[REDACTED]") {
		t.Fatalf("unexpected redacted query %q", red)
	}

	// Enforce hard entry & byte cap.
	for i := 0; i < 450; i++ {
		recordAPIActivityEvent(apiActivityEvent{
			TS:     time.Now().UnixMilli(),
			IP:     "10.0.0.50",
			Method: "GET",
			Path:   "/cgi-bin/clients",
			Query:  "action=list",
			Status: 200,
			Auth:   "guest",
			Kind:   "cgi",
			UA:     strings.Repeat("x", 70),
		})
	}
	apiActivityMu.Lock()
	cnt := len(apiActivityEvents)
	used := apiActivityBytes
	apiActivityMu.Unlock()
	if cnt > apiActivityMaxEntries || used > apiActivityMaxBytes {
		t.Fatalf("RAM cap exceeded: entries=%d bytes=%d", cnt, used)
	}

	// Unauthenticated request to /api/sessions/activity must return 401.
	mux := http.NewServeMux()
	registerSessionActivityRoutes(mux)
	reqUnauth := httptest.NewRequest(http.MethodGet, "http://10.0.0.1/api/sessions/activity", nil)
	recUnauth := httptest.NewRecorder()
	mux.ServeHTTP(recUnauth, reqUnauth)
	if recUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauth, got %d", recUnauth.Code)
	}

	// Create valid temp session to verify response shape.
	tok := "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	_ = os.MkdirAll("/tmp/sessions", 0700)
	sessPath := filepath.Join("/tmp/sessions", tok)
	body := `{"user":"root","created":` + jsonInt(time.Now().Unix()) + `,"last_active":` + jsonInt(time.Now().Unix()) + `}`
	if err := os.WriteFile(sessPath, []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Remove(sessPath) })

	reqOK := httptest.NewRequest(http.MethodGet, "http://10.0.0.1/api/sessions/activity?hide_polls=0", nil)
	reqOK.Header.Set("Authorization", "Bearer "+tok)
	recOK := httptest.NewRecorder()
	mux.ServeHTTP(recOK, reqOK)
	if recOK.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d body=%s", recOK.Code, recOK.Body.String())
	}
	var resp map[string]interface{}
	if err := json.Unmarshal(recOK.Body.Bytes(), &resp); err != nil || resp["ram_only"] != true || resp["flash_bytes"] != float64(0) {
		t.Fatalf("unexpected activity payload: %s", recOK.Body.String())
	}
}

func jsonInt(v int64) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func TestCgiBinReturns403AndNotFoundUsesErrorPage(t *testing.T) {
	handler := buildUnifiedWebHandler()

	reqDir := httptest.NewRequest(http.MethodGet, "https://10.0.0.1/cgi-bin/", nil)
	reqDir.Host = "10.0.0.1"
	reqDir.Header.Set("Accept", "text/html")
	recDir := httptest.NewRecorder()
	handler.ServeHTTP(recDir, reqDir)
	if recDir.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for /cgi-bin/, got %d", recDir.Code)
	}

	reqMiss := httptest.NewRequest(http.MethodGet, "https://10.0.0.1/does-not-exist", nil)
	reqMiss.Host = "10.0.0.1"
	reqMiss.Header.Set("Accept", "text/html")
	recMiss := httptest.NewRecorder()
	handler.ServeHTTP(recMiss, reqMiss)
	if recMiss.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for /does-not-exist, got %d", recMiss.Code)
	}
}
