import { beforeEach, describe, expect, it } from 'vitest';
import { loadOddPack } from '../../server/content.ts';
import {
  ODD_DURATIONS, clueProblem, oddReduce, oddView, setOddPack, startOdd,
  type OddCtx, type OddInput, type OddState,
} from '../../server/games/odd.ts';
import type { OddCase } from '../../shared/odd.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';

const CASES: OddCase[] = [
  { id: 'c0', category: 'Things in a bedroom drawer', word: 'Handcuffs', aliases: ['Cuffs'] },
  { id: 'c1', category: 'Hangover cures', word: 'Pedialyte' },
  { id: 'c2', category: 'Bad first-date spots', word: 'Chuck E. Cheese', aliases: ['Chuck E Cheeses'] },
  { id: 'c3', category: 'Breakfast foods', word: 'Waffles' },
  { id: 'c4', category: 'Kitchen gadgets', word: 'Air fryer' },
  { id: 'c5', category: 'Bar games', word: 'Flip cup' },
];

const PLAYERS = ['a', 'b', 'c', 'd'];
const ctx = (now: number, seated = PLAYERS, connected = seated, audience: string[] = []): OddCtx =>
  ({ now, seated, connected, audience });

function play(s: OddState, c: OddCtx, ...inputs: OddInput[]) {
  let error: string | undefined;
  for (const i of inputs) {
    const r = oddReduce(s, i, c);
    s = r.state;
    error = r.error ?? error;
  }
  return { s, error };
}
const clue = (playerId: string, text: string): OddInput => ({ type: 'clue', playerId, text });
const vote = (playerId: string, target: string): OddInput => ({ type: 'vote', playerId, target });
const innocents = (s: OddState) => s.cast.filter(id => id !== s.fakerId);

/** intro → clue → (everyone files) evidence → vote. */
function toVote(seed = 1, audience: string[] = []) {
  let s = startOdd(seed, ctx(0));
  s = play(s, ctx(1), { type: 'next' }).s;
  expect(s.phase).toBe('clue');
  s = play(s, ctx(2, PLAYERS, PLAYERS, audience), ...s.cast.map(id => clue(id, `clue ${id}`))).s;
  expect(s.phase).toBe('evidence');
  s = play(s, ctx(3), { type: 'next' }).s;
  expect(s.phase).toBe('vote');
  return s;
}

describe('Odd One Out', () => {
  beforeEach(() => setOddPack(CASES));

  it('plays 4 rounds, each with a different faker, the last one doubled', () => {
    let s = startOdd(7, ctx(0));
    const fakers = new Set<string>();
    const words = new Set<string>();
    let now = 0;
    for (let guard = 0; s.phase !== 'final' && guard < 200; guard++) {
      if (s.phase === 'intro') { fakers.add(s.fakerId!); words.add(oddView(s, now).category); }
      now = (s.deadline ?? now) + ODD_DURATIONS.grace;
      s = play(s, ctx(now), { type: 'tick' }).s;
    }
    expect(s.phase).toBe('final');
    expect(fakers.size).toBe(4);
    expect(words.size).toBe(4);
    expect(s.totalRounds).toBe(4);
  });

  it('the TV never sees the word or the faker before the reveal; each phone sees only its own card', () => {
    const s = startOdd(3, ctx(0));
    const tv = oddView(s, 0);
    expect(tv.me).toBeNull();
    expect(JSON.stringify(tv)).not.toContain('Handcuffs');
    expect(JSON.stringify(tv)).not.toMatch(/Pedialyte|Chuck|Waffles|fryer|Flip cup/);
    expect(tv.fakerId).toBeNull();
    const faker = oddView(s, 0, s.fakerId!);
    expect(faker.me).toEqual({ faker: true, word: null });
    const other = oddView(s, 0, innocents(s)[0]);
    expect(other.me?.faker).toBe(false);
    expect(other.me?.word).toBeTruthy();
    expect(oddView(s, 0, 'audience-1', true).me).toEqual({ faker: false, word: other.me!.word });
    expect(oddView(s, 0, 'late-joiner').me).toBeNull(); // not in this round's cast
  });

  it('blocks clues that give the word away (typos too), but never checks the faker', () => {
    const c = CASES[0];
    expect(clueProblem('handcuffs', c, true)).toMatch(/Too close/);
    expect(clueProblem('handcufs', c, true)).toMatch(/Too close/);
    expect(clueProblem('CUFFS', c, true)).toMatch(/Too close/);
    expect(clueProblem('kinky cuffs', c, true)).toMatch(/Too close/);
    expect(clueProblem('police', c, true)).toBeNull();
    expect(clueProblem('handcuffs', c, false)).toBeNull();
    expect(clueProblem('one two three four', c, true)).toMatch(/Three words/);
    expect(clueProblem('x'.repeat(25), c, true)).toMatch(/under 24/);
    expect(clueProblem('', c, true)).toMatch(/Type a clue/);
  });

  it('clues: one each, only the cast, ends early when everyone is in; evidence shows them all', () => {
    let s = startOdd(1, ctx(0));
    s = play(s, ctx(1), { type: 'next' }).s;
    expect(play(s, ctx(2), clue('zed', 'hi')).error).toMatch(/not in this case/);
    s = play(s, ctx(2), clue('a', 'shiny')).s;
    expect(play(s, ctx(2), clue('a', 'again')).error).toMatch(/already/);
    expect(s.phase).toBe('clue');
    // d has dropped: the round doesn't wait for them
    s = play(s, ctx(3, PLAYERS, ['a', 'b', 'c']), clue('b', 'metal'), clue('c', 'police')).s;
    expect(s.phase).toBe('evidence');
    const v = oddView(s, 3);
    expect(v.clues).toHaveLength(4);
    expect(v.clues.find(x => x.playerId === 'd')?.text).toBeNull();
    expect(v.clues.find(x => x.playerId === 'a')?.text).toBe('SHINY');
  });

  it('caught faker: voters for them get 100; a right guess steals 150', () => {
    let s = toVote(1);
    const f = s.fakerId!;
    const [x, y, z] = innocents(s);
    expect(play(s, ctx(4), vote(x, x)).error).toMatch(/yourself/);
    s = play(s, ctx(4), vote(x, f), vote(y, f), vote(z, x), vote(f, y)).s;
    expect(s.phase).toBe('verdict');
    const v = oddView(s, 4);
    expect(v).toMatchObject({ arrested: f, caught: true, fakerId: f, word: null });
    expect(v.roundGain).toEqual({});
    s = play(s, ctx(5), { type: 'next' }).s;
    expect(s.phase).toBe('guess');
    expect(play(s, ctx(6), { type: 'guess', playerId: x, text: 'x' }).error).toMatch(/Only the faker/);
    const word = oddView(s, 6, x).me!.word!;
    s = play(s, ctx(6), { type: 'guess', playerId: f, text: word.toLowerCase().slice(0, -1) + 'z' }).s; // one typo
    expect(s.phase).toBe('reveal');
    expect(s.guessRight).toBe(true);
    expect(s.roundGain).toEqual({ [x]: 100, [y]: 100, [z]: 0, [f]: 150 });
    expect(oddView(s, 7).word).toBe(word);
  });

  it('caught faker with a wrong guess gets nothing', () => {
    let s = toVote(2);
    const f = s.fakerId!;
    s = play(s, ctx(4), ...innocents(s).map(id => vote(id, f)), vote(f, innocents(s)[0])).s;
    s = play(s, ctx(5), { type: 'next' }, { type: 'guess', playerId: f, text: 'banana hammock' }).s;
    expect(s.guessRight).toBe(false);
    expect(s.roundGain[f]).toBe(0);
    expect(innocents(s).every(id => s.roundGain[id] === 100)).toBe(true);
  });

  it('wrong arrest: the faker escapes with 250, scored only at the reveal', () => {
    let s = toVote(3);
    const f = s.fakerId!;
    const [x, y, z] = innocents(s);
    s = play(s, ctx(4), vote(x, y), vote(y, z), vote(z, y), vote(f, y)).s;
    expect(oddView(s, 4)).toMatchObject({ arrested: y, caught: false, fakerId: null });
    expect(s.scores[f] ?? 0).toBe(0); // a score jump on the TV would give them away
    s = play(s, ctx(5), { type: 'next' }).s;
    expect(s.phase).toBe('reveal');
    expect(s.roundGain).toEqual({ [x]: 0, [y]: 0, [z]: 0, [f]: 250 });
    expect(oddView(s, 5).fakerId).toBe(f);
  });

  it('a tie at the top is a hung jury: the faker walks', () => {
    let s = toVote(4);
    const f = s.fakerId!;
    const [x, y, z] = innocents(s);
    s = play(s, ctx(4), vote(x, f), vote(y, f), vote(z, x), vote(f, x)).s;
    expect(s.arrested).toBeNull();
    expect(s.caught).toBe(false);
  });

  it('the audience favourite counts as one extra vote and can break a tie', () => {
    let s = toVote(4, ['p1', 'p2', 'p3']);
    const f = s.fakerId!;
    const [x, y, z] = innocents(s);
    const crowd = ctx(4, PLAYERS, PLAYERS, ['p1', 'p2', 'p3']);
    s = play(s, crowd, vote('p1', f), vote('p2', f), vote('p3', x)).s;
    expect(oddView(s, 4).audienceIn).toBe(3);
    s = play(s, crowd, vote(x, f), vote(y, f), vote(z, x), vote(f, x)).s;
    expect(s).toMatchObject({ crowdVote: f, arrested: f, caught: true });
  });

  it('the last round is double', () => {
    let s = startOdd(5, ctx(0));
    let now = 0;
    while (s.round < 3) { now = (s.deadline ?? now) + 600; s = play(s, ctx(now), { type: 'tick' }).s; }
    expect(oddView(s, now).double).toBe(true);
    s = play(s, ctx(now), { type: 'next' }).s;
    s = play(s, ctx(now), ...s.cast.map(id => clue(id, `clue ${id}`)), { type: 'next' }).s;
    const f = s.fakerId!;
    const [x, y, z] = innocents(s);
    s = play(s, ctx(now), vote(x, y), vote(y, x), vote(z, y), vote(f, y), { type: 'next' }).s;
    expect(s.roundGain[f]).toBe(500);
  });

  it('times out cleanly when nobody does anything', () => {
    let s = startOdd(6, ctx(0));
    let now = 0;
    const seen: string[] = [];
    while (s.round === 0) {
      seen.push(s.phase);
      now = (s.deadline ?? now) + ODD_DURATIONS.grace;
      s = play(s, ctx(now), { type: 'tick' }).s;
    }
    expect(seen).toEqual(['intro', 'clue', 'evidence', 'vote', 'verdict', 'reveal', 'scores']);
  });

  it('loads the real pack', () => {
    const pack = loadOddPack('content/odd-one-out.json');
    expect(pack.length).toBeGreaterThanOrEqual(40);
    expect(pack.every(c => c.word && c.category)).toBe(true);
  });
});

describe('Odd One Out in a room', () => {
  beforeEach(() => setOddPack(CASES));

  function room(): RoomState {
    let s = createRoom('ABCD');
    const run = (a: RoomAction) => { const r = reduce(s, a); expect(r.error).toBeUndefined(); s = r.state; };
    for (const [id, name] of [['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D']]) run({ type: 'join', playerId: id, name });
    run({ type: 'pick', playerId: 'a', index: 2 });
    run({ type: 'select', playerId: 'a' });
    run({ type: 'start', playerId: 'a', now: 0, seed: 9 });
    return s;
  }

  it('starts, keeps secrets per viewer, and only the host can skip or play again', () => {
    let s = room();
    expect(s.odd?.phase).toBe('intro');
    const tv = toView(s, 0);
    expect(tv.odd?.me).toBeNull();
    const faker = s.odd!.fakerId!;
    expect(toView(s, 0, faker).odd?.me?.faker).toBe(true);
    const nonHost = ['b', 'c', 'd'].find(id => id !== faker) ?? 'b';
    expect(reduce(s, { type: 'game', playerId: nonHost, move: { type: 'next' }, now: 1 }).error).toMatch(/host/);
    s = reduce(s, { type: 'game', playerId: 'a', move: { type: 'next' }, now: 1 }).state;
    expect(s.odd?.phase).toBe('clue');
    expect(reduce(s, { type: 'game', playerId: 'a', move: { type: 'again' }, now: 2 }).error).toMatch(/not over/);
    s = reduce(s, { type: 'back', playerId: 'a' }).state;
    expect(s.odd).toBeNull();
  });
});
