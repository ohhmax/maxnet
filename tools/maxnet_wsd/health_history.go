// MAXNET Router OS — health_history
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	healthHistPath     = "/tmp/maxnet_health_7d.json"
	healthHistMaxBytes = 96 * 1024 // Hard 96 KB tmpfs cap (never fills RAM/flash)
	healthMaxLive      = 60        // 5 min @ 5s
	healthMaxHour      = 60        // 1 hr  @ 60s
	healthMaxDay       = 96        // 24 hr @ 15m
	healthMaxWeek      = 336       // 7 d   @ 30m
)

type healthSample struct {
	TS     int64   `json:"ts"`
	CPU    float64 `json:"cpu"`
	Mem    float64 `json:"mem"`  // Combined RAM + ZRAM %
	Phys   float64 `json:"phys"` // Physical RAM %
	Zram   float64 `json:"zram"` // ZRAM %
	Temp   float64 `json:"temp"` // Peak CPU/board temp C
	RxMbps float64 `json:"rx"`
	TxMbps float64 `json:"tx"`
	Load1  float64 `json:"l1"`
}

type protectionCheck struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Status string `json:"status"` // "ok" | "warn" | "crit"
	Value  string `json:"value"`
}

type protectionReport struct {
	Score  int               `json:"score"`
	Grade  string            `json:"grade"` // "OPTIMAL" | "GOOD" | "ATTENTION" | "CRITICAL"
	Checks []protectionCheck `json:"checks"`
}

type healthHistoryStore struct {
	mu           sync.RWMutex
	live         []healthSample
	hour         []healthSample
	day          []healthSample
	week         []healthSample
	lastCPUUser  uint64
	lastCPUTotal uint64
	lastRxBytes  uint64
	lastTxBytes  uint64
	lastNetTS    int64
	lastHourTS   int64
	lastDayTS    int64
	lastWeekTS   int64
	lastSaveTS   int64
	latest       healthSample
	latestProt   protectionReport
	latestMeta   map[string]any
	storagePath  string
}

var healthMgr = &healthHistoryStore{
	live:        make([]healthSample, 0, healthMaxLive),
	hour:        make([]healthSample, 0, healthMaxHour),
	day:         make([]healthSample, 0, healthMaxDay),
	week:        make([]healthSample, 0, healthMaxWeek),
	storagePath: healthHistPath,
}

func round1(v float64) float64 {
	return math.Round(v*10) / 10
}

func readProcCPUTotals() (busy, total uint64, ok bool) {
	b, err := os.ReadFile("/proc/stat")
	if err != nil {
		return 0, 0, false
	}
	line := ""
	for _, l := range strings.Split(string(b), "\n") {
		if strings.HasPrefix(l, "cpu ") {
			line = l
			break
		}
	}
	if line == "" {
		return 0, 0, false
	}
	f := strings.Fields(line)
	if len(f) < 5 {
		return 0, 0, false
	}
	var vals [8]uint64
	for i := 1; i < len(f) && i <= 8; i++ {
		v, _ := strconv.ParseUint(f[i], 10, 64)
		vals[i-1] = v
	}
	idle := vals[3] + vals[4]
	for _, v := range vals {
		total += v
	}
	if total <= idle {
		return 0, total, true
	}
	return total - idle, total, true
}

func readProcMemStats() (physPct, zramPct, combinedPct float64, physUsedMB, physTotMB, zUsedMB, zTotMB, availMB, totMB int) {
	b, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return
	}
	vals := make(map[string]uint64, 12)
	for _, line := range strings.Split(string(b), "\n") {
		f := strings.Fields(line)
		if len(f) < 2 {
			continue
		}
		k := strings.TrimSuffix(f[0], ":")
		if v, err := strconv.ParseUint(f[1], 10, 64); err == nil {
			vals[k] = v
		}
	}
	pTotKB := vals["MemTotal"]
	pAvailKB := vals["MemAvailable"]
	if pAvailKB == 0 {
		pAvailKB = vals["MemFree"] + vals["Buffers"] + vals["Cached"]
	}
	var pUsedKB uint64
	if pTotKB > pAvailKB {
		pUsedKB = pTotKB - pAvailKB
	}
	zTotKB := vals["SwapTotal"]
	zFreeKB := vals["SwapFree"]
	var zUsedKB uint64
	if zTotKB > zFreeKB {
		zUsedKB = zTotKB - zFreeKB
	}
	cTotKB := pTotKB + zTotKB
	cAvailKB := pAvailKB + zFreeKB
	var cUsedKB uint64
	if cTotKB > cAvailKB {
		cUsedKB = cTotKB - cAvailKB
	}
	if pTotKB > 0 {
		physPct = round1(float64(pUsedKB) * 100 / float64(pTotKB))
	}
	if zTotKB > 0 {
		zramPct = round1(float64(zUsedKB) * 100 / float64(zTotKB))
	}
	if cTotKB > 0 {
		combinedPct = round1(float64(cUsedKB) * 100 / float64(cTotKB))
	}
	physUsedMB = int(pUsedKB / 1024)
	physTotMB = int(pTotKB / 1024)
	zUsedMB = int(zUsedKB / 1024)
	zTotMB = int(zTotKB / 1024)
	availMB = int(cAvailKB / 1024)
	totMB = int(cTotKB / 1024)
	return
}

func readDefaultWANIfaces() map[string]bool {
	out := make(map[string]bool)
	b, err := os.ReadFile("/proc/net/route")
	if err != nil {
		return out
	}
	for i, line := range strings.Split(string(b), "\n") {
		if i == 0 {
			continue
		}
		f := strings.Fields(line)
		if isDefaultIPv4Route(f) && !isVirtualStubIface(f[0]) {
			out[f[0]] = true
		}
	}
	return out
}

func readAggregateNetBytes(want map[string]bool) (rx, tx uint64) {
	b, err := os.ReadFile("/proc/net/dev")
	if err != nil {
		return
	}
	for i, line := range strings.Split(string(b), "\n") {
		if i < 2 {
			continue
		}
		idx := strings.IndexByte(line, ':')
		if idx < 0 {
			continue
		}
		iface := strings.TrimSpace(line[:idx])
		if iface == "lo" || iface == "" {
			continue
		}
		if len(want) > 0 && !want[iface] {
			continue
		}
		if len(want) == 0 && (strings.HasPrefix(iface, "br-") || strings.HasPrefix(iface, "veth")) {
			continue
		}
		f := strings.Fields(line[idx+1:])
		if len(f) >= 9 {
			r, _ := strconv.ParseUint(f[0], 10, 64)
			t, _ := strconv.ParseUint(f[8], 10, 64)
			rx += r
			tx += t
		}
	}
	return
}

func readPeakThermalC() float64 {
	matches, _ := filepath.Glob("/sys/class/thermal/thermal_zone*/temp")
	peak := 0.0
	for _, p := range matches {
		b, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		v, err := strconv.ParseFloat(strings.TrimSpace(string(b)), 64)
		if err != nil {
			continue
		}
		if v > 1000 {
			v /= 1000.0
		}
		if v > peak && v < 140 {
			peak = v
		}
	}
	return round1(peak)
}

func readLoad1() float64 {
	b, err := os.ReadFile("/proc/loadavg")
	if err != nil {
		return 0
	}
	f := strings.Fields(string(b))
	if len(f) == 0 {
		return 0
	}
	v, _ := strconv.ParseFloat(f[0], 64)
	return math.Round(v*100) / 100
}

func readOverlayFreePct() (freePct int, freeMB, totalMB int) {
	var st syscall.Statfs_t
	target := "/overlay"
	if err := syscall.Statfs(target, &st); err != nil {
		target = "/"
		if err := syscall.Statfs(target, &st); err != nil {
			return 100, 0, 0
		}
	}
	bsize := uint64(st.Bsize)
	tot := st.Blocks * bsize
	free := st.Bavail * bsize
	if tot == 0 {
		return 100, 0, 0
	}
	return int((free * 100) / tot), int(free / (1024 * 1024)), int(tot / (1024 * 1024))
}

func computeProtectionScore(s healthSample, freePct int, wanUp bool, zramEnabled bool) protectionReport {
	// Weighted 100-point health score: CPU 20, Memory 25, Temp 20, Storage 15, WAN 15, ZRAM 5
	cpuScore := 100.0
	if s.CPU > 50 {
		cpuScore = math.Max(0, 100-(s.CPU-50)*2)
	}
	cpuSt := "ok"
	if s.CPU > 85 {
		cpuSt = "crit"
	} else if s.CPU > 65 {
		cpuSt = "warn"
	}

	memScore := 100.0
	if s.Mem > 65 {
		memScore = math.Max(0, 100-(s.Mem-65)*3)
	}
	memSt := "ok"
	if s.Mem > 90 {
		memSt = "crit"
	} else if s.Mem > 75 {
		memSt = "warn"
	}

	tempScore := 100.0
	tempSt := "ok"
	tempVal := "N/A"
	if s.Temp > 0 {
		tempVal = fmt.Sprintf("%.0f°C", s.Temp)
		if s.Temp > 55 {
			tempScore = math.Max(0, 100-(s.Temp-55)*3.5)
		}
		if s.Temp > 78 {
			tempSt = "crit"
		} else if s.Temp > 65 {
			tempSt = "warn"
		}
	}

	storScore := 100.0
	if freePct < 25 {
		storScore = math.Max(0, float64(freePct)*4)
	}
	storSt := "ok"
	if freePct < 10 {
		storSt = "crit"
	} else if freePct < 20 {
		storSt = "warn"
	}

	wanScore := 0.0
	wanSt := "warn"
	wanVal := "No WAN route"
	if wanUp {
		wanScore = 100.0
		wanSt = "ok"
		wanVal = "Online"
	}

	zramScore := 100.0
	zramSt := "ok"
	zramVal := "Active"
	if !zramEnabled {
		zramScore = 40.0
		zramSt = "warn"
		zramVal = "Off"
	}

	total := int(math.Round(
		cpuScore*0.20 +
			memScore*0.25 +
			tempScore*0.20 +
			storScore*0.15 +
			wanScore*0.15 +
			zramScore*0.05,
	))
	if total < 0 {
		total = 0
	} else if total > 100 {
		total = 100
	}
	grade := "OPTIMAL"
	if total < 50 {
		grade = "CRITICAL"
	} else if total < 72 {
		grade = "ATTENTION"
	} else if total < 88 {
		grade = "GOOD"
	}
	return protectionReport{
		Score: total,
		Grade: grade,
		Checks: []protectionCheck{
			{Key: "cpu", Label: "CPU Headroom", Status: cpuSt, Value: fmt.Sprintf("%.0f%% used", s.CPU)},
			{Key: "mem", Label: "Memory Pool", Status: memSt, Value: fmt.Sprintf("%.0f%% used", s.Mem)},
			{Key: "temp", Label: "Thermals", Status: tempSt, Value: tempVal},
			{Key: "storage", Label: "Flash Space", Status: storSt, Value: fmt.Sprintf("%d%% free", freePct)},
			{Key: "wan", Label: "WAN Uplink", Status: wanSt, Value: wanVal},
			{Key: "zram", Label: "ZRAM Engine", Status: zramSt, Value: zramVal},
		},
	}
}

func appendRing(arr []healthSample, s healthSample, maxLen int) []healthSample {
	arr = append(arr, s)
	if len(arr) > maxLen {
		arr = arr[len(arr)-maxLen:]
	}
	return arr
}

func (h *healthHistoryStore) sampleOnce(now time.Time, forceSave bool) {
	nowS := now.Unix()
	busy, total, cpuOK := readProcCPUTotals()
	wantWAN := readDefaultWANIfaces()
	wanUp := len(wantWAN) > 0
	rxB, txB := readAggregateNetBytes(wantWAN)
	physPct, zramPct, combPct, physUsedMB, physTotMB, zUsedMB, zTotMB, availMB, totMB := readProcMemStats()
	tempC := readPeakThermalC()
	l1 := readLoad1()
	freePct, freeMB, storTotMB := readOverlayFreePct()

	h.mu.Lock()
	defer h.mu.Unlock()

	cpuPct := 0.0
	if cpuOK && h.lastCPUTotal > 0 && total > h.lastCPUTotal {
		dBusy := busy - h.lastCPUUser
		dTot := total - h.lastCPUTotal
		cpuPct = round1(float64(dBusy) * 100 / float64(dTot))
		if cpuPct > 100 {
			cpuPct = 100
		}
	}
	if cpuOK {
		h.lastCPUUser = busy
		h.lastCPUTotal = total
	}

	rxMbps, txMbps := 0.0, 0.0
	if h.lastNetTS > 0 && nowS > h.lastNetTS {
		dt := float64(nowS - h.lastNetTS)
		if rxB >= h.lastRxBytes {
			rxMbps = math.Round(((float64(rxB-h.lastRxBytes)*8)/dt/1_000_000)*100) / 100
		}
		if txB >= h.lastTxBytes {
			txMbps = math.Round(((float64(txB-h.lastTxBytes)*8)/dt/1_000_000)*100) / 100
		}
	}
	h.lastRxBytes = rxB
	h.lastTxBytes = txB
	h.lastNetTS = nowS

	s := healthSample{
		TS:     nowS,
		CPU:    cpuPct,
		Mem:    combPct,
		Phys:   physPct,
		Zram:   zramPct,
		Temp:   tempC,
		RxMbps: rxMbps,
		TxMbps: txMbps,
		Load1:  l1,
	}
	h.latest = s
	h.latestProt = computeProtectionScore(s, freePct, wanUp, zTotMB > 0)
	h.latestMeta = map[string]any{
		"phys_used_mb": physUsedMB,
		"phys_tot_mb":  physTotMB,
		"zram_used_mb": zUsedMB,
		"zram_tot_mb":  zTotMB,
		"avail_mb":     availMB,
		"mem_tot_mb":   totMB,
		"flash_free":   freeMB,
		"flash_tot":    storTotMB,
		"flash_pct":    100 - freePct,
		"wan_up":       wanUp,
	}

	h.live = appendRing(h.live, s, healthMaxLive)
	if h.lastHourTS == 0 || nowS-h.lastHourTS >= 60 {
		h.hour = appendRing(h.hour, s, healthMaxHour)
		h.lastHourTS = nowS
	}
	if h.lastDayTS == 0 || nowS-h.lastDayTS >= 900 {
		h.day = appendRing(h.day, s, healthMaxDay)
		h.lastDayTS = nowS
	}
	if h.lastWeekTS == 0 || nowS-h.lastWeekTS >= 1800 {
		h.week = appendRing(h.week, s, healthMaxWeek)
		h.lastWeekTS = nowS
	}
	if forceSave || h.lastSaveTS == 0 || nowS-h.lastSaveTS >= 900 {
		h.saveLocked()
		h.lastSaveTS = nowS
	}
}

func (h *healthHistoryStore) saveLocked() {
	type diskDoc struct {
		Hour []healthSample `json:"h"`
		Day  []healthSample `json:"d"`
		Week []healthSample `json:"w"`
	}
	doc := diskDoc{Hour: h.hour, Day: h.day, Week: h.week}
	b, err := json.Marshal(doc)
	if err != nil {
		return
	}
	// Hard 96 KB tmpfs safety cap — trim oldest week/day samples until it fits.
	for len(b) > healthHistMaxBytes && (len(h.week) > 10 || len(h.day) > 10) {
		if len(h.week) > 10 {
			drop := len(h.week) / 5
			if drop < 5 {
				drop = 5
			}
			h.week = h.week[drop:]
		} else if len(h.day) > 10 {
			drop := len(h.day) / 5
			if drop < 4 {
				drop = 4
			}
			h.day = h.day[drop:]
		}
		doc = diskDoc{Hour: h.hour, Day: h.day, Week: h.week}
		b, err = json.Marshal(doc)
		if err != nil {
			return
		}
	}
	tmp := h.storagePath + ".tmp"
	if os.WriteFile(tmp, b, 0600) == nil {
		_ = os.Rename(tmp, h.storagePath)
	}
}

func (h *healthHistoryStore) load() {
	raw, err := os.ReadFile(h.storagePath)
	if err != nil {
		return
	}
	var doc struct {
		Hour []healthSample `json:"h"`
		Day  []healthSample `json:"d"`
		Week []healthSample `json:"w"`
	}
	if json.Unmarshal(raw, &doc) != nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(doc.Hour) > healthMaxHour {
		doc.Hour = doc.Hour[len(doc.Hour)-healthMaxHour:]
	}
	if len(doc.Day) > healthMaxDay {
		doc.Day = doc.Day[len(doc.Day)-healthMaxDay:]
	}
	if len(doc.Week) > healthMaxWeek {
		doc.Week = doc.Week[len(doc.Week)-healthMaxWeek:]
	}
	h.hour = doc.Hour
	h.day = doc.Day
	h.week = doc.Week
	if n := len(h.hour); n > 0 {
		h.lastHourTS = h.hour[n-1].TS
	}
	if n := len(h.day); n > 0 {
		h.lastDayTS = h.day[n-1].TS
	}
	if n := len(h.week); n > 0 {
		h.lastWeekTS = h.week[n-1].TS
	}
}

func (h *healthHistoryStore) snapshot(rng string) map[string]any {
	h.mu.RLock()
	defer h.mu.RUnlock()

	var series []healthSample
	switch rng {
	case "1h":
		series = append([]healthSample(nil), h.hour...)
		if len(series) < 2 {
			series = append([]healthSample(nil), h.live...)
		}
	case "24h":
		series = append([]healthSample(nil), h.day...)
		if len(series) < 2 {
			series = append([]healthSample(nil), h.hour...)
		}
		if len(series) < 2 {
			series = append([]healthSample(nil), h.live...)
		}
	case "7d":
		series = append([]healthSample(nil), h.week...)
		if len(series) < 2 {
			series = append([]healthSample(nil), h.day...)
		}
		if len(series) < 2 {
			series = append([]healthSample(nil), h.hour...)
		}
		if len(series) < 2 {
			series = append([]healthSample(nil), h.live...)
		}
	default:
		rng = "live"
		series = append([]healthSample(nil), h.live...)
	}
	usedB := 0
	if fi, err := os.Stat(h.storagePath); err == nil {
		usedB = int(fi.Size())
	}
	return map[string]any{
		"status":              "ok",
		"range":               rng,
		"latest":              h.latest,
		"meta":                h.latestMeta,
		"protection":          h.latestProt,
		"history":             series,
		"storage_used_bytes":  usedB,
		"storage_limit_bytes": healthHistMaxBytes,
		"counts": map[string]int{
			"live": len(h.live),
			"1h":   len(h.hour),
			"24h":  len(h.day),
			"7d":   len(h.week),
		},
	}
}

func startHealthHistoryManager() {
	healthMgr.load()
	healthMgr.sampleOnce(time.Now(), false)
	initHardwarePowerManager()
	go func() {
		// Brief 1s warm-up sample so CPU% delta is populated right away.
		time.Sleep(1500 * time.Millisecond)
		healthMgr.sampleOnce(time.Now(), true)
		hwPowerMgr.sampleOnce(time.Now(), true)
		t := time.NewTicker(5 * time.Second)
		defer t.Stop()
		for now := range t.C {
			healthMgr.sampleOnce(now, false)
			hwPowerMgr.sampleOnce(now, false)
		}
	}()
}

func collectHardwareSnapshot() map[string]any {
	readStr := func(p string) string {
		b, err := os.ReadFile(p)
		if err != nil {
			return ""
		}
		return strings.TrimSpace(strings.Trim(string(b), "\x00"))
	}

	// LEDs
	leds := []map[string]any{}
	if entries, err := os.ReadDir("/sys/class/leds"); err == nil {
		for _, e := range entries {
			dir := filepath.Join("/sys/class/leds", e.Name())
			br, _ := strconv.Atoi(readStr(filepath.Join(dir, "brightness")))
			maxBr, _ := strconv.Atoi(readStr(filepath.Join(dir, "max_brightness")))
			trigRaw := readStr(filepath.Join(dir, "trigger"))
			activeTrig := "none"
			for _, tok := range strings.Fields(trigRaw) {
				if strings.HasPrefix(tok, "[") && strings.HasSuffix(tok, "]") {
					activeTrig = strings.Trim(tok, "[]")
					break
				}
			}
			leds = append(leds, map[string]any{
				"name":           e.Name(),
				"brightness":     br,
				"max_brightness": maxBr,
				"trigger":        activeTrig,
			})
		}
	}

	// Voltage regulators
	regulators := []map[string]any{}
	if entries, err := os.ReadDir("/sys/class/regulator"); err == nil {
		for _, e := range entries {
			dir := filepath.Join("/sys/class/regulator", e.Name())
			name := readStr(filepath.Join(dir, "name"))
			uvStr := readStr(filepath.Join(dir, "microvolts"))
			if name == "" || name == "regulator-dummy" || uvStr == "" {
				continue
			}
			uv, err := strconv.ParseFloat(uvStr, 64)
			if err != nil || uv <= 0 {
				continue
			}
			state := readStr(filepath.Join(dir, "state"))
			if state == "" {
				state = "enabled"
			}
			regulators = append(regulators, map[string]any{
				"id":    e.Name(),
				"name":  name,
				"volts": math.Round((uv/1_000_000)*1000) / 1000,
				"state": state,
			})
		}
	}
	sort.Slice(regulators, func(i, j int) bool {
		return fmt.Sprint(regulators[i]["name"]) < fmt.Sprint(regulators[j]["name"])
	})

	// Hwmon voltage/current/power sensors (if present on hardware)
	powerSensors := []map[string]any{}
	hasCurr, hasPow, hasVolt := false, false, len(regulators) > 0
	if hms, err := os.ReadDir("/sys/class/hwmon"); err == nil {
		for _, h := range hms {
			dir := filepath.Join("/sys/class/hwmon", h.Name())
			hName := readStr(filepath.Join(dir, "name"))
			files, _ := os.ReadDir(dir)
			for _, f := range files {
				fn := f.Name()
				if !(strings.HasPrefix(fn, "in") || strings.HasPrefix(fn, "curr") || strings.HasPrefix(fn, "power")) || !strings.HasSuffix(fn, "_input") {
					continue
				}
				raw := readStr(filepath.Join(dir, fn))
				val, err := strconv.ParseFloat(raw, 64)
				if err != nil {
					continue
				}
				unit := "mV"
				kind := "voltage"
				if strings.HasPrefix(fn, "curr") {
					unit = "mA"
					kind = "current"
					hasCurr = true
				} else if strings.HasPrefix(fn, "power") {
					unit = "mW"
					kind = "power"
					val /= 1000.0
					hasPow = true
				} else {
					hasVolt = true
				}
				powerSensors = append(powerSensors, map[string]any{
					"name":  strings.TrimSpace(hName + " " + strings.TrimSuffix(fn, "_input")),
					"kind":  kind,
					"value": round1(val),
					"unit":  unit,
				})
			}
		}
	}

	// USB buses & attached devices
	usbDevices := []map[string]any{}
	if entries, err := os.ReadDir("/sys/bus/usb/devices"); err == nil {
		for _, e := range entries {
			nm := e.Name()
			if strings.Contains(nm, ":") {
				continue
			}
			dir := filepath.Join("/sys/bus/usb/devices", nm)
			prod := readStr(filepath.Join(dir, "product"))
			mfg := readStr(filepath.Join(dir, "manufacturer"))
			spd := readStr(filepath.Join(dir, "speed"))
			maxP := readStr(filepath.Join(dir, "bMaxPower"))
			vid := readStr(filepath.Join(dir, "idVendor"))
			pid := readStr(filepath.Join(dir, "idProduct"))
			if prod == "" && vid == "" {
				continue
			}
			isRoot := strings.HasPrefix(nm, "usb")
			usbDevices = append(usbDevices, map[string]any{
				"port":         nm,
				"product":      prod,
				"manufacturer": mfg,
				"speed_mbps":   spd,
				"max_power":    maxP,
				"vid_pid":      strings.Trim(vid+":"+pid, ":"),
				"is_root_hub":  isRoot,
			})
		}
	}
	sort.Slice(usbDevices, func(i, j int) bool {
		ri, _ := usbDevices[i]["is_root_hub"].(bool)
		rj, _ := usbDevices[j]["is_root_hub"].(bool)
		if ri != rj {
			return !ri
		}
		return fmt.Sprint(usbDevices[i]["port"]) < fmt.Sprint(usbDevices[j]["port"])
	})

	// Wi-Fi radios
	radios := []string{}
	if entries, err := os.ReadDir("/sys/class/ieee80211"); err == nil {
		for _, e := range entries {
			radios = append(radios, e.Name())
		}
	}
	sort.Strings(radios)

	// Buttons / GPIOs (safe read, optional)
	buttons := []map[string]string{}
	if rawG, err := os.ReadFile("/sys/kernel/debug/gpio"); err == nil {
		for _, line := range strings.Split(string(rawG), "\n") {
			low := strings.ToLower(line)
			if strings.Contains(low, "reset") || strings.Contains(low, "wps") || strings.Contains(low, "btn") || strings.Contains(low, "button") || strings.Contains(low, "mesh") || strings.Contains(low, "vbus") {
				buttons = append(buttons, map[string]string{
					"raw": strings.TrimSpace(line),
				})
				if len(buttons) >= 12 {
					break
				}
			}
		}
	}

	model := readStr("/tmp/sysinfo/model")
	if model == "" {
		model = readStr("/proc/device-tree/model")
	}

	return map[string]any{
		"status":            "ok",
		"model":             model,
		"leds":              leds,
		"regulators":        regulators,
		"power_sensors":     powerSensors,
		"usb_devices":       usbDevices,
		"radios":            radios,
		"buttons":           buttons,
		"voltage_supported": hasVolt,
		"current_supported": hasCurr,
		"power_supported":   hasPow,
	}
}

func registerHealthAndHardwareRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	mux.HandleFunc("/api/health-history", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				Action string `json:"action"`
			}
			_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req)
			switch req.Action {
			case "drop_caches":
				syscall.Sync()
				_ = os.WriteFile("/proc/sys/vm/drop_caches", []byte("1\n"), 0644)
				healthMgr.sampleOnce(time.Now(), false)
				resp := healthMgr.snapshot("live")
				resp["message"] = "Page caches dropped safely"
				writeObsJSON(w, r, resp)
				return
			case "clear_history":
				healthMgr.mu.Lock()
				healthMgr.hour = healthMgr.hour[:0]
				healthMgr.day = healthMgr.day[:0]
				healthMgr.week = healthMgr.week[:0]
				healthMgr.lastHourTS = 0
				healthMgr.lastDayTS = 0
				healthMgr.lastWeekTS = 0
				_ = os.Remove(healthMgr.storagePath)
				healthMgr.mu.Unlock()
				healthMgr.sampleOnce(time.Now(), true)
				resp := healthMgr.snapshot("7d")
				resp["message"] = "7-day history cleared"
				writeObsJSON(w, r, resp)
				return
			case "scan":
				healthMgr.sampleOnce(time.Now(), false)
			}
		}
		rng := r.URL.Query().Get("range")
		writeObsJSON(w, r, healthMgr.snapshot(rng))
	})

	mux.HandleFunc("/api/health-history/export", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		rng := r.URL.Query().Get("range")
		switch rng {
		case "live", "1h", "24h", "7d":
		default:
			rng = "7d"
		}
		snap := healthMgr.snapshot(rng)
		snap["exported_at"] = time.Now().Unix()
		b, err := json.MarshalIndent(snap, "", "  ")
		if err != nil {
			http.Error(w, `{"status":"error"}`, http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="maxnet-health-%s.json"`, rng))
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(b)
	})

	mux.HandleFunc("/api/hardware-info", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		rng := r.URL.Query().Get("range")
		if r.Method == http.MethodPost {
			var req struct {
				Action string `json:"action"`
				Range  string `json:"range"`
			}
			_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req)
			if req.Range != "" {
				rng = req.Range
			}
			switch req.Action {
			case "ack_outage":
				hwPowerMgr.mu.Lock()
				hwPowerMgr.state.UnackedOutage = false
				_ = hwPowerMgr.saveStateLocked()
				hwPowerMgr.mu.Unlock()
			case "clear_power_events":
				hwPowerMgr.mu.Lock()
				hwPowerMgr.state.OutageCount = 0
				hwPowerMgr.state.CleanRebootCount = 0
				hwPowerMgr.state.UnackedOutage = false
				hwPowerMgr.state.Events = []powerEvent{
					{
						TS:     time.Now().Unix(),
						Type:   "baseline",
						Reason: "Power log cleared",
						Detail: "Monitoring continues from current boot session.",
					},
				}
				_ = hwPowerMgr.saveStateLocked()
				hwPowerMgr.mu.Unlock()
			case "scan":
				hwPowerMgr.sampleOnce(time.Now(), false)
			}
		}
		writeObsJSON(w, r, collectHardwareSnapshotWithPower(rng))
	})
}
