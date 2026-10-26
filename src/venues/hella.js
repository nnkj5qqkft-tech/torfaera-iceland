// Hella — Tröllkonugil (approximate recreation). See research/hella-trollkonugil.md.
// Local frame: origin at the ravine junction (63.8327 N, 20.3673 W); x = east, z = south, y = up (m).
// Real data: EU-DEM 25 m elevation grid (shape of the valley) and ravine centrelines traced from
// satellite imagery. Estimated from footage: ravine depth and wall steepness, the black-sand faces,
// rock ledges, and the Track 1 route, gates and markers.
import { makeSimplex, mulberry32, smoothstep, lerp, clamp } from '../noise.js';

const OFFSET = -14.5; // stream level ≈ game water level
// EU-DEM 25 m, 12 x 8 samples, rows north -> south, columns west -> east
const DEM = [
  43.1, 47.6, 45.7, 38.8, 32.0, 21.4, 15.7, 14.8, 20.7, 32.3, 35.3, 31.3,
  39.5, 43.3, 42.8, 37.5, 30.2, 19.8, 15.7, 19.4, 24.7, 34.4, 35.1, 31.9,
  35.5, 35.3, 33.6, 31.9, 28.5, 21.3, 17.4, 21.6, 28.5, 35.8, 36.0, 30.5,
  35.3, 29.9, 24.7, 25.0, 25.8, 24.0, 20.5, 22.2, 29.3, 34.7, 34.3, 29.7,
  34.5, 26.7, 22.2, 21.8, 24.6, 25.0, 22.7, 23.2, 28.8, 32.0, 31.5, 28.8,
  31.1, 25.6, 22.1, 21.7, 22.7, 23.4, 23.0, 23.7, 26.5, 28.4, 28.6, 28.7,
  28.6, 24.0, 22.7, 21.8, 22.0, 21.9, 23.0, 23.7, 25.7, 25.3, 26.8, 30.4,
  28.7, 24.9, 22.8, 21.9, 21.8, 24.6, 25.7, 27.3, 26.6, 23.9, 26.6, 31.6,
];
const NX = 12, NZ = 8, X0 = -354.5, Z0 = -220.3, DX = 711.8 / 11, DZ = 456.4 / 7;

// ravine centrelines (traced from Esri World Imagery z17), with floor heights (m, before offset) and widths
const RAVINES = [
  { name: 'west', w: 8, pts: [[-337, 80, 21], [-286.5, 59, 20.2], [-227.5, 37.9, 19.4], [-168.5, 16.9, 18.6], [-109.6, 0, 17.8], [-59, -8.4, 17.2], [-21.1, -4.2, 16.7], [0, 4.2, 16.5]] },
  { name: 'north', w: 10, pts: [[0, 4.2, 16.5], [4.2, -25.3, 16.0], [8.4, -67.4, 15.6], [12.6, -109.5, 15.3], [4.2, -151.7, 15.1], [-12.6, -193.8, 14.9], [-18.5, -219, 14.8]] },
  { name: 'northeast', w: 12, stream: true, pts: [[0, 4.2, 16.5], [16.9, -8.4, 15.4], [50.6, -42.1, 14.6], [75.8, -75.8, 14.4], [84.3, -109.5, 14.3], [96.9, -134.8, 14.3], [122.2, -160.1, 14.2], [151.7, -177, 14.2], [185.4, -193.8, 14.1], [219.1, -214.9, 14.0]] },
];
// exposed black-sand areas seen on imagery (centre x, z, radius) — the competition slopes
const BLACK_SAND = [[-8, 0, 70], [-59, -42, 45], [-126, -59, 40], [34, 42, 35]];

const n1 = makeSimplex(301), n2 = makeSimplex(302), n3 = makeSimplex(303);

function catmull(p0, p1, p2, p3, t) {
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}
function dem(x, z) {
  const fx = clamp((x - X0) / DX, 0, NX - 1), fz = clamp((z - Z0) / DZ, 0, NZ - 1);
  const ix = Math.min(NX - 2, Math.floor(fx)), iz = Math.min(NZ - 2, Math.floor(fz)), tx = fx - ix, tz = fz - iz;
  const g = (i, j) => DEM[clamp(j, 0, NZ - 1) * NX + clamp(i, 0, NX - 1)];
  const row = (j) => catmull(g(ix - 1, j), g(ix, j), g(ix + 1, j), g(ix + 2, j), tx);
  return catmull(row(iz - 1), row(iz), row(iz + 1), row(iz + 2), tz);
}
// distance to a ravine polyline and the floor height there
function ravineInfo(r, x, z) {
  let best = 1e9, floor = 0;
  for (let i = 0; i < r.pts.length - 1; i++) {
    const [ax, az, ah] = r.pts[i], [bx, bz, bh] = r.pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) { best = d; floor = lerp(ah, bh, t); }
  }
  return [best, floor];
}
function sandMask(x, z) {
  let m = 0;
  for (const [cx, cz, r] of BLACK_SAND) m = Math.max(m, 1 - smoothstep(r * 0.6, r, Math.hypot(x - cx, z - cz)));
  return m;
}
function smin(a, b, k) { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); }

export function makeHella({ SURF, WATER }) {
  function height(x, z) {
    let h = dem(x, z);
    // beyond the surveyed area: blend into the Rangárvellir plain
    const out = Math.max(Math.abs(x) - 340, (Math.abs(z) - 215) * 1.2, 0);
    if (out > 0) h = lerp(h, 26 + n1(x * 0.004, z * 0.004) * 4, smoothstep(0, 220, out));
    // grass tussocks / small undulations on the plain
    h += n2(x * 0.08, z * 0.08) * 0.25 + n3(x * 0.25, z * 0.25) * 0.06;
    // ravines: vertical-ish walls of layered ash, gentler (but steep) black-sand faces near the junction
    const sm = sandMask(x, z);
    for (const r of RAVINES) {
      const [d, floor] = ravineInfo(r, x, z);
      if (d > 60) continue;
      const steep = lerp(3.2, 2.0, sm); // wall slope: ~73° on bare walls, ~63° on black-sand faces (from footage)
      const terraces = sm > 0.2 ? Math.max(0, Math.sin(d * 1.3)) * 0.35 * sm : 0; // stepped ledges
      const wall = floor + n3(x * 0.3, z * 0.3) * 0.25 + Math.max(0, d - r.w / 2) * steep + terraces;
      h = smin(h, wall, 1.2);
    }
    h += OFFSET;
    // distant mountains (Hekla / Tindfjöll direction is north-east; the highlands ring the horizon)
    const R = Math.hypot(x, z);
    if (R > 900) {
      const m = R - 900, ridge = 1 - Math.abs(n1(x * 0.0018, z * 0.0018));
      h += smoothstep(0, 900, m) * (60 + 260 * ridge * ridge);
      const hekla = Math.hypot(x - 1700, z + 1700);
      if (hekla < 900) h += 420 * (1 - smoothstep(0, 900, hekla)) ** 1.6;
    }
    return h;
  }

  function surface(x, z, h) {
    if (h < WATER - 0.05) return SURF.WATER;
    let near = 1e9, inStream = false;
    for (const r of RAVINES) { const [d] = ravineInfo(r, x, z); if (d < near) { near = d; inStream = !!r.stream; } }
    const sm = sandMask(x, z);
    const atJunction = Math.hypot(x, z) < 18;
    if (near < 5 && inStream && !atJunction) return SURF.MUD; // Þorleifslækur banks
    if (near < 5) return SURF.SAND;                           // grey-black gravel/sand floor
    if (sm > 0.35) return SURF.SAND;                          // black sand slopes
    if (near < 14) return SURF.DIRT;                          // layered ash / soil walls
    return SURF.MOSS;                                         // grassy plain
  }

  function buildRocks(addRock) {
    const rnd = mulberry32(5150);
    // tan boulders on the ravine floors (seen in footage)
    for (const r of RAVINES) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
        const L = Math.hypot(bx - ax, bz - az);
        for (let s = 6; s < L; s += 9 + rnd() * 10) {
          const t = s / L, px = lerp(ax, bx, t) + (rnd() - 0.5) * r.w * 0.7, pz = lerp(az, bz, t) + (rnd() - 0.5) * r.w * 0.7;
          if (Math.hypot(px + 6, pz + 6) < 16) continue; // keep Track 1 line climbable
          const sz = 0.5 + rnd() * 0.9;
          addRock(px, pz, sz * (1 + rnd() * 0.4), sz * 0.7, sz, rnd() * 3, false);
        }
      }
    }
    // stepped rock bands (layered basalt/tuff ledges) across the black-sand faces
    for (const [cx, cz, rad] of BLACK_SAND) {
      for (let k = 0; k < 7; k++) {
        const a = rnd() * Math.PI * 2, d = rad * (0.35 + rnd() * 0.5);
        addRock(cx + Math.cos(a) * d, cz + Math.sin(a) * d, 2 + rnd() * 2.5, 0.45 + rnd() * 0.3, 0.9 + rnd() * 0.6, a + Math.PI / 2, false);
      }
    }
    // Track 1 rock band halfway up the face (the ledge the cars bounce over in the footage)
    for (let k = 0; k < 5; k++) addRock(-12.5 + k * 1.3, -7.5 - k * 1.3, 1.4, 0.38, 0.6, -0.78, false);
  }

  // Braut 1 — Hella 2026 (approximate): from the ravine floor at the junction up the north-west
  // black-sand face to the grass plain. Gates are point lines (50 .. 350) as in real scoring.
  const tracks = {
    hella1: {
      id: 'hella1', venue: 'hella', name: 'Hella · Braut 1', sub: 'Tröllkonugil · steep black-sand face out of the ravine (approximate, from 2026 footage)',
      kind: 'points', timeLimit: 90, gateHalf: 5.2, corridor: 5.6,
      start: [4.5, 4.5], gates: [[-1, -1], [-5, -5], [-8, -8], [-10.5, -10.5], [-13, -13], [-16.5, -16.5], [-23, -23]],
      points: [50, 100, 150, 200, 250, 300, 350], medalsPts: [330, 250, 170], medals: [30, 60, 120],
    },
  };

  return {
    id: 'hella', name: 'Hella', place: 'Tröllkonugil, Rangárvellir', approximate: true,
    height, surface, buildRocks, tracks, spawn: { x: 4.5, z: 4.5, heading: -2.36 },
    research: 'research/hella-trollkonugil.md',
    // spectators stand on the rims; recovery trucks wait on the plain
    crowd: [[-70, -70, 30, 8], [25, -30, 20, 8], [-40, 30, 40, 6], [60, 20, 25, 8]],
    trucks: [[-75, -58, 0.6], [-52, -66, 0.2], [30, -40, -0.4]],
    flags: [[-66, -60], [-56, -64], [-46, -18], [12, -18], [-30, 22], [22, 24], [-90, -40]],
  };
}
