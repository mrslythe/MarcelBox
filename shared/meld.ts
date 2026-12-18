// Mind Meld types and scoring shared by server, TV and phones.

export interface MeldPrompt {
  id: string;
  left: string;
  right: string;
  clue: string;
}

export type MeldPhase = 'intro' | 'answer' | 'reveal' | 'scores' | 'final';

export type MeldMove =
  | { type: 'lock'; pos: number }
  | { type: 'next' }
  | { type: 'again' };

export interface MeldResult {
  playerId: string;
  pos: number;
  distance: number;
  points: number; // includes the meld bonus and the double round
}

export interface MeldView {
  round: number; // 1-based
  totalRounds: number;
  double: boolean;
  /** This round came from the players' own answers or tonight's history ("ABOUT YOU" badge). */
  personal: boolean;
  phase: MeldPhase;
  left: string;
  right: string;
  clue: string;
  deadline: number | null;
  serverNow: number;
  submitted: string[]; // seated players who locked in
  audienceIn: number; // how many audience members locked in
  /** From the reveal on. */
  results: MeldResult[];
  target: number | null;
  audiencePos: number | null;
  meld: boolean;
  scores: Record<string, number>;
  roundGain: Record<string, number>;
}

export const MELD_ROUNDS = 6;
/** Scoring rings around the target: within N of it = points. */
export const MELD_BANDS = [
  { within: 4, points: 100 },
  { within: 9, points: 60 },
  { within: 15, points: 30 },
  { within: 22, points: 10 },
];
export const MELD_SPREAD = 20; // everyone within this of each other = MIND MELD
export const MELD_BONUS = 50;

export function bandPoints(distance: number): number {
  return MELD_BANDS.find(b => distance <= b.within)?.points ?? 0;
}
