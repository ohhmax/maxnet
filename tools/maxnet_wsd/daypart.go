// MAXNET Router OS — daypart
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bufio"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	daypartConfigPath  = "/etc/maxnet_daypart.json"
	daypartLogsPath    = "/tmp/maxnet_daypart_logs.json"
	daypartNftTable    = "maxnet_daypart"
	daypartBlockPort   = 8099
	daypartMaxLogs     = 1200
	daypartMaxTpl      = 64
	daypartMaxDomains  = 256
	daypartMaxDevices  = 64
	daypartDefaultMsg  = "Blocked by Admin"
	daypartDedupWindow = 5 // seconds for collapsing immediate browser sub-requests
)

type daypartDevice struct {
	MAC      string `json:"mac"`
	IP       string `json:"ip"`
	Name     string `json:"name"`
	Disabled bool   `json:"disabled,omitempty"`
}

type daypartTemplate struct {
	ID            string          `json:"id"`
	Name          string          `json:"name"`
	Enabled       bool            `json:"enabled"`
	Mode          string          `json:"mode"` // "block_window" | "allow_window"
	Days          []int           `json:"days"` // 1=Mon..7=Sun (empty = every day)
	AllDay        bool            `json:"all_day"`
	StartTime     string          `json:"start_time"` // "HH:MM"
	EndTime       string          `json:"end_time"`   // "HH:MM"
	Domains       []string        `json:"domains"`
	Devices       []daypartDevice `json:"devices"`
	DownMbps      float64         `json:"down_mbps,omitempty"`
	UpMbps        float64         `json:"up_mbps,omitempty"`
	DataLimitMB   float64         `json:"data_limit_mb,omitempty"`
	BlockInternet        bool            `json:"block_internet,omitempty"`
	BlockHTTPS           *bool           `json:"block_https,omitempty"`
	BlockRandomMAC       bool            `json:"block_random_mac,omitempty"`
	DetectionEnabled     bool            `json:"detection_enabled,omitempty"`
	DetectionDomains     []string        `json:"detection_domains,omitempty"`
	DetectionAction      string          `json:"detection_action,omitempty"`       // "alert_only" | "block_site" | "block_internet"
	DetectionDurationMin int             `json:"detection_duration_min,omitempty"` // minutes; 0 = until cleared
	Locked               bool            `json:"locked,omitempty"`
	AuthEnabled     bool            `json:"auth_enabled,omitempty"`
	AuthUsername    string          `json:"auth_username,omitempty"`
	AuthPassword    string          `json:"auth_password,omitempty"`
	GreetingEnabled bool            `json:"greeting_enabled,omitempty"`
	GreetingMessage string          `json:"greeting_message,omitempty"`
	CustomMessage   string          `json:"custom_message"`
	CustomHTML    string          `json:"custom_html,omitempty"`
	BlockingNow   bool            `json:"blocking_now"`
	AttemptCount  int             `json:"attempt_count"`
	CreatedTS     int64           `json:"created_ts"`
	UpdatedTS     int64           `json:"updated_ts"`
}

type daypartConfig struct {
	Version          int               `json:"version"`
	Enabled          bool              `json:"enabled"`
	Seeded           bool              `json:"seeded,omitempty"`
	ProfilesV2Seeded bool              `json:"profiles_v2_seeded,omitempty"`
	ProfilesV3Seeded bool              `json:"profiles_v3_seeded,omitempty"`
	ProfilesV4Seeded           bool              `json:"profiles_v4_seeded,omitempty"`
	ProfilesV5Seeded           bool              `json:"profiles_v5_seeded,omitempty"`
	ProfilesV6Seeded           bool              `json:"profiles_v6_seeded,omitempty"`
	ProfilesV7Seeded           bool              `json:"profiles_v7_seeded,omitempty"`
	HTTPSBlockPage             bool              `json:"https_block_page,omitempty"`
	DefaultNewDeviceProfileIDs []string          `json:"default_new_device_profile_ids,omitempty"`
	KnownMACs                  []string          `json:"known_macs,omitempty"`
	KnownDevicesSeeded         bool              `json:"known_devices_seeded,omitempty"`
	Templates                  []daypartTemplate `json:"templates"`
}

type daypartAttempt struct {
	ID           string `json:"id"`
	TS           int64  `json:"ts"`
	TimeStr      string `json:"time"`
	DateStr      string `json:"date"`
	TemplateID   string `json:"template_id"`
	TemplateName string `json:"template_name"`
	DeviceMAC    string `json:"device_mac"`
	DeviceIP     string `json:"device_ip"`
	DeviceName   string `json:"device_name"`
	Domain       string `json:"domain"`
	Source       string `json:"source"` // "http" | "https" | "dns"
	Count        int    `json:"count"`
	UserAgent    string `json:"user_agent,omitempty"`
	Browser      string `json:"browser,omitempty"`
	OS           string `json:"os,omitempty"`
	Language     string `json:"language,omitempty"`
	Screen       string `json:"screen,omitempty"`
	Timezone     string `json:"timezone,omitempty"`
	Referrer     string `json:"referrer,omitempty"`
	Path         string `json:"path,omitempty"`
	OSVersion    string `json:"os_version,omitempty"`
	DeviceModel  string `json:"device_model,omitempty"`
	Battery      string `json:"battery,omitempty"`
	Viewport     string `json:"viewport,omitempty"`
	Hardware     string `json:"hardware,omitempty"`
}

type daypartDeviceSummary struct {
	DeviceKey     string `json:"device_key"`
	DeviceMAC     string `json:"device_mac"`
	DeviceIP      string `json:"device_ip"`
	DeviceName    string `json:"device_name"`
	TotalCount    int    `json:"total_count"`
	UniqueSites   int    `json:"unique_sites"`
	LastTS        int64  `json:"last_ts"`
	LastTime      string `json:"last_time"`
	LastDate      string `json:"last_date"`
	LastSource    string `json:"last_source"`
	LastDomain    string `json:"last_domain"`
	LatestModel   string `json:"latest_model,omitempty"`
	LatestBrowser string `json:"latest_browser,omitempty"`
	LatestOS      string `json:"latest_os,omitempty"`
	LatestBattery string `json:"latest_battery,omitempty"`
}

type daypartAttemptSummary struct {
	TemplateID   string `json:"template_id"`
	TemplateName string `json:"template_name"`
	DeviceMAC    string `json:"device_mac"`
	DeviceIP     string `json:"device_ip"`
	DeviceName   string `json:"device_name"`
	Domain       string `json:"domain"`
	TotalCount   int    `json:"total_count"`
	LastTS       int64  `json:"last_ts"`
	LastTime     string `json:"last_time"`
	LastDate     string `json:"last_date"`
	LastSource   string `json:"last_source"`
}

type neighEntry struct {
	ip   string
	mac  string
	name string
}

type daypartManager struct {
	mu            sync.RWMutex
	nftMu         sync.Mutex
	cfg           daypartConfig
	attempts      []daypartAttempt
	resolvedIPs   map[string][]net.IP // root domain -> resolved IPs
	failBackoff   map[string]time.Time
	lastLookupTS  int64
	lastNftSig    string
	logsDirty     bool
	lastLogSaveTS int64
	neighCache    map[string]neighEntry // ip4 -> entry
	macToIP       map[string]string     // mac -> latest ip4
	macIPCount    map[string]int        // mac -> count of distinct ip4s (detects repeater proxy-ARP)
	sharedMACs    map[string]bool       // true when mac serves >=2 ip4s (e.g. repeater)
	macToIP6      map[string][]string   // mac -> known global/ULA ip6 addresses
	ip6ToMAC      map[string]string     // ip6 -> mac (direct lladdr or EUI-64 match)
	neighCacheTS       int64
	peerIP6Cache       map[string][]string
	peerIP6CacheTS     int64
	blockedClientsPath string
	blockedClientsMod  int64
	ip6NeighFn    func() string
	syncQueued    atomic.Bool
	nftExecFn     func(args []string, stdin string) (string, error)
	nowFn         func() time.Time
	lanIface      string
	configPath    string
	logsPath      string
	locMu           sync.RWMutex
	cachedLoc       *time.Location
	cachedLocTS     int64
	alertMu         sync.Mutex
	alertCooldowns  map[string]int64
	alertDispatchFn func(tpl daypartTemplate, devName, srcIP, dom, proto string)
	portalAuthOK    map[string]portalPass
	portalGreetOK   map[string]portalPass
	portalFailCount map[string]portalRate
	detectionBlocks map[string]detectionBlockEntry
	meshPeerMACs    map[string]bool
	meshPeerMACsTS  int64
	meshPeerMACsFn  func(string) bool
}

var daypartMgr = &daypartManager{
	cfg: daypartConfig{
		Version:   2,
		Enabled:   true,
		Templates: []daypartTemplate{},
	},
	attempts:    []daypartAttempt{},
	resolvedIPs: make(map[string][]net.IP),
	neighCache:  make(map[string]neighEntry),
	macToIP:     make(map[string]string),
	macIPCount:  make(map[string]int),
	sharedMACs:  make(map[string]bool),
	macToIP6:    make(map[string][]string),
	ip6ToMAC:    make(map[string]string),
	lanIface:    "br-lan",
	configPath:  daypartConfigPath,
	logsPath:    daypartLogsPath,
}

func parsePosixTZ(raw string) (*time.Location, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return nil, false
	}
	// Parse leading alpha/angle abbreviation: e.g. "IST-5:30", "UTC0", "<+0530>-5:30".
	i := 0
	name := ""
	if strings.HasPrefix(s, "<") {
		end := strings.IndexByte(s, '>')
		if end <= 1 {
			return nil, false
		}
		name = s[1:end]
		i = end + 1
	} else {
		for i < len(s) && ((s[i] >= 'A' && s[i] <= 'Z') || (s[i] >= 'a' && s[i] <= 'z')) {
			i++
		}
		name = s[:i]
	}
	if name == "" || i >= len(s) {
		return nil, false
	}
	rest := s[i:]
	// POSIX TZ sign is inverted relative to UTC: '-' means east of UTC (+offset).
	sign := -1
	if rest[0] == '+' {
		sign = -1
		rest = rest[1:]
	} else if rest[0] == '-' {
		sign = 1
		rest = rest[1:]
	}
	// Stop at any trailing DST rule (letters or comma).
	endOff := len(rest)
	for j := 0; j < len(rest); j++ {
		if !((rest[j] >= '0' && rest[j] <= '9') || rest[j] == ':') {
			endOff = j
			break
		}
	}
	parts := strings.Split(rest[:endOff], ":")
	if len(parts) == 0 || parts[0] == "" {
		return nil, false
	}
	h, err := strconv.Atoi(parts[0])
	if err != nil || h < 0 || h > 23 {
		return nil, false
	}
	min, sec := 0, 0
	if len(parts) >= 2 {
		if v, e := strconv.Atoi(parts[1]); e == nil && v >= 0 && v < 60 {
			min = v
		}
	}
	if len(parts) >= 3 {
		if v, e := strconv.Atoi(parts[2]); e == nil && v >= 0 && v < 60 {
			sec = v
		}
	}
	offset := sign * (h*3600 + min*60 + sec)
	return time.FixedZone(name, offset), true
}

func (m *daypartManager) loc() *time.Location {
	if m.nowFn != nil {
		return time.Local
	}
	nowUnix := time.Now().Unix()
	m.locMu.RLock()
	if m.cachedLoc != nil && nowUnix-m.cachedLocTS < 60 {
		l := m.cachedLoc
		m.locMu.RUnlock()
		return l
	}
	m.locMu.RUnlock()

	loc := time.Local
	for _, p := range []string{"/etc/TZ", "/tmp/TZ"} {
		if raw, err := os.ReadFile(p); err == nil {
			if parsed, ok := parsePosixTZ(string(raw)); ok {
				loc = parsed
				break
			}
		}
	}
	m.locMu.Lock()
	m.cachedLoc = loc
	m.cachedLocTS = nowUnix
	m.locMu.Unlock()
	return loc
}

func (m *daypartManager) now() time.Time {
	if m.nowFn != nil {
		return m.nowFn()
	}
	return time.Now().In(m.loc())
}

func (m *daypartManager) lanDev() string {
	if m.lanIface != "" {
		return m.lanIface
	}
	return "br-lan"
}

func isoWeekday(t time.Time) int {
	w := int(t.Weekday())
	if w == 0 {
		return 7
	}
	return w
}

func prevISOWeekday(wd int) int {
	if wd <= 1 {
		return 7
	}
	return wd - 1
}

func sanitizeDays(days []int) []int {
	if len(days) == 0 {
		return []int{}
	}
	seen := [8]bool{}
	out := make([]int, 0, 7)
	for _, d := range days {
		if d >= 1 && d <= 7 && !seen[d] {
			seen[d] = true
			out = append(out, d)
		}
	}
	sort.Ints(out)
	return out
}

func dayListContains(days []int, wd int) bool {
	if len(days) == 0 {
		return true
	}
	for _, d := range days {
		if d == wd {
			return true
		}
	}
	return false
}

// isTemplateBlockingAt returns true when a template actively blocks traffic at timestamp now.
// Templates with BlockRandomMAC enabled are evaluated by isTemplateRandomMACActiveAt against assigned devices only.
func isTemplateBlockingAt(masterEnabled bool, t daypartTemplate, now time.Time) bool {
	if !masterEnabled || !t.Enabled || t.BlockRandomMAC || (!t.BlockInternet && len(t.Domains) == 0) || len(t.Devices) == 0 {
		return false
	}
	wd := isoWeekday(now)
	inWindow := false
	st, ok1 := parseHHMMMinutes(t.StartTime)
	et, ok2 := parseHHMMMinutes(t.EndTime)
	if t.AllDay || !ok1 || !ok2 || st == et {
		inWindow = dayListContains(t.Days, wd)
	} else {
		cur := now.Hour()*60 + now.Minute()
		if st < et {
			inWindow = dayListContains(t.Days, wd) && cur >= st && cur < et
		} else {
			// Overnight window (e.g. 22:00 -> 06:00): evening belongs to today, post-midnight belongs to yesterday.
			if cur >= st {
				inWindow = dayListContains(t.Days, wd)
			} else if cur < et {
				inWindow = dayListContains(t.Days, prevISOWeekday(wd))
			}
		}
	}
	if t.Mode == "allow_window" {
		return !inWindow
	}
	return inWindow
}

func formatTemplateSchedule(t daypartTemplate) string {
	dayLbl := "Every day"
	if len(t.Days) > 0 && len(t.Days) < 7 {
		names := []string{"", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}
		parts := make([]string, 0, len(t.Days))
		for _, d := range t.Days {
			if d >= 1 && d <= 7 {
				parts = append(parts, names[d])
			}
		}
		dayLbl = strings.Join(parts, ", ")
	}
	timeLbl := "All day"
	if !t.AllDay && t.StartTime != "" && t.EndTime != "" && t.StartTime != t.EndTime {
		timeLbl = t.StartTime + " - " + t.EndTime
	}
	return dayLbl + " · " + timeLbl
}

func seedExampleTemplates(nowTS int64) []daypartTemplate {
	return []daypartTemplate{
		{
			ID:            "dpt_example_study",
			Name:          "Study Hours (Example)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5},
			AllDay:        false,
			StartTime:     "16:00",
			EndTime:       "19:00",
			Domains:       []string{"instagram.com", "reddit.com", "snapchat.com", "youtube.com"},
			Devices:       []daypartDevice{},
			CustomMessage: "Study time! Video & social sites reopen at 7:00 PM.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_example_bedtime",
			Name:          "Indian Social Media (Example)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        false,
			StartTime:     "22:30",
			EndTime:       "06:30",
			Domains:       []string{"facebook.com", "instagram.com", "linkedin.com", "mojapp.in", "myjosh.in", "pinterest.com", "reddit.com", "sharechat.com", "snapchat.com", "telegram.org", "threads.net", "twitter.com", "whatsapp.com", "x.com"},
			Devices:       []daypartDevice{},
			CustomMessage: "Break time! Social media apps reopen at 6:30 AM.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
	}
}

func (m *daypartManager) load() {
	loaded := false
	if raw, err := os.ReadFile(m.configPath); err == nil {
		var c daypartConfig
		if json.Unmarshal(raw, &c) == nil {
			loaded = true
			if c.Templates == nil {
				c.Templates = []daypartTemplate{}
			}
			// Handle older addon schema where version==1 had no templates key.
			if c.Version < 2 && len(c.Templates) == 0 {
				c.Version = 2
				c.Enabled = true
			}
			for i := range c.Templates {
				normalizeTemplateFields(&c.Templates[i])
			}
			m.mu.Lock()
			m.cfg = c
			m.mu.Unlock()
		}
	}
	// Seed 2 paused example templates once, and strip banned tiktok.com from any old example template.
	m.mu.Lock()
	migrated := false
	for i := range m.cfg.Templates {
		if m.cfg.Templates[i].ID == "dpt_example_bedtime" {
			hasTik := false
			for _, d := range m.cfg.Templates[i].Domains {
				if d == "tiktok.com" {
					hasTik = true
					break
				}
			}
			if hasTik || len(m.cfg.Templates[i].Domains) <= 4 {
				m.cfg.Templates[i].Name = "Indian Social Media (Example)"
				m.cfg.Templates[i].Domains = []string{"facebook.com", "instagram.com", "linkedin.com", "mojapp.in", "myjosh.in", "pinterest.com", "reddit.com", "sharechat.com", "snapchat.com", "telegram.org", "threads.net", "twitter.com", "whatsapp.com", "x.com"}
				m.cfg.Templates[i].CustomMessage = "Break time! Social media apps reopen at 6:30 AM."
				migrated = true
			}
		}
		if m.cfg.Templates[i].ID == "dpt_example_study" && len(m.cfg.Templates[i].Domains) == 2 {
			m.cfg.Templates[i].Domains = []string{"instagram.com", "reddit.com", "snapchat.com", "youtube.com"}
			m.cfg.Templates[i].CustomMessage = "Study time! Video & social sites reopen at 7:00 PM."
			migrated = true
		}
	}
	if !m.cfg.Seeded {
		if !loaded || len(m.cfg.Templates) == 0 {
			m.cfg.Templates = append(m.cfg.Templates, seedExampleTemplates(m.now().Unix())...)
		} else {
			hasEx := false
			for _, t := range m.cfg.Templates {
				if strings.HasPrefix(t.ID, "dpt_example_") {
					hasEx = true
					break
				}
			}
			if !hasEx {
				m.cfg.Templates = append(m.cfg.Templates, seedExampleTemplates(m.now().Unix())...)
			}
		}
		m.cfg.Seeded = true
		migrated = true
	}
	if !m.cfg.Enabled {
		// Traffic Rules no longer exposes a global kill switch; keep engine armed
		// so per-device profile toggles in Device Manager always enforce immediately.
		m.cfg.Enabled = true
		migrated = true
	}
	if !m.cfg.ProfilesV4Seeded {
		// Replace all legacy/example profiles with the unified Traffic Rules profiles.
		m.cfg.Templates = seedTrafficRuleProfiles(m.now().Unix())
		m.cfg.Seeded = true
		m.cfg.ProfilesV2Seeded = true
		m.cfg.ProfilesV3Seeded = true
		m.cfg.ProfilesV4Seeded = true
		m.cfg.ProfilesV5Seeded = true
		m.cfg.ProfilesV6Seeded = true
		m.cfg.ProfilesV7Seeded = true
		migrated = true
	} else {
		if !m.cfg.ProfilesV5Seeded || !m.cfg.ProfilesV6Seeded {
			existingIdx := map[string]int{}
			for i, t := range m.cfg.Templates {
				existingIdx[t.ID] = i
			}
			starters := seedTrafficRuleProfiles(m.now().Unix())
			for _, p := range starters {
				if idx, ok := existingIdx[p.ID]; !ok {
					m.cfg.Templates = append(m.cfg.Templates, p)
				} else if p.ID == "dpt_profile_social_block" && len(m.cfg.Templates[idx].Domains) <= 15 {
					// Upgrade legacy 10-domain social profile so mobile social apps stop bypassing.
					m.cfg.Templates[idx].Domains = p.Domains
					m.cfg.Templates[idx].BlockHTTPS = boolPtr(true)
				}
			}
			m.cfg.ProfilesV5Seeded = true
			m.cfg.ProfilesV6Seeded = true
			migrated = true
		}
	}
	for i := range m.cfg.Templates {
		if m.cfg.Templates[i].BlockHTTPS == nil {
			m.cfg.Templates[i].BlockHTTPS = boolPtr(true)
			migrated = true
		}
	}
	if !m.cfg.ProfilesV7Seeded {
		starters := seedTrafficRuleProfiles(m.now().Unix())
		cleanGames := []string{}
		for _, p := range starters {
			if p.ID == "dpt_profile_games_block" {
				cleanGames = p.Domains
				break
			}
		}
		kept := make([]daypartTemplate, 0, len(m.cfg.Templates))
		for _, t := range m.cfg.Templates {
			if t.ID == "dpt_profile_adult_block" {
				continue
			}
			t.Locked = false
			if len(t.Devices) == 0 {
				t.Enabled = false
			}
			if t.ID == "dpt_profile_games_block" && len(t.Domains) >= 30 && len(cleanGames) > 0 {
				t.Domains = cleanGames
			}
			if t.ID == "dpt_profile_detect_alert" && len(t.Devices) == 0 {
				t.DetectionDomains = []string{"example.com"}
			}
			kept = append(kept, t)
		}
		m.cfg.Templates = kept
		keptDef := make([]string, 0, len(m.cfg.DefaultNewDeviceProfileIDs))
		for _, id := range m.cfg.DefaultNewDeviceProfileIDs {
			if id != "dpt_profile_adult_block" {
				keptDef = append(keptDef, id)
			}
		}
		m.cfg.DefaultNewDeviceProfileIDs = keptDef
		m.cfg.ProfilesV7Seeded = true
		migrated = true
	}
	if !m.cfg.KnownDevicesSeeded && (m.configPath == "/etc/maxnet_daypart.json" || m.configPath == "") {
		m.seedKnownDevicesLocked()
		m.cfg.KnownDevicesSeeded = true
		migrated = true
	}
	if migrated {
		m.saveConfigLocked()
	}
	m.mu.Unlock()
	if raw, err := os.ReadFile(m.logsPath); err == nil {
		var list []daypartAttempt
		if json.Unmarshal(raw, &list) == nil {
			if len(list) > daypartMaxLogs {
				list = list[:daypartMaxLogs]
			}
			m.mu.Lock()
			m.attempts = list
			m.mu.Unlock()
		}
	}
}

func (m *daypartManager) saveConfigLocked() {
	m.cfg.Version = 2
	if b, err := json.MarshalIndent(m.cfg, "", "  "); err == nil {
		_ = atomicWriteFileSync(m.configPath, b, 0600)
	}
}

func (m *daypartManager) saveLogsLocked(force bool) {
	if !m.logsDirty && !force {
		return
	}
	nowS := m.now().Unix()
	if !force && nowS-m.lastLogSaveTS < 10 {
		return
	}
	m.logsDirty = false
	m.lastLogSaveTS = nowS
	if len(m.attempts) > daypartMaxSafeLogs {
		m.attempts = m.attempts[:daypartMaxSafeLogs]
	}
	if b, err := json.Marshal(m.attempts); err == nil {
		// Enforce hard 1 MB tmpfs safety cap so router RAM/storage can never fill up.
		for len(b) > daypartMaxLogsBytes && len(m.attempts) > 10 {
			trim := len(m.attempts) / 4
			if trim < 5 {
				trim = 5
			}
			m.attempts = m.attempts[:len(m.attempts)-trim]
			b, err = json.Marshal(m.attempts)
			if err != nil {
				break
			}
		}
		if err == nil {
			tmp := m.logsPath + ".tmp"
			if os.WriteFile(tmp, b, 0600) == nil {
				_ = os.Rename(tmp, m.logsPath)
			}
		}
	}
}

func normalizeTemplateFields(t *daypartTemplate) {
	t.Name = strings.TrimSpace(t.Name)
	if len(t.Name) > 64 {
		t.Name = t.Name[:64]
	}
	if t.Mode != "allow_window" {
		t.Mode = "block_window"
	}
	t.Days = sanitizeDays(t.Days)
	t.StartTime = sanitizeHHMM(t.StartTime)
	t.EndTime = sanitizeHHMM(t.EndTime)
	if t.AllDay || t.StartTime == "" || t.EndTime == "" {
		t.AllDay = true
	}
	seenDom := make(map[string]struct{}, len(t.Domains))
	doms := make([]string, 0, len(t.Domains))
	for _, raw := range t.Domains {
		for _, tok := range strings.FieldsFunc(raw, func(r rune) bool {
			return r == ',' || r == '\n' || r == '\r' || r == ' ' || r == '\t' || r == ';'
		}) {
			if len(doms) >= daypartMaxDomains {
				break
			}
			d := sanitizeDomain(tok)
			if d == "" {
				continue
			}
			if _, ok := seenDom[d]; ok {
				continue
			}
			seenDom[d] = struct{}{}
			doms = append(doms, d)
		}
	}
	sort.Strings(doms)
	t.Domains = doms

	seenDet := make(map[string]struct{}, len(t.DetectionDomains))
	detDoms := make([]string, 0, len(t.DetectionDomains))
	for _, raw := range t.DetectionDomains {
		for _, tok := range strings.FieldsFunc(raw, func(r rune) bool {
			return r == ',' || r == '\n' || r == '\r' || r == ' ' || r == '\t' || r == ';'
		}) {
			if len(detDoms) >= daypartMaxDomains {
				break
			}
			d := sanitizeDomain(tok)
			if d == "" {
				continue
			}
			if _, ok := seenDet[d]; ok {
				continue
			}
			seenDet[d] = struct{}{}
			detDoms = append(detDoms, d)
		}
	}
	sort.Strings(detDoms)
	t.DetectionDomains = detDoms
	t.DetectionAction = sanitizeDetectionAction(t.DetectionAction)
	if t.DetectionDurationMin < 0 {
		t.DetectionDurationMin = 0
	} else if t.DetectionDurationMin > 10080 {
		t.DetectionDurationMin = 10080
	}
	if t.BlockHTTPS == nil {
		t.BlockHTTPS = boolPtr(true)
	}

	seenDev := make(map[string]struct{}, len(t.Devices))
	devs := make([]daypartDevice, 0, len(t.Devices))
	for _, d := range t.Devices {
		if len(devs) >= daypartMaxDevices {
			break
		}
		mac := sanitizeMAC(d.MAC)
		ip := strings.TrimSpace(d.IP)
		if net.ParseIP(ip) == nil {
			ip = ""
		}
		if mac == "" && ip == "" {
			continue
		}
		key := mac
		if key == "" {
			key = ip
		}
		if _, ok := seenDev[key]; ok {
			continue
		}
		seenDev[key] = struct{}{}
		nm := strings.TrimSpace(d.Name)
		if len(nm) > 64 {
			nm = nm[:64]
		}
		devs = append(devs, daypartDevice{MAC: mac, IP: ip, Name: nm, Disabled: d.Disabled})
	}
	t.Devices = devs

	msg := strings.TrimSpace(t.CustomMessage)
	if len(msg) > 240 {
		msg = msg[:240]
	}
	if msg == "" {
		msg = daypartDefaultMsg
	}
	t.CustomMessage = msg
	if len(t.CustomHTML) > daypartMaxCustomHTML {
		t.CustomHTML = t.CustomHTML[:daypartMaxCustomHTML]
	}
	t.AuthUsername = strings.TrimSpace(t.AuthUsername)
	if len(t.AuthUsername) > 64 {
		t.AuthUsername = t.AuthUsername[:64]
	}
	t.AuthPassword = strings.TrimSpace(t.AuthPassword)
	if len(t.AuthPassword) > 64 {
		t.AuthPassword = t.AuthPassword[:64]
	}
	t.GreetingMessage = strings.TrimSpace(t.GreetingMessage)
	if len(t.GreetingMessage) > 320 {
		t.GreetingMessage = t.GreetingMessage[:320]
	}
	if t.GreetingEnabled && t.GreetingMessage == "" {
		t.GreetingMessage = daypartDefaultGreeting
	}
	if t.DownMbps < 0 {
		t.DownMbps = 0
	} else if t.DownMbps > 10000 {
		t.DownMbps = 10000
	}
	if t.UpMbps < 0 {
		t.UpMbps = 0
	} else if t.UpMbps > 10000 {
		t.UpMbps = 10000
	}
	if t.DataLimitMB < 0 {
		t.DataLimitMB = 0
	} else if t.DataLimitMB > 1024*1024 {
		t.DataLimitMB = 1024 * 1024
	}
}

func (m *daypartManager) hasEnabledTemplates() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if !m.cfg.Enabled {
		return false
	}
	for _, t := range m.cfg.Templates {
		if !t.Enabled || !hasProfileAnyLimit(t) {
			continue
		}
		if len(t.Devices) > 0 || t.BlockRandomMAC || (t.DetectionEnabled && len(t.DetectionDomains) > 0) {
			return true
		}
	}
	return false
}

// macToEUI64Suffix computes the standard SLAAC EUI-64 lower 64 bits from a MAC address.
// e.g. "4a:14:9c:b4:ed:65" -> [8]byte{0x48, 0x14, 0x9c, 0xff, 0xfe, 0xb4, 0xed, 0x65}.
func macToEUI64Suffix(mac string) ([8]byte, bool) {
	var out [8]byte
	hw, err := net.ParseMAC(mac)
	if err != nil || len(hw) != 6 {
		return out, false
	}
	out[0] = hw[0] ^ 0x02
	out[1] = hw[1]
	out[2] = hw[2]
	out[3] = 0xff
	out[4] = 0xfe
	out[5] = hw[3]
	out[6] = hw[4]
	out[7] = hw[5]
	return out, true
}

func (m *daypartManager) readIP6Neigh() string {
	if m.ip6NeighFn != nil {
		return m.ip6NeighFn()
	}
	out, err := exec.Command("ip", "-6", "neigh", "show", "dev", m.lanDev()).Output()
	if err != nil {
		return ""
	}
	return string(out)
}

func (m *daypartManager) refreshNeighLocked() {
	m.refreshNeighWithIP6Locked(m.readIP6Neigh(), m.now().Unix())
}

func (m *daypartManager) refreshNeigh() {
	nowS := m.now().Unix()
	m.mu.RLock()
	needPeer := m.hasActiveRepeaterOrClientBlocksLocked()
	fresh := nowS-m.neighCacheTS < 5 && len(m.neighCache) > 0
	peerFresh := nowS-m.peerIP6CacheTS < 5
	m.mu.RUnlock()
	if fresh && (!needPeer || peerFresh) {
		return
	}
	var peerIP6 map[string][]string
	if needPeer && !peerFresh {
		peerIP6 = fetchMeshPeerIP6Neighbors()
	}
	v6Raw := m.readIP6Neigh()
	m.mu.Lock()
	if peerIP6 != nil {
		m.peerIP6Cache = peerIP6
		m.peerIP6CacheTS = nowS
	}
	m.neighCacheTS = 0 // force rebuild with fresh peer/neighbor data
	m.refreshNeighWithIP6Locked(v6Raw, nowS)
	m.mu.Unlock()
}

type blockedClientRecord struct {
	IP   string `json:"ip"`
	MAC  string `json:"mac"`
	Name string `json:"name"`
}

func (m *daypartManager) blockedClientsFilePath() string {
	if m.blockedClientsPath != "" {
		return m.blockedClientsPath
	}
	if m.configPath == "/etc/maxnet_daypart.json" || m.configPath == "" {
		return "/etc/blocked_clients.json"
	}
	return ""
}

func (m *daypartManager) readBlockedClientsLocked() []blockedClientRecord {
	p := m.blockedClientsFilePath()
	if p == "" {
		return nil
	}
	raw, err := os.ReadFile(p)
	if err != nil || len(raw) == 0 {
		return nil
	}
	var list []blockedClientRecord
	if json.Unmarshal(raw, &list) != nil {
		return nil
	}
	out := make([]blockedClientRecord, 0, len(list))
	for _, bc := range list {
		bc.MAC = sanitizeMAC(bc.MAC)
		bc.IP = strings.TrimSpace(bc.IP)
		if ip := net.ParseIP(bc.IP); ip != nil && ip.To4() != nil {
			bc.IP = ip.To4().String()
		} else {
			bc.IP = ""
		}
		if bc.IP != "" || bc.MAC != "" {
			out = append(out, bc)
		}
	}
	return out
}

func (m *daypartManager) hasBlockedClients() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.readBlockedClientsLocked()) > 0
}

func (m *daypartManager) seedKnownDevicesLocked() {
	seen := make(map[string]bool)
	for _, mk := range m.cfg.KnownMACs {
		if c := sanitizeMAC(mk); c != "" {
			seen[c] = true
		}
	}
	if f, err := os.Open("/tmp/dhcp.leases"); err == nil {
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			fd := strings.Fields(sc.Text())
			if len(fd) >= 3 {
				if c := sanitizeMAC(fd[1]); c != "" {
					seen[c] = true
				}
			}
		}
		_ = f.Close()
	}
	for _, ne := range m.neighCache {
		if c := sanitizeMAC(ne.mac); c != "" {
			seen[c] = true
		}
	}
	out := make([]string, 0, len(seen))
	for k := range seen {
		out = append(out, k)
	}
	sort.Strings(out)
	if len(out) > 512 {
		out = out[len(out)-512:]
	}
	m.cfg.KnownMACs = out
}

func (m *daypartManager) checkAndAutoAssignNewDevices() bool {
	if m.configPath != "/etc/maxnet_daypart.json" && m.configPath != "" {
		return false
	}
	m.mu.Lock()
	if !m.cfg.KnownDevicesSeeded {
		m.seedKnownDevicesLocked()
		m.cfg.KnownDevicesSeeded = true
		m.saveConfigLocked()
		m.mu.Unlock()
		return false
	}
	known := make(map[string]bool, len(m.cfg.KnownMACs))
	for _, mk := range m.cfg.KnownMACs {
		if c := sanitizeMAC(mk); c != "" {
			known[c] = true
		}
	}
	defaultIDs := append([]string(nil), m.cfg.DefaultNewDeviceProfileIDs...)
	changedCfg := false
	appliedAny := false
	nowTS := m.now().Unix()
	// Snapshot live DHCP leases so newly connecting phones/PCs are caught immediately.
	if f, err := os.Open("/tmp/dhcp.leases"); err == nil {
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			fd := strings.Fields(sc.Text())
			if len(fd) < 4 {
				continue
			}
			mac := sanitizeMAC(fd[1])
			ip := strings.TrimSpace(fd[2])
			nm := strings.TrimSpace(fd[3])
			if nm == "*" {
				nm = ip
			}
			if mac == "" || known[mac] || isRouterSelfIPOrMAC(ip, mac) {
				continue
			}
			known[mac] = true
			m.cfg.KnownMACs = append(m.cfg.KnownMACs, mac)
			changedCfg = true
			if len(defaultIDs) == 0 {
				continue
			}
			defSet := make(map[string]bool, len(defaultIDs))
			for _, id := range defaultIDs {
				defSet[id] = true
			}
			for i := range m.cfg.Templates {
				if !defSet[m.cfg.Templates[i].ID] {
					continue
				}
				exists := false
				for _, dv := range m.cfg.Templates[i].Devices {
					if dv.MAC == mac || (ip != "" && dv.IP == ip) {
						exists = true
						break
					}
				}
				if !exists && len(m.cfg.Templates[i].Devices) < daypartMaxDevices {
					m.cfg.Templates[i].Devices = append(m.cfg.Templates[i].Devices, daypartDevice{
						MAC:      mac,
						IP:       ip,
						Name:     nm,
						Disabled: false,
					})
					m.cfg.Templates[i].Enabled = true
					m.cfg.Templates[i].UpdatedTS = nowTS
					appliedAny = true
				}
			}
		}
		_ = f.Close()
	}
	if len(m.cfg.KnownMACs) > 512 {
		m.cfg.KnownMACs = m.cfg.KnownMACs[len(m.cfg.KnownMACs)-512:]
	}
	if changedCfg {
		m.saveConfigLocked()
	}
	m.mu.Unlock()
	if appliedAny {
		m.syncNftNow(true)
		m.syncTrafficProfileEnforcement(true)
	}
	return appliedAny
}

func (m *daypartManager) hasActiveRepeaterOrClientBlocksLocked() bool {
	if len(m.readBlockedClientsLocked()) > 0 {
		return true
	}
	if !m.cfg.Enabled {
		return false
	}
	for _, t := range m.cfg.Templates {
		if !t.Enabled {
			continue
		}
		if (t.BlockInternet || len(t.Domains) > 0) && len(t.Devices) > 0 {
			for _, dv := range t.Devices {
				if !dv.Disabled {
					return true
				}
			}
		}
		if t.BlockRandomMAC && (t.BlockInternet || len(t.Domains) > 0) {
			return true
		}
	}
	if len(m.detectionBlocks) > 0 {
		return true
	}
	return false
}

// readLocalClientIP6Neighbors reads direct L2 global IPv6 neighbor entries on br-lan (including RFC 4941 privacy addresses).
func readLocalClientIP6Neighbors() map[string][]string {
	out, err := exec.Command("ip", "-6", "neigh", "show", "dev", "br-lan").Output()
	if err != nil || len(out) == 0 {
		return nil
	}
	byMAC := make(map[string]map[string]struct{})
	for _, line := range strings.Split(string(out), "\n") {
		if strings.Contains(line, " FAILED") || strings.Contains(line, " INCOMPLETE") {
			continue
		}
		fd := strings.Fields(line)
		if len(fd) < 3 {
			continue
		}
		p := net.ParseIP(strings.TrimSpace(fd[0]))
		if p == nil || p.To4() != nil || p.IsLinkLocalUnicast() || p.IsMulticast() || p.IsLoopback() {
			continue
		}
		lladdr := ""
		for i := 1; i < len(fd)-1; i++ {
			if fd[i] == "lladdr" {
				lladdr = sanitizeMAC(fd[i+1])
				break
			}
		}
		if lladdr == "" {
			continue
		}
		if byMAC[lladdr] == nil {
			byMAC[lladdr] = make(map[string]struct{})
		}
		byMAC[lladdr][p.String()] = struct{}{}
	}
	res := make(map[string][]string, len(byMAC))
	for mac, s := range byMAC {
		res[mac] = mapKeysSorted(s, 16)
	}
	return res
}

func fetchMeshPeerIP6Neighbors() map[string][]string {
	raw, err := os.ReadFile("/tmp/maxnet_mesh_peers_cache.json")
	if err != nil || len(raw) == 0 {
		return nil
	}
	var cache struct {
		Devices []struct {
			IP     string `json:"ip"`
			Online bool   `json:"online"`
			Mode   string `json:"mode"`
		} `json:"devices"`
	}
	if json.Unmarshal(raw, &cache) != nil {
		return nil
	}
	merged := make(map[string]map[string]struct{})
	cl := &http.Client{Timeout: 2 * time.Second, Transport: meshChClient.Transport}
	for _, dev := range cache.Devices {
		if !dev.Online || dev.IP == "" || isRouterSelfIPOrMAC(dev.IP, "") {
			continue
		}
		resp, err := cl.Get(meshBaseURL(dev.IP) + "/mesh/peer_topology")
		if err != nil {
			continue
		}
		var snap struct {
			IP6Neighbors map[string][]string `json:"ip6_neighbors"`
		}
		_ = json.NewDecoder(io.LimitReader(resp.Body, 256*1024)).Decode(&snap)
		_ = resp.Body.Close()
		for mac, ips := range snap.IP6Neighbors {
			mClean := sanitizeMAC(mac)
			if mClean == "" {
				continue
			}
			for _, ip6 := range ips {
				p := net.ParseIP(strings.TrimSpace(ip6))
				if p == nil || p.To4() != nil || p.IsLinkLocalUnicast() || p.IsMulticast() || p.IsLoopback() {
					continue
				}
				if merged[mClean] == nil {
					merged[mClean] = make(map[string]struct{})
				}
				merged[mClean][p.String()] = struct{}{}
			}
		}
	}
	if len(merged) == 0 {
		return nil
	}
	out := make(map[string][]string, len(merged))
	for mac, s := range merged {
		out[mac] = mapKeysSorted(s, 16)
	}
	return out
}

func (m *daypartManager) refreshNeighWithIP6Locked(v6Raw string, nowS int64) {
	if nowS-m.neighCacheTS < 8 && len(m.neighCache) > 0 {
		return
	}
	m.neighCacheTS = nowS
	byIP := make(map[string]neighEntry, 32)
	byMAC := make(map[string]string, 32)
	macIPs := make(map[string]map[string]struct{}, 32)
	addMacIP := func(mac, ip string) {
		if mac == "" || ip == "" {
			return
		}
		if macIPs[mac] == nil {
			macIPs[mac] = make(map[string]struct{})
		}
		macIPs[mac][ip] = struct{}{}
	}

	if f, err := os.Open("/tmp/dhcp.leases"); err == nil {
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			fd := strings.Fields(sc.Text())
			if len(fd) >= 4 {
				mac := sanitizeMAC(fd[1])
				ip := strings.TrimSpace(fd[2])
				nm := strings.TrimSpace(fd[3])
				if nm == "*" {
					nm = ""
				}
				if ip != "" && mac != "" {
					byIP[ip] = neighEntry{ip: ip, mac: mac, name: nm}
					byMAC[mac] = ip
				}
			}
		}
		_ = f.Close()
	}
	// Re-check /proc/net/arp separately so proxy-ARP repeater lladdr always overrides lease MAC for mismatch check.
	arpIPToMAC := make(map[string]string, 32)
	if f, err := os.Open("/proc/net/arp"); err == nil {
		sc := bufio.NewScanner(f)
		first := true
		for sc.Scan() {
			if first {
				first = false
				continue
			}
			fd := strings.Fields(sc.Text())
			if len(fd) >= 4 && fd[2] != "0x0" {
				ip := strings.TrimSpace(fd[0])
				mac := sanitizeMAC(fd[3])
				if ip != "" && mac != "" {
					arpIPToMAC[ip] = mac
					if prev, ok := byIP[ip]; ok {
						if prev.mac == "" {
							prev.mac = mac
						}
						byIP[ip] = prev
					} else {
						byIP[ip] = neighEntry{ip: ip, mac: mac}
					}
					if _, exists := byMAC[mac]; !exists {
						byMAC[mac] = ip
					}
					addMacIP(mac, ip)
				}
			}
		}
		_ = f.Close()
	}

	shared := make(map[string]bool)
	macCount := make(map[string]int, len(macIPs))
	for mac, ips := range macIPs {
		macCount[mac] = len(ips)
		if len(ips) >= 2 {
			shared[mac] = true
		}
	}
	// Mark any DHCP lease MAC whose live ARP lladdr belongs to a repeater/proxy-ARP node.
	for ip, ne := range byIP {
		if am := arpIPToMAC[ip]; am != "" && ne.mac != "" && am != ne.mac {
			shared[ne.mac] = true
		}
	}

	// Build EUI-64 lookup from all known template + lease MACs so devices behind repeaters match IPv6.
	euiToMAC := make(map[[8]byte]string, 32)
	for mac := range byMAC {
		if suf, ok := macToEUI64Suffix(mac); ok {
			euiToMAC[suf] = mac
		}
	}
	for _, t := range m.cfg.Templates {
		for _, d := range t.Devices {
			if d.MAC != "" {
				if suf, ok := macToEUI64Suffix(d.MAC); ok {
					euiToMAC[suf] = d.MAC
				}
			}
		}
	}
	// Mark any template device whose IPv4 ARP lladdr differs from its real MAC as proxied (behind repeater).
	for _, t := range m.cfg.Templates {
		for _, d := range t.Devices {
			if d.MAC != "" && d.IP != "" {
				if ne, ok := byIP[d.IP]; ok && ne.mac != "" && ne.mac != d.MAC {
					shared[d.MAC] = true
				}
			}
		}
	}
	for _, bc := range m.readBlockedClientsLocked() {
		if bc.MAC != "" && bc.IP != "" {
			if ne, ok := byIP[bc.IP]; ok && ne.mac != "" && ne.mac != bc.MAC {
				shared[bc.MAC] = true
			}
		}
	}

	macToIP6Set := make(map[string]map[string]struct{})
	ip6ToMAC := make(map[string]string)
	addIP6 := func(mac, ip6 string) {
		if mac == "" || ip6 == "" {
			return
		}
		if macToIP6Set[mac] == nil {
			macToIP6Set[mac] = make(map[string]struct{})
		}
		macToIP6Set[mac][ip6] = struct{}{}
		ip6ToMAC[ip6] = mac
	}
	// Merge real L2 client IPv6 neighbors (including RFC 4941 privacy addresses) reported by mesh repeaters.
	for mac, list := range m.peerIP6Cache {
		mac = sanitizeMAC(mac)
		if mac == "" {
			continue
		}
		for _, raw := range list {
			p := net.ParseIP(strings.TrimSpace(raw))
			if p == nil || p.To4() != nil || p.IsLinkLocalUnicast() || p.IsMulticast() || p.IsLoopback() {
				continue
			}
			addIP6(mac, p.String())
			// Mark repeater-attached client MACs as proxied so nftables matches ip6 saddr (incl. privacy IPv6) rather than L2 ether saddr.
			shared[mac] = true
		}
	}

	if v6Raw != "" {
		for _, line := range strings.Split(v6Raw, "\n") {
			if strings.Contains(line, " FAILED") || strings.Contains(line, " INCOMPLETE") {
				continue
			}
			fd := strings.Fields(line)
			if len(fd) < 3 {
				continue
			}
			ipStr := strings.TrimSpace(fd[0])
			p := net.ParseIP(ipStr)
			if p == nil || p.To4() != nil || p.IsLinkLocalUnicast() || p.IsMulticast() {
				continue
			}
			normIP6 := p.String()
			lladdr := ""
			for i := 1; i < len(fd)-1; i++ {
				if fd[i] == "lladdr" {
					lladdr = sanitizeMAC(fd[i+1])
					break
				}
			}
			// 1. Prefer EUI-64 match (works even behind proxy-ARP repeaters where lladdr is repeater MAC!).
			p16 := p.To16()
			if p16 != nil {
				var suf [8]byte
				copy(suf[:], p16[8:16])
				if realMAC, ok := euiToMAC[suf]; ok {
					addIP6(realMAC, normIP6)
					continue
				}
			}
			// 2. Otherwise use direct L2 lladdr only if it is NOT a shared repeater/proxy-ARP MAC.
			if lladdr != "" && !shared[lladdr] {
				addIP6(lladdr, normIP6)
			}
		}
	}

	macToIP6 := make(map[string][]string, len(macToIP6Set))
	for mac, s := range macToIP6Set {
		macToIP6[mac] = mapKeysSorted(s, 16)
	}

	m.neighCache = byIP
	m.macToIP = byMAC
	m.macIPCount = macCount
	m.sharedMACs = shared
	m.macToIP6 = macToIP6
	m.ip6ToMAC = ip6ToMAC
}

func (m *daypartManager) domainMatchesTemplate(dom string, t daypartTemplate) bool {
	d := sanitizeDomain(dom)
	if d == "" {
		return false
	}
	for _, td := range t.Domains {
		if d == td || strings.HasSuffix(d, "."+td) {
			return true
		}
		for _, base := range expandDaypartDomain(td) {
			if d == base || strings.HasSuffix(d, "."+base) {
				return true
			}
		}
	}
	return false
}

func (m *daypartManager) deviceMatchesTemplateLocked(srcIP, srcMAC string, t daypartTemplate) (bool, daypartDevice) {
	ip := strings.TrimSpace(srcIP)
	mac := sanitizeMAC(srcMAC)
	if p := net.ParseIP(ip); p != nil {
		ip = p.String()
	}
	if mac == "" && ip != "" {
		if ne, ok := m.neighCache[ip]; ok && !m.sharedMACs[ne.mac] {
			mac = ne.mac
		} else if m6, ok := m.ip6ToMAC[ip]; ok {
			mac = m6
		} else if p := net.ParseIP(ip); p != nil && p.To4() == nil {
			// Direct EUI-64 fallback when an IPv6 packet arrives before neighbor cache refresh.
			p16 := p.To16()
			if p16 != nil {
				var suf [8]byte
				copy(suf[:], p16[8:16])
				for _, d := range t.Devices {
					if d.Disabled {
						continue
					}
					if dsuf, ok := macToEUI64Suffix(d.MAC); ok && dsuf == suf {
						return true, d
					}
				}
			}
		}
	}
	for _, d := range t.Devices {
		if d.Disabled {
			continue
		}
		if mac != "" && d.MAC != "" && mac == d.MAC {
			return true, d
		}
		if ip != "" && d.IP != "" && ip == d.IP {
			// If both have distinct non-shared MACs (IP reassigned), skip IP-only match.
			if mac != "" && d.MAC != "" && mac != d.MAC {
				continue
			}
			return true, d
		}
	}
	return false, daypartDevice{}
}

func (m *daypartManager) recordAttemptLocked(t daypartTemplate, dev daypartDevice, srcIP, dom, source string, ts int64) int {
	cleanDom := sanitizeDomain(dom)
	if cleanDom == "" {
		cleanDom = strings.ToLower(strings.TrimSpace(dom))
	}
	if cleanDom == "" {
		return -1
	}
	mac := dev.MAC
	name := dev.Name
	if ne, ok := m.neighCache[srcIP]; ok {
		if mac == "" {
			mac = ne.mac
		}
		if name == "" {
			name = ne.name
		}
	}
	if name == "" {
		if srcIP != "" {
			name = srcIP
		} else {
			name = mac
		}
	}
	devKey := mac
	if devKey == "" {
		devKey = srcIP
	}
	tm := time.Unix(ts, 0).In(m.loc())
	// Collapse rapid duplicate browser retries within daypartDedupWindow seconds.
	for i := 0; i < len(m.attempts) && i < 16; i++ {
		a := &m.attempts[i]
		ak := a.DeviceMAC
		if ak == "" {
			ak = a.DeviceIP
		}
		if a.TemplateID == t.ID && ak == devKey && a.Domain == cleanDom && absInt64(ts-a.TS) <= daypartDedupWindow {
			a.Count++
			a.TS = ts
			a.TimeStr = tm.Format("15:04:05")
			a.DateStr = tm.Format("02 Jan")
			if source == "http" {
				a.Source = "http"
			}
			if a.DeviceIP == "" && srcIP != "" {
				a.DeviceIP = srcIP
			}
			m.logsDirty = true
			return i
		}
	}
	entry := daypartAttempt{
		ID:           fmt.Sprintf("dpa_%d_%d", ts, len(m.attempts)),
		TS:           ts,
		TimeStr:      tm.Format("15:04:05"),
		DateStr:      tm.Format("02 Jan"),
		TemplateID:   t.ID,
		TemplateName: t.Name,
		DeviceMAC:    mac,
		DeviceIP:     srcIP,
		DeviceName:   name,
		Domain:       cleanDom,
		Source:       source,
		Count:        1,
	}
	m.attempts = append([]daypartAttempt{entry}, m.attempts...)
	if len(m.attempts) > daypartMaxLogs {
		m.attempts = m.attempts[:daypartMaxLogs]
	}
	m.logsDirty = true
	return 0
}

func absInt64(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

func (m *daypartManager) hasActiveMatchRLocked(srcIP, cleanDom string, now time.Time) bool {
	if !m.cfg.Enabled && len(m.detectionBlocks) == 0 {
		return false
	}
	if _, ok := m.matchActiveDetectionLocked(srcIP, "", cleanDom, now.Unix()); ok {
		return true
	}
	if !m.cfg.Enabled || len(m.cfg.Templates) == 0 {
		return false
	}
	_, srcMAC, _ := m.resolveClientMetaLocked(srcIP, "")
	for _, t := range m.cfg.Templates {
		if !m.domainMatchesTemplate(cleanDom, t) {
			continue
		}
		if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
			if ok, _ := m.deviceMatchesTemplateLocked(srcIP, srcMAC, t); ok {
				return true
			}
		}
		if isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) && isInvalidOrRandomMAC(srcMAC) && !m.isExcludedFromAutoMACBlockLocked(srcIP, srcMAC) {
			if ok, _ := m.deviceMatchesTemplateLocked(srcIP, srcMAC, t); ok {
				return true
			}
		}
	}
	return false
}

// onDnsQuery is called from observatory.go's DNS parser (never locks obsCol.mu).
func (m *daypartManager) onDnsQuery(srcIP, dom string, ts int64) {
	if srcIP == "" || dom == "" {
		return
	}
	cleanDom := sanitizeDomain(dom)
	if cleanDom == "" {
		return
	}
	now := m.now()
	if ts <= 0 {
		ts = now.Unix()
	}
	m.checkAndTriggerDetection(srcIP, cleanDom, "dns")
	m.mu.RLock()
	matched := m.hasActiveMatchRLocked(srcIP, cleanDom, now)
	m.mu.RUnlock()
	if !matched {
		return
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	if det, ok := m.matchActiveDetectionLocked(srcIP, "", cleanDom, now.Unix()); ok {
		tpl := m.detectionEntryToTemplate(det)
		dev := daypartDevice{MAC: det.MAC, IP: det.IP, Name: det.Name}
		m.recordAttemptLocked(tpl, dev, srcIP, cleanDom, "dns", ts)
		m.saveLogsLocked(false)
		return
	}
	if !m.cfg.Enabled || len(m.cfg.Templates) == 0 {
		return
	}
	_, srcMAC, _ := m.resolveClientMetaLocked(srcIP, "")
	for _, t := range m.cfg.Templates {
		if !m.domainMatchesTemplate(cleanDom, t) {
			continue
		}
		if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
			if ok, dev := m.deviceMatchesTemplateLocked(srcIP, srcMAC, t); ok {
				m.recordAttemptLocked(t, dev, srcIP, cleanDom, "dns", ts)
				m.saveLogsLocked(false)
				break
			}
		}
		if isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) && isInvalidOrRandomMAC(srcMAC) && !m.isExcludedFromAutoMACBlockLocked(srcIP, srcMAC) {
			if ok, dev := m.deviceMatchesTemplateLocked(srcIP, srcMAC, t); ok {
				m.recordAttemptLocked(t, dev, srcIP, cleanDom, "dns", ts)
				m.saveLogsLocked(false)
				break
			}
		}
	}
}

// onDnsResolved feeds freshly learned domain -> IP mappings into Day Parting nftables cache.
func (m *daypartManager) onDnsResolved(dom, ipStr string) {
	p := net.ParseIP(strings.TrimSpace(ipStr))
	if p == nil || p.IsLoopback() || p.IsUnspecified() {
		return
	}
	cleanDom := sanitizeDomain(dom)
	if cleanDom == "" {
		return
	}
	now := m.now()
	findRootLocked := func() string {
		if !m.cfg.Enabled || len(m.cfg.Templates) == 0 {
			return ""
		}
		for _, t := range m.cfg.Templates {
			if !isTemplateBlockingAt(m.cfg.Enabled, t, now) {
				continue
			}
			for _, td := range t.Domains {
				if cleanDom == td || strings.HasSuffix(cleanDom, "."+td) {
					return td
				}
				for _, ex := range expandBlockDomains(td) {
					base := strings.TrimPrefix(ex, "www.")
					if cleanDom == base || strings.HasSuffix(cleanDom, "."+base) {
						return td
					}
				}
			}
		}
		return ""
	}

	m.mu.RLock()
	matchedRoot := findRootLocked()
	if matchedRoot != "" {
		for _, existing := range m.resolvedIPs[matchedRoot] {
			if existing.Equal(p) {
				m.mu.RUnlock()
				return
			}
		}
	}
	m.mu.RUnlock()
	if matchedRoot == "" {
		return
	}

	m.mu.Lock()
	matchedRoot = findRootLocked()
	if matchedRoot == "" {
		m.mu.Unlock()
		return
	}
	list := m.resolvedIPs[matchedRoot]
	for _, existing := range list {
		if existing.Equal(p) {
			m.mu.Unlock()
			return
		}
	}
	if len(list) < 256 {
		m.resolvedIPs[matchedRoot] = append(list, p)
		sort.Slice(m.resolvedIPs[matchedRoot], func(i, j int) bool {
			return m.resolvedIPs[matchedRoot][i].String() < m.resolvedIPs[matchedRoot][j].String()
		})
	}
	m.mu.Unlock()
	m.scheduleFastSync()
}

func (m *daypartManager) scheduleFastSync() {
	if !m.syncQueued.CompareAndSwap(false, true) {
		return
	}
	go func() {
		time.Sleep(150 * time.Millisecond)
		m.syncQueued.Store(false)
		m.syncNftNow(false)
	}()
}

func (m *daypartManager) execNft(args []string, stdin string) (string, error) {
	if m.nftExecFn != nil {
		return m.nftExecFn(args, stdin)
	}
	cmd := exec.Command("nft", args...)
	if stdin != "" {
		cmd.Stdin = strings.NewReader(stdin)
	}
	out, err := cmd.CombinedOutput()
	return string(out), err
}

func (m *daypartManager) ensureFw4FlowGuard() {
	if m.nftExecFn != nil {
		return
	}
	out, err := m.execNft([]string{"-a", "list", "chain", "inet", "fw4", "forward"}, "")
	if err != nil {
		return
	}
	for _, ln := range strings.Split(out, "\n") {
		if !strings.Contains(ln, "flow add @ft") && !strings.Contains(ln, "flow offload @ft") {
			continue
		}
		if strings.Contains(ln, "ct mark & 0x10000000") {
			return
		}
		idx := strings.Index(ln, "# handle ")
		if idx < 0 {
			continue
		}
		handle := strings.TrimSpace(ln[idx+len("# handle "):])
		body := strings.TrimSpace(ln[:idx])
		if handle == "" || body == "" {
			continue
		}
		_, _ = m.execNft([]string{"replace", "rule", "inet", "fw4", "forward", "handle", handle, "ct mark & 0x10000000 == 0 " + body}, "")
		return
	}
}

func (m *daypartManager) refreshDomainIPs(domains []string) {
	for _, dom := range domains {
		expanded := expandBlockDomains(dom)
		ipSet := make(map[string]net.IP)
		// Reuse IPs already observed by observatoryCollector.
		obsCol.mu.RLock()
		for fullDom, ips := range obsCol.domainToIPs {
			for _, ex := range expanded {
				if fullDom == ex || strings.HasSuffix(fullDom, "."+ex) {
					for ipStr := range ips {
						if p := net.ParseIP(ipStr); p != nil {
							ipSet[p.String()] = p
						}
					}
					break
				}
			}
		}
		obsCol.mu.RUnlock()
		// Cap active DNS probes per domain so large built-in profiles stay light on 256 MB routers.
		// Live queries are also sinkholed instantly by :5354 DNS filter.
		lim := len(expanded)
		if lim > 4 {
			lim = 4
		}
		m.mu.RLock()
		hadCached := len(m.resolvedIPs[dom]) > 0
		m.mu.RUnlock()
		if hadCached && lim > 2 {
			lim = 2
		}
		for i := 0; i < lim; i++ {
			host := strings.TrimSuffix(expanded[i], ".")
			if host == "" {
				continue
			}
			nowT := m.now()
			m.mu.RLock()
			skipUntil := m.failBackoff[host]
			m.mu.RUnlock()
			if !skipUntil.IsZero() && nowT.Before(skipUntil) {
				continue
			}
			ctx, cancel := context.WithTimeout(context.Background(), 900*time.Millisecond)
			// Trailing dot prevents Go's resolver from appending /etc/resolv.conf search suffix (.lan).
			ipAddrs, err := net.DefaultResolver.LookupIPAddr(ctx, host+".")
			cancel()
			if err == nil && len(ipAddrs) > 0 {
				m.mu.Lock()
				if m.failBackoff != nil {
					delete(m.failBackoff, host)
				}
				m.mu.Unlock()
				for _, a := range ipAddrs {
					if !a.IP.IsLoopback() && !a.IP.IsUnspecified() {
						ipSet[a.IP.String()] = a.IP
					}
				}
			} else if err != nil {
				m.mu.Lock()
				if m.failBackoff == nil {
					m.failBackoff = make(map[string]time.Time)
				}
				if len(m.failBackoff) > 512 {
					m.failBackoff = make(map[string]time.Time)
				}
				// Back off failing/SERVFAIL domains for 6h so dnsmasq & logs aren't flooded.
				m.failBackoff[host] = nowT.Add(6 * time.Hour)
				m.mu.Unlock()
			}
		}
		list := make([]net.IP, 0, len(ipSet))
		for _, ip := range ipSet {
			list = append(list, ip)
		}
		sort.Slice(list, func(i, j int) bool { return list[i].String() < list[j].String() })
		m.mu.Lock()
		// Merge with previously learned CDN IPs (keep cap at 64) so DNS rotation doesn't blink holes without bloating RAM.
		for _, prev := range m.resolvedIPs[dom] {
			if _, ok := ipSet[prev.String()]; !ok && len(list) < 64 {
				list = append(list, prev)
			}
		}
		sort.Slice(list, func(i, j int) bool { return list[i].String() < list[j].String() })
		m.resolvedIPs[dom] = list
		m.mu.Unlock()
	}
	// Persist learned CDN IPs in /tmp so brief maxnet_wsd restarts do not lose rotating IPv6 entries.
	m.saveIPCacheLocked()
	m.mu.Lock()
	m.lastLookupTS = m.now().Unix()
	m.mu.Unlock()
}

const daypartIPCachePath = "/tmp/maxnet_daypart_ips.json"

func (m *daypartManager) loadIPCache() {
	raw, err := os.ReadFile(daypartIPCachePath)
	if err != nil {
		return
	}
	var rawMap map[string][]string
	if json.Unmarshal(raw, &rawMap) != nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	for dom, strs := range rawMap {
		var ips []net.IP
		for _, s := range strs {
			if p := net.ParseIP(s); p != nil {
				ips = append(ips, p)
			}
		}
		if len(ips) > 0 {
			m.resolvedIPs[dom] = ips
		}
	}
}

func (m *daypartManager) saveIPCacheLocked() {
	m.mu.Lock()
	activeDoms := make(map[string]bool)
	for _, t := range m.cfg.Templates {
		for _, d := range t.Domains {
			activeDoms[d] = true
		}
		for _, d := range t.DetectionDomains {
			activeDoms[d] = true
		}
	}
	for _, e := range m.detectionBlocks {
		if e.Domain != "" {
			activeDoms[e.Domain] = true
		}
	}
	for dom := range m.resolvedIPs {
		if !activeDoms[dom] {
			delete(m.resolvedIPs, dom)
		}
	}
	out := make(map[string][]string, len(m.resolvedIPs))
	for dom, ips := range m.resolvedIPs {
		arr := make([]string, 0, len(ips))
		for _, ip := range ips {
			arr = append(arr, ip.String())
		}
		if len(arr) > 0 {
			out[dom] = arr
		}
	}
	m.mu.Unlock()
	if b, err := json.Marshal(out); err == nil {
		tmp := daypartIPCachePath + ".tmp"
		if os.WriteFile(tmp, b, 0600) == nil {
			_ = os.Rename(tmp, daypartIPCachePath)
		}
	}
}

func (m *daypartManager) deleteNftTableLocked(force bool) {
	m.mu.Lock()
	prev := m.lastNftSig
	m.lastNftSig = ""
	m.mu.Unlock()
	if force || prev != "" {
		_, _ = m.execNft([]string{"delete", "table", "inet", daypartNftTable}, "")
	}
}

func writeFullBlockRules(sb *strings.Builder, lan, ip4, mac string, isDirectMAC bool, v6Srcs []string) int {
	added := 0
	if ip4 != "" {
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, ip4))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip saddr %s tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, ip4, daypartBlockPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip saddr %s tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, lan, ip4))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip saddr %s counter drop\n", daypartNftTable, lan, lan, ip4))
		added++
	}
	if isDirectMAC {
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s meta nfproto ipv6 ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, mac))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ether saddr %s meta nfproto ipv6 tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, mac, daypartBlockPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ether saddr %s meta nfproto ipv6 tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, lan, mac))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ether saddr %s meta nfproto ipv6 counter drop\n", daypartNftTable, lan, lan, mac))
		added++
	} else if len(v6Srcs) > 0 {
		v6SList := strings.Join(v6Srcs, ", ")
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, v6SList))
		sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip6 saddr { %s } tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, v6SList, daypartBlockPort))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip6 saddr { %s } tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, lan, v6SList))
		sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" oifname != \"%s\" ip6 saddr { %s } counter drop\n", daypartNftTable, lan, lan, v6SList))
		added++
	}
	return added
}

func (m *daypartManager) buildNftScript(now time.Time) (string, int) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	blockedList := m.readBlockedClientsLocked()
	hasDet := len(m.detectionBlocks) > 0
	if (!m.cfg.Enabled || len(m.cfg.Templates) == 0) && len(blockedList) == 0 && !hasDet {
		return "", 0
	}
	var sb strings.Builder
	lan := m.lanDev()
	sb.WriteString("add table inet " + daypartNftTable + "\n")
	sb.WriteString("flush table inet " + daypartNftTable + "\n")
	sb.WriteString(fmt.Sprintf("add chain inet %s prerouting { type nat hook prerouting priority dstnat - 5; policy accept; }\n", daypartNftTable))
	sb.WriteString(fmt.Sprintf("add chain inet %s forward { type filter hook forward priority filter - 5; policy accept; }\n", daypartNftTable))

	ruleCount := 0
	fullBlockedSeen := make(map[string]bool)
	emitFull := func(rawMAC, rawIP string) {
		mac := sanitizeMAC(rawMAC)
		ip4 := ""
		if mac != "" && m.macToIP[mac] != "" {
			ip4 = m.macToIP[mac]
		} else if p := net.ParseIP(rawIP); p != nil && p.To4() != nil {
			ip4 = p.To4().String()
		}
		if ip4 != "" && isRouterSelfIPOrMAC(ip4, mac) {
			return
		}
		key := mac + "|" + ip4
		if key == "|" || fullBlockedSeen[key] {
			return
		}
		fullBlockedSeen[key] = true
		isDirectMAC := mac != "" && !m.sharedMACs[mac]
		v6Srcs := []string(nil)
		if mac != "" && len(m.macToIP6[mac]) > 0 {
			v6Srcs = m.macToIP6[mac]
		}
		ruleCount += writeFullBlockRules(&sb, lan, ip4, mac, isDirectMAC, v6Srcs)
	}

	// Enforce Device Manager "Block Internet Now" with full IPv4 + IPv6 (incl. repeater privacy IPv6) + :8099 block page.
	for _, bc := range blockedList {
		emitFull(bc.MAC, bc.IP)
	}

	// Enforce active Full Internet Block templates (assigned devices + Random/Invalid MAC auto-block).
	for _, t := range m.cfg.Templates {
		if !t.BlockInternet {
			continue
		}
		if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
			for _, dev := range t.Devices {
				if dev.Disabled {
					continue
				}
				emitFull(dev.MAC, dev.IP)
			}
		}
		if isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) {
			for _, dev := range t.Devices {
				if dev.Disabled {
					continue
				}
				mac := sanitizeMAC(dev.MAC)
				ip4 := dev.IP
				if mac != "" && m.macToIP[mac] != "" {
					ip4 = m.macToIP[mac]
				}
				if isInvalidOrRandomMAC(mac) && !m.isExcludedFromAutoMACBlockLocked(ip4, mac) {
					emitFull(mac, ip4)
				}
			}
		}
	}

	// Enforce active Site Detection temporary Full Internet blocks.
	nowSDet := now.Unix()
	for _, e := range m.detectionBlocks {
		if e.ExpiresTS > 0 && nowSDet >= e.ExpiresTS {
			continue
		}
		if e.Action == "block_internet" {
			emitFull(e.MAC, e.IP)
		}
	}

	// Enforce captive portal Sign-In and Greeting rules for devices not full-blocked.
	portalSeen := make(map[string]bool)
	nowS := now.Unix()
	for _, t := range m.cfg.Templates {
		if !isTemplatePortalActiveAt(m.cfg.Enabled, t, now) {
			continue
		}
		for _, dev := range t.Devices {
			if dev.Disabled {
				continue
			}
			mac := sanitizeMAC(dev.MAC)
			ip4 := ""
			if mac != "" && m.macToIP[mac] != "" {
				ip4 = m.macToIP[mac]
			} else if p := net.ParseIP(dev.IP); p != nil && p.To4() != nil {
				ip4 = p.To4().String()
			}
			if ip4 != "" && isRouterSelfIPOrMAC(ip4, mac) {
				continue
			}
			key := mac + "|" + ip4
			if key == "|" || fullBlockedSeen[key] || portalSeen[key] {
				continue
			}
			devKey := m.portalDevKeyLocked(ip4, mac)
			needsAuth := t.AuthEnabled && hasPortalAuthCreds(t) && !m.portalPassValidLocked(m.portalAuthOK, devKey, t.ID, portalCredHash(t), nowS)
			needsGreet := t.GreetingEnabled && !m.portalPassValidLocked(m.portalGreetOK, devKey, t.ID, portalGreetingHash(t), nowS)
			if !needsAuth && !needsGreet {
				continue
			}
			isDirectMAC := mac != "" && !m.sharedMACs[mac]
			v6Srcs := []string(nil)
			if mac != "" && len(m.macToIP6[mac]) > 0 {
				v6Srcs = m.macToIP6[mac]
			}
			if needsAuth {
				portalSeen[key] = true
				ruleCount += writePortalAuthRules(&sb, lan, ip4, mac, isDirectMAC, v6Srcs)
			} else if needsGreet {
				// Emit greeting rules only after checking no later auth template matches this device.
				laterAuth := false
				for _, t2 := range m.cfg.Templates {
					if !t2.AuthEnabled || !hasPortalAuthCreds(t2) || !isTemplatePortalActiveAt(m.cfg.Enabled, t2, now) {
						continue
					}
					if ok2, _ := m.deviceMatchesTemplateLocked(ip4, mac, t2); ok2 && !m.portalPassValidLocked(m.portalAuthOK, devKey, t2.ID, portalCredHash(t2), nowS) {
						laterAuth = true
						break
					}
				}
				if !laterAuth {
					portalSeen[key] = true
					ruleCount += writePortalGreetingRules(&sb, lan, ip4, mac, isDirectMAC, v6Srcs)
				}
			}
		}
	}

	dnsRedirected := make(map[string]bool)
	emitDnsGuard := func(ip4, mac string, isDirectMAC bool, v6Srcs []string) bool {
		k := mac + "|" + ip4
		if k == "|" || dnsRedirected[k] {
			return false
		}
		dnsRedirected[k] = true
		wrote := false
		if ip4 != "" {
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, ip4))
			sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip saddr %s meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, ip4, daypartDnsPort))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s tcp dport 853 counter reject with tcp reset\n", daypartNftTable, lan, ip4))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s udp dport 853 counter drop\n", daypartNftTable, lan, ip4))
			wrote = true
		}
		if isDirectMAC {
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, mac))
			sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ether saddr %s meta nfproto ipv6 meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, mac, daypartDnsPort))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s meta nfproto ipv6 tcp dport 853 counter reject with tcp reset\n", daypartNftTable, lan, mac))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s meta nfproto ipv6 udp dport 853 counter drop\n", daypartNftTable, lan, mac))
			wrote = true
		} else if len(v6Srcs) > 0 {
			v6SList := strings.Join(v6Srcs, ", ")
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } ct mark set ct mark | 0x10000000\n", daypartNftTable, lan, v6SList))
			sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip6 saddr { %s } meta l4proto { tcp, udp } th dport 53 counter redirect to :%d\n", daypartNftTable, lan, v6SList, daypartDnsPort))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } tcp dport 853 counter reject with tcp reset\n", daypartNftTable, lan, v6SList))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } udp dport 853 counter drop\n", daypartNftTable, lan, v6SList))
			wrote = true
		}
		return wrote
	}

	// Ensure DNS redirect + DoT drop for active Site Detection targets.
	for _, t := range m.cfg.Templates {
		if !isTemplateDetectionActiveAt(m.cfg.Enabled, t, now) {
			continue
		}
		for _, dev := range t.Devices {
			if dev.Disabled {
				continue
			}
			mac := sanitizeMAC(dev.MAC)
			ip4 := ""
			if mac != "" && m.macToIP[mac] != "" {
				ip4 = m.macToIP[mac]
			} else if p := net.ParseIP(dev.IP); p != nil && p.To4() != nil {
				ip4 = p.To4().String()
			}
			if (ip4 != "" && isRouterSelfIPOrMAC(ip4, mac)) || (t.BlockRandomMAC && (!isInvalidOrRandomMAC(mac) || m.isExcludedFromAutoMACBlockLocked(ip4, mac))) {
				continue
			}
			isDirectMAC := mac != "" && !m.sharedMACs[mac]
			if emitDnsGuard(ip4, mac, isDirectMAC, m.macToIP6[mac]) {
				ruleCount++
			}
		}
	}

	emitDomainRulesForTarget := func(ip4, mac string, isDirectMAC bool, v6Srcs, v4s, v6s []string) {
		if ip4 != "" && isRouterSelfIPOrMAC(ip4, mac) {
			return
		}
		if ip4 == "" && !isDirectMAC && len(v6Srcs) == 0 {
			return
		}
		// Always redirect DNS (:53 -> :5354) and drop DoT (:853) even before resolvedIPs finishes populating!
		addedDns := emitDnsGuard(ip4, mac, isDirectMAC, v6Srcs)
		before := ruleCount
		if len(v4s) > 0 && ip4 != "" {
			v4List := strings.Join(v4s, ", ")
			sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip saddr %s ip daddr { %s } tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, ip4, v4List, daypartBlockPort))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ip daddr { %s } tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, ip4, v4List))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ip daddr { %s } udp dport 443 counter drop\n", daypartNftTable, lan, ip4, v4List))
			sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ip daddr { %s } counter drop\n", daypartNftTable, lan, ip4, v4List))
			ruleCount++
		}
		if len(v6s) > 0 {
			v6List := strings.Join(v6s, ", ")
			if isDirectMAC {
				sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ether saddr %s ip6 daddr { %s } tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, mac, v6List, daypartBlockPort))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s ip6 daddr { %s } tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, mac, v6List))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s ip6 daddr { %s } udp dport 443 counter drop\n", daypartNftTable, lan, mac, v6List))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ether saddr %s ip6 daddr { %s } counter drop\n", daypartNftTable, lan, mac, v6List))
				ruleCount++
			} else if len(v6Srcs) > 0 {
				v6SList := strings.Join(v6Srcs, ", ")
				sb.WriteString(fmt.Sprintf("add rule inet %s prerouting iifname \"%s\" ip6 saddr { %s } ip6 daddr { %s } tcp dport 80 counter redirect to :%d\n", daypartNftTable, lan, v6SList, v6List, daypartBlockPort))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } ip6 daddr { %s } tcp dport 443 counter reject with tcp reset\n", daypartNftTable, lan, v6SList, v6List))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } ip6 daddr { %s } udp dport 443 counter drop\n", daypartNftTable, lan, v6SList, v6List))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } ip6 daddr { %s } counter drop\n", daypartNftTable, lan, v6SList, v6List))
				ruleCount++
			}
		}
		if ruleCount == before && addedDns {
			ruleCount++
		}
	}

	// Enforce active Site Detection temporary block_site entries.
	for _, e := range m.detectionBlocks {
		if (e.ExpiresTS > 0 && nowSDet >= e.ExpiresTS) || e.Action != "block_site" || e.Domain == "" {
			continue
		}
		v4Set := map[string]struct{}{}
		v6Set := map[string]struct{}{}
		for _, ip := range m.resolvedIPs[e.Domain] {
			if p4 := ip.To4(); p4 != nil {
				v4Set[p4.String()] = struct{}{}
			} else if ip.To16() != nil {
				v6Set[ip.String()] = struct{}{}
			}
		}
		mac := sanitizeMAC(e.MAC)
		ip4 := e.IP
		if mac != "" && m.macToIP[mac] != "" {
			ip4 = m.macToIP[mac]
		}
		isDirectMAC := mac != "" && !m.sharedMACs[mac]
		emitDomainRulesForTarget(ip4, mac, isDirectMAC, m.macToIP6[mac], mapKeysSorted(v4Set, 128), mapKeysSorted(v6Set, 128))
	}

	for _, t := range m.cfg.Templates {
		if t.BlockInternet || len(t.Domains) == 0 {
			continue
		}
		devMatch := isTemplateBlockingAt(m.cfg.Enabled, t, now)
		randMatch := isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now)
		if !devMatch && !randMatch {
			continue
		}
		v4Set := map[string]struct{}{}
		v6Set := map[string]struct{}{}
		for _, dom := range t.Domains {
			for _, ip := range m.resolvedIPs[dom] {
				if p4 := ip.To4(); p4 != nil {
					v4Set[p4.String()] = struct{}{}
				} else if ip.To16() != nil {
					v6Set[ip.String()] = struct{}{}
				}
			}
		}
		v4s := mapKeysSorted(v4Set, 384)
		v6s := mapKeysSorted(v6Set, 384)

		if devMatch {
			for _, dev := range t.Devices {
				if dev.Disabled {
					continue
				}
				mac := sanitizeMAC(dev.MAC)
				ip4 := ""
				if mac != "" && m.macToIP[mac] != "" {
					ip4 = m.macToIP[mac]
				} else if p := net.ParseIP(dev.IP); p != nil && p.To4() != nil {
					ip4 = p.To4().String()
				}
				isDirectMAC := mac != "" && !m.sharedMACs[mac]
				emitDomainRulesForTarget(ip4, mac, isDirectMAC, m.macToIP6[mac], v4s, v6s)
			}
		}
		if randMatch {
			for _, dev := range t.Devices {
				if dev.Disabled {
					continue
				}
				mac := sanitizeMAC(dev.MAC)
				ip4 := ""
				if mac != "" && m.macToIP[mac] != "" {
					ip4 = m.macToIP[mac]
				} else if p := net.ParseIP(dev.IP); p != nil && p.To4() != nil {
					ip4 = p.To4().String()
				}
				if isInvalidOrRandomMAC(mac) && !m.isExcludedFromAutoMACBlockLocked(ip4, mac) {
					isDirectMAC := mac != "" && !m.sharedMACs[mac]
					emitDomainRulesForTarget(ip4, mac, isDirectMAC, m.macToIP6[mac], v4s, v6s)
				}
			}
		}
	}
	if ruleCount == 0 {
		return "", 0
	}
	return sb.String(), ruleCount
}

func mapKeysSorted(m map[string]struct{}, limit int) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	if limit > 0 && len(out) > limit {
		out = out[:limit]
	}
	return out
}

func (m *daypartManager) syncNftNow(forceDelete bool) {
	m.nftMu.Lock()
	defer m.nftMu.Unlock()
	m.refreshNeigh()
	script, cnt := m.buildNftScript(m.now())
	if cnt == 0 {
		m.deleteNftTableLocked(forceDelete)
		return
	}
	m.mu.Lock()
	if script == m.lastNftSig && !forceDelete {
		m.mu.Unlock()
		return
	}
	m.lastNftSig = script
	m.mu.Unlock()

	m.ensureFw4FlowGuard()
	if _, err := m.execNft([]string{"-f", "-"}, script); err != nil {
		m.mu.Lock()
		m.lastNftSig = ""
		m.mu.Unlock()
	}
}

func (m *daypartManager) syncNft(forceLookup bool) {
	now := m.now()
	m.mu.RLock()
	domSet := map[string]struct{}{}
	hasActive := false
	for _, t := range m.cfg.Templates {
		if isTemplateBlockingAt(m.cfg.Enabled, t, now) || isTemplatePortalActiveAt(m.cfg.Enabled, t, now) || isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) || isTemplateDetectionActiveAt(m.cfg.Enabled, t, now) {
			hasActive = true
			for _, d := range t.Domains {
				domSet[d] = struct{}{}
			}
		}
	}
	nowS := now.Unix()
	for _, e := range m.detectionBlocks {
		if e.ExpiresTS == 0 || nowS < e.ExpiresTS {
			hasActive = true
			if e.Action == "block_site" && e.Domain != "" {
				domSet[e.Domain] = struct{}{}
			}
		}
	}
	lastLookup := m.lastLookupTS
	m.mu.RUnlock()

	if !hasActive {
		m.syncNftNow(false)
		return
	}
	m.refreshNeigh()
	if forceLookup || now.Unix()-lastLookup >= 300 {
		doms := mapKeysSorted(domSet, 0)
		m.refreshDomainIPs(doms)
	}
	m.syncNftNow(false)
}

func (m *daypartManager) lookupMACForIP(srcIP string) string {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if ne, ok := m.neighCache[srcIP]; ok {
		return ne.mac
	}
	return ""
}

func (m *daypartManager) matchBlockPage(srcIP, hostHeader string) (tpl daypartTemplate, devName string, matchedDom string, ok bool) {
	return m.matchBlockPageForRequest(srcIP, hostHeader, nil)
}

func (m *daypartManager) matchBlockPageForRequest(srcIP, hostHeader string, r *http.Request) (tpl daypartTemplate, devName string, matchedDom string, ok bool) {
	cleanHost := sanitizeDomain(hostHeader)
	now := m.now()
	m.mu.Lock()
	defer m.mu.Unlock()

	if ne, found := m.neighCache[srcIP]; found && ne.name != "" {
		devName = ne.name
	} else {
		devName = srcIP
	}

	var fallback *daypartTemplate
	var fallbackDev daypartDevice
	_, srcMAC, _ := m.resolveClientMetaLocked(srcIP, "")
	if det, ok := m.matchActiveDetectionLocked(srcIP, srcMAC, cleanHost, now.Unix()); ok {
		tpl := m.detectionEntryToTemplate(det)
		dom := cleanHost
		if det.Action == "block_internet" && (dom == "" || net.ParseIP(dom) != nil) {
			dom = "All Internet"
		} else if dom == "" {
			dom = det.Domain
		}
		if det.Name != "" {
			devName = det.Name
		}
		return tpl, devName, dom, true
	}
	for i := range m.cfg.Templates {
		t := m.cfg.Templates[i]
		devOk := false
		var dev daypartDevice
		if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
			devOk, dev = m.deviceMatchesTemplateLocked(srcIP, srcMAC, t)
		}
		if !devOk && isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) && isInvalidOrRandomMAC(srcMAC) && !m.isExcludedFromAutoMACBlockLocked(srcIP, srcMAC) {
			devOk, dev = m.deviceMatchesTemplateLocked(srcIP, srcMAC, t)
		}
		if !devOk {
			continue
		}
		if fallback == nil {
			cp := t
			fallback = &cp
			fallbackDev = dev
		}
		if cleanHost != "" && m.domainMatchesTemplate(cleanHost, t) {
			if dev.Name != "" {
				devName = dev.Name
			}
			idx := m.recordAttemptLocked(t, dev, srcIP, cleanHost, "http", now.Unix())
			if r != nil && idx >= 0 && idx < len(m.attempts) {
				enrichAttemptFromRequest(&m.attempts[idx], r)
			}
			m.saveLogsLocked(true)
			return t, devName, cleanHost, true
		}
	}
	if fallback != nil {
		dom := cleanHost
		if fallback.BlockInternet && (dom == "" || net.ParseIP(dom) != nil) {
			dom = "All Internet"
		} else if dom == "" && len(fallback.Domains) > 0 {
			dom = fallback.Domains[0]
		}
		if fallbackDev.Name != "" {
			devName = fallbackDev.Name
		}
		if dom != "" && dom != "All Internet" {
			idx := m.recordAttemptLocked(*fallback, fallbackDev, srcIP, dom, "http", now.Unix())
			if r != nil && idx >= 0 && idx < len(m.attempts) {
				enrichAttemptFromRequest(&m.attempts[idx], r)
			}
			m.saveLogsLocked(true)
		}
		return *fallback, devName, dom, true
	}
	// Fallback for devices blocked directly via Device Manager "Block Internet Now".
	if srcMAC == "" {
		if ne, found := m.neighCache[srcIP]; found {
			srcMAC = ne.mac
		} else if m6, found := m.ip6ToMAC[srcIP]; found {
			srcMAC = m6
		}
	}
	for _, bc := range m.readBlockedClientsLocked() {
		if (srcMAC != "" && bc.MAC != "" && srcMAC == bc.MAC) || (srcIP != "" && bc.IP != "" && srcIP == bc.IP) {
			nm := bc.Name
			if nm == "" {
				nm = devName
			}
			return daypartTemplate{
				Name:          "Block Internet",
				BlockInternet: true,
				AllDay:        true,
				Days:          []int{1, 2, 3, 4, 5, 6, 7},
				CustomMessage: "Internet is paused by Admin.",
			}, nm, "All Internet", true
		}
	}
	return daypartTemplate{}, devName, cleanHost, false
}

// handleDirectBlockedPage serves a real MAXNET 403 block page on /blocked instead of falling through to uhttpd 404.
func (m *daypartManager) handleDirectBlockedPage(w http.ResponseWriter, r *http.Request) {
	srcIP := clientHostOnly(r.RemoteAddr)
	tpl, devName, dom, ok := m.matchBlockPageForRequest(srcIP, r.Host, r)
	if !ok {
		tpl = daypartTemplate{
			Name:          "Access Restricted",
			BlockInternet: true,
			AllDay:        true,
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			CustomMessage: "Access to this page or website is restricted by Admin.",
		}
		devName = srcIP
		dom = "Blocked Page"
	}
	if cm := getDeviceBlockMsg(m.lookupMACForIP(srcIP), srcIP); cm != "" {
		tpl.CustomMessage = cm
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	if strings.TrimSpace(tpl.CustomHTML) != "" {
		w.Header().Set("Content-Security-Policy", "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
	} else {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'")
	}
	w.WriteHeader(http.StatusForbidden)
	_, _ = w.Write([]byte(renderBlockPageHTML(tpl, devName, srcIP, dom, m.now())))
}

func startDaypartBlockPageServer() {
	mux := http.NewServeMux()
	mux.HandleFunc(daypartBeaconPath, daypartMgr.handleDiagBeacon)
	mux.HandleFunc("/daypart-ca.crt", serveDaypartCACert)
	mux.HandleFunc("/api/daypart/ca.crt", serveDaypartCACert)
	mux.HandleFunc("/blocked", daypartMgr.handleDirectBlockedPage)
	mux.HandleFunc("/portal", daypartMgr.handlePortalPage)
	mux.HandleFunc("/portal/login", daypartMgr.handlePortalLogin)
	mux.HandleFunc("/portal/greeting", daypartMgr.handlePortalGreetingAck)
	mux.HandleFunc("/portal/logout", daypartMgr.handlePortalLogout)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/favicon.ico" {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		srcIP := clientHostOnly(r.RemoteAddr)
		now := daypartMgr.now()
		daypartMgr.mu.RLock()
		fullBlk := daypartMgr.isFullBlockedRLocked(srcIP, now)
		st := daypartMgr.evalPortalRLocked(srcIP, now)
		daypartMgr.mu.RUnlock()
		if !fullBlk {
			if st.NeedsAuth || st.NeedsGreeting {
				redirectToPortal(w, r)
				return
			}
			if isCaptivePortalProbePath(r.Host, r.URL.Path) {
				writeCaptivePortalProbeSuccess(w, r)
				return
			}
		}
		tpl, devName, dom, ok := daypartMgr.matchBlockPageForRequest(srcIP, r.Host, r)
		if !ok {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte("Access Restricted by MAXNET Day Parting Limit"))
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
		if strings.TrimSpace(tpl.CustomHTML) != "" {
			w.Header().Set("Content-Security-Policy", "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
		} else {
			w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'")
		}
		if cm := getDeviceBlockMsg(daypartMgr.lookupMACForIP(srcIP), srcIP); cm != "" {
			tpl.CustomMessage = cm
		}
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte(renderBlockPageHTML(tpl, devName, srcIP, dom, daypartMgr.now())))
	})
	srv := &http.Server{
		Addr:              fmt.Sprintf(":%d", daypartBlockPort),
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      5 * time.Second,
		IdleTimeout:       15 * time.Second,
	}
	_ = srv.ListenAndServe()
}

func (m *daypartManager) checkAndRecordDNSBlock(srcIP, dom string) (tpl daypartTemplate, devName string, matchedDom string, blocked bool) {
	cleanDom := sanitizeDomain(dom)
	if cleanDom == "" || srcIP == "" {
		return daypartTemplate{}, "", "", false
	}
	now := m.now()
	m.mu.RLock()
	matched := m.hasActiveMatchRLocked(srcIP, cleanDom, now)
	m.mu.RUnlock()
	if !matched {
		return daypartTemplate{}, "", "", false
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	if det, ok := m.matchActiveDetectionLocked(srcIP, "", cleanDom, now.Unix()); ok {
		tpl := m.detectionEntryToTemplate(det)
		name := det.Name
		if name == "" {
			name = srcIP
		}
		m.recordAttemptLocked(tpl, daypartDevice{MAC: det.MAC, IP: det.IP, Name: name}, srcIP, cleanDom, "dns", now.Unix())
		m.saveLogsLocked(false)
		return tpl, name, cleanDom, true
	}
	if !m.cfg.Enabled || len(m.cfg.Templates) == 0 {
		return daypartTemplate{}, "", "", false
	}
	_, srcMAC, resolvedName := m.resolveClientMetaLocked(srcIP, "")
	for _, t := range m.cfg.Templates {
		if !m.domainMatchesTemplate(cleanDom, t) {
			continue
		}
		devOk := false
		var dev daypartDevice
		if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
			devOk, dev = m.deviceMatchesTemplateLocked(srcIP, srcMAC, t)
		}
		if !devOk && isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) && isInvalidOrRandomMAC(srcMAC) && !m.isExcludedFromAutoMACBlockLocked(srcIP, srcMAC) {
			devOk, dev = m.deviceMatchesTemplateLocked(srcIP, srcMAC, t)
		}
		if devOk {
			name := dev.Name
			if name == "" {
				name = resolvedName
			}
			m.recordAttemptLocked(t, dev, srcIP, cleanDom, "dns", now.Unix())
			m.saveLogsLocked(false)
			return t, name, cleanDom, true
		}
	}
	return daypartTemplate{}, "", "", false
}

// isHTTPSBlockPageEnabled reports whether any template requests the HTTPS block page via local CA.
func (m *daypartManager) isHTTPSBlockPageEnabled() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, t := range m.cfg.Templates {
		if templateBlockHTTPS(t) {
			return true
		}
	}
	return m.cfg.HTTPSBlockPage
}

// isDomainBlockedForClient is used on :443 TLS ClientHello SNI.
// Returns (true, customTLSConfig) when per-template HTTPS block page is enabled, or (true, nil) to abort immediately.
func (m *daypartManager) handleTLSClientHello(srcIP, serverName string) (*tls.Config, error) {
	cleanDom := sanitizeDomain(serverName)
	if cleanDom == "" || srcIP == "" || net.ParseIP(cleanDom) != nil {
		return nil, nil
	}
	m.checkAndTriggerDetection(srcIP, cleanDom, "https")
	now := m.now()
	m.mu.RLock()
	likelyBlocked := m.hasActiveMatchRLocked(srcIP, cleanDom, now)
	m.mu.RUnlock()
	if !likelyBlocked {
		return nil, nil
	}

	m.mu.Lock()
	var hitTpl daypartTemplate
	var hitName string
	matched := false
	httpsPage := true
	if det, ok := m.matchActiveDetectionLocked(srcIP, "", cleanDom, now.Unix()); ok {
		hitTpl = m.detectionEntryToTemplate(det)
		hitName = det.Name
		if hitName == "" {
			hitName = srcIP
		}
		httpsPage = det.BlockHTTPS
		m.recordAttemptLocked(hitTpl, daypartDevice{MAC: det.MAC, IP: det.IP, Name: hitName}, srcIP, cleanDom, "https", now.Unix())
		m.saveLogsLocked(false)
		matched = true
	} else if m.cfg.Enabled && len(m.cfg.Templates) > 0 {
		_, srcMAC, resolvedName := m.resolveClientMetaLocked(srcIP, "")
		for _, t := range m.cfg.Templates {
			if !m.domainMatchesTemplate(cleanDom, t) {
				continue
			}
			devOk := false
			var dev daypartDevice
			if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
				devOk, dev = m.deviceMatchesTemplateLocked(srcIP, srcMAC, t)
			}
			if !devOk && isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) && isInvalidOrRandomMAC(srcMAC) && !m.isExcludedFromAutoMACBlockLocked(srcIP, srcMAC) {
				devOk = true
				dev = daypartDevice{MAC: srcMAC, IP: srcIP, Name: resolvedName}
			}
			if devOk {
				hitName = dev.Name
				if hitName == "" {
					hitName = resolvedName
				}
				m.recordAttemptLocked(t, dev, srcIP, cleanDom, "https", now.Unix())
				m.saveLogsLocked(false)
				hitTpl = t
				httpsPage = templateBlockHTTPS(t)
				matched = true
				break
			}
		}
	}
	m.mu.Unlock()
	if !matched {
		return nil, nil
	}
	if !httpsPage {
		m.emitBlockAlertAsync(hitTpl, hitName, srcIP, cleanDom, "HTTPS")
		return nil, fmt.Errorf("blocked by traffic rule")
	}
	leaf, err := daypartCA.signBlockedLeafCert(serverName)
	if err != nil {
		m.emitBlockAlertAsync(hitTpl, hitName, srcIP, cleanDom, "HTTPS")
		return nil, fmt.Errorf("blocked by traffic rule")
	}
	return &tls.Config{
		Certificates: []tls.Certificate{*leaf},
		NextProtos:   []string{"http/1.1"},
	}, nil
}

// serveBlockPageIfBlocked intercepts HTTP :80 requests when a blocked domain resolves to router LAN IP.
func (m *daypartManager) serveBlockPageIfBlocked(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path == daypartBeaconPath {
		m.handleDiagBeacon(w, r)
		return true
	}
	hostOnly := strings.Trim(hostWithoutPort(r.Host), "[]")
	if hostOnly == "" || net.ParseIP(hostOnly) != nil || strings.HasSuffix(strings.ToLower(hostOnly), ".local") || strings.HasSuffix(strings.ToLower(hostOnly), ".lan") || strings.EqualFold(hostOnly, "localhost") {
		return false
	}
	cleanDom := sanitizeDomain(hostOnly)
	if cleanDom == "" {
		return false
	}
	srcIP := clientHostOnly(r.RemoteAddr)
	m.checkAndTriggerDetection(srcIP, cleanDom, "http")
	now := m.now()
	m.mu.RLock()
	likelyBlocked := m.hasActiveMatchRLocked(srcIP, cleanDom, now)
	m.mu.RUnlock()
	if !likelyBlocked {
		return false
	}

	m.mu.Lock()
	var hitTpl daypartTemplate
	var hitName string
	matched := false
	if det, ok := m.matchActiveDetectionLocked(srcIP, "", cleanDom, now.Unix()); ok {
		hitTpl = m.detectionEntryToTemplate(det)
		hitName = det.Name
		if hitName == "" {
			hitName = srcIP
		}
		idx := m.recordAttemptLocked(hitTpl, daypartDevice{MAC: det.MAC, IP: det.IP, Name: hitName}, srcIP, cleanDom, "http", now.Unix())
		if idx >= 0 && idx < len(m.attempts) {
			enrichAttemptFromRequest(&m.attempts[idx], r)
		}
		m.saveLogsLocked(true)
		matched = true
	} else if m.cfg.Enabled && len(m.cfg.Templates) > 0 {
		_, srcMAC, resolvedName := m.resolveClientMetaLocked(srcIP, "")
		for _, t := range m.cfg.Templates {
			if !m.domainMatchesTemplate(cleanDom, t) {
				continue
			}
			devOk := false
			var dev daypartDevice
			if isTemplateBlockingAt(m.cfg.Enabled, t, now) {
				devOk, dev = m.deviceMatchesTemplateLocked(srcIP, srcMAC, t)
			}
			if !devOk && isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) && isInvalidOrRandomMAC(srcMAC) && !m.isExcludedFromAutoMACBlockLocked(srcIP, srcMAC) {
				devOk = true
				dev = daypartDevice{MAC: srcMAC, IP: srcIP, Name: resolvedName}
			}
			if devOk {
				hitName = dev.Name
				if hitName == "" {
					hitName = resolvedName
				}
				idx := m.recordAttemptLocked(t, dev, srcIP, cleanDom, "http", now.Unix())
				if idx >= 0 && idx < len(m.attempts) {
					enrichAttemptFromRequest(&m.attempts[idx], r)
				}
				m.saveLogsLocked(true)
				hitTpl = t
				matched = true
				break
			}
		}
	}
	m.mu.Unlock()
	if !matched {
		return false
	}
	proto := "HTTP"
	if r.TLS != nil {
		proto = "HTTPS"
	}
	m.emitBlockAlertAsync(hitTpl, hitName, srcIP, cleanDom, proto)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	if strings.TrimSpace(hitTpl.CustomHTML) != "" {
		w.Header().Set("Content-Security-Policy", "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
	} else {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'")
	}
	w.Header().Set("Connection", "close")
	if cm := getDeviceBlockMsg(m.lookupMACForIP(srcIP), srcIP); cm != "" {
		hitTpl.CustomMessage = cm
	}
	w.WriteHeader(http.StatusForbidden)
	_, _ = w.Write([]byte(renderBlockPageHTML(hitTpl, hitName, srcIP, cleanDom, now)))
	return true
}

func startDaypartManager() {
	daypartMgr.load()
	daypartMgr.loadIPCache()
	daypartMgr.loadDetectionBlocks()
	if daypartMgr.isHTTPSBlockPageEnabled() {
		_ = daypartCA.ensureInitialized()
	}
	go startDaypartBlockPageServer()
	startDaypartDNSFilter()
	go func() {
		daypartMgr.refreshNeigh()
		daypartMgr.syncNftNow(true)
		daypartMgr.syncTrafficProfileEnforcement(true)
		if daypartMgr.hasEnabledTemplates() || daypartMgr.hasActiveDetections() {
			daypartMgr.syncNft(true)
		}
		t := time.NewTicker(3 * time.Second)
		defer t.Stop()
		tickCount := 0
		for range t.C {
			tickCount++
			bcMod := int64(0)
			if p := daypartMgr.blockedClientsFilePath(); p != "" {
				if fi, err := os.Stat(p); err == nil {
					bcMod = fi.ModTime().UnixNano()
				}
			}
			daypartMgr.mu.Lock()
			daypartMgr.saveLogsLocked(false)
			detExpired := daypartMgr.pruneDetectionBlocksLocked(daypartMgr.now().Unix())
			bcChanged := bcMod != daypartMgr.blockedClientsMod
			if bcChanged {
				daypartMgr.blockedClientsMod = bcMod
			}
			daypartMgr.mu.Unlock()
			if bcChanged || detExpired {
				daypartMgr.refreshNeigh()
				daypartMgr.syncNftNow(true)
				continue
			}
			daypartMgr.checkAndAutoAssignNewDevices()
			if daypartMgr.hasEnabledTemplates() || daypartMgr.hasBlockedClients() || daypartMgr.hasActiveDetections() || daypartMgr.hasAnyActiveDetectionRule() {
				if tickCount%2 == 0 {
					daypartMgr.refreshNeigh()
					daypartMgr.syncTrafficProfileEnforcement(false)
					daypartMgr.syncNft(false)
				}
			} else if tickCount%6 == 0 {
				daypartMgr.syncTrafficProfileEnforcement(false)
				daypartMgr.syncNftNow(false)
			}
		}
	}()
}

func (m *daypartManager) buildSnapshot() map[string]any {
	now := m.now()
	m.mu.RLock()
	defer m.mu.RUnlock()

	countsByTpl := make(map[string]int, len(m.cfg.Templates))
	totalAttempts := 0
	type sumKey struct{ tpl, dev, dom string }
	sumMap := make(map[sumKey]*daypartAttemptSummary)
	devMap := make(map[string]*daypartDeviceSummary)
	devSites := make(map[string]map[string]struct{})
	for _, a := range m.attempts {
		c := a.Count
		if c < 1 {
			c = 1
		}
		countsByTpl[a.TemplateID] += c
		totalAttempts += c
		dk := a.DeviceMAC
		if dk == "" {
			dk = a.DeviceIP
		}
		if dk == "" {
			dk = a.DeviceName
		}
		if ds, ok := devMap[dk]; ok {
			ds.TotalCount += c
			if a.TS > ds.LastTS {
				ds.LastTS = a.TS
				ds.LastTime = a.TimeStr
				ds.LastDate = a.DateStr
				ds.LastSource = a.Source
				ds.LastDomain = a.Domain
			}
			if ds.DeviceName == "" && a.DeviceName != "" {
				ds.DeviceName = a.DeviceName
			}
			if ds.DeviceIP == "" && a.DeviceIP != "" {
				ds.DeviceIP = a.DeviceIP
			}
			if ds.LatestModel == "" && a.DeviceModel != "" {
				ds.LatestModel = a.DeviceModel
			}
			if ds.LatestBrowser == "" && a.Browser != "" && a.Browser != "Unknown" {
				ds.LatestBrowser = a.Browser
			}
			if ds.LatestOS == "" && (a.OSVersion != "" || (a.OS != "" && a.OS != "Unknown")) {
				if a.OSVersion != "" {
					ds.LatestOS = a.OSVersion
				} else {
					ds.LatestOS = a.OS
				}
			}
			if ds.LatestBattery == "" && a.Battery != "" {
				ds.LatestBattery = a.Battery
			}
		} else {
			latestOS := a.OSVersion
			if latestOS == "" && a.OS != "Unknown" {
				latestOS = a.OS
			}
			devMap[dk] = &daypartDeviceSummary{
				DeviceKey:     dk,
				DeviceMAC:     a.DeviceMAC,
				DeviceIP:      a.DeviceIP,
				DeviceName:    a.DeviceName,
				TotalCount:    c,
				LastTS:        a.TS,
				LastTime:      a.TimeStr,
				LastDate:      a.DateStr,
				LastSource:    a.Source,
				LastDomain:    a.Domain,
				LatestModel:   a.DeviceModel,
				LatestBrowser: a.Browser,
				LatestOS:      latestOS,
				LatestBattery: a.Battery,
			}
			devSites[dk] = make(map[string]struct{})
		}
		if a.Domain != "" {
			devSites[dk][a.Domain] = struct{}{}
		}
		k := sumKey{a.TemplateID, dk, a.Domain}
		if s, ok := sumMap[k]; ok {
			s.TotalCount += c
			if a.TS > s.LastTS {
				s.LastTS = a.TS
				s.LastTime = a.TimeStr
				s.LastDate = a.DateStr
				s.LastSource = a.Source
			}
		} else {
			sumMap[k] = &daypartAttemptSummary{
				TemplateID:   a.TemplateID,
				TemplateName: a.TemplateName,
				DeviceMAC:    a.DeviceMAC,
				DeviceIP:     a.DeviceIP,
				DeviceName:   a.DeviceName,
				Domain:       a.Domain,
				TotalCount:   c,
				LastTS:       a.TS,
				LastTime:     a.TimeStr,
				LastDate:     a.DateStr,
				LastSource:   a.Source,
			}
		}
	}

	summaries := make([]daypartAttemptSummary, 0, len(sumMap))
	for _, s := range sumMap {
		summaries = append(summaries, *s)
	}
	sort.Slice(summaries, func(i, j int) bool {
		if summaries[i].LastTS != summaries[j].LastTS {
			return summaries[i].LastTS > summaries[j].LastTS
		}
		return summaries[i].TotalCount > summaries[j].TotalCount
	})

	devSummaries := make([]daypartDeviceSummary, 0, len(devMap))
	for dk, ds := range devMap {
		ds.UniqueSites = len(devSites[dk])
		devSummaries = append(devSummaries, *ds)
	}
	sort.Slice(devSummaries, func(i, j int) bool {
		if devSummaries[i].LastTS != devSummaries[j].LastTS {
			return devSummaries[i].LastTS > devSummaries[j].LastTS
		}
		return devSummaries[i].TotalCount > devSummaries[j].TotalCount
	})

	tpls := make([]daypartTemplate, 0, len(m.cfg.Templates))
	activeBlocking := 0
	enabledCount := 0
	protDevSet := make(map[string]struct{})
	blkSiteSet := make(map[string]struct{})
	for _, t := range m.cfg.Templates {
		cp := t
		if cp.Enabled {
			hasActiveDev := false
			for _, d := range cp.Devices {
				if d.Disabled {
					continue
				}
				k := d.MAC
				if k == "" {
					k = d.IP
				}
				if k != "" {
					protDevSet[k] = struct{}{}
					hasActiveDev = true
				}
			}
			if hasActiveDev {
				enabledCount++
			}
			for _, dom := range cp.Domains {
				blkSiteSet[dom] = struct{}{}
			}
		}
		cp.BlockHTTPS = boolPtr(templateBlockHTTPS(cp))
		cp.AuthPassword = ""
		cp.BlockingNow = isTemplateBlockingAt(m.cfg.Enabled, cp, now) || isTemplateRandomMACActiveAt(m.cfg.Enabled, cp, now)
		if cp.BlockingNow {
			activeBlocking++
		}
		cp.AttemptCount = countsByTpl[cp.ID]
		tpls = append(tpls, cp)
	}

	activeDets := m.activeDetectionSnapshotLocked(now.Unix())
	existingIDs := make(map[string]bool, len(m.cfg.Templates))
	for _, t := range m.cfg.Templates {
		existingIDs[t.ID] = true
	}
	missingDefaults := 0
	for _, p := range seedTrafficRuleProfiles(now.Unix()) {
		if !existingIDs[p.ID] {
			missingDefaults++
		}
	}

	recent := m.attempts
	if len(recent) > 400 {
		recent = recent[:400]
	}

	return map[string]any{
		"status":                         "ok",
		"enabled":                        m.cfg.Enabled,
		"https_block_page":               m.cfg.HTTPSBlockPage,
		"ca_ready":                       daypartCA.ready(),
		"templates":                      tpls,
		"active_detections":              activeDets,
		"missing_default_templates":      missingDefaults,
		"attempts":                       recent,
		"attempt_summary":       summaries,
		"device_summary":        devSummaries,
		"total_attempts":        totalAttempts,
		"log_count":             len(m.attempts),
		"max_log_count":         daypartMaxSafeLogs,
		"active_blocking_count": activeBlocking,
		"enabled_count":         enabledCount,
		"protected_devices":     len(protDevSet),
		"blocked_sites":         len(blkSiteSet),
		"block_page_port":       daypartBlockPort,
		"dns_filter_port":       daypartDnsPort,
		"storage_used_bytes":    m.logStorageBytes(),
		"storage_limit_bytes":            daypartMaxLogsBytes,
		"custom_html_limit_bytes":        daypartMaxCustomHTML,
		"default_new_device_profile_ids": m.cfg.DefaultNewDeviceProfileIDs,
		"server_time":                    now.Format("15:04"),
		"server_day":            isoWeekday(now),
		"server_ts":             now.Unix(),
	}
}

func registerDaypartRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	mux.HandleFunc("/daypart-ca.crt", serveDaypartCACert)
	mux.HandleFunc("/api/daypart/ca.crt", serveDaypartCACert)
	mux.HandleFunc("/portal", daypartMgr.handlePortalPage)
	mux.HandleFunc("/portal/login", daypartMgr.handlePortalLogin)
	mux.HandleFunc("/portal/greeting", daypartMgr.handlePortalGreetingAck)
	mux.HandleFunc("/portal/logout", daypartMgr.handlePortalLogout)
	mux.HandleFunc("/api/daypart", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				Action          string           `json:"action"`
				Enabled         bool             `json:"enabled"`
				Disabled        bool             `json:"disabled"`
				PreserveDevices bool             `json:"preserve_devices"`
				ID              string           `json:"id"`
				TemplateID      string           `json:"template_id"`
				TemplateIDs     []string         `json:"template_ids"`
				Domain          string           `json:"domain"`
				MAC             string           `json:"mac"`
				IP              string           `json:"ip"`
				Name            string           `json:"name"`
				Template        *daypartTemplate `json:"template"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil {
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "Invalid JSON payload"})
				return
			}
			nowTS := daypartMgr.now().Unix()
			switch req.Action {
			case "set_enabled":
				daypartMgr.mu.Lock()
				daypartMgr.cfg.Enabled = req.Enabled
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				daypartMgr.syncTrafficProfileEnforcement(true)
				if daypartMgr.hasEnabledTemplates() {
					go daypartMgr.syncNft(true)
				}
			case "set_https_block_page":
				if req.Enabled {
					if err := daypartCA.ensureInitialized(); err != nil {
						writeObsJSON(w, r, map[string]any{"status": "error", "message": "Failed to initialize local CA certificate"})
						return
					}
				}
				daypartMgr.mu.Lock()
				daypartMgr.cfg.HTTPSBlockPage = req.Enabled
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
			case "restore_defaults":
				daypartMgr.mu.Lock()
				existingIDs := make(map[string]int, len(daypartMgr.cfg.Templates))
				for i, t := range daypartMgr.cfg.Templates {
					existingIDs[t.ID] = i
				}
				restored := 0
				for _, p := range seedTrafficRuleProfiles(nowTS) {
					if _, ok := existingIDs[p.ID]; !ok {
						p.Locked = false
						daypartMgr.cfg.Templates = append(daypartMgr.cfg.Templates, p)
						restored++
					}
				}
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				snap := daypartMgr.buildSnapshot()
				snap["restored_count"] = restored
				writeObsJSON(w, r, snap)
				return
			case "clear_detections":
				daypartMgr.mu.Lock()
				if req.ID != "" {
					delete(daypartMgr.detectionBlocks, req.ID)
				} else {
					daypartMgr.detectionBlocks = make(map[string]detectionBlockEntry)
				}
				daypartMgr.saveDetectionBlocksLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
			case "save_template":
				if req.Template == nil {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Missing template"})
					return
				}
				if len(req.Template.CustomHTML) > daypartMaxCustomHTML {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Custom HTML exceeds 12 KB limit"})
					return
				}
				tpl := *req.Template
				normalizeTemplateFields(&tpl)
				if templateBlockHTTPS(tpl) {
					_ = daypartCA.ensureInitialized()
				}
				if tpl.Name == "" {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Enter a template name"})
					return
				}
				if !hasProfileAnyLimit(tpl) {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Enable Full Block, Random MAC Block, Site Detection, Sign-in, Greeting, or add a speed/data limit or website"})
					return
				}
				if !req.PreserveDevices && tpl.Enabled && len(tpl.Devices) == 0 {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Select at least one device before enabling"})
					return
				}
				daypartMgr.mu.Lock()
				foundIdx := -1
				if tpl.ID != "" {
					for i := range daypartMgr.cfg.Templates {
						if daypartMgr.cfg.Templates[i].ID == tpl.ID {
							foundIdx = i
							break
						}
					}
				}
				if foundIdx >= 0 {
					old := daypartMgr.cfg.Templates[foundIdx]
					if req.PreserveDevices {
						tpl.Devices = old.Devices
						tpl.Enabled = old.Enabled
					}
					if tpl.AuthEnabled && strings.TrimSpace(tpl.AuthPassword) == "" {
						tpl.AuthPassword = old.AuthPassword
					}
					tpl.Locked = false
					tpl.CreatedTS = old.CreatedTS
					tpl.UpdatedTS = nowTS
					daypartMgr.cfg.Templates[foundIdx] = tpl
				} else {
					if len(daypartMgr.cfg.Templates) >= daypartMaxTpl {
						daypartMgr.mu.Unlock()
						writeObsJSON(w, r, map[string]any{"status": "error", "message": "Maximum template limit reached"})
						return
					}
					if req.PreserveDevices {
						tpl.Devices = []daypartDevice{}
						tpl.Enabled = false
					}
					tpl.Locked = false
					tpl.ID = fmt.Sprintf("dpt_%d", time.Now().UnixNano())
					tpl.CreatedTS = nowTS
					tpl.UpdatedTS = nowTS
					daypartMgr.cfg.Templates = append(daypartMgr.cfg.Templates, tpl)
				}
				daypartMgr.cfg.Enabled = true
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				daypartMgr.syncTrafficProfileEnforcement(true)
				go daypartMgr.syncNft(true)
			case "assign_device":
				mac := sanitizeMAC(req.MAC)
				ip := strings.TrimSpace(req.IP)
				if p := net.ParseIP(ip); p != nil {
					ip = p.String()
				} else {
					ip = ""
				}
				if mac == "" && ip == "" {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Missing device IP or MAC"})
					return
				}
				if isRouterSelfIPOrMAC(ip, mac) {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Cannot apply a profile to the router itself"})
					return
				}
				nm := strings.TrimSpace(req.Name)
				if len(nm) > 64 {
					nm = nm[:64]
				}
				if nm == "" {
					if ip != "" {
						nm = ip
					} else {
						nm = mac
					}
				}
				daypartMgr.mu.Lock()
				for i := range daypartMgr.cfg.Templates {
					if daypartMgr.cfg.Templates[i].ID == req.ID {
						devs := daypartMgr.cfg.Templates[i].Devices
						found := false
						for j := range devs {
							if (mac != "" && devs[j].MAC == mac) || (ip != "" && devs[j].IP == ip) {
								devs[j].Disabled = false
								if ip != "" {
									devs[j].IP = ip
								}
								if mac != "" {
									devs[j].MAC = mac
								}
								if nm != "" {
									devs[j].Name = nm
								}
								found = true
								break
							}
						}
						if !found {
							if len(devs) >= daypartMaxDevices {
								daypartMgr.mu.Unlock()
								writeObsJSON(w, r, map[string]any{"status": "error", "message": "Maximum device limit reached for this profile"})
								return
							}
							devs = append(devs, daypartDevice{MAC: mac, IP: ip, Name: nm, Disabled: false})
						}
						daypartMgr.cfg.Templates[i].Devices = devs
						daypartMgr.cfg.Templates[i].Enabled = true
						daypartMgr.cfg.Templates[i].UpdatedTS = nowTS
						break
					}
				}
				daypartMgr.cfg.Enabled = true
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				daypartMgr.syncTrafficProfileEnforcement(true)
				go daypartMgr.syncNft(true)
				flushConntrackForIP(ip)
			case "toggle_device":
				mac := sanitizeMAC(req.MAC)
				ip := strings.TrimSpace(req.IP)
				if p := net.ParseIP(ip); p != nil {
					ip = p.String()
				} else {
					ip = ""
				}
				daypartMgr.mu.Lock()
				for i := range daypartMgr.cfg.Templates {
					if daypartMgr.cfg.Templates[i].ID == req.ID {
						devs := daypartMgr.cfg.Templates[i].Devices
						for j := range devs {
							if (mac != "" && devs[j].MAC == mac) || (ip != "" && devs[j].IP == ip) {
								devs[j].Disabled = req.Disabled
								daypartMgr.cfg.Templates[i].UpdatedTS = nowTS
								break
							}
						}
						daypartMgr.cfg.Templates[i].Devices = devs
						daypartMgr.cfg.Templates[i].Enabled = len(devs) > 0
						break
					}
				}
				daypartMgr.cfg.Enabled = true
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				daypartMgr.syncTrafficProfileEnforcement(true)
				go daypartMgr.syncNft(true)
			case "remove_device":
				mac := sanitizeMAC(req.MAC)
				ip := strings.TrimSpace(req.IP)
				if p := net.ParseIP(ip); p != nil {
					ip = p.String()
				} else {
					ip = ""
				}
				daypartMgr.mu.Lock()
				for i := range daypartMgr.cfg.Templates {
					if daypartMgr.cfg.Templates[i].ID == req.ID {
						kept := make([]daypartDevice, 0, len(daypartMgr.cfg.Templates[i].Devices))
						for _, dv := range daypartMgr.cfg.Templates[i].Devices {
							match := (mac != "" && dv.MAC == mac) || (ip != "" && dv.IP == ip)
							if !match {
								kept = append(kept, dv)
							}
						}
						daypartMgr.cfg.Templates[i].Devices = kept
						daypartMgr.cfg.Templates[i].Enabled = len(kept) > 0
						daypartMgr.cfg.Templates[i].UpdatedTS = nowTS
						break
					}
				}
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				daypartMgr.syncTrafficProfileEnforcement(true)
				go daypartMgr.syncNft(true)
			case "toggle_template":
				daypartMgr.mu.Lock()
				for i := range daypartMgr.cfg.Templates {
					if daypartMgr.cfg.Templates[i].ID == req.ID {
						tCur := daypartMgr.cfg.Templates[i]
						if req.Enabled && len(tCur.Devices) == 0 {
							daypartMgr.mu.Unlock()
							writeObsJSON(w, r, map[string]any{"status": "error", "message": "Assign this profile to at least one device in Device Manager first"})
							return
						}
						daypartMgr.cfg.Templates[i].Enabled = req.Enabled
						daypartMgr.cfg.Templates[i].UpdatedTS = nowTS
						break
					}
				}
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				daypartMgr.syncTrafficProfileEnforcement(true)
				if daypartMgr.hasEnabledTemplates() {
					go daypartMgr.syncNft(true)
				}
			case "set_default_profiles":
				daypartMgr.mu.Lock()
				validIDs := make(map[string]bool, len(daypartMgr.cfg.Templates))
				for _, t := range daypartMgr.cfg.Templates {
					validIDs[t.ID] = true
				}
				seen := make(map[string]bool)
				clean := make([]string, 0, len(req.TemplateIDs))
				for _, id := range req.TemplateIDs {
					id = strings.TrimSpace(id)
					if id != "" && validIDs[id] && !seen[id] {
						seen[id] = true
						clean = append(clean, id)
					}
				}
				daypartMgr.cfg.DefaultNewDeviceProfileIDs = clean
				if !daypartMgr.cfg.KnownDevicesSeeded {
					daypartMgr.seedKnownDevicesLocked()
					daypartMgr.cfg.KnownDevicesSeeded = true
				}
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
			case "delete_template":
				daypartMgr.mu.Lock()
				filtered := make([]daypartTemplate, 0, len(daypartMgr.cfg.Templates))
				for _, t := range daypartMgr.cfg.Templates {
					if t.ID != req.ID {
						filtered = append(filtered, t)
					}
				}
				daypartMgr.cfg.Templates = filtered
				keptDef := make([]string, 0, len(daypartMgr.cfg.DefaultNewDeviceProfileIDs))
				for _, id := range daypartMgr.cfg.DefaultNewDeviceProfileIDs {
					if id != req.ID {
						keptDef = append(keptDef, id)
					}
				}
				daypartMgr.cfg.DefaultNewDeviceProfileIDs = keptDef
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
				daypartMgr.syncTrafficProfileEnforcement(true)
				if daypartMgr.hasEnabledTemplates() {
					go daypartMgr.syncNft(true)
				}
			case "add_domain":
				dom := sanitizeDomain(req.Domain)
				if dom == "" {
					writeObsJSON(w, r, map[string]any{"status": "error", "message": "Enter a valid website domain"})
					return
				}
				daypartMgr.mu.Lock()
				for i := range daypartMgr.cfg.Templates {
					if daypartMgr.cfg.Templates[i].ID == req.ID {
						already := false
						for _, d := range daypartMgr.cfg.Templates[i].Domains {
							if d == dom {
								already = true
								break
							}
						}
						if !already && len(daypartMgr.cfg.Templates[i].Domains) >= daypartMaxDomains {
							daypartMgr.mu.Unlock()
							writeObsJSON(w, r, map[string]any{"status": "error", "message": fmt.Sprintf("Maximum domain limit (%d) reached", daypartMaxDomains)})
							return
						}
						if !already {
							daypartMgr.cfg.Templates[i].Domains = append(daypartMgr.cfg.Templates[i].Domains, dom)
							sort.Strings(daypartMgr.cfg.Templates[i].Domains)
							daypartMgr.cfg.Templates[i].UpdatedTS = nowTS
						}
						break
					}
				}
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				go daypartMgr.syncNft(true)
			case "remove_domain":
				dom := sanitizeDomain(req.Domain)
				daypartMgr.mu.Lock()
				for i := range daypartMgr.cfg.Templates {
					if daypartMgr.cfg.Templates[i].ID == req.ID {
						daypartMgr.cfg.Templates[i].Domains = removeStr(daypartMgr.cfg.Templates[i].Domains, dom)
						daypartMgr.cfg.Templates[i].UpdatedTS = nowTS
						break
					}
				}
				daypartMgr.saveConfigLocked()
				daypartMgr.mu.Unlock()
				daypartMgr.syncNftNow(true)
			case "clear_logs":
				daypartMgr.mu.Lock()
				if req.TemplateID != "" {
					kept := make([]daypartAttempt, 0, len(daypartMgr.attempts))
					for _, a := range daypartMgr.attempts {
						if a.TemplateID != req.TemplateID {
							kept = append(kept, a)
						}
					}
					daypartMgr.attempts = kept
				} else {
					daypartMgr.attempts = []daypartAttempt{}
				}
				daypartMgr.saveLogsLocked(true)
				daypartMgr.mu.Unlock()
			default:
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "Unknown action"})
				return
			}
		}
		writeObsJSON(w, r, daypartMgr.buildSnapshot())
	})
}

func init() {
	// Ensure package uses strconv cleanly only when referenced by other helpers.
	_ = strconv.Itoa
}
