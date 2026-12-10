// Land cover for an area in a past age (Delos, 88 BC), drawn by hand from the archaeology
// instead of read from today's satellites (scripts/fetch-landcover.mjs skips those areas).
//
//   node scripts/ancient-cover.mjs [--area delos]
//
// Writes the same files as fetch-landcover.mjs: <file>-cover.png (R = built up, G = trees,
// B = fields, 0..255 = 0..100 %) and the "cover" entry of <file>.json. The game puts houses
// and trees of that age on it (src/engine/houses.ts, trees.ts).
//
// Delos about 88 BC, before the sack by Mithridates' fleet: a crowded free port of perhaps
// 25 000 people. The town filled the west coast around the Sanctuary of Apollo: the Theatre
// Quarter south of it, the warehouses along the shore further south, the quarters north of
// the Sacred Lake and round the Stadium on the north-east coast, and houses up the foot of
// Mount Kynthos. The island itself was bare (it was not farmed; its food came by sea), with
// gardens by the Inopos stream. Rheneia across the strait held the farms and the graves;
// Mykonos was a small country town. Places from the plans of the French School at Athens
// (Exploration archéologique de Délos), rounded to tens of metres.

import { pngRGB as png } from './png.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { areaFromArgs } from './map-areas.mjs';

const AREA = areaFromArgs();
const OUT_DIR = new URL('../src/assets/map/', import.meta.url);
const CELL = 40; // m, as the heights and today's land cover

// Zones: a box (south, west, north, east) or a circle (lat, lon, r in m), and the shares
// (0..1) of town, trees and fields it sets; later zones override earlier ones where they
// say something. A share of 0 in a later zone clears it (the temples, the lake).
const ZONES = {
  delos: [
    // The countryside: Rheneia (west of the strait) farmed; Delos bare; Mykonos farmed.
    { box: [37.35, 25.19, 37.47, 25.258], built: 0.015, trees: 0.06, fields: 0.35 },
    { box: [37.37, 25.258, 37.42, 25.29], built: 0.02, trees: 0.03, fields: 0.04 },
    { box: [37.35, 25.29, 37.47, 25.36], built: 0.02, trees: 0.07, fields: 0.3 },
    // Delos: the town.
    { box: [37.392, 25.264, 37.3965, 25.268], built: 0.6 }, // warehouses along the south shore
    { box: [37.396, 25.264, 37.3995, 25.2705], built: 0.85 }, // the Theatre Quarter
    { box: [37.3965, 25.2705, 37.4005, 25.2735], built: 0.45 }, // up the foot of Kynthos
    { box: [37.4035, 25.2655, 37.4075, 25.272], built: 0.55 }, // north of the Sacred Lake
    { box: [37.4065, 25.272, 37.41, 25.2765], built: 0.5 }, // round the Stadium
    { circle: [37.398, 25.2705, 120], trees: 0.3, fields: 0.3 }, // gardens by the Inopos
    // Kept open: the Sanctuary of Apollo, the Sacred Lake, the Agora of the Italians.
    { circle: [37.4007, 25.2672, 130], built: 0, trees: 0.02, fields: 0 },
    { circle: [37.403, 25.268, 70], built: 0, trees: 0.15, fields: 0 }, // the lake's palms
    // Rheneia: the houses by the landing facing Delos.
    { box: [37.388, 25.25, 37.396, 25.2575], built: 0.2 },
    // Mykonos: the town on its bay.
    { box: [37.443, 25.324, 37.449, 25.331], built: 0.45 },
  ],
};
const zones = ZONES[AREA.id];
if (!zones) {
  console.log(`${AREA.id}: no hand-drawn land cover`);
  process.exit(0);
}

const meta = JSON.parse(readFileSync(new URL(`${AREA.file}.json`, OUT_DIR), 'utf8'));
const { origin, northWest, cellSize } = meta;
const M_PER_DEG_LAT = 110574;
const M_PER_DEG_LON = 111320 * Math.cos((origin.lat * Math.PI) / 180);
const toLatLon = (x, y) => [origin.lat + y / M_PER_DEG_LAT, origin.lon + x / M_PER_DEG_LON];
const W = Math.ceil((meta.width * cellSize) / CELL);
const H = Math.ceil((meta.height * cellSize) / CELL);

/** Smooth noise 0..1 (value noise on a 160 m lattice), to break the zones' straight edges. */
function noise(x, y) {
  const hash = (i, j) => {
    let h = (i * 374761393 + j * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const s = 160;
  const i = Math.floor(x / s);
  const j = Math.floor(y / s);
  const u = x / s - i;
  const v = y / s - j;
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return a + (b - a) * v;
}

function inside(z, lat, lon, x, y) {
  // A wobble of up to ±40 m on every edge.
  const wob = (noise(x + 7000, y) - 0.5) * 80;
  if (z.box) {
    const [s, w, n, e] = z.box;
    const dy = Math.min(lat - s, n - lat) * M_PER_DEG_LAT;
    const dx = Math.min(lon - w, e - lon) * M_PER_DEG_LON;
    return Math.min(dx, dy) + wob > 0;
  }
  const [clat, clon, r] = z.circle;
  return Math.hypot((lat - clat) * M_PER_DEG_LAT, (lon - clon) * M_PER_DEG_LON) < r + wob * 0.5;
}

const rgb = Buffer.alloc(W * H * 3);
for (let j = 0; j < H; j++)
  for (let i = 0; i < W; i++) {
    const x = northWest.x + (i + 0.5) * CELL;
    const y = northWest.y - (j + 0.5) * CELL;
    const [lat, lon] = toLatLon(x, y);
    const share = [0, 0, 0];
    for (const z of zones) {
      if (!inside(z, lat, lon, x, y)) continue;
      if (z.built !== undefined) share[0] = z.built;
      if (z.trees !== undefined) share[1] = z.trees;
      if (z.fields !== undefined) share[2] = z.fields;
    }
    // Denser and thinner patches within a zone.
    const n = 0.75 + noise(x, y) * 0.5;
    const o = (j * W + i) * 3;
    for (let k = 0; k < 3; k++) rgb[o + k] = Math.round(255 * Math.min(1, share[k] * n));
  }

writeFileSync(new URL(`${AREA.file}-cover.png`, OUT_DIR), png(W, H, rgb));
meta.cover = { source: 'drawn by hand from the archaeological plans (scripts/ancient-cover.mjs)', cellSize: CELL, width: W, height: H };
writeFileSync(new URL(`${AREA.file}.json`, OUT_DIR), JSON.stringify(meta, null, 2) + '\n');
console.log(`wrote ${AREA.file}-cover.png (${W} x ${H})`);
