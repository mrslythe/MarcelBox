// Avatar marks: what a player's face picks up through the night (see server/marks.ts for the rules).

export const MARK_IDS = ['crown', 'halo', 'dunce', 'antennae', 'bandage', 'mask', 'glasses', 'sweat'] as const;
export type MarkId = (typeof MARK_IDS)[number];

/** Marks a player has, with a count where it matters (crowns). */
export type Marks = Partial<Record<MarkId, number>>;

/** Name and reason, for the TV pop-up, the phone toast and the guide. */
export const MARK_INFO: Record<MarkId, { name: string; why: string }> = {
  crown: { name: 'Crown', why: 'won a game' },
  halo: { name: 'Halo', why: 'arrested while innocent' },
  dunce: { name: 'Dunce cap', why: '3 rounds with zero points' },
  antennae: { name: 'Antennae', why: '2 Mind Meld bullseyes' },
  bandage: { name: 'Bandage', why: 'caught faking' },
  mask: { name: 'Bandit mask', why: 'lies that fooled 3 people' },
  glasses: { name: 'Nerd glasses', why: '3 deep cuts' },
  sweat: { name: 'Cold sweat', why: 'came last in a game' },
};
