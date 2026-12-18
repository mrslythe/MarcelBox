// Fake Facts types and scoring shared by server, TV and phones.

export interface FakeFact {
  id: string;
  fact: string; // contains ____ where the blank goes
  answer: string;
  aliases?: string[];
}

export type FakePhase = 'intro' | 'write' | 'pick' | 'reveal' | 'scores' | 'final';

export type FakeMove =
  | { type: 'lie'; text: string }
  | { type: 'pick'; choice: string }
  | { type: 'next' }
  | { type: 'again' };

export interface FakeChoice {
  id: string;
  text: string;
}

/** A clipping as revealed: who wrote it, who fell for it. */
export interface FakeResult extends FakeChoice {
  truth: boolean;
  authors: string[];
  pickers: string[]; // seated players who picked it
  crowd: number; // audience members who picked it
}

/** What only one phone gets. */
export interface FakeMine {
  lie: string | null; // the lie you wrote
  choice: string | null; // your clipping's id (you can't pick it)
  pick: string | null; // the clipping you picked
}

export interface FakeView {
  round: number; // 1-based
  totalRounds: number;
  double: boolean;
  /** This round came from a player's own answer ("ABOUT YOU" badge). */
  personal: boolean;
  /** The player this round is about; they sit it out. */
  subject: string | null;
  phase: FakePhase;
  fact: string;
  deadline: number | null;
  serverNow: number;
  cast: string[];
  submitted: string[]; // write: wrote a lie; pick: picked
  audienceIn: number;
  /** From the pick on, shuffled; the truth is in here, unmarked. */
  choices: FakeChoice[];
  /** From the reveal on: picked lies (fewest pickers first), then the truth. */
  results: FakeResult[];
  /** From the reveal on: lies nobody picked (authors named at the end). */
  duds: FakeResult[];
  answer: string | null;
  scores: Record<string, number>;
  roundGain: Record<string, number>;
  /** Only in the copy sent to that phone; null on the TV. */
  me: FakeMine | null;
}

export const FAKE_ROUNDS = 5;
export const FAKE_POINTS = { truth: 100, fooled: 50, crowd: 25 };
export const LIE_MAX = 40;
export const BLANK = '____';
