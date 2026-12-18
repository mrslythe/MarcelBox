// Which prompts a game plays, so a game night doesn't repeat itself.

/** Fisher–Yates with the game's seeded random, so a seed always gives the same order. */
export function shuffle<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Shuffle the pack's positions, then put prompts never played tonight first and the rest from
 * least to most recently played. `played` is the room's history for this game, oldest first.
 */
export function freshOrder(size: number, rand: () => number, played: readonly number[], take: number): number[] {
  const last = new Map<number, number>();
  played.forEach((index, at) => last.set(index, at));
  const indices = shuffle(Array.from({ length: size }, (_, i) => i), rand);
  indices.sort((a, b) => (last.get(a) ?? -1) - (last.get(b) ?? -1)); // stable: ties keep the shuffle
  return indices.slice(0, Math.min(take, size));
}

/** Put personal rounds into their slots (skipping slots past the second-to-last round). */
export function placeCustom<T>(items: readonly T[], slots: readonly number[], totalRounds: number): Record<number, T> {
  const out: Record<number, T> = {};
  const free = slots.filter(r => r < totalRounds - 1);
  items.slice(0, free.length).forEach((item, i) => { out[free[i]] = item; });
  return out;
}

/** Drop personal rounds that would land on or past the last round (a short pack can shorten a game). */
export function trimCustom<T>(custom: Record<number, T>, totalRounds: number): Record<number, T> {
  return Object.fromEntries(Object.entries(custom).filter(([r]) => Number(r) < totalRounds - 1)) as Record<number, T>;
}
