// "About you" questions: each phone answers a few when joining, and the games turn the answers
// into personal rounds (see server/personal.ts).

export interface AboutQuestion {
  id: string;
  /** Shown on the phone. */
  ask: string;
  /** How the answer is named on the TV: "{name}'s <about>". */
  about: string;
  /** Fake Facts sentence: {name} = the player, ____ = their answer. */
  fact: string;
  /** Mind Meld scale for judging the answer. */
  left: string;
  right: string;
}

/** Questions each player gets. */
export const ABOUT_COUNT = 3;
/** Longest answer, in letters. */
export const ABOUT_MAX = 40;

/** What a phone sees: its next unanswered question (null when done). */
export interface AboutPrompt {
  id: string;
  ask: string;
  index: number; // 1-based
  of: number;
}
