import { beforeEach, describe, expect, it } from 'vitest';
import { loadMeldPack } from '../../server/content.ts';
import {
  MELD_DURATIONS, meldReduce, meldView, setMeldPack, startMeld,
  type MeldCtx, type MeldInput, type MeldState,
} from '../../server/games/meld.ts';
import { bandPoints, type MeldPrompt } from '../../shared/meld.ts';
import { createRoom, reduce, type RoomAction, type RoomState } from '../../server/room.ts';

const PROMPTS: MeldPrompt[] = Array.from({ length: 8 }, (_, i) => ({
  id: `p${i}`, left: 'Mild', right: 'A crime', clue: `Clue ${i}`,
}));

const ctx = (now: number, seated = ['a', 'b', 'c'], connected = seated, audience: string[] = []): MeldCtx =>
  ({ now, seated, connected, audience });

function play(s: MeldState, c: MeldCtx, ...inputs: MeldInput[]) {
  let error: string | undefined;
  for (const i of inputs) ({ state: s, error } = meldReduce(s, i, c));
  return { s, error };
}
const toAnswer = (seed = 1) => play(startMeld(seed, 0), ctx(MELD_DURATIONS.intro), { type: 'tick' }).s;
const lock = (playerId: string, pos: number): MeldInput => ({ type: 'lock', playerId, pos });

describe('Mind Meld', () => {
  beforeEach(() => setMeldPack(PROMPTS));

  it('scores by distance bands', () => {
    expect([0, 4, 4.1, 9, 15, 22, 22.1].map(bandPoints)).toEqual([100, 100, 60, 60, 30, 10, 0]);
  });

  it('plays 6 rounds with different prompts, last one doubled', () => {
    let s = startMeld(3, 0);
    expect(s.totalRounds).toBe(6);
    const clues = new Set<string>();
    let now = 0;
    for (let guard = 0; s.phase !== 'final' && guard < 100; guard++) {
      clues.add(meldView(s, now).clue);
      now = (s.deadline ?? now) + MELD_DURATIONS.grace;
      s = play(s, ctx(now), { type: 'tick' }).s;
    }
    expect(s.phase).toBe('final');
    expect(clues.size).toBe(6);
  });

  it('target is the average; closeness scores; ends early when everyone locked in', () => {
    let s = toAnswer();
    s = play(s, ctx(5000), lock('a', 40), lock('b', 50)).s;
    expect(s.phase).toBe('answer');
    s = play(s, ctx(5100), lock('c', 90)).s;
    expect(s.phase).toBe('reveal');
    expect(s.target).toBe(60);
    const by = Object.fromEntries(s.results.map(r => [r.playerId, r]));
    expect(by.a).toMatchObject({ distance: 20, points: 10 });
    expect(by.b).toMatchObject({ distance: 10, points: 30 });
    expect(by.c).toMatchObject({ distance: 30, points: 0 });
    expect(s.results.map(r => r.playerId)).toEqual(['c', 'a', 'b']); // reveal far → close
    expect(s.scores).toEqual({ a: 10, b: 30, c: 0 });
    expect(s.meld).toBe(false);
  });

  it('MIND MELD gives everyone +50 when all are within 20', () => {
    let s = toAnswer();
    s = play(s, ctx(5000), lock('a', 50), lock('b', 60), lock('c', 70)).s;
    expect(s.meld).toBe(true);
    expect(s.scores).toEqual({ a: 80, b: 150, c: 80 }); // 30+50, 100+50, 30+50
  });

  it('the audience average counts as one extra vote', () => {
    let s = toAnswer();
    const c = ctx(5000, ['a', 'b', 'c'], ['a', 'b', 'c'], ['x', 'y']);
    s = play(s, c, lock('x', 100), lock('y', 100)).s;
    expect(s.phase).toBe('answer'); // audience doesn't end the round
    s = play(s, c, lock('a', 0), lock('b', 0), lock('c', 0)).s;
    expect(s.audiencePos).toBe(100);
    expect(s.target).toBe(25);
    expect(s.scores.x).toBeUndefined();
  });

  it('rejects double locks, bad positions, late locks and strangers', () => {
    let s = toAnswer();
    const d = s.deadline!;
    s = play(s, ctx(5000), lock('a', 10)).s;
    expect(play(s, ctx(5000), lock('a', 20)).error).toMatch(/already/);
    expect(play(s, ctx(5000), lock('b', 101)).error).toBeTruthy();
    expect(play(s, ctx(5000), lock('b', NaN)).error).toBeTruthy();
    expect(play(s, ctx(5000), lock('zz', 5)).error).toMatch(/Join/);
    expect(play(s, ctx(d + MELD_DURATIONS.grace - 1), lock('b', 5)).error).toBeUndefined();
    expect(play(s, ctx(d + MELD_DURATIONS.grace + 1), lock('b', 5)).error).toMatch(/late/);
  });

  it('timeout: silent players get 0 and are left out of the average', () => {
    let s = toAnswer();
    s = play(s, ctx(5000), lock('a', 30), lock('b', 50)).s;
    s = play(s, ctx(s.deadline! + MELD_DURATIONS.grace), { type: 'tick' }).s;
    expect(s.phase).toBe('reveal');
    expect(s.target).toBe(40);
    expect(s.scores.c).toBe(0);
  });

  it('disconnected players are not waited for', () => {
    let s = toAnswer();
    s = play(s, ctx(5000, ['a', 'b', 'c'], ['a', 'b']), lock('a', 30), lock('b', 50)).s;
    expect(s.phase).toBe('reveal');
  });

  it('doubles the last round, bonus included', () => {
    let s: MeldState = { ...startMeld(1, 0), round: 5 };
    s = play(s, ctx(1), { type: 'next' }).s;
    s = play(s, ctx(2), lock('a', 50), lock('b', 50), lock('c', 50)).s;
    expect(s.scores.a).toBe(300);
    expect(meldView(s, 0).double).toBe(true);
  });

  it('hides positions until the reveal', () => {
    let s = toAnswer();
    s = play(s, ctx(5000), lock('a', 37)).s;
    const v = meldView(s, 5000);
    expect(v.submitted).toEqual(['a']);
    expect(v.results).toEqual([]);
    expect(v.target).toBeNull();
    expect(JSON.stringify(v)).not.toContain('37');
  });

  it('host can skip intro, reveal and scores but not the answer phase', () => {
    const s = startMeld(1, 0);
    const a = play(s, ctx(1), { type: 'next' }).s;
    expect(a.phase).toBe('answer');
    expect(play(a, ctx(2), { type: 'next' }).error).toBeTruthy();
  });
});

describe('room + Mind Meld', () => {
  beforeEach(() => setMeldPack(PROMPTS));
  const run = (state: RoomState, ...actions: RoomAction[]) => {
    let error: string | undefined;
    for (const a of actions) ({ state, error } = reduce(state, a));
    return { state, error };
  };

  it('starts, routes moves, ticks, plays again and goes back', () => {
    let { state } = run(createRoom('BCDF'),
      { type: 'join', playerId: 'h', name: 'H' }, { type: 'join', playerId: 'p', name: 'P' },
      { type: 'join', playerId: 'q', name: 'Q' },
      { type: 'move', playerId: 'h', delta: 1 }, { type: 'select', playerId: 'h' },
      { type: 'start', playerId: 'h', now: 0, seed: 4 });
    expect(state.selectedGame).toBe('mind-meld');
    expect(state.meld?.phase).toBe('intro');
    expect(state.smarty).toBeNull();
    state = run(state, { type: 'tick', now: MELD_DURATIONS.intro }).state;
    expect(state.meld?.phase).toBe('answer');
    state = run(state,
      { type: 'game', playerId: 'h', move: { type: 'lock', pos: 50 }, now: 5000 },
      { type: 'game', playerId: 'p', move: { type: 'lock', pos: 50 }, now: 5000 },
      { type: 'game', playerId: 'q', move: { type: 'lock', pos: 50 }, now: 5000 }).state;
    expect(state.meld?.phase).toBe('reveal');
    expect(run(state, { type: 'game', playerId: 'h', move: { type: 'again' }, now: 1 }).error).toMatch(/not over/);
    expect(run(state, { type: 'game', playerId: 'p', move: { type: 'next' }, now: 1 }).error).toMatch(/host/);
    state = run(state, { type: 'back', playerId: 'h' }).state;
    expect(state.meld).toBeNull();
  });
});

describe('Mind Meld content pack', () => {
  it('loads at least 40 prompts', () => {
    expect(loadMeldPack('content/mind-meld.json').length).toBeGreaterThanOrEqual(40);
  });
});
