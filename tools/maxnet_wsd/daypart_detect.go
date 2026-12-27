// MAXNET Router OS — daypart_detect
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"os"
	"os/exec"
	"sort"
	"strings"
	"time"
)

const daypartDetectStatePath = "/tmp/maxnet_daypart_detect.json"

type detectionBlockEntry struct {
	Key           string `json:"key"`
	MAC           string `json:"mac"`
	IP            string `json:"ip"`
	Name          string `json:"name"`
	TemplateID    string `json:"template_id"`
	TemplateName  string `json:"template_name"`
	Domain        string `json:"domain,omitempty"` // empty when Action == "block_internet"
	Action        string `json:"action"`           // "block_site" | "block_internet"
	CustomMessage string `json:"custom_message,omitempty"`
	BlockHTTPS    bool   `json:"block_https"`
	TriggeredTS   int64  `json:"triggered_ts"`
	ExpiresTS     int64  `json:"expires_ts"` // 0 = until manually cleared
	RemainingSec  int64  `json:"remaining_sec,omitempty"`
}

func boolPtr(b bool) *bool { return &b }

func templateBlockHTTPS(t daypartTemplate) bool {
	if t.BlockHTTPS == nil {
		return true
	}
	return *t.BlockHTTPS
}

func sanitizeDetectionAction(s string) string {
	switch strings.TrimSpace(strings.ToLower(s)) {
	case "block_site", "block_internet", "alert_only":
		return strings.TrimSpace(strings.ToLower(s))
	default:
		return "alert_only"
	}
}

// isInvalidOrRandomMAC returns true for malformed, all-zero, broadcast, multicast,
// or locally-administered (randomized/private Wi-Fi) MAC addresses.
// Empty MAC returns false so IP-only records lacking L2 info are not falsely blocked.
func isInvalidOrRandomMAC(rawMAC string) bool {
	s := strings.TrimSpace(rawMAC)
	if s == "" {
		return false
	}
	hw, err := net.ParseMAC(s)
	if err != nil || len(hw) != 6 {
		return true
	}
	allZero := true
	allFF := true
	for _, b := range hw {
		if b != 0x00 {
			allZero = false
		}
		if b != 0xFF {
			allFF = false
		}
	}
	if allZero || allFF {
		return true
	}
	// Bit 0 = multicast/group address, Bit 1 = locally administered (randomized/private MAC).
	if (hw[0]&0x01) != 0 || (hw[0]&0x02) != 0 {
		return true
	}
	return false
}

func (m *daypartManager) loadMeshPeerMACsLocked(nowS int64) {
	if m.meshPeerMACsFn != nil {
		return
	}
	if nowS-m.meshPeerMACsTS < 30 && m.meshPeerMACs != nil {
		return
	}
	m.meshPeerMACsTS = nowS
	macs := make(map[string]bool)
	if raw, err := os.ReadFile("/tmp/maxnet_mesh_peers_cache.json"); err == nil && len(raw) > 0 {
		var cache struct {
			Devices []struct {
				MAC string `json:"mac"`
			} `json:"devices"`
		}
		if json.Unmarshal(raw, &cache) == nil {
			for _, dv := range cache.Devices {
				if cm := sanitizeMAC(dv.MAC); cm != "" {
					macs[cm] = true
				}
			}
		}
	}
	m.meshPeerMACs = macs
}

func (m *daypartManager) isMeshPeerMACLocked(mac string) bool {
	cm := sanitizeMAC(mac)
	if cm == "" {
		return false
	}
	if m.meshPeerMACsFn != nil {
		return m.meshPeerMACsFn(cm)
	}
	if m.meshPeerMACs == nil {
		m.loadMeshPeerMACsLocked(m.now().Unix())
	}
	return m.meshPeerMACs[cm]
}

// isTemplateWindowActive checks only masterEnabled, t.Enabled, and schedule window.
func isTemplateWindowActive(masterEnabled bool, t daypartTemplate, now time.Time) bool {
	if !masterEnabled || !t.Enabled {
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

func isTemplateRandomMACActiveAt(masterEnabled bool, t daypartTemplate, now time.Time) bool {
	if !t.BlockRandomMAC || (!t.BlockInternet && len(t.Domains) == 0) || len(t.Devices) == 0 {
		return false
	}
	return isTemplateWindowActive(masterEnabled, t, now)
}

func isTemplateDetectionActiveAt(masterEnabled bool, t daypartTemplate, now time.Time) bool {
	if !t.DetectionEnabled || len(t.DetectionDomains) == 0 || len(t.Devices) == 0 {
		return false
	}
	return isTemplateWindowActive(masterEnabled, t, now)
}

func (m *daypartManager) domainMatchesList(dom string, list []string) bool {
	d := sanitizeDomain(dom)
	if d == "" || len(list) == 0 {
		return false
	}
	for _, td := range list {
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

func (m *daypartManager) isExcludedFromAutoMACBlockLocked(ip, mac string) bool {
	if isRouterSelfIPOrMAC(ip, mac) {
		return true
	}
	cm := sanitizeMAC(mac)
	if cm != "" && (m.sharedMACs[cm] || m.isMeshPeerMACLocked(cm)) {
		return true
	}
	return false
}

func (m *daypartManager) resolveClientMetaLocked(srcIP, srcMAC string) (ip, mac, name string) {
	ip = strings.TrimSpace(srcIP)
	mac = sanitizeMAC(srcMAC)
	if p := net.ParseIP(ip); p != nil {
		ip = p.String()
	}
	if ne, ok := m.neighCache[ip]; ok {
		if mac == "" && !m.sharedMACs[ne.mac] {
			mac = sanitizeMAC(ne.mac)
		}
		if ne.name != "" {
			name = ne.name
		}
	}
	if mac == "" && ip != "" {
		if m6, ok := m.ip6ToMAC[ip]; ok {
			mac = sanitizeMAC(m6)
		}
	}
	if name == "" {
		if ip != "" {
			name = ip
		} else {
			name = mac
		}
	}
	return ip, mac, name
}

func (m *daypartManager) loadDetectionBlocks() {
	if m.configPath != "/etc/maxnet_daypart.json" && m.configPath != "" {
		return
	}
	raw, err := os.ReadFile(daypartDetectStatePath)
	if err != nil || len(raw) == 0 {
		return
	}
	var list []detectionBlockEntry
	if json.Unmarshal(raw, &list) != nil {
		return
	}
	nowS := m.now().Unix()
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.detectionBlocks == nil {
		m.detectionBlocks = make(map[string]detectionBlockEntry)
	}
	for _, e := range list {
		if e.Key == "" || (e.ExpiresTS > 0 && nowS >= e.ExpiresTS) {
			continue
		}
		m.detectionBlocks[e.Key] = e
	}
}

func (m *daypartManager) saveDetectionBlocksLocked() {
	if m.configPath != "/etc/maxnet_daypart.json" && m.configPath != "" {
		return
	}
	list := make([]detectionBlockEntry, 0, len(m.detectionBlocks))
	for _, e := range m.detectionBlocks {
		list = append(list, e)
	}
	if b, err := json.Marshal(list); err == nil {
		tmp := daypartDetectStatePath + ".tmp"
		if os.WriteFile(tmp, b, 0600) == nil {
			_ = os.Rename(tmp, daypartDetectStatePath)
		}
	}
}

func (m *daypartManager) pruneDetectionBlocksLocked(nowS int64) bool {
	if len(m.detectionBlocks) == 0 {
		return false
	}
	changed := false
	for k, e := range m.detectionBlocks {
		if e.ExpiresTS > 0 && nowS >= e.ExpiresTS {
			delete(m.detectionBlocks, k)
			changed = true
		}
	}
	if changed {
		m.saveDetectionBlocksLocked()
	}
	return changed
}

func (m *daypartManager) activeDetectionSnapshotLocked(nowS int64) []detectionBlockEntry {
	if len(m.detectionBlocks) == 0 {
		return []detectionBlockEntry{}
	}
	out := make([]detectionBlockEntry, 0, len(m.detectionBlocks))
	for _, e := range m.detectionBlocks {
		if e.ExpiresTS > 0 && nowS >= e.ExpiresTS {
			continue
		}
		cp := e
		if cp.ExpiresTS > 0 {
			cp.RemainingSec = cp.ExpiresTS - nowS
		}
		out = append(out, cp)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].TriggeredTS > out[j].TriggeredTS })
	return out
}

func (m *daypartManager) matchActiveDetectionLocked(srcIP, srcMAC, cleanDom string, nowS int64) (detectionBlockEntry, bool) {
	if len(m.detectionBlocks) == 0 {
		return detectionBlockEntry{}, false
	}
	ip, mac, _ := m.resolveClientMetaLocked(srcIP, srcMAC)
	for _, e := range m.detectionBlocks {
		if e.ExpiresTS > 0 && nowS >= e.ExpiresTS {
			continue
		}
		devMatch := (mac != "" && e.MAC != "" && mac == e.MAC) || (ip != "" && e.IP != "" && ip == e.IP && (mac == "" || e.MAC == "" || mac == e.MAC))
		if !devMatch {
			continue
		}
		if e.Action == "block_internet" {
			return e, true
		}
		if cleanDom != "" && e.Domain != "" && m.domainMatchesList(cleanDom, []string{e.Domain}) {
			return e, true
		}
	}
	return detectionBlockEntry{}, false
}

func (m *daypartManager) detectionEntryToTemplate(e detectionBlockEntry) daypartTemplate {
	msg := strings.TrimSpace(e.CustomMessage)
	if msg == "" {
		if e.Action == "block_internet" {
			msg = fmt.Sprintf("Device temporarily blocked after opening %s.", e.Domain)
		} else {
			msg = fmt.Sprintf("Website %s temporarily blocked by Site Detection.", e.Domain)
		}
	}
	return daypartTemplate{
		ID:            e.TemplateID,
		Name:          e.TemplateName + " (Detected)",
		Enabled:       true,
		BlockInternet: e.Action == "block_internet",
		BlockHTTPS:    boolPtr(e.BlockHTTPS),
		AllDay:        true,
		Days:          []int{1, 2, 3, 4, 5, 6, 7},
		CustomMessage: msg,
	}
}

var conntrackFlushSem = make(chan struct{}, 2)

func flushConntrackForIP(ip string) {
	p := net.ParseIP(strings.TrimSpace(ip))
	if p == nil || p.IsLoopback() || p.IsUnspecified() {
		return
	}
	bin, err := exec.LookPath("conntrack")
	if err != nil {
		return
	}
	select {
	case conntrackFlushSem <- struct{}{}:
		go func(target string) {
			defer func() { <-conntrackFlushSem }()
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			_ = exec.CommandContext(ctx, bin, "-D", "-s", target).Run()
			_ = exec.CommandContext(ctx, bin, "-D", "-d", target).Run()
		}(p.String())
	default:
	}
}

// checkAndTriggerDetection inspects a DNS/HTTP/HTTPS domain hit against Site Detection templates.
// When matched, it records an Attempt, applies any temporary block action, and emits an alert.
func (m *daypartManager) checkAndTriggerDetection(srcIP, dom, proto string) bool {
	cleanDom := sanitizeDomain(dom)
	if cleanDom == "" || srcIP == "" {
		return false
	}
	now := m.now()
	nowS := now.Unix()

	m.mu.RLock()
	anyDetect := false
	if m.cfg.Enabled {
		for _, t := range m.cfg.Templates {
			if isTemplateDetectionActiveAt(m.cfg.Enabled, t, now) {
				anyDetect = true
				break
			}
		}
	}
	m.mu.RUnlock()
	if !anyDetect {
		return false
	}

	type trigInfo struct {
		tpl     daypartTemplate
		devName string
		ip      string
		proto   string
		action  string
		durMin  int
		doSync  bool
	}
	var trigs []trigInfo

	m.mu.Lock()
	if !m.cfg.Enabled {
		m.mu.Unlock()
		return false
	}
	ip, mac, devName := m.resolveClientMetaLocked(srcIP, "")
	if isRouterSelfIPOrMAC(ip, mac) {
		m.mu.Unlock()
		return false
	}
	if m.detectionBlocks == nil {
		m.detectionBlocks = make(map[string]detectionBlockEntry)
	}
	devKey := mac
	if devKey == "" {
		devKey = ip
	}
	changedDet := false
	for _, t := range m.cfg.Templates {
		if !isTemplateDetectionActiveAt(m.cfg.Enabled, t, now) {
			continue
		}
		if !m.domainMatchesList(cleanDom, t.DetectionDomains) {
			continue
		}
		if len(t.Devices) == 0 {
			continue
		}
		ok, dv := m.deviceMatchesTemplateLocked(ip, mac, t)
		if !ok {
			continue
		}
		if t.BlockRandomMAC && (!isInvalidOrRandomMAC(mac) || m.isExcludedFromAutoMACBlockLocked(ip, mac)) {
			continue
		}
		matchedDev := dv
		if dv.Name != "" {
			devName = dv.Name
		}
		action := sanitizeDetectionAction(t.DetectionAction)
		m.recordAttemptLocked(t, matchedDev, ip, cleanDom, strings.ToLower(proto), nowS)
		m.saveLogsLocked(false)
		doSync := false
		if (action == "block_site" || action == "block_internet") && devKey != "" {
			key := devKey + "|" + cleanDom
			domField := cleanDom
			if action == "block_internet" {
				key = devKey + "|*"
				domField = ""
			}
			exp := int64(0)
			if t.DetectionDurationMin > 0 {
				exp = nowS + int64(t.DetectionDurationMin)*60
			}
			if prev, exists := m.detectionBlocks[key]; !exists || (prev.ExpiresTS > 0 && nowS >= prev.ExpiresTS) {
				m.detectionBlocks[key] = detectionBlockEntry{
					Key:           key,
					MAC:           mac,
					IP:            ip,
					Name:          devName,
					TemplateID:    t.ID,
					TemplateName:  t.Name,
					Domain:        domField,
					Action:        action,
					CustomMessage: t.CustomMessage,
					BlockHTTPS:    templateBlockHTTPS(t),
					TriggeredTS:   nowS,
					ExpiresTS:     exp,
				}
				changedDet = true
				doSync = true
			}
		}
		trigs = append(trigs, trigInfo{
			tpl:     t,
			devName: devName,
			ip:      ip,
			proto:   strings.ToUpper(proto),
			action:  action,
			durMin:  t.DetectionDurationMin,
			doSync:  doSync,
		})
	}
	if changedDet {
		m.saveDetectionBlocksLocked()
	}
	m.mu.Unlock()

	if len(trigs) == 0 {
		return false
	}
	needSync := false
	for _, tr := range trigs {
		alertTpl := tr.tpl
		durTxt := "until cleared"
		if tr.durMin > 0 {
			durTxt = fmt.Sprintf("%dm", tr.durMin)
		}
		switch tr.action {
		case "block_internet":
			alertTpl.Name = fmt.Sprintf("%s (Detected → Block Internet %s)", tr.tpl.Name, durTxt)
		case "block_site":
			alertTpl.Name = fmt.Sprintf("%s (Detected → Block Site %s)", tr.tpl.Name, durTxt)
		default:
			alertTpl.Name = fmt.Sprintf("%s (Site Detected)", tr.tpl.Name)
		}
		m.emitBlockAlertAsync(alertTpl, tr.devName, tr.ip, cleanDom, tr.proto)
		if tr.doSync {
			needSync = true
		}
	}
	if needSync {
		m.syncNftNow(true)
		go m.syncNft(true)
		flushConntrackForIP(ip)
	}
	return true
}

func (m *daypartManager) hasActiveDetections() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	nowS := m.now().Unix()
	for _, e := range m.detectionBlocks {
		if e.ExpiresTS == 0 || nowS < e.ExpiresTS {
			return true
		}
	}
	return false
}

func (m *daypartManager) hasAnyActiveDetectionRule() bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if !m.cfg.Enabled {
		return false
	}
	now := m.now()
	for _, t := range m.cfg.Templates {
		if isTemplateDetectionActiveAt(m.cfg.Enabled, t, now) || isTemplateRandomMACActiveAt(m.cfg.Enabled, t, now) {
			return true
		}
	}
	return false
}
