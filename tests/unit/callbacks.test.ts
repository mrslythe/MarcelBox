// Callbacks: Mr. Zam quoting earlier answers, and the "Previously on WHAMJAM..." recap.
import { beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { setFakePack } from '../../server/games/fake.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { ago, pickCallback, recapOf } from '../../server/callbacks.ts';
import type { Night } from '../../server/night.ts';

const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];
beforeEach(() => {
  setSmartyPack(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
  setFakePack(Array.from({ length: 30 }, (_, i) => ({ id: `f${i}`, fact: `Fact ${i} is ____.`, answer: `Truth${i}` })));
});

let t = 0;
function act(s: RoomState, a: RoomAction): RoomState {
  const r = reduce(s, a);
  expect(r.error, JSON.stringify(a)).toBeUndefined();
  return r.state;
}
const tick = (s: RoomState) => reduce(s, { type: 'tick', now: (t += 60_000) }).state;
const players = ['a', 'b', 'c'];

/** Play one Smarty game: a says Red, b says Puce (deep cut), c says Banana (not on the list). */
function playSmarty(s: RoomState, onIntro?: (s: RoomState) => void): RoomState {
  let introAt = '';
  for (let i = 0; i < 300 && s.smarty!.phase !== 'final'; i++) {
    const g = s.smarty!;
    if (g.phase === 'intro' && introAt !== `${g.round}`) { introAt = `${g.round}`; onIntro?.(s); }
    if (g.phase === 'answer' && !g.answers.a) {
      s = act(s, { type: 'game', playerId: 'a', move: { type: 'submit', text: 'Red' }, now: t });
      s = act(s, { type: 'game', playerId: 'b', move: { type: 'submit', text: 'Puce' }, now: t });
      s = act(s, { type: 'game', playerId: 'c', move: { type: 'submit', text: 'Banana' }, now: t });
    }
    s = tick(s);
  }
  return s;
}
function lobby(): RoomState {
  let s = createRoom('CALL');
  for (const id of players) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
  return s;
}

describe('callbacks', () => {
  it('ago reads like a person', () => {
    expect(ago(3 * 60_000)).toBe('A few minutes ago');
    expect(ago(22 * 60_000)).toBe('About 20 minutes ago');
    expect(ago(60 * 60_000)).toBe('About an hour ago');
    expect(ago(150 * 60_000)).toBe('About 3 hours ago');
  });

  it('nothing to quote on the first rounds of the night', () => {
    const s = act(act(lobby(), { type: 'select', playerId: 'a' }), { type: 'start', playerId: 'a', now: t, seed: 1 });
    expect(toView(s, t).callback).toBeNull();
  });

  it('later games quote earlier answers, each once, only during the intro', () => {
    let s = act(act(lobby(), { type: 'select', playerId: 'a' }), { type: 'start', playerId: 'a', now: t, seed: 1 });
    const lines: string[] = [];
    for (let game = 0; game < 5; game++) {
      s = playSmarty(s, x => { const c = toView(x, t).callback; if (c) lines.push(c); });
      s = act(s, { type: 'game', playerId: 'a', move: { type: 'again' }, now: t, seed: game + 2 });
    }
    expect(lines.length).toBeGreaterThan(1);
    expect(new Set(s.quoted).size).toBe(s.quoted.length);
    for (const l of lines) expect(l).toMatch(/^(A few minutes ago|About .+ ago), [ABC] answered "(Red|Puce|Banana)" to "Name a color \d+"\. /);
    expect(lines.some(l => l.includes('"Banana"') && /not on any list|No\.|not on the list/.test(l))).toBe(true);
    // Past the intro, the line is gone.
    s = tick(s);
    expect(s.smarty!.phase).not.toBe('intro');
    expect(toView(s, t).callback).toBeNull();
  });

  it('Fake Facts lies are quoted inside the fact', () => {
    const night: Night = {
      started: 2, games: [],
      rounds: [
        { game: 'fake-facts', fact: 'Fact 1 is ____.', truth: 'X', lies: [{ text: 'a tiny horse', authors: ['b'], fooled: ['a', 'c'], crowd: 0 }], truthPickers: [], at: 0, gameNo: 1, round: 1, totalRounds: 5, double: false, gain: {} },
        { game: 'fake-facts', fact: 'Fact 2 is ____.', truth: 'Y', lies: [], truthPickers: [], at: 1, gameNo: 1, round: 2, totalRounds: 5, double: false, gain: {} },
      ],
    };
    const ps = players.map((id, n) => ({ id, name: id.toUpperCase(), color: '#fff', face: n, connected: true, audience: false }));
    const c = pickCallback(night, ps, [], 30 * 60_000, 5, 1)!;
    expect(c.text).toBe('About 30 minutes ago, B wanted us to believe "Fact 1 is a tiny horse." 2 people did.');
    expect(pickCallback(night, ps, [c.key], 0, 5, 1)).toBeNull();
    expect(pickCallback(night, ps.filter(p => p.id !== 'b'), [], 0, 5, 1)).toBeNull(); // B left
  });

  it('no callback on the double round', () => {
    let s = act(act(lobby(), { type: 'select', playerId: 'a' }), { type: 'start', playerId: 'a', now: t, seed: 1 });
    for (let game = 0; game < 4; game++) {
      s = playSmarty(s, x => { if (x.smarty!.round === 2) expect(toView(x, t).callback).toBeNull(); });
      s = act(s, { type: 'game', playerId: 'a', move: { type: 'again' }, now: t, seed: game + 7 });
    }
  });
});

describe('Previously on WHAMJAM', () => {
  it('no recap before any game ends; then the last game, winner first', () => {
    let s = act(act(lobby(), { type: 'select', playerId: 'a' }), { type: 'start', playerId: 'a', now: t, seed: 1 });
    expect(toView(s, t).recap).toBeNull();
    s = playSmarty(s);
    expect(toView(s, t).recap).toBeNull(); // still on the final screen
    s = act(s, { type: 'back', playerId: 'a' });
    const r = toView(s, t).recap!;
    expect(r.gameNo).toBe(1);
    expect(r.moments[0]).toMatchObject({ title: 'The champion', players: ['b'] });
    expect(r.moments[0].line).toBe('B won Smarty Pants with 400 points.');
    const titles = r.moments.map(m => m.title);
    expect(titles).toContain('The deep cut');
    expect(titles).toContain('Not on the list');
    expect(r.moments.length).toBeLessThanOrEqual(4);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('Odd One Out: an innocent arrest makes the recap', () => {
    const night: Night = {
      started: 1,
      games: [{ at: 0, game: 'odd-one-out', gameNo: 1, scores: { a: 100, b: 0, c: 50 }, winners: ['a'] }],
      rounds: [{ game: 'odd-one-out', category: 'Fruit', word: 'Mango', fakerId: 'c', clues: {}, votes: {}, arrested: 'b', caught: false, guess: null, guessRight: false, at: 0, gameNo: 1, round: 1, totalRounds: 4, double: false, gain: {} }],
    };
    const ps = players.map((id, n) => ({ id, name: id.toUpperCase(), color: '#fff', face: n, connected: true, audience: false }));
    const r = recapOf(night, ps)!;
    expect(r.moments.map(m => m.title)).toEqual(['The champion', 'Injustice', 'Rock bottom']);
    expect(r.moments[1].line).toBe('The room arrested B. B was innocent. C was the faker.');
  });
});
