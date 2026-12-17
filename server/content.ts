// Loads prompt packs from JSON files in content/, with friendly errors for hand-edited files.
import { readFileSync } from 'node:fs';
import type { SmartyCategory } from '../shared/smarty.ts';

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
