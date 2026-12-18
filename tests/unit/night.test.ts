// Night memory: play whole games through the room and check what the night wrote down.
import { beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { setMeldPack } from '../../server/games/meld.ts';
import { setOddPack } from '../../server/games/odd.ts';
import { setFakePack } from '../../server/games/fake.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { nightQuotes, nightStats } from '../../server/night.ts';

const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];

beforeEach(() => {
  setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
  setMeldPack(Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, left: 'Mild', right: 'Wild', clue: `Clue ${i}` })));
  setOddPack(Array.from({ length: 8 }, (_, i) => ({ id: `o${i}`, category: `Category ${i}`, word: `Word${i}` })));
  setFakePack(Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, fact: `Fact ${i} is ____.`, answer: `Truth${i}` })));
});

let t = 0;
function act(s: RoomState, a: RoomAction): RoomState {
  const r = reduce(s, a);
  expect(r.error, JSON.stringify(a)).toBeUndefined();
  return r.state;
}
const tick = (s: RoomState) => reduce(s, { type: 'tick', now: (t += 1_000_000) }).state;
const move = (s: RoomState, playerId: string, m: object) => act(s, { type: 'game', playerId, move: m as never, now: t });

function room(ids: string[], gameIndex: number): RoomState {
  let s = createRoom('NGHT');
  for (const id of ids) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
  s = act(s, { type: 'pick', playerId: ids[0], index: gameIndex });
  s = act(s, { type: 'select', playerId: ids[0] });
  return act(s, { type: 'start', playerId: ids[0], now: t, seed: 7 });
}

type Play = (s: RoomState) => RoomState;
/** Tick through the game; `onPhase` makes the moves for a phase the first time it comes up. */
function playOut(s: RoomState, key: 'smarty' | 'meld' | 'odd' | 'fake', onPhase: Record<string, Play>) {
  let lastSeen = '';
  for (let guard = 0; guard < 400; guard++) {
    const g = s[key]!;
    if (g.phase === 'final') return s;
    const here = `${g.round}:${g.phase}`;
    if (here !== lastSeen && onPhase[g.phase]) {
      lastSeen = here;
      s = onPhase[g.phase](s);
      if (s[key]!.phase !== g.phase || s[key]!.round !== g.round) continue;
    }
    lastSeen = here;
    s = tick(s);
  }
  throw new Error('game never ended');
}

describe('night memory', () => {
  it('Smarty Pants: every round and the result are written down', () => {
    let s = room(['a', 'b', 'c'], 0);
    s = playOut(s, 'smarty', {
      answer: x => move(move(x, 'a', { type: 'submit', text: 'Red' }), 'b', { type: 'submit', text: 'Puce' }),
    });
    const n = s.night;
    expect(n.rounds).toHaveLength(3);
    expect(n.rounds.map(r => r.round)).toEqual([1, 2, 3]);
    expect(n.rounds[2].double).toBe(true);
    expect(n.games).toHaveLength(1);
    expect(n.games[0]).toMatchObject({ game: 'smarty-pants', gameNo: 1, winners: ['b'] });

    const st = nightStats(n);
    expect(st.b).toMatchObject({ wins: 1, games: 1, roundWins: 3, deepCuts: 3, blanks: 0 });
    expect(st.a).toMatchObject({ wins: 0, deepCuts: 0, roundWins: 0 });
    expect(st.c).toMatchObject({ blanks: 3, zeroRounds: 3 });
    expect(nightQuotes(n).filter(q => q.playerId === 'b').map(q => q.text)).toEqual(['Puce', 'Puce', 'Puce']);
  });

  it('Mind Meld: distances, bullseyes and the meld', () => {
    let s = room(['a', 'b', 'c'], 1);
    s = playOut(s, 'meld', {
      answer: x => move(move(move(x, 'a', { type: 'lock', pos: 50 }), 'b', { type: 'lock', pos: 52 }), 'c', { type: 'lock', pos: 90 }),
    });
    expect(s.night.rounds).toHaveLength(6);
    const r = s.night.rounds[0];
    expect(r.game).toBe('mind-meld');
    if (r.game === 'mind-meld') expect(r.positions.map(p => p.playerId).sort()).toEqual(['a', 'b', 'c']);
    const st = nightStats(s.night);
    expect(st.a.meldRounds).toBe(6);
    expect(st.c.totalDistance).toBeGreaterThan(st.a.totalDistance);
  });

  it('Odd One Out: the faker, the votes, the arrests', () => {
    let s = room(['a', 'b', 'c', 'd'], 2);
    s = playOut(s, 'odd', {
      clue: x => ['a', 'b', 'c', 'd'].reduce((y, id) => move(y, id, { type: 'clue', text: `clue from ${id}` }), x),
      vote: x => {
        const faker = x.odd!.fakerId!;
        const innocent = ['a', 'b', 'c', 'd'].find(id => id !== faker)!;
        // everyone but the faker votes for the faker; the faker blames an innocent
        return ['a', 'b', 'c', 'd'].reduce((y, id) => move(y, id, { type: 'vote', target: id === faker ? innocent : faker }), x);
      },
      guess: x => move(x, x.odd!.fakerId!, { type: 'guess', text: `Word${x.odd!.order[x.odd!.round]}` }),
    });
    expect(s.night.rounds).toHaveLength(4);
    const st = nightStats(s.night);
    const all = Object.values(st);
    expect(all.reduce((n, p) => n + p.fakerRounds, 0)).toBe(4);
    expect(all.reduce((n, p) => n + p.caughtLying, 0)).toBe(4);
    expect(all.reduce((n, p) => n + p.stoleWord, 0)).toBe(4);
    expect(all.reduce((n, p) => n + p.rightAccusations, 0)).toBe(12); // 3 voters × 4 rounds
    expect(all.reduce((n, p) => n + p.wronglyArrested, 0)).toBe(0);
    expect(nightQuotes(s.night).some(q => q.text.toLowerCase() === 'clue from a')).toBe(true);
  });

  it('Fake Facts: who fooled whom, who found the truth', () => {
    let s = room(['a', 'b', 'c'], 3);
    s = playOut(s, 'fake', {
      write: x => move(move(move(x, 'a', { type: 'lie', text: 'Gum' }), 'b', { type: 'lie', text: 'gum' }), 'c', { type: 'lie', text: 'Soap' }),
      pick: x => {
        const id = (text: string) => x.fake!.clippings.find(c => c.text.toUpperCase() === text)!.id;
        const truth = x.fake!.clippings.find(c => c.truth)!.id;
        x = move(x, 'a', { type: 'pick', choice: id('SOAP') }); // fooled by c
        x = move(x, 'b', { type: 'pick', choice: truth });
        return move(x, 'c', { type: 'pick', choice: id('GUM') }); // fooled by a and b together
      },
    });
    expect(s.night.rounds).toHaveLength(5);
    const st = nightStats(s.night);
    expect(st.a).toMatchObject({ liesWritten: 5, fooledOthers: 5, fellFor: 5, foundTruth: 0 });
    expect(st.b).toMatchObject({ liesWritten: 5, fooledOthers: 5, fellFor: 0, foundTruth: 5 });
    expect(st.c).toMatchObject({ liesWritten: 5, fooledOthers: 5, fellFor: 5 });
  });

  it('counts games across the night, keeps it after going back, and never sends it to screens', () => {
    let s = room(['a', 'b', 'c'], 0);
    expect(s.night.started).toBe(1);
    s = playOut(s, 'smarty', {});
    s = move(s, 'a', { type: 'again' });
    expect(s.night.started).toBe(2);
    s = playOut(s, 'smarty', {});
    s = act(s, { type: 'back', playerId: 'a' });
    expect(s.night.games.map(g => g.gameNo)).toEqual([1, 2]);
    expect(s.night.rounds).toHaveLength(6);
    expect(new Set(s.night.rounds.map(r => r.gameNo))).toEqual(new Set([1, 2]));
    s = act(s, { type: 'select', playerId: 'a' });
    s = act(s, { type: 'start', playerId: 'a', now: t, seed: 3 });
    expect(s.night.started).toBe(3);
    expect('night' in toView(s)).toBe(false);
    expect(JSON.stringify(toView(s, t, 'b'))).not.toContain('rounds');
  });

  it('a game quit halfway keeps its finished rounds but records no result', () => {
    let s = room(['a', 'b', 'c'], 0);
    for (let i = 0; i < 30 && s.night.rounds.length < 1; i++) s = tick(s);
    s = act(s, { type: 'back', playerId: 'a' });
    expect(s.night.rounds).toHaveLength(1);
    expect(s.night.games).toHaveLength(0);
    expect(nightStats(s.night).a).toMatchObject({ rounds: 1, games: 0 });
  });
});
