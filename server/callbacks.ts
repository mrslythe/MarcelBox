// Callbacks: Mr. Zam quotes things players typed earlier tonight, and "Previously on WHAMJAM..."
// recaps the last game's best moments. Pure functions over the night memory; only things that were
// already shown on the TV get quoted (Smarty answers, Odd One Out clues, Fake Facts lies).

import { GAMES } from '../shared/games.ts';
import type { PublicPlayer } from '../shared/protocol.ts';
import type { Moment, Recap } from '../shared/callbacks.ts';
import { rng } from './games/smarty.ts';
import type { Night, RoundRecord } from './night.ts';

export interface Callback { key: string; text: string }

/** Longest quoted text; longer ones don't read well in a speech bubble. */
const QUOTE_MAX = 40;
const CONTEXT_MAX = 48;

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/** "A few minutes ago" ... "About 2 hours ago". */
export function ago(ms: number): string {
  const m = ms / 60000;
  if (m < 10) return 'A few minutes ago';
  if (m < 45) return `About ${Math.round(m / 5) * 5} minutes ago`;
  if (m < 90) return 'About an hour ago';
  return `About ${Math.round(m / 60)} hours ago`;
}

interface Candidate { key: string; build: (when: string, name: string, pick: <T>(xs: T[]) => T) => string; playerId: string }

/** Everything quotable tonight, except the round that just happened (still fresh on screen). */
function candidates(night: Night): (Candidate & { at: number })[] {
  const out: (Candidate & { at: number })[] = [];
  const rounds = night.rounds.slice(0, -1);
  rounds.forEach((r: RoundRecord) => {
    const at = r.at;
    switch (r.game) {
      case 'smarty-pants':
        for (const a of r.answers) {
          const text = a.text.trim();
          if (!text || text.length > QUOTE_MAX) continue;
          const offList = a.item === null;
          out.push({
            at, playerId: a.playerId, key: `q:${r.gameNo}:${r.round}:${a.playerId}`,
            build: (when, name, pick) => `${when}, ${name} answered "${text}" to "${clip(r.prompt, CONTEXT_MAX)}". ` +
              (offList ? pick(['That is not on any list.', 'I looked it up. No.', 'Still not on the list.'])
                : pick(['Bold.', 'I think about it a lot.', 'Iconic.'])),
          });
        }
        break;
      case 'odd-one-out':
        for (const [id, clue] of Object.entries(r.clues)) {
          const text = clue.trim();
          if (!text || text.length > QUOTE_MAX) continue;
          const faker = id === r.fakerId;
          out.push({
            at, playerId: id, key: `q:${r.gameNo}:${r.round}:${id}`,
            build: (when, name, pick) => `${when}, ${name}'s clue for "${clip(r.category, CONTEXT_MAX)}" was "${text}". ` +
              (faker ? pick(['They were faking.', 'Pure bluff.', 'They had no idea.']) : pick(['Interesting choice.', 'We all saw it.', 'Noted.'])),
          });
        }
        break;
      case 'fake-facts':
        for (const lie of r.lies) {
          const text = lie.text.trim();
          if (!text || text.length > QUOTE_MAX || !r.fact.includes('____')) continue;
          const fooled = lie.fooled.length;
          for (const author of lie.authors) {
            out.push({
              at, playerId: author, key: `q:${r.gameNo}:${r.round}:${author}`,
              build: (when, name, pick) => `${when}, ${name} wanted us to believe "${r.fact.replace('____', text)}" ` +
                (fooled ? `${fooled === 1 ? 'One person' : `${fooled} people`} did.` : pick(['Nobody did.', 'Nobody bought it.'])),
            });
          }
        }
        break;
      case 'mind-meld':
        break; // nothing typed
    }
  });
  return out;
}

/** A callback line for a round intro, or null. `chance` = how often one is wanted at all. */
export function pickCallback(
  night: Night, players: PublicPlayer[], used: readonly string[], now: number, seed: number, chance = 0.45,
): Callback | null {
  const rand = rng(seed);
  if (rand() >= chance) return null;
  const names = new Map(players.map(p => [p.id, p.name]));
  const pool = candidates(night).filter(c => !used.includes(c.key) && names.has(c.playerId));
  if (!pool.length) return null;
  // Lean toward older quotes: they make better callbacks.
  pool.sort((a, b) => a.at - b.at);
  const c = pool[Math.floor(Math.pow(rand(), 1.6) * pool.length)];
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  return { key: c.key, text: c.build(ago(now - c.at), names.get(c.playerId)!, pick) };
}

/** The last finished game's best moments, for "Previously on WHAMJAM...". */
export function recapOf(night: Night, players: PublicPlayer[]): Recap | null {
  const game = night.games.at(-1);
  if (!game) return null;
  const name = (id: string | null | undefined) => (id ? players.find(p => p.id === id)?.name : undefined) ?? 'Someone';
  const info = GAMES.find(g => g.id === game.game);
  const rounds = night.rounds.filter(r => r.gameNo === game.gameNo && r.game === game.game);
  const moments: Moment[] = [];

  const top = game.winners.length ? game.scores[game.winners[0]] : 0;
  if (game.winners.length) {
    moments.push({
      title: game.winners.length > 1 ? 'A tie at the top' : 'The champion',
      line: `${game.winners.map(name).join(' & ')} won ${info?.name ?? 'the game'} with ${top} points.`,
      players: game.winners,
    });
  }

  const extra: (Moment & { score: number })[] = [];
  for (const r of rounds) {
    switch (r.game) {
      case 'fake-facts':
        for (const lie of r.lies) {
          const n = lie.fooled.length + lie.crowd;
          if (n) extra.push({ score: 10 + n * 3, title: 'The big lie', players: lie.authors,
            line: `${lie.authors.map(name).join(' & ')} convinced ${n === 1 ? 'someone' : `${n} people`} that "${r.fact.replace('____', lie.text)}"` });
        }
        break;
      case 'odd-one-out':
        if (r.arrested && r.arrested !== r.fakerId) {
          extra.push({ score: 14, title: 'Injustice', players: [r.arrested],
            line: `The room arrested ${name(r.arrested)}. ${name(r.arrested)} was innocent. ${name(r.fakerId)} was the faker.` });
        } else if (r.fakerId && r.caught && r.guessRight) {
          extra.push({ score: 13, title: 'The great escape', players: [r.fakerId],
            line: `${name(r.fakerId)} got caught faking, then guessed the word "${r.word}" anyway.` });
        } else if (r.fakerId && r.caught) {
          extra.push({ score: 9, title: 'Busted', players: [r.fakerId],
            line: `${name(r.fakerId)} faked their way through "${r.category}" and got caught.` });
        }
        break;
      case 'smarty-pants':
        for (const a of r.answers) {
          if (a.item !== null && a.item >= Math.ceil((r.size * 2) / 3)) {
            extra.push({ score: 8 + a.item, title: 'The deep cut', players: [a.playerId],
              line: `${name(a.playerId)} said "${a.text}" for "${r.prompt}".` });
          } else if (a.item === null && a.text.trim()) {
            extra.push({ score: 6, title: 'Not on the list', players: [a.playerId],
              line: `${name(a.playerId)} said "${a.text}" for "${r.prompt}". It was not on the list.` });
          }
        }
        break;
      case 'mind-meld': {
        if (r.meld) extra.push({ score: 12, title: 'One brain', players: r.positions.map(p => p.playerId), line: `Everyone landed together on "${r.clue}".` });
        const far = [...r.positions].sort((a, b) => b.distance - a.distance)[0];
        if (far && far.distance >= 25) {
          extra.push({ score: 7 + far.distance / 10, title: 'Way off', players: [far.playerId],
            line: `${name(far.playerId)} was miles away from everyone on "${r.clue}".` });
        }
        const near = r.positions.filter(p => p.distance <= 0.5);
        if (near.length && !r.meld) {
          extra.push({ score: 9, title: 'Mind reader', players: near.map(p => p.playerId),
            line: `${near.map(p => name(p.playerId)).join(' & ')} read the room perfectly on "${r.clue}".` });
        }
        break;
      }
    }
  }

  const all = Object.entries(game.scores);
  if (all.length >= 3) {
    const low = Math.min(...all.map(([, v]) => v));
    const bottom = all.filter(([, v]) => v === low);
    if (bottom.length === 1 && low < top) {
      extra.push({ score: 5, title: 'Rock bottom', players: [bottom[0][0]], line: `${name(bottom[0][0])} came last with ${low} points.` });
    }
  }

  // The best few, one per title, then the order they happened in doesn't matter much on TV.
  const seen = new Set<string>();
  for (const m of extra.sort((a, b) => b.score - a.score)) {
    if (moments.length >= 4) break;
    if (seen.has(m.title)) continue;
    seen.add(m.title);
    moments.push({ title: m.title, line: m.line, players: m.players });
  }
  return { gameNo: game.gameNo, game: game.game, moments };
}
