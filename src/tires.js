// Competition tyre catalogue and the tyre model the physics uses.
// Rules for data: `spec` fields marked verified:true come from a manufacturer source (see
// research/tires.md). Everything else is a GAME ESTIMATE and is labelled as such in the garage.
// Nothing here claims that TÍMAUR or TÚTTAN actually runs any of these tyres.
import { SURF } from './world.js';

const LB = 0.4536, IN = 0.0254;
// The trucks are drawn and simulated with the stock 40" tyre at radius 0.8 m, so every tyre size
// is scaled by the same factor; relative differences between sizes are kept.
export const GAME_SCALE = 0.8 / ((40 * IN) / 2);
export const gameRadius = (odIn) => ((odIn * IN) / 2) * GAME_SCALE;

// surface order: SAND, MOSS, ROCK, MUD, GRAVEL, WATER, DIRT
const S = (sand, moss, rock, mud, gravel, water, dirt) => ({ [SURF.SAND]: sand, [SURF.MOSS]: moss, [SURF.ROCK]: rock, [SURF.MUD]: mud, [SURF.GRAVEL]: gravel, [SURF.WATER]: water, [SURF.DIRT]: dirt });
// how loose / deformable each surface is, and the slip ratio where grip peaks on it
export const LOOSE = S(1, 0.3, 0, 0.9, 0.6, 1, 0.4);
export const PEAK_SLIP = S(0.24, 0.12, 0.09, 0.22, 0.18, 0.32, 0.13);

// legality under the 2014 NEZ Formula Offroad rules (10.3.1 Modified, 10.3.2 Unlimited)
export const RULES_NOTE = 'Class legality shown is from the 2014 NEZ Formula Offroad rules (10.3.1 / 10.3.2). The current AKÍS torfæra code (classes: sérútbúnir, sérútbúnir götubílar, götubílar) puts tyre rules in separate technical rules that could not be checked, so they may differ.';

export const TIRES = {
  // ---------------- paddle tyres ----------------
  paddle: {
    name: 'Padla Trak', brand: 'Sand Tires Unlimited', kind: 'real', category: 'Paddle', tread: 'paddle', price: 2500,
    desc: 'Purpose-built sand paddle. Scoops black sand and water, weak sideways and on rock.',
    legal: { modified: 'Legal (named in 10.3.1)', unlimited: 'Legal' },
    defaultSize: '20.00',
    sizes: {
      '13.00-15': { label: '13.00-15', odIn: 30, listed: '30 x 30 x 16', paddles: 16, ply: 4, weightLb: 33, weightNote: '33 lb uncut / 22 lb comp #2', rim: '10–12"', psi: '8–10 psi', verified: true,
        est: { widthIn: 13, psiRange: [5, 14] }, price: 0 },
      '20.00': { label: '20.00', odIn: 32, listed: '31 x 31 x 21 (32+ inflated)', paddles: 18, ply: 4, weightLb: 51, weightNote: '51 lb uncut / 33 lb comp #2', rim: '15" wheel, 15–18" rim', psi: '8–10 psi', note: 'Listed for 450+ WHP', verified: true,
        est: { widthIn: 16, psiRange: [5, 14] }, price: 0 },
    },
    phys: { mult: S(1.35, 0.85, 0.7, 1.2, 1.1, 1.55, 0.92), slide: S(1.12, 0.55, 0.6, 0.95, 0.9, 1.2, 0.68), lat: S(0.72, 0.8, 0.75, 0.8, 0.8, 0.6, 0.8),
      kp: 1.5, roll: 1.05, skim: 9.5, clean: 0.9, wear: 1.2, dig: 0.75 },
  },
  multipaddle: {
    name: 'Multipaddle', brand: 'Unverified maker', kind: 'unverified', category: 'Paddle', tread: 'multipaddle', price: 2800,
    desc: 'Many-paddle competition tyre named in the class rules. No manufacturer spec sheet found, so every number shown is a game estimate.',
    legal: { modified: 'Legal (named in 10.3.1)', unlimited: 'Legal' },
    defaultSize: 'mp-est',
    sizes: {
      'mp-est': { label: 'Game-estimate size', odIn: 38, verified: false, est: { widthIn: 14, weightLb: 75, psiRange: [5, 16] }, price: 0 },
    },
    phys: { mult: S(1.28, 0.9, 0.78, 1.2, 1.1, 1.45, 0.98), slide: S(1.05, 0.6, 0.65, 0.92, 0.88, 1.12, 0.7), lat: S(0.8, 0.85, 0.8, 0.85, 0.85, 0.68, 0.85),
      kp: 1.35, roll: 1.04, skim: 10, clean: 0.85, wear: 1.1, dig: 0.8 },
  },
  // ---------------- mud tyres ----------------
  bogger: {
    name: 'Super Swamper TSL Bogger', brand: 'Interco', kind: 'real', category: 'Mud-terrain', tread: 'bogger', price: 3400,
    desc: 'Huge bias-ply TSL lugs. Digs and self-cleans in mud and wet sand; heavy, with modest rock grip.',
    legal: { modified: 'Only if DOT-approved (DOT status per size not verified here)', unlimited: 'Legal' },
    defaultSize: 'B-132', // the included size; bigger ones cost extra
    // all figures from the Interco Bogger spec table (intercotire.com/tire/bogger), 15" rim sizes
    sizes: {
      'B-132': { label: '38.5x15/15LT (B-132)', odIn: 38.4, widthIn: 15.1, treadWidthIn: 12.5, weightLb: 88, rim: '15" × 10–12" wide', ply: '6 PR / 4-ply', maxLoad: '3000 lb @ 45 psi', treadDepth: '29/32"', verified: true, est: { psiRange: [6, 25] }, price: 0 },
      'B-103': { label: '39.5x18/15LT (B-103)', odIn: 39.5, widthIn: 16.7, treadWidthIn: 15, weightLb: 112, rim: '15" × 12" wide', ply: '6 PR / 4-ply', maxLoad: '2750 lb @ 25 psi', treadDepth: '26/32"', verified: true, est: { psiRange: [6, 25] }, price: 1200 },
      'B-140': { label: '42.5x13.5/15 (B-140)', odIn: 42.5, widthIn: 13.5, treadWidthIn: 10.1, weightLb: 102, rim: '15" × 8.5–11" wide', ply: '6 PR / 4-ply', maxLoad: '3195 lb @ 30 psi', treadDepth: '30/32"', verified: true, est: { psiRange: [6, 25] }, price: 900 },
      'B-101': { label: '19.5/44-15LT (B-101)', odIn: 44.1, widthIn: 18.2, treadWidthIn: 15.3, weightLb: 143, rim: '15" × 12" wide', ply: '6 PR / 4-ply', maxLoad: '3000 lb @ 25 psi', treadDepth: '26/32"', verified: true, est: { psiRange: [6, 25] }, price: 2200 },
      'BOG-5417': { label: '54x19.5/17LT (BOG-5417)', odIn: 53.6, widthIn: 21.4, treadWidthIn: 16.6, weightLb: 199, rim: '17" × 12" wide', ply: '6 PR / 4-ply', maxLoad: '3640 lb @ 25 psi', treadDepth: '27/32"', verified: true, est: { psiRange: [6, 25] }, price: 5200 },
    },
    phys: { mult: S(1.08, 0.98, 0.92, 1.3, 1.02, 1.1, 1.08), slide: S(0.9, 0.58, 0.68, 0.85, 0.82, 0.95, 0.75), lat: S(0.95, 0.95, 0.92, 1, 0.98, 0.9, 1),
      kp: 1.15, roll: 1.12, skim: 12, clean: 0.85, wear: 0.9, dig: 0.9 },
  },
  mud: {
    name: 'Generic mud-terrain', brand: 'Game tyre (not a real product)', kind: 'generic', category: 'Mud-terrain', tread: 'mud', price: 0,
    desc: 'An all-round lugged tyre. Not modelled on any specific product.',
    legal: { modified: 'Only if DOT-approved', unlimited: 'Legal' },
    defaultSize: 40, generic: true,
    phys: { mult: S(1, 1, 0.96, 1.15, 1, 1, 1.05), slide: S(0.82, 0.6, 0.72, 0.72, 0.8, 0.85, 0.72), lat: S(0.95, 1, 1, 0.95, 1, 0.9, 1),
      kp: 1, roll: 1, skim: 13, clean: 0.6, wear: 1, dig: 1 },
  },
  // ---------------- custom (fictional) ----------------
  rock: {
    name: 'CUSTOM · Hraun Grip', brand: 'Custom (fictional)', kind: 'custom', category: 'Custom', tread: 'rock', price: 2200,
    desc: 'Made-up sticky siped compound for volcanic rock. Poor in mud. Not a real product.',
    legal: { modified: 'Not legal (not a listed paddle or DOT tyre)', unlimited: 'Legal if rubber, air-filled, no chains' },
    defaultSize: 40, generic: true,
    phys: { mult: S(0.9, 1.05, 1.3, 0.85, 1.05, 0.9, 1.1), slide: S(0.75, 0.65, 0.85, 0.55, 0.8, 0.8, 0.8), lat: S(1, 1.05, 1.1, 0.9, 1.05, 0.95, 1.05),
      kp: 0.9, roll: 0.95, skim: 14, clean: 0.4, wear: 1.6, dig: 1.3 },
  },
  at: {
    name: 'CUSTOM · Hraðbraut A/T', brand: 'Custom (fictional)', kind: 'custom', category: 'Custom', tread: 'at', price: 1500,
    desc: 'Made-up low-drag all-terrain for fast runs. Packs up in mud. Not a real product.',
    legal: { modified: 'Only if DOT-approved', unlimited: 'Legal' },
    defaultSize: 40, generic: true,
    phys: { mult: S(0.95, 1, 1.05, 0.8, 1, 0.95, 1), slide: S(0.78, 0.6, 0.78, 0.5, 0.8, 0.8, 0.75), lat: S(1.02, 1.05, 1.05, 0.9, 1.05, 0.95, 1.05),
      kp: 0.95, roll: 0.72, skim: 13.5, clean: 0.35, wear: 0.8, dig: 1.2 },
  },
  custom: {
    name: 'CUSTOM · Your own design', brand: 'Custom (fictional)', kind: 'custom', category: 'Custom', tread: 'paddle', price: 4000,
    desc: 'Design the tread yourself: paddle or lug, diameter, width, paddle count and height or lug depth. Not a real product; every number is a game value.',
    legal: { modified: 'Not legal (only Multipaddle and Padla Trak paddles are named)', unlimited: 'Legal if rubber, air-filled, no chains' },
    defaultSize: 'custom', custom: true,
  },
};

// ---- custom (fictional) tyre: geometry chosen in the garage, physics derived from it ----
export const CUSTOM_DEFAULT = { type: 'paddle', odIn: 38, widthIn: 14, paddles: 16, paddleIn: 1.25, lugDepth: 26 };
export const CUSTOM_LIMITS = { odIn: [32, 46], widthIn: [11, 20], paddles: [10, 30], paddleIn: [0.5, 2], lugDepth: [14, 32] };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
export function customSpec(c) {
  const out = { ...CUSTOM_DEFAULT, ...(c || {}) };
  for (const [k, [a, b]] of Object.entries(CUSTOM_LIMITS)) out[k] = Math.max(a, Math.min(b, +out[k] || CUSTOM_DEFAULT[k]));
  if (out.type !== 'lug') out.type = 'paddle';
  return out;
}
// size of a custom tyre (weight estimated from its volume; paddle tyres are thinner carcasses)
function customSize(c) {
  const sp = customSpec(c), paddle = sp.type === 'paddle';
  const weightLb = Math.round(0.00417 * sp.odIn * sp.odIn * sp.widthIn * (paddle ? 0.75 : 1) * (paddle ? 1 + (sp.paddleIn - 1.25) * 0.12 : 1 + (sp.lugDepth - 24) * 0.01));
  return { label: `${sp.odIn}x${sp.widthIn} ${paddle ? `${sp.paddles}-paddle, ${sp.paddleIn}" paddles` : `lug, ${sp.lugDepth}/32" deep`} (custom)`, odIn: sp.odIn, verified: false,
    est: { widthIn: sp.widthIn, weightLb, psiRange: paddle ? [4, 14] : [6, 22] }, price: 0 };
}
// how the geometry turns into grip: taller paddles bite deeper in sand and water but skate on rock and
// grass; more paddles are smoother and grip hard ground better; deeper lugs clear mud
function customPhys(c) {
  const sp = customSpec(c);
  if (sp.type === 'paddle') {
    const h = clamp01((sp.paddleIn - 0.5) / 1.5), n = clamp01((sp.paddles - 10) / 20);
    return { tread: 'paddle', phys: {
      mult: S(1.15 + 0.3 * h, 0.92 - 0.12 * h + 0.05 * n, 0.85 - 0.2 * h + 0.08 * n, 1.05 + 0.2 * h, 1.05 + 0.1 * h, 1.3 + 0.4 * h, 0.98 - 0.1 * h + 0.05 * n),
      slide: S(0.95 + 0.25 * h - 0.05 * n, 0.6, 0.62 + 0.05 * n, 0.8 + 0.15 * h, 0.85 + 0.1 * h, 1.05 + 0.2 * h, 0.7),
      lat: S(0.82 - 0.15 * h + 0.08 * n, 0.85 + 0.05 * n, 0.8 + 0.05 * n, 0.82, 0.82, 0.65 - 0.1 * h, 0.82 + 0.05 * n),
      kp: 1.3 + 0.4 * h, roll: 1 + 0.08 * h, skim: 10 - 1.5 * h, clean: 0.9, wear: 1 + 0.4 * h, dig: 0.65 + 0.15 * (1 - n) } };
  }
  const d = clamp01((sp.lugDepth - 14) / 18);
  return { tread: 'mud', phys: {
    mult: S(1 + 0.08 * d, 1 - 0.03 * d, 1 - 0.08 * d, 1.05 + 0.3 * d, 1 + 0.03 * d, 1 + 0.1 * d, 1.05),
    slide: S(0.82 + 0.08 * d, 0.6, 0.74 - 0.06 * d, 0.7 + 0.17 * d, 0.8, 0.85 + 0.1 * d, 0.73),
    lat: S(0.95, 1, 1 - 0.05 * d, 0.95, 1, 0.9, 1),
    kp: 1 + 0.15 * d, roll: 1 + 0.12 * d, skim: 13 - d, clean: 0.5 + 0.4 * d, wear: 1, dig: 1 - 0.1 * d } };
}
export const customTread = (c) => { const sp = customSpec(c); return { tread: sp.type === 'paddle' ? 'paddle' : 'mud', paddles: sp.paddles, paddleIn: sp.paddleIn, lugDepth: sp.lugDepth }; };

// generic sizes for the game and custom tyres (all game values)
export const GENERIC_SIZES = {
  38: { label: '38" (game size)', odIn: 38, verified: false, est: { widthIn: 13.5, weightLb: 80, psiRange: [6, 20] }, price: 900 },
  40: { label: '40" (game size)', odIn: 40, verified: false, est: { widthIn: 13.5, weightLb: 90, psiRange: [6, 20] }, price: 0 },
  42: { label: '42" (game size)', odIn: 42, verified: false, est: { widthIn: 14, weightLb: 100, psiRange: [6, 20] }, price: 3200 },
};

// `custom` = the build's custom-tyre geometry (only used when tireId is 'custom')
export const sizesOf = (tireId, custom) => (tireId === 'custom' ? { custom: customSize(custom) } : TIRES[tireId]?.generic ? GENERIC_SIZES : TIRES[tireId]?.sizes) || GENERIC_SIZES;
export function sizeOf(tireId, sizeKey, custom) {
  const all = sizesOf(tireId, custom);
  return all[sizeKey] || all[TIRES[tireId]?.defaultSize] || GENERIC_SIZES[40];
}
export const validSize = (tireId, sizeKey) => tireId === 'custom' ? sizeKey === 'custom' : sizeKey in sizesOf(tireId);
// a size value with real data first, then the estimate
export const sizeVal = (sz, k) => (sz[k] ?? sz.est?.[k]);
export const psiRange = (sz) => sz.est?.psiRange || [6, 20];
export const psiOf = (sz, pressure01) => { const [a, b] = psiRange(sz); return a + (b - a) * pressure01; };

// rim inertia (kg m²) by wheel style — game estimates
const RIM_J = { beadlock: 3.2, forged: 2.0, chrome: 2.6 };

// everything the physics needs for one tyre fitted at a pressure (0 = soft .. 1 = hard within its range)
export function tirePhysics(tireId, sizeKey, pressure01, wheelId, custom) {
  const t = TIRES[tireId] || TIRES.mud, sz = sizeOf(tireId, sizeKey, custom), ph = t.custom ? customPhys(custom).phys : t.phys;
  const low = 1 - pressure01;
  const r = gameRadius(sz.odIn), rReal = (sz.odIn * IN) / 2;
  const widthIn = sizeVal(sz, 'widthIn') || 13.5, massKg = (sizeVal(sz, 'weightLb') || 90) * LB;
  const width = widthIn / 13.5; // relative to a 13.5" section
  const mult = {}, slide = {}, lat = {}, kp = {}, roll = {};
  for (const s of Object.values(SURF)) {
    const loose = LOOSE[s];
    // lower pressure: bigger footprint (grip and flotation on loose ground), softer sidewall (sloppier sideways)
    // airing down wraps the tyre over rock edges (the crawler's trick); on loose ground it floats
    mult[s] = ph.mult[s] * (1 + 0.14 * low * loose + (s === SURF.ROCK ? 0.14 : 0.05) * low * (1 - loose)) * (1 + (width - 1) * 0.25 * loose);
    slide[s] = ph.slide[s];
    lat[s] = ph.lat[s] * (1 - 0.12 * low * (1 - loose * 0.5)) * (1 + (width - 1) * 0.1);
    kp[s] = PEAK_SLIP[s] * ph.kp * (1 + 0.5 * low);
    roll[s] = ph.roll * (loose > 0.5 ? 1 - 0.25 * low : 1 + (s === SURF.ROCK ? 0.2 : 0.6) * low);
  }
  return {
    id: tireId, size: sizeKey, r, odIn: sz.odIn, width, massKg, mult, slide, lat, kp, roll,
    skim: ph.skim * (1 - (width - 1) * 0.15), clean: ph.clean, wearRate: ph.wear, dig: ph.dig ?? 1,
    J: 0.7 * massKg * rReal * rReal + (RIM_J[wheelId] ?? 3), // wheel + tyre spin inertia
    kTyre: 70000 + 150000 * pressure01,                      // vertical carcass stiffness (N/m)
    pinch: 1 + 0.9 * low,                                     // rim-pinch / puncture risk on rock
    flot: width * (1 + 0.35 * low) * (sz.odIn / 40),         // footprint area relative to stock (stage 2 sinkage)
    psi: psiOf(sz, pressure01),
  };
}

// normalised longitudinal force vs slip ratio: rises to 1 at the peak slip kp, then falls (or, for
// paddles in sand/water, keeps rising) toward `slide` as the tyre spins
export function slipCurve(k, kp, slide) {
  const x = Math.abs(k) / kp;
  const f = x < 1 ? x * (2 - x) : slide + (1 - slide) * Math.exp(-(x - 1) * 0.9);
  return k < 0 ? -f : f;
}
export function slipSlope(k, kp, slide) {
  const x = Math.abs(k) / kp;
  return (x < 1 ? 2 - 2 * x : -0.9 * (1 - slide) * Math.exp(-(x - 1) * 0.9)) / kp;
}

// how well a tyre suits each surface (for the garage): peak grip × how much it keeps when spinning
export function suitability(tireId, sizeKey, pressure01 = 0.5, custom) {
  const tp = tirePhysics(tireId, sizeKey, pressure01, 'beadlock', custom);
  const out = {};
  for (const [name, s] of Object.entries(SURF)) out[name] = tp.mult[s] * (0.6 + 0.4 * Math.min(1.2, tp.slide[s])) * (0.75 + 0.25 * tp.lat[s]);
  return out;
}
