// MAXNET Router OS — topo-world-map
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.
/* Compact cached 2D SVG world map reused from Global Internet Traffic Map (world-map-data.js).
 * Includes Official Survey of India composite boundary (Bhagva) + Andaman/Nicobar/Lakshadweep dots. */
import { WORLD_COUNTRIES, INDIA_POLYS, INDIA_ISLAND_DOTS } from './world-map-data.js';

export const TOPO_MAP_W = 360;
export const TOPO_MAP_H = 144;
const MAP_LAT_TOP = 84;
const MAP_LAT_BOT = -60;
const MAP_LAT_SPAN = MAP_LAT_TOP - MAP_LAT_BOT;

const r1 = (n) => Math.round(n * 10) / 10;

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
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) {
      if (cur.length >= 3) segs.push(cur);
      cur = [ring[i]];
    } else {
      cur.push(ring[i]);
    }
  }
  if (cur.length >= 3) segs.push(cur);
  return segs;
}

export function projectTopoWorld(lat, lon) {
  const clLat = Math.max(MAP_LAT_BOT, Math.min(MAP_LAT_TOP, Number(lat) || 0));
  const clLon = Math.max(-180, Math.min(180, Number(lon) || 0));
  return {
    x: r1(((clLon + 180) / 360) * TOPO_MAP_W),
    y: r1(((MAP_LAT_TOP - clLat) / MAP_LAT_SPAN) * TOPO_MAP_H),
  };
}

function ringToSvgD(ring) {
  if (!ring || ring.length < 3) return '';
  let d = '';
  for (let i = 0; i < ring.length; i++) {
    const p = projectTopoWorld(ring[i][1], ring[i][0]);
    d += (i === 0 ? `M${p.x} ${p.y}` : `L${p.x} ${p.y}`);
  }
  return d + 'Z';
}

let _cachedWorldSvg = null;

export function getTopoWorldSvgData() {
  if (_cachedWorldSvg) return _cachedWorldSvg;
  const worldParts = [];
  const countryPaths = new Map();

  for (let i = 0; i < WORLD_COUNTRIES.length; i++) {
    const c = WORLD_COUNTRIES[i];
    const parts = [];
    for (let j = 0; j < c.polys.length; j++) {
      const segs = splitRingAntimeridian(c.polys[j]);
      for (let k = 0; k < segs.length; k++) {
        const d = ringToSvgD(segs[k]);
        if (d) {
          parts.push(d);
          if (c.cc !== 'IN') worldParts.push(d);
        }
      }
    }
    if (c.cc && parts.length) {
      const prev = countryPaths.get(c.cc) || '';
      countryPaths.set(c.cc, prev + parts.join(''));
    }
  }

  const indiaParts = [];
  for (let i = 0; i < INDIA_POLYS.length; i++) {
    const d = ringToSvgD(INDIA_POLYS[i]);
    if (d) indiaParts.push(d);
  }
  const indiaPathD = indiaParts.join('');
  countryPaths.set('IN', indiaPathD);

  const indiaIslands = [];
  for (let i = 0; i < INDIA_ISLAND_DOTS.length; i++) {
    const dot = INDIA_ISLAND_DOTS[i];
    indiaIslands.push(projectTopoWorld(dot[1], dot[0]));
  }

  _cachedWorldSvg = {
    worldPathD: worldParts.join(''),
    indiaPathD,
    indiaIslands,
    countryPaths,
  };
  return _cachedWorldSvg;
}
