// Fake Facts on the TV ("The Trashy Tabloid"):
// intro (front page) → write (timer) → pick (clippings, the truth hidden among them)
// → reveal (one clipping at a time: who fell for it, FAKE!/TRUE!, who wrote it) → scores → final.
import { BLANK, type FakeView } from '../shared/fake.ts';
import type { RoomView } from '../shared/protocol.ts';
import { Sfx, esc } from './common.ts';
import type { Pose, Zam } from './mascot.ts';
import {
  face, finalHtml, pick, playerOf, rankRows, resetParts, scoresHtml, seatedPlayers, syncClock, tickTimer,
} from './tv-parts.ts';

export const fakeKey = (f: FakeView) => `${f.phase}:${f.round}`;
const ranking = (v: RoomView) => rankRows(v, v.fake!.scores, v.fake!.roundGain);
const TIMED = ['write', 'pick'];

/** One clipping revealed per step; the server sets the pace (faster in tests). */
function revealStep(f: FakeView) {
  if (f.phase !== 'reveal' || f.deadline === null) return 0;
  return Math.min(3000, Math.max(700, (f.deadline - f.serverNow) / (f.results.length + 1.67)));
}
const revealAt = (step: number, i: number) => step / 2 + i * step;

const headline = (fact: string) =>
  esc(fact).split(BLANK).join('<span class="ff-blank"></span>');

export function fakeHtml(v: RoomView, zamHtml: (cls: string, pose: Pose) => string, codeCorner: string): string {
  const f = v.fake!;
  const head = `<header class="sp-head">
      <div class="sp-round ink-box">ROUND <b>${f.round}</b>/${f.totalRounds}${f.double ? '<em>×2</em>' : ''}${f.personal ? '<em class="sp-about-chip">ABOUT YOU</em>' : ''}</div>
      ${codeCorner}
    </header>`;
  const pose: Pose = TIMED.includes(f.phase) ? 'think' : f.phase === 'final' ? 'excited' : f.phase === 'intro' ? 'costume' : 'wave';
  return `<section class="smarty fake fake-screen-${f.phase}" data-testid="fake-${f.phase}">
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
  const f = v.fake!;
  switch (f.phase) {
    case 'intro':
      return `<div class="ff-front">
        <div class="ff-masthead">THE WHAMJAM INQUIRER <small>· 25¢ · ALL THE NEWS THAT'S FIT TO FAKE</small></div>
        <div class="ff-extra boil">EXTRA! EXTRA!</div>
        ${f.double ? '<div class="sp-double">DOUBLE POINTS!</div>' : ''}
        ${f.personal ? '<div class="sp-about" data-testid="about-badge">ABOUT YOU</div>' : ''}
        <h1 class="ff-headline" data-testid="fake-fact">${headline(f.fact)}</h1>
        <p class="ff-dek">One of these is true. Make up the rest.</p>
      </div>`;
    case 'write':
      return `<div class="ff-write">
        <h1 class="ff-headline small" data-testid="fake-fact">${headline(f.fact)}</h1>
        <div class="oo-row">
          <div class="sp-timer small" data-testid="fake-timer"><span class="sp-secs"></span><small>seconds</small></div>
          <div>
            <p class="sp-sub left">Write a <b>fake answer</b> on your phone.</p>
            <p class="sp-sub left small">Make it believable. Every friend you fool pays you.</p>
            <p class="sp-count"></p>
          </div>
        </div>
      </div>`;
    case 'pick':
      return `<div class="ff-pick">
        <div class="ff-pick-top">
          <h1 class="ff-headline small" data-testid="fake-fact">${headline(f.fact)}</h1>
          <div class="sp-timer small" data-testid="fake-timer"><span class="sp-secs"></span><small>seconds</small></div>
        </div>
        ${clippingsHtml(v)}
        <p class="sp-count center"></p>
        <p class="sp-bets center"></p>
      </div>`;
    case 'reveal':
      return `<div class="ff-reveal">
        <h1 class="ff-headline small">${headline(f.fact)}</h1>
        ${clippingsHtml(v)}
      </div>`;
    case 'scores':
      return scoresHtml(ranking(v), 'fake-scores');
    case 'final':
      return finalHtml(ranking(v), 'TOP STORY', 'fake-winner');
  }
}

/** The answers as newspaper clippings. In the reveal each one gets its moment in order. */
function clippingsHtml(v: RoomView) {
  const f = v.fake!;
  const step = revealStep(f);
  const order = new Map(f.results.map((r, i) => [r.id, i]));
  const last = revealAt(step, f.results.length);
  const tilt = (i: number) => [-2, 1.5, -1, 2, -1.5, 1, -2.5, 2.5, -0.5][i % 9];
  const clips = f.choices.map((c, i) => {
    const r = f.results.find(x => x.id === c.id);
    const shown = f.phase === 'reveal' && r;
    if (!shown) {
      // In the reveal, lies nobody bought are dimmed, then their authors are named at the end.
      const d = f.duds.find(x => x.id === c.id);
      const dud = d ? `Fake by <b>${d.authors.map(id => esc(playerOf(v, id)?.name ?? '???')).join(' &amp; ')}</b> · nobody bought it` : null;
      return `<div class="ff-clip ${f.phase === 'reveal' ? 'dud' : ''}" style="--r:${tilt(i)}deg;--i:${i};--d:${last}ms" data-choice="${c.id}">
        <span class="ff-num">${i + 1}</span><b>${esc(c.text)}</b>
        ${dud ? `<div class="ff-by">${dud}</div>` : ''}
      </div>`;
    }
    const at = revealAt(step, order.get(c.id)!);
    const pickers = r.pickers.map((id, k) => `<span class="ff-picker" style="--pd:${at + 300 + k * 140}ms">${face(playerOf(v, id))}</span>`).join('')
      + (r.crowd ? `<span class="ff-picker crowd" style="--pd:${at + 300 + r.pickers.length * 140}ms">🍿${r.crowd > 1 ? '×' + r.crowd : ''}</span>` : '');
    const authors = r.authors.map(id => esc(playerOf(v, id)?.name ?? '???')).join(' &amp; ');
    const fooled = r.pickers.length + (r.crowd ? ` + ${r.crowd} 🍿` : '');
    const by = r.truth
      ? `${r.pickers.length ? `<b>+${100 * (f.double ? 2 : 1)}</b> each for spotting it` : 'Nobody believed it!'}`
      : `Fake by <b>${authors}</b> · fooled ${fooled}`;
    return `<div class="ff-clip shown ${r.truth ? 'truth' : 'lie'}" style="--r:${tilt(i)}deg;--i:${i};--d:${at}ms;--s:${at + step * 0.55}ms" data-choice="${c.id}" data-testid="${r.truth ? 'fake-truth' : 'fake-lie'}">
      <span class="ff-num">${i + 1}</span><b>${esc(c.text)}</b>
      <div class="ff-pickers">${pickers}</div>
      <div class="ff-stamp ${r.truth ? 'true' : 'fake'}">${r.truth ? 'TRUE!' : 'FAKE!'}</div>
      <div class="ff-by">${by}</div>
    </div>`;
  }).join('');
  return `<div class="ff-clips ${f.phase === 'reveal' ? 'revealing' : ''} n${f.choices.length}">${clips}</div>`;
}

// ---------- reactions ----------
let timers: number[] = [];
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

export function fakeEnter(v: RoomView, zam: Zam, sfx: Sfx) {
  const f = v.fake!;
  timers.forEach(clearTimeout);
  timers = [];
  resetParts();
  switch (f.phase) {
    case 'intro':
      zam.attach('costume');
      sfx.sting('fake-facts');
      later(400, () => zam.say(v.callback ?? (f.double ? 'Last round! Double points. Lie like you mean it.' : f.personal ? pick([
        'This one is about one of you. They told me the truth. Now lie about them.',
        'Breaking news about somebody in this room!',
      ]) : pick([
        'Hot off the press, neighbor. One of these is true.',
        'Read all about it! Then lie about it.',
        'This one is real. I could not make it up. But you will.',
      ])), v.callback ? 'laugh' : 'costume'));
      break;
    case 'write':
      zam.attach('think');
      zam.say(pick(['Make it believable.', 'A good lie has a little detail.', 'Lie to your friends. It is a game, so it is fine.']), 'think');
      break;
    case 'pick':
      zam.attach('point', false);
      zam.say(pick(['Which one is true? Trust your gut.', 'Somebody here is a very good liar.', 'Pick the truth. Not your own lie, silly.']), 'think', 900);
      break;
    case 'reveal': {
      zam.attach('wave', false);
      zam.say('Let us check the facts.', 'think', 900);
      const step = revealStep(f);
      f.results.forEach((r, i) => {
        const at = revealAt(step, i);
        later(at, () => sfx.whoosh());
        r.pickers.forEach((_, k) => later(at + 300 + k * 140, () => sfx.pop()));
        later(at + step * 0.55, () => {
          if (r.truth) {
            sfx.fanfare();
            zam.say(r.pickers.length ? 'The TRUTH! Well spotted.' : 'That was the truth! Nobody believed it. Wow.', 'excited', 1600);
          } else {
            sfx.flash();
            const who = r.authors.map(id => playerOf(v, id)?.name).join(' and ');
            const n = r.pickers.length;
            if (n >= 2) zam.say(`${who} fooled ${n} of you. Shameless.`, 'laugh', 1500);
          }
        });
      });
      break;
    }
    case 'scores': {
      zam.attach('wave');
      const lead = ranking(v)[0];
      zam.say(lead ? `${lead.p.name} is making headlines.` : 'Scores!', 'excited');
      break;
    }
    case 'final': {
      zam.attach('laugh');
      sfx.fanfare();
      const win = ranking(v).filter(r => r.place === 1);
      zam.say(win.length > 1 ? 'A tie! Print both headlines.' : `${win[0]?.p.name ?? 'Nobody'} is front page news, neighbor.`, 'laugh', 2400);
      break;
    }
  }
}

export function fakeUpdate(v: RoomView, stage: HTMLElement, sfx: Sfx) {
  const f = v.fake!;
  syncClock(f.serverNow, TIMED.includes(f.phase) ? f.deadline : null);
  if (!TIMED.includes(f.phase)) return;
  const cast = seatedPlayers(v).filter(p => f.cast.includes(p.id) && (p.connected || f.submitted.includes(p.id)));
  const count = stage.querySelector('.sp-count');
  if (count) count.innerHTML = `<b>${f.submitted.length}</b> of ${cast.length} ${f.phase === 'write' ? 'lies printed' : 'picked'}`;
  const crowd = stage.querySelector('.sp-bets');
  if (crowd) crowd.innerHTML = f.audienceIn ? `🍿 <b>${f.audienceIn}</b> in the audience picked` : '';
  tickTimer(stage, sfx);
}
