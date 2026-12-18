// Personal rounds: the "about you" answers players typed when they joined, plus what happened
// earlier tonight, turned into rounds for each game. Pure functions; the room decides when.

import { ABOUT_COUNT, ABOUT_MAX, type AboutQuestion } from '../shared/about.ts';
import type { MeldPrompt } from '../shared/meld.ts';
import type { OddCase } from '../shared/odd.ts';
import type { FakeFact } from '../shared/fake.ts';
import type { SmartyCategory } from '../shared/smarty.ts';
import type { PublicPlayer } from '../shared/protocol.ts';
import { rng } from './games/smarty.ts';
import { shuffle } from './games/order.ts';
import { nightStats, type Night, type PlayerStats } from './night.ts';

let questions: AboutQuestion[] = [];
export function setAboutPack(list: AboutQuestion[]) { questions = list; }
export const questionById = (id: string) => questions.find(q => q.id === id);

/** One player's questions and answers. Skipped questions are in `done` without an answer. */
export interface AboutEntry {
  asked: string[];
  answers: Record<string, string>;
  done: string[];
}

/** Small stable hash, so question picks don't need randomness in the reducer. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Pick this player's questions: ones fewest people in the room have, then at random. */
export function assignQuestions(code: string, playerId: string, others: AboutEntry[]): AboutEntry {
  const count = new Map<string, number>();
  for (const e of others) for (const id of e.asked) count.set(id, (count.get(id) ?? 0) + 1);
  const mixed = shuffle(questions.map(q => q.id), rng(hash(code + ':' + playerId)));
  const asked = mixed
    .map((id, i) => ({ id, i, n: count.get(id) ?? 0 }))
    .sort((a, b) => a.n - b.n || a.i - b.i)
    .slice(0, ABOUT_COUNT)
    .map(x => x.id);
  return { asked, answers: {}, done: [] };
}

export const cleanAbout = (raw: unknown) =>
  String(raw ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').trim();

/** Null = fine; otherwise why the answer can't be saved. */
export function aboutProblem(text: string): string | null {
  if (!text) return 'Type an answer, or skip it.';
  if (text.length > ABOUT_MAX) return `Keep it under ${ABOUT_MAX} letters.`;
  if (!/[\p{L}\p{N}]/u.test(text)) return 'Use some letters.';
  return null;
}

/** The phone's next question, or null when this player is done. */
export function nextQuestion(entry: AboutEntry | undefined) {
  if (!entry) return null;
  const id = entry.asked.find(q => !entry.done.includes(q));
  const q = id ? questionById(id) : undefined;
  if (!q) return null;
  return { id: q.id, ask: q.ask, index: entry.done.length + 1, of: entry.asked.length };
}

// ---------- building rounds ----------

/** One usable answer: who said it, to what. `key` marks it used for the night. */
interface Answer { key: string; player: PublicPlayer; q: AboutQuestion; text: string }

export interface PersonalInput {
  players: PublicPlayer[]; // the seated, connected players in this game
  about: Record<string, AboutEntry>;
  used: readonly string[];
  night: Night;
  seed: number;
}

function answers(input: PersonalInput): Answer[] {
  const out: Answer[] = [];
  for (const player of input.players) {
    const e = input.about[player.id];
    if (!e) continue;
    for (const [qid, text] of Object.entries(e.answers)) {
      const q = questionById(qid);
      const key = `${player.id}:${qid}`;
      if (q && text && !input.used.includes(key)) out.push({ key, player, q, text });
    }
  }
  return out;
}

/** Up to `n` answers, spread over as many different players as possible. */
function spread(list: Answer[], n: number, seed: number): Answer[] {
  const mixed = shuffle(list, rng(seed));
  const picked: Answer[] = [];
  const seen = new Set<string>();
  for (const a of mixed) if (picked.length < n && !seen.has(a.player.id)) { picked.push(a); seen.add(a.player.id); }
  for (const a of mixed) if (picked.length < n && !picked.includes(a)) picked.push(a);
  return picked;
}

export interface Personal<T> { key: string; item: T }

export function meldPersonal(input: PersonalInput, n: number): Personal<MeldPrompt>[] {
  return spread(answers(input), n, input.seed).map(a => ({
    key: a.key,
    item: { id: `me-${a.key}`, left: a.q.left, right: a.q.right, clue: `${a.player.name}'s ${a.q.about}: “${a.text}”` },
  }));
}

/** Fake Facts: the player's real answer is the truth, and that player sits the round out. */
export type PersonalFact = FakeFact & { subject: string };
export function fakePersonal(input: PersonalInput, n: number): Personal<PersonalFact>[] {
  // Someone has to be left to lie: needs 3+ players so 2 can still play.
  if (input.players.length < 3) return [];
  return spread(answers(input), n, input.seed + 1).map(a => ({
    key: a.key,
    item: { id: `me-${a.key}`, fact: a.q.fact.replace('{name}', a.player.name), answer: a.text, subject: a.player.id },
  }));
}

/** Odd One Out: a player's answer is the secret word. The player who wrote it is never the faker. */
export type PersonalCase = OddCase & { author: string };
export function oddPersonal(input: PersonalInput, n: number): Personal<PersonalCase>[] {
  const short = answers(input).filter(a => a.text.split(' ').length <= 3);
  return spread(short, n, input.seed + 2).map(a => ({
    key: a.key,
    item: { id: `me-${a.key}`, category: `${a.player.name}'s ${a.q.about}`, word: a.text, author: a.player.id },
  }));
}

/** Smarty Pants: "Name a player who..." from tonight so far. Most of it = most obvious = fewest points. */
const SMARTY_STATS: { key: keyof PlayerStats; prompt: string }[] = [
  { key: 'wins', prompt: 'Name a player who has won a game tonight' },
  { key: 'fellFor', prompt: 'Name a player who fell for a fake fact tonight' },
  { key: 'fooledOthers', prompt: 'Name a player whose lie fooled someone tonight' },
  { key: 'wrongAccusations', prompt: 'Name a player who accused an innocent person tonight' },
  { key: 'caughtLying', prompt: 'Name a player who got caught faking tonight' },
  { key: 'blanks', prompt: 'Name a player who left an answer blank tonight' },
  { key: 'zeroRounds', prompt: 'Name a player who scored zero in a round tonight' },
  { key: 'bullseyes', prompt: 'Name a player who nailed a Mind Meld tonight' },
  { key: 'roundWins', prompt: 'Name a player who won a round tonight' },
];

export function smartyPersonal(input: PersonalInput, n: number): Personal<SmartyCategory>[] {
  const stats = nightStats(input.night);
  const out: Personal<SmartyCategory>[] = [];
  for (const s of shuffle(SMARTY_STATS, rng(input.seed + 3))) {
    const key = `stat:${s.key}`;
    if (out.length >= n || input.used.includes(key)) continue;
    const ranked = input.players
      .map(p => ({ p, v: (stats[p.id]?.[s.key] as number | undefined) ?? 0 }))
      .filter(x => x.v > 0)
      .sort((a, b) => b.v - a.v);
    // Needs a real list: 2+ players, and not literally everyone (then it's a free answer).
    if (ranked.length < 2 || ranked.length === input.players.length) continue;
    out.push({ key, item: { id: key, prompt: s.prompt, items: ranked.map(x => ({ answer: x.p.name })) } });
  }
  return out;
}

/** Which rounds (0-based) become personal, about 1 in 3, never the last (double) round. */
export const PERSONAL_SLOTS = {
  'smarty-pants': [1],
  'mind-meld': [1, 4],
  'odd-one-out': [2],
  'fake-facts': [1, 3],
} as const;
