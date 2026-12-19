// The WHAMMYs: end-of-night awards, worked out from tonight's memory. Pure.

import type { PublicPlayer } from '../shared/protocol.ts';
import type { Whammy } from '../shared/whammys.ts';
import { nightStats, type Night, type PlayerStats } from './night.ts';

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

interface Rule {
  id: string;
  title: string;
  /** The number that wins it (higher is better); 0 = doesn't qualify. */
  score: (s: PlayerStats) => number;
  line: (n: number) => string;
  min?: number; // smallest winning score
}

/** In order of how fun they are to hand out (earlier ones get first pick of the players). */
export const WHAMMY_RULES: Rule[] = [
  { id: 'liar', title: 'Best Liar', score: s => s.fooledOthers, line: n => `fooled ${plural(n, 'person', 'people')} with fake facts` },
  { id: 'gullible', title: 'Most Gullible', score: s => s.fellFor, line: n => `fell for ${plural(n, 'fake fact')}` },
  { id: 'detective', title: 'Worst Detective', score: s => s.wrongAccusations, line: n => `accused an innocent person ${plural(n, 'time')}` },
  { id: 'disguise', title: 'Master of Disguise', score: s => s.escaped, line: n => `faked it and got away ${plural(n, 'time')}` },
  { id: 'hive', title: 'Hive Mind', score: s => s.bullseyes, line: n => `read the room perfectly ${plural(n, 'time')} in Mind Meld` },
  { id: 'wanted', title: 'Most Wanted', score: s => s.wronglyArrested, line: n => `got arrested for nothing ${plural(n, 'time')}` },
  { id: 'deep', title: 'Deepest Cuts', score: s => s.deepCuts, line: n => `found ${plural(n, 'answer')} nobody else knew` },
  { id: 'comeback', title: 'Comeback Kid', score: s => (s.lastPlaces && s.wins ? s.wins : 0), line: () => 'came last in one game and won another' },
  { id: 'chatty', title: 'Never Shuts Up', score: s => s.words, line: n => `typed ${plural(n, 'word')} tonight`, min: 8 },
  { id: 'truth', title: 'Truth Seeker', score: s => s.foundTruth, line: n => `spotted the truth ${plural(n, 'time')}`, min: 2 },
  { id: 'blank', title: 'The Blank Stare', score: s => s.blanks, line: n => `left ${plural(n, 'answer')} blank`, min: 2 },
  { id: 'sweat', title: 'Participation Trophy', score: s => s.zeroRounds, line: n => `scored zero in ${plural(n, 'round')}`, min: 3 },
];

/** Awards handed out before the big one. */
export const MAX_AWARDS = 6;

export function computeWhammys(night: Night, players: PublicPlayer[]): Whammy[] {
  const stats = nightStats(night);
  const seats = players.filter(p => !p.audience && stats[p.id]);
  if (!night.games.length || seats.length < 2) return [];
  const order = (ids: string[]) => seats.map(p => p.id).filter(id => ids.includes(id));

  const taken = new Map<string, number>(); // player -> awards so far
  const awards: Whammy[] = [];
  for (const rule of WHAMMY_RULES) {
    if (awards.length >= MAX_AWARDS) break;
    const ranked = seats.map(p => ({ id: p.id, v: rule.score(stats[p.id]) })).filter(x => x.v >= (rule.min ?? 1)).sort((a, b) => b.v - a.v);
    if (!ranked.length) continue;
    const top = ranked[0].v;
    const winners = ranked.filter(x => x.v === top).map(x => x.id);
    // Spread the love: skip an award whose only winner already has one, if anyone is still empty-handed.
    const emptyHanded = seats.some(p => !taken.has(p.id));
    if (emptyHanded && winners.every(id => taken.has(id))) continue;
    for (const id of winners) taken.set(id, (taken.get(id) ?? 0) + 1);
    // Up to 3 nominees: the winners, then the closest runners-up (anyone, if too few qualified).
    const rest = seats.map(p => ({ id: p.id, v: rule.score(stats[p.id]) })).filter(x => !winners.includes(x.id)).sort((a, b) => b.v - a.v);
    const nominees = order([...winners, ...rest.slice(0, Math.max(0, 3 - winners.length)).map(x => x.id)]);
    awards.push({ id: rule.id, title: rule.title, line: rule.line(top), winners: order(winners), nominees });
  }

  // Player of the Night: most wins, then most points.
  const best = [...seats].sort((a, b) =>
    stats[b.id].wins - stats[a.id].wins || stats[b.id].points - stats[a.id].points);
  const champ = best[0];
  const s = stats[champ.id];
  const tied = best.filter(p => stats[p.id].wins === s.wins && stats[p.id].points === s.points).map(p => p.id);
  awards.push({
    id: 'champion', title: 'Player of the Night',
    line: s.wins ? `won ${plural(s.wins, 'game')} with ${s.points} points` : `scored ${s.points} points`,
    winners: order(tied), nominees: order(best.slice(0, 3).map(p => p.id)),
  });
  return awards;
}
