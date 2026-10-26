# TORFÆRA ICELAND

A 3D browser off-road game based on Icelandic torfæra (formula offroad). Drive TÍMAUR (Chevrolet 350 SBC V8, 600 HP) or TÚTTAN (Ford 7.3L Godzilla V8, 700 HP) up black-sand faces, through rock gardens, mud and rivers.

Built with plain JavaScript modules and [Three.js](https://threejs.org/) (loaded from a CDN). No build step.

## Play

**Online (GitHub Pages):** open the repository's Pages URL once Pages is turned on (Settings → Pages → Deploy from branch → `main`, `/ (root)`).

**Locally:** double-click `start.command` (macOS), or run:

```bash
python3 serve.py
```

then open http://localhost:8123.

Controls: W/S or arrows to drive, A/D to steer, Space handbrake, Shift boost, L low range, C camera (cockpit / chase / hood), V wipers, R recover, Esc pause. Touch controls appear on phones and tablets.

## What's in it

- **Modes:** career (8 stages), championship, time trial, hill climb, obstacle, free roam, and a real-track venue: Hella · Tröllkonugil (an approximate recreation).
- **Physics:**
  - Each wheel spins on its own, with tyre slip curves per surface.
  - Engine revs follow the wheels; the automatic gearbox, low range and lockable diffs all affect drive.
  - Sinkage, digging, ruts and bogging on soft ground.
  - Suspension with a real wheel mass, tyre spring, progressive coil-overs, separate bump and rebound damping, and hydraulic bump stops.
  - Damage to engine, suspension, tyres and body, plus tyre wear and punctures.
- **Tyres:**
  - Padla Trak and Interco Super Swamper TSL Bogger with manufacturer-published figures.
  - Multipaddle (no specs verified).
  - A generic mud-terrain tyre.
  - Clearly labelled custom tyres, including a custom tyre designer.
- **Garage:** a 3D workshop with engine start/rev, parts, settings, paint, tyres, repairs and test drives.

## Data honesty

Real tyre specifications come only from manufacturer sources; everything else is marked as a game estimate. Sources and what is verified are listed in [`research/tires.md`](research/tires.md) and [`research/hella-trollkonugil.md`](research/hella-trollkonugil.md). The game does not claim that the real Tímaur or Túttan uses any particular tyre.

## Development

Headless physics tests run in the browser console on the running game:

```js
const H = await import('/tests/physics-harness.js');
H.run('austurbygg', 'paddle', '20.00', 'SAND');
await H.driveTrack('brynja', 'hella1');
```

Module versions are cache-busted through the import map in `index.html` (`?v=N`). Bump it when you change files.
