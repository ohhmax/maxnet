// MAXNET Router OS — api_activity
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	apiActivityConfigFile = "/etc/maxnet_api_audit.json"
	apiActivityMaxEntries = 300
	apiActivityMaxBytes   = 65536 // Hard 64 KB RAM cap; zero flash writes during logging.
)

type apiActivityEvent struct {
	TS       int64  `json:"ts"`
	IP       string `json:"ip"`
	Method   string `json:"method"`
	Path     string `json:"path"`
	Query    string `json:"query,omitempty"`
	Status   int    `json:"status"`
	BytesIn  int64  `json:"bytes_in"`
	BytesOut int64  `json:"bytes_out"`
	DurMs    int64  `json:"dur_ms"`
	Auth     string `json:"auth"`
	Kind     string `json:"kind"`
	UA       string `json:"ua,omitempty"`
	sizeEst  int
}

type apiActivityIPStat struct {
	IP        string   `json:"ip"`
	Count     int      `json:"count"`
	BytesIn   int64    `json:"bytes_in"`
	BytesOut  int64    `json:"bytes_out"`
	LastTS    int64    `json:"last_ts"`
	AuthHits  int      `json:"auth_hits"`
	GuestHits int      `json:"guest_hits"`
	ErrorHits int      `json:"error_hits"`
	TopPaths  []string `json:"top_paths"`
}

var (
	apiActivityMu      sync.Mutex
	apiActivityEvents  []apiActivityEvent
	apiActivityBytes   int
	apiActivityEnabled atomic.Bool
	apiActivityInit    sync.Once
)

func initAPIActivityConfig() {
	apiActivityInit.Do(func() {
		enabled := false
		if raw, err := os.ReadFile(apiActivityConfigFile); err == nil {
			var doc struct {
				Enabled *bool `json:"enabled"`
			}
			if json.Unmarshal(raw, &doc) == nil && doc.Enabled != nil {
				enabled = *doc.Enabled
			}
		}
		apiActivityEnabled.Store(enabled)
	})
}

func setAPIActivityEnabled(enabled bool) error {
	initAPIActivityConfig()
	apiActivityEnabled.Store(enabled)
	body, err := json.Marshal(map[string]bool{"enabled": enabled})
	if err != nil {
		return err
	}
	tmp := apiActivityConfigFile + ".tmp"
	if err := os.WriteFile(tmp, append(body, '\n'), 0600); err != nil {
		return err
	}
	return os.Rename(tmp, apiActivityConfigFile)
}

func isSensitiveQueryKey(k string) bool {
	kl := strings.ToLower(strings.TrimSpace(k))
	switch kl {
	case "token", "t", "session", "auth", "auth_token", "target_token", "token_id", "target_id",
		"pass", "passwd", "password", "old_pass", "new_pass", "key", "apikey", "api_key",
		"secret", "psk", "authkey", "auth_key", "chat_id", "cookie", "uuid", "bot_token",
		"webhook", "webhook_url", "topic_url", "private_key", "preshared_key", "signature",
		"sig", "nonce", "payload", "code", "fp":
		return true
	}
	return strings.Contains(kl, "pass") || strings.Contains(kl, "secret") || strings.Contains(kl, "token") || strings.Contains(kl, "key")
}

func redactQueryString(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	vals, err := url.ParseQuery(raw)
	if err != nil {
		if len(raw) > 120 {
			return raw[:120]
		}
		return raw
	}
	keys := make([]string, 0, len(vals))
	for k := range vals {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, k := range keys {
		if isSensitiveQueryKey(k) {
			parts = append(parts, k+"=[REDACTED]")
			continue
		}
		v := ""
		if len(vals[k]) > 0 {
			v = vals[k][0]
		}
		if len(v) > 48 {
			v = v[:48] + "..."
		}
		parts = append(parts, k+"="+v)
	}
	out := strings.Join(parts, "&")
	if len(out) > 160 {
		out = out[:160] + "..."
	}
	return out
}

func shortSessionAuthTag(r *http.Request) string {
	tok := strings.TrimSpace(extractAuthTokenFromRequest(r))
	if tok != "" && isTokenValid(tok) {
		sum := sha256.Sum256([]byte(tok))
		return "sess:" + hex.EncodeToString(sum[:])[:8]
	}
	if strings.TrimSpace(r.Header.Get("X-Maxnet-Internal")) != "" {
		return "internal"
	}
	if strings.HasPrefix(r.URL.Path, "/mesh/") && strings.TrimSpace(r.Header.Get("X-Maxnet-Peer-Id")) != "" {
		return "peer:" + strings.ToLower(strings.TrimSpace(r.Header.Get("X-Maxnet-Peer-Id")))[:minInt(8, len(strings.TrimSpace(r.Header.Get("X-Maxnet-Peer-Id"))))]
	}
	return "guest"
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func classifyAPIActivityKind(p string, status int) string {
	if strings.HasPrefix(p, "/cgi-bin/auth") {
		return "auth"
	}
	if strings.HasPrefix(p, "/cgi-bin/") || p == "/cgi-bin" {
		return "cgi"
	}
	if strings.HasPrefix(p, "/api/") {
		return "api"
	}
	if strings.HasPrefix(p, "/mesh/") {
		return "mesh"
	}
	if strings.HasPrefix(p, "/ws") {
		return "ws"
	}
	if strings.HasPrefix(p, "/files/") || strings.HasPrefix(p, "/s/") {
		return "files"
	}
	if status >= 400 {
		return "error"
	}
	return "page"
}

func isAPIActivitySkipPath(p string) bool {
	if p == "/api/sessions/activity" || p == "/favicon.ico" || p == "/favicon.svg" || p == "/icons.svg" {
		return true
	}
	return strings.HasPrefix(p, "/assets/")
}

func isAPIActivityPollPath(p, q string) bool {
	switch p {
	case "/cgi-bin/status", "/api/observatory/live", "/api/bench/telemetry":
		return true
	case "/cgi-bin/home_view":
		return true
	case "/cgi-bin/clients":
		return strings.Contains(q, "action=list") || strings.Contains(q, "action=check")
	}
	return false
}

type activityResponseWriter struct {
	http.ResponseWriter
	status int
	bytes  int64
}

func (w *activityResponseWriter) WriteHeader(code int) {
	if w.status == 0 {
		w.status = code
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *activityResponseWriter) Write(p []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	n, err := w.ResponseWriter.Write(p)
	w.bytes += int64(n)
	return n, err
}

func (w *activityResponseWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (w *activityResponseWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	hj, ok := w.ResponseWriter.(http.Hijacker)
	if !ok {
		return nil, nil, http.ErrNotSupported
	}
	return hj.Hijack()
}

func (w *activityResponseWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

func recordAPIActivityEvent(ev apiActivityEvent) {
	initAPIActivityConfig()
	if !apiActivityEnabled.Load() {
		return
	}
	if len(ev.Path) > 120 {
		ev.Path = ev.Path[:120]
	}
	if len(ev.UA) > 80 {
		ev.UA = ev.UA[:80]
	}
	if ev.BytesIn < 0 {
		ev.BytesIn = 0
	}
	if ev.BytesOut < 0 {
		ev.BytesOut = 0
	}
	// Estimate serialized JSON byte footprint so RAM usage strictly stays <= 64 KB.
	ev.sizeEst = 110 + len(ev.IP) + len(ev.Method) + len(ev.Path) + len(ev.Query) + len(ev.Auth) + len(ev.Kind) + len(ev.UA)

	apiActivityMu.Lock()
	apiActivityEvents = append(apiActivityEvents, ev)
	apiActivityBytes += ev.sizeEst
	for len(apiActivityEvents) > apiActivityMaxEntries || apiActivityBytes > apiActivityMaxBytes {
		if len(apiActivityEvents) == 0 {
			apiActivityBytes = 0
			break
		}
		apiActivityBytes -= apiActivityEvents[0].sizeEst
		if apiActivityBytes < 0 {
			apiActivityBytes = 0
		}
		apiActivityEvents = apiActivityEvents[1:]
	}
	apiActivityMu.Unlock()
}

func withAPIActivityTracker(next http.Handler) http.Handler {
	initAPIActivityConfig()
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !apiActivityEnabled.Load() || isAPIActivitySkipPath(r.URL.Path) {
			next.ServeHTTP(w, r)
			return
		}
		start := time.Now()
		rw := &activityResponseWriter{ResponseWriter: w}
		authTag := shortSessionAuthTag(r)
		next.ServeHTTP(rw, r)
		st := rw.status
		if st == 0 {
			st = http.StatusOK
		}
		ip := clientHostOnly(r.RemoteAddr)
		if ip == "" {
			ip = "unknown"
		}
		recordAPIActivityEvent(apiActivityEvent{
			TS:       start.UnixMilli(),
			IP:       ip,
			Method:   r.Method,
			Path:     r.URL.Path,
			Query:    redactQueryString(r.URL.RawQuery),
			Status:   st,
			BytesIn:  r.ContentLength,
			BytesOut: rw.bytes,
			DurMs:    time.Since(start).Milliseconds(),
			Auth:     authTag,
			Kind:     classifyAPIActivityKind(r.URL.Path, st),
			UA:       strings.TrimSpace(r.UserAgent()),
		})
	})
}

func registerSessionActivityRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	initAPIActivityConfig()
	mux.HandleFunc("/api/sessions/activity", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"status":"error","error":"Unauthorized"}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")

		if r.Method == http.MethodPost {
			var req struct {
				Action  string `json:"action"`
				Enabled *bool  `json:"enabled"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"status":"error","message":"Invalid JSON"}`))
				return
			}
			switch req.Action {
			case "toggle":
				if req.Enabled == nil {
					w.WriteHeader(http.StatusBadRequest)
					_, _ = w.Write([]byte(`{"status":"error","message":"Missing enabled boolean"}`))
					return
				}
				if err := setAPIActivityEnabled(*req.Enabled); err != nil {
					w.WriteHeader(http.StatusInternalServerError)
					_, _ = w.Write([]byte(`{"status":"error","message":"Failed to save toggle"}`))
					return
				}
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"status":  "ok",
					"enabled": apiActivityEnabled.Load(),
				})
			case "clear":
				apiActivityMu.Lock()
				apiActivityEvents = nil
				apiActivityBytes = 0
				apiActivityMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"status":        "ok",
					"used_bytes":    0,
					"total_entries": 0,
				})
			default:
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"status":"error","message":"Unknown action"}`))
			}
			return
		}

		ipFilter := strings.TrimSpace(r.URL.Query().Get("ip"))
		hidePolls := r.URL.Query().Get("hide_polls") == "1" || r.URL.Query().Get("hide_polls") == "true"
		limit := 120
		if lv, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && lv > 0 && lv <= apiActivityMaxEntries {
			limit = lv
		}

		apiActivityMu.Lock()
		snapshot := make([]apiActivityEvent, len(apiActivityEvents))
		copy(snapshot, apiActivityEvents)
		usedBytes := apiActivityBytes
		totalEntries := len(apiActivityEvents)
		apiActivityMu.Unlock()

		// Build per-IP breakdown + filtered newest-first event list
		type ipAgg struct {
			stat  apiActivityIPStat
			paths map[string]int
		}
		ipMap := map[string]*ipAgg{}
		filtered := make([]apiActivityEvent, 0, minInt(limit, len(snapshot)))

		for i := len(snapshot) - 1; i >= 0; i-- {
			ev := snapshot[i]
			if hidePolls && isAPIActivityPollPath(ev.Path, ev.Query) {
				continue
			}
			agg, ok := ipMap[ev.IP]
			if !ok {
				agg = &ipAgg{
					stat:  apiActivityIPStat{IP: ev.IP},
					paths: map[string]int{},
				}
				ipMap[ev.IP] = agg
			}
			agg.stat.Count++
			agg.stat.BytesIn += ev.BytesIn
			agg.stat.BytesOut += ev.BytesOut
			if ev.TS > agg.stat.LastTS {
				agg.stat.LastTS = ev.TS
			}
			if ev.Auth == "guest" {
				agg.stat.GuestHits++
			} else {
				agg.stat.AuthHits++
			}
			if ev.Status >= 400 {
				agg.stat.ErrorHits++
			}
			agg.paths[ev.Path]++

			if ipFilter == "" || ev.IP == ipFilter {
				if len(filtered) < limit {
					filtered = append(filtered, ev)
				}
			}
		}

		ipSummary := make([]apiActivityIPStat, 0, len(ipMap))
		for _, agg := range ipMap {
			type kv struct {
				k string
				v int
			}
			list := make([]kv, 0, len(agg.paths))
			for k, v := range agg.paths {
				list = append(list, kv{k: k, v: v})
			}
			sort.Slice(list, func(i, j int) bool {
				if list[i].v != list[j].v {
					return list[i].v > list[j].v
				}
				return list[i].k < list[j].k
			})
			for idx := 0; idx < len(list) && idx < 3; idx++ {
				agg.stat.TopPaths = append(agg.stat.TopPaths, list[idx].k)
			}
			ipSummary = append(ipSummary, agg.stat)
		}
		sort.Slice(ipSummary, func(i, j int) bool {
			return ipSummary[i].LastTS > ipSummary[j].LastTS
		})

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":        "ok",
			"enabled":       apiActivityEnabled.Load(),
			"ram_only":      true,
			"flash_bytes":   0,
			"used_bytes":    usedBytes,
			"max_bytes":     apiActivityMaxBytes,
			"max_entries":   apiActivityMaxEntries,
			"total_entries": totalEntries,
			"current_ip":    clientHostOnly(r.RemoteAddr),
			"ip_summary":    ipSummary,
			"events":        filtered,
		})
	})
}
