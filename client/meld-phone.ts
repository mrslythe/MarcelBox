// Mind Meld on the phone: a big slider + LOCK IN (audience too), then your points.
import type { MeldMove } from '../shared/meld.ts';
import type { PlayerAction, RoomView } from '../shared/protocol.ts';
import { esc } from './common.ts';
import { phoneClock, tickPhoneTimer } from './smarty-phone.ts';

type Player = RoomView['players'][number];

let lockedRound = ''; // audience locks aren't listed by name, so remember our own
let quitArmed = false;

const roundId = (v: RoomView) => `${v.meld!.round}:${v.meld!.totalRounds}:${v.meld!.left}:${v.meld!.clue}`;
const locked = (v: RoomView, me: Player) => v.meld!.submitted.includes(me.id) || lockedRound === roundId(v);

export function meldPhoneKey(v: RoomView, me: Player) {
  const m = v.meld!;
  return `${m.phase}:${m.round}:${locked(v, me)}`;
}

export function meldPhoneHtml(v: RoomView, me: Player, isHost: boolean): string {
  const m = v.meld!;
  const head = `<div class="sp-chip">ROUND ${m.round}/${m.totalRounds}${m.double ? ' · <b>DOUBLE POINTS</b>' : ''}</div>`;
  const ends = `<div class="mm-ends-ph"><span>◀ ${esc(m.left)}</span><span>${esc(m.right)} ▶</span></div>`;
  const next = isHost ? '<button class="big-btn" data-move="next">NEXT ▶</button>' : '';
  const quit = isHost ? '<button class="small-btn quit" data-move="quit">◀ Quit to games</button>' : '';

  switch (m.phase) {
    case 'intro':
      return `<section class="panel center sp-phone">${head}
        <p class="sp-prompt-ph">${esc(m.clue)}</p>${ends}
        <p class="sub">Where will <b>the group</b> put it?</p>
        ${next}${quit}</section>`;

    case 'answer':
      if (locked(v, me)) {
        return `<section class="panel center sp-phone" data-testid="locked-in">${head}
          <div class="got-big">LOCKED IN!</div>
          <p class="sub sp-waiting"></p>
        </section>`;
      }
      return `<section class="panel sp-phone">${head}
        <p class="sp-prompt-ph">${esc(m.clue)}</p>
        <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
        <div class="mm-slider">
          ${ends}
          <input type="range" min="0" max="100" step="1" value="50" aria-label="${esc(m.left)} to ${esc(m.right)}" />
          <div class="mm-ticks"><i></i><i></i><i></i><i></i><i></i></div>
        </div>
        <button class="big-btn go" data-move="lock">LOCK IN</button>
        <p class="sub small">${me.audience ? 'You are in the audience: your slide nudges the group.' : 'Get close to everyone else, not to the truth.'}</p>
      </section>`;

    case 'reveal':
      return `<section class="panel center sp-phone">${head}
        <h2>Eyes on the TV!</h2>
        <div class="my-result delayed"></div>
        ${next}</section>`;

    case 'scores':
      return `<section class="panel center sp-phone">${head}
        <div class="my-result"></div>
        <p class="sub">Total: <b class="my-total"></b></p>
        ${next}${quit}</section>`;

    case 'final':
      return `<section class="panel center sp-phone">
        <h2>Game over!</h2>
        <div class="my-place"></div>
        ${isHost
          ? `<button class="big-btn go" data-move="again">PLAY AGAIN</button>
             <button class="small-btn" data-move="back">◀ Back to games</button>`
          : '<p class="sub">The host picks what\'s next.</p>'}
      </section>`;
  }
}

export function meldPhoneUpdate(app: HTMLElement, v: RoomView, me: Player) {
  const m = v.meld!;
  phoneClock.sync(m.serverNow);
  tickPhoneTimer(app, v);

  const waiting = app.querySelector('.sp-waiting');
  if (waiting) {
    const left = v.players.filter(p => !p.audience && p.connected && !m.submitted.includes(p.id)).length;
    waiting.textContent = left ? `Waiting on ${left} more…` : 'Everyone is in!';
  }
  const res = app.querySelector('.my-result');
  if (res && !me.audience) {
    const mine = m.results.find(r => r.playerId === me.id);
    res.innerHTML = !mine ? '<div class="res bad">No answer</div>'
      : `<div class="res ${mine.points ? 'good' : 'bad'}">${mine.points ? '+' + mine.points : '0'}</div>
         <p class="sub">${mine.distance} away from the group${m.meld ? ' · MIND MELD!' : ''}</p>`;
  }
  const total = app.querySelector('.my-total');
  if (total) total.textContent = String(m.scores[me.id] ?? 0);
  const place = app.querySelector('.my-place');
  if (place && !me.audience) {
    const mine = m.scores[me.id] ?? 0;
    const rank = 1 + v.players.filter(p => !p.audience && (m.scores[p.id] ?? 0) > mine).length;
    place.innerHTML = `<div class="res ${rank === 1 ? 'good' : ''}">#${rank}</div><p class="sub">${mine} points${rank === 1 ? ' · MIND READER!' : ''}</p>`;
  }
}

export function meldPhoneWire(app: HTMLElement, v: RoomView, me: Player, act: (a: PlayerAction) => void) {
  const game = (move: MeldMove) => act({ type: 'game', move });
  quitArmed = false;
  app.querySelectorAll<HTMLButtonElement>('button[data-move]').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.move!;
      if (m === 'lock') {
        const slider = app.querySelector<HTMLInputElement>('.mm-slider input');
        if (!slider) return;
        if (me.audience) lockedRound = roundId(v);
        game({ type: 'lock', pos: Number(slider.value) });
      } else if (m === 'quit') {
        if (!quitArmed) { quitArmed = true; btn.textContent = 'Tap again to quit'; return; }
        act({ type: 'back' });
      } else if (m === 'back') act({ type: 'back' });
      else game({ type: m as 'next' | 'again' });
    });
  });
}
