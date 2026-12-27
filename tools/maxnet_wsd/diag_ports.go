// MAXNET Router OS — diag_ports
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var diagPortServiceMap = map[int]string{
	20: "FTP-Data", 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP",
	53: "DNS", 67: "DHCP", 68: "DHCP", 69: "TFTP", 80: "HTTP",
	110: "POP3", 119: "NNTP", 123: "NTP", 135: "RPC",
	137: "NetBIOS", 138: "NetBIOS", 139: "NetBIOS", 143: "IMAP",
	161: "SNMP", 162: "SNMP", 389: "LDAP", 443: "HTTPS", 445: "SMB",
	465: "SMTPS", 514: "Syslog", 587: "Submission", 636: "LDAPS",
	853: "DoT", 873: "Rsync", 993: "IMAPS", 995: "POP3S",
	1080: "SOCKS", 1194: "OpenVPN", 1433: "MSSQL", 1521: "Oracle",
	1723: "PPTP", 1883: "MQTT", 2049: "NFS", 2082: "cPanel", 2083: "cPanel",
	2086: "WHM", 2087: "WHM", 2181: "Zookeeper", 3000: "NodeJS",
	3128: "Squid", 3306: "MySQL", 3389: "RDP", 4369: "Erlang",
	5000: "UPnP", 5060: "SIP", 5173: "Vite", 5222: "XMPP",
	5432: "PostgreSQL", 5555: "ADB", 5672: "RabbitMQ", 5900: "VNC",
	6379: "Redis", 6443: "K8s API", 6667: "IRC", 7000: "Cassandra",
	7001: "Cassandra", 7681: "TTYD Terminal", 8000: "HTTP-Alt",
	8008: "HTTP-Alt", 8080: "HTTP-Alt", 8081: "HTTP-Alt", 8443: "HTTPS-Alt",
	8888: "Admin-Alt", 9000: "Portainer", 9090: "Prometheus",
	9092: "Kafka", 9200: "Elastic", 9418: "Git", 9999: "Webmin",
	10000: "Webmin", 27017: "MongoDB", 27018: "MongoDB",
	50000: "SAP", 51820: "WireGuard",
}

type diagPortResult struct {
	Port    int    `json:"port"`
	Service string `json:"service"`
	Status  string `json:"status"`
}

func diagServiceName(port int) string {
	if s, ok := diagPortServiceMap[port]; ok {
		return s
	}
	return "TCP"
}

func isPrivateOrLoopbackIP(ip net.IP) bool {
	if ip == nil {
		return false
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() {
		return true
	}
	return false
}

func parseDiagPortBatch(portsArg, startArg, endArg string) (ports []int, rangeStart, rangeEnd int, err error) {
	if strings.TrimSpace(portsArg) != "" {
		seen := make(map[int]bool)
		for _, tok := range strings.FieldsFunc(portsArg, func(r rune) bool {
			return r == ',' || r == ' ' || r == '\t' || r == '\n'
		}) {
			p, perr := strconv.Atoi(strings.TrimSpace(tok))
			if perr != nil || p < 1 || p > 65535 || seen[p] {
				continue
			}
			seen[p] = true
			ports = append(ports, p)
			if len(ports) >= 2048 {
				break
			}
		}
		if len(ports) == 0 {
			return nil, 0, 0, fmt.Errorf("no valid ports specified")
		}
		sort.Ints(ports)
		return ports, ports[0], ports[len(ports)-1], nil
	}

	s, _ := strconv.Atoi(strings.TrimSpace(startArg))
	e, _ := strconv.Atoi(strings.TrimSpace(endArg))
	if s < 1 {
		s = 1
	}
	if e < s {
		e = s
	}
	if e > 65535 {
		e = 65535
	}
	if e-s+1 > 2048 {
		e = s + 2047
	}
	ports = make([]int, 0, e-s+1)
	for p := s; p <= e; p++ {
		ports = append(ports, p)
	}
	return ports, s, e, nil
}

var diagPortScanSem = make(chan struct{}, 2)

func scanTCPPortsBatch(ctx context.Context, resolvedIP net.IP, ports []int, timeout time.Duration, workers int) []diagPortResult {
	if len(ports) == 0 {
		return []diagPortResult{}
	}
	select {
	case diagPortScanSem <- struct{}{}:
		defer func() { <-diagPortScanSem }()
	case <-ctx.Done():
		return []diagPortResult{}
	}
	if workers < 1 {
		workers = 16
	}
	if workers > 96 {
		workers = 96
	}
	if workers > len(ports) {
		workers = len(ports)
	}
	jobs := make(chan int, workers*2)
	var mu sync.Mutex
	open := []diagPortResult{}
	ipStr := resolvedIP.String()
	dialer := &net.Dialer{Timeout: timeout}

	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for p := range jobs {
				if ctx.Err() != nil {
					return
				}
				addr := net.JoinHostPort(ipStr, strconv.Itoa(p))
				conn, err := dialer.DialContext(ctx, "tcp", addr)
				if err == nil {
					_ = conn.Close()
					mu.Lock()
					open = append(open, diagPortResult{
						Port:    p,
						Service: diagServiceName(p),
						Status:  "open",
					})
					mu.Unlock()
				}
			}
		}()
	}

	for _, p := range ports {
		select {
		case <-ctx.Done():
			close(jobs)
			wg.Wait()
			sort.Slice(open, func(i, j int) bool { return open[i].Port < open[j].Port })
			return open
		case jobs <- p:
		}
	}
	close(jobs)
	wg.Wait()
	sort.Slice(open, func(i, j int) bool { return open[i].Port < open[j].Port })
	if open == nil {
		return []diagPortResult{}
	}
	return open
}

func registerDiagRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	mux.HandleFunc("/api/diag/ports", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		q := r.URL.Query()
		target := strings.TrimSpace(q.Get("target"))
		if target == "" || strings.HasPrefix(target, "-") || len(target) > 253 {
			writeObsJSON(w, r, map[string]any{"status": "error", "message": "Invalid target host or IP"})
			return
		}
		ports, rStart, rEnd, err := parseDiagPortBatch(q.Get("ports"), q.Get("start"), q.Get("end"))
		if err != nil {
			writeObsJSON(w, r, map[string]any{"status": "error", "message": err.Error()})
			return
		}
		preferV6 := strings.EqualFold(q.Get("ipv6"), "true")

		var resolvedIP net.IP
		if ip := net.ParseIP(target); ip != nil {
			resolvedIP = ip
		} else {
			resCtx, cancel := context.WithTimeout(r.Context(), 2500*time.Millisecond)
			ips, rerr := net.DefaultResolver.LookupIPAddr(resCtx, target)
			cancel()
			if rerr != nil || len(ips) == 0 {
				writeObsJSON(w, r, map[string]any{"status": "error", "message": "Could not resolve target host"})
				return
			}
			for _, candidate := range ips {
				if preferV6 && candidate.IP.To4() == nil {
					resolvedIP = candidate.IP
					break
				}
				if !preferV6 && candidate.IP.To4() != nil {
					resolvedIP = candidate.IP
					break
				}
			}
			if resolvedIP == nil {
				resolvedIP = ips[0].IP
			}
		}

		isLocal := isPrivateOrLoopbackIP(resolvedIP)
		timeoutMs, _ := strconv.Atoi(strings.TrimSpace(q.Get("timeout_ms")))
		if timeoutMs <= 0 {
			if isLocal {
				timeoutMs = 240
			} else {
				timeoutMs = 450
			}
		}
		if timeoutMs < 80 {
			timeoutMs = 80
		} else if timeoutMs > 2000 {
			timeoutMs = 2000
		}
		workers := 64
		if isLocal {
			workers = 96
		}
		openPorts := scanTCPPortsBatch(r.Context(), resolvedIP, ports, time.Duration(timeoutMs)*time.Millisecond, workers)
		closedCnt := len(ports) - len(openPorts)
		if closedCnt < 0 {
			closedCnt = 0
		}
		writeObsJSON(w, r, map[string]any{
			"status":        "ok",
			"target":        target,
			"resolved_ip":   resolvedIP.String(),
			"start":         rStart,
			"end":           rEnd,
			"scanned_count": len(ports),
			"open_ports":    openPorts,
			"closed_count":  closedCnt,
		})
	})
}
