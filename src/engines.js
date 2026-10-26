// The two engines. Each torque curve is shaped from its torque/power peaks and then scaled so the
// curve's maximum power is exactly the rated horsepower (600 HP SBC, 700 HP Godzilla).
export const HP_TO_W = 745.7;

export const ENGINES = {
  sbc350: {
    id: 'sbc350', name: 'Chevrolet 350 SBC V8', short: 'SBC 350',
    hp: 600, displacement: '5.7 L · 350 cu in', layout: 'Small-block V8 · 2 valves/cyl · pushrod',
    induction: 'carb', inductionName: 'Holley 4-barrel carburettor', block: 'Cast-iron block, aluminium heads',
    idle: 900, peakTqRpm: 4800, peakHpRpm: 6400, redline: 7200, maxSafe: 7600,
    note: 'High-revving, lumpy race cam, sharp throttle.',
  },
  godzilla: {
    id: 'godzilla', name: 'Ford 7.3L Godzilla V8', short: '7.3 Godzilla',
    hp: 700, displacement: '7.3 L · 445 cu in', layout: 'Big-bore V8 · 2 valves/cyl · pushrod',
    induction: 'efi', inductionName: 'Port fuel injection · ECU', block: 'Cast-iron block, iron heads',
    idle: 750, peakTqRpm: 4400, peakHpRpm: 6000, redline: 6600, maxSafe: 7000,
    note: 'Huge low-end torque, deep and heavy, more peak power.',
  },
};

// normalised torque shape (1.0 at the torque peak); after the torque peak it falls off so that
// power (torque × rpm) peaks exactly at peakHpRpm
function shape(e, rpm) {
  const r = Math.max(rpm, e.idle * 0.6);
  if (r <= e.peakTqRpm) return 0.56 + 0.44 * Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, (r - e.idle * 0.6) / (e.peakTqRpm - e.idle * 0.6))));
  const a = 1 / ((e.peakHpRpm - e.peakTqRpm) ** 2 + 2 * e.peakHpRpm * (e.peakHpRpm - e.peakTqRpm));
  return Math.max(0.25, 1 - a * (r - e.peakTqRpm) ** 2);
}

// returns { torqueAt(rpm) [Nm], peakTorque [Nm], hp } for a given horsepower target
export function engineCurve(e, hp) {
  const omega = (e.peakHpRpm * 2 * Math.PI) / 60;
  const peakTorque = (hp * HP_TO_W) / (omega * shape(e, e.peakHpRpm));
  return { torqueAt: (rpm) => peakTorque * shape(e, rpm), peakTorque, hp };
}

// measure the curve (used by tests and the garage dyno readout)
export function dyno(curve, e, limit) {
  let best = 0, bestRpm = 0;
  for (let r = e.idle; r <= limit; r += 25) {
    const p = (curve.torqueAt(r) * r * 2 * Math.PI) / 60 / HP_TO_W;
    if (p > best) { best = p; bestRpm = r; }
  }
  return { hp: best, rpm: bestRpm };
}
