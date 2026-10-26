// Save data, career and championship definitions
const KEY = 'torfaera-iceland-save-v1';

import { CAR_DEFS, migrateBuilds, buildParams } from './builds.js';

// exactly two cars; their builds (parts, settings, looks) live in save.builds
export const CARS = Object.fromEntries(Object.entries(CAR_DEFS).map(([id, d]) => [id, { name: d.name, team: d.team, desc: d.desc, img: d.img }]));

// The Icelandic championship: 8 stages in order of difficulty. Winning a medal on a stage
// unlocks the next one (in Career and in Play). Ids are kept stable so old saves still count.
export const CAREER = [
  { id: 'c1', track: 't1', req: null },
  { id: 'c3', track: 't4', req: 'c1' },
  { id: 'c2', track: 't2', req: 'c3' },
  { id: 'c7', track: 't7', req: 'c2' },
  { id: 'c4', track: 't3', req: 'c7' },
  { id: 'c6', track: 't6', req: 'c4' },
  { id: 'c8', track: 't8', req: 'c6' },
  { id: 'c5', track: 't5', req: 'c8' },
];
CAREER.forEach((ev, i) => { ev.stage = i + 1; });

export const CHAMPIONSHIP = CAREER.map((e) => e.track);
export const stageOf = (trackId) => CAREER.findIndex((e) => e.track === trackId); // 0-based difficulty
export const POINTS = [20, 17, 15, 13, 11, 10, 9, 8];
export const RIVALS = [
  'Haukur „Hamar" Þórsson', 'Sigga Jökuls', 'Bjarki Grjótgarður', 'Elín Hraundal',
  'Ómar Vatnsberi', 'Gummi Brekka', 'Dísa Drulla',
];
export const REWARD = { gold: 2500, silver: 1600, bronze: 1000, finish: 400 };
// one-off challenges that pay bonus money
export const CHALLENGES = [
  { id: 'gold', name: 'Gullverðlaun', desc: 'Win a gold medal on any stage.', reward: 1500 },
  { id: 'clean', name: 'Hreinn akstur', desc: 'Finish a stage with zero penalties.', reward: 1000 },
  { id: 'hill45', name: 'Brekkubani', desc: 'Climb Brekkan in under 4.5 seconds.', reward: 1500 },
  { id: 'crater', name: 'Eldfjallafari', desc: 'Finish Eldfjallið, the volcano stage.', reward: 2000 },
  { id: 'nodmg', name: 'Óskaddaður', desc: 'Finish a stage taking less than 2% damage.', reward: 1200 },
  { id: 'air', name: 'Flugmaður', desc: 'Stay airborne for 2.5 seconds (any mode).', reward: 800 },
  { id: 'skim', name: 'Vatnaskíði', desc: 'Skim 120 m across water in one go.', reward: 800 },
  { id: 'champ', name: 'Íslandsmeistari', desc: 'Win the 8-stage championship.', reward: 5000 },
];

const DEFAULT = () => ({
  money: 1500,
  car: 'austurbygg',
  builds: null,     // per car: parts, settings, looks (see builds.js)
  challenges: {},   // challengeId -> true once claimed
  career: {},       // eventId -> 'gold' | 'silver' | 'bronze' | 'finish'
  best: {},         // trackId -> seconds
  champ: null,      // { round, points: {name: pts}, results: [] }
  settings: { quality: 'high', volume: 0.8, camSens: 1, units: 'kmh', touch: 'auto', camera: 'chase', weather: 'auto', shake: 0.6 },
});

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw), d = DEFAULT();
      const out = { ...d, ...s, settings: { ...d.settings, ...s.settings }, challenges: { ...s.challenges } };
      if (!CAR_DEFS[out.car]) out.car = 'austurbygg';
      out.builds = migrateBuilds(out);
      return out;
    }
  } catch (e) { /* storage unavailable */ }
  const d = DEFAULT();
  d.builds = migrateBuilds(d);
  return d;
}

export function writeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
}

export function resetSave() { const d = DEFAULT(); d.builds = migrateBuilds(d); writeSave(d); return d; }

// vehicle physics parameters for the selected car (or a given car/build, e.g. the garage preview)
export function vehicleParams(save, build, carId = save.car) {
  return buildParams(carId, build || save.builds[carId]);
}

export function medalFor(track, time) {
  if (time == null) return null;
  const [g, s, b] = track.medals;
  return time <= g ? 'gold' : time <= s ? 'silver' : time <= b ? 'bronze' : 'finish';
}

// Stage score: finishing is worth 1000, plus up to 1000 for pace against the stage's par
// (penalty seconds are already in the total). A DNF scores by how many gates were cleared.
export function stageScore(track, completed, total, gatesPassed) {
  if (!completed) return Math.round(600 * gatesPassed / track.gates.length);
  const par = track.medals[2] * 1.35;
  return Math.round(1000 + Math.max(0, par - total) * 1000 / par);
}
