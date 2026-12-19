// Pieces every game's TV screen shares: faces, score bars, winner screen, countdown, seat badges.
import type { RoomView } from '../shared/protocol.ts';
import { Clock, Sfx, avatarSvg, esc } from './common.ts';

export type Player = RoomView['players'][number];
export const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
export const clock = new Clock();

export const seatedPlayers = (v: RoomView) => v.players.filter(p => !p.audience);
export const playerOf = (v: RoomView, id: string) => v.players.find(p => p.id === id);

/** Whichever game is running: the parts every game view has. */
export const activeGame = (v: RoomView) => v.smarty ?? v.meld ?? v.odd ?? v.fake;

/** Is the game waiting on players' answers right now (check marks on the seats, a countdown)? */
export const answering = (g: ReturnType<typeof activeGame>) =>
  !!g && ['answer', 'clue', 'vote', 'write', 'pick'].includes(g.phase);

export function face(p: Player | undefined, cls = '') {
  return p ? `<span class="sp-face ${cls}">${avatarSvg(p.color, p.face, p.marks)}</span>` : '<span class="sp-face"></span>';
}
export function tag(p: Player | undefined) {
  return p ? `<span class="sp-name" style="--pc:${p.color}">${esc(p.name)}</span>` : '<span class="sp-name">???</span>';
}

/** Highest total first; ties share a place. */
export function rankRows(v: RoomView, scores: Record<string, number>, gain: Record<string, number>) {
  // A pirate steal moved points this round: count it in each player's change.
  const r = v.pirate?.result;
  const moved = (id: string) => r?.outcome !== 'stolen' ? 0
    : id === r.victim ? -r.thieves.reduce((n, t) => n + t.amount, 0) : r.thieves.find(t => t.id === id)?.amount ?? 0;
  const rows = seatedPlayers(v).map(p => ({ p, total: scores[p.id] ?? 0, gain: (gain[p.id] ?? 0) + moved(p.id) }));
  rows.sort((a, b) => b.total - a.total);
  return rows.map(r => ({ ...r, place: rows.findIndex(x => x.total === r.total) + 1 }));
}
export type RankRow = ReturnType<typeof rankRows>[number];

export function scoresHtml(rows: RankRow[], testid: string) {
  const top = Math.max(1, ...rows.map(r => r.total));
  return `<div class="sp-scores">
    <h2 class="sp-h">Scores</h2>
    <ol class="sp-bars" data-testid="${testid}">
      ${rows.map((r, i) => `<li style="--i:${i};--w:${Math.max(3, (r.total / top) * 82)}%;--pc:${r.p.color}">
        <span class="sp-place">${r.place}</span>${face(r.p)}${tag(r.p)}
        <span class="sp-bar"><i></i><b>${r.total}</b></span>
        ${r.gain ? `<span class="sp-gain${r.gain < 0 ? ' neg' : ''}">${r.gain > 0 ? '+' : '−'}${Math.abs(r.gain)}</span>` : ''}
      </li>`).join('')}
    </ol>
  </div>`;
}

export function finalHtml(rows: RankRow[], title: string, testid: string) {
  const winners = rows.filter(r => r.place === 1);
  const game = document.body.dataset.game;
  return `<div class="sp-final">
    <div class="sp-stamp boil">${esc(title)}</div>
    <div class="sp-podium">
      ${game ? `<img class="sp-trophy" src="/art/trophies/${esc(game)}.webp" alt="" data-testid="trophy">` : ''}
      <div class="sp-winners" data-testid="${testid}">
        ${winners.map(r => `<div class="sp-winner">${face(r.p, 'huge')}${tag(r.p)}<b>${r.total}</b></div>`).join('')}
      </div>
    </div>
    <ol class="sp-rest">
      ${rows.filter(r => r.place > 1).map(r => `<li>${r.place}. ${esc(r.p.name)} <b>${r.total}</b></li>`).join('')}
    </ol>
  </div>`;
}

// ---------- countdown ----------
let lastSecond: number | null = null;
let deadline: number | null = null;
const gotSeen = new Set<string>();

/** Call when a new screen is drawn. */
export function resetParts() {
  lastSecond = null;
  gotSeen.clear();
}

/** Call on every server update. */
export function syncClock(serverNow: number, answerDeadline: number | null) {
  clock.sync(serverNow);
  deadline = answerDeadline;
}

/** Runs on a timer too, so the countdown moves between server updates. */
export function tickTimer(stage: HTMLElement, sfx?: Sfx) {
  const el = stage.querySelector<HTMLElement>('.sp-secs');
  const timer = el?.closest<HTMLElement>('.sp-timer');
  if (!el || !timer) return;
  const secs = clock.secondsLeft(deadline);
  if (secs === null) return;
  if (secs !== lastSecond) {
    el.textContent = String(secs);
    timer.classList.toggle('urgent', secs <= 5);
    if (sfx && lastSecond !== null && secs <= 5 && secs > 0) sfx.tock(secs === 1);
    lastSecond = secs;
  }
}

/** Extra bits for each seat: score, and a check mark once they answered. */
export function seatExtras(v: RoomView, playerId: string) {
  const g = activeGame(v);
  if (!g) return { cls: '', html: '' };
  const got = answering(g) && g.submitted.includes(playerId);
  const fresh = got && !gotSeen.has(playerId);
  if (got) gotSeen.add(playerId);
  return {
    cls: got ? `got ${fresh ? 'fresh' : ''}` : '',
    html: `<div class="seat-score">${g.scores[playerId] ?? 0}</div>${got ? '<div class="got-it">✓</div>' : ''}`,
  };
}
