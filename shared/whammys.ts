// The WHAMMYs: end-of-night awards from the night memory (rules in server/whammys.ts).
import type { Poster } from './poster.ts';

export interface Whammy {
  id: string;
  title: string; // "Most Gullible"
  /** What they did, after the name(s): "fell for 3 fake facts". */
  line: string;
  winners: string[]; // player ids (ties share)
  nominees: string[]; // up to 3 player ids, winners included, in seat order (no spoilers)
}

/** What the screens see: awards so far; the current one's winners stay hidden until the reveal. */
export interface WhammysView {
  awards: (Omit<Whammy, 'winners' | 'line'> & { winners: string[] | null; line: string | null })[];
  index: number; // the award on screen (0-based)
  revealed: boolean;
  done: boolean; // the last award (Player of the Night) has been revealed (stays true on the poster)
  total: number;
  /** After Player of the Night: the movie poster of the night (null until then). */
  poster: Poster | null;
  deadline: number | null;
  serverNow: number;
}
