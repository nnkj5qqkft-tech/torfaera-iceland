// Snapshot of src/vehicle.js from before the tyre-physics update (Oct 2026). Used only as a
// baseline by tests/physics-harness.js ({ old: true }). Not loaded by the game.
// Raycast-style 4x4 vehicle: rigid body + 4 sampled tyre contacts, long-travel suspension,
// engine/gearbox, 4WD with lockable diffs, body collisions, water and damage.
import * as THREE from 'three';
import { groundHeight, baseHeight, contactQuery, getContactSurface, SURF, SURF_PROPS, WATER } from '../src/world.js';
import { WHEEL_RADIUS, WHEEL_POS } from '../src/carModel.js';
import { ENGINES, engineCurve } from '../src/engines.js';

const STOCK_CURVE = engineCurve(ENGINES.sbc350, 600);
import { clamp, lerp } from '../src/noise.js';

const G = 9.81;
export const COG_DROP = 0.22; // centre of mass sits this far below the model origin
const V = () => new THREE.Vector3();
// tyre contact ring: [angle from straight down (rad, + = forward), offset across the tread (m)]
const TYRE = [];
for (const a of [-1.5, -1.12, -0.75, -0.38, 0, 0.38, 0.75, 1.12, 1.5]) for (const wo of [-0.23, 0.23]) TYRE.push([a, wo]);
const BODY_POINTS = [
  [0.9, -0.15, 2.3], [-0.9, -0.15, 2.3], [0.9, -0.12, -2.25], [-0.9, -0.12, -2.25],
  [0.92, -0.32, 0.4], [-0.92, -0.32, 0.4], [0.92, -0.3, -1.0], [-0.92, -0.3, -1.0],
  [0.95, 0.6, 1.6], [-0.95, 0.6, 1.6], [0.95, 0.7, -1.6], [-0.95, 0.7, -1.6],
  [0.78, 1.82, 0.1], [-0.78, 1.82, 0.1], [0.78, 1.82, -0.8], [-0.78, 1.82, -0.8],
  [0, 1.85, -0.35], [0, -0.2, 0.9], [0, -0.2, -0.9], [0.8, 0.0, 2.55], [-0.8, 0.0, 2.55], [0, 0.95, 2.0],
];
export const GEAR_RATIOS = [3.3, 2.15, 1.55, 1.15, 0.88];
export const CORNER_NAMES = ['front-left', 'front-right', 'rear-left', 'rear-right'];

// Damage state: 0 = perfect, 1 = wrecked (the truck never explodes; it just gets weak and wobbly).
// zones/scratches/dirt are cosmetic and drive the dents, scratches and mud on the model.
export function newDamage() {
  return { engine: 0, body: 0, susp: [0, 0, 0, 0], tire: [0, 0, 0, 0], zones: { front: 0, rear: 0, left: 0, right: 0, roof: 0 }, scratches: 0, dirt: 0 };
}
// impact speed (m/s) -> damage: nothing below the threshold, then grows faster than linear
const impactDamage = (speed, threshold) => (speed > threshold ? 0.009 * Math.pow(speed - threshold, 1.6) : 0);
const avg = (a) => (a[0] + a[1] + a[2] + a[3]) / 4;

export class Vehicle {
  constructor() {
    this.pos = V(); this.quat = new THREE.Quaternion(); this.vel = V(); this.angVel = V();
    this.mass = 1450;
    const w = 2.0, h = 1.3, l = 4.4;
    // slightly inflated inertia makes the truck feel heavy and planted
    this.inertia = new THREE.Vector3((this.mass / 12) * (h * h + l * l) * 1.1, (this.mass / 12) * (w * w + l * l) * 1.1, (this.mass / 12) * (w * w + h * h) * 1.25);
    this.wheels = WHEEL_POS.map(([x, z], i) => ({
      x, z, front: i < 2, left: x > 0, comp: 0, prevComp: 0, excess: 0, contact: false, surf: 0,
      steer: 0, spin: 0, spinVel: 0, load: 0, slip: 0, gripMax: 0, inWater: false,
      hubLocal: V(), contactPoint: V(), normal: V(0, 1, 0), lastTrack: V(), driveForce: 0,
    }));
    this.bodyContact = BODY_POINTS.map(() => false);
    this.rpm = 900; this.gear = 1; this.shiftTimer = 0; this.reverse = false;
    this.steer = 0; this.boost = 1;
    this.dmg = newDamage();
    this.thr = 0; this.engTemp = 88; this.brakeTemp = 60; this.lowRange = false; this.engineOn = true;
    this.events = [];
    this.skimming = false;
    this.airTime = 0;
    this.setParams({});
    // scratch
    this._ax = V(); this._ay = V(); this._az = V(); this._F = V(); this._T = V();
  }

  setParams(p) {
    this.p = Object.assign({
      grip: 1.0, travel: 0.55, stiffness: 1.0, damping: 1, clearance: 0, diffFront: 0.35, diffRear: 0.35, split: 0.5,
      brake: 11000, brakeCooling: 1, steerMax: 0.6, rearSteer: 0, finalDrive: 9.5, mudGrip: 1, boostPower: 0.55,
      engine: ENGINES.sbc350, hp: 600, torqueAt: STOCK_CURVE.torqueAt, peakTorque: STOCK_CURVE.peakTorque, idle: 900, rpmLimit: 7200,
      throttleTau: 0.2, throttleExp: 1.15, cooling: 1, mass: 1450, tireMult: {}, tireRoll: 1, skim: 13,
      wheelR: WHEEL_RADIUS, wheelAccel: 1, tireDmgMul: 1, gears: GEAR_RATIOS, lowRangeOwned: false, durBody: 1, durSusp: 1,
    }, p);
    if (!this.p.lowRangeOwned) this.lowRange = false;
    this.mass = this.p.mass;
    const w = 2.0, h = 1.3, l = 4.4, m = this.mass;
    this.inertia = new THREE.Vector3((m / 12) * (h * h + l * l) * 1.1, (m / 12) * (w * w + l * l) * 1.1, (m / 12) * (w * w + h * h) * 1.25);
  }

  reset(x, z, heading, lift = 1.5) {
    let h = -1e9;
    for (const [ox, oz] of [[0, 0], [1.5, 2], [-1.5, 2], [1.5, -2], [-1.5, -2]]) h = Math.max(h, groundHeight(x + ox, z + oz));
    this.pos.set(x, Math.max(h, WATER) + 1.2 + lift, z);
    this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    this.rpm = 900; this.gear = 1; this.reverse = false; this.steer = 0;
    for (const w of this.wheels) { w.comp = w.prevComp = 0; w.contact = false; w.spinVel = 0; w.lastTrack.set(1e9, 0, 0); }
  }

  get forward() { return this._az.set(0, 0, 1).applyQuaternion(this.quat); }
  get up() { return V().set(0, 1, 0).applyQuaternion(this.quat); }
  get speed() { return this.vel.length(); }
  get forwardSpeed() { return this.vel.dot(V().set(0, 0, 1).applyQuaternion(this.quat)); }
  get wheelsOnGround() { return this.wheels.reduce((a, w) => a + (w.contact ? 1 : 0), 0); }
  // overall condition 0..1 (used for smoke, warning lights and the HUD total)
  get damage() { const d = this.dmg; return clamp(0.3 * d.engine + 0.25 * avg(d.susp) + 0.2 * avg(d.tire) + 0.25 * d.body, 0, 1); }
  set damage(v) { if (v === 0) this.dmg = newDamage(); }

  // add damage to one component; events let the game show "front-left suspension damaged"
  hurt(part, idx, amount) {
    const p = this.p;
    amount *= part === 'body' || part === 'engine' ? p.durBody : part === 'tire' ? p.durSusp * p.tireDmgMul : p.durSusp;
    if (amount < 0.002) return;
    const d = this.dmg;
    let value;
    if (part === 'susp' || part === 'tire') { d[part][idx] = clamp(d[part][idx] + amount, 0, 1); value = d[part][idx]; }
    else { d[part] = clamp(d[part] + amount, 0, 1); value = d[part]; }
    this.events.push({ type: 'damage', part, idx, amount, value });
  }

  step(dt, inp) {
    const p = this.p, m = this.mass;
    const q = this.quat;
    const ax = this._ax.set(1, 0, 0).applyQuaternion(q);
    const ay = this._ay.set(0, 1, 0).applyQuaternion(q);
    const az = this._az.set(0, 0, 1).applyQuaternion(q);
    const F = this._F.set(0, -G * m, 0);
    const T = this._T.set(0, 0, 0);
    const vF = this.vel.dot(az);
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.skimming = this.skimming ? hSpeed > p.skim - 2.5 : hSpeed > p.skim;

    // ---- driver input → throttle / brake / reverse ----
    let throttle = 0, brake = 0;
    if (inp.throttle > 0 && inp.brake > 0) { throttle = inp.throttle; brake = 0; }
    if (inp.throttle > 0) {
      if (vF < -1.0 && this.reverse) brake = inp.throttle; else { throttle = inp.throttle; this.reverse = false; }
    } else if (inp.brake > 0) {
      if (vF > 1.0 && !this.reverse) brake = inp.brake;
      else { this.reverse = true; throttle = inp.brake * 0.75; }
    }
    if (throttle === 0 && brake === 0 && Math.abs(vF) < 0.8) brake = 0.6; // hill-hold
    if (inp.hold) { throttle = 0; brake = 1; this.reverse = false; } // held on the start line during the countdown
    const handbrake = inp.handbrake ? 1 : 0;
    const boosting = inp.boost && throttle > 0 && this.boost > 0.02 && !this.reverse;
    this.boost = clamp(this.boost + (boosting ? -0.22 : 0.07) * dt, 0, 1);
    this.boosting = boosting;

    // ---- steering ----
    const maxSteer = p.steerMax / (1 + Math.abs(vF) * 0.055);
    // bent front suspension or a damaged front tyre pulls the steering to one side
    const pull = ((this.dmg.susp[0] - this.dmg.susp[1]) * 0.035 + (this.dmg.tire[0] - this.dmg.tire[1]) * 0.03) * clamp(Math.abs(vF) / 6, 0, 1);
    const target = clamp(inp.steer * maxSteer + pull, -p.steerMax, p.steerMax);
    const rate = (Math.sign(target - this.steer) !== Math.sign(this.steer) ? 4.5 : 2.6) * dt;
    this.steer += clamp(target - this.steer, -rate, rate);
    const rearSteer = -this.steer * p.rearSteer * clamp(1 - Math.abs(vF) / 18, 0, 1);

    // ---- engine and gearbox ----
    if (!this.engineOn) throttle = 0;
    // throttle response: how fast the engine reacts, and the pedal map (progressive .. aggressive)
    this.thr += (throttle - this.thr) * (1 - Math.exp(-dt / p.throttleTau));
    const thrEff = Math.pow(Math.max(0, this.thr), p.throttleExp);
    const R = p.wheelR;
    let grounded = 0, wheelOmega = 0, slipping = 0;
    for (const w of this.wheels) if (w.contact) { grounded++; wheelOmega += Math.abs(w.spinVel); if (w.wheelspin > 0.3) slipping++; }
    wheelOmega = grounded ? wheelOmega / grounded : Math.abs(vF) / R;
    const ratio = (this.reverse ? 3.0 : p.gears[this.gear - 1]) * p.finalDrive * (this.lowRange ? 2.6 : 1);
    const wheelRpm = (wheelOmega * ratio * 60) / (2 * Math.PI);
    const freeRev = (grounded < 2 || slipping >= 2) ? p.idle + thrEff * (p.rpmLimit - p.idle + 300) : 0;
    const targetRpm = this.engineOn ? clamp(Math.max(wheelRpm, freeRev, p.idle + thrEff * 600), p.idle * 0.95, p.rpmLimit + 120) : 0;
    this.rpm = lerp(this.rpm, targetRpm, 1 - Math.exp(-dt * (targetRpm > this.rpm ? 9 : 6)));
    // shift on real ground speed (not spinning wheels) so it doesn't hunt on steep, slippery climbs
    const groundRpm = ((Math.abs(vF) / R) * ratio * 60) / (2 * Math.PI);
    this.sinceShift = (this.sinceShift || 0) + dt;
    if (this.shiftTimer > 0) this.shiftTimer -= dt;
    else if (!this.reverse && grounded >= 2 && this.sinceShift > 0.55) {
      // upshift near the limit by road speed, or when the engine sits on the limiter with the truck moving well
      const onLimiter = this.rpm >= p.rpmLimit - 60 && groundRpm > p.rpmLimit * 0.78;
      if ((groundRpm > p.rpmLimit - 250 || onLimiter) && this.gear < 5) { this.gear++; this.shiftTimer = 0.28; this.sinceShift = 0; this.events.push({ type: 'shift', up: true }); }
      else if (groundRpm < p.rpmLimit * 0.36 && this.gear > 1 && this.sinceShift > 0.9) { this.gear--; this.shiftTimer = 0.18; this.sinceShift = 0; this.events.push({ type: 'shift', up: false }); }
    }
    if (this.reverse) this.gear = 1;
    // rev limiter: cuts the spark at the set limit
    this.limiter = this.rpm >= p.rpmLimit;
    const torque = this.engineOn && !this.limiter ? p.torqueAt(this.rpm) : 0;
    // engine temperature: load and revs (relative to the engine's redline) heat it, the radiator cools it
    const heat = thrEff * (this.rpm / p.engine.redline) ** 2 * (p.hp / 650) * (boosting ? 1.6 : 1) + this.dmg.engine * 0.3;
    const tEq = 85 + (32 * heat) / p.cooling - (Math.min(1, Math.abs(vF) / 25) * 6) / p.cooling;
    this.engTemp += (tEq - this.engTemp) * 0.035 * dt * (this.engTemp < tEq ? 1 : 0.6);
    const heatDerate = 1 - clamp((this.engTemp - 108) / 40, 0, 0.3);
    if (this.engTemp > 108 && !this.overheatWarned) { this.overheatWarned = true; this.events.push({ type: 'overheat' }); }
    if (this.engTemp < 102) this.overheatWarned = false;
    // engine damage: less power, and a misfiring stutter once it's badly hurt
    const eng = this.dmg.engine;
    let power = (1 - eng * 0.55) * heatDerate;
    if (eng > 0.4 && Math.random() < (eng - 0.4) * 0.12) { power *= 0.15; this.misfire = true; } else this.misfire = false;
    let drive = (torque * ratio * 0.9) / R * thrEff * power * (boosting ? 1 + p.boostPower : 1) * p.wheelAccel;
    if (this.shiftTimer > 0) drive *= 0.25;
    if (this.reverse) drive = -drive;
    // engine braking when you lift off
    if (thrEff < 0.05 && this.engineOn && Math.abs(vF) > 2 && brake === 0) drive -= Math.sign(vF) * 0.12 * p.peakTorque * (this.rpm / p.rpmLimit) * ratio * 0.9 / R;
    // brakes heat up and fade; better cooling keeps them working
    this.brakeTemp += (brake * Math.abs(vF) * 14 - 0.05 * p.brakeCooling * (this.brakeTemp - 40) * (0.5 + Math.min(1, Math.abs(vF) / 15))) * dt;
    this.brakeFade = 1 - clamp((this.brakeTemp - 450) / 400, 0, 0.45);
    this.throttle = thrEff; this.brakeIn = brake;

    // diff split by previous-step grip capacity
    const split = (a, b, lock, demand) => {
      const ga = a.contact ? a.gripMax : 0, gb = b.contact ? b.gripMax : 0;
      const sum = ga + gb;
      if (sum <= 1) { a.driveForce = b.driveForce = demand * 0.5 * 0.25; return; }
      const lockedA = (demand * ga) / sum, lockedB = (demand * gb) / sum;
      const lim = Math.min(ga, gb) * 1.05 + 1;
      const openA = clamp(demand / 2, -lim, lim), openB = openA;
      a.driveForce = lerp(openA, lockedA, lock);
      b.driveForce = lerp(openB, lockedB, lock);
    };
    // 4WD torque split (front share); 0 = rear-wheel drive only
    split(this.wheels[0], this.wheels[1], p.diffFront, drive * p.split);
    split(this.wheels[2], this.wheels[3], p.diffRear, drive * (1 - p.split));

    // ---- wheels ----
    // lift / ride height raise the body above the axles (mount point higher up the strut = body higher)
    const L = p.travel, mountY = 0.12 + COG_DROP - p.clearance;
    const k = 16500 * p.stiffness * (0.55 / L) ** 0.35 * (this.mass / 1450), cBump = 1500 * Math.sqrt(p.stiffness) * p.damping, cReb = 2300 * Math.sqrt(p.stiffness) * p.damping;
    const mount = V(), hubExt = V(), fw = V(), fwH = V(), axH = V(), sp = V(), n = V(), f = V(), l = V(), cp = V(), r = V(), vc = V(), force = V(), tq = V();
    const awx = V(), cn = V(), wn = V(), bestP = V(), wallP = V(), hubW = V();
    axH.set(ax.x, 0, ax.z); if (axH.lengthSq() < 1e-4) axH.set(1, 0, 0); axH.normalize();
    this.splash = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.steer = w.front ? this.steer : rearSteer;
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      fw.copy(az).multiplyScalar(cs).addScaledVector(ax, sn);
      fwH.set(fw.x, 0, fw.z); if (fwH.lengthSq() < 1e-4) fwH.copy(az).setY(0); fwH.normalize();
      // a damaged corner sags, loses travel and goes soft; a damaged tyre is partly deflated
      const sd = this.dmg.susp[i], td = this.dmg.tire[i];
      const Lw = L * (1 - 0.3 * sd), mY = mountY + 0.3 * sd, Rw = R * (1 - 0.07 * td);
      const kw = k * (1 - 0.55 * sd), cBw = cBump * (1 - 0.5 * sd), cRw = cReb * (1 - 0.5 * sd);
      mount.set(w.x, mY, w.z).applyQuaternion(q).add(this.pos);
      hubExt.copy(mount).addScaledVector(ay, -Lw);
      // tyre = ring of contact points around the lower half of the wheel, across its width.
      // Points touching ground the strut can push against drive the suspension; points touching
      // a steep face (rock side, ledge) push the tyre back and let its grip climb the face.
      awx.copy(ax).multiplyScalar(cs).addScaledVector(az, -sn);
      let bestC = 0, bsurf = 0, wallD = 0, wallSurf = 0;
      for (let s = 0; s < TYRE.length; s++) {
        const ang = TYRE[s][0], wo = TYRE[s][1];
        sp.copy(hubExt).addScaledVector(fw, Math.sin(ang) * Rw).addScaledVector(ay, -Math.cos(ang) * Rw).addScaledVector(awx, wo);
        const d = contactQuery(sp.x, sp.y, sp.z, cn, true, this.skimming);
        if (d <= 0) continue;
        const dot = ay.x * cn.x + ay.y * cn.y + ay.z * cn.z;
        if (dot >= 0.35) {
          const need = d / dot;
          if (need > bestC) { bestC = need; bsurf = getContactSurface(); n.set(cn.x, cn.y, cn.z); bestP.copy(sp); }
        } else if (d > wallD) { wallD = d; wallSurf = getContactSurface(); wn.set(cn.x, cn.y, cn.z); wallP.copy(sp); }
      }
      const wasContact = w.contact;
      w.contact = bestC > 0 || wallD > 0;
      w.prevComp = w.comp;
      const hubLocalY = (c) => mY - Lw + c;
      const driveShare = wallD > 0 && bestC > 0 ? 0.5 : 1;
      if (bestC > 0) {
        const c = Math.min(bestC, Lw);
        const excess = Math.max(0, bestC - Lw);
        w.comp = c;
        const compVel = clamp((c - w.prevComp) / dt, -7, 7);
        w.bumpCd = (w.bumpCd || 0) - dt;
        if (compVel > 2.8 && w.bumpCd <= 0 && wasContact) { this.events.push({ type: 'bump', strength: compVel }); w.bumpCd = 0.18; }
        let Fs = kw * c + (compVel > 0 ? cBw : cRw) * compVel;
        const exVel = (excess - w.excess) / dt;
        if (excess > 0) Fs += 95000 * excess + 5500 * Math.max(0, exVel);
        w.excess = excess;
        Fs = clamp(Fs, 0, 90000);
        // the strut carries the spring force; the ground pushes back along its normal
        const ayn = Math.max(ay.dot(n), 0.35);
        const Fn = Math.min(Fs / ayn, 150000);
        w.load = Fn;
        w.surf = bsurf;
        w.normal.copy(n);
        w.hubLocal.set(w.x, hubLocalY(c), w.z);
        hubW.set(w.x, hubLocalY(c), w.z).applyQuaternion(q).add(this.pos);
        w.contactPoint.copy(bestP).addScaledVector(ay, c);
        cp.copy(w.contactPoint).lerp(hubW, 0.3); // slightly raised application point keeps it stable
        r.subVectors(cp, this.pos);
        vc.copy(this.angVel).cross(r).add(this.vel);
        f.copy(fw).addScaledVector(n, -fw.dot(n)).normalize();
        l.crossVectors(n, f).normalize();
        const vf = vc.dot(f), vl = vc.dot(l);
        const sprop = SURF_PROPS[bsurf];
        // hard landing that bottoms the suspension out, and sharp hits on rock, damage this corner
        if (excess > 0 && !w.bottomed) {
          const vImp = -vc.dot(n);
          this.hurt('susp', i, impactDamage(vImp, 5.5) * 0.9);
          if (bsurf === SURF.ROCK) this.hurt('tire', i, impactDamage(vImp, 5) * 0.6);
        }
        w.bottomed = excess > 0;
        if (bsurf === SURF.ROCK && compVel > 5.5 && w.bumpCd === 0.18) this.hurt('tire', i, impactDamage(compVel, 5.5) * 0.5);
        const mu = sprop.mu * p.grip * (p.tireMult[bsurf] ?? 1) * (this.wet ? sprop.wet : 1) * (1 - 0.4 * td);
        const Fmax = mu * Fn;
        w.gripMax = Fmax;
        // lateral
        const vSat = 0.42 + 0.075 * Math.abs(vf);
        let Flat = -Fmax * clamp(vl / vSat, -1, 1);
        if (handbrake && !w.front) Flat *= 0.45;
        // longitudinal
        let Fx = w.driveForce * driveShare * (1 - 0.3 * td);
        const bForce = brake * p.brake * this.brakeFade * (w.front ? 0.3 : 0.2) + (handbrake && !w.front ? 9000 : 0);
        if (bForce > 0) Fx += -clamp(vf / 0.35, -1, 1) * Math.min(bForce, Fmax * 1.05);
        Fx += -clamp(vf / 0.5, -1, 1) * (sprop.roll * p.tireRoll + 0.07 * td) * Fn; // a damaged tyre drags
        // friction circle
        const mag = Math.hypot(Fx, Flat);
        const lim = Fmax * 1.08;
        let slip = 0;
        if (mag > lim && mag > 0) {
          const sc = lim / mag;
          slip = Math.abs(w.driveForce) > lim * 0.6 ? 1 - sc : 0;
          Fx *= sc; Flat *= sc;
        }
        w.wheelspin = slip;
        w.slip = lerp(w.slip, clamp(slip * 1.5 + Math.abs(vl) / 6, 0, 1), 0.2);
        force.copy(n).multiplyScalar(Fn).addScaledVector(f, Fx).addScaledVector(l, Flat);
        F.add(force);
        tq.crossVectors(r, force); T.add(tq);
        // visual wheel spin: rolling plus wheelspin when traction is exceeded
        const rolling = vf / R;
        const spinExtra = slip > 0 ? Math.sign(w.driveForce) * slip * 30 : 0;
        w.spinVel = lerp(w.spinVel, rolling + spinExtra, 0.35);
        if (bForce > Fmax && Math.abs(vf) > 1) w.spinVel *= 0.5;
        w.inWater = baseHeight(cp.x, cp.z) < WATER && !this.skimming;
        if (!wasContact && vc.y < -6) this.events.push({ type: 'land', strength: -vc.y });
      } else {
        w.comp = Math.max(0, w.comp - dt * 4);
        w.excess = 0; w.load = 0; w.gripMax = 0; w.slip = 0; w.wheelspin = 0;
        w.hubLocal.set(w.x, hubLocalY(w.comp), w.z);
        if (!wallD) w.spinVel = lerp(w.spinVel, (w.driveForce !== 0 ? Math.sign(w.driveForce) * throttle * 40 : w.spinVel * 0.99), 0.03);
        w.inWater = false;
      }
      if (wallD > 0) {
        // tyre pressed against a steep face: push back, and let tyre grip drive it up the face
        r.subVectors(wallP, this.pos);
        vc.copy(this.angVel).cross(r).add(this.vel);
        const vn = vc.dot(wn);
        const Fw = clamp(65000 * Math.min(wallD, 0.4) - 7000 * Math.min(vn, 0), 0, 70000);
        f.copy(fw).addScaledVector(wn, -fw.dot(wn));
        if (f.lengthSq() > 1e-4) f.normalize(); else f.copy(ay);
        const sprop = SURF_PROPS[wallSurf];
        const muW = sprop.mu * p.grip * (p.tireMult[wallSurf] ?? 1) * (this.wet ? sprop.wet : 1);
        const vfw = vc.dot(f);
        let Fx = clamp(w.driveForce * driveShare - clamp(vfw / 0.5, -1, 1) * brake * p.brake * 0.25, -muW * Fw, muW * Fw);
        force.copy(wn).multiplyScalar(Fw).addScaledVector(f, Fx);
        F.add(force); tq.crossVectors(r, force); T.add(tq);
        if (!w.wallHit && vn < -6) {
          this.hurt('tire', i, impactDamage(-vn, 6) * 0.7);
          this.hurt('susp', i, impactDamage(-vn, 6) * 0.6);
          this.events.push({ type: 'bump', strength: -vn });
        }
        if (Math.abs(w.driveForce) > muW * Fw) w.spinVel = lerp(w.spinVel, Math.sign(w.driveForce) * 25, 0.1);
        if (!w.surf && bestC <= 0) w.surf = wallSurf;
        w.wallHit = true;
      } else w.wallHit = false;
      // wheel water drag
      if (w.inWater) {
        const depth = WATER - (this.pos.y + hubLocalY(w.comp) - R);
        if (depth > 0) {
          r.set(w.x, hubLocalY(w.comp), w.z).applyQuaternion(q);
          vc.copy(this.angVel).cross(r).add(this.vel);
          force.copy(vc).multiplyScalar(-Math.min(depth, 1.2) * 650);
          F.add(force); tq.crossVectors(r, force); T.add(tq);
          this.splash += vc.length() * Math.min(depth, 1);
        }
      }
      w.spin += w.spinVel * dt;
    }

    // anti-roll bars
    for (const [a, b] of [[0, 1], [2, 3]]) {
      const wa = this.wheels[a], wb = this.wheels[b];
      if (wa.contact && wb.contact) {
        const d = (wa.comp - wb.comp) * 9000 * p.stiffness;
        for (const [w, s] of [[wa, 1], [wb, -1]]) {
          r.set(w.x, 0, w.z).applyQuaternion(q);
          force.copy(ay).multiplyScalar(d * s);
          F.add(force); tq.crossVectors(r, force); T.add(tq);
        }
      }
    }

    // ---- body collisions with terrain and rocks ----
    const bp = V();
    let bodyHits = 0, rolled = false;
    const zoneHits = {};
    for (let i = 0; i < BODY_POINTS.length; i++) {
      const [x, y, z] = BODY_POINTS[i];
      r.set(x, y + COG_DROP, z).applyQuaternion(q);
      bp.copy(r).add(this.pos);
      const cd = contactQuery(bp.x, bp.y, bp.z, n);
      const surf = getContactSurface();
      if (cd > 0) {
        const depth = Math.min(cd, 0.6);
        vc.copy(this.angVel).cross(r).add(this.vel);
        const vn = vc.dot(n);
        let Fn = 140000 * depth - 11000 * Math.min(vn, 0) - 2500 * Math.max(vn, 0) * 0;
        Fn = clamp(Fn, 0, 160000);
        force.copy(n).multiplyScalar(Fn);
        const vt = vc.addScaledVector(n, -vn);
        const vtl = vt.length();
        if (vtl > 1e-3) force.addScaledVector(vt, -Math.min(0.55 * Fn, vtl * 9000) / vtl);
        F.add(force); tq.crossVectors(r, force); T.add(tq);
        if (!this.bodyContact[i]) {
          // where the body was hit decides what breaks: nose = engine, sides = nearest corner, roof = rollover.
          // Several points touching in the same instant count as one hit per zone (the hardest one).
          const zone = y > 1.3 ? 'roof' : z > 1.4 ? 'front' : z < -1.4 ? 'rear' : x > 0 ? 'left' : 'right';
          if (zone === 'roof') rolled = true;
          const a = impactDamage(-vn, zone === 'roof' ? 4.5 : 6);
          if (a > 0 && (!zoneHits[zone] || a > zoneHits[zone].a)) zoneHits[zone] = { a, z, strength: -vn, pos: bp.clone(), surf };
        }
        if (vtl > 2.5) this.dmg.scratches += vtl * dt * 0.6; // scraping along rock and ground
        this.bodyContact[i] = true;
        bodyHits++;
      } else this.bodyContact[i] = false;
      if (bp.y < WATER) { // buoyancy and water drag on the body
        const d = Math.min(WATER - bp.y, 1);
        vc.copy(this.angVel).cross(r).add(this.vel);
        force.set(0, d * 520, 0).addScaledVector(vc, -d * 160);
        F.add(force); tq.crossVectors(r, force); T.add(tq);
      }
    }
    this.scraping = bodyHits;
    for (const zone in zoneHits) {
      const h = zoneHits[zone], a = h.a;
      this.dmg.zones[zone] = clamp(this.dmg.zones[zone] + a * 1.6 * p.durability, 0, 1);
      this.dmg.scratches += 3 + a * 40;
      this.hurt('body', 0, a * 0.8);
      if (zone === 'front') this.hurt('engine', 0, a * 0.7);
      if (zone === 'roof') this.hurt('engine', 0, a * 0.15);
      if (zone === 'left' || zone === 'right') this.hurt('susp', (h.z > 0 ? 0 : 2) + (zone === 'right' ? 1 : 0), a * 0.5);
      if (h.strength > 6) this.events.push({ type: 'impact', strength: h.strength, pos: h.pos, surf: h.surf });
    }
    if (rolled) this.events.push({ type: 'rollover' });

    // air control (wheel inertia lets drivers pitch the truck mid-air) and aero drag
    if (grounded === 0) {
      this.airTime += dt;
      T.addScaledVector(ax, (throttle - brake) * 5200 * (this.reverse ? -1 : 1));
      T.addScaledVector(ay, inp.steer * 2200);
    } else this.airTime = 0;
    const sp2 = this.vel.length();
    F.addScaledVector(this.vel, -sp2 * 1.9);

    // keep inside the arena
    const rr = Math.hypot(this.pos.x, this.pos.z);
    if (rr > 340) F.addScaledVector(V().set(-this.pos.x / rr, 0, -this.pos.z / rr), (rr - 340) * 4000);

    // ---- integrate ----
    this.vel.addScaledVector(F, dt / m);
    this.pos.addScaledVector(this.vel, dt);
    const qi = q.clone().invert();
    const wl = this.angVel.clone().applyQuaternion(qi);
    const tl = T.applyQuaternion(qi);
    const I = this.inertia;
    const Iw = V().set(I.x * wl.x, I.y * wl.y, I.z * wl.z);
    const gyro = V().crossVectors(wl, Iw);
    wl.x += ((tl.x - gyro.x) / I.x) * dt;
    wl.y += ((tl.y - gyro.y) / I.y) * dt;
    wl.z += ((tl.z - gyro.z) / I.z) * dt;
    this.angVel.copy(wl.applyQuaternion(q)).multiplyScalar(1 - (grounded ? 0.25 : 0.6) * dt);
    if (this.angVel.length() > 12) this.angVel.setLength(12);
    const wq = this.angVel;
    const dq = new THREE.Quaternion(wq.x * dt * 0.5, wq.y * dt * 0.5, wq.z * dt * 0.5, 0).multiply(q);
    q.x += dq.x; q.y += dq.y; q.z += dq.z; q.w += dq.w;
    q.normalize();
    if (!Number.isFinite(this.pos.x) || !Number.isFinite(q.w)) this.reset(0, -126, 0);
  }

  // set damage from a saved state (copied so the save is only written on purpose)
  setDamage(d) { this.dmg = d ? JSON.parse(JSON.stringify({ ...newDamage(), ...d })) : newDamage(); }
}

