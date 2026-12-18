// Live prompt packs: sizes, no repeats inside a pack, and Fake Facts truths that can't be typed as a lie.
// (Smarty Pants answer matching is checked in smarty.test.ts.)
import { describe, expect, it } from 'vitest';
import { loadFakePack, loadMeldPack, loadOddPack, loadSmartyPack } from '../../server/content.ts';
import { lieProblem } from '../../server/games/fake.ts';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dupes = (keys: string[]) => keys.map(norm).filter((k, i, all) => all.indexOf(k) !== i);

describe('live packs', () => {
  it('Smarty Pants: 90+ categories, no repeated prompt', () => {
    const pack = loadSmartyPack('content/smarty-pants.json');
    expect(pack.length).toBeGreaterThanOrEqual(90);
    expect(dupes(pack.map(c => c.prompt))).toEqual([]);
  });
  it('Mind Meld: 100+ prompts, no repeated clue', () => {
    const pack = loadMeldPack('content/mind-meld.json');
    expect(pack.length).toBeGreaterThanOrEqual(100);
    expect(dupes(pack.map(p => p.clue))).toEqual([]);
  });
  it('Odd One Out: 90+ cases, no repeated secret word or category', () => {
    const pack = loadOddPack('content/odd-one-out.json');
    expect(pack.length).toBeGreaterThanOrEqual(90);
    expect(dupes(pack.map(c => c.word))).toEqual([]);
    expect(dupes(pack.map(c => c.category))).toEqual([]);
  });
  const facts = loadFakePack('content/fake-facts.json');
  it('Fake Facts: 100+ facts, no repeated fact', () => {
    expect(facts.length).toBeGreaterThanOrEqual(100);
    expect(dupes(facts.map(f => f.fact))).toEqual([]);
  });
  it.each(facts.map(f => [f.fact, f] as const))('the truth is refused as a lie: %s', (_f, fact) => {
    for (const form of [fact.answer, ...(fact.aliases ?? [])]) expect(lieProblem(form, fact), form).toMatch(/truth/);
  });
});
