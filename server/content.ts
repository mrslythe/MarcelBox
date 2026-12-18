// Loads prompt packs from JSON files in content/, with friendly errors for hand-edited files.
import { readFileSync } from 'node:fs';
import type { MeldPrompt } from '../shared/meld.ts';
import { BLANK, type FakeFact } from '../shared/fake.ts';
import type { OddCase } from '../shared/odd.ts';
import type { SmartyCategory } from '../shared/smarty.ts';
import type { AboutQuestion } from '../shared/about.ts';

export function loadSmartyPack(path: string): SmartyCategory[] {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const list: unknown[] = Array.isArray(data) ? data : data.categories;
  if (!Array.isArray(list)) throw new Error(`${path}: expected a "categories" list`);
  const seen = new Set<string>();
  return list.map((raw, n) => {
    const c = raw as SmartyCategory;
    const where = `${path}: category #${n + 1}`;
    if (!c || typeof c.prompt !== 'string' || !c.prompt.trim()) throw new Error(`${where} needs a "prompt"`);
    if (!Array.isArray(c.items) || c.items.length < 4 || c.items.length > 12) {
      throw new Error(`${where} ("${c.prompt}") needs 4 to 12 items, most known first`);
    }
    for (const it of c.items) {
      if (!it || typeof it.answer !== 'string' || !it.answer.trim()) throw new Error(`${where}: every item needs an "answer"`);
      if (it.aliases !== undefined && !(Array.isArray(it.aliases) && it.aliases.every(a => typeof a === 'string'))) {
        throw new Error(`${where}: "aliases" must be a list of words`);
      }
    }
    const id = c.id || c.prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (seen.has(id)) throw new Error(`${where}: duplicate id "${id}"`);
    seen.add(id);
    return { id, prompt: c.prompt.trim(), items: c.items };
  });
}

export function loadMeldPack(path: string): MeldPrompt[] {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const list: unknown[] = Array.isArray(data) ? data : data.prompts;
  if (!Array.isArray(list)) throw new Error(`${path}: expected a "prompts" list`);
  const seen = new Set<string>();
  return list.map((raw, n) => {
    const p = raw as MeldPrompt;
    const where = `${path}: prompt #${n + 1}`;
    for (const k of ['left', 'right', 'clue'] as const) {
      if (!p || typeof p[k] !== 'string' || !p[k].trim()) throw new Error(`${where} needs "${k}"`);
    }
    const id = p.id || `${p.left}-${p.right}-${p.clue}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (seen.has(id)) throw new Error(`${where}: duplicate prompt "${p.clue}"`);
    seen.add(id);
    return { id, left: p.left.trim(), right: p.right.trim(), clue: p.clue.trim() };
  });
}

export function loadOddPack(path: string): OddCase[] {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const list: unknown[] = Array.isArray(data) ? data : data.cases;
  if (!Array.isArray(list)) throw new Error(`${path}: expected a "cases" list`);
  const seen = new Set<string>();
  return list.map((raw, n) => {
    const c = raw as OddCase;
    const where = `${path}: case #${n + 1}`;
    for (const k of ['category', 'word'] as const) {
      if (!c || typeof c[k] !== 'string' || !c[k].trim()) throw new Error(`${where} needs "${k}"`);
    }
    if (c.aliases !== undefined && !(Array.isArray(c.aliases) && c.aliases.every(a => typeof a === 'string'))) {
      throw new Error(`${where}: "aliases" must be a list of words`);
    }
    const id = c.id || `${c.category}-${c.word}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (seen.has(id)) throw new Error(`${where}: duplicate case "${c.word}"`);
    seen.add(id);
    return { id, category: c.category.trim(), word: c.word.trim(), ...(c.aliases ? { aliases: c.aliases } : {}) };
  });
}

export function loadFakePack(path: string): FakeFact[] {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const list: unknown[] = Array.isArray(data) ? data : data.facts;
  if (!Array.isArray(list)) throw new Error(`${path}: expected a "facts" list`);
  const seen = new Set<string>();
  return list.map((raw, n) => {
    const f = raw as FakeFact;
    const where = `${path}: fact #${n + 1}`;
    for (const k of ['fact', 'answer'] as const) {
      if (!f || typeof f[k] !== 'string' || !f[k].trim()) throw new Error(`${where} needs "${k}"`);
    }
    if (!f.fact.includes(BLANK)) throw new Error(`${where} needs ${BLANK} where the blank goes`);
    if (f.aliases !== undefined && !(Array.isArray(f.aliases) && f.aliases.every(a => typeof a === 'string'))) {
      throw new Error(`${where}: "aliases" must be a list of words`);
    }
    const id = f.id || f.fact.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    if (seen.has(id)) throw new Error(`${where}: duplicate fact`);
    seen.add(id);
    return { id, fact: f.fact.trim(), answer: f.answer.trim(), ...(f.aliases ? { aliases: f.aliases } : {}) };
  });
}

export function loadAboutPack(path: string): AboutQuestion[] {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  const list: unknown[] = Array.isArray(data) ? data : data.questions;
  if (!Array.isArray(list)) throw new Error(`${path}: expected a "questions" list`);
  const seen = new Set<string>();
  return list.map((raw, n) => {
    const q = raw as AboutQuestion;
    const where = `${path}: question #${n + 1}`;
    for (const k of ['id', 'ask', 'about', 'fact', 'left', 'right'] as const) {
      if (!q || typeof q[k] !== 'string' || !q[k].trim()) throw new Error(`${where} needs "${k}"`);
    }
    if (q.fact.split(BLANK).length !== 2) throw new Error(`${where}: "fact" needs exactly one ${BLANK}`);
    if (!q.fact.includes('{name}')) throw new Error(`${where}: "fact" needs {name}`);
    if (seen.has(q.id)) throw new Error(`${where}: duplicate id "${q.id}"`);
    seen.add(q.id);
    return { id: q.id, ask: q.ask.trim(), about: q.about.trim(), fact: q.fact.trim(), left: q.left.trim(), right: q.right.trim() };
  });
}
