// MAXNET Router OS — mesh
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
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
	"sync/atomic"
	"time"
	"unicode/utf8"
)

const (
	meshDiscoveryPort      = 7683
	meshConfigPath         = "/etc/config/maxnet_mesh"
	meshModeScript         = "/usr/lib/maxnet/operation_mode.sh"
	meshChallengeTTL       = 25 * time.Second
	meshWorkerPoolSize     = 16
	meshChallengeMax       = 16384
	meshMaxFallbackProbes  = 24
	meshStalePeerAfterSec  = 25
	meshMaxPollBatchPerRun = 64
)

var (
	meshMu              sync.Mutex
	localIDMu           sync.Mutex
	cachedLocalID       string
	autoBondMu          sync.Mutex
	autoBondCool        = make(map[string]time.Time)
	autoBondPeerMu      sync.Map
	peerCacheMu         sync.RWMutex
	peerCache           = make(map[string]CachedPeerState)
	discoveredPeers     = make(map[string]MeshDiscoveryMsg)
	discoveredPeerSeen  = make(map[string]int64)
	verifiedPeerCallers = make(map[string]time.Time)
	peerStoreMu         sync.RWMutex
	peerStoreLoaded     bool
	peerStoreMap        = make(map[string]MeshPeer)
	peerDirtyMap        = make(map[string]MeshPeer)
	peerFlushMu         sync.Mutex
	peerFlushActive     bool
	bgRefreshMu         sync.Mutex
	lastBgRefreshAt     time.Time
	bgRefreshBusy       bool
	challengeStore      = newMeshChallengeCache()
	hostRe              = regexp.MustCompile(`^[A-Za-z0-9]([A-Za-z0-9.-]{0,61}[A-Za-z0-9])?$`)
	chanRe              = regexp.MustCompile(`^(auto|[0-9]{1,3})$`)
	macRe               = regexp.MustCompile(`^([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$`)
	peerWanMu           sync.Mutex
	peerWanReports      = make(map[string]PeerWanEntry)
	splitBrainMu        sync.Mutex
	splitBrainLossCnt   int
	splitBrainLastWinAt time.Time
	probeHelloFn        = probeHelloHTTP
	meshTransport       = &http.Transport{
		DialContext:         (&net.Dialer{Timeout: 1500 * time.Millisecond, KeepAlive: 15 * time.Second}).DialContext,
		MaxIdleConns:        64,
		MaxIdleConnsPerHost: 4,
		IdleConnTimeout:     20 * time.Second,
		TLSHandshakeTimeout: 3 * time.Second,
	}
	meshProbeTransport = &http.Transport{
		DialContext:         (&net.Dialer{Timeout: 800 * time.Millisecond, KeepAlive: -1}).DialContext,
		DisableKeepAlives:   true,
		MaxIdleConns:        32,
		MaxIdleConnsPerHost: 2,
		TLSHandshakeTimeout: 800 * time.Millisecond,
	}
	meshHTTPClient      = &http.Client{Timeout: 5 * time.Second, Transport: meshTransport}
	meshProbeClient     = &http.Client{Timeout: 1500 * time.Millisecond, Transport: meshProbeTransport}
	meshChClient        = &http.Client{Timeout: 3 * time.Second, Transport: meshTransport}
	lastFallbackProbeAt     time.Time
	fallbackProbeMu         sync.Mutex
	meshAutoJoinWindowMu    sync.Mutex
	meshAutoJoinWindowUntil time.Time
	repeaterCredRollbackPath = "/tmp/maxnet_repeater_cred_rollback.json"
	wifiConnectPendingPath   = "/tmp/maxnet_wifi_connect_pending"
	wifiConnectTSPath        = "/tmp/maxnet_wifi_connect_ts"
	repeaterCredRollbackMu   sync.Mutex
	repeaterCredRollbackSeq  atomic.Uint64
	wifiHotspotsPath         = "/etc/maxnet_wifi_hotspots.json"
	repeaterUpstreamGatewayFn = readRepeaterUpstreamGateways
	uciGetFn                  = uciGetExec
	uciBatchFn                = uciBatchExec
	uciShowWirelessFn         = uciShowWirelessExec
	meshSyncSeq               int64
	pendingSyncMu             sync.Mutex
	pendingSyncLastAt         = make(map[string]time.Time)
	pendingSyncMeta           = make(map[string]MeshSyncOptions)
	mainWifiSSIDMu            sync.Mutex
	lastMainWifiSSID2g        string
	lastMainWifiSSID5g        string
)

func openMeshAutoJoinWindow(d time.Duration) {
	meshAutoJoinWindowMu.Lock()
	meshAutoJoinWindowUntil = time.Now().Add(d)
	meshAutoJoinWindowMu.Unlock()
}

func closeMeshAutoJoinWindow() {
	meshAutoJoinWindowMu.Lock()
	meshAutoJoinWindowUntil = time.Time{}
	meshAutoJoinWindowMu.Unlock()
}

func lockAutoBondPeer(apID string) func() {
	v, _ := autoBondPeerMu.LoadOrStore(strings.ToLower(strings.TrimSpace(apID)), &sync.Mutex{})
	mu := v.(*sync.Mutex)
	mu.Lock()
	return mu.Unlock
}

func updateMeshPeerFields(apID string, fn func(*MeshPeer)) error {
	id := strings.ToLower(strings.TrimSpace(apID))
	if id == "" || fn == nil {
		return errors.New("invalid peer update")
	}
	peerStoreMu.Lock()
	ensurePeerStoreLoadedLocked()
	cur, ok := peerStoreMap[id]
	if !ok {
		peerStoreMu.Unlock()
		return errors.New("mesh peer not found")
	}
	prev := cur
	fn(&cur)
	if cur.KeyFP == "" && cur.SharedKey != "" {
		cur.KeyFP = keyFingerprint(cur.SharedKey)
	}
	peerStoreMap[id] = cur
	unchanged := prev.Name == cur.Name &&
		prev.Model == cur.Model &&
		prev.Mode == cur.Mode &&
		prev.IP == cur.IP &&
		prev.SharedKey == cur.SharedKey &&
		prev.KeyFP == cur.KeyFP &&
		prev.PairedAt == cur.PairedAt &&
		prev.CustomWifi == cur.CustomWifi &&
		prev.LastSyncAt == cur.LastSyncAt &&
		prev.PendingSyncVer == cur.PendingSyncVer &&
		prev.PendingSyncSrc == cur.PendingSyncSrc
	if unchanged {
		peerStoreMu.Unlock()
		return nil
	}
	peerDirtyMap[id] = cur
	peerStoreMu.Unlock()
	scheduleDirtyPeerFlush()
	return nil
}

func isMeshAutoJoinWindowOpen() bool {
	meshAutoJoinWindowMu.Lock()
	until := meshAutoJoinWindowUntil
	meshAutoJoinWindowMu.Unlock()
	return !until.IsZero() && time.Now().Before(until)
}

type MeshEnvelope struct {
	Version      int    `json:"version"`
	ControllerID string `json:"controller_id"`
	ApID         string `json:"ap_id"`
	Ts           int64  `json:"ts"`
	Nonce        string `json:"nonce"`
	Ciphertext   string `json:"ciphertext"`
}

type BackhaulInfo struct {
	Type      string `json:"type"`
	Interface string `json:"interface,omitempty"`
	LinkMbps  int    `json:"link_mbps,omitempty"`
	Duplex    string `json:"duplex,omitempty"`
	SSID      string `json:"ssid,omitempty"`
	SignalDbm int    `json:"signal_dbm,omitempty"`
}

type CachedPeerState struct {
	Online    bool
	LastSeen  int64
	Telemetry map[string]interface{}
}

type MeshDiscoveryMsg struct {
	Type         string        `json:"type"`
	Nonce        string        `json:"nonce,omitempty"`
	DeviceID     string        `json:"device_id"`
	Hostname     string        `json:"hostname"`
	Model        string        `json:"model"`
	Firmware     string        `json:"firmware"`
	Mode         string        `json:"mode"`
	ApIPMode     string        `json:"ap_ip_mode,omitempty"`
	IP           string        `json:"ip"`
	HttpPort     int           `json:"http_port"`
	WsdPort      int           `json:"wsd_port"`
	Paired       bool          `json:"paired"`
	ControllerID string        `json:"controller_id,omitempty"`
	KeyFP        string        `json:"key_fp,omitempty"`
	StaMACs      []string      `json:"sta_macs,omitempty"`
	Backhaul     *BackhaulInfo `json:"backhaul,omitempty"`
	SocCode      string        `json:"soc_code,omitempty"`
	Mac4         string        `json:"mac4,omitempty"`
	WanOnline    bool          `json:"wan_online,omitempty"`
	WanDirect    bool          `json:"wan_direct,omitempty"`
	WanScore     int           `json:"wan_score,omitempty"`
	LanSubnet    string        `json:"lan_subnet,omitempty"`
}

type PeerWanEntry struct {
	DeviceID  string `json:"device_id"`
	Mac4      string `json:"mac4"`
	Hostname  string `json:"hostname"`
	IP        string `json:"ip"`
	WanOnline bool   `json:"wan_online"`
	WanDirect bool   `json:"wan_direct"`
	WanScore  int    `json:"wan_score"`
	UpdatedAt int64  `json:"updated_at"`
}

func isValidWifiSSID(s string) bool {
	if len(s) < 1 || len(s) > 32 || !utf8.ValidString(s) {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < 0x20 || s[i] == 0x7f {
			return false
		}
	}
	return true
}

func isValidPermanentMAC(raw string) bool {
	m := strings.ToLower(strings.TrimSpace(raw))
	if !macRe.MatchString(m) {
		return false
	}
	if m == "00:00:00:00:00:00" || m == "ff:ff:ff:ff:ff:ff" {
		return false
	}
	b, err := hex.DecodeString(m[:2])
	if err != nil || len(b) != 1 {
		return false
	}
	// Reject multicast (bit 0) and locally administered (bit 1); allow legitimate factory :00:00 / :ff:ff suffixes.
	return (b[0] & 0x03) == 0
}

func getLocalSocCode() string {
	bBytes, _ := os.ReadFile("/tmp/sysinfo/board_name")
	cBytes, _ := os.ReadFile("/proc/device-tree/compatible")
	s := strings.ToLower(string(bBytes) + " " + string(cBytes))
	for _, k := range []string{"mt7986", "mt7981", "mt7988", "mt76", "filogic", "mediatek", "jidu6101", "jidu6201", "jidu6401", "jidu6601", "jidu6701", "jidu6801", "jidu6j01"} {
		if strings.Contains(s, k) {
			return "M"
		}
	}
	for _, k := range []string{"ipq95", "ipq53", "ipq60", "ipq50", "qcom", "qualcomm", "jidu6111", "jidu6411", "jidu6611", "jidu6711", "jidu6811", "jidu6911", "jidu6j11", "al02"} {
		if strings.Contains(s, k) {
			return "Q"
		}
	}
	return "X"
}

func getLocalMac4() string {
	id := strings.ReplaceAll(strings.ToLower(getLocalDeviceID()), ":", "")
	if len(id) != 12 || !isValidPermanentMAC(getLocalDeviceID()) {
		return ""
	}
	return id[8:]
}

func readLocalWanStatus() (online bool, direct bool, score int) {
	if data, err := os.ReadFile("/tmp/maxnet_local_wan_status.json"); err == nil {
		var st struct {
			UpdatedAt int64 `json:"updated_at"`
			WanOnline bool  `json:"wan_online"`
			WanDirect bool  `json:"wan_direct"`
			WanScore  int   `json:"wan_score"`
		}
		if json.Unmarshal(data, &st) == nil && time.Now().Unix()-st.UpdatedAt <= 35 {
			return st.WanOnline, st.WanDirect, st.WanScore
		}
	}
	return false, false, 0
}

func getLocalLanSubnet() string {
	ipStr := getLocalLanIP()
	if ip := net.ParseIP(ipStr).To4(); ip != nil {
		return fmt.Sprintf("%d.%d.%d.0/24", ip[0], ip[1], ip[2])
	}
	return ""
}

func writePeerWanSnapshotLocked() {
	now := time.Now().Unix()
	list := make([]PeerWanEntry, 0, len(peerWanReports))
	for k, v := range peerWanReports {
		if now-v.UpdatedAt > 25 || !v.WanDirect || !v.WanOnline {
			delete(peerWanReports, k)
			continue
		}
		list = append(list, v)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Mac4 < list[j].Mac4 })
	raw, err := json.Marshal(list)
	if err != nil {
		return
	}
	tmp := "/tmp/maxnet_peer_wans.json.tmp"
	if os.WriteFile(tmp, raw, 0644) == nil {
		_ = os.Rename(tmp, "/tmp/maxnet_peer_wans.json")
	}
}

func handleSplitBrainElection(mode string, nodes []MeshDiscoveryMsg) {
	if mode != "router" {
		return
	}
	selfID := strings.ToLower(getLocalDeviceID())
	_, selfDirect, selfScore := readLocalWanStatus()
	selfPeers := loadMeshPeers()
	selfPairedCnt := len(selfPeers)
	pairedIDs := make(map[string]bool, len(selfPeers))
	for _, p := range selfPeers {
		pairedIDs[strings.ToLower(strings.TrimSpace(p.ApID))] = true
	}
	selfRank := func(pairedCnt int, onlineDirect bool, score int, id string) (int, int, int, string) {
		p := 0
		if pairedCnt > 0 {
			p = 1
		}
		w := 0
		if onlineDirect {
			w = 1
		}
		return p, w, score, id
	}
	myP, myW, myS, myID := selfRank(selfPairedCnt, selfDirect, selfScore, selfID)
	sawStrongerRouter := false
	for _, n := range nodes {
		if n.Mode != "router" {
			continue
		}
		nID := strings.ToLower(strings.TrimSpace(n.DeviceID))
		if !isValidPermanentMAC(nID) || nID == selfID {
			continue
		}
		// Never demote DHCP/RA solely on an unauthenticated UDP packet; log conflicts for operators.
		if !pairedIDs[nID] {
			continue
		}
		if n.WanOnline && n.WanDirect && (!selfDirect || n.WanScore > selfScore || (n.WanScore == selfScore && nID < myID)) {
			fmt.Fprintf(os.Stderr, "[MAXNET-MESH] Split-brain router announcement observed from paired ID %s (score=%d); automatic DHCP demotion skipped without authenticated peer verification\n", nID, n.WanScore)
			break
		}
	}
	_ = myP
	_ = myW
	_ = myS
	demoted := uciGet("maxnet_mesh.local.split_brain_demoted") == "1"
	splitBrainMu.Lock()
	if sawStrongerRouter {
		splitBrainLossCnt++
		splitBrainLastWinAt = time.Now()
		shouldDemote := !demoted && splitBrainLossCnt >= 2
		splitBrainMu.Unlock()
		if shouldDemote {
			// Auto-demote local DHCP/RA server cleanly while keeping own WAN/USB alive + send_redirects=0
			_ = uciSet("dhcp", [][2]string{
				{"dhcp.lan.ignore", "1"},
				{"dhcp.lan.dhcpv4", "disabled"},
				{"dhcp.lan.ra", "disabled"},
				{"dhcp.lan.dhcpv6", "disabled"},
				{"dhcp.lan.ndp", "disabled"},
			})
			_ = uciSet("maxnet_mesh", [][2]string{
				{"maxnet_mesh.local", "settings"},
				{"maxnet_mesh.local.split_brain_demoted", "1"},
			})
			_ = runCmdTimeout(3*time.Second, "sysctl", "-w", "net.ipv4.conf.all.send_redirects=0")
			_ = runCmdTimeout(3*time.Second, "sysctl", "-w", "net.ipv4.conf.br-lan.send_redirects=0")
			_ = runCmdTimeout(8*time.Second, "/etc/init.d/dnsmasq", "restart")
			_ = runCmdTimeout(8*time.Second, "/etc/init.d/odhcpd", "restart")
		}
		return
	}
	splitBrainLossCnt = 0
	shouldRepromote := demoted && (splitBrainLastWinAt.IsZero() || time.Since(splitBrainLastWinAt) > 45*time.Second)
	splitBrainMu.Unlock()
	if shouldRepromote {
		_ = uciSet("dhcp", [][2]string{
			{"dhcp.lan.ignore", "0"},
			{"dhcp.lan.dhcpv4", "server"},
			{"dhcp.lan.ra", "hybrid"},
			{"dhcp.lan.dhcpv6", "hybrid"},
			{"dhcp.lan.ndp", "hybrid"},
		})
		_ = uciSet("maxnet_mesh", [][2]string{
			{"maxnet_mesh.local", "settings"},
			{"maxnet_mesh.local.split_brain_demoted", "0"},
		})
		_ = runCmdTimeout(8*time.Second, "/etc/init.d/dnsmasq", "restart")
		_ = runCmdTimeout(8*time.Second, "/etc/init.d/odhcpd", "restart")
	}
}

func pushPeerWanReportToController(ctrlIP, secret, ctrlID string) {
	if ctrlIP == "" || secret == "" || ctrlID == "" {
		return
	}
	online, direct, score := readLocalWanStatus()
	if !online || !direct {
		return
	}
	nonce, _, _, err := fetchAPChallenge(ctrlIP)
	if err != nil {
		return
	}
	payload := PeerWanEntry{
		DeviceID:  getLocalDeviceID(),
		Mac4:      getLocalMac4(),
		Hostname:  getLocalHostname(),
		IP:        getLocalLanIP(),
		WanOnline: online,
		WanDirect: direct,
		WanScore:  score,
		UpdatedAt: time.Now().Unix(),
	}
	env, err := encryptMeshPayload(secret, ctrlID, getLocalDeviceID(), nonce, time.Now().Unix(), payload)
	if err != nil {
		return
	}
	body, _ := json.Marshal(env)
	resp, err := meshHTTPClient.Post(meshBaseURL(ctrlIP)+"/mesh/peer_wan_report", "application/json", bytes.NewReader(body))
	if err == nil && resp != nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
	}
}

type MeshPeer struct {
	ApID           string `json:"ap_id"`
	Section        string `json:"section"`
	Name           string `json:"name"`
	Model          string `json:"model,omitempty"`
	Mode           string `json:"mode,omitempty"`
	IP             string `json:"ip"`
	SharedKey      string `json:"-"`
	KeyFP          string `json:"key_fp,omitempty"`
	PairedAt       int64  `json:"paired_at"`
	CustomWifi     bool   `json:"custom_wifi"`
	LastSyncAt     int64  `json:"last_sync_at,omitempty"`
	PendingSyncVer int64  `json:"pending_sync_ver,omitempty"`
	PendingSyncSrc string `json:"pending_sync_src,omitempty"`
}

type MeshChallengeEntry struct {
	Expires time.Time
}

type MeshChallengeCache struct {
	mu       sync.Mutex
	entries  map[string]MeshChallengeEntry
	issueOps uint64
}

func newMeshChallengeCache() *MeshChallengeCache {
	return &MeshChallengeCache{entries: make(map[string]MeshChallengeEntry, 64)}
}

func (c *MeshChallengeCache) Issue() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	nonce := hex.EncodeToString(buf)
	now := time.Now()
	c.mu.Lock()
	defer c.mu.Unlock()
	c.issueOps++
	if c.issueOps%64 == 0 || len(c.entries) >= 512 {
		for k, v := range c.entries {
			if now.After(v.Expires) {
				delete(c.entries, k)
			}
		}
		if len(c.entries) >= meshChallengeMax {
			removed := 0
			for k := range c.entries {
				delete(c.entries, k)
				removed++
				if removed >= meshChallengeMax/4 {
					break
				}
			}
		}
	}
	c.entries[nonce] = MeshChallengeEntry{Expires: now.Add(meshChallengeTTL)}
	return nonce, nil
}

func (c *MeshChallengeCache) Consume(nonce string) bool {
	if len(nonce) < 16 {
		return false
	}
	now := time.Now()
	c.mu.Lock()
	defer c.mu.Unlock()
	entry, ok := c.entries[nonce]
	delete(c.entries, nonce)
	if !ok {
		return false
	}
	return now.Before(entry.Expires)
}

func normalizeHexKey(raw string) (string, error) {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	cleaned = strings.NewReplacer("-", "", " ", "", ":", "", "\n", "", "\r", "").Replace(cleaned)
	if len(cleaned) != 64 {
		return "", fmt.Errorf("pairing key must be 64 hex characters (256-bit)")
	}
	if _, err := hex.DecodeString(cleaned); err != nil {
		return "", fmt.Errorf("invalid hex pairing key")
	}
	return cleaned, nil
}

func keyFingerprint(rawHex string) string {
	norm, err := normalizeHexKey(rawHex)
	if err != nil {
		return ""
	}
	b, _ := hex.DecodeString(norm)
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:4])
}

func deriveMeshAESKey(rawHex string) ([32]byte, error) {
	var zero [32]byte
	norm, err := normalizeHexKey(rawHex)
	if err != nil {
		return zero, err
	}
	rawBytes, _ := hex.DecodeString(norm)
	h := sha256.New()
	h.Write(rawBytes)
	h.Write([]byte("maxnet-mesh-aes256gcm-v1"))
	var out [32]byte
	copy(out[:], h.Sum(nil))
	return out, nil
}

func meshAAD(controllerID, apID string, ts int64, nonce string) []byte {
	return []byte(fmt.Sprintf("v1|%s|%s|%d|%s", strings.ToLower(controllerID), strings.ToLower(apID), ts, nonce))
}

func encryptMeshPayload(rawHexKey, controllerID, apID, nonce string, ts int64, plaintext interface{}) (*MeshEnvelope, error) {
	aesKey, err := deriveMeshAESKey(rawHexKey)
	if err != nil {
		return nil, err
	}
	plainBytes, err := json.Marshal(plaintext)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(aesKey[:])
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	iv := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(iv); err != nil {
		return nil, err
	}
	aad := meshAAD(controllerID, apID, ts, nonce)
	sealed := gcm.Seal(iv, iv, plainBytes, aad)
	return &MeshEnvelope{
		Version:      1,
		ControllerID: strings.ToLower(controllerID),
		ApID:         strings.ToLower(apID),
		Ts:           ts,
		Nonce:        nonce,
		Ciphertext:   base64.StdEncoding.EncodeToString(sealed),
	}, nil
}

func decryptMeshPayload(rawHexKey string, env *MeshEnvelope) ([]byte, error) {
	if env == nil || env.Version != 1 {
		return nil, errors.New("unsupported envelope version")
	}
	aesKey, err := deriveMeshAESKey(rawHexKey)
	if err != nil {
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(env.Ciphertext)
	if err != nil {
		return nil, errors.New("invalid ciphertext encoding")
	}
	block, err := aes.NewCipher(aesKey[:])
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	ns := gcm.NonceSize()
	if len(raw) <= ns {
		return nil, errors.New("ciphertext too short")
	}
	iv, ct := raw[:ns], raw[ns:]
	aad := meshAAD(env.ControllerID, env.ApID, env.Ts, env.Nonce)
	return gcm.Open(nil, iv, ct, aad)
}

func generateRandomHexKey() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func generateX25519Keypair() (*ecdh.PrivateKey, string, error) {
	priv, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return nil, "", err
	}
	return priv, hex.EncodeToString(priv.PublicKey().Bytes()), nil
}

func deriveECDHSharedHex(priv *ecdh.PrivateKey, peerPubHex, ctrlID, apID, nonce string) (string, error) {
	pubBytes, err := hex.DecodeString(strings.TrimSpace(peerPubHex))
	if err != nil {
		return "", errors.New("invalid peer X25519 public key encoding")
	}
	peerPub, err := ecdh.X25519().NewPublicKey(pubBytes)
	if err != nil {
		return "", errors.New("invalid X25519 public key")
	}
	secret, err := priv.ECDH(peerPub)
	if err != nil {
		return "", err
	}
	h := sha256.New()
	h.Write(secret)
	h.Write([]byte("|"))
	h.Write([]byte(strings.ToLower(strings.TrimSpace(ctrlID))))
	h.Write([]byte("|"))
	h.Write([]byte(strings.ToLower(strings.TrimSpace(apID))))
	h.Write([]byte("|"))
	h.Write([]byte(strings.TrimSpace(nonce)))
	return hex.EncodeToString(h.Sum(nil)), nil
}

func ensureMeshConfigExists() {
	if _, err := os.Stat(meshConfigPath); err == nil {
		_ = os.Chmod(meshConfigPath, 0600)
		return
	}
	content := "\nconfig settings 'local'\n\toption mode 'router'\n\toption ap_ip_mode 'dhcp'\n\toption auto_sync_wifi '1'\n"
	_ = os.WriteFile(meshConfigPath, []byte(content), 0600)
}

type uciOp struct {
	del bool
	key string
	val string
}

func uciGetExec(key string) string {
	out, err := outputCmdTimeout(3*time.Second, "uci", "-q", "get", key)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func uciGet(key string) string {
	return uciGetFn(key)
}

func uciShowWirelessExec() (string, error) {
	out, err := outputCmdTimeout(5*time.Second, "uci", "-q", "show", "wireless")
	if err != nil {
		return "", err
	}
	return string(out), nil
}

func uciBatchExec(cfg string, ops []uciOp) error {
	if len(ops) == 0 {
		return nil
	}
	var batchBuf strings.Builder
	for _, op := range ops {
		if strings.ContainsAny(op.key+op.val, "\r\n") {
			return errors.New("UCI batch rejected control newline in value")
		}
		if op.del {
			batchBuf.WriteString("delete ")
			batchBuf.WriteString(op.key)
			batchBuf.WriteByte('\n')
		} else {
			batchBuf.WriteString("set ")
			batchBuf.WriteString(op.key)
			batchBuf.WriteString("='")
			batchBuf.WriteString(strings.ReplaceAll(op.val, "'", "'\\''"))
			batchBuf.WriteString("'\n")
		}
	}
	batchBuf.WriteString("commit ")
	batchBuf.WriteString(cfg)
	batchBuf.WriteByte('\n')
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	cmd := exec.CommandContext(ctx, "uci", "-q", "batch")
	cmd.Stdin = strings.NewReader(batchBuf.String())
	err := cmd.Run()
	cancel()
	if err == nil && cfg == "maxnet_mesh" {
		_ = os.Chmod(meshConfigPath, 0600)
	}
	return err
}

func uciBatch(cfg string, ops []uciOp) error {
	return uciBatchFn(cfg, ops)
}

func uciSet(cfg string, pairs [][2]string) error {
	if len(pairs) == 0 {
		return nil
	}
	canBatch := true
	ops := make([]uciOp, 0, len(pairs))
	for _, p := range pairs {
		if strings.ContainsAny(p[0]+p[1], "\r\n") {
			canBatch = false
			break
		}
		ops = append(ops, uciOp{key: p[0], val: p[1]})
	}
	if canBatch {
		if err := uciBatch(cfg, ops); err == nil {
			return nil
		}
	}
	for _, p := range pairs {
		if err := runCmdTimeout(3*time.Second, "uci", "-q", "set", p[0]+"="+p[1]); err != nil {
			return err
		}
	}
	if err := runCmdTimeout(5*time.Second, "uci", "-q", "commit", cfg); err != nil {
		return err
	}
	if cfg == "maxnet_mesh" {
		_ = os.Chmod(meshConfigPath, 0600)
	}
	return nil
}

func readHardwareDeviceIDCandidate() string {
	if data, err := os.ReadFile("/etc/board.json"); err == nil {
		var parsed struct {
			Network struct {
				Lan struct {
					Macaddr string `json:"macaddr"`
				} `json:"lan"`
			} `json:"network"`
			System struct {
				LabelMac string `json:"label_macaddr"`
			} `json:"system"`
		}
		if json.Unmarshal(data, &parsed) == nil {
			if m := strings.ToLower(strings.TrimSpace(parsed.System.LabelMac)); isValidPermanentMAC(m) {
				return m
			}
			if m := strings.ToLower(strings.TrimSpace(parsed.Network.Lan.Macaddr)); isValidPermanentMAC(m) {
				return m
			}
		}
	}
	// Prefer physical ports with kernel permanent addr_assign_type == 0, then factory radio MACs; NEVER br-lan.
	for _, ifn := range []string{"lan1", "eth0"} {
		atBytes, _ := os.ReadFile("/sys/class/net/" + ifn + "/addr_assign_type")
		if strings.TrimSpace(string(atBytes)) != "0" {
			continue
		}
		if d, err := os.ReadFile("/sys/class/net/" + ifn + "/address"); err == nil {
			if m := strings.ToLower(strings.TrimSpace(string(d))); isValidPermanentMAC(m) {
				return m
			}
		}
	}
	for _, p := range []string{
		"/sys/class/ieee80211/phy0/macaddress",
		"/sys/class/ieee80211/phy1/macaddress",
	} {
		if d, err := os.ReadFile(p); err == nil {
			if m := strings.ToLower(strings.TrimSpace(string(d))); isValidPermanentMAC(m) {
				return m
			}
		}
	}
	return "00:00:00:00:00:00"
}

func getLocalDeviceID() string {
	localIDMu.Lock()
	defer localIDMu.Unlock()
	if cachedLocalID != "" && isValidPermanentMAC(cachedLocalID) {
		return cachedLocalID
	}
	if saved := strings.ToLower(uciGet("maxnet_mesh.local.device_id")); isValidPermanentMAC(saved) {
		cachedLocalID = saved
		return cachedLocalID
	}
	id := readHardwareDeviceIDCandidate()
	if isValidPermanentMAC(id) {
		cachedLocalID = id
		meshMu.Lock()
		ensureMeshConfigExists()
		_ = uciSet("maxnet_mesh", [][2]string{
			{"maxnet_mesh.local", "settings"},
			{"maxnet_mesh.local.device_id", id},
		})
		meshMu.Unlock()
	}
	return id
}

func getLocalHostname() string {
	if h := uciGet("system.@system[0].hostname"); h != "" {
		return h
	}
	if h, err := os.Hostname(); err == nil && h != "" {
		return h
	}
	return "MAXNET"
}

func getLocalModel() string {
	if d, err := os.ReadFile("/tmp/sysinfo/model"); err == nil {
		if m := strings.TrimSpace(string(d)); m != "" {
			return m
		}
	}
	if d, err := os.ReadFile("/tmp/sysinfo/board_name"); err == nil {
		if m := strings.TrimSpace(string(d)); m != "" {
			return m
		}
	}
	return "MAXNET Router"
}

func getLocalFirmware() string {
	fw := firmwareVer
	if data, err := os.ReadFile("/etc/maxnet_version"); err == nil {
		for _, l := range strings.Split(string(data), "\n") {
			if strings.HasPrefix(l, "VERSION=") {
				v := strings.TrimPrefix(l, "VERSION=")
				if v != "" {
					fw = "v" + strings.TrimPrefix(v, "v")
				}
			}
		}
	}
	return fw
}

func isRepeaterStaIface(name string) bool {
	n := strings.ToLower(strings.TrimSpace(name))
	return strings.Contains(n, "-sta") || strings.HasPrefix(n, "wwan")
}

func discoverActiveStaIfaces() []string {
	entries, err := os.ReadDir("/sys/class/net")
	if err != nil {
		return nil
	}
	var active []string
	var fallback []string
	for _, e := range entries {
		name := e.Name()
		if !isRepeaterStaIface(name) {
			continue
		}
		iface, ierr := net.InterfaceByName(name)
		if ierr != nil {
			continue
		}
		if iface.Flags&net.FlagUp != 0 {
			active = append(active, name)
		} else {
			fallback = append(fallback, name)
		}
	}
	sort.Strings(active)
	if len(active) > 0 {
		return active
	}
	sort.Strings(fallback)
	return fallback
}

func readRepeaterUpstreamGateways() []string {
	seen := make(map[string]bool)
	var gws []string
	addGW := func(ip string) {
		ip = strings.TrimSpace(ip)
		if i := strings.IndexByte(ip, '%'); i > 0 {
			ip = ip[:i]
		}
		parsed := net.ParseIP(ip)
		if parsed == nil || parsed.IsUnspecified() || parsed.IsLoopback() || seen[ip] {
			return
		}
		seen[ip] = true
		gws = append(gws, ip)
	}
	if data, err := os.ReadFile("/proc/net/route"); err == nil {
		for idx, line := range strings.Split(string(data), "\n") {
			if idx == 0 {
				continue
			}
			f := strings.Fields(line)
			if len(f) < 4 || f[1] != "00000000" || len(f[2]) != 8 || !isRepeaterStaIface(f[0]) {
				continue
			}
			flags, ferr := strconv.ParseUint(f[3], 16, 64)
			if ferr != nil || (flags&0x3) != 0x3 {
				continue
			}
			if b, derr := hex.DecodeString(f[2]); derr == nil && len(b) == 4 {
				addGW(net.IPv4(b[3], b[2], b[1], b[0]).String())
			}
		}
	}
	if out, err := outputCmdTimeout(3*time.Second, "ip", "-6", "route", "show", "default"); err == nil {
		for _, line := range strings.Split(string(out), "\n") {
			f := strings.Fields(line)
			var gw, dev string
			for i := 0; i < len(f)-1; i++ {
				if f[i] == "via" {
					gw = f[i+1]
				} else if f[i] == "dev" {
					dev = f[i+1]
				}
			}
			if gw != "" && isRepeaterStaIface(dev) {
				addGW(gw)
			}
		}
	}
	return gws
}

func isRepeaterUpstreamGateway(callerIP string) bool {
	ip := strings.TrimSpace(callerIP)
	if i := strings.IndexByte(ip, '%'); i > 0 {
		ip = ip[:i]
	}
	parsed := net.ParseIP(ip)
	if parsed == nil || parsed.IsLoopback() || parsed.IsUnspecified() {
		return false
	}
	for _, gw := range repeaterUpstreamGatewayFn() {
		if strings.EqualFold(gw, ip) {
			return true
		}
	}
	return false
}

func getLocalLanIP() string {
	if uciGet("maxnet_mesh.local.mode") == "repeater" && uciGet("network.repeater_bridge.proto") == "relay" {
		if b, err := os.ReadFile("/tmp/maxnet_repeater_active_ip"); err == nil {
			if repIP := strings.TrimSpace(string(b)); net.ParseIP(repIP) != nil {
				return repIP
			}
		}
		for _, ifName := range discoverActiveStaIfaces() {
			if iface, err := net.InterfaceByName(ifName); err == nil {
				if addrs, err := iface.Addrs(); err == nil {
					for _, addr := range addrs {
						if ipNet, ok := addr.(*net.IPNet); ok {
							if v4 := ipNet.IP.To4(); v4 != nil && !v4.IsLoopback() {
								return v4.String()
							}
						}
					}
				}
			}
		}
	}
	for _, ifName := range []string{"br-lan", "eth0"} {
		iface, err := net.InterfaceByName(ifName)
		if err != nil {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			if ipNet, ok := addr.(*net.IPNet); ok {
				if v4 := ipNet.IP.To4(); v4 != nil && !v4.IsLoopback() {
					ipStr := v4.String()
					if ipStr != "10.0.0.254" {
						return ipStr
					}
				}
			}
		}
	}
	if ip := uciGet("network.lan.ipaddr"); ip != "" {
		fields := strings.Fields(ip)
		if len(fields) > 0 {
			return strings.Split(fields[0], "/")[0]
		}
	}
	return "10.0.0.1"
}

func normalizeOperationMode(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "mesh_node", "mesh":
		return "mesh_node"
	case "ap", "access_point":
		return "ap"
	case "repeater":
		return "repeater"
	case "bridge":
		return "bridge"
	case "wisp":
		return "wisp"
	case "router", "":
		return "router"
	default:
		return "router"
	}
}

func isMeshSatelliteNode(mode, ctrlID string) bool {
	if mode == "mesh_node" {
		return true
	}
	return mode == "ap" && strings.TrimSpace(ctrlID) != ""
}

// isManageableMeshNode allows secure X25519 management RPCs (kick/block/status)
// on Mesh Nodes, paired APs, and Repeaters without overwriting repeater Wi-Fi.
func isManageableMeshNode(mode, ctrlID string) bool {
	if isMeshSatelliteNode(mode, ctrlID) {
		return true
	}
	return mode == "repeater"
}

func computeMobilityDomain(controllerID string) string {
	norm := strings.ToLower(strings.TrimSpace(controllerID))
	if norm == "" {
		return "4d4e"
	}
	sum := sha256.Sum256([]byte("maxnet-ft-domain-v1|" + norm))
	return hex.EncodeToString(sum[:2])
}

func readLocalBackhaulStatus() BackhaulInfo {
	// Prefer wireless STA link metrics if an active repeater/mesh STA uplink is associated
	if out, err := outputCmdTimeout(5*time.Second, "iw", "dev"); err == nil {
		var curIf, curType string
		for _, rawLine := range strings.Split(string(out), "\n") {
			line := strings.TrimSpace(rawLine)
			if strings.HasPrefix(line, "Interface ") {
				curIf = strings.TrimSpace(strings.TrimPrefix(line, "Interface "))
				curType = ""
			} else if strings.HasPrefix(line, "type ") {
				curType = strings.TrimSpace(strings.TrimPrefix(line, "type "))
				if curIf != "" && strings.EqualFold(curType, "managed") {
					if linkOut, lerr := outputCmdTimeout(5*time.Second, "iw", "dev", curIf, "link"); lerr == nil {
						txt := string(linkOut)
						if strings.Contains(txt, "Connected to ") {
							info := BackhaulInfo{Type: "wifi", Interface: curIf}
							for _, l := range strings.Split(txt, "\n") {
								lt := strings.TrimSpace(l)
								if strings.HasPrefix(lt, "SSID:") {
									info.SSID = strings.TrimSpace(strings.TrimPrefix(lt, "SSID:"))
								} else if strings.HasPrefix(lt, "signal:") {
									f := strings.Fields(strings.TrimPrefix(lt, "signal:"))
									if len(f) > 0 {
										info.SignalDbm, _ = strconv.Atoi(f[0])
									}
								} else if strings.HasPrefix(lt, "tx bitrate:") {
									f := strings.Fields(strings.TrimPrefix(lt, "tx bitrate:"))
									if len(f) > 0 {
										if mbps, perr := strconv.ParseFloat(f[0], 64); perr == nil {
											info.LinkMbps = int(mbps + 0.5)
										}
									}
								}
							}
							if uciGet("maxnet_mesh.local.mode") == "repeater" || uciGet("maxnet_mesh.local.mode") == "wisp" {
								return info
							}
							// Check if wired ports lack carrier; if so, wireless backhaul is active
							wiredUp := false
							for _, nif := range []string{"wan", "lan1", "lan2", "lan3", "lan4"} {
								if c, err := os.ReadFile("/sys/class/net/" + nif + "/carrier"); err == nil && strings.TrimSpace(string(c)) == "1" {
									wiredUp = true
									break
								}
							}
							if !wiredUp {
								return info
							}
						}
					}
				}
			}
		}
	}

	// Universal Ethernet backhaul probe across DSA/switch port names (wan first, then lan1..lan8, eth0..eth2)
	candidates := []string{"wan", "lan1", "lan2", "lan3", "lan4", "lan5", "lan6", "lan7", "lan8", "eth0", "eth1"}
	for _, ifName := range candidates {
		carrierBytes, err := os.ReadFile("/sys/class/net/" + ifName + "/carrier")
		if err != nil || strings.TrimSpace(string(carrierBytes)) != "1" {
			continue
		}
		speed := 1000
		if sb, serr := os.ReadFile("/sys/class/net/" + ifName + "/speed"); serr == nil {
			if v, verr := strconv.Atoi(strings.TrimSpace(string(sb))); verr == nil && v > 0 {
				speed = v
			}
		}
		duplex := "full"
		if db, derr := os.ReadFile("/sys/class/net/" + ifName + "/duplex"); derr == nil {
			if dv := strings.TrimSpace(string(db)); dv != "" {
				duplex = dv
			}
		}
		return BackhaulInfo{
			Type:      "ethernet",
			Interface: ifName,
			LinkMbps:  speed,
			Duplex:    duplex,
		}
	}
	return BackhaulInfo{Type: "none"}
}

func updatePeerCache(apID string, online bool, telemetry map[string]interface{}) {
	id := strings.ToLower(strings.TrimSpace(apID))
	if id == "" {
		return
	}
	now := time.Now().Unix()
	peerCacheMu.Lock()
	if len(peerCache) > 256 {
		for k, st := range peerCache {
			if !st.Online && now-st.LastSeen > 600 {
				delete(peerCache, k)
			}
		}
		if len(peerCache) >= 1024 {
			var oldestKey string
			var oldestTS int64
			for k, st := range peerCache {
				if oldestKey == "" || st.LastSeen < oldestTS {
					oldestKey = k
					oldestTS = st.LastSeen
				}
			}
			if oldestKey != "" {
				delete(peerCache, oldestKey)
			}
		}
	}
	prev := peerCache[id]
	if telemetry == nil {
		telemetry = prev.Telemetry
	}
	peerCache[id] = CachedPeerState{
		Online:    online,
		LastSeen:  now,
		Telemetry: telemetry,
	}
	peerCacheMu.Unlock()
	scheduleMeshHostsSync()
	if checkAndRecordPeerTopoChange(id, online, telemetry) {
		scheduleTopologyTreeRebuild()
	}
}

func readDefaultGatewayIP() string {
	data, err := os.ReadFile("/proc/net/route")
	if err != nil {
		return ""
	}
	for idx, line := range strings.Split(string(data), "\n") {
		if idx == 0 {
			continue
		}
		f := strings.Fields(line)
		if len(f) >= 8 && isDefaultIPv4Route(f) && !isVirtualStubIface(f[0]) && len(f[2]) == 8 {
			b, err := hex.DecodeString(f[2])
			if err == nil && len(b) == 4 {
				// /proc/net/route stores little-endian IPv4 on LE arm64/x86
				ip := net.IPv4(b[3], b[2], b[1], b[0])
				if !ip.IsUnspecified() && !ip.IsLoopback() {
					return ip.String()
				}
			}
		}
	}
	return ""
}

func readLocalWifiStaMACs() []string {
	out, err := outputCmdTimeout(5*time.Second, "iw", "dev")
	if err != nil {
		return nil
	}
	seen := make(map[string]bool)
	var macs []string
	var curIf string
	for _, rawLine := range strings.Split(string(out), "\n") {
		line := strings.TrimSpace(rawLine)
		if strings.HasPrefix(line, "Interface ") {
			curIf = strings.TrimSpace(strings.TrimPrefix(line, "Interface "))
		} else if strings.HasPrefix(line, "type ") && curIf != "" {
			ifType := strings.TrimSpace(strings.TrimPrefix(line, "type "))
			if strings.EqualFold(ifType, "managed") {
				if b, rerr := os.ReadFile("/sys/class/net/" + curIf + "/address"); rerr == nil {
					mac := strings.ToLower(strings.TrimSpace(string(b)))
					if macRe.MatchString(mac) && !seen[mac] {
						seen[mac] = true
						macs = append(macs, mac)
					}
				}
			}
		}
	}
	sort.Strings(macs)
	return macs
}

func getLocalMeshHello() MeshDiscoveryMsg {
	devID := getLocalDeviceID()
	meshMu.Lock()
	ensureMeshConfigExists()
	rawMode := uciGet("maxnet_mesh.local.mode")
	mode := normalizeOperationMode(rawMode)
	apIPMode := uciGet("network.lan.proto")
	if apIPMode != "dhcp" && apIPMode != "static" {
		apIPMode = uciGet("maxnet_mesh.local.ap_ip_mode")
		if apIPMode != "static" {
			apIPMode = "dhcp"
		}
	}
	ctrlID := strings.ToLower(uciGet("maxnet_mesh.local.paired_controller_id"))
	secret := uciGet("maxnet_mesh.local.pairing_secret")
	meshMu.Unlock()
	fp := ""
	if secret != "" {
		fp = keyFingerprint(secret)
	}
	bh := readLocalBackhaulStatus()
	wanOn, wanDir, wanSc := readLocalWanStatus()
	return MeshDiscoveryMsg{
		Type:         "MAXNET_ANNOUNCE_V1",
		DeviceID:     devID,
		Hostname:     getLocalHostname(),
		Model:        getLocalModel(),
		Firmware:     getLocalFirmware(),
		Mode:         mode,
		ApIPMode:     apIPMode,
		IP:           getLocalLanIP(),
		HttpPort:     80,
		WsdPort:      7682,
		Paired:       ctrlID != "" && secret != "" && isManageableMeshNode(mode, ctrlID),
		ControllerID: ctrlID,
		KeyFP:        fp,
		StaMACs:      readLocalWifiStaMACs(),
		Backhaul:     &bh,
		SocCode:      getLocalSocCode(),
		Mac4:         getLocalMac4(),
		WanOnline:    wanOn,
		WanDirect:    wanDir,
		WanScore:     wanSc,
		LanSubnet:    getLocalLanSubnet(),
	}
}

func peerSectionID(apID string) string {
	cleaned := strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'f') || (r >= '0' && r <= '9') {
			return r
		}
		return -1
	}, strings.ToLower(apID))
	if cleaned == "" {
		return ""
	}
	return "peer_" + cleaned
}

func ensurePeerStoreLoadedLocked() {
	if peerStoreLoaded {
		return
	}
	peerStoreLoaded = true
	// Avoid holding peerStoreMu across uci subprocess I/O; populate under lock only if still empty
	peerStoreMu.Unlock()
	meshMu.Lock()
	ensureMeshConfigExists()
	out, err := outputCmdTimeout(3*time.Second, "uci", "-q", "show", "maxnet_mesh")
	meshMu.Unlock()
	peerStoreMu.Lock()
	if err != nil {
		return
	}
	peerMap := make(map[string]*MeshPeer)
	for _, line := range strings.Split(string(out), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		eq := strings.IndexByte(line, '=')
		if eq <= 0 {
			continue
		}
		lhs, rhs := line[:eq], strings.Trim(line[eq+1:], "'\"")
		parts := strings.Split(lhs, ".")
		if len(parts) < 2 {
			continue
		}
		sec := parts[1]
		if len(parts) == 2 && rhs == "peer" {
			if _, ok := peerMap[sec]; !ok {
				peerMap[sec] = &MeshPeer{Section: sec}
			}
			continue
		}
		if len(parts) == 3 {
			p, ok := peerMap[sec]
			if !ok {
				continue
			}
			switch parts[2] {
			case "ap_id":
				p.ApID = strings.ToLower(rhs)
			case "name":
				p.Name = rhs
			case "model":
				p.Model = rhs
			case "mode":
				p.Mode = normalizeOperationMode(rhs)
			case "ip":
				p.IP = rhs
			case "shared_key":
				p.SharedKey = rhs
			case "key_fp":
				p.KeyFP = rhs
			case "paired_at":
				p.PairedAt, _ = strconv.ParseInt(rhs, 10, 64)
			case "custom_wifi":
				p.CustomWifi = rhs == "1" || rhs == "true"
			case "last_sync_at":
				p.LastSyncAt, _ = strconv.ParseInt(rhs, 10, 64)
			case "pending_sync_ver":
				p.PendingSyncVer, _ = strconv.ParseInt(rhs, 10, 64)
			case "pending_sync_src":
				p.PendingSyncSrc = rhs
			}
		}
	}
	for _, p := range peerMap {
		if p.ApID != "" && p.SharedKey != "" {
			if p.KeyFP == "" {
				p.KeyFP = keyFingerprint(p.SharedKey)
			}
			if p.Mode == "" {
				p.Mode = "mesh_node"
			}
			peerStoreMap[strings.ToLower(p.ApID)] = *p
		}
	}
}

func loadMeshPeers() []MeshPeer {
	peerStoreMu.RLock()
	loaded := peerStoreLoaded
	if loaded {
		list := make([]MeshPeer, 0, len(peerStoreMap))
		for _, p := range peerStoreMap {
			list = append(list, p)
		}
		peerStoreMu.RUnlock()
		return list
	}
	peerStoreMu.RUnlock()

	peerStoreMu.Lock()
	ensurePeerStoreLoadedLocked()
	list := make([]MeshPeer, 0, len(peerStoreMap))
	for _, p := range peerStoreMap {
		list = append(list, p)
	}
	peerStoreMu.Unlock()
	return list
}

func findMeshPeer(apID string) (MeshPeer, bool) {
	id := strings.ToLower(strings.TrimSpace(apID))
	if id == "" {
		return MeshPeer{}, false
	}
	peerStoreMu.RLock()
	if peerStoreLoaded {
		p, ok := peerStoreMap[id]
		peerStoreMu.RUnlock()
		return p, ok
	}
	peerStoreMu.RUnlock()

	peerStoreMu.Lock()
	ensurePeerStoreLoadedLocked()
	p, ok := peerStoreMap[id]
	peerStoreMu.Unlock()
	return p, ok
}

func appendPeerUCIPairs(pairs [][2]string, p MeshPeer) [][2]string {
	sec := peerSectionID(p.ApID)
	customStr := "0"
	if p.CustomWifi {
		customStr = "1"
	}
	modeVal := p.Mode
	if modeVal == "" {
		modeVal = "mesh_node"
	}
	return append(pairs,
		[2]string{"maxnet_mesh." + sec, "peer"},
		[2]string{"maxnet_mesh." + sec + ".ap_id", strings.ToLower(p.ApID)},
		[2]string{"maxnet_mesh." + sec + ".name", p.Name},
		[2]string{"maxnet_mesh." + sec + ".model", p.Model},
		[2]string{"maxnet_mesh." + sec + ".mode", modeVal},
		[2]string{"maxnet_mesh." + sec + ".ip", p.IP},
		[2]string{"maxnet_mesh." + sec + ".shared_key", p.SharedKey},
		[2]string{"maxnet_mesh." + sec + ".key_fp", p.KeyFP},
		[2]string{"maxnet_mesh." + sec + ".paired_at", strconv.FormatInt(p.PairedAt, 10)},
		[2]string{"maxnet_mesh." + sec + ".custom_wifi", customStr},
		[2]string{"maxnet_mesh." + sec + ".last_sync_at", strconv.FormatInt(p.LastSyncAt, 10)},
		[2]string{"maxnet_mesh." + sec + ".pending_sync_ver", strconv.FormatInt(p.PendingSyncVer, 10)},
		[2]string{"maxnet_mesh." + sec + ".pending_sync_src", p.PendingSyncSrc},
	)
}

func flushDirtyPeersToUCI() {
	peerStoreMu.Lock()
	if len(peerDirtyMap) == 0 {
		peerStoreMu.Unlock()
		return
	}
	batch := make([]MeshPeer, 0, len(peerDirtyMap))
	for id, p := range peerDirtyMap {
		batch = append(batch, p)
		delete(peerDirtyMap, id)
	}
	peerStoreMu.Unlock()

	pairs := make([][2]string, 0, len(batch)*11)
	for _, p := range batch {
		pairs = appendPeerUCIPairs(pairs, p)
	}
	meshMu.Lock()
	ensureMeshConfigExists()
	err := uciSet("maxnet_mesh", pairs)
	meshMu.Unlock()
	if err != nil {
		peerStoreMu.Lock()
		for _, p := range batch {
			if _, exists := peerDirtyMap[p.ApID]; !exists {
				peerDirtyMap[p.ApID] = p
			}
		}
		peerStoreMu.Unlock()
	}
}

func scheduleDirtyPeerFlush() {
	peerFlushMu.Lock()
	if peerFlushActive {
		peerFlushMu.Unlock()
		return
	}
	peerFlushActive = true
	peerFlushMu.Unlock()
	go func() {
		time.Sleep(3 * time.Second)
		flushDirtyPeersToUCI()
		peerFlushMu.Lock()
		peerFlushActive = false
		peerFlushMu.Unlock()
		peerStoreMu.RLock()
		more := len(peerDirtyMap) > 0
		peerStoreMu.RUnlock()
		if more {
			scheduleDirtyPeerFlush()
		}
	}()
}

func saveMeshPeerMode(p MeshPeer, deferred bool) error {
	sec := peerSectionID(p.ApID)
	if sec == "" {
		return errors.New("invalid ap_id")
	}
	p.ApID = strings.ToLower(strings.TrimSpace(p.ApID))
	p.Section = sec
	if p.Mode == "" {
		p.Mode = "mesh_node"
	}
	if p.KeyFP == "" && p.SharedKey != "" {
		p.KeyFP = keyFingerprint(p.SharedKey)
	}

	peerStoreMu.Lock()
	ensurePeerStoreLoadedLocked()
	prev, existed := peerStoreMap[p.ApID]
	unchanged := existed &&
		prev.Name == p.Name &&
		prev.Model == p.Model &&
		prev.Mode == p.Mode &&
		prev.IP == p.IP &&
		prev.SharedKey == p.SharedKey &&
		prev.KeyFP == p.KeyFP &&
		prev.PairedAt == p.PairedAt &&
		prev.CustomWifi == p.CustomWifi &&
		prev.LastSyncAt == p.LastSyncAt &&
		prev.PendingSyncVer == p.PendingSyncVer &&
		prev.PendingSyncSrc == p.PendingSyncSrc
	peerStoreMap[p.ApID] = p
	if unchanged {
		peerStoreMu.Unlock()
		return nil
	}
	if deferred {
		peerDirtyMap[p.ApID] = p
		peerStoreMu.Unlock()
		scheduleDirtyPeerFlush()
		return nil
	}
	delete(peerDirtyMap, p.ApID)
	peerStoreMu.Unlock()

	meshMu.Lock()
	defer meshMu.Unlock()
	ensureMeshConfigExists()
	return uciSet("maxnet_mesh", appendPeerUCIPairs(nil, p))
}

func saveMeshPeer(p MeshPeer) error {
	return saveMeshPeerMode(p, false)
}

func deleteMeshPeer(apID string) error {
	sec := peerSectionID(apID)
	if sec == "" {
		return errors.New("invalid ap_id")
	}
	id := strings.ToLower(strings.TrimSpace(apID))
	peerCacheMu.Lock()
	delete(peerCache, id)
	peerCacheMu.Unlock()
	peerStoreMu.Lock()
	ensurePeerStoreLoadedLocked()
	delete(peerStoreMap, id)
	delete(peerDirtyMap, id)
	peerStoreMu.Unlock()
	meshMu.Lock()
	defer meshMu.Unlock()
	ensureMeshConfigExists()
	_ = runCmdTimeout(3*time.Second, "uci", "-q", "delete", "maxnet_mesh."+sec)
	_ = runCmdTimeout(5*time.Second, "uci", "-q", "commit", "maxnet_mesh")
	_ = os.Chmod(meshConfigPath, 0600)
	scheduleMeshHostsSync()
	return nil
}

func isLoopbackRequest(r *http.Request) bool {
	if r == nil {
		return false
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err != nil {
		host = strings.TrimSpace(r.RemoteAddr)
	}
	host = strings.Trim(host, "[]")
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return false
	}
	// Reject proxied/forwarded requests from external clients (SSRF / reverse-proxy bypass protection).
	for _, hdr := range []string{
		"X-Real-IP",
		"X-Forwarded-For",
		"X-Forwarded-Host",
		"Forwarded",
		"CF-Connecting-IP",
		"Tailscale-Funnel-Request",
		"Tailscale-User-Login",
	} {
		if strings.TrimSpace(r.Header.Get(hdr)) != "" {
			return false
		}
	}
	// Reject browser cross-origin / DNS-rebinding calls.
	if strings.TrimSpace(r.Header.Get("Origin")) != "" {
		return false
	}
	if strings.EqualFold(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")), "cross-site") {
		return false
	}
	if reqHost := strings.TrimSpace(r.Host); reqHost != "" {
		hn := strings.ToLower(strings.Trim(hostWithoutPort(reqHost), "[]"))
		if hn != "" && hn != "127.0.0.1" && hn != "::1" && hn != "localhost" {
			return false
		}
	}
	return true
}

func computeAutoBondKeyProof(sharedHex, nonce, ctrlID, apID string) string {
	key, err := hex.DecodeString(strings.TrimSpace(sharedHex))
	if err != nil || len(key) == 0 {
		return ""
	}
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(strings.TrimSpace(nonce)))
	mac.Write([]byte("|"))
	mac.Write([]byte(strings.ToLower(strings.TrimSpace(ctrlID))))
	mac.Write([]byte("|"))
	mac.Write([]byte(strings.ToLower(strings.TrimSpace(apID))))
	return hex.EncodeToString(mac.Sum(nil))
}

func verifyAutoBondKeyProof(sharedHex, nonce, ctrlID, apID, proof string) bool {
	if strings.TrimSpace(sharedHex) == "" || strings.TrimSpace(proof) == "" {
		return false
	}
	expect := computeAutoBondKeyProof(sharedHex, nonce, ctrlID, apID)
	if expect == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(expect), []byte(strings.ToLower(strings.TrimSpace(proof)))) == 1
}

func extractRemoteIP(remoteAddr string) string {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	host = strings.TrimPrefix(host, "[")
	host = strings.TrimSuffix(host, "]")
	return strings.TrimSpace(host)
}

func isLANRemoteAddr(remoteAddr string) bool {
	raw := extractRemoteIP(remoteAddr)
	if i := strings.IndexByte(raw, '%'); i > 0 {
		raw = raw[:i]
	}
	ip := net.ParseIP(raw)
	if ip == nil || ip.IsLoopback() || ip.IsUnspecified() || ip.IsMulticast() {
		return false
	}
	if v4 := ip.To4(); v4 != nil {
		return v4[0] == 10 || (v4[0] == 172 && v4[1] >= 16 && v4[1] <= 31) || (v4[0] == 192 && v4[1] == 168) || (v4[0] == 169 && v4[1] == 254)
	}
	return ip.IsLinkLocalUnicast() || ip.IsPrivate()
}

func meshBaseURL(ip string) string {
	clean := strings.TrimSpace(ip)
	clean = strings.TrimPrefix(clean, "[")
	clean = strings.TrimSuffix(clean, "]")
	return "http://" + net.JoinHostPort(clean, "7682")
}

func randJitterMs(maxMs int) time.Duration {
	if maxMs <= 0 {
		return 0
	}
	var b [2]byte
	if _, err := rand.Read(b[:]); err != nil {
		return 0
	}
	v := int(b[0])<<8 | int(b[1])
	return time.Duration(v%maxMs) * time.Millisecond
}

func writeJSON(w http.ResponseWriter, code int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func serveMeshDiscoveryPacket(pc net.PacketConn) {
	defer pc.Close()
	buf := make([]byte, 2048)
	for {
		n, addr, err := pc.ReadFrom(buf)
		if err != nil {
			if errors.Is(err, net.ErrClosed) {
				return
			}
			time.Sleep(50 * time.Millisecond)
			continue
		}
		var req MeshDiscoveryMsg
		if json.Unmarshal(buf[:n], &req) != nil || req.Type != "MAXNET_DISCOVER_V1" {
			continue
		}
		if strings.EqualFold(req.DeviceID, getLocalDeviceID()) {
			continue
		}
		resp := getLocalMeshHello()
		resp.Nonce = req.Nonce
		payload, _ := json.Marshal(resp)
		_, _ = pc.WriteTo(payload, addr)
	}
}

func startMeshDiscoveryServer() {
	if pc6, err := net.ListenPacket("udp6", fmt.Sprintf(":%d", meshDiscoveryPort)); err == nil {
		go serveMeshDiscoveryPacket(pc6)
	}
	pc4, err := net.ListenPacket("udp4", fmt.Sprintf(":%d", meshDiscoveryPort))
	if err != nil {
		fmt.Fprintf(os.Stderr, "[MAXNET-MESH] UDP discovery listener error: %v\n", err)
		return
	}
	serveMeshDiscoveryPacket(pc4)
}

func readLanBroadcastAddrs(selfIP string) []string {
	seen := map[string]bool{"255.255.255.255": true}
	out := []string{"255.255.255.255"}
	addBcast := func(ip net.IP, mask net.IPMask) {
		v4 := ip.To4()
		if v4 == nil || len(mask) != 4 {
			return
		}
		bcast := make(net.IP, 4)
		for i := 0; i < 4; i++ {
			bcast[i] = v4[i] | ^mask[i]
		}
		s := bcast.String()
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	if iface, err := net.InterfaceByName("br-lan"); err == nil {
		if addrs, aerr := iface.Addrs(); aerr == nil {
			for _, a := range addrs {
				if ipNet, ok := a.(*net.IPNet); ok {
					addBcast(ipNet.IP, ipNet.Mask)
				}
			}
		}
	}
	if uciGet("maxnet_mesh.local.mode") == "repeater" || len(out) == 1 {
		for _, ifName := range discoverActiveStaIfaces() {
			if iface, err := net.InterfaceByName(ifName); err == nil {
				if addrs, aerr := iface.Addrs(); aerr == nil {
					for _, a := range addrs {
						if ipNet, ok := a.(*net.IPNet); ok {
							addBcast(ipNet.IP, ipNet.Mask)
						}
					}
				}
			}
		}
	}
	if len(out) == 1 {
		if ip := net.ParseIP(selfIP).To4(); ip != nil {
			s := fmt.Sprintf("%d.%d.%d.255", ip[0], ip[1], ip[2])
			if !seen[s] {
				out = append(out, s)
			}
		}
	}
	return out
}

func readNeighborCandidateIPs(selfIP string, skipIPs map[string]bool) []string {
	seen := map[string]bool{selfIP: true, "127.0.0.1": true, "::1": true, "0.0.0.0": true}
	for k := range skipIPs {
		seen[k] = true
	}
	var ips []string
	addIP := func(ip string) {
		ip = strings.TrimSpace(ip)
		if ip == "" || seen[ip] {
			return
		}
		if net.ParseIP(ip) == nil {
			return
		}
		seen[ip] = true
		ips = append(ips, ip)
	}
	for _, p := range loadMeshPeers() {
		addIP(p.IP)
	}
	addIP(readDefaultGatewayIP())
	if d, err := os.ReadFile("/proc/net/arp"); err == nil {
		for idx, line := range strings.Split(string(d), "\n") {
			if idx == 0 {
				continue
			}
			f := strings.Fields(line)
			if len(f) >= 6 && f[2] != "0x0" && f[5] == "br-lan" && !strings.HasPrefix(f[0], "10.200.0.") {
				addIP(f[0])
				if len(ips) >= meshMaxFallbackProbes {
					return ips
				}
			}
		}
	}
	// Do not spam arbitrary DHCP leases with port-7682 SYNs when UDP discovery handles live peers
	return ips
}

func probeHelloHTTP(ip string) (*MeshDiscoveryMsg, error) {
	resp, err := meshProbeClient.Get(meshBaseURL(ip) + "/mesh/hello")
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("status %d", resp.StatusCode)
	}
	var msg MeshDiscoveryMsg
	if err := json.NewDecoder(io.LimitReader(resp.Body, 8192)).Decode(&msg); err != nil {
		return nil, err
	}
	if msg.DeviceID == "" {
		return nil, errors.New("empty device_id")
	}
	msg.IP = ip
	return &msg, nil
}

func discoverLANMaxnetNodes() []MeshDiscoveryMsg {
	selfID := getLocalDeviceID()
	selfIP := getLocalLanIP()
	results := make(map[string]MeshDiscoveryMsg)
	respondedIPs := make(map[string]bool)
	var resMu sync.Mutex

	addNode := func(m MeshDiscoveryMsg) {
		m.DeviceID = strings.ToLower(m.DeviceID)
		if m.DeviceID == "" || m.DeviceID == selfID {
			return
		}
		resMu.Lock()
		defer resMu.Unlock()
		if m.IP != "" {
			respondedIPs[m.IP] = true
		}
		if existing, ok := results[m.DeviceID]; !ok || existing.IP == "" {
			results[m.DeviceID] = m
		}
	}

	// 1. Dual-stack UDP broadcast & multicast sweep on br-lan (IPv4 subnet/global broadcast + IPv6 ff02::1)
	reqNonce, _ := challengeStore.Issue()
	reqBytes, _ := json.Marshal(MeshDiscoveryMsg{
		Type:     "MAXNET_DISCOVER_V1",
		Nonce:    reqNonce,
		DeviceID: selfID,
	})
	if pc, err := net.ListenPacket("udp4", ":0"); err == nil {
		for _, dst := range readLanBroadcastAddrs(selfIP) {
			if ua, uerr := net.ResolveUDPAddr("udp4", fmt.Sprintf("%s:%d", dst, meshDiscoveryPort)); uerr == nil {
				_, _ = pc.WriteTo(reqBytes, ua)
			}
		}
		_ = pc.SetReadDeadline(time.Now().Add(650 * time.Millisecond))
		buf := make([]byte, 2048)
		for {
			n, addr, rerr := pc.ReadFrom(buf)
			if rerr != nil {
				break
			}
			var ann MeshDiscoveryMsg
			if json.Unmarshal(buf[:n], &ann) == nil && ann.Type == "MAXNET_ANNOUNCE_V1" && ann.Nonce == reqNonce {
				if ua, ok := addr.(*net.UDPAddr); ok && ua.IP != nil {
					ann.IP = ua.IP.String()
				}
				addNode(ann)
			}
		}
		_ = pc.Close()
	}
	if pc6, err := net.ListenPacket("udp6", ":0"); err == nil {
		mcastIfaces := []string{"br-lan"}
		if uciGet("maxnet_mesh.local.mode") == "repeater" {
			mcastIfaces = append(mcastIfaces, discoverActiveStaIfaces()...)
		}
		sent6 := false
		for _, ifName := range mcastIfaces {
			if ua6, uerr := net.ResolveUDPAddr("udp6", fmt.Sprintf("[ff02::1%%%s]:%d", ifName, meshDiscoveryPort)); uerr == nil {
				if _, werr := pc6.WriteTo(reqBytes, ua6); werr == nil {
					sent6 = true
				}
			}
		}
		if sent6 {
			_ = pc6.SetReadDeadline(time.Now().Add(350 * time.Millisecond))
			buf := make([]byte, 2048)
			for {
				n, addr, rerr := pc6.ReadFrom(buf)
				if rerr != nil {
					break
				}
				var ann MeshDiscoveryMsg
				if json.Unmarshal(buf[:n], &ann) == nil && ann.Type == "MAXNET_ANNOUNCE_V1" && ann.Nonce == reqNonce {
					if ua, ok := addr.(*net.UDPAddr); ok && ua.IP != nil {
						if ua.Zone != "" && ua.IP.IsLinkLocalUnicast() {
							ann.IP = ua.IP.String() + "%" + ua.Zone
						} else {
							ann.IP = ua.IP.String()
						}
					}
					addNode(ann)
				}
			}
		}
		_ = pc6.Close()
	}

	// 2. Bounded concurrent TCP/HTTP fallback ONLY for saved peers, gateway, or slow-throttled ARP neighbors
	fallbackProbeMu.Lock()
	allowNeighborScan := len(results) == 0 && time.Since(lastFallbackProbeAt) >= 45*time.Second
	if allowNeighborScan {
		lastFallbackProbeAt = time.Now()
	}
	fallbackProbeMu.Unlock()

	var ips []string
	if allowNeighborScan {
		ips = readNeighborCandidateIPs(selfIP, respondedIPs)
	} else {
		seenFB := map[string]bool{selfIP: true, "127.0.0.1": true, "::1": true, "0.0.0.0": true}
		for k := range respondedIPs {
			seenFB[k] = true
		}
		for _, p := range loadMeshPeers() {
			if p.IP != "" && !seenFB[p.IP] {
				seenFB[p.IP] = true
				ips = append(ips, p.IP)
			}
		}
		if gw := readDefaultGatewayIP(); gw != "" && !seenFB[gw] {
			ips = append(ips, gw)
		}
	}
	if len(ips) > 0 {
		var wg sync.WaitGroup
		sem := make(chan struct{}, meshWorkerPoolSize)
		for _, ip := range ips {
			wg.Add(1)
			go func(targetIP string) {
				defer wg.Done()
				sem <- struct{}{}
				defer func() { <-sem }()
				if msg, err := probeHelloFn(targetIP); err == nil {
					addNode(*msg)
				}
			}(ip)
		}
		wg.Wait()
	}

	list := make([]MeshDiscoveryMsg, 0, len(results))
	for _, v := range results {
		list = append(list, v)
	}
	return list
}

func fetchAPChallenge(apIP string) (nonce string, apTime int64, apID string, err error) {
	resp, err := meshChClient.Get(meshBaseURL(apIP) + "/mesh/challenge")
	if err != nil {
		return "", 0, "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return "", 0, "", fmt.Errorf("challenge HTTP %d", resp.StatusCode)
	}
	var out struct {
		Nonce    string `json:"nonce"`
		ApTime   int64  `json:"ap_time"`
		DeviceID string `json:"device_id"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&out); err != nil {
		return "", 0, "", err
	}
	if out.Nonce == "" {
		return "", 0, "", errors.New("empty challenge nonce")
	}
	return out.Nonce, out.ApTime, strings.ToLower(out.DeviceID), nil
}

func callEncryptedAPEndpoint(apIP, path, rawKey, apID string, inner interface{}) ([]byte, error) {
	nonce, apTime, resolvedID, err := fetchAPChallenge(apIP)
	if err != nil {
		return nil, err
	}
	if apID == "" {
		apID = resolvedID
	}
	ctrlID := getLocalDeviceID()
	env, err := encryptMeshPayload(rawKey, ctrlID, apID, nonce, apTime, inner)
	if err != nil {
		return nil, err
	}
	reqBytes, _ := json.Marshal(env)
	resp, err := meshHTTPClient.Post(meshBaseURL(apIP)+path, "application/json", bytes.NewReader(reqBytes))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 262144))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("AP returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var respEnv MeshEnvelope
	if err := json.Unmarshal(body, &respEnv); err != nil {
		return nil, err
	}
	return decryptMeshPayload(rawKey, &respEnv)
}

var allowLoopbackAutoBondForTest bool

func findRadioByBand(band string) string {
	out, err := uciShowWirelessFn()
	if err == nil {
		for _, line := range strings.Split(out, "\n") {
			line = strings.TrimSpace(line)
			if !strings.HasSuffix(line, "=wifi-device") {
				continue
			}
			sec := strings.TrimPrefix(strings.SplitN(line, "=", 2)[0], "wireless.")
			if strings.EqualFold(uciGet("wireless."+sec+".band"), band) {
				return sec
			}
		}
	}
	return ""
}

func findAPSection(radio string) string {
	if radio == "" {
		return ""
	}
	defSec := "default_" + radio
	if uciGet("wireless."+defSec) != "" {
		return defSec
	}
	out, err := outputCmdTimeout(5*time.Second, "uci", "-q", "show", "wireless")
	if err == nil {
		var ifaces []string
		for _, line := range strings.Split(string(out), "\n") {
			line = strings.TrimSpace(line)
			if strings.HasSuffix(line, "=wifi-iface") {
				sec := strings.TrimPrefix(strings.SplitN(line, "=", 2)[0], "wireless.")
				ifaces = append(ifaces, sec)
			}
		}
		for _, sec := range ifaces {
			if uciGet("wireless."+sec+".device") == radio && uciGet("wireless."+sec+".mode") == "ap" {
				return sec
			}
		}
	}
	return defSec
}

func parseIwStationDumpOutput(ifname, band, ssid, dumpOut string) []map[string]interface{} {
	stations := make([]map[string]interface{}, 0)
	var cur map[string]interface{}
	flush := func() {
		if cur != nil {
			if mac, _ := cur["mac"].(string); mac != "" {
				stations = append(stations, cur)
			}
		}
	}
	for _, rawLine := range strings.Split(dumpOut, "\n") {
		line := strings.TrimSpace(rawLine)
		if strings.HasPrefix(line, "Station ") {
			flush()
			fields := strings.Fields(line)
			mac := ""
			if len(fields) >= 2 {
				mac = strings.ToLower(fields[1])
			}
			cur = map[string]interface{}{
				"mac":           mac,
				"ifname":        ifname,
				"band":          band,
				"ssid":          ssid,
				"signal_dbm":    -70,
				"connected_sec": 0,
				"rx_bytes":      int64(0),
				"tx_bytes":      int64(0),
				"tx_bitrate":    "--",
				"rx_bitrate":    "--",
			}
			continue
		}
		if cur == nil {
			continue
		}
		colon := strings.IndexByte(line, ':')
		if colon <= 0 {
			continue
		}
		k := strings.TrimSpace(line[:colon])
		v := strings.TrimSpace(line[colon+1:])
		switch k {
		case "signal", "signal avg":
			if k == "signal" {
				if prev, ok := cur["_has_avg"].(bool); ok && prev {
					continue
				}
			} else {
				cur["_has_avg"] = true
			}
			if f := strings.Fields(v); len(f) > 0 {
				if sig, err := strconv.Atoi(f[0]); err == nil {
					cur["signal_dbm"] = sig
				}
			}
		case "rx bytes":
			if n, err := strconv.ParseInt(v, 10, 64); err == nil {
				cur["rx_bytes"] = n
			}
		case "tx bytes":
			if n, err := strconv.ParseInt(v, 10, 64); err == nil {
				cur["tx_bytes"] = n
			}
		case "connected time":
			if f := strings.Fields(v); len(f) > 0 {
				if sec, err := strconv.Atoi(f[0]); err == nil {
					cur["connected_sec"] = sec
				}
			}
		case "tx bitrate":
			cur["tx_bitrate"] = v
		case "rx bitrate":
			cur["rx_bitrate"] = v
		}
	}
	flush()
	for _, st := range stations {
		delete(st, "_has_avg")
	}
	return stations
}

var iwinfoPktsRe = regexp.MustCompile(`\s+\d+\s+Pkts\.?$`)

func parseHostapdClientsJSON(ifname, band, ssid, raw string) []map[string]interface{} {
	var parsed struct {
		Freq    int `json:"freq"`
		Clients map[string]struct {
			Assoc  *bool `json:"assoc"`
			Signal *int  `json:"signal"`
			Bytes  struct {
				Rx int64 `json:"rx"`
				Tx int64 `json:"tx"`
			} `json:"bytes"`
			Rate struct {
				Rx float64 `json:"rx"`
				Tx float64 `json:"tx"`
			} `json:"rate"`
		} `json:"clients"`
	}
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil || len(parsed.Clients) == 0 {
		return nil
	}
	if parsed.Freq >= 4900 {
		band = "5 GHz"
	}
	macs := make([]string, 0, len(parsed.Clients))
	for m := range parsed.Clients {
		macs = append(macs, m)
	}
	sort.Strings(macs)
	var stations []map[string]interface{}
	for _, rawMAC := range macs {
		cl := parsed.Clients[rawMAC]
		if cl.Assoc != nil && !*cl.Assoc {
			continue
		}
		mac := strings.ToLower(strings.TrimSpace(rawMAC))
		if !macRe.MatchString(mac) {
			continue
		}
		sig := -70
		if cl.Signal != nil && *cl.Signal != 0 {
			sig = *cl.Signal
		}
		txRate := "--"
		if cl.Rate.Tx > 0 {
			txRate = fmt.Sprintf("%.1f MBit/s", cl.Rate.Tx/1000.0)
		}
		rxRate := "--"
		if cl.Rate.Rx > 0 {
			rxRate = fmt.Sprintf("%.1f MBit/s", cl.Rate.Rx/1000.0)
		}
		stations = append(stations, map[string]interface{}{
			"mac":           mac,
			"ifname":        ifname,
			"band":          band,
			"ssid":          ssid,
			"signal_dbm":    sig,
			"connected_sec": 0,
			"rx_bytes":      cl.Bytes.Rx,
			"tx_bytes":      cl.Bytes.Tx,
			"tx_bitrate":    txRate,
			"rx_bitrate":    rxRate,
		})
	}
	return stations
}

func parseIwinfoAssoclistOutput(ifname, band, ssid, raw string) []map[string]interface{} {
	var stations []map[string]interface{}
	var cur map[string]interface{}
	flush := func() {
		if cur != nil {
			stations = append(stations, cur)
			cur = nil
		}
	}
	for _, rawLine := range strings.Split(raw, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) >= 2 && macRe.MatchString(fields[0]) {
			flush()
			sig := -70
			for i := 1; i < len(fields); i++ {
				if fields[i] == "dBm" {
					if v, err := strconv.Atoi(fields[i-1]); err == nil {
						sig = v
						break
					}
				}
			}
			cur = map[string]interface{}{
				"mac":           strings.ToLower(fields[0]),
				"ifname":        ifname,
				"band":          band,
				"ssid":          ssid,
				"signal_dbm":    sig,
				"connected_sec": 0,
				"rx_bytes":      int64(0),
				"tx_bytes":      int64(0),
				"tx_bitrate":    "--",
				"rx_bitrate":    "--",
			}
			continue
		}
		if cur == nil {
			continue
		}
		if strings.HasPrefix(line, "TX:") {
			v := strings.TrimSpace(iwinfoPktsRe.ReplaceAllString(strings.TrimSpace(strings.TrimPrefix(line, "TX:")), ""))
			if v != "" && !strings.EqualFold(v, "unknown") {
				cur["tx_bitrate"] = v
			}
		} else if strings.HasPrefix(line, "RX:") {
			v := strings.TrimSpace(iwinfoPktsRe.ReplaceAllString(strings.TrimSpace(strings.TrimPrefix(line, "RX:")), ""))
			if v != "" && !strings.EqualFold(v, "unknown") {
				cur["rx_bitrate"] = v
			}
		}
	}
	flush()
	return stations
}

func readLocalWifiStations() []map[string]interface{} {
	allStations := make([]map[string]interface{}, 0)
	out, err := outputCmdTimeout(5*time.Second, "iw", "dev")
	if err != nil {
		return allStations
	}
	type apIface struct {
		name string
		band string
		ssid string
	}
	var ifaces []apIface
	var curName, curType, curSSID, curBand string
	flushIface := func() {
		if curName != "" && (strings.EqualFold(curType, "AP") || strings.EqualFold(curType, "AP/VLAN")) {
			if curBand == "" {
				curBand = "2.4 GHz"
			}
			ifaces = append(ifaces, apIface{name: curName, band: curBand, ssid: curSSID})
		}
	}
	for _, rawLine := range strings.Split(string(out), "\n") {
		line := strings.TrimSpace(rawLine)
		if strings.HasPrefix(line, "Interface ") {
			flushIface()
			curName = strings.TrimSpace(strings.TrimPrefix(line, "Interface "))
			curType, curSSID, curBand = "", "", ""
		} else if strings.HasPrefix(line, "type ") {
			curType = strings.TrimSpace(strings.TrimPrefix(line, "type "))
		} else if strings.HasPrefix(line, "ssid ") {
			curSSID = strings.TrimSpace(strings.TrimPrefix(line, "ssid "))
		} else if strings.HasPrefix(line, "channel ") {
			if idx := strings.Index(line, "("); idx >= 0 {
				if f := strings.Fields(line[idx+1:]); len(f) > 0 {
					if freq, err := strconv.Atoi(f[0]); err == nil && freq >= 4900 {
						curBand = "5 GHz"
					} else {
						curBand = "2.4 GHz"
					}
				}
			}
		}
	}
	flushIface()

	seenMAC := make(map[string]bool)
	for _, ifc := range ifaces {
		var parsed []map[string]interface{}
		if stOut, err := outputCmdTimeout(3*time.Second, "iw", "dev", ifc.name, "station", "dump"); err == nil {
			parsed = parseIwStationDumpOutput(ifc.name, ifc.band, ifc.ssid, string(stOut))
		}
		if len(parsed) == 0 {
			if hOut, err := outputCmdTimeout(2*time.Second, "ubus", "-t", "2", "call", "hostapd."+ifc.name, "get_clients"); err == nil {
				parsed = parseHostapdClientsJSON(ifc.name, ifc.band, ifc.ssid, string(hOut))
			}
		}
		if len(parsed) == 0 {
			if iOut, err := outputCmdTimeout(2*time.Second, "iwinfo", ifc.name, "assoclist"); err == nil {
				parsed = parseIwinfoAssoclistOutput(ifc.name, ifc.band, ifc.ssid, string(iOut))
			}
		}
		for _, st := range parsed {
			mac, _ := st["mac"].(string)
			if mac != "" {
				if seenMAC[mac] {
					continue
				}
				seenMAC[mac] = true
			}
			allStations = append(allStations, st)
		}
	}
	return allStations
}

var (
	hostapdCapsOnce sync.Once
	hostapdHasBssTm bool
)

func hostapdSupportsBssTransition() bool {
	hostapdCapsOnce.Do(func() {
		needle := []byte("\x00bss_transition\x00")
		for _, bin := range []string{"/usr/sbin/wpad", "/usr/sbin/hostapd"} {
			if raw, err := os.ReadFile(bin); err == nil {
				if bytes.Contains(raw, needle) {
					hostapdHasBssTm = true
					return
				}
			}
		}
	})
	return hostapdHasBssTm
}

func computeBandFTPolicy(enc string, hasR0R1 bool) (ftEnabled bool, ftPSKLocal bool) {
	e := strings.ToLower(strings.TrimSpace(enc))
	switch {
	case e == "" || e == "none":
		return false, false
	case strings.HasPrefix(e, "psk"):
		return true, true
	case strings.HasPrefix(e, "sae-mixed"):
		return true, true
	case strings.HasPrefix(e, "sae"):
		// Pure WPA3-SAE cannot use ft_psk_generate_local without explicit r0kh/r1kh keys.
		if hasR0R1 {
			return true, false
		}
		return false, false
	default:
		return false, false
	}
}

func ieee80211wForEnc(enc string) (val string, shouldDelete bool) {
	e := strings.ToLower(strings.TrimSpace(enc))
	switch {
	case strings.HasPrefix(e, "sae-mixed"):
		return "1", false
	case strings.HasPrefix(e, "sae"):
		return "2", false
	case e == "" || e == "none":
		return "", true
	default:
		return "0", false
	}
}

func buildBandRoamingUCIOps(apSec, enc, mobDomain string, enable bool) []uciOp {
	if apSec == "" || uciGet("wireless."+apSec) == "" {
		return nil
	}
	var ops []uciOp
	setIf := func(opt, val string) {
		key := "wireless." + apSec + "." + opt
		if uciGet(key) != val {
			ops = append(ops, uciOp{key: key, val: val})
		}
	}
	delIf := func(opt string) {
		key := "wireless." + apSec + "." + opt
		if uciGet(key) != "" {
			ops = append(ops, uciOp{del: true, key: key})
		}
	}
	if enable {
		hasR0R1 := uciGet("wireless."+apSec+".r0kh") != "" && uciGet("wireless."+apSec+".r1kh") != ""
		ftEn, ftPSKLocal := computeBandFTPolicy(enc, hasR0R1)
		if ftEn {
			setIf("ieee80211r", "1")
			setIf("ft_over_ds", "0")
			setIf("reassociation_deadline", "20000")
			if ftPSKLocal {
				setIf("ft_psk_generate_local", "1")
			} else {
				delIf("ft_psk_generate_local")
			}
			setIf("mobility_domain", mobDomain)
		} else {
			setIf("ieee80211r", "0")
			delIf("ft_psk_generate_local")
		}
		setIf("ieee80211k", "1")
		setIf("rrm_neighbor_report", "1")
		setIf("rrm_beacon_report", "1")
		// Keep multicast_to_unicast disabled so OpenWrt netifd-wireless.sh does not force hostapd ap_isolate=1 across Wi-Fi/LAN clients.
		setIf("multicast_to_unicast", "0")
		if uciGet("wireless."+apSec+".isolate") == "" {
			setIf("isolate", "0")
		}
		// Avoid kicking sleeping mobile clients on low ack counts.
		setIf("disassoc_low_ack", "0")
		if hostapdSupportsBssTransition() {
			setIf("bss_transition", "1")
		} else {
			delIf("bss_transition")
		}
	} else {
		setIf("ieee80211r", "0")
		delIf("ft_psk_generate_local")
		setIf("disassoc_low_ack", "0")
	}
	return ops
}

func applyBandRoamingUCI(apSec, enc, mobDomain string, enable bool) bool {
	ops := buildBandRoamingUCIOps(apSec, enc, mobDomain, enable)
	if len(ops) == 0 {
		return false
	}
	_ = uciBatch("wireless", ops)
	return true
}

func syncControllerLocalRoaming(mobDomain string, enable bool) {
	var ops []uciOp
	for _, band := range []string{"2g", "5g"} {
		radio := findRadioByBand(band)
		if radio == "" || uciGet("wireless."+radio) == "" {
			continue
		}
		apSec := findAPSection(radio)
		enc := uciGet("wireless." + apSec + ".encryption")
		ops = append(ops, buildBandRoamingUCIOps(apSec, enc, mobDomain, enable)...)
	}
	if len(ops) > 0 {
		if err := uciBatch("wireless", ops); err == nil {
			go func() {
				time.Sleep(150 * time.Millisecond)
				_ = runCmdTimeout(20*time.Second, "/sbin/wifi", "reload")
			}()
		}
	}
}

func readMainWifiSyncParams() map[string]interface{} {
	bandSnap := func(band string) (bool, string, string, string, bool, string, string) {
		radio := findRadioByBand(band)
		if radio == "" || uciGet("wireless."+radio) == "" {
			return false, "", "none", "", false, "", ""
		}
		apSec := findAPSection(radio)
		rDis := uciGet("wireless." + radio + ".disabled")
		iDis := uciGet("wireless." + apSec + ".disabled")
		en := rDis != "1" && iDis != "1"
		ssid := uciGet("wireless." + apSec + ".ssid")
		enc := uciGet("wireless." + apSec + ".encryption")
		if enc == "" {
			enc = "none"
		}
		key := uciGet("wireless." + apSec + ".key")
		hid := uciGet("wireless."+apSec+".hidden") == "1"
		ht := strings.TrimSpace(uciGet("wireless." + radio + ".htmode"))
		cc := strings.ToUpper(strings.TrimSpace(uciGet("wireless." + radio + ".country")))
		return en, ssid, enc, key, hid, ht, cc
	}
	en2, ssid2, enc2, key2, hid2, ht2, cc2 := bandSnap("2g")
	en5, ssid5, enc5, key5, hid5, ht5, cc5 := bandSnap("5g")
	roamEn := uciGet("maxnet_mesh.local.roaming_enabled") != "0"
	mobDomain := computeMobilityDomain(getLocalDeviceID())
	params := map[string]interface{}{
		"enable_2g":       en2,
		"enc_2g":          enc2,
		"hidden_2g":       hid2,
		"enable_5g":       en5,
		"enc_5g":          enc5,
		"hidden_5g":       hid5,
		"roaming_enabled": roamEn,
		"mobility_domain": mobDomain,
	}
	r5 := findRadioByBand("5g")
	he160Raw := ""
	baseHt5 := ""
	if r5 != "" {
		he160Raw = strings.TrimSpace(uciGet("wireless." + r5 + ".he160_enabled"))
		baseHt5 = strings.TrimSpace(uciGet("wireless." + r5 + ".base_htmode"))
	}
	if he160Raw == "" {
		if strings.Contains(strings.ToUpper(ht5), "160") {
			he160Raw = "1"
		} else {
			he160Raw = "0"
		}
	}
	baseHt5 = strings.TrimSpace(baseHt5)
	if baseHt5 == "" {
		if strings.EqualFold(ht5, "VHT160") {
			baseHt5 = "VHT80"
		} else if strings.Contains(strings.ToUpper(ht5), "160") || ht5 == "" {
			baseHt5 = "HE80"
		} else {
			baseHt5 = ht5
		}
	}
	if he160Raw != "1" && strings.Contains(strings.ToUpper(ht5), "160") {
		ht5 = baseHt5
	}
	params["he160_enabled"] = (he160Raw == "1")
	params["base_htmode_5g"] = baseHt5
	if ht2 != "" {
		params["htmode_2g"] = ht2
	}
	if cc2 != "" {
		params["country_2g"] = cc2
	}
	if ht5 != "" {
		params["htmode_5g"] = ht5
	}
	if cc5 != "" {
		params["country_5g"] = cc5
	}
	if ssid2 != "" {
		params["ssid_2g"] = ssid2
	}
	if key2 != "" && enc2 != "none" {
		params["key_2g"] = key2
	}
	if ssid5 != "" {
		params["ssid_5g"] = ssid5
	}
	if key5 != "" && enc5 != "none" {
		params["key_5g"] = key5
	}
	return params
}

type MeshChannelPlan struct {
	Ch2g string
	Ch5g string
}

func parseIwDevActiveChannel(iwOut, band string) string {
	wantLow, wantHigh := 2400, 2500
	if band == "5g" {
		wantLow, wantHigh = 5000, 5950
	}
	for _, rawLine := range strings.Split(iwOut, "\n") {
		line := strings.TrimSpace(rawLine)
		if !strings.HasPrefix(line, "channel ") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 3 {
			continue
		}
		chNum, err := strconv.Atoi(fields[1])
		if err != nil || chNum <= 0 {
			continue
		}
		freqStr := strings.TrimPrefix(fields[2], "(")
		if freq, ferr := strconv.Atoi(freqStr); ferr == nil && freq >= wantLow && freq <= wantHigh {
			return strconv.Itoa(chNum)
		}
	}
	return ""
}

func readControllerRadioContext() (ctrl2g, ctrl5g, ht2g, ht5g, country string) {
	iwOut := ""
	iwLoaded := false
	readBand := func(band string) (string, string, string) {
		radio := findRadioByBand(band)
		if radio == "" || uciGet("wireless."+radio) == "" {
			return "", "", ""
		}
		ch := strings.TrimSpace(uciGet("wireless." + radio + ".channel"))
		ht := strings.TrimSpace(uciGet("wireless." + radio + ".htmode"))
		c := strings.ToUpper(strings.TrimSpace(uciGet("wireless." + radio + ".country")))
		if ch == "" || strings.EqualFold(ch, "auto") || ch == "0" {
			if !iwLoaded {
				if out, err := outputCmdTimeout(5*time.Second, "iw", "dev"); err == nil {
					iwOut = string(out)
				}
				iwLoaded = true
			}
			if liveCh := parseIwDevActiveChannel(iwOut, band); liveCh != "" {
				ch = liveCh
			}
		}
		return ch, ht, c
	}
	var c2Country, c5Country string
	ctrl2g, ht2g, c2Country = readBand("2g")
	ctrl5g, ht5g, c5Country = readBand("5g")
	country = c5Country
	if country == "" {
		country = c2Country
	}
	return ctrl2g, ctrl5g, ht2g, ht5g, country
}

func channels2gOverlap(a, b int, wide bool) bool {
	if a <= 0 || b <= 0 {
		return false
	}
	diff := a - b
	if diff < 0 {
		diff = -diff
	}
	sep := 5
	if wide {
		// 40 MHz bonded channels span ~40 MHz (need 9-channel / 45 MHz center separation; 1 and 11 have diff=10).
		sep = 9
	}
	return diff < sep
}

func blocksFor5gChannel(ch int, htmode string) []string {
	if ch <= 0 {
		return nil
	}
	base := ""
	switch {
	case ch >= 36 && ch <= 48:
		base = "36"
	case ch >= 52 && ch <= 64:
		base = "52"
	case ch >= 100 && ch <= 112:
		base = "100"
	case ch >= 116 && ch <= 128:
		base = "116"
	case ch >= 132 && ch <= 144:
		base = "132"
	case ch >= 149 && ch <= 161:
		base = "149"
	case ch >= 165 && ch <= 177:
		base = "165"
	default:
		return []string{strconv.Itoa(ch)}
	}
	if strings.Contains(strings.ToUpper(htmode), "160") {
		if base == "36" || base == "52" {
			return []string{"36", "52"}
		}
		if base == "100" || base == "116" {
			return []string{"100", "116"}
		}
		if base == "149" || base == "165" {
			return []string{"149", "165"}
		}
	}
	return []string{base}
}

func validateLocal5gCapsScript(cc, ch string) (checked bool, supports160 bool, ch160Ok bool) {
	if _, err := os.Stat("/usr/lib/maxnet/wifi_reg_caps.sh"); err != nil {
		return false, false, false
	}
	out, err := outputCmdTimeout(8*time.Second, "/bin/sh", "/usr/lib/maxnet/wifi_reg_caps.sh", "probe", cc, ch)
	if err != nil || len(out) == 0 {
		return false, false, false
	}
	var parsed struct {
		Supports160  bool `json:"supports_160"`
		Channel160Ok bool `json:"channel_160_ok"`
	}
	if json.Unmarshal(out, &parsed) != nil {
		return false, false, false
	}
	return true, parsed.Supports160, parsed.Channel160Ok
}

func countrySupports160(country string) bool {
	cc := strings.ToUpper(strings.TrimSpace(country))
	if checked, supp, _ := validateLocal5gCapsScript(cc, "auto"); checked {
		return supp
	}
	switch cc {
	case "", "00", "IN":
		return false
	}
	return true
}

func countryCan160Channel(country, ch string) bool {
	c := strings.ToUpper(strings.TrimSpace(country))
	chClean := strings.TrimSpace(ch)
	if chClean == "" {
		chClean = "auto"
	}
	if checked, supp, chOk := validateLocal5gCapsScript(c, chClean); checked {
		return supp && (chClean == "auto" || chOk)
	}
	if !countrySupports160(country) {
		return false
	}
	switch chClean {
	case "36", "40", "44", "48", "52", "56", "60", "64":
		return true
	case "100", "104", "108", "112", "116", "120", "124", "128":
		return c != "AU"
	case "auto", "":
		return true
	}
	return false
}

func fiveGigPoolForCountry(country string) []string {
	c := strings.ToUpper(strings.TrimSpace(country))
	switch c {
	case "IN":
		// Prefer non-DFS 36 first, then 149 for HE80; DFS 100 is preferred ahead of 149 when HE160 is enabled (score +3 penalty on non-160).
		return []string{"36", "149", "100", "116", "132"}
	case "JP", "DE", "FR", "IT", "ES", "NL", "BE", "AT", "CH", "SE", "NO", "DK", "FI", "PL", "CZ", "PT", "GR", "IE", "GB", "UK", "HU", "RO":
		return []string{"36", "52", "100", "132"}
	default:
		return []string{"36", "149", "52", "100", "132"}
	}
}

func readPeerCachedWifiBand(tel map[string]interface{}, bandKey string) (ch string, ht string) {
	if tel == nil {
		return "", ""
	}
	wifiObj, ok := tel["wifi"].(map[string]interface{})
	if !ok {
		return "", ""
	}
	bandObj, ok := wifiObj[bandKey].(map[string]interface{})
	if !ok {
		return "", ""
	}
	if v, ok := bandObj["channel"].(string); ok {
		ch = strings.TrimSpace(v)
	}
	if v, ok := bandObj["htmode"].(string); ok {
		ht = strings.TrimSpace(v)
	}
	return ch, ht
}

func planMeshChannels(ctrl2g, ctrl5g, ctrlHt2g, ctrlHt5g, country string, peers []MeshPeer, telemetry map[string]map[string]interface{}) map[string]MeshChannelPlan {
	plans := make(map[string]MeshChannelPlan)
	sorted := make([]MeshPeer, 0, len(peers))
	for _, p := range peers {
		if !p.CustomWifi && p.ApID != "" {
			sorted = append(sorted, p)
		}
	}
	if len(sorted) == 0 {
		return plans
	}
	sort.Slice(sorted, func(i, j int) bool {
		if sorted[i].PairedAt != sorted[j].PairedAt {
			return sorted[i].PairedAt < sorted[j].PairedAt
		}
		return strings.ToLower(sorted[i].ApID) < strings.ToLower(sorted[j].ApID)
	})

	wide2g := strings.Contains(ctrlHt2g, "40")
	canon2g := []int{1, 6, 11}
	ctrl2Int, _ := strconv.Atoi(strings.TrimSpace(ctrl2g))
	// O(1) channel bucket counts instead of O(N^2) slices (scales linearly to 500+ nodes)
	used2gCount := map[int]int{}
	ctrl2Blocked := map[int]bool{}
	if ctrl2Int > 0 {
		used2gCount[ctrl2Int] = 1
		for _, cand := range canon2g {
			if channels2gOverlap(cand, ctrl2Int, wide2g) {
				ctrl2Blocked[cand] = true
			}
		}
	}
	free2gSlots := 0
	for _, cand := range canon2g {
		if !ctrl2Blocked[cand] {
			free2gSlots++
		}
	}
	if free2gSlots == 0 {
		free2gSlots = len(canon2g)
	}
	fairMax2g := (len(sorted) + free2gSlots - 1) / free2gSlots
	if fairMax2g < 1 {
		fairMax2g = 1
	}

	canon5g := fiveGigPoolForCountry(country)
	ctrl5Int, _ := strconv.Atoi(strings.TrimSpace(ctrl5g))
	ctrl5Blocks := make(map[string]bool)
	used5g := make(map[string]int, 8)
	if ctrl5Int > 0 {
		for _, blk := range blocksFor5gChannel(ctrl5Int, ctrlHt5g) {
			used5g[blk]++
			ctrl5Blocks[blk] = true
		}
	}
	canon5gSet := make(map[string]bool, len(canon5g))
	free5gSlots := 0
	for _, ch := range canon5g {
		canon5gSet[ch] = true
		if !ctrl5Blocks[ch] {
			free5gSlots++
		}
	}
	if free5gSlots == 0 {
		free5gSlots = len(canon5g)
	}
	fairMax5g := (len(sorted) + free5gSlots - 1) / free5gSlots
	if fairMax5g < 1 {
		fairMax5g = 1
	}

	overlap2gScore := func(cand int, pWide bool) int {
		score := 0
		for usedCh, cnt := range used2gCount {
			if cnt > 0 && channels2gOverlap(cand, usedCh, pWide) {
				score += cnt * 10
			}
		}
		if ctrl2Int > 0 && channels2gOverlap(cand, ctrl2Int, pWide) {
			score += 5
		}
		return score
	}

	// Pass 1: Sticky retention ONLY up to fair-share ceiling (prevents 500-node single-channel pileup)
	for _, p := range sorted {
		id := strings.ToLower(p.ApID)
		tel := telemetry[id]
		pl := MeshChannelPlan{}

		cur2, curHt2 := readPeerCachedWifiBand(tel, "radio_2g")
		if cur2Int, err := strconv.Atoi(cur2); err == nil && (cur2Int == 1 || cur2Int == 6 || cur2Int == 11) {
			pWide := (len(sorted) == 1) && (wide2g || strings.Contains(curHt2, "40"))
			if !ctrl2Blocked[cur2Int] && overlap2gScore(cur2Int, pWide) == 0 && used2gCount[cur2Int] < fairMax2g {
				pl.Ch2g = cur2
				used2gCount[cur2Int]++
			}
		}

		target160 := strings.Contains(strings.ToUpper(ctrlHt5g), "160") && countrySupports160(country)
		cur5, curHt5 := readPeerCachedWifiBand(tel, "radio_5g")
		if canon5gSet[cur5] && (!target160 || countryCan160Channel(country, cur5)) {
			if cur5Int, err := strconv.Atoi(cur5); err == nil {
				effHt := curHt5
				if target160 {
					effHt = ctrlHt5g
				}
				blks := blocksFor5gChannel(cur5Int, effHt)
				ok := true
				for _, blk := range blks {
					if ctrl5Blocks[blk] || used5g[blk] >= fairMax5g {
						ok = false
						break
					}
				}
				if ok {
					pl.Ch5g = cur5
					for _, blk := range blks {
						used5g[blk]++
					}
				}
			}
		}
		plans[id] = pl
	}

	// Pass 2: Even balanced non-overlapping assignment across all remaining nodes
	for _, p := range sorted {
		id := strings.ToLower(p.ApID)
		pl := plans[id]
		tel := telemetry[id]

		if pl.Ch2g == "" {
			_, curHt2 := readPeerCachedWifiBand(tel, "radio_2g")
			pWide := (len(sorted) == 1) && (wide2g || strings.Contains(curHt2, "40"))
			best2 := 0
			bestScore := 1 << 30
			for _, cand := range canon2g {
				score := overlap2gScore(cand, pWide)
				if score == 0 {
					best2 = cand
					break
				}
				if score < bestScore {
					bestScore = score
					best2 = cand
				}
			}
			if best2 > 0 {
				pl.Ch2g = strconv.Itoa(best2)
				used2gCount[best2]++
			}
		}

		if pl.Ch5g == "" {
			_, curHt5 := readPeerCachedWifiBand(tel, "radio_5g")
			ctrlWants160 := strings.Contains(strings.ToUpper(ctrlHt5g), "160") && countrySupports160(country)
			peerWants160 := ctrlHt5g == "" && strings.Contains(strings.ToUpper(curHt5), "160") && countrySupports160(country)
			is160 := ctrlWants160 || peerWants160
			planHt := curHt5
			if ctrlWants160 {
				planHt = ctrlHt5g
			}
			best5 := ""
			bestScore := 1 << 30
			for _, candStr := range canon5g {
				candCan160 := countryCan160Channel(country, candStr)
				candHt := planHt
				if is160 && !candCan160 {
					candHt = "HE80"
				}
				candInt, _ := strconv.Atoi(candStr)
				blks := blocksFor5gChannel(candInt, candHt)
				score := 0
				for _, blk := range blks {
					score += used5g[blk] * 10
					if ctrl5Blocks[blk] {
						score += 5
					}
				}
				if is160 && !candCan160 {
					// Strongly prefer valid 160 MHz blocks (36..64 / 100..128) while keeping 149 as clean non-overlapping fallback
					score += 3
				}
				if score == 0 {
					best5 = candStr
					break
				}
				if score < bestScore {
					bestScore = score
					best5 = candStr
				}
			}
			if best5 != "" {
				pl.Ch5g = best5
				bestHt := planHt
				if is160 && !countryCan160Channel(country, best5) {
					bestHt = "HE80"
				}
				best5Int, _ := strconv.Atoi(best5)
				for _, blk := range blocksFor5gChannel(best5Int, bestHt) {
					used5g[blk]++
				}
			}
		}

		plans[id] = pl
	}
	return plans
}

func buildActiveMeshChannelPlan(peers []MeshPeer) map[string]MeshChannelPlan {
	ctrl2g, ctrl5g, ht2g, ht5g, country := readControllerRadioContext()
	telSnap := make(map[string]map[string]interface{})
	peerCacheMu.RLock()
	for id, st := range peerCache {
		if st.Telemetry != nil {
			telSnap[strings.ToLower(id)] = st.Telemetry
		}
	}
	peerCacheMu.RUnlock()
	return planMeshChannels(ctrl2g, ctrl5g, ht2g, ht5g, country, peers, telSnap)
}

func buildMainWifiSyncParamsForPeer(baseParams map[string]interface{}, plan *MeshChannelPlan, multiNode bool) map[string]interface{} {
	out := make(map[string]interface{}, len(baseParams)+3)
	for k, v := range baseParams {
		out[k] = v
	}
	if plan != nil {
		if plan.Ch2g != "" {
			out["channel_2g"] = plan.Ch2g
		}
		if plan.Ch5g != "" {
			out["channel_5g"] = plan.Ch5g
			if heRaw, hasHe := out["he160_enabled"]; hasHe && fmt.Sprintf("%v", heRaw) == "false" {
				if baseHt, _ := out["base_htmode_5g"].(string); baseHt != "" {
					out["htmode_5g"] = baseHt
				} else if ht5, _ := out["htmode_5g"].(string); strings.Contains(strings.ToUpper(ht5), "160") {
					out["htmode_5g"] = "HE80"
				}
			}
			if ht5, _ := out["htmode_5g"].(string); strings.Contains(strings.ToUpper(ht5), "160") {
				cc5, _ := out["country_5g"].(string)
				if cc5 == "" {
					if r5 := findRadioByBand("5g"); r5 != "" {
						cc5 = strings.ToUpper(strings.TrimSpace(uciGet("wireless." + r5 + ".country")))
					}
					if cc5 == "" {
						cc5 = "IN"
					}
				}
				if !countryCan160Channel(cc5, plan.Ch5g) {
					if strings.EqualFold(ht5, "VHT160") {
						out["htmode_5g"] = "VHT80"
					} else {
						out["htmode_5g"] = "HE80"
					}
				}
			}
		}
	}
	if multiNode {
		out["htmode_2g"] = "HE20"
	}
	return out
}

type MeshSyncOptions struct {
	Source    string
	OldSSID2g string
	OldSSID5g string
	OldSSID   string
}

type MeshSyncSummary struct {
	Synced  int
	Skipped int
	Failed  int
	Pending int
	Warning string
}

var (
	errPeerCustomWifi  = errors.New("custom Wi-Fi enabled on peer")
	errPeerSyncSkipped = errors.New("sync skipped by peer")
)

func prepareSyncParamsForPeer(peer MeshPeer, baseParams map[string]interface{}, plan *MeshChannelPlan, multiNode bool, forceSync bool, opts MeshSyncOptions) map[string]interface{} {
	isRepeater := normalizeOperationMode(peer.Mode) == "repeater"
	if isRepeater {
		// Repeaters share a physical radio with their upstream STA; never send channel/htmode/country/disabled overrides.
		plan = nil
		multiNode = false
	}
	params := buildMainWifiSyncParamsForPeer(baseParams, plan, multiNode)
	if isRepeater {
		for _, k := range []string{
			"channel_2g", "channel_5g",
			"htmode_2g", "htmode_5g",
			"base_htmode_5g", "he160_enabled",
			"country_2g", "country_5g", "country",
			"enable_2g", "enable_5g",
		} {
			delete(params, k)
		}
		params["preserve_radio"] = true
	}
	if opts.Source != "" {
		params["sync_source"] = opts.Source
	}
	if opts.OldSSID2g != "" {
		params["old_ssid_2g"] = opts.OldSSID2g
	}
	if opts.OldSSID5g != "" {
		params["old_ssid_5g"] = opts.OldSSID5g
	}
	if opts.OldSSID != "" {
		params["old_ssid"] = opts.OldSSID
	}
	if forceSync {
		params["force_sync"] = true
	}
	return params
}

func syncMainWifiToPeerWithOpts(peer MeshPeer, baseParams map[string]interface{}, plan *MeshChannelPlan, multiNode bool, forceSync bool, opts MeshSyncOptions) error {
	if peer.SharedKey == "" || peer.IP == "" {
		return errors.New("peer missing pairing key or IP")
	}
	if peer.CustomWifi && !forceSync {
		return errPeerCustomWifi
	}
	attemptedVer := peer.PendingSyncVer
	params := prepareSyncParamsForPeer(peer, baseParams, plan, multiNode, forceSync, opts)
	dec, err := callEncryptedAPEndpoint(peer.IP, "/mesh/rpc", peer.SharedKey, peer.ApID, map[string]interface{}{
		"action": "set_wifi",
		"params": params,
	})
	if err != nil {
		return err
	}
	var out struct {
		Status     string `json:"status"`
		Message    string `json:"message"`
		Skipped    bool   `json:"skipped"`
		SkipReason string `json:"skip_reason"`
	}
	if err := json.Unmarshal(dec, &out); err != nil {
		return fmt.Errorf("invalid set_wifi RPC reply: %w", err)
	}
	if out.Status == "error" {
		return errors.New(out.Message)
	}
	if out.Skipped {
		reason := strings.TrimSpace(out.SkipReason)
		if reason == "" {
			reason = strings.TrimSpace(out.Message)
		}
		if reason == "" {
			reason = "user-configured Wi-Fi protected"
		}
		if attemptedVer > 0 {
			_ = updateMeshPeerFields(peer.ApID, func(cur *MeshPeer) {
				if cur.PendingSyncVer <= attemptedVer {
					cur.PendingSyncVer = 0
					cur.PendingSyncSrc = ""
				}
			})
			pendingSyncMu.Lock()
			delete(pendingSyncMeta, strings.ToLower(peer.ApID))
			pendingSyncMu.Unlock()
		}
		return fmt.Errorf("%w: %s", errPeerSyncSkipped, reason)
	}
	nowTS := time.Now().Unix()
	_ = updateMeshPeerFields(peer.ApID, func(cur *MeshPeer) {
		cur.LastSyncAt = nowTS
		if forceSync {
			cur.CustomWifi = false
		}
		if cur.PendingSyncVer <= attemptedVer {
			cur.PendingSyncVer = 0
			cur.PendingSyncSrc = ""
		}
	})
	pendingSyncMu.Lock()
	delete(pendingSyncMeta, strings.ToLower(peer.ApID))
	pendingSyncMu.Unlock()
	return nil
}

func syncMainWifiToPeerWithPlan(peer MeshPeer, baseParams map[string]interface{}, plan *MeshChannelPlan, multiNode bool, forceSync bool) error {
	return syncMainWifiToPeerWithOpts(peer, baseParams, plan, multiNode, forceSync, MeshSyncOptions{})
}

func syncMainWifiToPeer(peer MeshPeer, forceSync ...bool) error {
	force := len(forceSync) > 0 && forceSync[0]
	if peer.SharedKey == "" || peer.IP == "" {
		return errors.New("peer missing pairing key or IP")
	}
	if peer.CustomWifi && !force {
		return errPeerCustomWifi
	}
	peers := loadMeshPeers()
	plans := buildActiveMeshChannelPlan(peers)
	var planPtr *MeshChannelPlan
	if normalizeOperationMode(peer.Mode) != "repeater" {
		if pl, ok := plans[strings.ToLower(peer.ApID)]; ok {
			planPtr = &pl
		}
	}
	opts := MeshSyncOptions{}
	if peer.PendingSyncSrc != "" {
		opts.Source = peer.PendingSyncSrc
		pendingSyncMu.Lock()
		if meta, ok := pendingSyncMeta[strings.ToLower(peer.ApID)]; ok {
			opts = meta
		}
		pendingSyncMu.Unlock()
	}
	return syncMainWifiToPeerWithOpts(peer, readMainWifiSyncParams(), planPtr, len(peers) >= 2, force, opts)
}

func triggerPendingPeerSync(peer MeshPeer) {
	id := strings.ToLower(strings.TrimSpace(peer.ApID))
	if id == "" || peer.PendingSyncVer <= 0 || peer.CustomWifi || peer.SharedKey == "" || peer.IP == "" {
		return
	}
	pendingSyncMu.Lock()
	if last, ok := pendingSyncLastAt[id]; ok && time.Since(last) < 15*time.Second {
		pendingSyncMu.Unlock()
		return
	}
	pendingSyncLastAt[id] = time.Now()
	pendingSyncMu.Unlock()
	_ = syncMainWifiToPeer(peer, false)
}

func syncMainWifiToAllPeersOpts(forceSync bool, opts MeshSyncOptions) (MeshSyncSummary, error) {
	var sum MeshSyncSummary
	if normalizeOperationMode(uciGet("maxnet_mesh.local.mode")) != "router" {
		return sum, nil
	}
	peers := loadMeshPeers()
	deferRoamingSync := len(peers) > 0
	roamEn := false
	if deferRoamingSync {
		roamEn = uciGet("maxnet_mesh.local.roaming_enabled") != "0"
	}
	baseParams := readMainWifiSyncParams()
	cur2, _ := baseParams["ssid_2g"].(string)
	cur5, _ := baseParams["ssid_5g"].(string)
	mainWifiSSIDMu.Lock()
	if opts.OldSSID2g == "" && lastMainWifiSSID2g != "" && lastMainWifiSSID2g != cur2 {
		opts.OldSSID2g = lastMainWifiSSID2g
	}
	if opts.OldSSID5g == "" && lastMainWifiSSID5g != "" && lastMainWifiSSID5g != cur5 {
		opts.OldSSID5g = lastMainWifiSSID5g
	}
	if cur2 != "" {
		lastMainWifiSSID2g = cur2
	}
	if cur5 != "" {
		lastMainWifiSSID5g = cur5
	}
	mainWifiSSIDMu.Unlock()

	var syncVer int64
	if opts.Source == "main_router_cred_update" {
		syncVer = atomic.AddInt64(&meshSyncSeq, time.Now().UnixNano()%1000+1)
		if syncVer <= 0 {
			syncVer = time.Now().UnixNano()
		}
		for i := range peers {
			if peers[i].CustomWifi && !forceSync {
				continue
			}
			peers[i].PendingSyncVer = syncVer
			peers[i].PendingSyncSrc = opts.Source
			pid := strings.ToLower(peers[i].ApID)
			_ = updateMeshPeerFields(pid, func(cur *MeshPeer) {
				cur.PendingSyncVer = syncVer
				cur.PendingSyncSrc = opts.Source
			})
			pendingSyncMu.Lock()
			pendingSyncMeta[pid] = opts
			pendingSyncMu.Unlock()
		}
	}

	plans := buildActiveMeshChannelPlan(peers)
	nonRepeaterCount := 0
	for _, p := range peers {
		if normalizeOperationMode(p.Mode) != "repeater" {
			nonRepeaterCount++
		}
	}
	multiNode := nonRepeaterCount >= 2

	var warnings []string
	var lastErr error
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, meshWorkerPoolSize)

	for _, peer := range peers {
		if peer.CustomWifi && !forceSync {
			sum.Skipped++
			continue
		}
		if peer.SharedKey == "" || peer.IP == "" {
			sum.Failed++
			if opts.Source == "main_router_cred_update" {
				sum.Pending++
			}
			warnings = append(warnings, fmt.Sprintf("%s: missing key or IP", peer.Name))
			continue
		}
		p := peer
		var planPtr *MeshChannelPlan
		if normalizeOperationMode(p.Mode) != "repeater" {
			if pl, ok := plans[strings.ToLower(p.ApID)]; ok {
				cp := pl
				planPtr = &cp
			}
		}
		wg.Add(1)
		go func(target MeshPeer, pl *MeshChannelPlan) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			if err := syncMainWifiToPeerWithOpts(target, baseParams, pl, multiNode, forceSync, opts); err != nil {
				mu.Lock()
				if errors.Is(err, errPeerSyncSkipped) {
					sum.Skipped++
					warnings = append(warnings, fmt.Sprintf("%s: %s", target.Name, err.Error()))
				} else if !errors.Is(err, errPeerCustomWifi) {
					sum.Failed++
					if opts.Source == "main_router_cred_update" {
						sum.Pending++
					}
					lastErr = err
					warnings = append(warnings, fmt.Sprintf("%s: %s", target.Name, err.Error()))
				}
				mu.Unlock()
			} else {
				mu.Lock()
				sum.Synced++
				mu.Unlock()
			}
		}(p, planPtr)
	}
	wg.Wait()
	if deferRoamingSync {
		syncControllerLocalRoaming(computeMobilityDomain(getLocalDeviceID()), roamEn)
	}
	if len(warnings) > 0 {
		sum.Warning = strings.Join(warnings, "; ")
		if lastErr == nil {
			lastErr = errors.New(sum.Warning)
		}
	}
	return sum, lastErr
}

func syncMainWifiToAllPeers(forceSync ...bool) (int, error) {
	force := len(forceSync) > 0 && forceSync[0]
	sum, err := syncMainWifiToAllPeersOpts(force, MeshSyncOptions{})
	return sum.Synced, err
}

func autoBondAPNode(ann MeshDiscoveryMsg, bypassCooldown bool, skipAutoSyncOpt ...bool) (*MeshPeer, error) {
	skipAutoSync := len(skipAutoSyncOpt) > 0 && skipAutoSyncOpt[0]
	if !isManageableMeshNode(ann.Mode, ann.ControllerID) || ann.IP == "" || ann.DeviceID == "" {
		return nil, errors.New("target is not an online Mesh / Repeater Node")
	}
	apID := strings.ToLower(ann.DeviceID)
	unlockPeer := lockAutoBondPeer(apID)
	defer unlockPeer()

	if existing, ok := findMeshPeer(apID); ok && ann.Paired && strings.EqualFold(ann.ControllerID, getLocalDeviceID()) {
		if existing.KeyFP != "" && ann.KeyFP != "" && existing.KeyFP == ann.KeyFP {
			if existing.IP != ann.IP || (ann.Hostname != "" && existing.Name != ann.Hostname) || existing.Mode != ann.Mode {
				_ = updateMeshPeerFields(apID, func(cur *MeshPeer) {
					cur.IP = ann.IP
					cur.Mode = ann.Mode
					if ann.Hostname != "" {
						cur.Name = ann.Hostname
					}
					if ann.Model != "" {
						cur.Model = ann.Model
					}
				})
				if updated, uok := findMeshPeer(apID); uok {
					existing = updated
				}
			}
			updatePeerCache(apID, true, nil)
			return &existing, nil
		}
	}

	autoBondMu.Lock()
	nowBond := time.Now()
	if len(autoBondCool) > 128 {
		for k, ts := range autoBondCool {
			if nowBond.Sub(ts) > 5*time.Minute {
				delete(autoBondCool, k)
			}
		}
		if len(autoBondCool) >= 256 {
			autoBondCool = make(map[string]time.Time)
		}
	}
	if !bypassCooldown {
		if lastAttempt, ok := autoBondCool[apID]; ok && nowBond.Sub(lastAttempt) < 8*time.Second {
			autoBondMu.Unlock()
			return nil, errors.New("auto-bond cooldown active")
		}
	}
	autoBondCool[apID] = nowBond
	autoBondMu.Unlock()

	nonce, _, _, err := fetchAPChallenge(ann.IP)
	if err != nil {
		return nil, err
	}
	priv, pubHex, err := generateX25519Keypair()
	if err != nil {
		return nil, err
	}
	ctrlID := getLocalDeviceID()
	keyProof := ""
	if existing, ok := findMeshPeer(apID); ok && existing.SharedKey != "" {
		keyProof = computeAutoBondKeyProof(existing.SharedKey, nonce, ctrlID, apID)
	}
	reqPayload := map[string]interface{}{
		"nonce":           nonce,
		"controller_id":   ctrlID,
		"controller_name": getLocalHostname(),
		"controller_ip":   getLocalLanIP(),
		"ctrl_pub":        pubHex,
	}
	if keyProof != "" {
		reqPayload["key_proof"] = keyProof
	}
	if pairTok := strings.TrimSpace(uciGet("maxnet_mesh.local.pairing_token")); pairTok != "" {
		reqPayload["pairing_token"] = pairTok
	}
	reqBody, _ := json.Marshal(reqPayload)
	resp, err := meshHTTPClient.Post(meshBaseURL(ann.IP)+"/mesh/auto_bond", "application/json", bytes.NewReader(reqBody))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 262144))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("auto_bond HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var bondResp struct {
		Status   string        `json:"status"`
		Message  string        `json:"message"`
		ApPub    string        `json:"ap_pub"`
		Envelope *MeshEnvelope `json:"envelope"`
	}
	if err := json.Unmarshal(body, &bondResp); err != nil || bondResp.Status != "ok" || bondResp.ApPub == "" || bondResp.Envelope == nil {
		if bondResp.Message != "" {
			return nil, errors.New(bondResp.Message)
		}
		return nil, errors.New("invalid auto_bond response")
	}
	sharedHex, err := deriveECDHSharedHex(priv, bondResp.ApPub, ctrlID, apID, nonce)
	if err != nil {
		return nil, err
	}
	decAck, err := decryptMeshPayload(sharedHex, bondResp.Envelope)
	if err != nil {
		return nil, errors.New("ECDH key verification failed: " + err.Error())
	}
	var ackObj map[string]interface{}
	if json.Unmarshal(decAck, &ackObj) == nil {
		if apInfo, ok := ackObj["ap_info"].(map[string]interface{}); ok {
			updatePeerCache(apID, true, apInfo)
		} else {
			updatePeerCache(apID, true, nil)
		}
	} else {
		updatePeerCache(apID, true, nil)
	}

	customWifi := false
	var prevSyncAt int64
	var prevPendingVer int64
	var prevPendingSrc string
	if old, ok := findMeshPeer(apID); ok && normalizeOperationMode(old.Mode) == normalizeOperationMode(ann.Mode) {
		customWifi = old.CustomWifi
		prevSyncAt = old.LastSyncAt
		prevPendingVer = old.PendingSyncVer
		prevPendingSrc = old.PendingSyncSrc
	}
	peer := MeshPeer{
		ApID:           apID,
		Name:           ann.Hostname,
		Model:          ann.Model,
		Mode:           ann.Mode,
		IP:             ann.IP,
		SharedKey:      sharedHex,
		KeyFP:          keyFingerprint(sharedHex),
		PairedAt:       time.Now().Unix(),
		LastSyncAt:     prevSyncAt,
		CustomWifi:     customWifi,
		PendingSyncVer: prevPendingVer,
		PendingSyncSrc: prevPendingSrc,
	}
	if err := saveMeshPeer(peer); err != nil {
		return nil, err
	}
	// Never overwrite a Repeater Node's SSID/channel/uplink on management bond; only retry queued credential updates.
	if !skipAutoSync && uciGet("maxnet_mesh.local.auto_sync_wifi") != "0" && !peer.CustomWifi {
		if peer.Mode == "repeater" {
			if peer.PendingSyncVer > 0 {
				go triggerPendingPeerSync(peer)
			}
		} else {
			roamEn := uciGet("maxnet_mesh.local.roaming_enabled") != "0"
			syncControllerLocalRoaming(computeMobilityDomain(ctrlID), roamEn)
			_ = syncMainWifiToPeer(peer)
		}
	}
	return &peer, nil
}

func sendJoinRequestToController(ctrlIP string) error {
	ctrlIP = strings.TrimSpace(ctrlIP)
	if ctrlIP == "" || net.ParseIP(ctrlIP) == nil {
		return errors.New("invalid controller IP")
	}
	// Only open a short callback window when the controller is actually TCP-reachable.
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(ctrlIP, "7682"), 2*time.Second)
	if err != nil {
		return err
	}
	_ = conn.Close()
	openMeshAutoJoinWindow(45 * time.Second)
	hello := getLocalMeshHello()
	payload, _ := json.Marshal(hello)
	resp, err := meshHTTPClient.Post(meshBaseURL(ctrlIP)+"/mesh/join_request", "application/json", bytes.NewReader(payload))
	if err != nil {
		closeMeshAutoJoinWindow()
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		closeMeshAutoJoinWindow()
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return fmt.Errorf("join_request HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	return nil
}

func sendHeartbeatToController(ctrlIP, secret, ctrlID string) error {
	if ctrlIP == "" || secret == "" || ctrlID == "" {
		return errors.New("mesh node not paired")
	}
	nonce, apTime, _, err := fetchAPChallenge(ctrlIP)
	if err != nil {
		return err
	}
	selfID := getLocalDeviceID()
	status := readAPFullStatus()
	env, err := encryptMeshPayload(secret, ctrlID, selfID, nonce, apTime, status)
	if err != nil {
		return err
	}
	reqBytes, _ := json.Marshal(env)
	resp, err := meshHTTPClient.Post(meshBaseURL(ctrlIP)+"/mesh/heartbeat", "application/json", bytes.NewReader(reqBytes))
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("heartbeat HTTP %d", resp.StatusCode)
	}
	return nil
}

func readDefaultGatewayIPv6() string {
	out, err := outputCmdTimeout(5*time.Second, "ip", "-6", "route", "show", "default")
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(out), "\n") {
		f := strings.Fields(line)
		var gw, dev string
		for i := 0; i < len(f)-1; i++ {
			if f[i] == "via" {
				gw = f[i+1]
			} else if f[i] == "dev" {
				dev = f[i+1]
			}
		}
		if gw != "" && net.ParseIP(gw) != nil {
			if strings.HasPrefix(strings.ToLower(gw), "fe80:") && dev != "" {
				return gw + "%" + dev
			}
			return gw
		}
	}
	return ""
}

func findControllerCandidateIPs() []string {
	seen := make(map[string]bool)
	var ips []string
	add := func(ip string) {
		ip = strings.TrimSpace(ip)
		if ip == "" || ip == "127.0.0.1" || ip == "::1" || seen[ip] {
			return
		}
		check := ip
		if i := strings.IndexByte(check, '%'); i > 0 {
			check = check[:i]
		}
		if net.ParseIP(check) == nil {
			return
		}
		seen[ip] = true
		ips = append(ips, ip)
	}
	add(uciGet("maxnet_mesh.local.paired_controller_ip"))
	add(readDefaultGatewayIP())
	add(readDefaultGatewayIPv6())
	for _, n := range discoverLANMaxnetNodes() {
		if n.Mode == "router" && n.IP != "" {
			add(n.IP)
		}
	}
	return ips
}

func triggerMeshNodeJoinOnce() {
	mode := normalizeOperationMode(uciGet("maxnet_mesh.local.mode"))
	ctrlID := strings.ToLower(uciGet("maxnet_mesh.local.paired_controller_id"))
	if !isManageableMeshNode(mode, ctrlID) {
		return
	}
	for _, ip := range findControllerCandidateIPs() {
		if hello, err := probeHelloFn(ip); err == nil && hello.Mode == "router" {
			if err := sendJoinRequestToController(ip); err == nil {
				return
			}
		}
	}
}

func pollStaleMeshPeersConcurrent(nodeByID map[string]MeshDiscoveryMsg, peers []MeshPeer) {
	nowSec := time.Now().Unix()
	var stale []MeshPeer
	peerCacheMu.RLock()
	for _, p := range peers {
		id := strings.ToLower(p.ApID)
		cached, ok := peerCache[id]
		if !ok || !cached.Online || (nowSec-cached.LastSeen > meshStalePeerAfterSec) {
			stale = append(stale, p)
			if len(stale) >= meshMaxPollBatchPerRun {
				break
			}
		}
	}
	peerCacheMu.RUnlock()
	if len(stale) == 0 {
		return
	}

	var wg sync.WaitGroup
	sem := make(chan struct{}, meshWorkerPoolSize)
	for _, peer := range stale {
		p := peer
		wg.Add(1)
		go func(target MeshPeer) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			id := strings.ToLower(target.ApID)
			targetIP := target.IP
			if nodeByID != nil {
				if n, ok := nodeByID[id]; ok && n.IP != "" {
					targetIP = n.IP
				}
			}
			if targetIP == "" {
				updatePeerCache(id, false, nil)
				return
			}
			dec, err := callEncryptedAPEndpoint(targetIP, "/mesh/rpc", target.SharedKey, target.ApID, map[string]interface{}{"action": "status"})
			if err == nil {
				var st map[string]interface{}
				if json.Unmarshal(dec, &st) == nil {
					updatePeerCache(id, true, st)
					if h, _ := st["hostname"].(string); h != "" && (target.Name != h || target.IP != targetIP) {
						target.Name = h
						target.IP = targetIP
						_ = saveMeshPeerMode(target, true)
					}
				}
			} else {
				onlineViaHello := false
				if nodeByID != nil {
					_, onlineViaHello = nodeByID[id]
				}
				if !onlineViaHello {
					if _, herr := probeHelloFn(targetIP); herr == nil {
						onlineViaHello = true
					}
				}
				updatePeerCache(id, onlineViaHello, nil)
			}
		}(p)
	}
	wg.Wait()
}

func findPairedSharedKeyByID(callerID string) string {
	id := strings.ToLower(strings.TrimSpace(callerID))
	if id == "" {
		return ""
	}
	if p, ok := findMeshPeer(id); ok && p.SharedKey != "" {
		return p.SharedKey
	}
	boundCtrl := strings.ToLower(strings.TrimSpace(uciGet("maxnet_mesh.local.paired_controller_id")))
	if boundCtrl != "" && subtle.ConstantTimeCompare([]byte(id), []byte(boundCtrl)) == 1 {
		return uciGet("maxnet_mesh.local.pairing_secret")
	}
	return ""
}

func findPairedSharedKeyByIP(ip string) string {
	target := strings.TrimSpace(ip)
	if target == "" {
		return ""
	}
	for _, p := range loadMeshPeers() {
		if p.IP == target && p.SharedKey != "" {
			return p.SharedKey
		}
	}
	ctrlIP := strings.TrimSpace(uciGet("maxnet_mesh.local.paired_controller_ip"))
	if ctrlIP != "" && ctrlIP == target {
		return uciGet("maxnet_mesh.local.pairing_secret")
	}
	return ""
}

func computePeerTopologySig(rawHexKey, callerID, nonce string, ts int64) (string, error) {
	key, err := deriveMeshAESKey(rawHexKey)
	if err != nil {
		return "", err
	}
	mac := hmac.New(sha256.New, key[:])
	fmt.Fprintf(mac, "peer_topology|%s|%s|%d", strings.ToLower(strings.TrimSpace(callerID)), nonce, ts)
	return hex.EncodeToString(mac.Sum(nil)), nil
}

func fetchDiscoveredPeerTopology(ip string) (map[string]interface{}, error) {
	sharedKey := findPairedSharedKeyByIP(ip)
	if sharedKey == "" {
		return nil, errors.New("peer not paired")
	}
	nonce, apTime, _, err := fetchAPChallenge(ip)
	if err != nil {
		return nil, err
	}
	selfID := getLocalDeviceID()
	sig, err := computePeerTopologySig(sharedKey, selfID, nonce, apTime)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequest(http.MethodGet, meshBaseURL(ip)+"/mesh/peer_topology", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-Maxnet-Peer-Id", selfID)
	req.Header.Set("X-Maxnet-Nonce", nonce)
	req.Header.Set("X-Maxnet-Ts", strconv.FormatInt(apTime, 10))
	req.Header.Set("X-Maxnet-Sig", sig)
	resp, err := meshChClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("peer_topology HTTP %d", resp.StatusCode)
	}
	var st map[string]interface{}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 262144)).Decode(&st); err != nil {
		return nil, err
	}
	return st, nil
}

func pollDiscoveredPeersConcurrent(nodes []MeshDiscoveryMsg) {
	nowSec := time.Now().Unix()
	peerCacheMu.Lock()
	for _, n := range nodes {
		id := strings.ToLower(n.DeviceID)
		if id == "" {
			continue
		}
		discoveredPeers[id] = n
		discoveredPeerSeen[id] = nowSec
	}
	for id, ts := range discoveredPeerSeen {
		if nowSec-ts > 90 {
			delete(discoveredPeers, id)
			delete(discoveredPeerSeen, id)
		}
	}
	for len(discoveredPeers) > 512 {
		var oldestID string
		var oldestTS int64
		for id, ts := range discoveredPeerSeen {
			if oldestID == "" || ts < oldestTS {
				oldestID = id
				oldestTS = ts
			}
		}
		if oldestID == "" {
			break
		}
		delete(discoveredPeers, oldestID)
		delete(discoveredPeerSeen, oldestID)
	}
	peerCacheMu.Unlock()

	peers := loadMeshPeers()
	pairedSet := make(map[string]bool, len(peers))
	for _, p := range peers {
		pairedSet[strings.ToLower(p.ApID)] = true
	}

	var toPoll []MeshDiscoveryMsg
	peerCacheMu.RLock()
	for _, n := range nodes {
		id := strings.ToLower(n.DeviceID)
		if id == "" || n.IP == "" || pairedSet[id] {
			continue
		}
		cached, ok := peerCache[id]
		if !ok || !cached.Online || cached.Telemetry == nil || (nowSec-cached.LastSeen > meshStalePeerAfterSec) {
			toPoll = append(toPoll, n)
			if len(toPoll) >= meshMaxPollBatchPerRun {
				break
			}
		}
	}
	peerCacheMu.RUnlock()

	if len(toPoll) == 0 {
		return
	}
	var wg sync.WaitGroup
	sem := make(chan struct{}, meshWorkerPoolSize)
	for _, n := range toPoll {
		wg.Add(1)
		go func(node MeshDiscoveryMsg) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			id := strings.ToLower(node.DeviceID)
			if st, err := fetchDiscoveredPeerTopology(node.IP); err == nil {
				updatePeerCache(id, true, st)
			} else {
				updatePeerCache(id, true, nil)
			}
		}(n)
	}
	wg.Wait()
}

func startMeshAutoDiscoveryLoop() {
	time.Sleep(2*time.Second + randJitterMs(2500))
	scheduleTopologyTreeRebuild()
	for {
		mode := normalizeOperationMode(uciGet("maxnet_mesh.local.mode"))
		ctrlID := strings.ToLower(uciGet("maxnet_mesh.local.paired_controller_id"))
		if mode == "router" || mode == "wisp" || mode == "ap" || mode == "repeater" || mode == "bridge" {
			nodes := discoverLANMaxnetNodes()
			nodeByID := make(map[string]MeshDiscoveryMsg, len(nodes))
			for _, n := range nodes {
				id := strings.ToLower(n.DeviceID)
				if id != "" {
					nodeByID[id] = n
				}
			}
			if mode == "router" {
				handleSplitBrainElection(mode, nodes)
				var wgBond sync.WaitGroup
				bondSem := make(chan struct{}, 16)
				for _, n := range nodes {
					if isManageableMeshNode(n.Mode, n.ControllerID) {
						_, alreadyPaired := findMeshPeer(n.DeviceID)
						if !alreadyPaired && !isMeshAutoJoinWindowOpen() && uciGet("maxnet_mesh.local.auto_join_open") != "1" {
							continue
						}
						nodeCopy := n
						wgBond.Add(1)
						go func() {
							defer wgBond.Done()
							bondSem <- struct{}{}
							defer func() { <-bondSem }()
							_, _ = autoBondAPNode(nodeCopy, false)
						}()
					}
				}
				wgBond.Wait()
			} else if mode == "repeater" {
				secret := uciGet("maxnet_mesh.local.pairing_secret")
				ctrlIP := uciGet("maxnet_mesh.local.paired_controller_ip")
				if secret != "" && ctrlID != "" && ctrlIP != "" {
					if err := sendHeartbeatToController(ctrlIP, secret, ctrlID); err != nil {
						triggerMeshNodeJoinOnce()
					}
				}
			}
			pollStaleMeshPeersConcurrent(nodeByID, loadMeshPeers())
			pollDiscoveredPeersConcurrent(nodes)
			writeMeshPeersCacheSnapshot()
			maybeScheduleTopologyRebuildFromLocalChange()
			time.Sleep(12*time.Second + randJitterMs(3000))
		} else if isMeshSatelliteNode(mode, ctrlID) {
			secret := uciGet("maxnet_mesh.local.pairing_secret")
			ctrlIP := uciGet("maxnet_mesh.local.paired_controller_ip")
			if secret == "" || ctrlID == "" || ctrlIP == "" {
				triggerMeshNodeJoinOnce()
			} else if err := sendHeartbeatToController(ctrlIP, secret, ctrlID); err != nil {
				triggerMeshNodeJoinOnce()
			} else {
				pushPeerWanReportToController(ctrlIP, secret, ctrlID)
			}
			time.Sleep(9*time.Second + randJitterMs(3500))
		} else {
			time.Sleep(15 * time.Second)
		}
	}
}

func readAPWifiSnapshot() map[string]interface{} {
	radioGet := func(band string) map[string]interface{} {
		radio := findRadioByBand(band)
		if radio == "" || uciGet("wireless."+radio) == "" {
			return map[string]interface{}{
				"enabled":    false,
				"ssid":       "",
				"key":        "",
				"encryption": "none",
				"channel":    "",
				"htmode":     "",
				"country":    "",
				"hidden":     false,
			}
		}
		apSec := findAPSection(radio)
		rDis := uciGet("wireless." + radio + ".disabled")
		iDis := uciGet("wireless." + apSec + ".disabled")
		enabled := (rDis != "1" && iDis != "1")
		enc := uciGet("wireless." + apSec + ".encryption")
		if enc == "" {
			enc = "none"
		}
		ch := uciGet("wireless." + radio + ".channel")
		ht := uciGet("wireless." + radio + ".htmode")
		cc := strings.ToUpper(strings.TrimSpace(uciGet("wireless." + radio + ".country")))
		hid := uciGet("wireless."+apSec+".hidden") == "1"
		return map[string]interface{}{
			"enabled":    enabled,
			"ssid":       uciGet("wireless." + apSec + ".ssid"),
			"key":        uciGet("wireless." + apSec + ".key"),
			"encryption": enc,
			"channel":    ch,
			"htmode":     ht,
			"country":    cc,
			"hidden":     hid,
		}
	}
	return map[string]interface{}{
		"radio_2g": radioGet("2g"),
		"radio_5g": radioGet("5g"),
	}
}

func readAPFullStatus() map[string]interface{} {
	tel := getTelemetrySnapshot()
	wifiCfg := readAPWifiSnapshot()
	stations := readLocalWifiStations()
	ledAuto := uciGet("system.maxnet_settings.led_auto")
	if ledAuto == "" {
		ledAuto = "1"
	}
	wanAsLan := false
	if _, err := os.Stat("/sys/class/net/wan/brport"); err == nil {
		wanAsLan = true
	}
	lanProto := uciGet("network.lan.proto")
	if lanProto == "" {
		lanProto = "static"
	}
	hello := getLocalMeshHello()
	rRadio := findRadioByBand("5g")
	if rRadio == "" || uciGet("wireless."+rRadio) == "" {
		rRadio = findRadioByBand("2g")
	}
	rSec := ""
	if rRadio != "" && uciGet("wireless."+rRadio) != "" {
		rSec = findAPSection(rRadio)
	}
	roamEn := rSec != "" && uciGet("maxnet_mesh.local.roaming_enabled") != "0" && uciGet("wireless."+rSec+".ieee80211r") == "1"
	mobDomain := ""
	if rSec != "" {
		mobDomain = uciGet("wireless." + rSec + ".mobility_domain")
	}
	if mobDomain == "" {
		ctrlID := uciGet("maxnet_mesh.local.paired_controller_id")
		if ctrlID == "" {
			ctrlID = hello.DeviceID
		}
		mobDomain = computeMobilityDomain(ctrlID)
	}
	bh := readLocalBackhaulStatus()
	localTopo := readNodeLocalTopology(stations, bh)
	if totalAttached := len(stations) + len(localTopo.WiredClients); totalAttached > 0 {
		tel.ClientsOnline = totalAttached
	}
	uptimeSec := 0
	if rawUp, err := os.ReadFile("/proc/uptime"); err == nil {
		if f := strings.Fields(string(rawUp)); len(f) > 0 {
			if uf, perr := strconv.ParseFloat(f[0], 64); perr == nil {
				uptimeSec = int(uf)
			}
		}
	}
	return map[string]interface{}{
		"status":         "ok",
		"device_id":      hello.DeviceID,
		"hostname":       hello.Hostname,
		"model":          hello.Model,
		"firmware":       hello.Firmware,
		"mode":           hello.Mode,
		"ap_ip_mode":     lanProto,
		"lan_ip":         hello.IP,
		"sta_macs":       hello.StaMACs,
		"netmask":        uciGet("network.lan.netmask"),
		"gateway":        uciGet("network.lan.gateway"),
		"dns":            uciGet("network.lan.dns"),
		"wan_as_lan":     wanAsLan,
		"led_auto":       ledAuto != "0",
		"cpu_pct":        tel.CpuPct,
		"ram_pct":        tel.RamPct,
		"temp_c":         tel.TempC,
		"uptime_sec":     uptimeSec,
		"clients_online": tel.ClientsOnline,
		"backhaul":       bh,
		"roaming": map[string]interface{}{
			"enabled":         roamEn,
			"mobility_domain": mobDomain,
			"ieee80211r":      rSec != "" && uciGet("wireless."+rSec+".ieee80211r") == "1",
			"ieee80211k":      rSec != "" && uciGet("wireless."+rSec+".ieee80211k") == "1",
			"bss_transition":  rSec != "" && uciGet("wireless."+rSec+".bss_transition") == "1",
		},
		"wifi":           wifiCfg,
		"wifi_stations":  stations,
		"local_topology": localTopo,
	}
}

func isValidWifiEnc(e string) bool {
	switch e {
	case "none", "psk", "psk2", "psk-mixed", "sae", "sae-mixed", "psk2+ccmp", "psk-mixed+tkip+ccmp", "sae+ccmp", "sae-mixed+ccmp":
		return true
	}
	return false
}

func isValidCountryCode(c string) (string, bool) {
	up := strings.ToUpper(strings.TrimSpace(c))
	if up == "00" {
		return "00", true
	}
	if len(up) == 2 && up[0] >= 'A' && up[0] <= 'Z' && up[1] >= 'A' && up[1] <= 'Z' {
		return up, true
	}
	return "", false
}

func isValidHtmode(h string) bool {
	switch h {
	case "NOHT", "HT20", "HT40", "HT40+", "HT40-", "VHT20", "VHT40", "VHT80", "VHT160", "HE20", "HE40", "HE80", "HE160":
		return true
	}
	return false
}

func isValidUsableIPv4(raw string) (net.IP, bool) {
	s := strings.TrimSpace(raw)
	parts := strings.Split(s, ".")
	if len(parts) != 4 {
		return nil, false
	}
	for _, p := range parts {
		if p == "" || (len(p) > 1 && p[0] == '0') {
			return nil, false
		}
		v, err := strconv.Atoi(p)
		if err != nil || v < 0 || v > 255 {
			return nil, false
		}
	}
	ip := net.ParseIP(s).To4()
	if ip == nil {
		return nil, false
	}
	if ip[0] == 0 || ip[0] == 127 || ip[0] >= 224 || (ip[0] == 169 && ip[1] == 254) {
		return nil, false
	}
	return ip, true
}

func ipv4ToUint32(ip net.IP) uint32 {
	v := ip.To4()
	return uint32(v[0])<<24 | uint32(v[1])<<16 | uint32(v[2])<<8 | uint32(v[3])
}

func isValidHostNetmask(raw string) (uint32, bool) {
	s := strings.TrimSpace(raw)
	ip := net.ParseIP(s).To4()
	if ip == nil {
		return 0, false
	}
	parts := strings.Split(s, ".")
	if len(parts) != 4 {
		return 0, false
	}
	for _, p := range parts {
		if p == "" || (len(p) > 1 && p[0] == '0') {
			return 0, false
		}
	}
	m := ipv4ToUint32(ip)
	if m < 0xff000000 || m > 0xfffffffc {
		return 0, false
	}
	inv := ^m
	if inv == 0 || (inv&(inv+1)) != 0 {
		return 0, false
	}
	return m, true
}

func validateIPv4SubnetRelation(ipStr, maskStr, gwStr string) error {
	ip, ok := isValidUsableIPv4(ipStr)
	if !ok {
		return errors.New("invalid static LAN IPv4 address")
	}
	if strings.TrimSpace(maskStr) == "" {
		maskStr = "255.255.255.0"
	}
	mask, ok := isValidHostNetmask(maskStr)
	if !ok {
		return errors.New("invalid subnet mask (e.g. 255.255.255.0)")
	}
	ipU := ipv4ToUint32(ip)
	netU := ipU & mask
	bcastU := netU | ^mask
	if ipU == netU || ipU == bcastU {
		return errors.New("IP address cannot be the subnet network or broadcast address")
	}
	if strings.TrimSpace(gwStr) != "" {
		gw, ok := isValidUsableIPv4(gwStr)
		if !ok {
			return errors.New("invalid upstream gateway IPv4 address")
		}
		gwU := ipv4ToUint32(gw)
		if gwU == ipU {
			return errors.New("gateway IP cannot be the same as AP static IP")
		}
		if gwU == netU || gwU == bcastU {
			return errors.New("gateway IP cannot be the subnet network or broadcast address")
		}
		if (gwU & mask) != netU {
			return errors.New("gateway IP must be inside the same subnet as AP static IP")
		}
	}
	return nil
}

func normalizeAndValidateDNSList(raw string) (string, error) {
	cleaned := strings.NewReplacer(",", " ", "\t", " ", "\r", " ", "\n", " ").Replace(raw)
	fields := strings.Fields(cleaned)
	if len(fields) == 0 {
		return "", nil
	}
	if len(fields) > 4 {
		return "", errors.New("maximum 4 DNS servers allowed")
	}
	seen := make(map[string]bool)
	var out []string
	for _, tok := range fields {
		if _, ok := isValidUsableIPv4(tok); ok {
			if !seen[tok] {
				seen[tok] = true
				out = append(out, tok)
			}
			continue
		}
		ip6 := net.ParseIP(tok)
		if ip6 != nil && ip6.To4() == nil && !ip6.IsLoopback() && !ip6.IsUnspecified() && !ip6.IsMulticast() {
			norm := strings.ToLower(tok)
			if !seen[norm] {
				seen[norm] = true
				out = append(out, norm)
			}
			continue
		}
		return "", fmt.Errorf("invalid DNS server IP: %s", tok)
	}
	return strings.Join(out, " "), nil
}

type wifiApplyResult struct {
	Changed        bool
	Skipped        bool
	SkipReason     string
	UpdatedWWAN    bool
	DeferredReload bool
	postAckReload  func()
}

type repeaterSectionCredBackup struct {
	Section    string `json:"section"`
	SSID       string `json:"ssid"`
	Encryption string `json:"encryption"`
	Key        string `json:"key"`
	IEEE80211w string `json:"ieee80211w"`
	HasKey     bool   `json:"has_key"`
	HasW       bool   `json:"has_w"`
}

type repeaterCredRollback struct {
	CreatedAt    int64                       `json:"created_at"`
	Seq          uint64                      `json:"seq,omitempty"`
	WWAN         *repeaterSectionCredBackup  `json:"wwan,omitempty"`
	MirroredAPs  []repeaterSectionCredBackup `json:"mirrored_aps,omitempty"`
	HotspotsJSON string                      `json:"hotspots_json,omitempty"`
}

func snapshotSectionCreds(sec string) repeaterSectionCredBackup {
	rawKey := uciGet("wireless." + sec + ".key")
	rawW := uciGet("wireless." + sec + ".ieee80211w")
	return repeaterSectionCredBackup{
		Section:    sec,
		SSID:       uciGet("wireless." + sec + ".ssid"),
		Encryption: uciGet("wireless." + sec + ".encryption"),
		Key:        rawKey,
		IEEE80211w: rawW,
		HasKey:     rawKey != "",
		HasW:       rawW != "",
	}
}

func appendRestoreSectionOps(ops []uciOp, bk repeaterSectionCredBackup) []uciOp {
	if bk.Section == "" {
		return ops
	}
	ops = append(ops, uciOp{key: "wireless." + bk.Section + ".ssid", val: bk.SSID})
	if bk.Encryption != "" {
		ops = append(ops, uciOp{key: "wireless." + bk.Section + ".encryption", val: bk.Encryption})
	}
	if bk.HasKey {
		ops = append(ops, uciOp{key: "wireless." + bk.Section + ".key", val: bk.Key})
	} else {
		ops = append(ops, uciOp{del: true, key: "wireless." + bk.Section + ".key"})
	}
	if bk.HasW {
		ops = append(ops, uciOp{key: "wireless." + bk.Section + ".ieee80211w", val: bk.IEEE80211w})
	} else {
		ops = append(ops, uciOp{del: true, key: "wireless." + bk.Section + ".ieee80211w"})
	}
	return ops
}

func writeFileAtomic0600(target string, data []byte) error {
	dir := filepath.Dir(target)
	tmp := filepath.Join(dir, fmt.Sprintf(".%s.tmp.%d.%d", filepath.Base(target), os.Getpid(), time.Now().UnixNano()))
	if err := os.WriteFile(tmp, data, 0600); err != nil {
		return err
	}
	if err := os.Chmod(tmp, 0600); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, target); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}

func updateHotspotsProfileCreds(path, oldSSID, newSSID, newEnc, newKey string) (origRaw string, updated bool, err error) {
	raw, rerr := os.ReadFile(path)
	if rerr != nil {
		if os.IsNotExist(rerr) {
			return "", false, nil
		}
		return "", false, rerr
	}
	var doc map[string]interface{}
	if jerr := json.Unmarshal(raw, &doc); jerr != nil {
		return "", false, jerr
	}
	profiles, ok := doc["profiles"].([]interface{})
	if !ok || len(profiles) == 0 {
		return "", false, nil
	}
	for _, item := range profiles {
		pm, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		ps, _ := pm["ssid"].(string)
		if ps != oldSSID {
			continue
		}
		pm["ssid"] = newSSID
		if newEnc != "" {
			pm["encryption"] = newEnc
		}
		if newEnc == "none" {
			pm["key"] = ""
		} else if newKey != "" {
			pm["key"] = newKey
		}
		updated = true
	}
	if !updated {
		return "", false, nil
	}
	encoded, merr := json.Marshal(doc)
	if merr != nil {
		return "", false, merr
	}
	encoded = append(encoded, '\n')
	if werr := writeFileAtomic0600(path, encoded); werr != nil {
		return "", false, werr
	}
	return string(raw), true, nil
}

func listWirelessAPSections() []string {
	out, err := uciShowWirelessFn()
	if err != nil {
		return nil
	}
	var secs []string
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasSuffix(line, "=wifi-iface") {
			sec := strings.TrimPrefix(strings.SplitN(line, "=", 2)[0], "wireless.")
			if sec != "" && uciGet("wireless."+sec+".mode") != "sta" {
				secs = append(secs, sec)
			}
		}
	}
	return secs
}

func isRepeaterSTAAssociated() bool {
	for _, ifName := range discoverActiveStaIfaces() {
		out, err := outputCmdTimeout(3*time.Second, "iw", "dev", ifName, "link")
		if err == nil && strings.Contains(string(out), "Connected to ") {
			return true
		}
	}
	return false
}

func restoreRepeaterCredRollback(rbPath string) error {
	return restoreRepeaterCredRollbackIfSeq(rbPath, 0)
}

func restoreRepeaterCredRollbackIfSeq(rbPath string, wantSeq uint64) error {
	repeaterCredRollbackMu.Lock()
	defer repeaterCredRollbackMu.Unlock()
	if wantSeq > 0 && wantSeq != repeaterCredRollbackSeq.Load() {
		return nil
	}
	raw, err := os.ReadFile(rbPath)
	if err != nil {
		return err
	}
	var rb repeaterCredRollback
	if err := json.Unmarshal(raw, &rb); err != nil {
		return err
	}
	if wantSeq > 0 && rb.Seq != 0 && rb.Seq != wantSeq {
		return nil
	}
	var ops []uciOp
	if rb.WWAN != nil {
		ops = appendRestoreSectionOps(ops, *rb.WWAN)
	}
	for _, m := range rb.MirroredAPs {
		ops = appendRestoreSectionOps(ops, m)
	}
	if len(ops) > 0 {
		if err := uciBatch("wireless", ops); err != nil {
			return err
		}
	}
	if rb.HotspotsJSON != "" {
		_ = writeFileAtomic0600(wifiHotspotsPath, []byte(rb.HotspotsJSON))
	}
	_ = runCmdTimeout(20*time.Second, "/sbin/wifi", "reload")
	_ = os.Remove(rbPath)
	return nil
}

func watchRepeaterCredRollback(rbPath string, seq ...uint64) {
	var wantSeq uint64
	if len(seq) > 0 {
		wantSeq = seq[0]
	}
	clearIfCurrent := func() {
		repeaterCredRollbackMu.Lock()
		defer repeaterCredRollbackMu.Unlock()
		if wantSeq > 0 && wantSeq != repeaterCredRollbackSeq.Load() {
			return
		}
		_ = os.Remove(rbPath)
	}
	deadline := time.Now().Add(35 * time.Second)
	time.Sleep(5 * time.Second)
	for time.Now().Before(deadline) {
		if wantSeq > 0 && wantSeq != repeaterCredRollbackSeq.Load() {
			return
		}
		if isRepeaterSTAAssociated() {
			clearIfCurrent()
			return
		}
		time.Sleep(3 * time.Second)
	}
	if wantSeq > 0 && wantSeq != repeaterCredRollbackSeq.Load() {
		return
	}
	if isRepeaterSTAAssociated() {
		clearIfCurrent()
		return
	}
	log.Printf("[MAXNET-MESH] Repeater STA failed to associate after credential update; rolling back via %s", rbPath)
	_ = restoreRepeaterCredRollbackIfSeq(rbPath, wantSeq)
}

func parseParamBool(v interface{}) bool {
	if b, ok := v.(bool); ok {
		return b
	}
	s := strings.ToLower(strings.TrimSpace(fmt.Sprintf("%v", v)))
	return s == "true" || s == "1"
}

func validateCredKey(prefix, keyVal string) error {
	if strings.ContainsAny(keyVal, "\r\n") {
		return fmt.Errorf("%s password contains invalid control character", prefix)
	}
	if len(keyVal) < 8 || len(keyVal) > 64 {
		return fmt.Errorf("%s password must be 8-64 characters", prefix)
	}
	return nil
}

func applyRemoteWifiSettingsDetailed(params map[string]interface{}) (wifiApplyResult, error) {
	var res wifiApplyResult
	if params == nil {
		return res, nil
	}
	localMode := normalizeOperationMode(uciGet("maxnet_mesh.local.mode"))
	syncSource, _ := params["sync_source"].(string)
	syncSource = strings.TrimSpace(syncSource)
	preserveRadio := parseParamBool(params["preserve_radio"])
	forceSync := parseParamBool(params["force_sync"])
	wwanDev := uciGet("wireless.wwan.device")
	wwanSSID := uciGet("wireless.wwan.ssid")
	wwanActive := uciGet("wireless.wwan") != "" && uciGet("wireless.wwan.disabled") != "1" && strings.TrimSpace(wwanSSID) != ""
	wwanBand := ""
	if wwanDev != "" {
		wwanBand = strings.ToLower(strings.TrimSpace(uciGet("wireless." + wwanDev + ".band")))
	}
	globalUserCfg := uciGet("system.maxnet_settings.user_configured") == "1"

	var ops []uciOp
	var skipReasons []string
	bandEncOverride := make(map[string]string)

	setIfDiff := func(key, val string) {
		if uciGet(key) != val {
			ops = append(ops, uciOp{key: key, val: val})
			res.Changed = true
		}
	}
	delIfPresent := func(key string) {
		if uciGet(key) != "" {
			ops = append(ops, uciOp{del: true, key: key})
			res.Changed = true
		}
	}

	readBandCreds := func(prefix string) (ssid string, hasSSID bool, enc string, hasEnc bool, key string, hasKey bool, err error) {
		if s, ok := params["ssid_"+prefix].(string); ok && s != "" {
			if !isValidWifiSSID(s) {
				return "", false, "", false, "", false, fmt.Errorf("invalid %s SSID", prefix)
			}
			ssid, hasSSID = s, true
		}
		if e, ok := params["enc_"+prefix].(string); ok && e != "" {
			if !isValidWifiEnc(e) {
				return "", false, "", false, "", false, fmt.Errorf("invalid %s encryption", prefix)
			}
			enc, hasEnc = e, true
		}
		if k, ok := params["key_"+prefix].(string); ok && k != "" && (!hasEnc || enc != "none") {
			if verr := validateCredKey(prefix, k); verr != nil {
				return "", false, "", false, "", false, verr
			}
			key, hasKey = k, true
		}
		return ssid, hasSSID, enc, hasEnc, key, hasKey, nil
	}

	// Repeater atomic upstream + mirrored AP credential update path
	if localMode == "repeater" && syncSource == "main_router_cred_update" {
		s2, hasS2, e2, hasE2, k2, hasK2, err := readBandCreds("2g")
		if err != nil {
			return res, err
		}
		s5, hasS5, e5, hasE5, k5, hasK5, err := readBandCreds("5g")
		if err != nil {
			return res, err
		}
		oldAny, _ := params["old_ssid"].(string)
		old2, _ := params["old_ssid_2g"].(string)
		old5, _ := params["old_ssid_5g"].(string)
		mirroredSecs := make([]string, 0)
		hasMirroredOnWWAN := false
		for _, sec := range listWirelessAPSections() {
			if uciGet("wireless."+sec+".ssid_source") == "repeater_mirror" {
				mirroredSecs = append(mirroredSecs, sec)
				if wwanActive && uciGet("wireless."+sec+".ssid") == wwanSSID {
					hasMirroredOnWWAN = true
				}
			}
		}
		pickBandCreds := func(band string) (string, bool, string, bool, string, bool) {
			if band == "5g" {
				return s5, hasS5, e5, hasE5, k5, hasK5
			}
			if band == "2g" {
				return s2, hasS2, e2, hasE2, k2, hasK2
			}
			return "", false, "", false, "", false
		}
		wwanBandOld := oldAny
		if wwanBand == "5g" && old5 != "" {
			wwanBandOld = old5
		} else if wwanBand == "2g" && old2 != "" {
			wwanBandOld = old2
		}
		ws, hasWS, we, hasWE, wk, hasWK := pickBandCreds(wwanBand)
		if !hasWS && !hasWE && !hasWK {
			if hasS5 || hasE5 || hasK5 {
				ws, hasWS, we, hasWE, wk, hasWK = s5, hasS5, e5, hasE5, k5, hasK5
			} else {
				ws, hasWS, we, hasWE, wk, hasWK = s2, hasS2, e2, hasE2, k2, hasK2
			}
		}
		wwanMatches := wwanActive && (hasMirroredOnWWAN ||
			(wwanBandOld != "" && wwanSSID == wwanBandOld) ||
			(oldAny != "" && wwanSSID == oldAny) ||
			(old2 != "" && wwanSSID == old2) ||
			(old5 != "" && wwanSSID == old5) ||
			(hasWS && wwanSSID == ws))

		if !wwanMatches {
			res.Skipped = true
			res.SkipReason = "repeater upstream does not match controller SSID"
			return res, nil
		}

		var rb repeaterCredRollback
		rb.CreatedAt = time.Now().Unix()
		applySecCreds := func(sec string, ssid string, hasSSID bool, enc string, hasEnc bool, key string, hasKey bool, keepMirrorSource bool) bool {
			before := len(ops)
			if hasSSID {
				setIfDiff("wireless."+sec+".ssid", ssid)
				if keepMirrorSource {
					setIfDiff("wireless."+sec+".ssid_source", "repeater_mirror")
				}
			}
			effEnc := uciGet("wireless." + sec + ".encryption")
			if hasEnc {
				setIfDiff("wireless."+sec+".encryption", enc)
				effEnc = enc
				if enc == "none" {
					delIfPresent("wireless." + sec + ".key")
				}
				wVal, delW := ieee80211wForEnc(enc)
				if delW {
					delIfPresent("wireless." + sec + ".ieee80211w")
				} else {
					setIfDiff("wireless."+sec+".ieee80211w", wVal)
				}
			}
			if hasKey && (!hasEnc || enc != "none") {
				setIfDiff("wireless."+sec+".key", key)
			}
			if sec != "wwan" {
				setIfDiff("wireless."+sec+".disassoc_low_ack", "0")
				if effEnc != "" {
					bandEncOverride[sec] = effEnc
				}
			}
			return len(ops) > before
		}

		newWWANSSID := wwanSSID
		newWWANEnc := uciGet("wireless.wwan.encryption")
		newWWANKey := ""
		if wwanMatches {
			bk := snapshotSectionCreds("wwan")
			if applySecCreds("wwan", ws, hasWS, we, hasWE, wk, hasWK, false) {
				rb.WWAN = &bk
				res.UpdatedWWAN = true
				if hasWS {
					newWWANSSID = ws
				}
				if hasWE {
					newWWANEnc = we
				}
				if hasWK && (!hasWE || we != "none") {
					newWWANKey = wk
				} else if hasWE && we == "none" {
					newWWANKey = ""
				}
			}
		}

		for _, sec := range mirroredSecs {
			dev := uciGet("wireless." + sec + ".device")
			apBand := strings.ToLower(strings.TrimSpace(uciGet("wireless." + dev + ".band")))
			ms, hasMS, me, hasME, mk, hasMK := pickBandCreds(apBand)
			if !hasMS && !hasME && !hasMK && wwanActive && uciGet("wireless."+sec+".ssid") == wwanSSID {
				ms, hasMS, me, hasME, mk, hasMK = ws, hasWS, we, hasWE, wk, hasWK
			}
			if !hasMS && !hasME && !hasMK {
				continue
			}
			bk := snapshotSectionCreds(sec)
			if applySecCreds(sec, ms, hasMS, me, hasME, mk, hasMK, true) {
				rb.MirroredAPs = append(rb.MirroredAPs, bk)
			}
			if effEnc, ok := bandEncOverride[sec]; ok {
				roamEn := uciGet("maxnet_mesh.local.roaming_enabled") != "0"
				if rRaw, hasR := params["roaming_enabled"]; hasR {
					roamEn = parseParamBool(rRaw)
				}
				mobDomain, _ := params["mobility_domain"].(string)
				if mobDomain == "" {
					mobDomain = computeMobilityDomain(uciGet("maxnet_mesh.local.paired_controller_id"))
				}
				if rOps := buildBandRoamingUCIOps(sec, effEnc, mobDomain, roamEn); len(rOps) > 0 {
					ops = append(ops, rOps...)
					res.Changed = true
				}
			}
		}

		if !res.Changed {
			return res, nil
		}

		var rbSeq uint64
		if res.UpdatedWWAN {
			repeaterCredRollbackMu.Lock()
			rbSeq = repeaterCredRollbackSeq.Add(1)
			rb.Seq = rbSeq
			if rawRB, merr := json.Marshal(rb); merr == nil {
				_ = writeFileAtomic0600(repeaterCredRollbackPath, rawRB)
			}
			repeaterCredRollbackMu.Unlock()
		}
		if err := uciBatch("wireless", ops); err != nil {
			if res.UpdatedWWAN {
				repeaterCredRollbackMu.Lock()
				if rbSeq == repeaterCredRollbackSeq.Load() {
					_ = os.Remove(repeaterCredRollbackPath)
				}
				repeaterCredRollbackMu.Unlock()
			}
			return res, err
		}
		if res.UpdatedWWAN && wwanActive {
			if origHS, updatedHS, hsErr := updateHotspotsProfileCreds(wifiHotspotsPath, wwanSSID, newWWANSSID, newWWANEnc, newWWANKey); hsErr == nil && updatedHS {
				repeaterCredRollbackMu.Lock()
				if rbSeq == repeaterCredRollbackSeq.Load() {
					rb.HotspotsJSON = origHS
					if rawRB, merr := json.Marshal(rb); merr == nil {
						_ = writeFileAtomic0600(repeaterCredRollbackPath, rawRB)
					}
				}
				repeaterCredRollbackMu.Unlock()
			}
		}
		res.DeferredReload = true
		rbPathCopy := repeaterCredRollbackPath
		updatedWWANCopy := res.UpdatedWWAN
		rbSeqCopy := rbSeq
		res.postAckReload = func() {
			pendTok := fmt.Sprintf("mesh-%d-%d\n", time.Now().UnixNano(), rbSeqCopy)
			tsVal := fmt.Sprintf("%d\n", time.Now().Unix())
			_ = writeFileAtomic0600(wifiConnectPendingPath, []byte(pendTok))
			_ = writeFileAtomic0600(wifiConnectTSPath, []byte(tsVal))
			defer func() {
				if cur, err := os.ReadFile(wifiConnectPendingPath); err == nil && string(cur) == pendTok {
					_ = os.Remove(wifiConnectPendingPath)
					_ = os.Remove(wifiConnectTSPath)
				}
			}()
			time.Sleep(1 * time.Second)
			_ = runCmdTimeout(20*time.Second, "/sbin/wifi", "reload")
			if updatedWWANCopy {
				watchRepeaterCredRollback(rbPathCopy, rbSeqCopy)
			}
		}
		return res, nil
	}

	validateAndCollectBand := func(band, prefix, defCh, defHt string) error {
		radio := findRadioByBand(band)
		if radio == "" || uciGet("wireless."+radio) == "" {
			return nil
		}
		apSec := findAPSection(radio)
		isSharedRadio := preserveRadio || localMode == "repeater" || (wwanActive && wwanDev != "" && wwanDev == radio)

		if !isSharedRadio {
			if enRaw, ok := params["enable_"+prefix]; ok {
				if parseParamBool(enRaw) {
					setIfDiff("wireless."+radio+".disabled", "0")
					setIfDiff("wireless."+apSec+".disabled", "0")
				} else {
					setIfDiff("wireless."+radio+".disabled", "1")
					setIfDiff("wireless."+apSec+".disabled", "1")
				}
			}
		}

		bandUserCfg := !forceSync && (uciGet("wireless."+apSec+".user_configured") == "1" || uciGet("wireless."+apSec+".ssid_source") == "user" || globalUserCfg)
		ssidRaw, hasSSID, encVal, hasEnc, keyVal, hasKey, err := readBandCreds(prefix)
		if err != nil {
			return err
		}
		if hasSSID || hasEnc || hasKey {
			if bandUserCfg {
				skipReasons = append(skipReasons, fmt.Sprintf("%s protected by user_configured=1", prefix))
			} else {
				if hasSSID {
					setIfDiff("wireless."+apSec+".ssid", ssidRaw)
					if uciGet("wireless."+apSec+".ssid_source") != "repeater_mirror" {
						setIfDiff("wireless."+apSec+".ssid_source", "mesh_sync")
					}
					setIfDiff("wireless."+apSec+".user_configured", "0")
				}
				if hasEnc {
					setIfDiff("wireless."+apSec+".encryption", encVal)
					bandEncOverride[apSec] = encVal
					if encVal == "none" {
						delIfPresent("wireless." + apSec + ".key")
					}
				}
				if hasKey && (!hasEnc || encVal != "none") {
					setIfDiff("wireless."+apSec+".key", keyVal)
				}
			}
		}

		if !isSharedRadio {
			if chRaw, ok := params["channel_"+prefix].(string); ok && chRaw != "" {
				if !chanRe.MatchString(chRaw) {
					return fmt.Errorf("invalid %s channel", prefix)
				}
				setIfDiff("wireless."+radio+".channel", chRaw)
			} else if uciGet("wireless."+radio+".channel") == "" {
				setIfDiff("wireless."+radio+".channel", defCh)
			}
			if ccRaw, ok := params["country_"+prefix].(string); ok && strings.TrimSpace(ccRaw) != "" {
				normCC, valid := isValidCountryCode(ccRaw)
				if !valid {
					return fmt.Errorf("invalid %s country code", prefix)
				}
				setIfDiff("wireless."+radio+".country", normCC)
			} else if cRaw, ok := params["country"].(string); ok && strings.TrimSpace(cRaw) != "" {
				normCC, valid := isValidCountryCode(cRaw)
				if !valid {
					return fmt.Errorf("invalid %s country code", prefix)
				}
				setIfDiff("wireless."+radio+".country", normCC)
			}
			if prefix == "5g" {
				if baseRaw, ok := params["base_htmode_5g"].(string); ok && isValidHtmode(baseRaw) && !strings.Contains(strings.ToUpper(baseRaw), "160") {
					setIfDiff("wireless."+radio+".base_htmode", baseRaw)
				}
				if heRaw, hasHe := params["he160_enabled"]; hasHe {
					heFlag := "0"
					if parseParamBool(heRaw) {
						heFlag = "1"
					}
					setIfDiff("wireless."+radio+".he160_enabled", heFlag)
				}
			}
			if htRaw, ok := params["htmode_"+prefix].(string); ok && htRaw != "" {
				if !isValidHtmode(htRaw) {
					return fmt.Errorf("invalid %s htmode", prefix)
				}
				if prefix == "5g" && (htRaw == "HE160" || htRaw == "VHT160") {
					chCheck, _ := params["channel_5g"].(string)
					if chCheck == "" {
						chCheck = uciGet("wireless." + radio + ".channel")
					}
					ccCheck, _ := params["country_5g"].(string)
					if ccCheck == "" {
						ccCheck, _ = params["country"].(string)
					}
					if ccCheck == "" {
						ccCheck = uciGet("wireless." + radio + ".country")
					}
					if ccCheck == "" {
						ccCheck = "IN"
					}
					heOptDisabled := false
					if heRaw, hasHe := params["he160_enabled"]; hasHe && !parseParamBool(heRaw) {
						heOptDisabled = true
					}
					if heOptDisabled || !countryCan160Channel(ccCheck, chCheck) {
						if htRaw == "VHT160" {
							htRaw = "VHT80"
						} else {
							htRaw = "HE80"
						}
					} else if _, hasHe := params["he160_enabled"]; !hasHe {
						setIfDiff("wireless."+radio+".he160_enabled", "1")
					}
				}
				setIfDiff("wireless."+radio+".htmode", htRaw)
			} else if uciGet("wireless."+radio+".htmode") == "" {
				setIfDiff("wireless."+radio+".htmode", defHt)
			}
		}

		if hidRaw, ok := params["hidden_"+prefix]; ok && !bandUserCfg {
			hid := "0"
			if parseParamBool(hidRaw) {
				hid = "1"
			}
			setIfDiff("wireless."+apSec+".hidden", hid)
		}
		setIfDiff("wireless."+apSec+".multicast_to_unicast", "0")
		if uciGet("wireless."+apSec+".isolate") == "" {
			setIfDiff("wireless."+apSec+".isolate", "0")
		}
		setIfDiff("wireless."+apSec+".disassoc_low_ack", "0")
		return nil
	}

	if err := validateAndCollectBand("2g", "2g", "1", "HE20"); err != nil {
		return res, err
	}
	if err := validateAndCollectBand("5g", "5g", "36", "HE80"); err != nil {
		return res, err
	}

	if len(skipReasons) > 0 {
		res.Skipped = true
		res.SkipReason = strings.Join(skipReasons, "; ")
	}

	roamEn := uciGet("maxnet_mesh.local.roaming_enabled") != "0"
	if rRaw, ok := params["roaming_enabled"]; ok {
		roamEn = parseParamBool(rRaw)
	}
	mobDomain, _ := params["mobility_domain"].(string)
	if mobDomain == "" {
		mobDomain = computeMobilityDomain(uciGet("maxnet_mesh.local.paired_controller_id"))
	}
	for _, b := range []string{"2g", "5g"} {
		rad := findRadioByBand(b)
		if rad == "" || uciGet("wireless."+rad) == "" {
			continue
		}
		apSec := findAPSection(rad)
		enc := uciGet("wireless." + apSec + ".encryption")
		if ov, ok := bandEncOverride[apSec]; ok {
			enc = ov
		}
		rOps := buildBandRoamingUCIOps(apSec, enc, mobDomain, roamEn)
		if len(rOps) > 0 {
			ops = append(ops, rOps...)
			res.Changed = true
		}
	}

	if len(ops) > 0 {
		if err := uciBatch("wireless", ops); err != nil {
			return res, err
		}
		res.DeferredReload = true
		res.postAckReload = func() {
			time.Sleep(1 * time.Second)
			_ = runCmdTimeout(20*time.Second, "/sbin/wifi", "reload")
		}
	}
	return res, nil
}

func applyRemoteWifiSettings(params map[string]interface{}) error {
	res, err := applyRemoteWifiSettingsDetailed(params)
	if err != nil {
		return err
	}
	if res.postAckReload != nil {
		go res.postAckReload()
	}
	return nil
}

func applyRemoteSystemSettings(params map[string]interface{}) error {
	if h, ok := params["hostname"].(string); ok && h != "" {
		if !hostRe.MatchString(h) {
			return errors.New("invalid hostname")
		}
		_ = uciSet("system", [][2]string{{"system.@system[0].hostname", h}})
		_ = os.WriteFile("/proc/sys/kernel/hostname", []byte(h+"\n"), 0644)
		syncAvahiHostname(h)
	}
	if ledRaw, ok := params["led_auto"]; ok {
		ledAuto := "1"
		if fmt.Sprintf("%v", ledRaw) == "false" || fmt.Sprintf("%v", ledRaw) == "0" {
			ledAuto = "0"
		}
		_ = uciSet("system", [][2]string{
			{"system.maxnet_settings", "settings"},
			{"system.maxnet_settings.led_auto", ledAuto},
		})
	}
	validateStaticParams := func() (string, string, string, string, error) {
		sIP, _ := params["lan_ip"].(string)
		sMask, _ := params["netmask"].(string)
		sGw, _ := params["gateway"].(string)
		sDns, _ := params["dns"].(string)
		sIP = strings.TrimSpace(sIP)
		sMask = strings.TrimSpace(sMask)
		if sMask == "" {
			sMask = "255.255.255.0"
		}
		sGw = strings.TrimSpace(sGw)
		if err := validateIPv4SubnetRelation(sIP, sMask, sGw); err != nil {
			return "", "", "", "", err
		}
		normDns, err := normalizeAndValidateDNSList(sDns)
		if err != nil {
			return "", "", "", "", err
		}
		return sIP, sMask, sGw, normDns, nil
	}
	if modeRaw, ok := params["mode"].(string); ok && (modeRaw == "router" || modeRaw == "mesh_node" || modeRaw == "ap") {
		ipMode, _ := params["ap_ip_mode"].(string)
		var sIP, sMask, sGw, sDns string
		if (modeRaw == "ap" || modeRaw == "mesh_node") && ipMode == "static" {
			var err error
			sIP, sMask, sGw, sDns, err = validateStaticParams()
			if err != nil {
				return err
			}
		} else {
			ipMode = "dhcp"
		}
		go func() {
			time.Sleep(250 * time.Millisecond)
			_ = runCmdTimeout(30*time.Second, meshModeScript, modeRaw, ipMode, sIP, sMask, sGw, sDns)
		}()
		return nil
	}
	if ipMode, ok := params["ap_ip_mode"].(string); ok && (ipMode == "dhcp" || ipMode == "static") {
		var sIP, sMask, sGw, sDns string
		if ipMode == "static" {
			var err error
			sIP, sMask, sGw, sDns, err = validateStaticParams()
			if err != nil {
				return err
			}
		}
		go func() {
			time.Sleep(300 * time.Millisecond)
			_ = runCmdTimeout(30*time.Second, meshModeScript, "set_ap_ip", ipMode, sIP, sMask, sGw, sDns)
		}()
	}
	return nil
}

func updateWifiBlockedMacsFile(mac string, blocked bool) error {
	const blockFile = "/etc/maxnet_wifi_blocked_macs"
	var keep []string
	if raw, err := os.ReadFile(blockFile); err == nil {
		seen := make(map[string]bool)
		for _, ln := range strings.Split(string(raw), "\n") {
			m := strings.ToLower(strings.TrimSpace(ln))
			if m == "" || m == mac || !macRe.MatchString(m) || seen[m] {
				continue
			}
			seen[m] = true
			keep = append(keep, m)
		}
	}
	if blocked {
		keep = append(keep, mac)
	}
	sort.Strings(keep)
	content := ""
	if len(keep) > 0 {
		content = strings.Join(keep, "\n") + "\n"
	}
	tmp := fmt.Sprintf("%s.tmp.%d", blockFile, os.Getpid())
	if err := os.WriteFile(tmp, []byte(content), 0600); err != nil {
		return err
	}
	return os.Rename(tmp, blockFile)
}

func setHostapdClientBan(mac string, banTime uint64, deauth bool) bool {
	out, err := outputCmdTimeout(3*time.Second, "ubus", "-t", "2", "list")
	if err != nil {
		return false
	}
	payload := fmt.Sprintf(`{"addr":"%s","reason":5,"deauth":false,"ban_only":true,"ban_time":0}`, mac)
	if deauth {
		payload = fmt.Sprintf(`{"addr":"%s","reason":5,"deauth":true,"deauth_now":true,"ban_time":%d}`, mac, banTime)
	}
	ok := false
	for _, line := range strings.Split(string(out), "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "hostapd.") {
			if runCmdTimeout(3*time.Second, "ubus", "-t", "2", "call", line, "del_client", payload) == nil {
				ok = true
			}
		}
	}
	return ok
}

func kickLocalWifiClient(mac string) error {
	mac = strings.ToLower(strings.TrimSpace(mac))
	if !macRe.MatchString(mac) {
		return errors.New("invalid client MAC")
	}
	kicked := setHostapdClientBan(mac, 5000, true)
	if !kicked {
		if out, err := outputCmdTimeout(4*time.Second, "iw", "dev"); err == nil {
			for _, ln := range strings.Split(string(out), "\n") {
				f := strings.Fields(ln)
				if len(f) >= 2 && f[0] == "Interface" && !strings.Contains(f[1], "sta") {
					if runCmdTimeout(4*time.Second, "iw", "dev", f[1], "station", "del", mac) == nil {
						kicked = true
					}
				}
			}
		}
	}
	if !kicked {
		return errors.New("station is not connected or hostapd rejected disconnect")
	}
	return nil
}

func blockLocalWifiClient(mac, name string, blocked bool) error {
	mac = strings.ToLower(strings.TrimSpace(mac))
	if !macRe.MatchString(mac) {
		return errors.New("invalid client MAC")
	}
	_ = updateWifiBlockedMacsFile(mac, blocked)
	act := "unblock"
	if blocked {
		act = "block"
	}
	if _, err := os.Stat("/usr/bin/maxnet-client-blocks"); err == nil {
		cleanName := strings.TrimSpace(name)
		for strings.HasPrefix(cleanName, "-") {
			cleanName = strings.TrimSpace(strings.TrimPrefix(cleanName, "-"))
		}
		if cleanName == "" {
			cleanName = "Device"
		}
		ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
		out, err := exec.CommandContext(ctx, "/usr/bin/maxnet-client-blocks", act, "", mac, cleanName).CombinedOutput()
		cancel()
		if err != nil {
			return fmt.Errorf("%s", strings.TrimSpace(string(out)))
		}
	}
	if blocked {
		setHostapdClientBan(mac, 4294967295, true)
	} else {
		setHostapdClientBan(mac, 0, false)
	}
	return nil
}

func authorizeAutoBondRequest(curLocalMode, boundCtrl, existingSecret, localPairTok, reqCtrlID, reqNonce, selfID, reqKeyProof, reqPairTok, callerIP string, autoJoinWindowOpen, autoJoinUCIOpen bool) (int, string) {
	hasKeyProof := existingSecret != "" && strings.EqualFold(boundCtrl, reqCtrlID) && verifyAutoBondKeyProof(existingSecret, reqNonce, reqCtrlID, selfID, reqKeyProof)
	hasPairTok := localPairTok != "" && subtle.ConstantTimeCompare([]byte(strings.TrimSpace(reqPairTok)), []byte(localPairTok)) == 1
	// Standalone AP must never be silently hijacked unless the local pairing window is open or caller proves secret/token.
	if curLocalMode == "ap" && boundCtrl == "" {
		if !hasKeyProof && !hasPairTok && !autoJoinWindowOpen {
			return http.StatusForbidden, "local pairing approval or valid key proof required"
		}
		return 0, ""
	}
	// Repeater initial bond is permitted only when unbonded and the verified Main Router is its upstream default gateway on wwan/phy*-sta*.
	isRepeaterGatewayInit := curLocalMode == "repeater" && boundCtrl == "" && existingSecret == "" && isRepeaterUpstreamGateway(callerIP)
	autoJoinOpen := autoJoinWindowOpen || autoJoinUCIOpen
	if !hasKeyProof && !hasPairTok && !autoJoinOpen && !isRepeaterGatewayInit {
		return http.StatusForbidden, "local pairing approval or valid key proof required"
	}
	// Prevent hijacking an already-bonded live controller during autoJoinOpen by spoofing its ControllerID.
	if existingSecret != "" && boundCtrl != "" && !hasKeyProof && !hasPairTok {
		return http.StatusConflict, "AP already bonded to active Main Router"
	}
	return 0, ""
}

func isAuthorizedAutoBondReplacement(boundCtrl, newCtrl, oldCtrlIP string) bool {
	if boundCtrl == "" || strings.EqualFold(boundCtrl, newCtrl) {
		return true
	}
	// Fail closed when a controller is already bound but no previous IP is recorded.
	if oldCtrlIP == "" {
		return false
	}
	if oldHello, err := probeHelloFn(oldCtrlIP); err == nil && oldHello.Mode == "router" && strings.EqualFold(oldHello.DeviceID, boundCtrl) {
		return false
	}
	return true
}

func registerMeshHandlers() {
	http.HandleFunc("/mesh/hello", func(w http.ResponseWriter, r *http.Request) {
		if !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN access required"})
			return
		}
		writeJSON(w, http.StatusOK, getLocalMeshHello())
	})

	// Paired-only encrypted peer WAN report endpoint (anti-loop: requires wan_direct == true).
	http.HandleFunc("/mesh/peer_wan_report", func(w http.ResponseWriter, r *http.Request) {
		if !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN access required"})
			return
		}
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"status": "error", "message": "POST required"})
			return
		}
		if uciGet("usb_wan.global.peer_multiwan") == "0" {
			writeJSON(w, http.StatusOK, map[string]string{"status": "ignored"})
			return
		}
		var env MeshEnvelope
		if err := json.NewDecoder(io.LimitReader(r.Body, 16384)).Decode(&env); err != nil || env.ApID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid envelope"})
			return
		}
		if !challengeStore.Consume(env.Nonce) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "invalid or expired nonce"})
			return
		}
		peer, ok := findMeshPeer(env.ApID)
		if !ok || peer.SharedKey == "" {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "paired peer required"})
			return
		}
		if absInt64(time.Now().Unix()-env.Ts) > 30 {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "timestamp skew"})
			return
		}
		plain, err := decryptMeshPayload(peer.SharedKey, &env)
		if err != nil {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "decryption failed"})
			return
		}
		var entry PeerWanEntry
		if err := json.Unmarshal(plain, &entry); err != nil || !isValidPermanentMAC(entry.DeviceID) || !entry.WanDirect {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid peer wan payload"})
			return
		}
		entry.IP = extractRemoteIP(r.RemoteAddr)
		entry.UpdatedAt = time.Now().Unix()
		if len(entry.Mac4) != 4 {
			clean := strings.ReplaceAll(strings.ToLower(entry.DeviceID), ":", "")
			if len(clean) == 12 {
				entry.Mac4 = clean[8:]
			}
		}
		peerWanMu.Lock()
		if entry.WanOnline && entry.WanDirect && entry.IP != "" {
			peerWanReports[strings.ToLower(entry.DeviceID)] = entry
		} else {
			delete(peerWanReports, strings.ToLower(entry.DeviceID))
		}
		writePeerWanSnapshotLocked()
		peerWanMu.Unlock()
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	// Read-only LAN peer topology snapshot (strips Wi-Fi PSKs/secrets) for multi-router topology mapping across all MAXNET modes
	http.HandleFunc("/mesh/peer_topology", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"status": "error", "message": "GET required"})
			return
		}
		if !allowLoopbackAutoBondForTest && !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN MAXNET peer required"})
			return
		}
		if !allowLoopbackAutoBondForTest {
			peerID := strings.ToLower(strings.TrimSpace(r.Header.Get("X-Maxnet-Peer-Id")))
			nonce := strings.TrimSpace(r.Header.Get("X-Maxnet-Nonce"))
			tsStr := strings.TrimSpace(r.Header.Get("X-Maxnet-Ts"))
			gotSig := strings.ToLower(strings.TrimSpace(r.Header.Get("X-Maxnet-Sig")))
			ts, tsErr := strconv.ParseInt(tsStr, 10, 64)
			if peerID == "" || nonce == "" || tsErr != nil || gotSig == "" {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "paired peer auth required"})
				return
			}
			if absInt64(time.Now().Unix()-ts) > 30 {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "stale topology timestamp"})
				return
			}
			if !challengeStore.Consume(nonce) {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "invalid or expired challenge"})
				return
			}
			sharedKey := findPairedSharedKeyByID(peerID)
			if sharedKey == "" {
				writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "paired peer required"})
				return
			}
			wantSig, sigErr := computePeerTopologySig(sharedKey, peerID, nonce, ts)
			if sigErr != nil || subtle.ConstantTimeCompare([]byte(gotSig), []byte(wantSig)) != 1 {
				writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "invalid peer signature"})
				return
			}
		}
		full := readAPFullStatus()
		sanitizedWifi := make(map[string]interface{})
		if rawWifi, ok := full["wifi"].(map[string]interface{}); ok {
			for bandKey, bandRaw := range rawWifi {
				if bm, ok := bandRaw.(map[string]interface{}); ok {
					cp := make(map[string]interface{}, len(bm))
					for k, v := range bm {
						if k != "key" {
							cp[k] = v
						}
					}
					sanitizedWifi[bandKey] = cp
				}
			}
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"status":         "ok",
			"device_id":      full["device_id"],
			"hostname":       full["hostname"],
			"model":          full["model"],
			"firmware":       full["firmware"],
			"mode":           full["mode"],
			"ap_ip_mode":     full["ap_ip_mode"],
			"lan_ip":         full["lan_ip"],
			"sta_macs":       full["sta_macs"],
			"cpu_pct":        full["cpu_pct"],
			"ram_pct":        full["ram_pct"],
			"temp_c":         full["temp_c"],
			"uptime_sec":     full["uptime_sec"],
			"clients_online": full["clients_online"],
			"backhaul":       full["backhaul"],
			"roaming":        full["roaming"],
			"wifi":           sanitizedWifi,
			"wifi_stations":  full["wifi_stations"],
			"local_topology": full["local_topology"],
			"ip6_neighbors":  readLocalClientIP6Neighbors(),
		})
	})

	type challengeRateBucket struct {
		win time.Time
		cnt int
	}
	var challengeRateMu sync.Mutex
	challengeRateWin := time.Now()
	challengeRateCnt := 0
	challengeRateByIP := make(map[string]challengeRateBucket)
	http.HandleFunc("/mesh/challenge", func(w http.ResponseWriter, r *http.Request) {
		if !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN access required"})
			return
		}
		callerIP := extractRemoteIP(r.RemoteAddr)
		challengeRateMu.Lock()
		now := time.Now()
		if now.Sub(challengeRateWin) > 10*time.Second {
			challengeRateWin = now
			challengeRateCnt = 0
		}
		if len(challengeRateByIP) > 128 {
			for k, b := range challengeRateByIP {
				if now.Sub(b.win) > 10*time.Second {
					delete(challengeRateByIP, k)
				}
			}
		}
		b := challengeRateByIP[callerIP]
		if now.Sub(b.win) > 10*time.Second {
			b = challengeRateBucket{win: now, cnt: 0}
		}
		if b.cnt >= 16 || challengeRateCnt >= 256 {
			challengeRateMu.Unlock()
			writeJSON(w, http.StatusTooManyRequests, map[string]string{"status": "error", "message": "rate limited"})
			return
		}
		b.cnt++
		challengeRateByIP[callerIP] = b
		challengeRateCnt++
		challengeRateMu.Unlock()
		nonce, err := challengeStore.Issue()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"status": "error", "message": "rng error"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"status":    "ok",
			"nonce":     nonce,
			"ap_time":   time.Now().Unix(),
			"device_id": getLocalDeviceID(),
		})
	})

	// Zero-click X25519 ECDH bonding endpoint on AP / Mesh / Repeater router (LAN only)
	http.HandleFunc("/mesh/auto_bond", func(w http.ResponseWriter, r *http.Request) {
		if !allowLoopbackAutoBondForTest && !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN access required"})
			return
		}
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"status": "error", "message": "POST required"})
			return
		}
		var req struct {
			Nonce          string `json:"nonce"`
			ControllerID   string `json:"controller_id"`
			ControllerName string `json:"controller_name"`
			ControllerIP   string `json:"controller_ip"`
			CtrlPub        string `json:"ctrl_pub"`
			KeyProof       string `json:"key_proof"`
			PairingToken   string `json:"pairing_token"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16384)).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid auto_bond payload"})
			return
		}
		if !challengeStore.Consume(req.Nonce) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "invalid or expired challenge nonce"})
			return
		}
		curLocalMode := normalizeOperationMode(uciGet("maxnet_mesh.local.mode"))
		curCtrlID := strings.ToLower(uciGet("maxnet_mesh.local.paired_controller_id"))
		if !isManageableMeshNode(curLocalMode, curCtrlID) && curLocalMode != "ap" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "router is not in Mesh / AP / Repeater Mode"})
			return
		}
		callerIP := extractRemoteIP(r.RemoteAddr)
		if !allowLoopbackAutoBondForTest {
			callerHello, err := probeHelloFn(callerIP)
			if err != nil || callerHello.Mode != "router" || !strings.EqualFold(callerHello.DeviceID, req.ControllerID) {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "caller is not a verified Main Router"})
				return
			}
			// Never trust caller-supplied controller IP over actual socket peer address.
			req.ControllerIP = callerIP
		}

		selfID := getLocalDeviceID()
		meshMu.Lock()
		ensureMeshConfigExists()
		boundCtrl := strings.ToLower(uciGet("maxnet_mesh.local.paired_controller_id"))
		oldCtrlIP := uciGet("maxnet_mesh.local.paired_controller_ip")
		existingSecret := strings.TrimSpace(uciGet("maxnet_mesh.local.pairing_secret"))
		localPairTok := strings.TrimSpace(uciGet("maxnet_mesh.local.pairing_token"))
		autoJoinWin := isMeshAutoJoinWindowOpen()
		autoJoinUCI := uciGet("maxnet_mesh.local.auto_join_open") == "1"
		meshMu.Unlock()

		// Require valid proof of existing secret, pairing token, local approval window, or repeater initial upstream gateway bond.
		if !allowLoopbackAutoBondForTest {
			status, msg := authorizeAutoBondRequest(curLocalMode, boundCtrl, existingSecret, localPairTok, req.ControllerID, req.Nonce, selfID, req.KeyProof, req.PairingToken, callerIP, autoJoinWin, autoJoinUCI)
			if status == http.StatusConflict {
				if oldCtrlIP != "" && callerIP != oldCtrlIP {
					if oldHello, err := probeHelloFn(oldCtrlIP); err == nil && oldHello != nil && oldHello.Mode == "router" && strings.EqualFold(oldHello.DeviceID, boundCtrl) {
						writeJSON(w, http.StatusConflict, map[string]string{"status": "error", "message": msg})
						return
					}
				} else if oldCtrlIP == "" {
					writeJSON(w, http.StatusConflict, map[string]string{"status": "error", "message": msg})
					return
				}
			} else if status != 0 {
				writeJSON(w, status, map[string]string{"status": "error", "message": msg})
				return
			}
		}

		if !isAuthorizedAutoBondReplacement(boundCtrl, req.ControllerID, oldCtrlIP) {
			writeJSON(w, http.StatusConflict, map[string]string{"status": "error", "message": "AP already bonded to active Main Router"})
			return
		}

		priv, apPubHex, err := generateX25519Keypair()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"status": "error", "message": "ECDH keygen failed"})
			return
		}
		sharedHex, err := deriveECDHSharedHex(priv, req.CtrlPub, req.ControllerID, selfID, req.Nonce)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": err.Error()})
			return
		}
		ctrlIPToSave := req.ControllerIP
		if ctrlIPToSave == "" {
			ctrlIPToSave = callerIP
		}
		meshMu.Lock()
		err = uciSet("maxnet_mesh", [][2]string{
			{"maxnet_mesh.local", "settings"},
			{"maxnet_mesh.local.paired_controller_id", strings.ToLower(req.ControllerID)},
			{"maxnet_mesh.local.paired_controller_name", req.ControllerName},
			{"maxnet_mesh.local.paired_controller_ip", ctrlIPToSave},
			{"maxnet_mesh.local.pairing_secret", sharedHex},
			{"maxnet_mesh.local.key_fp", keyFingerprint(sharedHex)},
		})
		meshMu.Unlock()
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"status": "error", "message": "failed to store auto bond"})
			return
		}
		ack := map[string]interface{}{
			"status":  "ok",
			"ap_info": readAPFullStatus(),
		}
		respEnv, err := encryptMeshPayload(sharedHex, req.ControllerID, selfID, req.Nonce, time.Now().Unix(), ack)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"status": "error", "message": "encrypt error"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"status":   "ok",
			"ap_pub":   apPubHex,
			"envelope": respEnv,
		})
	})

	// Proactive Mesh Node / Repeater -> Main Router join request ("add me to mesh")
	http.HandleFunc("/mesh/join_request", func(w http.ResponseWriter, r *http.Request) {
		if !allowLoopbackAutoBondForTest && !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN access required"})
			return
		}
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"status": "error", "message": "POST required"})
			return
		}
		if normalizeOperationMode(uciGet("maxnet_mesh.local.mode")) != "router" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "this router is not Main Router"})
			return
		}
		var req MeshDiscoveryMsg
		if err := json.NewDecoder(io.LimitReader(r.Body, 16384)).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid join_request payload"})
			return
		}
		callerIP := extractRemoteIP(r.RemoteAddr)
		if callerIP == "" || callerIP == "::1" || callerIP == "127.0.0.1" {
			if req.IP != "" {
				callerIP = req.IP
			}
		}
		var verified *MeshDiscoveryMsg
		if allowLoopbackAutoBondForTest {
			verified = &req
		} else {
			hello, err := probeHelloFn(callerIP)
			if err != nil {
				writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "failed to verify node hello"})
				return
			}
			verified = hello
		}
		verified.IP = callerIP
		if !isManageableMeshNode(verified.Mode, verified.ControllerID) {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "caller is not in Mesh Node / Repeater mode"})
			return
		}
		existingPeer, alreadyPaired := findMeshPeer(verified.DeviceID)
		joinWindowOpen := isMeshAutoJoinWindowOpen() || uciGet("maxnet_mesh.local.auto_join_open") == "1"
		if !alreadyPaired && !allowLoopbackAutoBondForTest && !joinWindowOpen {
			updatePeerCache(verified.DeviceID, true, nil)
			writeJSON(w, http.StatusAccepted, map[string]interface{}{
				"status":  "pending",
				"bonded":  false,
				"message": "Open Mesh Discovery in Main Router WebUI to authorize and pair this node.",
			})
			return
		}
		if alreadyPaired && !allowLoopbackAutoBondForTest && !joinWindowOpen && existingPeer.KeyFP != "" && verified.KeyFP != existingPeer.KeyFP {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "peer key fingerprint mismatch; open Mesh Discovery to re-pair"})
			return
		}
		peer, err := autoBondAPNode(*verified, true)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"status": "error", "message": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"status":          "ok",
			"bonded":          true,
			"device_id":       peer.ApID,
			"controller_id":   getLocalDeviceID(),
			"controller_name": getLocalHostname(),
			"controller_ip":   getLocalLanIP(),
		})
	})

	// Encrypted telemetry heartbeat pushed by bonded Mesh Node / Repeater to Main Router cache
	http.HandleFunc("/mesh/heartbeat", func(w http.ResponseWriter, r *http.Request) {
		if !allowLoopbackAutoBondForTest && !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN access required"})
			return
		}
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"status": "error", "message": "POST required"})
			return
		}
		var env MeshEnvelope
		if err := json.NewDecoder(io.LimitReader(r.Body, 262144)).Decode(&env); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid heartbeat envelope"})
			return
		}
		if !challengeStore.Consume(env.Nonce) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "invalid or expired challenge"})
			return
		}
		if absInt64(time.Now().Unix()-env.Ts) > 30 {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "stale heartbeat timestamp"})
			return
		}
		matchedVal, ok := findMeshPeer(env.ApID)
		if !ok {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "mesh node not registered"})
			return
		}
		matched := &matchedVal
		plain, err := decryptMeshPayload(matched.SharedKey, &env)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "authentication tag mismatch"})
			return
		}
		var st map[string]interface{}
		if err := json.Unmarshal(plain, &st); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid heartbeat telemetry"})
			return
		}
		metaChanged := false
		callerIP := extractRemoteIP(r.RemoteAddr)
		if callerIP != "" && callerIP != "127.0.0.1" && callerIP != "::1" {
			if st["lan_ip"] == nil || st["lan_ip"] == "" {
				st["lan_ip"] = callerIP
			}
			if matched.IP != callerIP {
				matched.IP = callerIP
				metaChanged = true
			}
		}
		if h, _ := st["hostname"].(string); h != "" && matched.Name != h {
			matched.Name = h
			metaChanged = true
		}
		if m, _ := st["model"].(string); m != "" && matched.Model != m {
			matched.Model = m
			metaChanged = true
		}
		if metaChanged {
			// Re-read current peer record before updating so concurrent Wi-Fi sync fields are never clobbered.
			if fresh, okFresh := findMeshPeer(matched.ApID); okFresh {
				if callerIP != "" && callerIP != "127.0.0.1" && callerIP != "::1" {
					fresh.IP = callerIP
				}
				if h, _ := st["hostname"].(string); h != "" {
					fresh.Name = h
				}
				if m, _ := st["model"].(string); m != "" {
					fresh.Model = m
				}
				_ = saveMeshPeerMode(fresh, true)
			}
		}
		updatePeerCache(matched.ApID, true, st)
		if fresh, okFresh := findMeshPeer(matched.ApID); okFresh && fresh.PendingSyncVer > 0 && !fresh.CustomWifi && normalizeOperationMode(uciGet("maxnet_mesh.local.mode")) == "router" && uciGet("maxnet_mesh.local.auto_sync_wifi") != "0" {
			go triggerPendingPeerSync(fresh)
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	// External endpoint on AP: Execute authenticated encrypted management RPC
	http.HandleFunc("/mesh/rpc", func(w http.ResponseWriter, r *http.Request) {
		if !isLANRemoteAddr(r.RemoteAddr) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "LAN access required"})
			return
		}
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"status": "error", "message": "POST required"})
			return
		}
		var env MeshEnvelope
		if err := json.NewDecoder(io.LimitReader(r.Body, 65536)).Decode(&env); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid envelope"})
			return
		}
		if !challengeStore.Consume(env.Nonce) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "invalid or expired challenge"})
			return
		}
		selfID := getLocalDeviceID()
		if env.ApID == "" || !strings.EqualFold(env.ApID, selfID) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "target ap_id mismatch"})
			return
		}
		if absInt64(time.Now().Unix()-env.Ts) > 30 {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "stale rpc timestamp"})
			return
		}
		meshMu.Lock()
		ensureMeshConfigExists()
		secret := uciGet("maxnet_mesh.local.pairing_secret")
		boundCtrl := strings.ToLower(uciGet("maxnet_mesh.local.paired_controller_id"))
		meshMu.Unlock()
		if secret == "" || boundCtrl == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "AP is not bonded yet"})
			return
		}
		if subtle.ConstantTimeCompare([]byte(strings.ToLower(env.ControllerID)), []byte(boundCtrl)) != 1 {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "controller_id unauthorized"})
			return
		}
		plain, err := decryptMeshPayload(secret, &env)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"status": "error", "message": "authentication tag mismatch"})
			return
		}
		var req struct {
			Action string                 `json:"action"`
			Params map[string]interface{} `json:"params"`
		}
		if err := json.Unmarshal(plain, &req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid rpc payload"})
			return
		}

		var result interface{}
		var postAckReload func()
		switch req.Action {
		case "status":
			result = readAPFullStatus()
		case "set_wifi":
			res, err := applyRemoteWifiSettingsDetailed(req.Params)
			if err != nil {
				result = map[string]string{"status": "error", "message": err.Error()}
			} else {
				msg := "AP Wi-Fi synced"
				if res.Skipped && !res.Changed {
					msg = "Skipped: " + res.SkipReason
				}
				m := map[string]interface{}{
					"status":      "ok",
					"message":     msg,
					"changed":     res.Changed,
					"skipped":     res.Skipped,
					"skip_reason": res.SkipReason,
					"wifi":        readAPWifiSnapshot(),
				}
				if res.UpdatedWWAN {
					m["updated_wwan"] = true
				}
				result = m
				postAckReload = res.postAckReload
			}
		case "set_system", "set_ap_ip":
			if err := applyRemoteSystemSettings(req.Params); err != nil {
				result = map[string]string{"status": "error", "message": err.Error()}
			} else {
				result = map[string]string{"status": "ok", "message": "AP network settings updated"}
			}
		case "client_kick":
			mac, _ := req.Params["mac"].(string)
			if err := kickLocalWifiClient(mac); err != nil {
				result = map[string]string{"status": "error", "message": err.Error()}
			} else {
				result = map[string]string{"status": "ok", "message": "Client disconnected cleanly"}
			}
		case "client_block":
			mac, _ := req.Params["mac"].(string)
			name, _ := req.Params["name"].(string)
			blocked, _ := req.Params["blocked"].(bool)
			if err := blockLocalWifiClient(mac, name, blocked); err != nil {
				result = map[string]string{"status": "error", "message": err.Error()}
			} else {
				result = map[string]string{"status": "ok", "message": "Client block rule applied"}
			}
		case "reboot":
			go func() {
				time.Sleep(1 * time.Second)
				_ = runCmdTimeout(5*time.Second, "reboot")
			}()
			result = map[string]string{"status": "ok", "message": "AP reboot initiated"}
		case "unpair":
			meshMu.Lock()
			_ = runCmdTimeout(3*time.Second, "uci", "-q", "delete", "maxnet_mesh.local.paired_controller_id")
			_ = runCmdTimeout(3*time.Second, "uci", "-q", "delete", "maxnet_mesh.local.paired_controller_name")
			_ = runCmdTimeout(3*time.Second, "uci", "-q", "delete", "maxnet_mesh.local.paired_controller_ip")
			_ = runCmdTimeout(3*time.Second, "uci", "-q", "delete", "maxnet_mesh.local.pairing_secret")
			_ = runCmdTimeout(3*time.Second, "uci", "-q", "delete", "maxnet_mesh.local.key_fp")
			_ = runCmdTimeout(5*time.Second, "uci", "-q", "commit", "maxnet_mesh")
			_ = os.Chmod(meshConfigPath, 0600)
			meshMu.Unlock()
			result = map[string]string{"status": "ok", "message": "AP bond cleared"}
		default:
			result = map[string]string{"status": "error", "message": "unknown rpc action"}
		}

		respEnv, err := encryptMeshPayload(secret, boundCtrl, selfID, env.Nonce, time.Now().Unix(), result)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"status": "error", "message": "encrypt error"})
			return
		}
		writeJSON(w, http.StatusOK, respEnv)
		if postAckReload != nil {
			go postAckReload()
		}
	})

	buildInstantMeshListResponse := func(triggerBgRefresh bool) map[string]interface{} {
		peers := loadMeshPeers()
		selfID := strings.ToLower(getLocalDeviceID())
		type UIMeshDevice struct {
			MeshDiscoveryMsg
			PairedToSelf bool                   `json:"paired_to_self"`
			Online       bool                   `json:"online"`
			LastPairedAt int64                  `json:"paired_at,omitempty"`
			LastSyncAt   int64                  `json:"last_sync_at,omitempty"`
			LastSeen     int64                  `json:"last_seen,omitempty"`
			CustomWifi   bool                   `json:"custom_wifi"`
			Telemetry    map[string]interface{} `json:"telemetry,omitempty"`
		}
		nowSec := time.Now().Unix()
		peerCacheMu.RLock()
		seenIDs := make(map[string]bool, len(peers)+len(discoveredPeers))
		devices := make([]UIMeshDevice, 0, len(peers)+len(discoveredPeers))
		for _, p := range peers {
			id := strings.ToLower(p.ApID)
			if id == "" || id == selfID {
				continue
			}
			seenIDs[id] = true
			cached, hasCached := peerCache[id]
			online := hasCached && cached.Online && (nowSec-cached.LastSeen <= 45)
			m := p.Mode
			if disc, ok := discoveredPeers[id]; ok && disc.Mode != "" {
				m = disc.Mode
			}
			if m == "" {
				m = "mesh_node"
			}
			var staMACs []string
			var bh *BackhaulInfo
			if disc, ok := discoveredPeers[id]; ok {
				staMACs = disc.StaMACs
				bh = disc.Backhaul
			}
			dev := UIMeshDevice{
				MeshDiscoveryMsg: MeshDiscoveryMsg{
					DeviceID: id,
					Hostname: p.Name,
					Model:    p.Model,
					IP:       p.IP,
					Mode:     m,
					Paired:   true,
					StaMACs:  staMACs,
					Backhaul: bh,
				},
				PairedToSelf: true,
				Online:       online,
				LastPairedAt: p.PairedAt,
				LastSyncAt:   p.LastSyncAt,
				LastSeen:     cached.LastSeen,
				CustomWifi:   p.CustomWifi,
				Telemetry:    cached.Telemetry,
			}
			devices = append(devices, dev)
		}
		for id, disc := range discoveredPeers {
			id = strings.ToLower(id)
			if id == "" || id == selfID || seenIDs[id] {
				continue
			}
			seenIDs[id] = true
			seenTs := discoveredPeerSeen[id]
			cached, hasCached := peerCache[id]
			online := (nowSec-seenTs <= 60) || (hasCached && cached.Online && (nowSec-cached.LastSeen <= 45))
			m := normalizeOperationMode(disc.Mode)
			devices = append(devices, UIMeshDevice{
				MeshDiscoveryMsg: MeshDiscoveryMsg{
					DeviceID: id,
					Hostname: disc.Hostname,
					Model:    disc.Model,
					Firmware: disc.Firmware,
					IP:       disc.IP,
					Mode:     m,
					ApIPMode: disc.ApIPMode,
					Paired:   false,
					StaMACs:  disc.StaMACs,
					Backhaul: disc.Backhaul,
				},
				PairedToSelf: false,
				Online:       online,
				LastSeen:     cached.LastSeen,
				Telemetry:    cached.Telemetry,
			})
		}
		peerCacheMu.RUnlock()

		localModeBg := normalizeOperationMode(uciGet("maxnet_mesh.local.mode"))
		if triggerBgRefresh && (localModeBg == "router" || localModeBg == "wisp" || localModeBg == "ap" || localModeBg == "repeater" || localModeBg == "bridge") {
			bgRefreshMu.Lock()
			due := !bgRefreshBusy && time.Since(lastBgRefreshAt) > 8*time.Second
			if due {
				bgRefreshBusy = true
				lastBgRefreshAt = time.Now()
			}
			bgRefreshMu.Unlock()
			if due {
				go func() {
					defer func() {
						bgRefreshMu.Lock()
						bgRefreshBusy = false
						bgRefreshMu.Unlock()
					}()
					nodes := discoverLANMaxnetNodes()
					nodeByID := make(map[string]MeshDiscoveryMsg, len(nodes))
					for _, n := range nodes {
						id := strings.ToLower(n.DeviceID)
						if id != "" {
							nodeByID[id] = n
						}
					}
					if localModeBg == "router" {
						var wgBond sync.WaitGroup
						bondSem := make(chan struct{}, 16)
						for _, n := range nodes {
							if isManageableMeshNode(n.Mode, n.ControllerID) {
								_, alreadyPaired := findMeshPeer(n.DeviceID)
								if !alreadyPaired && !isMeshAutoJoinWindowOpen() && uciGet("maxnet_mesh.local.auto_join_open") != "1" {
									continue
								}
								nodeCopy := n
								wgBond.Add(1)
								go func() {
									defer wgBond.Done()
									bondSem <- struct{}{}
									defer func() { <-bondSem }()
									_, _ = autoBondAPNode(nodeCopy, false)
								}()
							}
						}
						wgBond.Wait()
					}
					pollStaleMeshPeersConcurrent(nodeByID, loadMeshPeers())
					pollDiscoveredPeersConcurrent(nodes)
					writeMeshPeersCacheSnapshot()
				}()
			}
		}

		return map[string]interface{}{
			"status":          "ok",
			"cached":          true,
			"auto_sync_wifi":  uciGet("maxnet_mesh.local.auto_sync_wifi") != "0",
			"roaming_enabled": uciGet("maxnet_mesh.local.roaming_enabled") != "0",
			"mobility_domain": computeMobilityDomain(getLocalDeviceID()),
			"devices":         devices,
		}
	}

	buildDiscoveryResponse := func(forceResync bool, skipAutoSync bool, targetAPID string) map[string]interface{} {
		targetAPID = strings.ToLower(strings.TrimSpace(targetAPID))
		localMode := normalizeOperationMode(uciGet("maxnet_mesh.local.mode"))
		nodes := discoverLANMaxnetNodes()
		var bondErrs []string
		var bondErrMu sync.Mutex
		if localMode == "router" {
			var bondWg sync.WaitGroup
			bondSem := make(chan struct{}, 16)
			for _, n := range nodes {
				if targetAPID != "" && !strings.EqualFold(n.DeviceID, targetAPID) {
					continue
				}
				if isManageableMeshNode(n.Mode, n.ControllerID) {
					nodeCopy := n
					bondWg.Add(1)
					go func() {
						defer bondWg.Done()
						bondSem <- struct{}{}
						defer func() { <-bondSem }()
						if _, err := autoBondAPNode(nodeCopy, forceResync, skipAutoSync); err != nil {
							log.Printf("[MAXNET-MESH] autoBondAPNode %s (%s) failed: %v", nodeCopy.DeviceID, nodeCopy.IP, err)
							if forceResync {
								bondErrMu.Lock()
								bondErrs = append(bondErrs, err.Error())
								bondErrMu.Unlock()
							}
						}
					}()
				}
			}
			bondWg.Wait()
		}

		peers := loadMeshPeers()
		peerByID := make(map[string]MeshPeer, len(peers))
		for _, p := range peers {
			peerByID[strings.ToLower(p.ApID)] = p
		}
		selfID := getLocalDeviceID()

		type UIMeshDevice struct {
			MeshDiscoveryMsg
			PairedToSelf bool                   `json:"paired_to_self"`
			Online       bool                   `json:"online"`
			LastPairedAt int64                  `json:"paired_at,omitempty"`
			LastSyncAt   int64                  `json:"last_sync_at,omitempty"`
			CustomWifi   bool                   `json:"custom_wifi"`
			Telemetry    map[string]interface{} `json:"telemetry,omitempty"`
		}

		outMap := make(map[string]*UIMeshDevice, len(peers)+len(nodes))
		nowDiscTs := time.Now().Unix()
		peerCacheMu.Lock()
		for _, n := range nodes {
			id := strings.ToLower(n.DeviceID)
			if id == "" {
				continue
			}
			discoveredPeers[id] = n
			discoveredPeerSeen[id] = nowDiscTs
		}
		for id, ts := range discoveredPeerSeen {
			if nowDiscTs-ts > 90 {
				delete(discoveredPeers, id)
				delete(discoveredPeerSeen, id)
			}
		}
		for len(discoveredPeers) > 512 {
			var oldestID string
			var oldestTS int64
			for id, ts := range discoveredPeerSeen {
				if oldestID == "" || ts < oldestTS {
					oldestID = id
					oldestTS = ts
				}
			}
			if oldestID == "" {
				break
			}
			delete(discoveredPeers, oldestID)
			delete(discoveredPeerSeen, oldestID)
		}
		peerCacheMu.Unlock()
		for _, n := range nodes {
			id := strings.ToLower(n.DeviceID)
			d := &UIMeshDevice{
				MeshDiscoveryMsg: n,
				Online:           true,
			}
			if p, ok := peerByID[id]; ok {
				d.PairedToSelf = true
				d.LastPairedAt = p.PairedAt
				d.LastSyncAt = p.LastSyncAt
				d.CustomWifi = p.CustomWifi
			}
			outMap[id] = d
		}
		for _, p := range peers {
			id := strings.ToLower(p.ApID)
			if _, ok := outMap[id]; !ok {
				m := p.Mode
				if m == "" {
					m = "mesh_node"
				}
				outMap[id] = &UIMeshDevice{
					MeshDiscoveryMsg: MeshDiscoveryMsg{
						DeviceID: id,
						Hostname: p.Name,
						Model:    p.Model,
						IP:       p.IP,
						Mode:     m,
						Paired:   true,
					},
					PairedToSelf: true,
					Online:       false,
					LastPairedAt: p.PairedAt,
					LastSyncAt:   p.LastSyncAt,
					CustomWifi:   p.CustomWifi,
				}
			}
		}

		var wg sync.WaitGroup
		rpcSem := make(chan struct{}, meshWorkerPoolSize)
		for _, d := range outMap {
			if !d.Online || !d.PairedToSelf {
				if d.PairedToSelf && !d.Online {
					updatePeerCache(d.DeviceID, false, nil)
				}
				continue
			}
			p, ok := peerByID[strings.ToLower(d.DeviceID)]
			if !ok {
				continue
			}
			wg.Add(1)
			go func(dev *UIMeshDevice, peer MeshPeer) {
				defer wg.Done()
				rpcSem <- struct{}{}
				defer func() { <-rpcSem }()
				dec, err := callEncryptedAPEndpoint(dev.IP, "/mesh/rpc", peer.SharedKey, peer.ApID, map[string]interface{}{"action": "status"})
				if err == nil {
					var st map[string]interface{}
					if json.Unmarshal(dec, &st) == nil {
						dev.Telemetry = st
						updatePeerCache(dev.DeviceID, true, st)
						if peer.IP != dev.IP {
							newIP := dev.IP
							newHost, _ := st["hostname"].(string)
							_ = updateMeshPeerFields(peer.ApID, func(cur *MeshPeer) {
								cur.IP = newIP
								if newHost != "" {
									cur.Name = newHost
								}
							})
						}
					}
				}
			}(d, p)
		}
		for _, d := range outMap {
			if !d.Online || d.PairedToSelf || d.IP == "" {
				continue
			}
			wg.Add(1)
			go func(dev *UIMeshDevice) {
				defer wg.Done()
				rpcSem <- struct{}{}
				defer func() { <-rpcSem }()
				if st, err := fetchDiscoveredPeerTopology(dev.IP); err == nil {
					dev.Telemetry = st
					updatePeerCache(dev.DeviceID, true, st)
				}
			}(d)
		}
		wg.Wait()
		writeMeshPeersCacheSnapshot()
		scheduleTopologyTreeRebuild()

		devices := make([]UIMeshDevice, 0, len(outMap))
		for _, d := range outMap {
			devices = append(devices, *d)
		}
		out := map[string]interface{}{
			"status":          "ok",
			"auto_sync_wifi":  uciGet("maxnet_mesh.local.auto_sync_wifi") != "0",
			"roaming_enabled": uciGet("maxnet_mesh.local.roaming_enabled") != "0",
			"mobility_domain": computeMobilityDomain(selfID),
			"devices":         devices,
		}
		if len(bondErrs) > 0 {
			out["bond_warning"] = strings.Join(bondErrs, "; ")
		}
		return out
	}

	http.HandleFunc("/mesh/local/mesh_list", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		writeJSON(w, http.StatusOK, buildInstantMeshListResponse(true))
	})

	http.HandleFunc("/mesh/local/join_now", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		go func() {
			openMeshAutoJoinWindow(2 * time.Minute)
			triggerMeshNodeJoinOnce()
		}()
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "message": "Mesh join request dispatched"})
	})

	http.HandleFunc("/mesh/local/discover", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		if r.URL.Query().Get("cached") == "1" {
			writeJSON(w, http.StatusOK, buildInstantMeshListResponse(true))
			return
		}
		openMeshAutoJoinWindow(10 * time.Minute)
		writeJSON(w, http.StatusOK, buildDiscoveryResponse(false, false, ""))
	})

	http.HandleFunc("/mesh/local/resync", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"status": "error", "message": "POST required"})
			return
		}
		apID := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("ap_id")))
		forceSync := r.URL.Query().Get("force") == "1" || r.URL.Query().Get("force") == "true"
		if apID == "" && normalizeOperationMode(uciGet("maxnet_mesh.local.mode")) == "router" {
			openMeshAutoJoinWindow(10 * time.Minute)
		}
		resp := buildDiscoveryResponse(true, true, apID)
		var synced int
		var syncErr error
		if apID != "" {
			if peer, ok := findMeshPeer(apID); ok {
				syncErr = syncMainWifiToPeer(peer, forceSync)
				if syncErr == nil {
					synced = 1
				}
			} else if bw, ok := resp["bond_warning"].(string); ok && bw != "" {
				syncErr = errors.New(bw)
			} else {
				syncErr = errors.New("mesh peer not found")
			}
		} else {
			sum, err := syncMainWifiToAllPeersOpts(forceSync, MeshSyncOptions{})
			synced = sum.Synced
			syncErr = err
			resp["skipped_count"] = sum.Skipped
			resp["failed_count"] = sum.Failed
		}
		resp["synced_count"] = synced
		if syncErr != nil {
			resp["sync_warning"] = syncErr.Error()
		}
		writeJSON(w, http.StatusOK, resp)
	})

	http.HandleFunc("/mesh/local/sync_all", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		q := r.URL.Query()
		forceSync := q.Get("force") == "1" || q.Get("force") == "true"
		if normalizeOperationMode(uciGet("maxnet_mesh.local.mode")) != "router" || (!forceSync && uciGet("maxnet_mesh.local.auto_sync_wifi") == "0") {
			writeJSON(w, http.StatusOK, map[string]interface{}{"status": "ok", "synced_count": 0, "skipped_count": 0, "failed_count": 0, "pending_count": 0})
			return
		}
		opts := MeshSyncOptions{
			Source:    strings.TrimSpace(q.Get("source")),
			OldSSID2g: q.Get("old_ssid_2g"),
			OldSSID5g: q.Get("old_ssid_5g"),
			OldSSID:   q.Get("old_ssid"),
		}
		sum, err := syncMainWifiToAllPeersOpts(forceSync, opts)
		out := map[string]interface{}{
			"status":        "ok",
			"synced_count":  sum.Synced,
			"skipped_count": sum.Skipped,
			"failed_count":  sum.Failed,
			"pending_count": sum.Pending,
		}
		if sum.Warning != "" {
			out["warning"] = sum.Warning
		} else if err != nil {
			out["warning"] = err.Error()
		}
		writeJSON(w, http.StatusOK, out)
	})

	http.HandleFunc("/mesh/local/status", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		hello := getLocalMeshHello()
		lanProto := uciGet("network.lan.proto")
		if lanProto == "" {
			lanProto = hello.ApIPMode
		}
		roamEn := uciGet("maxnet_mesh.local.roaming_enabled") != "0"
		ctrlID := uciGet("maxnet_mesh.local.paired_controller_id")
		if ctrlID == "" {
			ctrlID = hello.DeviceID
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"status":          "ok",
			"device_id":       hello.DeviceID,
			"hostname":        hello.Hostname,
			"model":           hello.Model,
			"firmware":        hello.Firmware,
			"mode":            hello.Mode,
			"ap_ip_mode":      lanProto,
			"lan_ip":          hello.IP,
			"netmask":         uciGet("network.lan.netmask"),
			"gateway":         uciGet("network.lan.gateway"),
			"dns":             uciGet("network.lan.dns"),
			"auto_sync_wifi":  uciGet("maxnet_mesh.local.auto_sync_wifi") != "0",
			"roaming_enabled": roamEn,
			"mobility_domain": computeMobilityDomain(ctrlID),
			"backhaul":        hello.Backhaul,
			"controller_id":   uciGet("maxnet_mesh.local.paired_controller_id"),
			"controller_name": uciGet("maxnet_mesh.local.paired_controller_name"),
			"controller_ip":   uciGet("maxnet_mesh.local.paired_controller_ip"),
		})
	})

	http.HandleFunc("/mesh/local/set_config", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		var req struct {
			AutoSyncWifi   *bool  `json:"auto_sync_wifi"`
			RoamingEnabled *bool  `json:"roaming_enabled"`
			ApID           string `json:"ap_id"`
			CustomWifi     *bool  `json:"custom_wifi"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 8192)).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid request"})
			return
		}
		if req.AutoSyncWifi != nil {
			val := "0"
			if *req.AutoSyncWifi {
				val = "1"
			}
			_ = uciSet("maxnet_mesh", [][2]string{
				{"maxnet_mesh.local", "settings"},
				{"maxnet_mesh.local.auto_sync_wifi", val},
			})
			if *req.AutoSyncWifi {
				go func() { _, _ = syncMainWifiToAllPeers() }()
			}
		}
		if req.RoamingEnabled != nil {
			val := "0"
			if *req.RoamingEnabled {
				val = "1"
			}
			_ = uciSet("maxnet_mesh", [][2]string{
				{"maxnet_mesh.local", "settings"},
				{"maxnet_mesh.local.roaming_enabled", val},
			})
			ctrlID := uciGet("maxnet_mesh.local.paired_controller_id")
			if ctrlID == "" {
				ctrlID = getLocalDeviceID()
			}
			syncControllerLocalRoaming(computeMobilityDomain(ctrlID), *req.RoamingEnabled)
			if normalizeOperationMode(uciGet("maxnet_mesh.local.mode")) == "router" {
				go func() { _, _ = syncMainWifiToAllPeers() }()
			}
		}
		if req.ApID != "" && req.CustomWifi != nil {
			if p, ok := findMeshPeer(req.ApID); ok {
				p.CustomWifi = *req.CustomWifi
				_ = saveMeshPeer(p)
				if !p.CustomWifi && uciGet("maxnet_mesh.local.auto_sync_wifi") != "0" {
					peerCopy := p
					go func() { _ = syncMainWifiToPeer(peerCopy) }()
				}
			}
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})

	http.HandleFunc("/mesh/local/broadcast_rpc", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		var req struct {
			Action string                 `json:"action"`
			Params map[string]interface{} `json:"params"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 65536)).Decode(&req); err != nil || req.Action == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid broadcast rpc call"})
			return
		}
		peers := loadMeshPeers()
		payload := map[string]interface{}{"action": req.Action, "params": req.Params}
		var wg sync.WaitGroup
		sem := make(chan struct{}, meshWorkerPoolSize)
		var mu sync.Mutex
		sent, okCnt := 0, 0
		for _, peer := range peers {
			if peer.IP == "" || peer.SharedKey == "" {
				continue
			}
			p := peer
			sent++
			wg.Add(1)
			go func() {
				defer wg.Done()
				sem <- struct{}{}
				defer func() { <-sem }()
				dec, err := callEncryptedAPEndpoint(p.IP, "/mesh/rpc", p.SharedKey, p.ApID, payload)
				if err == nil {
					var res map[string]interface{}
					if json.Unmarshal(dec, &res) == nil && res["status"] == "ok" {
						mu.Lock()
						okCnt++
						mu.Unlock()
					}
				}
			}()
		}
		wg.Wait()
		writeJSON(w, http.StatusOK, map[string]interface{}{"status": "ok", "sent": sent, "succeeded": okCnt})
	})

	http.HandleFunc("/mesh/local/rpc", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopbackRequest(r) {
			writeJSON(w, http.StatusForbidden, map[string]string{"status": "error", "message": "loopback only"})
			return
		}
		var req struct {
			ApID   string                 `json:"ap_id"`
			Action string                 `json:"action"`
			Params map[string]interface{} `json:"params"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 65536)).Decode(&req); err != nil || req.ApID == "" || req.Action == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"status": "error", "message": "invalid rpc call"})
			return
		}
		findPeer := func(apID string) *MeshPeer {
			if p, ok := findMeshPeer(apID); ok {
				cp := p
				return &cp
			}
			return nil
		}
		discoverAndBondPeer := func(apID string) *MeshPeer {
			for _, n := range discoverLANMaxnetNodes() {
				if strings.EqualFold(n.DeviceID, apID) && n.IP != "" {
					if isManageableMeshNode(n.Mode, n.ControllerID) {
						if bonded, err := autoBondAPNode(n, true); err == nil && bonded != nil {
							return bonded
						}
					}
					if cur := findPeer(apID); cur != nil {
						cur.IP = n.IP
						_ = saveMeshPeer(*cur)
						return cur
					}
				}
			}
			return findPeer(apID)
		}

		peer := findPeer(req.ApID)
		if peer == nil {
			peer = discoverAndBondPeer(req.ApID)
		}
		if peer == nil {
			writeJSON(w, http.StatusNotFound, map[string]string{"status": "error", "message": "Mesh node not found on LAN or not registered yet"})
			return
		}
		if liveHello, err := probeHelloHTTP(peer.IP); err == nil && liveHello.IP != "" {
			peer.IP = liveHello.IP
		} else {
			if refreshed := discoverAndBondPeer(peer.ApID); refreshed != nil {
				peer = refreshed
			}
		}
		var desiredCustomWifi *bool
		if req.Action == "set_wifi" && req.Params != nil {
			if cw, ok := req.Params["custom_wifi"].(bool); ok {
				val := cw
				desiredCustomWifi = &val
			}
		}
		payload := map[string]interface{}{
			"action": req.Action,
			"params": req.Params,
		}
		dec, err := callEncryptedAPEndpoint(peer.IP, "/mesh/rpc", peer.SharedKey, peer.ApID, payload)
		if err != nil && req.Action != "unpair" {
			errMsg := strings.ToLower(err.Error())
			if strings.Contains(errMsg, "401") || strings.Contains(errMsg, "bonded") ||
				strings.Contains(errMsg, "mismatch") || strings.Contains(errMsg, "challenge") ||
				strings.Contains(errMsg, "unauthorized") || strings.Contains(errMsg, "connect") ||
				strings.Contains(errMsg, "timeout") {
				if refreshed := discoverAndBondPeer(peer.ApID); refreshed != nil {
					peer = refreshed
					dec, err = callEncryptedAPEndpoint(peer.IP, "/mesh/rpc", peer.SharedKey, peer.ApID, payload)
				}
			}
		}
		if err != nil {
			if req.Action == "unpair" {
				_ = deleteMeshPeer(peer.ApID)
				writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "message": "Mesh node removed cleanly"})
				return
			}
			writeJSON(w, http.StatusBadGateway, map[string]string{"status": "error", "message": err.Error()})
			return
		}
		if desiredCustomWifi != nil {
			var resObj map[string]interface{}
			if json.Unmarshal(dec, &resObj) == nil && resObj["status"] == "ok" {
				cwVal := *desiredCustomWifi
				_ = updateMeshPeerFields(peer.ApID, func(cur *MeshPeer) {
					cur.CustomWifi = cwVal
				})
			}
		}
		if req.Action == "status" {
			var st map[string]interface{}
			if json.Unmarshal(dec, &st) == nil {
				updatePeerCache(peer.ApID, true, st)
			}
		} else if req.Action == "unpair" {
			_ = deleteMeshPeer(peer.ApID)
		} else if (req.Action == "set_system" || req.Action == "set_ap_ip") && req.Params != nil {
			var resObj map[string]interface{}
			if json.Unmarshal(dec, &resObj) == nil && resObj["status"] == "ok" {
				if newMode, ok := req.Params["mode"].(string); ok && (newMode == "router" || newMode == "ap") {
					_ = deleteMeshPeer(peer.ApID)
				} else if ipMode, ok := req.Params["ap_ip_mode"].(string); ok && ipMode == "static" {
					if newIP, ok := req.Params["lan_ip"].(string); ok && newIP != "" && newIP != peer.IP {
						peer.IP = strings.TrimSpace(newIP)
						_ = saveMeshPeer(*peer)
					}
				}
			}
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
		_, _ = w.Write(dec)
	})

	go func() {
		time.Sleep(4 * time.Second)
		if normalizeOperationMode(uciGet("maxnet_mesh.local.mode")) == "router" {
			roamEn := uciGet("maxnet_mesh.local.roaming_enabled") != "0"
			syncControllerLocalRoaming(computeMobilityDomain(getLocalDeviceID()), roamEn)
		}
	}()
}
