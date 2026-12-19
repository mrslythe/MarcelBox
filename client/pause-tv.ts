// The PAUSED card on the TV: on top of the game, so the screen underneath stays as it was.
import type { RoomView } from '../shared/protocol.ts';
import { esc, type Sfx } from './common.ts';

let shown = false;

export function pauseUpdate(v: RoomView, sfx: Sfx) {
  const on = v.paused;
  if (on === shown) return;
  shown = on;
  let el = document.getElementById('pause-layer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pause-layer';
    document.body.append(el);
    window.dispatchEvent(new Event('resize')); // pick up the TV's scale
  }
  sfx.hush(on);
  if (!on) {
    sfx.play('whoosh', { gain: 0.6 });
    el.className = 'pause-out';
    window.setTimeout(() => { if (!shown) { el!.innerHTML = ''; el!.className = ''; } }, 400);
    return;
  }
  const host = v.players.find(p => p.id === v.hostId)?.name ?? 'The host';
  sfx.play('boop');
  el.className = 'on';
  el.innerHTML = `<div class="pause-card" data-testid="tv-paused">
    <img class="pause-zam" src="/art/zam/think.webp" alt="" />
    <div class="pause-words">
      <h1>PAUSED</h1>
      <p>Grab a snack. The clock is stopped.</p>
      <p class="pause-host"><b>${esc(host)}</b> taps <b>▶ RESUME</b> to carry on</p>
    </div>
  </div>`;
}
