// MAXNET Router OS — daypart_dns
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
	"os/exec"
	"strings"
	"time"
)

const (
	daypartDnsPort       = 5354
	daypartDnsMaxConc    = 48
	daypartAlertCooldown = 180 // seconds per (template, device, domain)
	daypartDnsReplyTTL   = 5   // short TTL so unblocking takes effect almost instantly
)

var daypartWebhookSem = make(chan struct{}, 4)

// daypartCompanionDomains expands popular global & Indian social, video, gaming, and shopping apps (no tiktok).
var daypartCompanionDomains = map[string][]string{
	"instagram.com":  {"cdninstagram.com", "ig.me", "igsonar.com", "instagr.am"},
	"facebook.com":   {"fb.com", "fb.me", "fbcdn.net", "fbsbx.com", "messenger.com", "m.me", "facebook.net", "tfbnw.net"},
	"threads.net":    {"threads.com", "cdninstagram.com"},
	"whatsapp.com":   {"whatsapp.net", "wa.me", "whatsapp.cc"},
	"youtube.com":    {"youtu.be", "googlevideo.com", "ytimg.com", "yt3.ggpht.com", "ggpht.com", "youtube-nocookie.com", "youtubei.googleapis.com", "youtube.googleapis.com"},
	"snapchat.com":   {"snap.com", "sc-cdn.net", "sc-gw.com", "sc-prod.net"},
	"x.com":          {"twitter.com", "twimg.com", "t.co"},
	"twitter.com":    {"x.com", "twimg.com", "t.co"},
	"reddit.com":     {"redd.it", "redditmedia.com", "redditstatic.com"},
	"pinterest.com":  {"pinimg.com", "pin.it"},
	"linkedin.com":   {"licdn.com", "lnkd.in"},
	"sharechat.com":  {"sharechat.in"},
	"joshapp.in":     {"myjosh.in"},
	"telegram.org":   {"t.me", "telegram.me", "telesco.pe"},
	"discord.com":    {"discordapp.com", "discordapp.net", "discord.gg", "discord.media", "discordcdn.com"},
	"quora.com":      {"quoracdn.net"},
	"wechat.com":     {"weixin.qq.com"},
	"netflix.com":    {"nflxvideo.net", "nflximg.net", "nflxext.com", "nflxso.net"},
	"twitch.tv":      {"ttvnw.net", "jtvnw.net"},
	"spotify.com":    {"scdn.co", "spotifycdn.com"},
	"roblox.com":     {"rbxcdn.com"},
	"steampowered.com": {"steamcommunity.com", "steamstatic.com", "steamcontent.com", "steamgames.com"},
	"epicgames.com":  {"fortnite.com", "unrealengine.com"},
	"krafton.com":    {"battlegroundsmobileindia.com", "pubgmobile.com", "pubg.com"},
	"garena.com":     {"freefiremobile.com", "ggblueshark.com"},
	"riotgames.com":  {"playvalorant.com", "leagueoflegends.com"},
	"supercell.com":  {"clashofclans.com", "clashroyale.com", "brawlstars.com"},
	"amazon.in":      {"amazon.com", "media-amazon.com", "ssl-images-amazon.com", "amzn.in", "amzn.to"},
	"flipkart.com":   {"flixcart.com", "fkart.in"},
	"hotstar.com":    {"jiohotstar.com", "jiocinema.com"},
	"primevideo.com": {"aiv-cdn.net", "aiv-delivery.net"},
}

func expandDaypartDomain(td string) []string {
	base := sanitizeDomain(td)
	if base == "" {
		return nil
	}
	set := map[string]struct{}{base: {}}
	for _, ex := range expandBlockDomains(base) {
		b := strings.TrimPrefix(ex, "www.")
		if b != "" {
			set[b] = struct{}{}
		}
	}
	if comps, ok := daypartCompanionDomains[base]; ok {
		for _, c := range comps {
			set[c] = struct{}{}
		}
	}
	return mapKeysSorted(set, 0)
}

// parseDNSQuestion extracts the query name, QTYPE, and end offset of the question section.
func parseDNSQuestion(pkt []byte) (qname string, qtype uint16, qend int, ok bool) {
	if len(pkt) < 12 {
		return "", 0, 0, false
	}
	qdcount := binary.BigEndian.Uint16(pkt[4:6])
	if qdcount == 0 {
		return "", 0, 0, false
	}
	idx := 12
	var labels []string
	for jumps := 0; jumps < 64; jumps++ {
		if idx >= len(pkt) {
			return "", 0, 0, false
		}
		l := int(pkt[idx])
		if l == 0 {
			idx++
			break
		}
		if (l & 0xC0) == 0xC0 {
			// Compression pointer inside question section is invalid for normal queries.
			return "", 0, 0, false
		}
		idx++
		if idx+l > len(pkt) {
			return "", 0, 0, false
		}
		labels = append(labels, strings.ToLower(string(pkt[idx:idx+l])))
		idx += l
	}
	if idx+4 > len(pkt) {
		return "", 0, 0, false
	}
	qtype = binary.BigEndian.Uint16(pkt[idx : idx+2])
	qend = idx + 4
	return strings.Join(labels, "."), qtype, qend, len(labels) > 0
}

// buildDNSBlockedReply crafts a valid NOERROR reply.
// A -> router LAN IPv4 (so HTTP hits :80 block page and HTTPS hits :443 SNI reject immediately).
// AAAA / HTTPS / SVCB / other -> NOERROR empty answer (forces dual-stack clients to use IPv4 sinkhole with zero IPv6 leak).
func buildDNSBlockedReply(req []byte, qend int, qtype uint16, sinkIP net.IP) []byte {
	if qend < 16 || qend > len(req) {
		return nil
	}
	resp := make([]byte, qend, qend+16)
	copy(resp, req[:qend])
	// Preserve TXID, set QR=1, copy RD, set RA=1, RCODE=0 (NOERROR).
	rd := req[2] & 0x01
	resp[2] = 0x80 | rd
	resp[3] = 0x80
	// QDCOUNT=1, ANCOUNT=0/1, NSCOUNT=0, ARCOUNT=0
	binary.BigEndian.PutUint16(resp[4:6], 1)
	binary.BigEndian.PutUint16(resp[6:8], 0)
	binary.BigEndian.PutUint16(resp[8:10], 0)
	binary.BigEndian.PutUint16(resp[10:12], 0)

	if qtype == 1 && sinkIP != nil {
		if ip4 := sinkIP.To4(); ip4 != nil {
			binary.BigEndian.PutUint16(resp[6:8], 1)
			// Name pointer to question QNAME at offset 12 (0xC00C)
			ans := make([]byte, 16)
			ans[0], ans[1] = 0xC0, 0x0C
			binary.BigEndian.PutUint16(ans[2:4], 1)                  // TYPE A
			binary.BigEndian.PutUint16(ans[4:6], 1)                  // CLASS IN
			binary.BigEndian.PutUint32(ans[6:10], daypartDnsReplyTTL) // TTL 5s
			binary.BigEndian.PutUint16(ans[10:12], 4)                // RDLENGTH 4
			copy(ans[12:16], ip4)
			resp = append(resp, ans...)
		}
	}
	return resp
}

// buildDNSServfailReply returns a SERVFAIL DNS response when upstream forwarding fails or times out.
func buildDNSServfailReply(req []byte, qend int) []byte {
	if len(req) < 12 {
		return nil
	}
	end := qend
	if end < 12 || end > len(req) {
		end = 12
	}
	resp := make([]byte, end)
	copy(resp, req[:end])
	rd := req[2] & 0x01
	resp[2] = 0x80 | rd
	resp[3] = 0x82 // RA=1, RCODE=2 (SERVFAIL)
	if end == 12 {
		binary.BigEndian.PutUint16(resp[4:6], 0)
	} else {
		binary.BigEndian.PutUint16(resp[4:6], 1)
	}
	binary.BigEndian.PutUint16(resp[6:8], 0)
	binary.BigEndian.PutUint16(resp[8:10], 0)
	binary.BigEndian.PutUint16(resp[10:12], 0)
	return resp
}

func forwardDNSUDP(pkt []byte) ([]byte, error) {
	c, err := net.DialTimeout("udp", "127.0.0.1:53", 1200*time.Millisecond)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(1800 * time.Millisecond))
	if _, err := c.Write(pkt); err != nil {
		return nil, err
	}
	buf := make([]byte, 4096)
	n, err := c.Read(buf)
	if err != nil {
		return nil, err
	}
	return buf[:n], nil
}

func forwardDNSTCP(pkt []byte) ([]byte, error) {
	c, err := net.DialTimeout("tcp", "127.0.0.1:53", 1200*time.Millisecond)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(2000 * time.Millisecond))
	lenBuf := make([]byte, 2)
	binary.BigEndian.PutUint16(lenBuf, uint16(len(pkt)))
	if _, err := c.Write(lenBuf); err != nil {
		return nil, err
	}
	if _, err := c.Write(pkt); err != nil {
		return nil, err
	}
	if _, err := io.ReadFull(c, lenBuf); err != nil {
		return nil, err
	}
	respLen := int(binary.BigEndian.Uint16(lenBuf))
	if respLen <= 0 || respLen > 65535 {
		return nil, fmt.Errorf("invalid tcp dns response length")
	}
	resp := make([]byte, respLen)
	if _, err := io.ReadFull(c, resp); err != nil {
		return nil, err
	}
	return resp, nil
}

func startDaypartDNSFilter() {
	addr := fmt.Sprintf(":%d", daypartDnsPort)
	dnsSem := make(chan struct{}, daypartDnsMaxConc)
	// UDP listener (bound to LAN/loopback only via source check + backoff on transient errors)
	go func() {
		pc, err := net.ListenPacket("udp", addr)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[DAYPART-DNS] UDP listen failed on %s: %v\n", addr, err)
			return
		}
		defer pc.Close()
		buf := make([]byte, 4096)
		for {
			n, raddr, err := pc.ReadFrom(buf)
			if err != nil {
				if errors.Is(err, net.ErrClosed) {
					return
				}
				time.Sleep(50 * time.Millisecond)
				continue
			}
			srcIP := clientHostOnly(raddr.String())
			if !isLocalLANClientIP(srcIP) && srcIP != "127.0.0.1" && srcIP != "::1" {
				continue
			}
			pkt := make([]byte, n)
			copy(pkt, buf[:n])
			select {
			case dnsSem <- struct{}{}:
				go func(query []byte, peer net.Addr, clientIP string) {
					defer func() { <-dnsSem }()
					reply := handleDaypartDNSQuery(query, clientIP, false)
					if len(reply) > 0 {
						_, _ = pc.WriteTo(reply, peer)
					}
				}(pkt, raddr, srcIP)
			default:
				// Bounded concurrency: shed excess flood queries instead of spawning unbounded goroutines
			}
		}
	}()
	// TCP listener
	go func() {
		ln, err := net.Listen("tcp", addr)
		if err != nil {
			fmt.Fprintf(os.Stderr, "[DAYPART-DNS] TCP listen failed on %s: %v\n", addr, err)
			return
		}
		defer ln.Close()
		for {
			conn, err := ln.Accept()
			if err != nil {
				if errors.Is(err, net.ErrClosed) {
					return
				}
				time.Sleep(50 * time.Millisecond)
				continue
			}
			peerIP := clientHostOnly(conn.RemoteAddr().String())
			if !isLocalLANClientIP(peerIP) && peerIP != "127.0.0.1" && peerIP != "::1" {
				_ = conn.Close()
				continue
			}
			select {
			case dnsSem <- struct{}{}:
				go func(c net.Conn) {
					defer func() { <-dnsSem }()
					defer c.Close()
					connDeadline := time.Now().Add(10 * time.Second)
					srcIP := clientHostOnly(c.RemoteAddr().String())
					lenBuf := make([]byte, 2)
					for qNum := 0; qNum < 32; qNum++ {
						now := time.Now()
						if !now.Before(connDeadline) {
							return
						}
						stepDeadline := now.Add(3 * time.Second)
						if stepDeadline.After(connDeadline) {
							stepDeadline = connDeadline
						}
						_ = c.SetDeadline(stepDeadline)
						if _, err := io.ReadFull(c, lenBuf); err != nil {
							return
						}
						qlen := int(binary.BigEndian.Uint16(lenBuf))
						if qlen < 12 || qlen > 4096 {
							return
						}
						query := make([]byte, qlen)
						if _, err := io.ReadFull(c, query); err != nil {
							return
						}
						reply := handleDaypartDNSQuery(query, srcIP, true)
						if len(reply) > 0 {
							binary.BigEndian.PutUint16(lenBuf, uint16(len(reply)))
							if _, err := c.Write(lenBuf); err != nil {
								return
							}
							if _, err := c.Write(reply); err != nil {
								return
							}
						}
					}
				}(conn)
			default:
				_ = conn.Close()
			}
		}
	}()
}

func handleDaypartDNSQuery(query []byte, srcIP string, isTCP bool) []byte {
	qname, qtype, qend, ok := parseDNSQuestion(query)
	if ok && srcIP != "" && qname != "" {
		cleanDom := sanitizeDomain(qname)
		now := daypartMgr.now()
		daypartMgr.mu.RLock()
		portalSink := daypartMgr.portalDNSModeRLocked(srcIP, cleanDom, now)
		daypartMgr.mu.RUnlock()
		if portalSink {
			sinkIP := net.ParseIP(detectRouterLANIPv4())
			if sinkIP == nil {
				sinkIP = net.ParseIP("10.0.0.1")
			}
			return buildDNSBlockedReply(query, qend, qtype, sinkIP)
		}
		if tpl, devName, dom, blocked := daypartMgr.checkAndRecordDNSBlock(srcIP, qname); blocked {
			sinkIP := net.ParseIP(detectRouterLANIPv4())
			if sinkIP == nil {
				sinkIP = net.ParseIP("10.0.0.1")
			}
			daypartMgr.emitBlockAlertAsync(tpl, devName, srcIP, dom, "DNS")
			return buildDNSBlockedReply(query, qend, qtype, sinkIP)
		}
		daypartMgr.checkAndTriggerDetection(srcIP, qname, "dns")
	}
	var resp []byte
	var err error
	if isTCP {
		resp, err = forwardDNSTCP(query)
	} else {
		resp, err = forwardDNSUDP(query)
	}
	if err != nil {
		return buildDNSServfailReply(query, qend)
	}
	return resp
}

// emitBlockAlertAsync dispatches a rate-limited MAXNET system alert & webhook event trigger.
func (m *daypartManager) emitBlockAlertAsync(tpl daypartTemplate, devName, srcIP, dom, proto string) {
	if dom == "" {
		return
	}
	nowS := m.now().Unix()
	key := tpl.ID + "|" + devName + "|" + srcIP + "|" + dom
	m.alertMu.Lock()
	if m.alertCooldowns == nil {
		m.alertCooldowns = make(map[string]int64)
	}
	if last, ok := m.alertCooldowns[key]; ok && nowS-last < daypartAlertCooldown {
		m.alertMu.Unlock()
		return
	}
	if len(m.alertCooldowns) > 512 {
		for k, ts := range m.alertCooldowns {
			if nowS-ts >= daypartAlertCooldown {
				delete(m.alertCooldowns, k)
			}
		}
	}
	m.alertCooldowns[key] = nowS
	m.alertMu.Unlock()

	if m.alertDispatchFn != nil {
		go m.alertDispatchFn(tpl, devName, srcIP, dom, proto)
		return
	}
	select {
	case daypartWebhookSem <- struct{}{}:
	default:
		return
	}
	go func() {
		defer func() { <-daypartWebhookSem }()
		who := strings.TrimSpace(devName)
		if who == "" {
			who = srcIP
		}
		sched := formatTemplateSchedule(tpl)
		msg := fmt.Sprintf("%s tried to open %s during '%s' limit.", who, dom, tpl.Name)
		reason := fmt.Sprintf("Blocked by Day Parting Limit rule '%s' (%s)", tpl.Name, sched)
		proof := fmt.Sprintf("Device: %s (%s)\nWebsite: %s\nProtocol: %s | Rule: %s\nSchedule: %s\nMessage: %s",
			who, srcIP, dom, proto, tpl.Name, sched, tpl.CustomMessage)
		payload, err := json.Marshal(map[string]string{
			"title":      fmt.Sprintf("Blocked Site: %s (%s)", dom, who),
			"message":    msg,
			"reason":     reason,
			"proof":      proof,
			"level":      "warning",
			"event_type": "daypart_blocked",
		})
		if err != nil {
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
