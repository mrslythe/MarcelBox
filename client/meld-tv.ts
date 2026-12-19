// Mind Meld on the TV: intro → answer (timer) → reveal (faces drop on the scale, the group lands) → scores → final.
import { MELD_BANDS, type MeldView } from '../shared/meld.ts';
import type { RoomView } from '../shared/protocol.ts';
import { Sfx, esc } from './common.ts';
import type { Pose, Zam } from './mascot.ts';
import { face, finalHtml, pick, playerOf, rankRows, resetParts, scoresHtml, seatedPlayers, syncClock, tickTimer } from './tv-parts.ts';

export const meldKey = (m: MeldView) => `${m.phase}:${m.round}`;
const ranking = (v: RoomView) => rankRows(v, v.meld!.scores, v.meld!.roundGain);

/** Reveal timing (ms), shared by the CSS delays and the sounds. */
const DOT_STEP = 280;
const targetAt = (n: number) => 600 + n * DOT_STEP + 400;

export function meldHtml(v: RoomView, zamHtml: (cls: string, pose: Pose) => string, codeCorner: string): string {
  const m = v.meld!;
  const head = `<header class="sp-head">
      <div class="sp-round ink-box">ROUND <b>${m.round}</b>/${m.totalRounds}${m.double ? '<em>×2</em>' : ''}${m.personal ? '<em class="sp-about-chip">ABOUT YOU</em>' : ''}</div>
      ${['answer', 'reveal'].includes(m.phase) ? `<div class="sp-prompt ink-box">${esc(m.clue)}</div>` : ''}
      ${codeCorner}
    </header>`;
  const pose: Pose = m.phase === 'answer' ? 'think' : m.phase === 'final' ? 'excited' : m.phase === 'intro' ? 'costume' : 'wave';
  return `<section class="smarty meld mm-${m.phase}" data-testid="meld-${m.phase}">
    ${head}
    <div class="sp-body">
      ${zamHtml('sp-zam', pose)}
      <main class="sp-main">${mainHtml(v)}</main>
    </div>
    <p class="host-hint" data-testid="host-hint"></p>
    <footer class="seats"></footer>
  </section>`;
}

function scaleHtml(m: MeldView, inner = '') {
  return `<div class="mm-scale">
    <div class="mm-field">${inner}</div>
    <div class="mm-track"><i></i></div>
    <div class="mm-ends"><span>◀ ${esc(m.left)}</span><span>${esc(m.right)} ▶</span></div>
  </div>`;
}

function mainHtml(v: RoomView): string {
  const m = v.meld!;
  switch (m.phase) {
    case 'intro':
      return `<div class="sp-intro mm-intro">
        <div class="sp-stamp boil">ROUND ${m.round}</div>
        ${m.double ? '<div class="sp-double">DOUBLE POINTS!</div>' : ''}
        ${m.personal ? '<div class="sp-about" data-testid="about-badge">ABOUT YOU</div>' : ''}
        <div class="sp-big-prompt ink-box" data-testid="meld-clue">${esc(m.clue)}</div>
        ${scaleHtml(m)}
      </div>`;
    case 'answer':
      return `<div class="mm-answer">
        <div class="mm-row">
          <div class="sp-timer small" data-testid="meld-timer"><span class="sp-secs"></span><small>seconds</small></div>
          <div>
            <p class="sp-sub left">Slide to where you think <b>the group</b> will land.</p>
            <p class="sp-count"></p>
            <p class="sp-bets"></p>
          </div>
        </div>
        ${scaleHtml(m)}
      </div>`;
    case 'reveal':
      return `<div class="mm-reveal" data-testid="meld-reveal">${scaleHtml(m, revealField(v))}
        ${m.meld ? `<div class="mm-meld boil" style="--d:${targetAt(m.results.length) + 900}ms">MIND MELD!</div>` : ''}
      </div>`;
    case 'scores':
      return scoresHtml(ranking(v), 'meld-scores');
    case 'final':
      return finalHtml(ranking(v), 'MIND READER', 'meld-winner');
  }
}

/** Faces drop onto their spots (far ones first), then the group's spot lands with its scoring rings. */
function revealField(v: RoomView): string {
  const m = v.meld!;
  if (m.target === null) return '<p class="sp-sub">Nobody locked in. Spooky.</p>';
  // Stack faces that are close together into lanes.
  // Stack faces that are close together into up to 4 lanes; in a big clump, nudge a face
  // sideways just enough to clear its neighbour (the GROUP line still marks the true average).
  const GAP = 6.5; // one face width, in scale units
  const laneEnd: number[] = [];
  const place = new Map<string, { lane: number; x: number }>();
  [...m.results].sort((a, b) => a.pos - b.pos).forEach(r => {
    let lane = laneEnd.findIndex(end => r.pos - end >= GAP);
    if (lane === -1) lane = laneEnd.length < 4 ? laneEnd.length : laneEnd.indexOf(Math.min(...laneEnd));
    const x = Math.min(100, Math.max(r.pos, (laneEnd[lane] ?? -Infinity) + GAP));
    laneEnd[lane] = x;
    place.set(r.playerId, { lane, x });
  });
  const laneH = 100;
  const tAt = targetAt(m.results.length);
  const bands = [...MELD_BANDS].reverse().map((b, i) =>
    `<div class="mm-band b${i}" style="--x:${m.target}%;--w:${b.within * 2}%;--d:${tAt}ms"><span>${b.points * (m.double ? 2 : 1)}</span></div>`).join('');
  const dots = m.results.map((r, i) => {
    const p = playerOf(v, r.playerId);
    return `<div class="mm-dot" data-player="${esc(p?.name ?? '')}" style="--x:${place.get(r.playerId)!.x}%;--lane:${place.get(r.playerId)!.lane};--d:${600 + i * DOT_STEP}ms;--pd:${tAt + 500}ms">
      ${face(p)}<b class="mm-pts ${r.points ? '' : 'zero'}">${r.points ? '+' + r.points : '0'}</b>
    </div>`;
  }).join('');
  const crowd = m.audiencePos === null ? '' :
    `<div class="mm-crowd" style="--x:${m.audiencePos}%;--d:${tAt - 300}ms">🍿</div>`;
  return `<div class="mm-lanes" style="--lane-h:${laneH}px;--face:74px">${bands}${crowd}${dots}</div>
    <div class="mm-target" style="--x:${m.target}%;--d:${tAt}ms" data-testid="meld-target"><span>THE GROUP</span></div></div>`;
}

// ---------- reactions ----------
let timers: number[] = [];
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

export function meldEnter(v: RoomView, zam: Zam, sfx: Sfx) {
  const m = v.meld!;
  timers.forEach(clearTimeout);
  timers = [];
  resetParts();
  switch (m.phase) {
    case 'intro':
      zam.attach('costume');
      sfx.sting('mind-meld');
      later(400, () => zam.say(v.callback ?? (m.double ? 'Last round! Double points. Be one brain.' : m.personal ? pick([
        'One of you told me this. Judge them. Lovingly.',
        'A real answer from a real friend. Be honest.',
      ]) : pick([
        'Do not say what YOU think. Say what WE think.',
        'Feel the group. Become the group.',
        'Close your eyes and think like your dumbest friend.',
      ])), v.callback ? 'laugh' : 'costume'));
      break;
    case 'answer':
      zam.attach('think');
      zam.say(pick(['I am sensing… vibes.', 'Somewhere in the middle? Or is it?', 'Trust the hive mind.']), 'think');
      break;
    case 'reveal': {
      zam.attach('wave', false);
      zam.say('Where did everybody land?', 'think', 900);
      m.results.forEach((_, i) => later(600 + i * DOT_STEP, () => sfx.pop()));
      const tAt = targetAt(m.results.length);
      later(tAt, () => sfx.select());
      const best = [...m.results].sort((a, b) => a.distance - b.distance)[0];
      const name = best ? playerOf(v, best.playerId)?.name : undefined;
      later(tAt + 600, () => {
        if (m.meld) { sfx.fanfare(); zam.say('MIND MELD! One brain! I am so proud.', 'excited', 2200); }
        else if (best && best.distance <= MELD_BANDS[0].within) { sfx.ding(best.points); zam.say(`${name} is inside your heads. Bullseye!`, 'excited', 1800); }
        else if (best) { sfx.ding(best.points); zam.say(pick([`${name} was the closest. Barely.`, 'Wow. You do not know each other at all.']), 'laugh', 1800); }
      });
      break;
    }
    case 'scores': {
      zam.attach('wave');
      const lead = ranking(v)[0];
      zam.say(lead ? `${lead.p.name} reads minds best so far.` : 'Scores!', 'excited');
      break;
    }
    case 'final': {
      zam.attach('laugh');
      sfx.fanfare();
      const win = ranking(v).filter(r => r.place === 1);
      zam.say(win.length > 1 ? 'A tie! Your brains are touching. Gross.' : `${win[0]?.p.name ?? 'Nobody'} is the mind reader. Spooky, neighbor.`, 'laugh', 2400);
      break;
    }
  }
}

export function meldUpdate(v: RoomView, stage: HTMLElement, sfx: Sfx) {
  const m = v.meld!;
  syncClock(m.serverNow, m.phase === 'answer' ? m.deadline : null);
  if (m.phase !== 'answer') return;
  const seated = seatedPlayers(v).filter(p => p.connected || m.submitted.includes(p.id));
  const count = stage.querySelector('.sp-count');
  if (count) count.innerHTML = `<b>${m.submitted.length}</b> of ${seated.length} locked in`;
  const crowd = stage.querySelector('.sp-bets');
  if (crowd) crowd.innerHTML = m.audienceIn ? `🍿 <b>${m.audienceIn}</b> in the audience ${m.audienceIn > 1 ? 'are' : 'is'} nudging the group` : '';
  tickTimer(stage, sfx);
}
