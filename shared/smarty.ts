// Smarty Pants types shared by server, TV and phones.

export interface SmartyItem {
  answer: string;
  aliases?: string[];
}

/** Items are ordered from MOST known (10 pts) to LEAST known (100 pts). */
export interface SmartyCategory {
  id: string;
  prompt: string;
  items: SmartyItem[];
}

export type SmartyPhase = 'intro' | 'answer' | 'reveal' | 'board' | 'scores' | 'final';

export interface SmartyResult {
  playerId: string;
  text: string;
  /** Index into the category's items, or null if not on the list. */
  item: number | null;
  points: number;
  /** How many players shared this answer (1 = nobody else). */
  split: number;
}

export type SmartyMove =
  | { type: 'submit'; text: string }
  | { type: 'bet'; target: string }
  | { type: 'next' }
  | { type: 'again' };

/** What every screen sees. Hidden answers are left out until the board is shown. */
export interface SmartyView {
  round: number; // 1-based
  totalRounds: number;
  double: boolean;
  /** This round came from the players' own answers or tonight's history ("ABOUT YOU" badge). */
  personal: boolean;
  phase: SmartyPhase;
  prompt: string;
  itemCount: number;
  /** Server clock: deadline and the server time when this view was sent. */
  deadline: number | null;
  serverNow: number;
  submitted: string[];
  /** Revealed so far (all of them from the board on). */
  results: SmartyResult[];
  revealIndex: number;
  /** The full secret list, only from the board on. */
  list: { answer: string; points: number; by: string[] }[] | null;
  scores: Record<string, number>;
  roundGain: Record<string, number>;
  betCounts: Record<string, number>;
  /** From the board on: did the audience's favourite score the most? null = no bets. */
  audienceCalledIt: boolean | null;
}

export const SMARTY_ROUNDS = 3;
export const SMARTY_ANSWER_MAX = 40;

export function itemPoints(index: number, count: number): number {
  if (count <= 1) return 100;
  return 10 + Math.round((90 * index) / (count - 1) / 5) * 5;
}

export function splitPoints(points: number, split: number): number {
  if (split <= 1) return points;
  return Math.max(5, Math.floor(points / split / 5) * 5);
}
