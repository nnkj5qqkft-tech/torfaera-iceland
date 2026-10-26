// The two cars, their fixed engines, every purchasable part, the adjustable settings and
// cosmetics, and how a build turns into real physics parameters.
import { ENGINES, engineCurve } from './engines.js';
import { TIRES, tirePhysics, validSize, sizeOf, gameRadius, CUSTOM_DEFAULT } from './tires.js';

// ids are kept from older saves: 'austurbygg' = Tímaur, 'brynja' = Túttan
export const CAR_DEFS = {
  austurbygg: {
    name: 'TÍMAUR', team: 'Tímaur Racing', engine: 'sbc350', mass: 1450, steer: 1, img: 'assets/car.webp',
    desc: 'The green monster: planted, grippy and forgiving, with a screaming small-block.',
    look: { paint: '#4a5d27', accent: '#c8102e', rim: '#1b1d17', number: '', decals: true, flags: 'team', mud: 'auto' },
  },
  brynja: {
    name: 'TÚTTAN', team: 'Túttan Racing', engine: 'godzilla', mass: 1480, steer: 1.06, img: 'assets/car2.webp',
    desc: 'The pink #9: big-cube Godzilla torque, sharper steering, a little less forgiving.',
    look: { paint: '#ff2a96', accent: '#ff4fa8', rim: '#b9bcc0', number: '9', decals: true, flags: 'team', mud: 'auto' },
  },
};
export const CAR_IDS = Object.keys(CAR_DEFS);

// ---------- parts (levels) ----------
// names can depend on the engine (carb vs ECU); cost[i] buys level i+1
export const PARTS = {
  intake: { cat: 'engine', name: 'Intake', levels: (e) => e.induction === 'carb' ? ['Stock air cleaner', 'Cold-air intake', 'Tunnel-ram race intake'] : ['Stock intake', 'Cold-air intake', 'Ported intake + 95 mm throttle body'], cost: [1800, 4200], hp: [0, 0.03, 0.06] },
  exhaust: { cat: 'engine', name: 'Exhaust', levels: () => ['Stock headers', 'Long-tube headers', 'Open race headers'], cost: [1600, 3800], hp: [0, 0.035, 0.07] },
  tune: { cat: 'engine', name: 'Tuning', levels: (e) => e.induction === 'carb' ? ['Stock carb & distributor', 'Holley 850 + ignition curve', 'Race carb + MSD ignition'] : ['Stock ECU', 'ECU street tune', 'ECU race tune'], cost: [2000, 5000], hp: [0, 0.04, 0.09], rpm: [0, 200, 400] },
  throttle: { cat: 'engine', name: 'Throttle response', levels: () => ['Stock linkage', 'Quick-action throttle', 'Race throttle + lightweight flywheel'], cost: [900, 2200], tau: [0.22, 0.13, 0.06] },
  cooling: { cat: 'engine', name: 'Cooling', levels: () => ['Stock radiator', 'Aluminium radiator + fans', 'Race radiator + oil cooler'], cost: [1200, 3000], cool: [1, 1.4, 1.85] },
  shocks: { cat: 'suspension', name: 'Shocks', levels: () => ['Fixed shocks', 'Adjustable coilovers', 'Remote-reservoir race shocks'], cost: [1800, 4500] },
  travel: { cat: 'suspension', name: 'Suspension travel', levels: () => ['52 cm travel', '60 cm long-travel', '68 cm long-travel', '76 cm race travel'], cost: [1800, 3800, 6500], val: [0.52, 0.6, 0.68, 0.76] },
  lift: { cat: 'suspension', name: 'Ground clearance (lift)', levels: () => ['Stock height', '+8 cm lift', '+16 cm lift', '+25 cm lift'], cost: [1000, 2200, 4000], val: [0, 0.08, 0.16, 0.25] },
  steering: { cat: 'suspension', name: 'Steering', levels: () => ['Stock rack', 'Quick-ratio rack', 'Hydraulic 4-wheel steer', 'Race 4-wheel steer'], cost: [1200, 2600, 4800], lock: [0.58, 0.63, 0.68, 0.72], rear: [0, 0, 0.45, 0.65] },
  compound: { cat: 'tires', name: 'Tyre compound', levels: () => ['Standard rubber', 'Soft compound', 'Sticky competition', 'Ultra-soft torfæra'], cost: [1500, 3000, 5000], val: [1, 1.05, 1.1, 1.15] },
  gearset: { cat: 'drivetrain', name: 'Gearbox', levels: () => ['Stock 5-speed', 'Close-ratio 5-speed'], cost: [2600] },
  lowrange: { cat: 'drivetrain', name: 'Transfer case', levels: () => ['Single range', 'Low-range transfer case (2.6:1)'], cost: [2200] },
  diffs: { cat: 'drivetrain', name: 'Differentials', levels: () => ['Limited-slip diffs', 'Rear locker', 'Front & rear lockers', 'Selectable air lockers'], cost: [1600, 3400, 6000] },
  brakes: { cat: 'brakes', name: 'Brakes', levels: () => ['Stock brakes', 'Big-bore calipers', '4-piston race brakes', 'Twin-caliper race brakes'], cost: [800, 1800, 3200], val: [11000, 13500, 16000, 19000] },
  brakeCooling: { cat: 'brakes', name: 'Brake cooling', levels: () => ['Stock rotors', 'Vented rotors', 'Ducted race cooling'], cost: [900, 2000], val: [1, 1.5, 2.1] },
  chassisArmor: { cat: 'brakes', name: 'Chassis protection', levels: () => ['Stock', 'Skid plates + bash bar', 'Full belly armour + cage gussets'], cost: [1400, 3200], val: [1, 0.7, 0.5] },
  suspArmor: { cat: 'brakes', name: 'Suspension protection', levels: () => ['Stock', 'Arm & shock guards', 'Forged arms + guards'], cost: [1200, 2800], val: [1, 0.7, 0.5] },
};

// ---------- choices (owned items you can switch between) ----------
export { TIRES } from './tires.js';
export const WHEELS = {
  beadlock: { name: 'Steel beadlock', price: 0, accel: 1, tireDmg: 0.8, desc: 'Heavy but tough.' },
  forged: { name: 'Forged alloy beadlock', price: 2400, accel: 1.05, tireDmg: 1, desc: 'Lighter: quicker to spin up.' },
  chrome: { name: 'Chrome classic', price: 900, accel: 0.98, tireDmg: 1, desc: 'Old-school shine, a bit heavy.' },
};
// generic sizes (game and custom tyres); real tyres list their own sizes in tires.js
export const SIZES = {
  38: { name: '38" tyres', price: 900, r: 0.76, desc: 'Lighter, quicker, less clearance.' },
  40: { name: '40" tyres', price: 0, r: 0.8, desc: 'Stock size.' },
  42: { name: '42" tyres', price: 3200, r: 0.84, desc: 'More clearance and climbing, heavier.' },
};
export const PAINTS = ['#4a5d27', '#2f3b1c', '#ff2a96', '#c8102e', '#02529c', '#f3c300', '#e8e8e8', '#151515', '#ff6a00', '#5a3d8a'];
export const PAINT_COST = 250;
export const GEAR_SETS = [[3.3, 2.15, 1.55, 1.15, 0.88], [3.0, 2.2, 1.68, 1.32, 1.05]];

// ---------- defaults, migration ----------
export function defaultBuild(carId) {
  const e = ENGINES[CAR_DEFS[carId].engine];
  return {
    parts: Object.fromEntries(Object.keys(PARTS).map((k) => [k, 0])),
    owned: { tire: ['mud'], wheel: ['beadlock'], size: [40] },
    cfg: {
      tire: 'mud', wheel: 'beadlock', size: 40, rpmLimit: e.redline, throttleMap: 0.5, rideHeight: 0, stiffness: 1, damping: 1,
      pressure: 0.5, customTire: { ...CUSTOM_DEFAULT }, bump: 1, rebound: 1, bumpStop: 1, antiRoll: 1, finalDrive: carId === 'brynja' ? 0.7 : 0.5, split: 0.5, rwd: false, lockF: true, lockR: true, lsd: 0.35,
    }, // the torquey, lower-revving Godzilla runs taller gearing
    look: { ...CAR_DEFS[carId].look },
  };
}

// settings back to factory; purchased parts stay installed and owned items stay owned
export function factorySettings(build, carId) {
  const d = defaultBuild(carId);
  return { ...build, cfg: { ...d.cfg, tire: build.cfg.tire, wheel: build.cfg.wheel, size: build.cfg.size, customTire: build.cfg.customTire || d.cfg.customTire }, look: d.look };
}

export function migrateBuilds(save) {
  if (save.builds && CAR_IDS.every((id) => save.builds[id])) {
    for (const id of CAR_IDS) { // fill in anything newer than the save
      const d = defaultBuild(id), b = save.builds[id];
      if (b.cfg && b.cfg.bump == null && b.cfg.damping != null) { b.cfg.bump = b.cfg.damping; b.cfg.rebound = b.cfg.damping; } // single damping → split
      b.parts = { ...d.parts, ...b.parts }; b.owned = { ...d.owned, ...b.owned }; b.cfg = { ...d.cfg, ...b.cfg }; b.look = { ...d.look, ...b.look };
      if (!TIRES[b.cfg.tire]) b.cfg.tire = 'mud';
      if (!validSize(b.cfg.tire, b.cfg.size)) b.cfg.size = TIRES[b.cfg.tire].defaultSize; // e.g. old paddle saves on a 40" size
    }
    return save.builds;
  }
  // older saves had one shared set of upgrades: give both cars the equivalent parts
  const u = save.upgrades || {}, t = save.tune || {};
  const builds = {};
  for (const id of CAR_IDS) {
    const b = defaultBuild(id), L = u.engine || 0;
    b.parts.intake = Math.min(2, L >= 3 ? 2 : L >= 1 ? 1 : 0);
    b.parts.exhaust = Math.min(2, L >= 4 ? 2 : L >= 2 ? 1 : 0);
    b.parts.tune = L >= 4 ? 1 : 0;
    b.parts.compound = Math.min(3, u.tires || 0);
    b.parts.travel = u.suspension || 0;
    b.parts.lift = u.clearance || 0;
    b.parts.diffs = u.diff || 0;
    b.parts.brakes = u.brakes || 0;
    b.parts.steering = u.steering || 0;
    b.parts.chassisArmor = b.parts.suspArmor = Math.min(2, u.durability || 0);
    if (t.grip != null) b.cfg.pressure = t.grip;
    if (t.gearing != null) b.cfg.finalDrive = t.gearing;
    builds[id] = b;
  }
  return builds;
}

// ---------- helpers ----------
export const engineOf = (carId) => ENGINES[CAR_DEFS[carId].engine];
export function buildHp(carId, b) {
  const e = engineOf(carId), p = b.parts;
  return Math.round(e.hp * (1 + PARTS.intake.hp[p.intake] + PARTS.exhaust.hp[p.exhaust] + PARTS.tune.hp[p.tune]));
}
export function rpmRange(carId, b) {
  const e = engineOf(carId);
  return [e.redline - 800, Math.min(e.maxSafe, e.redline + PARTS.tune.rpm[b.parts.tune])];
}
export function shockRange(b) { return [[1, 1], [0.75, 1.3], [0.65, 1.45]][b.parts.shocks]; }
export function diffLocks(b) {
  const lv = b.parts.diffs;
  if (lv === 3) return { front: b.cfg.lockF, rear: b.cfg.lockR, selectable: true };
  return { front: lv >= 2, rear: lv >= 1, selectable: false };
}

// ---------- tyre fit ----------
// Will the tyre clear the body at full bump? Bigger tyres need lift (game geometry: the stock body
// clears a 42" game-size tyre; every 10 cm of lift/ride height clears about 6 cm more radius).
export function tireFit(b) {
  const sz = sizeOf(b.cfg.tire, b.cfg.size, b.cfg.customTire), r = gameRadius(sz.odIn);
  const lift = PARTS.lift.val[b.parts.lift] + (b.cfg.rideHeight || 0);
  const room = 0.84 + 0.6 * lift;
  return { r, room, rubs: r > room + 1e-6, margin: room - r, lift };
}

// ---------- build -> physics ----------
export function buildParams(carId, b) {
  const def = CAR_DEFS[carId], e = ENGINES[def.engine], p = b.parts, c = b.cfg;
  const hp = buildHp(carId, b);
  const curve = engineCurve(e, hp);
  const [rLo, rHi] = rpmRange(carId, b);
  const [sLo, sHi] = shockRange(b);
  const wheel = WHEELS[c.wheel] || WHEELS.beadlock;
  const tireId = TIRES[c.tire] ? c.tire : 'mud';
  const tire = tirePhysics(tireId, validSize(tireId, c.size) ? c.size : TIRES[tireId].defaultSize, c.pressure, c.wheel, c.customTire);
  const locks = diffLocks(b);
  return {
    carId, engine: e, hp, torqueAt: curve.torqueAt, peakTorque: curve.peakTorque,
    idle: e.idle, rpmLimit: Math.min(rHi, Math.max(rLo, c.rpmLimit)),
    throttleTau: PARTS.throttle.tau[p.throttle], throttleExp: 1.6 - c.throttleMap * 0.9,
    cooling: PARTS.cooling.cool[p.cooling],
    mass: def.mass,
    grip: PARTS.compound.val[p.compound],
    tire, tireMult: tire.mult, skim: tire.skim,
    wheelR: tire.r, wheelAccel: 1, tireDmgMul: wheel.tireDmg,
    travel: PARTS.travel.val[p.travel],
    stiffness: Math.min(sHi, Math.max(sLo, c.stiffness)), damping: 1,
    // separate compression / rebound valving (older saves only had one damping value)
    bump: Math.min(sHi, Math.max(sLo, c.bump ?? c.damping)) * (p.shocks === 2 ? 1.1 : 1),
    rebound: Math.min(sHi, Math.max(sLo, c.rebound ?? c.damping)) * (p.shocks === 2 ? 1.1 : 1),
    bumpStop: c.bumpStop ?? 1, antiRoll: c.antiRoll ?? 1, maxForce: 90000,
    clearance: PARTS.lift.val[p.lift] + c.rideHeight,
    diffFront: locks.front ? 1 : c.lsd, diffRear: locks.rear ? 1 : c.lsd,
    split: c.rwd ? 0 : Math.min(0.6, Math.max(0.3, c.split)),
    gears: GEAR_SETS[p.gearset], finalDrive: 9.5 * (1.2 - c.finalDrive * 0.4), lowRangeOwned: p.lowrange > 0,
    brake: PARTS.brakes.val[p.brakes], brakeCooling: PARTS.brakeCooling.val[p.brakeCooling],
    steerMax: PARTS.steering.lock[p.steering] * def.steer * (tireFit(b).rubs ? 0.8 : 1), rearSteer: PARTS.steering.rear[p.steering], // a rubbing tyre limits lock
    durBody: PARTS.chassisArmor.val[p.chassisArmor], durSusp: PARTS.suspArmor.val[p.suspArmor],
    durability: 1, boostPower: 0.55,
  };
}
