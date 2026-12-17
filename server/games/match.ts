// Answer matching: forgiving about case, punctuation, articles, accents and small typos.

export function normalize(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // accents
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(the|a|an)\b/g, ' ')
    .replace(/\s+/g, '')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** How many typos we forgive for a target of this length. */
export function tolerance(len: number): number {
  if (len <= 3) return 0;
  if (len < 8) return 1;
  return 2;
}

export interface MatchItem {
  answer: string;
  aliases?: string[];
}

/** Index of the item this guess means, or null if it's not on the list. */
export function matchAnswer(guess: string, items: MatchItem[]): number | null {
  const g = normalize(guess);
  if (!g) return null;
  let best: { index: number; dist: number } | null = null;
  items.forEach((item, index) => {
    for (const form of [item.answer, ...(item.aliases ?? [])]) {
      const f = normalize(form);
      if (!f) continue;
      const dist = levenshtein(g, f);
      if (dist <= tolerance(f.length) && (!best || dist < best.dist)) best = { index, dist };
    }
  });
  return best ? (best as { index: number }).index : null;
}
