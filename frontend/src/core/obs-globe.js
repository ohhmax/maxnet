// MAXNET Router OS — obs-globe
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.
/* MAXNET Global Internet Traffic Map — Accurate 197-Country Vector Map + Official Survey of India Composite (Bhagva) + 3D/2D + Zoom/Pan + Auto-Rotate Toggle */
import { WORLD_COUNTRIES, INDIA_POLYS, INDIA_ISLAND_DOTS } from './world-map-data.js';

const DEG = Math.PI / 180;
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 6.0;
const MAP_LAT_TOP = 84;
const MAP_LAT_BOT = -60;
const MAP_LAT_SPAN = MAP_LAT_TOP - MAP_LAT_BOT;

// Pre-split any polygon ring that crosses the +-180 antimeridian so 2D flat maps never draw horizontal streaks.
function splitRingAntimeridian(ring) {
  if (!ring || ring.length < 3) return [];
  let crosses = false;
  for (let i = 1; i < ring.length; i++) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      crosses = true;
      break;
    }
  }
  if (!crosses) return [ring];
  const segs = [];
  let cur = [ring[0]];
  for (let i = 1; i < ring.length; i++) {
    const prev = ring[i - 1];
    const pt = ring[i];
    if (Math.abs(pt[0] - prev[0]) > 180) {
      if (cur.length >= 3) segs.push(cur);
      cur = [pt];
    } else {
      cur.push(pt);
    }
  }
  if (cur.length >= 3) segs.push(cur);
  return segs;
}

function ringBBox(ring) {
  let minLo = 180, maxLo = -180, minLa = 90, maxLa = -90;
  for (let i = 0; i < ring.length; i++) {
    const lo = ring[i][0], la = ring[i][1];
    if (lo < minLo) minLo = lo;
    if (lo > maxLo) maxLo = lo;
    if (la < minLa) minLa = la;
    if (la > maxLa) maxLa = la;
  }
  return [minLo, maxLo, minLa, maxLa];
}

// Precompute 2D-safe subrings, trig buffers, and bounding cones for fast culling/zero-alloc rendering.
function precomputeRing3D(ring) {
  const n = ring.length;
  const cosLa = new Float64Array(n);
  const sinLa = new Float64Array(n);
  const cosLo = new Float64Array(n);
  const sinLo = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const loR = ring[i][0] * DEG;
    const laR = ring[i][1] * DEG;
    cosLo[i] = Math.cos(loR);
    sinLo[i] = Math.sin(loR);
    cosLa[i] = Math.cos(laR);
    sinLa[i] = Math.sin(laR);
  }
  return { n, cosLa, sinLa, cosLo, sinLo };
}

function buildCountryBound(bbox, polys) {
  const [minLo, maxLo, minLa, maxLa] = bbox;
  if (maxLo - minLo > 180) return { noCull: true };
  const midLoR = ((minLo + maxLo) * 0.5) * DEG;
  const midLaR = ((minLa + maxLa) * 0.5) * DEG;
  const cLat = Math.cos(midLaR), sLat = Math.sin(midLaR);
  const cLon = Math.cos(midLoR), sLon = Math.sin(midLoR);
  let minDot = 1;
  for (let i = 0; i < polys.length; i++) {
    const r = polys[i];
    for (let k = 0; k < r.n; k++) {
      const cosDL = r.cosLo[k] * cLon + r.sinLo[k] * sLon;
      const dot = r.sinLa[k] * sLat + r.cosLa[k] * cLat * cosDL;
      if (dot < minDot) minDot = dot;
    }
  }
  if (minDot <= 0) return { noCull: true };
  const sinR = Math.sqrt(Math.max(0, 1 - minDot * minDot));
  return { noCull: false, cLat, sLat, cLon, sLon, sinR };
}

const COUNTRIES_DATA = WORLD_COUNTRIES.map((c) => {
  const polys2D = [];
  const polys3D = [];
  let minLo = 180, maxLo = -180, minLa = 90, maxLa = -90;
  for (let i = 0; i < c.polys.length; i++) {
    const r = c.polys[i];
    const bb = ringBBox(r);
    if (bb[0] < minLo) minLo = bb[0];
    if (bb[1] > maxLo) maxLo = bb[1];
    if (bb[2] < minLa) minLa = bb[2];
    if (bb[3] > maxLa) maxLa = bb[3];
    polys3D.push(precomputeRing3D(r));
    const sp = splitRingAntimeridian(r);
    for (let j = 0; j < sp.length; j++) polys2D.push(sp[j]);
  }
  const bbox = [minLo, maxLo, minLa, maxLa];
  return { cc: c.cc, polys: c.polys, polys3D, polys2D, bbox, bound: buildCountryBound(bbox, polys3D) };
});

const INDIA_POLYS_3D = INDIA_POLYS.map(precomputeRing3D);

function ccFlag(cc) {
  const code = String(cc || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1));
}

// Single source of truth for country naming across BOTH the globe/map pills AND Active Countries list.
export function canonicalCountryName(name, cc) {
  const s = String(name || cc || '').trim();
  if (s === 'The Netherlands') return 'Netherlands';
  if (s === 'United States of America') return 'United States';
  return s;
}

function pillCountryName(name, cc) {
  const s = canonicalCountryName(name, cc);
  return s.length > 16 ? s.slice(0, 15) + '…' : s;
}

function toVec3(lat, lon) {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return [-Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)];
}

function project3DInto(lat, lon, rotLon, cosC, sinC, cx, cy, R, out) {
  const lr = (lon - rotLon) * DEG;
  const pr = lat * DEG;
  const cosP = Math.cos(pr), sinP = Math.sin(pr);
  const cosL = Math.cos(lr), sinL = Math.sin(lr);
  out.x = cx + cosP * sinL * R;
  out.y = cy - (sinP * cosC - cosP * cosL * sinC) * R;
  out.z = sinP * sinC + cosP * cosL * cosC;
  return out;
}

function slerpPoint(a, b, t) {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const omega = Math.acos(dot);
  if (omega < 0.001) return a;
  const so = Math.sin(omega);
  const s1 = Math.sin((1 - t) * omega) / so;
  const s2 = Math.sin(t * omega) / so;
  return [a[0] * s1 + b[0] * s2, a[1] * s1 + b[1] * s2, a[2] * s1 + b[2] * s2];
}

function vec3ToLatLon(v) {
  return [Math.asin(Math.max(-1, Math.min(1, v[1]))) / DEG, Math.atan2(v[2], -v[0]) / DEG - 180];
}

function drawRoundedPill(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

class MaxnetGlobe {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.mode = '3d'; // '3d' | '2d'
    this.paused = false;      // telemetry + packet animation pause
    this.autoRotate = true;   // independent 3D rotation toggle
    this.zoom = 1.0;
    this.targetZoom = null;
    this.panX = 0;            // normalized offset in 2D map pixels relative to base centered view
    this.panY = 0;
    this.targetPanX = null;
    this.targetPanY = null;
    this.rotLon = 78.96;      // center on India by default
    this.rotLat = 21.5;
    this.velLon = 0;
    this.velLat = 0;
    this.targetLon = null;
    this.targetLat = null;
    this.dragging = false;
    this.dragLocked = false;
    this.pinching = false;
    this.pinchStartDist = 0;
    this.pinchStartZoom = 1;
    this.movedDist = 0;
    this.downX = 0;
    this.downY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.lastMoveTs = 0;
    this.rafId = null;
    this.running = false;
    this.lastDrawTs = 0;
    this.phase = 0;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.gradTheme = null;
    this.gradR = 0;
    this.sphereGrad = null;
    this._bg2dGrad = null;
    this._bg2dTheme = null;
    this._bg2dH = 0;
    this._palette = null;
    this._paletteIsLight = null;
    this._pillWidths = new Map();
    this._polyX = new Float64Array(512);
    this._polyY = new Float64Array(512);
    this._ptScratch = { x: 0, y: 0, z: 0 };
    this._ptPrev = { x: 0, y: 0, z: 0 };
    this._arcBucketsThin = Array.from({ length: 6 }, () => []);
    this._arcBucketsThick = Array.from({ length: 6 }, () => []);
    this._arcBucketsHi = Array.from({ length: 6 }, () => []);
    this._isVisible = true;
    this._ro = null;
    this._io = null;
    this.routerGeo = { lat: 20.5937, lon: 78.9629, country: 'India', country_code: 'IN', city: '' };
    this.countries = [];
    this.highlightCC = '';
    this._hitTargets = [];
    this.onCountryTap = null;
    this.onZoomChange = null;
    this.onRotateChange = null;
    this.bindEvents();
    this.syncSize();
    this.bindResizeObserver();
  }

  bindResizeObserver() {
    const target = this.canvas.parentElement || this.canvas;
    if (typeof ResizeObserver === 'function') {
      this._ro = new ResizeObserver(() => {
        this.syncSize();
        this.clampPan2D();
        if (this.running && this._isVisible && !document.hidden) this.draw(true, 0);
      });
      this._ro.observe(target);
    }
    if (typeof IntersectionObserver === 'function') {
      this._io = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        const vis = entry ? entry.isIntersecting : true;
        if (vis !== this._isVisible) {
          this._isVisible = vis;
          if (vis) {
            this.lastDrawTs = performance.now();
            this.draw(true, 0);
            this.scheduleLoop();
          } else {
            this.cancelRaf();
          }
        }
      }, { threshold: 0.01 });
      this._io.observe(this.canvas);
    }
  }

  syncSize() {
    const parent = this.canvas.parentElement;
    const w = Math.max(220, Math.round((parent ? parent.clientWidth : this.canvas.clientWidth) || 340));
    const h = Math.max(200, Math.round((parent ? parent.clientHeight : this.canvas.clientHeight) || 280));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
      this.sphereGrad = null;
      this._bg2dGrad = null;
    }
  }

  get2DMetrics() {
    const { w, h } = this;
    const padX = 8;
    const padY = 8;
    const baseW = Math.max(100, w - padX * 2);
    const baseH = Math.max(80, h - padY * 2);
    const mapW = baseW * this.zoom;
    const mapH = baseH * this.zoom;
    const ox = w * 0.5 - mapW * 0.5 + this.panX;
    const oy = h * 0.5 - mapH * 0.5 + this.panY;
    return { ox, oy, mapW, mapH, baseW, baseH, padX, padY };
  }

  clampPan2D() {
    const { w, h } = this;
    const baseW = Math.max(100, w - 16);
    const baseH = Math.max(80, h - 16);
    const maxPanX = Math.max(0, (baseW * this.zoom - (w - 16)) * 0.5 + 18 * (this.zoom - 1));
    const maxPanY = Math.max(0, (baseH * this.zoom - (h - 16)) * 0.5 + 18 * (this.zoom - 1));
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));
  }

  project2D(lat, lon, m) {
    const clLat = Math.max(MAP_LAT_BOT, Math.min(MAP_LAT_TOP, lat));
    return {
      x: m.ox + ((lon + 180) / 360) * m.mapW,
      y: m.oy + ((MAP_LAT_TOP - clLat) / MAP_LAT_SPAN) * m.mapH,
      z: 1,
    };
  }

  notifyZoom() {
    if (typeof this.onZoomChange === 'function') this.onZoomChange(this.zoom);
  }

  setZoom(nextZoom, smooth = true) {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(Number(nextZoom) * 100) / 100));
    if (smooth) {
      this.targetZoom = z;
    } else {
      this.targetZoom = null;
      this.zoom = z;
      if (this.zoom <= 1.001) {
        this.panX = 0;
        this.panY = 0;
        this.targetPanX = null;
        this.targetPanY = null;
      } else {
        this.clampPan2D();
      }
      this.sphereGrad = null;
    }
    this.notifyZoom();
    this.draw(true, 0);
    this.scheduleLoop();
  }

  zoomIn() {
    const base = this.targetZoom !== null ? this.targetZoom : this.zoom;
    this.setZoom(Math.min(MAX_ZOOM, base * 1.4), true);
  }

  zoomOut() {
    const base = this.targetZoom !== null ? this.targetZoom : this.zoom;
    const next = base / 1.4;
    this.setZoom(next < 1.12 ? 1.0 : next, true);
  }

  setAutoRotate(enabled) {
    this.autoRotate = !!enabled;
    if (typeof this.onRotateChange === 'function') this.onRotateChange(this.autoRotate);
    this.scheduleLoop();
  }

  bindEvents() {
    const c = this.canvas;
    const touchDist = (touches) => Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY
    );

    const onDown = (e) => {
      if (e.touches && e.touches.length === 2) {
        this.dragging = false;
        this.pinching = true;
        this.pinchStartDist = Math.max(10, touchDist(e.touches));
        this.pinchStartZoom = this.zoom;
        this.targetZoom = null;
        return;
      }
      const p = e.touches ? e.touches[0] : e;
      this.pinching = false;
      this.dragging = true;
      this.dragLocked = false;
      this.movedDist = 0;
      this.downX = p.clientX;
      this.downY = p.clientY;
      this.lastX = p.clientX;
      this.lastY = p.clientY;
      this.lastMoveTs = performance.now();
      this.targetLon = null;
      this.targetLat = null;
      this.targetPanX = null;
      this.targetPanY = null;
      this.velLon = 0;
      this.velLat = 0;
      this.scheduleLoop();
    };

    const onMove = (e) => {
      if (this.pinching && e.touches && e.touches.length === 2) {
        if (e.cancelable) e.preventDefault();
        const scale = touchDist(e.touches) / this.pinchStartDist;
        this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.pinchStartZoom * scale));
        if (this.zoom <= 1.01) { this.panX = 0; this.panY = 0; }
        else this.clampPan2D();
        this.sphereGrad = null;
        this.notifyZoom();
        this.draw(true, 0);
        return;
      }
      if (!this.dragging) return;
      const p = e.touches ? e.touches[0] : e;
      const dxTotal = p.clientX - this.downX;
      const dyTotal = p.clientY - this.downY;
      this.movedDist = Math.max(this.movedDist, Math.hypot(dxTotal, dyTotal));
      // Allow vertical page scroll on touch at 1x unless gesture is clearly horizontal spin.
      if (e.touches && !this.dragLocked) {
        if (Math.hypot(dxTotal, dyTotal) < 8) return;
        const allowFreePan = this.mode === '2d' && this.zoom > 1.05;
        if (!allowFreePan && Math.abs(dyTotal) > Math.abs(dxTotal) * 1.15) {
          this.dragging = false;
          return;
        }
        this.dragLocked = true;
      }
      if (e.cancelable && (this.dragLocked || (this.mode === '2d' && this.zoom > 1.05))) {
        e.preventDefault();
      }
      const now = performance.now();
      const dt = Math.max(8, now - this.lastMoveTs);
      const dx = p.clientX - this.lastX;
      const dy = p.clientY - this.lastY;
      this.lastX = p.clientX;
      this.lastY = p.clientY;
      this.lastMoveTs = now;

      if (this.mode === '2d') {
        if (this.zoom > 1.01) {
          this.panX += dx;
          this.panY += dy;
          this.clampPan2D();
          this.draw(true, 0);
        }
        return;
      }

      const sensScale = 1 / Math.max(1, this.zoom * 0.85);
      const dLon = -dx * 0.42 * sensScale;
      const dLat = dy * 0.30 * sensScale;
      this.rotLon += dLon;
      this.rotLat = Math.max(-72, Math.min(72, this.rotLat + dLat));
      this.velLon = dLon * (16 / dt) * 0.8 + this.velLon * 0.2;
      this.velLat = dLat * (16 / dt) * 0.8 + this.velLat * 0.2;
    };

    const onUp = (e) => {
      if (this.pinching && (!e.touches || e.touches.length < 2)) {
        this.pinching = false;
        return;
      }
      if (!this.dragging) return;
      const wasTap = this.movedDist < 8;
      this.dragging = false;
      this.dragLocked = false;
      if (wasTap) {
        const rect = c.getBoundingClientRect();
        const pt = e.changedTouches ? e.changedTouches[0] : e;
        if (pt) {
          this.handleTap(pt.clientX - rect.left, pt.clientY - rect.top);
        }
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
      this.setZoom(next < 1.06 ? 1.0 : next, false);
    };

    const onDblClick = (e) => {
      e.preventDefault();
      if (this.zoom >= 3.2) {
        this.setZoom(1.0, true);
      } else {
        const next = Math.min(MAX_ZOOM, this.zoom * 1.9);
        if (this.mode === '2d') {
          const rect = c.getBoundingClientRect();
          const px = e.clientX - rect.left - this.w * 0.5;
          const py = e.clientY - rect.top - this.h * 0.5;
          this.targetPanX = (this.panX - px * 0.6) * (next / this.zoom);
          this.targetPanY = (this.panY - py * 0.6) * (next / this.zoom);
        }
        this.setZoom(next, true);
      }
    };

    const onVisChange = () => {
      if (document.hidden) {
        this.cancelRaf();
      } else if (this.running && this._isVisible) {
        this.lastDrawTs = performance.now();
        this.draw(true, 0);
        this.scheduleLoop();
      }
    };

    c.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    c.addEventListener('wheel', onWheel, { passive: false });
    c.addEventListener('dblclick', onDblClick);
    c.addEventListener('touchstart', onDown, { passive: true });
    c.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('touchcancel', onUp);
    document.addEventListener('visibilitychange', onVisChange);
    this._cleanup = () => {
      if (this._ro) { this._ro.disconnect(); this._ro = null; }
      if (this._io) { this._io.disconnect(); this._io = null; }
      c.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      c.removeEventListener('wheel', onWheel);
      c.removeEventListener('dblclick', onDblClick);
      c.removeEventListener('touchstart', onDown);
      c.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
      window.removeEventListener('touchcancel', onUp);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }

  handleTap(x, y) {
    for (let i = this._hitTargets.length - 1; i >= 0; i--) {
      const t = this._hitTargets[i];
      if (x >= t.x1 && x <= t.x2 && y >= t.y1 && y <= t.y2) {
        this.focusCountry(t.cc);
        if (typeof this.onCountryTap === 'function') this.onCountryTap(t.cc);
        return;
      }
    }
  }

  setMode(mode) {
    this.mode = mode === '2d' ? '2d' : '3d';
    this.velLon = 0;
    this.velLat = 0;
    if (this.mode === '2d') {
      this.clampPan2D();
    } else {
      this.sphereGrad = null;
    }
    this.draw(true, 0);
    this.scheduleLoop();
  }

  setPaused(paused) {
    this.paused = !!paused;
    this.draw(true, 0);
    if (this.needsLoop()) this.scheduleLoop();
    else this.cancelRaf();
  }

  resetView() {
    this.velLon = 0;
    this.velLat = 0;
    this.highlightCC = '';
    this.targetZoom = 1.0;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.targetLon = Number(this.routerGeo.lon) || 78.96;
    this.targetLat = Math.max(-45, Math.min(45, Number(this.routerGeo.lat) || 21.5));
    this.notifyZoom();
    this.draw(true, 0);
    this.scheduleLoop();
  }

  setData(routerGeo, countries) {
    if (routerGeo && Number.isFinite(Number(routerGeo.lat)) && Number.isFinite(Number(routerGeo.lon))) {
      this.routerGeo = routerGeo;
    }
    this.countries = Array.isArray(countries)
      ? countries.filter(c => c && c.country_code && (Number(c.lat) !== 0 || Number(c.lon) !== 0))
      : [];
    const maxB = Math.max(1, ...this.countries.map(c => Number(c.bytes) || 0));
    const logMax = Math.log10(maxB + 10);
    this._originVec = toVec3(Number(this.routerGeo.lat) || 20.59, Number(this.routerGeo.lon) || 78.96);
    this._arcCache = this.countries.slice(0, 18).map((cty) => {
      const dstV = toVec3(Number(cty.lat), Number(cty.lon));
      const dot = Math.max(-1, Math.min(1, this._originVec[0] * dstV[0] + this._originVec[1] * dstV[1] + this._originVec[2] * dstV[2]));
      const lift = 1 + Math.min(0.30, Math.acos(dot) * 0.16);
      const pts = [];
      for (let s = 0; s <= 24; s++) {
        const t = s / 24;
        const [al, ao] = vec3ToLatLon(slerpPoint(this._originVec, dstV, t));
        pts.push([al, ao, 1 + Math.sin(t * Math.PI) * (lift - 1)]);
      }
      const volRatio = Math.max(0.15, Math.log10((Number(cty.bytes) || 0) + 10) / logMax);
      return {
        cty,
        lat: Number(cty.lat),
        lon: Number(cty.lon),
        volRatio,
        label: `${ccFlag(cty.country_code)} ${pillCountryName(cty.country, cty.country_code)}`.trim(),
        pts,
      };
    });
    if (this.running && this._isVisible && !document.hidden) {
      this.draw(true, 0);
      this.scheduleLoop();
    }
  }

  focusCountry(cc) {
    this.highlightCC = cc || '';
    const hit = this.countries.find(c => c.country_code === cc);
    if (hit) {
      if (this.mode === '3d') {
        this.velLon = 0;
        this.velLat = 0;
        this.targetLon = Number(hit.lon);
        this.targetLat = Math.max(-62, Math.min(62, Number(hit.lat)));
      } else {
        const z = Math.max(this.zoom, 2.0);
        const baseW = Math.max(100, this.w - 16);
        const baseH = Math.max(80, this.h - 16);
        const fx = ((Number(hit.lon) + 180) / 360 - 0.5) * baseW * z;
        const clLat = Math.max(MAP_LAT_BOT, Math.min(MAP_LAT_TOP, Number(hit.lat)));
        const fy = ((MAP_LAT_TOP - clLat) / MAP_LAT_SPAN - 0.5) * baseH * z;
        this.targetZoom = z;
        this.targetPanX = -fx;
        this.targetPanY = -fy;
        this.notifyZoom();
      }
    }
    this.draw(true, 0);
    this.scheduleLoop();
  }

  cancelRaf() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  needsLoop() {
    if (!this.running || !this._isVisible || document.hidden) return false;
    const interacting = this.dragging
      || this.pinching
      || this.targetLon !== null
      || this.targetZoom !== null
      || this.targetPanX !== null
      || Math.abs(this.velLon) > 0.03
      || Math.abs(this.velLat) > 0.03;
    if (interacting) return true;
    if (this.paused) return false;
    return (this.mode === '3d' && this.autoRotate && this.zoom < 2.2)
      || (Array.isArray(this._arcCache) && this._arcCache.length > 0);
  }

  scheduleLoop() {
    if (this.rafId || !this.needsLoop()) return;
    const loop = (ts) => {
      this.rafId = null;
      if (!this.needsLoop()) return;
      const dt = Math.min(50, Math.max(1, ts - this.lastDrawTs));
      const active = this.dragging
        || this.pinching
        || this.targetLon !== null
        || this.targetZoom !== null
        || this.targetPanX !== null
        || Math.abs(this.velLon) > 0.03
        || Math.abs(this.velLat) > 0.03;
      if (active || dt >= 32) {
        this.lastDrawTs = ts;
        this.draw(false, dt);
      }
      if (this.needsLoop()) {
        this.rafId = requestAnimationFrame(loop);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  start() {
    if (this.running) {
      this.scheduleLoop();
      return;
    }
    this.running = true;
    this.lastDrawTs = performance.now();
    this.syncSize();
    this.draw(true, 0);
    this.scheduleLoop();
  }

  stop() {
    this.running = false;
    this.cancelRaf();
  }

  destroy() {
    this.stop();
    if (this._cleanup) {
      this._cleanup();
      this._cleanup = null;
    }
    this._pillWidths.clear();
    this.sphereGrad = null;
    this._bg2dGrad = null;
  }

  getPalette() {
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    if (this._palette && this._paletteIsLight === isLight) return this._palette;
    this._paletteIsLight = isLight;
    this._palette = {
      isLight,
      ocean0: isLight ? '#eef6ff' : '#102138',
      ocean1: isLight ? '#cfe4fc' : '#060f1d',
      grid: isLight ? 'rgba(30,64,175,0.09)' : 'rgba(148,163,184,0.09)',
      landFill: isLight ? '#cbd5e1' : '#1e334a',
      landStroke: isLight ? 'rgba(51,65,85,0.52)' : 'rgba(125,175,210,0.40)',
      selFill: isLight ? 'rgba(16,185,129,0.55)' : 'rgba(16,185,129,0.44)',
      selStroke: isLight ? '#047857' : '#34d399',
      // India Bhagva / Saffron palette — crisp & high-contrast in both dark & light themes
      indiaFill: '#FF9933',
      indiaFillHi: '#FF8000',
      indiaStroke: isLight ? '#B45309' : '#FFD199',
      indiaStrokeHi: isLight ? '#7C2D12' : '#FFFFFF',
      rim: isLight ? 'rgba(30,64,175,0.28)' : 'rgba(148,163,184,0.26)',
      arcHi: isLight ? '#059669' : '#34d399',
      arcBase: isLight ? '14,116,144' : '56,189,248',
      pktHi: '#10b981',
      pktBase: isLight ? '#0284c7' : '#38bdf8',
      pillBg: isLight ? 'rgba(255,255,255,0.95)' : 'rgba(10,16,26,0.92)',
      pillBorder: isLight ? 'rgba(15,23,42,0.18)' : 'rgba(148,163,184,0.28)',
      pillText: isLight ? '#0f172a' : '#f8fafc',
      originBg: '#10b981',
      originRing: isLight ? '#047857' : '#6ee7b7',
    };
    return this._palette;
  }

  drawOriginBeacon(ctx, x, y, pal, pulseT) {
    const rRing = 5.5 + pulseT * 9.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, rRing, 0, Math.PI * 2);
    ctx.strokeStyle = pal.originRing;
    ctx.globalAlpha = Math.max(0, 0.72 * (1 - pulseT));
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = pal.originBg;
    ctx.fill();
    ctx.strokeStyle = pal.isLight ? '#ffffff' : '#09090b';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  drawClampedPills(ctx, items, pal, pad) {
    const { w, h } = this;
    ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';
    const placed = [];
    const hits = [];
    const overlaps = (b) => placed.some(o => !(b.x2 < o.x1 || b.x1 > o.x2 || b.y2 < o.y1 || b.y1 > o.y2));
    const pillH = 20;

    if (this._originScreen && this._originScreen.z > 0.02) {
      placed.push({
        x1: this._originScreen.x - 10,
        y1: this._originScreen.y - 10,
        x2: this._originScreen.x + 10,
        y2: this._originScreen.y + 10,
      });
    }
    // Keep floating zoom buttons area clear of country pills
    placed.push({ x1: w - 46, y1: h - 104, x2: w, y2: h });

    const ordered = items.slice().sort((a, b) => {
      if (a.isHi !== b.isHi) return a.isHi ? -1 : 1;
      return b.volRatio - a.volRatio;
    });

    for (let i = 0; i < ordered.length; i++) {
      const it = ordered[i];
      if (it.x < -14 || it.x > w + 14 || it.y < -14 || it.y > h + 14) continue;
      const alpha = this.mode === '2d' ? 1 : Math.max(0, Math.min(1, (it.z - 0.04) / 0.22));
      if (alpha <= 0.04) continue;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(it.x, it.y, it.isHi ? 4.6 : 2.8 + it.volRatio * 1.4, 0, Math.PI * 2);
      ctx.fillStyle = it.isHi ? pal.arcHi : pal.pktBase;
      ctx.fill();
      ctx.strokeStyle = pal.isLight ? '#ffffff' : '#09090b';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      hits.push({ cc: it.cc, x1: it.x - 12, y1: it.y - 12, x2: it.x + 12, y2: it.y + 12 });

      let tw = this._pillWidths.get(it.label);
      if (tw === undefined) {
        tw = ctx.measureText(it.label).width;
        if (this._pillWidths.size > 256) this._pillWidths.clear();
        this._pillWidths.set(it.label, tw);
      }
      const pw = tw + 11;
      const candidates = [
        [it.x + 9, it.y - pillH / 2],
        [it.x - pw - 9, it.y - pillH / 2],
        [it.x - pw / 2, it.y - pillH - 8],
        [it.x - pw / 2, it.y + 9],
      ];
      let chosen = null;
      for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
        const px = Math.min(w - pw - pad, Math.max(pad, candidates[cIdx][0]));
        const py = Math.min(h - pillH - pad, Math.max(pad, candidates[cIdx][1]));
        const box = { x1: px - 2, y1: py - 2, x2: px + pw + 2, y2: py + pillH + 2 };
        if (!overlaps(box)) {
          chosen = { px, py, box };
          break;
        }
      }
      if (!chosen && it.isHi) {
        const px = Math.min(w - pw - pad, Math.max(pad, it.x + 8));
        const py = Math.min(h - pillH - pad, Math.max(pad, it.y - pillH / 2));
        chosen = { px, py, box: { x1: px, y1: py, x2: px + pw, y2: py + pillH } };
      }
      if (chosen) {
        placed.push(chosen.box);
        hits.push({ cc: it.cc, x1: chosen.px - 2, y1: chosen.py - 2, x2: chosen.px + pw + 2, y2: chosen.py + pillH + 2 });
        ctx.fillStyle = pal.pillBg;
        ctx.strokeStyle = it.isHi ? pal.arcHi : pal.pillBorder;
        ctx.lineWidth = it.isHi ? 1.5 : 0.9;
        drawRoundedPill(ctx, chosen.px, chosen.py, pw, pillH, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.pillText;
        ctx.fillText(it.label, chosen.px + 5.5, chosen.py + pillH / 2 + 0.5);
      }
      ctx.restore();
    }
    this._hitTargets = hits;
  }

  draw2D(ctx, pal) {
    const { w, h } = this;
    const m = this.get2DMetrics();

    if (!this._bg2dGrad || this._bg2dTheme !== pal.isLight || this._bg2dH !== h) {
      this._bg2dTheme = pal.isLight;
      this._bg2dH = h;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, pal.ocean0);
      bg.addColorStop(1, pal.ocean1);
      this._bg2dGrad = bg;
    }
    ctx.fillStyle = this._bg2dGrad;
    drawRoundedPill(ctx, 0, 0, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    drawRoundedPill(ctx, 1, 1, w - 2, h - 2, 13);
    ctx.clip();

    // Subtle equirectangular graticule
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 0.7;
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = this.project2D(lat, 0, m).y;
      if (y >= 0 && y <= h) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
    }
    for (let lon = -150; lon <= 150; lon += 30) {
      const x = this.project2D(0, lon, m).x;
      if (x >= 0 && x <= w) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
    }

    const strokeW = Math.max(0.45, Math.min(0.95, 0.78 / Math.sqrt(this.zoom)));
    let hiCountry = null;
    const minLonVis = ((-m.ox) / m.mapW) * 360 - 180 - 2;
    const maxLonVis = ((w - m.ox) / m.mapW) * 360 - 180 + 2;
    const maxLatVis = MAP_LAT_TOP - ((-m.oy) / m.mapH) * MAP_LAT_SPAN + 2;
    const minLatVis = MAP_LAT_TOP - ((h - m.oy) / m.mapH) * MAP_LAT_SPAN - 2;

    // 1. World countries (viewport culled by bbox)
    ctx.fillStyle = pal.landFill;
    ctx.strokeStyle = pal.landStroke;
    ctx.lineWidth = strokeW;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < COUNTRIES_DATA.length; i++) {
      const c = COUNTRIES_DATA[i];
      if (this.highlightCC && c.cc === this.highlightCC) hiCountry = c;
      const bb = c.bbox;
      if (bb[1] < minLonVis || bb[0] > maxLonVis || bb[3] < minLatVis || bb[2] > maxLatVis) continue;
      const polys = c.polys2D;
      for (let j = 0; j < polys.length; j++) {
        const poly = polys[j];
        for (let k = 0; k < poly.length; k++) {
          const p = this.project2D(poly[k][1], poly[k][0], m);
          if (k === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
      }
    }
    ctx.fill();
    ctx.stroke();

    // 2. Highlighted destination country polygon
    if (hiCountry) {
      ctx.fillStyle = pal.selFill;
      ctx.strokeStyle = pal.selStroke;
      ctx.lineWidth = Math.max(0.9, strokeW * 1.6);
      ctx.beginPath();
      for (let j = 0; j < hiCountry.polys2D.length; j++) {
        const poly = hiCountry.polys2D[j];
        for (let k = 0; k < poly.length; k++) {
          const p = this.project2D(poly[k][1], poly[k][0], m);
          if (k === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }

    // 3. Official Survey of India composite outline (undivided J&K, Ladakh, Aksai Chin, Arunachal, A&N, Lakshadweep) in BHAGVA
    // Drawn strictly on top with solid fill so zero foreign/disputed internal lines show anywhere inside India!
    const inHi = this.highlightCC === 'IN';
    ctx.fillStyle = inHi ? pal.indiaFillHi : pal.indiaFill;
    ctx.strokeStyle = inHi ? pal.indiaStrokeHi : pal.indiaStroke;
    ctx.lineWidth = inHi ? Math.max(1.3, strokeW * 2.1) : Math.max(0.75, strokeW * 1.35);
    ctx.beginPath();
    for (let i = 0; i < INDIA_POLYS.length; i++) {
      const poly = INDIA_POLYS[i];
      for (let k = 0; k < poly.length; k++) {
        const p = this.project2D(poly[k][1], poly[k][0], m);
        if (k === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    // Guaranteed visible Andaman, Nicobar & Lakshadweep bhagva island markers at lower zooms
    const dotR = this.zoom < 1.8 ? 1.15 : (this.zoom < 3.0 ? 0.95 : 0.7);
    ctx.fillStyle = inHi ? pal.indiaFillHi : pal.indiaFill;
    for (let i = 0; i < INDIA_ISLAND_DOTS.length; i++) {
      const p = this.project2D(INDIA_ISLAND_DOTS[i][1], INDIA_ISLAND_DOTS[i][0], m);
      if (p.x >= -4 && p.x <= w + 4 && p.y >= -4 && p.y <= h + 4) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Route arcs + animated directional pulse comets
    const orig = this.project2D(Number(this.routerGeo.lat) || 20.59, Number(this.routerGeo.lon) || 78.96, m);
    this._originScreen = orig;
    const arcs = this._arcCache || [];
    const pillItems = [];

    for (let idx = 0; idx < arcs.length; idx++) {
      const arc = arcs[idx];
      const dst = this.project2D(arc.lat, arc.lon, m);
      const isHi = this.highlightCC && this.highlightCC === arc.cty.country_code;
      const dist = Math.hypot(dst.x - orig.x, dst.y - orig.y);
      const midX = (orig.x + dst.x) / 2;
      const midY = (orig.y + dst.y) / 2 - Math.min(72, dist * 0.25);

      ctx.beginPath();
      ctx.moveTo(orig.x, orig.y);
      ctx.quadraticCurveTo(midX, midY, dst.x, dst.y);
      ctx.strokeStyle = isHi ? pal.arcHi : `rgba(${pal.arcBase},${(0.35 + arc.volRatio * 0.55).toFixed(2)})`;
      ctx.lineWidth = isHi ? 2.6 : 1.0 + arc.volRatio * 2.0;
      ctx.stroke();

      const count = arc.volRatio > 0.6 ? 2 : 1;
      for (let mIdx = 0; mIdx < count; mIdx++) {
        const t = (this.phase + idx * 0.17 + mIdx * 0.5) % 1;
        const omt = 1 - t;
        const px = omt * omt * orig.x + 2 * omt * t * midX + t * t * dst.x;
        const py = omt * omt * orig.y + 2 * omt * t * midY + t * t * dst.y;
        ctx.beginPath();
        ctx.arc(px, py, isHi ? 3.2 : 2.1 + arc.volRatio * 1.1, 0, Math.PI * 2);
        ctx.fillStyle = isHi ? pal.pktHi : pal.pktBase;
        ctx.fill();
      }
      pillItems.push({ cc: arc.cty.country_code, label: arc.label, x: dst.x, y: dst.y, z: 1, isHi, volRatio: arc.volRatio });
    }

    if (orig.x >= -10 && orig.x <= w + 10 && orig.y >= -10 && orig.y <= h + 10) {
      this.drawOriginBeacon(ctx, orig.x, orig.y, pal, (this.phase * 1.8) % 1);
    }
    ctx.restore();
    this.drawClampedPills(ctx, pillItems, pal, 6);
  }

  drawPoly3DPrecomp(ctx, ring, cosRL, sinRL, cosC, sinC, cx, cy, R) {
    const n = ring.n;
    if (n < 3) return false;
    if (this._polyX.length < n) {
      let cap = this._polyX.length;
      while (cap < n) cap *= 2;
      this._polyX = new Float64Array(cap);
      this._polyY = new Float64Array(cap);
    }
    const px = this._polyX;
    const py = this._polyY;
    const cosLa = ring.cosLa;
    const sinLa = ring.sinLa;
    const cosLo = ring.cosLo;
    const sinLo = ring.sinLo;
    let anyFront = false;
    for (let k = 0; k < n; k++) {
      const cLa = cosLa[k], sLa = sinLa[k];
      const cLo = cosLo[k], sLo = sinLo[k];
      const cosL = cLo * cosRL + sLo * sinRL;
      const sinL = sLo * cosRL - cLo * sinRL;
      const x = cx + cLa * sinL * R;
      const y = cy - (sLa * cosC - cLa * cosL * sinC) * R;
      const z = sLa * sinC + cLa * cosL * cosC;
      if (z >= 0) {
        if (z > 0) anyFront = true;
        px[k] = x;
        py[k] = y;
      } else {
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d < 0.001) {
          px[k] = cx + R;
          py[k] = cy;
        } else {
          px[k] = cx + (dx / d) * R;
          py[k] = cy + (dy / d) * R;
        }
      }
    }
    if (!anyFront) return false;
    ctx.moveTo(px[0], py[0]);
    for (let k = 1; k < n; k++) ctx.lineTo(px[k], py[k]);
    ctx.closePath();
    return true;
  }

  draw(force, dtMs) {
    if (this.w < 220 || this.h < 200) this.syncSize();
    const { w, h, dpr } = this;
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const k = dtMs > 0 ? dtMs / 16.67 : 0;
    if (!this.paused) {
      this.phase = (this.phase + 0.009 * (k || 0)) % 1;
    }

    if (!force && k > 0) {
      if (this.targetZoom !== null) {
        const ease = 1 - Math.pow(0.80, k);
        this.zoom += (this.targetZoom - this.zoom) * ease;
        if (Math.abs(this.targetZoom - this.zoom) < 0.01) {
          this.zoom = this.targetZoom;
          this.targetZoom = null;
        }
        if (this.zoom <= 1.005) { this.panX = 0; this.panY = 0; }
        else this.clampPan2D();
        this.sphereGrad = null;
        this.notifyZoom();
      }
      if (this.targetPanX !== null && this.targetPanY !== null) {
        const ease = 1 - Math.pow(0.82, k);
        this.panX += (this.targetPanX - this.panX) * ease;
        this.panY += (this.targetPanY - this.panY) * ease;
        this.clampPan2D();
        if (Math.hypot(this.targetPanX - this.panX, this.targetPanY - this.panY) < 0.8) {
          this.panX = this.targetPanX;
          this.panY = this.targetPanY;
          this.targetPanX = null;
          this.targetPanY = null;
          this.clampPan2D();
        }
      }
    }

    const pal = this.getPalette();

    if (this.mode === '2d') {
      this.draw2D(ctx, pal);
      return;
    }

    if (!force && !this.dragging && !this.pinching) {
      if (this.targetLon !== null) {
        let dl = this.targetLon - this.rotLon;
        while (dl > 180) dl -= 360;
        while (dl < -180) dl += 360;
        const ease = 1 - Math.pow(0.84, k);
        this.rotLon += dl * ease;
        this.rotLat += (this.targetLat - this.rotLat) * ease;
        if (Math.abs(dl) < 0.25 && Math.abs(this.targetLat - this.rotLat) < 0.25) {
          this.rotLon = this.targetLon;
          this.rotLat = this.targetLat;
          this.targetLon = null;
          this.targetLat = null;
        }
      } else if (Math.abs(this.velLon) > 0.03 || Math.abs(this.velLat) > 0.03) {
        this.rotLon += this.velLon * k;
        this.rotLat = Math.max(-72, Math.min(72, this.rotLat + this.velLat * k));
        const damp = Math.pow(0.92, k);
        this.velLon *= damp;
        this.velLat *= damp;
        if (Math.abs(this.velLon) <= 0.03) this.velLon = 0;
        if (Math.abs(this.velLat) <= 0.03) this.velLat = 0;
      } else if (this.autoRotate && !this.paused && this.zoom < 2.2) {
        this.rotLon += 0.12 * k;
      }
    }

    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.44 * this.zoom;
    const rotLatRad = this.rotLat * DEG;
    const rotLonRad = this.rotLon * DEG;
    const cosC = Math.cos(rotLatRad);
    const sinC = Math.sin(rotLatRad);
    const cosRL = Math.cos(rotLonRad);
    const sinRL = Math.sin(rotLonRad);
    const pt = this._ptScratch;
    const ptPrev = this._ptPrev;

    // Outer viewport rounded clip when zoomed past card bounds
    ctx.save();
    drawRoundedPill(ctx, 0, 0, w, h, 14);
    ctx.clip();

    if (!this.sphereGrad || this.gradTheme !== pal.isLight || Math.abs(this.gradR - R) > 1) {
      this.gradTheme = pal.isLight;
      this.gradR = R;
      const g = ctx.createRadialGradient(cx - R * 0.30, cy - R * 0.30, R * 0.05, cx, cy, R);
      g.addColorStop(0, pal.ocean0);
      g.addColorStop(1, pal.ocean1);
      this.sphereGrad = g;
    }

    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = this.sphereGrad;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // Graticule
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 0.7;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      let st = false;
      for (let lon = -180; lon <= 180; lon += 10) {
        project3DInto(lat, lon, this.rotLon, cosC, sinC, cx, cy, R, pt);
        if (pt.z > 0) { if (!st) { ctx.moveTo(pt.x, pt.y); st = true; } else ctx.lineTo(pt.x, pt.y); }
        else st = false;
      }
      ctx.stroke();
    }
    for (let lon = -180; lon < 180; lon += 30) {
      ctx.beginPath();
      let st = false;
      for (let lat = -84; lat <= 84; lat += 10) {
        project3DInto(lat, lon, this.rotLon, cosC, sinC, cx, cy, R, pt);
        if (pt.z > 0) { if (!st) { ctx.moveTo(pt.x, pt.y); st = true; } else ctx.lineTo(pt.x, pt.y); }
        else st = false;
      }
      ctx.stroke();
    }

    const strokeW = Math.max(0.45, Math.min(0.95, 0.80 / Math.sqrt(this.zoom)));
    let hiCountry = null;

    // 1. All world countries (hemisphere-culled by precomputed bounding cone, zero per-vertex trig/allocs)
    ctx.fillStyle = pal.landFill;
    ctx.strokeStyle = pal.landStroke;
    ctx.lineWidth = strokeW;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < COUNTRIES_DATA.length; i++) {
      const c = COUNTRIES_DATA[i];
      if (this.highlightCC && c.cc === this.highlightCC) hiCountry = c;
      const bd = c.bound;
      if (!bd.noCull) {
        const cosDL = bd.cLon * cosRL + bd.sLon * sinRL;
        const cz = bd.sLat * sinC + bd.cLat * cosC * cosDL;
        if (cz < -bd.sinR - 0.05) continue;
      }
      const p3 = c.polys3D;
      for (let j = 0; j < p3.length; j++) {
        this.drawPoly3DPrecomp(ctx, p3[j], cosRL, sinRL, cosC, sinC, cx, cy, R);
      }
    }
    ctx.fill();
    ctx.stroke();

    // 2. Highlighted selected country polygon
    if (hiCountry) {
      ctx.fillStyle = pal.selFill;
      ctx.strokeStyle = pal.selStroke;
      ctx.lineWidth = Math.max(0.95, strokeW * 1.65);
      ctx.beginPath();
      const hp3 = hiCountry.polys3D;
      for (let j = 0; j < hp3.length; j++) {
        this.drawPoly3DPrecomp(ctx, hp3[j], cosRL, sinRL, cosC, sinC, cx, cy, R);
      }
      ctx.fill();
      ctx.stroke();
    }

    // 3. Official Survey of India composite outline (J&K, Ladakh, Aksai Chin, Arunachal, A&N, Lakshadweep) in BHAGVA
    const inHi = this.highlightCC === 'IN';
    ctx.fillStyle = inHi ? pal.indiaFillHi : pal.indiaFill;
    ctx.strokeStyle = inHi ? pal.indiaStrokeHi : pal.indiaStroke;
    ctx.lineWidth = inHi ? Math.max(1.3, strokeW * 2.1) : Math.max(0.75, strokeW * 1.35);
    ctx.beginPath();
    let indiaVisible = false;
    for (let i = 0; i < INDIA_POLYS_3D.length; i++) {
      if (this.drawPoly3DPrecomp(ctx, INDIA_POLYS_3D[i], cosRL, sinRL, cosC, sinC, cx, cy, R)) indiaVisible = true;
    }
    if (indiaVisible) {
      ctx.fill();
      ctx.stroke();
      const dotR = this.zoom < 1.8 ? 1.15 : (this.zoom < 3.0 ? 0.95 : 0.72);
      ctx.fillStyle = inHi ? pal.indiaFillHi : pal.indiaFill;
      for (let i = 0; i < INDIA_ISLAND_DOTS.length; i++) {
        project3DInto(INDIA_ISLAND_DOTS[i][1], INDIA_ISLAND_DOTS[i][0], this.rotLon, cosC, sinC, cx, cy, R, pt);
        if (pt.z > 0.04) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 4. Depth-faded Great-Circle Arcs batched by alpha bucket (reduces ~432 strokes to <=18)
    const ALPHA_LEVELS = [0.16, 0.30, 0.45, 0.60, 0.78, 0.95];
    const thinB = this._arcBucketsThin;
    const thickB = this._arcBucketsThick;
    const hiB = this._arcBucketsHi;
    for (let b = 0; b < 6; b++) { thinB[b].length = 0; thickB[b].length = 0; hiB[b].length = 0; }

    const arcs = this._arcCache || [];
    for (let idx = 0; idx < arcs.length; idx++) {
      const arc = arcs[idx];
      const isHi = this.highlightCC && this.highlightCC === arc.cty.country_code;
      const baseAlpha = isHi ? 0.95 : (0.34 + arc.volRatio * 0.56);
      const bucketGroup = isHi ? hiB : (arc.volRatio > 0.55 ? thickB : thinB);
      let hasPrev = false;
      for (let s = 0; s < arc.pts.length; s++) {
        const ptInfo = arc.pts[s];
        project3DInto(ptInfo[0], ptInfo[1], this.rotLon, cosC, sinC, cx, cy, R * ptInfo[2], pt);
        if (hasPrev) {
          const avgZ = (ptPrev.z + pt.z) * 0.5;
          const depthFade = Math.max(0, Math.min(1, (avgZ + 0.08) / 0.34));
          if (depthFade > 0.02) {
            const a = baseAlpha * depthFade;
            const bi = a < 0.23 ? 0 : (a < 0.38 ? 1 : (a < 0.52 ? 2 : (a < 0.69 ? 3 : (a < 0.86 ? 4 : 5))));
            bucketGroup[bi].push(ptPrev.x, ptPrev.y, pt.x, pt.y);
          }
        }
        ptPrev.x = pt.x; ptPrev.y = pt.y; ptPrev.z = pt.z;
        hasPrev = true;
      }
    }

    const flushBuckets = (buckets, rgbStr, lineW) => {
      ctx.lineWidth = lineW;
      for (let b = 0; b < 6; b++) {
        const arr = buckets[b];
        if (arr.length === 0) continue;
        ctx.beginPath();
        for (let i = 0; i < arr.length; i += 4) {
          ctx.moveTo(arr[i], arr[i + 1]);
          ctx.lineTo(arr[i + 2], arr[i + 3]);
        }
        ctx.strokeStyle = `rgba(${rgbStr},${ALPHA_LEVELS[b]})`;
        ctx.stroke();
      }
    };
    flushBuckets(thinB, pal.arcBase, 1.35);
    flushBuckets(thickB, pal.arcBase, 2.45);
    flushBuckets(hiB, '16,185,129', 2.65);

    for (let idx = 0; idx < arcs.length; idx++) {
      const arc = arcs[idx];
      const isHi = this.highlightCC && this.highlightCC === arc.cty.country_code;
      const pulses = arc.volRatio > 0.6 ? 2 : 1;
      for (let m = 0; m < pulses; m++) {
        const t = (this.phase + idx * 0.17 + m * 0.5) % 1;
        const fIdx = t * (arc.pts.length - 1);
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(arc.pts.length - 1, i0 + 1);
        const frac = fIdx - i0;
        const al = arc.pts[i0][0] + (arc.pts[i1][0] - arc.pts[i0][0]) * frac;
        const ao = arc.pts[i0][1] + (arc.pts[i1][1] - arc.pts[i0][1]) * frac;
        const el = arc.pts[i0][2] + (arc.pts[i1][2] - arc.pts[i0][2]) * frac;
        project3DInto(al, ao, this.rotLon, cosC, sinC, cx, cy, R * el, pt);
        const pa = Math.max(0, Math.min(1, (pt.z + 0.04) / 0.28));
        if (pa > 0.05) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isHi ? 3.4 : 2.1 + arc.volRatio * 1.2, 0, Math.PI * 2);
          ctx.fillStyle = isHi ? pal.pktHi : pal.pktBase;
          ctx.globalAlpha = pa;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }

    ctx.restore();

    // Rim outline
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Origin beacon
    const origP = project3DInto(Number(this.routerGeo.lat) || 20.59, Number(this.routerGeo.lon) || 78.96, this.rotLon, cosC, sinC, cx, cy, R, { x: 0, y: 0, z: 0 });
    this._originScreen = origP;
    if (origP.z > 0.04 && origP.x >= -10 && origP.x <= w + 10 && origP.y >= -10 && origP.y <= h + 10) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (origP.z - 0.04) / 0.20));
      this.drawOriginBeacon(ctx, origP.x, origP.y, pal, (this.phase * 1.8) % 1);
      ctx.restore();
    }

    ctx.restore();

    // Clamped country pills + tap targets
    const pillItems = arcs.map(a => {
      project3DInto(a.lat, a.lon, this.rotLon, cosC, sinC, cx, cy, R, pt);
      return {
        cc: a.cty.country_code,
        label: a.label,
        x: pt.x,
        y: pt.y,
        z: pt.z,
        isHi: !!(this.highlightCC && this.highlightCC === a.cty.country_code),
        volRatio: a.volRatio,
      };
    });
    this.drawClampedPills(ctx, pillItems, pal, 6);
  }
}

const globeInstances = new Map();

export function initObsGlobe(canvasId, onCountryTap, hooks) {
  const el = document.getElementById(canvasId);
  if (!el) return null;
  let inst = globeInstances.get(canvasId);
  if (!inst || inst.canvas !== el) {
    if (inst) { inst.destroy(); }
    inst = new MaxnetGlobe(el);
    globeInstances.set(canvasId, inst);
  }
  if (typeof onCountryTap === 'function') inst.onCountryTap = onCountryTap;
  if (hooks && typeof hooks.onZoomChange === 'function') inst.onZoomChange = hooks.onZoomChange;
  if (hooks && typeof hooks.onRotateChange === 'function') inst.onRotateChange = hooks.onRotateChange;
  inst.start();
  return inst;
}

export function updateObsGlobeData(routerGeo, countries) {
  globeInstances.forEach(inst => inst.setData(routerGeo, countries));
}

export function focusObsGlobeCountry(cc) {
  globeInstances.forEach(inst => inst.focusCountry(cc));
}

export function setObsGlobeMode(mode) {
  globeInstances.forEach(inst => inst.setMode(mode));
}

export function setObsGlobePaused(paused) {
  globeInstances.forEach(inst => inst.setPaused(paused));
}

export function setObsGlobeAutoRotate(enabled) {
  globeInstances.forEach(inst => inst.setAutoRotate(enabled));
}

export function zoomObsGlobeIn() {
  globeInstances.forEach(inst => inst.zoomIn());
}

export function zoomObsGlobeOut() {
  globeInstances.forEach(inst => inst.zoomOut());
}

export function resetObsGlobeView() {
  globeInstances.forEach(inst => inst.resetView());
}

export function stopObsGlobe() {
  globeInstances.forEach(inst => inst.destroy());
  globeInstances.clear();
}
