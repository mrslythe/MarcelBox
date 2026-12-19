// Host tools: pause (the clock stands still, then every countdown gets its time back) and removing someone who went home.
import { beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';

const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];
beforeEach(() => {
  setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
});
function act(s: RoomState, a: RoomAction): RoomState {
  const r = reduce(s, a);
  expect(r.error, JSON.stringify(a)).toBeUndefined();
  return r.state;
}
function playing(): RoomState {
  let s = createRoom('PAWS');
  for (const id of ['a', 'b', 'c']) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
  s = act(s, { type: 'select', playerId: 'a' });
  return act(s, { type: 'start', playerId: 'a', now: 1000, seed: 1 });
}

describe('pause', () => {
  it('only the host, only during a game or the awards', () => {
    let s = createRoom('PAWS');
    s = act(s, { type: 'join', playerId: 'a', name: 'A' });
    expect(reduce(s, { type: 'pause', playerId: 'a', on: true, now: 0 }).error).toBe('Nothing to pause.');
    s = playing();
    expect(reduce(s, { type: 'pause', playerId: 'b', on: true, now: 0 }).error).toBe('Only the host can do that.');
  });

  it('freezes the clock and the countdowns, then gives the time back', () => {
    let s = playing();
    const d0 = s.smarty!.deadline!;
    s = act(s, { type: 'pause', playerId: 'a', on: true, now: 2000 });
    expect(toView(s, 2000).paused).toBe(true);
    // An hour of ticks changes nothing, and every screen shows the time left at 2000.
    const frozen = s;
    expect(reduce(s, { type: 'tick', now: d0 + 3_600_000 }).state).toBe(frozen);
    const v = toView(s, 50_000).smarty!;
    expect(v.serverNow).toBe(2000);
    expect(v.deadline! - v.serverNow).toBe(d0 - 2000);
    // Answers and skips wait.
    expect(reduce(s, { type: 'game', playerId: 'a', move: { type: 'next' }, now: 3000 }).error).toBe('Paused. Back in a moment!');
    // Resume 30 s later: the deadline moved by 30 s.
    s = act(s, { type: 'pause', playerId: 'a', on: false, now: 32_000 });
    expect(s.paused).toBeNull();
    expect(s.smarty!.deadline).toBe(d0 + 30_000);
    expect(toView(s, 32_000).paused).toBe(false);
  });

  it('phones still join and reconnect while paused; quitting ends the pause', () => {
    let s = act(playing(), { type: 'pause', playerId: 'a', on: true, now: 2000 });
    s = act(s, { type: 'join', playerId: 'd', name: 'D' });
    s = act(s, { type: 'setConnected', playerId: 'b', connected: false });
    s = act(s, { type: 'back', playerId: 'a' });
    expect(s.paused).toBeNull();
    expect(s.phase).toBe('lobby');
  });

  it('pausing twice or resuming twice is harmless', () => {
    let s = act(playing(), { type: 'pause', playerId: 'a', on: true, now: 2000 });
    expect(act(s, { type: 'pause', playerId: 'a', on: true, now: 9000 }).paused).toBe(2000);
    s = act(s, { type: 'pause', playerId: 'a', on: false, now: 3000 });
    expect(act(s, { type: 'pause', playerId: 'a', on: false, now: 4000 })).toBe(s);
  });
});

describe('remove a player who went home', () => {
  it('host only, between games, only once their phone is gone', () => {
    let s = playing();
    expect(reduce(s, { type: 'remove', playerId: 'a', target: 'c' }).error).toBe('Do it between games.');
    s = act(s, { type: 'back', playerId: 'a' });
    expect(reduce(s, { type: 'remove', playerId: 'a', target: 'c' }).error).toBe('C is still here.');
    s = act(s, { type: 'setConnected', playerId: 'c', connected: false });
    expect(reduce(s, { type: 'remove', playerId: 'b', target: 'c' }).error).toBe('Only the host can do that.');
    s = act(s, { type: 'remove', playerId: 'a', target: 'c' });
    expect(s.players.map(p => p.id)).toEqual(['a', 'b']);
    expect(s.about.c).toBeUndefined();
    expect(reduce(s, { type: 'remove', playerId: 'a', target: 'c' }).error).toBe('They already left.');
  });

  it('they are left out of the WHAMMYs and the poster', () => {
    let s = createRoom('PAWS');
    for (const id of ['a', 'b', 'c']) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
    s = act(s, { type: 'select', playerId: 'a' });
    s = act(s, { type: 'start', playerId: 'a', now: 0, seed: 1 });
    let t = 0;
    for (let i = 0; i < 300 && s.smarty!.phase !== 'final'; i++) {
      if (s.smarty!.phase === 'answer' && !s.smarty!.answers.c) {
        for (const id of ['a', 'b', 'c']) s = act(s, { type: 'game', playerId: id, move: { type: 'submit', text: COLORS[id.charCodeAt(0) % 6] }, now: t });
      }
      s = reduce(s, { type: 'tick', now: (t += 100_000) }).state;
    }
    s = act(s, { type: 'back', playerId: 'a' });
    s = act(s, { type: 'setConnected', playerId: 'c', connected: false });
    s = act(s, { type: 'remove', playerId: 'a', target: 'c' });
    s = act(s, { type: 'endNight', playerId: 'a', now: t });
    for (const w of s.whammys!.list) expect([...w.winners, ...w.nominees]).not.toContain('c');
    const p = s.whammys!.poster;
    expect([...p.stars, ...p.cast]).not.toContain('c');
    expect(p.credits.map(c => c.name)).not.toContain('C');
  });
});
