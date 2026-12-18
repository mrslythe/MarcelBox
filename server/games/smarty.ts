// Smarty Pants rules as a pure state machine. Time comes in through actions (`now`),
// randomness through a seed, so every round can be replayed in tests.

import {
  SMARTY_ANSWER_MAX, SMARTY_ROUNDS, itemPoints, splitPoints,
  type SmartyCategory, type SmartyPhase, type SmartyResult, type SmartyView,
} from '../../shared/smarty.ts';
import { matchAnswer } from './match.ts';
import { freshOrder, trimCustom } from './order.ts';

/** Phase lengths in ms. SMARTY_SPEED (env) scales them for tests. */
export const DURATIONS = {
  intro: 5000,
  answer: 35000,
  revealStep: 2400,
  board: 9000,
  scores: 7000,
  grace: 500,
};

let pack: SmartyCategory[] = [];
export function setSmartyPack(categories: SmartyCategory[]) { pack = categories; }
export function getSmartyPack() { return pack; }

export interface SmartyState {
  order: number[]; // pack indices for each round
  /** Personal rounds ("Name a player who...") by round index; they replace the pack's category. */
  custom?: Record<number, SmartyCategory>;
  round: number; // 0-based
  totalRounds: number;
  phase: SmartyPhase;
  deadline: number | null;
  answers: Record<string, string>;
  results: SmartyResult[];
  revealIndex: number;
  scores: Record<string, number>;
  roundGain: Record<string, number>;
  bets: Record<string, string>;
}

/** Who is in the game right now, from the room. */
export interface SmartyCtx {
  now: number;
  seated: string[]; // seated player ids (connected or not)
  connected: string[]; // seated + connected
  audience: string[];
}

export type SmartyInput =
  | { type: 'submit'; playerId: string; text: string }
  | { type: 'bet'; playerId: string; target: string }
  | { type: 'next' }
  | { type: 'tick' };

export interface SmartyResultOf { state: SmartyState; error?: string }

/** mulberry32: tiny seeded RNG. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `played`: the room's Smarty Pants history tonight (pack positions), so categories don't repeat. */
export function startSmarty(seed: number, now: number, played: readonly number[] = [], custom: Record<number, SmartyCategory> = {}): SmartyState {
  if (pack.length === 0) throw new Error('Smarty Pants has no categories loaded.');
  const order = freshOrder(pack.length, rng(seed), played, SMARTY_ROUNDS);
  const totalRounds = order.length;
  return {
    order,
    custom: trimCustom(custom, totalRounds),
    round: 0,
    totalRounds,
    phase: 'intro',
    deadline: now + DURATIONS.intro,
    answers: {},
    results: [],
    revealIndex: 0,
    scores: {},
    roundGain: {},
    bets: {},
  };
}

export const categoryOf = (s: SmartyState): SmartyCategory => s.custom?.[s.round] ?? pack[s.order[s.round]];
const isDouble = (s: SmartyState) => s.round === s.totalRounds - 1 && s.totalRounds > 1;

export function smartyReduce(s: SmartyState, input: SmartyInput, ctx: SmartyCtx): SmartyResultOf {
  switch (input.type) {
    case 'submit': {
      if (s.phase !== 'answer') return { state: s, error: 'Answers are closed.' };
      if (!ctx.seated.includes(input.playerId)) return { state: s, error: 'The audience can’t answer. Place a bet instead!' };
      if (input.playerId in s.answers) return { state: s, error: 'You already answered.' };
      if (s.deadline !== null && ctx.now > s.deadline + DURATIONS.grace) return { state: s, error: 'Too late!' };
      const text = String(input.text ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, SMARTY_ANSWER_MAX);
      if (!text) return { state: s, error: 'Type an answer first.' };
      const next = { ...s, answers: { ...s.answers, [input.playerId]: text } };
      const allIn = ctx.connected.length > 0 && ctx.connected.every(id => id in next.answers);
      return { state: allIn ? advance(next, ctx) : next };
    }

    case 'bet': {
      if (s.phase !== 'answer') return { state: s, error: 'Bets are closed.' };
      if (!ctx.audience.includes(input.playerId)) return { state: s, error: 'Only the audience bets.' };
      if (!ctx.seated.includes(input.target)) return { state: s, error: 'Pick a player.' };
      return { state: { ...s, bets: { ...s.bets, [input.playerId]: input.target } } };
    }

    case 'next':
      if (!['intro', 'board', 'scores'].includes(s.phase)) return { state: s, error: 'Not yet!' };
      return { state: advance(s, ctx) };

    case 'tick':
      if (s.deadline === null || ctx.now < s.deadline + (s.phase === 'answer' ? DURATIONS.grace : 0)) {
        return { state: s };
      }
      return { state: advance(s, ctx) };
  }
}

function advance(s: SmartyState, ctx: SmartyCtx): SmartyState {
  const now = ctx.now;
  switch (s.phase) {
    case 'intro':
      return { ...s, phase: 'answer', deadline: now + DURATIONS.answer, answers: {}, bets: {} };

    case 'answer': {
      const results = score(s, ctx);
      const roundGain: Record<string, number> = {};
      for (const r of results) roundGain[r.playerId] = r.points;
      if (results.length === 0) return { ...s, phase: 'board', results, roundGain, deadline: now + DURATIONS.board };
      return { ...s, phase: 'reveal', results, roundGain, revealIndex: 0, deadline: now + DURATIONS.revealStep };
    }

    case 'reveal': {
      const revealIndex = s.revealIndex + 1;
      if (revealIndex < s.results.length) return { ...s, revealIndex, deadline: now + DURATIONS.revealStep };
      const scores = { ...s.scores };
      for (const r of s.results) scores[r.playerId] = (scores[r.playerId] ?? 0) + r.points;
      return { ...s, revealIndex, scores, phase: 'board', deadline: now + DURATIONS.board };
    }

    case 'board':
      return { ...s, phase: 'scores', deadline: now + DURATIONS.scores };

    case 'scores':
      if (s.round + 1 >= s.totalRounds) return { ...s, phase: 'final', deadline: null };
      return {
        ...s, round: s.round + 1, phase: 'intro', deadline: now + DURATIONS.intro,
        answers: {}, results: [], revealIndex: 0, roundGain: {}, bets: {},
      };

    case 'final':
      return s;
  }
}

/** Work out everyone's points for this round. Order: wrong first, then low to high, for drama. */
function score(s: SmartyState, ctx: SmartyCtx): SmartyResult[] {
  const cat = categoryOf(s);
  const ids = ctx.seated.filter(id => id in s.answers || ctx.connected.includes(id));
  const matched = ids.map(id => {
    const text = s.answers[id] ?? '';
    return { playerId: id, text, item: text ? matchAnswer(text, cat.items) : null };
  });
  const counts = new Map<number, number>();
  for (const m of matched) if (m.item !== null) counts.set(m.item, (counts.get(m.item) ?? 0) + 1);
  const mult = isDouble(s) ? 2 : 1;
  const results = matched.map(m => {
    const split = m.item === null ? 1 : counts.get(m.item)!;
    const base = m.item === null ? 0 : splitPoints(itemPoints(m.item, cat.items.length), split);
    return { ...m, split, points: base * mult };
  });
  return results.sort((a, b) =>
    (a.item === null ? -1 : a.points) - (b.item === null ? -1 : b.points) || ids.indexOf(a.playerId) - ids.indexOf(b.playerId));
}

export function smartyView(s: SmartyState, now: number): SmartyView {
  const cat = categoryOf(s);
  const shown = ['board', 'scores', 'final'].includes(s.phase);
  const revealed = s.phase === 'reveal' ? s.results.slice(0, s.revealIndex + 1) : shown ? s.results : [];
  const betCounts: Record<string, number> = {};
  for (const target of Object.values(s.bets)) betCounts[target] = (betCounts[target] ?? 0) + 1;

  let audienceCalledIt: boolean | null = null;
  if (shown && Object.keys(betCounts).length) {
    const top = Math.max(0, ...Object.values(s.roundGain));
    const fav = Math.max(...Object.values(betCounts));
    const favs = Object.keys(betCounts).filter(id => betCounts[id] === fav);
    audienceCalledIt = top > 0 && favs.some(id => (s.roundGain[id] ?? 0) === top);
  }

  return {
    round: s.round + 1,
    totalRounds: s.totalRounds,
    double: isDouble(s),
    personal: s.custom?.[s.round] !== undefined,
    phase: s.phase,
    prompt: cat.prompt,
    itemCount: cat.items.length,
    deadline: s.deadline,
    serverNow: now,
    submitted: Object.keys(s.answers),
    results: revealed,
    revealIndex: s.revealIndex,
    list: shown
      ? cat.items.map((it, i) => ({
          answer: it.answer,
          points: itemPoints(i, cat.items.length) * (isDouble(s) ? 2 : 1),
          by: s.results.filter(r => r.item === i).map(r => r.playerId),
        }))
      : null,
    scores: s.scores,
    roundGain: shown ? s.roundGain : {},
    betCounts,
    audienceCalledIt,
  };
}
