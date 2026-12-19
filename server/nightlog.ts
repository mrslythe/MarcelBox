// The night log: what happened tonight, as plain events, so a test night can be looked at afterwards
// (what dragged, what broke, who dropped). Pure: compares the room before and after an action.
// Never logs what players typed (answers, lies, about-you text); only end-of-night feedback, which
// players write for this purpose.

import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { gameById } from '../shared/games.ts';
import type { RoomAction, RoomState } from './room.ts';

export type LogEvent = { ev: string } & Record<string, unknown>;

const KEYS = [['smarty', 'smarty-pants'], ['meld', 'mind-meld'], ['odd', 'odd-one-out'], ['fake', 'fake-facts']] as const;

interface Game { order: number[]; round: number; totalRounds: number; phase: string; custom?: Record<number, unknown>; scores: Record<string, number> }

function active(s: RoomState): { id: string; g: Game } | null {
  for (const [k, id] of KEYS) if (s[k]) return { id, g: s[k] as unknown as Game };
  return null;
}
const gameName = (id: string) => gameById(id)?.name ?? id;

/** Short device name from a browser's user agent: "iPhone Safari", "Android Chrome", "Windows Chrome". */
export function deviceOf(ua: string): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Unknown';
  const browser = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome/.test(ua) ? 'Chrome'
    : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'browser';
  return `${os} ${browser}`;
}

/** Events for one action. `error` is the reducer's refusal, if any. */
export function logEvents(before: RoomState, after: RoomState, action: RoomAction, error?: string): LogEvent[] {
  const name = (id: string | null | undefined) => after.players.find(p => p.id === id)?.name ?? before.players.find(p => p.id === id)?.name ?? '?';
  const out: LogEvent[] = [];
  if (error) {
    if (action.type !== 'tick') {
      const move = action.type === 'game' ? (action.move as { type?: string })?.type : undefined;
      out.push({ ev: 'refused', who: 'playerId' in action ? name(action.playerId) : undefined, action: move ? `${action.type}:${move}` : action.type, error });
    }
    return out;
  }
  if (before === after) return out;

  // People
  for (const p of after.players) {
    const was = before.players.find(x => x.id === p.id);
    if (!was) out.push({ ev: 'join', who: p.name, audience: p.audience || undefined });
    else if (was.connected && !p.connected) out.push({ ev: 'drop', who: p.name });
    else if (!was.connected && p.connected) out.push({ ev: 'back', who: p.name });
  }
  for (const p of before.players) if (!after.players.some(x => x.id === p.id)) out.push({ ev: 'removed', who: p.name, by: name('playerId' in action ? action.playerId : null) });
  if (after.hostId !== before.hostId && before.hostId) out.push({ ev: 'host', who: name(after.hostId) });
  if (action.type === 'about') out.push({ ev: 'about', who: name(action.playerId), skipped: action.text === null || undefined });
  if (action.type === 'pause' && (after.paused === null) !== (before.paused === null)) {
    out.push(after.paused !== null ? { ev: 'pause', by: name(action.playerId) } : { ev: 'resume', by: name(action.playerId), secs: Math.round((action.now - (before.paused ?? action.now)) / 1000) });
  }
  if (action.type === 'pirate' && after.pirateOn !== before.pirateOn) out.push({ ev: 'evil-zam', on: after.pirateOn });

  // Lobby screens
  if (after.phase !== before.phase && (after.phase === 'overview' || (after.phase === 'lobby' && before.phase !== 'playing'))) {
    out.push({ ev: 'screen', phase: after.phase, game: after.phase === 'overview' ? gameName(after.selectedGame ?? '') : undefined });
  }

  // Games
  const a = active(before);
  const b = active(after);
  if (b && (!a || a.id !== b.id || a.g.order !== b.g.order)) {
    const seated = after.players.filter(p => !p.audience);
    out.push({ ev: 'game-start', game: gameName(b.id), players: seated.length, audience: after.players.length - seated.length || undefined, rounds: b.g.totalRounds, personalRounds: Object.keys(b.g.custom ?? {}).length || undefined, evilZamRound: after.pirate && after.pirate.order === b.g.order ? after.pirate.round + 1 : undefined });
  }
  if (b && (!a || a.g.round !== b.g.round || a.g.phase !== b.g.phase || a.id !== b.id)) {
    if (b.g.phase === 'final') {
      const rec = after.night.games.at(-1);
      out.push({ ev: 'game-end', game: gameName(b.id), scores: Object.fromEntries(Object.entries(b.g.scores).map(([id, n]) => [name(id), n])), winners: (rec?.winners ?? []).map(name) });
    } else {
      const hijacked = after.pirate?.order === b.g.order && after.pirate.round === b.g.round && !!after.pirate.leader;
      out.push({
        ev: 'phase', game: gameName(b.id), round: b.g.round + 1, phase: b.g.phase,
        personal: (b.g.phase === 'intro' && b.g.custom?.[b.g.round] !== undefined) || undefined,
        callback: (b.g.phase === 'intro' && !!after.callback && after.callback !== before.callback) || undefined,
        evilZam: (b.g.phase === 'intro' && hijacked) || undefined,
        by: action.type === 'tick' ? undefined : name('playerId' in action ? action.playerId : null),
      });
    }
  }
  if (a && !b && a.g.phase !== 'final') out.push({ ev: 'quit', game: gameName(a.id), round: a.g.round + 1, phase: a.g.phase, by: name('playerId' in action ? action.playerId : null) });
  const pr = after.pirate?.result;
  if (pr && pr !== before.pirate?.result) {
    out.push({ ev: 'evil-zam-steal', leader: name(pr.victim), outcome: pr.outcome, thieves: pr.thieves.map(t => `${name(t.id)} ${t.amount}`) });
  }

  // The end of the night
  if (after.whammys && after.whammys !== before.whammys) {
    const w = after.whammys;
    if (!before.whammys) out.push({ ev: 'whammys', awards: w.list.map(x => `${x.title}: ${x.winners.map(name).join(' & ')}`) });
    else if (w.step !== before.whammys.step && w.step >= w.list.length * 2) out.push({ ev: 'poster', title: w.poster.title, style: w.poster.style });
  }
  if (action.type === 'feedback') {
    const f = after.feedback[action.playerId];
    out.push({ ev: 'feedback', who: name(action.playerId), ratings: Object.fromEntries(Object.entries(f.ratings).map(([g, n]) => [gameName(g), n])), best: f.best || undefined, change: f.change || undefined });
  }
  return out;
}

/** One file per room: logs/whamjam-2026-12-19-2015-BCDF.jsonl, one JSON event per line. */
export class NightLog {
  readonly file: string | null;
  private readonly opened = Date.now();
  private lastPhase = 0;

  constructor(dir: string | null, code: string, first: Record<string, unknown>) {
    if (!dir) { this.file = null; return; }
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
    let file: string | null = join(dir, `whamjam-${stamp}-${code}.jsonl`);
    try { mkdirSync(dir, { recursive: true }); } catch { file = null; }
    this.file = file;
    this.write({ ev: 'open', code, ...first });
  }

  write(e: LogEvent) {
    if (!this.file) return;
    const now = Date.now();
    const line: Record<string, unknown> = { t: new Date(now).toTimeString().slice(0, 8), s: Math.round((now - this.opened) / 1000), ...e };
    // How long the screen before this one stayed up: the main way to spot what dragged.
    if (e.ev === 'phase' || e.ev === 'game-end' || e.ev === 'quit') {
      if (this.lastPhase) line.prevSecs = Math.round((now - this.lastPhase) / 100) / 10;
      this.lastPhase = e.ev === 'phase' ? now : 0;
    }
    for (const k of Object.keys(line)) if (line[k] === undefined) delete line[k];
    try { appendFileSync(this.file, JSON.stringify(line) + '\n'); } catch { /* a full disk must not stop the game */ }
  }
}
