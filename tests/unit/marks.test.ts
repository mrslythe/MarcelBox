// Avatar marks: rules from tonight's stats, and they reach every screen through the view.
import { beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { marksFor } from '../../server/marks.ts';
import { nightStats, type PlayerStats } from '../../server/night.ts';

const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];
beforeEach(() => {
  setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
});

const base = nightStats({ started: 0, rounds: [], games: [{ at: 0, game: 'smarty-pants', gameNo: 1, scores: { x: 0 }, winners: [] }] }).x;
const stats = (over: Partial<PlayerStats>): PlayerStats => ({ ...base, ...over });

describe('mark rules', () => {
  it('nothing happened, no marks', () => {
    expect(marksFor(stats({}))).toEqual({});
  });
  it('a crown per win', () => {
    expect(marksFor(stats({ wins: 2 }))).toEqual({ crown: 2 });
  });
  it('one-off marks', () => {
    expect(marksFor(stats({ wronglyArrested: 1 }))).toEqual({ halo: 1 });
    expect(marksFor(stats({ caughtLying: 2 }))).toEqual({ bandage: 1 });
    expect(marksFor(stats({ bullseyes: 2 }))).toEqual({ antennae: 1 });
    expect(marksFor(stats({ bullseyes: 1 }))).toEqual({});
    expect(marksFor(stats({ lastPlaces: 1 }))).toEqual({ sweat: 1 });
    expect(marksFor(stats({ deepCuts: 3 }))).toEqual({ glasses: 1 });
    expect(marksFor(stats({ fooledOthers: 3 }))).toEqual({ mask: 1 });
    expect(marksFor(stats({ zeroRounds: 3 }))).toEqual({ dunce: 1 });
  });
  it('a crown beats a dunce cap, a mask covers glasses', () => {
    expect(marksFor(stats({ wins: 1, zeroRounds: 4 }))).toEqual({ crown: 1 });
    expect(marksFor(stats({ fooledOthers: 5, deepCuts: 4 }))).toEqual({ mask: 1 });
  });
});

let t = 0;
function act(s: RoomState, a: RoomAction): RoomState {
  const r = reduce(s, a);
  expect(r.error, JSON.stringify(a)).toBeUndefined();
  return r.state;
}
const tick = (s: RoomState) => reduce(s, { type: 'tick', now: (t += 1_000_000) }).state;

describe('marks in the view', () => {
  it('after a Smarty game: crown and glasses for the winner, dunce cap and sweat for the blank', () => {
    let s = createRoom('MARK');
    for (const id of ['a', 'b', 'c']) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
    s = act(s, { type: 'select', playerId: 'a' });
    s = act(s, { type: 'start', playerId: 'a', now: t, seed: 3 });
    expect(toView(s, 0).players.every(p => JSON.stringify(p.marks) === '{}')).toBe(true);
    for (let i = 0; i < 300 && s.smarty!.phase !== 'final'; i++) {
      if (s.smarty!.phase === 'answer' && !s.smarty!.answers.a) {
        s = act(s, { type: 'game', playerId: 'a', move: { type: 'submit', text: 'Red' }, now: t });
        s = act(s, { type: 'game', playerId: 'b', move: { type: 'submit', text: 'Puce' }, now: t });
      }
      s = tick(s);
    }
    const marks = Object.fromEntries(toView(s, 0).players.map(p => [p.id, p.marks]));
    expect(marks.b).toEqual({ crown: 1, glasses: 1 });
    expect(marks.c).toEqual({ dunce: 1, sweat: 1 });
    expect(marks.a).toEqual({});
    // Phones see everyone's marks too.
    expect(toView(s, 0, 'a').players.find(p => p.id === 'b')!.marks).toEqual({ crown: 1, glasses: 1 });
  });
});
