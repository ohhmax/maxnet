// MAXNET Router OS — usb_adb_proxy
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

const (
	usbADBProxyListenAddr = "127.0.0.1:15600"
	defaultADBServerAddr  = "127.0.0.1:5037"
	defaultUSBSlotMapPath = "/tmp/usb_slot_map.json"
	fallbackUSBDevsPath   = "/tmp/usb_devices.json"

	soOriginalDst        = 80 // Linux <linux/netfilter_ipv4.h> SO_ORIGINAL_DST
	maxUSBADBProxyConns  = 64
	usbADBIdleTimeout    = 5 * time.Minute
	maxADBTCPIPRearmKeys = 64
)

type usbSlotEntry struct {
	Serial     string `json:"serial"`
	Slot       int    `json:"slot"`
	VirtualIP  string `json:"virtual_ip"`
	ADBEnabled bool   `json:"adb_enabled"`
	Port       int    `json:"port"`
}

type usbSlotMapFile struct {
	Slots map[string]usbSlotEntry `json:"slots"`
}

type usbDeviceRecord struct {
	Serial     string `json:"serial"`
	VirtualIP  string `json:"virtual_ip"`
	ADBEnabled bool   `json:"adb_enabled"`
	DeviceType string `json:"device_type"`
}

// USBSlotDirectory caches Virtual IP -> ADB Serial mappings from tmpfs JSON files.
type USBSlotDirectory struct {
	slotMapPath string
	devicesPath string
	mu          sync.RWMutex
	lastPath    string
	lastModNS   int64
	ipToSerial  map[string]string
}

// NewUSBSlotDirectory builds a slot lookup directory backed by tmpfs JSON state.
func NewUSBSlotDirectory(slotMapPath, devicesPath string) *USBSlotDirectory {
	return &USBSlotDirectory{
		slotMapPath: slotMapPath,
		devicesPath: devicesPath,
		ipToSerial:  make(map[string]string),
	}
}

// LookupSerial returns the ADB serial assigned to virtualIP, reloading whenever the backing file updates.
func (d *USBSlotDirectory) LookupSerial(virtualIP string) (string, bool) {
	ip := strings.TrimSpace(virtualIP)
	if ip == "" {
		return "", false
	}

	d.reloadIfChanged()

	d.mu.RLock()
	ser, ok := d.ipToSerial[ip]
	d.mu.RUnlock()
	return ser, ok && ser != ""
}

func (d *USBSlotDirectory) reloadIfChanged() {
	path, modNS := d.pickActiveFile()
	if path == "" {
		return
	}

	d.mu.RLock()
	unchanged := (path == d.lastPath && modNS != 0 && modNS == d.lastModNS)
	d.mu.RUnlock()
	if unchanged {
		return
	}

	d.mu.Lock()
	defer d.mu.Unlock()

	path, modNS = d.pickActiveFile()
	if path == "" {
		return
	}
	if path == d.lastPath && modNS != 0 && modNS == d.lastModNS {
		return
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return
	}

	parsed := parseSlotMappings(data)
	if len(parsed) == 0 && path == d.slotMapPath && d.devicesPath != "" {
		if fbData, fbErr := os.ReadFile(d.devicesPath); fbErr == nil {
			parsed = parseSlotMappings(fbData)
		}
	}

	d.ipToSerial = parsed
	d.lastPath = path
	d.lastModNS = modNS
}

func (d *USBSlotDirectory) pickActiveFile() (string, int64) {
	if d.slotMapPath != "" {
		if st, err := os.Stat(d.slotMapPath); err == nil && st.Size() > 2 {
			return d.slotMapPath, st.ModTime().UnixNano()
		}
	}
	if d.devicesPath != "" {
		if st, err := os.Stat(d.devicesPath); err == nil && st.Size() > 2 {
			return d.devicesPath, st.ModTime().UnixNano()
		}
	}
	return "", 0
}

func parseSlotMappings(data []byte) map[string]string {
	out := make(map[string]string)

	var slotFile usbSlotMapFile
	if err := json.Unmarshal(data, &slotFile); err == nil && len(slotFile.Slots) > 0 {
		for k, entry := range slotFile.Slots {
			ip := entry.VirtualIP
			if ip == "" {
				ip = k
			}
			if ip != "" && entry.Serial != "" {
				out[ip] = entry.Serial
			}
		}
		return out
	}

	var devs []usbDeviceRecord
	if err := json.Unmarshal(data, &devs); err == nil {
		for _, dev := range devs {
			if dev.VirtualIP != "" && dev.Serial != "" && dev.DeviceType != "storage" {
				out[dev.VirtualIP] = dev.Serial
			}
		}
	}
	return out
}

// parseSockaddrIn extracts an IPv4 address and big-endian TCP port from a 16-byte Linux sockaddr_in.
func parseSockaddrIn(raw []byte) (net.IP, uint16, error) {
	if len(raw) < 8 {
		return nil, 0, fmt.Errorf("sockaddr_in too short: %d bytes", len(raw))
	}
	family := binary.LittleEndian.Uint16(raw[0:2])
	if family != syscall.AF_INET {
		return nil, 0, fmt.Errorf("unexpected address family: %d", family)
	}
	port := binary.BigEndian.Uint16(raw[2:4])
	ip := net.IPv4(raw[4], raw[5], raw[6], raw[7])
	return ip, port, nil
}

func originalDstIPv4(conn net.Conn) (net.IP, uint16, error) {
	tcpConn, ok := conn.(*net.TCPConn)
	if !ok {
		return nil, 0, errors.New("not a TCP connection")
	}
	rawConn, err := tcpConn.SyscallConn()
	if err != nil {
		return nil, 0, err
	}

	var buf [16]byte
	var sockErr error
	ctrlErr := rawConn.Control(func(fd uintptr) {
		optLen := uint32(len(buf))
		_, _, errno := syscall.Syscall6(
			syscall.SYS_GETSOCKOPT,
			fd,
			uintptr(syscall.SOL_IP),
			uintptr(soOriginalDst),
			uintptr(unsafe.Pointer(&buf[0])),
			uintptr(unsafe.Pointer(&optLen)),
			0,
		)
		if errno != 0 {
			sockErr = errno
		}
	})
	if ctrlErr != nil {
		return nil, 0, ctrlErr
	}
	if sockErr != nil {
		return nil, 0, sockErr
	}
	return parseSockaddrIn(buf[:])
}

func writeADBCommand(conn net.Conn, cmd string) error {
	pkt := fmt.Sprintf("%04x%s", len(cmd), cmd)
	if err := writeFull(conn, []byte(pkt)); err != nil {
		return err
	}
	var status [4]byte
	if _, err := io.ReadFull(conn, status[:]); err != nil {
		return err
	}
	switch string(status[:]) {
	case "OKAY":
		return nil
	case "FAIL":
		var lenHex [4]byte
		if _, err := io.ReadFull(conn, lenHex[:]); err != nil {
			return fmt.Errorf("adb FAIL without length for %q", cmd)
		}
		n, err := strconv.ParseInt(string(lenHex[:]), 16, 32)
		if err != nil || n <= 0 || n > 4096 {
			return fmt.Errorf("adb FAIL for %q", cmd)
		}
		msg := make([]byte, n)
		if _, err := io.ReadFull(conn, msg); err != nil {
			return fmt.Errorf("adb FAIL for %q", cmd)
		}
		return fmt.Errorf("adb FAIL (%s): %s", cmd, string(msg))
	default:
		return fmt.Errorf("unexpected adb response %q for %q", string(status[:]), cmd)
	}
}

func writeFull(w io.Writer, b []byte) error {
	for len(b) > 0 {
		n, err := w.Write(b)
		if err != nil {
			return err
		}
		b = b[n:]
	}
	return nil
}

var adbTCPIPRearmMu sync.Mutex
var adbTCPIPRearmAt = map[string]time.Time{}

func isADBTCPIPRearmEnabled() bool {
	if os.Getenv("MAXNET_ADB_AUTO_TCPIP") == "1" {
		return true
	}
	if raw, err := os.ReadFile(securityPolicyFile); err == nil {
		var doc struct {
			USBADBAutoTCPIP bool `json:"usb_adb_auto_tcpip"`
		}
		if json.Unmarshal(raw, &doc) == nil {
			return doc.USBADBAutoTCPIP
		}
	}
	return false
}

func tryRearmADBTCPIP5555(ctx context.Context, adbAddr, serial string) {
	now := time.Now()
	adbTCPIPRearmMu.Lock()
	if len(adbTCPIPRearmAt) > maxADBTCPIPRearmKeys {
		for k, ts := range adbTCPIPRearmAt {
			if now.Sub(ts) > 5*time.Minute {
				delete(adbTCPIPRearmAt, k)
			}
		}
	}
	last := adbTCPIPRearmAt[serial]
	if now.Sub(last) < 1500*time.Millisecond {
		adbTCPIPRearmMu.Unlock()
		return
	}
	adbTCPIPRearmAt[serial] = now
	adbTCPIPRearmMu.Unlock()

	dialer := &net.Dialer{Timeout: 2 * time.Second}
	c, err := dialer.DialContext(ctx, "tcp", adbAddr)
	if err != nil {
		return
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(3 * time.Second))
	if err := writeADBCommand(c, "host:transport:"+serial); err != nil {
		return
	}
	_ = writeADBCommand(c, "tcpip:5555")
}

// dialADBDeviceTCP opens a raw TCP tunnel via ADB server (host:transport:<serial> -> tcp:<port>).
func dialADBDeviceTCP(ctx context.Context, adbAddr, serial string, dstPort uint16) (net.Conn, error) {
	return dialADBDeviceTCPWithOpt(ctx, adbAddr, serial, dstPort, false)
}

func dialADBDeviceTCPWithOpt(ctx context.Context, adbAddr, serial string, dstPort uint16, allowAutoTCPIP bool) (net.Conn, error) {
	if serial == "" {
		return nil, errors.New("empty ADB serial")
	}
	if dstPort == 0 {
		return nil, errors.New("invalid zero destination port")
	}

	dialOnce := func() (net.Conn, error) {
		dialer := &net.Dialer{Timeout: 3 * time.Second}
		adbConn, err := dialer.DialContext(ctx, "tcp", adbAddr)
		if err != nil {
			return nil, err
		}
		_ = adbConn.SetDeadline(time.Now().Add(5 * time.Second))

		if err := writeADBCommand(adbConn, "host:transport:"+serial); err != nil {
			adbConn.Close()
			return nil, err
		}
		if err := writeADBCommand(adbConn, "tcp:"+strconv.Itoa(int(dstPort))); err != nil {
			adbConn.Close()
			return nil, err
		}
		return adbConn, nil
	}

	adbConn, err := dialOnce()
	if err != nil && dstPort == 5555 && allowAutoTCPIP {
		tryRearmADBTCPIP5555(ctx, adbAddr, serial)
		for i := 0; i < 12; i++ {
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-time.After(250 * time.Millisecond):
			}
			adbConn, err = dialOnce()
			if err == nil {
				break
			}
		}
	}
	if err != nil {
		return nil, err
	}

	// Clear setup deadline for long-lived streams (relayBidirectional applies idle deadlines).
	_ = adbConn.SetDeadline(time.Time{})
	if tcp, ok := adbConn.(*net.TCPConn); ok {
		_ = tcp.SetNoDelay(true)
		_ = tcp.SetKeepAlive(true)
		_ = tcp.SetKeepAlivePeriod(30 * time.Second)
	}
	return adbConn, nil
}

// USBADBProxy intercepts nft-redirected TCP streams to Virtual IPs and splices them over ADB USB.
type USBADBProxy struct {
	adbAddr        string
	dir            *USBSlotDirectory
	autoRearmTCPIP bool
}

// NewUSBADBProxy constructs an ADB transparent TCP multiplexer (auto tcpip:5555 disabled by default).
func NewUSBADBProxy(adbAddr string, dir *USBSlotDirectory) *USBADBProxy {
	if adbAddr == "" {
		adbAddr = defaultADBServerAddr
	}
	return &USBADBProxy{adbAddr: adbAddr, dir: dir}
}

// HandleConn proxies a connection after resolving its original destination or explicit target.
func (p *USBADBProxy) HandleConn(client net.Conn) {
	p.handleConnWithTarget(client, originalDstIPv4)
}

func (p *USBADBProxy) handleConnWithTarget(
	client net.Conn,
	targetFn func(net.Conn) (net.IP, uint16, error),
) {
	if tcp, ok := client.(*net.TCPConn); ok {
		_ = tcp.SetNoDelay(true)
		_ = tcp.SetKeepAlive(true)
		_ = tcp.SetKeepAlivePeriod(30 * time.Second)
	}

	dstIP, dstPort, err := targetFn(client)
	if err != nil {
		abortClientConn(client)
		return
	}

	serial, ok := p.dir.LookupSerial(dstIP.String())
	if !ok {
		abortClientConn(client)
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	upstream, err := dialADBDeviceTCPWithOpt(ctx, p.adbAddr, serial, dstPort, p.autoRearmTCPIP)
	cancel()
	if err != nil {
		abortClientConn(client)
		return
	}

	relayBidirectional(client, upstream)
}

func abortClientConn(c net.Conn) {
	if tcp, ok := c.(*net.TCPConn); ok {
		// Immediate RST so connection attempts to closed phone ports fail fast like native ECONNREFUSED
		_ = tcp.SetLinger(0)
	}
	_ = c.Close()
}

func relayBidirectional(a, b net.Conn) {
	const halfOpenGrace = 5 * time.Second
	var (
		wg        sync.WaitGroup
		closeOnce sync.Once
		timerMu   sync.Mutex
		graceTm   *time.Timer
	)
	closeBoth := func() {
		closeOnce.Do(func() {
			_ = a.Close()
			_ = b.Close()
		})
	}
	scheduleGraceClose := func() {
		timerMu.Lock()
		if graceTm == nil {
			graceTm = time.AfterFunc(halfOpenGrace, closeBoth)
		}
		timerMu.Unlock()
	}
	wg.Add(2)

	copyHalf := func(dst, src net.Conn) {
		defer wg.Done()
		buf := make([]byte, 32*1024)
		cleanEOF := false
		for {
			_ = src.SetReadDeadline(time.Now().Add(usbADBIdleTimeout))
			n, rErr := src.Read(buf)
			if n > 0 {
				_ = dst.SetWriteDeadline(time.Now().Add(usbADBIdleTimeout))
				if err := writeFull(dst, buf[:n]); err != nil {
					break
				}
			}
			if rErr != nil {
				if errors.Is(rErr, io.EOF) {
					cleanEOF = true
				}
				break
			}
		}
		if cleanEOF {
			if cw, ok := dst.(interface{ CloseWrite() error }); ok {
				_ = cw.CloseWrite()
				scheduleGraceClose()
				return
			}
		}
		closeBoth()
	}

	go copyHalf(b, a)
	go copyHalf(a, b)
	wg.Wait()

	timerMu.Lock()
	if graceTm != nil {
		graceTm.Stop()
	}
	timerMu.Unlock()
	closeBoth()
}

func startUSBADBProxy() {
	dir := NewUSBSlotDirectory(defaultUSBSlotMapPath, fallbackUSBDevsPath)
	proxy := NewUSBADBProxy(defaultADBServerAddr, dir)
	proxy.autoRearmTCPIP = isADBTCPIPRearmEnabled()

	ln, err := net.Listen("tcp4", usbADBProxyListenAddr)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[MAXNET-ADB-PROXY] listen %s failed: %v\n", usbADBProxyListenAddr, err)
		return
	}
	fmt.Printf("[MAXNET-ADB-PROXY] Transparent Multi-ADB TCP Multiplexer listening on %s\n", usbADBProxyListenAddr)

	connSem := make(chan struct{}, maxUSBADBProxyConns)
	for {
		conn, err := ln.Accept()
		if err != nil {
			time.Sleep(50 * time.Millisecond)
			continue
		}
		select {
		case connSem <- struct{}{}:
			go func(c net.Conn) {
				defer func() { <-connSem }()
				proxy.HandleConn(c)
			}(conn)
		default:
			abortClientConn(conn)
		}
	}
}
