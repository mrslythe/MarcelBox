// The pirate broadcast on the TV: static, then Evil Zam takes over the screen for one round. It lives
// in its own layer above the game, so the game screens underneath redraw as usual.
import type { RoomView } from '../shared/protocol.ts';
import { esc, type Sfx } from './common.ts';
import type { Zam } from './mascot.ts';

const ART = { taunt: '/art/evil/taunt.webp', laugh: '/art/evil/laugh.webp', chased: '/art/evil/chased.webp' };
for (const src of Object.values(ART)) new Image().src = src; // ready before he bursts in

let shown = '';
let timers: number[] = [];
const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

function layer(): HTMLElement {
  let el = document.getElementById('pirate-layer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pirate-layer';
    document.body.append(el);
    window.dispatchEvent(new Event('resize')); // pick up the TV's scale
  }
  return el;
}

const nameOf = (v: RoomView, id: string) => v.players.find(p => p.id === id)?.name ?? 'Someone';

/** Call on every view: draws, changes or clears the pirate layer when the hijack moves on. */
export function pirateUpdate(v: RoomView, zam: Zam, sfx: Sfx, burst: (ms: number) => void) {
  const p = v.pirate;
  const key = p ? `${p.round}:${p.stage}:${p.leader}` : '';
  if (key === shown) return;
  const was = shown;
  shown = key;
  timers.forEach(t => window.clearTimeout(t));
  timers = [];
  const el = layer();
  if (!p) {
    // Mr. Zam has his channel back.
    if (was) { el.classList.add('pirate-out'); later(600, () => { el.innerHTML = ''; el.className = ''; }); }
    return;
  }
  el.className = `stage-${p.stage}`; // not pirate-*: those name the boxes inside
  const leader = esc(nameOf(v, p.leader));

  if (p.stage === 'intro') {
    el.innerHTML = `<div class="pirate-takeover" data-testid="pirate-intro">
      <div class="pirate-card"></div>
      <div class="pirate-static"></div>
      <img class="pirate-evil pirate-enter" src="${ART.taunt}" alt="Evil Zam" />
      <div class="pirate-say">
        <b>THIS CHANNEL IS MINE NOW!</b>
        <span>Win this round and you <em>steal points</em> from <strong data-testid="pirate-leader">${leader}</strong>!</span>
      </div>
    </div>`;
    burst(900);
    sfx.staticNoise(1.1);
    later(900, () => sfx.buzzer());
    return;
  }

  if (p.stage === 'round') {
    el.innerHTML = `<div class="pirate-badge" data-testid="pirate-badge">😈 PIRATE ROUND · win it to rob <b>${leader}</b></div>
      <img class="pirate-peek" src="${ART.taunt}" alt="" />`;
    return;
  }

  // The result: he gloats, then Mr. Zam chases him off.
  const r = p.result!;
  const line = r.outcome === 'stolen'
    ? r.thieves.map(t => `<b>${esc(nameOf(v, t.id))}</b> stole <b class="pirate-pts">${t.amount}</b> points from <b>${leader}</b>!`).join('<br>')
    : r.outcome === 'leader-won' ? `<b>${leader}</b> won it anyway. Nothing to steal!` : 'Nobody won it. Nothing to steal!';
  el.innerHTML = `<div class="pirate-result" data-testid="pirate-result">
      <img class="pirate-evil-small" src="${r.outcome === 'stolen' ? ART.laugh : ART.taunt}" alt="Evil Zam" />
      <div class="pirate-result-text"><small>😈 PIRATE BROADCAST</small><span>${line}</span></div>
    </div>`;
  burst(300);
  if (r.outcome === 'stolen') sfx.buzzer(); else sfx.boop();
  later(2600, () => {
    const img = el.querySelector<HTMLImageElement>('.pirate-evil-small');
    if (!img) return;
    img.src = ART.chased;
    img.classList.add('pirate-run');
    sfx.whoosh();
    zam.say(r.outcome === 'stolen' ? 'Get OFF my channel! ...Sorry about that, neighbors.' : 'Ha! Off you go. Back to the show, neighbors!', 'shocked', 1800);
  });
}
