// MAXNET Router OS — obs-icons
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.
/* MAXNET Command Center — Google S2 128px Favicons, Country Flags & Crisp Device Icons */

const OBS_APP_DOMAINS = {
  google:     { dom: 'google.com',     bg: '#1e293b', fg: '#60a5fa', label: 'G'  },
  youtube:    { dom: 'youtube.com',    bg: '#dc2626', fg: '#ffffff', label: 'YT' },
  instagram:  { dom: 'instagram.com',  bg: '#c026d3', fg: '#ffffff', label: 'IG' },
  whatsapp:   { dom: 'whatsapp.com',   bg: '#16a34a', fg: '#ffffff', label: 'WA' },
  facebook:   { dom: 'facebook.com',   bg: '#1d4ed8', fg: '#ffffff', label: 'f'  },
  netflix:    { dom: 'netflix.com',    bg: '#111827', fg: '#ef4444', label: 'N'  },
  primevideo: { dom: 'primevideo.com', bg: '#0284c7', fg: '#ffffff', label: 'PV' },
  hotstar:    { dom: 'hotstar.com',    bg: '#0f172a', fg: '#38bdf8', label: 'HS' },
  telegram:   { dom: 'telegram.org',   bg: '#0ea5e9', fg: '#ffffff', label: 'TG' },
  apple:      { dom: 'apple.com',      bg: '#18181b', fg: '#ffffff', label: 'A'  },
  microsoft:  { dom: 'microsoft.com',  bg: '#0284c7', fg: '#ffffff', label: 'MS' },
  amazon:     { dom: 'amazon.com',     bg: '#1e293b', fg: '#f59e0b', label: 'a'  },
  cloudflare: { dom: 'cloudflare.com', bg: '#ea580c', fg: '#ffffff', label: 'CF' },
  github:     { dom: 'github.com',     bg: '#181717', fg: '#ffffff', label: 'GH' },
  openai:     { dom: 'openai.com',     bg: '#059669', fg: '#ffffff', label: 'AI' },
  anthropic:  { dom: 'claude.ai',      bg: '#d97757', fg: '#ffffff', label: 'C'  },
  steam:      { dom: 'steampowered.com', bg: '#171a21', fg: '#38bdf8', label: 'ST' },
  discord:    { dom: 'discord.com',    bg: '#4f46e5', fg: '#ffffff', label: 'DC' },
  twitter:    { dom: 'x.com',          bg: '#0f172a', fg: '#ffffff', label: 'X'  },
  reddit:     { dom: 'reddit.com',     bg: '#ea580c', fg: '#ffffff', label: 'R'  },
  spotify:    { dom: 'spotify.com',    bg: '#16a34a', fg: '#ffffff', label: 'SP' },
  snapchat:   { dom: 'snapchat.com',   bg: '#eab308', fg: '#111827', label: 'SC' },
  linkedin:   { dom: 'linkedin.com',   bg: '#0369a1', fg: '#ffffff', label: 'in' },
  tiktok:     { dom: 'tiktok.com',     bg: '#09090b', fg: '#ffffff', label: 'TT' },
  tuya:       { dom: 'tuya.com',       bg: '#ea580c', fg: '#ffffff', label: 'T'  },
  hikvision:  { dom: 'hikvision.com',  bg: '#dc2626', fg: '#ffffff', label: 'HK' },
  jio:        { dom: 'jio.com',        bg: '#1e3a8a', fg: '#ffffff', label: 'J'  },
  airtel:     { dom: 'airtel.in',      bg: '#dc2626', fg: '#ffffff', label: 'A'  },
  flipkart:   { dom: 'flipkart.com',   bg: '#2563eb', fg: '#fde047', label: 'F'  },
  paytm:      { dom: 'paytm.com',      bg: '#0284c7', fg: '#ffffff', label: 'P'  },
  grammarly:  { dom: 'grammarly.com',  bg: '#10b981', fg: '#ffffff', label: 'G'  },
  zoom:       { dom: 'zoom.us',        bg: '#2563eb', fg: '#ffffff', label: 'Z'  },
  twitch:     { dom: 'twitch.tv',      bg: '#7c3aed', fg: '#ffffff', label: 'TW' },
  pinterest:  { dom: 'pinterest.com',  bg: '#dc2626', fg: '#ffffff', label: 'P'  },
  adobe:      { dom: 'adobe.com',      bg: '#dc2626', fg: '#ffffff', label: 'A'  }
};

function obsEscapeAttr(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function countryCodeToFlag(cc) {
  const code = String(cc || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1));
}

function resolveFaviconDomain(appKey, domain) {
  const key = String(appKey || '').toLowerCase();
  if (OBS_APP_DOMAINS[key]) return OBS_APP_DOMAINS[key].dom;
  if (key.startsWith('domain:')) {
    const raw = key.slice(7).trim();
    if (raw.includes('.')) return raw;
  }
  const dom = String(domain || '').trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (dom && dom.includes('.') && !/^\d+\.\d+\.\d+\.\d+$/.test(dom) && !dom.includes(':')) {
    return dom;
  }
  return '';
}

export function renderObsAppIcon(appKey, domain, appName, size = 28) {
  const key = String(appKey || '').toLowerCase();
  const brand = OBS_APP_DOMAINS[key];
  const r = Math.max(7, Math.round(size * 0.3));
  const favDom = resolveFaviconDomain(key, domain);
  const letter = (brand ? brand.label : (String(appName || favDom || domain || '?')[0] || '?')).slice(0, 2).toUpperCase();
  const monoBg = brand ? brand.bg : 'var(--card-inner)';
  const monoFg = brand ? brand.fg : 'var(--mn-ok, #10b981)';
  if (favDom) {
    const fav = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(favDom)}&sz=128`;
    const imgSz = Math.round(size * 0.72);
    return `<span class="obs-brand-tile obs-brand-fav" style="width:${size}px;height:${size}px;border-radius:${r}px;" title="${obsEscapeAttr(appName || favDom)}">` +
      `<img src="${fav}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="width:${imgSz}px;height:${imgSz}px;border-radius:${Math.max(3, Math.round(imgSz * 0.2))}px;object-fit:contain;" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';">` +
      `<span class="obs-brand-mono" style="display:none;background:${monoBg};color:${monoFg};font-size:${Math.round(size * 0.38)}px;">${obsEscapeAttr(letter)}</span>` +
      `</span>`;
  }
  return `<span class="obs-brand-tile obs-brand-fav" style="width:${size}px;height:${size}px;border-radius:${r}px;" title="${obsEscapeAttr(appName || domain)}">` +
    `<span class="obs-brand-mono" style="display:flex;background:${monoBg};color:${monoFg};font-size:${Math.round(size * 0.38)}px;">${obsEscapeAttr(letter)}</span>` +
    `</span>`;
}

export function renderObsDeviceIcon(devType, size = 34) {
  const t = String(devType || 'device').toLowerCase();
  let col = '#94a3b8';
  let svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="12" cy="12" r="2"/></svg>';
  if (t === 'windows') {
    col = '#38bdf8';
    svg = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 5.5L10.5 4.4V11.3H3V5.5zm8.6-1.3L21 2.8v8.5h-9.4V4.2zM3 12.6h7.5v6.9L3 18.4v-5.8zm8.6 0H21v8.6l-9.4-1.4v-7.2z"/></svg>';
  } else if (t === 'apple') {
    col = 'var(--text-main)';
    svg = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M16.4 12.6c0-2.1 1.7-3.1 1.8-3.2-1-1.5-2.5-1.7-3.1-1.7-1.3-.1-2.6.8-3.2.8s-1.7-.8-2.8-.7c-1.4 0-2.7.8-3.5 2.1-1.5 2.6-.4 6.4 1.1 8.5.7 1 1.6 2.2 2.7 2.1 1.1 0 1.5-.7 2.8-.7s1.7.7 2.8.7c1.2 0 1.9-1 2.6-2 .8-1.2 1.2-2.4 1.2-2.5 0 0-2.4-.9-2.4-2.9zm-2.1-6c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 1.9-.5 2.5-1.2z"/></svg>';
  } else if (t === 'phone') {
    col = '#10b981';
    svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><line x1="10.5" y1="18.2" x2="13.5" y2="18.2"/></svg>';
  } else if (t === 'tv') {
    col = '#f43f5e';
    svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2.5" y="5" width="19" height="12.5" rx="2"/><line x1="8" y1="20.5" x2="16" y2="20.5"/></svg>';
  } else if (t === 'camera') {
    col = '#f59e0b';
    svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>';
  } else if (t === 'iot') {
    col = '#8b5cf6';
    svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>';
  } else if (t === 'router') {
    col = '#06b6d4';
    svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2" y="13" width="20" height="7" rx="2"/><path d="M7 13V6M17 13V6M6 16.5h.01M10 16.5h.01"/></svg>';
  }
  return `<span class="obs-dev-glyph" style="width:${size}px;height:${size}px;color:${col};">${svg}</span>`;
}
