// The movie poster: made up from the night, quoting only what was already on the TV.
import { beforeEach, describe, expect, it } from 'vitest';
import { computePoster, shownAbout } from '../../server/poster.ts';
import { computeWhammys } from '../../server/whammys.ts';
import { setAboutPack, type AboutEntry } from '../../server/personal.ts';
import type { Night } from '../../server/night.ts';

beforeEach(() => {
  setAboutPack([{ id: 'toxic', ask: 'Toxic trait?', about: 'toxic trait', fact: "{name}'s toxic trait is ____.", left: 'Fine', right: 'Bad' }]);
});

const P = (ids: string[]) => ids.map((id, n) => ({ id, name: id.toUpperCase(), color: '#fff', face: n, connected: true, audience: false }));
const base = { at: 0, gameNo: 1, round: 1, totalRounds: 5, double: false, gain: {} };
const fake = (fact: string, truth: string, lies: { text: string; authors: string[]; fooled: string[] }[]) => ({
  ...base, game: 'fake-facts' as const, fact, truth, lies: lies.map(l => ({ ...l, crowd: 0 })), truthPickers: [],
});
const about = (answers: Record<string, string>): AboutEntry => ({ asked: Object.keys(answers), answers, done: Object.keys(answers) });

const liarNight: Night = {
  started: 1,
  games: [{ at: 0, game: 'fake-facts', gameNo: 1, scores: { a: 500, b: 100, c: 300 }, winners: ['a'] }],
  rounds: [
    fake('Cats sleep ____ a day.', '16 hours', [{ text: 'in shifts', authors: ['a'], fooled: ['b', 'c'] }]),
    fake("B's toxic trait is ____.", 'texting back in 3 days', [{ text: 'snoring', authors: ['c'], fooled: ['b'] }]),
  ],
};

function poster(night: Night, ab: Record<string, AboutEntry> = {}, seed = 1) {
  const players = P(['a', 'b', 'c']);
  return computePoster({ night, players, awards: computeWhammys(night, players), about: ab, seed });
}

describe('computePoster', () => {
  it('a night of lies is a thriller starring Player of the Night', () => {
    const p = poster(liarNight);
    expect(p.style).toBe('thriller');
    expect(p.stars).toEqual(['a']);
    expect(p.cast).toEqual(['b', 'c']);
    // Title comes from the top story (Best Liar, A).
    expect(["The Lie That Fooled Everyone", "Don't Trust A", 'A Lies Again']).toContain(p.title);
    expect(p.blurbs[0]).toEqual({ stars: 5, quote: 'in shifts', by: 'A, fooling 2 people' });
    expect(p.laurels[0]).toEqual({ award: 'Best Liar', name: 'A' });
    expect(p.credits[0]).toEqual({ name: 'A', role: 'The Hero' });
    expect(p.credits.find(c => c.name === 'B')!.role).toBe('The Gullible One');
    expect(p.rating).toMatch(/^for shameless lying/);
    expect(p.billing).toBe('1 game · 2 rounds');
  });

  it('only quotes "about you" answers that came up in a round', () => {
    const ab = { b: about({ toxic: 'texting back in 3 days' }), c: about({ toxic: 'never on time' }) };
    expect(shownAbout(liarNight, P(['a', 'b', 'c']), ab).map(x => x.text)).toEqual(['texting back in 3 days']);
    const p = poster(liarNight, ab);
    expect(p.blurbs[1]).toEqual({ stars: 4, quote: 'texting back in 3 days', by: "B's toxic trait" });
    expect(JSON.stringify(p)).not.toContain('never on time');
  });

  it('Mr. Zam fills in the reviews; a quiz night is a comedy', () => {
    const night: Night = {
      started: 1,
      games: [{ at: 0, game: 'smarty-pants', gameNo: 1, scores: { a: 0, b: 900, c: 100 }, winners: ['b'] }],
      rounds: [{ ...base, game: 'smarty-pants', prompt: 'Name a color', size: 6, bets: {},
        answers: [{ playerId: 'a', text: 'Beige', item: null, points: 0, split: 0 }, { playerId: 'b', text: 'Puce', item: 5, points: 900, split: 1 }] }],
    };
    const p = poster(night);
    expect(p.style).toBe('comedy');
    expect(p.stars).toEqual(['b']);
    expect(p.blurbs).toHaveLength(2);
    expect(p.blurbs.every(b => b.by === 'Mr. Zam')).toBe(true);
    expect(new Set(p.blurbs.map(b => b.quote)).size).toBe(2);
  });

  it('is the same for the same seed', () => {
    expect(poster(liarNight, {}, 7)).toEqual(poster(liarNight, {}, 7));
  });
});
