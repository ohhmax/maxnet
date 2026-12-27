// MAXNET Router OS — daypart_page
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	daypartMaxCustomHTML = 12 * 1024   // 12 KB strict limit per template
	daypartMaxLogsBytes  = 1024 * 1024 // 1 MB hard RAM-log safety cap
	daypartMaxSafeLogs   = 1200
	daypartBeaconPath    = "/__maxnet_dp_info"
	daypartBeaconMaxRPS  = 20
)

var (
	dpBeaconMu     sync.Mutex
	dpBeaconWindow int64
	dpBeaconCount  int

	dpReAndroidVer = regexp.MustCompile(`(?i)Android\s+([0-9]+(?:\.[0-9]+)?)`)
	dpReIOSVer     = regexp.MustCompile(`(?i)(?:iPhone|CPU(?:\s+iPhone)?)\s+OS\s+([0-9]+_[0-9]+(?:_[0-9]+)?)`)
	dpReMacVer     = regexp.MustCompile(`(?i)Mac OS X\s+([0-9]+[_\.][0-9]+)`)
	dpReWinVer     = regexp.MustCompile(`(?i)Windows NT\s+([0-9]+\.[0-9]+)`)
)

func allowDaypartBeacon(nowSec int64) bool {
	dpBeaconMu.Lock()
	defer dpBeaconMu.Unlock()
	if nowSec != dpBeaconWindow {
		dpBeaconWindow = nowSec
		dpBeaconCount = 0
	}
	if dpBeaconCount >= daypartBeaconMaxRPS {
		return false
	}
	dpBeaconCount++
	return true
}

func parseUserAgentSummary(ua string) (browser, osName string) {
	browser, osName, _, _ = parseUserAgentDetails(ua)
	return browser, osName
}

func parseUserAgentDetails(ua string) (browser, osName, osVer, model string) {
	u := strings.ToLower(ua)
	switch {
	case strings.Contains(u, "edg/"):
		browser = "Edge"
	case strings.Contains(u, "opr/") || strings.Contains(u, "opera"):
		browser = "Opera"
	case strings.Contains(u, "brave"):
		browser = "Brave"
	case strings.Contains(u, "samsungbrowser"):
		browser = "Samsung Internet"
	case strings.Contains(u, "firefox/") || strings.Contains(u, "fxios"):
		browser = "Firefox"
	case strings.Contains(u, "chrome/") || strings.Contains(u, "crios"):
		browser = "Chrome"
	case strings.Contains(u, "safari/") && !strings.Contains(u, "chrome"):
		browser = "Safari"
	case strings.Contains(u, "curl/"):
		browser = "curl"
	case strings.Contains(u, "wget"):
		browser = "wget"
	case ua == "":
		browser = "Unknown"
	default:
		browser = "Browser/App"
	}

	switch {
	case strings.Contains(u, "android"):
		osName = "Android"
		if m := dpReAndroidVer.FindStringSubmatch(ua); len(m) == 2 {
			osVer = "Android " + m[1]
		}
		model = extractAndroidModel(ua)
	case strings.Contains(u, "iphone"):
		osName = "iOS"
		model = "iPhone"
		if m := dpReIOSVer.FindStringSubmatch(ua); len(m) == 2 {
			osVer = "iOS " + strings.ReplaceAll(m[1], "_", ".")
		}
	case strings.Contains(u, "ipad"):
		osName = "iOS"
		model = "iPad"
		if m := dpReIOSVer.FindStringSubmatch(ua); len(m) == 2 {
			osVer = "iPadOS " + strings.ReplaceAll(m[1], "_", ".")
		}
	case strings.Contains(u, "ios"):
		osName = "iOS"
	case strings.Contains(u, "windows"):
		osName = "Windows"
		if m := dpReWinVer.FindStringSubmatch(ua); len(m) == 2 {
			switch m[1] {
			case "10.0":
				osVer = "Windows 10/11"
			case "6.3":
				osVer = "Windows 8.1"
			case "6.1":
				osVer = "Windows 7"
			default:
				osVer = "Windows NT " + m[1]
			}
		}
	case strings.Contains(u, "mac os x") || strings.Contains(u, "macintosh"):
		osName = "macOS"
		model = "Mac"
		if m := dpReMacVer.FindStringSubmatch(ua); len(m) == 2 {
			osVer = "macOS " + strings.ReplaceAll(m[1], "_", ".")
		}
	case strings.Contains(u, "cros"):
		osName = "ChromeOS"
		model = "Chromebook"
	case strings.Contains(u, "linux"):
		osName = "Linux"
	default:
		osName = "Unknown"
	}
	return browser, osName, sanitizeDiagField(osVer, 32), sanitizeDiagField(model, 64)
}

func extractAndroidModel(ua string) string {
	start := strings.Index(ua, "(")
	end := strings.Index(ua, ")")
	if start < 0 || end <= start+1 {
		return ""
	}
	parts := strings.Split(ua[start+1:end], ";")
	for i := len(parts) - 1; i >= 0; i-- {
		p := strings.TrimSpace(parts[i])
		if p == "" {
			continue
		}
		if b := strings.Index(p, " Build/"); b > 0 {
			p = strings.TrimSpace(p[:b])
		}
		low := strings.ToLower(p)
		if low == "linux" || low == "u" || low == "k" || low == "wv" || low == "mobile" || strings.HasPrefix(low, "android") {
			continue
		}
		// Skip locale tokens like en-US, en-IN
		if len(p) == 5 && (p[2] == '-' || p[2] == '_') {
			continue
		}
		return p
	}
	return ""
}

func enrichAttemptFromRequest(a *daypartAttempt, r *http.Request) {
	if a == nil || r == nil {
		return
	}
	ua := sanitizeDiagField(r.UserAgent(), 220)
	br, osN, osVer, model := parseUserAgentDetails(ua)
	a.UserAgent = ua
	a.Browser = br
	a.OS = osN
	if osVer != "" && a.OSVersion == "" {
		a.OSVersion = osVer
	}
	if model != "" && a.DeviceModel == "" {
		a.DeviceModel = model
	}
	if lang := firstAcceptLang(r.Header.Get("Accept-Language")); lang != "" {
		a.Language = lang
	}
	if ref := sanitizeDiagField(r.Referer(), 160); ref != "" {
		a.Referrer = ref
	}
	if pth := sanitizeDiagField(r.URL.RequestURI(), 120); pth != "" && pth != "/" {
		a.Path = pth
	}
}

func sanitizeDiagField(s string, maxLen int) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r == '\r' || r == '\n' || r == '\t' {
			b.WriteByte(' ')
		} else if r >= 32 && r != 127 {
			b.WriteRune(r)
		}
	}
	out := strings.TrimSpace(b.String())
	if len(out) > maxLen {
		out = out[:maxLen]
	}
	return out
}

func firstAcceptLang(hdr string) string {
	hdr = strings.TrimSpace(hdr)
	if hdr == "" {
		return ""
	}
	if idx := strings.IndexAny(hdr, ",;"); idx >= 0 {
		hdr = hdr[:idx]
	}
	return sanitizeDiagField(hdr, 24)
}

func applyCustomHTMLPlaceholders(raw string, t daypartTemplate, devName, srcIP, dom string, now time.Time) string {
	msg := strings.TrimSpace(t.CustomMessage)
	if msg == "" {
		msg = daypartDefaultMsg
	}
	site := dom
	if site == "" {
		site = "Restricted Website"
	}
	r := strings.NewReplacer(
		"{{MESSAGE}}", html.EscapeString(msg),
		"{{DOMAIN}}", html.EscapeString(site),
		"{{TEMPLATE}}", html.EscapeString(t.Name),
		"{{SCHEDULE}}", html.EscapeString(formatTemplateSchedule(t)),
		"{{DEVICE}}", html.EscapeString(devName),
		"{{IP}}", html.EscapeString(srcIP),
		"{{TIME}}", html.EscapeString(now.Format("15:04:05 MST")),
	)
	return r.Replace(raw)
}

func daypartTelemetryScript(site string) string {
	return fmt.Sprintf(`<script>
  (function(){
    var sent = false;
    function send(data) {
      if (sent) return;
      sent = true;
      try {
        var p = JSON.stringify(data);
        if (navigator.sendBeacon) {
          navigator.sendBeacon("%s", new Blob([p], {type:"application/json"}));
        } else {
          fetch("%s", {method:"POST", headers:{"Content-Type":"application/json"}, body:p, keepalive:true}).catch(function(){});
        }
      } catch (e) {}
    }
    try {
      var dpr = window.devicePixelRatio ? Math.round(window.devicePixelRatio * 10) / 10 : 1;
      var hw = [];
      if (navigator.hardwareConcurrency) hw.push(navigator.hardwareConcurrency + "c");
      if (navigator.deviceMemory) hw.push(navigator.deviceMemory + "GB");
      var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if (conn && conn.effectiveType) hw.push(conn.effectiveType);
      var out = {
        domain: %q,
        screen: (window.screen && screen.width) ? (screen.width + "x" + screen.height) : "",
        viewport: (window.innerWidth && window.innerHeight) ? (window.innerWidth + "x" + window.innerHeight + (dpr > 1 ? " @" + dpr + "x" : "")) : "",
        tz: (Intl && Intl.DateTimeFormat) ? (Intl.DateTimeFormat().resolvedOptions().timeZone || "") : "",
        lang: navigator.language || "",
        ref: document.referrer || "",
        hw: hw.join(" · "),
        model: "",
        os_ver: "",
        battery: ""
      };
      var tasks = [];
      if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
        tasks.push(navigator.userAgentData.getHighEntropyValues(["model","platform","platformVersion"]).then(function(h){
          if (h && h.model) out.model = String(h.model);
          if (h && h.platform && h.platformVersion) {
            var pv = String(h.platformVersion).split(".")[0];
            out.os_ver = h.platform + (pv && pv !== "0" ? " " + pv : "");
          }
        }).catch(function(){}));
      }
      if (navigator.getBattery) {
        tasks.push(navigator.getBattery().then(function(b){
          if (b && typeof b.level === "number") {
            out.battery = Math.round(b.level * 100) + "%%" + (b.charging ? " Charging" : "");
          }
        }).catch(function(){}));
      }
      if (!tasks.length) {
        send(out);
      } else {
        setTimeout(function(){ send(out); }, 700);
        Promise.all(tasks).then(function(){ send(out); });
      }
    } catch (e) {}
  })();
  </script>`, daypartBeaconPath, daypartBeaconPath, site)
}

func injectTelemetryIntoCustomHTML(doc, site string) string {
	if strings.Contains(doc, daypartBeaconPath) {
		return doc
	}
	script := daypartTelemetryScript(site)
	low := strings.ToLower(doc)
	if idx := strings.LastIndex(low, "</body>"); idx >= 0 {
		return doc[:idx] + "\n" + script + "\n" + doc[idx:]
	}
	return doc + "\n" + script
}

func renderBlockPageHTML(t daypartTemplate, devName, srcIP, dom string, now time.Time) string {
	site := dom
	if site == "" {
		site = "Restricted Website"
	}
	if custom := strings.TrimSpace(t.CustomHTML); custom != "" {
		return injectTelemetryIntoCustomHTML(applyCustomHTMLPlaceholders(custom, t, devName, srcIP, site, now), site)
	}
	msg := strings.TrimSpace(t.CustomMessage)
	if msg == "" {
		msg = daypartDefaultMsg
	}
	sched := formatTemplateSchedule(t)
	modeLbl := "Blocked during schedule"
	if t.Mode == "allow_window" {
		modeLbl = "Outside allowed window"
	}
	who := strings.TrimSpace(devName)
	if who == "" {
		who = srcIP
	}
	if srcIP != "" && !strings.Contains(who, srcIP) {
		who = fmt.Sprintf("%s (%s)", who, srcIP)
	}
	return fmt.Sprintf(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark light">
<title>Access Restricted · MAXNET</title>
<style>
  :root {
    --bg: #070b12;
    --bg-glow: radial-gradient(circle at 20%% 0%%, rgba(244,63,94,.16), transparent 52%%), radial-gradient(circle at 85%% 100%%, rgba(16,185,129,.10), transparent 52%%);
    --card: #0e1420;
    --panel: rgba(255,255,255,.03);
    --border: rgba(255,255,255,.09);
    --text: #f1f5f9;
    --muted: #94a3b8;
    --dim: #64748b;
    --accent: #fb7185;
    --accent-bg: rgba(244,63,94,.13);
    --accent-bd: rgba(244,63,94,.32);
    --ok: #10b981;
    --shadow: 0 28px 70px rgba(0,0,0,.55);
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: #f3f6fb;
      --bg-glow: radial-gradient(circle at 20%% 0%%, rgba(225,29,72,.09), transparent 50%%), radial-gradient(circle at 85%% 100%%, rgba(5,150,105,.08), transparent 50%%);
      --card: #ffffff;
      --panel: #f8fafc;
      --border: rgba(15,23,42,.10);
      --text: #0f172a;
      --muted: #475569;
      --dim: #64748b;
      --accent: #e11d48;
      --accent-bg: rgba(225,29,72,.08);
      --accent-bd: rgba(225,29,72,.26);
      --ok: #059669;
      --shadow: 0 22px 55px rgba(15,23,42,.10);
    }
  }
  * { box-sizing: border-box; }
  html { margin: 0; width: 100%%; min-height: 100vh; min-height: 100dvh; }
  body {
    margin: 0;
    width: 100%%;
    min-height: 100vh;
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: max(18px, env(safe-area-inset-top)) clamp(14px, 4vw, 32px) max(18px, env(safe-area-inset-bottom));
    background: var(--bg-glow), var(--bg);
    background-attachment: fixed;
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .card {
    width: min(100%%, 440px);
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 24px;
    padding: clamp(22px, 4.5vw, 30px);
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: var(--muted);
  }
  .brand svg { width: 20px; height: 20px; color: var(--ok); }
  .pill {
    font-size: 10px;
    font-weight: 800;
    letter-spacing: .5px;
    text-transform: uppercase;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--accent-bg);
    border: 1px solid var(--accent-bd);
    color: var(--accent);
    white-space: nowrap;
  }
  .main-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 18px;
    align-items: center;
  }
  .hero {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .shield {
    width: 60px;
    height: 60px;
    border-radius: 18px;
    background: var(--accent-bg);
    border: 1px solid var(--accent-bd);
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .shield svg { width: 28px; height: 28px; }
  h1 {
    margin: 0;
    font-size: clamp(20px, 5vw, 26px);
    font-weight: 800;
    letter-spacing: -.025em;
    line-height: 1.2;
  }
  .msg {
    width: 100%%;
    padding: 13px 15px;
    border-radius: 14px;
    background: var(--accent-bg);
    border: 1px solid var(--accent-bd);
    color: var(--accent);
    font-size: clamp(13.5px, 3.2vw, 15px);
    font-weight: 600;
    line-height: 1.5;
    word-break: break-word;
  }
  .meta-wrap {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 4px 15px;
    font-size: 13px;
  }
  .meta-title {
    font-size: 10.5px;
    font-weight: 800;
    letter-spacing: .7px;
    text-transform: uppercase;
    color: var(--dim);
    padding: 10px 0 4px;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    padding: 9px 0;
    border-bottom: 1px solid var(--border);
  }
  .row:last-child { border-bottom: none; }
  .k { color: var(--muted); flex-shrink: 0; }
  .v { font-weight: 600; text-align: right; word-break: break-word; font-variant-numeric: tabular-nums; }
  .foot {
    text-align: center;
    font-size: 11px;
    color: var(--dim);
    line-height: 1.45;
  }
  .foot-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: center;
    border-top: 1px solid var(--border);
    padding-top: 14px;
  }
  .ca-btn {
    width: 100%%;
    min-height: 40px;
    padding: 8px 14px;
    border-radius: 12px;
    border: 1px solid var(--border);
    background: var(--panel);
    color: var(--text);
    font-size: 12.5px;
    font-weight: 600;
    text-decoration: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: border-color .15s ease;
  }
  .ca-btn:hover { border-color: var(--ok); }
  .ca-btn svg { width: 16px; height: 16px; color: var(--ok); flex-shrink: 0; }
  @media (min-width: 720px) {
    .card {
      max-width: 820px;
      padding: 32px 34px 26px;
      gap: 22px;
    }
    .main-grid {
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
      gap: 28px;
      align-items: stretch;
    }
    .hero {
      text-align: left;
      align-items: flex-start;
      justify-content: center;
      padding-right: 6px;
    }
    .shield { width: 64px; height: 64px; border-radius: 20px; }
    .meta-wrap { padding: 8px 18px 6px; display: flex; flex-direction: column; justify-content: center; }
    .foot-wrap { flex-direction: row; justify-content: space-between; gap: 16px; }
    .foot { text-align: left; }
    .ca-btn { width: auto; flex-shrink: 0; }
  }
</style>
</head>
<body>
  <main class="card">
    <header class="top">
      <div class="brand">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        <span>MAXNET</span>
      </div>
      <span class="pill">Blocked</span>
    </header>
    <section class="main-grid">
      <div class="hero">
        <div class="shield">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
        </div>
        <h1>Access Restricted</h1>
        <div class="msg">%s</div>
      </div>
      <div class="meta-wrap">
        <div class="meta-title">Block Details</div>
        <div class="row"><span class="k">Website</span><span class="v">%s</span></div>
        <div class="row"><span class="k">Rule</span><span class="v">%s</span></div>
        <div class="row"><span class="k">Reason</span><span class="v">%s</span></div>
        <div class="row"><span class="k">Schedule</span><span class="v">%s</span></div>
        <div class="row"><span class="k">Device</span><span class="v">%s</span></div>
        <div class="row"><span class="k">Time</span><span class="v">%s</span></div>
      </div>
    </section>
    <footer class="foot-wrap">
      <div class="foot">MAXNET Traffic Rules &middot; Install the CA certificate to see clean router responses on HTTPS sites.</div>
      <a class="ca-btn" href="/daypart-ca.crt" download="maxnet-block-ca.crt"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Download CA Certificate</span></a>
    </footer>
  </main>
  %s
</body>
</html>`,
		html.EscapeString(msg),
		html.EscapeString(site),
		html.EscapeString(t.Name),
		html.EscapeString(modeLbl),
		html.EscapeString(sched),
		html.EscapeString(who),
		html.EscapeString(now.Format("15:04:05 MST")),
		daypartTelemetryScript(site),
	)
}

func (m *daypartManager) handleDiagBeacon(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost || !allowDaypartBeacon(time.Now().Unix()) {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	var payload struct {
		Domain   string `json:"domain"`
		Screen   string `json:"screen"`
		Viewport string `json:"viewport"`
		TZ       string `json:"tz"`
		Lang     string `json:"lang"`
		Ref      string `json:"ref"`
		Model    string `json:"model"`
		OSVer    string `json:"os_ver"`
		Battery  string `json:"battery"`
		HW       string `json:"hw"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 2048)).Decode(&payload); err != nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	srcIP := clientHostOnly(r.RemoteAddr)
	cleanDom := sanitizeDomain(payload.Domain)
	ua := sanitizeDiagField(r.UserAgent(), 220)
	browser, osName, uaOSVer, uaModel := parseUserAgentDetails(ua)
	scr := sanitizeDiagField(payload.Screen, 24)
	vp := sanitizeDiagField(payload.Viewport, 32)
	tz := sanitizeDiagField(payload.TZ, 48)
	lang := sanitizeDiagField(payload.Lang, 24)
	ref := sanitizeDiagField(payload.Ref, 160)
	model := sanitizeDiagField(payload.Model, 64)
	if model == "" {
		model = uaModel
	}
	osVer := sanitizeDiagField(payload.OSVer, 32)
	if osVer == "" {
		osVer = uaOSVer
	}
	batt := sanitizeDiagField(payload.Battery, 32)
	hw := sanitizeDiagField(payload.HW, 64)

	m.mu.Lock()
	srcMAC := ""
	if ne, ok := m.neighCache[srcIP]; ok {
		mac := strings.ToLower(strings.TrimSpace(ne.mac))
		if mac != "" && !m.sharedMACs[mac] {
			srcMAC = mac
		}
	}
	for i := 0; i < len(m.attempts) && i < 24; i++ {
		a := &m.attempts[i]
		sameDev := a.DeviceIP == srcIP || (srcMAC != "" && strings.EqualFold(a.DeviceMAC, srcMAC))
		if sameDev && (cleanDom == "" || a.Domain == cleanDom) {
			if scr != "" {
				a.Screen = scr
			}
			if vp != "" {
				a.Viewport = vp
			}
			if tz != "" {
				a.Timezone = tz
			}
			if lang != "" {
				a.Language = lang
			}
			if ref != "" {
				a.Referrer = ref
			}
			if model != "" {
				a.DeviceModel = model
			}
			if osVer != "" {
				a.OSVersion = osVer
			}
			if batt != "" {
				a.Battery = batt
			}
			if hw != "" {
				a.Hardware = hw
			}
			if a.UserAgent == "" && ua != "" {
				a.UserAgent = ua
				a.Browser = browser
				a.OS = osName
			}
			m.logsDirty = true
			m.saveLogsLocked(false)
			break
		}
	}
	m.mu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

func (m *daypartManager) logStorageBytes() int {
	if fi, err := os.Stat(m.logsPath); err == nil {
		return int(fi.Size())
	}
	return 0
}
