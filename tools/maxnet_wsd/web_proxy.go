// MAXNET Router OS — web_proxy
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/http/cgi"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	securityPolicyFile  = "/etc/maxnet_security.json"
	uhttpdBackendOrigin = "http://127.0.0.1:8080"
	cgiScriptRootDir    = "/www/cgi-bin"
	certServeFile       = "/etc/uhttpd.crt"
	webStaticRootDir    = "/www"
)

var (
	httpsListenerReady atomic.Bool
	cgiConcurrencySem  = make(chan struct{}, 32)

	secPolicyCacheMu   sync.RWMutex
	secPolicyCacheInit bool
	secPolicyModTime   time.Time
	secPolicySize      int64
	secPolicyExists    bool
	secPolicyForceHTTP = true
)

type tlsRateLimitLogWriter struct {
	mu       sync.Mutex
	out      io.Writer
	lastSeen map[string]time.Time
	window   time.Duration
}

func newRateLimitedTLSServerLogger() *log.Logger {
	return log.New(&tlsRateLimitLogWriter{
		out:      os.Stderr,
		lastSeen: make(map[string]time.Time),
		window:   10 * time.Minute,
	}, "", log.LstdFlags)
}

func (w *tlsRateLimitLogWriter) Write(p []byte) (int, error) {
	line := string(p)
	if strings.Contains(line, "TLS handshake error") {
		ip := "unknown"
		if idx := strings.Index(line, "TLS handshake error from "); idx >= 0 {
			rest := line[idx+len("TLS handshake error from "):]
			if sp := strings.IndexByte(rest, ' '); sp >= 0 {
				rest = rest[:sp]
			}
			rest = strings.TrimSuffix(rest, ":")
			if h := clientHostOnly(rest); h != "" {
				ip = h
			}
		}
		trimmed := strings.TrimSpace(line)
		class := ""
		switch {
		case strings.Contains(line, "remote error: tls: unknown certificate"):
			class = "unknown_cert"
		case strings.Contains(line, "remote error: tls: bad certificate"):
			class = "bad_cert"
		case strings.HasSuffix(trimmed, ": EOF") && isPrivateClientAddr(ip):
			class = "lan_eof"
		}
		if class != "" {
			key := class + "|" + ip
			now := time.Now()
			w.mu.Lock()
			if last, ok := w.lastSeen[key]; ok && now.Sub(last) < w.window {
				w.mu.Unlock()
				return len(p), nil
			}
			if len(w.lastSeen) > 256 {
				for k, ts := range w.lastSeen {
					if now.Sub(ts) >= w.window {
						delete(w.lastSeen, k)
					}
				}
				if len(w.lastSeen) >= 512 {
					w.mu.Unlock()
					return len(p), nil
				}
			}
			w.lastSeen[key] = now
			w.mu.Unlock()
		}
	}
	return w.out.Write(p)
}

func sanitizeForwardedHeaders(req *http.Request, clientIP, proto string) {
	req.Header.Del("X-Real-IP")
	req.Header.Del("X-Forwarded-For")
	req.Header.Del("X-Forwarded-Host")
	req.Header.Del("Forwarded")
	req.Header.Del("X-Maxnet-Internal")
	req.Header.Del("CF-Connecting-IP")
	req.Header.Del("Tailscale-Funnel-Request")
	req.Header.Del("Tailscale-User-Login")
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(req.Header.Get("Authorization"))), "internal ") {
		req.Header.Del("Authorization")
	}
	if clientIP != "" {
		req.Header.Set("X-Real-IP", clientIP)
	}
	req.Header.Set("X-Forwarded-Proto", proto)
}

func isHTTPSRedirectEnabledOnDisk() bool {
	info, err := os.Stat(securityPolicyFile)
	if err != nil {
		secPolicyCacheMu.RLock()
		if secPolicyCacheInit && !secPolicyExists {
			val := secPolicyForceHTTP
			secPolicyCacheMu.RUnlock()
			return val
		}
		secPolicyCacheMu.RUnlock()
		secPolicyCacheMu.Lock()
		secPolicyCacheInit = true
		secPolicyExists = false
		secPolicyModTime = time.Time{}
		secPolicySize = 0
		secPolicyForceHTTP = true
		secPolicyCacheMu.Unlock()
		// Default to HTTPS enabled when policy file has not been initialized yet
		return true
	}

	secPolicyCacheMu.RLock()
	if secPolicyCacheInit && secPolicyExists && info.ModTime().Equal(secPolicyModTime) && info.Size() == secPolicySize {
		val := secPolicyForceHTTP
		secPolicyCacheMu.RUnlock()
		return val
	}
	secPolicyCacheMu.RUnlock()

	enabled := true
	if data, rErr := os.ReadFile(securityPolicyFile); rErr == nil {
		var doc map[string]interface{}
		if json.Unmarshal(data, &doc) == nil {
			if val, exists := doc["force_https"]; exists {
				if b, ok := val.(bool); ok {
					enabled = b
				}
			}
		}
	}
	secPolicyCacheMu.Lock()
	secPolicyCacheInit = true
	secPolicyExists = true
	secPolicyModTime = info.ModTime()
	secPolicySize = info.Size()
	secPolicyForceHTTP = enabled
	secPolicyCacheMu.Unlock()
	return enabled
}

func isHTTPSReadyForRedirect() bool {
	if !httpsListenerReady.Load() {
		return false
	}
	if !isHTTPSRedirectEnabledOnDisk() {
		return false
	}
	_, err := getDynamicCertificate(nil)
	return err == nil
}

func hostWithoutPort(hostport string) string {
	h := strings.TrimSpace(hostport)
	if h == "" {
		return detectRouterLANIPv4()
	}
	if strings.HasPrefix(h, "[") {
		if end := strings.Index(h, "]"); end != -1 {
			return h[:end+1]
		}
		return h
	}
	if host, _, err := net.SplitHostPort(h); err == nil && host != "" {
		return host
	}
	return h
}

func sanitizeRedirectHost(hostport string) string {
	h := strings.TrimSpace(hostport)
	if i := strings.IndexAny(h, "\r\n\t "); i != -1 {
		h = h[:i]
	}
	raw := strings.Trim(hostWithoutPort(h), "[]")
	if ip := net.ParseIP(raw); ip != nil {
		return ip.String()
	}
	clean := make([]byte, 0, len(raw))
	for i := 0; i < len(raw); i++ {
		c := raw[i]
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '.' || c == '-' {
			clean = append(clean, c)
		}
	}
	res := string(clean)
	if res == "" {
		return detectRouterLANIPv4()
	}
	return res
}

func isLoopbackHostHeader(hostHdr string) bool {
	h := strings.TrimSpace(hostHdr)
	if h == "" {
		return false
	}
	if parsed, _, err := net.SplitHostPort(h); err == nil {
		h = parsed
	}
	h = strings.Trim(strings.ToLower(h), "[]")
	return h == "127.0.0.1" || h == "::1" || h == "localhost"
}

func isLoopbackClientOrHost(r *http.Request) bool {
	ip := clientHostOnly(r.RemoteAddr)
	if ip != "127.0.0.1" && ip != "::1" {
		return false
	}
	// Userspace Tailscale proxies remote clients (e.g. http://100.x.y.z/) from 127.0.0.1;
	// only skip HTTPS redirect when the Host header itself is loopback (or upstream already terminated TLS).
	if strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https") {
		return true
	}
	return isLoopbackHostHeader(r.Host)
}

func shouldRedirectHTTPToHTTPS(r *http.Request) bool {
	if r == nil || r.TLS != nil {
		return false
	}
	if !isHTTPSReadyForRedirect() {
		return false
	}
	if isLoopbackClientOrHost(r) {
		return false
	}
	p := r.URL.Path
	if strings.HasPrefix(p, "/.well-known/acme-challenge/") || strings.HasPrefix(p, "/internal/") || strings.HasPrefix(p, "/s/") || p == "/maxnet-root-ca.crt" || p == "/daypart-ca.crt" || p == "/api/daypart/ca.crt" || p == "/blocked" || p == "/portal" || strings.HasPrefix(p, "/portal/") {
		return false
	}
	return true
}

func serveStaticWebAsset(w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return false
	}
	reqPath := r.URL.Path
	isImmutable := false
	switch {
	case reqPath == "/" || reqPath == "/index.html":
		reqPath = "/index.html"
	case strings.HasPrefix(reqPath, "/assets/"):
		isImmutable = true
	case reqPath == "/favicon.svg" || reqPath == "/icons.svg" || reqPath == "/ttyd.html":
	default:
		return false
	}
	cleanRel := filepath.Clean(strings.TrimPrefix(reqPath, "/"))
	if cleanRel == "." || strings.HasPrefix(cleanRel, "..") || strings.Contains(cleanRel, string(filepath.Separator)+"..") {
		return false
	}
	fullPath := filepath.Join(webStaticRootDir, cleanRel)
	if !strings.HasPrefix(fullPath, webStaticRootDir+string(filepath.Separator)) {
		return false
	}
	info, err := os.Stat(fullPath)
	if err != nil || info.IsDir() {
		return false
	}

	ext := strings.ToLower(filepath.Ext(fullPath))
	ct := ""
	switch ext {
	case ".js":
		ct = "application/javascript; charset=utf-8"
	case ".css":
		ct = "text/css; charset=utf-8"
	case ".html":
		ct = "text/html; charset=utf-8"
	case ".svg":
		ct = "image/svg+xml"
	default:
		ct = mime.TypeByExtension(ext)
	}
	if ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	etag := fmt.Sprintf(`"%x-%x"`, info.Size(), info.ModTime().Unix())
	w.Header().Set("ETag", etag)
	if isImmutable {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else if reqPath == "/index.html" || reqPath == "/ttyd.html" {
		w.Header().Set("Cache-Control", "no-cache")
	} else {
		w.Header().Set("Cache-Control", "public, max-age=86400")
	}
	w.Header().Set("Vary", "Accept-Encoding")
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return true
	}

	if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		gzPath := fullPath + ".gz"
		if gzInfo, gzErr := os.Stat(gzPath); gzErr == nil && !gzInfo.IsDir() && !gzInfo.ModTime().Before(info.ModTime()) {
			if f, openErr := os.Open(gzPath); openErr == nil {
				defer f.Close()
				w.Header().Set("Content-Encoding", "gzip")
				w.Header().Set("Content-Length", fmt.Sprintf("%d", gzInfo.Size()))
				http.ServeContent(w, r, gzInfo.Name(), gzInfo.ModTime(), f)
				return true
			}
		}
	}

	f, openErr := os.Open(fullPath)
	if openErr != nil {
		return false
	}
	defer f.Close()
	w.Header().Set("Content-Length", fmt.Sprintf("%d", info.Size()))
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
	return true
}

func newUhttpdReverseProxy() http.Handler {
	return newUhttpdReverseProxyTo(uhttpdBackendOrigin)
}

func newUhttpdReverseProxyTo(backendOrigin string) http.Handler {
	target, _ := url.Parse(backendOrigin)
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.FlushInterval = 100 * time.Millisecond
	proxy.Transport = &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           (&net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		DisableCompression:    true,
		MaxIdleConns:          64,
		MaxIdleConnsPerHost:   32,
		IdleConnTimeout:       30 * time.Second,
		ResponseHeaderTimeout: 180 * time.Second,
	}
	origDirector := proxy.Director
	proxy.Director = func(req *http.Request) {
		origHost := req.Host
		clientIP := clientHostOnly(req.RemoteAddr)
		proto := "http"
		if req.TLS != nil {
			proto = "https"
		}
		origDirector(req)
		if origHost != "" {
			req.Host = origHost
		}
		sanitizeForwardedHeaders(req, clientIP, proto)
	}
	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusBadGateway)
		_, _ = fmt.Fprintf(w, "<!doctype html><html><body style=\"font-family:sans-serif;background:#0b0d12;color:#e5e7eb;padding:32px;\"><h2>MAXNET Web Service Starting</h2><p>Local CGI backend (%s) is starting up. Retrying automatically...</p><script>setTimeout(function(){location.reload();},1500);</script></body></html>", backendOrigin)
	}
	return proxy
}

func isSafeCGIScriptName(name string) bool {
	if name == "" || name == "." || name == ".." || name == "index.html" {
		return false
	}
	for i := 0; i < len(name); i++ {
		c := name[i]
		isAlphaNum := (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')
		if !isAlphaNum && c != '_' && c != '-' && c != '.' {
			return false
		}
	}
	return true
}

func serveCGIRequest(w http.ResponseWriter, r *http.Request, cgiDir string) bool {
	if !strings.HasPrefix(r.URL.Path, "/cgi-bin/") {
		return false
	}
	name := strings.TrimPrefix(r.URL.Path, "/cgi-bin/")
	if !isSafeCGIScriptName(name) {
		return false
	}
	scriptPath := filepath.Join(cgiDir, name)
	info, err := os.Stat(scriptPath)
	if err != nil || !info.Mode().IsRegular() || info.Mode()&0o111 == 0 {
		return false
	}

	select {
	case cgiConcurrencySem <- struct{}{}:
		defer func() { <-cgiConcurrencySem }()
	default:
		http.Error(w, "Busy: too many concurrent CGI requests", http.StatusServiceUnavailable)
		return true
	}

	cgiTimeout := 45 * time.Second
	if name == "update" {
		cgiTimeout = 300 * time.Second
	} else if name == "packages" {
		act := r.URL.Query().Get("action")
		if r.Method == http.MethodPost || act == "preflight" || act == "search" || act == "install" || act == "update" || act == "upgrade" || act == "remove" || act == "uninstall" {
			cgiTimeout = 300 * time.Second
		}
	} else if name == "pppoe" || name == "encrypted_dns" {
		act := r.URL.Query().Get("action")
		if r.Method == http.MethodPost || (name == "pppoe" && act == "install_server") || (name == "encrypted_dns" && act == "install_engine") {
			cgiTimeout = 150 * time.Second
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), cgiTimeout)
	defer cancel()
	r2 := r.Clone(ctx)
	clientIP := clientHostOnly(r.RemoteAddr)
	proto := "http"
	if r.TLS != nil {
		proto = "https"
	}
	sanitizeForwardedHeaders(r2, clientIP, proto)
	if clientIP != "" {
		r2.RemoteAddr = net.JoinHostPort(clientIP, "0")
	}

	handler := &cgi.Handler{
		Path: scriptPath,
		Root: "/cgi-bin/" + name,
		Dir:  cgiDir,
		Env: []string{
			"PATH=/usr/sbin:/usr/bin:/sbin:/bin",
			"SCRIPT_FILENAME=" + scriptPath,
		},
	}
	handler.ServeHTTP(w, r2)
	return true
}

func applyWebSecurityHeaders(w http.ResponseWriter, r *http.Request) {
	if r != nil && strings.EqualFold(strings.TrimSpace(r.Header.Get("Upgrade")), "websocket") {
		return
	}
	h := w.Header()
	if r != nil && r.TLS != nil {
		h.Set("Strict-Transport-Security", "max-age=31536000")
	}
	if h.Get("X-Frame-Options") == "" {
		h.Set("X-Frame-Options", "DENY")
	}
	if h.Get("X-Content-Type-Options") == "" {
		h.Set("X-Content-Type-Options", "nosniff")
	}
	if h.Get("Referrer-Policy") == "" {
		h.Set("Referrer-Policy", "same-origin")
	}
	if h.Get("Permissions-Policy") == "" {
		h.Set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
	}
	// Preserve inline scripts/styles/WS/camera/blob/data/SVG while preventing framing/object/base-uri hijacks.
	if h.Get("Content-Security-Policy") == "" {
		h.Set("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'")
	}
}

func withGoAPICSRFGuard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			switch r.Method {
			case http.MethodPost, http.MethodPut, http.MethodDelete, http.MethodPatch:
				authHdr := strings.TrimSpace(r.Header.Get("Authorization"))
				hasBearer := strings.HasPrefix(strings.ToLower(authHdr), "bearer ") && strings.TrimSpace(authHdr[7:]) != ""
				hasTokenHdr := strings.TrimSpace(r.Header.Get("X-Session-Token")) != ""
				if !hasBearer && !hasTokenHdr {
					sameOriginVerified := false
					if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" {
						if !isTrustedStorageOrigin(r, origin) {
							w.Header().Set("Content-Type", "application/json")
							w.WriteHeader(http.StatusForbidden)
							_, _ = w.Write([]byte(`{"status":"error","message":"Cross-origin request blocked"}`))
							return
						}
						sameOriginVerified = true
					} else if ref := strings.TrimSpace(r.Header.Get("Referer")); ref != "" {
						u, err := url.Parse(ref)
						if err != nil || u.Scheme == "" || u.Host == "" || !isTrustedStorageOrigin(r, u.Scheme+"://"+u.Host) {
							w.Header().Set("Content-Type", "application/json")
							w.WriteHeader(http.StatusForbidden)
							_, _ = w.Write([]byte(`{"status":"error","message":"Cross-origin request blocked"}`))
							return
						}
						sameOriginVerified = true
					} else if strings.EqualFold(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")), "cross-site") {
						w.Header().Set("Content-Type", "application/json")
						w.WriteHeader(http.StatusForbidden)
						_, _ = w.Write([]byte(`{"status":"error","message":"Cross-origin request blocked"}`))
						return
					}
					if !sameOriginVerified {
						if _, err := r.Cookie("maxnet_token"); err == nil {
							ct := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
							if strings.HasPrefix(ct, "application/x-www-form-urlencoded") || strings.HasPrefix(ct, "text/plain") || strings.HasPrefix(ct, "multipart/form-data") {
								w.Header().Set("Content-Type", "application/json")
								w.WriteHeader(http.StatusUnsupportedMediaType)
								_, _ = w.Write([]byte(`{"status":"error","message":"Unsupported cross-site form Content-Type"}`))
								return
							}
						}
					}
				}
			}
		}
		next.ServeHTTP(w, r)
	})
}

func serveMaxnetErrorPage(w http.ResponseWriter, r *http.Request, statusCode int) {
	if statusCode <= 0 {
		statusCode = http.StatusNotFound
	}
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	if strings.Contains(strings.ToLower(r.Header.Get("Accept")), "application/json") {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(statusCode)
		if statusCode == http.StatusForbidden {
			_, _ = w.Write([]byte(`{"status":"error","message":"Forbidden"}`))
		} else {
			_, _ = w.Write([]byte(`{"status":"error","message":"Not found"}`))
		}
		return
	}
	errFile := filepath.Join(webStaticRootDir, "error.html")
	if raw, err := os.ReadFile(errFile); err == nil && len(raw) > 0 {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(statusCode)
		_, _ = w.Write(raw)
		return
	}
	http.Error(w, http.StatusText(statusCode), statusCode)
}

func buildUnifiedWebMux() *http.ServeMux {
	mux := http.NewServeMux()
	proxy := newUhttpdReverseProxy()

	mux.HandleFunc("/ws", handleWebSocket)
	mux.HandleFunc("/ws/terminal", handleTerminalWebSocket)
	registerStorageRoutes(mux)
	registerObservatoryRoutes(mux)
	registerHealthAndHardwareRoutes(mux)
	registerDeviceInspectRoutes(mux)
	registerDiagRoutes(mux)
	registerPerfBenchRoutes(mux)
	registerSessionActivityRoutes(mux)
	mux.HandleFunc("/blocked", daypartMgr.handleDirectBlockedPage)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		applyWebSecurityHeaders(w, r)
		if serveStaticWebAsset(w, r) {
			return
		}
		if r.URL.Path == "/cgi-bin" || r.URL.Path == "/cgi-bin/" || r.URL.Path == "/cgi-bin/index.html" {
			serveMaxnetErrorPage(w, r, http.StatusForbidden)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/cgi-bin/") {
			if !serveCGIRequest(w, r, cgiScriptRootDir) {
				serveMaxnetErrorPage(w, r, http.StatusNotFound)
			}
			return
		}
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"status":"error","message":"Not found"}`))
			return
		}
		if !strings.HasPrefix(r.URL.Path, "/.well-known/") && !strings.HasPrefix(r.URL.Path, "/internal/") && !strings.HasPrefix(r.URL.Path, "/portal") {
			serveMaxnetErrorPage(w, r, http.StatusNotFound)
			return
		}
		proxy.ServeHTTP(w, r)
	})
	return mux
}

func buildUnifiedWebHandler() http.Handler {
	mux := buildUnifiedWebMux()
	guarded := withGoAPICSRFGuard(mux)
	tracked := withAPIActivityTracker(guarded)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		applyWebSecurityHeaders(w, r)
		tracked.ServeHTTP(w, r)
	})
}

type dualStackListener struct {
	lns       []net.Listener
	connCh    chan net.Conn
	errCh     chan error
	closeCh   chan struct{}
	remaining atomic.Int32
	once      sync.Once
}

func newDualStackListener(lns []net.Listener) *dualStackListener {
	m := &dualStackListener{
		lns:     lns,
		connCh:  make(chan net.Conn, 32),
		errCh:   make(chan error, 1),
		closeCh: make(chan struct{}),
	}
	m.remaining.Store(int32(len(lns)))
	for _, ln := range lns {
		go func(l net.Listener) {
			for {
				c, err := l.Accept()
				if err != nil {
					select {
					case <-m.closeCh:
					default:
						if ne, ok := err.(net.Error); ok && ne.Timeout() {
							time.Sleep(10 * time.Millisecond)
							continue
						}
						if m.remaining.Add(-1) == 0 {
							select {
							case m.errCh <- err:
							default:
							}
						} else {
							fmt.Fprintf(os.Stderr, "[MAXNET-WEB] Listener %v stopped (other family still active): %v\n", l.Addr(), err)
						}
					}
					return
				}
				select {
				case m.connCh <- c:
				case <-m.closeCh:
					_ = c.Close()
					return
				}
			}
		}(ln)
	}
	return m
}

func (m *dualStackListener) Accept() (net.Conn, error) {
	select {
	case <-m.closeCh:
		return nil, net.ErrClosed
	default:
	}
	select {
	case c := <-m.connCh:
		return c, nil
	case err := <-m.errCh:
		return nil, err
	case <-m.closeCh:
		return nil, net.ErrClosed
	}
}

func (m *dualStackListener) Close() error {
	var firstErr error
	m.once.Do(func() {
		close(m.closeCh)
		for _, ln := range m.lns {
			if err := ln.Close(); err != nil && firstErr == nil {
				firstErr = err
			}
		}
		for {
			select {
			case c := <-m.connCh:
				_ = c.Close()
			default:
				return
			}
		}
	})
	return firstErr
}

func (m *dualStackListener) Addr() net.Addr {
	if len(m.lns) > 0 {
		return m.lns[0].Addr()
	}
	return nil
}

// listenDualStack binds BOTH IPv4 (0.0.0.0) and IPv6 ([::]) explicitly when given a
// wildcard ":port" address so Go's IPV6_V6ONLY behavior never drops either family.
// Explicit host:port addresses (e.g. "127.0.0.1:7681") are bound directly.
func listenDualStack(addr string) (net.Listener, error) {
	if !strings.HasPrefix(addr, ":") {
		return net.Listen("tcp", addr)
	}
	var lns []net.Listener
	ln4, err4 := net.Listen("tcp4", "0.0.0.0"+addr)
	bind6Addr := "[::]" + addr
	if err4 == nil {
		lns = append(lns, ln4)
		if addr == ":0" {
			if _, p, err := net.SplitHostPort(ln4.Addr().String()); err == nil {
				bind6Addr = "[::]:" + p
			}
		}
	}
	ln6, err6 := net.Listen("tcp6", bind6Addr)
	if err6 == nil {
		lns = append(lns, ln6)
	}
	if len(lns) == 0 {
		if err4 != nil {
			return nil, err4
		}
		return nil, err6
	}
	if len(lns) == 1 {
		return lns[0], nil
	}
	return newDualStackListener(lns), nil
}

func listenDualStackWithRetry(addr string, attempts int, delay time.Duration) (net.Listener, error) {
	if attempts < 1 {
		attempts = 1
	}
	var ln net.Listener
	var err error
	for attempt := 0; attempt < attempts; attempt++ {
		ln, err = listenDualStack(addr)
		if err == nil {
			return ln, nil
		}
		if attempt+1 < attempts && delay > 0 {
			time.Sleep(delay)
		}
	}
	return nil, err
}

func startUnifiedWebFrontends(tlsCfg *tls.Config) {
	handler := buildUnifiedWebHandler()

	// 1. HTTPS Listener (:443) - Same origin for WebUI, WSS telemetry, and WSS PTY terminal (dual-stack IPv4+IPv6)
	ln443, err := listenDualStackWithRetry(":443", 6, time.Second)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[MAXNET-WEB] HTTPS :443 listen failed after 6 attempts: %v (exiting for procd respawn)\n", err)
		os.Exit(1)
	}
	httpsListenerReady.Store(true)
	fmt.Printf("[MAXNET-WEB] Unified HTTPS + WSS listening on :443\n")
	tlsLn := tls.NewListener(ln443, tlsCfg)
	httpsHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if daypartMgr.serveBlockPageIfBlocked(w, r) {
			return
		}
		handler.ServeHTTP(w, r)
	})
	srv443 := &http.Server{
		Handler:           httpsHandler,
		ReadHeaderTimeout: 15 * time.Second,
		IdleTimeout:       60 * time.Second,
		TLSConfig:         tlsCfg,
		ErrorLog:          newRateLimitedTLSServerLogger(),
	}
	go func() {
		if sErr := srv443.Serve(tlsLn); sErr != nil && !errors.Is(sErr, http.ErrServerClosed) {
			httpsListenerReady.Store(false)
			fmt.Fprintf(os.Stderr, "[MAXNET-WEB] HTTPS :443 stopped: %v (exiting for procd respawn)\n", sErr)
			os.Exit(1)
		}
		httpsListenerReady.Store(false)
	}()

	// 2. HTTP Listener (:80) - Redirects to HTTPS when enabled & cert valid, otherwise serves UI directly (dual-stack IPv4+IPv6)
	ln80, err := listenDualStackWithRetry(":80", 6, time.Second)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[MAXNET-WEB] HTTP :80 listen failed after 6 attempts: %v (exiting for procd respawn)\n", err)
		os.Exit(1)
	}
	fmt.Printf("[MAXNET-WEB] HTTP entrypoint listening on :80\n")
	httpHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if daypartMgr.serveBlockPageIfBlocked(w, r) {
			return
		}
		if r.URL.Path == "/blocked" {
			daypartMgr.handleDirectBlockedPage(w, r)
			return
		}
		if daypartMgr.servePortalIfNeeded(w, r) {
			return
		}
		if shouldRedirectHTTPToHTTPS(r) {
			host := sanitizeRedirectHost(r.Host)
			if strings.Contains(host, ":") {
				host = "[" + host + "]"
			}
			target := "https://" + host + r.URL.RequestURI()
			http.Redirect(w, r, target, http.StatusFound)
			return
		}
		handler.ServeHTTP(w, r)
	})
	srv80 := &http.Server{
		Handler:           httpHandler,
		ReadHeaderTimeout: 15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	if sErr := srv80.Serve(ln80); sErr != nil && !errors.Is(sErr, http.ErrServerClosed) {
		fmt.Fprintf(os.Stderr, "[MAXNET-WEB] HTTP :80 stopped: %v (exiting for procd respawn)\n", sErr)
		os.Exit(1)
	}
}
