// The pirate broadcast: now and then Evil Zam hijacks one round of a game. Whoever wins that round
// steals points from whoever was leading when it started. Pure helpers; the room wires them in.

import type { PirateResult } from '../shared/pirate.ts';
import { rng } from './games/smarty.ts';

/** Tuning. `chance` = share of games that get hijacked; the extra ms give the TV time for the show. */
export const PIRATE = { chance: 1 / 3, introMs: 6000, resultMs: 5000 };

/**
 * Which round of a new game Evil Zam hijacks, or null (most games). Never the first round (nobody is
 * leading yet), the last one (the double round already has its own twist) or a personal round.
 */
export function planPirate(seed: number, totalRounds: number, personal: readonly number[] = [], chance = PIRATE.chance): number | null {
  const rand = rng(seed);
  if (rand() >= chance) return null;
  const options: number[] = [];
  for (let r = 1; r < totalRounds - 1; r++) if (!personal.includes(r)) options.push(r);
  if (!options.length) return null;
  return options[Math.floor(rand() * options.length)];
}

/** The leader when the hijacked round starts: top score above 0, first in seat order on a tie. */
export function leaderOf(scores: Record<string, number>, seats: readonly string[]): string | null {
  const top = Math.max(0, ...seats.map(id => scores[id] ?? 0));
  if (top <= 0) return null;
  return seats.find(id => (scores[id] ?? 0) === top) ?? null;
}

/**
 * The steal, once the round is scored. The round's winner(s) each take as many points as they won
 * this round, straight from the leader (never more than the leader has). New scores included.
 */
export function steal(scores: Record<string, number>, roundGain: Record<string, number>, leader: string, seats: readonly string[]):
  { scores: Record<string, number>; result: PirateResult } {
  const top = Math.max(0, ...seats.map(id => roundGain[id] ?? 0));
  const winners = seats.filter(id => top > 0 && (roundGain[id] ?? 0) === top);
  if (!winners.length) return { scores, result: { victim: leader, thieves: [], outcome: 'nobody' } };
  if (winners.includes(leader)) return { scores, result: { victim: leader, thieves: [], outcome: 'leader-won' } };
  const next = { ...scores };
  let left = next[leader] ?? 0;
  const thieves = winners.map(id => {
    const amount = Math.max(0, Math.min(roundGain[id] ?? 0, left));
    left -= amount;
    next[id] = (next[id] ?? 0) + amount;
    return { id, amount };
  });
  next[leader] = left;
  return { scores: next, result: { victim: leader, thieves, outcome: 'stolen' } };
}
