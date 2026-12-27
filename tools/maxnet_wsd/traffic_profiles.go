// MAXNET Router OS — traffic_profiles
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"fmt"
	"math"
	"net"
	"strings"
	"sync"
	"time"
)

const trafficBwNftTable = "maxnet_bw"

var (
	trafficBwMu      sync.Mutex
	trafficBwLastSig string
)

func hasProfileAnyLimit(t daypartTemplate) bool {
	return t.BlockInternet ||
		t.BlockRandomMAC ||
		len(t.Domains) > 0 ||
		t.DownMbps > 0 ||
		t.UpMbps > 0 ||
		t.DataLimitMB > 0 ||
		t.AuthEnabled ||
		t.GreetingEnabled ||
		(t.DetectionEnabled && len(t.DetectionDomains) > 0)
}

func seedTrafficRuleProfiles(nowTS int64) []daypartTemplate {
	return []daypartTemplate{
		{
			ID:            "dpt_profile_block_all",
			Name:          "Full Internet Block",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains:       []string{},
			Devices:       []daypartDevice{},
			BlockInternet: true,
			BlockHTTPS:    boolPtr(true),
			Locked:        false,
			CustomMessage: "Internet is paused by Admin.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_social_block",
			Name:          "Social Media Block",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains: []string{
				"bereal.com", "bsky.app", "cdninstagram.com", "chingari.io", "clubhouse.com",
				"discord.com", "discord.gg", "discord.media", "discordapp.com", "discordapp.net",
				"facebook.com", "facebook.net", "fb.com", "fb.me", "fbcdn.net", "fbsbx.com",
				"ig.me", "instagr.am", "instagram.com", "kooapp.com",
				"lemon8-app.com", "licdn.com", "likee.video", "line.me", "linkedin.com", "lnkd.in",
				"m.me", "mastodon.social", "messenger.com", "mojapp.in", "myjosh.in",
				"pin.it", "pinimg.com", "pinterest.com", "quora.com", "quoracdn.net",
				"redd.it", "reddit.com", "redditmedia.com", "redditstatic.com", "roposo.com",
				"sc-cdn.net", "sharechat.com", "sharechat.in", "signal.art", "signal.org",
				"snap.com", "snapchat.com", "t.co", "t.me", "telegram.me", "telegram.org", "telesco.pe",
				"tfbnw.net", "threads.com", "threads.net", "triller.co", "tumblr.com", "twimg.com",
				"twitter.com", "vk.com", "wa.me", "wechat.com", "weibo.com", "weixin.qq.com",
				"whatsapp.com", "whatsapp.net", "x.com",
			},
			Devices:       []daypartDevice{},
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Social media apps are paused by Admin.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_games_block",
			Name:          "All Games Block",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains: []string{
				"battle.net", "battlegroundsmobileindia.com", "blizzard.com", "brawlstars.com",
				"callofduty.com", "chess.com", "clashofclans.com", "clashroyale.com", "crazygames.com",
				"discord.com", "discord.gg", "discordapp.com", "ea.com", "epicgames.com",
				"fortnite.com", "freefiremobile.com", "garena.com", "genshinimpact.com", "ggblueshark.com",
				"hoyoverse.com", "itch.io", "krafton.com", "leagueoflegends.com", "lichess.org",
				"ludoking.com", "mihoyo.com", "minecraft.net", "miniclip.com",
				"nintendo.com", "origin.com", "playstation.com", "playvalorant.com", "poki.com",
				"pubg.com", "pubgmobile.com", "rbxcdn.com", "riotgames.com", "roblox.com",
				"rockstargames.com", "steamcontent.com", "steamcommunity.com", "steampowered.com",
				"steamgames.com", "steamstatic.com", "supercell.com", "twitch.tv", "ubisoft.com",
				"unrealengine.com", "xbox.com", "y8.com",
			},
			Devices:       []daypartDevice{},
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Gaming apps and websites are paused by Admin.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_shopping_block",
			Name:          "Shopping Block",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains: []string{
				"adidas.co.in", "ajio.com", "aliexpress.com", "amazon.com", "amazon.in", "amzn.in", "amzn.to",
				"bewakoof.com", "bigbasket.com", "blinkit.com", "croma.com", "decathlon.in",
				"ebay.com", "etsy.com", "firstcry.com", "fkart.in", "flipkart.com", "flixcart.com",
				"hm.com", "jiomart.com", "lenskart.com", "media-amazon.com", "meesho.com", "myntra.com",
				"nike.com", "nykaa.com", "nykaafashion.com", "olx.in", "puma.com", "purplle.com",
				"quikr.com", "reliancedigital.in", "savana.com", "shein.com", "shopclues.com",
				"snapdeal.com", "ssl-images-amazon.com", "swiggy.com", "target.com", "tatacliq.com",
				"temu.com", "urbanic.com", "vijaysales.com", "walmart.com", "zara.com", "zeptonow.com", "zomato.com",
			},
			Devices:       []daypartDevice{},
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Shopping websites are paused by Admin.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_video_block",
			Name:          "Video & OTT Streaming Block",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains: []string{
				"aha.video", "aiv-cdn.net", "aiv-delivery.net", "altbalaji.com", "crunchyroll.com",
				"dailymotion.com", "disneyplus.com", "ggpht.com", "googlevideo.com", "hoichoi.tv",
				"hotstar.com", "hulu.com", "jiocinema.com", "jiohotstar.com", "jtvnw.net", "kick.com",
				"max.com", "mxplayer.in", "netflix.com", "nflxext.com", "nflximg.net", "nflxso.net",
				"nflxvideo.net", "paramountplus.com", "peacocktv.com", "primevideo.com", "rumble.com",
				"sonyliv.com", "sunnxt.com", "ttvnw.net", "twitch.tv", "vimeo.com", "voot.com",
				"youtu.be", "youtube-nocookie.com", "youtube.com", "youtube.googleapis.com",
				"youtubei.googleapis.com", "yt3.ggpht.com", "ytimg.com", "zee5.com",
			},
			Devices:       []daypartDevice{},
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Video & OTT streaming is paused by Admin.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:             "dpt_profile_random_mac",
			Name:           "Block Invalid / Random MAC",
			Enabled:        false,
			Mode:           "block_window",
			Days:           []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:         true,
			StartTime:      "00:00",
			EndTime:        "23:59",
			Domains:        []string{},
			Devices:        []daypartDevice{},
			BlockInternet:  true,
			BlockRandomMAC: true,
			BlockHTTPS:     boolPtr(true),
			CustomMessage:  "Private or Random MAC address is blocked. Turn off Randomized MAC in Wi-Fi settings and reconnect.",
			CreatedTS:      nowTS,
			UpdatedTS:      nowTS,
		},
		{
			ID:                   "dpt_profile_detect_alert",
			Name:                 "Site Detection Guard",
			Enabled:              false,
			Mode:                 "block_window",
			Days:                 []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:               true,
			StartTime:            "00:00",
			EndTime:              "23:59",
			Domains:              []string{},
			Devices:              []daypartDevice{},
			BlockHTTPS:           boolPtr(true),
			DetectionEnabled:     true,
			DetectionDomains:     []string{"example.com"},
			DetectionAction:      "block_internet",
			DetectionDurationMin: 30,
			CustomMessage:        "Access paused for 30 minutes after visiting a flagged website.",
			CreatedTS:            nowTS,
			UpdatedTS:            nowTS,
		},
		{
			ID:            "dpt_profile_bedtime",
			Name:          "Bedtime Block (11 PM–6 AM)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        false,
			StartTime:     "23:00",
			EndTime:       "06:00",
			Domains:       []string{},
			Devices:       []daypartDevice{},
			BlockInternet: true,
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Bedtime! Internet reopens at 6:00 AM.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_guest",
			Name:          "Guest Wi-Fi (5 Mbps · 2 GB)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains:       []string{},
			Devices:       []daypartDevice{},
			DownMbps:      5,
			UpMbps:        2,
			DataLimitMB:   2048,
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Guest data limit reached.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_kids",
			Name:          "Kids Safe (10 Mbps · 1 GB)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        false,
			StartTime:     "22:00",
			EndTime:       "06:00",
			Domains:       []string{"facebook.com", "instagram.com", "netflix.com", "reddit.com", "roblox.com", "snapchat.com", "youtube.com"},
			Devices:       []daypartDevice{},
			DownMbps:      10,
			UpMbps:        4,
			DataLimitMB:   1024,
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Kids Safe rule active right now.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_study",
			Name:          "Study Mode (8 Mbps)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5},
			AllDay:        false,
			StartTime:     "16:00",
			EndTime:       "19:00",
			Domains:       []string{"epicgames.com", "facebook.com", "instagram.com", "netflix.com", "reddit.com", "roblox.com", "snapchat.com", "youtube.com"},
			Devices:       []daypartDevice{},
			DownMbps:      8,
			UpMbps:        3,
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Study Mode active. Distractions are paused.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_work",
			Name:          "Work Focus (20 Mbps)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5},
			AllDay:        false,
			StartTime:     "09:00",
			EndTime:       "18:00",
			Domains:       []string{"epicgames.com", "instagram.com", "netflix.com", "roblox.com", "youtube.com"},
			Devices:       []daypartDevice{},
			DownMbps:      20,
			UpMbps:        10,
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Work Focus active. Entertainment sites are paused.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_slow",
			Name:          "Slow Mode (2 Mbps)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains:       []string{},
			Devices:       []daypartDevice{},
			DownMbps:      2,
			UpMbps:        1,
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Speed limit active.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
		{
			ID:            "dpt_profile_media_cap",
			Name:          "Video & Gaming Limit (6 Mbps · 3 GB)",
			Enabled:       false,
			Mode:          "block_window",
			Days:          []int{1, 2, 3, 4, 5, 6, 7},
			AllDay:        true,
			StartTime:     "00:00",
			EndTime:       "23:59",
			Domains:       []string{"epicgames.com", "hotstar.com", "jiocinema.com", "krafton.com", "netflix.com", "roblox.com", "steampowered.com", "youtube.com"},
			Devices:       []daypartDevice{},
			DownMbps:      6,
			UpMbps:        2,
			DataLimitMB:   3072,
			BlockHTTPS:    boolPtr(true),
			CustomMessage: "Video & gaming sites are paused.",
			CreatedTS:     nowTS,
			UpdatedTS:     nowTS,
		},
	}
}

func isProfileCapActiveAt(masterEnabled bool, t daypartTemplate, now time.Time) bool {
	if !masterEnabled || !t.Enabled || len(t.Devices) == 0 {
		return false
	}
	if t.Mode == "allow_window" {
		return true
	}
	return isWindowMatch(t, now)
}

func isWindowMatch(t daypartTemplate, now time.Time) bool {
	if t.AllDay {
		return true
	}
	if len(t.Days) > 0 {
		isoDay := int(now.Weekday())
		if isoDay == 0 {
			isoDay = 7
		}
		ok := false
		for _, d := range t.Days {
			if d == isoDay {
				ok = true
				break
			}
		}
		if !ok {
			return false
		}
	}
	st, ok1 := parseHHMMMinutes(t.StartTime)
	et, ok2 := parseHHMMMinutes(t.EndTime)
	if !ok1 || !ok2 || st == et {
		return true
	}
	cur := now.Hour()*60 + now.Minute()
	if st < et {
		return cur >= st && cur < et
	}
	return cur >= st || cur < et
}

func mbpsToNftRate(mbps float64) (kbytesPerSec int, burstKB int) {
	if mbps <= 0 {
		return 0, 0
	}
	kbytesPerSec = int(math.Round(mbps * 125.0)) // 1 Mbps = 125 KB/s
	if kbytesPerSec < 16 {
		kbytesPerSec = 16
	}
	burstKB = kbytesPerSec / 4
	if burstKB < 32 {
		burstKB = 32
	}
	if burstKB > 1024 {
		burstKB = 1024
	}
	return kbytesPerSec, burstKB
}

type effectiveDevCap struct {
	IP          string
	MAC         string
	Name        string
	DownMbps    float64
	UpMbps      float64
	DataLimitMB float64
	ProfileID   string
	ProfileName string
	V6Srcs      []string
}

func (m *daypartManager) collectEffectiveProfileCaps(now time.Time) map[string]*effectiveDevCap {
	m.mu.RLock()
	defer m.mu.RUnlock()
	out := make(map[string]*effectiveDevCap)
	if !m.cfg.Enabled {
		return out
	}
	for _, t := range m.cfg.Templates {
		if t.DownMbps <= 0 && t.UpMbps <= 0 && t.DataLimitMB <= 0 {
			continue
		}
		if !isProfileCapActiveAt(m.cfg.Enabled, t, now) {
			continue
		}
		for _, dev := range t.Devices {
			if dev.Disabled {
				continue
			}
			mac := sanitizeMAC(dev.MAC)
			ip4 := ""
			if mac != "" && m.macToIP[mac] != "" {
				ip4 = m.macToIP[mac]
			} else if p := net.ParseIP(dev.IP); p != nil && p.To4() != nil {
				ip4 = p.To4().String()
			}
			key := ""
			if mac != "" {
				key = "mac:" + mac
			} else if ip4 != "" {
				key = "ip:" + ip4
			}
			if key == "" {
				continue
			}
			if ip4 != "" && isRouterSelfIPOrMAC(ip4, mac) {
				continue
			}
			capEntry, ok := out[key]
			if !ok {
				capEntry = &effectiveDevCap{IP: ip4, MAC: mac, Name: dev.Name}
				if mac != "" && len(m.macToIP6[mac]) > 0 {
					capEntry.V6Srcs = append([]string(nil), m.macToIP6[mac]...)
				}
				out[key] = capEntry
			} else if capEntry.IP == "" && ip4 != "" {
				capEntry.IP = ip4
			}
			// Pick strictest (smallest positive) limit when multiple profiles overlap.
			if t.DownMbps > 0 && (capEntry.DownMbps == 0 || t.DownMbps < capEntry.DownMbps) {
				capEntry.DownMbps = t.DownMbps
			}
			if t.UpMbps > 0 && (capEntry.UpMbps == 0 || t.UpMbps < capEntry.UpMbps) {
				capEntry.UpMbps = t.UpMbps
			}
			if t.DataLimitMB > 0 && (capEntry.DataLimitMB == 0 || t.DataLimitMB < capEntry.DataLimitMB) {
				capEntry.DataLimitMB = t.DataLimitMB
				capEntry.ProfileID = t.ID
				capEntry.ProfileName = t.Name
			}
		}
	}
	return out
}

func (m *daypartManager) buildBandwidthNftScript(caps map[string]*effectiveDevCap) (string, int) {
	lan := m.lanDev()
	var sb strings.Builder
	sb.WriteString("add table inet " + trafficBwNftTable + "\n")
	sb.WriteString("flush table inet " + trafficBwNftTable + "\n")
	sb.WriteString(fmt.Sprintf("add chain inet %s forward { type filter hook forward priority filter - 6; policy accept; }\n", trafficBwNftTable))
	ruleCount := 0
	for _, c := range caps {
		if c.DownMbps <= 0 && c.UpMbps <= 0 {
			continue
		}
		dlKB, dlBurst := mbpsToNftRate(c.DownMbps)
		ulKB, ulBurst := mbpsToNftRate(c.UpMbps)
		if c.IP != "" {
			if dlKB > 0 {
				sb.WriteString(fmt.Sprintf("add rule inet %s forward oifname \"%s\" ip daddr %s ct mark set ct mark | 0x10000000\n", trafficBwNftTable, lan, c.IP))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward oifname \"%s\" ip daddr %s limit rate over %d kbytes/second burst %d kbytes drop\n", trafficBwNftTable, lan, c.IP, dlKB, dlBurst))
				ruleCount++
			}
			if ulKB > 0 {
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s ct mark set ct mark | 0x10000000\n", trafficBwNftTable, lan, c.IP))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip saddr %s limit rate over %d kbytes/second burst %d kbytes drop\n", trafficBwNftTable, lan, c.IP, ulKB, ulBurst))
				ruleCount++
			}
		}
		if len(c.V6Srcs) > 0 {
			v6List := strings.Join(c.V6Srcs, ", ")
			if dlKB > 0 {
				sb.WriteString(fmt.Sprintf("add rule inet %s forward oifname \"%s\" ip6 daddr { %s } ct mark set ct mark | 0x10000000\n", trafficBwNftTable, lan, v6List))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward oifname \"%s\" ip6 daddr { %s } limit rate over %d kbytes/second burst %d kbytes drop\n", trafficBwNftTable, lan, v6List, dlKB, dlBurst))
				ruleCount++
			}
			if ulKB > 0 {
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } ct mark set ct mark | 0x10000000\n", trafficBwNftTable, lan, v6List))
				sb.WriteString(fmt.Sprintf("add rule inet %s forward iifname \"%s\" ip6 saddr { %s } limit rate over %d kbytes/second burst %d kbytes drop\n", trafficBwNftTable, lan, v6List, ulKB, ulBurst))
				ruleCount++
			}
		}
	}
	if ruleCount == 0 {
		return "", 0
	}
	return sb.String(), ruleCount
}

func (m *daypartManager) syncTrafficProfileEnforcement(forceDelete bool) {
	caps := m.collectEffectiveProfileCaps(m.now())

	// 1. Sync kernel nftables bandwidth limits
	script, cnt := m.buildBandwidthNftScript(caps)
	trafficBwMu.Lock()
	if cnt == 0 {
		if trafficBwLastSig != "" || forceDelete {
			_, _ = m.execNft([]string{"delete", "table", "inet", trafficBwNftTable}, "")
			trafficBwLastSig = ""
		}
	} else if script != trafficBwLastSig || forceDelete {
		m.ensureFw4FlowGuard()
		if _, err := m.execNft([]string{"-f", "-"}, script); err == nil {
			trafficBwLastSig = script
		} else {
			trafficBwLastSig = ""
		}
	}
	trafficBwMu.Unlock()

	// 2. Sync profile-based Data Limits into deviceQuotaCache (never clobber manual Device Manager overrides)
	snap := readTrafficStatsSnapshot()
	type pendingOp struct {
		action string
		ip     string
		mac    string
		name   string
	}
	var ops []pendingOp
	changed := false
	nowTS := time.Now().Unix()

	devQuotaMu.Lock()
	loadDeviceQuotasLocked()
	// Apply or update profile-managed quotas
	for key, c := range caps {
		if c.DataLimitMB <= 0 {
			continue
		}
		limBytes := uint64(c.DataLimitMB * 1024 * 1024)
		if limBytes > maxQuotaLimitBytes {
			limBytes = maxQuotaLimitBytes
		}
		q, exists := devQuotaCache[key]
		if exists && q != nil && q.Source == "manual" {
			continue
		}
		rawRX, rawTX, _ := lookupRawBytes(snap, c.MAC, c.IP)
		if !exists || q == nil {
			devQuotaCache[key] = &deviceQuotaConfig{
				Enabled:     true,
				LimitBytes:  limBytes,
				LastRawRX:   rawRX,
				LastRawTX:   rawTX,
				IP:          c.IP,
				MAC:         c.MAC,
				Name:        c.Name,
				Source:      "profile",
				ProfileID:   c.ProfileID,
				ProfileName: c.ProfileName,
				UpdatedTS:   nowTS,
			}
			changed = true
		} else if q.LimitBytes != limBytes || !q.Enabled || q.ProfileID != c.ProfileID || q.IP != c.IP {
			q.Enabled = true
			q.LimitBytes = limBytes
			q.Source = "profile"
			q.ProfileID = c.ProfileID
			q.ProfileName = c.ProfileName
			if c.IP != "" {
				q.IP = c.IP
			}
			if c.Name != "" {
				q.Name = c.Name
			}
			q.UpdatedTS = nowTS
			changed = true
		}
	}
	// Remove profile-managed quotas no longer backed by an active profile
	for key, q := range devQuotaCache {
		if q == nil || q.Source != "profile" {
			continue
		}
		c, stillActive := caps[key]
		if !stillActive || c.DataLimitMB <= 0 {
			if q.BlockedByQuota {
				ops = append(ops, pendingOp{action: "unblock", ip: q.IP, mac: q.MAC, name: q.Name})
			}
			delete(devQuotaCache, key)
			changed = true
		}
	}
	if changed {
		_ = saveDeviceQuotasLocked()
	}
	devQuotaMu.Unlock()

	for _, op := range ops {
		_ = runClientBlockAction(op.action, op.ip, op.mac, op.name)
	}
}
