// Mind Meld rules as a pure state machine. Time comes in through `now`, randomness through a seed.

import {
  MELD_BONUS, MELD_ROUNDS, MELD_SPREAD, bandPoints,
  type MeldPhase, type MeldPrompt, type MeldResult, type MeldView,
} from '../../shared/meld.ts';
import { rng } from './smarty.ts';
import { freshOrder, trimCustom } from './order.ts';

/** Phase lengths in ms. SMARTY_SPEED (env) scales these too, for tests. */
export const MELD_DURATIONS = {
  intro: 4000,
  answer: 25000,
  reveal: 10000,
  scores: 6000,
  grace: 500,
};

let pack: MeldPrompt[] = [];
export function setMeldPack(prompts: MeldPrompt[]) { pack = prompts; }

export interface MeldState {
  order: number[];
  /** Personal rounds by round index; they replace the pack's prompt. */
  custom?: Record<number, MeldPrompt>;
  round: number; // 0-based
  totalRounds: number;
  phase: MeldPhase;
  deadline: number | null;
  positions: Record<string, number>; // seated players
  audience: Record<string, number>;
  results: MeldResult[];
  target: number | null;
  audiencePos: number | null;
  meld: boolean;
  scores: Record<string, number>;
  roundGain: Record<string, number>;
}

export interface MeldCtx {
  now: number;
  seated: string[];
  connected: string[]; // seated + connected
  audience: string[];
}

export type MeldInput =
  | { type: 'lock'; playerId: string; pos: number }
  | { type: 'next' }
  | { type: 'tick' };

export interface MeldResultOf { state: MeldState; error?: string }

/** `played`: the room's Mind Meld history tonight (pack positions), so prompts don't repeat. */
export function startMeld(seed: number, now: number, played: readonly number[] = [], custom: Record<number, MeldPrompt> = {}): MeldState {
  if (pack.length === 0) throw new Error('Mind Meld has no prompts loaded.');
  const order = freshOrder(pack.length, rng(seed), played, MELD_ROUNDS);
  const totalRounds = order.length;
  return {
    order,
    custom: trimCustom(custom, totalRounds),
    round: 0,
    totalRounds,
    phase: 'intro',
    deadline: now + MELD_DURATIONS.intro,
    positions: {},
    audience: {},
    results: [],
    target: null,
    audiencePos: null,
    meld: false,
    scores: {},
    roundGain: {},
  };
}

export const promptOf = (s: MeldState): MeldPrompt => s.custom?.[s.round] ?? pack[s.order[s.round]];
const isDouble = (s: MeldState) => s.round === s.totalRounds - 1 && s.totalRounds > 1;

export function meldReduce(s: MeldState, input: MeldInput, ctx: MeldCtx): MeldResultOf {
  switch (input.type) {
    case 'lock': {
      if (s.phase !== 'answer') return { state: s, error: 'Not now!' };
      if (s.deadline !== null && ctx.now > s.deadline + MELD_DURATIONS.grace) return { state: s, error: 'Too late!' };
      const pos = Math.round(Number(input.pos));
      if (!Number.isFinite(pos) || pos < 0 || pos > 100) return { state: s, error: 'Slide somewhere on the scale.' };
      const seated = ctx.seated.includes(input.playerId);
      if (!seated && !ctx.audience.includes(input.playerId)) return { state: s, error: 'Join first.' };
      const book = seated ? s.positions : s.audience;
      if (input.playerId in book) return { state: s, error: 'You already locked in.' };
      const next = seated
        ? { ...s, positions: { ...s.positions, [input.playerId]: pos } }
        : { ...s, audience: { ...s.audience, [input.playerId]: pos } };
      const allIn = seated && ctx.connected.length > 0 && ctx.connected.every(id => id in next.positions);
      return { state: allIn ? advance(next, ctx) : next };
    }

    case 'next':
      if (!['intro', 'reveal', 'scores'].includes(s.phase)) return { state: s, error: 'Not yet!' };
      return { state: advance(s, ctx) };

    case 'tick':
      if (s.deadline === null || ctx.now < s.deadline + (s.phase === 'answer' ? MELD_DURATIONS.grace : 0)) {
        return { state: s };
      }
      return { state: advance(s, ctx) };
  }
}

function advance(s: MeldState, ctx: MeldCtx): MeldState {
  const now = ctx.now;
  switch (s.phase) {
    case 'intro':
      return { ...s, phase: 'answer', deadline: now + MELD_DURATIONS.answer, positions: {}, audience: {} };
    case 'answer': {
      const scored = score(s, ctx);
      const roundGain: Record<string, number> = {};
      const scores = { ...s.scores };
      for (const id of ctx.seated) {
        const r = scored.results.find(x => x.playerId === id);
        roundGain[id] = r?.points ?? 0;
        scores[id] = (scores[id] ?? 0) + roundGain[id];
      }
      return { ...s, ...scored, roundGain, scores, phase: 'reveal', deadline: now + MELD_DURATIONS.reveal };
    }
    case 'reveal':
      return { ...s, phase: 'scores', deadline: now + MELD_DURATIONS.scores };
    case 'scores':
      if (s.round + 1 >= s.totalRounds) return { ...s, phase: 'final', deadline: null };
      return {
        ...s, round: s.round + 1, phase: 'intro', deadline: now + MELD_DURATIONS.intro,
        positions: {}, audience: {}, results: [], target: null, audiencePos: null, meld: false, roundGain: {},
      };
    case 'final':
      return s;
  }
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Target = average of seated positions, plus the audience average as one extra vote. */
export function score(s: MeldState, ctx: MeldCtx) {
  const ids = ctx.seated.filter(id => id in s.positions);
  const crowd = Object.values(s.audience);
  const audiencePos = crowd.length ? Math.round(mean(crowd) * 10) / 10 : null;
  const votes = ids.map(id => s.positions[id]);
  if (audiencePos !== null) votes.push(audiencePos);
  const target = votes.length ? Math.round(mean(votes) * 10) / 10 : null;
  const spots = ids.map(id => s.positions[id]);
  const meld = spots.length >= 3 && Math.max(...spots) - Math.min(...spots) <= MELD_SPREAD;
  const mult = isDouble(s) ? 2 : 1;
  const results: MeldResult[] = ids.map(id => {
    const distance = Math.round(Math.abs(s.positions[id] - target!) * 10) / 10;
    return { playerId: id, pos: s.positions[id], distance, points: (bandPoints(distance) + (meld ? MELD_BONUS : 0)) * mult };
  }).sort((a, b) => b.distance - a.distance);
  return { results, target, audiencePos, meld };
}

export function meldView(s: MeldState, now: number): MeldView {
  const p = promptOf(s);
  const shown = s.phase === 'reveal' || s.phase === 'scores' || s.phase === 'final';
  return {
    round: s.round + 1,
    totalRounds: s.totalRounds,
    double: isDouble(s),
    personal: s.custom?.[s.round] !== undefined,
    phase: s.phase,
    left: p.left,
    right: p.right,
    clue: p.clue,
    deadline: s.deadline,
    serverNow: now,
    submitted: Object.keys(s.positions),
    audienceIn: Object.keys(s.audience).length,
    results: shown ? s.results : [],
    target: shown ? s.target : null,
    audiencePos: shown ? s.audiencePos : null,
    meld: shown && s.meld,
    scores: s.scores,
    roundGain: shown ? s.roundGain : {},
  };
}
