// Draft prompt packs (content/drafts): the same checks as the live packs, plus no repeats of a live
// entry. Drafts are not loaded by the game until they're approved and merged.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadFakePack, loadMeldPack, loadOddPack, loadSmartyPack } from '../../server/content.ts';
import { lieProblem } from '../../server/games/fake.ts';
import { matchAnswer } from '../../server/games/match.ts';

const has = (f: string) => existsSync(`content/drafts/${f}`);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

describe.runIf(has('smarty-pants.json'))('Smarty Pants drafts', () => {
  const draft = loadSmartyPack('content/drafts/smarty-pants.json');
  const live = new Set(loadSmartyPack('content/smarty-pants.json').map(c => norm(c.prompt)));
  it('no category repeats a live one', () => {
    expect(draft.filter(c => live.has(norm(c.prompt))).map(c => c.prompt)).toEqual([]);
  });
  it.each(draft.map(c => [c.prompt, c] as const))('every answer and alias matches itself: %s', (_p, cat) => {
    cat.items.forEach((item, i) => {
      for (const form of [item.answer, ...(item.aliases ?? [])]) {
        expect(matchAnswer(form, cat.items), `"${form}" in "${cat.prompt}"`).toBe(i);
      }
    });
  });
});

describe.runIf(has('mind-meld.json'))('Mind Meld drafts', () => {
  it('load, and no clue repeats a live one', () => {
    const draft = loadMeldPack('content/drafts/mind-meld.json');
    const live = new Set(loadMeldPack('content/mind-meld.json').map(p => norm(p.clue)));
    expect(draft.filter(p => live.has(norm(p.clue))).map(p => p.clue)).toEqual([]);
  });
});

describe.runIf(has('odd-one-out.json'))('Odd One Out drafts', () => {
  it('load, and no secret word or category repeats a live one', () => {
    const draft = loadOddPack('content/drafts/odd-one-out.json');
    const liveCases = loadOddPack('content/odd-one-out.json');
    const words = new Set(liveCases.map(c => norm(c.word)));
    const cats = new Set(liveCases.map(c => norm(c.category)));
    expect(draft.filter(c => words.has(norm(c.word)) || cats.has(norm(c.category))).map(c => c.word)).toEqual([]);
  });
});

describe.runIf(has('fake-facts.json'))('Fake Facts drafts', () => {
  const draft = loadFakePack('content/drafts/fake-facts.json');
  it('load, and no fact repeats a live one', () => {
    const live = new Set(loadFakePack('content/fake-facts.json').map(f => norm(f.fact)));
    expect(draft.filter(f => live.has(norm(f.fact))).map(f => f.fact)).toEqual([]);
  });
  it.each(draft.map(f => [f.fact, f] as const))('the truth (and its other spellings) is refused as a lie: %s', (_f, fact) => {
    for (const form of [fact.answer, ...(fact.aliases ?? [])]) expect(lieProblem(form, fact), form).toMatch(/truth/);
  });
});
