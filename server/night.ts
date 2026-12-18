// Night memory: what happened tonight, across every game, for every player.
// Pure and passive: `observe` looks at a room before and after a change and writes down finished
// rounds and games. It never changes a game. Awards, callbacks, avatar marks and the movie poster
// read from it (later steps). It lives only in the server's memory.

import type { GameId } from '../shared/games.ts';
import { categoryOf, type SmartyState } from './games/smarty.ts';
import { promptOf, type MeldState } from './games/meld.ts';
import { caseOf, type OddState } from './games/odd.ts';
import { factOf, type FakeState } from './games/fake.ts';

/** Who said what in a Smarty Pants round. `item` null = not on the list (or blank). */
export interface SmartyRound {
  game: 'smarty-pants';
  prompt: string;
  size: number; // how many answers are on the list
  answers: { playerId: string; text: string; item: number | null; points: number; split: number }[];
  bets: Record<string, string>; // audience member -> player they bet on
}

export interface MeldRound {
  game: 'mind-meld';
  left: string;
  right: string;
  clue: string;
  target: number | null;
  meld: boolean;
  positions: { playerId: string; pos: number; distance: number; points: number }[];
}

export interface OddRound {
  game: 'odd-one-out';
  category: string;
  word: string;
  fakerId: string | null;
  clues: Record<string, string>;
  votes: Record<string, string>; // voter -> accused
  arrested: string | null;
  caught: boolean;
  guess: string | null;
  guessRight: boolean;
}

export interface FakeRound {
  game: 'fake-facts';
  fact: string;
  truth: string;
  lies: { text: string; authors: string[]; fooled: string[]; crowd: number }[];
  truthPickers: string[];
}

export type RoundDetail = SmartyRound | MeldRound | OddRound | FakeRound;

export type RoundRecord = RoundDetail & {
  at: number;
  /** Which game of the night this round belongs to (index into `games`, or the one in progress). */
  gameNo: number;
  round: number; // 1-based
  totalRounds: number;
  double: boolean;
  gain: Record<string, number>;
};

export interface GameRecord {
  at: number;
  game: GameId;
  gameNo: number;
  scores: Record<string, number>;
  winners: string[];
}

export interface Night {
  /** Games started tonight (finished or not), so rounds can point at their game. */
  started: number;
  rounds: RoundRecord[];
  games: GameRecord[];
}

export const MAX_ROUNDS = 500; // a very long night is ~60 rounds; this only guards memory

export const emptyNight = (): Night => ({ started: 0, rounds: [], games: [] });

interface Games {
  smarty: SmartyState | null;
  meld: MeldState | null;
  odd: OddState | null;
  fake: FakeState | null;
}

type AnyGame = SmartyState | MeldState | OddState | FakeState;

const KEYS = ['smarty', 'meld', 'odd', 'fake'] as const;
const GAME_IDS: Record<(typeof KEYS)[number], GameId> = {
  smarty: 'smarty-pants', meld: 'mind-meld', odd: 'odd-one-out', fake: 'fake-facts',
};

/** Write down any round or game that finished between `before` and `after`. */
export function observe(night: Night, before: Games, after: Games, now: number): Night {
  let next = night;
  for (const key of KEYS) {
    const a = before[key] as AnyGame | null;
    const b = after[key] as AnyGame | null;
    if (!b) continue;
    if (b !== a && b.phase === 'intro' && b.round === 0 && (!a || a.phase === 'final' || a.order !== b.order)) {
      next = { ...next, started: next.started + 1 };
    }
    if (b.phase === 'scores' && (a?.phase !== 'scores' || a.round !== b.round)) {
      const detail = describe(key, b);
      if (detail) next = addRound(next, b, detail, now);
    }
    if (b.phase === 'final' && a?.phase !== 'final') {
      const top = Math.max(0, ...Object.values(b.scores));
      const winners = Object.keys(b.scores).filter(id => b.scores[id] === top && top > 0);
      next = {
        ...next,
        games: [...next.games, { at: now, game: GAME_IDS[key], gameNo: Math.max(1, next.started), scores: { ...b.scores }, winners }],
      };
    }
  }
  return next;
}

function addRound(night: Night, s: AnyGame, detail: RoundDetail, now: number): Night {
  const record = {
    ...detail,
    at: now,
    gameNo: Math.max(1, night.started),
    round: s.round + 1,
    totalRounds: s.totalRounds,
    double: s.round === s.totalRounds - 1 && s.totalRounds > 1,
    gain: { ...s.roundGain },
  } as RoundRecord;
  return { ...night, rounds: [...night.rounds, record].slice(-MAX_ROUNDS) };
}

function describe(key: (typeof KEYS)[number], s: AnyGame): RoundDetail | null {
  switch (key) {
    case 'smarty': {
      const g = s as SmartyState;
      const cat = categoryOf(g);
      if (!cat) return null;
      return {
        game: 'smarty-pants', prompt: cat.prompt, size: cat.items.length, bets: { ...g.bets },
        answers: g.results.map(r => ({ playerId: r.playerId, text: r.text, item: r.item, points: r.points, split: r.split })),
      };
    }
    case 'meld': {
      const g = s as MeldState;
      const p = promptOf(g);
      if (!p) return null;
      return {
        game: 'mind-meld', left: p.left, right: p.right, clue: p.clue, target: g.target, meld: g.meld,
        positions: g.results.map(r => ({ playerId: r.playerId, pos: r.pos, distance: r.distance, points: r.points })),
      };
    }
    case 'odd': {
      const g = s as OddState;
      const c = caseOf(g);
      if (!c) return null;
      return {
        game: 'odd-one-out', category: c.category, word: c.word, fakerId: g.fakerId,
        clues: { ...g.clues }, votes: { ...g.votes }, arrested: g.arrested, caught: g.caught,
        guess: g.guess, guessRight: g.guessRight,
      };
    }
    case 'fake': {
      const g = s as FakeState;
      const f = factOf(g);
      if (!f) return null;
      const truth = g.clippings.find(c => c.truth);
      return {
        game: 'fake-facts', fact: f.fact, truth: f.answer,
        lies: g.clippings.filter(c => !c.truth).map(c => ({
          text: c.text, authors: [...c.authors],
          fooled: g.cast.filter(id => g.picks[id] === c.id),
          crowd: Object.values(g.crowd).filter(x => x === c.id).length,
        })),
        truthPickers: truth ? g.cast.filter(id => g.picks[id] === truth.id) : [],
      };
    }
  }
}

/** Everything the night says about one player, counted up. */
export interface PlayerStats {
  games: number; // games they finished with a score
  wins: number;
  points: number;
  rounds: number; // rounds they took part in
  roundWins: number; // top scorer of a round (ties count)
  zeroRounds: number; // took part, scored nothing
  blanks: number; // didn't answer when they could have
  words: number; // everything they typed, in words
  lastPlaces: number; // finished a game alone at the bottom (3+ players, not everyone tied)
  // Smarty Pants
  offList: number;
  deepCuts: number; // answers in the bottom (least known) third of the list
  // Mind Meld
  meldRounds: number;
  bullseyes: number; // within 0.5 of the group
  totalDistance: number;
  // Odd One Out
  fakerRounds: number;
  caughtLying: number;
  escaped: number;
  stoleWord: number;
  wrongAccusations: number; // voted for someone innocent
  rightAccusations: number;
  wronglyArrested: number;
  // Fake Facts
  liesWritten: number;
  fooledOthers: number; // players who picked their lie
  fellFor: number; // times they picked a lie
  foundTruth: number;
}

const blankStats = (): PlayerStats => ({
  games: 0, wins: 0, points: 0, rounds: 0, roundWins: 0, zeroRounds: 0, blanks: 0, words: 0, lastPlaces: 0,
  offList: 0, deepCuts: 0, meldRounds: 0, bullseyes: 0, totalDistance: 0,
  fakerRounds: 0, caughtLying: 0, escaped: 0, stoleWord: 0, wrongAccusations: 0, rightAccusations: 0, wronglyArrested: 0,
  liesWritten: 0, fooledOthers: 0, fellFor: 0, foundTruth: 0,
});

const wordCount = (text: string) => text.trim() ? text.trim().split(/\s+/).length : 0;

/** Count up the night per player. Pure; cheap enough to run on every request. */
export function nightStats(night: Night): Record<string, PlayerStats> {
  const out: Record<string, PlayerStats> = {};
  const get = (id: string) => (out[id] ??= blankStats());

  for (const g of night.games) {
    for (const [id, pts] of Object.entries(g.scores)) {
      const p = get(id);
      p.games++;
      p.points += pts;
    }
    for (const id of g.winners) get(id).wins++;
    const all = Object.entries(g.scores);
    const low = Math.min(...all.map(([, v]) => v));
    const bottom = all.filter(([, v]) => v === low);
    if (all.length >= 3 && bottom.length === 1 && low < Math.max(...all.map(([, v]) => v))) get(bottom[0][0]).lastPlaces++;
  }

  for (const r of night.rounds) {
    const ids = Object.keys(r.gain);
    const best = Math.max(0, ...Object.values(r.gain));
    for (const id of ids) {
      const p = get(id);
      p.rounds++;
      if (best > 0 && r.gain[id] === best) p.roundWins++;
      if (r.gain[id] === 0) p.zeroRounds++;
    }

    switch (r.game) {
      case 'smarty-pants':
        for (const a of r.answers) {
          const p = get(a.playerId);
          p.words += wordCount(a.text);
          if (!a.text.trim()) p.blanks++;
          else if (a.item === null) p.offList++;
        }
        // deep cut = an answer from the least-known third of the list (lists go most to least known)
        for (const a of r.answers) if (a.item !== null && a.item >= Math.ceil((r.size * 2) / 3)) get(a.playerId).deepCuts++;
        break;
      case 'mind-meld':
        for (const x of r.positions) {
          const p = get(x.playerId);
          p.meldRounds++;
          p.totalDistance += x.distance;
          if (x.distance <= 0.5) p.bullseyes++;
        }
        for (const id of ids) if (!r.positions.some(x => x.playerId === id)) get(id).blanks++;
        break;
      case 'odd-one-out':
        for (const [id, clue] of Object.entries(r.clues)) get(id).words += wordCount(clue);
        if (r.fakerId) {
          const f = get(r.fakerId);
          f.fakerRounds++;
          if (r.caught) f.caughtLying++; else f.escaped++;
          if (r.caught && r.guessRight) f.stoleWord++;
        }
        for (const [voter, accused] of Object.entries(r.votes)) {
          if (voter === r.fakerId) continue;
          if (accused === r.fakerId) get(voter).rightAccusations++; else get(voter).wrongAccusations++;
        }
        if (r.arrested && r.arrested !== r.fakerId) get(r.arrested).wronglyArrested++;
        for (const id of ids) if (id !== r.fakerId && !(id in r.clues)) get(id).blanks++;
        break;
      case 'fake-facts': {
        for (const lie of r.lies) {
          for (const a of lie.authors) {
            const p = get(a);
            p.liesWritten++;
            p.words += wordCount(lie.text);
            p.fooledOthers += lie.fooled.length;
          }
          for (const id of lie.fooled) get(id).fellFor++;
        }
        for (const id of r.truthPickers) get(id).foundTruth++;
        const wrote = new Set(r.lies.flatMap(l => l.authors));
        for (const id of ids) if (!wrote.has(id)) get(id).blanks++;
        break;
      }
    }
  }
  return out;
}

/** Things players typed tonight, newest last, for Mr. Zam to quote back later. */
export interface Quote { playerId: string; text: string; game: GameId; context: string; at: number }

export function nightQuotes(night: Night): Quote[] {
  const out: Quote[] = [];
  for (const r of night.rounds) {
    switch (r.game) {
      case 'smarty-pants':
        for (const a of r.answers) if (a.text.trim()) out.push({ playerId: a.playerId, text: a.text, game: r.game, context: r.prompt, at: r.at });
        break;
      case 'odd-one-out':
        for (const [id, clue] of Object.entries(r.clues)) out.push({ playerId: id, text: clue, game: r.game, context: r.category, at: r.at });
        break;
      case 'fake-facts':
        for (const lie of r.lies) for (const a of lie.authors) out.push({ playerId: a, text: lie.text, game: r.game, context: r.fact, at: r.at });
        break;
      case 'mind-meld':
        break; // positions only, nothing typed
    }
  }
  return out;
}
