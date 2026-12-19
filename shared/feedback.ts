// End-of-night feedback from the phones, under the movie poster: star ratings for tonight's games
// and two optional lines. The answers go into the night log on the laptop.

export const FEEDBACK_TEXT_MAX = 140;

export interface Feedback {
  /** Game id -> 1..5 stars. Only games played tonight. */
  ratings: Record<string, number>;
  best: string; // "Best moment of the night" (may be empty)
  change: string; // "One thing to change" (may be empty)
}

/** What a screen sees while the poster is up. */
export interface FeedbackView {
  /** Games played tonight, in the order they were first played. */
  games: string[];
  /** How many have sent theirs, out of everyone connected. */
  sent: number;
  of: number;
  /** This phone's own answers, once sent (null on the TV). */
  mine: Feedback | null;
}
