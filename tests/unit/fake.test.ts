import { beforeEach, describe, expect, it } from 'vitest';
import { loadFakePack } from '../../server/content.ts';
import {
  FAKE_DURATIONS, fakeReduce, fakeView, lieProblem, setFakePack, startFake,
  type FakeCtx, type FakeInput, type FakeState,
} from '../../server/games/fake.ts';
import type { FakeFact } from '../../shared/fake.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';

const FACTS: FakeFact[] = Array.from({ length: 7 }, (_, i) => ({
  id: `f${i}`, fact: `Test fact ${i} is ____.`, answer: i === 0 ? 'Holy water' : `Truth ${i}`,
}));

const PLAYERS = ['a', 'b', 'c', 'd'];
const ctx = (now: number, seated = PLAYERS, connected = seated, audience: string[] = []): FakeCtx =>
  ({ now, seated, connected, audience });

function play(s: FakeState, c: FakeCtx, ...inputs: FakeInput[]) {
  let error: string | undefined;
  for (const i of inputs) {
    const r = fakeReduce(s, i, c);
    s = r.state;
    error = r.error ?? error;
  }
  return { s, error };
}
const lie = (playerId: string, text: string): FakeInput => ({ type: 'lie', playerId, text });
const pick = (playerId: string, choice: string): FakeInput => ({ type: 'pick', playerId, choice });
const truthId = (s: FakeState) => s.clippings.find(c => c.truth)!.id;
const lieOf = (s: FakeState, author: string) => s.clippings.find(c => c.authors.includes(author))!.id;

/** intro → write → (everyone lies) pick. */
function toPick(seed = 1, lies: Record<string, string> = { a: 'Gum', b: 'Snuff', c: 'Beer', d: 'Tickets' }) {
  let s = startFake(seed, ctx(0));
  s = play(s, ctx(1), { type: 'next' }).s;
  expect(s.phase).toBe('write');
  s = play(s, ctx(2), ...Object.entries(lies).map(([id, t]) => lie(id, t))).s;
  expect(s.phase).toBe('pick');
  return s;
}

describe('Fake Facts', () => {
  beforeEach(() => setFakePack(FACTS));

  it('plays 5 rounds with different facts, the last one doubled', () => {
    let s = startFake(3, ctx(0));
    const facts = new Set<string>();
    let now = 0;
    for (let guard = 0; s.phase !== 'final' && guard < 200; guard++) {
      facts.add(fakeView(s, now).fact);
      now = (s.deadline ?? now) + FAKE_DURATIONS.grace;
      s = play(s, ctx(now), { type: 'tick' }).s;
    }
    expect(s.phase).toBe('final');
    expect(facts.size).toBe(5);
  });

  it('refuses a lie that is really the truth (typos too)', () => {
    const f = FACTS[0];
    expect(lieProblem('holy water', f)).toMatch(/Too close/);
    expect(lieProblem('Holy watr', f)).toMatch(/Too close/);
    expect(lieProblem('Holy smoke', f)).toBeNull();
    expect(lieProblem('x'.repeat(41), f)).toMatch(/under 40/);
    expect(lieProblem('', f)).toMatch(/Type a lie/);
  });

  it('lies: one each, cast only, ends early; same lie twice = one shared clipping', () => {
    let s = startFake(1, ctx(0));
    s = play(s, ctx(1), { type: 'next' }).s;
    expect(play(s, ctx(2), lie('zed', 'x')).error).toMatch(/next round/);
    s = play(s, ctx(2), lie('a', 'Chewing gum.')).s;
    expect(play(s, ctx(2), lie('a', 'again')).error).toMatch(/already/);
    s = play(s, ctx(3, PLAYERS, ['a', 'b', 'c']), lie('b', 'chewing  GUM'), lie('c', 'Snuff')).s;
    expect(s.phase).toBe('pick');
    expect(s.clippings).toHaveLength(3); // GUM (a+b), SNUFF, the truth
    const gum = s.clippings.find(c => c.text === 'CHEWING GUM')!;
    expect(gum.authors).toEqual(['a', 'b']);
  });

  it('nobody can tell the truth or the authors before the reveal; each phone knows its own clipping', () => {
    const s = toPick(2);
    const tv = fakeView(s, 3);
    expect(tv.me).toBeNull();
    expect(tv.results).toEqual([]);
    expect(tv.answer).toBeNull();
    expect(Object.keys(tv.choices[0]).sort()).toEqual(['id', 'text']);
    expect(JSON.stringify(tv)).not.toMatch(/truth"|authors/);
    expect(fakeView(s, 3, 'a').me).toMatchObject({ lie: 'GUM', choice: lieOf(s, 'a'), pick: null });
  });

  it('scores: +100 for the truth, +50 per player fooled, +25 per audience member fooled', () => {
    let s = toPick(3);
    const aud = ctx(4, PLAYERS, PLAYERS, ['p1', 'p2']);
    expect(play(s, aud, pick('a', lieOf(s, 'a'))).error).toMatch(/your own/);
    s = play(s, aud, pick('p1', lieOf(s, 'a')), pick('p2', truthId(s))).s;
    expect(fakeView(s, 4).audienceIn).toBe(2);
    s = play(s, aud, pick('a', truthId(s)), pick('b', lieOf(s, 'a')), pick('c', lieOf(s, 'a')), pick('d', lieOf(s, 'b'))).s;
    expect(s.phase).toBe('reveal');
    expect(s.roundGain).toEqual({ a: 100 + 50 + 50 + 25, b: 50, c: 0, d: 0 });
    const v = fakeView(s, 5);
    // Reveal order: picked lies, fewest pickers first, then the truth. Unpicked lies (c, d) aren't in it.
    expect(v.results.map(r => r.truth ? 'TRUTH' : r.text)).toEqual(['SNUFF', 'GUM', 'TRUTH']);
    expect(v.results[1]).toMatchObject({ authors: ['a'], pickers: ['b', 'c'], crowd: 1 });
    expect(v.answer).toBe(FACTS[s.order[0]].answer.toUpperCase());
    // seat scores don't move until the reveal is over
    expect(v.scores.a ?? 0).toBe(0);
    s = play(s, ctx(6), { type: 'next' }).s;
    expect(fakeView(s, 6).scores.a).toBe(225);
  });

  it('a shared lie pays both authors', () => {
    let s = toPick(4, { a: 'Gum', b: 'gum', c: 'Snuff', d: 'Beer' });
    s = play(s, ctx(4), pick('a', truthId(s)), pick('b', truthId(s)), pick('c', lieOf(s, 'a')), pick('d', lieOf(s, 'a'))).s;
    expect(s.roundGain).toEqual({ a: 200, b: 200, c: 0, d: 0 });
  });

  it('the last round is double', () => {
    let s = startFake(5, ctx(0));
    let now = 0;
    while (s.round < 4) { now = (s.deadline ?? now) + 600; s = play(s, ctx(now), { type: 'tick' }).s; }
    expect(fakeView(s, now).double).toBe(true);
    s = play(s, ctx(now), { type: 'next' }, lie('a', 'Gum'), lie('b', 'Snuff'), lie('c', 'Beer'), lie('d', 'Rum')).s;
    s = play(s, ctx(now), pick('a', truthId(s)), pick('b', lieOf(s, 'a')), pick('c', truthId(s)), pick('d', truthId(s))).s;
    expect(s.roundGain).toEqual({ a: 300, b: 0, c: 200, d: 200 });
  });

  it('times out cleanly when nobody does anything (just the truth on the board)', () => {
    let s = startFake(6, ctx(0));
    let now = 0;
    const seen: string[] = [];
    while (s.round === 0) {
      seen.push(s.phase);
      if (s.phase === 'pick') expect(s.clippings).toHaveLength(1);
      now = (s.deadline ?? now) + FAKE_DURATIONS.grace;
      s = play(s, ctx(now), { type: 'tick' }).s;
    }
    expect(seen).toEqual(['intro', 'write', 'pick', 'reveal', 'scores']);
  });

  it('loads the real pack', () => {
    const pack = loadFakePack('content/fake-facts.json');
    expect(pack.length).toBeGreaterThanOrEqual(40);
    expect(pack.every(f => f.fact.includes('____'))).toBe(true);
  });
});

describe('Fake Facts in a room', () => {
  beforeEach(() => setFakePack(FACTS));

  function room(): RoomState {
    let s = createRoom('ABCD');
    const run = (a: RoomAction) => { const r = reduce(s, a); expect(r.error).toBeUndefined(); s = r.state; };
    for (const [id, name] of [['a', 'A'], ['b', 'B'], ['c', 'C']]) run({ type: 'join', playerId: id, name });
    run({ type: 'pick', playerId: 'a', index: 3 });
    run({ type: 'select', playerId: 'a' });
    run({ type: 'start', playerId: 'a', now: 0, seed: 9 });
    return s;
  }

  it('starts, gives each phone its own view, only the host skips', () => {
    let s = room();
    expect(s.fake?.phase).toBe('intro');
    expect(toView(s, 0).fake?.me).toBeNull();
    expect(toView(s, 0, 'b').fake?.me).toMatchObject({ lie: null });
    expect(reduce(s, { type: 'game', playerId: 'b', move: { type: 'next' }, now: 1 }).error).toMatch(/host/);
    s = reduce(s, { type: 'game', playerId: 'a', move: { type: 'next' }, now: 1 }).state;
    s = reduce(s, { type: 'game', playerId: 'b', move: { type: 'lie', text: 'Gum' }, now: 2 }).state;
    expect(toView(s, 2, 'b').fake?.me?.lie).toBe('GUM');
    expect(reduce(s, { type: 'game', playerId: 'a', move: { type: 'again' }, now: 2 }).error).toMatch(/not over/);
    s = reduce(s, { type: 'back', playerId: 'a' }).state;
    expect(s.fake).toBeNull();
  });
});
