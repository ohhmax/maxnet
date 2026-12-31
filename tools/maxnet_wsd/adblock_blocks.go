// MAXNET Router OS — adblock_blocks
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	adblockConfigPath      = "/etc/maxnet_adblock.json"
	adblockRemoteCachePath = "/tmp/maxnet_adblock_remote.json"
	deviceBlocksConfigPath = "/etc/maxnet_device_blocks.json"
	adblockMaxRules        = 12000
	adblockDnsConfName     = "90-maxnet-adblock.conf"
	deviceBlockNftTable    = "maxnet_blocks"
)

var (
	reSafeDomain = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$`)
	reSafeMAC    = regexp.MustCompile(`^[0-9a-f]{2}(:[0-9a-f]{2}){5}$`)
	reSafeHHMM   = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)
)

func sanitizeDomain(raw string) string {
	d := strings.ToLower(strings.TrimSpace(raw))
	d = strings.TrimPrefix(d, "https://")
	d = strings.TrimPrefix(d, "http://")
	if idx := strings.IndexAny(d, "/?#:"); idx >= 0 {
		d = d[:idx]
	}
	d = strings.TrimPrefix(d, "www.")
	d = strings.Trim(d, ". ")
	if len(d) > 250 || !reSafeDomain.MatchString(d) {
		return ""
	}
	return d
}

func sanitizeMAC(raw string) string {
	m := strings.ToLower(strings.TrimSpace(raw))
	if !reSafeMAC.MatchString(m) {
		return ""
	}
	return m
}

func sanitizeHHMM(raw string) string {
	s := strings.TrimSpace(raw)
	if !reSafeHHMM.MatchString(s) {
		return ""
	}
	return s
}

func parseHHMMMinutes(s string) (int, bool) {
	if !reSafeHHMM.MatchString(s) {
		return 0, false
	}
	h, _ := strconv.Atoi(s[:2])
	m, _ := strconv.Atoi(s[3:])
	return h*60 + m, true
}

// ==================== GLOBAL AD BLOCKER ====================

type adblockConfig struct {
	Enabled       bool            `json:"enabled"`
	Presets       map[string]bool `json:"presets"`
	CustomBlocked []string        `json:"custom_blocked"`
	CustomAllowed []string        `json:"custom_allowed"`
	LastUpdated   int64           `json:"last_updated"`
	RuleCount     int             `json:"rule_count"`
	UpdateStatus  string          `json:"update_status"`
}

var builtinAdblockPresets = map[string][]string{
	"ads": {
		"doubleclick.net", "googlesyndication.com", "googleadservices.com", "google-analytics.com",
		"googletagmanager.com", "googletagservices.com", "adservice.google.com", "pagead2.googlesyndication.com",
		"adnxs.com", "adsrvr.org", "advertising.com", "admob.com", "unityads.unity3d.com", "applovin.com",
		"ironsrc.com", "vungle.com", "chartboost.com", "inmobi.com", "mopub.com", "taboola.com", "outbrain.com",
		"popads.net", "popcash.net", "propellerads.com", "mgid.com", "revcontent.com", "criteo.com", "criteo.net",
		"pubmatic.com", "rubiconproject.com", "openx.net", "casalemedia.com", "adform.net", "adsafeprotected.com",
		"amazon-adsystem.com", "ads.yahoo.com", "media.net", "adcolony.com", "smartadserver.com", "yieldmo.com",
		"sharethrough.com", "bidswitch.net", "adroll.com", "exponential.com", "quantserve.com", "scorecardresearch.com",
	},
	"trackers": {
		"app-measurement.com", "firebaseinstallations.googleapis.com", "adjust.com", "appsflyer.com", "branch.io",
		"mixpanel.com", "segment.io", "segment.com", "amplitude.com", "hotjar.com", "fullstory.com", "clarity.ms",
		"mouseflow.com", "crazyegg.com", "heapanalytics.com", "bugsnag.com", "newrelic.com", "nr-data.net",
		"demdex.net", "omtrdc.net", "bluekai.com", "exelator.com", "agkn.com", "krxd.net", "rlcdn.com",
		"events.data.microsoft.com", "telemetry.microsoft.com", "vortex.data.microsoft.com", "settings-win.data.microsoft.com",
		"metrics.icloud.com", "pixel.facebook.com", "an.facebook.com", "analytics.tiktok.com", "log-va.tiktokv.com",
		"data.flurry.com", "crashlytics.com", "stats.wp.com", "pixel.wp.com", "mc.yandex.ru", "matomo.org",
	},
	"malware": {
		"coinhive.com", "coin-hive.com", "jsecoin.com", "cryptoloot.pro", "minero.cc", "webminepool.com",
		"monerominer.rocks", "ppoi.org", "authedmine.com", "malware-check.disconnect.me", "2no.co", "iplogger.org",
		"iplogger.com", "grabify.link", "blasze.com", "ps3cfw.com", "ezstat.ru", "027.ir", "urlz.fr",
	},
	"adult": {},
	"social_video": {
		"tiktok.com", "tiktokcdn.com", "tiktokv.com", "musical.ly", "byteoversea.com", "instagram.com",
		"cdninstagram.com", "facebook.com", "fbcdn.net", "snapchat.com", "sc-cdn.net", "reddit.com", "redd.it",
	},
}

var remoteAdblockListURLs = map[string]string{
	"ads":      "https://adaway.org/hosts.txt",
	"trackers": "https://raw.githubusercontent.com/Perflyst/PiHoleBlocklist/master/SmartTV.txt",
}

const (
	adblockRemoteCacheTTL       = 24 * time.Hour
	adblockRemoteCacheMaxKeys   = 16
	adblockRemoteMaxDomainsEach = 50000
)

type adblockManager struct {
	mu            sync.RWMutex
	applyMu       sync.Mutex
	cfg           adblockConfig
	remoteCache   map[string][]string
	remoteCacheAt map[string]time.Time
	updating      bool
	dnsConfDirFn  func() string
	reloadFn      func() error
}

func (m *adblockManager) pruneRemoteCacheLocked(now time.Time) {
	if m.remoteCacheAt == nil {
		m.remoteCacheAt = make(map[string]time.Time)
	}
	for k, ts := range m.remoteCacheAt {
		if now.Sub(ts) > adblockRemoteCacheTTL {
			delete(m.remoteCache, k)
			delete(m.remoteCacheAt, k)
		}
	}
	for k := range m.remoteCache {
		if len(m.remoteCache[k]) > adblockRemoteMaxDomainsEach {
			m.remoteCache[k] = m.remoteCache[k][:adblockRemoteMaxDomainsEach]
		}
		if _, ok := m.remoteCacheAt[k]; !ok {
			m.remoteCacheAt[k] = now
		}
	}
	for len(m.remoteCache) > adblockRemoteCacheMaxKeys {
		var oldestKey string
		var oldestTS time.Time
		for k, ts := range m.remoteCacheAt {
			if oldestKey == "" || ts.Before(oldestTS) {
				oldestKey = k
				oldestTS = ts
			}
		}
		if oldestKey == "" {
			break
		}
		delete(m.remoteCache, oldestKey)
		delete(m.remoteCacheAt, oldestKey)
	}
}

var adblockMgr = &adblockManager{
	cfg: adblockConfig{
		Enabled: false,
		Presets: map[string]bool{
			"ads":          true,
			"trackers":     true,
			"malware":      true,
			"adult":        false,
			"social_video": false,
		},
		CustomBlocked: []string{},
		CustomAllowed: []string{},
	},
	remoteCache: make(map[string][]string),
}

func (m *adblockManager) findDnsDir() string {
	if m.dnsConfDirFn != nil {
		return m.dnsConfDirFn()
	}
	return obsCol.findDnsmasqDropinDir()
}

func (m *adblockManager) load() {
	raw, err := os.ReadFile(adblockConfigPath)
	if err == nil {
		var c adblockConfig
		if json.Unmarshal(raw, &c) == nil {
			if c.Presets == nil {
				c.Presets = map[string]bool{"ads": true, "trackers": true, "malware": true}
			}
			if c.CustomBlocked == nil {
				c.CustomBlocked = []string{}
			}
			if c.CustomAllowed == nil {
				c.CustomAllowed = []string{}
			}
			m.mu.Lock()
			m.cfg = c
			m.mu.Unlock()
		}
	}
	if rcRaw, err := os.ReadFile(adblockRemoteCachePath); err == nil {
		var rc map[string][]string
		if json.Unmarshal(rcRaw, &rc) == nil && len(rc) > 0 {
			m.mu.Lock()
			m.remoteCache = rc
			m.pruneRemoteCacheLocked(time.Now())
			m.mu.Unlock()
		}
	}
}

func (m *adblockManager) saveRemoteCacheLocked() {
	if b, err := json.Marshal(m.remoteCache); err == nil {
		tmp := adblockRemoteCachePath + ".tmp"
		if os.WriteFile(tmp, b, 0600) == nil {
			_ = os.Rename(tmp, adblockRemoteCachePath)
		}
	}
}

func (m *adblockManager) presetBlockingDomainLocked(dom string) string {
	allow := make(map[string]struct{}, len(m.cfg.CustomAllowed))
	for _, a := range m.cfg.CustomAllowed {
		if d := sanitizeDomain(a); d != "" {
			allow[d] = struct{}{}
		}
	}
	if !m.cfg.Enabled || isDomainWhitelisted(dom, allow) {
		return ""
	}
	matches := func(blocked string) bool {
		return dom == blocked || strings.HasSuffix(dom, "."+blocked)
	}
	for key, on := range m.cfg.Presets {
		if !on {
			continue
		}
		for _, p := range builtinAdblockPresets[key] {
			if matches(sanitizeDomain(p)) {
				return key
			}
		}
		for _, p := range m.remoteCache[key] {
			if matches(sanitizeDomain(p)) {
				return key
			}
		}
	}
	return ""
}

func (m *adblockManager) buildAllowedLocked() []string {
	seen := make(map[string]struct{}, len(m.cfg.CustomAllowed))
	out := make([]string, 0, len(m.cfg.CustomAllowed))
	for _, raw := range m.cfg.CustomAllowed {
		d := sanitizeDomain(raw)
		if d == "" {
			continue
		}
		if _, ok := seen[d]; ok {
			continue
		}
		seen[d] = struct{}{}
		out = append(out, d)
	}
	sort.Strings(out)
	return out
}

func buildAdblockConfContent(rules, allowed []string) string {
	var sb strings.Builder
	sb.WriteString("# MAXNET Ad Blocker (auto-generated)\n")
	for _, d := range rules {
		sb.WriteString("address=/")
		sb.WriteString(d)
		sb.WriteString("/0.0.0.0\naddress=/")
		sb.WriteString(d)
		sb.WriteString("/::\n")
	}
	// Emit server=/<domain>/# so whitelisted domains & subdomains override parent address= blocks.
	for _, d := range allowed {
		sb.WriteString("server=/")
		sb.WriteString(d)
		sb.WriteString("/#\n")
	}
	return sb.String()
}

func defaultDnsmasqReloadAndWait() error {
	oldPID := currentDnsmasqPID()
	if err := runCmdTimeout(10*time.Second, "/etc/init.d/dnsmasq", "reload"); err != nil {
		return err
	}
	// procd restarts dnsmasq asynchronously; wait briefly until the new instance accepts DNS queries.
	deadline := time.Now().Add(1500 * time.Millisecond)
	for time.Now().Before(deadline) {
		pid := currentDnsmasqPID()
		if pid != "" && (oldPID == "" || pid != oldPID) && probeLocalDnsOnce() {
			return nil
		}
		time.Sleep(80 * time.Millisecond)
	}
	return nil
}

func currentDnsmasqPID() string {
	out, err := outputCmdTimeout(3*time.Second, "pidof", "dnsmasq")
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func probeLocalDnsOnce() bool {
	c, err := net.DialTimeout("udp", "127.0.0.1:53", 120*time.Millisecond)
	if err != nil {
		return false
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(150 * time.Millisecond))
	// Minimal DNS query for "localhost" A record.
	pkt := []byte{
		0x12, 0x34, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
		0x09, 'l', 'o', 'c', 'a', 'l', 'h', 'o', 's', 't', 0x00, 0x00, 0x01, 0x00, 0x01,
	}
	if _, err := c.Write(pkt); err != nil {
		return false
	}
	var buf [64]byte
	n, err := c.Read(buf[:])
	return err == nil && n >= 12
}

func (m *adblockManager) saveLocked() {
	if b, err := json.MarshalIndent(m.cfg, "", "  "); err == nil {
		tmp := adblockConfigPath + ".tmp"
		if os.WriteFile(tmp, b, 0600) == nil {
			_ = os.Rename(tmp, adblockConfigPath)
		}
	}
}

func isDomainWhitelisted(dom string, allow map[string]struct{}) bool {
	if _, ok := allow[dom]; ok {
		return true
	}
	parts := strings.Split(dom, ".")
	for i := 1; i < len(parts)-1; i++ {
		if _, ok := allow[strings.Join(parts[i:], ".")]; ok {
			return true
		}
	}
	return false
}

func (m *adblockManager) buildRulesLocked() []string {
	allow := make(map[string]struct{}, len(m.cfg.CustomAllowed))
	for _, a := range m.cfg.CustomAllowed {
		if d := sanitizeDomain(a); d != "" {
			allow[d] = struct{}{}
		}
	}
	seen := make(map[string]struct{}, 1024)
	add := func(raw string) {
		if len(seen) >= adblockMaxRules {
			return
		}
		d := sanitizeDomain(raw)
		if d == "" || isDomainWhitelisted(d, allow) {
			return
		}
		seen[d] = struct{}{}
	}
	for _, d := range m.cfg.CustomBlocked {
		add(d)
	}
	presetKeys := make([]string, 0, len(m.cfg.Presets))
	for key, on := range m.cfg.Presets {
		if on {
			presetKeys = append(presetKeys, key)
		}
	}
	sort.Strings(presetKeys)
	for _, key := range presetKeys {
		for _, d := range builtinAdblockPresets[key] {
			add(d)
		}
		for _, d := range m.remoteCache[key] {
			add(d)
		}
	}
	out := make([]string, 0, len(seen))
	for d := range seen {
		out = append(out, d)
	}
	sort.Strings(out)
	return out
}

func (m *adblockManager) reloadDns() error {
	if m.reloadFn != nil {
		return m.reloadFn()
	}
	return defaultDnsmasqReloadAndWait()
}

func (m *adblockManager) apply() error {
	m.applyMu.Lock()
	defer m.applyMu.Unlock()

	dir := m.findDnsDir()
	m.mu.Lock()
	en := m.cfg.Enabled
	rules := []string(nil)
	allowed := []string(nil)
	if en {
		if len(m.remoteCache) == 0 {
			if rcRaw, err := os.ReadFile(adblockRemoteCachePath); err == nil {
				var rc map[string][]string
				if json.Unmarshal(rcRaw, &rc) == nil && len(rc) > 0 {
					m.remoteCache = rc
				}
			}
		}
		m.pruneRemoteCacheLocked(time.Now())
		rules = m.buildRulesLocked()
		allowed = m.buildAllowedLocked()
		m.cfg.RuleCount = len(rules)
	} else {
		m.cfg.RuleCount = 0
		if len(m.remoteCache) > 0 {
			m.remoteCache = make(map[string][]string)
			m.remoteCacheAt = make(map[string]time.Time)
		}
	}
	m.saveLocked()
	m.mu.Unlock()

	if dir == "" {
		return nil
	}
	confPath := filepath.Join(dir, adblockDnsConfName)
	if !en || len(rules) == 0 {
		if err := os.Remove(confPath); err == nil {
			_ = m.reloadDns()
		}
		return nil
	}
	content := buildAdblockConfContent(rules, allowed)
	if prev, err := os.ReadFile(confPath); err == nil && string(prev) == content {
		return nil
	}
	tmp := confPath + ".tmp"
	if err := os.WriteFile(tmp, []byte(content), 0644); err != nil {
		return err
	}
	if err := os.Rename(tmp, confPath); err != nil {
		return err
	}
	_ = m.reloadDns()
	return nil
}

func (m *adblockManager) fetchRemoteLists() {
	m.mu.Lock()
	if m.updating {
		m.mu.Unlock()
		return
	}
	m.updating = true
	m.cfg.UpdateStatus = "Updating..."
	active := make(map[string]bool, len(m.cfg.Presets))
	for k, v := range m.cfg.Presets {
		active[k] = v
	}
	m.mu.Unlock()

	defer func() {
		m.mu.Lock()
		m.updating = false
		m.mu.Unlock()
	}()

	client := &http.Client{Timeout: 10 * time.Second}
	fetchedAny := 0
	for preset, url := range remoteAdblockListURLs {
		if !active[preset] {
			continue
		}
		resp, err := client.Get(url)
		if err != nil || resp.StatusCode != 200 {
			if resp != nil {
				_ = resp.Body.Close()
			}
			continue
		}
		doms := parseHostsOrDomainList(io.LimitReader(resp.Body, 2*1024*1024), 5000)
		_ = resp.Body.Close()
		if len(doms) > 0 {
			now := time.Now()
			m.mu.Lock()
			if !m.cfg.Enabled {
				m.mu.Unlock()
				break
			}
			if m.remoteCacheAt == nil {
				m.remoteCacheAt = make(map[string]time.Time)
			}
			m.remoteCache[preset] = doms
			m.remoteCacheAt[preset] = now
			m.pruneRemoteCacheLocked(now)
			m.mu.Unlock()
			fetchedAny += len(doms)
		}
	}

	m.mu.Lock()
	m.cfg.LastUpdated = time.Now().Unix()
	if !m.cfg.Enabled {
		m.cfg.UpdateStatus = "Ad blocker disabled"
		m.saveLocked()
		m.mu.Unlock()
		_ = m.apply()
		return
	}
	if fetchedAny > 0 {
		m.cfg.UpdateStatus = fmt.Sprintf("Synced %d remote rules", fetchedAny)
		m.saveRemoteCacheLocked()
	} else {
		m.cfg.UpdateStatus = "Using built-in lists (offline or unreachable)"
	}
	m.saveLocked()
	m.mu.Unlock()
	_ = m.apply()
}

func parseHostsOrDomainList(r io.Reader, limit int) []string {
	out := make([]string, 0, 512)
	sc := bufio.NewScanner(r)
	for sc.Scan() && len(out) < limit {
		ln := strings.TrimSpace(sc.Text())
		if ln == "" || strings.HasPrefix(ln, "#") || strings.HasPrefix(ln, "!") {
			continue
		}
		if idx := strings.IndexByte(ln, '#'); idx >= 0 {
			ln = strings.TrimSpace(ln[:idx])
		}
		fd := strings.Fields(ln)
		cand := ""
		if len(fd) >= 2 && (fd[0] == "0.0.0.0" || fd[0] == "127.0.0.1") {
			cand = fd[1]
		} else if len(fd) == 1 {
			cand = fd[0]
		}
		if cand == "" || cand == "localhost" || strings.HasSuffix(cand, ".local") {
			continue
		}
		if d := sanitizeDomain(cand); d != "" {
			out = append(out, d)
		}
	}
	return out
}

func appendUniqueStr(arr []string, val string) []string {
	for _, x := range arr {
		if x == val {
			return arr
		}
	}
	return append(arr, val)
}

func removeStr(arr []string, val string) []string {
	out := arr[:0]
	for _, x := range arr {
		if x != val {
			out = append(out, x)
		}
	}
	return out
}

// ==================== PER-DEVICE SCHEDULED WEBSITE BLOCKER ====================

type deviceBlockRule struct {
	ID         string `json:"id"`
	MAC        string `json:"mac"`
	IP         string `json:"ip"`
	DeviceName string `json:"device_name,omitempty"`
	Domain     string `json:"domain"`
	Enabled    bool   `json:"enabled"`
	Always     bool   `json:"always"`
	Days       []int  `json:"days,omitempty"` // 1=Mon..7=Sun (empty = every day)
	StartTime  string `json:"start_time"`     // "HH:MM"
	EndTime    string `json:"end_time"`       // "HH:MM"
	ActiveNow  bool   `json:"active_now"`
	CreatedTS  int64  `json:"created_ts"`
}

func isRuleActiveAt(r deviceBlockRule, now time.Time) bool {
	if !r.Enabled {
		return false
	}
	if r.Always || (len(r.Days) == 0 && (r.StartTime == "" || r.EndTime == "")) {
		return true
	}
	if len(r.Days) > 0 {
		isoDay := int(now.Weekday())
		if isoDay == 0 {
			isoDay = 7
		}
		dayOK := false
		for _, d := range r.Days {
			if d == isoDay {
				dayOK = true
				break
			}
		}
		if !dayOK {
			return false
		}
	}
	if r.StartTime == "" || r.EndTime == "" {
		return true
	}
	st, ok1 := parseHHMMMinutes(r.StartTime)
	et, ok2 := parseHHMMMinutes(r.EndTime)
	if !ok1 || !ok2 || st == et {
		return true
	}
	cur := now.Hour()*60 + now.Minute()
	if st < et {
		return cur >= st && cur < et
	}
	// Overnight window (e.g., 22:00 -> 06:00)
	return cur >= st || cur < et
}

func expandBlockDomains(domain string) []string {
	d := sanitizeDomain(domain)
	if d == "" {
		return nil
	}
	set := map[string]struct{}{d: {}, "www." + d: {}}
	for _, rule := range obsAppRules {
		matched := false
		for _, sfx := range rule.Suffix {
			if d == sfx || strings.HasSuffix(d, "."+sfx) {
				matched = true
				break
			}
		}
		if matched {
			for _, sfx := range rule.Suffix {
				set[sfx] = struct{}{}
				if strings.Count(sfx, ".") == 1 {
					set["www."+sfx] = struct{}{}
				}
			}
		}
	}
	out := make([]string, 0, len(set))
	for k := range set {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

type deviceBlockManager struct {
	mu           sync.RWMutex
	nftMu        sync.Mutex
	rules        []deviceBlockRule
	resolvedIPs  map[string][]net.IP // root domain -> resolved IPv4/IPv6
	lastLookupTS int64
	lastNftSig   string
	nftExecFn    func(args []string, stdin string) error
}

var devBlockMgr = &deviceBlockManager{
	rules:       []deviceBlockRule{},
	resolvedIPs: make(map[string][]net.IP),
}

func (m *deviceBlockManager) load() {
	raw, err := os.ReadFile(deviceBlocksConfigPath)
	if err != nil {
		return
	}
	var list []deviceBlockRule
	if json.Unmarshal(raw, &list) != nil {
		return
	}
	m.mu.Lock()
	m.rules = list
	m.mu.Unlock()
}

func (m *deviceBlockManager) saveLocked() {
	if b, err := json.MarshalIndent(m.rules, "", "  "); err == nil {
		tmp := deviceBlocksConfigPath + ".tmp"
		if os.WriteFile(tmp, b, 0600) == nil {
			_ = os.Rename(tmp, deviceBlocksConfigPath)
		}
	}
}

func (m *deviceBlockManager) hasEnabledRules() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, r := range m.rules {
		if r.Enabled {
			return true
		}
	}
	return false
}

func (m *deviceBlockManager) ruleCount() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.rules)
}

func (m *deviceBlockManager) list(ip, mac string) []deviceBlockRule {
	now := time.Now()
	cleanIP := strings.TrimSpace(ip)
	cleanMAC := strings.ToLower(strings.TrimSpace(mac))
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make([]deviceBlockRule, 0, len(m.rules))
	for _, r := range m.rules {
		if cleanIP != "" && cleanMAC != "" {
			if r.MAC != cleanMAC && r.IP != cleanIP {
				continue
			}
		} else if cleanMAC != "" && r.MAC != cleanMAC {
			continue
		} else if cleanIP != "" && r.IP != cleanIP {
			continue
		}
		cp := r
		cp.ActiveNow = isRuleActiveAt(cp, now)
		out = append(out, cp)
	}
	return out
}

var blockLookupMu sync.Mutex

func (m *deviceBlockManager) refreshDomainIPs(domains []string) {
	blockLookupMu.Lock()
	defer blockLookupMu.Unlock()
	resolver := &net.Resolver{}
	for _, dom := range domains {
		expanded := expandBlockDomains(dom)
		ipSet := make(map[string]net.IP)
		// 1. Snapshot observatoryCollector domain->IPs quickly under RLock
		obsCol.mu.RLock()
		domSnap := make(map[string][]string, len(obsCol.domainToIPs))
		for fullDom, ips := range obsCol.domainToIPs {
			list := make([]string, 0, len(ips))
			for ipStr := range ips {
				list = append(list, ipStr)
			}
			domSnap[fullDom] = list
		}
		obsCol.mu.RUnlock()
		for fullDom, ips := range domSnap {
			for _, ex := range expanded {
				if fullDom == ex || strings.HasSuffix(fullDom, "."+ex) {
					for _, ipStr := range ips {
						if p := net.ParseIP(ipStr); p != nil {
							ipSet[p.String()] = p
						}
					}
					break
				}
			}
		}
		// 2. Active DNS lookup with 2s timeout (max 10 per rule)
		lim := len(expanded)
		if lim > 10 {
			lim = 10
		}
		for i := 0; i < lim; i++ {
			fqdn := strings.TrimSuffix(expanded[i], ".")
			if fqdn == "" {
				continue
			}
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			addrs, err := resolver.LookupIPAddr(ctx, fqdn+".")
			cancel()
			if err == nil {
				for _, a := range addrs {
					if a.IP != nil && !a.IP.IsLoopback() && !a.IP.IsUnspecified() {
						ipSet[a.IP.String()] = a.IP
					}
				}
			}
		}
		list := make([]net.IP, 0, len(ipSet))
		for _, ip := range ipSet {
			list = append(list, ip)
		}
		sort.Slice(list, func(i, j int) bool { return list[i].String() < list[j].String() })
		m.mu.Lock()
		m.resolvedIPs[dom] = list
		m.mu.Unlock()
	}
	m.mu.Lock()
	m.lastLookupTS = time.Now().Unix()
	m.mu.Unlock()
}

func (m *deviceBlockManager) execNft(args []string, stdin string) error {
	if m.nftExecFn != nil {
		return m.nftExecFn(args, stdin)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "nft", args...)
	if stdin != "" {
		cmd.Stdin = strings.NewReader(stdin)
	}
	return cmd.Run()
}

func (m *deviceBlockManager) deleteNftTableLocked(force bool) {
	m.mu.Lock()
	prevSig := m.lastNftSig
	m.lastNftSig = ""
	m.mu.Unlock()
	if force || prevSig != "" {
		_ = m.execNft([]string{"delete", "table", "inet", deviceBlockNftTable}, "")
	}
}

func (m *deviceBlockManager) needsLookup() bool {
	now := time.Now()
	m.mu.RLock()
	defer m.mu.RUnlock()
	hasActive := false
	for _, r := range m.rules {
		if isRuleActiveAt(r, now) {
			hasActive = true
			if len(m.resolvedIPs[r.Domain]) == 0 {
				return true
			}
		}
	}
	return hasActive && now.Unix()-m.lastLookupTS >= 60
}

// syncNftNow applies or removes nftables rules immediately using cached IPs (zero blocking DNS lookups).
func (m *deviceBlockManager) syncNftNow(forceDelete bool) {
	m.nftMu.Lock()
	defer m.nftMu.Unlock()

	now := time.Now()
	m.mu.RLock()
	activeRules := make([]deviceBlockRule, 0)
	for _, r := range m.rules {
		if isRuleActiveAt(r, now) {
			activeRules = append(activeRules, r)
		}
	}
	m.mu.RUnlock()

	if len(activeRules) == 0 {
		m.deleteNftTableLocked(forceDelete)
		return
	}

	var sb strings.Builder
	sb.WriteString("add table inet " + deviceBlockNftTable + "\n")
	sb.WriteString("flush table inet " + deviceBlockNftTable + "\n")
	sb.WriteString("add chain inet " + deviceBlockNftTable + " forward { type filter hook forward priority filter - 8; policy accept; }\n")

	ruleLines := 0
	m.mu.RLock()
	for _, r := range activeRules {
		ips := m.resolvedIPs[r.Domain]
		var v4s, v6s []string
		seen4, seen6 := map[string]bool{}, map[string]bool{}
		for _, ip := range ips {
			if p4 := ip.To4(); p4 != nil {
				s := p4.String()
				if !seen4[s] {
					seen4[s] = true
					v4s = append(v4s, s)
				}
			} else if ip.To16() != nil {
				s := ip.String()
				if !seen6[s] {
					seen6[s] = true
					v6s = append(v6s, s)
				}
			}
		}
		if len(v4s) == 0 && len(v6s) == 0 {
			continue
		}
		sort.Strings(v4s)
		sort.Strings(v6s)
		if len(v4s) > 128 {
			v4s = v4s[:128]
		}
		if len(v6s) > 128 {
			v6s = v6s[:128]
		}
		srcCond := ""
		if mac := sanitizeMAC(r.MAC); mac != "" {
			srcCond = "ether saddr " + mac
		} else if p := net.ParseIP(r.IP); p != nil && p.To4() != nil {
			srcCond = "ip saddr " + p.To4().String()
		} else {
			continue
		}
		if len(v4s) > 0 {
			sb.WriteString(fmt.Sprintf("add rule inet %s forward %s ip daddr { %s } counter drop\n", deviceBlockNftTable, srcCond, strings.Join(v4s, ", ")))
			ruleLines++
		}
		if len(v6s) > 0 && strings.HasPrefix(srcCond, "ether saddr ") {
			sb.WriteString(fmt.Sprintf("add rule inet %s forward %s ip6 daddr { %s } counter drop\n", deviceBlockNftTable, srcCond, strings.Join(v6s, ", ")))
			ruleLines++
		}
	}
	m.mu.RUnlock()

	if ruleLines == 0 {
		m.deleteNftTableLocked(forceDelete)
		return
	}
	script := sb.String()
	m.mu.Lock()
	if script == m.lastNftSig && !forceDelete {
		m.mu.Unlock()
		return
	}
	m.lastNftSig = script
	m.mu.Unlock()

	if err := m.execNft([]string{"-f", "-"}, script); err != nil {
		m.mu.Lock()
		m.lastNftSig = ""
		m.mu.Unlock()
	}
}

func (m *deviceBlockManager) syncNft(forceLookup bool) {
	now := time.Now()
	m.mu.RLock()
	domSet := make(map[string]struct{})
	hasActive := false
	for _, r := range m.rules {
		if isRuleActiveAt(r, now) {
			hasActive = true
			domSet[r.Domain] = struct{}{}
		}
	}
	lastLookup := m.lastLookupTS
	m.mu.RUnlock()

	if !hasActive {
		m.syncNftNow(false)
		return
	}
	if forceLookup || now.Unix()-lastLookup >= 60 {
		doms := make([]string, 0, len(domSet))
		for d := range domSet {
			doms = append(doms, d)
		}
		m.refreshDomainIPs(doms)
	}
	m.syncNftNow(false)
}

func startAdblockAndBlocksManager() {
	adblockMgr.load()
	devBlockMgr.load()
	go func() {
		// Preserve an existing large remote-synced drop-in across daemon restarts when /tmp cache is cold.
		preserveExisting := false
		adblockMgr.mu.RLock()
		if adblockMgr.cfg.Enabled && len(adblockMgr.remoteCache) == 0 && adblockMgr.cfg.RuleCount > 100 {
			if dir := adblockMgr.findDnsDir(); dir != "" {
				if fi, err := os.Stat(filepath.Join(dir, adblockDnsConfName)); err == nil && fi.Size() > 1024 {
					preserveExisting = true
				}
			}
		}
		adblockMgr.mu.RUnlock()
		if preserveExisting {
			go adblockMgr.fetchRemoteLists()
		} else {
			_ = adblockMgr.apply()
		}
		devBlockMgr.syncNftNow(true)
		if devBlockMgr.hasEnabledRules() {
			devBlockMgr.syncNft(true)
		}
		t := time.NewTicker(30 * time.Second)
		defer t.Stop()
		for range t.C {
			if devBlockMgr.hasEnabledRules() {
				devBlockMgr.syncNft(false)
			}
		}
	}()
}

// ==================== UNIFIED HTTP ROUTES ====================

func registerAdblockAndDeviceBlockRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	mux.HandleFunc("/api/adblock", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		stillBlockedBy := ""
		if r.Method == http.MethodPost {
			var req struct {
				Action  string `json:"action"`
				Enabled bool   `json:"enabled"`
				Preset  string `json:"preset"`
				Domain  string `json:"domain"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
				http.Error(w, `{"status":"error","message":"invalid json"}`, http.StatusBadRequest)
				return
			}
			switch req.Action {
			case "set_enabled":
				adblockMgr.mu.Lock()
				adblockMgr.cfg.Enabled = req.Enabled
				adblockMgr.mu.Unlock()
				_ = adblockMgr.apply()
			case "toggle_preset":
				if _, ok := builtinAdblockPresets[req.Preset]; ok {
					adblockMgr.mu.Lock()
					adblockMgr.cfg.Presets[req.Preset] = req.Enabled
					adblockMgr.mu.Unlock()
					_ = adblockMgr.apply()
				}
			case "add_block":
				d := sanitizeDomain(req.Domain)
				if d == "" {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Invalid domain name"})
					return
				}
				adblockMgr.mu.Lock()
				adblockMgr.cfg.CustomBlocked = appendUniqueStr(adblockMgr.cfg.CustomBlocked, d)
				adblockMgr.cfg.CustomAllowed = removeStr(adblockMgr.cfg.CustomAllowed, d)
				adblockMgr.mu.Unlock()
				_ = adblockMgr.apply()
			case "remove_block":
				d := sanitizeDomain(req.Domain)
				adblockMgr.mu.Lock()
				adblockMgr.cfg.CustomBlocked = removeStr(adblockMgr.cfg.CustomBlocked, d)
				if d != "" {
					stillBlockedBy = adblockMgr.presetBlockingDomainLocked(d)
				}
				adblockMgr.mu.Unlock()
				_ = adblockMgr.apply()
			case "add_allow":
				d := sanitizeDomain(req.Domain)
				if d == "" {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Invalid domain name"})
					return
				}
				adblockMgr.mu.Lock()
				adblockMgr.cfg.CustomAllowed = appendUniqueStr(adblockMgr.cfg.CustomAllowed, d)
				adblockMgr.cfg.CustomBlocked = removeStr(adblockMgr.cfg.CustomBlocked, d)
				adblockMgr.mu.Unlock()
				_ = adblockMgr.apply()
			case "remove_allow":
				d := sanitizeDomain(req.Domain)
				adblockMgr.mu.Lock()
				adblockMgr.cfg.CustomAllowed = removeStr(adblockMgr.cfg.CustomAllowed, d)
				adblockMgr.mu.Unlock()
				_ = adblockMgr.apply()
			case "update_lists":
				go adblockMgr.fetchRemoteLists()
			}
		}

		adblockMgr.mu.RLock()
		cfg := adblockMgr.cfg
		updating := adblockMgr.updating
		presetsCopy := make(map[string]bool, len(cfg.Presets))
		for k, v := range cfg.Presets {
			presetsCopy[k] = v
		}
		adblockMgr.mu.RUnlock()

		obsCol.mu.RLock()
		blockedToday := obsCol.dnsBlocked
		lookupsToday := obsCol.dnsLookups
		cacheHits := obsCol.dnsCacheHits
		bypass := obsCol.v2rayDnsBypass
		blkHist := make([]obsBlockedHit, 0, 60)
		for i := 0; i < len(obsCol.blockedHistory) && i < 60; i++ {
			blkHist = append(blkHist, obsCol.blockedHistory[i])
		}
		obsCol.mu.RUnlock()
		cachePct := 0
		if lookupsToday > 0 {
			cachePct = (cacheHits * 100) / lookupsToday
			if cachePct > 100 {
				cachePct = 100
			}
		}
		writeObsJSON(w, r, map[string]any{
			"status":             "ok",
			"enabled":            cfg.Enabled,
			"presets":            presetsCopy,
			"custom_blocked":     cfg.CustomBlocked,
			"custom_allowed":     cfg.CustomAllowed,
			"rule_count":         cfg.RuleCount,
			"last_updated":       cfg.LastUpdated,
			"update_status":      cfg.UpdateStatus,
			"updating":           updating,
			"blocked_today":      blockedToday,
			"lookups_today":      lookupsToday,
			"cache_pct":          cachePct,
			"v2ray_dns_bypass":   bypass,
			"device_block_count": devBlockMgr.ruleCount(),
			"still_blocked_by":   stillBlockedBy,
			"blocked_history":    blkHist,
		})
	})

	mux.HandleFunc("/api/device-blocks", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				Action     string `json:"action"`
				ID         string `json:"id"`
				MAC        string `json:"mac"`
				IP         string `json:"ip"`
				DeviceName string `json:"device_name"`
				Domain     string `json:"domain"`
				Enabled    bool   `json:"enabled"`
				Always     bool   `json:"always"`
				Days       []int  `json:"days"`
				StartTime  string `json:"start_time"`
				EndTime    string `json:"end_time"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
				http.Error(w, `{"status":"error","message":"invalid json"}`, http.StatusBadRequest)
				return
			}
			switch req.Action {
			case "add":
				dom := sanitizeDomain(req.Domain)
				mac := sanitizeMAC(req.MAC)
				ip := strings.TrimSpace(req.IP)
				if net.ParseIP(ip) == nil {
					ip = ""
				}
				if dom == "" {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Enter a valid website domain (e.g. youtube.com)"})
					return
				}
				if mac == "" && ip == "" {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Missing device IP or MAC"})
					return
				}
				st := sanitizeHHMM(req.StartTime)
				et := sanitizeHHMM(req.EndTime)
				days := sanitizeDays(req.Days)
				always := req.Always || (len(days) == 0 && (st == "" || et == ""))
				rule := deviceBlockRule{
					ID:         fmt.Sprintf("blk_%d", time.Now().UnixNano()),
					MAC:        mac,
					IP:         ip,
					DeviceName: strings.TrimSpace(req.DeviceName),
					Domain:     dom,
					Enabled:    true,
					Always:     always,
					Days:       days,
					StartTime:  st,
					EndTime:    et,
					CreatedTS:  time.Now().Unix(),
				}
				devBlockMgr.mu.Lock()
				devBlockMgr.rules = append(devBlockMgr.rules, rule)
				devBlockMgr.saveLocked()
				devBlockMgr.mu.Unlock()
				devBlockMgr.syncNftNow(true)
				go devBlockMgr.syncNft(true)
			case "toggle":
				devBlockMgr.mu.Lock()
				for i := range devBlockMgr.rules {
					if devBlockMgr.rules[i].ID == req.ID {
						devBlockMgr.rules[i].Enabled = req.Enabled
						break
					}
				}
				devBlockMgr.saveLocked()
				devBlockMgr.mu.Unlock()
				// Flush/remove nftables synchronously so pausing unblocks immediately.
				devBlockMgr.syncNftNow(true)
				if devBlockMgr.needsLookup() {
					go devBlockMgr.syncNft(true)
				}
			case "update":
				st := sanitizeHHMM(req.StartTime)
				et := sanitizeHHMM(req.EndTime)
				days := sanitizeDays(req.Days)
				devBlockMgr.mu.Lock()
				for i := range devBlockMgr.rules {
					if devBlockMgr.rules[i].ID == req.ID {
						devBlockMgr.rules[i].Always = req.Always || (len(days) == 0 && (st == "" || et == ""))
						devBlockMgr.rules[i].Days = days
						devBlockMgr.rules[i].StartTime = st
						devBlockMgr.rules[i].EndTime = et
						devBlockMgr.rules[i].Enabled = req.Enabled
						break
					}
				}
				devBlockMgr.saveLocked()
				devBlockMgr.mu.Unlock()
				devBlockMgr.syncNftNow(true)
				if devBlockMgr.needsLookup() {
					go devBlockMgr.syncNft(true)
				}
			case "delete":
				devBlockMgr.mu.Lock()
				filtered := make([]deviceBlockRule, 0, len(devBlockMgr.rules))
				for _, x := range devBlockMgr.rules {
					if x.ID != req.ID {
						filtered = append(filtered, x)
					}
				}
				devBlockMgr.rules = filtered
				devBlockMgr.saveLocked()
				devBlockMgr.mu.Unlock()
				// Delete/rebuild nftables synchronously so removing unblocks immediately.
				devBlockMgr.syncNftNow(true)
				if devBlockMgr.needsLookup() {
					go devBlockMgr.syncNft(true)
				}
			}
		}
		writeObsJSON(w, r, map[string]any{
			"status": "ok",
			"rules":  devBlockMgr.list(r.URL.Query().Get("ip"), r.URL.Query().Get("mac")),
		})
	})
}
