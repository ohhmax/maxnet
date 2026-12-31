// MAXNET Router OS — perf_bench
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bufio"
	"bytes"
	"crypto/subtle"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"os"
	"os/exec"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	benchChunkSize  = 64 * 1024
	benchDefaultDL  = 16 * 1024 * 1024
	benchMaxBytes   = 256 * 1024 * 1024
	benchMaxStreamS = 16
	benchMinDLBytes = 64 * 1024
	benchMinStatGap = 220 * time.Millisecond
)

var (
	benchPayloadBuf = func() []byte {
		b := make([]byte, benchChunkSize)
		// Non-compressible xorshift32 pattern so HTTP/link compression cannot inflate throughput
		var x uint32 = 0x6d2b79f5
		for i := range b {
			x ^= x << 13
			x ^= x >> 17
			x ^= x << 5
			b[i] = byte(x)
		}
		return b
	}()
	benchStatMu    sync.Mutex
	benchPrevWork  uint64
	benchPrevSirq  uint64
	benchPrevTotal uint64
	benchPrevAt    time.Time
	benchLastCPU   float64
	benchLastSirq  float64
)

type benchSysSnap struct {
	CPUPct         float64 `json:"cpu_pct"`
	SoftirqPct     float64 `json:"sirq_pct"`
	CPUCurMHz      int     `json:"cpu_cur_mhz"`
	MemTotalKB     uint64  `json:"mem_total_kb"`
	MemFreeKB      uint64  `json:"mem_free_kb"`
	MemAvailKB     uint64  `json:"mem_avail_kb"`
	MemUsedPct     float64 `json:"mem_used_pct"`
	SlabKB         uint64  `json:"slab_kb"`
	SUnreclaimKB   uint64  `json:"sunreclaim_kb"`
	StoragePct     float64 `json:"storage_pct"`
	StorageUsedMB  float64 `json:"storage_used_mb"`
	StorageTotalMB float64 `json:"storage_total_mb"`
	TempC          float64 `json:"temp_c"`
	Load1          float64 `json:"load1"`
	Load5          float64 `json:"load5"`
	UptimeS        uint64  `json:"uptime_s"`
}

func readBenchStorage() (usedMB, totalMB, pct float64) {
	var fs syscall.Statfs_t
	err := syscall.Statfs("/overlay", &fs)
	if err != nil || fs.Blocks == 0 {
		err = syscall.Statfs("/", &fs)
	}
	if err != nil || fs.Blocks == 0 {
		return 0, 0, 0
	}
	bsize := uint64(fs.Bsize)
	total := fs.Blocks * bsize
	avail := fs.Bavail * bsize
	if avail > total {
		avail = total
	}
	used := total - avail
	totalMB = math.Round((float64(total)/1048576.0)*10) / 10
	usedMB = math.Round((float64(used)/1048576.0)*10) / 10
	pct = math.Round((float64(used)/float64(total))*1000) / 10
	return usedMB, totalMB, pct
}

func readBenchSys() benchSysSnap {
	var snap benchSysSnap
	now := time.Now()
	benchStatMu.Lock()
	// Hold at least benchMinStatGap between /proc/stat samples so rapid probes do not create noisy 0%/100% spikes
	if benchPrevTotal > 0 && now.Sub(benchPrevAt) < benchMinStatGap {
		snap.CPUPct = benchLastCPU
		snap.SoftirqPct = benchLastSirq
		benchStatMu.Unlock()
	} else {
		benchStatMu.Unlock()
		if f, err := os.Open("/proc/stat"); err == nil {
			sc := bufio.NewScanner(f)
			if sc.Scan() {
				fields := strings.Fields(sc.Text())
				if len(fields) >= 5 && fields[0] == "cpu" {
					parse := func(i int) uint64 {
						if i >= len(fields) {
							return 0
						}
						v, _ := strconv.ParseUint(fields[i], 10, 64)
						return v
					}
					user, nice, sys, idle := parse(1), parse(2), parse(3), parse(4)
					iowait, irq, sirq := parse(5), parse(6), parse(7)
					work := user + nice + sys + irq + sirq
					total := work + idle + iowait
					benchStatMu.Lock()
					if benchPrevTotal > 0 && total > benchPrevTotal {
						dt := float64(total - benchPrevTotal)
						if work >= benchPrevWork {
							benchLastCPU = math.Round((float64(work-benchPrevWork)/dt)*1000) / 10
						}
						if sirq >= benchPrevSirq {
							benchLastSirq = math.Round((float64(sirq-benchPrevSirq)/dt)*1000) / 10
						}
					}
					snap.CPUPct = benchLastCPU
					snap.SoftirqPct = benchLastSirq
					benchPrevWork, benchPrevSirq, benchPrevTotal, benchPrevAt = work, sirq, total, now
					benchStatMu.Unlock()
				}
			}
			f.Close()
		}
	}
	if b, err := os.ReadFile("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq"); err == nil {
		if khz, err := strconv.Atoi(strings.TrimSpace(string(b))); err == nil && khz > 0 {
			snap.CPUCurMHz = khz / 1000
		}
	}
	if f, err := os.Open("/proc/meminfo"); err == nil {
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			parts := strings.Fields(sc.Text())
			if len(parts) < 2 {
				continue
			}
			v, _ := strconv.ParseUint(parts[1], 10, 64)
			switch parts[0] {
			case "MemTotal:":
				snap.MemTotalKB = v
			case "MemFree:":
				snap.MemFreeKB = v
			case "MemAvailable:":
				snap.MemAvailKB = v
			case "Slab:":
				snap.SlabKB = v
			case "SUnreclaim:":
				snap.SUnreclaimKB = v
			}
		}
		f.Close()
	}
	if snap.MemTotalKB > 0 {
		used := snap.MemTotalKB
		if snap.MemAvailKB <= snap.MemTotalKB {
			used = snap.MemTotalKB - snap.MemAvailKB
		}
		snap.MemUsedPct = math.Round((float64(used)/float64(snap.MemTotalKB))*1000) / 10
	}
	snap.StorageUsedMB, snap.StorageTotalMB, snap.StoragePct = readBenchStorage()
	if b, err := os.ReadFile("/proc/loadavg"); err == nil {
		parts := strings.Fields(string(b))
		if len(parts) >= 2 {
			snap.Load1, _ = strconv.ParseFloat(parts[0], 64)
			snap.Load5, _ = strconv.ParseFloat(parts[1], 64)
		}
	}
	if b, err := os.ReadFile("/proc/uptime"); err == nil {
		parts := strings.Fields(string(b))
		if len(parts) >= 1 {
			up, _ := strconv.ParseFloat(parts[0], 64)
			snap.UptimeS = uint64(up)
		}
	}
	snap.TempC = readTemp()
	return snap
}

func isIperf3Running() bool {
	out, err := exec.Command("pidof", "iperf3").Output()
	return err == nil && strings.TrimSpace(string(out)) != ""
}

func writeBenchJSON(w http.ResponseWriter, status int, payload interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func benchRequireAuth(w http.ResponseWriter, r *http.Request) bool {
	if !isTokenValid(extractAuthTokenFromRequest(r)) {
		writeBenchJSON(w, http.StatusUnauthorized, map[string]interface{}{
			"status":  "error",
			"message": "Authentication required",
		})
		return false
	}
	return true
}

func handleBenchStatus(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	iperfPath, err := exec.LookPath("iperf3")
	installed := err == nil && iperfPath != ""
	writeBenchJSON(w, http.StatusOK, map[string]interface{}{
		"status":           "ok",
		"iperf3_installed": installed,
		"iperf3_path":      iperfPath,
		"iperf3_running":   installed && isIperf3Running(),
		"sys":              readBenchSys(),
	})
}

func handleBenchTelemetry(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	writeBenchJSON(w, http.StatusOK, map[string]interface{}{
		"status": "ok",
		"ts_ns":  time.Now().UnixNano(),
		"sys":    readBenchSys(),
	})
}

func handleBenchPing(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	// Ultra-lightweight response body for accurate RTT / RFC 3550 jitter / loaded bufferbloat probes
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Pragma", "no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = io.WriteString(w, `{"ok":1,"t":`+strconv.FormatInt(time.Now().UnixNano(), 10)+`}`)
}

func handleBenchDownload(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.Header().Set("Content-Encoding", "identity")
	w.Header().Set("X-Content-Type-Options", "nosniff")

	// Time-boxed sustained streaming mode (?seconds=1..16) for consistent steady-state tests from 10 Mbps to 1 Gbps
	if qs := r.URL.Query().Get("seconds"); qs != "" {
		secs, err := strconv.ParseFloat(qs, 64)
		if err != nil || secs < 0.5 {
			secs = 8
		}
		if secs > benchMaxStreamS {
			secs = benchMaxStreamS
		}
		deadline := time.Now().Add(time.Duration(secs * float64(time.Second)))
		ctx := r.Context()
		w.WriteHeader(http.StatusOK)
		flusher, _ := w.(http.Flusher)
		var sent int64
		for sent < benchMaxBytes && time.Now().Before(deadline) {
			select {
			case <-ctx.Done():
				return
			default:
			}
			nw, err := w.Write(benchPayloadBuf)
			if err != nil {
				return
			}
			sent += int64(nw)
			if flusher != nil && sent%(256*1024) == 0 {
				flusher.Flush()
			}
		}
		return
	}

	n := int64(benchDefaultDL)
	if q := r.URL.Query().Get("bytes"); q != "" {
		if v, err := strconv.ParseInt(q, 10, 64); err == nil {
			n = v
		}
	}
	if n < benchMinDLBytes {
		n = benchMinDLBytes
	}
	if n > benchMaxBytes {
		n = benchMaxBytes
	}
	w.Header().Set("Content-Length", strconv.FormatInt(n, 10))
	w.WriteHeader(http.StatusOK)

	ctx := r.Context()
	rem := n
	for rem > 0 {
		select {
		case <-ctx.Done():
			return
		default:
		}
		chunk := benchPayloadBuf
		if rem < int64(len(chunk)) {
			chunk = chunk[:rem]
		}
		nw, err := w.Write(chunk)
		if err != nil {
			return
		}
		rem -= int64(nw)
	}
}

func handleBenchUpload(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeBenchJSON(w, http.StatusMethodNotAllowed, map[string]interface{}{"status": "error", "message": "POST required"})
		return
	}
	select {
	case peerBenchSem <- struct{}{}:
		defer func() { <-peerBenchSem }()
	default:
		writeBenchJSON(w, http.StatusTooManyRequests, map[string]interface{}{"status": "error", "message": "Benchmark busy"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, benchMaxBytes)
	start := time.Now()
	sinkBuf := make([]byte, benchChunkSize)
	written, err := io.CopyBuffer(io.Discard, r.Body, sinkBuf)
	elapsed := time.Since(start)
	elapsedMS := float64(elapsed.Microseconds()) / 1000.0
	if elapsedMS < 0.1 {
		elapsedMS = 0.1
	}
	mbps := (float64(written) * 8.0) / (elapsedMS * 1000.0)
	if err != nil && written == 0 {
		writeBenchJSON(w, http.StatusBadRequest, map[string]interface{}{"status": "error", "message": err.Error()})
		return
	}
	writeBenchJSON(w, http.StatusOK, map[string]interface{}{
		"status":     "ok",
		"bytes":      written,
		"elapsed_ms": math.Round(elapsedMS*100) / 100,
		"mbps":       math.Round(mbps*100) / 100,
	})
}

func handleBenchIperf3(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeBenchJSON(w, http.StatusMethodNotAllowed, map[string]interface{}{"status": "error", "message": "POST required"})
		return
	}
	iperfPath, err := exec.LookPath("iperf3")
	if err != nil || iperfPath == "" {
		writeBenchJSON(w, http.StatusOK, map[string]interface{}{"status": "not_installed", "iperf3_installed": false, "message": "iperf3 is not installed"})
		return
	}
	var body struct {
		Action string `json:"action"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body)
	switch body.Action {
	case "stop":
		_ = exec.Command("killall", "iperf3").Run()
		time.Sleep(150 * time.Millisecond)
		writeBenchJSON(w, http.StatusOK, map[string]interface{}{"status": "ok", "iperf3_installed": true, "iperf3_running": isIperf3Running()})
	case "start":
		if !isIperf3Running() {
			cmd := exec.Command(iperfPath, "-s", "-D", "-p", "5201")
			_ = cmd.Run()
			time.Sleep(200 * time.Millisecond)
		}
		writeBenchJSON(w, http.StatusOK, map[string]interface{}{"status": "ok", "iperf3_installed": true, "iperf3_running": isIperf3Running(), "port": 5201})
	default:
		writeBenchJSON(w, http.StatusOK, map[string]interface{}{"status": "ok", "iperf3_installed": true, "iperf3_running": isIperf3Running()})
	}
}

var peerBenchSem = make(chan struct{}, 2)

func peerBenchAllowed(r *http.Request) bool {
	if isLoopbackRequest(r) {
		return true
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	host = strings.Split(strings.Trim(host, "[]"), "%")[0]
	ip := net.ParseIP(host)
	if ip == nil {
		return false
	}
	if !isPrivateOrLoopbackIP(ip) {
		// Reject IPv4 link-local 169.254.0.0/16 and public IPs; allow IPv6 link-local only if mesh secret valid.
		if ip.To4() != nil || !ip.IsLinkLocalUnicast() {
			return false
		}
	}
	// Require either valid admin session token or valid mesh peer secret header.
	if streamTokenValidator(extractStreamToken(r)) {
		return true
	}
	meshHdr := strings.TrimSpace(r.Header.Get("X-Maxnet-Mesh-Secret"))
	if meshHdr != "" && isValidMeshPeerSecret(meshHdr) {
		return true
	}
	return false
}

func isValidMeshPeerSecret(provided string) bool {
	raw, err := os.ReadFile("/etc/maxnet/mesh.conf")
	if err != nil {
		return false
	}
	var secret string
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "MESH_SECRET=") {
			secret = strings.Trim(strings.TrimPrefix(line, "MESH_SECRET="), "\"'")
			break
		}
	}
	if len(secret) < 16 {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(provided), []byte(secret)) == 1
}

func handlePeerBenchPing(w http.ResponseWriter, r *http.Request) {
	if !peerBenchAllowed(r) {
		writeBenchJSON(w, http.StatusForbidden, map[string]interface{}{"status": "error", "message": "LAN/mesh peer only"})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate")
	w.WriteHeader(http.StatusOK)
	_, _ = io.WriteString(w, `{"ok":1,"t":`+strconv.FormatInt(time.Now().UnixNano(), 10)+`}`)
}

func handlePeerBenchDownload(w http.ResponseWriter, r *http.Request) {
	if !peerBenchAllowed(r) {
		writeBenchJSON(w, http.StatusForbidden, map[string]interface{}{"status": "error", "message": "LAN/mesh peer only"})
		return
	}
	select {
	case peerBenchSem <- struct{}{}:
		defer func() { <-peerBenchSem }()
	default:
		writeBenchJSON(w, http.StatusTooManyRequests, map[string]interface{}{"status": "error", "message": "Benchmark busy"})
		return
	}
	secs := 4.0
	if qs := r.URL.Query().Get("seconds"); qs != "" {
		if v, err := strconv.ParseFloat(qs, 64); err == nil && v >= 1 && v <= 12 {
			secs = v
		}
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Encoding", "identity")
	w.WriteHeader(http.StatusOK)
	deadline := time.Now().Add(time.Duration(secs * float64(time.Second)))
	flusher, _ := w.(http.Flusher)
	ctx := r.Context()
	var sent int64
	for sent < benchMaxBytes && time.Now().Before(deadline) {
		select {
		case <-ctx.Done():
			return
		default:
		}
		nw, err := w.Write(benchPayloadBuf)
		if err != nil {
			return
		}
		sent += int64(nw)
		if flusher != nil && sent%(256*1024) == 0 {
			flusher.Flush()
		}
	}
}

func handlePeerBenchUpload(w http.ResponseWriter, r *http.Request) {
	if !peerBenchAllowed(r) {
		writeBenchJSON(w, http.StatusForbidden, map[string]interface{}{"status": "error", "message": "LAN/mesh peer only"})
		return
	}
	if r.Method != http.MethodPost {
		writeBenchJSON(w, http.StatusMethodNotAllowed, map[string]interface{}{"status": "error", "message": "POST required"})
		return
	}
	select {
	case peerBenchSem <- struct{}{}:
		defer func() { <-peerBenchSem }()
	default:
		writeBenchJSON(w, http.StatusTooManyRequests, map[string]interface{}{"status": "error", "message": "Benchmark busy"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, benchMaxBytes)
	sink := make([]byte, benchChunkSize)
	written, _ := io.CopyBuffer(io.Discard, r.Body, sink)
	writeBenchJSON(w, http.StatusOK, map[string]interface{}{"status": "ok", "bytes": written})
}

type benchNodeOption struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	IP       string `json:"ip"`
	Role     string `json:"role"`
	Online   bool   `json:"online"`
	Backhaul string `json:"backhaul,omitempty"`
}

type benchMeshListDevice struct {
	DeviceID string `json:"device_id"`
	Hostname string `json:"hostname"`
	Name     string `json:"name"`
	IP       string `json:"ip"`
	Mode     string `json:"mode"`
	Online   bool   `json:"online"`
	Backhaul struct {
		Type string `json:"type"`
	} `json:"backhaul"`
	Telemetry struct {
		Hostname string `json:"hostname"`
		LanIP    string `json:"lan_ip"`
	} `json:"telemetry"`
}

type benchNodesDeps struct {
	meshListURL   string
	selfHost      string
	selfID        string
	selfIP        string
	localMode     string
	ctrlIP        string
	ctrlID        string
	ctrlName      string
	defaultGW     func() string
	probeHello    func(ip string) (*MeshDiscoveryMsg, error)
	localBackhaul func() BackhaulInfo
	discoverLAN   func() []MeshDiscoveryMsg
}

func parseUsableBenchPeerIP(ipStr string) (net.IP, bool) {
	s := strings.TrimSpace(ipStr)
	if s == "" || strings.Contains(s, "%") {
		return nil, false
	}
	pip := net.ParseIP(s)
	if pip == nil || !isPrivateOrLoopbackIP(pip) || pip.IsLoopback() {
		return nil, false
	}
	if pip.To4() == nil && pip.IsLinkLocalUnicast() {
		return nil, false
	}
	return pip, true
}

func buildBenchNodesList(deps benchNodesDeps) []benchNodeOption {
	selfHost := strings.TrimSpace(deps.selfHost)
	if selfHost == "" {
		selfHost = "This Router"
	}
	selfID := strings.ToLower(strings.TrimSpace(deps.selfID))
	selfIP := strings.TrimSpace(deps.selfIP)
	localMode := normalizeOperationMode(deps.localMode)

	nodes := []benchNodeOption{
		{ID: "self", Name: selfHost + " (This Device)", IP: "self", Role: "local", Online: true},
	}
	seen := map[string]bool{}
	if deps.meshListURL != "" {
		cli := &http.Client{Timeout: 2 * time.Second}
		if resp, err := cli.Get(deps.meshListURL); err == nil {
			defer resp.Body.Close()
			var parsed struct {
				Devices []benchMeshListDevice `json:"devices"`
			}
			if json.NewDecoder(io.LimitReader(resp.Body, 256*1024)).Decode(&parsed) == nil {
				for _, d := range parsed.Devices {
					if !d.Online {
						continue
					}
					devID := strings.ToLower(strings.TrimSpace(d.DeviceID))
					if selfID != "" && devID == selfID {
						continue
					}
					ip := ""
					if telIP := strings.TrimSpace(d.Telemetry.LanIP); telIP != "" {
						if pip, ok := parseUsableBenchPeerIP(telIP); ok && pip.To4() != nil {
							ip = telIP
						}
					}
					if ip == "" {
						if dIP := strings.TrimSpace(d.IP); dIP != "" {
							if _, ok := parseUsableBenchPeerIP(dIP); ok {
								ip = dIP
							}
						}
					}
					if ip == "" || seen[ip] || (selfIP != "" && ip == selfIP) {
						continue
					}
					seen[ip] = true
					role := strings.TrimSpace(d.Mode)
					if role == "" {
						role = "node"
					}
					name := strings.TrimSpace(d.Telemetry.Hostname)
					if name == "" {
						name = strings.TrimSpace(d.Hostname)
					}
					if name == "" {
						name = strings.TrimSpace(d.Name)
					}
					if name == "" {
						name = ip
					}
					nodes = append(nodes, benchNodeOption{
						ID:       d.DeviceID,
						Name:     name,
						IP:       ip,
						Role:     role,
						Online:   d.Online,
						Backhaul: d.Backhaul.Type,
					})
				}
			}
		}
	}

	ctrlIP := strings.TrimSpace(deps.ctrlIP)
	ctrlID := strings.ToLower(strings.TrimSpace(deps.ctrlID))
	ctrlName := strings.TrimSpace(deps.ctrlName)
	isSatellite := localMode == "mesh_node" || localMode == "ap" || localMode == "repeater" || localMode == "bridge"
	if ctrlIP == "" && isSatellite && deps.defaultGW != nil {
		gw := strings.TrimSpace(deps.defaultGW())
		if _, ok := parseUsableBenchPeerIP(gw); ok && gw != selfIP && !seen[gw] && deps.probeHello != nil {
			if hello, err := deps.probeHello(gw); err == nil && hello != nil && hello.DeviceID != "" {
				if selfID == "" || !strings.EqualFold(hello.DeviceID, selfID) {
					ctrlIP = gw
					ctrlID = strings.ToLower(hello.DeviceID)
					ctrlName = strings.TrimSpace(hello.Hostname)
				}
			}
		}
	}
	if ctrlIP != "" {
		if _, ok := parseUsableBenchPeerIP(ctrlIP); ok && ctrlIP != selfIP && !seen[ctrlIP] {
			if ctrlName == "" && deps.probeHello != nil {
				if hello, err := deps.probeHello(ctrlIP); err == nil && hello != nil {
					if ctrlID == "" && hello.DeviceID != "" {
						ctrlID = strings.ToLower(hello.DeviceID)
					}
					ctrlName = strings.TrimSpace(hello.Hostname)
				}
			}
			if ctrlName == "" {
				ctrlName = ctrlIP
			}
			if ctrlID == "" {
				ctrlID = "controller"
			}
			bhType := ""
			if deps.localBackhaul != nil {
				bhType = deps.localBackhaul().Type
			}
			seen[ctrlIP] = true
			nodes = append(nodes, benchNodeOption{
				ID:       ctrlID,
				Name:     ctrlName,
				IP:       ctrlIP,
				Role:     "router",
				Online:   true,
				Backhaul: bhType,
			})
		}
	}

	if len(nodes) == 1 && deps.discoverLAN != nil {
		for _, d := range deps.discoverLAN() {
			devID := strings.ToLower(strings.TrimSpace(d.DeviceID))
			if selfID != "" && devID == selfID {
				continue
			}
			ip := strings.TrimSpace(d.IP)
			if _, ok := parseUsableBenchPeerIP(ip); !ok || seen[ip] || (selfIP != "" && ip == selfIP) {
				continue
			}
			seen[ip] = true
			role := strings.TrimSpace(d.Mode)
			if role == "" {
				role = "node"
			}
			name := strings.TrimSpace(d.Hostname)
			if name == "" {
				name = ip
			}
			bhType := ""
			if d.Backhaul != nil {
				bhType = d.Backhaul.Type
			}
			nodes = append(nodes, benchNodeOption{
				ID:       d.DeviceID,
				Name:     name,
				IP:       ip,
				Role:     role,
				Online:   true,
				Backhaul: bhType,
			})
		}
	}
	return nodes
}

func handleBenchNodes(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	selfHost, _ := os.Hostname()
	localMode := normalizeOperationMode(uciGet("maxnet_mesh.local.mode"))
	nodes := buildBenchNodesList(benchNodesDeps{
		meshListURL:   "http://127.0.0.1:7682/mesh/local/mesh_list",
		selfHost:      selfHost,
		selfID:        getLocalDeviceID(),
		selfIP:        getLocalLanIP(),
		localMode:     localMode,
		ctrlIP:        uciGet("maxnet_mesh.local.paired_controller_ip"),
		ctrlID:        uciGet("maxnet_mesh.local.paired_controller_id"),
		ctrlName:      uciGet("maxnet_mesh.local.paired_controller_name"),
		defaultGW:     readDefaultGatewayIP,
		probeHello:    probeHelloFn,
		localBackhaul: readLocalBackhaulStatus,
		discoverLAN:   discoverLANMaxnetNodes,
	})
	writeBenchJSON(w, http.StatusOK, map[string]interface{}{
		"status":     "ok",
		"self_role":  localMode,
		"local_mode": localMode,
		"nodes":      nodes,
	})
}

type benchStatsSummary struct {
	Min float64 `json:"min"`
	Avg float64 `json:"avg"`
	Max float64 `json:"max"`
	P50 float64 `json:"p50"`
	P90 float64 `json:"p90"`
	P95 float64 `json:"p95"`
	CV  float64 `json:"cv"`
	N   int     `json:"n"`
}

func computeBenchStats(vals []float64) benchStatsSummary {
	if len(vals) == 0 {
		return benchStatsSummary{}
	}
	cp := make([]float64, len(vals))
	copy(cp, vals)
	sort.Float64s(cp)
	sum := 0.0
	for _, v := range cp {
		sum += v
	}
	avg := sum / float64(len(cp))
	pct := func(p float64) float64 {
		idx := int(math.Ceil((p/100.0)*float64(len(cp)))) - 1
		if idx < 0 {
			idx = 0
		}
		if idx >= len(cp) {
			idx = len(cp) - 1
		}
		return cp[idx]
	}
	var vr float64
	for _, v := range cp {
		d := v - avg
		vr += d * d
	}
	sd := math.Sqrt(vr / float64(len(cp)))
	cv := 0.0
	if avg > 0 {
		cv = (sd / avg) * 100.0
	}
	r2 := func(x float64) float64 { return math.Round(x*100) / 100 }
	return benchStatsSummary{
		Min: r2(cp[0]), Avg: r2(avg), Max: r2(cp[len(cp)-1]),
		P50: r2(pct(50)), P90: r2(pct(90)), P95: r2(pct(95)), CV: r2(cv), N: len(cp),
	}
}

func formatBenchHostPort(ipStr string, port int) string {
	if strings.Contains(ipStr, ":") {
		return fmt.Sprintf("[%s]:%d", ipStr, port)
	}
	return fmt.Sprintf("%s:%d", ipStr, port)
}

func readLocalMeshPeerSecret() string {
	raw, err := os.ReadFile("/etc/maxnet/mesh.conf")
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(raw), "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "MESH_SECRET=") {
			return strings.Trim(strings.TrimPrefix(line, "MESH_SECRET="), "\"'")
		}
	}
	return ""
}

type benchMeshHeaderRT struct {
	base   http.RoundTripper
	secret string
}

func (rt benchMeshHeaderRT) RoundTrip(req *http.Request) (*http.Response, error) {
	if rt.secret != "" {
		r2 := req.Clone(req.Context())
		r2.Header.Set("X-Maxnet-Mesh-Secret", rt.secret)
		return rt.base.RoundTrip(r2)
	}
	return rt.base.RoundTrip(req)
}

var (
	benchNodeRunSem        = make(chan struct{}, 2)
	isAllowedBenchPeerIPFn = isAllowedBenchPeerIP
)

func isAllowedBenchPeerIP(ipStr string) bool {
	target := strings.TrimSpace(ipStr)
	if target == "" {
		return false
	}
	if ctrlIP := strings.TrimSpace(uciGet("maxnet_mesh.local.paired_controller_ip")); ctrlIP != "" && ctrlIP == target {
		return true
	}
	for _, p := range loadMeshPeers() {
		if strings.TrimSpace(p.IP) == target && strings.TrimSpace(p.SharedKey) != "" {
			return true
		}
	}
	return false
}

func handleBenchNodeRun(w http.ResponseWriter, r *http.Request) {
	if !benchRequireAuth(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeBenchJSON(w, http.StatusMethodNotAllowed, map[string]interface{}{"status": "error", "message": "POST required"})
		return
	}
	select {
	case benchNodeRunSem <- struct{}{}:
		defer func() { <-benchNodeRunSem }()
	default:
		writeBenchJSON(w, http.StatusTooManyRequests, map[string]interface{}{"status": "error", "message": "Peer benchmark already running"})
		return
	}
	var req struct {
		TargetIP string `json:"target_ip"`
		Mode     string `json:"mode"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&req); err != nil {
		writeBenchJSON(w, http.StatusBadRequest, map[string]interface{}{"status": "error", "message": "Invalid JSON"})
		return
	}
	ipStr := strings.TrimSpace(req.TargetIP)
	ip, ok := parseUsableBenchPeerIP(ipStr)
	if !ok || ip == nil {
		writeBenchJSON(w, http.StatusBadRequest, map[string]interface{}{"status": "error", "message": "Target must be a valid private LAN/mesh router IP"})
		return
	}
	if !isAllowedBenchPeerIPFn(ipStr) {
		writeBenchJSON(w, http.StatusForbidden, map[string]interface{}{"status": "error", "message": "Target IP is not a paired MAXNET mesh peer"})
		return
	}
	durS := 4
	idleN := 12
	if req.Mode == "deep" {
		durS = 7
		idleN = 20
	}

	httpCli := &http.Client{
		Timeout: time.Duration(durS+4) * time.Second,
		Transport: benchMeshHeaderRT{
			base: &http.Transport{
				TLSClientConfig:   &tls.Config{InsecureSkipVerify: true},
				DisableKeepAlives: false,
			},
			secret: readLocalMeshPeerSecret(),
		},
	}
	baseURL := "http://" + formatBenchHostPort(ipStr, 7682)
	probeOnce := func(url string) (float64, error) {
		t0 := time.Now()
		resp, err := httpCli.Get(url)
		if err != nil {
			return 0, err
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return 0, fmt.Errorf("HTTP %d", resp.StatusCode)
		}
		return float64(time.Since(t0).Microseconds()) / 1000.0, nil
	}

	// Probe HTTP :7682 first, fall back to HTTPS :443 for strict mesh peers
	if _, err := probeOnce(baseURL + "/bench/peer/ping?w=0"); err != nil {
		alt := "https://" + formatBenchHostPort(ipStr, 443)
		if _, err2 := probeOnce(alt + "/bench/peer/ping?w=0"); err2 != nil {
			writeBenchJSON(w, http.StatusBadGateway, map[string]interface{}{"status": "error", "message": "Peer router bench endpoint unreachable: " + err.Error()})
			return
		}
		baseURL = alt
	}

	type seriesPt struct {
		T       float64  `json:"t"`
		DL      *float64 `json:"dl,omitempty"`
		UL      *float64 `json:"ul,omitempty"`
		Ping    *float64 `json:"ping,omitempty"`
		CPU     *float64 `json:"cpu,omitempty"`
		RAM     *float64 `json:"ram,omitempty"`
		Storage *float64 `json:"storage,omitempty"`
	}
	tStart := time.Now()
	el := func() float64 { return math.Round(time.Since(tStart).Seconds()*100) / 100 }
	var series []seriesPt
	var mu sync.Mutex
	addPt := func(p seriesPt) {
		mu.Lock()
		p.T = el()
		series = append(series, p)
		mu.Unlock()
	}
	fPtr := func(v float64) *float64 { x := math.Round(v*100) / 100; return &x }
	sysBefore := readBenchSys()
	addPt(seriesPt{CPU: fPtr(sysBefore.CPUPct), RAM: fPtr(sysBefore.MemUsedPct), Storage: fPtr(sysBefore.StoragePct)})

	// Phase 1: Idle RTT + RFC 3550 jitter
	var idleRtts []float64
	lossCnt := 0
	rfcJ := 0.0
	for i := 0; i < idleN; i++ {
		ms, err := probeOnce(fmt.Sprintf("%s/bench/peer/ping?i=%d", baseURL, i))
		if err != nil {
			lossCnt++
			continue
		}
		idleRtts = append(idleRtts, ms)
		if len(idleRtts) > 1 {
			d := math.Abs(ms - idleRtts[len(idleRtts)-2])
			rfcJ += (d - rfcJ) / 16.0
		}
		addPt(seriesPt{Ping: fPtr(ms)})
		time.Sleep(45 * time.Millisecond)
	}
	idleSt := computeBenchStats(idleRtts)
	lossPct := math.Round((float64(lossCnt)/float64(idleN))*1000) / 10.0

	// Phase 2: Router-to-Router Download + Loaded Ping
	var dlBuckets []float64
	var dlLoaded []float64
	dlDone := make(chan struct{})
	var dlWG sync.WaitGroup
	dlWG.Add(1)
	go func() {
		defer dlWG.Done()
		pi := 0
		for {
			select {
			case <-dlDone:
				return
			default:
			}
			if ms, err := probeOnce(fmt.Sprintf("%s/bench/peer/ping?dl=%d", baseURL, pi)); err == nil {
				mu.Lock()
				dlLoaded = append(dlLoaded, ms)
				mu.Unlock()
				addPt(seriesPt{Ping: fPtr(ms)})
			}
			pi++
			time.Sleep(300 * time.Millisecond)
		}
	}()
	dlStart := time.Now()
	var dlTotal int64
	if resp, err := httpCli.Get(fmt.Sprintf("%s/bench/peer/download?seconds=%d", baseURL, durS)); err == nil {
		buf := make([]byte, benchChunkSize)
		bT, bBytes := dlStart, int64(0)
		for {
			n, er := resp.Body.Read(buf)
			if n > 0 {
				dlTotal += int64(n)
				if dt := time.Since(bT).Seconds(); dt >= 0.25 {
					mbps := (float64(dlTotal-bBytes) * 8.0) / (dt * 1e6)
					dlBuckets = append(dlBuckets, mbps)
					s := readBenchSys()
					addPt(seriesPt{DL: fPtr(mbps), CPU: fPtr(s.CPUPct), RAM: fPtr(s.MemUsedPct), Storage: fPtr(s.StoragePct)})
					bT, bBytes = time.Now(), dlTotal
				}
			}
			if er != nil {
				break
			}
		}
		resp.Body.Close()
	}
	close(dlDone)
	dlWG.Wait()
	if len(dlBuckets) == 0 && dlTotal > 0 {
		dlBuckets = append(dlBuckets, (float64(dlTotal)*8.0)/(math.Max(0.1, time.Since(dlStart).Seconds())*1e6))
	}
	dlSt := computeBenchStats(dlBuckets)

	// Phase 3: Router-to-Router Upload + Loaded Ping
	var ulBuckets []float64
	var ulLoaded []float64
	ulDone := make(chan struct{})
	var ulWG sync.WaitGroup
	ulWG.Add(1)
	go func() {
		defer ulWG.Done()
		pi := 0
		for {
			select {
			case <-ulDone:
				return
			default:
			}
			if ms, err := probeOnce(fmt.Sprintf("%s/bench/peer/ping?ul=%d", baseURL, pi)); err == nil {
				mu.Lock()
				ulLoaded = append(ulLoaded, ms)
				mu.Unlock()
				addPt(seriesPt{Ping: fPtr(ms)})
			}
			pi++
			time.Sleep(300 * time.Millisecond)
		}
	}()
	ulStart := time.Now()
	ulDeadline := ulStart.Add(time.Duration(durS) * time.Second)
	var ulTotal int64
	chunk := make([]byte, 512*1024)
	if len(benchPayloadBuf) > 0 {
		for off := 0; off < len(chunk); off += len(benchPayloadBuf) {
			copy(chunk[off:], benchPayloadBuf)
		}
	}
	for time.Now().Before(ulDeadline) {
		ct := time.Now()
		reqUp, _ := http.NewRequest(http.MethodPost, baseURL+"/bench/peer/upload", bytes.NewReader(chunk))
		reqUp.Header.Set("Content-Type", "application/octet-stream")
		resp, err := httpCli.Do(reqUp)
		if err != nil {
			break
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		ulTotal += int64(len(chunk))
		if dt := time.Since(ct).Seconds(); dt > 0.005 {
			mbps := (float64(len(chunk)) * 8.0) / (dt * 1e6)
			ulBuckets = append(ulBuckets, mbps)
			s := readBenchSys()
			addPt(seriesPt{UL: fPtr(mbps), CPU: fPtr(s.CPUPct), RAM: fPtr(s.MemUsedPct), Storage: fPtr(s.StoragePct)})
		}
	}
	close(ulDone)
	ulWG.Wait()
	if len(ulBuckets) == 0 && ulTotal > 0 {
		ulBuckets = append(ulBuckets, (float64(ulTotal)*8.0)/(math.Max(0.1, time.Since(ulStart).Seconds())*1e6))
	}
	ulSt := computeBenchStats(ulBuckets)
	sysAfter := readBenchSys()

	var dlDeltas, ulDeltas []float64
	for _, v := range dlLoaded {
		d := v - idleSt.P50
		if d < 0 {
			d = 0
		}
		dlDeltas = append(dlDeltas, d)
	}
	for _, v := range ulLoaded {
		d := v - idleSt.P50
		if d < 0 {
			d = 0
		}
		ulDeltas = append(ulDeltas, d)
	}
	dlDSt := computeBenchStats(dlDeltas)
	ulDSt := computeBenchStats(ulDeltas)
	combined := append(append([]float64{}, dlLoaded...), ulLoaded...)
	loadedMed := idleSt.P50
	if len(combined) > 0 {
		loadedMed = computeBenchStats(combined).P50
	}
	rpm := 0
	if loadedMed > 0 {
		rpm = int(math.Round(60000.0 / loadedMed))
	}
	bloatMed := math.Round(((dlDSt.P50+ulDSt.P50)/2.0)*10) / 10
	bloatMax := math.Max(dlDSt.P50, ulDSt.P50)
	grade := "F"
	switch {
	case bloatMax < 5:
		grade = "A+"
	case bloatMax < 30:
		grade = "A"
	case bloatMax < 60:
		grade = "B"
	case bloatMax < 200:
		grade = "C"
	case bloatMax < 400:
		grade = "D"
	}
	dlPts := math.Min(20, (math.Log10(1+math.Max(0, dlSt.P90))/math.Log10(501))*20)
	ulPts := math.Min(15, (math.Log10(1+math.Max(0, ulSt.P90))/math.Log10(401))*15)
	pingPts := math.Max(0, 20-math.Max(0, idleSt.P50-2)*0.35)
	jitPts := math.Max(0, 15-math.Max(0, rfcJ-0.5)*1.1)
	bloatPts := 0.0
	if bloatMed <= 5 {
		bloatPts = 20
	} else if bloatMed <= 30 {
		bloatPts = 16 + ((30-bloatMed)/25)*3
	} else if bloatMed <= 60 {
		bloatPts = 11 + ((60-bloatMed)/30)*4
	} else if bloatMed <= 200 {
		bloatPts = 4 + ((200-bloatMed)/140)*6
	}
	stabPts := math.Max(0, 5-math.Max(0, ((dlSt.CV+ulSt.CV)/2)-8)*0.14)
	score := int(math.Round(math.Max(0, math.Min(100, dlPts+ulPts+pingPts+jitPts+bloatPts+stabPts+5-lossPct*2.5))))

	writeBenchJSON(w, http.StatusOK, map[string]interface{}{
		"status":           "ok",
		"target_ip":        ipStr,
		"elapsed_s":        el(),
		"idle_st":          idleSt,
		"dl_st":            dlSt,
		"ul_st":            ulSt,
		"dl_delta_st":      dlDSt,
		"ul_delta_st":      ulDSt,
		"rfc3550_jitter_ms": math.Round(rfcJ*100) / 100,
		"loss_pct":         lossPct,
		"bloat_med_ms":     bloatMed,
		"bloat_grade":      grade,
		"rpm":              rpm,
		"score":            score,
		"sys_before":       sysBefore,
		"sys_after":        sysAfter,
		"series":           series,
	})
}

func registerPerfBenchRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/bench/status", handleBenchStatus)
	mux.HandleFunc("/api/bench/telemetry", handleBenchTelemetry)
	mux.HandleFunc("/api/bench/ping", handleBenchPing)
	mux.HandleFunc("/api/bench/download", handleBenchDownload)
	mux.HandleFunc("/api/bench/upload", handleBenchUpload)
	mux.HandleFunc("/api/bench/iperf3", handleBenchIperf3)
	mux.HandleFunc("/api/bench/nodes", handleBenchNodes)
	mux.HandleFunc("/api/bench/node_run", handleBenchNodeRun)
	mux.HandleFunc("/bench/peer/ping", handlePeerBenchPing)
	mux.HandleFunc("/bench/peer/download", handlePeerBenchDownload)
	mux.HandleFunc("/bench/peer/upload", handlePeerBenchUpload)
}
