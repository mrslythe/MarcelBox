// A whole game night in the room, with every "about your friends" feature on at once:
// about-you answers → personal rounds, the pirate broadcast, callbacks, avatar marks, the WHAMMYs and the poster.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { setMeldPack } from '../../server/games/meld.ts';
import { setOddPack } from '../../server/games/odd.ts';
import { setFakePack } from '../../server/games/fake.ts';
import { CALLBACKS, createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { setAboutPack } from '../../server/personal.ts';
import { PIRATE } from '../../server/pirate.ts';
import type { AboutQuestion } from '../../shared/about.ts';

const QUESTIONS: AboutQuestion[] = Array.from({ length: 8 }, (_, i) => ({
  id: `q${i}`, ask: `Question ${i}?`, about: `thing ${i}`, fact: `{name}'s thing ${i} is ____.`, left: 'Tame', right: 'Wild',
}));
const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];
const IDS = ['a', 'b', 'c', 'd'];
const GAMES = { smarty: 0, meld: 1, odd: 2, fake: 3 } as const;
type Key = keyof typeof GAMES;

beforeEach(() => {
  setSmartyPack(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
  setMeldPack(Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, left: 'Mild', right: 'Wild', clue: `Clue ${i}` })));
  setOddPack(Array.from({ length: 30 }, (_, i) => ({ id: `o${i}`, category: `Category ${i}`, word: `Word${i}` })));
  setFakePack(Array.from({ length: 30 }, (_, i) => ({ id: `f${i}`, fact: `Fact ${i} is ____.`, answer: `Truth${i}` })));
  setAboutPack(QUESTIONS);
  PIRATE.chance = 1;
  CALLBACKS.chance = 1;
});
afterEach(() => { PIRATE.chance = 1 / 3; CALLBACKS.chance = 0.45; });

let t = 0;
function act(s: RoomState, a: RoomAction): RoomState {
  const r = reduce(s, a);
  expect(r.error, JSON.stringify(a)).toBeUndefined();
  return r.state;
}
/** A move that may be refused (wrong phase, already in, not your turn): bots just try. */
const tryAct = (s: RoomState, a: RoomAction) => reduce(s, a).state;
const tick = (s: RoomState) => reduce(s, { type: 'tick', now: (t += 60_000) }).state;
const move = (playerId: string, m: object): RoomAction => ({ type: 'game', playerId, move: m as never, now: t });

/** Every player does something sensible for the phase on screen. Players are a little different so scores spread. */
function bots(s: RoomState, key: Key): RoomState {
  for (const [n, id] of IDS.entries()) {
    const v = toView(s, t, id);
    if (key === 'smarty') s = tryAct(s, move(id, { type: 'submit', text: COLORS[(n * 2) % COLORS.length] }));
    if (key === 'meld') s = tryAct(s, move(id, { type: 'lock', pos: 50 + n * 7 }));
    if (key === 'fake') {
      s = tryAct(s, move(id, { type: 'lie', text: `${id.toUpperCase()} lie ${s.fake!.round}` }));
      for (const c of v.fake?.choices ?? []) {
        const r = reduce(s, move(id, { type: 'pick', choice: c.id }));
        if (!r.error) { s = r.state; break; }
      }
    }
    if (key === 'odd') {
      s = tryAct(s, move(id, { type: 'clue', text: `hint${n}` }));
      s = tryAct(s, move(id, { type: 'vote', target: IDS[(n + 1) % IDS.length] }));
      s = tryAct(s, move(id, { type: 'guess', text: 'Nope' }));
    }
  }
  return s;
}

interface Seen { callbacks: string[]; pirate: { stage: string; leader: string }[]; personal: number }

/** Play a whole game with bots, watching what the TV would show. */
function playGame(s: RoomState, key: Key, seed: number, seen: Seen): RoomState {
  s = act(s, { type: 'pick', playerId: 'a', index: GAMES[key] });
  s = act(s, { type: 'select', playerId: 'a' });
  s = act(s, { type: 'start', playerId: 'a', now: t, seed });
  for (let i = 0; i < 600 && s[key]!.phase !== 'final'; i++) {
    s = bots(s, key);
    const v = toView(s, t);
    if (v.callback && !seen.callbacks.includes(v.callback)) seen.callbacks.push(v.callback);
    if (v.pirate && !seen.pirate.some(p => p.stage === v.pirate!.stage && p.leader === v.pirate!.leader)) seen.pirate.push({ stage: v.pirate.stage, leader: v.pirate.leader });
    if ((v[key] as { personal?: boolean } | null)?.personal && (v[key] as { phase: string }).phase === 'intro') seen.personal++;
    s = tick(s);
  }
  expect(s[key]!.phase).toBe('final');
  return act(s, { type: 'back', playerId: 'a' });
}

describe('a whole night with every new feature', () => {
  it('about-you → personal rounds, callbacks, pirate, marks, WHAMMYs, poster', () => {
    let s = createRoom('FULL');
    for (const id of IDS) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
    // Everyone answers their about-you questions on the phone.
    for (const id of IDS) {
      for (let q = toView(s, 0, id).about; q; q = toView(s, 0, id).about) s = act(s, { type: 'about', playerId: id, id: q.id, text: `${id} secret ${q.index}` });
    }
    // No game yet: nothing for the TV to quote, no marks, no awards.
    expect(toView(s, t).callback).toBeNull();
    expect(reduce(s, { type: 'endNight', playerId: 'a', now: t }).error).toBeTruthy();

    const seen: Seen = { callbacks: [], pirate: [], personal: 0 };
    for (const [n, key] of (['meld', 'fake', 'smarty', 'odd'] as Key[]).entries()) {
      s = playGame(s, key, 11 + n, seen);
      expect(s.phase).toBe('lobby');
      expect(s.pirate === null || s.pirate.order !== undefined).toBe(true);
    }

    if (process.env.SHOW_NIGHT) console.log(JSON.stringify(seen, null, 1));
    // Personal rounds were played, and each answer was used at most once.
    expect(seen.personal).toBeGreaterThanOrEqual(3);
    expect(new Set(s.personalUsed).size).toBe(s.personalUsed.length);
    // Mr. Zam quoted earlier answers in later games, never the same line twice.
    expect(seen.callbacks.length).toBeGreaterThanOrEqual(1);
    for (const c of seen.callbacks) expect(c).toMatch(/\S/);
    expect(new Set(s.quoted).size).toBe(s.quoted.length);
    // Evil Zam hijacked rounds: an intro naming the leader, then a result.
    expect(seen.pirate.some(p => p.stage === 'intro')).toBe(true);
    expect(seen.pirate.some(p => p.stage === 'result')).toBe(true);
    for (const p of seen.pirate) expect(IDS).toContain(p.leader);
    // Avatar marks from the night show up on the players.
    const lobby = toView(s, t);
    expect(lobby.players.some(p => Object.keys(p.marks ?? {}).length > 0)).toBe(true);
    // Nobody's score went negative from a steal.
    expect(s.night.games).toHaveLength(4);
    for (const g of s.night.games) for (const v of Object.values(g.scores)) expect(v).toBeGreaterThanOrEqual(0);

    // The WHAMMYs, then the poster.
    s = act(s, { type: 'endNight', playerId: 'a', now: t });
    expect(s.phase).toBe('awards');
    const w = s.whammys!;
    expect(w.list.at(-1)!.id).toBe('champion');
    for (let i = 0; i < 40 && toView(s, t).whammys!.poster === null; i++) s = act(s, { type: 'awardNext', playerId: 'a', now: t });
    const poster = toView(s, t).whammys!.poster!;
    expect(poster).toBeTruthy();
    expect(poster.stars.length).toBeGreaterThanOrEqual(1);
    expect([...poster.stars, ...poster.cast].sort()).toEqual(IDS);
    expect(poster.credits.length).toBeGreaterThanOrEqual(IDS.length);
    expect(poster.blurbs.length).toBeGreaterThanOrEqual(1);
    // Privacy: any about-you answer on the poster was already shown in a round tonight.
    const quotedSecrets = poster.blurbs.map(b => b.quote).join(' ').match(/[abcd] secret \d/g) ?? [];
    const shown = JSON.stringify(s.night.rounds);
    for (const q of quotedSecrets) expect(shown).toContain(q);
    // Answers that never made it into a round stay secret on every screen.
    const typed = IDS.flatMap(id => [1, 2, 3].map(n => `${id} secret ${n}`));
    const hidden = typed.filter(x => !shown.includes(x));
    expect(hidden.length).toBeGreaterThan(0);
    for (const viewer of [undefined, ...IDS]) {
      const json = JSON.stringify(toView(s, t, viewer));
      for (const x of hidden) expect(json).not.toContain(x);
    }
  });

  it('the host switching Evil Zam off keeps a whole game clean', () => {
    let s = createRoom('CALM');
    for (const id of IDS) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
    s = act(s, { type: 'pirate', playerId: 'a', on: false });
    const seen: Seen = { callbacks: [], pirate: [], personal: 0 };
    s = playGame(s, 'smarty', 5, seen);
    expect(seen.pirate).toEqual([]);
  });
});
