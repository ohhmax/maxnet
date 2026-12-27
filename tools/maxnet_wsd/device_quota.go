// MAXNET Router OS — device_quota
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	deviceQuotaFilePath = "/etc/maxnet_device_quotas.json"
	trafficStatsPath    = "/tmp/traffic_stats.json"
	maxQuotaLimitBytes  = uint64(1024) * 1024 * 1024 * 1024 // 1 TB cap
)

type deviceQuotaConfig struct {
	Enabled        bool   `json:"enabled"`
	LimitBytes     uint64 `json:"limit_bytes"`
	UsedRX         uint64 `json:"used_rx"`
	UsedTX         uint64 `json:"used_tx"`
	LastRawRX      uint64 `json:"last_raw_rx"`
	LastRawTX      uint64 `json:"last_raw_tx"`
	BlockedByQuota bool   `json:"blocked_by_quota"`
	IP             string `json:"ip,omitempty"`
	MAC            string `json:"mac,omitempty"`
	Name           string `json:"name,omitempty"`
	Source         string `json:"source,omitempty"` // "manual" | "profile"
	ProfileID      string `json:"profile_id,omitempty"`
	ProfileName    string `json:"profile_name,omitempty"`
	UpdatedTS      int64  `json:"updated_ts,omitempty"`
}

type trafficStatsFile struct {
	Devices map[string]struct {
		IP      string `json:"ip"`
		MAC     string `json:"mac"`
		RXBytes uint64 `json:"rx_bytes"`
		TXBytes uint64 `json:"tx_bytes"`
	} `json:"devices"`
}

var (
	devQuotaMu         sync.Mutex
	devQuotaCache      map[string]*deviceQuotaConfig
	devQuotaLoad       bool
	lastQuotaPersistTS int64
)

func loadDeviceQuotasLocked() {
	if devQuotaLoad {
		return
	}
	devQuotaLoad = true
	devQuotaCache = make(map[string]*deviceQuotaConfig)
	raw, err := os.ReadFile(deviceQuotaFilePath)
	if err != nil || len(raw) == 0 {
		return
	}
	var m map[string]*deviceQuotaConfig
	if err := json.Unmarshal(raw, &m); err == nil && m != nil {
		devQuotaCache = m
	}
}

func saveDeviceQuotasLocked() error {
	b, err := json.MarshalIndent(devQuotaCache, "", "  ")
	if err != nil {
		return err
	}
	return atomicWriteFileSync(deviceQuotaFilePath, b, 0600)
}

func readTrafficStatsSnapshot() map[string][2]uint64 {
	out := make(map[string][2]uint64)
	raw, err := os.ReadFile(trafficStatsPath)
	if err != nil || len(raw) == 0 {
		return out
	}
	var tf trafficStatsFile
	if err := json.Unmarshal(raw, &tf); err != nil {
		return out
	}
	for macKey, d := range tf.Devices {
		mk := sanitizeMAC(macKey)
		if mk == "" {
			mk = sanitizeMAC(d.MAC)
		}
		if mk != "" {
			out["mac:"+mk] = [2]uint64{d.RXBytes, d.TXBytes}
		}
		if ip := strings.TrimSpace(d.IP); ip != "" {
			out["ip:"+ip] = [2]uint64{d.RXBytes, d.TXBytes}
		}
	}
	// Merge live repeater station counters so data caps track mesh/repeater clients accurately.
	if mRaw, mErr := os.ReadFile("/tmp/maxnet_mesh_peers_cache.json"); mErr == nil && len(mRaw) > 0 {
		var mc struct {
			Devices []struct {
				Online    bool `json:"online"`
				Telemetry struct {
					WifiStations []struct {
						MAC     string `json:"mac"`
						RXBytes uint64 `json:"rx_bytes"` // AP rx = client upload
						TXBytes uint64 `json:"tx_bytes"` // AP tx = client download
					} `json:"wifi_stations"`
				} `json:"telemetry"`
			} `json:"devices"`
		}
		if json.Unmarshal(mRaw, &mc) == nil {
			for _, dev := range mc.Devices {
				if !dev.Online {
					continue
				}
				for _, st := range dev.Telemetry.WifiStations {
					mk := sanitizeMAC(st.MAC)
					if mk == "" {
						continue
					}
					dl, ul := st.TXBytes, st.RXBytes
					if cur, ok := out["mac:"+mk]; !ok || dl > cur[0] || ul > cur[1] {
						if ok {
							if cur[0] > dl {
								dl = cur[0]
							}
							if cur[1] > ul {
								ul = cur[1]
							}
						}
						out["mac:"+mk] = [2]uint64{dl, ul}
					}
				}
			}
		}
	}
	return out
}

func lookupRawBytes(snap map[string][2]uint64, mac, ip string) (uint64, uint64, bool) {
	if m := sanitizeMAC(mac); m != "" {
		if v, ok := snap["mac:"+m]; ok {
			return v[0], v[1], true
		}
	}
	if ip = strings.TrimSpace(ip); ip != "" {
		if v, ok := snap["ip:"+ip]; ok {
			return v[0], v[1], true
		}
	}
	return 0, 0, false
}

func applyQuotaDelta(q *deviceQuotaConfig, rawRX, rawTX uint64) bool {
	changed := false
	if rawRX >= q.LastRawRX {
		if rawRX > q.LastRawRX {
			q.UsedRX += rawRX - q.LastRawRX
			changed = true
		}
	} else {
		// Counter reset (router reboot or trafficd reset).
		q.UsedRX += rawRX
		changed = true
	}
	if rawTX >= q.LastRawTX {
		if rawTX > q.LastRawTX {
			q.UsedTX += rawTX - q.LastRawTX
			changed = true
		}
	} else {
		q.UsedTX += rawTX
		changed = true
	}
	if q.LastRawRX != rawRX || q.LastRawTX != rawTX {
		q.LastRawRX = rawRX
		q.LastRawTX = rawTX
		changed = true
	}
	return changed
}

func evaluateDeviceQuotas() {
	devQuotaMu.Lock()
	loadDeviceQuotasLocked()
	hasActive := false
	for _, q := range devQuotaCache {
		if q != nil && q.Enabled {
			hasActive = true
			break
		}
	}
	devQuotaMu.Unlock()
	if !hasActive {
		return
	}

	snap := readTrafficStatsSnapshot()
	type pendingOp struct {
		key    string
		action string
		ip     string
		mac    string
		name   string
	}
	var ops []pendingOp
	changed := false
	nowTS := time.Now().Unix()

	devQuotaMu.Lock()
	for k, q := range devQuotaCache {
		if q == nil || !q.Enabled {
			continue
		}
		if rawRX, rawTX, ok := lookupRawBytes(snap, q.MAC, q.IP); ok {
			if applyQuotaDelta(q, rawRX, rawTX) {
				q.UpdatedTS = nowTS
				changed = true
			}
		}
		used := q.UsedRX + q.UsedTX
		if q.LimitBytes > 0 && used >= q.LimitBytes && !q.BlockedByQuota {
			ops = append(ops, pendingOp{key: k, action: "block", ip: q.IP, mac: q.MAC, name: q.Name})
			q.BlockedByQuota = true
			q.UpdatedTS = nowTS
			changed = true
		} else if (q.LimitBytes == 0 || used < q.LimitBytes) && q.BlockedByQuota {
			ops = append(ops, pendingOp{key: k, action: "unblock", ip: q.IP, mac: q.MAC, name: q.Name})
			q.BlockedByQuota = false
			q.UpdatedTS = nowTS
			changed = true
		}
	}
	if len(ops) > 0 || (changed && (lastQuotaPersistTS == 0 || nowTS-lastQuotaPersistTS >= 300)) {
		_ = saveDeviceQuotasLocked()
		lastQuotaPersistTS = nowTS
	}
	devQuotaMu.Unlock()

	for _, op := range ops {
		if err := runClientBlockAction(op.action, op.ip, op.mac, op.name); err != nil {
			devQuotaMu.Lock()
			if cur, ok := devQuotaCache[op.key]; ok && cur != nil {
				cur.BlockedByQuota = (op.action == "unblock")
			}
			devQuotaMu.Unlock()
		}
	}
}

func startDeviceQuotaLoop() {
	go func() {
		evaluateDeviceQuotas()
		t := time.NewTicker(10 * time.Second)
		defer t.Stop()
		for range t.C {
			evaluateDeviceQuotas()
		}
	}()
}

func findDeviceQuotaCopy(mac, ip string) *deviceQuotaConfig {
	devQuotaMu.Lock()
	defer devQuotaMu.Unlock()
	loadDeviceQuotasLocked()
	if m := sanitizeMAC(mac); m != "" {
		if q, ok := devQuotaCache["mac:"+m]; ok && q != nil {
			cp := *q
			return &cp
		}
	}
	if ip = strings.TrimSpace(ip); ip != "" {
		if q, ok := devQuotaCache["ip:"+ip]; ok && q != nil {
			cp := *q
			return &cp
		}
	}
	return nil
}

func registerDeviceQuotaRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	mux.HandleFunc("/api/device-quota", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				Action  string  `json:"action"` // "save" | "reset" | "clear"
				IP      string  `json:"ip"`
				MAC     string  `json:"mac"`
				Name    string  `json:"name"`
				Enabled bool    `json:"enabled"`
				LimitMB float64 `json:"limit_mb"`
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
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "Gateway cannot have a data limit"})
				return
			}

			snap := readTrafficStatsSnapshot()
			rawRX, rawTX, _ := lookupRawBytes(snap, mac, ip)

			if req.Action == "clear" {
				var wasBlocked bool
				devQuotaMu.Lock()
				loadDeviceQuotasLocked()
				if old, ok := devQuotaCache[key]; ok && old != nil {
					wasBlocked = old.BlockedByQuota
				}
				delete(devQuotaCache, key)
				_ = saveDeviceQuotasLocked()
				devQuotaMu.Unlock()
				if wasBlocked {
					_ = runClientBlockAction("unblock", ip, mac, req.Name)
				}
				writeObsJSON(w, r, map[string]any{"status": "ok", "quota": nil})
				return
			}

			if req.Action == "reset" {
				var wasBlocked bool
				var cp *deviceQuotaConfig
				devQuotaMu.Lock()
				loadDeviceQuotasLocked()
				if q, ok := devQuotaCache[key]; ok && q != nil {
					wasBlocked = q.BlockedByQuota
					q.UsedRX = 0
					q.UsedTX = 0
					q.LastRawRX = rawRX
					q.LastRawTX = rawTX
					q.BlockedByQuota = false
					q.UpdatedTS = time.Now().Unix()
					_ = saveDeviceQuotasLocked()
					v := *q
					cp = &v
				}
				devQuotaMu.Unlock()
				if wasBlocked {
					_ = runClientBlockAction("unblock", ip, mac, req.Name)
				}
				writeObsJSON(w, r, map[string]any{"status": "ok", "quota": cp})
				return
			}

			// "save"
			var limitBytes uint64
			if req.LimitMB > 0 {
				calc := req.LimitMB * 1024 * 1024
				if calc > float64(maxQuotaLimitBytes) {
					limitBytes = maxQuotaLimitBytes
				} else {
					limitBytes = uint64(calc)
				}
			}
			var wasBlockedToClear bool
			devQuotaMu.Lock()
			loadDeviceQuotasLocked()
			q, exists := devQuotaCache[key]
			if !exists || q == nil {
				q = &deviceQuotaConfig{
					LastRawRX: rawRX,
					LastRawTX: rawTX,
				}
				devQuotaCache[key] = q
			} else {
				applyQuotaDelta(q, rawRX, rawTX)
			}
			q.IP = ip
			q.MAC = mac
			q.Name = strings.TrimSpace(req.Name)
			q.LimitBytes = limitBytes
			q.Enabled = req.Enabled && limitBytes > 0
			q.Source = "manual"
			q.ProfileID = ""
			q.ProfileName = ""
			q.UpdatedTS = time.Now().Unix()
			if !q.Enabled && q.BlockedByQuota {
				wasBlockedToClear = true
				q.BlockedByQuota = false
			}
			_ = saveDeviceQuotasLocked()
			devQuotaMu.Unlock()
			if wasBlockedToClear {
				_ = runClientBlockAction("unblock", ip, mac, req.Name)
			} else {
				evaluateDeviceQuotas()
			}
			writeObsJSON(w, r, map[string]any{"status": "ok", "quota": findDeviceQuotaCopy(mac, ip)})
			return
		}

		mac := sanitizeMAC(r.URL.Query().Get("mac"))
		ip := strings.TrimSpace(r.URL.Query().Get("ip"))
		evaluateDeviceQuotas()
		q := findDeviceQuotaCopy(mac, ip)
		writeObsJSON(w, r, map[string]any{"status": "ok", "quota": q})
	})
}
