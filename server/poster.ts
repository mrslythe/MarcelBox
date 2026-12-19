// The movie poster of the night: title, tagline, quotes, laurels, credits and a rating, all made
// up from tonight's memory and the WHAMMYs. Pure. Only things already shown on the TV are quoted:
// lies (Fake Facts reveals) and "about you" answers that came up in a personal round.

import type { PublicPlayer } from '../shared/protocol.ts';
import type { Poster, PosterStyle } from '../shared/poster.ts';
import type { Whammy } from '../shared/whammys.ts';
import { rng } from './games/smarty.ts';
import { nightStats, type Night } from './night.ts';
import { questionById, type AboutEntry } from './personal.ts';

const QUOTE_MAX = 40;

/** Titles by the night's top story; {name} = that award's winner. */
const TITLES: Record<string, string[]> = {
  liar: ['The Lie That Fooled Everyone', "Don't Trust {name}", '{name} Lies Again'],
  gullible: ['{name} Believes Everything', 'Fooled Twice', 'Born Yesterday'],
  detective: ['Wrongly Accused', 'Case Closed (Wrongly)', 'The Wrong Suspect'],
  disguise: ['The Faker Among Us', 'Nobody Caught {name}', 'The Perfect Disguise'],
  hive: ['One Brain Cell', 'Great Minds', 'The Hive'],
  wanted: ['Framed', 'Innocent, Probably', 'Arrest {name}'],
  deep: ['{name} Knows Too Much', 'The Deep Cut', 'Nobody Else Knew'],
  comeback: ['The Comeback', 'Rise of {name}', 'From Last to First'],
  chatty: ["{name} Won't Stop Talking", 'Too Many Words', 'The Monologue'],
  truth: ['Nothing Gets Past {name}', 'The Truth Is Out There', 'Truth Seeker'],
  blank: ['The Long Silence', 'Blank', 'Nothing to Say'],
  sweat: ['Zero Points, Full Heart', 'Participation', 'Nil'],
  champion: ['The Night of {name}', '{name} Takes It All', 'Long Live {name}'],
};

const TAGLINES: Record<PosterStyle, string[]> = {
  thriller: [
    'Trust no one. Especially {liar}.',
    '{players} friends. {lies} lies. One winner.',
    'Someone in this room is lying.',
    'Every friend is a suspect.',
  ],
  comedy: [
    '{games}. {rounds}. Zero dignity.',
    '{players} friends. One brain cell.',
    'Nobody will remember it the same way.',
    'They came. They played. They yelled.',
  ],
};

const THRILLER_AWARDS = new Set(['liar', 'gullible', 'detective', 'disguise', 'wanted']);

const ROLES: Record<string, string> = {
  champion: 'The Hero', liar: 'The Liar', gullible: 'The Gullible One', detective: 'The Bad Cop',
  disguise: 'The Impostor', hive: 'The Mind Reader', wanted: 'The Usual Suspect', deep: 'The Know-It-All',
  comeback: 'The Underdog', chatty: 'The Loudmouth', truth: 'The Detective', blank: 'The Silent Type',
  sweat: 'Comic Relief',
};
const EXTRAS = ['The Best Friend', 'Innocent Bystander', 'The Sidekick', 'Henchman #2', 'Mysterious Stranger', 'Guy in the Background', 'The Twist', 'Party Guest #3'];

const REVIEWS = ['Unhinged.', 'A triumph of nonsense.', 'I laughed. I cried. I lost.', 'Best night of my life, neighbors.', 'Nobody behaved. Perfect.'];

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export interface PosterInput {
  night: Night;
  players: PublicPlayer[];
  awards: Whammy[];
  about: Record<string, AboutEntry>;
  seed: number;
}

export function computePoster({ night, players, awards, about, seed }: PosterInput): Poster {
  const rand = rng(seed);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const stats = nightStats(night);
  const seats = players.filter(p => !p.audience && stats[p.id]);
  const name = (id: string | undefined) => seats.find(p => p.id === id)?.name ?? players.find(p => p.id === id)?.name ?? 'Someone';
  const champion = awards.find(a => a.id === 'champion');
  const stars = champion?.winners.length ? champion.winners : seats.slice(0, 1).map(p => p.id);
  const others = awards.filter(a => a.id !== 'champion');

  // Thriller for nights of lies and accusations, comedy for the rest.
  const dark = night.rounds.filter(r => r.game === 'fake-facts' || r.game === 'odd-one-out').length;
  const light = night.rounds.length - dark;
  const top = others[0];
  const style: PosterStyle = dark > light || (dark === light && !!top && THRILLER_AWARDS.has(top.id)) ? 'thriller' : 'comedy';

  // Title from the top story: the first award handed out (they go in order of how fun they are).
  const story = top ?? champion;
  const title = pick(TITLES[story?.id ?? 'champion'] ?? TITLES.champion).replace('{name}', name(story?.winners[0] ?? stars[0]));

  const lies = night.rounds.flatMap(r => (r.game === 'fake-facts' ? r.lies : []));
  const liar = others.find(a => a.id === 'liar')?.winners[0];
  const tagline = pick(TAGLINES[style].filter(t => !t.includes('{liar}') || liar).filter(t => !t.includes('{lies}') || lies.length >= 2))
    .replace('{liar}', name(liar))
    .replace('{players}', String(seats.length))
    .replace('{lies}', String(lies.length))
    .replace('{games}', plural(night.games.length, 'game'))
    .replace('{rounds}', plural(night.rounds.length, 'round'));

  // Blurbs: the lie that fooled the most people, an "about you" answer already on the TV, then Mr. Zam.
  const blurbs: Poster['blurbs'] = [];
  const bestLie = [...lies].filter(l => l.text.trim() && l.authors.length).sort((a, b) => (b.fooled.length + b.crowd) - (a.fooled.length + a.crowd))[0];
  if (bestLie && bestLie.fooled.length + bestLie.crowd > 0) {
    const n = bestLie.fooled.length + bestLie.crowd;
    blurbs.push({ stars: 5, quote: clip(bestLie.text.trim(), QUOTE_MAX), by: `${bestLie.authors.map(name).join(' & ')}, fooling ${plural(n, 'person', 'people')}` });
  }
  const shown = shownAbout(night, seats, about);
  if (shown.length) {
    const a = pick(shown);
    blurbs.push({ stars: 4, quote: clip(a.text, QUOTE_MAX), by: `${a.name}'s ${a.about}` });
  }
  const reviews = [...REVIEWS];
  while (blurbs.length < 2) {
    const r = reviews.splice(Math.floor(rand() * reviews.length), 1)[0];
    blurbs.push({ stars: 5, quote: r, by: 'Mr. Zam' });
  }

  const laurels = others.slice(0, 4).map(a => ({ award: a.title, name: a.winners.map(name).join(' & ') }));

  // Credits: stars first, then seat order. Each player's role comes from their first award.
  const roleOf = new Map<string, string>();
  for (const a of [champion, ...others]) for (const id of a?.winners ?? []) if (!roleOf.has(id)) roleOf.set(id, ROLES[a!.id] ?? a!.title);
  const extras = [...EXTRAS];
  const order = [...stars, ...seats.map(p => p.id).filter(id => !stars.includes(id))];
  const credits = order.map(id => ({
    name: name(id),
    role: roleOf.get(id) ?? extras.splice(Math.floor(rand() * extras.length), 1)[0] ?? 'Extra',
  }));

  return {
    style, title, tagline, stars,
    cast: seats.map(p => p.id).filter(id => !stars.includes(id)),
    blurbs: blurbs.slice(0, 2),
    laurels, credits,
    rating: ratingOf(stats),
    billing: `${plural(night.games.length, 'game')} · ${plural(night.rounds.length, 'round')}`,
  };
}

/** "for shameless lying, false arrests and blank stares" */
function ratingOf(stats: ReturnType<typeof nightStats>): string {
  const sum = (k: keyof (typeof stats)[string]) => Object.values(stats).reduce((n, s) => n + (s[k] as number), 0);
  const reasons: [number, string][] = [
    [sum('fooledOthers'), 'shameless lying'],
    [Object.values(stats).reduce((n, s) => n + s.wronglyArrested, 0), 'false arrests'],
    [sum('fellFor'), 'extreme gullibility'],
    [sum('offList'), 'very wrong answers'],
    [sum('blanks'), 'blank stares'],
    [sum('escaped'), 'getting away with it'],
    [sum('zeroRounds'), 'scoring zero'],
  ];
  const top = reasons.filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, r]) => r);
  if (!top.length) return 'for strong nonsense';
  return 'for ' + (top.length === 1 ? top[0] : `${top.slice(0, -1).join(', ')} and ${top.at(-1)}`);
}

/** "About you" answers that came up on the TV tonight (a personal round that was played to the end). */
export function shownAbout(night: Night, players: PublicPlayer[], about: Record<string, AboutEntry>) {
  const out: { playerId: string; name: string; about: string; text: string }[] = [];
  for (const p of players) {
    for (const [qid, text] of Object.entries(about[p.id]?.answers ?? {})) {
      const q = questionById(qid);
      if (!q || !text) continue;
      const label = `${p.name}'s ${q.about}`;
      const seen = night.rounds.some(r =>
        (r.game === 'mind-meld' && r.clue === `${label}: “${text}”`) ||
        (r.game === 'odd-one-out' && r.category === label && r.word === text) ||
        (r.game === 'fake-facts' && r.truth === text && r.fact === q.fact.replace('{name}', p.name)));
      if (seen) out.push({ playerId: p.id, name: p.name, about: q.about, text });
    }
  }
  return out;
}
