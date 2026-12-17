import { beforeEach, describe, expect, it } from 'vitest';
import { loadSmartyPack } from '../../server/content.ts';
import { matchAnswer, normalize } from '../../server/games/match.ts';
import {
  DURATIONS, categoryOf, setSmartyPack, smartyReduce, smartyView, startSmarty,
  type SmartyCtx, type SmartyInput, type SmartyState,
} from '../../server/games/smarty.ts';
import { itemPoints, splitPoints, type SmartyCategory } from '../../shared/smarty.ts';
import { createRoom, reduce, type RoomAction, type RoomState } from '../../server/room.ts';

const PIXAR: SmartyCategory = {
  id: 'pixar', prompt: 'Name a Pixar movie',
  items: [
    { answer: 'Toy Story' }, { answer: 'Finding Nemo', aliases: ['Nemo'] }, { answer: 'Up' },
    { answer: 'Luca' }, { answer: 'Elio' },
  ],
};
const TURTLES: SmartyCategory = {
  id: 'turtles', prompt: 'Name a turtle',
  items: [{ answer: 'Leonardo', aliases: ['Leo'] }, { answer: 'Michelangelo' }, { answer: 'Raphael' }, { answer: 'Donatello' }],
};
const PLANETS: SmartyCategory = {
  id: 'planets', prompt: 'Name a planet',
  items: ['Earth', 'Mars', 'Jupiter', 'Saturn'].map(answer => ({ answer })),
};

describe('matching', () => {
  it('ignores case, punctuation, articles and accents', () => {
    expect(normalize('  The Toy-Story! ')).toBe('toystory');
    expect(normalize('Beyoncé')).toBe('beyonce');
    expect(matchAnswer('toy story', PIXAR.items)).toBe(0);
    expect(matchAnswer('NEMO', PIXAR.items)).toBe(1);
  });
  it('forgives small typos but not on very short answers', () => {
    expect(matchAnswer('Toy Stroy', PIXAR.items)).toBe(0); // 2 typos on a long answer
    expect(matchAnswer('Lucca', PIXAR.items)).toBe(3); // 1 typo
    expect(matchAnswer('Us', PIXAR.items)).toBeNull(); // "Up" is too short to fuzz
    expect(matchAnswer('Shrek', PIXAR.items)).toBeNull();
    expect(matchAnswer('', PIXAR.items)).toBeNull();
  });
  it('picks the closest when a typo is near two answers', () => {
    const items = [{ answer: 'Pinky' }, { answer: 'Inky' }];
    expect(matchAnswer('inky', items)).toBe(1);
    expect(matchAnswer('pinky', items)).toBe(0);
  });
});

describe('points', () => {
  it('spreads 10 → 100 across the list, rounded to 5', () => {
    expect([0, 1, 2, 3, 4].map(i => itemPoints(i, 5))).toEqual([10, 35, 55, 80, 100]);
    expect([0, 1, 2, 3].map(i => itemPoints(i, 4))).toEqual([10, 40, 70, 100]);
  });
  it('splits shared answers, rounding down to 5, never below 5', () => {
    expect(splitPoints(100, 2)).toBe(50);
    expect(splitPoints(55, 2)).toBe(25);
    expect(splitPoints(10, 3)).toBe(5);
  });
});

// ---- game flow ----
const ctx = (now: number, seated = ['a', 'b', 'c'], connected = seated, audience: string[] = []): SmartyCtx =>
  ({ now, seated, connected, audience });

function play(s: SmartyState, c: SmartyCtx, ...inputs: SmartyInput[]) {
  let error: string | undefined;
  for (const i of inputs) ({ state: s, error } = smartyReduce(s, i, c));
  return { s, error };
}

describe('Smarty Pants flow', () => {
  beforeEach(() => setSmartyPack([PIXAR, TURTLES, PLANETS]));

  it('plays a full round: intro → answer → reveal (drama order) → board → scores', () => {
    let s = startSmarty(7, 0);
    expect(s.phase).toBe('intro');
    expect(s.totalRounds).toBe(3);
    s = play(s, ctx(DURATIONS.intro), { type: 'tick' }).s;
    expect(s.phase).toBe('answer');
    const cat = categoryOf(s);
    const [easy, , , , hardOrLast] = cat.items;
    // a: most known, b: least known, c: not on the list
    s = play(s, ctx(6000),
      { type: 'submit', playerId: 'a', text: easy.answer },
      { type: 'submit', playerId: 'b', text: hardOrLast?.answer ?? cat.items.at(-1)!.answer },
    ).s;
    expect(s.phase).toBe('answer');
    s = play(s, ctx(7000), { type: 'submit', playerId: 'c', text: 'definitely not on the list' }).s;
    expect(s.phase).toBe('reveal'); // everyone answered → ends early
    expect(s.results.map(r => r.playerId)).toEqual(['c', 'a', 'b']); // wrong first, then low → high
    expect(s.results.map(r => r.points)).toEqual([0, 10, 100]);
    // reveal steps
    s = play(s, ctx(7000 + DURATIONS.revealStep), { type: 'tick' }).s;
    s = play(s, ctx(7000 + 2 * DURATIONS.revealStep), { type: 'tick' }).s;
    expect(s.phase).toBe('reveal');
    s = play(s, ctx(7000 + 3 * DURATIONS.revealStep), { type: 'tick' }).s;
    expect(s.phase).toBe('board');
    expect(s.scores).toEqual({ c: 0, a: 10, b: 100 });
  });

  it('rejects double submits, late submits, audience answers and empty answers', () => {
    let s = play(startSmarty(1, 0), ctx(DURATIONS.intro), { type: 'tick' }).s;
    const deadline = s.deadline!;
    s = play(s, ctx(6000), { type: 'submit', playerId: 'a', text: 'Up' }).s;
    expect(play(s, ctx(6100), { type: 'submit', playerId: 'a', text: 'Luca' }).error).toMatch(/already/);
    expect(play(s, ctx(6100), { type: 'submit', playerId: 'b', text: '   ' }).error).toMatch(/Type/);
    expect(play(s, ctx(6100, ['a', 'b', 'c'], ['a', 'b', 'c'], ['z']), { type: 'submit', playerId: 'z', text: 'Up' }).error)
      .toMatch(/audience/);
    // within grace is fine, after grace is not
    expect(play(s, ctx(deadline + DURATIONS.grace - 1), { type: 'submit', playerId: 'b', text: 'Up' }).error).toBeUndefined();
    expect(play(s, ctx(deadline + DURATIONS.grace + 1), { type: 'submit', playerId: 'b', text: 'Up' }).error).toMatch(/late/);
  });

  it('times out to reveal when not everyone answers; disconnected players are not waited for', () => {
    let s = play(startSmarty(1, 0), ctx(DURATIONS.intro), { type: 'tick' }).s;
    // c is disconnected: a + b answering ends the phase
    const c2 = ctx(6000, ['a', 'b', 'c'], ['a', 'b']);
    s = play(s, c2, { type: 'submit', playerId: 'a', text: 'x' }, { type: 'submit', playerId: 'b', text: 'y' }).s;
    expect(s.phase).toBe('reveal');
    expect(s.results.map(r => r.playerId).sort()).toEqual(['a', 'b']);

    let t = play(startSmarty(1, 0), ctx(DURATIONS.intro), { type: 'tick' }).s;
    t = play(t, ctx(6000), { type: 'submit', playerId: 'a', text: 'x' }).s;
    t = play(t, ctx(t.deadline! + DURATIONS.grace - 1), { type: 'tick' }).s;
    expect(t.phase).toBe('answer');
    t = play(t, ctx(t.deadline! + DURATIONS.grace), { type: 'tick' }).s;
    expect(t.phase).toBe('reveal');
    expect(t.results.find(r => r.playerId === 'b')).toMatchObject({ text: '', points: 0 }); // silent players shown with 0
  });

  it('splits shared answers and doubles the last round', () => {
    setSmartyPack([PLANETS]);
    let s = startSmarty(1, 0);
    expect(s.totalRounds).toBe(1);
    s = play(s, ctx(DURATIONS.intro), { type: 'tick' }).s;
    s = play(s, ctx(6000),
      { type: 'submit', playerId: 'a', text: 'Saturn' },
      { type: 'submit', playerId: 'b', text: 'saturn' },
      { type: 'submit', playerId: 'c', text: 'Mars' }).s;
    const by = Object.fromEntries(s.results.map(r => [r.playerId, r]));
    expect(by.a).toMatchObject({ points: 50, split: 2 });
    expect(by.c.points).toBe(40);

    setSmartyPack([PIXAR, TURTLES, PLANETS]);
    let d = startSmarty(3, 0);
    d = { ...d, round: 2, phase: 'intro' };
    d = play(d, ctx(DURATIONS.intro), { type: 'tick' }).s;
    const last = categoryOf(d).items.at(-1)!.answer;
    d = play(d, ctx(6000), { type: 'submit', playerId: 'a', text: last }, { type: 'submit', playerId: 'b', text: 'zzz' },
      { type: 'submit', playerId: 'c', text: 'zzz' }).s;
    expect(d.results.find(r => r.playerId === 'a')!.points).toBe(200);
    expect(smartyView(d, 0).double).toBe(true);
  });

  it('goes through 3 rounds to a final, with different categories', () => {
    let s = startSmarty(5, 0);
    const prompts = new Set<string>();
    let now = 0;
    for (let guard = 0; s.phase !== 'final' && guard < 50; guard++) {
      prompts.add(categoryOf(s).prompt);
      now = (s.deadline ?? now) + DURATIONS.grace;
      s = play(s, ctx(now), { type: 'tick' }).s;
    }
    expect(s.phase).toBe('final');
    expect(prompts.size).toBe(3);
  });

  it('hides answers and the secret list until the board', () => {
    let s = play(startSmarty(1, 0), ctx(DURATIONS.intro), { type: 'tick' }).s;
    s = play(s, ctx(6000), { type: 'submit', playerId: 'a', text: 'secret!' }).s;
    const v = smartyView(s, 6000);
    expect(v.submitted).toEqual(['a']);
    expect(v.results).toEqual([]);
    expect(v.list).toBeNull();
    expect(JSON.stringify(v)).not.toContain('secret!');
    expect(JSON.stringify(v)).not.toContain(categoryOf(s).items[0].answer === v.prompt ? '##' : categoryOf(s).items.at(-1)!.answer);
  });

  it('host can skip intro/board/scores but not the answer phase', () => {
    const s = startSmarty(1, 0);
    expect(play(s, ctx(10), { type: 'next' }).s.phase).toBe('answer');
    const a = play(s, ctx(10), { type: 'next' }).s;
    expect(play(a, ctx(20), { type: 'next' }).error).toBeTruthy();
  });

  it('audience bets, and the board says if they called it', () => {
    let s = play(startSmarty(1, 0), ctx(DURATIONS.intro), { type: 'tick' }).s;
    const c = ctx(6000, ['a', 'b'], ['a', 'b'], ['x', 'y']);
    expect(play(s, c, { type: 'bet', playerId: 'a', target: 'b' }).error).toMatch(/audience/);
    s = play(s, c, { type: 'bet', playerId: 'x', target: 'b' }, { type: 'bet', playerId: 'y', target: 'b' }).s;
    const last = categoryOf(s).items.at(-1)!.answer;
    s = play(s, c, { type: 'submit', playerId: 'a', text: 'nope' }, { type: 'submit', playerId: 'b', text: last }).s;
    s = play(s, ctx(1e9), { type: 'tick' }).s;
    s = play(s, ctx(2e9), { type: 'tick' }).s;
    expect(s.phase).toBe('board');
    const v = smartyView(s, 0);
    expect(v.betCounts).toEqual({ b: 2 });
    expect(v.audienceCalledIt).toBe(true);
  });
});

describe('room + Smarty Pants', () => {
  beforeEach(() => setSmartyPack([PIXAR, TURTLES, PLANETS]));
  const run = (state: RoomState, ...actions: RoomAction[]) => {
    let error: string | undefined;
    for (const a of actions) ({ state, error } = reduce(state, a));
    return { state, error };
  };

  it('starting Smarty Pants creates a game; non-hosts cannot skip; back clears it', () => {
    let { state } = run(createRoom('BCDF'),
      { type: 'join', playerId: 'h', name: 'H' }, { type: 'join', playerId: 'p', name: 'P' },
      { type: 'join', playerId: 'q', name: 'Q' }, { type: 'select', playerId: 'h' },
      { type: 'start', playerId: 'h', now: 0, seed: 9 });
    expect(state.smarty?.phase).toBe('intro');
    expect(run(state, { type: 'game', playerId: 'p', move: { type: 'next' }, now: 1 }).error).toMatch(/host/);
    state = run(state, { type: 'game', playerId: 'h', move: { type: 'next' }, now: 1 }).state;
    expect(state.smarty?.phase).toBe('answer');
    state = run(state, { type: 'back', playerId: 'h' }).state;
    expect(state.smarty).toBeNull();
  });
});

describe('content pack', () => {
  const pack = loadSmartyPack('content/smarty-pants.json');
  it('loads at least 40 categories with 4–12 items', () => {
    expect(pack.length).toBeGreaterThanOrEqual(40);
  });
  it.each(pack.map(c => [c.prompt, c] as const))('every answer and alias matches itself: %s', (_p, cat) => {
    cat.items.forEach((item, i) => {
      for (const form of [item.answer, ...(item.aliases ?? [])]) {
        expect(matchAnswer(form, cat.items), `"${form}" in "${cat.prompt}"`).toBe(i);
      }
    });
  });
});
