// Odd One Out types and scoring shared by server, TV and phones.

export interface OddCase {
  id: string;
  category: string;
  word: string;
  aliases?: string[];
}

export type OddPhase = 'intro' | 'clue' | 'evidence' | 'vote' | 'verdict' | 'guess' | 'reveal' | 'scores' | 'final';

export type OddMove =
  | { type: 'clue'; text: string }
  | { type: 'vote'; target: string }
  | { type: 'guess'; text: string }
  | { type: 'next' }
  | { type: 'again' };

export interface OddClue {
  playerId: string;
  text: string | null; // null = no clue filed
}

/** What only one phone gets: its own case file. */
export interface OddSecret {
  faker: boolean;
  word: string | null; // null for the faker
}

export interface OddView {
  round: number; // 1-based
  totalRounds: number;
  double: boolean;
  /** This round came from the players' own answers or tonight's history ("ABOUT YOU" badge). */
  personal: boolean;
  phase: OddPhase;
  category: string;
  deadline: number | null;
  serverNow: number;
  cast: string[]; // seated players in this round
  submitted: string[]; // clue phase: filed a clue; vote phase: voted
  audienceIn: number;
  /** From the evidence on, in pinning order. */
  clues: OddClue[];
  /** From the verdict on. */
  votes: Record<string, string>; // voter -> suspect
  crowdVote: string | null;
  arrested: string | null; // null = hung jury
  caught: boolean;
  /** At the verdict if caught, otherwise at the reveal. */
  fakerId: string | null;
  /** From the reveal on. */
  word: string | null;
  guess: string | null;
  guessRight: boolean;
  scores: Record<string, number>;
  roundGain: Record<string, number>;
  /** Only in the copy sent to that phone; null on the TV. */
  me: OddSecret | null;
}

export const ODD_ROUNDS = 4;
export const ODD_POINTS = { caughtVote: 100, steal: 150, escape: 250 };
export const CLUE_MAX = 24;
export const CLUE_WORDS = 3;
