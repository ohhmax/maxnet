// MAXNET Router OS — observatory
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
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
	"syscall"
	"time"
)

const (
	obsModeFlagFile     = "/tmp/maxnet_obs.mode"
	obsDnsLogPath       = "/tmp/maxnet_dns.log"
	obsDnsMaxBytes      = 512 * 1024 // 512KB RAM-only cap
	obsHistoryCachePath = "/tmp/maxnet_obs_history.json"
	obsMaxIPDomain      = 4096
	obsMaxLiveConns     = 120
	obsMaxDevDomains    = 80
	obsMaxDomainsGlobal = 400
	obsMaxDnsQueries    = 250
	obsMaxBlockedHist   = 150
	obsMaxWeekHist          = 168 // 7 days * 24 hourly buckets
	obsPollInterval         = 3 * time.Second
	obsDnsDropinConfName    = "99-maxnet-obs.conf"
	obsDnsDropinContent     = "log-queries=extra\n"
	obsDnsDropinRemoveGrace = 60 * time.Second
	obsDnsDropinMinCooldown = 60 * time.Second
	obsLeaseDefaultSec      = 120
)

// ==================== DATA TYPES ====================

type obsDomainMeta struct {
	Domain  string
	AppKey  string
	AppName string
	TS      int64
}

type obsAppRule struct {
	Key     string
	Name    string
	Suffix  []string
	Contain []string
}

var obsAppRules = []obsAppRule{
	{Key: "youtube", Name: "YouTube", Suffix: []string{"youtube.com", "youtu.be", "googlevideo.com", "ytimg.com", "youtubei.googleapis.com"}},
	{Key: "instagram", Name: "Instagram", Suffix: []string{"instagram.com", "cdninstagram.com"}},
	{Key: "whatsapp", Name: "WhatsApp", Suffix: []string{"whatsapp.com", "whatsapp.net"}},
	{Key: "facebook", Name: "Facebook", Suffix: []string{"facebook.com", "fbcdn.net", "fbsbx.com", "facebook.net", "messenger.com"}},
	{Key: "google", Name: "Google", Suffix: []string{"google.com", "google.co.in", "googleapis.com", "gstatic.com", "googleusercontent.com", "1e100.net", "ggpht.com"}},
	{Key: "netflix", Name: "Netflix", Suffix: []string{"netflix.com", "nflxvideo.net", "nflximg.net", "nflxext.com", "nflxso.net"}},
	{Key: "primevideo", Name: "Prime Video", Suffix: []string{"primevideo.com", "aiv-cdn.net", "aiv-delivery.net"}},
	{Key: "hotstar", Name: "Hotstar", Suffix: []string{"hotstar.com", "hstar.in", "jiocinema.com", "akamaized.net"}},
	{Key: "telegram", Name: "Telegram", Suffix: []string{"telegram.org", "t.me", "telesco.pe", "tdesktop.com"}},
	{Key: "apple", Name: "Apple", Suffix: []string{"apple.com", "icloud.com", "mzstatic.com", "aaplimg.com", "apple-dns.net"}},
	{Key: "microsoft", Name: "Microsoft", Suffix: []string{"microsoft.com", "msftconnecttest.com", "live.com", "office.com", "bing.com", "windows.com", "windowsupdate.com", "azure.com", "microsoftonline.com"}},
	{Key: "amazon", Name: "Amazon", Suffix: []string{"amazon.com", "amazon.in", "amazonaws.com", "media-amazon.com", "ssl-images-amazon.com"}},
	{Key: "cloudflare", Name: "Cloudflare", Suffix: []string{"cloudflare.com", "cloudflare.net", "cloudflare-dns.com", "trycloudflare.com", "workers.dev"}},
	{Key: "github", Name: "GitHub", Suffix: []string{"github.com", "githubusercontent.com", "githubassets.com", "github.io"}},
	{Key: "openai", Name: "ChatGPT", Suffix: []string{"openai.com", "chatgpt.com", "oaistatic.com", "oaiusercontent.com"}},
	{Key: "anthropic", Name: "Claude", Suffix: []string{"anthropic.com", "claude.ai"}},
	{Key: "steam", Name: "Steam", Suffix: []string{"steampowered.com", "steamcommunity.com", "steamstatic.com", "steamcontent.com"}},
	{Key: "discord", Name: "Discord", Suffix: []string{"discord.com", "discordapp.com", "discordapp.net", "discord.gg"}},
	{Key: "twitter", Name: "X", Suffix: []string{"twitter.com", "x.com", "twimg.com", "t.co"}},
	{Key: "reddit", Name: "Reddit", Suffix: []string{"reddit.com", "redd.it", "redditstatic.com", "redditmedia.com"}},
	{Key: "spotify", Name: "Spotify", Suffix: []string{"spotify.com", "scdn.co", "spotifycdn.com"}},
	{Key: "snapchat", Name: "Snapchat", Suffix: []string{"snapchat.com", "sc-cdn.net", "snapkit.com"}},
	{Key: "linkedin", Name: "LinkedIn", Suffix: []string{"linkedin.com", "licdn.com"}},
	{Key: "tiktok", Name: "TikTok", Suffix: []string{"tiktok.com", "tiktokcdn.com", "byteoversea.com"}},
	{Key: "tuya", Name: "Tuya", Suffix: []string{"tuyain.com", "tuyaus.com", "tuyaeu.com", "tuyacn.com", "tuya.com"}},
	{Key: "hikvision", Name: "Hikvision", Suffix: []string{"hik-connect.com", "ezvizlife.com", "hikvision.com"}},
	{Key: "jio", Name: "Jio", Suffix: []string{"jio.com", "jio.in", "myjio.com"}},
	{Key: "airtel", Name: "Airtel", Suffix: []string{"airtel.in", "airtel.com"}},
	{Key: "flipkart", Name: "Flipkart", Suffix: []string{"flipkart.com", "flixcart.com"}},
	{Key: "paytm", Name: "Paytm", Suffix: []string{"paytm.com", "paytmbank.com"}},
	{Key: "grammarly", Name: "Grammarly", Suffix: []string{"grammarly.com", "grammarly.io"}},
	{Key: "zoom", Name: "Zoom", Suffix: []string{"zoom.us", "zoom.com"}},
	{Key: "twitch", Name: "Twitch", Suffix: []string{"twitch.tv", "ttvnw.net"}},
	{Key: "pinterest", Name: "Pinterest", Suffix: []string{"pinterest.com", "pinimg.com"}},
	{Key: "adobe", Name: "Adobe", Suffix: []string{"adobe.com", "adobe.io", "typekit.net"}},
}

func obsRootDomain(d string) string {
	d = strings.ToLower(strings.TrimSuffix(strings.TrimSpace(d), "."))
	if d == "" {
		return ""
	}
	parts := strings.Split(d, ".")
	if len(parts) <= 2 {
		return d
	}
	// Handle common 2-level ccTLDs like .co.in, .co.uk, .com.au
	last2 := parts[len(parts)-2] + "." + parts[len(parts)-1]
	if (last2 == "co.in" || last2 == "co.uk" || last2 == "com.au" || last2 == "net.in" || last2 == "org.in") && len(parts) >= 3 {
		return parts[len(parts)-3] + "." + last2
	}
	return last2
}

func obsClassifyDomain(domain string) (appKey, appName string) {
	d := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(domain), "."))
	if d == "" {
		return "", ""
	}
	for _, r := range obsAppRules {
		for _, sfx := range r.Suffix {
			if d == sfx || strings.HasSuffix(d, "."+sfx) {
				return r.Key, r.Name
			}
		}
		for _, sub := range r.Contain {
			if strings.Contains(d, sub) {
				return r.Key, r.Name
			}
		}
	}
	root := obsRootDomain(d)
	if root == "" {
		return "web", d
	}
	base := strings.Split(root, ".")[0]
	if len(base) > 0 {
		appName = strings.ToUpper(base[:1]) + base[1:]
	} else {
		appName = root
	}
	return "domain:" + root, appName
}

func obsIsLocalOrNoiseDomain(domain string) bool {
	d := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(domain), "."))
	if d == "" || !strings.Contains(d, ".") {
		return true
	}
	if strings.HasSuffix(d, ".lan") || strings.HasSuffix(d, ".local") || strings.HasSuffix(d, ".arpa") || strings.HasSuffix(d, ".home") {
		return true
	}
	return false
}

// ==================== SNAPSHOT TYPES ====================

type obsPingTarget struct {
	Key    string  `json:"key"`
	Label  string  `json:"label"`
	Host   string  `json:"host"`
	RTTMs  float64 `json:"rtt_ms"`
	Online bool    `json:"online"`
}

type obsHistPoint struct {
	TS        int64   `json:"ts"`
	RxMbps    float64 `json:"rx_mbps"`
	TxMbps    float64 `json:"tx_mbps"`
	Conns     int     `json:"conns"`
	CpuPct    float64 `json:"cpu_pct"`
	RamPct    float64 `json:"ram_pct"`
	PingMs    float64 `json:"ping_ms"`
	SvcNet    float64 `json:"svc_net"`
	SvcWifi   float64 `json:"svc_wifi"`
	SvcV2ray  float64 `json:"svc_v2ray"`
	SvcCf     float64 `json:"svc_cf"`
	SvcMaxnet float64 `json:"svc_maxnet"`
	SvcOther  float64 `json:"svc_other"`
}

type obsDeviceDomain struct {
	Domain   string `json:"domain"`
	AppKey   string `json:"app_key"`
	AppName  string `json:"app_name"`
	Count    int    `json:"count"`
	Bytes    uint64 `json:"bytes"`
	BytesIn  uint64 `json:"bytes_in"`
	BytesOut uint64 `json:"bytes_out"`
	Blocked  bool   `json:"blocked"`
	LastTS   int64  `json:"last_ts"`
}

type obsTopApp struct {
	AppKey      string   `json:"app_key"`
	AppName     string   `json:"app_name"`
	Domain      string   `json:"domain"`
	DeviceCount int      `json:"device_count"`
	Queries     int      `json:"queries"`
	Blocked     int      `json:"blocked"`
	Bytes       uint64   `json:"bytes"`
	Devices     []string `json:"devices,omitempty"`
}

type obsCountryBucketItem struct {
	CountryCode string
	Country     string
	City        string
	Lat         float64
	Lon         float64
	SampleIP    string
	Flows       int
	BytesIn     uint64
	BytesOut    uint64
	Domains     map[string]struct{}
	Devices     map[string]struct{}
	Protos      map[string]int
}

type obsCountryBucket struct {
	TS    int64
	Items map[string]*obsCountryBucketItem
}

type obsGeoInfo struct {
	Country     string
	CountryCode string
	City        string
	Lat         float64
	Lon         float64
	ASN         string
	ISP         string
	Org         string
	Hosting     bool
	ReverseDNS  string
	RdnsChecked bool
	TS          int64
}

type obsDnsQueryEntry struct {
	ID         string `json:"id"`
	TS         int64  `json:"ts"`
	TimeStr    string `json:"time"`
	ClientIP   string `json:"client_ip"`
	ClientName string `json:"client_name"`
	Domain     string `json:"domain"`
	QType      string `json:"qtype"`
	Status     string `json:"status"` // "resolved" | "cached" | "blocked" | "nxdomain" | "pending"
	Answer     string `json:"answer,omitempty"`
	Source     string `json:"source,omitempty"`
}

type obsBlockedHit struct {
	TS         int64  `json:"ts"`
	TimeStr    string `json:"time"`
	ClientIP   string `json:"client_ip"`
	ClientName string `json:"client_name"`
	Domain     string `json:"domain"`
	Reason     string `json:"reason"`
}

type obsDomainRankEntry struct {
	Domain      string `json:"domain"`
	AppKey      string `json:"app_key"`
	AppName     string `json:"app_name"`
	Bytes       uint64 `json:"bytes"`
	BytesIn     uint64 `json:"bytes_in"`
	BytesOut    uint64 `json:"bytes_out"`
	Queries     int    `json:"queries"`
	Blocked     int    `json:"blocked"`
	DeviceCount int    `json:"device_count"`
}

type obsPendingDns struct {
	ClientIP string
	Domain   string
	QType    string
	TS       int64
}

type obsRouterGeo struct {
	Country     string  `json:"country"`
	CountryCode string  `json:"country_code"`
	City        string  `json:"city"`
	Lat         float64 `json:"lat"`
	Lon         float64 `json:"lon"`
	IP          string  `json:"ip,omitempty"`
}

type obsCountryStat struct {
	CountryCode string   `json:"country_code"`
	Country     string   `json:"country"`
	City        string   `json:"city,omitempty"`
	Lat         float64  `json:"lat"`
	Lon         float64  `json:"lon"`
	Flows       int      `json:"flows"`
	DeviceCount int      `json:"device_count"`
	Bytes       uint64   `json:"bytes"`
	BytesIn     uint64   `json:"bytes_in"`
	BytesOut    uint64   `json:"bytes_out"`
	SharePct    float64  `json:"share_pct"`
	TopDomains  []string `json:"top_domains,omitempty"`
	DomainCount int      `json:"domain_count,omitempty"`
	SampleIP    string   `json:"sample_ip,omitempty"`
	TopProtos   []string `json:"top_protos,omitempty"`
}

type obsLiveConn struct {
	TS          int64   `json:"ts"`
	StartTS     int64   `json:"start_ts"`
	LastTS      int64   `json:"last_ts"`
	DurationSec int64   `json:"duration_sec"`
	State       string  `json:"state"` // "active" | "idle" | "closed"
	TimeStr     string  `json:"time"`
	ClientIP    string  `json:"client_ip"`
	ClientName  string  `json:"client_name"`
	DeviceType  string  `json:"device_type"`
	DstIP       string  `json:"dst_ip"`
	Domain      string  `json:"domain"`
	AppKey      string  `json:"app_key"`
	AppName     string  `json:"app_name"`
	Proto       string  `json:"proto"`
	Port        int     `json:"port"`
	Bytes       uint64  `json:"bytes"`
	BytesIn     uint64  `json:"bytes_in"`
	BytesOut    uint64  `json:"bytes_out"`
	Blocked     bool    `json:"blocked"`
	Country     string  `json:"country,omitempty"`
	CountryCode string  `json:"country_code,omitempty"`
	City        string  `json:"city,omitempty"`
	Lat         float64 `json:"lat,omitempty"`
	Lon         float64 `json:"lon,omitempty"`
	ASN         string  `json:"asn,omitempty"`
	ISP         string  `json:"isp,omitempty"`
	Org         string  `json:"org,omitempty"`
	Hosting     bool    `json:"hosting,omitempty"`
	ReverseDNS  string  `json:"reverse_dns,omitempty"`
}

type obsClientSummary struct {
	IP           string            `json:"ip"`
	MAC          string            `json:"mac"`
	Name         string            `json:"name"`
	DeviceType   string            `json:"device_type"`
	Connection   string            `json:"connection"` // "5G" | "2.4G" | "Wired"
	Band         string            `json:"band"`
	APName       string            `json:"ap_name"`
	Online       bool              `json:"online"`
	RxMbps       float64           `json:"rx_mbps"`
	TxMbps       float64           `json:"tx_mbps"`
	BytesTotal   uint64            `json:"bytes_total"`
	BytesIn      uint64            `json:"bytes_in"`
	BytesOut     uint64            `json:"bytes_out"`
	Conns        int               `json:"conns"`
	SignalDbm    int               `json:"signal_dbm"`
	RetryPct     float64           `json:"retry_pct"`
	TxBitrate    float64           `json:"tx_bitrate"`
	ActiveAppKey string            `json:"active_app_key"`
	ActiveApp    string            `json:"active_app"`
	ActiveDomain string            `json:"active_domain"`
	DomainCount  int               `json:"domain_count"`
	TopDomains   []obsDomainSimple `json:"top_domains,omitempty"`
}

type obsDomainSimple struct {
	Domain  string `json:"domain"`
	AppKey  string `json:"app_key"`
	AppName string `json:"app_name"`
	Count   int    `json:"count"`
	Bytes   uint64 `json:"bytes"`
}

type obsRadioStation struct {
	MAC       string  `json:"mac"`
	IP        string  `json:"ip"`
	Name      string  `json:"name"`
	Band      string  `json:"band"`
	SignalDbm int     `json:"signal_dbm"`
	RetryPct  float64 `json:"retry_pct"`
	TxBitrate float64 `json:"tx_bitrate"`
	RxBitrate float64 `json:"rx_bitrate"`
	DevType   string  `json:"device_type"`
}

type obsRadioInfo struct {
	Iface      string            `json:"iface"`
	SSID       string            `json:"ssid"`
	Band       string            `json:"band"`
	Channel    int               `json:"channel"`
	WidthMHz   int               `json:"width_mhz"`
	HtMode     string            `json:"ht_mode"`
	TxPowerDbm int               `json:"tx_power_dbm"`
	NoiseDbm   int               `json:"noise_dbm"`
	Bitrate    float64           `json:"bitrate_mbps"`
	AvgSignal  int               `json:"avg_signal_dbm"`
	Clients    int               `json:"clients"`
	Traffic    float64           `json:"traffic_mbps"`
	Stations   []obsRadioStation `json:"stations"`
}

type obsAccessPoint struct {
	Name    string `json:"name"`
	IP      string `json:"ip"`
	Online  bool   `json:"online"`
	Mode    string `json:"mode"`
	Clients int    `json:"clients"`
}

type obsRouterHealth struct {
	Hostname     string  `json:"hostname"`
	Model        string  `json:"model"`
	OpenWrtVer   string  `json:"openwrt_version"`
	MaxnetVer    string  `json:"maxnet_version"`
	Arch         string  `json:"arch"`
	UptimeSec    int64   `json:"uptime_sec"`
	Cores        int     `json:"cores"`
	CpuPct       float64 `json:"cpu_pct"`
	Load1        string  `json:"load1"`
	Load5        string  `json:"load5"`
	MemTotalMB   int     `json:"mem_total_mb"`
	MemUsedMB    int     `json:"mem_used_mb"`
	MemAvailMB   int     `json:"mem_avail_mb"`
	MemPct       int     `json:"mem_pct"`
	ZramTotalMB  int     `json:"zram_total_mb"`
	ZramUsedMB   int     `json:"zram_used_mb"`
	TempC        int     `json:"temp_c"`
	Conns        int     `json:"conns"`
	ConnsMax     int     `json:"conns_max"`
	FlashFreeMB  int     `json:"flash_free_mb"`
	FlashTotalMB int     `json:"flash_total_mb"`
	TmpUsedMB    float64 `json:"tmp_used_mb"`
	TmpTotalMB   int     `json:"tmp_total_mb"`
	WanIf        string  `json:"wan_if"`
	WanIP        string  `json:"wan_ip"`
	GatewayIP    string  `json:"gateway_ip"`
}

type obsDnsStats struct {
	QueryLogEnabled bool     `json:"query_log_enabled"`
	V2rayDnsBypass  bool     `json:"v2ray_dns_bypass"`
	CacheSize       int      `json:"cache_size"`
	LookupsToday    int      `json:"lookups_today"`
	CacheHits       int      `json:"cache_hits"`
	CachePct        int      `json:"cache_pct"`
	BlockedToday    int      `json:"blocked_today"`
	Resolvers       []string `json:"resolvers"`
}

type obsWifiHealth struct {
	ScorePct       int `json:"score_pct"`
	TotalWireless  int `json:"total_wireless"`
	GoodSignal     int `json:"good_signal"`
	WeakSignal     int `json:"weak_signal"`
	FastLink       int `json:"fast_link"`
	HasIP          int `json:"has_ip"`
	DnsAnsweredPct int `json:"dns_answered_pct"`
	RetriesHigh    int `json:"retries_high"`
}

type obsAdblockSummary struct {
	Enabled          bool `json:"enabled"`
	RuleCount        int  `json:"rule_count"`
	DeviceBlockCount int  `json:"device_block_count"`
}

type obsSnapshot struct {
	Status       string             `json:"status"`
	Enabled      bool               `json:"enabled"`
	Range        string             `json:"range"`
	NowTS        int64              `json:"now_ts"`
	RxMbpsNow    float64            `json:"rx_mbps"`
	TxMbpsNow    float64            `json:"tx_mbps"`
	RxTodayBytes uint64             `json:"rx_today_bytes"`
	TxTodayBytes uint64             `json:"tx_today_bytes"`
	PeakMbps     float64            `json:"peak_mbps"`
	PeakTS       int64              `json:"peak_ts"`
	OnlineCount  int                `json:"online_count"`
	TotalClients int                `json:"total_clients"`
	WiredCount   int                `json:"wired_count"`
	Pings        []obsPingTarget    `json:"pings"`
	Health       obsRouterHealth    `json:"health"`
	DNS          obsDnsStats        `json:"dns"`
	Adblock      obsAdblockSummary  `json:"adblock"`
	WifiHealth   obsWifiHealth      `json:"wifi_health"`
	Radios       []obsRadioInfo     `json:"radios"`
	AccessPoints []obsAccessPoint   `json:"access_points"`
	TopDevices   []obsClientSummary   `json:"top_devices"`
	TopApps      []obsTopApp          `json:"top_apps"`
	DomainRank   []obsDomainRankEntry `json:"domain_rank,omitempty"`
	History      []obsHistPoint       `json:"history"`
	LiveConns    []obsLiveConn        `json:"live_conns"`
	RouterGeo    obsRouterGeo         `json:"router_geo"`
	Countries    []obsCountryStat     `json:"countries"`
	CpuSpark     []float64            `json:"cpu_spark"`
	MemSpark     []float64            `json:"mem_spark"`
	PingSpark    []float64            `json:"ping_spark"`
}

// ==================== COLLECTOR STATE ====================

type obsGlobalDomain struct {
	Domain   string
	AppKey   string
	AppName  string
	Queries  int
	Blocked  int
	Bytes    uint64
	BytesIn  uint64
	BytesOut uint64
	Clients  map[string]struct{}
	LastTS   int64
}

type obsPrevClientBytes struct {
	Bytes uint64
	TS    time.Time
}

type obsPrevProcCpu struct {
	Ticks uint64
	Total uint64
}

type observatoryCollector struct {
	mu          sync.RWMutex
	lifecycleMu sync.Mutex

	enabled  bool
	stopCh   chan struct{}
	loopDone chan struct{}
	running  bool

	dnsLogOffset           int64
	dnsLogInode            uint64
	dnsDropinMu            sync.Mutex
	dnsDropinReady         bool
	dnsDropinInactiveSince time.Time
	dnsDropinLastReload    time.Time
	nowFn                  func() time.Time
	dnsmasqDropinGlob      string
	dnsmasqReloadFn        func() error
	dnsDropinGrace         time.Duration
	dnsDropinCooldown      time.Duration
	dnsStreamCancel        func()
	v2rayDnsBypass   bool
	lastV2rayCheckTS int64
	lastSvcScanTS    int64
	lastPruneTS      int64
	dnsCacheSizeTS   int64

	ipToDomain   map[string]obsDomainMeta
	domainToIPs  map[string]map[string]int64
	ipOrder      []string
	globalDom    map[string]*obsGlobalDomain
	devDomains     map[string]map[string]*obsDeviceDomain // clientIP -> domain -> stats
	flowBytePrev   map[string][2]uint64                   // fk -> [origOut, replyIn]
	flowStartTS    map[string]int64
	flowLastActive map[string]int64
	pendingDns     map[string]obsPendingDns
	dnsQueries     []obsDnsQueryEntry
	blockedHistory []obsBlockedHit
	ipToClientName map[string]string
	leaseUntil     int64
	dnsLookups     int
	dnsCacheHits   int
	dnsBlocked     int
	lastResetDay   string

	prevWanRx     uint64
	prevWanTx     uint64
	prevWanTS     time.Time
	rxTodayBytes  uint64
	txTodayBytes  uint64
	peakMbps      float64
	peakTS        int64
	rxMbpsNow     float64
	txMbpsNow     float64
	prevClientB   map[string]obsPrevClientBytes
	seenFlowKeys  map[string]int64
	prevCpuTotal  uint64
	prevCpuIdle   uint64
	prevSvcTicks  map[string]uint64
	lastSvcShares map[string]float64

	liveHist  []obsHistPoint
	hourHist  []obsHistPoint
	dayHist   []obsHistPoint
	weekHist  []obsHistPoint
	lastHourT int64
	lastDayT  int64
	lastWeekT int64

	liveConns    []obsLiveConn
	pings        []obsPingTarget
	lastPingTS   int64
	lastRadioTS  int64
	lastApTS     int64
	radios       []obsRadioInfo
	accessPoints []obsAccessPoint
	clients      []obsClientSummary
	health       obsRouterHealth
	resolvers    []string
	dnsCacheSize int
	cpuSpark     []float64
	memSpark     []float64
	pingSpark    []float64

	modelCache        string
	openwrtCache      string
	maxnetCache       string
	uciModeCache      string
	uciModeCacheTS    int64
	geoCache          map[string]obsGeoInfo
	geoPending    map[string]struct{}
	geoInflight   bool
	lastGeoLookup int64
	routerGeo         obsRouterGeo
	routerGeoDone     bool
	countries         []obsCountryStat
	countryMinBuckets []obsCountryBucket
	countryQtrBuckets []obsCountryBucket
}

var obsCol = newObservatoryCollector()

func newObservatoryCollector() *observatoryCollector {
	return &observatoryCollector{
		ipToDomain:    make(map[string]obsDomainMeta),
		domainToIPs:   make(map[string]map[string]int64),
		globalDom:     make(map[string]*obsGlobalDomain),
		devDomains:     make(map[string]map[string]*obsDeviceDomain),
		flowBytePrev:   make(map[string][2]uint64),
		flowStartTS:    make(map[string]int64),
		flowLastActive: make(map[string]int64),
		pendingDns:     make(map[string]obsPendingDns),
		ipToClientName: make(map[string]string),
		prevClientB:    make(map[string]obsPrevClientBytes),
		seenFlowKeys:  make(map[string]int64),
		prevSvcTicks:  make(map[string]uint64),
		lastSvcShares: make(map[string]float64),
		geoCache:      make(map[string]obsGeoInfo),
		geoPending:    make(map[string]struct{}),
		routerGeo: obsRouterGeo{
			Country:     "India",
			CountryCode: "IN",
			Lat:         20.5937,
			Lon:         78.9629,
		},
		lastResetDay:      time.Now().Format("2006-01-02"),
		nowFn:             time.Now,
		dnsmasqDropinGlob: "/tmp/dnsmasq.*.d",
		dnsmasqReloadFn:   defaultObsDnsmasqReload,
		dnsDropinGrace:    obsDnsDropinRemoveGrace,
		dnsDropinCooldown: obsDnsDropinMinCooldown,
		pings: []obsPingTarget{
			{Key: "cf", Label: "Cloudflare", Host: "1.1.1.1", RTTMs: -1},
			{Key: "gg", Label: "Google", Host: "8.8.8.8", RTTMs: -1},
			{Key: "gw", Label: "Gateway", Host: "", RTTMs: -1},
		},
	}
}

func (c *observatoryCollector) now() time.Time {
	if c.nowFn != nil {
		return c.nowFn()
	}
	return time.Now()
}

func (c *observatoryCollector) dropinGlob() string {
	if c.dnsmasqDropinGlob != "" {
		return c.dnsmasqDropinGlob
	}
	return "/tmp/dnsmasq.*.d"
}

func (c *observatoryCollector) dropinGrace() time.Duration {
	if c.dnsDropinGrace > 0 {
		return c.dnsDropinGrace
	}
	return obsDnsDropinRemoveGrace
}

func (c *observatoryCollector) dropinCooldown() time.Duration {
	if c.dnsDropinCooldown > 0 {
		return c.dnsDropinCooldown
	}
	return obsDnsDropinMinCooldown
}

func defaultObsDnsmasqReload() error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	return exec.CommandContext(ctx, "/etc/init.d/dnsmasq", "reload").Run()
}

func (c *observatoryCollector) reloadDnsmasq() error {
	if c.dnsmasqReloadFn != nil {
		return c.dnsmasqReloadFn()
	}
	return defaultObsDnsmasqReload()
}

func (c *observatoryCollector) touchLease(sec int64) {
	nowS := c.now().Unix()
	c.mu.Lock()
	until := nowS + sec
	if until > c.leaseUntil {
		c.leaseUntil = until
	}
	c.dnsDropinInactiveSince = time.Time{}
	c.mu.Unlock()
	c.setEnabled(true)
}

func (c *observatoryCollector) shouldRun(mode string) bool {
	nowS := c.now().Unix()
	c.mu.RLock()
	leased := nowS < c.leaseUntil
	c.mu.RUnlock()
	return mode == "observatory" || leased || devBlockMgr.hasEnabledRules() || daypartMgr.hasEnabledTemplates()
}

func startObservatoryManager() {
	obsCol.loadHistory()
	go func() {
		// Reconcile configured UCI mode on startup so stale /tmp flags never pin observatory ON forever.
		mode := readConfiguredMainPageMode()
		writeObsModeAtomic(mode)
		should := obsCol.shouldRun(mode)
		obsCol.setEnabled(should)
		if !should {
			obsCol.removeDnsDropinNow()
		} else {
			obsCol.reconcileDnsDropin(true)
		}
		t := time.NewTicker(5 * time.Second)
		defer t.Stop()
		for range t.C {
			m := readConfiguredMainPageMode()
			s := obsCol.shouldRun(m)
			obsCol.setEnabled(s)
			obsCol.reconcileDnsDropin(s)
		}
	}()
}

func writeObsModeAtomic(mode string) {
	tmp := obsModeFlagFile + ".tmp"
	if err := os.WriteFile(tmp, []byte(mode+"\n"), 0644); err == nil {
		_ = os.Rename(tmp, obsModeFlagFile)
	}
}

func readConfiguredMainPageMode() string {
	nowS := time.Now().Unix()
	obsCol.mu.RLock()
	if obsCol.uciModeCache != "" && nowS-obsCol.uciModeCacheTS < 15 {
		m := obsCol.uciModeCache
		obsCol.mu.RUnlock()
		return m
	}
	obsCol.mu.RUnlock()

	mode := "topology"
	out, err := outputCmdTimeout(3*time.Second, "uci", "-q", "get", "system.maxnet_settings.main_page_mode")
	if err == nil && strings.TrimSpace(string(out)) == "observatory" {
		mode = "observatory"
	}
	obsCol.mu.Lock()
	obsCol.uciModeCache = mode
	obsCol.uciModeCacheTS = nowS
	obsCol.mu.Unlock()
	return mode
}

func (c *observatoryCollector) setEnabled(en bool) {
	c.lifecycleMu.Lock()
	defer c.lifecycleMu.Unlock()

	c.mu.Lock()
	if c.enabled == en && c.running == en {
		c.mu.Unlock()
		return
	}
	c.enabled = en
	if en {
		if !c.running {
			ch := make(chan struct{})
			done := make(chan struct{})
			c.stopCh = ch
			c.loopDone = done
			c.running = true
			c.mu.Unlock()
			// Never overwrite obsModeFlagFile here: temporary UI leases must expire cleanly back to topology.
			go c.runLoop(ch, done)
			return
		}
		c.mu.Unlock()
		return
	}
	var stopCh chan struct{}
	var done chan struct{}
	if c.running && c.stopCh != nil {
		stopCh = c.stopCh
		done = c.loopDone
		c.stopCh = nil
		c.loopDone = nil
		c.running = false
	}
	c.mu.Unlock()
	if stopCh != nil {
		close(stopCh)
	}
	if done != nil {
		<-done
	}
}

func (c *observatoryCollector) findDnsmasqDropinDirs() []string {
	matches, _ := filepath.Glob(c.dropinGlob())
	var dirs []string
	for _, m := range matches {
		if st, err := os.Stat(m); err == nil && st.IsDir() {
			dirs = append(dirs, m)
		}
	}
	return dirs
}

func (c *observatoryCollector) findDnsmasqDropinDir() string {
	dirs := c.findDnsmasqDropinDirs()
	if len(dirs) > 0 {
		return dirs[0]
	}
	return ""
}

func (c *observatoryCollector) ensureDnsDropinIfEnabled() {
	c.ensureDnsDropinWithCheck(true)
}

func (c *observatoryCollector) ensureDnsDropin() {
	c.ensureDnsDropinWithCheck(false)
}

func (c *observatoryCollector) ensureDnsDropinWithCheck(requireEnabled bool) {
	c.dnsDropinMu.Lock()
	defer c.dnsDropinMu.Unlock()

	now := c.now()
	c.mu.Lock()
	if requireEnabled && !c.enabled {
		c.mu.Unlock()
		return
	}
	c.dnsDropinInactiveSince = time.Time{}
	last := c.dnsDropinLastReload
	c.mu.Unlock()

	dirs := c.findDnsmasqDropinDirs()
	if len(dirs) == 0 {
		return
	}
	// Do NOT set log-facility because OpenWrt runs dnsmasq inside ujail sandbox;
	// omit log-facility so dnsmasq logs cleanly to syslog and we stream via logread -f.
	allReady := true
	var stalePaths []string
	for _, dir := range dirs {
		confPath := filepath.Join(dir, obsDnsDropinConfName)
		if cur, err := os.ReadFile(confPath); err == nil && string(cur) == obsDnsDropinContent {
			continue
		}
		allReady = false
		stalePaths = append(stalePaths, confPath)
	}
	if allReady {
		c.mu.Lock()
		c.dnsDropinReady = true
		c.mu.Unlock()
		return
	}
	if !last.IsZero() && now.Sub(last) < c.dropinCooldown() {
		return
	}
	wroteAny := false
	for _, confPath := range stalePaths {
		tmp := confPath + ".tmp"
		if err := os.WriteFile(tmp, []byte(obsDnsDropinContent), 0644); err != nil {
			continue
		}
		if err := os.Rename(tmp, confPath); err != nil {
			_ = os.Remove(tmp)
			continue
		}
		wroteAny = true
	}
	if !wroteAny {
		return
	}
	_ = c.reloadDnsmasq()
	c.mu.Lock()
	c.dnsDropinLastReload = now
	c.dnsDropinReady = true
	c.mu.Unlock()
}

func (c *observatoryCollector) reconcileDnsDropin(should bool) {
	if should {
		c.mu.Lock()
		c.dnsDropinInactiveSince = time.Time{}
		ready := c.dnsDropinReady
		c.mu.Unlock()
		if !ready {
			c.ensureDnsDropinIfEnabled()
		}
		return
	}
	c.removeDnsDropinIfDue()
}

type obsDnsEvent struct {
	isQuery bool
	src     string
	dom     string
	ip      string
	ts      int64
}

func dispatchObsDnsEvents(events []obsDnsEvent) {
	for _, ev := range events {
		if ev.isQuery {
			daypartMgr.onDnsQuery(ev.src, ev.dom, ev.ts)
		} else {
			daypartMgr.onDnsResolved(ev.dom, ev.ip)
		}
	}
}

func (c *observatoryCollector) startDnsStream(stopCh <-chan struct{}, wg *sync.WaitGroup) {
	wg.Add(1)
	go func() {
		defer wg.Done()
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()
		watchDone := make(chan struct{})
		defer close(watchDone)
		go func() {
			select {
			case <-stopCh:
				cancel()
			case <-watchDone:
			}
		}()

		// Prime with recent buffered dnsmasq lines first (cancelable on stop)
		primeCtx, primeCancel := context.WithTimeout(ctx, 5*time.Second)
		if out, err := exec.CommandContext(primeCtx, "logread", "-l", "300").Output(); err == nil {
			nowS := time.Now().Unix()
			var events []obsDnsEvent
			c.mu.Lock()
			for _, ln := range strings.Split(string(out), "\n") {
				if strings.Contains(ln, "dnsmasq[") {
					if ev := c.parseDnsLineEventLocked(ln, nowS); ev != nil {
						events = append(events, *ev)
					}
				}
			}
			c.mu.Unlock()
			dispatchObsDnsEvents(events)
		}
		primeCancel()

		for {
			select {
			case <-stopCh:
				return
			default:
			}
			cmd := exec.CommandContext(ctx, "logread", "-f", "-e", "dnsmasq\\[")
			stdout, err := cmd.StdoutPipe()
			if err != nil {
				select {
				case <-stopCh:
					return
				case <-time.After(3 * time.Second):
				}
				continue
			}
			if err := cmd.Start(); err != nil {
				select {
				case <-stopCh:
					return
				case <-time.After(3 * time.Second):
				}
				continue
			}
			sc := bufio.NewScanner(stdout)
			sc.Buffer(make([]byte, 4096), 32768)
			for sc.Scan() {
				ln := sc.Text()
				if strings.Contains(ln, "query[") || strings.Contains(ln, "reply ") || strings.Contains(ln, "cached ") || strings.Contains(ln, "config ") {
					c.mu.Lock()
					ev := c.parseDnsLineEventLocked(ln, time.Now().Unix())
					c.mu.Unlock()
					if ev != nil {
						if ev.isQuery {
							daypartMgr.onDnsQuery(ev.src, ev.dom, ev.ts)
						} else {
							daypartMgr.onDnsResolved(ev.dom, ev.ip)
						}
					}
				}
			}
			_ = cmd.Wait()
			select {
			case <-stopCh:
				return
			case <-time.After(2 * time.Second):
			}
		}
	}()
}

func (c *observatoryCollector) removeDnsDropin() {
	c.removeDnsDropinIfDue()
}

func (c *observatoryCollector) removeDnsDropinNow() {
	c.dnsDropinMu.Lock()
	defer c.dnsDropinMu.Unlock()

	matches, _ := filepath.Glob(filepath.Join(c.dropinGlob(), obsDnsDropinConfName))
	removed := false
	for _, p := range matches {
		if err := os.Remove(p); err == nil {
			removed = true
		}
	}
	if removed {
		_ = c.reloadDnsmasq()
	}
	c.mu.Lock()
	c.dnsDropinReady = false
	c.dnsDropinInactiveSince = time.Time{}
	if removed {
		c.dnsDropinLastReload = c.now()
	}
	c.mu.Unlock()
}

func (c *observatoryCollector) removeDnsDropinIfDue() {
	c.dnsDropinMu.Lock()
	defer c.dnsDropinMu.Unlock()

	now := c.now()
	c.mu.Lock()
	if c.enabled || now.Unix() < c.leaseUntil {
		c.dnsDropinInactiveSince = time.Time{}
		c.mu.Unlock()
		return
	}
	if c.dnsDropinInactiveSince.IsZero() {
		c.dnsDropinInactiveSince = now
		c.mu.Unlock()
		return
	}
	inactiveSince := c.dnsDropinInactiveSince
	last := c.dnsDropinLastReload
	c.mu.Unlock()

	if now.Sub(inactiveSince) < c.dropinGrace() {
		return
	}
	matches, _ := filepath.Glob(filepath.Join(c.dropinGlob(), obsDnsDropinConfName))
	if len(matches) == 0 {
		c.mu.Lock()
		c.dnsDropinReady = false
		c.dnsDropinInactiveSince = time.Time{}
		c.mu.Unlock()
		return
	}
	if !last.IsZero() && now.Sub(last) < c.dropinCooldown() {
		return
	}
	removed := false
	remaining := false
	for _, p := range matches {
		if err := os.Remove(p); err == nil {
			removed = true
		} else if !os.IsNotExist(err) {
			remaining = true
		}
	}
	if removed {
		_ = c.reloadDnsmasq()
		c.mu.Lock()
		c.dnsDropinLastReload = now
		c.dnsDropinReady = false
		if !remaining {
			c.dnsDropinInactiveSince = time.Time{}
		}
		c.mu.Unlock()
		return
	}
	if !remaining {
		c.mu.Lock()
		c.dnsDropinReady = false
		c.dnsDropinInactiveSince = time.Time{}
		c.mu.Unlock()
	}
}

func (c *observatoryCollector) runLoop(stopCh <-chan struct{}, done chan struct{}) {
	defer close(done)
	c.ensureDnsDropinIfEnabled()
	var streamWG sync.WaitGroup
	c.startDnsStream(stopCh, &streamWG)
	defer streamWG.Wait()
	c.tick()
	ticker := time.NewTicker(obsPollInterval)
	defer ticker.Stop()
	for {
		select {
		case <-stopCh:
			return
		case <-ticker.C:
			c.tick()
		}
	}
}

func (c *observatoryCollector) tick() {
	now := time.Now()
	nowS := now.Unix()
	today := now.Format("2006-01-02")

	c.mu.Lock()
	if c.lastResetDay != today {
		c.lastResetDay = today
		c.rxTodayBytes = 0
		c.txTodayBytes = 0
		c.dnsLookups = 0
		c.dnsCacheHits = 0
		c.dnsBlocked = 0
		c.peakMbps = 0
		c.peakTS = 0
	}
	needV2ray := nowS-c.lastV2rayCheckTS >= 15
	needRadio := nowS-c.lastRadioTS >= 6
	needAp := nowS-c.lastApTS >= 15
	needPing := nowS-c.lastPingTS >= 10
	needCacheSize := c.dnsCacheSizeTS == 0 || nowS-c.dnsCacheSizeTS >= 60
	if needV2ray {
		c.lastV2rayCheckTS = nowS
	}
	if needPing {
		c.lastPingTS = nowS
	}
	c.mu.Unlock()

	// 1. Ensure deferred drop-in activates once cooldown elapses, then tail RAM-only dnsmasq query log
	c.mu.RLock()
	needDropin := !c.dnsDropinReady
	c.mu.RUnlock()
	if needDropin {
		c.ensureDnsDropinIfEnabled()
	}
	c.tailDnsLog()

	// 2. Check V2Ray DNS Shield bypass every 15s (skip nft fork completely when v2ray/xray is not installed)
	if needV2ray {
		bypass := false
		if _, err := exec.LookPath("v2ray"); err == nil {
			if out, err := outputCmdTimeout(5*time.Second, "nft", "list", "table", "inet", "maxnet_v2ray"); err == nil {
				if strings.Contains(string(out), "redirect to :1053") {
					bypass = true
				}
			}
		} else if _, err := exec.LookPath("xray"); err == nil {
			if out, err := outputCmdTimeout(5*time.Second, "nft", "list", "table", "inet", "maxnet_v2ray"); err == nil {
				if strings.Contains(string(out), "redirect to :1053") {
					bypass = true
				}
			}
		}
		c.mu.Lock()
		c.v2rayDnsBypass = bypass
		c.mu.Unlock()
	}

	// 3. Collect router health + WAN traffic rates
	wanIf, wanIP, gwIP := detectObsWanInfo()
	wanRx, wanTx := readIfaceBytes(wanIf)
	cpuPct, svcShares := c.readCpuAndServices()
	health := c.readRouterHealth(wanIf, wanIP, gwIP, cpuPct)

	c.mu.Lock()
	if !c.prevWanTS.IsZero() && wanRx >= c.prevWanRx && wanTx >= c.prevWanTx {
		dt := now.Sub(c.prevWanTS).Seconds()
		if dt > 0.2 {
			dRx := wanRx - c.prevWanRx
			dTx := wanTx - c.prevWanTx
			rxM := float64(dRx*8) / (dt * 1e6)
			txM := float64(dTx*8) / (dt * 1e6)
			if rxM < 3000 && txM < 3000 {
				c.rxMbpsNow = math.Round(rxM*100) / 100
				c.txMbpsNow = math.Round(txM*100) / 100
				c.rxTodayBytes += dRx
				c.txTodayBytes += dTx
				if rxM+txM > c.peakMbps {
					c.peakMbps = math.Round((rxM+txM)*10) / 10
					c.peakTS = nowS
				}
			}
		}
	}
	c.prevWanRx = wanRx
	c.prevWanTx = wanTx
	c.prevWanTS = now
	c.lastSvcShares = svcShares
	c.mu.Unlock()

	// 4. Refresh Wi-Fi radios & stations every 6s
	if needRadio {
		radios := collectObsRadios()
		c.mu.Lock()
		c.radios = radios
		c.lastRadioTS = nowS
		c.mu.Unlock()
	}

	// 5. Refresh AP / Mesh nodes every 15s
	if needAp {
		aps := collectObsAccessPoints()
		c.mu.Lock()
		c.accessPoints = aps
		c.lastApTS = nowS
		c.mu.Unlock()
	}

	// 6. Refresh Multi-target Ping asynchronously every 10s
	if needPing {
		go c.probeMultiPing(gwIP)
	}

	// 7. Parse DHCP leases + ARP + conntrack + correlate domains
	c.collectClientsAndConntrack(now)

	// 7b. Trigger batched GeoIP lookup for public destination IPs (max once / 10s, only while enabled)
	c.maybeResolveGeo(nowS)

	// 7c. Read DNS resolvers and cached UCI dnsmasq cachesize outside lock (60s TTL)
	resolvers := readDnsResolvers()
	cacheSizeVal := -1
	if needCacheSize {
		if out, err := outputCmdTimeout(3*time.Second, "uci", "-q", "get", "dhcp.@dnsmasq[0].cachesize"); err == nil {
			if v, err2 := strconv.Atoi(strings.TrimSpace(string(out))); err2 == nil {
				cacheSizeVal = v
			}
		}
	}

	// 8. Push rolling history & sparklines
	c.mu.Lock()
	health.Conns = len(c.seenFlowKeys)
	if c.health.ConnsMax > 0 {
		health.ConnsMax = c.health.ConnsMax
	}
	// Quick read of conntrack count
	if raw, err := os.ReadFile("/proc/sys/net/netfilter/nf_conntrack_count"); err == nil {
		if n, err2 := strconv.Atoi(strings.TrimSpace(string(raw))); err2 == nil {
			health.Conns = n
		}
	}
	c.health = health

	curPing := -1.0
	for _, p := range c.pings {
		if p.Key == "cf" && p.Online {
			curPing = p.RTTMs
			break
		}
	}
	pt := obsHistPoint{
		TS:        nowS,
		RxMbps:    c.rxMbpsNow,
		TxMbps:    c.txMbpsNow,
		Conns:     health.Conns,
		CpuPct:    health.CpuPct,
		RamPct:    float64(health.MemPct),
		PingMs:    curPing,
		SvcNet:    svcShares["net"],
		SvcWifi:   svcShares["wifi"],
		SvcV2ray:  svcShares["v2ray"],
		SvcCf:     svcShares["cf"],
		SvcMaxnet: svcShares["maxnet"],
		SvcOther:  svcShares["other"],
	}
	c.liveHist = appendLimitHist(c.liveHist, pt, 60)
	c.cpuSpark = appendLimitF64(c.cpuSpark, health.CpuPct, 40)
	c.memSpark = appendLimitF64(c.memSpark, float64(health.MemPct), 40)
	if curPing >= 0 {
		c.pingSpark = appendLimitF64(c.pingSpark, curPing, 30)
	}
	if nowS-c.lastHourT >= 30 {
		c.hourHist = appendLimitHist(c.hourHist, pt, 120)
		c.lastHourT = nowS
	}
	if nowS-c.lastDayT >= 120 {
		c.dayHist = appendLimitHist(c.dayHist, pt, 180)
		c.lastDayT = nowS
		c.saveHistoryLocked()
	}
	if nowS-c.lastWeekT >= 3600 {
		c.weekHist = appendLimitHist(c.weekHist, pt, obsMaxWeekHist)
		c.lastWeekT = nowS
		c.saveHistoryLocked()
	}
	c.resolvers = resolvers
	if needCacheSize {
		c.dnsCacheSizeTS = nowS
		if cacheSizeVal >= 0 {
			c.dnsCacheSize = cacheSizeVal
		}
	}
	c.mu.Unlock()
}

func appendLimitHist(arr []obsHistPoint, pt obsHistPoint, max int) []obsHistPoint {
	arr = append(arr, pt)
	if len(arr) > max {
		arr = arr[len(arr)-max:]
	}
	return arr
}

func appendLimitF64(arr []float64, v float64, max int) []float64 {
	arr = append(arr, v)
	if len(arr) > max {
		arr = arr[len(arr)-max:]
	}
	return arr
}

// ==================== DNS LOG PARSER ====================

var (
	reDnsQID      = regexp.MustCompile(`dnsmasq\[\d+\]:\s+(\d+)\s+[0-9a-fA-F.:]+/\d+\s+`)
	reDnsQuery    = regexp.MustCompile(`query\[(A|AAAA|HTTPS|SVCB|CNAME|TXT|MX|PTR|SRV)\]\s+([A-Za-z0-9._-]+)\s+from\s+([0-9a-fA-F.:]+)`)
	reDnsReply    = regexp.MustCompile(`(?:reply|cached)\s+([A-Za-z0-9._-]+)\s+is\s+([0-9a-fA-F.:]+)`)
	reDnsNxdomain = regexp.MustCompile(`(?:reply|cached)\s+([A-Za-z0-9._-]+)\s+is\s+(NXDOMAIN|NODATA[^\s]*)`)
	reDnsCached   = regexp.MustCompile(`\bcached\s+([A-Za-z0-9._-]+)\s+is\s+`)
	reDnsBlock    = regexp.MustCompile(`\bconfig\s+([A-Za-z0-9._-]+)\s+is\s+(0\.0\.0\.0|::|NXDOMAIN)`)
)

func (c *observatoryCollector) putIPDomainLocked(ip, domain string, ts int64) {
	if ip == "" || ip == "0.0.0.0" || ip == "::" || ip == "127.0.0.1" || obsIsLocalOrNoiseDomain(domain) {
		return
	}
	appKey, appName := obsClassifyDomain(domain)
	if _, exists := c.ipToDomain[ip]; !exists {
		c.ipOrder = append(c.ipOrder, ip)
		if len(c.ipOrder) > obsMaxIPDomain {
			old := c.ipOrder[0]
			c.ipOrder = c.ipOrder[1:]
			delete(c.ipToDomain, old)
		}
	}
	c.ipToDomain[ip] = obsDomainMeta{Domain: domain, AppKey: appKey, AppName: appName, TS: ts}
	dl := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(domain), "."))
	if dl != "" {
		m, ok := c.domainToIPs[dl]
		if !ok {
			if len(c.domainToIPs) >= 2048 {
				oldestKey := ""
				var oldestTS int64 = 1<<62 - 1
				for dk, dm := range c.domainToIPs {
					var maxTS int64
					for _, uts := range dm {
						if uts > maxTS {
							maxTS = uts
						}
					}
					if oldestKey == "" || maxTS < oldestTS {
						oldestKey = dk
						oldestTS = maxTS
					}
				}
				if oldestKey != "" {
					delete(c.domainToIPs, oldestKey)
				}
			}
			m = make(map[string]int64, 4)
			c.domainToIPs[dl] = m
		}
		if len(m) < 32 {
			m[ip] = ts
		}
	}
}

func (c *observatoryCollector) recordClientDomainLocked(clientIP, domain string, blocked bool, ts int64) {
	if clientIP == "" || obsIsLocalOrNoiseDomain(domain) {
		return
	}
	appKey, appName := obsClassifyDomain(domain)
	rootDom := obsRootDomain(domain)
	if rootDom == "" {
		rootDom = domain
	}

	gKey := appKey
	if gKey == "" {
		gKey = rootDom
	}
	gd, ok := c.globalDom[gKey]
	if !ok {
		if len(c.globalDom) >= obsMaxDomainsGlobal {
			// Evict oldest low-count entry
			var oldestK string
			var oldestTS int64 = math.MaxInt64
			for k, v := range c.globalDom {
				if v.LastTS < oldestTS {
					oldestTS = v.LastTS
					oldestK = k
				}
			}
			if oldestK != "" {
				delete(c.globalDom, oldestK)
			}
		}
		gd = &obsGlobalDomain{Domain: rootDom, AppKey: appKey, AppName: appName, Clients: make(map[string]struct{})}
		c.globalDom[gKey] = gd
	}
	gd.Queries++
	if blocked {
		gd.Blocked++
	}
	gd.LastTS = ts
	gd.Clients[clientIP] = struct{}{}

	dm, ok := c.devDomains[clientIP]
	if !ok {
		dm = make(map[string]*obsDeviceDomain)
		c.devDomains[clientIP] = dm
	}
	dd, ok := dm[rootDom]
	if !ok {
		if len(dm) >= obsMaxDevDomains {
			var oldestD string
			var oldestTS int64 = math.MaxInt64
			for k, v := range dm {
				if v.LastTS < oldestTS {
					oldestTS = v.LastTS
					oldestD = k
				}
			}
			if oldestD != "" {
				delete(dm, oldestD)
			}
		}
		dd = &obsDeviceDomain{Domain: rootDom, AppKey: appKey, AppName: appName}
		dm[rootDom] = dd
	}
	dd.Count++
	if blocked {
		dd.Blocked = true
	}
	dd.LastTS = ts
}

func (c *observatoryCollector) clientDisplayNameLocked(ip string) string {
	if ip == "" {
		return "Unknown"
	}
	if n, ok := c.ipToClientName[ip]; ok && n != "" {
		return n
	}
	return ip
}

func (c *observatoryCollector) appendDnsQueryLocked(qid, clientIP, domain, qtype, status, answer string, ts int64) {
	if domain == "" || obsIsLocalOrNoiseDomain(domain) {
		return
	}
	tStr := time.Unix(ts, 0).Format("15:04:05")
	if qid != "" && status != "pending" {
		// Update existing row for this qid+domain (prevents duplicate rows for multi-IP DNS answers)
		for i := 0; i < len(c.dnsQueries) && i < 24; i++ {
			if c.dnsQueries[i].ID == qid && c.dnsQueries[i].Domain == domain {
				if c.dnsQueries[i].Status == "pending" {
					c.dnsQueries[i].Status = status
					c.dnsQueries[i].Answer = answer
				} else if answer != "" && c.dnsQueries[i].Answer != answer && !strings.Contains(c.dnsQueries[i].Answer, answer) && len(c.dnsQueries[i].Answer) < 96 {
					c.dnsQueries[i].Answer += ", " + answer
				}
				if c.dnsQueries[i].ClientIP == "" && clientIP != "" {
					c.dnsQueries[i].ClientIP = clientIP
					c.dnsQueries[i].ClientName = c.clientDisplayNameLocked(clientIP)
				}
				return
			}
		}
	}
	entry := obsDnsQueryEntry{
		ID:         qid,
		TS:         ts,
		TimeStr:    tStr,
		ClientIP:   clientIP,
		ClientName: c.clientDisplayNameLocked(clientIP),
		Domain:     domain,
		QType:      qtype,
		Status:     status,
		Answer:     answer,
	}
	if len(c.dnsQueries) < obsMaxDnsQueries {
		c.dnsQueries = append(c.dnsQueries, entry)
	}
	copy(c.dnsQueries[1:], c.dnsQueries[:len(c.dnsQueries)-1])
	c.dnsQueries[0] = entry
}

func (c *observatoryCollector) appendBlockedHitLocked(clientIP, domain, reason string, ts int64) {
	d := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(domain), "."))
	if d == "" {
		return
	}
	hit := obsBlockedHit{
		TS:         ts,
		TimeStr:    time.Unix(ts, 0).Format("15:04:05"),
		ClientIP:   clientIP,
		ClientName: c.clientDisplayNameLocked(clientIP),
		Domain:     d,
		Reason:     reason,
	}
	if len(c.blockedHistory) < obsMaxBlockedHist {
		c.blockedHistory = append(c.blockedHistory, hit)
	}
	copy(c.blockedHistory[1:], c.blockedHistory[:len(c.blockedHistory)-1])
	c.blockedHistory[0] = hit
}

func (c *observatoryCollector) parseDnsLineLocked(line string, ts int64) {
	ev := c.parseDnsLineEventLocked(line, ts)
	if ev != nil {
		if ev.isQuery {
			daypartMgr.onDnsQuery(ev.src, ev.dom, ev.ts)
		} else {
			daypartMgr.onDnsResolved(ev.dom, ev.ip)
		}
	}
}

func (c *observatoryCollector) parseDnsLineEventLocked(line string, ts int64) *obsDnsEvent {
	qid := ""
	if qm := reDnsQID.FindStringSubmatch(line); qm != nil {
		qid = qm[1]
	}
	if m := reDnsQuery.FindStringSubmatch(line); m != nil {
		qtype := strings.ToUpper(m[1])
		dom := strings.ToLower(strings.TrimSuffix(m[2], "."))
		src := m[3]
		c.dnsLookups++
		c.recordClientDomainLocked(src, dom, false, ts)
		if qid != "" {
			if len(c.pendingDns) >= 256 {
				for k, v := range c.pendingDns {
					if ts-v.TS > 25 {
						delete(c.pendingDns, k)
					}
				}
				if len(c.pendingDns) >= 256 {
					var oldestK string
					var oldestTS int64 = math.MaxInt64
					for k, v := range c.pendingDns {
						if v.TS < oldestTS {
							oldestTS = v.TS
							oldestK = k
						}
					}
					if oldestK != "" {
						delete(c.pendingDns, oldestK)
					}
				}
			}
			c.pendingDns[qid] = obsPendingDns{ClientIP: src, Domain: dom, QType: qtype, TS: ts}
		}
		c.appendDnsQueryLocked(qid, src, dom, qtype, "pending", "", ts)
		return &obsDnsEvent{isQuery: true, src: src, dom: dom, ts: ts}
	}
	if m := reDnsBlock.FindStringSubmatch(line); m != nil {
		dom := strings.ToLower(strings.TrimSuffix(m[1], "."))
		ans := m[2]
		src, qtype := "", "A"
		if qid != "" {
			if p, ok := c.pendingDns[qid]; ok {
				src = p.ClientIP
				if p.QType != "" {
					qtype = p.QType
				}
				delete(c.pendingDns, qid)
			}
		}
		c.dnsBlocked++
		c.recordClientDomainLocked(src, dom, true, ts)
		c.appendDnsQueryLocked(qid, src, dom, qtype, "blocked", ans, ts)
		c.appendBlockedHitLocked(src, dom, "Ad Blocker ("+ans+")", ts)
		return nil
	}
	if m := reDnsReply.FindStringSubmatch(line); m != nil {
		dom := strings.ToLower(strings.TrimSuffix(m[1], "."))
		ip := m[2]
		status := "resolved"
		isCached := reDnsCached.MatchString(line)
		if isCached {
			status = "cached"
		}
		// Count cache hit at most once per unique dnsmasq query ID (multi-IP answers log multiple lines).
		alreadyCounted := false
		if qid != "" {
			for i := 0; i < len(c.dnsQueries) && i < 24; i++ {
				if c.dnsQueries[i].ID == qid && c.dnsQueries[i].Domain == dom && c.dnsQueries[i].Status == "cached" {
					alreadyCounted = true
					break
				}
			}
		}
		if isCached && !alreadyCounted {
			c.dnsCacheHits++
		}
		src, qtype := "", "A"
		if qid != "" {
			if p, ok := c.pendingDns[qid]; ok {
				src = p.ClientIP
				if p.QType != "" {
					qtype = p.QType
				}
			}
		}
		c.putIPDomainLocked(ip, dom, ts)
		c.appendDnsQueryLocked(qid, src, dom, qtype, status, ip, ts)
		return &obsDnsEvent{isQuery: false, dom: dom, ip: ip, ts: ts}
	}
	if m := reDnsNxdomain.FindStringSubmatch(line); m != nil {
		dom := strings.ToLower(strings.TrimSuffix(m[1], "."))
		ans := m[2]
		src, qtype := "", "A"
		if qid != "" {
			if p, ok := c.pendingDns[qid]; ok {
				src = p.ClientIP
				if p.QType != "" {
					qtype = p.QType
				}
				delete(c.pendingDns, qid)
			}
		}
		c.appendDnsQueryLocked(qid, src, dom, qtype, "nxdomain", ans, ts)
	}
	return nil
}

func (c *observatoryCollector) tailDnsLog() {
	st, err := os.Stat(obsDnsLogPath)
	if err != nil {
		return
	}
	f, err := os.Open(obsDnsLogPath)
	if err != nil {
		return
	}
	defer f.Close()

	var inode uint64
	if sys, ok := st.Sys().(*syscall.Stat_t); ok {
		inode = sys.Ino
	}

	var events []obsDnsEvent
	needHup := false

	c.mu.Lock()
	if inode != c.dnsLogInode || st.Size() < c.dnsLogOffset {
		c.dnsLogInode = inode
		c.dnsLogOffset = 0
	}
	if st.Size() == c.dnsLogOffset {
		c.mu.Unlock()
		return
	}
	if _, err := f.Seek(c.dnsLogOffset, io.SeekStart); err != nil {
		c.mu.Unlock()
		return
	}
	nowS := time.Now().Unix()
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 4096), 32768)
	linesRead := 0
	for sc.Scan() && linesRead < 1500 {
		if ev := c.parseDnsLineEventLocked(sc.Text(), nowS); ev != nil {
			events = append(events, *ev)
		}
		linesRead++
	}
	if off, err := f.Seek(0, io.SeekCurrent); err == nil {
		c.dnsLogOffset = off
	}
	// Truncate RAM log once it grows past 512KB so RAM never leaks
	if st.Size() > obsDnsMaxBytes {
		_ = os.Truncate(obsDnsLogPath, 0)
		c.dnsLogOffset = 0
		needHup = true
	}
	c.mu.Unlock()

	if needHup {
		_ = runCmdTimeout(5*time.Second, "killall", "-HUP", "dnsmasq")
	}
	dispatchObsDnsEvents(events)
}

// ==================== CONNTRACK & CLIENTS ====================

type rawConnFlow struct {
	SrcIP    string
	DstIP    string
	Proto    string
	Port     int
	Bytes    uint64
	BytesIn  uint64
	BytesOut uint64
	Domain   string
}

func isPrivateIP(ipStr string) bool {
	ip := net.ParseIP(ipStr)
	if ip == nil {
		return false
	}
	if ip.IsMulticast() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
		return true
	}
	if v4 := ip.To4(); v4 != nil {
		return v4[0] == 10 || (v4[0] == 172 && v4[1] >= 16 && v4[1] <= 31) || (v4[0] == 192 && v4[1] == 168) || v4[0] >= 224
	}
	return false
}

func parseConntrackFile(path string) []rawConnFlow {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	out := make([]rawConnFlow, 0, 256)
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 4096), 65536)
	for sc.Scan() {
		line := sc.Text()
		fields := strings.Fields(line)
		if len(fields) < 6 {
			continue
		}
		proto := strings.ToUpper(fields[2])
		if proto != "TCP" && proto != "UDP" {
			continue
		}
		src, dst := "", ""
		dport := 0
		var bytesOut, bytesIn uint64
		bytesIdx := 0
		for _, fd := range fields {
			if src == "" && strings.HasPrefix(fd, "src=") {
				src = fd[4:]
			} else if dst == "" && strings.HasPrefix(fd, "dst=") {
				dst = fd[4:]
			} else if dport == 0 && strings.HasPrefix(fd, "dport=") {
				if p, err := strconv.Atoi(fd[6:]); err == nil {
					dport = p
				}
			} else if strings.HasPrefix(fd, "bytes=") {
				if b, err := strconv.ParseUint(fd[6:], 10, 64); err == nil {
					if bytesIdx == 0 {
						bytesOut = b // orig dir: LAN client -> internet (upload)
					} else {
						bytesIn += b // reply dir: internet -> LAN client (download)
					}
					bytesIdx++
				}
			}
		}
		if src == "" || dst == "" || !isPrivateIP(src) || isPrivateIP(dst) || dst == "255.255.255.255" {
			continue
		}
		// Skip multicast/SSDP/mDNS noise in Live Connections
		if dport == 5353 || dport == 1900 || dport == 137 || dport == 138 || dport == 67 || dport == 68 {
			continue
		}
		out = append(out, rawConnFlow{SrcIP: src, DstIP: dst, Proto: proto, Port: dport, Bytes: bytesOut + bytesIn, BytesIn: bytesIn, BytesOut: bytesOut})
	}
	return out
}

func obsGuessDeviceType(name, mac string) string {
	n := strings.ToLower(name)
	switch {
	case strings.Contains(n, "iphone") || strings.Contains(n, "ipad") || strings.Contains(n, "mac") || strings.Contains(n, "apple"):
		return "apple"
	case strings.Contains(n, "desktop") || strings.Contains(n, "laptop") || strings.Contains(n, "win") || strings.Contains(n, "pc"):
		return "windows"
	case strings.Contains(n, "tv") || strings.Contains(n, "roku") || strings.Contains(n, "fire") || strings.Contains(n, "lg") || strings.Contains(n, "bravia"):
		return "tv"
	case strings.Contains(n, "cam") || strings.Contains(n, "nvr") || strings.Contains(n, "hik"):
		return "camera"
	case strings.Contains(n, "esp") || strings.Contains(n, "tuya") || strings.Contains(n, "plug") || strings.Contains(n, "bulb"):
		return "iot"
	case strings.Contains(n, "poco") || strings.Contains(n, "realme") || strings.Contains(n, "vivo") || strings.Contains(n, "redmi") || strings.Contains(n, "oneplus") || strings.Contains(n, "samsung") || strings.Contains(n, "galaxy") || strings.Contains(n, "pixel") || strings.Contains(n, "android"):
		return "phone"
	case strings.Contains(n, "jidu") || strings.Contains(n, "router") || strings.Contains(n, "maxnet"):
		return "router"
	}
	return "device"
}

func (c *observatoryCollector) collectClientsAndConntrack(now time.Time) {
	nowS := now.Unix()
	timeStr := now.Format("15:04:05")

	// Read ARP online set
	arpOnline := make(map[string]bool)
	macToIP := make(map[string]string)
	if raw, err := os.ReadFile("/proc/net/arp"); err == nil {
		for i, line := range strings.Split(string(raw), "\n") {
			if i == 0 {
				continue
			}
			fd := strings.Fields(line)
			if len(fd) >= 4 {
				ip, flags, mac := fd[0], fd[2], strings.ToLower(fd[3])
				if flags == "0x2" && mac != "00:00:00:00:00:00" {
					arpOnline[ip] = true
				}
				macToIP[mac] = ip
			}
		}
	}

	// Read custom friendly names if present
	friendly := make(map[string]string)
	if raw, err := os.ReadFile("/etc/maxnet_client_names.json"); err == nil {
		_ = json.Unmarshal(raw, &friendly)
	}

	// Read DHCP leases
	clientsMap := make(map[string]*obsClientSummary)
	if raw, err := os.ReadFile("/tmp/dhcp.leases"); err == nil {
		for _, line := range strings.Split(string(raw), "\n") {
			fd := strings.Fields(line)
			if len(fd) < 4 {
				continue
			}
			mac := strings.ToLower(fd[1])
			ip := fd[2]
			name := fd[3]
			if fn, ok := friendly[mac]; ok && fn != "" {
				name = fn
			} else if name == "*" || name == "" {
				if len(mac) >= 5 {
					name = "Device " + mac[len(mac)-5:]
				} else {
					name = ip
				}
			}
			clientsMap[ip] = &obsClientSummary{
				IP:         ip,
				MAC:        mac,
				Name:       name,
				DeviceType: obsGuessDeviceType(name, mac),
				Connection: "Wired",
				Band:       "Wired",
				APName:     "Main Router",
				Online:     arpOnline[ip],
			}
		}
	}

	// Merge live Wi-Fi stations (band, signal, retries, bitrate)
	c.mu.RLock()
	radiosSnap := append([]obsRadioInfo(nil), c.radios...)
	c.mu.RUnlock()
	for _, r := range radiosSnap {
		for _, st := range r.Stations {
			ip := macToIP[strings.ToLower(st.MAC)]
			if ip == "" {
				continue
			}
			cl, ok := clientsMap[ip]
			if !ok {
				continue
			}
			cl.Online = true
			cl.Connection = r.Band
			cl.Band = r.Band
			cl.SignalDbm = st.SignalDbm
			cl.RetryPct = st.RetryPct
			cl.TxBitrate = st.TxBitrate
		}
	}

	flows := parseConntrackFile("/proc/net/nf_conntrack")

	c.mu.Lock()
	clientBytes := make(map[string]uint64)
	clientBytesIn := make(map[string]uint64)
	clientBytesOut := make(map[string]uint64)
	clientConns := make(map[string]int)
	clientBestFlow := make(map[string]obsLiveConn)
	newSeen := make(map[string]int64, len(flows))
	for ip, cl := range clientsMap {
		if cl.Name != "" {
			c.ipToClientName[ip] = cl.Name
		}
	}

	for _, fl := range flows {
		clientBytes[fl.SrcIP] += fl.Bytes
		clientBytesIn[fl.SrcIP] += fl.BytesIn
		clientBytesOut[fl.SrcIP] += fl.BytesOut
		clientConns[fl.SrcIP]++
		meta, hasDom := c.ipToDomain[fl.DstIP]
		dom := fl.DstIP
		appKey, appName := "", ""
		if hasDom {
			dom = meta.Domain
			appKey = meta.AppKey
			appName = meta.AppName
		} else if fl.Port == 53 {
			appKey, appName = "cloudflare", "DNS"
			if fl.DstIP == "8.8.8.8" || fl.DstIP == "8.8.4.4" {
				appKey, appName = "google", "Google DNS"
			}
		}
		fk := fmt.Sprintf("%s|%s|%s|%d", fl.SrcIP, fl.DstIP, fl.Proto, fl.Port)
		prevF := c.flowBytePrev[fk]
		dOut := uint64(0)
		dIn := uint64(0)
		if fl.BytesOut >= prevF[0] {
			dOut = fl.BytesOut - prevF[0]
		} else {
			dOut = fl.BytesOut
		}
		if fl.BytesIn >= prevF[1] {
			dIn = fl.BytesIn - prevF[1]
		} else {
			dIn = fl.BytesIn
		}
		c.flowBytePrev[fk] = [2]uint64{fl.BytesOut, fl.BytesIn}
		if hasDom {
			root := obsRootDomain(dom)
			if gd, ok := c.globalDom[appKey]; ok {
				if dIn+dOut > 0 {
					gd.BytesIn += dIn
					gd.BytesOut += dOut
					gd.Bytes += dIn + dOut
				}
				gd.Clients[fl.SrcIP] = struct{}{}
			}
			dm, ok := c.devDomains[fl.SrcIP]
			if !ok {
				dm = make(map[string]*obsDeviceDomain)
				c.devDomains[fl.SrcIP] = dm
			}
			dd, ok2 := dm[root]
			if !ok2 {
				dd = &obsDeviceDomain{Domain: root, AppKey: appKey, AppName: appName, LastTS: nowS}
				dm[root] = dd
			}
			dd.BytesIn += dIn
			dd.BytesOut += dOut
			dd.Bytes = dd.BytesIn + dd.BytesOut
			if dIn+dOut > 0 {
				dd.LastTS = nowS
			}
		}
		clName := fl.SrcIP
		devType := "device"
		if cl, ok := clientsMap[fl.SrcIP]; ok {
			clName = cl.Name
			devType = cl.DeviceType
			cl.Online = true
		}
		newSeen[fk] = nowS
		startTS, okStart := c.flowStartTS[fk]
		if !okStart || startTS <= 0 {
			startTS = nowS
			c.flowStartTS[fk] = startTS
		}
		lastAct, okAct := c.flowLastActive[fk]
		if !okAct || dIn+dOut > 0 || lastAct <= 0 {
			lastAct = nowS
			c.flowLastActive[fk] = lastAct
		}
		flowState := "active"
		if nowS-lastAct > 20 {
			flowState = "idle"
		}
		durSec := nowS - startTS
		if durSec < 0 {
			durSec = 0
		}
		geo, hasGeo := c.geoCache[fl.DstIP]
		if !hasGeo && !isPrivateIP(fl.DstIP) && len(c.geoPending) < 256 {
			c.geoPending[fl.DstIP] = struct{}{}
		}
		lc := obsLiveConn{
			TS:          nowS,
			StartTS:     startTS,
			LastTS:      lastAct,
			DurationSec: durSec,
			State:       flowState,
			TimeStr:     timeStr,
			ClientIP:    fl.SrcIP,
			ClientName:  clName,
			DeviceType:  devType,
			DstIP:       fl.DstIP,
			Domain:      dom,
			AppKey:      appKey,
			AppName:     appName,
			Proto:       fl.Proto,
			Port:        fl.Port,
			Bytes:       fl.Bytes,
			BytesIn:     fl.BytesIn,
			BytesOut:    fl.BytesOut,
			Country:     geo.Country,
			CountryCode: geo.CountryCode,
			City:        geo.City,
			Lat:         geo.Lat,
			Lon:         geo.Lon,
			ASN:         geo.ASN,
			ISP:         geo.ISP,
			Org:         geo.Org,
			Hosting:     geo.Hosting,
			ReverseDNS:  geo.ReverseDNS,
		}
		if prev, ok := clientBestFlow[fl.SrcIP]; !ok || (appKey != "" && prev.AppKey == "") || fl.Bytes > prev.Bytes {
			clientBestFlow[fl.SrcIP] = lc
		}
		if hasGeo && geo.CountryCode != "" && (dIn+dOut > 0 || !isPrevSeen(c.seenFlowKeys, fk)) {
			c.recordCountryBucketLocked(nowS, geo, fl.SrcIP, fl.DstIP, fl.Proto, fl.Port, dom, dIn, dOut, !isPrevSeen(c.seenFlowKeys, fk))
		}
		if _, already := c.seenFlowKeys[fk]; !already {
			c.liveConns = append([]obsLiveConn{lc}, c.liveConns...)
			if len(c.liveConns) > obsMaxLiveConns {
				c.liveConns = c.liveConns[:obsMaxLiveConns]
			}
		} else {
			// Update bytes, timeline & lifecycle on existing live entry
			for idx := range c.liveConns {
				if c.liveConns[idx].ClientIP == fl.SrcIP && c.liveConns[idx].DstIP == fl.DstIP && c.liveConns[idx].Proto == fl.Proto && c.liveConns[idx].Port == fl.Port {
					c.liveConns[idx].Bytes = fl.Bytes
					c.liveConns[idx].BytesIn = fl.BytesIn
					c.liveConns[idx].BytesOut = fl.BytesOut
					c.liveConns[idx].LastTS = lastAct
					c.liveConns[idx].DurationSec = durSec
					c.liveConns[idx].State = flowState
					if c.liveConns[idx].StartTS <= 0 {
						c.liveConns[idx].StartTS = startTS
					}
					break
				}
			}
		}
	}
	// Mark flows no longer present in conntrack as "closed" so timeline lifecycle stays accurate
	for idx := range c.liveConns {
		lfk := fmt.Sprintf("%s|%s|%s|%d", c.liveConns[idx].ClientIP, c.liveConns[idx].DstIP, c.liveConns[idx].Proto, c.liveConns[idx].Port)
		if _, alive := newSeen[lfk]; !alive && c.liveConns[idx].State != "closed" {
			c.liveConns[idx].State = "closed"
			if c.liveConns[idx].StartTS > 0 && c.liveConns[idx].LastTS >= c.liveConns[idx].StartTS {
				c.liveConns[idx].DurationSec = c.liveConns[idx].LastTS - c.liveConns[idx].StartTS
			}
		}
	}
	c.seenFlowKeys = newSeen
	if len(c.flowStartTS) > 4096 {
		nextStart := make(map[string]int64, len(newSeen))
		nextAct := make(map[string]int64, len(newSeen))
		for k := range newSeen {
			if v, ok := c.flowStartTS[k]; ok {
				nextStart[k] = v
			}
			if v, ok := c.flowLastActive[k]; ok {
				nextAct[k] = v
			}
		}
		c.flowStartTS = nextStart
		c.flowLastActive = nextAct
	}
	if len(c.flowBytePrev) > 4096 {
		nextPrev := make(map[string][2]uint64, len(newSeen))
		for k := range newSeen {
			if v, ok := c.flowBytePrev[k]; ok {
				nextPrev[k] = v
			}
		}
		c.flowBytePrev = nextPrev
	}
	// Periodically prune inactive client maps (prevClientB, devDomains, ipToClientName)
	if nowS-c.lastPruneTS >= 60 {
		c.lastPruneTS = nowS
		for ip, v := range c.prevClientB {
			if _, ok := clientsMap[ip]; !ok && now.Sub(v.TS) > 10*time.Minute {
				delete(c.prevClientB, ip)
			}
		}
		for ip, dm := range c.devDomains {
			if _, active := clientsMap[ip]; active {
				continue
			}
			for dom, dd := range dm {
				if nowS-dd.LastTS > 3600 {
					delete(dm, dom)
				}
			}
			if len(dm) == 0 {
				delete(c.devDomains, ip)
			}
		}
		for ip := range c.ipToClientName {
			if _, active := clientsMap[ip]; !active {
				if _, hasDom := c.devDomains[ip]; !hasDom {
					delete(c.ipToClientName, ip)
				}
			}
		}
	}

	// Compute per-device Mbps deltas & top domains
	list := make([]obsClientSummary, 0, len(clientsMap))
	for ip, cl := range clientsMap {
		tot := clientBytes[ip]
		cl.BytesTotal = tot
		cl.BytesIn = clientBytesIn[ip]
		cl.BytesOut = clientBytesOut[ip]
		cl.Conns = clientConns[ip]
		if prev, ok := c.prevClientB[ip]; ok && tot >= prev.Bytes {
			dt := now.Sub(prev.TS).Seconds()
			if dt > 0.2 {
				mbps := float64((tot-prev.Bytes)*8) / (dt * 1e6)
				if mbps < 2000 {
					cl.RxMbps = math.Round(mbps*100) / 100
				}
			}
		}
		c.prevClientB[ip] = obsPrevClientBytes{Bytes: tot, TS: now}
		if bf, ok := clientBestFlow[ip]; ok && bf.AppKey != "" {
			cl.ActiveAppKey = bf.AppKey
			cl.ActiveApp = bf.AppName
			cl.ActiveDomain = bf.Domain
		}
		if dm, ok := c.devDomains[ip]; ok && len(dm) > 0 {
			cl.DomainCount = len(dm)
			doms := buildDeviceTopDomains(dm)
			cl.TopDomains = doms
			if cl.ActiveAppKey == "" {
				cl.ActiveAppKey = doms[0].AppKey
				cl.ActiveApp = doms[0].AppName
				cl.ActiveDomain = doms[0].Domain
			}
		}
		list = append(list, *cl)
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].Online != list[j].Online {
			return list[i].Online
		}
		if list[i].RxMbps != list[j].RxMbps {
			return list[i].RxMbps > list[j].RxMbps
		}
		return list[i].BytesTotal > list[j].BytesTotal
	})
	c.clients = list
	// Also backfill geo info onto existing liveConns and refresh country aggregation
	c.backfillLiveGeoLocked()
	c.countries = c.aggregateCountriesLocked(flows)
	c.mu.Unlock()
}

// ==================== GEOIP COUNTRY LOOKUP (BATCHED, CACHED, OBSERVATORY-ONLY) ====================

const (
	obsMaxGeoCache   = 2048
	obsGeoTTLSec     = 24 * 3600
	obsGeoBatchMax   = 100
	obsGeoThrottleS  = 10
)

const obsMaxDeviceTopDomains = 7

func buildDeviceTopDomains(dm map[string]*obsDeviceDomain) []obsDomainSimple {
	doms := make([]obsDomainSimple, 0, len(dm))
	for _, d := range dm {
		doms = append(doms, obsDomainSimple{Domain: d.Domain, AppKey: d.AppKey, AppName: d.AppName, Count: d.Count, Bytes: d.Bytes})
	}
	sort.Slice(doms, func(i, j int) bool {
		if doms[i].Bytes != doms[j].Bytes {
			return doms[i].Bytes > doms[j].Bytes
		}
		return doms[i].Count > doms[j].Count
	})
	if len(doms) > obsMaxDeviceTopDomains {
		doms = doms[:obsMaxDeviceTopDomains]
	}
	return doms
}

func (c *observatoryCollector) backfillLiveGeoLocked() {
	for i := range c.liveConns {
		if g, ok := c.geoCache[c.liveConns[i].DstIP]; ok && g.CountryCode != "" {
			if c.liveConns[i].CountryCode == "" {
				c.liveConns[i].Country = g.Country
				c.liveConns[i].CountryCode = g.CountryCode
				c.liveConns[i].City = g.City
				c.liveConns[i].Lat = g.Lat
				c.liveConns[i].Lon = g.Lon
			}
			if c.liveConns[i].ASN == "" && g.ASN != "" {
				c.liveConns[i].ASN = g.ASN
			}
			if c.liveConns[i].ISP == "" && g.ISP != "" {
				c.liveConns[i].ISP = g.ISP
			}
			if c.liveConns[i].Org == "" && g.Org != "" {
				c.liveConns[i].Org = g.Org
			}
			if g.Hosting {
				c.liveConns[i].Hosting = true
			}
			if c.liveConns[i].ReverseDNS == "" && g.ReverseDNS != "" {
				c.liveConns[i].ReverseDNS = g.ReverseDNS
			}
		}
	}
}

func obsProtoLabel(proto string, port int) string {
	p := strings.ToUpper(proto)
	switch {
	case p == "TCP" && port == 443:
		return "HTTPS"
	case p == "UDP" && port == 443:
		return "QUIC"
	case port == 53:
		return "DNS"
	case p == "TCP" && port == 80:
		return "HTTP"
	case p == "UDP" && port == 123:
		return "NTP"
	case p == "TCP" && port == 22:
		return "SSH"
	case p == "TCP" && (port == 853 || port == 5228):
		return "TLS"
	case p != "":
		return p
	default:
		return ""
	}
}

func obsCanonicalCountryName(name, cc string) string {
	s := strings.TrimSpace(name)
	if s == "" {
		s = strings.ToUpper(strings.TrimSpace(cc))
	}
	if s == "The Netherlands" {
		return "Netherlands"
	}
	if s == "United States of America" {
		return "United States"
	}
	return s
}

func isPrevSeen(m map[string]int64, k string) bool {
	_, ok := m[k]
	return ok
}

func appendCountryBucketDelta(buckets []obsCountryBucket, slotTS int64, maxBuckets int, g obsGeoInfo, srcIP, dstIP, proto string, port int, dom string, dIn, dOut uint64, isNew bool) []obsCountryBucket {
	var b *obsCountryBucket
	if n := len(buckets); n > 0 && buckets[n-1].TS == slotTS {
		b = &buckets[n-1]
	} else {
		buckets = append(buckets, obsCountryBucket{TS: slotTS, Items: make(map[string]*obsCountryBucketItem)})
		if len(buckets) > maxBuckets {
			buckets = append([]obsCountryBucket(nil), buckets[len(buckets)-maxBuckets:]...)
		}
		b = &buckets[len(buckets)-1]
	}
	it, ok := b.Items[g.CountryCode]
	if !ok {
		it = &obsCountryBucketItem{
			CountryCode: g.CountryCode,
			Country:     obsCanonicalCountryName(g.Country, g.CountryCode),
			City:        g.City,
			Lat:         g.Lat,
			Lon:         g.Lon,
			SampleIP:    dstIP,
			Domains:     make(map[string]struct{}),
			Devices:     make(map[string]struct{}),
			Protos:      make(map[string]int),
		}
		b.Items[g.CountryCode] = it
	}
	if isNew {
		it.Flows++
	}
	it.BytesIn += dIn
	it.BytesOut += dOut
	if it.SampleIP == "" {
		it.SampleIP = dstIP
	}
	if srcIP != "" {
		it.Devices[srcIP] = struct{}{}
	}
	if pl := obsProtoLabel(proto, port); pl != "" && len(it.Protos) < 8 {
		it.Protos[pl]++
	}
	if dom != "" && len(it.Domains) < 16 {
		root := obsRootDomain(dom)
		if root != "" && !strings.EqualFold(root, it.Country) {
			it.Domains[root] = struct{}{}
		}
	}
	return buckets
}

func (c *observatoryCollector) recordCountryBucketLocked(nowS int64, g obsGeoInfo, srcIP, dstIP, proto string, port int, dom string, dIn, dOut uint64, isNew bool) {
	c.countryMinBuckets = appendCountryBucketDelta(c.countryMinBuckets, (nowS/60)*60, 60, g, srcIP, dstIP, proto, port, dom, dIn, dOut, isNew)
	c.countryQtrBuckets = appendCountryBucketDelta(c.countryQtrBuckets, (nowS/900)*900, 96, g, srcIP, dstIP, proto, port, dom, dIn, dOut, isNew)
}

func finalizeCountryStats(out []obsCountryStat, grandBytes uint64) []obsCountryStat {
	sort.Slice(out, func(i, j int) bool {
		if out[i].Bytes != out[j].Bytes {
			return out[i].Bytes > out[j].Bytes
		}
		return out[i].Flows > out[j].Flows
	})
	if len(out) > 24 {
		out = out[:24]
	}
	// Largest-remainder rounding in tenths of a percent so percentages sum to exactly 100.0%.
	if grandBytes > 0 && len(out) > 0 {
		var shownTotal uint64
		for i := range out {
			shownTotal += out[i].Bytes
		}
		if shownTotal > 0 {
			type remItem struct {
				idx int
				rem float64
			}
			tenths := make([]int, len(out))
			rems := make([]remItem, len(out))
			sum := 0
			for i := range out {
				exact := (float64(out[i].Bytes) * 1000.0) / float64(shownTotal)
				fl := int(math.Floor(exact))
				tenths[i] = fl
				rems[i] = remItem{idx: i, rem: exact - float64(fl)}
				sum += fl
			}
			left := 1000 - sum
			sort.Slice(rems, func(i, j int) bool {
				if rems[i].rem != rems[j].rem {
					return rems[i].rem > rems[j].rem
				}
				return out[rems[i].idx].Bytes > out[rems[j].idx].Bytes
			})
			for k := 0; k < left && k < len(rems); k++ {
				tenths[rems[k].idx]++
			}
			for i := range out {
				out[i].SharePct = float64(tenths[i]) / 10.0
			}
		}
	}
	return out
}

func aggregateCountryBuckets(buckets []obsCountryBucket, cutoff int64) []obsCountryStat {
	type acc struct {
		stat    obsCountryStat
		domains map[string]struct{}
		devices map[string]struct{}
		protos  map[string]int
	}
	byCC := make(map[string]*acc)
	var grandBytes uint64
	for _, b := range buckets {
		if b.TS < cutoff {
			continue
		}
		for cc, it := range b.Items {
			a, ok := byCC[cc]
			if !ok {
				a = &acc{
					stat: obsCountryStat{
						CountryCode: it.CountryCode,
						Country:     it.Country,
						City:        it.City,
						Lat:         it.Lat,
						Lon:         it.Lon,
						SampleIP:    it.SampleIP,
					},
					domains: make(map[string]struct{}),
					devices: make(map[string]struct{}),
					protos:  make(map[string]int),
				}
				byCC[cc] = a
			}
			a.stat.Flows += it.Flows
			a.stat.BytesIn += it.BytesIn
			a.stat.BytesOut += it.BytesOut
			tot := it.BytesIn + it.BytesOut
			a.stat.Bytes += tot
			grandBytes += tot
			if a.stat.SampleIP == "" {
				a.stat.SampleIP = it.SampleIP
			}
			for d := range it.Domains {
				a.domains[d] = struct{}{}
			}
			for dev := range it.Devices {
				a.devices[dev] = struct{}{}
			}
			for p, cnt := range it.Protos {
				a.protos[p] += cnt
			}
		}
	}
	out := make([]obsCountryStat, 0, len(byCC))
	for _, a := range byCC {
		a.stat.DeviceCount = len(a.devices)
		a.stat.DomainCount = len(a.domains)
		allDoms := make([]string, 0, len(a.domains))
		for d := range a.domains {
			allDoms = append(allDoms, d)
		}
		sort.Strings(allDoms)
		if len(allDoms) > 5 {
			allDoms = allDoms[:5]
		}
		a.stat.TopDomains = allDoms
		if len(a.protos) > 0 {
			type kv struct {
				k string
				v int
			}
			plist := make([]kv, 0, len(a.protos))
			for k, v := range a.protos {
				plist = append(plist, kv{k, v})
			}
			sort.Slice(plist, func(i, j int) bool {
				if plist[i].v != plist[j].v {
					return plist[i].v > plist[j].v
				}
				return plist[i].k < plist[j].k
			})
			for i := 0; i < len(plist) && i < 3; i++ {
				a.stat.TopProtos = append(a.stat.TopProtos, plist[i].k)
			}
		}
		out = append(out, a.stat)
	}
	return finalizeCountryStats(out, grandBytes)
}

func (c *observatoryCollector) aggregateCountriesLocked(flows []rawConnFlow) []obsCountryStat {
	type acc struct {
		stat    obsCountryStat
		domains map[string]struct{}
		devices map[string]struct{}
		protos  map[string]int
	}
	byCC := make(map[string]*acc)
	var grandBytes uint64
	addEntry := func(srcIP, dstIP, proto string, port int, b, bIn, bOut uint64) {
		g, ok := c.geoCache[dstIP]
		if !ok || g.CountryCode == "" {
			return
		}
		a, exists := byCC[g.CountryCode]
		if !exists {
			a = &acc{
				stat: obsCountryStat{
					CountryCode: g.CountryCode,
					Country:     obsCanonicalCountryName(g.Country, g.CountryCode),
					City:        g.City,
					Lat:         g.Lat,
					Lon:         g.Lon,
					SampleIP:    dstIP,
				},
				domains: make(map[string]struct{}),
				devices: make(map[string]struct{}),
				protos:  make(map[string]int),
			}
			byCC[g.CountryCode] = a
		}
		// Keep total strictly equal to bytes_in + bytes_out when split counters exist.
		tot := b
		if bIn+bOut > 0 {
			tot = bIn + bOut
		} else {
			bIn = b
		}
		a.stat.Flows++
		a.stat.Bytes += tot
		a.stat.BytesIn += bIn
		a.stat.BytesOut += bOut
		grandBytes += tot
		if a.stat.SampleIP == "" {
			a.stat.SampleIP = dstIP
		}
		if srcIP != "" {
			a.devices[srcIP] = struct{}{}
		}
		if pl := obsProtoLabel(proto, port); pl != "" {
			a.protos[pl]++
		}
		if meta, hasDom := c.ipToDomain[dstIP]; hasDom && meta.Domain != "" {
			root := obsRootDomain(meta.Domain)
			if root != "" && !strings.EqualFold(root, a.stat.Country) {
				a.domains[root] = struct{}{}
			}
		}
	}
	if len(flows) > 0 {
		for _, fl := range flows {
			addEntry(fl.SrcIP, fl.DstIP, fl.Proto, fl.Port, fl.Bytes, fl.BytesIn, fl.BytesOut)
		}
	}
	// Supplement with recent liveConns so globe stays populated even between quiet ticks
	if len(byCC) == 0 {
		for _, lc := range c.liveConns {
			addEntry(lc.ClientIP, lc.DstIP, lc.Proto, lc.Port, lc.Bytes, lc.BytesIn, lc.BytesOut)
		}
	}
	out := make([]obsCountryStat, 0, len(byCC))
	for _, a := range byCC {
		a.stat.DeviceCount = len(a.devices)
		a.stat.DomainCount = len(a.domains)
		allDoms := make([]string, 0, len(a.domains))
		for d := range a.domains {
			allDoms = append(allDoms, d)
		}
		sort.Strings(allDoms)
		if len(allDoms) > 5 {
			allDoms = allDoms[:5]
		}
		a.stat.TopDomains = allDoms
		if len(a.protos) > 0 {
			type kv struct {
				k string
				v int
			}
			plist := make([]kv, 0, len(a.protos))
			for k, v := range a.protos {
				plist = append(plist, kv{k, v})
			}
			sort.Slice(plist, func(i, j int) bool {
				if plist[i].v != plist[j].v {
					return plist[i].v > plist[j].v
				}
				return plist[i].k < plist[j].k
			})
			for i := 0; i < len(plist) && i < 3; i++ {
				a.stat.TopProtos = append(a.stat.TopProtos, plist[i].k)
			}
		}
		out = append(out, a.stat)
	}
	return finalizeCountryStats(out, grandBytes)
}

func (c *observatoryCollector) maybeResolveGeo(nowS int64) {
	c.mu.Lock()
	if !c.enabled || c.geoInflight {
		c.mu.Unlock()
		return
	}
	needRouterGeo := !c.routerGeoDone
	if !needRouterGeo && (len(c.geoPending) == 0 || nowS-c.lastGeoLookup < obsGeoThrottleS) {
		c.mu.Unlock()
		return
	}
	batch := make([]string, 0, obsGeoBatchMax)
	for ip := range c.geoPending {
		if g, ok := c.geoCache[ip]; ok && nowS-g.TS < obsGeoTTLSec {
			delete(c.geoPending, ip)
			continue
		}
		batch = append(batch, ip)
		delete(c.geoPending, ip)
		if len(batch) >= obsGeoBatchMax {
			break
		}
	}
	if !needRouterGeo && len(batch) == 0 {
		c.mu.Unlock()
		return
	}
	c.geoInflight = true
	c.lastGeoLookup = nowS
	c.mu.Unlock()

	go c.resolveGeoWorker(batch, needRouterGeo)
}

func (c *observatoryCollector) evictGeoCacheLocked(nowS int64) {
	if len(c.geoCache) < obsMaxGeoCache {
		return
	}
	for k, v := range c.geoCache {
		if nowS-v.TS >= obsGeoTTLSec {
			delete(c.geoCache, k)
		}
	}
	if len(c.geoCache) < obsMaxGeoCache {
		return
	}
	type geoAge struct {
		k  string
		ts int64
	}
	ages := make([]geoAge, 0, len(c.geoCache))
	for k, v := range c.geoCache {
		ages = append(ages, geoAge{k: k, ts: v.TS})
	}
	sort.Slice(ages, func(i, j int) bool { return ages[i].ts < ages[j].ts })
	target := obsMaxGeoCache - obsMaxGeoCache/4
	for i := 0; i < len(ages) && len(c.geoCache) > target; i++ {
		delete(c.geoCache, ages[i].k)
	}
}

func (c *observatoryCollector) resolveGeoWorker(ips []string, fetchRouter bool) {
	defer func() {
		c.mu.Lock()
		c.geoInflight = false
		c.mu.Unlock()
	}()
	client := &http.Client{Timeout: 6 * time.Second}
	nowS := time.Now().Unix()

	if fetchRouter {
		resp, err := client.Get("http://ip-api.com/json/?fields=status,query,country,countryCode,city,lat,lon")
		if err == nil {
			var rg struct {
				Status      string  `json:"status"`
				Query       string  `json:"query"`
				Country     string  `json:"country"`
				CountryCode string  `json:"countryCode"`
				City        string  `json:"city"`
				Lat         float64 `json:"lat"`
				Lon         float64 `json:"lon"`
			}
			if json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&rg) == nil && rg.Status == "success" {
				c.mu.Lock()
				c.routerGeo = obsRouterGeo{
					Country:     rg.Country,
					CountryCode: rg.CountryCode,
					City:        rg.City,
					Lat:         rg.Lat,
					Lon:         rg.Lon,
					IP:          rg.Query,
				}
				c.routerGeoDone = true
				c.mu.Unlock()
			}
			_ = resp.Body.Close()
		}
	}

	if len(ips) == 0 {
		return
	}
	payload, err := json.Marshal(ips)
	if err != nil {
		return
	}
	resp, err := client.Post("http://ip-api.com/batch?fields=status,query,country,countryCode,city,lat,lon,as,isp,org,hosting,reverse", "application/json", bytes.NewReader(payload))
	if err != nil {
		return
	}
	defer resp.Body.Close()
	var results []struct {
		Status      string  `json:"status"`
		Query       string  `json:"query"`
		Country     string  `json:"country"`
		CountryCode string  `json:"countryCode"`
		City        string  `json:"city"`
		Lat         float64 `json:"lat"`
		Lon         float64 `json:"lon"`
		AS          string  `json:"as"`
		ISP         string  `json:"isp"`
		Org         string  `json:"org"`
		Hosting     bool    `json:"hosting"`
		Reverse     string  `json:"reverse"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 192*1024)).Decode(&results); err != nil {
		return
	}
	c.mu.Lock()
	c.evictGeoCacheLocked(nowS)
	for _, r := range results {
		if r.Status == "success" && r.Query != "" && r.CountryCode != "" {
			c.geoCache[r.Query] = obsGeoInfo{
				Country:     r.Country,
				CountryCode: r.CountryCode,
				City:        r.City,
				Lat:         r.Lat,
				Lon:         r.Lon,
				ASN:         r.AS,
				ISP:         r.ISP,
				Org:         r.Org,
				Hosting:     r.Hosting,
				ReverseDNS:  r.Reverse,
				RdnsChecked: r.Reverse != "",
				TS:          nowS,
			}
		} else if r.Query != "" {
			// Negative cache briefly via timestamp so we don't spam failed IPs
			c.geoCache[r.Query] = obsGeoInfo{TS: nowS}
		}
	}
	c.backfillLiveGeoLocked()
	c.countries = c.aggregateCountriesLocked(nil)
	c.mu.Unlock()
}

// ==================== SYSTEM / WIFI / PING HELPERS ====================

func detectObsWanInfo() (wanIf, wanIP, gwIP string) {
	if f, err := os.Open("/proc/net/route"); err == nil {
		sc := bufio.NewScanner(f)
		first := true
		bestMetric := int(^uint(0) >> 1)
		bestIsStub := true
		for sc.Scan() {
			if first {
				first = false
				continue
			}
			fd := strings.Fields(sc.Text())
			if !isDefaultIPv4Route(fd) {
				continue
			}
			metric, err2 := strconv.Atoi(fd[6])
			if err2 != nil {
				metric = 0
			}
			isStub := isVirtualStubIface(fd[0])
			if wanIf == "" || (bestIsStub && !isStub) || (bestIsStub == isStub && metric < bestMetric) {
				bestMetric = metric
				bestIsStub = isStub
				wanIf = fd[0]
				gwIP = ""
				if len(fd[2]) == 8 {
					if gVal, gErr := strconv.ParseUint(fd[2], 16, 32); gErr == nil && gVal != 0 {
						ip := net.IPv4(byte(gVal), byte(gVal>>8), byte(gVal>>16), byte(gVal>>24))
						if !ip.IsUnspecified() && !ip.IsLoopback() {
							gwIP = ip.String()
						}
					}
				}
			}
		}
		_ = f.Close()
	}
	if wanIf == "" {
		wanIf = "eth0"
	}
	if ifc, err := net.InterfaceByName(wanIf); err == nil {
		if addrs, aErr := ifc.Addrs(); aErr == nil {
			for _, a := range addrs {
				if ipn, ok := a.(*net.IPNet); ok {
					if v4 := ipn.IP.To4(); v4 != nil && !v4.IsLoopback() {
						wanIP = v4.String()
						break
					}
				}
			}
		}
	}
	return
}

func readIfaceBytes(iface string) (rx, tx uint64) {
	if raw, err := os.ReadFile("/sys/class/net/" + iface + "/statistics/rx_bytes"); err == nil {
		rx, _ = strconv.ParseUint(strings.TrimSpace(string(raw)), 10, 64)
	}
	if raw, err := os.ReadFile("/sys/class/net/" + iface + "/statistics/tx_bytes"); err == nil {
		tx, _ = strconv.ParseUint(strings.TrimSpace(string(raw)), 10, 64)
	}
	return
}

func (c *observatoryCollector) readCpuAndServices() (float64, map[string]float64) {
	shares := map[string]float64{"net": 0, "wifi": 0, "v2ray": 0, "cf": 0, "maxnet": 0, "other": 0}
	raw, err := os.ReadFile("/proc/stat")
	if err != nil {
		return 0, shares
	}
	var total, idle uint64
	for _, line := range strings.Split(string(raw), "\n") {
		if strings.HasPrefix(line, "cpu ") {
			fd := strings.Fields(line)[1:]
			for i, f := range fd {
				v, _ := strconv.ParseUint(f, 10, 64)
				total += v
				if i == 3 || i == 4 {
					idle += v
				}
			}
			break
		}
	}
	var cpuPct float64
	var dTotal uint64
	nowS := time.Now().Unix()
	needSvcScan := false
	c.mu.Lock()
	if c.prevCpuTotal > 0 && total > c.prevCpuTotal && idle >= c.prevCpuIdle {
		dTotal = total - c.prevCpuTotal
		dIdle := idle - c.prevCpuIdle
		cpuPct = math.Round((float64(dTotal-dIdle)/float64(dTotal))*1000) / 10
		if cpuPct < 0 {
			cpuPct = 0
		}
		if cpuPct > 100 {
			cpuPct = 100
		}
	}
	c.prevCpuTotal = total
	c.prevCpuIdle = idle
	if dTotal > 0 && (c.lastSvcScanTS == 0 || nowS-c.lastSvcScanTS >= 10) {
		needSvcScan = true
		c.lastSvcScanTS = nowS
	} else {
		for k, v := range c.lastSvcShares {
			shares[k] = v
		}
	}
	c.mu.Unlock()

	if !needSvcScan {
		return cpuPct, shares
	}
	curTicks := map[string]uint64{"net": 0, "wifi": 0, "v2ray": 0, "cf": 0, "maxnet": 0, "other": 0}
	entries, _ := os.ReadDir("/proc")
	for _, e := range entries {
		name := e.Name()
		if !e.IsDir() || len(name) == 0 || name[0] < '0' || name[0] > '9' {
			continue
		}
		commB, err := os.ReadFile("/proc/" + name + "/comm")
		if err != nil {
			continue
		}
		comm := strings.ToLower(strings.TrimSpace(string(commB)))
		statB, err := os.ReadFile("/proc/" + name + "/stat")
		if err != nil {
			continue
		}
		st := string(statB)
		rp := strings.LastIndex(st, ")")
		if rp < 0 || rp+2 >= len(st) {
			continue
		}
		fd := strings.Fields(st[rp+2:])
		if len(fd) < 13 {
			continue
		}
		ut, _ := strconv.ParseUint(fd[11], 10, 64)
		kt, _ := strconv.ParseUint(fd[12], 10, 64)
		bucket := "other"
		switch {
		case strings.Contains(comm, "v2ray") || strings.Contains(comm, "xray") || strings.Contains(comm, "tailscale"):
			bucket = "v2ray"
		case strings.Contains(comm, "cloudflared"):
			bucket = "cf"
		case strings.Contains(comm, "maxnet"):
			bucket = "maxnet"
		case strings.Contains(comm, "hostapd") || strings.Contains(comm, "wpa") || strings.Contains(comm, "ath") || strings.Contains(comm, "mt76") || strings.Contains(comm, "mac80211"):
			bucket = "wifi"
		case strings.Contains(comm, "dnsmasq") || strings.Contains(comm, "ksoftirqd") || strings.Contains(comm, "napi") || strings.Contains(comm, "odhcp"):
			bucket = "net"
		}
		curTicks[bucket] += ut + kt
	}
	c.mu.Lock()
	var sum float64
	for k, v := range curTicks {
		prev := c.prevSvcTicks[k]
		if prev > 0 && v >= prev {
			pct := math.Round((float64(v-prev)/float64(dTotal))*1000) / 10
			if pct > cpuPct {
				pct = cpuPct
			}
			shares[k] = pct
			sum += pct
		}
		c.prevSvcTicks[k] = v
	}
	if sum < cpuPct {
		shares["other"] = math.Round((shares["other"]+(cpuPct-sum))*10) / 10
	}
	c.mu.Unlock()
	return cpuPct, shares
}

func (c *observatoryCollector) readRouterHealth(wanIf, wanIP, gwIP string, cpuPct float64) obsRouterHealth {
	h := obsRouterHealth{WanIf: wanIf, WanIP: wanIP, GatewayIP: gwIP, CpuPct: cpuPct, Cores: 1}
	h.Hostname, _ = os.Hostname()
	if c.modelCache == "" {
		if raw, err := os.ReadFile("/tmp/sysinfo/model"); err == nil {
			c.modelCache = strings.TrimSpace(string(raw))
		}
	}
	if c.openwrtCache == "" {
		if raw, err := os.ReadFile("/etc/openwrt_release"); err == nil {
			for _, line := range strings.Split(string(raw), "\n") {
				if strings.HasPrefix(line, "DISTRIB_DESCRIPTION=") {
					c.openwrtCache = strings.Trim(strings.TrimPrefix(line, "DISTRIB_DESCRIPTION="), "'\"")
					break
				}
			}
		}
	}
	if c.maxnetCache == "" {
		if raw, err := os.ReadFile("/etc/maxnet_version"); err == nil {
			for _, line := range strings.Split(string(raw), "\n") {
				if strings.HasPrefix(line, "VERSION=") {
					v := strings.Trim(strings.TrimPrefix(line, "VERSION="), "'\" \r")
					if v != "" {
						c.maxnetCache = v
					}
					break
				}
			}
		}
		if c.maxnetCache == "" {
			c.maxnetCache = "v2.2.70"
		}
	}
	h.Model = c.modelCache
	h.OpenWrtVer = c.openwrtCache
	h.MaxnetVer = c.maxnetCache
	if raw, err := os.ReadFile("/proc/uptime"); err == nil {
		if fd := strings.Fields(string(raw)); len(fd) > 0 {
			if f, err2 := strconv.ParseFloat(fd[0], 64); err2 == nil {
				h.UptimeSec = int64(f)
			}
		}
	}
	if raw, err := os.ReadFile("/proc/cpuinfo"); err == nil {
		cnt := 0
		for _, line := range strings.Split(string(raw), "\n") {
			if strings.HasPrefix(line, "processor") {
				cnt++
			}
		}
		if cnt > 0 {
			h.Cores = cnt
		}
	}
	if raw, err := os.ReadFile("/proc/loadavg"); err == nil {
		if fd := strings.Fields(string(raw)); len(fd) >= 2 {
			h.Load1 = fd[0]
			h.Load5 = fd[1]
		}
	}
	var memTot, memAvail, swapTot, swapFree uint64
	if raw, err := os.ReadFile("/proc/meminfo"); err == nil {
		for _, line := range strings.Split(string(raw), "\n") {
			fd := strings.Fields(line)
			if len(fd) < 2 {
				continue
			}
			v, _ := strconv.ParseUint(fd[1], 10, 64)
			switch fd[0] {
			case "MemTotal:":
				memTot = v
			case "MemAvailable:":
				memAvail = v
			case "SwapTotal:":
				swapTot = v
			case "SwapFree:":
				swapFree = v
			}
		}
	}
	if memTot > 0 {
		if memAvail > memTot {
			memAvail = memTot
		}
		h.MemTotalMB = int(memTot / 1024)
		h.MemAvailMB = int(memAvail / 1024)
		h.MemUsedMB = int((memTot - memAvail) / 1024)
		h.MemPct = int(((memTot - memAvail) * 100) / memTot)
	}
	if swapTot > 0 && swapTot >= swapFree {
		h.ZramTotalMB = int(swapTot / 1024)
		h.ZramUsedMB = int((swapTot - swapFree) / 1024)
	}
	if raw, err := os.ReadFile("/proc/sys/net/netfilter/nf_conntrack_max"); err == nil {
		h.ConnsMax, _ = strconv.Atoi(strings.TrimSpace(string(raw)))
	}
	zones, _ := filepath.Glob("/sys/class/thermal/thermal_zone*/temp")
	for _, z := range zones {
		if raw, err := os.ReadFile(z); err == nil {
			v, _ := strconv.Atoi(strings.TrimSpace(string(raw)))
			if v > 1000 {
				v /= 1000
			}
			if v > h.TempC && v < 130 {
				h.TempC = v
			}
		}
	}
	var st syscall.Statfs_t
	if err := syscall.Statfs("/overlay", &st); err == nil && st.Blocks > 0 {
		h.FlashTotalMB = int((st.Blocks * uint64(st.Bsize)) / (1024 * 1024))
		h.FlashFreeMB = int((st.Bavail * uint64(st.Bsize)) / (1024 * 1024))
	}
	if err := syscall.Statfs("/tmp", &st); err == nil && st.Blocks > 0 {
		tot := float64(st.Blocks*uint64(st.Bsize)) / (1024 * 1024)
		free := float64(st.Bavail*uint64(st.Bsize)) / (1024 * 1024)
		h.TmpTotalMB = int(tot)
		h.TmpUsedMB = math.Round((tot-free)*10) / 10
	}
	return h
}

func readDnsResolvers() []string {
	out := make([]string, 0, 4)
	seen := make(map[string]bool)
	raw, err := os.ReadFile("/tmp/resolv.conf.d/resolv.conf.auto")
	if err != nil {
		return out
	}
	for _, line := range strings.Split(string(raw), "\n") {
		fd := strings.Fields(line)
		if len(fd) >= 2 && fd[0] == "nameserver" && !seen[fd[1]] {
			seen[fd[1]] = true
			out = append(out, fd[1])
		}
	}
	return out
}

var rePingAvg = regexp.MustCompile(`(?m)(?:round-trip|rtt)[^=]+=\s*[\d.]+/([\d.]+)/`)

func (c *observatoryCollector) probeMultiPing(gwIP string) {
	targets := []obsPingTarget{
		{Key: "cf", Label: "Cloudflare", Host: "1.1.1.1", RTTMs: -1},
		{Key: "gg", Label: "Google", Host: "8.8.8.8", RTTMs: -1},
		{Key: "gw", Label: "Gateway", Host: gwIP, RTTMs: -1},
	}
	var wg sync.WaitGroup
	for i := range targets {
		if targets[i].Host == "" {
			continue
		}
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			out, err := outputCmdTimeout(3*time.Second, "ping", "-c", "1", "-W", "1", targets[idx].Host)
			if err != nil {
				return
			}
			if m := rePingAvg.FindSubmatch(out); m != nil {
				if v, err2 := strconv.ParseFloat(string(m[1]), 64); err2 == nil {
					targets[idx].RTTMs = math.Round(v*10) / 10
					targets[idx].Online = true
				}
			}
		}(i)
	}
	wg.Wait()
	c.mu.Lock()
	c.pings = targets
	c.mu.Unlock()
}

var (
	reIwEssid   = regexp.MustCompile(`ESSID:\s*"([^"]*)"`)
	reIwChan    = regexp.MustCompile(`Channel:\s*(\d+)\s*\(([\d.]+)\s*GHz\)`)
	reIwHt      = regexp.MustCompile(`HT Mode:\s*([A-Za-z0-9+_-]+)`)
	reIwTxPwr   = regexp.MustCompile(`Tx-Power:\s*(\d+)\s*dBm`)
	reIwNoise   = regexp.MustCompile(`Noise:\s*(-?\d+)\s*dBm`)
	reIwBitrate = regexp.MustCompile(`Bit Rate:\s*([\d.]+)\s*MBit/s`)
	reIwWidth   = regexp.MustCompile(`(\d+)`)
)

func collectObsRadios() []obsRadioInfo {
	out, err := outputCmdTimeout(4*time.Second, "iwinfo")
	if err != nil {
		return nil
	}
	ifaces := make([]string, 0, 4)
	for _, line := range strings.Split(string(out), "\n") {
		if strings.Contains(line, "ESSID:") {
			if fd := strings.Fields(line); len(fd) > 0 {
				ifaces = append(ifaces, fd[0])
			}
		}
	}
	radios := make([]obsRadioInfo, 0, len(ifaces))
	for _, iface := range ifaces {
		infoB, err := outputCmdTimeout(4*time.Second, "iwinfo", iface, "info")
		if err != nil {
			continue
		}
		info := string(infoB)
		if strings.Contains(info, "Mode: Client") {
			continue
		}
		r := obsRadioInfo{Iface: iface, Band: "2.4 GHz", WidthMHz: 20, Stations: []obsRadioStation{}}
		if m := reIwEssid.FindStringSubmatch(info); m != nil {
			r.SSID = m[1]
		}
		if m := reIwChan.FindStringSubmatch(info); m != nil {
			r.Channel, _ = strconv.Atoi(m[1])
			if strings.HasPrefix(m[2], "5") || strings.HasPrefix(m[2], "6") {
				r.Band = "5 GHz"
				if strings.HasPrefix(m[2], "6") {
					r.Band = "6 GHz"
				}
			}
		}
		if m := reIwHt.FindStringSubmatch(info); m != nil {
			r.HtMode = m[1]
			if wm := reIwWidth.FindStringSubmatch(m[1]); wm != nil {
				r.WidthMHz, _ = strconv.Atoi(wm[1])
			}
		}
		if m := reIwTxPwr.FindStringSubmatch(info); m != nil {
			r.TxPowerDbm, _ = strconv.Atoi(m[1])
		}
		if m := reIwNoise.FindStringSubmatch(info); m != nil {
			r.NoiseDbm, _ = strconv.Atoi(m[1])
		}
		if m := reIwBitrate.FindStringSubmatch(info); m != nil {
			r.Bitrate, _ = strconv.ParseFloat(m[1], 64)
		}

		// Collect per-station signal + exact TX retries via `iw dev <if> station dump`
		if stB, err2 := outputCmdTimeout(4*time.Second, "iw", "dev", iface, "station", "dump"); err2 == nil {
			var cur *obsRadioStation
			var txPkts, txRetries uint64
			flush := func() {
				if cur == nil {
					return
				}
				if txPkts > 0 {
					cur.RetryPct = math.Round((float64(txRetries)/float64(txPkts))*1000) / 10
				}
				r.Stations = append(r.Stations, *cur)
				cur = nil
				txPkts, txRetries = 0, 0
			}
			for _, ln := range strings.Split(string(stB), "\n") {
				tr := strings.TrimSpace(ln)
				if strings.HasPrefix(tr, "Station ") {
					flush()
					fd := strings.Fields(tr)
					if len(fd) >= 2 {
						cur = &obsRadioStation{MAC: strings.ToLower(fd[1]), Band: r.Band}
					}
					continue
				}
				if cur == nil {
					continue
				}
				if strings.HasPrefix(tr, "signal avg:") || (cur.SignalDbm == 0 && strings.HasPrefix(tr, "signal:")) {
					if idx := strings.Index(tr, ":"); idx > 0 {
						fd := strings.Fields(tr[idx+1:])
						if len(fd) > 0 {
							cur.SignalDbm, _ = strconv.Atoi(fd[0])
						}
					}
				} else if strings.HasPrefix(tr, "tx packets:") {
					if fd := strings.Fields(tr); len(fd) >= 3 {
						txPkts, _ = strconv.ParseUint(fd[2], 10, 64)
					}
				} else if strings.HasPrefix(tr, "tx retries:") {
					if fd := strings.Fields(tr); len(fd) >= 3 {
						txRetries, _ = strconv.ParseUint(fd[2], 10, 64)
					}
				} else if strings.HasPrefix(tr, "tx bitrate:") {
					if fd := strings.Fields(tr); len(fd) >= 3 {
						cur.TxBitrate, _ = strconv.ParseFloat(fd[2], 64)
					}
				} else if strings.HasPrefix(tr, "rx bitrate:") {
					if fd := strings.Fields(tr); len(fd) >= 3 {
						cur.RxBitrate, _ = strconv.ParseFloat(fd[2], 64)
					}
				}
			}
			flush()
		}
		r.Clients = len(r.Stations)
		if r.Clients > 0 {
			sigSum := 0
			for _, s := range r.Stations {
				sigSum += s.SignalDbm
			}
			r.AvgSignal = sigSum / r.Clients
		}
		radios = append(radios, r)
	}
	return radios
}

func collectObsAccessPoints() []obsAccessPoint {
	aps := make([]obsAccessPoint, 0, 4)
	if raw, err := os.ReadFile("/tmp/mesh_nodes.json"); err == nil {
		var doc []struct {
			Name    string `json:"name"`
			IP      string `json:"ip"`
			Online  bool   `json:"online"`
			Mode    string `json:"mode"`
			Clients int    `json:"clients"`
		}
		if json.Unmarshal(raw, &doc) == nil {
			for _, n := range doc {
				aps = append(aps, obsAccessPoint{Name: n.Name, IP: n.IP, Online: n.Online, Mode: n.Mode, Clients: n.Clients})
			}
		}
	}
	return aps
}

func (c *observatoryCollector) saveHistoryLocked() {
	doc := struct {
		Week      []obsHistPoint `json:"week"`
		Day       []obsHistPoint `json:"day"`
		Hour      []obsHistPoint `json:"hour"`
		RxToday   uint64         `json:"rx_today"`
		TxToday   uint64         `json:"tx_today"`
		ResetDay  string         `json:"reset_day"`
		PeakMbps  float64        `json:"peak_mbps"`
		PeakTS    int64          `json:"peak_ts"`
	}{
		Week:     c.weekHist,
		Day:      c.dayHist,
		Hour:     c.hourHist,
		RxToday:  c.rxTodayBytes,
		TxToday:  c.txTodayBytes,
		ResetDay: c.lastResetDay,
		PeakMbps: c.peakMbps,
		PeakTS:   c.peakTS,
	}
	if b, err := json.Marshal(doc); err == nil && len(b) < 384*1024 {
		tmp := obsHistoryCachePath + ".tmp"
		if os.WriteFile(tmp, b, 0600) == nil {
			_ = os.Rename(tmp, obsHistoryCachePath)
		}
	}
}

func (c *observatoryCollector) loadHistory() {
	raw, err := os.ReadFile(obsHistoryCachePath)
	if err != nil {
		return
	}
	var doc struct {
		Week     []obsHistPoint `json:"week"`
		Day      []obsHistPoint `json:"day"`
		Hour     []obsHistPoint `json:"hour"`
		RxToday  uint64         `json:"rx_today"`
		TxToday  uint64         `json:"tx_today"`
		ResetDay string         `json:"reset_day"`
		PeakMbps float64        `json:"peak_mbps"`
		PeakTS   int64          `json:"peak_ts"`
	}
	if json.Unmarshal(raw, &doc) != nil {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.weekHist = doc.Week
	c.dayHist = doc.Day
	c.hourHist = doc.Hour
	if doc.ResetDay == time.Now().Format("2006-01-02") {
		c.rxTodayBytes = doc.RxToday
		c.txTodayBytes = doc.TxToday
		c.peakMbps = doc.PeakMbps
		c.peakTS = doc.PeakTS
		c.lastResetDay = doc.ResetDay
	}
}

// ==================== HTTP HANDLERS ====================

func extractAuthTokenFromRequest(r *http.Request) string {
	if auth := strings.TrimSpace(r.Header.Get("Authorization")); auth != "" {
		if strings.HasPrefix(strings.ToLower(auth), "bearer ") {
			return strings.TrimSpace(auth[7:])
		}
		return auth
	}
	if t := strings.TrimSpace(r.Header.Get("X-Session-Token")); t != "" {
		return t
	}
	if c, err := r.Cookie("maxnet_token"); err == nil && c.Value != "" {
		return c.Value
	}
	if t := strings.TrimSpace(r.URL.Query().Get("token")); t != "" {
		return t
	}
	return ""
}

func writeObsJSON(w http.ResponseWriter, r *http.Request, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		http.Error(w, `{"status":"error","message":"marshal failed"}`, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
	if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") && len(b) > 512 {
		w.Header().Set("Content-Encoding", "gzip")
		var buf bytes.Buffer
		gz := gzip.NewWriter(&buf)
		_, _ = gz.Write(b)
		_ = gz.Close()
		_, _ = w.Write(buf.Bytes())
		return
	}
	_, _ = w.Write(b)
}

func (c *observatoryCollector) snapshot(rng string) obsSnapshot {
	c.mu.RLock()
	defer c.mu.RUnlock()

	var hist []obsHistPoint
	switch rng {
	case "7d":
		hist = append([]obsHistPoint(nil), c.weekHist...)
		if len(hist) < 2 {
			hist = append([]obsHistPoint(nil), c.dayHist...)
		}
		if len(hist) < 2 {
			hist = append([]obsHistPoint(nil), c.hourHist...)
		}
		if len(hist) < 2 {
			hist = append([]obsHistPoint(nil), c.liveHist...)
		}
	case "15m":
		cutoff := time.Now().Unix() - 900
		for _, p := range c.hourHist {
			if p.TS >= cutoff {
				hist = append(hist, p)
			}
		}
		if len(hist) < 2 {
			hist = append([]obsHistPoint(nil), c.liveHist...)
		}
	case "1h":
		hist = append([]obsHistPoint(nil), c.hourHist...)
		if len(hist) < 2 {
			hist = append([]obsHistPoint(nil), c.liveHist...)
		}
	case "24h":
		hist = append([]obsHistPoint(nil), c.dayHist...)
		if len(hist) < 2 {
			hist = append([]obsHistPoint(nil), c.hourHist...)
		}
		if len(hist) < 2 {
			hist = append([]obsHistPoint(nil), c.liveHist...)
		}
	default:
		rng = "live"
		hist = append([]obsHistPoint(nil), c.liveHist...)
	}

	// Build Domain Ranking (top 30 with Upload/Download split)
	domRank := make([]obsDomainRankEntry, 0, len(c.globalDom))
	for _, gd := range c.globalDom {
		domRank = append(domRank, obsDomainRankEntry{
			Domain:      gd.Domain,
			AppKey:      gd.AppKey,
			AppName:     gd.AppName,
			Bytes:       gd.Bytes,
			BytesIn:     gd.BytesIn,
			BytesOut:    gd.BytesOut,
			Queries:     gd.Queries,
			Blocked:     gd.Blocked,
			DeviceCount: len(gd.Clients),
		})
	}
	sort.Slice(domRank, func(i, j int) bool {
		if domRank[i].Bytes != domRank[j].Bytes {
			return domRank[i].Bytes > domRank[j].Bytes
		}
		return domRank[i].Queries > domRank[j].Queries
	})
	if len(domRank) > 30 {
		domRank = domRank[:30]
	}

	// Build Top Apps sorted by unique connected device count then bytes
	apps := make([]obsTopApp, 0, len(c.globalDom))
	for _, gd := range c.globalDom {
		devs := make([]string, 0, len(gd.Clients))
		for cip := range gd.Clients {
			devs = append(devs, cip)
		}
		apps = append(apps, obsTopApp{
			AppKey:      gd.AppKey,
			AppName:     gd.AppName,
			Domain:      gd.Domain,
			DeviceCount: len(gd.Clients),
			Queries:     gd.Queries,
			Blocked:     gd.Blocked,
			Bytes:       gd.Bytes,
			Devices:     devs,
		})
	}
	sort.Slice(apps, func(i, j int) bool {
		if apps[i].DeviceCount != apps[j].DeviceCount {
			return apps[i].DeviceCount > apps[j].DeviceCount
		}
		if apps[i].Bytes != apps[j].Bytes {
			return apps[i].Bytes > apps[j].Bytes
		}
		return apps[i].Queries > apps[j].Queries
	})
	if len(apps) > 16 {
		apps = apps[:16]
	}

	// Enrich station names/IPs/types from client table
	macToCl := make(map[string]obsClientSummary, len(c.clients))
	onlineCnt, wiredCnt := 0, 0
	for _, cl := range c.clients {
		macToCl[strings.ToLower(cl.MAC)] = cl
		if cl.Online {
			onlineCnt++
			if cl.Connection == "Wired" {
				wiredCnt++
			}
		}
	}
	radios := make([]obsRadioInfo, len(c.radios))
	wh := obsWifiHealth{DnsAnsweredPct: 100}
	for i, r := range c.radios {
		rc := r
		rc.Stations = make([]obsRadioStation, len(r.Stations))
		for j, s := range r.Stations {
			sc := s
			if cl, ok := macToCl[strings.ToLower(s.MAC)]; ok {
				sc.IP = cl.IP
				sc.Name = cl.Name
				sc.DevType = cl.DeviceType
			} else {
				sc.Name = s.MAC
				sc.DevType = "device"
			}
			rc.Stations[j] = sc
			wh.TotalWireless++
			if sc.SignalDbm > -70 && sc.SignalDbm != 0 {
				wh.GoodSignal++
			} else if sc.SignalDbm <= -70 {
				wh.WeakSignal++
			}
			if sc.TxBitrate >= 100 || sc.TxBitrate == 0 {
				wh.FastLink++
			}
			if sc.IP != "" {
				wh.HasIP++
			}
			if sc.RetryPct >= 10 {
				wh.RetriesHigh++
			}
		}
		radios[i] = rc
	}
	if wh.TotalWireless > 0 {
		goodRatio := float64(wh.GoodSignal) / float64(wh.TotalWireless)
		retryPen := float64(wh.RetriesHigh) / float64(wh.TotalWireless) * 15
		wh.ScorePct = int(math.Max(0, math.Min(100, math.Round(70+goodRatio*30-retryPen))))
	} else {
		wh.ScorePct = 100
	}

	cachePct := 0
	if c.dnsLookups > 0 {
		cachePct = int((c.dnsCacheHits * 100) / c.dnsLookups)
		if cachePct > 100 {
			cachePct = 100
		}
	}
	dns := obsDnsStats{
		QueryLogEnabled: c.dnsDropinReady,
		V2rayDnsBypass:  c.v2rayDnsBypass,
		CacheSize:       c.dnsCacheSize,
		LookupsToday:    c.dnsLookups,
		CacheHits:       c.dnsCacheHits,
		CachePct:        cachePct,
		BlockedToday:    c.dnsBlocked,
		Resolvers:       append([]string(nil), c.resolvers...),
	}

	liveSlice := c.liveConns
	if len(liveSlice) > 80 {
		liveSlice = liveSlice[:80]
	}

	adblockMgr.mu.RLock()
	abSum := obsAdblockSummary{
		Enabled:          adblockMgr.cfg.Enabled,
		RuleCount:        adblockMgr.cfg.RuleCount,
		DeviceBlockCount: devBlockMgr.ruleCount(),
	}
	adblockMgr.mu.RUnlock()

	countries := append([]obsCountryStat(nil), c.countries...)
	nowSnap := time.Now().Unix()
	switch rng {
	case "15m":
		if bc := aggregateCountryBuckets(c.countryMinBuckets, nowSnap-900); len(bc) > 0 {
			countries = bc
		}
	case "1h":
		if bc := aggregateCountryBuckets(c.countryMinBuckets, nowSnap-3600); len(bc) > 0 {
			countries = bc
		}
	case "24h":
		if bc := aggregateCountryBuckets(c.countryQtrBuckets, nowSnap-86400); len(bc) > 0 {
			countries = bc
		}
	}

	return obsSnapshot{
		Status:       "ok",
		Enabled:      c.enabled,
		Range:        rng,
		NowTS:        nowSnap,
		RxMbpsNow:    c.rxMbpsNow,
		TxMbpsNow:    c.txMbpsNow,
		RxTodayBytes: c.rxTodayBytes,
		TxTodayBytes: c.txTodayBytes,
		PeakMbps:     c.peakMbps,
		PeakTS:       c.peakTS,
		OnlineCount:  onlineCnt,
		TotalClients: len(c.clients),
		WiredCount:   wiredCnt,
		Pings:        append([]obsPingTarget(nil), c.pings...),
		Health:       c.health,
		DNS:          dns,
		Adblock:      abSum,
		WifiHealth:   wh,
		Radios:       radios,
		AccessPoints: append([]obsAccessPoint(nil), c.accessPoints...),
		TopDevices:   append([]obsClientSummary(nil), c.clients...),
		TopApps:      apps,
		DomainRank:   domRank,
		History:      hist,
		LiveConns:    append([]obsLiveConn(nil), liveSlice...),
		RouterGeo:    c.routerGeo,
		Countries:    countries,
		CpuSpark:     append([]float64(nil), c.cpuSpark...),
		MemSpark:     append([]float64(nil), c.memSpark...),
		PingSpark:    append([]float64(nil), c.pingSpark...),
	}
}

func registerObservatoryRoutes(mux *http.ServeMux) {
	if mux == nil {
		mux = http.DefaultServeMux
	}
	registerAdblockAndDeviceBlockRoutes(mux)
	registerDaypartRoutes(mux)

	mux.HandleFunc("/api/observatory", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.URL.Query().Get("start") == "1" {
			obsCol.touchLease(obsLeaseDefaultSec)
		}
		writeObsJSON(w, r, obsCol.snapshot(r.URL.Query().Get("range")))
	})

	mux.HandleFunc("/api/observatory/mode", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.Method != http.MethodPost {
			http.Error(w, `{"status":"error","message":"POST required"}`, http.StatusMethodNotAllowed)
			return
		}
		var body struct {
			Mode string `json:"mode"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&body)
		if body.Mode == "observatory" {
			writeObsModeAtomic("observatory")
		} else {
			writeObsModeAtomic("topology")
			obsCol.mu.Lock()
			obsCol.leaseUntil = 0
			obsCol.mu.Unlock()
		}
		should := obsCol.shouldRun(body.Mode)
		obsCol.setEnabled(should)
		obsCol.reconcileDnsDropin(should)
		writeObsJSON(w, r, map[string]any{"status": "ok", "enabled": should, "mode": body.Mode})
	})

	mux.HandleFunc("/api/observatory/live", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.URL.Query().Get("start") == "1" {
			obsCol.touchLease(obsLeaseDefaultSec)
		}
		q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
		proto := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("proto")))
		obsCol.mu.RLock()
		res := make([]obsLiveConn, 0, len(obsCol.liveConns))
		for _, lc := range obsCol.liveConns {
			if proto != "" && proto != "ALL" {
				if proto == "BLOCKED" && !lc.Blocked {
					continue
				} else if proto != "BLOCKED" && lc.Proto != proto {
					continue
				}
			}
			if q != "" {
				hay := strings.ToLower(lc.ClientName + " " + lc.ClientIP + " " + lc.Domain + " " + lc.AppName + " " + lc.DstIP)
				if !strings.Contains(hay, q) {
					continue
				}
			}
			res = append(res, lc)
		}
		obsCol.mu.RUnlock()
		writeObsJSON(w, r, map[string]any{"status": "ok", "items": res})
	})

	mux.HandleFunc("/api/observatory/device", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.URL.Query().Get("start") == "1" {
			obsCol.touchLease(obsLeaseDefaultSec)
		}
		ip := strings.TrimSpace(r.URL.Query().Get("ip"))
		mac := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("mac")))
		obsCol.mu.RLock()
		var found *obsClientSummary
		for i := range obsCol.clients {
			if (ip != "" && obsCol.clients[i].IP == ip) || (mac != "" && strings.ToLower(obsCol.clients[i].MAC) == mac) {
				cp := obsCol.clients[i]
				found = &cp
				if ip == "" {
					ip = cp.IP
				}
				if mac == "" {
					mac = strings.ToLower(cp.MAC)
				}
				break
			}
		}
		doms := make([]obsDeviceDomain, 0)
		if dm, ok := obsCol.devDomains[ip]; ok {
			for _, d := range dm {
				doms = append(doms, *d)
			}
			sort.Slice(doms, func(i, j int) bool {
				if doms[i].LastTS != doms[j].LastTS {
					return doms[i].LastTS > doms[j].LastTS
				}
				return doms[i].Bytes > doms[j].Bytes
			})
		}
		flows := make([]obsLiveConn, 0, 20)
		for _, lc := range obsCol.liveConns {
			if lc.ClientIP == ip {
				flows = append(flows, lc)
				if len(flows) >= 30 {
					break
				}
			}
		}
		obsCol.mu.RUnlock()
		writeObsJSON(w, r, map[string]any{
			"status":  "ok",
			"device":  found,
			"domains": doms,
			"flows":   flows,
			"blocks":  devBlockMgr.list(ip, mac),
		})
	})

	// 1. DNS Query Monitor endpoint
	mux.HandleFunc("/api/observatory/dns", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		if r.URL.Query().Get("start") == "1" {
			obsCol.touchLease(obsLeaseDefaultSec)
		}
		statusF := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("status")))
		devF := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("device")))
		qF := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))

		obsCol.mu.RLock()
		items := make([]obsDnsQueryEntry, 0, len(obsCol.dnsQueries))
		for _, e := range obsCol.dnsQueries {
			if statusF != "" && statusF != "all" && e.Status != statusF {
				continue
			}
			if devF != "" && !strings.Contains(strings.ToLower(e.ClientIP+" "+e.ClientName), devF) {
				continue
			}
			if qF != "" && !strings.Contains(strings.ToLower(e.Domain+" "+e.ClientName+" "+e.ClientIP+" "+e.QType+" "+e.Answer), qF) {
				continue
			}
			items = append(items, e)
		}
		qLog := obsCol.dnsDropinReady
		bypass := obsCol.v2rayDnsBypass
		lookups := obsCol.dnsLookups
		cacheHits := obsCol.dnsCacheHits
		blocked := obsCol.dnsBlocked
		obsCol.mu.RUnlock()

		writeObsJSON(w, r, map[string]any{
			"status":            "ok",
			"available":         qLog && !bypass,
			"query_log_enabled": qLog,
			"v2ray_dns_bypass":  bypass,
			"items":             items,
			"stats": map[string]any{
				"lookups_today": lookups,
				"cache_hits":    cacheHits,
				"blocked_today": blocked,
			},
		})
	})

	// 2. Domain / IP Intelligence endpoint (ASN, ISP, Org, Hosting, Reverse DNS)
	mux.HandleFunc("/api/observatory/intel", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		ipStr := strings.TrimSpace(r.URL.Query().Get("ip"))
		domStr := strings.TrimSpace(r.URL.Query().Get("domain"))
		parsed := net.ParseIP(ipStr)
		if parsed == nil || isPrivateIP(ipStr) {
			writeObsJSON(w, r, map[string]any{
				"status":    "ok",
				"ip":        ipStr,
				"domain":    domStr,
				"available": false,
				"data_note": "Private/local address — public ASN, ISP and hosting metadata unavailable.",
			})
			return
		}
		obsCol.mu.RLock()
		g, ok := obsCol.geoCache[ipStr]
		obsCol.mu.RUnlock()
		rdns := g.ReverseDNS
		if !g.RdnsChecked {
			// Bounded one-shot reverse DNS lookup (2s context timeout, cached afterwards)
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			names, err := net.DefaultResolver.LookupAddr(ctx, ipStr)
			cancel()
			if err == nil && len(names) > 0 {
				rdns = strings.TrimSuffix(names[0], ".")
			}
			nowS := time.Now().Unix()
			obsCol.mu.Lock()
			if _, exists := obsCol.geoCache[ipStr]; !exists {
				obsCol.evictGeoCacheLocked(nowS)
			}
			cur := obsCol.geoCache[ipStr]
			cur.ReverseDNS = rdns
			cur.RdnsChecked = true
			if cur.TS == 0 {
				cur.TS = nowS
			}
			obsCol.geoCache[ipStr] = cur
			obsCol.mu.Unlock()
		}
		source := "unavailable"
		if ok && (g.CountryCode != "" || g.ASN != "" || g.ISP != "") {
			source = "ip-api.com (cached)"
		} else if rdns != "" {
			source = "reverse-dns"
		}
		writeObsJSON(w, r, map[string]any{
			"status":       "ok",
			"available":    ok || rdns != "",
			"ip":           ipStr,
			"domain":       domStr,
			"country":      g.Country,
			"country_code": g.CountryCode,
			"city":         g.City,
			"asn":          g.ASN,
			"isp":          g.ISP,
			"org":          g.Org,
			"hosting":      g.Hosting,
			"reverse_dns":  rdns,
			"source":       source,
			"data_note":    "Metadata from DNS, conntrack & IP registry lookup. Encrypted HTTPS URLs and page content are not visible.",
		})
	})

	// 3. Connection / DNS / History Export endpoint (CSV & JSON)
	mux.HandleFunc("/api/observatory/export", func(w http.ResponseWriter, r *http.Request) {
		if !isTokenValid(extractAuthTokenFromRequest(r)) {
			http.Error(w, `{"status":"error","error":"Unauthorized"}`, http.StatusUnauthorized)
			return
		}
		format := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("format")))
		if format != "csv" && format != "json" {
			format = "json"
		}
		scope := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("scope")))
		if scope != "dns" && scope != "history" {
			scope = "connections"
		}
		rng := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("range")))
		if rng != "1h" && rng != "24h" && rng != "7d" {
			rng = "24h"
		}

		fname := fmt.Sprintf("maxnet-%s-%s.%s", scope, time.Now().Format("20060102-150405"), format)
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, fname))
		w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")

		obsCol.mu.RLock()
		conns := append([]obsLiveConn(nil), obsCol.liveConns...)
		dnsList := append([]obsDnsQueryEntry(nil), obsCol.dnsQueries...)
		var hist []obsHistPoint
		if rng == "7d" {
			hist = append([]obsHistPoint(nil), obsCol.weekHist...)
		} else if rng == "1h" {
			hist = append([]obsHistPoint(nil), obsCol.hourHist...)
		} else {
			hist = append([]obsHistPoint(nil), obsCol.dayHist...)
		}
		obsCol.mu.RUnlock()

		if format == "json" {
			w.Header().Set("Content-Type", "application/json")
			var payload any
			if scope == "dns" {
				payload = map[string]any{"exported_at": time.Now().Unix(), "scope": "dns", "items": dnsList}
			} else if scope == "history" {
				payload = map[string]any{"exported_at": time.Now().Unix(), "scope": "history", "range": rng, "items": hist}
			} else {
				payload = map[string]any{"exported_at": time.Now().Unix(), "scope": "connections", "items": conns}
			}
			b, _ := json.MarshalIndent(payload, "", "  ")
			_, _ = w.Write(b)
			return
		}

		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		var sb strings.Builder
		switch scope {
		case "dns":
			sb.WriteString("timestamp,time,client_ip,client_name,domain,qtype,status,answer\n")
			for _, e := range dnsList {
				sb.WriteString(fmt.Sprintf("%d,%s,%s,%s,%s,%s,%s,%s\n",
					e.TS, csvSafe(e.TimeStr), csvSafe(e.ClientIP), csvSafe(e.ClientName),
					csvSafe(e.Domain), csvSafe(e.QType), csvSafe(e.Status), csvSafe(e.Answer)))
			}
		case "history":
			sb.WriteString("timestamp,rx_mbps,tx_mbps,conns,cpu_pct,ram_pct,ping_ms\n")
			for _, p := range hist {
				sb.WriteString(fmt.Sprintf("%d,%.2f,%.2f,%d,%.1f,%.1f,%.1f\n",
					p.TS, p.RxMbps, p.TxMbps, p.Conns, p.CpuPct, p.RamPct, p.PingMs))
			}
		default:
			sb.WriteString("start_ts,last_ts,duration_sec,state,client_ip,client_name,dst_ip,domain,proto,port,bytes_total,bytes_in,bytes_out,country_code,country,asn,isp,org,hosting,reverse_dns\n")
			for _, c := range conns {
				sb.WriteString(fmt.Sprintf("%d,%d,%d,%s,%s,%s,%s,%s,%s,%d,%d,%d,%d,%s,%s,%s,%s,%s,%t,%s\n",
					c.StartTS, c.LastTS, c.DurationSec, csvSafe(c.State),
					csvSafe(c.ClientIP), csvSafe(c.ClientName), csvSafe(c.DstIP), csvSafe(c.Domain),
					csvSafe(c.Proto), c.Port, c.Bytes, c.BytesIn, c.BytesOut,
					csvSafe(c.CountryCode), csvSafe(c.Country), csvSafe(c.ASN), csvSafe(c.ISP),
					csvSafe(c.Org), c.Hosting, csvSafe(c.ReverseDNS)))
			}
		}
		_, _ = w.Write([]byte(sb.String()))
	})
}

func csvSafe(s string) string {
	// Prevent CSV formula injection in spreadsheet tools
	if s != "" && (s[0] == '=' || s[0] == '+' || s[0] == '-' || s[0] == '@' || s[0] == '\t' || s[0] == '\r') {
		s = "'" + s
	}
	if strings.ContainsAny(s, ",\"\n\r") {
		return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
	}
	return s
}
