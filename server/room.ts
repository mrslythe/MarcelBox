// Pure lobby state machine: (state, action) -> { state, error }.
// No sockets, timers or randomness in here, so it is fully unit-testable.

import { GAMES } from '../shared/games.ts';
import { MAX_PLAYERS, NAME_MAX, type Phase, type PublicPlayer, type RoomView } from '../shared/protocol.ts';
import { MELD_ROUNDS, type MeldMove } from '../shared/meld.ts';
import { ODD_ROUNDS, type OddMove } from '../shared/odd.ts';
import { FAKE_ROUNDS, type FakeMove } from '../shared/fake.ts';
import { SMARTY_ROUNDS, type SmartyMove } from '../shared/smarty.ts';
import { meldReduce, meldView, startMeld, type MeldState } from './games/meld.ts';
import { oddReduce, oddView, startOdd, type OddState } from './games/odd.ts';
import { fakeReduce, fakeView, startFake, type FakeState } from './games/fake.ts';
import { smartyReduce, smartyView, startSmarty, type SmartyCtx, type SmartyState } from './games/smarty.ts';
import { emptyNight, observe, type Night } from './night.ts';
import { nightMarks } from './marks.ts';
import { pickCallback, recapOf } from './callbacks.ts';
import { computeWhammys } from './whammys.ts';
import { computePoster } from './poster.ts';
import { PIRATE, leaderOf, planPirate, steal } from './pirate.ts';
import type { PirateResult, PirateView } from '../shared/pirate.ts';
import type { Poster } from '../shared/poster.ts';
import type { Whammy, WhammysView } from '../shared/whammys.ts';
import { FEEDBACK_TEXT_MAX, type Feedback, type FeedbackView } from '../shared/feedback.ts';
import { placeCustom } from './games/order.ts';
import {
  aboutProblem, assignQuestions, cleanAbout, fakePersonal, meldPersonal, nextQuestion, oddPersonal,
  PERSONAL_SLOTS, smartyPersonal, type AboutEntry, type Personal,
} from './personal.ts';

export const PLAYER_COLORS = [
  '#ff5fa2', '#ffe14d', '#5ff2c8', '#7fe0ff', '#ff8a1f', '#b48cff', '#19c37d', '#ff5555',
];

export interface RoomState {
  code: string;
  phase: Phase;
  cursor: number;
  selectedGame: string | null;
  hostId: string | null;
  players: PublicPlayer[];
  muted: boolean;
  /** Pack positions each game has played tonight, oldest first, so a game night doesn't repeat. */
  played: Record<string, number[]>;
  /** Tonight's memory: finished rounds and games (server only, never sent to screens). */
  night: Night;
  /** Each seated player's "about you" questions and answers (server only). */
  about: Record<string, AboutEntry>;
  /** Answers and stats already turned into rounds tonight, so none repeats. */
  personalUsed: string[];
  /** Mr. Zam's quote-back line for the round intro on screen, and quotes already used tonight. */
  callback: { text: string; gameNo: number; round: number } | null;
  quoted: string[];
  /** The WHAMMYs: awards and where the show is (step 2k = award k announced, 2k+1 = revealed). */
  /** Steps: 2k = award k announced, 2k+1 = revealed, then one more for the movie poster. */
  whammys: { list: Whammy[]; poster: Poster; step: number; deadline: number | null } | null;
  /** The host can switch the pirate broadcast off. */
  pirateOn: boolean;
  /** This game's hijacked round (planned when the game starts), its leader and the steal. */
  pirate: { order: number[]; round: number; leader: string | null; result: PirateResult | null } | null;
  /** When the host paused the game or the awards (server time), or null. The clock stands still. */
  paused: number | null;
  /** End-of-night feedback by player id (server only; it goes to the night log). */
  feedback: Record<string, Feedback>;
  smarty: SmartyState | null;
  meld: MeldState | null;
  odd: OddState | null;
  fake: FakeState | null;
}

export type RoomAction =
  | { type: 'join'; playerId: string; name: string }
  | { type: 'setConnected'; playerId: string; connected: boolean }
  | { type: 'reassignHost' }
  | { type: 'move'; playerId: string; delta: -1 | 1 }
  | { type: 'pick'; playerId: string; index: number }
  | { type: 'select'; playerId: string }
  | { type: 'back'; playerId: string }
  | { type: 'start'; playerId: string; now?: number; seed?: number }
  | { type: 'mute'; playerId: string; muted: boolean }
  | { type: 'about'; playerId: string; id: string; text: string | null }
  | { type: 'game'; playerId: string; move: SmartyMove | MeldMove | OddMove | FakeMove; now: number; seed?: number }
  | { type: 'endNight'; playerId: string; now: number }
  | { type: 'pirate'; playerId: string; on: boolean }
  | { type: 'pause'; playerId: string; on: boolean; now: number }
  | { type: 'remove'; playerId: string; target: string }
  | { type: 'awardNext'; playerId: string; now: number }
  | { type: 'feedback'; playerId: string; ratings: unknown; best: unknown; change: unknown }
  | { type: 'tick'; now: number };

export interface Result {
  state: RoomState;
  error?: string;
}

export function createRoom(code: string): RoomState {
  return { code, phase: 'lobby', cursor: 0, selectedGame: null, hostId: null, players: [], muted: false, played: {}, night: emptyNight(), about: {}, personalUsed: [], callback: null, quoted: [], whammys: null, pirateOn: true, pirate: null, paused: null, feedback: {}, smarty: null, meld: null, odd: null, fake: null };
}

export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, NAME_MAX);
}

const fail = (state: RoomState, error: string): Result => ({ state, error });

/** Add a game's new order to tonight's history for that game. */
const remember = (state: RoomState, gameId: string, order: readonly number[]) =>
  ({ ...state.played, [gameId]: [...(state.played[gameId] ?? []), ...order] });

function playersOnly(state: RoomState) {
  return state.players.filter(p => !p.audience);
}

/** While paused nothing moves: no clock, no answers, no skipping. Joining, reconnecting and quitting still work. */
const FROZEN: RoomAction['type'][] = ['game', 'awardNext', 'start', 'select', 'move', 'pick', 'endNight'];

export function reduce(state: RoomState, action: RoomAction): Result {
  if (state.paused !== null) {
    if (action.type === 'tick') return { state };
    if (FROZEN.includes(action.type)) return fail(state, 'Paused. Back in a moment!');
  }
  const r = step(state, action);
  if (r.error || r.state === state) return r;
  const now = 'now' in action && typeof action.now === 'number' ? action.now : 0;
  const night = observe(state.night, state, r.state, now);
  const next = night === r.state.night ? r.state : { ...r.state, night };
  return { ...r, state: withPirate(state, withCallback(state, next, now), now) };
}

/** Callback tuning: extra intro time when Mr. Zam has a line to read, and how often he tries. */
export const CALLBACKS = { extraMs: 3000, chance: 0.45 };

type ActiveGame = { phase: string; round: number; totalRounds: number; order: number[]; custom?: Record<number, unknown> };
const activeGame = (s: RoomState) => (s.smarty ?? s.meld ?? s.odd ?? s.fake) as ActiveGame | null;

function codeHash(code: string) {
  let h = 7;
  for (const c of code) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

type ScoredGame = ActiveGame & { scores: Record<string, number>; roundGain: Record<string, number>; deadline: number | null };
const GAME_KEYS = ['smarty', 'meld', 'odd', 'fake'] as const;

/** The pirate broadcast: plan it when a game starts, find the leader at its intro, steal at its scores. */
function withPirate(before: RoomState, after: RoomState, now: number): RoomState {
  const key = GAME_KEYS.find(k => after[k]);
  const b = key ? (after[key] as unknown as ScoredGame) : null;
  if (!b) return after.pirate ? { ...after, pirate: null } : after;
  const a = activeGame(before);
  const seats = playersOnly(after).map(p => p.id);
  let p = after.pirate;

  // A new game: maybe plan a hijack.
  if (b.phase === 'intro' && b.round === 0 && (!a || a.order !== b.order || a.phase === 'final')) {
    if (p?.order === b.order) return after;
    const personal = Object.keys(b.custom ?? {}).map(Number);
    const seed = (codeHash(after.code) * 2654435761 ^ (after.night.started * 977 + b.totalRounds)) >>> 0;
    const round = after.pirateOn ? planPirate(seed, b.totalRounds, personal, PIRATE.chance) : null;
    return { ...after, pirate: round === null ? null : { order: b.order, round, leader: null, result: null } };
  }
  if (!p || p.order !== b.order || b.round !== p.round) return after;
  const enter = (phase: string) => b.phase === phase && !(a && a.order === b.order && a.round === b.round && a.phase === phase);

  // He takes over: whoever leads right now is the target. Nobody leading = no hijack after all.
  if (enter('intro') && !p.leader) {
    const leader = leaderOf(b.scores, seats);
    if (!leader) return { ...after, pirate: null };
    p = { ...p, leader };
    const game = b.deadline ? { ...b, deadline: b.deadline + PIRATE.introMs } : b;
    return { ...after, callback: null, pirate: p, [key!]: game };
  }
  // The round is scored: the winner(s) steal from the leader.
  if (enter('scores') && p.leader && !p.result) {
    const { scores, result } = steal(b.scores, b.roundGain, p.leader, seats);
    const game = { ...b, scores, deadline: b.deadline ? b.deadline + PIRATE.resultMs : b.deadline };
    return { ...after, pirate: { ...p, result }, [key!]: game };
  }
  return after;
}

/** The hijack, as the screens see it: only while its round is on. */
function pirateView(state: RoomState): PirateView | null {
  const p = state.pirate;
  const g = activeGame(state);
  if (!p || !p.leader || !g || g.order !== p.order || g.round !== p.round || g.phase === 'final') return null;
  const stage = g.phase === 'intro' ? 'intro' : p.result ? 'result' : 'round';
  return { round: p.round, leader: p.leader, stage, result: p.result };
}

/** When a round intro comes up, maybe pick a line quoting something a player typed earlier tonight. */
function withCallback(before: RoomState, after: RoomState, now: number): RoomState {
  const a = activeGame(before);
  const b = activeGame(after);
  if (!b || b.phase !== 'intro') return after;
  if (a && a.phase === 'intro' && a.round === b.round && a.order === b.order) return after;
  const double = b.round === b.totalRounds - 1 && b.totalRounds > 1;
  const hijacked = after.pirate?.order === b.order && after.pirate.round === b.round;
  if (double || hijacked || b.custom?.[b.round] !== undefined) return { ...after, callback: null };
  const seed = (codeHash(after.code) ^ (after.night.rounds.length * 7919 + after.night.started * 131 + b.round)) >>> 0;
  const c = pickCallback(after.night, playersOnly(after), after.quoted, now, seed, CALLBACKS.chance);
  if (!c) return { ...after, callback: null };
  const withLine = { ...after, callback: { text: c.text, gameNo: after.night.started, round: b.round }, quoted: [...after.quoted, c.key] };
  // Give Mr. Zam time to finish the line before the round starts.
  const key = (['smarty', 'meld', 'odd', 'fake'] as const).find(k => after[k]);
  const g = key ? after[key] : null;
  if (key && g?.deadline) return { ...withLine, [key]: { ...g, deadline: g.deadline + CALLBACKS.extraMs } };
  return withLine;
}

function step(state: RoomState, action: RoomAction): Result {
  switch (action.type) {
    case 'join': {
      const name = cleanName(action.name);
      if (!name) return fail(state, 'Type a name first.');
      if (state.players.some(p => p.id === action.playerId)) return fail(state, 'Already joined.');
      if (state.players.some(p => p.name === name)) return fail(state, 'That name is taken.');
      const seats = playersOnly(state);
      const audience = seats.length >= MAX_PLAYERS;
      const used = new Set(seats.map(p => p.color));
      const color = PLAYER_COLORS.find(c => !used.has(c)) ?? PLAYER_COLORS[0];
      const player: PublicPlayer = {
        id: action.playerId, name, color, face: seats.length % 8, connected: true, audience,
      };
      const players = [...state.players, player];
      const hostId = state.hostId ?? (audience ? null : player.id);
      // Only seated players get questions: personal material comes from the players.
      const about = audience ? state.about
        : { ...state.about, [player.id]: assignQuestions(state.code, player.id, Object.values(state.about)) };
      return { state: { ...state, players, hostId, about } };
    }

    case 'setConnected': {
      if (!state.players.some(p => p.id === action.playerId)) return fail(state, 'Unknown player.');
      const players = state.players.map(p =>
        p.id === action.playerId ? { ...p, connected: action.connected } : p);
      return { state: { ...state, players } };
    }

    case 'reassignHost': {
      const host = state.players.find(p => p.id === state.hostId);
      if (host?.connected) return { state };
      const next = playersOnly(state).find(p => p.connected);
      return { state: { ...state, hostId: next ? next.id : state.hostId } };
    }

    case 'tick': {
      if (state.phase === 'awards') return awardTick(state, action.now, false);
      if (state.phase !== 'playing') return { state };
      if (state.smarty) {
        const r = smartyReduce(state.smarty, { type: 'tick' }, ctxOf(state, action.now));
        return r.state === state.smarty ? { state } : { state: { ...state, smarty: r.state } };
      }
      if (state.meld) {
        const r = meldReduce(state.meld, { type: 'tick' }, ctxOf(state, action.now));
        return r.state === state.meld ? { state } : { state: { ...state, meld: r.state } };
      }
      if (state.odd) {
        const r = oddReduce(state.odd, { type: 'tick' }, ctxOf(state, action.now));
        return r.state === state.odd ? { state } : { state: { ...state, odd: r.state } };
      }
      if (state.fake) {
        const r = fakeReduce(state.fake, { type: 'tick' }, ctxOf(state, action.now));
        return r.state === state.fake ? { state } : { state: { ...state, fake: r.state } };
      }
      return { state };
    }

    case 'game':
      return gameAction(state, action);

    case 'about':
      return aboutAction(state, action);

    case 'feedback':
      return feedbackAction(state, action);

    default:
      return hostAction(state, action);
  }
}

/** End-of-night feedback from a phone, while the poster is up. Sending again replaces it. */
function feedbackAction(state: RoomState, action: Extract<RoomAction, { type: 'feedback' }>): Result {
  if (!state.players.some(p => p.id === action.playerId)) return fail(state, 'Join first.');
  if (state.phase !== 'awards' || !onPoster(state.whammys)) return fail(state, 'Feedback opens with the movie poster.');
  const games = gamesTonight(state);
  const ratings: Record<string, number> = {};
  if (action.ratings && typeof action.ratings === 'object') {
    for (const [game, n] of Object.entries(action.ratings as Record<string, unknown>)) {
      if (games.includes(game) && Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 5) ratings[game] = n as number;
    }
  }
  const best = cleanFeedback(action.best);
  const change = cleanFeedback(action.change);
  if (!Object.keys(ratings).length && !best && !change) return fail(state, 'Tap some stars first.');
  return { state: { ...state, feedback: { ...state.feedback, [action.playerId]: { ratings, best, change } } } };
}

function ctxOf(state: RoomState, now: number): SmartyCtx {
  const seated = playersOnly(state);
  return {
    now,
    seated: seated.map(p => p.id),
    connected: seated.filter(p => p.connected).map(p => p.id),
    audience: state.players.filter(p => p.audience).map(p => p.id),
  };
}

function gameAction(state: RoomState, action: Extract<RoomAction, { type: 'game' }>): Result {
  if (state.phase !== 'playing' || !(state.smarty || state.meld || state.odd || state.fake)) return fail(state, 'No game is running.');
  const { move, playerId, now } = action;
  const isHost = playerId === state.hostId;
  if (!state.players.some(p => p.id === playerId)) return fail(state, 'Join first.');
  if (state.meld) return meldAction(state, state.meld, action, isHost);
  if (state.odd) return oddAction(state, state.odd, action, isHost);
  if (state.fake) return fakeAction(state, state.fake, action, isHost);
  if (!state.smarty) return fail(state, 'No game is running.');

  if (move?.type === 'again') {
    if (!isHost) return fail(state, 'Only the host can do that.');
    if (state.smarty.phase !== 'final') return fail(state, 'The game is not over yet.');
    const seed = action.seed ?? now;
    const p = personalFor(state, 'smarty-pants', seed, state.smarty.totalRounds);
    const smarty = startSmarty(seed, now, state.played['smarty-pants'], p.custom);
    return { state: { ...state, smarty, played: remember(state, 'smarty-pants', smarty.order), personalUsed: p.used } };
  }
  if (move?.type === 'next' && !isHost) return fail(state, 'Only the host can skip ahead.');

  const input =
    move?.type === 'submit' ? { type: 'submit' as const, playerId, text: String(move.text ?? '') }
    : move?.type === 'bet' ? { type: 'bet' as const, playerId, target: String(move.target ?? '') }
    : move?.type === 'next' ? { type: 'next' as const }
    : null;
  if (!input) return fail(state, 'Unknown move.');
  const r = smartyReduce(state.smarty, input, ctxOf(state, now));
  if (r.error) return fail(state, r.error);
  return { state: { ...state, smarty: r.state } };
}

function meldAction(
  state: RoomState, meld: MeldState, action: Extract<RoomAction, { type: 'game' }>, isHost: boolean,
): Result {
  const { move, playerId, now } = action;
  if (move?.type === 'again') {
    if (!isHost) return fail(state, 'Only the host can do that.');
    if (meld.phase !== 'final') return fail(state, 'The game is not over yet.');
    const seed = action.seed ?? now;
    const p = personalFor(state, 'mind-meld', seed, meld.totalRounds);
    const next = startMeld(seed, now, state.played['mind-meld'], p.custom);
    return { state: { ...state, meld: next, played: remember(state, 'mind-meld', next.order), personalUsed: p.used } };
  }
  if (move?.type === 'next' && !isHost) return fail(state, 'Only the host can skip ahead.');
  const input =
    move?.type === 'lock' ? { type: 'lock' as const, playerId, pos: Number(move.pos) }
    : move?.type === 'next' ? { type: 'next' as const }
    : null;
  if (!input) return fail(state, 'Unknown move.');
  const r = meldReduce(meld, input, ctxOf(state, now));
  if (r.error) return fail(state, r.error);
  return { state: { ...state, meld: r.state } };
}

function oddAction(
  state: RoomState, odd: OddState, action: Extract<RoomAction, { type: 'game' }>, isHost: boolean,
): Result {
  const { move, playerId, now } = action;
  if (move?.type === 'again') {
    if (!isHost) return fail(state, 'Only the host can do that.');
    if (odd.phase !== 'final') return fail(state, 'The game is not over yet.');
    const seed = action.seed ?? now;
    const p = personalFor(state, 'odd-one-out', seed, odd.totalRounds);
    const next = startOdd(seed, ctxOf(state, now), state.played['odd-one-out'], p.custom);
    return { state: { ...state, odd: next, played: remember(state, 'odd-one-out', next.order), personalUsed: p.used } };
  }
  if (move?.type === 'next' && !isHost) return fail(state, 'Only the host can skip ahead.');
  const input =
    move?.type === 'clue' ? { type: 'clue' as const, playerId, text: String(move.text ?? '') }
    : move?.type === 'vote' ? { type: 'vote' as const, playerId, target: String(move.target ?? '') }
    : move?.type === 'guess' ? { type: 'guess' as const, playerId, text: String(move.text ?? '') }
    : move?.type === 'next' ? { type: 'next' as const }
    : null;
  if (!input) return fail(state, 'Unknown move.');
  const r = oddReduce(odd, input, ctxOf(state, now));
  if (r.error) return fail(state, r.error);
  return { state: { ...state, odd: r.state } };
}

function fakeAction(
  state: RoomState, fake: FakeState, action: Extract<RoomAction, { type: 'game' }>, isHost: boolean,
): Result {
  const { move, playerId, now } = action;
  if (move?.type === 'again') {
    if (!isHost) return fail(state, 'Only the host can do that.');
    if (fake.phase !== 'final') return fail(state, 'The game is not over yet.');
    const seed = action.seed ?? now;
    const p = personalFor(state, 'fake-facts', seed, fake.totalRounds);
    const next = startFake(seed, ctxOf(state, now), state.played['fake-facts'], p.custom);
    return { state: { ...state, fake: next, played: remember(state, 'fake-facts', next.order), personalUsed: p.used } };
  }
  if (move?.type === 'next' && !isHost) return fail(state, 'Only the host can skip ahead.');
  const input =
    move?.type === 'lie' ? { type: 'lie' as const, playerId, text: String(move.text ?? '') }
    : move?.type === 'pick' ? { type: 'pick' as const, playerId, choice: String(move.choice ?? '') }
    : move?.type === 'next' ? { type: 'next' as const }
    : null;
  if (!input) return fail(state, 'Unknown move.');
  const r = fakeReduce(fake, input, ctxOf(state, now));
  if (r.error) return fail(state, r.error);
  return { state: { ...state, fake: r.state } };
}

function aboutAction(state: RoomState, action: Extract<RoomAction, { type: 'about' }>): Result {
  const entry = state.about[action.playerId];
  if (!entry) return fail(state, 'No questions for you.');
  if (!entry.asked.includes(action.id)) return fail(state, 'Not one of your questions.');
  if (entry.done.includes(action.id)) return fail(state, 'Already answered.');
  let answers = entry.answers;
  if (action.text !== null) {
    const text = cleanAbout(action.text);
    const problem = aboutProblem(text);
    if (problem) return fail(state, problem);
    answers = { ...answers, [action.id]: text };
  }
  const next: AboutEntry = { ...entry, answers, done: [...entry.done, action.id] };
  return { state: { ...state, about: { ...state.about, [action.playerId]: next } } };
}

/** Rounds per game, so personal rounds never land on the last (double) round. */
const ROUNDS: Record<string, number> = {
  'smarty-pants': SMARTY_ROUNDS, 'mind-meld': MELD_ROUNDS, 'odd-one-out': ODD_ROUNDS, 'fake-facts': FAKE_ROUNDS,
};

/** Personal rounds for a game that's about to start, and the night's used list including them. */
function personalFor(state: RoomState, gameId: string, seed: number, totalRounds: number) {
  const slots = (PERSONAL_SLOTS as Record<string, readonly number[]>)[gameId] ?? [];
  const input = {
    players: playersOnly(state).filter(p => p.connected),
    about: state.about,
    used: state.personalUsed,
    night: state.night,
    seed,
  };
  const n = slots.filter(r => r < totalRounds - 1).length;
  const list: Personal<unknown>[] =
    gameId === 'smarty-pants' ? smartyPersonal(input, n)
    : gameId === 'mind-meld' ? meldPersonal(input, n)
    : gameId === 'odd-one-out' ? oddPersonal(input, n)
    : gameId === 'fake-facts' ? fakePersonal(input, n)
    : [];
  const custom = placeCustom(list.map(x => x.item), slots, totalRounds) as Record<number, any>;
  return { custom, used: [...state.personalUsed, ...list.map(x => x.key)] };
}

function hostAction(
  state: RoomState,
  action: Extract<RoomAction, { playerId: string }>,
): Result {
  if (action.playerId !== state.hostId) return fail(state, 'Only the host can do that.');
  const n = GAMES.length;

  switch (action.type) {
    case 'move':
      if (state.phase !== 'lobby') return fail(state, 'Not picking a game right now.');
      return { state: { ...state, cursor: (state.cursor + action.delta + n) % n } };

    case 'pick':
      if (state.phase !== 'lobby') return fail(state, 'Not picking a game right now.');
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= n) {
        return fail(state, 'No such game.');
      }
      return { state: { ...state, cursor: action.index } };

    case 'select':
      if (state.phase !== 'lobby') return fail(state, 'Not picking a game right now.');
      return { state: { ...state, phase: 'overview', selectedGame: GAMES[state.cursor].id } };

    case 'remove': {
      // Someone went home: the host clears their seat between games (only once their phone is gone).
      const who = state.players.find(p => p.id === action.target);
      if (!who) return fail(state, 'They already left.');
      if (state.phase !== 'lobby' && state.phase !== 'overview') return fail(state, 'Do it between games.');
      if (who.connected) return fail(state, `${who.name} is still here.`);
      const { [who.id]: _a, ...about } = state.about;
      const { [who.id]: _f, ...feedback } = state.feedback;
      return { state: { ...state, players: state.players.filter(p => p.id !== who.id), about, feedback } };
    }

    case 'pause': {
      if (state.phase !== 'playing' && state.phase !== 'awards') return fail(state, 'Nothing to pause.');
      if (action.on) {
        if (state.paused !== null) return { state };
        return { state: { ...state, paused: action.now } };
      }
      if (state.paused === null) return { state };
      // Give back the time the pause took: every clock moves on by that much.
      const d = Math.max(0, action.now - state.paused);
      const shift = <T extends { deadline: number | null }>(g: T | null): T | null => (g && g.deadline !== null ? { ...g, deadline: g.deadline + d } : g);
      return {
        state: {
          ...state, paused: null,
          smarty: shift(state.smarty), meld: shift(state.meld), odd: shift(state.odd), fake: shift(state.fake), whammys: shift(state.whammys),
        },
      };
    }

    case 'back':
      if (state.phase === 'lobby') return fail(state, 'Already in the lobby.');
      return { state: { ...state, paused: null, phase: 'lobby', selectedGame: null, smarty: null, meld: null, odd: null, fake: null, whammys: null } };

    case 'endNight': {
      if (state.phase !== 'lobby') return fail(state, 'Finish the game first.');
      const list = computeWhammys(state.night, state.players);
      if (!list.length) return fail(state, 'Play at least one game first!');
      const poster = computePoster({ night: state.night, players: state.players, awards: list, about: state.about, seed: action.now });
      return { state: { ...state, phase: 'awards', whammys: { list, poster, step: 0, deadline: action.now + WHAMMY_DURATIONS.announce } } };
    }

    case 'awardNext':
      if (state.phase !== 'awards') return fail(state, 'The awards are not on.');
      return awardTick(state, action.now, true);

    case 'mute':
      return { state: { ...state, muted: action.muted === true } };

    case 'pirate':
      if (state.phase === 'playing') return fail(state, 'Change it between games.');
      return { state: { ...state, pirateOn: action.on } };

    case 'start': {
      if (state.phase !== 'overview') return fail(state, 'Pick a game first.');
      const game = GAMES.find(g => g.id === state.selectedGame)!;
      const ready = playersOnly(state).filter(p => p.connected).length;
      if (ready < game.minPlayers) {
        return fail(state, `${game.name} needs at least ${game.minPlayers} players.`);
      }
      const now = action.now ?? 0;
      const seed = action.seed ?? now;
      const history = state.played[game.id] ?? [];
      const p = personalFor(state, game.id, seed, ROUNDS[game.id] ?? 0);
      const smarty = game.id === 'smarty-pants' ? startSmarty(seed, now, history, p.custom) : null;
      const meld = game.id === 'mind-meld' ? startMeld(seed, now, history, p.custom) : null;
      const odd = game.id === 'odd-one-out' ? startOdd(seed, ctxOf(state, now), history, p.custom) : null;
      const fake = game.id === 'fake-facts' ? startFake(seed, ctxOf(state, now), history, p.custom) : null;
      const order = (smarty ?? meld ?? odd ?? fake)!.order;
      return {
        state: { ...state, phase: 'playing', smarty, meld, odd, fake, played: remember(state, game.id, order), personalUsed: p.used },
      };
    }

    default:
      return fail(state, 'Unknown action.');
  }
}

/** How long each part of an award takes on screen (ms); `champion` = Player of the Night before the poster. */
export const WHAMMY_DURATIONS = { announce: 4000, reveal: 6000, champion: 15000 };

/** Move the awards show on: by the clock, or right away when the host taps NEXT. */
function awardTick(state: RoomState, now: number, skip: boolean): Result {
  const w = state.whammys;
  if (!w) return { state };
  const champ = w.list.length * 2 - 1;
  const last = champ + 1; // the poster
  if (w.step >= last) return skip ? fail(state, 'That was the last one!') : { state };
  if (!skip && (w.deadline === null || now < w.deadline)) return { state };
  const step = w.step + 1;
  const deadline = step >= last ? null
    : now + (step === champ ? WHAMMY_DURATIONS.champion : step % 2 ? WHAMMY_DURATIONS.reveal : WHAMMY_DURATIONS.announce);
  return { state: { ...state, whammys: { ...w, step, deadline } } };
}

const onPoster = (w: RoomState['whammys']) => !!w && w.step >= w.list.length * 2;

/** Games played tonight (finished ones), in the order first played. */
function gamesTonight(state: RoomState): string[] {
  return [...new Set(state.night.games.map(g => g.game))];
}

function cleanFeedback(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, FEEDBACK_TEXT_MAX) : '';
}

function feedbackView(state: RoomState, viewer?: string): FeedbackView | null {
  if (state.phase !== 'awards' || !onPoster(state.whammys)) return null;
  const sentIds = Object.keys(state.feedback);
  const here = state.players.filter(p => p.connected || sentIds.includes(p.id));
  return {
    games: gamesTonight(state),
    sent: here.filter(p => sentIds.includes(p.id)).length,
    of: here.length,
    mine: viewer ? state.feedback[viewer] ?? null : null,
  };
}

function whammysView(w: RoomState['whammys'], now: number): WhammysView | null {
  if (!w) return null;
  const onPoster = w.step >= w.list.length * 2;
  const index = Math.min(Math.floor(w.step / 2), w.list.length - 1);
  const revealed = onPoster || w.step % 2 === 1;
  return {
    awards: w.list.slice(0, index + 1).map((a, i) => ({
      ...a, winners: i < index || revealed ? a.winners : null, line: i < index || revealed ? a.line : null,
    })),
    index, revealed, total: w.list.length, done: w.step >= w.list.length * 2 - 1,
    poster: onPoster ? w.poster : null,
    deadline: w.deadline, serverNow: now,
  };
}

/** The view for one screen. `viewer` = the phone's player id (gets its own secrets); omit for the TV. */
export function toView(state: RoomState, now = Date.now(), viewer?: string): RoomView {
  const { smarty, meld, odd, fake, played: _played, night, about, personalUsed: _used, callback, quoted: _quoted, whammys, pirate: _pirate, feedback: _feedback, paused: _paused, ...rest } = state;
  const marks = nightMarks(night);
  const audience = state.players.find(p => p.id === viewer)?.audience ?? false;
  const clock = state.paused ?? now; // paused: every countdown shows the time left when it stopped
  return {
    ...rest,
    players: state.players.map(p => ({ ...p, marks: marks[p.id] ?? {} })),
    about: viewer ? nextQuestion(about[viewer]) : null,
    callback: callbackNow(state, callback),
    recap: state.phase === 'lobby' ? recapOf(night, state.players) : null,
    paused: state.paused !== null,
    whammys: whammysView(whammys, clock),
    pirate: pirateView(state),
    feedback: feedbackView(state, viewer),
    smarty: smarty ? smartyView(smarty, clock) : null,
    meld: meld ? meldView(meld, clock) : null,
    odd: odd ? oddView(odd, clock, viewer, audience) : null,
    fake: fake ? fakeView(fake, clock, viewer) : null,
  };
}

/** The callback line, only while its round intro is on screen. */
function callbackNow(state: RoomState, c: RoomState['callback']): string | null {
  const g = activeGame(state);
  if (!c || !g || g.phase !== 'intro' || g.round !== c.round || state.night.started !== c.gameNo) return null;
  return c.text;
}
