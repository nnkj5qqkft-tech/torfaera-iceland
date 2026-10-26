// Real-track venues. Each one is a separate terrain loaded in place of the arena.
import { SURF, WATER, prepareTrack } from '../world.js';
import { makeHella } from './hella.js';

export const VENUES = { hella: makeHella({ SURF, WATER }) };
// every venue track by id (kept apart from the arena TRACKS)
export const VENUE_TRACKS = {};
for (const v of Object.values(VENUES)) for (const t of Object.values(v.tracks)) VENUE_TRACKS[t.id] = prepareTrack(t);
