// Odd One Out rules as a pure state machine. Time comes in through `now`, randomness through a seed.

import {
  CLUE_MAX, CLUE_WORDS, ODD_POINTS, ODD_ROUNDS,
  type OddCase, type OddClue, type OddPhase, type OddSecret, type OddView,
} from '../../shared/odd.ts';
import { levenshtein, matchAnswer, normalize, tolerance } from './match.ts';
import { rng } from './smarty.ts';
import { freshOrder, shuffle, trimCustom } from './order.ts';

/** Phase lengths in ms. SMARTY_SPEED (env) scales these too, for tests. */
export const ODD_DURATIONS = {
  intro: 6000,
  clue: 40000,
  evidenceStep: 2200, // per clue pinned to the board
  evidenceTail: 2500,
  vote: 30000,
  verdict: 9000,
  guess: 20000,
  reveal: 9000,
  scores: 6000,
  grace: 500,
};

/** Phases where players type or tap against a clock (late answers get the grace period). */
export const ODD_TIMED: OddPhase[] = ['clue', 'vote', 'guess'];
const SKIPPABLE: OddPhase[] = ['intro', 'evidence', 'verdict', 'guess', 'reveal', 'scores'];

let pack: OddCase[] = [];
export function setOddPack(cases: OddCase[]) { pack = cases; }

export interface OddState {
  seed: number;
  order: number[]; // pack indices, one per round
  /** Personal rounds by round index: a player's answer is the word, and that player never fakes. */
  custom?: Record<number, OddCase & { author?: string }>;
  round: number; // 0-based
  totalRounds: number;
  phase: OddPhase;
  deadline: number | null;
  cast: string[];
  fakerId: string | null;
  fakeCount: Record<string, number>;
  clues: Record<string, string>;
  clueOrder: string[];
  votes: Record<string, string>;
  crowd: Record<string, string>; // audience votes
  crowdVote: string | null;
  arrested: string | null;
  caught: boolean;
  guess: string | null;
  guessRight: boolean;
  scores: Record<string, number>;
  roundGain: Record<string, number>;
}

export interface OddCtx {
  now: number;
  seated: string[];
  connected: string[]; // seated + connected
  audience: string[];
}

export type OddInput =
  | { type: 'clue'; playerId: string; text: string }
  | { type: 'vote'; playerId: string; target: string }
  | { type: 'guess'; playerId: string; text: string }
  | { type: 'next' }
  | { type: 'tick' };

export interface OddResultOf { state: OddState; error?: string }


/** `played`: the room's Odd One Out history tonight (pack positions), so cases don't repeat. */
export function startOdd(seed: number, ctx: OddCtx, played: readonly number[] = [], custom: Record<number, OddCase & { author?: string }> = {}): OddState {
  if (pack.length === 0) throw new Error('Odd One Out has no cases loaded.');
  const rand = rng(seed);
  const order = freshOrder(pack.length, rand, played, ODD_ROUNDS);
  const totalRounds = order.length;
  const blank: OddState = {
    seed, order, custom: trimCustom(custom, totalRounds), round: 0, totalRounds, phase: 'intro', deadline: null,
    cast: [], fakerId: null, fakeCount: {}, clues: {}, clueOrder: [], votes: {}, crowd: {}, crowdVote: null,
    arrested: null, caught: false, guess: null, guessRight: false, scores: {}, roundGain: {},
  };
  return openCase(blank, ctx);
}

export const caseOf = (s: OddState): OddCase & { author?: string } => s.custom?.[s.round] ?? pack[s.order[s.round]];
const isDouble = (s: OddState) => s.round === s.totalRounds - 1 && s.totalRounds > 1;

/** Start round s.round: pick the cast and a faker (whoever has faked least, at random). */
function openCase(s: OddState, ctx: OddCtx): OddState {
  const rand = rng(s.seed + (s.round + 1) * 7919);
  const cast = [...ctx.seated];
  const pool = ctx.connected.filter(id => cast.includes(id));
  const author = s.custom?.[s.round]?.author;
  const eligible = (pool.length ? pool : cast).filter(id => id !== author);
  const candidates = eligible.length ? eligible : (pool.length ? pool : cast);
  const least = Math.min(...candidates.map(id => s.fakeCount[id] ?? 0));
  const fair = candidates.filter(id => (s.fakeCount[id] ?? 0) === least);
  const fakerId = fair.length ? fair[Math.floor(rand() * fair.length)] : null;
  return {
    ...s,
    phase: 'intro',
    deadline: ctx.now + ODD_DURATIONS.intro,
    cast,
    fakerId,
    fakeCount: fakerId ? { ...s.fakeCount, [fakerId]: (s.fakeCount[fakerId] ?? 0) + 1 } : s.fakeCount,
    clues: {}, clueOrder: [], votes: {}, crowd: {}, crowdVote: null,
    arrested: null, caught: false, guess: null, guessRight: false, roundGain: {},
  };
}

/** One clue: 1–3 words, up to 24 letters. Null = fine; otherwise the reason it's not. */
export function clueProblem(text: string, c: OddCase, knowsWord: boolean): string | null {
  if (!text) return 'Type a clue first.';
  if (text.length > CLUE_MAX) return `Keep it under ${CLUE_MAX} letters.`;
  if (text.split(' ').length > CLUE_WORDS) return 'Three words, tops.';
  if (!knowsWord) return null;
  const clue = normalize(text);
  if (!clue) return 'Use some letters.';
  for (const form of [c.word, ...(c.aliases ?? [])]) {
    const w = normalize(form);
    if (!w) continue;
    const near = levenshtein(clue, w) <= tolerance(w.length);
    const inside = clue.includes(w) || (clue.length >= 4 && w.includes(clue));
    if (near || inside) return 'Too close to the secret word! Try another clue.';
  }
  return null;
}

export const cleanClue = (raw: unknown) =>
  String(raw ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();

const allIn = (ids: string[], book: Record<string, unknown>, ctx: OddCtx) => {
  const live = ids.filter(id => ctx.connected.includes(id));
  return live.length > 0 && live.every(id => id in book);
};

export function oddReduce(s: OddState, input: OddInput, ctx: OddCtx): OddResultOf {
  const late = s.deadline !== null && ctx.now > s.deadline + ODD_DURATIONS.grace;
  switch (input.type) {
    case 'clue': {
      if (s.phase !== 'clue') return { state: s, error: 'Not now!' };
      if (late) return { state: s, error: 'Too late!' };
      if (!s.cast.includes(input.playerId)) return { state: s, error: 'You are not in this case. Next round!' };
      if (input.playerId in s.clues) return { state: s, error: 'You already filed a clue.' };
      const text = cleanClue(input.text);
      const problem = clueProblem(text, caseOf(s), input.playerId !== s.fakerId);
      if (problem) return { state: s, error: problem };
      const next = { ...s, clues: { ...s.clues, [input.playerId]: text.toUpperCase() } };
      return { state: allIn(s.cast, next.clues, ctx) ? advance(next, ctx) : next };
    }

    case 'vote': {
      if (s.phase !== 'vote') return { state: s, error: 'Not now!' };
      if (late) return { state: s, error: 'Too late!' };
      if (!s.cast.includes(input.target)) return { state: s, error: 'Pick one of the suspects.' };
      if (s.cast.includes(input.playerId)) {
        if (input.target === input.playerId) return { state: s, error: 'You can\'t vote for yourself.' };
        if (input.playerId in s.votes) return { state: s, error: 'You already voted.' };
        const next = { ...s, votes: { ...s.votes, [input.playerId]: input.target } };
        return { state: allIn(s.cast, next.votes, ctx) ? advance(next, ctx) : next };
      }
      if (!ctx.audience.includes(input.playerId)) return { state: s, error: 'You are not in this case. Next round!' };
      if (input.playerId in s.crowd) return { state: s, error: 'You already voted.' };
      return { state: { ...s, crowd: { ...s.crowd, [input.playerId]: input.target } } };
    }

    case 'guess': {
      if (s.phase !== 'guess') return { state: s, error: 'Not now!' };
      if (input.playerId !== s.fakerId) return { state: s, error: 'Only the faker guesses.' };
      if (late) return { state: s, error: 'Too late!' };
      const text = cleanClue(input.text);
      if (!text) return { state: s, error: 'Type a guess first.' };
      return { state: advance({ ...s, guess: text.toUpperCase().slice(0, 40) }, ctx) };
    }

    case 'next':
      if (!SKIPPABLE.includes(s.phase)) return { state: s, error: 'Not yet!' };
      return { state: advance(s, ctx) };

    case 'tick':
      if (s.deadline === null || ctx.now < s.deadline + (ODD_TIMED.includes(s.phase) ? ODD_DURATIONS.grace : 0)) {
        return { state: s };
      }
      return { state: advance(s, ctx) };
  }
}

function advance(s: OddState, ctx: OddCtx): OddState {
  const now = ctx.now;
  switch (s.phase) {
    case 'intro':
      return { ...s, phase: 'clue', deadline: now + ODD_DURATIONS.clue };
    case 'clue': {
      const rand = rng(s.seed + (s.round + 1) * 104729);
      const clueOrder = shuffle(s.cast, rand);
      return {
        ...s, clueOrder, phase: 'evidence',
        deadline: now + ODD_DURATIONS.evidenceTail + clueOrder.length * ODD_DURATIONS.evidenceStep,
      };
    }
    case 'evidence':
      return { ...s, phase: 'vote', deadline: now + ODD_DURATIONS.vote };
    case 'vote': {
      return { ...s, ...verdict(s), phase: 'verdict', deadline: now + ODD_DURATIONS.verdict };
    }
    case 'verdict':
      if (s.caught) return { ...s, phase: 'guess', deadline: now + ODD_DURATIONS.guess };
      // Points land at the reveal, so a score jump can't give the faker away early.
      return { ...s, ...award(s), phase: 'reveal', deadline: now + ODD_DURATIONS.reveal };
    case 'guess': {
      const c = caseOf(s);
      const guessRight = s.guess !== null && matchAnswer(s.guess, [{ answer: c.word, aliases: c.aliases }]) !== null;
      const next = { ...s, guessRight };
      return { ...next, ...award(next), phase: 'reveal', deadline: now + ODD_DURATIONS.reveal };
    }
    case 'reveal':
      return { ...s, phase: 'scores', deadline: now + ODD_DURATIONS.scores };
    case 'scores':
      if (s.round + 1 >= s.totalRounds) return { ...s, phase: 'final', deadline: null };
      return openCase({ ...s, round: s.round + 1 }, ctx);
    case 'final':
      return s;
  }
}

/** Count the votes (the audience's favourite counts as one more). A tie at the top = hung jury. */
export function verdict(s: OddState) {
  const tally: Record<string, number> = {};
  const crowdTally: Record<string, number> = {};
  for (const t of Object.values(s.crowd)) crowdTally[t] = (crowdTally[t] ?? 0) + 1;
  const crowdTop = Math.max(0, ...Object.values(crowdTally));
  const crowdLeaders = Object.keys(crowdTally).filter(id => crowdTally[id] === crowdTop);
  const crowdVote = crowdLeaders.length === 1 ? crowdLeaders[0] : null;
  for (const t of Object.values(s.votes)) tally[t] = (tally[t] ?? 0) + 1;
  if (crowdVote) tally[crowdVote] = (tally[crowdVote] ?? 0) + 1;
  const top = Math.max(0, ...Object.values(tally));
  const leaders = Object.keys(tally).filter(id => tally[id] === top);
  const arrested = top > 0 && leaders.length === 1 ? leaders[0] : null;
  return { crowdVote, arrested, caught: arrested !== null && arrested === s.fakerId };
}

/** Points for the round (doubled in the last one). */
export function award(s: OddState) {
  const mult = isDouble(s) ? 2 : 1;
  const roundGain: Record<string, number> = Object.fromEntries(s.cast.map(id => [id, 0]));
  if (s.caught) {
    for (const [voter, target] of Object.entries(s.votes)) {
      if (target === s.fakerId && voter !== s.fakerId) roundGain[voter] += ODD_POINTS.caughtVote * mult;
    }
    if (s.guessRight && s.fakerId) roundGain[s.fakerId] += ODD_POINTS.steal * mult;
  } else if (s.fakerId && s.fakerId in roundGain) {
    roundGain[s.fakerId] += ODD_POINTS.escape * mult;
  }
  const scores = { ...s.scores };
  for (const [id, pts] of Object.entries(roundGain)) scores[id] = (scores[id] ?? 0) + pts;
  return { roundGain, scores };
}

const AFTER: Record<OddPhase, number> = {
  intro: 0, clue: 1, evidence: 2, vote: 3, verdict: 4, guess: 5, reveal: 6, scores: 7, final: 8,
};

/** What a screen may see. `viewer` is the phone's player id; undefined/TV gets no secrets. */
export function oddView(s: OddState, now: number, viewer?: string, viewerIsAudience = false): OddView {
  const c = caseOf(s);
  const at = AFTER[s.phase];
  const shownAt = (phase: OddPhase) => at >= AFTER[phase];
  const fakerShown = shownAt('reveal') || (shownAt('verdict') && s.caught);
  let me: OddSecret | null = null;
  if (viewer && s.cast.includes(viewer)) me = viewer === s.fakerId ? { faker: true, word: null } : { faker: false, word: c.word };
  else if (viewer && viewerIsAudience) me = { faker: false, word: c.word };
  const clues: OddClue[] = shownAt('evidence') ? s.clueOrder.map(id => ({ playerId: id, text: s.clues[id] ?? null })) : [];
  return {
    round: s.round + 1,
    totalRounds: s.totalRounds,
    double: isDouble(s),
    personal: s.custom?.[s.round] !== undefined,
    phase: s.phase,
    category: c.category,
    deadline: s.deadline,
    serverNow: now,
    cast: s.cast,
    submitted: s.phase === 'clue' ? Object.keys(s.clues) : s.phase === 'vote' ? Object.keys(s.votes) : [],
    audienceIn: s.phase === 'vote' ? Object.keys(s.crowd).length : 0,
    clues,
    votes: shownAt('verdict') ? s.votes : {},
    crowdVote: shownAt('verdict') ? s.crowdVote : null,
    arrested: shownAt('verdict') ? s.arrested : null,
    caught: shownAt('verdict') && s.caught,
    fakerId: fakerShown ? s.fakerId : null,
    word: shownAt('reveal') ? c.word : null,
    guess: shownAt('reveal') ? s.guess : null,
    guessRight: shownAt('reveal') && s.guessRight,
    scores: s.scores,
    roundGain: shownAt('reveal') ? s.roundGain : {},
    me,
  };
}
