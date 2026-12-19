// The pirate broadcast: Evil Zam hijacks a round; its winner steals from the leader.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { PIRATE, leaderOf, planPirate, steal } from '../../server/pirate.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';

describe('pure helpers', () => {
  it('plans a middle round, or nothing', () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = planPirate(seed, 6, [1], 1);
      expect(r === null || (r >= 2 && r <= 4)).toBe(true); // never first, last or personal
    }
    expect(planPirate(1, 3, [], 1)).toBe(1);
    expect(planPirate(1, 2, [], 1)).toBeNull();
    expect(planPirate(1, 6, [], 0)).toBeNull();
    const hits = Array.from({ length: 600 }, (_, s) => planPirate(s, 6)).filter(r => r !== null).length;
    expect(hits).toBeGreaterThan(140);
    expect(hits).toBeLessThan(260); // about 1 game in 3
  });

  it('leader: top score above zero, first seat on a tie', () => {
    expect(leaderOf({ a: 0, b: 0 }, ['a', 'b'])).toBeNull();
    expect(leaderOf({ a: 300, b: 500, c: 500 }, ['a', 'b', 'c'])).toBe('b');
  });

  it('the round winner takes their round points from the leader', () => {
    const r = steal({ a: 1000, b: 400, c: 200 }, { a: 0, b: 300, c: 100 }, 'a', ['a', 'b', 'c']);
    expect(r.scores).toEqual({ a: 700, b: 700, c: 200 });
    expect(r.result).toEqual({ victim: 'a', thieves: [{ id: 'b', amount: 300 }], outcome: 'stolen' });
  });

  it('never more than the leader has; ties both steal', () => {
    const r = steal({ a: 250, b: 0, c: 0 }, { a: 0, b: 200, c: 200 }, 'a', ['a', 'b', 'c']);
    expect(r.scores).toEqual({ a: 0, b: 200, c: 50 });
    expect(r.result.thieves).toEqual([{ id: 'b', amount: 200 }, { id: 'c', amount: 50 }]);
  });

  it('the leader winning, or nobody scoring, steals nothing', () => {
    expect(steal({ a: 900, b: 0 }, { a: 200, b: 100 }, 'a', ['a', 'b']).result.outcome).toBe('leader-won');
    const r = steal({ a: 900, b: 0 }, { a: 0, b: 0 }, 'a', ['a', 'b']);
    expect(r.result.outcome).toBe('nobody');
    expect(r.scores).toEqual({ a: 900, b: 0 });
  });
});

describe('in the room', () => {
  const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];
  beforeEach(() => {
    setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
    PIRATE.chance = 1;
  });
  afterEach(() => { PIRATE.chance = 1 / 3; });

  let t = 0;
  const act = (s: RoomState, a: RoomAction) => {
    const r = reduce(s, a);
    expect(r.error, JSON.stringify(a)).toBeUndefined();
    return r.state;
  };
  const tick = (s: RoomState) => reduce(s, { type: 'tick', now: (t += 1_000_000) }).state;
  const room = () => {
    let s = createRoom('PIRA');
    for (const id of ['a', 'b', 'c']) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
    return act(s, { type: 'select', playerId: 'a' });
  };
  /** Play until `stop`; A answers Red (top of the list), B answers Puce (bottom: worth more). */
  function play(s: RoomState, stop: (s: RoomState) => boolean, answers: Record<number, Record<string, string>>) {
    for (let i = 0; i < 400 && !stop(s); i++) {
      const g = s.smarty!;
      if (g.phase === 'answer' && !Object.keys(g.answers).length) {
        for (const [id, text] of Object.entries(answers[g.round] ?? {})) s = act(s, { type: 'game', playerId: id, move: { type: 'submit', text }, now: t });
      }
      s = tick(s);
    }
    return s;
  }

  it('Smarty round 2 is hijacked: B wins it and steals from leader A', () => {
    let s = act(room(), { type: 'start', playerId: 'a', now: t, seed: 1 });
    expect(s.pirate).toMatchObject({ round: 1, leader: null });
    expect(toView(s, t).pirate).toBeNull(); // nothing on screen yet
    s = play(s, x => x.smarty!.round === 1 && x.smarty!.phase === 'intro', { 0: { a: 'Red' } });
    const before = { ...s.smarty!.scores };
    expect(toView(s, t).pirate).toMatchObject({ stage: 'intro', leader: 'a', result: null });
    expect(toView(s, t, 'b').pirate?.leader).toBe('a');
    s = play(s, x => x.smarty!.phase === 'answer', {});
    expect(toView(s, t).pirate?.stage).toBe('round');
    s = play(s, x => x.smarty!.phase === 'scores', { 1: { a: 'Red', b: 'Puce' } });
    const v = toView(s, t).pirate!;
    expect(v.stage).toBe('result');
    expect(v.result).toMatchObject({ victim: 'a', outcome: 'stolen' });
    const gainB = s.smarty!.roundGain.b;
    const taken = v.result!.thieves[0].amount;
    expect(v.result!.thieves[0]).toMatchObject({ id: 'b' });
    expect(taken).toBe(Math.min(gainB, before.a + s.smarty!.roundGain.a));
    expect(s.smarty!.scores.b).toBe((before.b ?? 0) + gainB + taken);
    s = play(s, x => x.smarty!.round === 2, {});
    expect(toView(s, t).pirate).toBeNull(); // gone after its round
  });

  it('no leader at the hijacked round = no hijack', () => {
    let s = act(room(), { type: 'start', playerId: 'a', now: t, seed: 1 });
    s = play(s, x => x.smarty!.round === 1 && x.smarty!.phase === 'intro', {});
    expect(s.pirate).toBeNull();
    expect(toView(s, t).pirate).toBeNull();
  });

  it('the host can switch it off between games', () => {
    let s = room();
    expect(reduce(s, { type: 'pirate', playerId: 'b', on: false }).error).toBe('Only the host can do that.');
    s = act(s, { type: 'pirate', playerId: 'a', on: false });
    expect(toView(s, t).pirateOn).toBe(false);
    s = act(s, { type: 'start', playerId: 'a', now: t, seed: 1 });
    expect(s.pirate).toBeNull();
    expect(reduce(s, { type: 'pirate', playerId: 'a', on: true }).error).toBe('Change it between games.');
  });
});
