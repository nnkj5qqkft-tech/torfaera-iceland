// Raycast-style 4x4 vehicle: rigid body + 4 sampled tyre contacts, long-travel suspension,
// engine/gearbox, 4WD with lockable diffs, body collisions, water and damage.
import * as THREE from 'three';
import { groundHeight, baseHeight, contactQuery, getContactSurface, getContactRock, SURF, SURF_PROPS, WATER, RUT_MAX, rutCompaction, pressRut, rutSlope } from './world.js';
import { WHEEL_RADIUS, WHEEL_POS } from './carModel.js';
import { ENGINES, engineCurve } from './engines.js';
import { tirePhysics, slipCurve, slipSlope, LOOSE } from './tires.js';

const STOCK_CURVE = engineCurve(ENGINES.sbc350, 600);
const STOCK_TIRE = tirePhysics('mud', 40, 0.5, 'beadlock');
// how fast each surface wears rubber (SAND, MOSS, ROCK, MUD, GRAVEL, WATER, DIRT)
const WEAR_RATE = [1, 0.6, 3, 0.4, 2.2, 0.2, 1];
// soft ground (same order): static sinkage of a stock tyre at its share of the truck's weight (m),
// how fast wheelspin digs down (m per m of slip), how hard the soil piled in front resists the tyre,
// and how rain changes sinkage (wet sand is firmer, wet dirt turns to mud)
const SINK0 = [0.07, 0.025, 0, 0.14, 0.03, 0, 0.03];
const DIG = [0.012, 0.004, 0, 0.014, 0.004, 0, 0.006];
const BULL = [1, 0.6, 0, 1.15, 0.7, 0, 0.8];
const WET_SINK = [0.75, 1.3, 1, 1.25, 1, 1, 1.6];
const SUSP_BANK = 0.35; // m above the water line that counts as wet riverbank
import { clamp, lerp } from './noise.js';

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
// Suspension tuning for a heavy, long-travel competition 4x4 (per corner). Garage settings scale
// spring, bump, rebound, bump stop and anti-roll around these.
export const SUSP = {
  spring: 16500,         // N/m at stock travel (≈1.1 Hz ride, ~1/3 sag)
  progressive: 0.9,      // spring rate rises up to +90% at full bump
  bumpDamp: 1900,        // N·s/m, compression (≈0.35 of critical)
  reboundDamp: 2600,     // N·s/m, extension (≈0.5 of critical: one small overshoot, and the wheel can still drop into dips)
  knee: 0.8,             // m/s: above this compression speed the bump valve blows off…
  digressive: 0.7,       // …to 70% of the low-speed rate (the hub mass and tyre take the sharp edge)
  bumpZone: 0.22,        // last 22% of travel is the hydraulic bump stop
  bumpStopForce: 40000,  // N spring at full compression of the bump stop (progressive, x²)
  bumpStopDamp: 16000,   // N·s/m damping inside the bump stop: it soaks up energy instead of springing it back
  bumpStopMax: 25000,    // N blow-off: the most the bump-stop damper can push, however fast the wheel hits
  overloadF: 82000,      // N strut force where the suspension starts to bend (gradual damage above this)
  overloadRate: 2.5,     // damage per second at the force cap
  maxRebound: 9000,      // N the rebound damper can pull the body down with
  unsprung: 55,          // kg per corner (axle share, hub, brakes) plus the tyre's own mass
  rimGap: 0.11,          // m of tyre squash before the rim hits
  tyreDamp: 6000,        // N·s/m carcass damping of a big low-pressure tyre: stops the wheel hopping and skipping
  reboundProg: 1.5,      // rebound damping rises up to +150% deep in the stroke (position-sensitive valving)
  maxTyreForce: 160000,  // N
  antiRoll: 3500,        // N/m of side-to-side compression difference
  stopDamageV: 3.5,      // m/s hub speed into the solid stop before it bends anything
  pinchV: 3,             // m/s wheel speed into rock with the tyre already squashed to the rim (pinch flat)
  wallDamageV: 7,        // m/s driving square into a ledge
  maxRise: 8,            // m/s fastest the contact can rise into the tyre
  wallThroughSpring: 1,  // share of a ledge push along the strut that goes through the spring (rest is rigid)
};
export const GEAR_RATIOS = [3.3, 2.15, 1.55, 1.15, 0.88];
export const CORNER_NAMES = ['front-left', 'front-right', 'rear-left', 'rear-right'];

// Damage state: 0 = perfect, 1 = wrecked (the truck never explodes; it just gets weak and wobbly).
// zones/scratches/dirt are cosmetic and drive the dents, scratches and mud on the model.
export function newDamage() {
  return { engine: 0, body: 0, susp: [0, 0, 0, 0], tire: [0, 0, 0, 0], wear: [0, 0, 0, 0], zones: { front: 0, rear: 0, left: 0, right: 0, roof: 0 }, scratches: 0, dirt: 0 };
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
      hubLocal: V(), contactPoint: V(), normal: V(0, 1, 0), lastTrack: V(), defl: 0, rollR: WHEEL_RADIUS, packed: 0, sink: 0, slipVel: 0, slipRatio: 0, J: 3,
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
      grip: 1.0, travel: 0.55, stiffness: 1.0, damping: 1, bump: 1, rebound: 1, bumpStop: 1, antiRoll: 1, maxForce: 90000, clearance: 0, diffFront: 0.35, diffRear: 0.35, split: 0.5,
      brake: 11000, brakeCooling: 1, steerMax: 0.6, rearSteer: 0, finalDrive: 9.5, mudGrip: 1, boostPower: 0.55,
      engine: ENGINES.sbc350, hp: 600, torqueAt: STOCK_CURVE.torqueAt, peakTorque: STOCK_CURVE.peakTorque, idle: 900, rpmLimit: 7200,
      throttleTau: 0.2, throttleExp: 1.15, cooling: 1, mass: 1450, tire: STOCK_TIRE, tireMult: STOCK_TIRE.mult, skim: 13,
      wheelR: STOCK_TIRE.r, wheelAccel: 1, tireDmgMul: 1, gears: GEAR_RATIOS, lowRangeOwned: false, durBody: 1, durSusp: 1,
    }, p);
    if (!this.p.lowRangeOwned) this.lowRange = false;
    this.mass = this.p.mass;
    const w = 2.0, h = 1.3, l = 4.4, m = this.mass;
    this.inertia = new THREE.Vector3((m / 12) * (h * h + l * l) * 1.1, (m / 12) * (w * w + l * l) * 1.1, (m / 12) * (w * w + h * h) * 1.25);
  }

  reset(x, z, heading, lift = 1.5) {
    let h = -1e9;
    // ground under the centre and the four wheels, turned to the heading (an unrotated box can reach
    // up a nearby wall and drop the truck from metres up)
    const c = Math.cos(heading), sn = Math.sin(heading);
    for (const [ox, oz] of [[0, 0], [1, 1.6], [-1, 1.6], [1, -1.6], [-1, -1.6]]) h = Math.max(h, groundHeight(x + ox * c + oz * sn, z - ox * sn + oz * c));
    this.pos.set(x, Math.max(h, WATER) + 1.2 + lift, z);
    this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), heading);
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    this.rpm = 900; this.gear = 1; this.reverse = false; this.steer = 0;
    for (const w of this.wheels) { w.comp = w.prevComp = 0; w.compVel = 0; w.pen = undefined; w.contact = false; w.spinVel = 0; w.sink = 0; w.packed = 0; w.lastBest = null; w.lastTrack.set(1e9, 0, 0); }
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
    if (part === 'susp' || part === 'tire') {
      const before = d[part][idx];
      d[part][idx] = clamp(before + amount, 0, 1); value = d[part][idx];
      if (part === 'tire' && before < 0.55 && value >= 0.55) this.events.push({ type: 'puncture', idx }); // carcass cut: losing air
    }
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
    const R = p.wheelR, tp = p.tire;
    let grounded = 0;
    for (const w of this.wheels) if (w.contact) grounded++;
    const ratio = (this.reverse ? 3.0 : p.gears[this.gear - 1]) * p.finalDrive * (this.lowRange ? 2.6 : 1);
    // engine speed follows the driven wheels; below the converter's stall speed the converter slips
    const shF = p.split, shR = 1 - p.split, W = this.wheels;
    const wDrive = shF * (W[0].spinVel + W[1].spinVel) * 0.5 + shR * (W[2].spinVel + W[3].spinVel) * 0.5;
    const wheelRpm = (Math.abs(wDrive) * ratio * 60) / (2 * Math.PI);
    const stall = p.idle + thrEff * (p.rpmLimit * 0.5 - p.idle);
    const targetRpm = this.engineOn ? clamp(Math.max(wheelRpm, stall, p.idle), p.idle * 0.95, p.rpmLimit + 120) : 0;
    this.rpm = lerp(this.rpm, targetRpm, 1 - Math.exp(-dt * (targetRpm > this.rpm ? 14 : 8)));
    const coupled = this.shiftTimer > 0 ? 0 : clamp(wheelRpm / Math.max(1, stall * 0.9), 0, 1); // converter lock-up
    // The automatic shifts on output-shaft speed, i.e. the driven wheels, so a tyre spinning on the
    // limiter gets an upshift (less torque, less spin). While the truck is barely moving (a steep,
    // slippery climb) it holds the low gear instead of hunting.
    const groundRpm = ((Math.abs(vF) / R) * ratio * 60) / (2 * Math.PI);
    const shaftRpm = Math.max(groundRpm, wheelRpm);
    this.sinceShift = (this.sinceShift || 0) + dt;
    if (this.shiftTimer > 0) this.shiftTimer -= dt;
    else if (!this.reverse && grounded >= 2 && this.sinceShift > 0.55) {
      const moving = groundRpm > p.rpmLimit * 0.3; // spinning in place only shifts into 2nd
      const climbing = az.y > 0.35; // nose >20° up: shift on true ground speed (hold the gear; drop one when slowing)
      if ((climbing ? groundRpm > p.rpmLimit - 250 : shaftRpm > p.rpmLimit - 250 && (moving || this.gear < 2)) && this.gear < 5) { this.gear++; this.shiftTimer = 0.28; this.sinceShift = 0; this.events.push({ type: 'shift', up: true }); }
      else if ((climbing ? groundRpm : shaftRpm) < p.rpmLimit * 0.36 && this.gear > 1 && this.sinceShift > 0.9) { this.gear--; this.shiftTimer = 0.18; this.sinceShift = 0; this.events.push({ type: 'shift', up: false }); }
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
    // torque at the wheels (N·m, all four together)
    let driveT = torque * ratio * 0.9 * thrEff * power * (boosting ? 1 + p.boostPower : 1) * p.wheelAccel;
    if (this.shiftTimer > 0) driveT *= 0.25;
    if (this.reverse) driveT = -driveT;
    // engine braking when you lift off
    if (thrEff < 0.05 && this.engineOn && Math.abs(vF) > 2 && brake === 0) driveT -= Math.sign(wDrive) * 0.12 * p.peakTorque * (this.rpm / p.rpmLimit) * ratio * 0.9 * coupled;
    // brakes heat up and fade; better cooling keeps them working
    this.brakeTemp += (brake * Math.abs(vF) * 14 - 0.05 * p.brakeCooling * (this.brakeTemp - 40) * (0.5 + Math.min(1, Math.abs(vF) / 15))) * dt;
    this.brakeFade = 1 - clamp((this.brakeTemp - 450) / 400, 0, 0.45);
    this.throttle = thrEff; this.brakeIn = brake;

    // ---- wheels, pass 1: contact, suspension and normal forces ----
    // lift / ride height raise the body above the axles (mount point higher up the strut = body higher)
    const L = p.travel, mountY = 0.08 + COG_DROP - p.clearance; // (4 cm up: makes up for the tyre now squashing under load)
    const k = SUSP.spring * p.stiffness * (0.55 / L) ** 0.35 * (this.mass / 1450);
    const cBump = SUSP.bumpDamp * Math.sqrt(p.stiffness) * p.bump, cReb = SUSP.reboundDamp * Math.sqrt(p.stiffness) * p.rebound;
    const kT = tp.kTyre, mU = SUSP.unsprung + tp.massKg; // tyre vertical stiffness, unsprung mass per corner
    const mount = V(), hubExt = V(), fw = V(), sp = V(), n = V(), cp = V(), r = V(), vc = V(), force = V(), tq = V();
    const awx = V(), cn = V(), wn = V(), bestP = V(), wallP = V(), hubW = V(), rad = V(), cnW = V();
    const Fref = (m * G) / 4;
    this.splash = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const g = w.g || (w.g = { on: false, f: V(), l: V(), n: V(), r: V(), wall: false, wf: V(), wn: V(), wr: V() });
      w.steer = w.front ? this.steer : rearSteer;
      const cs = Math.cos(w.steer), sn = Math.sin(w.steer);
      fw.copy(az).multiplyScalar(cs).addScaledVector(ax, sn);
      // a damaged corner sags, loses travel and goes soft; a damaged tyre is partly deflated
      const sd = this.dmg.susp[i], td = this.dmg.tire[i];
      // (the tyre's own squash under load is simulated below as the tyre spring)
      const Lw = L * (1 - 0.3 * sd), mY = mountY + 0.3 * sd, Rw = R * (1 - 0.07 * td - (td >= 0.55 ? 0.08 : 0)); // punctured = running nearly flat
      w.rollR = Rw - (w.defl || 0) * 0.4; // effective rolling radius
      // a damaged corner gets gradually softer and loses damping; it never detaches
      const kw = k * (1 - 0.45 * sd), cBw = cBump * (1 - 0.5 * sd), cRw = cReb * (1 - 0.5 * sd);
      mount.set(w.x, mY, w.z).applyQuaternion(q).add(this.pos);
      hubExt.copy(mount).addScaledVector(ay, -Lw);
      // tyre = ring of contact points around the lower half of the wheel, across its width.
      // Points touching ground the strut can push against drive the suspension; points touching
      // a steep face (rock side, ledge) push the tyre back and let its grip climb the face.
      awx.copy(ax).multiplyScalar(cs).addScaledVector(az, -sn);
      let bestC = 0, bsurf = 0, wallD = 0, wallSurf = 0;
      for (let s = 0; s < TYRE.length; s++) {
        const ang = TYRE[s][0], wo = TYRE[s][1] * tp.width;
        sp.copy(hubExt).addScaledVector(fw, Math.sin(ang) * Rw).addScaledVector(ay, -Math.cos(ang) * Rw).addScaledVector(awx, wo);
        const d = contactQuery(sp.x, sp.y, sp.z, cn, w.sink, this.skimming);
        if (d <= 0) continue;
        const dot = ay.x * cn.x + ay.y * cn.y + ay.z * cn.z;
        // a round tyre on a rock's side is pushed toward its own centre: the wall push uses the rock
        // normal blended with the tyre radius, so an edge lifts the wheel (through the spring)
        // instead of snagging it. Classification and lift still use the rock's true surface.
        cnW.copy(cn);
        if (getContactRock()) { rad.subVectors(hubExt, sp).normalize(); cnW.add(rad).normalize(); }
        // points phase from "wall" (pushes the tyre back) to "ground" (lifts the strut) gradually, so
        // a point turning past the threshold can't make the strut jump
        const wg = clamp((dot - 0.3) / 0.25, 0, 1);
        if (wg > 0) {
          const need = (d / Math.max(dot, 0.7)) * wg * wg * (3 - 2 * wg); // depth/slope overstates the lift on rounded rock, so cap it
          if (need > bestC) { bestC = need; bsurf = getContactSurface(); n.set(cn.x, cn.y, cn.z); bestP.copy(sp); }
        }
        if (wg < 1 && d * (1 - wg) > wallD) { wallD = d * (1 - wg); wallSurf = getContactSurface(); wn.copy(cnW); wallP.copy(sp); }
      }
      const wasContact = w.contact;
      w.prevComp = w.comp;
      const hubLocalY = (c) => mY - Lw + c;
      // ---- suspension: the hub is a real (unsprung) mass on the strut. The tyre is a stiff spring
      // between hub and ground; the coil-over and bump stop sit between hub and body. A tyre meeting a
      // rock edge squashes the tyre and accelerates the hub, so the body only feels the spring and
      // damper, never the raw contact spike.
      // the ground can't come up into the tyre faster than a hard landing (8 m/s); a geometric jump
      // (a sample point entering a rock) is spread over a few steps instead of one huge spike
      if (w.lastBest != null && bestC > w.lastBest + SUSP.maxRise * dt) bestC = w.lastBest + SUSP.maxRise * dt;
      const rise = w.lastBest == null ? 0 : clamp((bestC - w.lastBest) / dt, -SUSP.maxRise, SUSP.maxRise); // ground moving into the tyre
      w.lastBest = bestC;
      // tyre pressed against a steep face: its push is computed first so the part along the strut can
      // go through the hub and spring (only the part across the strut hits the chassis directly)
      let Fw = 0, wallAx = 0, wallVn = 0;
      if (wallD > 0) {
        g.wr.subVectors(wallP, this.pos);
        vc.copy(this.angVel).cross(g.wr).add(this.vel);
        wallVn = vc.dot(wn);
        Fw = clamp(65000 * Math.min(wallD, 0.4) - 7000 * Math.min(wallVn, 0), 0, 70000);
        wallAx = Fw * Math.max(0, wn.dot(ay)) * SUSP.wallThroughSpring;
      }
      let c = w.comp, cv = w.compVel || 0, tyreF = 0, stopV = 0;
      const ayn = Math.max(ay.dot(n), 0.35);
      const bz = SUSP.bumpZone * Lw, kBS = (SUSP.bumpStopForce * p.bumpStop) / bz;
      const sub = 3, h = dt / sub;
      for (let k2 = 0; k2 < sub; k2++) {
        const pen = bestC - c;
        tyreF = pen > 0 ? clamp(kT * pen + kT * 40 * Math.max(0, pen - SUSP.rimGap) ** 2 + SUSP.tyreDamp * (rise - cv), 0, SUSP.maxTyreForce) : 0;
        const spring = kw * c * (1 + SUSP.progressive * (c / Lw) ** 2);           // progressive coil
        const x = c - (Lw - bz), bump = x > 0 ? kBS * x * x / bz : 0;             // hydraulic bump stop
        // bump damping is digressive (soft on sharp hits), rebound linear (stops the bounce)
        let cLin, cOff = 0;
        if (cv > 0) { cLin = cv > SUSP.knee ? cBw * SUSP.digressive : cBw; if (cv > SUSP.knee) cOff = cBw * (1 - SUSP.digressive) * SUSP.knee; }
        else cLin = cRw * (1 + SUSP.reboundProg * (c / Lw) ** 2);
        if (x > 0 && cv > 0) { // bump-stop damping, valved so it can't exceed its blow-off force
          const cb = SUSP.bumpStopDamp * p.bumpStop * (x / bz);
          if (cb * cv < SUSP.bumpStopMax) cLin += cb; else cOff += SUSP.bumpStopMax;
        }
        cv = (cv * mU + h * (tyreF * ayn + wallAx - spring - bump - cOff)) / (mU + h * cLin); // implicit damping
        c += cv * h;
        if (c < 0) { c = 0; if (cv < 0) cv = 0; }                                   // full droop (limit strap)
        if (c > Lw) { stopV = Math.max(stopV, cv); c = Lw; if (cv > 0) cv = 0; }   // solid on the bump stop
      }
      const pen = bestC - c;
      w.comp = c; w.compVel = cv; w.pen = pen; const dbg = w.dbg || (w.dbg = {}); dbg.prevBest = dbg.bestC ?? bestC; dbg.bestC = bestC; dbg.tyreF = tyreF; dbg.stopV = stopV; // for tests / HUD
      const x = c - (Lw - bz), bumpF = x > 0 ? kBS * x * x / bz : 0;
      let Fs = kw * c * (1 + SUSP.progressive * (c / Lw) ** 2) + bumpF
        + (cv > 0 ? (cv > SUSP.knee ? cBw * (SUSP.knee + SUSP.digressive * (cv - SUSP.knee)) : cBw * cv) + (x > 0 ? Math.min(SUSP.bumpStopDamp * p.bumpStop * (x / bz) * cv, SUSP.bumpStopMax) : 0) : cRw * (1 + SUSP.reboundProg * (c / Lw) ** 2) * cv);
      if (c >= Lw - 1e-4 && tyreF * ayn + wallAx > Fs) Fs = tyreF * ayn + wallAx;  // fully compressed: the strut is a solid link
      // overload: beyond what the coil-over and bump stop are built for, bending starts — gradually,
      // in proportion to how far past the limit and for how long (a big drop, not a rock crawl)
      if (Fs > SUSP.overloadF) w.overload = (w.overload || 0) + ((Math.min(Fs, p.maxForce) - SUSP.overloadF) / (p.maxForce - SUSP.overloadF)) ** 2 * SUSP.overloadRate * dt;
      if (w.overload > 0.004 && Fs < SUSP.overloadF) { this.hurt('susp', i, w.overload); w.overload = 0; }
      Fs = clamp(Fs, -SUSP.maxRebound, p.maxForce);
      w.Fs = Fs;
      w.defl = clamp(pen, 0, SUSP.rimGap);
      w.bumpCd = (w.bumpCd || 0) - dt; w.hitCd = (w.hitCd || 0) - dt;
      if (cv > 2.5 && w.bumpCd <= 0 && wasContact) { this.events.push({ type: 'bump', strength: cv * 1.4 }); w.bumpCd = 0.25; }
      g.on = pen > 0 && tyreF > 0; g.wall = wallD > 0;
      w.contact = g.on || wallD > 0;
      w.hubLocal.set(w.x, hubLocalY(c), w.z);
      // the strut always pushes the body (even with the tyre in the air the rebound damper pulls)
      r.set(w.x, hubLocalY(c), w.z).applyQuaternion(q);
      force.copy(ay).multiplyScalar(Fs);
      F.add(force); tq.crossVectors(r, force); T.add(tq);
      if (g.on) {
        const Fn = tyreF;
        w.load = Fn;
        w.surf = bsurf;
        w.normal.copy(n);
        hubW.set(w.x, hubLocalY(c), w.z).applyQuaternion(q).add(this.pos);
        w.contactPoint.copy(bestP).addScaledVector(ay, c);
        cp.copy(w.contactPoint).lerp(hubW, 0.3); // slightly raised application point keeps it stable
        g.r.subVectors(cp, this.pos);
        vc.copy(this.angVel).cross(g.r).add(this.vel);
        g.f.copy(fw).addScaledVector(n, -fw.dot(n)).normalize();
        g.l.crossVectors(n, g.f).normalize();
        g.n.copy(n);
        g.vf = vc.dot(g.f); g.vl = vc.dot(g.l);
        const sprop = SURF_PROPS[bsurf];
        // Damage only from impacts beyond what the suspension can absorb: the hub slamming into the
        // solid stop, or the tyre squashed to the rim on rock. One hit per corner per 0.4 s.
        if (stopV > SUSP.stopDamageV && w.hitCd <= 0) { this.hurt('susp', i, impactDamage(stopV, SUSP.stopDamageV) * 0.8); w.hitCd = 0.4; }
        const vImp = -vc.dot(n); // real speed of the wheel into the rock
        if (bsurf === SURF.ROCK && pen > SUSP.rimGap && vImp > SUSP.pinchV && w.hitCd <= 0) { this.hurt('tire', i, impactDamage(vImp, SUSP.pinchV) * 0.8 * tp.pinch); w.hitCd = 0.4; }
        // mud packs into the tread when the tyre turns slowly; fast wheelspin flings it out
        const wheelSurf = Math.abs(w.spinVel * R);
        if (bsurf === SURF.MUD) w.packed = clamp((w.packed || 0) + dt * ((1 - tp.clean) * 0.5 - clamp(wheelSurf - 4, 0, 12) * 0.05 * tp.clean), 0, 1);
        else w.packed = Math.max(0, (w.packed || 0) - dt * 0.4);
        const wear = this.dmg.wear ? this.dmg.wear[i] : 0;
        const loose = LOOSE[bsurf];
        const loadSens = clamp((Fn / Fref) ** -0.08, 0.8, 1.15); // tyres lose a little grip per kg as load rises
        // wet where it rains, and right at the water's edge (riverbanks, splashed rocks)
        const bankH = baseHeight(cp.x, cp.z) - WATER, wetHere = this.wet || bankH < SUSP_BANK;
        const mu = sprop.mu * p.grip * (tp.mult[bsurf] ?? 1) * (wetHere ? sprop.wet : 1) * (1 - 0.4 * td)
          * (1 - 0.25 * w.packed) * (1 - wear * (0.1 + 0.2 * loose));
        g.Fmax = mu * Fn * loadSens;
        g.kp = tp.kp[bsurf]; g.slide = tp.slide[bsurf] * (1 - 0.2 * wear * loose); g.lat = tp.lat[bsurf];
        g.Fn = Fn; g.surf = bsurf; g.td = td;
        w.gripMax = g.Fmax;
        // sinkage: the tyre settles into soft ground by its load and footprint, digs deeper when it
        // spins without moving, and climbs back out as it rolls forward. Packed ruts carry it better.
        if (RUT_MAX[bsurf] > 0) {
          const wetF = (wetHere ? WET_SINK[bsurf] : 1) * (bankH < SUSP_BANK && bankH > -0.3 ? 1.5 : 1); // waterlogged banks are soft
          const s0 = SINK0[bsurf] * (Fn / Fref) ** 0.8 / tp.flot * (1 - 0.6 * rutCompaction(cp.x, cp.z)) * wetF / (1 + Math.abs(g.vf) / 7); // at speed it rides up on the surface
          const slipV = Math.abs(w.spinVel * w.rollR - g.vf);
          w.sink += Math.min(slipV, 6) * dt * DIG[bsurf] * tp.dig * wetF * clamp(1 - Math.abs(g.vf) / 8, 0, 1); // faster spin throws soil away rather than digging faster
          w.sink += (s0 - w.sink) * dt * (w.sink > s0 ? 0.3 + Math.abs(g.vf) * 0.8 : 6);
          w.sink = clamp(w.sink, 0, RUT_MAX[bsurf]); // down to the firm layer underneath
          pressRut(cp.x, cp.z, 0.3 * tp.width, w.sink * 0.8, bsurf, Math.min(0.2, Math.abs(g.vf) * dt * 0.4));
          // rut walls push the tyre sideways toward the rut's centre: ruts pull the truck along their line
          const rs = rutSlope(cp.x, cp.z);
          g.rutLat = (rs.x * g.l.x + rs.z * g.l.z) * Fn;
        } else { w.sink = Math.max(0, w.sink - dt * 2); g.rutLat = 0; }
        g.bull = BULL[bsurf] * Math.min(0.2, w.sink / (2 * R));
        // the part of the ground force across the strut goes straight into the chassis (arms are rigid)
        force.copy(n).multiplyScalar(Fn).addScaledVector(ay, -Fn * ay.dot(n));
        F.add(force); tq.crossVectors(g.r, force); T.add(tq);
        w.inWater = baseHeight(cp.x, cp.z) < WATER && !this.skimming;
        if (!wasContact && vc.y < -6) this.events.push({ type: 'land', strength: -vc.y });
      } else {
        w.load = 0; w.gripMax = 0; w.sink = Math.max(0, w.sink - dt * 0.5);
        w.inWater = false;
      }
      if (g.wall) {
        // push back off the face, and let tyre grip drive it up the face
        const vn = wallVn;
        vc.copy(this.angVel).cross(g.wr).add(this.vel);
        g.wf.copy(fw).addScaledVector(wn, -fw.dot(wn));
        if (g.wf.lengthSq() > 1e-4) g.wf.normalize(); else g.wf.copy(ay);
        g.wn.copy(wn);
        const sprop = SURF_PROPS[wallSurf];
        g.wFmax = sprop.mu * p.grip * (tp.mult[wallSurf] ?? 1) * (this.wet || wallP.y < WATER + SUSP_BANK ? sprop.wet : 1) * Fw;
        g.wkp = tp.kp[wallSurf]; g.wslide = tp.slide[wallSurf];
        g.wvf = vc.dot(g.wf);
        force.copy(wn).multiplyScalar(Fw).addScaledVector(ay, -wallAx); // the along-strut part went through the spring
        F.add(force); tq.crossVectors(g.wr, force); T.add(tq);
        if (!w.wallHit && vn < -SUSP.wallDamageV && w.hitCd <= 0) { // driving square into a ledge
          this.hurt('tire', i, impactDamage(-vn, SUSP.wallDamageV) * 0.6 * (wallSurf === SURF.ROCK ? tp.pinch : 1));
          this.hurt('susp', i, impactDamage(-vn, SUSP.wallDamageV) * 0.5);
          this.events.push({ type: 'bump', strength: -vn });
          w.hitCd = 0.4;
        }
        if (!w.surf && !g.on) w.surf = wallSurf;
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
    }

    // ---- wheels, pass 2: spin each wheel (semi-implicit), then couple them through the diffs ----
    // Each wheel: J·dω/dt = drive torque − tyre force × radius − brake. The tyre force is linearised
    // around the current slip so stiff tyres stay stable at 120 Hz.
    const Ieng = 0.22; // engine inertia seen through the gearbox (the converter softens the coupling)
    const den = (v) => Math.max(Math.abs(v), 1.2);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i], g = w.g, Rr = w.rollR;
      const share = w.front ? shF * 0.5 : shR * 0.5;
      const J = tp.J + Ieng * ratio * ratio * share * coupled;
      let Tn = driveT * share - w.spinVel * 0.4; // bearing / diff drag
      let kw = 0;
      if (g.on) {
        const kappa = (w.spinVel * Rr - g.vf) / den(g.vf);
        Tn -= Rr * g.Fmax * slipCurve(kappa, g.kp, g.slide);
        kw += g.Fmax * Math.max(0, slipSlope(kappa, g.kp, g.slide)) * Rr * Rr / den(g.vf);
        Tn -= Rr * Math.sign(w.spinVel) * Math.min(1, Math.abs(w.spinVel) * 2) * (SURF_PROPS[g.surf].roll * (tp.roll[g.surf] ?? 1) + 0.07 * g.td) * g.Fn; // rolling resistance (a damaged tyre drags)
      }
      if (g.wall) {
        const kappa = (w.spinVel * Rr - g.wvf) / den(g.wvf);
        Tn -= Rr * g.wFmax * slipCurve(kappa, g.wkp, g.wslide);
        kw += g.wFmax * Math.max(0, slipSlope(kappa, g.wkp, g.wslide)) * Rr * Rr / den(g.wvf);
      }
      const Jeff = J + dt * kw;
      let om = w.spinVel + (dt * Tn) / Jeff;
      // brakes clamp the wheel toward standstill but never spin it backwards
      const bT = (brake * p.brake * this.brakeFade * (w.front ? 0.3 : 0.2) + (handbrake && !w.front ? 9000 : 0)) * Rr;
      const dOm = (dt * bT) / Jeff;
      om = Math.abs(om) <= dOm ? 0 : om - Math.sign(om) * dOm;
      w.spinVel = clamp(om, -120, 120);
      w.J = J;
    }
    // differentials: a locker forces both wheels on an axle to turn together, an LSD pulls them together.
    // The transfer case is locked in 4WD, so the front and rear axles also turn together.
    const couple = (a, b, frac) => {
      if (frac <= 0) return;
      const avgO = (a.J * a.spinVel + b.J * b.spinVel) / (a.J + b.J);
      a.spinVel += (avgO - a.spinVel) * frac; b.spinVel += (avgO - b.spinVel) * frac;
    };
    const lockFrac = (lock) => (lock >= 0.99 ? 1 : 1 - Math.exp(-dt * lock * 18));
    couple(W[0], W[1], shF > 0 ? lockFrac(p.diffFront) : 0);
    couple(W[2], W[3], lockFrac(p.diffRear));
    if (shF > 0) {
      const fJ = W[0].J + W[1].J, rJ = W[2].J + W[3].J;
      const fO = (W[0].J * W[0].spinVel + W[1].J * W[1].spinVel) / fJ, rO = (W[2].J * W[2].spinVel + W[3].J * W[3].spinVel) / rJ;
      const avgO = (fJ * fO + rJ * rO) / (fJ + rJ);
      for (const w of W) w.spinVel += (avgO - (w.front ? fO : rO));
    }

    // ---- wheels, pass 3: tyre forces from the new wheel speeds ----
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i], g = w.g, Rr = w.rollR;
      w.slipVel = 0; w.slipRatio = 0;
      if (g.on) {
        const s = w.spinVel * Rr - g.vf, kappa = s / den(g.vf);
        let Fx = g.Fmax * slipCurve(kappa, g.kp, g.slide);
        // lateral: what the friction circle leaves after the longitudinal force (spinning tyres slide sideways)
        const cap = g.Fmax * Math.max(1, g.slide) * 1.05;
        const latCap = Math.max(Math.sqrt(Math.max(0, cap * cap - Fx * Fx)), 0.25 * g.Fmax) * g.lat;
        const vSat = 0.42 + 0.075 * Math.abs(g.vf);
        let Flat = -latCap * clamp(g.vl / vSat, -1, 1);
        if (handbrake && !w.front) Flat *= 0.45;
        // rolling resistance and the drag of a damaged tyre act at the contact patch
        Fx -= clamp(g.vf / 0.5, -1, 1) * (SURF_PROPS[g.surf].roll * (tp.roll[g.surf] ?? 1) + 0.07 * g.td) * g.Fn * (Math.abs(w.spinVel) < 0.5 ? 1 : 0);
        // bulldozing: soil heaped in front of a sunken tyre holds the truck back (this is what bogs it down)
        Fx -= clamp(g.vf / 0.3, -1, 1) * g.bull * g.Fn;
        Flat += g.rutLat || 0; // geometric push from rut walls (not limited by tyre grip)
        w.Fx = Fx; w.Flat = Flat;
        force.copy(g.f).multiplyScalar(Fx).addScaledVector(g.l, Flat);
        F.add(force); tq.crossVectors(g.r, force); T.add(tq);
        w.slipVel = s; w.slipRatio = kappa;
        // wear: rubber scrubbed off by slip energy; rock and gravel eat tyres fastest
        if (this.dmg.wear && Math.abs(s) > 0.3) this.dmg.wear[i] = Math.min(1, this.dmg.wear[i] + Math.abs(s * Fx) * dt * 1e-7 * tp.wearRate * WEAR_RATE[g.surf]);
        w.wheelspin = clamp((Math.abs(kappa) - g.kp) / (g.kp * 4), 0, 1);
        w.slip = lerp(w.slip, clamp(Math.abs(s) / 6 + Math.abs(g.vl) / 6, 0, 1), 0.2);
      } else { w.slip = lerp(w.slip, 0, 0.2); w.wheelspin = 0; }
      if (g.wall) {
        const kappa = (w.spinVel * Rr - g.wvf) / den(g.wvf);
        const Fx = g.wFmax * slipCurve(kappa, g.wkp, g.wslide);
        force.copy(g.wf).multiplyScalar(Fx);
        F.add(force); tq.crossVectors(g.wr, force); T.add(tq);
      }
      w.spin += w.spinVel * dt;
    }

    // anti-roll bars (soft: torfæra trucks need the axle to articulate)
    for (const [a, b] of [[0, 1], [2, 3]]) {
      const wa = this.wheels[a], wb = this.wheels[b];
      if (wa.contact && wb.contact) {
        const d = (wa.comp - wb.comp) * SUSP.antiRoll * p.antiRoll; // soft, so each wheel can still drop into holes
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
    this.time = (this.time || 0) + dt;
    this.zoneAt = this.zoneAt || {};
    for (const zone in zoneHits) {
      // one hit per body zone per 0.4 s: points flickering on and off a rock aren't new impacts
      if (this.time - (this.zoneAt[zone] ?? -1) < 0.4) continue;
      this.zoneAt[zone] = this.time;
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
  setDamage(d) { this.dmg = d ? JSON.parse(JSON.stringify({ ...newDamage(), ...d })) : newDamage(); if (!Array.isArray(this.dmg.wear)) this.dmg.wear = [0, 0, 0, 0]; }
}
