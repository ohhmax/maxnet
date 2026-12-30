// MAXNET Router OS — main
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bufio"
	"context"
	"crypto/sha1"
	"crypto/tls"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	wsPort          = ":7682"
	wsGUID          = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
	firmwareVer     = "v2.2.63"
	wsWriteTimeout  = 4 * time.Second
	authIdleSeconds = 604800
)

type WSClient struct {
	conn      net.Conn
	mu        sync.Mutex
	hidden    bool
	send      chan []byte
	done      chan struct{}
	closeOnce sync.Once
}

func (c *WSClient) close() {
	c.closeOnce.Do(func() {
		if c.done != nil {
			close(c.done)
		}
		if c.conn != nil {
			_ = c.conn.Close()
		}
	})
}

type Hub struct {
	clients map[*WSClient]bool
	mu      sync.RWMutex
}

var hub = &Hub{
	clients: make(map[*WSClient]bool),
}

func (h *Hub) Add(c *WSClient) {
	if c.send == nil {
		c.send = make(chan []byte, 8)
	}
	if c.done == nil {
		c.done = make(chan struct{})
	}
	h.mu.Lock()
	h.clients[c] = true
	h.mu.Unlock()
	h.startWriter(c)
}

func (h *Hub) TryReserve(maxClients int) (*WSClient, bool) {
	c := &WSClient{
		send: make(chan []byte, 8),
		done: make(chan struct{}),
	}
	h.mu.Lock()
	if len(h.clients) >= maxClients {
		h.mu.Unlock()
		return nil, false
	}
	h.clients[c] = true
	h.mu.Unlock()
	return c, true
}

func (h *Hub) startWriter(c *WSClient) {
	go func() {
		for {
			select {
			case <-c.done:
				return
			case msg := <-c.send:
				c.mu.Lock()
				conn := c.conn
				var err error
				if conn != nil {
					err = sendWSFrame(conn, msg)
				}
				c.mu.Unlock()
				if err != nil {
					h.Remove(c)
					return
				}
			}
		}
	}()
}

func (h *Hub) Remove(c *WSClient) {
	h.mu.Lock()
	_, ok := h.clients[c]
	if ok {
		delete(h.clients, c)
	}
	h.mu.Unlock()
	if ok {
		c.close()
	}
}

func (h *Hub) Broadcast(msg []byte) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for c := range h.clients {
		select {
		case c.send <- msg:
		default:
			// Drop oldest queued message so slow tabs never accumulate goroutines or stall broadcasts
			select {
			case <-c.send:
			default:
			}
			select {
			case c.send <- msg:
			default:
			}
		}
	}
}

func (h *Hub) Count() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
}

func (h *Hub) VisibleCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	n := 0
	for c := range h.clients {
		c.mu.Lock()
		vis := !c.hidden
		c.mu.Unlock()
		if vis {
			n++
		}
	}
	return n
}

func sendWSFrame(conn net.Conn, payload []byte) error {
	length := len(payload)
	var header []byte
	header = append(header, 0x81) // FIN + Text frame

	if length <= 125 {
		header = append(header, byte(length))
	} else if length <= 65535 {
		header = append(header, 126, byte(length>>8), byte(length&0xFF))
	} else {
		header = append(header, 127,
			byte(length>>56), byte(length>>48), byte(length>>40), byte(length>>32),
			byte(length>>24), byte(length>>16), byte(length>>8), byte(length&0xFF))
	}

	_ = conn.SetWriteDeadline(time.Now().Add(wsWriteTimeout))
	defer func() { _ = conn.SetWriteDeadline(time.Time{}) }()

	if _, err := conn.Write(header); err != nil {
		return err
	}
	_, err := conn.Write(payload)
	return err
}

func isLowerHex32(s string) bool {
	if len(s) != 32 {
		return false
	}
	for i := 0; i < 32; i++ {
		c := s[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
			return false
		}
	}
	return true
}

func isTokenValid(token string) bool {
	return isTokenValidInDir("/tmp/sessions", token)
}

func isTokenValidInDir(sessDir, token string) bool {
	cleanToken := strings.TrimSpace(token)
	if !isLowerHex32(cleanToken) {
		return false
	}
	sessionPath := filepath.Join(sessDir, cleanToken)
	info, err := os.Stat(sessionPath)
	if err != nil || info.IsDir() || info.Size() == 0 {
		return false
	}
	raw, err := os.ReadFile(sessionPath)
	if err != nil {
		return false
	}
	var doc struct {
		LastActive int64 `json:"last_active"`
		Created    int64 `json:"created"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return false
	}
	last := doc.LastActive
	if last <= 0 {
		last = doc.Created
	}
	if last > 0 && time.Now().Unix()-last > authIdleSeconds {
		_ = os.Remove(sessionPath)
		return false
	}
	return true
}

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" && !isTrustedStorageOrigin(r, origin) {
		http.Error(w, `{"error":"Forbidden"}`, http.StatusForbidden)
		return
	}
	token := r.URL.Query().Get("token")
	if token == "" {
		if c, err := r.Cookie("maxnet_token"); err == nil {
			token = c.Value
		}
	}

	if !isTokenValid(token) {
		http.Error(w, `{"error":"Unauthorized"}`, http.StatusUnauthorized)
		return
	}

	if strings.ToLower(r.Header.Get("Upgrade")) != "websocket" {
		http.Error(w, "Expected WebSocket", http.StatusBadRequest)
		return
	}

	key := r.Header.Get("Sec-WebSocket-Key")
	if key == "" {
		http.Error(w, "Missing Sec-WebSocket-Key", http.StatusBadRequest)
		return
	}

	// Enforce active client cap atomically BEFORE hijacking HTTP connection.
	const maxWSClients = 32
	client, ok := hub.TryReserve(maxWSClients)
	if !ok {
		http.Error(w, `{"error":"Too many connections"}`, http.StatusTooManyRequests)
		return
	}

	h := sha1.New()
	h.Write([]byte(key + wsGUID))
	accept := base64.StdEncoding.EncodeToString(h.Sum(nil))

	hj, ok := w.(http.Hijacker)
	if !ok {
		hub.Remove(client)
		http.Error(w, "Webserver doesn't support hijacking", http.StatusInternalServerError)
		return
	}
	conn, bufrw, err := hj.Hijack()
	if err != nil {
		hub.Remove(client)
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	handshake := "HTTP/1.1 101 Switching Protocols\r\n" +
		"Upgrade: websocket\r\n" +
		"Connection: Upgrade\r\n" +
		"Sec-WebSocket-Accept: " + accept + "\r\n\r\n"

	if _, err := bufrw.WriteString(handshake); err != nil {
		hub.Remove(client)
		_ = conn.Close()
		return
	}
	_ = bufrw.Flush()

	client.mu.Lock()
	client.conn = conn
	client.mu.Unlock()
	hub.startWriter(client)
	defer hub.Remove(client)

	// Send initial greeting & full status snapshot
	initialData := getTelemetrySnapshot()
	initialJSON, _ := json.Marshal(initialData)
	client.mu.Lock()
	_ = sendWSFrame(conn, initialJSON)
	client.mu.Unlock()

	const maxWSFrameBytes = 64 * 1024
	const wsReadTimeout = 120 * time.Second

	// Reader loop for keepalive pings / incoming client commands (preserve any pipelined bytes buffered during HTTP upgrade)
	reader := bufrw.Reader
	lastAuthCheck := time.Now()
	for {
		_ = conn.SetReadDeadline(time.Now().Add(wsReadTimeout))
		b1, err := reader.ReadByte()
		if err != nil {
			break
		}
		if time.Since(lastAuthCheck) > 30*time.Second {
			if !isTokenValid(token) {
				break
			}
			lastAuthCheck = time.Now()
		}
		b2, err := reader.ReadByte()
		if err != nil {
			break
		}

		opcode := b1 & 0x0F
		if opcode == 0x08 { // Close frame
			break
		}

		isMasked := (b2 & 0x80) != 0
		payloadLen := int(b2 & 0x7F)

		if payloadLen == 126 {
			var ext [2]byte
			if _, err := io.ReadFull(reader, ext[:]); err != nil {
				break
			}
			payloadLen = int(ext[0])<<8 | int(ext[1])
		} else if payloadLen == 127 {
			var ext [8]byte
			if _, err := io.ReadFull(reader, ext[:]); err != nil {
				break
			}
			n := binary.BigEndian.Uint64(ext[:])
			if n > uint64(maxWSFrameBytes) {
				break
			}
			payloadLen = int(n)
		}

		if payloadLen < 0 || payloadLen > maxWSFrameBytes {
			break
		}

		var mask [4]byte
		if isMasked {
			if _, err := io.ReadFull(reader, mask[:]); err != nil {
				break
			}
		}

		payload := make([]byte, payloadLen)
		if _, err := io.ReadFull(reader, payload); err != nil {
			break
		}

		if isMasked {
			for i := 0; i < payloadLen; i++ {
				payload[i] ^= mask[i%4]
			}
		}

		if opcode == 0x09 { // Ping
			// Reply Pong (opcode 0x0A) under client write mutex with deadline
			pong := []byte{0x8A, 0x00}
			client.mu.Lock()
			_ = conn.SetWriteDeadline(time.Now().Add(wsWriteTimeout))
			_, _ = conn.Write(pong)
			_ = conn.SetWriteDeadline(time.Time{})
			client.mu.Unlock()
		} else if opcode == 0x01 { // Text
			var req map[string]interface{}
			if err := json.Unmarshal(payload, &req); err == nil {
				if act, ok := req["action"].(string); ok {
					if act == "vis" {
						if hid, ok2 := req["hidden"].(bool); ok2 {
							client.mu.Lock()
							client.hidden = hid
							client.mu.Unlock()
						}
					} else if act == "status" || act == "sync" {
						fullStatus := getFullStatusSnapshot()
						if len(fullStatus) > 0 {
							client.mu.Lock()
							_ = sendWSFrame(conn, fullStatus)
							client.mu.Unlock()
						}
					}
				}
			}
		}
	}
}

type TelemetryPayload struct {
	Type          string  `json:"type"`
	Timestamp     int64   `json:"timestamp"`
	Firmware      string  `json:"firmware"`
	CpuPct        float64 `json:"cpu_pct"`
	RamPct        float64 `json:"ram_pct"`
	PhysUsedMb    int     `json:"phys_used_mb"`
	PhysTotalMb   int     `json:"phys_total_mb"`
	ZramUsedPct   float64 `json:"zram_used_pct"`
	TempC         float64 `json:"temp_c"`
	RxMbps        float64 `json:"rx_mbps"`
	TxMbps        float64 `json:"tx_mbps"`
	CombinedMbps  float64 `json:"combined_mbps"`
	WanRxBytes    uint64  `json:"wan_rx_bytes"`
	WanTxBytes    uint64  `json:"wan_tx_bytes"`
	ClientsOnline int     `json:"clients_online"`
	ActiveUplink  string  `json:"active_uplink"`
}

type telemetrySampler struct {
	prevWork         uint64
	prevTotal        uint64
	cpuMu            sync.Mutex
	prevRx           uint64
	prevTx           uint64
	prevTime         time.Time
	prevTrafficIface string
	trafficMu        sync.Mutex
}

var (
	defaultTelemetrySampler telemetrySampler
	apTelemetrySampler      telemetrySampler
)

func (s *telemetrySampler) readCPU() float64 {
	s.cpuMu.Lock()
	defer s.cpuMu.Unlock()
	f, err := os.Open("/proc/stat")
	if err != nil {
		return 0
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	if scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) >= 5 && fields[0] == "cpu" {
			var user, nice, sys, idle, iowait, irq, softirq uint64
			user, _ = strconv.ParseUint(fields[1], 10, 64)
			nice, _ = strconv.ParseUint(fields[2], 10, 64)
			sys, _ = strconv.ParseUint(fields[3], 10, 64)
			idle, _ = strconv.ParseUint(fields[4], 10, 64)
			if len(fields) >= 6 {
				iowait, _ = strconv.ParseUint(fields[5], 10, 64)
			}
			if len(fields) >= 7 {
				irq, _ = strconv.ParseUint(fields[6], 10, 64)
			}
			if len(fields) >= 8 {
				softirq, _ = strconv.ParseUint(fields[7], 10, 64)
			}

			work := user + nice + sys + irq + softirq
			total := work + idle + iowait

			if s.prevTotal > 0 && total > s.prevTotal {
				var dWork uint64
				if work >= s.prevWork {
					dWork = work - s.prevWork
				}
				dTotal := float64(total - s.prevTotal)
				s.prevWork = work
				s.prevTotal = total
				pct := (float64(dWork) / dTotal) * 100
				return math.Round(pct*10) / 10
			}
			s.prevWork = work
			s.prevTotal = total
		}
	}
	return 0
}

func readCPU() float64 {
	return defaultTelemetrySampler.readCPU()
}

func readMem() (ramPct float64, usedMb, totalMb int, zramPct float64) {
	f, err := os.Open("/proc/meminfo")
	if err != nil {
		return 0, 0, 0, 0
	}
	defer f.Close()

	var memTotal, memFree, memAvail, buffers, cached, swapTotal, swapFree uint64
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		parts := strings.Fields(scanner.Text())
		if len(parts) >= 2 {
			val, _ := strconv.ParseUint(parts[1], 10, 64)
			switch parts[0] {
			case "MemTotal:":
				memTotal = val
			case "MemFree:":
				memFree = val
			case "MemAvailable:":
				memAvail = val
			case "Buffers:":
				buffers = val
			case "Cached:":
				cached = val
			case "SwapTotal:":
				swapTotal = val
			case "SwapFree:":
				swapFree = val
			}
		}
	}

	if memAvail == 0 {
		memAvail = memFree + buffers + cached
	}
	totalMb = int(memTotal / 1024)
	if memAvail > memTotal {
		memAvail = memTotal
	}
	usedMb = int((memTotal - memAvail) / 1024)
	if totalMb > 0 {
		ramPct = math.Round((float64(usedMb)/float64(totalMb))*1000) / 10
	}
	if swapTotal > 0 {
		zramPct = math.Round((float64(swapTotal-swapFree)/float64(swapTotal))*1000) / 10
	}
	return
}

func readTemp() float64 {
	tempPaths := []string{
		"/sys/class/thermal/thermal_zone0/temp",
		"/sys/class/hwmon/hwmon0/temp1_input",
	}
	for _, p := range tempPaths {
		if data, err := os.ReadFile(p); err == nil {
			str := strings.TrimSpace(string(data))
			if val, err := strconv.ParseFloat(str, 64); err == nil {
				if val > 1000 {
					return math.Round((val/1000)*10) / 10
				}
				return val
			}
		}
	}
	return 39.0
}

func isDefaultIPv4Route(fields []string) bool {
	if len(fields) < 8 || fields[1] != "00000000" || fields[7] != "00000000" {
		return false
	}
	flags, err := strconv.ParseUint(fields[3], 16, 64)
	if err != nil || (flags&0x1) == 0 {
		return false
	}
	iface := fields[0]
	return iface != "" && iface != "lo" && iface != "br-lan"
}

func isVirtualStubIface(iface string) bool {
	return strings.HasPrefix(iface, "464-") || strings.HasPrefix(iface, "clat")
}

func detectActiveUplinkIface() string {
	// 1. Read true default route (Destination == 00000000, Mask == 00000000, RTF_UP set) with lowest metric,
	// ignoring /32 CLAT stub routes like 464-wan_usb6_4 that precede real uplinks (usb0/wan/pppoe-wan).
	if f, err := os.Open("/proc/net/route"); err == nil {
		defer f.Close()
		scanner := bufio.NewScanner(f)
		first := true
		bestIface := ""
		bestMetric := int(^uint(0) >> 1)
		bestIsStub := true
		for scanner.Scan() {
			if first {
				first = false
				continue
			}
			fields := strings.Fields(scanner.Text())
			if !isDefaultIPv4Route(fields) {
				continue
			}
			metric, err2 := strconv.Atoi(fields[6])
			if err2 != nil {
				metric = 0
			}
			iface := fields[0]
			isStub := isVirtualStubIface(iface)
			// Always prefer a real uplink interface over a 464XLAT/CLAT stub route.
			if bestIface == "" || (bestIsStub && !isStub) || (bestIsStub == isStub && metric < bestMetric) {
				bestIface = iface
				bestMetric = metric
				bestIsStub = isStub
			}
		}
		if bestIface != "" {
			if _, err := os.Stat(filepath.Join("/sys/class/net", bestIface)); err == nil {
				return bestIface
			}
		}
	}

	// 2. Fallback scan across PPPoE, USB tethering, Wi-Fi STA, and unbridged/non-DSA Ethernet WAN
	candidateIfaces := []string{"pppoe-wan", "usb0", "usb1", "wwan", "phy1-sta0", "phy0-sta0", "ncm0", "wan", "eth0"}
	for _, iface := range candidateIfaces {
		netDir := filepath.Join("/sys/class/net", iface)
		if _, err := os.Stat(netDir); err == nil {
			if _, brErr := os.Stat(filepath.Join(netDir, "brport")); brErr == nil {
				continue
			}
			if _, dsaErr := os.Stat(filepath.Join(netDir, "dsa")); dsaErr == nil {
				continue
			}
			return iface
		}
	}
	if matches, err := filepath.Glob("/sys/class/net/ppp*"); err == nil && len(matches) > 0 {
		return filepath.Base(matches[0])
	}
	if matches, err := filepath.Glob("/sys/class/net/usb*"); err == nil && len(matches) > 0 {
		return filepath.Base(matches[0])
	}
	return "usb0"
}

const maxSaneThroughputMbps = 5000.0

func computeTrafficRateMbps(prevIface, activeIface string, prevT, now time.Time, prevR, curR, prevTBytes, curTBytes uint64) (float64, float64) {
	if prevIface == "" || prevIface != activeIface || prevT.IsZero() {
		return 0, 0
	}
	if curR < prevR || curTBytes < prevTBytes {
		return 0, 0
	}
	dt := now.Sub(prevT).Seconds()
	if dt <= 0.3 || dt > 10.0 {
		return 0, 0
	}
	rx := math.Round((float64(curR-prevR)*8/(dt*1000000))*100) / 100
	tx := math.Round((float64(curTBytes-prevTBytes)*8/(dt*1000000))*100) / 100
	if rx > maxSaneThroughputMbps || tx > maxSaneThroughputMbps || rx < 0 || tx < 0 {
		return 0, 0
	}
	return rx, tx
}

func (s *telemetrySampler) readTraffic() (rxMbps, txMbps float64, totalRx, totalTx uint64, activeIface string) {
	activeIface = detectActiveUplinkIface()

	f, err := os.Open("/proc/net/dev")
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	now := time.Now()
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if strings.HasPrefix(line, activeIface+":") {
			parts := strings.Fields(line[len(activeIface)+1:])
			if len(parts) >= 9 {
				totalRx, _ = strconv.ParseUint(parts[0], 10, 64)
				totalTx, _ = strconv.ParseUint(parts[8], 10, 64)

				s.trafficMu.Lock()
				rxMbps, txMbps = computeTrafficRateMbps(s.prevTrafficIface, activeIface, s.prevTime, now, s.prevRx, totalRx, s.prevTx, totalTx)
				s.prevTrafficIface = activeIface
				s.prevRx = totalRx
				s.prevTx = totalTx
				s.prevTime = now
				s.trafficMu.Unlock()
				break
			}
		}
	}
	return
}

func readTraffic() (rxMbps, txMbps float64, totalRx, totalTx uint64, activeIface string) {
	return defaultTelemetrySampler.readTraffic()
}

func readClientsCount() int {
	data, err := os.ReadFile("/tmp/dhcp.leases")
	if err != nil {
		return 0
	}
	lines := strings.Split(strings.TrimSpace(string(data)), "\n")
	cnt := 0
	for _, l := range lines {
		if strings.TrimSpace(l) != "" {
			cnt++
		}
	}
	return cnt
}

func (s *telemetrySampler) snapshot() TelemetryPayload {
	cpu := s.readCPU()
	ramPct, usedMb, totalMb, zramPct := readMem()
	temp := readTemp()
	rxM, txM, totRx, totTx, activeIf := s.readTraffic()
	clients := readClientsCount()

	fw := getCachedFirmwareVer()

	comb := math.Round((rxM+txM)*100) / 100

	return TelemetryPayload{
		Type:          "telemetry",
		Timestamp:     time.Now().Unix(),
		Firmware:      fw,
		CpuPct:        cpu,
		RamPct:        ramPct,
		PhysUsedMb:    usedMb,
		PhysTotalMb:   totalMb,
		ZramUsedPct:   zramPct,
		TempC:         temp,
		RxMbps:        rxM,
		TxMbps:        txM,
		CombinedMbps:  comb,
		WanRxBytes:    totRx,
		WanTxBytes:    totTx,
		ClientsOnline: clients,
		ActiveUplink:  activeIf,
	}
}

var (
	fwVerCacheMu sync.Mutex
	fwVerCacheV  string
	fwVerCacheTS int64
)

func getCachedFirmwareVer() string {
	now := time.Now().Unix()
	fwVerCacheMu.Lock()
	defer fwVerCacheMu.Unlock()
	if fwVerCacheV != "" && now-fwVerCacheTS < 60 {
		return fwVerCacheV
	}
	fw := firmwareVer
	if data, err := os.ReadFile("/etc/maxnet_version"); err == nil {
		for _, l := range strings.Split(string(data), "\n") {
			if strings.HasPrefix(l, "VERSION=") {
				v := strings.TrimSpace(strings.TrimPrefix(l, "VERSION="))
				if v != "" {
					fw = "v" + strings.TrimPrefix(v, "v")
				}
			}
		}
	}
	fwVerCacheV = fw
	fwVerCacheTS = now
	return fw
}

func getTelemetrySnapshot() TelemetryPayload {
	return defaultTelemetrySampler.snapshot()
}

func findActiveSessionToken() string {
	entries, err := os.ReadDir("/tmp/sessions")
	if err != nil {
		return ""
	}
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if strings.HasPrefix(name, ".") || len(name) != 32 {
			continue
		}
		if !isTokenValid(name) {
			continue
		}
		return name
	}
	return ""
}

var (
	statusCacheMu       sync.Mutex
	statusCacheData     []byte
	statusCacheAt       time.Time
	statusCacheInflight bool
	statusCacheWaitCh   chan struct{}
)

const fullStatusCacheTTL = 6 * time.Second

func getFullStatusSnapshot() []byte {
	statusCacheMu.Lock()
	if len(statusCacheData) > 0 && time.Since(statusCacheAt) < fullStatusCacheTTL {
		out := statusCacheData
		statusCacheMu.Unlock()
		return out
	}
	if statusCacheInflight {
		ch := statusCacheWaitCh
		statusCacheMu.Unlock()
		<-ch
		statusCacheMu.Lock()
		out := statusCacheData
		statusCacheMu.Unlock()
		return out
	}
	ch := make(chan struct{})
	statusCacheInflight = true
	statusCacheWaitCh = ch
	statusCacheMu.Unlock()

	data := fetchFullStatusSnapshotUncached()

	statusCacheMu.Lock()
	if len(data) > 0 {
		statusCacheData = data
		statusCacheAt = time.Now()
	}
	statusCacheInflight = false
	close(ch)
	statusCacheMu.Unlock()
	return data
}

func fetchFullStatusSnapshotUncached() []byte {
	tok := findActiveSessionToken()
	if tok == "" {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/www/cgi-bin/status")
	cmd.Env = append(os.Environ(),
		"REQUEST_METHOD=GET",
		"QUERY_STRING=action=status&token="+tok,
		"HTTP_X_SESSION_TOKEN="+tok,
	)
	out, err := cmd.Output()
	if err != nil {
		return nil
	}
	parts := strings.SplitN(string(out), "\r\n\r\n", 2)
	if len(parts) < 2 {
		parts = strings.SplitN(string(out), "\n\n", 2)
	}
	if len(parts) >= 2 {
		body := strings.TrimSpace(parts[1])
		if strings.Contains(body, `"Unauthorized"`) {
			return nil
		}
		return []byte(body)
	}
	return nil
}

type peekConn struct {
	net.Conn
	r *bufio.Reader
}

func (c *peekConn) Read(p []byte) (int, error) {
	return c.r.Read(p)
}

type dualTLSListener struct {
	net.Listener
	tlsCfg    *tls.Config
	initOnce  sync.Once
	conns     chan net.Conn
	done      chan struct{}
	closeOnce sync.Once
	acceptErr error
	errMu     sync.Mutex
}

func (l *dualTLSListener) ensureStarted() {
	l.initOnce.Do(func() {
		l.conns = make(chan net.Conn, 64)
		l.done = make(chan struct{})
		peekSem := make(chan struct{}, 64)
		go func() {
			defer l.closeOnce.Do(func() { close(l.done) })
			for {
				conn, err := l.Listener.Accept()
				if err != nil {
					l.errMu.Lock()
					l.acceptErr = err
					l.errMu.Unlock()
					return
				}
				select {
				case peekSem <- struct{}{}:
				default:
					_ = conn.Close()
					continue
				}
				go func(c net.Conn) {
					defer func() { <-peekSem }()
					_ = c.SetReadDeadline(time.Now().Add(2 * time.Second))
					br := bufio.NewReader(c)
					first, pErr := br.Peek(1)
					_ = c.SetReadDeadline(time.Time{})
					if pErr != nil {
						_ = c.Close()
						return
					}
					var wrapped net.Conn
					if len(first) == 1 && first[0] == 0x16 && l.tlsCfg != nil {
						wrapped = tls.Server(&peekConn{Conn: c, r: br}, l.tlsCfg)
					} else {
						wrapped = &peekConn{Conn: c, r: br}
					}
					select {
					case l.conns <- wrapped:
					case <-l.done:
						_ = wrapped.Close()
					}
				}(conn)
			}
		}()
	})
}

func (l *dualTLSListener) Accept() (net.Conn, error) {
	l.ensureStarted()
	select {
	case c := <-l.conns:
		return c, nil
	case <-l.done:
		l.errMu.Lock()
		err := l.acceptErr
		l.errMu.Unlock()
		if err != nil {
			return nil, err
		}
		return nil, net.ErrClosed
	}
}

func (l *dualTLSListener) Close() error {
	l.ensureStarted()
	err := l.Listener.Close()
	l.closeOnce.Do(func() { close(l.done) })
	return err
}

func runCmdTimeout(timeout time.Duration, name string, args ...string) error {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	return exec.CommandContext(ctx, name, args...).Run()
}

func outputCmdTimeout(timeout time.Duration, name string, args ...string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	return exec.CommandContext(ctx, name, args...).Output()
}

func isPort7682UnauthUtilityPath(rawPath string) bool {
	p := path.Clean("/" + strings.TrimSpace(rawPath))
	switch p {
	case "/health", "/maxnet-root-ca.crt", "/daypart-ca.crt", "/api/daypart/ca.crt", "/favicon.ico", "/portal", "/s":
		return true
	}
	return strings.HasPrefix(p, "/portal/") || strings.HasPrefix(p, "/s/")
}

func gatePort7682Handler(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isPort7682UnauthUtilityPath(r.URL.Path) {
			if !isLoopbackRequest(r) && !isTokenValid(extractAuthTokenFromRequest(r)) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusForbidden)
				_, _ = w.Write([]byte(`{"status":"error","message":"Forbidden"}`))
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	// Clamp OOM score to -100 (matches rc.local & watchdog) to avoid kernel OOM deadlock on 512 MB routers
	_ = os.WriteFile("/proc/self/oom_score_adj", []byte("-100"), 0644)

	// Initialize CPU and Traffic baselines
	readCPU()
	readTraffic()

	// HTTP handlers
	http.HandleFunc("/ws", handleWebSocket)
	http.HandleFunc("/ws/terminal", handleTerminalWebSocket)
	registerStorageRoutes(http.DefaultServeMux)
	registerMeshHandlers()
	registerLANNameHandlers()
	registerObservatoryRoutes(http.DefaultServeMux)
	registerHealthAndHardwareRoutes(http.DefaultServeMux)
	registerDeviceInspectRoutes(http.DefaultServeMux)
	registerDiagRoutes(http.DefaultServeMux)
	registerPerfBenchRoutes(http.DefaultServeMux)
	registerSessionActivityRoutes(http.DefaultServeMux)
	startDeviceNetScheduleLoop()
	startDeviceQuotaLoop()
	startObservatoryManager()
	startHealthHistoryManager()
	startAdblockAndBlocksManager()
	startDaypartManager()
	go startMeshDiscoveryServer()
	go startMeshAutoDiscoveryLoop()
	go startUSBADBProxy()
	go startIPv6NDPManager()
	go startIPv4RepeaterManager()
	http.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
		hostname, _ := os.Hostname()
		if hostname == "" {
			hostname = "MAXNET"
		}
		fw := firmwareVer
		if data, err := os.ReadFile("/etc/maxnet_version"); err == nil {
			for _, l := range strings.Split(string(data), "\n") {
				if strings.HasPrefix(l, "VERSION=") {
					fw = strings.Trim(strings.TrimSpace(strings.TrimPrefix(l, "VERSION=")), `"'`)
				}
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":   "ok",
			"hostname": hostname,
			"firmware": fw,
		})
	})

	// Background 1-second telemetry broadcast loop (only collects snapshots while clients are connected)
	go func() {
		ticker := time.NewTicker(1 * time.Second)
		defer ticker.Stop()
		counter := 0
		for range ticker.C {
			if hub.VisibleCount() == 0 {
				continue
			}
			counter++
			telemetry := getTelemetrySnapshot()
			payload, err := json.Marshal(telemetry)
			if err == nil {
				hub.Broadcast(payload)
			}
			// Every 30 seconds broadcast full topology sync
			if counter%30 == 0 {
				full := getFullStatusSnapshot()
				if len(full) > 0 {
					hub.Broadcast(full)
				}
			}
		}
	}()

	ln, err := listenDualStackWithRetry(wsPort, 6, time.Second)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Server listen failed after 6 attempts: %v\n", err)
		os.Exit(1)
	}

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGTERM, syscall.SIGINT)
	go func() {
		<-sigCh
		obsCol.setEnabled(false)
		obsCol.removeDnsDropinNow()
		os.Exit(0)
	}()

	tlsCfg := newDynamicTLSConfig()
	go startTerminalServer(tlsCfg)
	go startUnifiedWebFrontends(tlsCfg)
	go startStorageProxy(tlsCfg)
	if _, certErr := getDynamicCertificate(nil); certErr == nil {
		fmt.Printf("[MAXNET-WSD] WebSocket Real-Time Telemetry Engine listening on %s (WS + WSS)\n", wsPort)
	} else {
		fmt.Printf("[MAXNET-WSD] WebSocket Real-Time Telemetry Engine listening on %s (WS, WSS ready on cert)\n", wsPort)
	}

	// :7682 remains LAN-bound for peer-to-peer mesh RPC (10.0.0.1 <-> 10.0.0.229); gate unauthenticated non-/mesh/* utility routes to loopback/auth.
	secWrap := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		applyWebSecurityHeaders(w, r)
		withAPIActivityTracker(gatePort7682Handler(withGoAPICSRFGuard(http.DefaultServeMux))).ServeHTTP(w, r)
	})
	srv := &http.Server{
		Handler:           secWrap,
		ReadHeaderTimeout: 15 * time.Second,
		IdleTimeout:       60 * time.Second,
		ErrorLog:          newRateLimitedTLSServerLogger(),
	}
	if err := srv.Serve(&dualTLSListener{Listener: ln, tlsCfg: tlsCfg}); err != nil && !errors.Is(err, http.ErrServerClosed) {
		fmt.Fprintf(os.Stderr, "Server failed: %v\n", err)
		os.Exit(1)
	}
}
