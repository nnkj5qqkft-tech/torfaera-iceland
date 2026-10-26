// Headless physics tests (dev only). In the browser console on the running game:
//   const H = await import('/tests/physics-harness.js'); H.run('austurbygg', 'paddle', '20.00', 'SAND')
import * as W from '../src/world.js';
import { Vehicle } from '../src/vehicle.js';
import * as B from '../src/builds.js';

// flat (or sloped, rising toward +z) test ground of one surface
// (raised 5 m so it sits well above the game's water level)
export const testGround = (surf, slope = 0) => ({ height: (x, z) => 5 + Math.max(0, z * slope), surface: () => surf, buildRocks: () => {} });

export function run(carId, tire, size, surfName, { slope = 0, secs = 4, thr = 1, psi = 0.5, wet = false, build } = {}) {
  W.setVenue(testGround(W.SURF[surfName], slope));
  const b = build || B.defaultBuild(carId);
  b.cfg.tire = tire; b.cfg.size = size; b.cfg.pressure = psi;
  const v = new Vehicle(); v.setParams(B.buildParams(carId, b)); v.wet = wet; v.reset(0, -20, 0, 0.2);
  const inp = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  for (let i = 0; i < 120; i++) v.step(1 / 120, inp);
  const z0 = v.pos.z, y0 = v.pos.y;
  inp.throttle = thr;
  let spin = 0, n = 0, nan = false, maxSink = 0;
  for (let i = 0; i < secs * 120; i++) {
    v.step(1 / 120, inp);
    for (const w of v.wheels) { spin += w.wheelspin; n++; maxSink = Math.max(maxSink, w.sink); }
    if (!Number.isFinite(v.pos.x)) nan = true;
  }
  W.setVenue(null);
  return { dist: +(v.pos.z - z0).toFixed(1), climb: +(v.pos.y - y0).toFixed(1), kmh: Math.round(v.forwardSpeed * 3.6), spin: +(spin / n).toFixed(2), maxSink: +maxSink.toFixed(2), wear: +Math.max(...v.dmg.wear).toFixed(3), nan };
}

// Autopilot run of a whole course: steers at the next gate, eases off when the tyres spin, rocks
// back and forth when stuck. Returns the time, or the gate it got stuck before.
export async function driveTrack(carId, trackId, opts = {}) {
  const { build, tire, size, psi, maxSecs = 150, venues, old = false } = opts;
  const VehicleClass = old ? (await import('./vehicle_old.js')).Vehicle : Vehicle; // old = the physics before the tyre update (baseline)
  const V = venues || (await import('../src/venues/index.js'));
  const vt = V.VENUE_TRACKS[trackId];
  const t = vt || W.prepareTrack(W.TRACKS[trackId]);
  W.setVenue(vt ? V.VENUES[vt.venue] : null);
  W.clearRuts();
  const b = build ? JSON.parse(JSON.stringify(build)) : B.defaultBuild(carId);
  if (tire) b.cfg.tire = tire; if (size != null) b.cfg.size = size; if (psi != null) b.cfg.pressure = psi;
  const v = new VehicleClass(); v.setParams(B.buildParams(carId, b));
  v.reset(t.start[0], t.start[1], t.startHeading, 0.3);
  const inp = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  const dt = 1 / 120, half = t.gateHalf || 6;
  let missed = 0, next = 0, time = 0, stuck = 0, backing = 0, thr = 1, flips = 0, lastLog = -9;
  const log = [];
  for (; time < maxSecs && next < t.gates.length; time += dt) {
    const [gx, gz] = t.gates[next];
    const dx = gx - v.pos.x, dz = gz - v.pos.z, dist = Math.hypot(dx, dz);
    // gate line crossed (like race.js): past the gate plane; a wide miss still counts as a missed gate
    const gd = t.gateDirs[next], along = -dx * Math.sin(gd) - dz * Math.cos(gd), lat = Math.abs(-dx * Math.cos(gd) + dz * Math.sin(gd));
    if (along > 0 && lat < 25) { if (lat > half + 1.2) missed++; next++; continue; }
    const f = v.forward, heading = Math.atan2(f.x, f.z);
    let err = Math.atan2(dx, dz) - heading; err = Math.atan2(Math.sin(err), Math.cos(err));
    const spd = v.forwardSpeed;
    const spin = v.wheels.reduce((a, w) => a + w.wheelspin, 0) / 4;
    thr = opts.keyboard ? 1 : spin > 0.35 ? Math.max(0.35, thr - dt * 2.5) : Math.min(1, thr + dt * 1.5); // driver feathers the throttle (keyboard: on/off only)
    const vdes = t.kind === 'hill' || t.kind === 'points' ? 40 : Math.min(opts.vmax || (t.kind === 'time' ? 22 : 13), 7 + dist * 0.45); // slow for the gate (not on climbs)
    if (backing > 0) { backing -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = -Math.sign(err) * 0.6; }
    else {
      inp.steer = Math.max(-1, Math.min(1, err * 2.2)); inp.brake = 0;
      inp.throttle = spd > vdes ? 0 : thr * (Math.abs(err) > 1.2 ? 0.5 : 1);
      if (spd > vdes + 5) inp.brake = 0.6;
      if (opts.liftInAir && v.wheelsOnGround === 0) inp.throttle = 0; // drivers lift off in the air
      stuck = Math.abs(spd) < 0.8 ? stuck + dt : 0;
      if (stuck > 2.5) { backing = 1.6; stuck = 0; }
    }
    v.step(dt, inp);
    if (opts.traceFrom != null && time >= opts.traceFrom && time < opts.traceFrom + (opts.traceLen || 1.5) && Math.round(time * 120) % 3 === 0) log.push(`${time.toFixed(2)} up${v.up.y.toFixed(2)} vy${v.vel.y.toFixed(2)} w${v.angVel.toArray().map((a) => a.toFixed(1)).join(',')} body${v.scraping} ` + v.wheels.map((w, i) => `[${i} c${w.comp.toFixed(2)} Fs${Math.round((w.Fs || 0) / 1000)} T${Math.round((w.dbg?.tyreF || 0) / 1000)} wl${w.g?.wall ? 1 : 0}]`).join(''));
    if (time - lastLog >= (opts.logEvery || 3)) { lastLog = time; log.push(`${time.toFixed(0)}s g${next} (${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}) ${Math.round(spd * 3.6)}kmh s${v.wheels.map((w) => w.contact ? w.surf : '-').join('')} sink${Math.max(...v.wheels.map((w) => w.sink || 0)).toFixed(2)} body${v.scraping} up${v.up.y.toFixed(2)} y${v.pos.y.toFixed(1)} sp${v.wheels.map((w) => (w.wheelspin || 0).toFixed(1)).join(",")}`); }
    if (v.up.y < 0.2) { flips++; if (flips > 240) break; } else flips = 0;
    if (!Number.isFinite(v.pos.x)) break;
  }
  const where = { x: +v.pos.x.toFixed(1), z: +v.pos.z.toFixed(1), surf: v.wheels.map((w) => w.contact ? w.surf : -1).join(''), sink: v.wheels.map((w) => +(w.sink || 0).toFixed(2)), up: +v.up.y.toFixed(2), body: v.scraping };
  W.setVenue(null);
  return next >= t.gates.length ? { ok: true, time: +time.toFixed(1), missed, log } : { ok: false, gate: next, of: t.gates.length, time: +time.toFixed(1), flipped: flips > 240, where, log };
}

// step-steer at speed on flat ground: peak lateral g and whether it rolls
export async function stepSteer(carId, surfName, kmh, { old = false, steer = 1, secs = 3 } = {}) {
  const VehicleClass = old ? (await import('./vehicle_old.js')).Vehicle : Vehicle;
  W.setVenue(testGround(W.SURF[surfName]));
  const v = new VehicleClass(); v.setParams(B.buildParams(carId, B.defaultBuild(carId))); v.reset(0, -150, 0, 0.2);
  const inp = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
  for (let i = 0; i < 120; i++) v.step(1 / 120, inp);
  for (let i = 0; i < 1200 && v.forwardSpeed < kmh / 3.6; i++) { inp.throttle = 1; v.step(1 / 120, inp); }
  const v0 = v.forwardSpeed;
  inp.steer = steer; inp.throttle = 0.35;
  let maxG = 0, minUp = 1, prev = v.vel.clone();
  for (let i = 0; i < secs * 120; i++) {
    v.step(1 / 120, inp);
    const a = v.vel.clone().sub(prev).multiplyScalar(120); prev.copy(v.vel);
    const side = new v.vel.constructor(1, 0, 0).applyQuaternion(v.quat);
    maxG = Math.max(maxG, Math.abs(a.dot(side)) / 9.81); minUp = Math.min(minUp, v.up.y);
  }
  W.setVenue(null);
  return { v0: Math.round(v0 * 3.6), maxG: +maxG.toFixed(2), minUp: +minUp.toFixed(2), rolled: minUp < 0.3 };
}

// ---- feel matrix ----
const STEP = 1 / 120;
function makeVehicle(carId, tire, size, surfName, opts = {}) {
  const { slope = 0, psi = 0.5, VehicleClass = Vehicle } = opts;
  W.setVenue(testGround(W.SURF[surfName], slope)); W.clearRuts();
  const b = B.defaultBuild(carId); b.cfg.tire = tire; b.cfg.size = size; b.cfg.pressure = psi;
  const v = new VehicleClass(); v.setParams(B.buildParams(carId, b)); v.wet = !!opts.wet; v.reset(0, -150, 0, 0.2);
  for (let i = 0; i < 120; i++) v.step(STEP, { throttle: 0, brake: 0, steer: 0 });
  return v;
}
// seconds to 100 km/h at full throttle (null if not within 10 s)
export async function zeroTo100(carId, tire, size, surfName, opts = {}) {
  const VehicleClass = opts.old ? (await import('./vehicle_old.js')).Vehicle : Vehicle;
  const v = makeVehicle(carId, tire, size, surfName, { ...opts, VehicleClass });
  let t = null, shifts = 0, limiter = 0;
  for (let i = 0; i < 1200; i++) {
    v.step(STEP, { throttle: opts.thr ?? 1, brake: 0, steer: 0 });
    for (const e of v.events) if (e.type === 'shift') shifts++;
    v.events.length = 0;
    if (v.limiter) limiter++;
    if (v.forwardSpeed > 27.78) { t = i * STEP; break; }
  }
  W.setVenue(null);
  return { t: t && +t.toFixed(2), shifts, limiterPct: Math.round(limiter / 12) / 10 };
}
// throttle sweep: metres covered in 4 s at several fixed throttle positions
export function throttleSweep(carId, tire, size, surfName, opts = {}) {
  const out = {};
  for (const thr of [0.3, 0.5, 0.7, 1]) {
    const v = makeVehicle(carId, tire, size, surfName, opts);
    const z0 = v.pos.z;
    for (let i = 0; i < 480; i++) v.step(STEP, { throttle: thr, brake: 0, steer: 0 });
    out[thr] = Math.round(v.pos.z - z0);
  }
  W.setVenue(null);
  return out;
}
// power-on turn: full steer and given throttle from 30 km/h; yaw rate and how far it slid wide
export function powerTurn(carId, tire, size, surfName, thr = 1, opts = {}) {
  const v = makeVehicle(carId, tire, size, surfName, opts);
  for (let i = 0; i < 1200 && v.forwardSpeed < 30 / 3.6; i++) v.step(STEP, { throttle: 0.6, brake: 0, steer: 0 });
  let yaw = 0, minUp = 1;
  for (let i = 0; i < 240; i++) { v.step(STEP, { throttle: thr, brake: 0, steer: 1 }); yaw += Math.abs(v.angVel.y) * STEP; minUp = Math.min(minUp, v.up.y); }
  W.setVenue(null);
  return { yawDeg: Math.round(yaw * 57.3), kmh: Math.round(v.speed * 3.6), minUp: +minUp.toFixed(2) };
}

// ---- suspension tests ----
// ground with rocks: rocks = [[x, z, rx, ry, rz, rot]]
export const rockGround = (surf, rocks) => ({ height: () => 5, surface: () => surf, buildRocks: (add) => rocks.forEach((r) => add(r[0], r[1], r[2], r[3], r[4], r[5] || 0, false)) });
function measure(v, steps, ctrl) {
  const m = { peakG: 0, maxAng: 0, maxVy: 0, air: 0, peakFs: 0, bounces: 0, contactPct: 0, lastY: v.pos.y, dirY: 0, minUp: 1 };
  let contactN = 0, prevVy = v.vel.y;
  for (let i = 0; i < steps; i++) {
    v.step(STEP, ctrl(v, i));
    const ay = (v.vel.y - prevVy) / STEP; prevVy = v.vel.y;
    if (i > 2) m.peakG = Math.max(m.peakG, Math.abs(ay) / 9.81);
    m.maxAng = Math.max(m.maxAng, Math.hypot(v.angVel.x, v.angVel.z));
    m.maxVy = Math.max(m.maxVy, v.vel.y); m.minUp = Math.min(m.minUp, v.up.y);
    const on = v.wheels.filter((w) => w.contact).length;
    if (on === 0) m.air += STEP;
    contactN += on;
    for (const w of v.wheels) {
      m.peakFs = Math.max(m.peakFs, w.Fs || 0);
      if (w.dbg && w.dbg.tyreF > (m.worst?.tyreF || 40000)) m.worst = { t: +(i * STEP).toFixed(2), wheel: v.wheels.indexOf(w), ...w.dbg, jump: +(w.dbg.bestC - w.dbg.prevBest).toFixed(3), comp: +w.comp.toFixed(2), z: +v.pos.z.toFixed(1) };
    }
    // body bounce: vertical velocity reversals bigger than 0.15 m/s
    const d = Math.sign(v.vel.y) * (Math.abs(v.vel.y) > 0.15 ? 1 : 0);
    if (d && d !== m.dirY) { if (m.dirY) m.bounces++; m.dirY = d; }
  }
  m.contactPct = Math.round((contactN / (steps * 4)) * 100);
  return m;
}
const fmt = (m, v) => ({ worst: m.worst, minUp: +m.minUp.toFixed(2), peakG: +m.peakG.toFixed(1), angRate: +m.maxAng.toFixed(2), upVel: +m.maxVy.toFixed(2), air: +m.air.toFixed(2), peakStrutkN: Math.round(m.peakFs / 1000), bounces: m.bounces, contact: m.contactPct, susp: v.dmg.susp.map((x) => +x.toFixed(3)), tire: v.dmg.tire.map((x) => +x.toFixed(3)), body: +v.dmg.body.toFixed(3) });
function setup(carId, ground, x, z, heading, lift, build) {
  W.setVenue(ground); W.clearRuts();
  const v = new Vehicle(); v.setParams(B.buildParams(carId, build || B.defaultBuild(carId))); v.reset(x, z, heading, lift);
  return v;
}
// drop from a height (optionally with forward speed) onto flat dirt
export function dropTest(carId, height, kmh = 0) {
  const v = setup(carId, testGround(W.SURF.DIRT), 0, 0, 0, height);
  v.vel.set(0, 0, kmh / 3.6);
  const m = measure(v, 480, () => ({ throttle: 0, brake: 0, steer: 0 }));
  const out = fmt(m, v); W.setVenue(null); return out;
}
// drive over rocks at a steady speed (cruise control)
function cruise(kmh, steer = 0) {
  return (v) => { const e = kmh / 3.6 - v.forwardSpeed; return { throttle: e > 0 ? Math.min(1, e * 0.5) : 0, brake: e < -1.5 ? Math.min(1, -e * 0.3) : 0, steer }; };
}
export function rockHit(carId, rx, ry, kmh, { side = 'left', secs = 4, build } = {}) {
  const xs = side === 'both' ? [-0.95, 0.95] : [side === 'left' ? 0.95 : -0.95];
  const v = setup(carId, rockGround(W.SURF.DIRT, xs.map((x) => [x, 12, rx, ry, rx, 0])), 0, 0, 0, 0.2, build);
  measure(v, 120, () => ({ throttle: 0, brake: 0, steer: 0 }));
  for (let i = 0; i < 1200 && v.forwardSpeed < kmh / 3.6 - 0.3 && v.pos.z < 6; i++) v.step(STEP, cruise(kmh)(v));
  const m = measure(v, secs * 120, cruise(kmh));
  const out = { ...fmt(m, v), passed: v.pos.z > 14 }; W.setVenue(null); return out;
}
// slow crawl through a seeded rock garden
export function rockCrawl(carId, { kmh = 5, seed = 7, size = 0.7, secs = 25, build } = {}) {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rocks = [];
  for (let i = 0; i < 70; i++) { const r = 0.3 + rnd() * size; rocks.push([(rnd() - 0.5) * 6, 6 + rnd() * 34, r * (0.8 + rnd() * 0.6), r * (0.5 + rnd() * 0.4), r * (0.8 + rnd() * 0.6), rnd() * 3]); }
  const v = setup(carId, rockGround(W.SURF.DIRT, rocks), 0, 0, 0, 0.2, build);
  measure(v, 120, () => ({ throttle: 0, brake: 0, steer: 0 }));
  const m = measure(v, secs * 120, (v) => { const c = cruise(kmh)(v); c.steer = Math.max(-1, Math.min(1, -v.pos.x * 0.3 - Math.atan2(v.forward.x, v.forward.z) * 1.5)); return c; });
  const out = { ...fmt(m, v), dist: +v.pos.z.toFixed(1) }; W.setVenue(null); return out;
}
// trace one wheel through a rock hit
export function rockTrace(carId, rx, ry, kmh, wheel = 0) {
  const v = setup(carId, rockGround(W.SURF.DIRT, [[0.95, 12, rx, ry, rx, 0]]), 0, 0, 0, 0.2);
  for (let i = 0; i < 120; i++) v.step(STEP, { throttle: 0, brake: 0, steer: 0 });
  for (let i = 0; i < 1200 && v.forwardSpeed < kmh / 3.6 - 0.3 && v.pos.z < 8; i++) v.step(STEP, cruise(kmh)(v));
  const out = [];
  for (let i = 0; i < 180; i++) {
    v.step(STEP, cruise(kmh)(v));
    const w = v.wheels[wheel];
    if (w.dbg && (w.dbg.tyreF > 8000 || Math.abs(w.compVel) > 0.8) || i % 20 === 0) out.push(`${i} z${v.pos.z.toFixed(2)} best${w.dbg?.bestC.toFixed(3)} c${w.comp.toFixed(3)} cv${w.compVel.toFixed(2)} tyre${Math.round((w.dbg?.tyreF || 0) / 1000)}k Fs${Math.round(w.Fs / 1000)}k vy${v.vel.y.toFixed(2)} wy${v.angVel.z.toFixed(2)} n${w.normal.y.toFixed(2)} wall${w.g.wall ? 1 : 0}`);
  }
  W.setVenue(null); return out.slice(0, 60).join('\n');
}
export function dropTrace(carId, height) {
  const v = setup(carId, testGround(W.SURF.DIRT), 0, 0, 0, height);
  const out = [];
  for (let i = 0; i < 300; i++) {
    v.step(STEP, { throttle: 0, brake: 0, steer: 0 });
    const w = v.wheels[0];
    if (i % 6 === 0 && i > 40) out.push(`${i} y${v.pos.y.toFixed(2)} vy${v.vel.y.toFixed(2)} c${w.comp.toFixed(3)} cv${w.compVel.toFixed(2)} pen${(w.pen || 0).toFixed(3)} tyre${Math.round((w.dbg?.tyreF || 0) / 1000)}k Fs${Math.round(w.Fs / 1000)}k`);
  }
  W.setVenue(null); return out.join('\n');
}
// articulation: park with one front wheel on a block; how many wheels keep load
export function articulation(carId, blockH, antiRoll = 1) {
  const b = B.defaultBuild(carId); b.cfg.antiRoll = antiRoll;
  const v = setup(carId, rockGround(W.SURF.ROCK, [[0.95, 1.6, 0.9, blockH / 0.6, 0.9, 0]]), 0, 0, 0, 0.6, b);
  for (let i = 0; i < 480; i++) v.step(STEP, { throttle: 0, brake: 0, steer: 0, hold: true }); // hold = parked (brake alone means reverse)
  const out = { loads: v.wheels.map((w) => Math.round(w.load)), comp: v.wheels.map((w) => +w.comp.toFixed(2)), rollDeg: +(Math.asin(new v.vel.constructor(1, 0, 0).applyQuaternion(v.quat).y) * 57.3).toFixed(1) };
  W.setVenue(null); return out;
}

// ---- custom tyres, ruts, riverbanks ----
export function customRun(carId, spec, surfName, opts = {}) {
  const b = B.defaultBuild(carId); b.cfg.tire = 'custom'; b.cfg.size = 'custom'; b.cfg.customTire = spec;
  return run(carId, 'custom', 'custom', surfName, { ...opts, build: b });
}
// drive at a steady speed with a slight steer; with ruts pressed along the straight line first
export function rutPull(carId, { ruts = true, steer = 0.12, kmh = 15 } = {}) {
  W.setVenue(testGround(W.SURF.MUD)); W.clearRuts();
  if (ruts) for (let z = -160; z < 40; z += 0.25) for (const x of [-1.22, 1.22]) W.pressRut(x, z, 0.35, 0.25, W.SURF.MUD, 1);
  const v = new Vehicle(); v.setParams(B.buildParams(carId, B.defaultBuild(carId))); v.reset(0, -150, 0, 0.1);
  for (let i = 0; i < 240; i++) v.step(STEP, cruise(kmh)(v));
  const x0 = v.pos.x;
  for (let i = 0; i < 360; i++) v.step(STEP, { ...cruise(kmh)(v), steer });
  const out = { lateral: +(v.pos.x - x0).toFixed(2), z: +v.pos.z.toFixed(1) }; W.setVenue(null); return out;
}
// grip and sinkage on dirt high above the water vs on a bank just above the water line
export function bankTest(carId, surfName = 'DIRT') {
  const res = {};
  for (const [k, h] of [['dry', 5], ['bank', W.WATER + 0.15]]) {
    W.setVenue({ height: () => h, surface: () => W.SURF[surfName], buildRocks: () => {} }); W.clearRuts();
    const v = new Vehicle(); v.setParams(B.buildParams(carId, B.defaultBuild(carId))); v.reset(0, -150, 0, 0.1);
    for (let i = 0; i < 120; i++) v.step(STEP, { throttle: 0, brake: 0, steer: 0 });
    let sink = 0; const z0 = v.pos.z;
    for (let i = 0; i < 480; i++) { v.step(STEP, { throttle: 1, brake: 0, steer: 0 }); sink = Math.max(sink, ...v.wheels.map((w) => w.sink)); }
    res[k] = { dist: +(v.pos.z - z0).toFixed(1), grip: Math.round(v.wheels[2].gripMax), sink: +sink.toFixed(2) };
  }
  W.setVenue(null); return res;
}
