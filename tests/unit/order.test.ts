import { describe, expect, it } from 'vitest';
import { freshOrder } from '../../server/games/order.ts';
import { rng } from '../../server/games/smarty.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { setSmartyPack } from '../../server/games/smarty.ts';

describe('freshOrder (no repeats in a game night)', () => {
  it('the same seed and history give the same order', () => {
    expect(freshOrder(20, rng(4), [1, 2], 5)).toEqual(freshOrder(20, rng(4), [1, 2], 5));
  });

  it('never-played prompts come first', () => {
    const played = Array.from({ length: 15 }, (_, i) => i);
    const order = freshOrder(20, rng(9), played, 5);
    expect(order.sort((a, b) => a - b)).toEqual([15, 16, 17, 18, 19]);
  });

  it('once everything was played, the least recently played come back first', () => {
    const played = [3, 1, 4, 0, 2]; // 3 is the oldest
    expect(freshOrder(5, rng(2), played, 2)).toEqual([3, 1]);
  });

  it('a small pack never returns more than it has', () => {
    expect(freshOrder(2, rng(1), [], 5)).toHaveLength(2);
  });
});

describe('room memory across games', () => {
  setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, prompt: `Category ${i}`, items: [{ answer: 'A', points: 10, keys: ['a'] }] })) as never);
  const join = (id: string) => ({ type: 'join', playerId: id, name: id }) as const;
  function run(state: RoomState, ...actions: RoomAction[]) {
    for (const a of actions) {
      const r = reduce(state, a);
      expect(r.error).toBeUndefined();
      state = r.state;
    }
    return state;
  }
  const smartyGame = (state: RoomState, seed: number) => run(state,
    { type: 'pick', playerId: 'a', index: 0 }, { type: 'select', playerId: 'a' }, { type: 'start', playerId: 'a', now: 0, seed });

  it('Smarty Pants three times in one night plays 9 different categories', () => {
    let state = run(createRoom('BCDF'), join('a'), join('b'), join('c'));
    const seen: number[] = [];
    for (const seed of [1, 2, 3]) {
      state = smartyGame(state, seed);
      seen.push(...state.smarty!.order);
      state = run(state, { type: 'back', playerId: 'a' });
    }
    expect(new Set(seen).size).toBe(9);
    expect(state.played['smarty-pants']).toEqual(seen);
  });

  it('the history stays on the server (not in the view)', () => {
    const state = smartyGame(run(createRoom('BCDF'), join('a'), join('b'), join('c')), 1);
    expect('played' in toView(state)).toBe(false);
  });
});
