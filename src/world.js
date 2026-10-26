// The Icelandic arena: one deterministic height function shared by rendering and physics.
import { makeSimplex, mulberry32, clamp, lerp, smoothstep } from './noise.js';

export const WATER = 0.2;          // water surface height
export const ARENA = 270;          // where the mountains start (superellipse radius)
export const SURF = { SAND: 0, MOSS: 1, ROCK: 2, MUD: 3, GRAVEL: 4, WATER: 5, DIRT: 6 };
export const SURF_PROPS = [
  // mu = dry grip, wet = grip multiplier in the rain, sink = how far the tyre digs in (m)
  { name: 'Black sand', mu: 0.98, wet: 0.95, roll: 0.015, sink: 0.05, dust: [0.18, 0.17, 0.17] },
  { name: 'Moss',       mu: 0.88, wet: 0.78, roll: 0.02,  sink: 0.02, dust: [0.34, 0.40, 0.20] },
  { name: 'Rock',       mu: 1.12, wet: 0.8,  roll: 0.012, sink: 0,    dust: [0.35, 0.34, 0.33] },
  { name: 'Mud',        mu: 0.52, wet: 0.88, roll: 0.05,  sink: 0.16, dust: [0.30, 0.21, 0.12] },
  { name: 'Gravel',     mu: 0.92, wet: 0.92, roll: 0.03,  sink: 0.03, dust: [0.30, 0.27, 0.24] },
  { name: 'Water',      mu: 0.55, wet: 1,    roll: 0.06,  sink: 0,    dust: [0.75, 0.85, 0.95] },
  { name: 'Dirt',       mu: 1.0,  wet: 0.74, roll: 0.03,  sink: 0.03, dust: [0.36, 0.27, 0.19] },
];

const n1 = makeSimplex(11), n2 = makeSimplex(23), n3 = makeSimplex(37), n4 = makeSimplex(51);

// ---------- course features ----------
const RIVER = [[-360, 14], [-200, 25], [-100, 5], [0, 20], [100, 35], [200, 15], [360, 30]];
const LAKE = { x: 175, z: -120, rx: 72, rz: 46 };
export const MUD_PITS = [
  { x: 0, z: -80, rx: 9, rz: 16, depth: 0.6 },
  { x: 72, z: 62, rx: 10, rz: 8, depth: 0.5 },
  { x: -150, z: 95, rx: 9, rz: 12, depth: 0.5 },
  { x: -158, z: -181, rx: 7.5, rz: 9.5, depth: 1.1 },   // Hraunbraut: deep mud pit
];
const DITCHES = [ // across-track trenches
  { x: -115, z: -75, angle: 0, len: 26, w: 2.8, depth: 1.25 },
  { x: -117, z: -45, angle: 0.15, len: 26, w: 2.6, depth: 1.1 },
  { x: -48, z: -12, angle: 0.4, len: 22, w: 2.2, depth: 1.1 },
];
const WHOOPS = { x0: 40, z0: 62, x1: 40, z1: 138, half: 9, amp: 0.6, wave: 9 };
const BUMPS = [ // [x, z, height, sigma]
  [-50, -60, 2.3, 8],                  // jump hump
  [120, 90, 8, 17], [152, 132, 10, 21], [100, 142, 6, 13], // black sand dunes
  [-62, -178, 5, 24], [62, -182, 4.5, 22], // spectator hills
  [-230, -40, 7, 30], [220, 80, 9, 34], [-30, 60, 1.6, 14],
];
const PIT = { x: 0, z: -140, r0: 32, r1: 48, h: 1.8 };

function distToRiver(x, z) {
  let best = 1e9;
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [ax, az] = RIVER[i], [bx, bz] = RIVER[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const px = ax + dx * t - x, pz = az + dz * t - z;
    const d = px * px + pz * pz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function smin(a, b, k) {
  const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
  return lerp(b, a, h) - k * h * (1 - h);
}

// "Brekkan" - the big competition hill. Steep in the middle, gentler lanes on the sides.
function brekka(x, z) {
  const side = 1 - smoothstep(70, 95, Math.abs(x));
  if (side <= 0 || z < 145) return 0;
  const Lf = x < 0 ? lerp(36, 82, smoothstep(-5, -50, x)) : lerp(36, 66, smoothstep(5, 50, x));
  const t = Math.max(0, (z - 150) / Lf);
  const f = smin(Math.pow(t, 1.8), 1, 0.06);
  return 32 * Math.max(0, f) * side;
}
export function brekkaFaceFactor(x, z) { // 0 flat .. 1 on the steep face
  if (z < 150 || Math.abs(x) > 85) return 0;
  const Lf = x < 0 ? lerp(36, 82, smoothstep(-5, -50, x)) : lerp(36, 66, smoothstep(5, 50, x));
  const t = (z - 150) / Lf;
  return t > 0.05 && t < 1.02 ? 1 : 0;
}

function lavaMask(x, z) {
  return smoothstep(0, 1, Math.min((x + 215) / 18, (-82 - x) / 14, (z - 52) / 14, (195 - z) / 18));
}

// ---------- Hraunbraut: a dedicated torfæra course in the south-west corner ----------
const HR = {
  box: [-240, -132, -220, -100],                 // x0, x1, z0, z1
  mesa: { x: -210, z: -128, r: 16, h: 8.5 },       // steep dirt hill with a small summit
  camber: { x: -186, z: -181, sx: 15, sz: 6.5, h: 6.5 }, // long bank to drive across (off-camber)
  stream: [-178, -192, -134, -191],              // water crossing (segment)
  mounds: [[-171, -126, 1.6, 3.2], [-177, -133, 2.2, 3.8], [-183, -124, 1.8, 3.0], [-187, -134, 2.4, 4.2], [-178, -121, 1.2, 2.6], [-191, -129, 1.4, 3.0]],
};
function inHraun(x, z) { const b = HR.box; return x > b[0] && x < b[1] && z > b[2] && z < b[3]; }
function distToSeg(x, z, s) {
  const [ax, az, bx, bz] = s, dx = bx - ax, dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}
function hraunbraut(x, z) {
  const b = HR.box;
  if (x < b[0] - 20 || x > b[1] + 20 || z < b[2] - 20 || z > b[3] + 20) return 0;
  let d = 0;
  // mesa: superellipse plateau with steep faces
  const m = HR.mesa, ex = (x - m.x) / m.r, ez = (z - m.z) / m.r;
  const e = Math.sqrt(Math.sqrt(ex * ex * ex * ex + ez * ez * ez * ez));
  if (e < 1.05) d += m.h * smoothstep(1.0, 0.35, e) + n3(x * 0.3, z * 0.3) * 0.08 * (1 - e);
  // off-camber bank
  const c = HR.camber, cx = (x - c.x) / c.sx, cz = (z - c.z) / c.sz;
  if (cx * cx + cz * cz < 9) d += c.h * Math.exp(-(cx * cx + cz * cz) / 2);
  // uneven mounds
  for (const [mx, mz, mh, ms] of HR.mounds) {
    const q = ((x - mx) * (x - mx) + (z - mz) * (z - mz)) / (ms * ms);
    if (q < 9) d += mh * Math.exp(-q);
  }
  // rutted ground everywhere on the course (faded in at the edges)
  const mask = smoothstep(0, 8, Math.min(x - b[0], b[1] - x, z - b[2], b[3] - z));
  if (mask > 0) d += mask * (n4(x * 0.35, z * 0.35) * 0.12 + Math.abs(n2(x * 0.11, z * 0.11)) * 0.35);
  return d;
}

// ---------- Árnar: a snaking stream crossed five times (south of the lake) ----------
const STREAM2 = [[60, -178], [90, -205], [120, -176], [150, -206], [180, -178], [205, -200]];
function distToStream2(x, z) {
  if (x < 40 || x > 225 || z < -225 || z > -160) return 1e9;
  let best = 1e9;
  for (let i = 0; i < STREAM2.length - 1; i++) {
    const d = distToSeg(x, z, [STREAM2[i][0], STREAM2[i][1], STREAM2[i + 1][0], STREAM2[i + 1][1]]);
    if (d < best) best = d;
  }
  return best;
}

// ---------- Eldfjallið: a scoria volcano with a crater you drive through (north-east) ----------
const CR = { x: 170, z: 188, h: 13, rim: 22, outer: 44, inner: 11, floor: 5, breach: Math.PI / 4 };
function craterR(x, z) { return Math.hypot(x - CR.x, z - CR.z); }
function crater(x, z) {
  const dx = x - CR.x, dz = z - CR.z, r = Math.hypot(dx, dz);
  if (r > CR.outer) return 0;
  let da = Math.atan2(dz, dx) - CR.breach;
  while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  const rim = CR.h * (1 - 0.55 * Math.exp(-(da * da) / 0.1)); // lowered notch = the way out
  const rough = n3(x * 0.25, z * 0.25) * 0.25;
  if (r >= CR.rim) return rim * smoothstep(CR.outer, CR.rim, r) + rough * smoothstep(CR.outer, CR.rim + 6, r);
  return lerp(CR.floor, rim, smoothstep(CR.inner, CR.rim, r)) + rough;
}

function superR(x, z) { const a = x * x, b = z * z; return Math.sqrt(Math.sqrt(a * a + b * b)); }

// ---------- venues: a real-track venue replaces the arena terrain while it's loaded ----------
let VENUE = null;
export function getVenue() { return VENUE; }
let arenaRocks = null;
export function setVenue(v) {
  if (!arenaRocks) arenaRocks = rocks.slice();
  rocks.length = 0; rockGrid.clear(); ruts.clear();
  VENUE = v || null;
  if (VENUE) VENUE.buildRocks(addRock);
  else for (const r of arenaRocks) indexRock(r, true);
}
// gate directions, start heading and length for a track definition
export function prepareTrack(t) {
  const pts = [t.start, ...t.gates];
  t.gateDirs = t.gates.map((g, i) => {
    const prev = pts[i], next = t.gates[i + 1] || g;
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    if (i === t.gates.length - 1) { dx = g[0] - prev[0]; dz = g[1] - prev[1]; }
    return Math.atan2(dx, dz);
  });
  t.startHeading = Math.atan2(t.gates[0][0] - t.start[0], t.gates[0][1] - t.start[1]);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  t.length = len;
  return t;
}

// Terrain without rocks (what the terrain mesh shows)
export function baseHeight(x, z) { return VENUE ? VENUE.height(x, z) : arenaHeight(x, z); }
function arenaHeight(x, z) {
  let h = 1.9 + n1(x * 0.006, z * 0.006) * 1.1 + n1(x * 0.016 + 5, z * 0.016) * 0.45 + n2(x * 0.045, z * 0.045) * 0.16;
  h += n3(x * 0.13, z * 0.13) * 0.06;
  h = Math.max(h, 0.75);

  // lava field: lumpy and rough
  const lm = lavaMask(x, z);
  if (lm > 0) h += lm * (Math.abs(n2(x * 0.06, z * 0.06)) * 1.5 + n4(x * 0.17, z * 0.17) * 0.18);

  for (let i = 0; i < BUMPS.length; i++) {
    const b = BUMPS[i], dx = x - b[0], dz = z - b[1];
    const d2 = (dx * dx + dz * dz) / (b[3] * b[3]);
    if (d2 < 9) h += b[2] * Math.exp(-d2);
  }
  // whoops
  {
    const w = WHOOPS, dx = w.x1 - w.x0, dz = w.z1 - w.z0, L = Math.hypot(dx, dz);
    const s = ((x - w.x0) * dx + (z - w.z0) * dz) / L;
    const lat = Math.abs(((x - w.x0) * dz - (z - w.z0) * dx) / L);
    if (s > 0 && s < L && lat < w.half + 4) {
      const m = (1 - smoothstep(w.half, w.half + 4, lat)) * smoothstep(0, 6, s) * smoothstep(L, L - 6, s);
      h += m * w.amp * (0.5 - 0.5 * Math.cos((2 * Math.PI * s) / w.wave));
    }
  }
  for (let i = 0; i < DITCHES.length; i++) {
    const d = DITCHES[i], ca = Math.cos(d.angle), sa = Math.sin(d.angle);
    const lx = (x - d.x) * ca - (z - d.z) * sa, lz = (x - d.x) * sa + (z - d.z) * ca;
    if (Math.abs(lx) < d.len && Math.abs(lz) < d.w * 3) {
      h -= d.depth * Math.exp(-(lz * lz) / (d.w * d.w)) * (1 - smoothstep(d.len * 0.6, d.len, Math.abs(lx)));
    }
  }
  for (let i = 0; i < MUD_PITS.length; i++) {
    const m = MUD_PITS[i], ex = (x - m.x) / m.rx, ez = (z - m.z) / m.rz, e = Math.sqrt(ex * ex + ez * ez);
    if (e < 1.3) h -= m.depth * (1 - smoothstep(0.55, 1.15, e)) + n3(x * 0.4, z * 0.4) * 0.05 * (1 - smoothstep(0.8, 1.2, e));
  }

  h += brekka(x, z);
  h += hraunbraut(x, z);
  h += crater(x, z);
  { // Hraunbraut stream, carved below the water level
    const sd = distToSeg(x, z, HR.stream);
    if (sd < 10) h = lerp(WATER - 0.95, h, smoothstep(2.2, 9, sd));
  }

  // the pit / service area is flattened
  {
    const d = Math.hypot(x - PIT.x, z - PIT.z);
    if (d < PIT.r1) h = lerp(PIT.h + n3(x * 0.1, z * 0.1) * 0.05, h, smoothstep(PIT.r0, PIT.r1, d));
  }

  // river
  {
    const d = distToRiver(x, z);
    if (d < 19) {
      const depth = 1.0 + 0.45 * n4(x * 0.01, z * 0.01);
      const bed = WATER - depth;
      h = lerp(bed, h, smoothstep(3, 18, d));
    }
  }
  // lake for "vatnaakstur" (water skimming)
  {
    const ex = (x - LAKE.x) / LAKE.rx, ez = (z - LAKE.z) / LAKE.rz, e = Math.sqrt(ex * ex + ez * ez);
    if (e < 1.25) h = lerp(WATER - 1.7, h, smoothstep(0.78, 1.18, e));
  }
  { // Árnar stream
    const sd = distToStream2(x, z);
    if (sd < 9) h = lerp(WATER - 0.8, h, smoothstep(2, 8.5, sd));
  }

  // mountains around the arena
  const r = superR(x, z);
  if (r > ARENA) {
    const m = r - ARENA;
    const ridge = 1 - Math.abs(n2(x * 0.0035, z * 0.0035));
    const ridge2 = 1 - Math.abs(n1(x * 0.009 + 3, z * 0.009));
    const big = smoothstep(0, 260, m);
    h += big * (50 + 230 * ridge * ridge + 50 * ridge2) + m * 0.06 + smoothstep(0, 40, m) * n3(x * 0.03, z * 0.03) * 4;
  }
  return h;
}

// ---------- rocks (ellipsoids, used for both visuals and collision) ----------
export const rocks = [];
const GRID = 16;
const rockGrid = new Map();
function gkey(ix, iz) { return ix * 73856093 ^ iz * 19349663; }

export function rockHeight(x, z) {
  const ix = Math.floor(x / GRID), iz = Math.floor(z / GRID);
  const list = rockGrid.get(gkey(ix, iz));
  if (!list) return -1e9;
  let best = -1e9;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    const dx = x - r.x, dz = z - r.z;
    const lx = dx * r.ca - dz * r.sa, lz = dx * r.sa + dz * r.ca;
    const q = 1 - (lx * lx) / (r.rx * r.rx) - (lz * lz) / (r.rz * r.rz);
    if (q > 0) {
      const y = r.y + r.ry * Math.sqrt(q);
      if (y > best) best = y;
    }
  }
  return best;
}

let lastSurf = 0;
export function getLastSurface() { return lastSurf; }

// Full collision height (terrain + rocks). Also sets lastSurf.
export function groundHeight(x, z) {
  const h = baseHeight(x, z);
  const rh = rockHeight(x, z);
  if (rh > h) { lastSurf = SURF.ROCK; return rh; }
  lastSurf = surfaceAt(x, z, h);
  return h;
}


// Deepest contact of a point with the terrain or any rock. Returns penetration depth
// (> 0 means inside) and writes the outward surface normal into `out`.
// sinkInto: let tyres dig into soft ground; skim: treat water as solid (fast water runs).
let contactSurf = 0, contactRock = false;
export function getContactSurface() { return contactSurf; }
export function getContactRock() { return contactRock; } // last contact was a rock (ellipsoid), not the terrain
export function terrainNormal(x, z, out) {
  const e = 0.2;
  const hl = baseHeight(x - e, z), hr = baseHeight(x + e, z), hd = baseHeight(x, z - e), hu = baseHeight(x, z + e);
  const nx = hl - hr, ny = 2 * e, nz = hd - hu, inv = 1 / Math.hypot(nx, ny, nz);
  out.x = nx * inv; out.y = ny * inv; out.z = nz * inv;
  return out;
}
const _tn = { x: 0, y: 1, z: 0 };
// ---- deformable ground: ruts dug and pressed into loose surfaces by the tyres ----
// Stored sparsely in 4 m chunks of 0.25 m cells: depth (m) and how compacted the cell is (0..1).
const RUT_CELL = 0.25, RUT_CHUNK = 16, RUT_SLOPE = 0.35;
const ruts = new Map();
// how deep a rut each surface can hold (m): rock and water never deform
export const RUT_MAX = [0.3, 0.07, 0, 0.4, 0.09, 0, 0.12];
function rutChunk(cx, cz, make) {
  const key = cx * 65536 + cz;
  let c = ruts.get(key);
  if (!c && make) {
    if (ruts.size > 3000) ruts.delete(ruts.keys().next().value); // forget the oldest ground
    c = { d: new Float32Array(RUT_CHUNK * RUT_CHUNK), k: new Float32Array(RUT_CHUNK * RUT_CHUNK) };
    ruts.set(key, c);
  }
  return c;
}
function rutCell(x, z, make) {
  const ix = Math.floor(x / RUT_CELL), iz = Math.floor(z / RUT_CELL);
  const cx = Math.floor(ix / RUT_CHUNK), cz = Math.floor(iz / RUT_CHUNK);
  const c = rutChunk(cx, cz, make);
  return c ? [c, (iz - cz * RUT_CHUNK) * RUT_CHUNK + (ix - cx * RUT_CHUNK)] : null;
}
export function rutDepth(x, z) { const r = rutCell(x, z, false); return r ? r[0].d[r[1]] : 0; }
export function rutCompaction(x, z) { const r = rutCell(x, z, false); return r ? r[0].k[r[1]] : 0; }
// press a tyre print of half-width hw at (x, z): the rut gets at least `depth` deep and a bit more compacted
export function pressRut(x, z, hw, depth, surf, compact) {
  const max = RUT_MAX[surf] || 0;
  if (max <= 0 || depth <= 0.004) return;
  depth = Math.min(depth, max);
  for (let ox = -hw; ox <= hw + 1e-6; ox += RUT_CELL) for (let oz = -hw; oz <= hw + 1e-6; oz += RUT_CELL) {
    const edge = 1 - 0.5 * Math.max(Math.abs(ox), Math.abs(oz)) / (hw + 1e-6);
    const r = rutCell(x + ox, z + oz, true), c = r[0], i = r[1];
    if (c.d[i] < depth * edge) c.d[i] = depth * edge;
    c.k[i] = Math.min(1, c.k[i] + compact);
  }
}
export function clearRuts() { ruts.clear(); }
// slope of the rut floor at (x, z): points toward the deeper part of the rut. Loose soil slumps, so
// rut walls are never treated as steeper than RUT_SLOPE.
const _rs = { x: 0, z: 0 };
export function rutSlope(x, z) {
  const e = RUT_CELL;
  let gx = (rutDepth(x + e, z) - rutDepth(x - e, z)) / (2 * e), gz = (rutDepth(x, z + e) - rutDepth(x, z - e)) / (2 * e);
  const gl = Math.hypot(gx, gz);
  if (gl > RUT_SLOPE) { gx *= RUT_SLOPE / gl; gz *= RUT_SLOPE / gl; }
  _rs.x = gx; _rs.z = gz; return _rs;
}

// sinkInto: true = the surface's nominal sinkage, a number = this tyre's current sinkage (m)
export function contactQuery(x, y, z, out, sinkInto = false, skim = false) {
  let depth = -1e9;
  contactRock = false;
  let h = baseHeight(x, z);
  let surf = -1;
  if (skim && h < WATER) { h = WATER - 0.08; surf = SURF.WATER; }
  if (y < h + 0.3) {
    if (surf < 0) surf = surfaceAt(x, z, h);
    if (sinkInto !== false && RUT_MAX[surf] > 0) h -= sinkInto === true ? SURF_PROPS[surf].sink : Math.max(sinkInto, rutDepth(x, z));
    if (y < h) {
      if (surf === SURF.WATER && skim) { _tn.x = 0; _tn.y = 1; _tn.z = 0; } else terrainNormal(x, z, _tn);
      depth = (h - y) * _tn.y;
      out.x = _tn.x; out.y = _tn.y; out.z = _tn.z;
      contactSurf = surf; contactRock = false;
    }
  }
  const list = rockGrid.get(gkey(Math.floor(x / GRID), Math.floor(z / GRID)));
  if (list) {
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const dx = x - r.x, dz = z - r.z, ly = y - r.y;
      if (ly > r.ry) continue;
      const lx = dx * r.ca - dz * r.sa, lz = dx * r.sa + dz * r.ca;
      const s = (lx * lx) / (r.rx * r.rx) + (ly * ly) / (r.ry * r.ry) + (lz * lz) / (r.rz * r.rz);
      if (s >= 1) continue;
      // deep inside the rock the gradient direction is meaningless; measure it from no closer than
      // 35% of the way out so the normal can't flip between frames
      const qd = Math.max(Math.sqrt(s), 0.35);
      const gx = lx / (r.rx * r.rx) / qd, gy = ly / (r.ry * r.ry) / qd, gz = lz / (r.rz * r.rz) / qd;
      const gl = Math.hypot(gx, gy, gz) + 1e-6;
      const dd = (1 - qd) / gl;
      if (dd > depth) {
        depth = dd;
        const wx = gx * r.ca + gz * r.sa, wz = -gx * r.sa + gz * r.ca;
        out.x = wx / gl; out.y = gy / gl; out.z = wz / gl;
        contactSurf = SURF.ROCK; contactRock = true;
      }
    }
  }
  return depth;
}

export function surfaceAt(x, z, h) { return VENUE ? VENUE.surface(x, z, h) : arenaSurface(x, z, h); }
function arenaSurface(x, z, h) {
  if (h < WATER - 0.05) return SURF.WATER;
  for (let i = 0; i < MUD_PITS.length; i++) {
    const m = MUD_PITS[i], ex = (x - m.x) / m.rx, ez = (z - m.z) / m.rz;
    if (ex * ex + ez * ez < 1.1) return SURF.MUD;
  }
  if (inHraun(x, z)) return distToSeg(x, z, HR.stream) < 5.5 ? SURF.MUD : SURF.DIRT;
  if (distToStream2(x, z) < 4.8) return SURF.MUD;
  { const r = craterR(x, z); if (r < CR.outer) return r > CR.outer - 9 ? SURF.MOSS : SURF.GRAVEL; }
  if (distToRiver(x, z) < 9.5) return SURF.MUD; // muddy banks
  if (brekkaFaceFactor(x, z) > 0) return SURF.GRAVEL;
  if (lavaMask(x, z) > 0.4) return SURF.MOSS;
  if (n1(x * 0.02 + 40, z * 0.02) > 0.22 && Math.hypot(x - PIT.x, z - PIT.z) > PIT.r1) return SURF.MOSS;
  return SURF.SAND;
}

// ---------- tracks ----------
export const TRACKS = {
  t1: {
    id: 't1', name: 'Byrjendabraut', sub: 'Beginner circuit · mud, rocks, river, jump', kind: 'time',
    start: [0, -126], gates: [[0, -100], [0, -78], [12, -44], [22, -6], [30, 25], [35, 54], [-10, 74], [-52, 44], [-62, 11], [-54, -28], [-50, -60], [-30, -98], [-10, -122]],
    medals: [52, 64, 85],
  },
  t2: {
    id: 't2', name: 'Brekkan', sub: 'Hill climb · 45° gravel face', kind: 'hill',
    start: [0, 146], gates: [[0, 160], [0, 170], [0, 179], [0, 186], [0, 198]],
    medals: [3.9, 4.8, 6.5], timeLimit: 30,
  },
  t3: {
    id: 't3', name: 'Grjót og Vatn', sub: 'Obstacle challenge · ditches, lava, whoops', kind: 'obstacle',
    start: [-20, -128], gates: [[-60, -100], [-115, -92], [-115, -60], [-118, -30], [-128, -12], [-135, 13], [-140, 70], [-160, 110], [-130, 150], [-90, 135], [-40, 128], [10, 128], [40, 130], [40, 100], [40, 68], [33, 25], [15, -40], [0, -80], [0, -118]],
    medals: [96, 116, 148],
  },
  t4: {
    id: 't4', name: 'Vatnaakstur', sub: 'Water run · skim across the lake', kind: 'time',
    start: [40, -120], gates: [[80, -120], [120, -121], [150, -122], [180, -120], [210, -119], [238, -117], [255, -116]],
    medals: [9.0, 11, 15],
  },
  t5: {
    id: 't5', name: 'Íslandsmeistaramótið', sub: 'Grand final · everything at once', kind: 'time',
    start: [0, -126], gates: [[0, -78], [14, -42], [30, 25], [40, 68], [40, 100], [40, 130], [95, 112], [120, 90], [88, 140], [58, 158], [56, 222], [0, 238], [-50, 236], [-50, 175], [-55, 128], [-100, 118], [-112, 62], [-110, 7], [-117, -45], [-115, -75], [-60, -100], [-15, -122]],
    medals: [112, 140, 185],
  },
  t7: {
    id: 't7', name: 'Árnar', sub: 'River slalom · five stream crossings through narrow marked gates', kind: 'obstacle',
    start: [44, -190], gates: [[62, -188], [75, -191], [90, -196], [104, -191], [120, -186], [135, -191], [150, -196], [166, -191], [180, -186], [195, -191], [212, -192]],
    medals: [44, 55, 72], gateHalf: 3.6, corridor: 4.8,
  },
  t8: {
    id: 't8', name: 'Eldfjallið', sub: 'Extreme · climb a volcano, drop into the crater, massive rock maze', kind: 'obstacle',
    start: [120, 160], gates: [[138, 168], [152, 176], [168, 187], [186, 204], [199, 215], [213, 192], [207, 166], [186, 151], [160, 150]],
    medals: [34, 44, 62], gateHalf: 4.0, corridor: 4.6,
  },
  t6: {
    id: 't6', name: 'Hraunbraut', sub: 'Torfæra course · rock passage, mounds, steep hill, off-camber, deep mud, stream, boulders', kind: 'obstacle',
    start: [-142, -108], gates: [[-151, -119], [-163, -134], [-180, -129], [-194, -127], [-209, -128], [-210, -148], [-200, -171], [-176, -173], [-157, -182], [-152, -199], [-168, -205], [-190, -205], [-208, -196]],
    medals: [46, 60, 82],
  },
};

// heading (radians around Y, 0 = +Z) for each gate and start
for (const t of Object.values(TRACKS)) prepareTrack(t);

function distToRoutes(x, z) {
  let best = 1e9;
  for (const t of Object.values(TRACKS)) {
    const pts = [t.start, ...t.gates];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az;
      const tt = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = Math.hypot(ax + dx * tt - x, az + dz * tt - z);
      if (d < best) best = d;
    }
  }
  return best;
}

function addRock(x, z, rx, ry, rz, rot, moss) {
  const h = baseHeight(x, z);
  const r = { x, z, rx, ry, rz, rot, ca: Math.cos(rot), sa: Math.sin(rot), y: h - ry * 0.4, moss, variant: (rocks.length * 7) % 5 };
  rocks.push(r);
  indexRock(r);
}
function indexRock(r, push) {
  if (push) rocks.push(r);
  const { x, z } = r, ext = Math.max(r.rx, r.rz);
  for (let ix = Math.floor((x - ext) / GRID); ix <= Math.floor((x + ext) / GRID); ix++)
    for (let iz = Math.floor((z - ext) / GRID); iz <= Math.floor((z + ext) / GRID); iz++) {
      const k = gkey(ix, iz);
      if (!rockGrid.has(k)) rockGrid.set(k, []);
      rockGrid.get(k).push(r);
    }
}

(function generateRocks() {
  const rnd = mulberry32(777);
  const garden = (cx, cz, w, d, count, maxR) => {
    for (let i = 0; i < count; i++) {
      const x = cx + (rnd() - 0.5) * w, z = cz + (rnd() - 0.5) * d;
      const s = 0.45 + rnd() * (maxR - 0.45);
      addRock(x, z, s * (0.8 + rnd() * 0.5), s * (0.6 + rnd() * 0.4), s * (0.8 + rnd() * 0.5), rnd() * Math.PI, false);
    }
  };
  garden(15, -40, 24, 22, 42, 1.25);   // rock garden A
  garden(-128, -14, 22, 16, 30, 1.2);  // rock garden B
  garden(-30, 128, 14, 10, 12, 1.0);
  // lava field: mossy rocks, small near the routes, big further away
  for (let i = 0; i < 260; i++) {
    const x = -212 + rnd() * 128, z = 55 + rnd() * 138;
    const dr = distToRoutes(x, z);
    const maxR = dr < 4 ? 0.9 : dr < 9 ? 1.6 : 3.0;
    const s = 0.5 + rnd() * (maxR - 0.5);
    addRock(x, z, s * (0.9 + rnd() * 0.5), s * (0.5 + rnd() * 0.45), s * (0.9 + rnd() * 0.5), rnd() * Math.PI, true);
  }
  // scattered boulders across the arena
  for (let i = 0; i < 220; i++) {
    const x = (rnd() - 0.5) * 2 * 300, z = (rnd() - 0.5) * 2 * 300;
    if (superR(x, z) > ARENA + 40) continue;
    if (Math.hypot(x - PIT.x, z - PIT.z) < 55) continue;
    if (distToRoutes(x, z) < 8) continue;
    if (baseHeight(x, z) < WATER + 0.2) continue;
    const s = 0.6 + Math.pow(rnd(), 2) * 3.2;
    if (inHraun(x, z)) continue;
    addRock(x, z, s * (0.9 + rnd() * 0.4), s * (0.55 + rnd() * 0.4), s * (0.9 + rnd() * 0.4), rnd() * Math.PI, rnd() < 0.5);
  }
  // ---- Hraunbraut rocks ----
  const hr = mulberry32(4242);
  // narrow passage between massive volcanic boulders
  {
    const ax = -146, az = -112, bx = -166, bz = -137;
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, px = -uz, pz = ux;
    for (let s = 0; s <= L; s += 3.2) {
      for (const side of [-1, 1]) {
        const r = 1.8 + hr() * 1.2;
        const off = 3.1 + r * 0.85;
        addRock(ax + ux * s + px * off * side, az + uz * s + pz * off * side, r, 1.7 + hr() * 1.1, r * (0.9 + hr() * 0.3), hr() * Math.PI, false);
      }
    }
  }
  // boulder field to crawl through (gaps left between rocks)
  for (let i = 0; i < 26; i++) {
    const x = -192 + (i % 13) * 2.4 + (hr() - 0.5) * 1.2, z = -205 + (i < 13 ? -2.6 : 2.6) + (hr() - 0.5) * 1.8;
    const s = 0.65 + hr() * 0.55;
    addRock(x, z, s * (0.9 + hr() * 0.4), s * (0.7 + hr() * 0.3), s * (0.9 + hr() * 0.4), hr() * Math.PI, false);
  }
  for (let i = 0; i < 6; i++) addRock(-188 + i * 4.5 + hr(), -205 + (hr() - 0.5) * 1.5, 0.7, 0.55, 0.8, hr() * 3, false);
  // a few crawlable steps on the way to the hill and big landmark rocks around the course
  for (const [x, z, s] of [[-172, -129, 0.9], [-185, -130, 1.0], [-203, -160, 1.1], [-165, -168, 0.9]]) addRock(x, z, s * 1.2, s, s, hr() * 3, false);
  for (const [x, z, s] of [[-232, -110, 4.5], [-140, -150, 3.8], [-225, -170, 4.2], [-136, -212, 3.5], [-228, -140, 3.2], [-215, -212, 3.6]]) addRock(x, z, s, s * 0.8, s * 1.1, hr() * 3, true);

  // ---- Árnar: small boulders between crossings ----
  const ar = mulberry32(9191);
  for (const [cx, cz] of [[83, -193], [128, -188], [158, -193], [188, -188]]) {
    for (let i = 0; i < 5; i++) addRock(cx + (ar() - 0.5) * 8, cz + (ar() - 0.5) * 4, 0.6 + ar() * 0.4, 0.5 + ar() * 0.3, 0.6 + ar() * 0.4, ar() * 3, true);
  }
  // ---- Eldfjallið: massive volcanic boulders forming a maze around the cone ----
  for (let k = 0; k < 14; k++) {
    const a = -1.75 + k * 0.165; // south-east arc, leaving the crater exit open
    for (const rr of [34, 50]) {
      const s = 2.4 + ar() * 1.6;
      addRock(CR.x + Math.cos(a) * (rr + (ar() - 0.5) * 3), CR.z + Math.sin(a) * (rr + (ar() - 0.5) * 3), s, s * (0.7 + ar() * 0.3), s * (0.9 + ar() * 0.3), ar() * 3, ar() < 0.4);
    }
  }
  for (const [x, z] of [[209, 180], [196, 158], [175, 150], [205, 203]]) addRock(x + (ar() - 0.5) * 2, z + (ar() - 0.5) * 2, 0.9, 0.75, 1.0, ar() * 3, false); // crawl rocks on the line
  for (let i = 0; i < 7; i++) { const a = ar() * Math.PI * 2, r = ar() * 7; addRock(CR.x + Math.cos(a) * r, CR.z + Math.sin(a) * r, 0.8 + ar() * 0.8, 0.6 + ar() * 0.5, 0.8 + ar() * 0.8, ar() * 3, false); }
})();

export const PIT_AREA = PIT;
export const LAKE_AREA = LAKE;
export const RIVER_PTS = RIVER;
export { distToRiver, lavaMask, superR, inHraun, addRock, craterR };
