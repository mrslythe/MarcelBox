// Personal prompts: "about you" answers typed on the phones become rounds in each game.
import { beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { setMeldPack } from '../../server/games/meld.ts';
import { setOddPack } from '../../server/games/odd.ts';
import { setFakePack } from '../../server/games/fake.ts';
import { placeCustom } from '../../server/games/order.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { aboutProblem, cleanAbout, setAboutPack } from '../../server/personal.ts';
import { loadAboutPack } from '../../server/content.ts';
import type { AboutQuestion } from '../../shared/about.ts';

const QUESTIONS: AboutQuestion[] = Array.from({ length: 6 }, (_, i) => ({
  id: `q${i}`, ask: `Question ${i}?`, about: `thing ${i}`, fact: `{name}'s thing ${i} is ____.`, left: 'Tame', right: 'Wild',
}));

beforeEach(() => {
  setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: [{ answer: 'Red' }, { answer: 'Blue' }] })));
  setMeldPack(Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, left: 'Mild', right: 'Wild', clue: `Clue ${i}` })));
  setOddPack(Array.from({ length: 8 }, (_, i) => ({ id: `o${i}`, category: `Category ${i}`, word: `Word${i}` })));
  setFakePack(Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, fact: `Fact ${i} is ____.`, answer: `Truth${i}` })));
  setAboutPack(QUESTIONS);
});

let t = 0;
function act(s: RoomState, a: RoomAction): RoomState {
  const r = reduce(s, a);
  expect(r.error, JSON.stringify(a)).toBeUndefined();
  return r.state;
}
const tick = (s: RoomState) => reduce(s, { type: 'tick', now: (t += 1_000_000) }).state;

function joined(ids: string[]): RoomState {
  let s = createRoom('ABTU');
  for (const id of ids) s = act(s, { type: 'join', playerId: id, name: id.toUpperCase() });
  return s;
}
/** Every player answers all their questions with "<id> answer <n>". */
function answerAll(s: RoomState): RoomState {
  for (const p of s.players) {
    for (;;) {
      const q = toView(s, 0, p.id).about;
      if (!q) break;
      s = act(s, { type: 'about', playerId: p.id, id: q.id, text: `${p.id} ans${q.index}` });
    }
  }
  return s;
}
function start(s: RoomState, gameIndex: number, seed = 7): RoomState {
  s = act(s, { type: 'pick', playerId: s.hostId!, index: gameIndex });
  s = act(s, { type: 'select', playerId: s.hostId! });
  return act(s, { type: 'start', playerId: s.hostId!, now: t, seed });
}

describe('about-you answers', () => {
  it('each seated player gets 3 questions, spread across the pool', () => {
    const s = joined(['a', 'b']);
    expect(s.about.a.asked).toHaveLength(3);
    expect(s.about.b.asked).toHaveLength(3);
    // 6 questions, 2 players: nobody shares a question.
    expect(new Set([...s.about.a.asked, ...s.about.b.asked]).size).toBe(6);
  });

  it('the phone sees one question at a time; the TV sees none', () => {
    let s = joined(['a', 'b', 'c']);
    const first = toView(s, 0, 'a').about!;
    expect(first).toMatchObject({ index: 1, of: 3 });
    expect(toView(s, 0).about).toBeNull();
    s = act(s, { type: 'about', playerId: 'a', id: first.id, text: '  Pizza!!  ' });
    expect(s.about.a.answers[first.id]).toBe('Pizza');
    const second = toView(s, 0, 'a').about!;
    expect(second.index).toBe(2);
    s = act(s, { type: 'about', playerId: 'a', id: second.id, text: null }); // skip
    expect(s.about.a.answers[second.id]).toBeUndefined();
    expect(toView(s, 0, 'a').about!.index).toBe(3);
    // Answers never reach a screen.
    expect(JSON.stringify(toView(s, 0, 'b'))).not.toContain('Pizza');
  });

  it('refuses bad answers and other players\' questions', () => {
    const s = joined(['a', 'b']);
    const q = toView(s, 0, 'a').about!;
    expect(reduce(s, { type: 'about', playerId: 'a', id: q.id, text: '   ' }).error).toBeTruthy();
    expect(reduce(s, { type: 'about', playerId: 'a', id: q.id, text: 'x'.repeat(41) }).error).toBeTruthy();
    expect(reduce(s, { type: 'about', playerId: 'b', id: q.id, text: 'hi' }).error).toBeTruthy();
    const done = act(s, { type: 'about', playerId: 'a', id: q.id, text: 'ok' });
    expect(reduce(done, { type: 'about', playerId: 'a', id: q.id, text: 'again' }).error).toBe('Already answered.');
  });

  it('the audience gets no questions', () => {
    const s = joined(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
    expect(s.players.find(p => p.id === 'i')!.audience).toBe(true);
    expect(s.about.i).toBeUndefined();
    expect(toView(s, 0, 'i').about).toBeNull();
  });

  it('cleans and checks text', () => {
    expect(cleanAbout(' <b>Tacos</b>. ')).toBe('bTacos/b');
    expect(aboutProblem('')).toBeTruthy();
    expect(aboutProblem('!!!')).toBeTruthy();
    expect(aboutProblem('Tacos')).toBeNull();
  });
});

describe('personal rounds', () => {
  it('placeCustom never uses the last round', () => {
    expect(placeCustom(['x', 'y'], [1, 2], 3)).toEqual({ 1: 'x' });
  });

  it('Mind Meld: rounds 2 and 5 are players\' answers', () => {
    const s = start(answerAll(joined(['a', 'b', 'c'])), 1);
    const m = s.meld!;
    expect(Object.keys(m.custom!).map(Number)).toEqual([1, 4]);
    expect(m.custom![1].clue).toMatch(/^[ABC]'s thing \d: “[abc] ans\d”$/);
    expect(s.personalUsed).toHaveLength(2);
    expect(toView(s, 0).meld!.personal).toBe(false);
    let x = s;
    for (let i = 0; i < 40 && x.meld!.round < 1; i++) x = tick(x);
    expect(toView(x, 0).meld!.personal).toBe(true);
    expect(toView(x, 0).meld!.clue).toBe(m.custom![1].clue);
  });

  it('Fake Facts: the subject sits the round out and the truth is their answer', () => {
    let s = start(answerAll(joined(['a', 'b', 'c', 'd'])), 3);
    const f = s.fake!;
    const custom = f.custom![1];
    expect(custom.fact).toMatch(/^[ABCD]'s thing \d is ____\.$/);
    for (let i = 0; i < 60 && s.fake!.round < 1; i++) s = tick(s);
    const v = toView(s, 0).fake!;
    expect(v.personal).toBe(true);
    expect(v.subject).toBe(custom.subject);
    expect(s.fake!.cast).not.toContain(custom.subject);
    expect(s.fake!.cast).toHaveLength(3);
  });

  it('Fake Facts: works with 3 players (the subject sits out, 2 still play)', () => {
    const s = start(answerAll(joined(['a', 'b', 'c'])), 3);
    expect(Object.keys(s.fake!.custom!)).toHaveLength(2);
  });

  it('Odd One Out: the word is an answer, and its author is never the faker', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let s = start(answerAll(joined(['a', 'b', 'c', 'd'])), 2, seed);
      const c = s.odd!.custom![2];
      expect(c.word).toMatch(/^[abcd] ans\d$/);
      expect(c.category).toMatch(/^[ABCD]'s thing \d$/);
      for (let i = 0; i < 200 && s.odd!.round < 2; i++) s = tick(s);
      for (let i = 0; i < 20 && !s.odd!.fakerId; i++) s = tick(s);
      expect(s.odd!.round).toBe(2);
      expect(s.odd!.fakerId).not.toBe(c.author);
    }
  });

  it('Smarty Pants: "Name a player who..." only once tonight has some history', () => {
    let s = start(answerAll(joined(['a', 'b', 'c'])), 0);
    expect(s.smarty!.custom).toEqual({}); // nothing has happened yet
    // Play the first game out: a answers, b and c leave blanks.
    for (let i = 0; i < 300 && s.smarty!.phase !== 'final'; i++) {
      if (s.smarty!.phase === 'answer' && !s.smarty!.answers.a) {
        s = act(s, { type: 'game', playerId: 'a', move: { type: 'submit', text: 'Red' }, now: t });
      }
      s = tick(s);
    }
    s = act(s, { type: 'game', playerId: 'a', move: { type: 'again' }, now: t, seed: 9 });
    const cat = s.smarty!.custom![1];
    expect(cat).toBeTruthy();
    expect(cat.prompt).toMatch(/^Name a player who/);
    for (const it of cat.items) expect(['A', 'B', 'C']).toContain(it.answer);
  });

  it('an answer is used once a night', () => {
    let s = answerAll(joined(['a', 'b', 'c']));
    s = start(s, 1);
    const first = Object.values(s.meld!.custom!).map(p => p.clue);
    s = act(s, { type: 'back', playerId: 'a' });
    s = start(s, 1, 99);
    const second = Object.values(s.meld!.custom!).map(p => p.clue);
    expect(second.some(c => first.includes(c))).toBe(false);
    expect(s.personalUsed).toHaveLength(4);
  });

  it('no answers, no personal rounds', () => {
    const s = start(joined(['a', 'b', 'c']), 1);
    expect(s.meld!.custom).toEqual({});
  });
});

describe('about-you pack', () => {
  it('30+ questions, each with one blank and a {name}', () => {
    const pack = loadAboutPack('content/about-you.json');
    expect(pack.length).toBeGreaterThanOrEqual(30);
    for (const q of pack) {
      expect(q.fact).toContain('{name}');
      expect(q.fact.split('____')).toHaveLength(2);
    }
    expect(new Set(pack.map(q => q.id)).size).toBe(pack.length);
  });
});
