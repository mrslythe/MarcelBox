// Fake Facts rules as a pure state machine. Time comes in through `now`, randomness through a seed.

import {
  FAKE_POINTS, FAKE_ROUNDS, LIE_MAX,
  type FakeFact, type FakePhase, type FakeResult, type FakeView,
} from '../../shared/fake.ts';
import { matchAnswer, normalize } from './match.ts';
import { rng } from './smarty.ts';
import { freshOrder, shuffle, trimCustom } from './order.ts';

/** Phase lengths in ms. SMARTY_SPEED (env) scales these too, for tests. */
export const FAKE_DURATIONS = {
  intro: 5000,
  write: 45000,
  pick: 30000,
  revealLead: 1500,
  revealStep: 3000, // per clipping revealed
  revealTail: 3500,
  scores: 6000,
  grace: 500,
};

/** Phases where players type or tap against a clock (late answers get the grace period). */
export const FAKE_TIMED: FakePhase[] = ['write', 'pick'];
const SKIPPABLE: FakePhase[] = ['intro', 'reveal', 'scores'];

let pack: FakeFact[] = [];
export function setFakePack(facts: FakeFact[]) { pack = facts; }

interface Clipping { id: string; text: string; truth: boolean; authors: string[] }

export interface FakeState {
  seed: number;
  order: number[];
  /** Personal rounds by round index: the truth is `subject`'s own answer, so they sit it out. */
  custom?: Record<number, FakeFact & { subject?: string }>;
  round: number; // 0-based
  totalRounds: number;
  phase: FakePhase;
  deadline: number | null;
  cast: string[];
  lies: Record<string, string>;
  clippings: Clipping[];
  picks: Record<string, string>; // seated player -> clipping id
  crowd: Record<string, string>; // audience member -> clipping id
  scores: Record<string, number>;
  roundGain: Record<string, number>;
}

export interface FakeCtx {
  now: number;
  seated: string[];
  connected: string[];
  audience: string[];
}

export type FakeInput =
  | { type: 'lie'; playerId: string; text: string }
  | { type: 'pick'; playerId: string; choice: string }
  | { type: 'next' }
  | { type: 'tick' };

export interface FakeResultOf { state: FakeState; error?: string }


/** `played`: the room's Fake Facts history tonight (pack positions), so facts don't repeat. */
export function startFake(seed: number, ctx: FakeCtx, played: readonly number[] = [], custom: Record<number, FakeFact & { subject?: string }> = {}): FakeState {
  if (pack.length === 0) throw new Error('Fake Facts has no facts loaded.');
  const order = freshOrder(pack.length, rng(seed), played, FAKE_ROUNDS);
  const totalRounds = order.length;
  return openRound({
    seed, order, custom: trimCustom(custom, totalRounds), round: 0, totalRounds, phase: 'intro', deadline: null,
    cast: [], lies: {}, clippings: [], picks: {}, crowd: {}, scores: {}, roundGain: {},
  }, ctx);
}

export const factOf = (s: FakeState): FakeFact & { subject?: string } => s.custom?.[s.round] ?? pack[s.order[s.round]];
/** The player a personal round is about (they sit it out), if any. */
export const subjectOf = (s: FakeState) => s.custom?.[s.round]?.subject ?? null;
const isDouble = (s: FakeState) => s.round === s.totalRounds - 1 && s.totalRounds > 1;

function openRound(s: FakeState, ctx: FakeCtx): FakeState {
  const subject = s.custom?.[s.round]?.subject;
  return {
    ...s, phase: 'intro', deadline: ctx.now + FAKE_DURATIONS.intro, cast: ctx.seated.filter(id => id !== subject),
    lies: {}, clippings: [], picks: {}, crowd: {}, roundGain: {},
  };
}

export const cleanLie = (raw: unknown) =>
  String(raw ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').trim();

/** Null = fine; otherwise why the lie isn't allowed. */
export function lieProblem(text: string, f: FakeFact): string | null {
  if (!text) return 'Type a lie first.';
  if (text.length > LIE_MAX) return `Keep it under ${LIE_MAX} letters.`;
  if (!normalize(text)) return 'Use some letters.';
  if (matchAnswer(text, [{ answer: f.answer, aliases: f.aliases }]) !== null) {
    return 'Too close to the truth! Write a fake one.';
  }
  return null;
}

const allIn = (ids: string[], book: Record<string, unknown>, ctx: FakeCtx) => {
  const live = ids.filter(id => ctx.connected.includes(id));
  return live.length > 0 && live.every(id => id in book);
};

export function fakeReduce(s: FakeState, input: FakeInput, ctx: FakeCtx): FakeResultOf {
  const late = s.deadline !== null && ctx.now > s.deadline + FAKE_DURATIONS.grace;
  switch (input.type) {
    case 'lie': {
      if (s.phase !== 'write') return { state: s, error: 'Not now!' };
      if (late) return { state: s, error: 'Too late!' };
      if (input.playerId === subjectOf(s)) return { state: s, error: 'This one is about you! Sit back.' };
      if (!s.cast.includes(input.playerId)) return { state: s, error: 'You are in the next round!' };
      if (input.playerId in s.lies) return { state: s, error: 'You already turned in a lie.' };
      const text = cleanLie(input.text);
      const problem = lieProblem(text, factOf(s));
      if (problem) return { state: s, error: problem };
      const next = { ...s, lies: { ...s.lies, [input.playerId]: text.toUpperCase() } };
      return { state: allIn(s.cast, next.lies, ctx) ? advance(next, ctx) : next };
    }

    case 'pick': {
      if (s.phase !== 'pick') return { state: s, error: 'Not now!' };
      if (late) return { state: s, error: 'Too late!' };
      const clip = s.clippings.find(c => c.id === input.choice);
      if (!clip) return { state: s, error: 'Pick one of the answers.' };
      if (s.cast.includes(input.playerId)) {
        if (clip.authors.includes(input.playerId)) return { state: s, error: 'That\'s your own lie!' };
        if (input.playerId in s.picks) return { state: s, error: 'You already picked.' };
        const next = { ...s, picks: { ...s.picks, [input.playerId]: clip.id } };
        return { state: allIn(s.cast, next.picks, ctx) ? advance(next, ctx) : next };
      }
      if (input.playerId === subjectOf(s)) return { state: s, error: 'This one is about you! Sit back.' };
      if (!ctx.audience.includes(input.playerId)) return { state: s, error: 'You are in the next round!' };
      if (input.playerId in s.crowd) return { state: s, error: 'You already picked.' };
      return { state: { ...s, crowd: { ...s.crowd, [input.playerId]: clip.id } } };
    }

    case 'next':
      if (!SKIPPABLE.includes(s.phase)) return { state: s, error: 'Not yet!' };
      return { state: advance(s, ctx) };

    case 'tick':
      if (s.deadline === null || ctx.now < s.deadline + (FAKE_TIMED.includes(s.phase) ? FAKE_DURATIONS.grace : 0)) {
        return { state: s };
      }
      return { state: advance(s, ctx) };
  }
}

/** Lies (same lie = one clipping, shared) plus the truth, shuffled. */
export function clip(s: FakeState): Clipping[] {
  const f = factOf(s);
  const byText = new Map<string, Clipping>();
  for (const id of s.cast) {
    const lie = s.lies[id];
    if (!lie) continue;
    const key = normalize(lie);
    const found = byText.get(key);
    if (found) found.authors.push(id);
    else byText.set(key, { id: '', text: lie, truth: false, authors: [id] });
  }
  const all = [...byText.values(), { id: '', text: f.answer.toUpperCase(), truth: true, authors: [] }];
  return shuffle(all, rng(s.seed + (s.round + 1) * 104729)).map((c, i) => ({ ...c, id: `c${i}` }));
}

/** What everyone earned this round (doubled in the last one). */
export function award(s: FakeState) {
  const mult = isDouble(s) ? 2 : 1;
  const roundGain: Record<string, number> = Object.fromEntries(s.cast.map(id => [id, 0]));
  const add = (id: string, pts: number) => { if (id in roundGain) roundGain[id] += pts * mult; };
  for (const [picker, id] of Object.entries(s.picks)) {
    const c = s.clippings.find(x => x.id === id);
    if (!c) continue;
    if (c.truth) add(picker, FAKE_POINTS.truth);
    else c.authors.forEach(a => add(a, FAKE_POINTS.fooled));
  }
  for (const id of Object.values(s.crowd)) {
    const c = s.clippings.find(x => x.id === id);
    if (c && !c.truth) c.authors.forEach(a => add(a, FAKE_POINTS.crowd));
  }
  const scores = { ...s.scores };
  for (const [id, pts] of Object.entries(roundGain)) scores[id] = (scores[id] ?? 0) + pts;
  return { roundGain, scores };
}

function rowsOf(s: FakeState): FakeResult[] {
  const rows = s.clippings.map(c => ({
    id: c.id, text: c.text, truth: c.truth, authors: c.authors,
    pickers: s.cast.filter(id => s.picks[id] === c.id),
    crowd: Object.values(s.crowd).filter(x => x === c.id).length,
  }));
  return rows;
}

/** Picked lies (fewest pickers first), then the truth. Unpicked lies aren't revealed one by one. */
export function results(s: FakeState): FakeResult[] {
  const rows = rowsOf(s);
  const lies = rows.filter(r => !r.truth && (r.pickers.length || r.crowd))
    .sort((a, b) => (a.pickers.length + a.crowd / 2) - (b.pickers.length + b.crowd / 2));
  return [...lies, rows.find(r => r.truth)!];
}

function advance(s: FakeState, ctx: FakeCtx): FakeState {
  const now = ctx.now;
  switch (s.phase) {
    case 'intro':
      return { ...s, phase: 'write', deadline: now + FAKE_DURATIONS.write };
    case 'write':
      return { ...s, clippings: clip(s), phase: 'pick', deadline: now + FAKE_DURATIONS.pick };
    case 'pick': {
      const next = { ...s, ...award(s) };
      const steps = results(next).length;
      return {
        ...next, phase: 'reveal',
        deadline: now + FAKE_DURATIONS.revealLead + steps * FAKE_DURATIONS.revealStep + FAKE_DURATIONS.revealTail,
      };
    }
    case 'reveal':
      return { ...s, phase: 'scores', deadline: now + FAKE_DURATIONS.scores };
    case 'scores':
      if (s.round + 1 >= s.totalRounds) return { ...s, phase: 'final', deadline: null };
      return openRound({ ...s, round: s.round + 1 }, ctx);
    case 'final':
      return s;
  }
}

/** What a screen may see. `viewer` is the phone's player id; the TV gets no secrets. */
export function fakeView(s: FakeState, now: number, viewer?: string): FakeView {
  const f = factOf(s);
  const shown = s.phase === 'reveal' || s.phase === 'scores' || s.phase === 'final';
  const picking = s.phase !== 'intro' && s.phase !== 'write';
  const mineClip = viewer ? s.clippings.find(c => c.authors.includes(viewer)) : undefined;
  const me = viewer ? {
    lie: s.lies[viewer] ?? null,
    choice: mineClip?.id ?? null,
    pick: s.picks[viewer] ?? s.crowd[viewer] ?? null,
  } : null;
  // Seat scores move after the reveal, so they don't spoil the order.
  const scores = s.phase === 'reveal'
    ? Object.fromEntries(Object.entries(s.scores).map(([id, v]) => [id, v - (s.roundGain[id] ?? 0)]))
    : s.scores;
  return {
    round: s.round + 1,
    totalRounds: s.totalRounds,
    double: isDouble(s),
    personal: s.custom?.[s.round] !== undefined,
    subject: subjectOf(s),
    phase: s.phase,
    fact: f.fact,
    deadline: s.deadline,
    serverNow: now,
    cast: s.cast,
    submitted: s.phase === 'write' ? Object.keys(s.lies) : s.phase === 'pick' ? Object.keys(s.picks) : [],
    audienceIn: s.phase === 'pick' ? Object.keys(s.crowd).length : 0,
    choices: picking ? s.clippings.map(c => ({ id: c.id, text: c.text })) : [],
    results: shown ? results(s) : [],
    duds: shown ? rowsOf(s).filter(r => !r.truth && !r.pickers.length && !r.crowd) : [],
    answer: shown ? f.answer.toUpperCase() : null,
    scores,
    roundGain: shown ? s.roundGain : {},
    me,
  };
}
