// Smarty Pants on the TV: intro → answer (timer) → reveal one by one → secret list → scores → final.
import type { RoomView } from '../shared/protocol.ts';
import type { SmartyResult, SmartyView } from '../shared/smarty.ts';
import { Clock, Sfx, avatarSvg, esc } from './common.ts';
import type { Pose, Zam } from './mascot.ts';

type Player = RoomView['players'][number];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export const clock = new Clock();

/** The TV redraws the whole screen when this changes. */
export const smartyKey = (s: SmartyView) => `${s.phase}:${s.round}`;

const seatedPlayers = (v: RoomView) => v.players.filter(p => !p.audience);
const playerOf = (v: RoomView, id: string) => v.players.find(p => p.id === id);

function face(p: Player | undefined, cls = '') {
  return p ? `<span class="sp-face ${cls}">${avatarSvg(p.color, p.face)}</span>` : '<span class="sp-face"></span>';
}
function tag(p: Player | undefined) {
  return p ? `<span class="sp-name" style="--pc:${p.color}">${esc(p.name)}</span>` : '<span class="sp-name">???</span>';
}

/** Ranking for scores/final: highest total first, ties share a place. */
export function ranking(v: RoomView) {
  const s = v.smarty!;
  const rows = seatedPlayers(v).map(p => ({ p, total: s.scores[p.id] ?? 0, gain: s.roundGain[p.id] ?? 0 }));
  rows.sort((a, b) => b.total - a.total);
  return rows.map(r => ({ ...r, place: rows.findIndex(x => x.total === r.total) + 1 }));
}

// ---------- screen HTML ----------
export function smartyHtml(v: RoomView, zamHtml: (cls: string, pose: Pose) => string, codeCorner: string): string {
  const s = v.smarty!;
  const head = `<header class="sp-head">
      <div class="sp-round ink-box">ROUND <b>${s.round}</b>/${s.totalRounds}${s.double ? '<em>×2</em>' : ''}</div>
      ${s.phase === 'intro' || s.phase === 'final' ? '' : `<div class="sp-prompt ink-box">${esc(s.prompt)}</div>`}
      ${codeCorner}
    </header>`;
  const pose: Pose = s.phase === 'answer' ? 'think' : s.phase === 'final' ? 'excited' : 'wave';
  return `<section class="smarty sp-${s.phase}" data-testid="smarty-${s.phase}">
    ${head}
    <div class="sp-body">
      ${zamHtml('sp-zam', pose)}
      <main class="sp-main">${mainHtml(v)}</main>
    </div>
    <p class="host-hint" data-testid="host-hint"></p>
    <footer class="seats"></footer>
  </section>`;
}

function mainHtml(v: RoomView): string {
  const s = v.smarty!;
  switch (s.phase) {
    case 'intro':
      return `<div class="sp-intro">
        <div class="sp-stamp boil">ROUND ${s.round}</div>
        ${s.double ? '<div class="sp-double">DOUBLE POINTS!</div>' : ''}
        <div class="sp-big-prompt ink-box" data-testid="smarty-prompt">${esc(s.prompt)}</div>
        <p class="sp-sub">There are <b>${s.itemCount}</b> answers on the secret list.<br />The more obscure, the more points!</p>
      </div>`;
    case 'answer':
      return `<div class="sp-answer">
        <div class="sp-timer" data-testid="smarty-timer"><span class="sp-secs"></span><small>seconds</small></div>
        <p class="sp-sub">Type the <b>least known</b> answer you can think of on your phone!</p>
        <p class="sp-count"></p>
        <p class="sp-bets"></p>
      </div>`;
    case 'reveal':
      return `<ol class="sp-results" data-testid="smarty-results"></ol>`;
    case 'board':
      return `<div class="sp-board">
        <h2 class="sp-h">The secret list <small>most known → least known</small></h2>
        <ol class="sp-list ${s.list!.length > 6 ? 'two' : ''}" data-testid="smarty-list">
          ${s.list!.map((it, i) => `<li class="ink-box" style="--i:${i};--heat:${i / Math.max(1, s.list!.length - 1)}">
            <span class="sp-pts">${it.points}</span>
            <span class="sp-ans">${esc(it.answer)}</span>
            <span class="sp-by">${it.by.map(id => face(playerOf(v, id), 'tiny')).join('')}</span>
          </li>`).join('')}
        </ol>
        ${s.audienceCalledIt === null ? '' : `<p class="sp-called">${s.audienceCalledIt ? '🍿 The audience called it!' : '🍿 The audience got it wrong. Shame!'}</p>`}
      </div>`;
    case 'scores': {
      const rows = ranking(v);
      const top = Math.max(1, ...rows.map(r => r.total));
      return `<div class="sp-scores">
        <h2 class="sp-h">Scores</h2>
        <ol class="sp-bars" data-testid="smarty-scores">
          ${rows.map((r, i) => `<li style="--i:${i};--w:${Math.max(3, (r.total / top) * 82)}%;--pc:${r.p.color}">
            <span class="sp-place">${r.place}</span>${face(r.p)}${tag(r.p)}
            <span class="sp-bar"><i></i><b>${r.total}</b></span>
            ${r.gain ? `<span class="sp-gain">+${r.gain}</span>` : ''}
          </li>`).join('')}
        </ol>
      </div>`;
    }
    case 'final': {
      const rows = ranking(v);
      const winners = rows.filter(r => r.place === 1);
      return `<div class="sp-final">
        <div class="sp-stamp boil">SMARTIEST PANTS</div>
        <div class="sp-winners" data-testid="smarty-winner">
          ${winners.map(r => `<div class="sp-winner">${face(r.p, 'huge')}${tag(r.p)}<b>${r.total}</b></div>`).join('')}
        </div>
        <ol class="sp-rest">
          ${rows.filter(r => r.place > 1).map(r => `<li>${r.place}. ${esc(r.p.name)} <b>${r.total}</b></li>`).join('')}
        </ol>
      </div>`;
    }
  }
}

function resultHtml(v: RoomView, r: SmartyResult, s: SmartyView, i: number) {
  const p = playerOf(v, r.playerId);
  const stamp = !r.text ? '<span class="sp-stamp-sm bad">NO ANSWER</span>'
    : r.item === null ? '<span class="sp-stamp-sm bad">NOT ON THE LIST</span>'
    : `<span class="sp-stamp-sm good">+${r.points}</span>${r.split > 1 ? `<span class="sp-split">shared ÷${r.split}</span>` : ''}`;
  const hot = r.item !== null && r.points >= (s.double ? 160 : 80);
  return `<li class="ink-box ${r.item === null ? 'miss' : hot ? 'hot' : ''}" style="--i:${i}">
    ${face(p)}${tag(p)}
    <span class="sp-said">${r.text ? `“${esc(r.text)}”` : '<i>…crickets…</i>'}</span>
    ${stamp}
  </li>`;
}

// ---------- live updates (same screen) ----------
let shownReveals = 0;
let lastSecond: number | null = null;
let deadline: number | null = null;
const gotSeen = new Set<string>();

/** Called right after the screen is drawn. */
export function smartyEnter(v: RoomView, zam: Zam, sfx: Sfx) {
  const s = v.smarty!;
  shownReveals = 0;
  lastSecond = null;
  gotSeen.clear();
  switch (s.phase) {
    case 'intro':
      zam.attach('wave');
      sfx.whoosh();
      window.setTimeout(() => zam.say(
        s.double ? 'Last round, neighbor. Every point counts double!' : pick([
          'Think of the answer nobody else will.',
          'Dig deep. Weird is good here.',
          'Everybody knows the easy ones. Do not be everybody.',
        ]), 'wave'), 400);
      break;
    case 'answer':
      zam.attach('think');
      zam.say(pick(['Hmm. I know a few of these…', 'Take your time. Not too much time.', 'No peeking at each other\'s phones.']), 'think');
      break;
    case 'reveal':
      zam.attach('wave', false);
      zam.say('Let\'s see what you came up with!', 'excited', 900);
      break;
    case 'board':
      zam.attach('wave');
      sfx.select();
      zam.say(s.audienceCalledIt === false ? 'The full list! And the audience was very wrong.' : 'Here is the whole secret list.', 'point');
      break;
    case 'scores': {
      zam.attach('wave');
      const lead = ranking(v)[0];
      zam.say(lead ? `${lead.p.name} is in the lead. Proud of you.` : 'Scores!', 'excited');
      break;
    }
    case 'final': {
      zam.attach('laugh');
      sfx.fanfare();
      const win = ranking(v).filter(r => r.place === 1);
      zam.say(win.length > 1 ? 'A tie! You are all special. Some of you more.' : `${win[0]?.p.name ?? 'Nobody'} has the smartiest pants. Congratulations, neighbor.`, 'laugh', 2400);
      break;
    }
  }
}

export function smartyUpdate(v: RoomView, stage: HTMLElement, zam: Zam, sfx: Sfx) {
  const s = v.smarty!;
  clock.sync(s.serverNow);
  deadline = s.phase === 'answer' ? s.deadline : null;

  if (s.phase === 'answer') {
    const seated = seatedPlayers(v).filter(p => p.connected || s.submitted.includes(p.id));
    const count = stage.querySelector('.sp-count');
    if (count) count.innerHTML = `<b>${s.submitted.length}</b> of ${seated.length} answered`;
    const bets = stage.querySelector('.sp-bets');
    const fav = Object.entries(s.betCounts).sort((a, b) => b[1] - a[1])[0];
    if (bets) bets.innerHTML = fav ? `🍿 The audience is betting on <b>${esc(playerOf(v, fav[0])?.name ?? '?')}</b>` : '';
    tickTimer(stage, sfx);
  }

  if (s.phase === 'reveal') {
    const list = stage.querySelector('.sp-results');
    while (list && shownReveals < s.results.length) {
      const r = s.results[shownReveals];
      list.insertAdjacentHTML('beforeend', resultHtml(v, r, s, shownReveals));
      shownReveals++;
      reactTo(v, r, zam, sfx);
    }
  }
}

function reactTo(v: RoomView, r: SmartyResult, zam: Zam, sfx: Sfx) {
  const s = v.smarty!;
  const name = playerOf(v, r.playerId)?.name ?? 'Someone';
  if (!r.text) { sfx.buzzer(); zam.say(`${name} said nothing at all. Bold.`, 'shocked', 1000); return; }
  if (r.item === null) { sfx.buzzer(); zam.say(pick([`Not on my list, ${name}.`, 'Oh, neighbor. No.', 'I wish that were true.']), 'shocked', 1000); return; }
  sfx.ding(r.points);
  if (r.split > 1) zam.say(pick(['Great minds share points.', 'Twins! Split it.']), 'think', 1000);
  else if (r.points >= (s.double ? 160 : 80)) zam.say(pick(['Ooh! A deep cut!', `${name}, you beautiful weirdo.`, 'Nobody saw that coming!']), 'excited', 1000);
  else zam.say(pick(['Everybody knows that one.', 'Safe. Very safe.', 'Points are points.']), 'laugh', 900);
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
  const s = v.smarty;
  if (!s) return { cls: '', html: '' };
  const got = s.phase === 'answer' && s.submitted.includes(playerId);
  const fresh = got && !gotSeen.has(playerId);
  if (got) gotSeen.add(playerId);
  return {
    cls: got ? `got ${fresh ? 'fresh' : ''}` : '',
    html: `<div class="seat-score">${s.scores[playerId] ?? 0}</div>${got ? '<div class="got-it">✓</div>' : ''}`,
  };
}
