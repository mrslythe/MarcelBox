// Smarty Pants on the TV: intro → answer (timer) → reveal one by one → secret list → scores → final.
import type { RoomView } from '../shared/protocol.ts';
import type { SmartyResult, SmartyView } from '../shared/smarty.ts';
import { Sfx, esc } from './common.ts';
import { face, finalHtml, pick, playerOf, rankRows, resetParts, scoresHtml, seatedPlayers, syncClock, tag, tickTimer } from './tv-parts.ts';
import type { Pose, Zam } from './mascot.ts';

/** The TV redraws the whole screen when this changes. */
export const smartyKey = (s: SmartyView) => `${s.phase}:${s.round}`;

const ranking = (v: RoomView) => rankRows(v, v.smarty!.scores, v.smarty!.roundGain);

// ---------- screen HTML ----------
export function smartyHtml(v: RoomView, zamHtml: (cls: string, pose: Pose) => string, codeCorner: string): string {
  const s = v.smarty!;
  const head = `<header class="sp-head">
      <div class="sp-round ink-box">ROUND <b>${s.round}</b>/${s.totalRounds}${s.double ? '<em>×2</em>' : ''}${s.personal ? '<em class="sp-about-chip">ABOUT YOU</em>' : ''}</div>
      ${s.phase === 'intro' || s.phase === 'final' ? '' : `<div class="sp-prompt ink-box">${esc(s.prompt)}</div>`}
      ${codeCorner}
    </header>`;
  const pose: Pose = s.phase === 'answer' ? 'think' : s.phase === 'final' ? 'excited' : s.phase === 'intro' ? 'costume' : 'wave';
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
        ${s.personal ? '<div class="sp-about" data-testid="about-badge">ABOUT YOU</div>' : ''}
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
    case 'scores':
      return scoresHtml(ranking(v), 'smarty-scores');
    case 'final':
      return finalHtml(ranking(v), 'SMARTIEST PANTS', 'smarty-winner');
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

/** Called right after the screen is drawn. */
export function smartyEnter(v: RoomView, zam: Zam, sfx: Sfx) {
  const s = v.smarty!;
  shownReveals = 0;
  resetParts();
  switch (s.phase) {
    case 'intro':
      zam.attach('costume');
      sfx.sting('smarty-pants');
      window.setTimeout(() => zam.say(
        v.callback ?? (s.double ? 'Last round, neighbor. Every point counts double!' : s.personal ? pick([
          'This list is about YOU people. I have been taking notes.',
          'Tonight\'s game, ranked. Somebody\'s about to feel seen.',
        ]) : pick([
          'Think of the answer nobody else will.',
          'Dig deep. Weird is good here.',
          'Everybody knows the easy ones. Do not be everybody.',
        ])), v.callback ? 'laugh' : 'costume'), 400);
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
  syncClock(s.serverNow, s.phase === 'answer' ? s.deadline : null);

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
