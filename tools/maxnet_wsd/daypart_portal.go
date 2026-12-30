// MAXNET Router OS — daypart_portal
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"html"
	"net"
	"net/http"
	"strings"
	"time"
)

const (
	daypartDefaultGreeting = "Welcome to MaxNet Wi-Fi! Enjoy your connection."
	daypartPortalTTL       = 12 * 3600 // seconds
	daypartPortalMaxFails  = 10
	daypartPortalFailWin   = 60 // seconds
)

func hasPortalAuthCreds(t daypartTemplate) bool {
	return strings.TrimSpace(t.AuthUsername) != "" && strings.TrimSpace(t.AuthPassword) != ""
}

type portalPass struct {
	CredHash  string
	ExpiresTS int64
}

type portalRate struct {
	Count   int
	ResetTS int64
}

var captivePortalProbeHosts = map[string]bool{
	"connectivitycheck.gstatic.com":  true,
	"connectivitycheck.android.com":  true,
	"clients3.google.com":            true,
	"clients1.google.com":            true,
	"clients4.google.com":            true,
	"captive.apple.com":              true,
	"www.msftconnecttest.com":        true,
	"www.msftncsi.com":               true,
	"msftconnecttest.com":            true,
	"detectportal.firefox.com":       true,
	"nmcheck.gnome.org":              true,
	"connectivity-check.ubuntu.com":  true,
	"network-test.debian.org":        true,
	"neverssl.com":                   true,
	"www.airport.us":                 true,
	"www.ibook.info":                 true,
	"www.itools.info":                true,
	"www.thinkdifferent.us":          true,
	"captive.roku.com":               true,
	"edge-http.microsoft.com":        true,
}

func isCaptivePortalProbeHost(host string) bool {
	h := sanitizeDomain(host)
	return h != "" && captivePortalProbeHosts[h]
}

func isCaptivePortalProbePath(host, path string) bool {
	if isCaptivePortalProbeHost(host) {
		return true
	}
	lp := strings.ToLower(strings.TrimSpace(path))
	switch lp {
	case "/generate_204", "/gen_204", "/hotspot-detect.html", "/library/test/success.html",
		"/connecttest.txt", "/ncsi.txt", "/canonical.html", "/check_network_status.txt",
		"/success.txt", "/redirect":
		return true
	}
	return false
}

func writeCaptivePortalProbeSuccess(w http.ResponseWriter, r *http.Request) {
	h := sanitizeDomain(r.Host)
	lp := strings.ToLower(r.URL.Path)
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	switch {
	case strings.Contains(h, "apple.com") || strings.Contains(lp, "hotspot-detect") || strings.Contains(lp, "library/test/success"):
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>"))
	case strings.Contains(h, "msftconnecttest") || strings.Contains(lp, "connecttest.txt"):
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("Microsoft Connect Test"))
	case strings.Contains(h, "msftncsi") || strings.Contains(lp, "ncsi.txt"):
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("Microsoft NCSI"))
	case strings.Contains(h, "firefox.com") || strings.Contains(lp, "canonical.html") || strings.Contains(lp, "success.txt"):
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("success\n"))
	case strings.Contains(h, "gnome.org") || strings.Contains(lp, "check_network_status.txt"):
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("NetworkManager is online\n"))
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func portalCredHash(t daypartTemplate) string {
	u := strings.TrimSpace(t.AuthUsername)
	p := strings.TrimSpace(t.AuthPassword)
	if u == "" || p == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(u + "\x00" + p))
	return hex.EncodeToString(sum[:8])
}

func portalGreetingHash(t daypartTemplate) string {
	msg := strings.TrimSpace(t.GreetingMessage)
	if msg == "" {
		msg = daypartDefaultGreeting
	}
	sum := sha256.Sum256([]byte(msg))
	return hex.EncodeToString(sum[:8])
}

func isTemplateScheduleOpenAt(t daypartTemplate, now time.Time) bool {
	wd := isoWeekday(now)
	st, ok1 := parseHHMMMinutes(t.StartTime)
	et, ok2 := parseHHMMMinutes(t.EndTime)
	if t.AllDay || !ok1 || !ok2 || st == et {
		return dayListContains(t.Days, wd)
	}
	cur := now.Hour()*60 + now.Minute()
	if st < et {
		return dayListContains(t.Days, wd) && cur >= st && cur < et
	}
	if cur >= st {
		return dayListContains(t.Days, wd)
	}
	if cur < et {
		return dayListContains(t.Days, prevISOWeekday(wd))
	}
	return false
}

// isTemplatePortalActiveAt returns true when a template enforces sign-in (with configured credentials) or greeting at now.
func isTemplatePortalActiveAt(masterEnabled bool, t daypartTemplate, now time.Time) bool {
	authReady := t.AuthEnabled && hasPortalAuthCreds(t)
	if !masterEnabled || !t.Enabled || (!authReady && !t.GreetingEnabled) || len(t.Devices) == 0 {
		return false
	}
	return isTemplateScheduleOpenAt(t, now)
}

func (m *daypartManager) portalDevKeyLocked(srcIP, srcMAC string) string {
	mac := sanitizeMAC(srcMAC)
	if mac == "" && srcIP != "" {
		if ne, ok := m.neighCache[srcIP]; ok {
			mac = sanitizeMAC(ne.mac)
		} else if m6, ok := m.ip6ToMAC[srcIP]; ok {
			mac = sanitizeMAC(m6)
		}
	}
	if mac != "" && !m.sharedMACs[mac] {
		return "mac:" + mac
	}
	if p := net.ParseIP(strings.TrimSpace(srcIP)); p != nil {
		return "ip:" + p.String()
	}
	if mac != "" {
		return "mac:" + mac
	}
	return ""
}

func (m *daypartManager) portalPassValidLocked(store map[string]portalPass, devKey, tplID, hash string, nowS int64) bool {
	if devKey == "" || len(store) == 0 {
		return false
	}
	p, ok := store[devKey+"|"+tplID]
	return ok && p.ExpiresTS > nowS && p.CredHash == hash
}

func (m *daypartManager) setPortalPassLocked(store *map[string]portalPass, devKey, tplID, hash string, nowS int64) {
	if devKey == "" {
		return
	}
	if *store == nil {
		*store = make(map[string]portalPass)
	}
	if len(*store) > 512 {
		for k, v := range *store {
			if v.ExpiresTS <= nowS {
				delete(*store, k)
			}
		}
	}
	(*store)[devKey+"|"+tplID] = portalPass{CredHash: hash, ExpiresTS: nowS + daypartPortalTTL}
}

type portalStatus struct {
	NeedsAuth     bool
	NeedsGreeting bool
	Template      daypartTemplate
	AuthTemplates []daypartTemplate
	GreetTpls     []daypartTemplate
	DevKey        string
	DevName       string
}

func (m *daypartManager) isFullBlockedRLocked(srcIP string, now time.Time) bool {
	if srcIP == "" {
		return false
	}
	srcMAC := ""
	if ne, ok := m.neighCache[srcIP]; ok {
		srcMAC = sanitizeMAC(ne.mac)
	} else if m6, ok := m.ip6ToMAC[srcIP]; ok {
		srcMAC = sanitizeMAC(m6)
	}
	for _, bc := range m.readBlockedClientsLocked() {
		if (srcMAC != "" && !m.sharedMACs[srcMAC] && bc.MAC != "" && srcMAC == bc.MAC) || (bc.IP != "" && srcIP == bc.IP) {
			return true
		}
	}
	for _, t := range m.cfg.Templates {
		if !t.BlockInternet {
			continue
		}
		if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
			if devOk, _ := m.deviceMatchesTemplateLocked(srcIP, srcMAC, t); devOk {
				return true
			}
		} else if isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) {
			if isInvalidOrRandomMAC(srcMAC) && !m.isExcludedFromAutoMACBlockLocked(srcIP, srcMAC) {
				if devOk, _ := m.deviceMatchesTemplateLocked(srcIP, srcMAC, t); devOk {
					return true
				}
			}
		}
	}
	if det, ok := m.matchActiveDetectionLocked(srcIP, srcMAC, "", now.Unix()); ok && det.Action == "block_internet" {
		return true
	}
	return false
}

func (m *daypartManager) evalPortalRLocked(srcIP string, now time.Time) portalStatus {
	var st portalStatus
	if !m.cfg.Enabled || len(m.cfg.Templates) == 0 || srcIP == "" {
		return st
	}
	srcMAC := ""
	devName := srcIP
	if ne, ok := m.neighCache[srcIP]; ok {
		srcMAC = sanitizeMAC(ne.mac)
		if ne.name != "" {
			devName = ne.name
		}
	} else if m6, ok := m.ip6ToMAC[srcIP]; ok {
		srcMAC = sanitizeMAC(m6)
	}
	if isRouterSelfIPOrMAC(srcIP, srcMAC) {
		return st
	}
	if m.isFullBlockedRLocked(srcIP, now) {
		return st
	}
	devKey := m.portalDevKeyLocked(srcIP, srcMAC)
	st.DevKey = devKey
	st.DevName = devName
	nowS := now.Unix()
	for _, t := range m.cfg.Templates {
		if !isTemplatePortalActiveAt(m.cfg.Enabled, t, now) {
			continue
		}
		devOk, dev := m.deviceMatchesTemplateLocked(srcIP, srcMAC, t)
		if !devOk {
			continue
		}
		if dev.Name != "" {
			st.DevName = dev.Name
		}
		if t.AuthEnabled && hasPortalAuthCreds(t) && !m.portalPassValidLocked(m.portalAuthOK, devKey, t.ID, portalCredHash(t), nowS) {
			st.NeedsAuth = true
			st.AuthTemplates = append(st.AuthTemplates, t)
		}
		if t.GreetingEnabled && !m.portalPassValidLocked(m.portalGreetOK, devKey, t.ID, portalGreetingHash(t), nowS) {
			st.NeedsGreeting = true
			st.GreetTpls = append(st.GreetTpls, t)
		}
	}
	if st.NeedsAuth && len(st.AuthTemplates) > 0 {
		st.Template = st.AuthTemplates[0]
	} else if st.NeedsGreeting && len(st.GreetTpls) > 0 {
		st.Template = st.GreetTpls[0]
	}
	return st
}

func (m *daypartManager) portalDNSModeRLocked(srcIP, cleanDom string, now time.Time) (sinkhole bool) {
	if cleanDom == "" || strings.HasSuffix(cleanDom, ".lan") || strings.HasSuffix(cleanDom, ".local") || cleanDom == "localhost" {
		return false
	}
	st := m.evalPortalRLocked(srcIP, now)
	if st.NeedsAuth {
		return true
	}
	if st.NeedsGreeting && isCaptivePortalProbeHost(cleanDom) {
		return true
	}
	return false
}

func writePortalAuthRules(sb *strings.Builder, lan, ip4, mac string, isDirectMAC bool, v6Srcs []string) int {
	added := 0
	if ip4 != "" {
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, ip4))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip saddr %s meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, ip4, daypartDnsPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip saddr %s tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, ip4, daypartBlockPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s tcp dport 853 counter reject with tcp reset\n", daypartNftTable, lan, ip4))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s udp dport 853 counter drop\n", daypartNftTable, lan, ip4))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip saddr %s tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, lan, ip4))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip saddr %s counter drop\n", daypartNftTable, lan, lan, ip4))
		added++
	}
	if isDirectMAC {
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s meta nfproto ipv6 ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, mac))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ether saddr %s meta nfproto ipv6 meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, mac, daypartDnsPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ether saddr %s meta nfproto ipv6 tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, mac, daypartBlockPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ether saddr %s meta nfproto ipv6 tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, lan, mac))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ether saddr %s meta nfproto ipv6 counter drop\n", daypartNftTable, lan, lan, mac))
		added++
	} else if len(v6Srcs) > 0 {
		v6SList := strings.Join(v6Srcs, ", ")
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, v6SList))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip6 saddr { %s } meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, v6SList, daypartDnsPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip6 saddr { %s } tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, v6SList, daypartBlockPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip6 saddr { %s } tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, lan, v6SList))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip6 saddr { %s } counter drop\n", daypartNftTable, lan, lan, v6SList))
		added++
	}
	return added
}

func writePortalGreetingRules(sb *strings.Builder, lan, ip4, mac string, isDirectMAC bool, v6Srcs []string) int {
	added := 0
	if ip4 != "" {
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, ip4))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip saddr %s meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, ip4, daypartDnsPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip saddr %s tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, ip4, daypartBlockPort))
		added++
	}
	if isDirectMAC {
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ether saddr %s meta nfproto ipv6 meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, mac, daypartDnsPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ether saddr %s meta nfproto ipv6 tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, mac, daypartBlockPort))
		added++
	} else if len(v6Srcs) > 0 {
		v6SList := strings.Join(v6Srcs, ", ")
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip6 saddr { %s } meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, v6SList, daypartDnsPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip6 saddr { %s } tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, v6SList, daypartBlockPort))
		added++
	}
	return added
}

func portalRedirectURL() string {
	ip := strings.TrimSpace(detectRouterLANIPv4())
	if ip == "" {
		ip = "10.0.0.1"
	}
	return "http://" + ip + "/portal"
}

func setPortalSecurityHeaders(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'")
}

func redirectToPortal(w http.ResponseWriter, r *http.Request) {
	target := portalRedirectURL()
	w.Header().Set("Location", target)
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusFound)
	_, _ = w.Write([]byte(fmt.Sprintf(`<!doctype html><html><head><meta http-equiv="refresh" content="0;url=%s"></head><body><a href="%s">Sign in to access internet</a></body></html>`, html.EscapeString(target), html.EscapeString(target))))
}

func (m *daypartManager) allowPortalLoginAttempt(srcIP string, nowS int64) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.portalFailCount == nil {
		m.portalFailCount = make(map[string]portalRate)
	}
	if len(m.portalFailCount) > 512 {
		for k, v := range m.portalFailCount {
			if v.ResetTS <= nowS {
				delete(m.portalFailCount, k)
			}
		}
	}
	rec := m.portalFailCount[srcIP]
	if rec.ResetTS <= nowS {
		return true
	}
	return rec.Count < daypartPortalMaxFails
}

func (m *daypartManager) recordPortalLoginFail(srcIP string, nowS int64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.portalFailCount == nil {
		m.portalFailCount = make(map[string]portalRate)
	}
	if _, exists := m.portalFailCount[srcIP]; !exists && len(m.portalFailCount) >= 512 {
		for k, v := range m.portalFailCount {
			if v.ResetTS <= nowS {
				delete(m.portalFailCount, k)
			}
		}
		if len(m.portalFailCount) >= 512 {
			var oldestKey string
			var oldestTS int64
			for k, v := range m.portalFailCount {
				if oldestKey == "" || v.ResetTS < oldestTS {
					oldestKey = k
					oldestTS = v.ResetTS
				}
			}
			if oldestKey != "" {
				delete(m.portalFailCount, oldestKey)
			}
		}
	}
	rec := m.portalFailCount[srcIP]
	if rec.ResetTS <= nowS {
		rec = portalRate{Count: 1, ResetTS: nowS + daypartPortalFailWin}
	} else {
		rec.Count++
	}
	m.portalFailCount[srcIP] = rec
}

func (m *daypartManager) clearPortalLoginFail(srcIP string) {
	m.mu.Lock()
	delete(m.portalFailCount, srcIP)
	m.mu.Unlock()
}

func (m *daypartManager) handlePortalPage(w http.ResponseWriter, r *http.Request) {
	srcIP := clientHostOnly(r.RemoteAddr)
	now := m.now()
	m.mu.RLock()
	st := m.evalPortalRLocked(srcIP, now)
	fullBlk := m.isFullBlockedRLocked(srcIP, now)
	m.mu.RUnlock()

	if fullBlk {
		m.handleDirectBlockedPage(w, r)
		return
	}
	setPortalSecurityHeaders(w)
	if st.NeedsAuth {
		greeting := ""
		if st.Template.GreetingEnabled {
			greeting = strings.TrimSpace(st.Template.GreetingMessage)
			if greeting == "" {
				greeting = daypartDefaultGreeting
			}
		} else if len(st.GreetTpls) > 0 {
			greeting = strings.TrimSpace(st.GreetTpls[0].GreetingMessage)
		}
		errMsg := ""
		switch r.URL.Query().Get("err") {
		case "invalid":
			errMsg = "Wrong username or password. Please try again."
		case "rate":
			errMsg = "Too many attempts. Please wait a minute and try again."
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(renderPortalLoginHTML(st.Template.Name, st.DevName, greeting, errMsg)))
		return
	}
	if st.NeedsGreeting {
		msg := strings.TrimSpace(st.Template.GreetingMessage)
		if msg == "" {
			msg = daypartDefaultGreeting
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(renderPortalGreetingHTML(st.Template.Name, st.DevName, msg)))
		return
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(renderPortalConnectedHTML(st.DevName)))
}

func (m *daypartManager) handlePortalLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Redirect(w, r, "/portal", http.StatusSeeOther)
		return
	}
	srcIP := clientHostOnly(r.RemoteAddr)
	now := m.now()
	nowS := now.Unix()
	if !m.allowPortalLoginAttempt(srcIP, nowS) {
		http.Redirect(w, r, "/portal?err=rate", http.StatusSeeOther)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if err := r.ParseForm(); err != nil {
		http.Redirect(w, r, "/portal?err=invalid", http.StatusSeeOther)
		return
	}
	user := strings.TrimSpace(r.FormValue("username"))
	pass := strings.TrimSpace(r.FormValue("password"))

	m.mu.Lock()
	st := m.evalPortalRLocked(srcIP, now)
	if !st.NeedsAuth || len(st.AuthTemplates) == 0 {
		m.mu.Unlock()
		http.Redirect(w, r, "/portal", http.StatusSeeOther)
		return
	}
	var matchedTpls []daypartTemplate
	for _, t := range st.AuthTemplates {
		eu := strings.TrimSpace(t.AuthUsername)
		ep := strings.TrimSpace(t.AuthPassword)
		if eu == "" || ep == "" {
			continue
		}
		uOK := subtle.ConstantTimeCompare([]byte(user), []byte(eu)) == 1
		pOK := subtle.ConstantTimeCompare([]byte(pass), []byte(ep)) == 1
		if uOK && pOK {
			matchedTpls = append(matchedTpls, t)
		}
	}
	if len(matchedTpls) == 0 {
		m.mu.Unlock()
		m.recordPortalLoginFail(srcIP, nowS)
		http.Redirect(w, r, "/portal?err=invalid", http.StatusSeeOther)
		return
	}
	for _, t := range matchedTpls {
		m.setPortalPassLocked(&m.portalAuthOK, st.DevKey, t.ID, portalCredHash(t), nowS)
		if t.GreetingEnabled {
			m.setPortalPassLocked(&m.portalGreetOK, st.DevKey, t.ID, portalGreetingHash(t), nowS)
		}
	}
	m.mu.Unlock()
	m.clearPortalLoginFail(srcIP)
	go m.syncNftNow(true)

	setPortalSecurityHeaders(w)
	greeting := ""
	if st.Template.GreetingEnabled {
		greeting = strings.TrimSpace(st.Template.GreetingMessage)
		if greeting == "" {
			greeting = daypartDefaultGreeting
		}
	} else if len(st.GreetTpls) > 0 {
		greeting = strings.TrimSpace(st.GreetTpls[0].GreetingMessage)
	}
	w.WriteHeader(http.StatusOK)
	if greeting != "" {
		_, _ = w.Write([]byte(renderPortalWelcomeDoneHTML(st.DevName, greeting)))
		return
	}
	_, _ = w.Write([]byte(renderPortalConnectedHTML(st.DevName)))
}

func (m *daypartManager) handlePortalGreetingAck(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Redirect(w, r, "/portal", http.StatusSeeOther)
		return
	}
	srcIP := clientHostOnly(r.RemoteAddr)
	now := m.now()
	nowS := now.Unix()
	m.mu.Lock()
	st := m.evalPortalRLocked(srcIP, now)
	for _, t := range st.GreetTpls {
		if !t.AuthEnabled || !hasPortalAuthCreds(t) || m.portalPassValidLocked(m.portalAuthOK, st.DevKey, t.ID, portalCredHash(t), nowS) {
			m.setPortalPassLocked(&m.portalGreetOK, st.DevKey, t.ID, portalGreetingHash(t), nowS)
		}
	}
	m.mu.Unlock()
	go m.syncNftNow(true)
	if st.NeedsAuth {
		http.Redirect(w, r, "/portal", http.StatusSeeOther)
		return
	}
	setPortalSecurityHeaders(w)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(renderPortalConnectedHTML(st.DevName)))
}

func (m *daypartManager) handlePortalLogout(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	srcIP := clientHostOnly(r.RemoteAddr)
	m.mu.Lock()
	devKey := m.portalDevKeyLocked(srcIP, "")
	if devKey != "" {
		prefix := devKey + "|"
		for k := range m.portalAuthOK {
			if strings.HasPrefix(k, prefix) {
				delete(m.portalAuthOK, k)
			}
		}
	}
	m.mu.Unlock()
	go m.syncNftNow(true)
	http.Redirect(w, r, "/portal", http.StatusSeeOther)
}

// servePortalIfNeeded intercepts captive-portal probes and /portal routes on :80 before HTTPS redirect.
func (m *daypartManager) servePortalIfNeeded(w http.ResponseWriter, r *http.Request) bool {
	p := r.URL.Path
	switch p {
	case "/portal":
		m.handlePortalPage(w, r)
		return true
	case "/portal/login":
		m.handlePortalLogin(w, r)
		return true
	case "/portal/greeting":
		m.handlePortalGreetingAck(w, r)
		return true
	case "/portal/logout":
		m.handlePortalLogout(w, r)
		return true
	}
	srcIP := clientHostOnly(r.RemoteAddr)
	now := m.now()
	m.mu.RLock()
	st := m.evalPortalRLocked(srcIP, now)
	m.mu.RUnlock()
	if st.NeedsAuth || st.NeedsGreeting {
		if isCaptivePortalProbePath(r.Host, p) {
			redirectToPortal(w, r)
			return true
		}
		// Redirect plain non-router HTTP requests to portal so browsers trigger sign-in/welcome immediately.
		hostOnly := strings.Trim(hostWithoutPort(r.Host), "[]")
		if hostOnly != "" && net.ParseIP(hostOnly) == nil && !strings.HasSuffix(strings.ToLower(hostOnly), ".lan") && !strings.HasSuffix(strings.ToLower(hostOnly), ".local") {
			redirectToPortal(w, r)
			return true
		}
	} else if isCaptivePortalProbeHost(r.Host) {
		writeCaptivePortalProbeSuccess(w, r)
		return true
	}
	return false
}

func portalShellCSS(accent, accentBG, accentBD string) string {
	return fmt.Sprintf(`
  :root {
    --bg: #070b12;
    --bg-glow: radial-gradient(circle at 20%% 0%%, %s, transparent 52%%), radial-gradient(circle at 85%% 100%%, rgba(16,185,129,.12), transparent 52%%);
    --card: #0e1420;
    --panel: rgba(255,255,255,.035);
    --border: rgba(255,255,255,.09);
    --text: #f1f5f9;
    --muted: #94a3b8;
    --dim: #64748b;
    --accent: %s;
    --accent-bg: %s;
    --accent-bd: %s;
    --ok: #10b981;
    --err: #fb7185;
    --err-bg: rgba(244,63,94,.13);
    --err-bd: rgba(244,63,94,.32);
    --shadow: 0 28px 70px rgba(0,0,0,.55);
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: #f3f6fb;
      --card: #ffffff;
      --panel: #f8fafc;
      --border: rgba(15,23,42,.10);
      --text: #0f172a;
      --muted: #475569;
      --dim: #64748b;
      --shadow: 0 22px 55px rgba(15,23,42,.10);
    }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 100%%; min-height: 100vh; min-height: 100dvh; }
  body {
    display: grid;
    place-items: center;
    padding: max(18px, env(safe-area-inset-top)) clamp(14px, 4vw, 28px) max(18px, env(safe-area-inset-bottom));
    background: var(--bg-glow), var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .card {
    width: min(100%%, 420px);
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 24px;
    padding: clamp(22px, 4.5vw, 28px);
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .brand { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; color: var(--muted); }
  .brand svg { width: 20px; height: 20px; color: var(--ok); }
  .pill { font-size: 10px; font-weight: 800; letter-spacing: .5px; text-transform: uppercase; padding: 4px 10px; border-radius: 999px; background: var(--accent-bg); border: 1px solid var(--accent-bd); color: var(--accent); }
  .hero { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; }
  .ico { width: 58px; height: 58px; border-radius: 18px; background: var(--accent-bg); border: 1px solid var(--accent-bd); color: var(--accent); display: flex; align-items: center; justify-content: center; }
  .ico svg { width: 26px; height: 26px; }
  h1 { margin: 0; font-size: clamp(20px, 5vw, 24px); font-weight: 800; letter-spacing: -.02em; }
  .sub { margin: 0; font-size: 13.5px; color: var(--muted); line-height: 1.5; }
  .greet-box { width: 100%%; padding: 12px 14px; border-radius: 14px; background: var(--accent-bg); border: 1px solid var(--accent-bd); color: var(--text); font-size: 14px; font-weight: 600; line-height: 1.5; word-break: break-word; }
  .err { padding: 10px 12px; border-radius: 12px; background: var(--err-bg); border: 1px solid var(--err-bd); color: var(--err); font-size: 12.5px; font-weight: 600; text-align: center; }
  form { display: flex; flex-direction: column; gap: 12px; }
  label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 600; color: var(--muted); }
  input { width: 100%%; height: 46px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--panel); color: var(--text); font-size: 15px; outline: none; }
  input:focus { border-color: var(--accent); }
  .btn { width: 100%%; height: 46px; border: none; border-radius: 12px; background: var(--ok); color: #04120d; font-size: 14.5px; font-weight: 800; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; }
  .btn-ghost { background: var(--panel); border: 1px solid var(--border); color: var(--text); font-weight: 600; font-size: 13px; height: 40px; }
  .ca-wrap { border-top: 1px solid var(--border); padding-top: 14px; display: flex; flex-direction: column; gap: 8px; }
  .ca-btn { width: 100%%; min-height: 40px; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--border); background: var(--panel); color: var(--text); font-size: 12.5px; font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
  .ca-btn svg { width: 16px; height: 16px; color: var(--ok); flex-shrink: 0; }
  .foot { text-align: center; font-size: 11px; color: var(--dim); line-height: 1.45; }
`, accentBG, accent, accentBG, accentBD)
}

const maxnetShieldSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`
const caDownloadSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`

func portalCABlockHTML() string {
	return `<div class="ca-wrap">
      <a class="ca-btn" href="/daypart-ca.crt" download="maxnet-block-ca.crt">` + caDownloadSVG + `<span>Download CA Certificate</span></a>
      <div class="foot">Install the router CA certificate to get clean HTTPS pages without browser warnings.</div>
    </div>`
}

func renderPortalLoginHTML(ruleName, devName, greeting, errMsg string) string {
	greetHTML := ""
	if strings.TrimSpace(greeting) != "" {
		greetHTML = `<div class="greet-box">` + html.EscapeString(greeting) + `</div>`
	}
	errHTML := ""
	if strings.TrimSpace(errMsg) != "" {
		errHTML = `<div class="err">` + html.EscapeString(errMsg) + `</div>`
	}
	sub := "Enter your username and password to access the internet."
	if strings.TrimSpace(devName) != "" {
		sub = fmt.Sprintf("Sign in for %s to access the internet.", html.EscapeString(devName))
	}
	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light">
<title>Sign in to Access Internet · MAXNET</title>
<style>%s</style>
</head>
<body>
  <main class="card">
    <header class="top">
      <div class="brand">%s<span>MAXNET</span></div>
      <span class="pill">Sign In</span>
    </header>
    <section class="hero">
      <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="M21 2l-9.6 9.6"/><path d="M15.5 7.5l3 3"/></svg></div>
      <h1>Sign in to Access Internet</h1>
      <p class="sub">%s</p>
      %s
    </section>
    %s
    <form method="post" action="/portal/login" autocomplete="off">
      <label>Username<input name="username" type="text" placeholder="Enter username" autocapitalize="none" required autofocus></label>
      <label>Password<input name="password" type="password" placeholder="Enter password" required></label>
      <button type="submit" class="btn">Sign In &amp; Connect</button>
    </form>
    %s
    <div class="foot">%s</div>
  </main>
</body>
</html>`,
		portalShellCSS("#10b981", "rgba(16,185,129,.13)", "rgba(16,185,129,.32)"),
		maxnetShieldSVG,
		sub,
		greetHTML,
		errHTML,
		portalCABlockHTML(),
		html.EscapeString(fallbackStr(ruleName, "MAXNET Wi-Fi")),
	)
}

func renderPortalGreetingHTML(ruleName, devName, msg string) string {
	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light">
<title>Welcome · MAXNET</title>
<style>%s</style>
</head>
<body>
  <main class="card">
    <header class="top">
      <div class="brand">%s<span>MAXNET</span></div>
      <span class="pill">Welcome</span>
    </header>
    <section class="hero">
      <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 4.9L19 9.8l-4 3.4 1.2 5.2L12 15.7 7.8 18.4 9 13.2 5 9.8l5.1-1.9L12 3z"/></svg></div>
      <h1>Welcome!</h1>
      <div class="greet-box">%s</div>
      <p class="sub">Connected as <b>%s</b></p>
    </section>
    <form method="post" action="/portal/greeting">
      <button type="submit" class="btn">Continue to Internet</button>
    </form>
    %s
    <div class="foot">%s</div>
  </main>
</body>
</html>`,
		portalShellCSS("#38bdf8", "rgba(56,189,248,.13)", "rgba(56,189,248,.32)"),
		maxnetShieldSVG,
		html.EscapeString(msg),
		html.EscapeString(fallbackStr(devName, "Device")),
		portalCABlockHTML(),
		html.EscapeString(fallbackStr(ruleName, "MAXNET Wi-Fi")),
	)
}

func renderPortalWelcomeDoneHTML(devName, greeting string) string {
	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light">
<title>Connected · MAXNET</title>
<style>%s</style>
</head>
<body>
  <main class="card">
    <header class="top">
      <div class="brand">%s<span>MAXNET</span></div>
      <span class="pill">Connected</span>
    </header>
    <section class="hero">
      <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h1>You're Connected!</h1>
      <div class="greet-box">%s</div>
      <p class="sub"><b>%s</b> now has internet access.</p>
    </section>
    <form method="post" action="/portal/logout"><button type="submit" class="btn btn-ghost">Sign Out</button></form>
    %s
  </main>
</body>
</html>`,
		portalShellCSS("#10b981", "rgba(16,185,129,.13)", "rgba(16,185,129,.32)"),
		maxnetShieldSVG,
		html.EscapeString(greeting),
		html.EscapeString(fallbackStr(devName, "Your device")),
		portalCABlockHTML(),
	)
}

func renderPortalConnectedHTML(devName string) string {
	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light">
<title>Connected · MAXNET</title>
<style>%s</style>
</head>
<body>
  <main class="card">
    <header class="top">
      <div class="brand">%s<span>MAXNET</span></div>
      <span class="pill">Online</span>
    </header>
    <section class="hero">
      <div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h1>Internet Ready</h1>
      <p class="sub"><b>%s</b> is connected to MAXNET Wi-Fi.</p>
    </section>
    <form method="post" action="/portal/logout"><button type="submit" class="btn btn-ghost">Sign Out</button></form>
    %s
  </main>
</body>
</html>`,
		portalShellCSS("#10b981", "rgba(16,185,129,.13)", "rgba(16,185,129,.32)"),
		maxnetShieldSVG,
		html.EscapeString(fallbackStr(devName, "Your device")),
		portalCABlockHTML(),
	)
}

func fallbackStr(s, def string) string {
	s = strings.TrimSpace(s)
	if s == "" {
		return def
	}
	return s
}
