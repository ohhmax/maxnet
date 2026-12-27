// MAXNET Router OS — device_inspect
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"context"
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
	"time"
)

const (
	devicePortCacheTTL      = 45 * time.Second
	deviceBlockMsgFilePath  = "/etc/maxnet_device_block_msgs.json"
	deviceNetSchedFilePath  = "/etc/maxnet_device_net_sched.json"
	deviceClientBlocksBin   = "/usr/bin/maxnet-client-blocks"
)

type deviceNetSchedule struct {
	Enabled        bool   `json:"enabled"`
	Mode           string `json:"mode"` // "always" | "schedule" | "until"
	Days           []int  `json:"days,omitempty"`
	StartTime      string `json:"start_time,omitempty"`
	EndTime        string `json:"end_time,omitempty"`
	UntilTS        int64  `json:"until_ts,omitempty"`
	IP             string `json:"ip,omitempty"`
	MAC            string `json:"mac,omitempty"`
	Name           string `json:"name,omitempty"`
	AppliedBlocked bool   `json:"applied_blocked,omitempty"`
	UpdatedTS      int64  `json:"updated_ts,omitempty"`
}

type portProbeDef struct {
	Port    int
	Service string
	IsWeb   bool
	Scheme  string
}

var commonLANPorts = []portProbeDef{
	{21, "FTP", false, ""},
	{22, "SSH", false, ""},
	{23, "Telnet", false, ""},
	{53, "DNS", false, ""},
	{80, "HTTP", true, "http"},
	{443, "HTTPS", true, "https"},
	{445, "SMB", false, ""},
	{554, "RTSP", false, ""},
	{1883, "MQTT", false, ""},
	{3000, "Web App", true, "http"},
	{3389, "RDP", false, ""},
	{5000, "Web UI", true, "http"},
	{5900, "VNC", false, ""},
	{7681, "Web Terminal", true, "http"},
	{8000, "HTTP Alt", true, "http"},
	{8080, "HTTP Proxy", true, "http"},
	{8081, "HTTP Alt", true, "http"},
	{8443, "HTTPS Alt", true, "https"},
	{8888, "Web UI", true, "http"},
	{9000, "Web UI", true, "http"},
	{9090, "Web Console", true, "http"},
}

type openPortEntry struct {
	Port    int    `json:"port"`
	Service string `json:"service"`
	IsWeb   bool   `json:"is_web"`
	Scheme  string `json:"scheme,omitempty"`
	URL     string `json:"url,omitempty"`
}

type portScanCacheEntry struct {
	TS    time.Time
	Ports []openPortEntry
}

var (
	portScanMu    sync.RWMutex
	portScanCache = make(map[string]portScanCacheEntry)

	devMsgMu    sync.RWMutex
	devMsgCache map[string]string
	devMsgLoad  bool

	devSchedMu    sync.Mutex
	devSchedCache map[string]*deviceNetSchedule
	devSchedLoad  bool
)

func loadDeviceNetSchedsLocked() {
	if devSchedLoad {
		return
	}
	devSchedLoad = true
	devSchedCache = make(map[string]*deviceNetSchedule)
	raw, err := os.ReadFile(deviceNetSchedFilePath)
	if err != nil || len(raw) == 0 {
		return
	}
	var m map[string]*deviceNetSchedule
	if err := json.Unmarshal(raw, &m); err == nil && m != nil {
		devSchedCache = m
	}
}

func saveDeviceNetSchedsLocked() error {
	b, err := json.MarshalIndent(devSchedCache, "", "  ")
	if err != nil {
		return err
	}
	tmp := deviceNetSchedFilePath + ".tmp"
	if err := os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, deviceNetSchedFilePath)
}

func isNetScheduleBlockingAt(s *deviceNetSchedule, now time.Time) (shouldBlock bool, expired bool) {
	if s == nil || !s.Enabled {
		return false, false
	}
	switch s.Mode {
	case "until":
		if s.UntilTS > 0 && now.Unix() >= s.UntilTS {
			return false, true
		}
		return true, false
	case "schedule":
		if len(s.Days) > 0 {
			isoDay := int(now.Weekday())
			if isoDay == 0 {
				isoDay = 7
			}
			ok := false
			for _, d := range s.Days {
				if d == isoDay {
					ok = true
					break
				}
			}
			if !ok {
				return false, false
			}
		}
		st, ok1 := parseHHMMMinutes(s.StartTime)
		et, ok2 := parseHHMMMinutes(s.EndTime)
		if !ok1 || !ok2 || st == et {
			return true, false
		}
		cur := now.Hour()*60 + now.Minute()
		if st < et {
			return cur >= st && cur < et, false
		}
		return cur >= st || cur < et, false
	default:
		return true, false
	}
}

func isRouterSelfIPOrMAC(ipStr, macStr string) bool {
	if ipStr == "127.0.0.1" {
		return true
	}
	ifaces, err := net.Interfaces()
	if err != nil {
		return false
	}
	for _, iface := range ifaces {
		if macStr != "" && iface.HardwareAddr.String() != "" && strings.EqualFold(iface.HardwareAddr.String(), macStr) {
			return true
		}
		if ipStr != "" {
			if addrs, err := iface.Addrs(); err == nil {
				for _, a := range addrs {
					if ipn, ok := a.(*net.IPNet); ok && ipn.IP.String() == ipStr {
						return true
					}
				}
			}
		}
	}
	return false
}

func runClientBlockAction(action, ipStr, macStr, name string) error {
	if isRouterSelfIPOrMAC(ipStr, macStr) {
		return fmt.Errorf("cannot modify gateway block state")
	}
	if _, err := os.Stat(deviceClientBlocksBin); err != nil {
		return err
	}
	cleanName := strings.TrimSpace(name)
	for strings.HasPrefix(cleanName, "-") {
		cleanName = strings.TrimSpace(strings.TrimPrefix(cleanName, "-"))
	}
	if cleanName == "" {
		cleanName = "Device"
	}
	if len(cleanName) > 64 {
		cleanName = cleanName[:64]
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, deviceClientBlocksBin, action, ipStr, macStr, cleanName)
	return cmd.Run()
}

func evaluateDeviceNetSchedules(now time.Time) {
	type pendingOp struct {
		key    string
		action string
		ip     string
		mac    string
		name   string
	}
	var ops []pendingOp
	changed := false
	devSchedMu.Lock()
	loadDeviceNetSchedsLocked()
	for k, s := range devSchedCache {
		if s == nil || !s.Enabled {
			continue
		}
		shouldBlock, expired := isNetScheduleBlockingAt(s, now)
		if expired {
			s.Enabled = false
			if s.AppliedBlocked {
				ops = append(ops, pendingOp{key: k, action: "unblock", ip: s.IP, mac: s.MAC, name: s.Name})
				s.AppliedBlocked = false
			}
			changed = true
			continue
		}
		if shouldBlock && !s.AppliedBlocked {
			ops = append(ops, pendingOp{key: k, action: "block", ip: s.IP, mac: s.MAC, name: s.Name})
			s.AppliedBlocked = true
			changed = true
		} else if !shouldBlock && s.AppliedBlocked {
			ops = append(ops, pendingOp{key: k, action: "unblock", ip: s.IP, mac: s.MAC, name: s.Name})
			s.AppliedBlocked = false
			changed = true
		}
	}
	if changed {
		_ = saveDeviceNetSchedsLocked()
	}
	devSchedMu.Unlock()

	for _, op := range ops {
		if err := runClientBlockAction(op.action, op.ip, op.mac, op.name); err != nil {
			devSchedMu.Lock()
			if cur, ok := devSchedCache[op.key]; ok && cur != nil {
				cur.AppliedBlocked = (op.action == "unblock")
			}
			devSchedMu.Unlock()
		}
	}
}

func startDeviceNetScheduleLoop() {
	go func() {
		evaluateDeviceNetSchedules(time.Now())
		t := time.NewTicker(30 * time.Second)
		defer t.Stop()
		for now := range t.C {
			evaluateDeviceNetSchedules(now)
		}
	}()
}

func isAllowedLANScanIP(ipStr string) (net.IP, bool) {
	ip := net.ParseIP(strings.TrimSpace(ipStr))
	if ip == nil {
		return nil, false
	}
	v4 := ip.To4()
	if v4 == nil || v4.IsLoopback() || v4.IsMulticast() || v4.IsUnspecified() || v4.IsLinkLocalUnicast() {
		return nil, false
	}
	// Restrict strictly to RFC1918 private LAN space to avoid SSRF against public hosts.
	if v4[0] == 10 || (v4[0] == 172 && v4[1] >= 16 && v4[1] <= 31) || (v4[0] == 192 && v4[1] == 168) {
		return v4, true
	}
	return nil, false
}

func scanDeviceOpenPorts(ipStr string, force bool) (ports []openPortEntry, cached bool, scannedAt int64) {
	now := time.Now()
	if !force {
		portScanMu.RLock()
		ent, ok := portScanCache[ipStr]
		portScanMu.RUnlock()
		if ok && now.Sub(ent.TS) < devicePortCacheTTL {
			return ent.Ports, true, ent.TS.Unix()
		}
	}

	results := make([]openPortEntry, 0, 8)
	var resMu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 8)
	dialer := &net.Dialer{Timeout: 240 * time.Millisecond}

	for _, def := range commonLANPorts {
		wg.Add(1)
		go func(d portProbeDef) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			conn, err := dialer.Dial("tcp4", net.JoinHostPort(ipStr, strconv.Itoa(d.Port)))
			if err != nil {
				return
			}
			_ = conn.Close()
			entry := openPortEntry{
				Port:    d.Port,
				Service: d.Service,
				IsWeb:   d.IsWeb,
				Scheme:  d.Scheme,
			}
			if d.IsWeb {
				if (d.Scheme == "http" && d.Port == 80) || (d.Scheme == "https" && d.Port == 443) {
					entry.URL = fmt.Sprintf("%s://%s/", d.Scheme, ipStr)
				} else {
					entry.URL = fmt.Sprintf("%s://%s:%d/", d.Scheme, ipStr, d.Port)
				}
			}
			resMu.Lock()
			results = append(results, entry)
			resMu.Unlock()
		}(def)
	}
	wg.Wait()
	sort.Slice(results, func(i, j int) bool { return results[i].Port < results[j].Port })

	portScanMu.Lock()
	if len(portScanCache) > 128 {
		for k, v := range portScanCache {
			if now.Sub(v.TS) > 5*time.Minute {
				delete(portScanCache, k)
			}
		}
	}
	portScanCache[ipStr] = portScanCacheEntry{TS: now, Ports: results}
	portScanMu.Unlock()
	return results, false, now.Unix()
}

func loadDeviceBlockMsgsLocked() {
	if devMsgLoad {
		return
	}
	devMsgLoad = true
	devMsgCache = make(map[string]string)
	raw, err := os.ReadFile(deviceBlockMsgFilePath)
	if err != nil || len(raw) == 0 {
		return
	}
	var m map[string]string
	if err := json.Unmarshal(raw, &m); err == nil && m != nil {
		devMsgCache = m
	}
}

func saveDeviceBlockMsgsLocked() error {
	b, err := json.MarshalIndent(devMsgCache, "", "  ")
	if err != nil {
		return err
	}
	tmp := deviceBlockMsgFilePath + ".tmp"
	if err := os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, deviceBlockMsgFilePath)
}

func deviceMsgKey(mac, ip string) string {
	if m := sanitizeMAC(mac); m != "" {
		return "mac:" + m
	}
	if _, ok := isAllowedLANScanIP(ip); ok {
		return "ip:" + strings.TrimSpace(ip)
	}
	return ""
}

func getDeviceBlockMsg(mac, ip string) string {
	devMsgMu.RLock()
	loaded := devMsgLoad
	devMsgMu.RUnlock()
	if !loaded {
		devMsgMu.Lock()
		loadDeviceBlockMsgsLocked()
		devMsgMu.Unlock()
	}
	devMsgMu.RLock()
	defer devMsgMu.RUnlock()
	if m := sanitizeMAC(mac); m != "" {
		if msg := strings.TrimSpace(devMsgCache["mac:"+m]); msg != "" {
			return msg
		}
	}
	if ip = strings.TrimSpace(ip); ip != "" {
		if msg := strings.TrimSpace(devMsgCache["ip:"+ip]); msg != "" {
			return msg
		}
	}
	return ""
}

func registerDeviceInspectRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	devMsgMu.Lock()
	loadDeviceBlockMsgsLocked()
	devMsgMu.Unlock()
	registerDeviceQuotaRoutes(mux)
	mux.HandleFunc("/api/device-ports", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		ipStr := strings.TrimSpace(r.URL.Query().Get("ip"))
		v4, ok := isAllowedLANScanIP(ipStr)
		if !ok {
			w.WriteHeader(http.StatusBadRequest)
			writeObsJSON(w, r, map[string]any{"status": "error", "message": "Only LAN IPv4 addresses can be scanned"})
			return
		}
		force := r.URL.Query().Get("refresh") == "1"
		ports, cached, scannedAt := scanDeviceOpenPorts(v4.String(), force)
		writeObsJSON(w, r, map[string]any{
			"status":     "ok",
			"ip":         v4.String(),
			"cached":     cached,
			"scanned_at": scannedAt,
			"ports":      ports,
		})
	})

	mux.HandleFunc("/api/device-block-msg", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				MAC     string `json:"mac"`
				IP      string `json:"ip"`
				Message string `json:"message"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "invalid json"})
				return
			}
			key := deviceMsgKey(req.MAC, req.IP)
			if key == "" {
				w.WriteHeader(http.StatusBadRequest)
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "missing device MAC or LAN IP"})
				return
			}
			msg := strings.TrimSpace(req.Message)
			if len(msg) > 280 {
				msg = msg[:280]
			}
			devMsgMu.Lock()
			loadDeviceBlockMsgsLocked()
			if msg == "" {
				delete(devMsgCache, key)
			} else {
				devMsgCache[key] = msg
			}
			_ = saveDeviceBlockMsgsLocked()
			devMsgMu.Unlock()
			writeObsJSON(w, r, map[string]any{"status": "ok", "message": msg})
			return
		}
		devMsgMu.Lock()
		loadDeviceBlockMsgsLocked()
		devMsgMu.Unlock()
		msg := getDeviceBlockMsg(r.URL.Query().Get("mac"), r.URL.Query().Get("ip"))
		writeObsJSON(w, r, map[string]any{"status": "ok", "message": msg})
	})

	mux.HandleFunc("/api/device-internet-schedule", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				Action    string `json:"action"` // "save" | "clear"
				IP        string `json:"ip"`
				MAC       string `json:"mac"`
				Name      string `json:"name"`
				Enabled   bool   `json:"enabled"`
				Mode      string `json:"mode"` // "always" | "schedule" | "until"
				Days      []int  `json:"days"`
				StartTime string `json:"start_time"`
				EndTime   string `json:"end_time"`
				UntilTS   int64  `json:"until_ts"`
				DurationM int    `json:"duration_min"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "invalid json"})
				return
			}
			mac := sanitizeMAC(req.MAC)
			ip := strings.TrimSpace(req.IP)
			if _, ok := isAllowedLANScanIP(ip); !ok {
				ip = ""
			}
			key := deviceMsgKey(mac, ip)
			if key == "" {
				w.WriteHeader(http.StatusBadRequest)
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "missing device MAC or LAN IP"})
				return
			}
			if isRouterSelfIPOrMAC(ip, mac) {
				w.WriteHeader(http.StatusBadRequest)
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "Gateway cannot be blocked"})
				return
			}
			if req.Action == "clear" || !req.Enabled {
				var wasBlocked bool
				devSchedMu.Lock()
				loadDeviceNetSchedsLocked()
				if old, ok := devSchedCache[key]; ok && old != nil {
					wasBlocked = old.AppliedBlocked
				}
				delete(devSchedCache, key)
				_ = saveDeviceNetSchedsLocked()
				devSchedMu.Unlock()
				if wasBlocked {
					_ = runClientBlockAction("unblock", ip, mac, req.Name)
				}
				writeObsJSON(w, r, map[string]any{"status": "ok", "schedule": nil})
				return
			}
			mode := req.Mode
			if mode != "schedule" && mode != "until" {
				mode = "always"
			}
			untilTS := req.UntilTS
			if mode == "until" && req.DurationM > 0 {
				untilTS = time.Now().Add(time.Duration(req.DurationM) * time.Minute).Unix()
			}
			sched := &deviceNetSchedule{
				Enabled:   true,
				Mode:      mode,
				Days:      sanitizeDays(req.Days),
				StartTime: sanitizeHHMM(req.StartTime),
				EndTime:   sanitizeHHMM(req.EndTime),
				UntilTS:   untilTS,
				IP:        ip,
				MAC:       mac,
				Name:      strings.TrimSpace(req.Name),
				UpdatedTS: time.Now().Unix(),
			}
			devSchedMu.Lock()
			loadDeviceNetSchedsLocked()
			if old, ok := devSchedCache[key]; ok && old != nil {
				sched.AppliedBlocked = old.AppliedBlocked
			}
			devSchedCache[key] = sched
			_ = saveDeviceNetSchedsLocked()
			devSchedMu.Unlock()
			evaluateDeviceNetSchedules(time.Now())
			devSchedMu.Lock()
			var curCopy *deviceNetSchedule
			if cur := devSchedCache[key]; cur != nil {
				cp := *cur
				curCopy = &cp
			}
			devSchedMu.Unlock()
			writeObsJSON(w, r, map[string]any{"status": "ok", "schedule": curCopy})
			return
		}
		mac := sanitizeMAC(r.URL.Query().Get("mac"))
		ip := strings.TrimSpace(r.URL.Query().Get("ip"))
		devSchedMu.Lock()
		loadDeviceNetSchedsLocked()
		var found *deviceNetSchedule
		if mac != "" {
			if s, ok := devSchedCache["mac:"+mac]; ok && s != nil {
				cp := *s
				found = &cp
			}
		}
		if found == nil && ip != "" {
			if s, ok := devSchedCache["ip:"+ip]; ok && s != nil {
				cp := *s
				found = &cp
			}
		}
		devSchedMu.Unlock()
		writeObsJSON(w, r, map[string]any{"status": "ok", "schedule": found})
	})
}
