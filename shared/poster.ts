// The movie poster of the night (built in server/poster.ts, drawn in client/poster.ts).

export type PosterStyle = 'thriller' | 'comedy';

export interface Poster {
  style: PosterStyle;
  title: string; // "The Lie That Fooled Everyone"
  tagline: string; // "Trust no one. Especially Dev."
  /** The star(s) in the middle: Player of the Night (ties share the spotlight). */
  stars: string[];
  /** Everyone else, in seat order. */
  cast: string[];
  /** Quote blurbs at the top: a lie, an "about you" answer, or a review by Mr. Zam. */
  blurbs: { stars: number; quote: string; by: string }[];
  /** Award laurels around the star. */
  laurels: { award: string; name: string }[];
  /** Credits block: everyone and their role. */
  credits: { name: string; role: string }[];
  /** "for shameless lying, false arrests and blank stares" */
  rating: string;
  /** "4 games · 38 rounds" */
  billing: string;
}
