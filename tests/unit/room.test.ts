import { describe, expect, it } from 'vitest';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { setOddPack } from '../../server/games/odd.ts';

setOddPack([{ id: 'x', category: 'Breakfast foods', word: 'Waffles' }]);

function run(state: RoomState, ...actions: RoomAction[]) {
  let error: string | undefined;
  for (const a of actions) ({ state, error } = reduce(state, a));
  return { state, error };
}

const join = (id: string, name = id) => ({ type: 'join', playerId: id, name }) as const;

describe('joining', () => {
  it('first player becomes host, names are cleaned and colors unique', () => {
    const { state } = run(createRoom('BCDF'), join('a', '  marcel  '), join('b', 'bo'));
    expect(state.hostId).toBe('a');
    expect(state.players.map(p => p.name)).toEqual(['MARCEL', 'BO']);
    expect(new Set(state.players.map(p => p.color)).size).toBe(2);
  });

  it('rejects empty and duplicate names without changing state', () => {
    const start = run(createRoom('BCDF'), join('a', 'Sam')).state;
    expect(reduce(start, join('b', '   ')).error).toMatch(/name/i);
    const dup = reduce(start, join('b', 'sam'));
    expect(dup.error).toMatch(/taken/);
    expect(dup.state).toBe(start);
  });

  it('strips markup characters and caps length', () => {
    const { state } = run(createRoom('BCDF'), join('a', '<b>VeryVeryLongName</b>'));
    expect(state.players[0].name).toBe('BVERYVERYLON');
  });

  it('players past 8 join the audience', () => {
    const ids = 'abcdefghij'.split('');
    const { state } = run(createRoom('BCDF'), ...ids.map(id => join(id)));
    expect(state.players.filter(p => !p.audience)).toHaveLength(8);
    expect(state.players.filter(p => p.audience).map(p => p.id)).toEqual(['i', 'j']);
  });
});

describe('host controls', () => {
  const lobby = () => run(createRoom('BCDF'), join('h'), join('p2'), join('p3')).state;

  it('only the host can move, wraps around both ways', () => {
    const s = lobby();
    expect(reduce(s, { type: 'move', playerId: 'p2', delta: 1 }).error).toMatch(/host/);
    expect(reduce(s, { type: 'move', playerId: 'h', delta: -1 }).state.cursor).toBe(3);
    expect(run(s, ...Array(4).fill({ type: 'move', playerId: 'h', delta: 1 })).state.cursor).toBe(0);
  });

  it('select → overview → back → lobby', () => {
    let { state } = run(lobby(), { type: 'pick', playerId: 'h', index: 2 }, { type: 'select', playerId: 'h' });
    expect(state.phase).toBe('overview');
    expect(state.selectedGame).toBe('odd-one-out');
    state = reduce(state, { type: 'back', playerId: 'h' }).state;
    expect(state.phase).toBe('lobby');
    expect(state.selectedGame).toBeNull();
  });

  it('rejects a bad pick index', () => {
    expect(reduce(lobby(), { type: 'pick', playerId: 'h', index: 9 }).error).toBeTruthy();
  });

  it('start needs enough connected players', () => {
    // Odd One Out needs 4; we have 3.
    const s = run(lobby(), { type: 'pick', playerId: 'h', index: 2 }, { type: 'select', playerId: 'h' }).state;
    expect(reduce(s, { type: 'start', playerId: 'h' }).error).toMatch(/at least 4/);
    const four = run(s, join('p4'), { type: 'start', playerId: 'h' });
    expect(four.error).toBeUndefined();
    expect(four.state.phase).toBe('playing');
  });

  it('disconnected players do not count toward the minimum', () => {
    const s = run(lobby(), { type: 'setConnected', playerId: 'p3', connected: false },
      { type: 'select', playerId: 'h' }).state;
    expect(reduce(s, { type: 'start', playerId: 'h' }).error).toMatch(/at least 3/);
  });

  it('only the host can mute the TV, in any phase, and it shows in the view', () => {
    const lobby = run(createRoom('BCDF'), join('a'), join('b')).state;
    expect(lobby.muted).toBe(false);
    expect(reduce(lobby, { type: 'mute', playerId: 'b', muted: true }).error).toMatch(/host/i);
    const muted = run(lobby, { type: 'select', playerId: 'a' }, { type: 'mute', playerId: 'a', muted: true }).state;
    expect(muted.muted).toBe(true);
    expect(toView(muted).muted).toBe(true);
    expect(reduce(muted, { type: 'mute', playerId: 'a', muted: false }).state.muted).toBe(false);
  });

  it('a repeated select is rejected (double-tap safe)', () => {
    const s = run(lobby(), { type: 'select', playerId: 'h' }).state;
    expect(reduce(s, { type: 'select', playerId: 'h' }).error).toBeTruthy();
  });
});

describe('host handoff', () => {
  it('keeps a connected host, otherwise passes to the earliest connected player', () => {
    let s = run(createRoom('BCDF'), join('h'), join('p2'), join('p3')).state;
    expect(reduce(s, { type: 'reassignHost' }).state.hostId).toBe('h');
    s = run(s, { type: 'setConnected', playerId: 'h', connected: false },
      { type: 'setConnected', playerId: 'p2', connected: false }, { type: 'reassignHost' }).state;
    expect(s.hostId).toBe('p3');
  });

  it('first player in an all-audience edge case does not become host', () => {
    const ids = 'abcdefgh'.split('');
    let s = run(createRoom('BCDF'), ...ids.map(id => join(id))).state;
    s = run(s, ...ids.map(id => ({ type: 'setConnected', playerId: id, connected: false }) as const),
      join('aud'), { type: 'reassignHost' }).state;
    expect(s.hostId).toBe('a');
  });
});
