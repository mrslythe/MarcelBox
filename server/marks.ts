// Avatar marks from tonight's memory. Pure, cached per night (the night object changes whenever a
// round or game is recorded, so the cache never goes stale).

import type { Marks } from '../shared/marks.ts';
import { nightStats, type Night, type PlayerStats } from './night.ts';

export function marksFor(s: PlayerStats): Marks {
  const m: Marks = {};
  if (s.wins) m.crown = s.wins;
  if (s.wronglyArrested) m.halo = 1;
  if (s.zeroRounds >= 3 && !s.wins) m.dunce = 1; // a crown beats a dunce cap
  if (s.bullseyes >= 2) m.antennae = 1;
  if (s.caughtLying) m.bandage = 1;
  if (s.fooledOthers >= 3) m.mask = 1;
  else if (s.deepCuts >= 3) m.glasses = 1; // the mask covers the eyes
  if (s.lastPlaces) m.sweat = 1;
  return m;
}

const cache = new WeakMap<Night, Record<string, Marks>>();

export function nightMarks(night: Night): Record<string, Marks> {
  let out = cache.get(night);
  if (!out) {
    out = Object.fromEntries(Object.entries(nightStats(night)).map(([id, s]) => [id, marksFor(s)]));
    cache.set(night, out);
  }
  return out;
}
