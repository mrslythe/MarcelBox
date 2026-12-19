// The WHAMMYs: who wins what, and the awards show in the room.
import { beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { computeWhammys } from '../../server/whammys.ts';
import type { Night } from '../../server/night.ts';

const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];
beforeEach(() => {
  setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
});
const P = (ids: string[]) => ids.map((id, n) => ({ id, name: id.toUpperCase(), color: '#fff', face: n, connected: true, audience: false }));
const fake = (lies: { text: string; authors: string[]; fooled: string[] }[], truthPickers: string[] = [], gameNo = 1) => ({
  game: 'fake-facts' as const, fact: 'F ____.', truth: 'T', lies: lies.map(l => ({ ...l, crowd: 0 })), truthPickers,
  at: 0, gameNo, round: 1, totalRounds: 5, double: false, gain: {},
});

describe('computeWhammys', () => {
  it('nothing before a game ends', () => {
    expect(computeWhammys({ started: 1, rounds: [], games: [] }, P(['a', 'b', 'c']))).toEqual([]);
  });

  it('awards from the stats, Player of the Night last', () => {
    const night: Night = {
      started: 1,
      games: [{ at: 0, game: 'fake-facts', gameNo: 1, scores: { a: 500, b: 100, c: 300 }, winners: ['a'] }],
      rounds: [
        fake([{ text: 'x', authors: ['a'], fooled: ['b', 'c'] }]),
        fake([{ text: 'y', authors: ['a'], fooled: ['b'] }, { text: 'z', authors: ['c'], fooled: [] }], ['c']),
      ],
    };
    const w = computeWhammys(night, P(['a', 'b', 'c']));
    expect(w[0]).toMatchObject({ id: 'liar', title: 'Best Liar', winners: ['a'], line: 'fooled 3 people with fake facts' });
    expect(w[1]).toMatchObject({ id: 'gullible', winners: ['b'], line: 'fell for 2 fake facts' });
    expect(w.at(-1)).toMatchObject({ id: 'champion', title: 'Player of the Night', winners: ['a'], line: 'won 1 game with 500 points' });
    expect(w.at(-1)!.nominees).toEqual(['a', 'b', 'c']);
    // Nominees never give away the winner by their order: seat order.
    for (const a of w) expect([...a.nominees]).toEqual(['a', 'b', 'c'].filter(id => a.nominees.includes(id)));
  });

  it('spreads awards around while someone has none', () => {
    const night: Night = {
      started: 1,
      games: [{ at: 0, game: 'fake-facts', gameNo: 1, scores: { a: 1, b: 0, c: 0 }, winners: ['a'] }],
      rounds: [fake([{ text: 'x', authors: ['a'], fooled: ['b'] }]), fake([{ text: 'y', authors: ['c'], fooled: ['a'] }])],
    };
    // a fooled 1 and fell for 1; c fooled 1 too (tie) -> Best Liar goes to a & c; Most Gullible to a & b.
    const w = computeWhammys(night, P(['a', 'b', 'c']));
    expect(w[0].winners).toEqual(['a', 'c']);
    expect(w[0].line).toBe('fooled 1 person with fake facts');
  });
});

let t = 0;
function act(s: RoomState, a: RoomAction): RoomState {
  const r = reduce(s, a);
  expect(r.error, JSON.stringify(a)).toBeUndefined();
  return r.state;
}
const tick = (s: RoomState) => reduce(s, { type: 'tick', now: (t += 1_000_000) }).state;

function afterOneGame(): RoomState {
  let s = createRoom('WHAM');
  for (const id of ['a', 'b', 'c']) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
  s = act(s, { type: 'select', playerId: 'a' });
  s = act(s, { type: 'start', playerId: 'a', now: t, seed: 3 });
  for (let i = 0; i < 300 && s.smarty!.phase !== 'final'; i++) {
    if (s.smarty!.phase === 'answer' && !s.smarty!.answers.a) {
      s = act(s, { type: 'game', playerId: 'a', move: { type: 'submit', text: 'Red' }, now: t });
      s = act(s, { type: 'game', playerId: 'b', move: { type: 'submit', text: 'Puce' }, now: t });
    }
    s = tick(s);
  }
  return act(s, { type: 'back', playerId: 'a' });
}

describe('the awards show', () => {
  it('only the host, only from the lobby, only after a game', () => {
    let s = createRoom('WHAM');
    for (const id of ['a', 'b', 'c']) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
    expect(reduce(s, { type: 'endNight', playerId: 'a', now: t }).error).toBe('Play at least one game first!');
    s = afterOneGame();
    expect(reduce(s, { type: 'endNight', playerId: 'b', now: t }).error).toBe('Only the host can do that.');
    s = act(s, { type: 'endNight', playerId: 'a', now: t });
    expect(s.phase).toBe('awards');
  });

  it('announce, reveal, next ... then Player of the Night; winners hidden until revealed', () => {
    let s = act(afterOneGame(), { type: 'endNight', playerId: 'a', now: t });
    const total = s.whammys!.list.length;
    expect(total).toBeGreaterThanOrEqual(2);
    let v = toView(s, t).whammys!;
    expect(v).toMatchObject({ index: 0, revealed: false, done: false, total });
    expect(v.awards[0].winners).toBeNull();
    expect(v.awards).toHaveLength(1); // nothing about later awards
    s = tick(s);
    v = toView(s, t).whammys!;
    expect(v.revealed).toBe(true);
    expect(v.awards[0].winners!.length).toBeGreaterThan(0);
    s = act(s, { type: 'awardNext', playerId: 'a', now: t }); // host skips ahead
    expect(toView(s, t).whammys).toMatchObject({ index: 1, revealed: false });
    for (let i = 0; i < 40; i++) s = tick(s);
    v = toView(s, t).whammys!;
    expect(v.done).toBe(true);
    expect(v.awards.at(-1)).toMatchObject({ title: 'Player of the Night', winners: ['b'] });
    // ...then the movie poster (by the clock here; the host can also tap NEXT).
    expect(v.poster).not.toBeNull();
    expect(v.poster!.stars).toEqual(['b']);
    expect(reduce(s, { type: 'awardNext', playerId: 'a', now: t }).error).toBe('That was the last one!');
  });

  it('Player of the Night waits a while, the host can jump to the poster', () => {
    let s = act(afterOneGame(), { type: 'endNight', playerId: 'a', now: t });
    const champ = s.whammys!.list.length * 2 - 1;
    while (s.whammys!.step < champ) s = act(s, { type: 'awardNext', playerId: 'a', now: t });
    expect(toView(s, t).whammys).toMatchObject({ done: true, poster: null });
    expect(s.whammys!.deadline).toBe(t + 15000);
    s = act(s, { type: 'awardNext', playerId: 'a', now: t });
    expect(toView(s, t).whammys!.poster).toMatchObject({ stars: ['b'] });
    expect(toView(s, t).whammys).toMatchObject({ done: true, revealed: true, index: s.whammys!.list.length - 1 });
  });

  it('back to the lobby keeps the night going', () => {
    let s = act(afterOneGame(), { type: 'endNight', playerId: 'a', now: t });
    s = act(s, { type: 'back', playerId: 'a' });
    expect(s.phase).toBe('lobby');
    expect(s.whammys).toBeNull();
    expect(s.night.games).toHaveLength(1);
  });
});
