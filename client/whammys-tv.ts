// The WHAMMYs on the TV: each award is announced with its nominees, then the winner is revealed.
// The last one is Player of the Night, with every trophy and a list of the night's winners.
import type { RoomView } from '../shared/protocol.ts';
import { GAMES } from '../shared/games.ts';
import { Sfx, esc } from './common.ts';
import { face, pick, playerOf, tag } from './tv-parts.ts';
import type { Pose, Zam } from './mascot.ts';
import { drawPoster, savePoster } from './poster.ts';

/** The TV redraws the whole screen when this changes. */
export const whammysKey = (v: RoomView) => {
  const w = v.whammys!;
  return `${w.index}:${w.revealed}:${w.done}:${!!w.poster}`;
};

const QUIPS: Record<string, string[]> = {
  liar: ['A professional. Do not lend them money.', 'I believed every word. I still do.'],
  gullible: ['Bless your trusting heart.', 'I have a bridge to sell you.'],
  detective: ['Please never join the police.', 'Wrong person. Every time.'],
  disguise: ['Who even ARE you?', 'Smooth. Too smooth.'],
  hive: ['Get out of my head.', 'One brain, many bodies.'],
  wanted: ['Innocent. Probably.', 'Justice was not served.'],
  deep: ['Nobody knows what you know.', 'You read the whole encyclopedia, huh?'],
  comeback: ['From the gutter to the glory!', 'Never count them out.'],
  chatty: ['Have you considered... less?', 'A novelist among us.'],
  truth: ['Nothing gets past you.', 'Lie to this one at your own risk.'],
  blank: ['Bold strategy.', 'Silence is golden. Points are better.'],
  sweat: ['You showed up. That counts.', 'Zero is a number too.'],
  champion: ['Your Player of the Night! Goodnight, neighbors!', 'Take a bow! What a night, neighbors.'],
};

export function whammysHtml(v: RoomView, zamHtml: (cls: string, pose: Pose) => string, codeCorner: string): string {
  const w = v.whammys!;
  const a = w.awards[w.index];
  const champ = a.id === 'champion';
  if (w.poster) return posterHtml(v, zamHtml, codeCorner);
  const stage = w.done ? doneHtml(v) : w.revealed ? revealHtml(v) : announceHtml(v);
  const pose: Pose = w.revealed ? 'excited' : 'point';
  return `<section class="smarty whammys wh-${w.done ? 'done' : w.revealed ? 'reveal' : 'announce'}${champ ? ' wh-champ' : ''}" data-testid="whammys-${w.done ? 'done' : w.revealed ? 'reveal' : 'announce'}">
    <header class="sp-head">
      <div class="wh-logo"><img src="/art/logo.webp" alt="WHAMJAM" /><span>THE WHAMMYS</span></div>
      <div class="sp-round ink-box">${champ ? 'THE BIG ONE' : `AWARD <b>${w.index + 1}</b>/${w.total - 1}`}</div>
      ${codeCorner}
    </header>
    <div class="sp-body">
      ${zamHtml('sp-zam', pose)}
      <main class="sp-main wh-main">${stage}</main>
    </div>
    <p class="host-hint" data-testid="host-hint"></p>
    <footer class="seats"></footer>
  </section>`;
}

function announceHtml(v: RoomView) {
  const a = v.whammys!.awards[v.whammys!.index];
  return `<div class="wh-for">The WHAMMY for</div>
    <h1 class="wh-title" data-testid="whammy-title">${esc(a.title)}</h1>
    <p class="wh-sub">The nominees are…</p>
    <div class="wh-nominees">
      ${a.nominees.map((id, i) => { const p = playerOf(v, id); return `<div class="wh-nominee" style="--i:${i}">${face(p, 'big')}${tag(p)}</div>`; }).join('')}
    </div>`;
}

function revealHtml(v: RoomView) {
  const a = v.whammys!.awards[v.whammys!.index];
  const winners = (a.winners ?? []).map(id => playerOf(v, id)).filter(p => !!p);
  const names = winners.map(p => p!.name).join(' & ');
  return `<div class="wh-for">The WHAMMY for ${esc(a.title)} goes to</div>
    <div class="wh-winners" data-testid="whammy-winner">
      ${winners.map(p => `<div class="wh-winner"><div class="wh-spot"></div>${face(p, 'huge')}${tag(p)}</div>`).join('')}
    </div>
    <div class="wh-plaque ink-box"><b>${esc(a.title)}</b><span>${esc(names)} ${esc(a.line ?? '')}</span></div>`;
}

function doneHtml(v: RoomView) {
  const w = v.whammys!;
  const champ = w.awards[w.index];
  const winners = (champ.winners ?? []).map(id => playerOf(v, id)).filter(p => !!p);
  const trophies = GAMES.map((g, i) => `<img class="wh-trophy" style="--i:${i}" src="/art/trophies/${g.id}.webp" alt="" />`).join('');
  const list = w.awards.slice(0, -1).map(a => `<li><b>${esc(a.title)}</b> ${esc((a.winners ?? []).map(id => playerOf(v, id)?.name ?? '?').join(' & '))}</li>`).join('');
  return `<div class="wh-for">Player of the Night</div>
    <div class="wh-champ-row">
      <div class="wh-trophies">${trophies}</div>
      <div class="wh-winners" data-testid="whammy-champion">
        ${winners.map(p => `<div class="wh-winner"><div class="wh-spot"></div>${face(p, 'huge')}${tag(p)}</div>`).join('')}
      </div>
    </div>
    <div class="wh-plaque ink-box"><span>${esc(winners.map(p => p!.name).join(' & '))} ${esc(champ.line ?? '')}</span></div>
    ${list ? `<ol class="wh-list" data-testid="whammy-list">${list}</ol>` : ''}`;
}

/** The movie poster of the night, in a cinema frame. */
function posterHtml(v: RoomView, zamHtml: (cls: string, pose: Pose) => string, codeCorner: string) {
  return `<section class="smarty whammys wh-poster" data-testid="whammys-poster">
    <header class="sp-head">
      <div class="wh-logo"><img src="/art/logo.webp" alt="WHAMJAM" /><span>NOW SHOWING</span></div>
      ${codeCorner}
    </header>
    <div class="sp-body">
      ${zamHtml('sp-zam', 'excited')}
      <main class="sp-main wh-poster-main">
        <div class="wh-marquee">
          <div class="wh-bulbs"></div>
          <canvas class="wh-poster-canvas" data-testid="poster" width="1080" height="1440" aria-label="The movie poster of the night"></canvas>
        </div>
        <aside class="wh-poster-side ink-box">
          <b>Coming soon to a group chat near you</b>
          <span>Save it on your phone: tap <b>Save poster</b>.</span>
          <button class="wh-save" data-testid="tv-save-poster">⬇ Save poster</button>
          <span class="wh-feedback" data-testid="tv-feedback"></span>
          <p class="host-hint" data-testid="host-hint"></p>
        </aside>
      </main>
    </div>
  </section>`;
}

export function whammysEnter(v: RoomView, zam: Zam, sfx: Sfx) {
  const w = v.whammys!;
  if (w.poster) {
    const canvas = document.querySelector<HTMLCanvasElement>('.wh-poster-canvas');
    zam.attach('excited', false);
    if (canvas) {
      drawPoster(canvas, w.poster, v.players).then(() => {
        canvas.classList.add('drawn');
        canvas.dataset.drawn = '1';
      }).catch(e => console.warn(e));
      document.querySelector('.wh-save')?.addEventListener('click', () => savePoster(canvas));
    }
    sfx.fanfare();
    window.setTimeout(() => zam.say(pick([
      'Tonight... the movie! Save the poster on your phones, neighbors.',
      'Coming soon to a group chat near you!',
    ]), 'laugh', 2400), 1200);
    return;
  }
  const a = w.awards[w.index];
  zam.attach(w.revealed ? 'excited' : 'point', false);
  if (!w.revealed) {
    zam.say(a.id === 'champion' ? 'And now... the big one. Player of the Night goes to...' : `And the WHAMMY for ${a.title} goes to...`, 'point', 1600);
    // A little drumroll.
    for (let i = 0; i < 8; i++) sfx.play('tock', { delay: 0.6 + i * 0.16, gain: 0.5 + i * 0.06, vary: false });
    return;
  }
  sfx.fanfare();
  window.setTimeout(() => zam.say(pick(QUIPS[a.id] ?? ['Congratulations!']), 'laugh', 2200), 900);
}
