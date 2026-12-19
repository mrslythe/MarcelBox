// Odd One Out on the TV ("The Interrogation Room"):
// intro (case file) → clue (timer) → evidence (clues pinned to a cork board with red string)
// → vote → verdict (mugshot lineup, votes drop, ARRESTED, GUILTY/INNOCENT) → guess → reveal → scores → final.
import type { OddView } from '../shared/odd.ts';
import type { RoomView } from '../shared/protocol.ts';
import { Sfx, esc } from './common.ts';
import type { Pose, Zam } from './mascot.ts';
import {
  face, finalHtml, pick, playerOf, rankRows, resetParts, scoresHtml, seatedPlayers, syncClock, tag, tickTimer,
} from './tv-parts.ts';

export const oddKey = (o: OddView) => `${o.phase}:${o.round}`;
const ranking = (v: RoomView) => rankRows(v, v.odd!.scores, v.odd!.roundGain);
const TIMED = ['clue', 'vote', 'guess'];

/** Verdict timing (ms), shared by the CSS delays and the sounds. */
const VOTE_STEP = 380;
const voteAt = (i: number) => 700 + i * VOTE_STEP;
const arrestAt = (votes: number) => voteAt(votes) + 500;
const stampAt = (votes: number) => arrestAt(votes) + 1100;

/** One clue pinned per step; the server sets the pace (faster in tests). */
function pinStep(o: OddView) {
  if (o.phase !== 'evidence' || o.deadline === null) return 0;
  return Math.min(2200, Math.max(300, (o.deadline - o.serverNow) / (o.clues.length + 1)));
}

export function oddHtml(v: RoomView, zamHtml: (cls: string, pose: Pose) => string, codeCorner: string): string {
  const o = v.odd!;
  const head = `<header class="sp-head">
      <div class="sp-round ink-box">CASE <b>${o.round}</b>/${o.totalRounds}${o.double ? '<em>×2</em>' : ''}${o.personal ? '<em class="sp-about-chip">ABOUT YOU</em>' : ''}</div>
      ${o.phase !== 'scores' && o.phase !== 'final' ? `<div class="sp-prompt ink-box oo-cat">${esc(o.category)}</div>` : ''}
      ${codeCorner}
    </header>`;
  const pose: Pose = ['clue', 'vote', 'guess'].includes(o.phase) ? 'think'
    : o.phase === 'final' ? 'excited' : o.phase === 'intro' ? 'costume' : o.phase === 'verdict' ? 'shocked' : 'wave';
  return `<section class="smarty odd odd-screen-${o.phase}" data-testid="odd-${o.phase}">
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
  const o = v.odd!;
  switch (o.phase) {
    case 'intro':
      return `<div class="sp-intro oo-intro">
        <div class="sp-stamp boil">CASE #${o.round}</div>
        ${o.double ? '<div class="sp-double">DOUBLE POINTS!</div>' : ''}
        ${o.personal ? '<div class="sp-about" data-testid="about-badge">ABOUT YOU</div>' : ''}
        <div class="oo-folder ink-box"><small>CATEGORY</small><b data-testid="odd-category">${esc(o.category)}</b></div>
        <p class="sp-sub">Everyone got the same secret word on their phone.<br><b>Except one faker.</b> Peek at it. Secretly.</p>
      </div>`;
    case 'clue':
      return `<div class="oo-row">
        <div class="sp-timer" data-testid="odd-timer"><span class="sp-secs"></span><small>seconds</small></div>
        <div>
          <p class="sp-sub left">Write <b>one clue</b> for the secret word on your phone.</p>
          <p class="sp-sub left small">Too obvious and the faker learns it. Too vague and <b>you</b> look guilty.</p>
          <p class="sp-count"></p>
        </div>
      </div>`;
    case 'evidence':
      return `<div class="oo-evidence">
        <h2 class="sp-h">The evidence</h2>
        ${boardHtml(v, pinStep(o))}
      </div>`;
    case 'vote':
      return `<div class="oo-vote">
        <div class="oo-row tight">
          <div class="sp-timer small" data-testid="odd-timer"><span class="sp-secs"></span><small>seconds</small></div>
          <div>
            <p class="sp-sub left"><b>Who's faking it?</b> Vote on your phone.</p>
            <p class="sp-count"></p>
            <p class="sp-bets"></p>
          </div>
        </div>
        ${boardHtml(v, 0)}
      </div>`;
    case 'verdict':
      return lineupHtml(v);
    case 'guess': {
      const f = playerOf(v, o.fakerId ?? '');
      return `<div class="oo-guess">
        <div class="oo-mug big">${face(f, 'huge')}${tag(f)}<div class="oo-stamp guilty">GUILTY</div></div>
        <div>
          <p class="sp-sub left"><b>${esc(f?.name ?? 'The faker')}</b> got caught.</p>
          <p class="sp-sub left">One last chance: guess the secret word to <b>steal ${150 * (o.double ? 2 : 1)}</b>.</p>
          <div class="sp-timer small" data-testid="odd-timer"><span class="sp-secs"></span><small>seconds</small></div>
        </div>
      </div>`;
    }
    case 'reveal':
      return revealHtml(v);
    case 'scores':
      return scoresHtml(ranking(v), 'odd-scores');
    case 'final':
      return finalHtml(ranking(v), 'CASE CLOSED', 'odd-winner');
  }
}

/** Cork board: one note per suspect, pinned in order, joined by red string. */
function boardHtml(v: RoomView, step: number) {
  const o = v.odd!;
  const n = o.clues.length;
  const cols = n <= 4 ? Math.max(1, n) : Math.ceil(n / 2);
  const rows = n <= 4 ? 1 : 2;
  const spot = (i: number) => {
    const col = i % cols, row = Math.floor(i / cols);
    // Snake the second row so the string doesn't cross the board.
    const c = row === 1 ? cols - 1 - col : col;
    return { x: ((c + 0.5) / cols) * 100, y: ((row + 0.5) / rows) * 100 };
  };
  const at = (i: number) => (step ? 300 + i * step : 0);
  const tilt = (i: number) => [-4, 3, -2, 5, -5, 2, -3, 4][i % 8];
  const string = o.clues.slice(1).map((_, k) => {
    const a = spot(k), b = spot(k + 1);
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" pathLength="1" style="--d:${at(k + 1)}ms" />`;
  }).join('');
  const notes = o.clues.map((c, i) => {
    const p = playerOf(v, c.playerId);
    const s = spot(i);
    return `<div class="oo-note ${c.text ? '' : 'blank'}" data-player="${esc(p?.name ?? '')}" style="--x:${s.x}%;--y:${s.y}%;--r:${tilt(i)}deg;--d:${at(i)}ms">
      <i class="oo-pin"></i>
      <div class="oo-note-who">${face(p)}${tag(p)}</div>
      <div class="oo-clue">${c.text ? esc(c.text) : 'NO COMMENT'}</div>
    </div>`;
  }).join('');
  return `<div class="oo-board ${step ? 'animate' : ''} rows-${rows}" data-testid="odd-board">
    <svg class="oo-string" viewBox="0 0 100 100" preserveAspectRatio="none">${string}</svg>
    ${notes}
  </div>`;
}

/** Mugshot lineup: votes drop onto suspects, then the arrest and the stamp. */
function lineupHtml(v: RoomView) {
  const o = v.odd!;
  const drops: { voter: string | null; target: string }[] = Object.entries(o.votes).map(([voter, target]) => ({ voter, target }));
  if (o.crowdVote) drops.push({ voter: null, target: o.crowdVote });
  const order = new Map<string, number>(drops.map((d, i) => [d.voter ?? 'crowd', i]));
  const cards = o.cast.map(id => {
    const p = playerOf(v, id);
    const clue = o.clues.find(c => c.playerId === id)?.text;
    const badges = drops.filter(d => d.target === id).map(d => {
      const i = order.get(d.voter ?? 'crowd')!;
      return d.voter
        ? `<span class="oo-vote" style="--d:${voteAt(i)}ms">${face(playerOf(v, d.voter))}</span>`
        : `<span class="oo-vote crowd" style="--d:${voteAt(i)}ms">🍿</span>`;
    }).join('');
    const arrested = o.arrested === id;
    return `<div class="oo-mug ${arrested ? 'arrested' : ''}" data-player="${esc(p?.name ?? '')}" style="--a:${arrestAt(drops.length)}ms;--s:${stampAt(drops.length)}ms">
      ${face(p, 'big')}${tag(p)}
      <div class="oo-mug-clue">${clue ? esc(clue) : '—'}</div>
      <div class="oo-votes">${badges}</div>
      ${arrested ? `<div class="oo-stamp ${o.caught ? 'guilty' : 'innocent'}" data-testid="odd-stamp">${o.caught ? 'GUILTY' : 'INNOCENT'}</div>` : ''}
    </div>`;
  }).join('');
  return `<div class="oo-verdict">
    <div class="oo-lineup">${cards}</div>
    ${o.arrested ? '' : `<div class="oo-hung boil" style="--d:${arrestAt(drops.length)}ms" data-testid="odd-hung">HUNG JURY!<small>A tie. The faker walks.</small></div>`}
  </div>`;
}

function revealHtml(v: RoomView) {
  const o = v.odd!;
  const f = playerOf(v, o.fakerId ?? '');
  const gain = o.roundGain[o.fakerId ?? ''] ?? 0;
  const outcome = !o.caught ? `got away with it! <b class="good">+${gain}</b>`
    : o.guess === null ? 'got caught and froze. No guess.'
    : o.guessRight ? `got caught… but guessed <b>“${esc(o.guess)}”</b>. Stole <b class="good">+${gain}</b>!`
    : `got caught and guessed <b>“${esc(o.guess)}”</b>. <b class="bad">Wrong!</b>`;
  const winners = o.cast.filter(id => id !== o.fakerId && (o.roundGain[id] ?? 0) > 0);
  return `<div class="oo-reveal">
    <p class="oo-label">The secret word was</p>
    <div class="oo-folder ink-box word"><b data-testid="odd-word">${esc(o.word ?? '')}</b></div>
    <div class="oo-faker">
      <div class="oo-mug">${face(f, 'big')}${tag(f)}</div>
      <p class="sp-sub left"><b>${esc(f?.name ?? '???')}</b> was the faker and ${outcome}</p>
    </div>
    ${winners.length ? `<p class="sp-sub">Detectives: ${winners.map(id => `${face(playerOf(v, id))}<b>+${o.roundGain[id]}</b>`).join(' ')}</p>`
      : `<p class="sp-sub">Nobody fingered the faker. Embarrassing.</p>`}
  </div>`;
}

// ---------- reactions ----------
let timers: number[] = [];
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

export function oddEnter(v: RoomView, zam: Zam, sfx: Sfx) {
  const o = v.odd!;
  timers.forEach(clearTimeout);
  timers = [];
  resetParts();
  switch (o.phase) {
    case 'intro':
      zam.attach('costume');
      sfx.sting('odd-one-out');
      later(400, () => zam.say(v.callback ?? (o.double ? 'Last case. Double points. Somebody is sweating.' : o.personal ? pick([
        'This secret word came from one of you. Spooky.',
        'A friend wrote this one. The faker has no idea.',
      ]) : pick([
        'One of you is lying to me. I can feel it in my hat.',
        'Look at your phone. Do not let your face do anything.',
        'A new case, neighbor. Trust nobody.',
      ])), v.callback ? 'laugh' : 'costume'));
      break;
    case 'clue':
      zam.attach('think');
      zam.say(pick(['Not too obvious, now.', 'Choose your words carefully. I am listening.', 'Clues, please. Make them count.']), 'think');
      break;
    case 'evidence': {
      zam.attach('point', false);
      zam.say('Let us look at the evidence.', 'think', 900);
      const step = pinStep(o);
      o.clues.forEach((_, i) => later(300 + i * step, () => sfx.pop()));
      break;
    }
    case 'vote':
      zam.attach('think');
      zam.say(pick(['Point your finger. Gently.', 'Who sounded fishy to you?', 'Vote with your gut, neighbor.']), 'think');
      break;
    case 'verdict': {
      zam.attach('shocked', false);
      zam.say('The jury has decided…', 'think', 800);
      const drops = Object.keys(o.votes).length + (o.crowdVote ? 1 : 0);
      for (let i = 0; i < drops; i++) later(voteAt(i), () => sfx.tick());
      later(arrestAt(drops), () => (o.arrested ? sfx.select() : sfx.boop()));
      const name = playerOf(v, o.arrested ?? '')?.name;
      later(stampAt(drops), () => {
        if (!o.arrested) { sfx.buzzer(); zam.say('A tie! Nobody goes to jail. The liar walks free.', 'shocked', 2200); }
        else if (o.caught) { sfx.fanfare(); zam.say(`${name}! I knew it. Liar, liar.`, 'excited', 2000); }
        else { sfx.buzzer(); zam.say(`${name} was innocent! Somebody owes them an apology.`, 'shocked', 2200); }
      });
      break;
    }
    case 'guess':
      zam.attach('think');
      zam.say('Did you figure out the word? Now is the time.', 'think');
      break;
    case 'reveal': {
      zam.attach('wave', false);
      const f = playerOf(v, o.fakerId ?? '')?.name ?? 'The faker';
      later(300, () => sfx.whoosh());
      later(900, () => {
        if (!o.caught) { sfx.ding(250); zam.say(`${f} fooled every one of you. Bravo, you sneaky neighbor.`, 'laugh', 2000); }
        else if (o.guessRight) { sfx.ding(150); zam.say(`${f} stole points anyway. Crime does pay.`, 'laugh', 2000); }
        else { sfx.ding(100); zam.say('Justice! Good detecting, everybody.', 'excited', 2000); }
      });
      break;
    }
    case 'scores': {
      zam.attach('wave');
      const lead = ranking(v)[0];
      zam.say(lead ? `${lead.p.name} is the top detective so far.` : 'Scores!', 'excited');
      break;
    }
    case 'final': {
      zam.attach('laugh');
      sfx.fanfare();
      const win = ranking(v).filter(r => r.place === 1);
      zam.say(win.length > 1 ? 'A tie. Suspicious.' : `${win[0]?.p.name ?? 'Nobody'} wins. Case closed, neighbor.`, 'laugh', 2400);
      break;
    }
  }
}

export function oddUpdate(v: RoomView, stage: HTMLElement, sfx: Sfx) {
  const o = v.odd!;
  syncClock(o.serverNow, TIMED.includes(o.phase) ? o.deadline : null);
  if (!TIMED.includes(o.phase)) return;
  const cast = seatedPlayers(v).filter(p => o.cast.includes(p.id) && (p.connected || o.submitted.includes(p.id)));
  const count = stage.querySelector('.sp-count');
  if (count) count.innerHTML = `<b>${o.submitted.length}</b> of ${cast.length} ${o.phase === 'clue' ? 'clues filed' : 'voted'}`;
  const crowd = stage.querySelector('.sp-bets');
  if (crowd) crowd.innerHTML = o.audienceIn ? `🍿 <b>${o.audienceIn}</b> in the audience voted` : '';
  tickTimer(stage, sfx);
}
