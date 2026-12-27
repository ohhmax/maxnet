// MAXNET Router OS — hardware_power
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	hwPowerStatePath   = "/etc/maxnet_power_state.json"
	hwHistPath         = "/tmp/maxnet_hw_hist.json"
	hwHistMaxBytes     = 32 * 1024 // Hard 32 KB tmpfs cap
	hwMaxLive          = 60        // 5 min @ 5s
	hwMaxHour          = 60        // 1 hr  @ 60s
	hwMaxPowerEvents   = 12
	hwAlertCooldownSec = 900 // 15 min per event key to prevent spam
)

type powerEvent struct {
	TS     int64  `json:"ts"`
	Type   string `json:"type"` // "baseline" | "clean_reboot" | "power_outage" | "watchdog_reset" | "kernel_crash"
	Reason string `json:"reason"`
	Detail string `json:"detail"`
}

type powerState struct {
	LastBootID       string       `json:"last_boot_id"`
	CleanShutdown    bool         `json:"clean_shutdown"`
	LastBootTS       int64        `json:"last_boot_ts"`
	LastShutdownTS   int64        `json:"last_shutdown_ts"`
	OutageCount      int          `json:"outage_count"`
	CleanRebootCount int          `json:"clean_reboot_count"`
	UnackedOutage    bool         `json:"unacked_outage"`
	LastBootType     string       `json:"last_boot_type"`
	LastBootReason   string       `json:"last_boot_reason"`
	Events           []powerEvent `json:"events"`
}

type hwSample struct {
	TS      int64              `json:"ts"`
	Rails   map[string]float64 `json:"rails,omitempty"`
	CurrMA  float64            `json:"curr_ma,omitempty"`
	PowerMW float64            `json:"power_mw,omitempty"`
	UsbMA   int                `json:"usb_ma"`
	UsbDev  int                `json:"usb_dev"`
	TempMax float64            `json:"temp_max"`
}

type hwCheck struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Status string `json:"status"` // "ok" | "warn" | "crit"
	Value  string `json:"value"`
}

type hwHealthReport struct {
	Score  int       `json:"score"`
	Grade  string    `json:"grade"` // "OPTIMAL" | "GOOD" | "ATTENTION" | "CRITICAL"
	Checks []hwCheck `json:"checks"`
}

type usbFaultSummary struct {
	OverCurrent bool
	ErrorCount  int
	SampleLine  string
}

type railAnomaly struct {
	Name   string
	Volts  float64
	Reason string
}

type hwPowerManager struct {
	mu            sync.RWMutex
	statePath     string
	histPath      string
	bootIDPath    string
	pstoreDir     string
	state         powerState
	live          []hwSample
	hour          []hwSample
	lastHourTS    int64
	lastSaveTS    int64
	lastDmesgScan int64
	cachedFaults  usbFaultSummary
	alertMu       sync.Mutex
	alertCooldown map[string]int64
	alertDispatch func(eventType, title, msg, level, reason, proof string)
}

var hwPowerMgr = &hwPowerManager{
	statePath:     hwPowerStatePath,
	histPath:      hwHistPath,
	bootIDPath:    "/proc/sys/kernel/random/boot_id",
	pstoreDir:     "/sys/fs/pstore",
	live:          make([]hwSample, 0, hwMaxLive),
	hour:          make([]hwSample, 0, hwMaxHour),
	alertCooldown: make(map[string]int64),
}

func readTrimmedFile(p string) string {
	b, err := os.ReadFile(p)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(strings.Trim(string(b), "\x00"))
}

func parseUSBPowerMA(raw string) int {
	raw = strings.ToLower(strings.TrimSpace(raw))
	raw = strings.TrimSuffix(raw, "ma")
	raw = strings.TrimSpace(raw)
	v, err := strconv.Atoi(raw)
	if err != nil || v < 0 {
		return 0
	}
	return v
}

func readUptimeSec() int64 {
	raw := readTrimmedFile("/proc/uptime")
	if raw == "" {
		return 0
	}
	fields := strings.Fields(raw)
	if len(fields) == 0 {
		return 0
	}
	v, err := strconv.ParseFloat(fields[0], 64)
	if err != nil || v < 0 {
		return 0
	}
	return int64(v)
}

func inspectBootCrashSignals(pstoreDir string, dmesgText string) (hasCrash bool, crashType string, detail string) {
	if pstoreDir != "" {
		if entries, err := os.ReadDir(pstoreDir); err == nil {
			names := []string{}
			for _, e := range entries {
				if !e.IsDir() {
					names = append(names, e.Name())
				}
			}
			if len(names) > 0 {
				return true, "kernel_crash", "pstore crash log: " + strings.Join(names, ", ")
			}
		}
	}
	for _, line := range strings.Split(dmesgText, "\n") {
		low := strings.ToLower(line)
		// Match genuine abnormal resets, never benign "Watchdog enabled" startup lines.
		if strings.Contains(low, "watchdog reset") ||
			strings.Contains(low, "reset by watchdog") ||
			strings.Contains(low, "wdt reset") ||
			strings.Contains(low, "thermal reset") ||
			strings.Contains(low, "brownout") ||
			strings.Contains(low, "power-on reset by panic") {
			return true, "watchdog_reset", strings.TrimSpace(line)
		}
	}
	return false, "", ""
}

func scanUSBFaultsFromDmesg(dmesgText string) usbFaultSummary {
	res := usbFaultSummary{}
	for _, line := range strings.Split(dmesgText, "\n") {
		low := strings.ToLower(line)
		if strings.Contains(low, "over-current") || strings.Contains(low, "overcurrent") {
			res.OverCurrent = true
			res.ErrorCount++
			res.SampleLine = strings.TrimSpace(line)
		} else if strings.Contains(low, "can't set config") ||
			strings.Contains(low, "device not accepting address") ||
			strings.Contains(low, "error -71") ||
			strings.Contains(low, "error -110") ||
			strings.Contains(low, "unable to enumerate usb device") {
			res.ErrorCount++
			res.SampleLine = strings.TrimSpace(line)
		}
	}
	if len(res.SampleLine) > 160 {
		res.SampleLine = res.SampleLine[:160]
	}
	return res
}

var hwWebhookSem = make(chan struct{}, 4)

func readDmesgText() string {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "dmesg").Output()
	if err != nil {
		return ""
	}
	if len(out) > 64*1024 {
		out = out[len(out)-64*1024:]
	}
	return string(out)
}

func (m *hwPowerManager) loadStateLocked() {
	m.state = powerState{Events: []powerEvent{}}
	raw, err := os.ReadFile(m.statePath)
	if err != nil || len(raw) == 0 {
		return
	}
	var st powerState
	if err := json.Unmarshal(raw, &st); err == nil {
		if st.Events == nil {
			st.Events = []powerEvent{}
		}
		if len(st.Events) > hwMaxPowerEvents {
			st.Events = st.Events[:hwMaxPowerEvents]
		}
		m.state = st
	}
}

// atomicWriteFileSync writes data to a sibling temp file, fsyncs it, atomically renames it,
// and fsyncs the parent directory so hard resets/power cuts cannot leave 0-byte or stale UBIFS files.
func atomicWriteFileSync(path string, data []byte, perm os.FileMode) error {
	tmp := path + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		_ = f.Close()
		_ = os.Remove(tmp)
		return err
	}
	if err := f.Sync(); err != nil {
		_ = f.Close()
		_ = os.Remove(tmp)
		return err
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if d, err := os.Open(filepath.Dir(path)); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
	return nil
}

func (m *hwPowerManager) saveStateLocked() error {
	if len(m.state.Events) > hwMaxPowerEvents {
		m.state.Events = m.state.Events[:hwMaxPowerEvents]
	}
	b, err := json.MarshalIndent(m.state, "", "  ")
	if err != nil {
		return err
	}
	return atomicWriteFileSync(m.statePath, b, 0600)
}

func (m *hwPowerManager) prependEventLocked(ev powerEvent) {
	m.state.Events = append([]powerEvent{ev}, m.state.Events...)
	if len(m.state.Events) > hwMaxPowerEvents {
		m.state.Events = m.state.Events[:hwMaxPowerEvents]
	}
}

// initBootState runs ONCE at startup. It writes flash ONLY when kernel boot_id changes
// (never during daemon restarts, avoiding false outages and flash wear).
func (m *hwPowerManager) initBootState(now time.Time, dmesgText string) (triggered *powerEvent) {
	currBootID := readTrimmedFile(m.bootIDPath)
	if currBootID == "" {
		return nil
	}
	nowTS := now.Unix()
	upSec := readUptimeSec()
	bootTS := nowTS - upSec
	if bootTS <= 0 {
		bootTS = nowTS
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	m.loadStateLocked()

	if m.state.LastBootID == currBootID {
		// Same kernel boot (e.g. maxnet_wsd restart): zero flash writes, zero false outage.
		return nil
	}

	hasCrash, crashType, crashDetail := inspectBootCrashSignals(m.pstoreDir, dmesgText)
	var ev powerEvent
	switch {
	case m.state.LastBootID == "":
		if hasCrash {
			ev = powerEvent{
				TS:     bootTS,
				Type:   crashType,
				Reason: "Abnormal reset signal detected on initial check",
				Detail: crashDetail,
			}
			m.state.OutageCount++
			m.state.UnackedOutage = true
			triggered = &ev
		} else {
			ev = powerEvent{
				TS:     bootTS,
				Type:   "baseline",
				Reason: "Power outage monitoring started",
				Detail: "Future unexpected power cuts will be detected via shutdown marker & boot ID.",
			}
		}
	case hasCrash:
		ev = powerEvent{
			TS:     bootTS,
			Type:   crashType,
			Reason: "Kernel crash or hardware watchdog reset detected",
			Detail: crashDetail,
		}
		m.state.OutageCount++
		m.state.UnackedOutage = true
		triggered = &ev
	case m.state.CleanShutdown:
		det := "Graceful OS reboot/shutdown marker verified."
		if m.state.LastShutdownTS > 0 && bootTS > m.state.LastShutdownTS {
			det = fmt.Sprintf("Graceful shutdown verified (off ~%ds).", bootTS-m.state.LastShutdownTS)
		}
		ev = powerEvent{
			TS:     bootTS,
			Type:   "clean_reboot",
			Reason: "Clean reboot completed",
			Detail: det,
		}
		m.state.CleanRebootCount++
	default:
		det := "Boot ID changed without graceful shutdown marker."
		if snap := readTrimmedFile("/etc/maxnet_last_anomaly.log"); snap != "" {
			snap = strings.ReplaceAll(snap, "\n", " | ")
			if len(snap) > 280 {
				snap = snap[:280]
			}
			det += " Last anomaly: " + snap
		}
		ev = powerEvent{
			TS:     bootTS,
			Type:   "power_outage",
			Reason: "Unexpected power loss or hard reset detected",
			Detail: det,
		}
		m.state.OutageCount++
		m.state.UnackedOutage = true
		triggered = &ev
	}

	m.state.LastBootID = currBootID
	m.state.CleanShutdown = false
	m.state.LastBootTS = bootTS
	m.state.LastBootType = ev.Type
	m.state.LastBootReason = ev.Reason
	m.prependEventLocked(ev)
	_ = m.saveStateLocked()
	return triggered
}

func checkRailTolerance(name string, volts float64, state string) (bool, string) {
	if strings.EqualFold(state, "disabled") {
		return false, "regulator disabled"
	}
	if volts <= 0 {
		return false, "zero voltage reading"
	}
	low := strings.ToLower(name)
	switch {
	case strings.Contains(low, "5v") || strings.Contains(low, "5p0"):
		if volts < 4.5 || volts > 5.5 {
			return false, fmt.Sprintf("expected 4.50-5.50V, got %.3fV", volts)
		}
	case strings.Contains(low, "3.3") || strings.Contains(low, "3p3"):
		if volts < 3.0 || volts > 3.6 {
			return false, fmt.Sprintf("expected 3.00-3.60V, got %.3fV", volts)
		}
	case strings.Contains(low, "1.8") || strings.Contains(low, "1p8") || strings.Contains(low, "usb_phy"):
		if volts < 1.62 || volts > 1.98 {
			return false, fmt.Sprintf("expected 1.62-1.98V, got %.3fV", volts)
		}
	case strings.Contains(low, "0p925") || strings.Contains(low, "0.925"):
		if volts < 0.80 || volts > 1.05 {
			return false, fmt.Sprintf("expected 0.80-1.05V, got %.3fV", volts)
		}
	case strings.Contains(low, "cpu") && strings.Contains(low, "vdd"):
		if volts < 0.65 || volts > 1.45 {
			return false, fmt.Sprintf("expected 0.65-1.45V, got %.3fV", volts)
		}
	}
	return true, ""
}

func readPeakThermalAndCrit() (peakC float64, critHit bool, critSrc string) {
	hms, err := os.ReadDir("/sys/class/hwmon")
	if err != nil {
		return 0, false, ""
	}
	for _, h := range hms {
		dir := filepath.Join("/sys/class/hwmon", h.Name())
		name := readTrimmedFile(filepath.Join(dir, "name"))
		tRaw := readTrimmedFile(filepath.Join(dir, "temp1_input"))
		if tRaw == "" {
			continue
		}
		tv, err := strconv.ParseFloat(tRaw, 64)
		if err != nil || tv <= 0 {
			continue
		}
		tc := tv / 1000.0
		if tc > peakC {
			peakC = tc
		}
		if cRaw := readTrimmedFile(filepath.Join(dir, "temp1_crit")); cRaw != "" {
			if cv, err := strconv.ParseFloat(cRaw, 64); err == nil && cv > 0 {
				cc := cv / 1000.0
				if tc >= cc {
					critHit = true
					critSrc = fmt.Sprintf("%s %.1f°C >= crit %.1f°C", name, tc, cc)
				}
			}
		}
	}
	return math.Round(peakC*10) / 10, critHit, critSrc
}

func (m *hwPowerManager) emitAlert(eventType, title, msg, level, reason, proof string) {
	nowS := time.Now().Unix()
	m.alertMu.Lock()
	if m.alertCooldown == nil {
		m.alertCooldown = make(map[string]int64)
	}
	if last, ok := m.alertCooldown[eventType]; ok && nowS-last < hwAlertCooldownSec {
		m.alertMu.Unlock()
		return
	}
	m.alertCooldown[eventType] = nowS
	m.alertMu.Unlock()

	if m.alertDispatch != nil {
		go m.alertDispatch(eventType, title, msg, level, reason, proof)
		return
	}
	go func() {
		payload, err := json.Marshal(map[string]string{
			"title":      title,
			"message":    msg,
			"reason":     reason,
			"proof":      proof,
			"level":      level,
			"event_type": eventType,
		})
		if err != nil {
			return
		}
		select {
		case hwWebhookSem <- struct{}{}:
			defer func() { <-hwWebhookSem }()
		default:
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
		defer cancel()
		cmd := exec.CommandContext(ctx, "/bin/sh", "/www/cgi-bin/webhooks")
		cmd.Env = append(os.Environ(),
			"ACTION=dispatch",
			"REQUEST_METHOD=POST",
			"QUERY_STRING=action=dispatch",
			"CONTENT_TYPE=application/json",
			fmt.Sprintf("CONTENT_LENGTH=%d", len(payload)),
		)
		cmd.Stdin = strings.NewReader(string(payload))
		_ = cmd.Run()
	}()
}

func computeHardwareHealth(st powerState, regCount int, anomalies []railAnomaly, faults usbFaultSummary, tempMax float64, critHit bool, radioCount int, ledCount int, nowTS int64) hwHealthReport {
	score := 100
	checks := make([]hwCheck, 0, 6)

	// 1. Power stability
	recentOutages := 0
	recentCrash := false
	for _, ev := range st.Events {
		if nowTS-ev.TS > 86400 {
			continue
		}
		if ev.Type == "power_outage" {
			recentOutages++
		} else if ev.Type == "watchdog_reset" || ev.Type == "kernel_crash" {
			recentCrash = true
		}
	}
	switch {
	case recentCrash || recentOutages >= 2:
		score -= 35
		checks = append(checks, hwCheck{Key: "power", Label: "Power Stability", Status: "crit", Value: fmt.Sprintf("%d outage(s) / crash", recentOutages)})
	case recentOutages == 1 || st.UnackedOutage:
		score -= 22
		checks = append(checks, hwCheck{Key: "power", Label: "Power Stability", Status: "warn", Value: "Outage detected"})
	default:
		checks = append(checks, hwCheck{Key: "power", Label: "Power Stability", Status: "ok", Value: "Stable"})
	}

	// 2. Voltage rails
	if len(anomalies) > 0 {
		score -= 30
		checks = append(checks, hwCheck{Key: "rails", Label: "Voltage Rails", Status: "crit", Value: fmt.Sprintf("%d fault(s)", len(anomalies))})
	} else if regCount > 0 {
		checks = append(checks, hwCheck{Key: "rails", Label: "Voltage Rails", Status: "ok", Value: fmt.Sprintf("%d nominal", regCount)})
	} else {
		checks = append(checks, hwCheck{Key: "rails", Label: "Voltage Rails", Status: "ok", Value: "N/A"})
	}

	// 3. USB Bus & VBUS
	switch {
	case faults.OverCurrent:
		score -= 28
		checks = append(checks, hwCheck{Key: "usb", Label: "USB Bus & VBUS", Status: "crit", Value: "Over-current"})
	case faults.ErrorCount > 0:
		score -= 10
		checks = append(checks, hwCheck{Key: "usb", Label: "USB Bus & VBUS", Status: "warn", Value: fmt.Sprintf("%d bus error(s)", faults.ErrorCount)})
	default:
		checks = append(checks, hwCheck{Key: "usb", Label: "USB Bus & VBUS", Status: "ok", Value: "Clean"})
	}

	// 4. Thermals
	switch {
	case critHit || tempMax >= 85:
		score -= 30
		checks = append(checks, hwCheck{Key: "thermal", Label: "Thermals", Status: "crit", Value: fmt.Sprintf("%.1f°C", tempMax)})
	case tempMax >= 74:
		score -= 12
		checks = append(checks, hwCheck{Key: "thermal", Label: "Thermals", Status: "warn", Value: fmt.Sprintf("%.1f°C", tempMax)})
	default:
		v := "N/A"
		if tempMax > 0 {
			v = fmt.Sprintf("%.1f°C", tempMax)
		}
		checks = append(checks, hwCheck{Key: "thermal", Label: "Thermals", Status: "ok", Value: v})
	}

	// 5. Wi-Fi Radios
	if radioCount > 0 {
		checks = append(checks, hwCheck{Key: "radios", Label: "Wi-Fi Radios", Status: "ok", Value: fmt.Sprintf("%d active", radioCount)})
	} else {
		score -= 15
		checks = append(checks, hwCheck{Key: "radios", Label: "Wi-Fi Radios", Status: "warn", Value: "Missing"})
	}

	// 6. LEDs
	if ledCount > 0 {
		checks = append(checks, hwCheck{Key: "leds", Label: "Status LEDs", Status: "ok", Value: fmt.Sprintf("%d online", ledCount)})
	} else {
		score -= 5
		checks = append(checks, hwCheck{Key: "leds", Label: "Status LEDs", Status: "warn", Value: "None"})
	}

	if score < 0 {
		score = 0
	}
	grade := "OPTIMAL"
	switch {
	case score >= 88:
		grade = "OPTIMAL"
	case score >= 72:
		grade = "GOOD"
	case score >= 50:
		grade = "ATTENTION"
	default:
		grade = "CRITICAL"
	}
	return hwHealthReport{Score: score, Grade: grade, Checks: checks}
}

func (m *hwPowerManager) loadHist() {
	raw, err := os.ReadFile(m.histPath)
	if err != nil || len(raw) == 0 {
		return
	}
	var doc struct {
		Live []hwSample `json:"live"`
		Hour []hwSample `json:"hour"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(doc.Live) > hwMaxLive {
		doc.Live = doc.Live[len(doc.Live)-hwMaxLive:]
	}
	if len(doc.Hour) > hwMaxHour {
		doc.Hour = doc.Hour[len(doc.Hour)-hwMaxHour:]
	}
	m.live = doc.Live
	m.hour = doc.Hour
	if len(m.hour) > 0 {
		m.lastHourTS = m.hour[len(m.hour)-1].TS
	}
}

func (m *hwPowerManager) saveHistLocked() {
	doc := map[string]any{
		"live": m.live,
		"hour": m.hour,
	}
	b, err := json.Marshal(doc)
	if err != nil {
		return
	}
	for len(b) > hwHistMaxBytes && len(m.hour) > 4 {
		m.hour = m.hour[1:]
		doc["hour"] = m.hour
		b, _ = json.Marshal(doc)
	}
	for len(b) > hwHistMaxBytes && len(m.live) > 4 {
		m.live = m.live[1:]
		doc["live"] = m.live
		b, _ = json.Marshal(doc)
	}
	tmp := m.histPath + ".tmp"
	if err := os.WriteFile(tmp, b, 0600); err == nil {
		_ = os.Rename(tmp, m.histPath)
	}
}

func readHardwareQuickMetrics() (rails map[string]float64, anomalies []railAnomaly, currMA float64, powerMW float64, hasCurr bool, hasPow bool, usbMA int, usbDev int) {
	rails = make(map[string]float64)
	if entries, err := os.ReadDir("/sys/class/regulator"); err == nil {
		for _, e := range entries {
			dir := filepath.Join("/sys/class/regulator", e.Name())
			name := readTrimmedFile(filepath.Join(dir, "name"))
			uvStr := readTrimmedFile(filepath.Join(dir, "microvolts"))
			if name == "" || name == "regulator-dummy" || uvStr == "" {
				continue
			}
			uv, err := strconv.ParseFloat(uvStr, 64)
			if err != nil || uv < 0 {
				continue
			}
			volts := math.Round((uv/1_000_000)*1000) / 1000
			state := readTrimmedFile(filepath.Join(dir, "state"))
			if state == "" {
				state = "enabled"
			}
			rails[name] = volts
			if ok, reason := checkRailTolerance(name, volts, state); !ok {
				anomalies = append(anomalies, railAnomaly{Name: name, Volts: volts, Reason: reason})
			}
		}
	}
	if hms, err := os.ReadDir("/sys/class/hwmon"); err == nil {
		for _, h := range hms {
			dir := filepath.Join("/sys/class/hwmon", h.Name())
			files, _ := os.ReadDir(dir)
			for _, f := range files {
				fn := f.Name()
				if !strings.HasSuffix(fn, "_input") {
					continue
				}
				if strings.HasPrefix(fn, "curr") {
					if v, err := strconv.ParseFloat(readTrimmedFile(filepath.Join(dir, fn)), 64); err == nil {
						currMA += v
						hasCurr = true
					}
				} else if strings.HasPrefix(fn, "power") {
					if v, err := strconv.ParseFloat(readTrimmedFile(filepath.Join(dir, fn)), 64); err == nil {
						powerMW += v / 1000.0
						hasPow = true
					}
				}
			}
		}
	}
	if entries, err := os.ReadDir("/sys/bus/usb/devices"); err == nil {
		for _, e := range entries {
			nm := e.Name()
			if strings.Contains(nm, ":") || strings.HasPrefix(nm, "usb") {
				continue
			}
			dir := filepath.Join("/sys/bus/usb/devices", nm)
			if readTrimmedFile(filepath.Join(dir, "idVendor")) == "" {
				continue
			}
			usbDev++
			usbMA += parseUSBPowerMA(readTrimmedFile(filepath.Join(dir, "bMaxPower")))
		}
	}
	return
}

func (m *hwPowerManager) sampleOnce(now time.Time, forceSave bool) {
	nowTS := now.Unix()
	rails, anomalies, currMA, powerMW, hasCurr, hasPow, usbMA, usbDev := readHardwareQuickMetrics()
	tempMax, critHit, critSrc := readPeakThermalAndCrit()

	// Refresh dmesg USB fault scan at most once per 120s to save CPU.
	m.mu.RLock()
	needDmesg := nowTS-m.lastDmesgScan >= 120
	m.mu.RUnlock()
	var faults usbFaultSummary
	if needDmesg {
		faults = scanUSBFaultsFromDmesg(readDmesgText())
	} else {
		m.mu.RLock()
		faults = m.cachedFaults
		m.mu.RUnlock()
	}

	s := hwSample{
		TS:      nowTS,
		Rails:   rails,
		UsbMA:   usbMA,
		UsbDev:  usbDev,
		TempMax: tempMax,
	}
	if hasCurr {
		s.CurrMA = round1(currMA)
	}
	if hasPow {
		s.PowerMW = round1(powerMW)
	}

	m.mu.Lock()
	if needDmesg {
		m.cachedFaults = faults
		m.lastDmesgScan = nowTS
	}
	m.live = append(m.live, s)
	if len(m.live) > hwMaxLive {
		m.live = m.live[len(m.live)-hwMaxLive:]
	}
	if m.lastHourTS == 0 || nowTS-m.lastHourTS >= 60 {
		m.hour = append(m.hour, s)
		if len(m.hour) > hwMaxHour {
			m.hour = m.hour[len(m.hour)-hwMaxHour:]
		}
		m.lastHourTS = nowTS
	}
	if forceSave || nowTS-m.lastSaveTS >= 60 {
		m.saveHistLocked()
		m.lastSaveTS = nowTS
	}
	m.mu.Unlock()

	// Real critical hardware & power event triggers (cooldown-guarded)
	if len(anomalies) > 0 {
		parts := make([]string, 0, len(anomalies))
		for _, a := range anomalies {
			parts = append(parts, fmt.Sprintf("%s: %.3fV (%s)", a.Name, a.Volts, a.Reason))
		}
		m.emitAlert(
			"power_anomaly",
			"Power Rail Fault Detected",
			"Router voltage regulator reading moved outside safe range.",
			"danger",
			strings.Join(parts, "; "),
			fmt.Sprintf("Regulator faults: %d\n%s", len(anomalies), strings.Join(parts, "\n")),
		)
	}
	if faults.OverCurrent {
		m.emitAlert(
			"power_anomaly",
			"USB Over-Current Detected",
			"Router USB port reported an over-current protection event.",
			"danger",
			"Kernel USB hub reported over-current condition",
			faults.SampleLine,
		)
	}
	if critHit || tempMax >= 85 {
		rs := fmt.Sprintf("Peak hardware temperature %.1f°C exceeded safe limit", tempMax)
		if critSrc != "" {
			rs = critSrc
		}
		m.emitAlert(
			"hardware_critical",
			"Critical Hardware Temperature",
			fmt.Sprintf("Router hardware reached %.1f°C critical threshold.", tempMax),
			"danger",
			rs,
			fmt.Sprintf("Peak Temp: %.1f°C | USB Draw Budget: %d mA (%d device)", tempMax, usbMA, usbDev),
		)
	}
}

func initHardwarePowerManager() {
	hwPowerMgr.loadHist()
	dmesgText := readDmesgText()
	ev := hwPowerMgr.initBootState(time.Now(), dmesgText)
	hwPowerMgr.mu.Lock()
	hwPowerMgr.cachedFaults = scanUSBFaultsFromDmesg(dmesgText)
	hwPowerMgr.lastDmesgScan = time.Now().Unix()
	hwPowerMgr.mu.Unlock()
	hwPowerMgr.sampleOnce(time.Now(), true)

	if ev != nil {
		evType := "power_outage"
		title := "Power Outage Detected"
		if ev.Type == "kernel_crash" || ev.Type == "watchdog_reset" {
			evType = "hardware_critical"
			title = "Hardware Reset / Crash Detected"
		}
		hwPowerMgr.emitAlert(
			evType,
			title,
			ev.Reason+".",
			"danger",
			ev.Reason,
			fmt.Sprintf("Detected at: %s\nType: %s\nDetail: %s", time.Unix(ev.TS, 0).Format(time.RFC3339), ev.Type, ev.Detail),
		)
	}
}

func collectHardwareSnapshotWithPower(rng string) map[string]any {
	snap := collectHardwareSnapshot()
	if rng != "1h" {
		rng = "live"
	}

	// Build rail nominal status map
	regs, _ := snap["regulators"].([]map[string]any)
	anomalies := []railAnomaly{}
	for _, r := range regs {
		nm := fmt.Sprint(r["name"])
		v, _ := r["volts"].(float64)
		st := fmt.Sprint(r["state"])
		ok, reason := checkRailTolerance(nm, v, st)
		r["ok"] = ok
		if !ok {
			r["fault"] = reason
			anomalies = append(anomalies, railAnomaly{Name: nm, Volts: v, Reason: reason})
		}
	}

	leds, _ := snap["leds"].([]map[string]any)
	radios, _ := snap["radios"].([]string)
	usbs, _ := snap["usb_devices"].([]map[string]any)
	tempMax, critHit, _ := readPeakThermalAndCrit()
	usbMA, extUSB := 0, 0
	for _, u := range usbs {
		if isRoot, _ := u["is_root_hub"].(bool); isRoot {
			continue
		}
		extUSB++
		usbMA += parseUSBPowerMA(fmt.Sprint(u["max_power"]))
	}

	hwPowerMgr.mu.RLock()
	stCopy := hwPowerMgr.state
	stCopy.Events = append([]powerEvent(nil), hwPowerMgr.state.Events...)
	faults := hwPowerMgr.cachedFaults
	var series []hwSample
	if rng == "1h" {
		series = append([]hwSample(nil), hwPowerMgr.hour...)
		if len(series) < 2 {
			series = append([]hwSample(nil), hwPowerMgr.live...)
		}
	} else {
		series = append([]hwSample(nil), hwPowerMgr.live...)
	}
	hwPowerMgr.mu.RUnlock()

	usedB := 0
	if fi, err := os.Stat(hwPowerMgr.histPath); err == nil {
		usedB = int(fi.Size())
	}

	// Rail names ordered cleanly for multi-line graph legends
	railNames := make([]string, 0, len(regs))
	for _, r := range regs {
		railNames = append(railNames, fmt.Sprint(r["name"]))
	}
	sort.Strings(railNames)

	health := computeHardwareHealth(stCopy, len(regs), anomalies, faults, tempMax, critHit, len(radios), len(leds), time.Now().Unix())

	// Remove device name from Hardware API response payload as requested by UI (never exposed in Hardware hero).
	delete(snap, "model")

	snap["range"] = rng
	snap["health"] = health
	snap["uptime_sec"] = readUptimeSec()
	snap["usb_power_budget_ma"] = usbMA
	snap["usb_attached_count"] = extUSB
	snap["usb_faults"] = map[string]any{
		"over_current": faults.OverCurrent,
		"error_count":  faults.ErrorCount,
		"sample":       faults.SampleLine,
	}
	snap["rail_names"] = railNames
	snap["rail_fault_count"] = len(anomalies)
	snap["peak_temp_c"] = tempMax
	snap["power_state"] = map[string]any{
		"outage_count":       stCopy.OutageCount,
		"clean_reboot_count": stCopy.CleanRebootCount,
		"unacked_outage":     stCopy.UnackedOutage,
		"last_boot_ts":       stCopy.LastBootTS,
		"last_boot_type":     stCopy.LastBootType,
		"last_boot_reason":   stCopy.LastBootReason,
		"events":             stCopy.Events,
	}
	snap["history"] = series
	snap["storage_used_bytes"] = usedB
	snap["storage_limit_bytes"] = hwHistMaxBytes
	return snap
}
