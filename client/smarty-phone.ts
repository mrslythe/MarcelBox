// Smarty Pants on the phone: answer box, "Got it!", audience bets, host Next / Play again.
import type { PlayerAction, RoomView } from '../shared/protocol.ts';
import { SMARTY_ANSWER_MAX, type SmartyMove } from '../shared/smarty.ts';
import { Clock, avatarSvg, esc } from './common.ts';

type Player = RoomView['players'][number];
export const phoneClock = new Clock();

let myAnswer = '';
let myBet = '';
let quitArmed = false;

/** The phone redraws when this changes (so typing isn't wiped by other players' updates). */
export function smartyPhoneKey(v: RoomView, me: Player) {
  const s = v.smarty!;
  const answered = s.submitted.includes(me.id);
  return `${s.phase}:${s.round}:${answered}`;
}

export function smartyPhoneHtml(v: RoomView, me: Player, isHost: boolean): string {
  const s = v.smarty!;
  const answered = s.submitted.includes(me.id);
  const head = `<div class="sp-chip">ROUND ${s.round}/${s.totalRounds}${s.double ? ' · <b>DOUBLE POINTS</b>' : ''}</div>`;
  const quit = isHost ? '<button class="small-btn quit" data-move="quit">◀ Quit to games</button>' : '';
  const next = isHost ? '<button class="big-btn" data-move="next">NEXT ▶</button>' : '';
  if (s.phase === 'intro') { myAnswer = ''; myBet = ''; }

  switch (s.phase) {
    case 'intro':
      return `<section class="panel center sp-phone">${head}
        <p class="sp-prompt-ph">${esc(s.prompt)}</p>
        <p class="sub">Get ready to type the answer <b>nobody else</b> will think of.</p>
        ${next}${quit}</section>`;

    case 'answer':
      if (me.audience) {
        const seated = v.players.filter(p => !p.audience);
        return `<section class="panel sp-phone">${head}
          <p class="sp-prompt-ph">${esc(s.prompt)}</p>
          <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
          <h2>Who will score the most?</h2>
          <div class="bet-list">${seated.map(p => `<button class="bet-btn ${myBet === p.id ? 'selected' : ''}" data-move="bet" data-target="${p.id}" style="--pc:${p.color}">
            <span class="bet-face">${avatarSvg(p.color, p.face, p.marks)}</span>${esc(p.name)}</button>`).join('')}</div>
        </section>`;
      }
      if (answered) {
        return `<section class="panel center sp-phone" data-testid="got-it">${head}
          <div class="got-big">GOT IT!</div>
          <p class="sub">You said <b>${esc(myAnswer || '…')}</b></p>
          <p class="sub sp-waiting"></p>
        </section>`;
      }
      return `<section class="panel sp-phone">${head}
        <p class="sp-prompt-ph">${esc(s.prompt)}</p>
        <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
        <form class="answer-form" autocomplete="off">
          <input name="answer" maxlength="${SMARTY_ANSWER_MAX}" placeholder="Least known answer…" enterkeyhint="send" autocapitalize="words" required />
          <button class="big-btn go" type="submit" data-move="submit">SEND</button>
        </form>
        <p class="sub small">One answer. Spelling can be a little off.</p>
      </section>`;

    case 'reveal':
      return `<section class="panel center sp-phone">${head}
        <h2>Eyes on the TV!</h2>
        <div class="my-result"></div>
      </section>`;

    case 'board':
    case 'scores': {
      return `<section class="panel center sp-phone">${head}
        <div class="my-result"></div>
        <p class="sub">Total: <b class="my-total"></b></p>
        ${next}${quit}</section>`;
    }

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

/** Live bits that don't need a redraw. */
export function smartyPhoneUpdate(app: HTMLElement, v: RoomView, me: Player) {
  const s = v.smarty!;
  phoneClock.sync(s.serverNow);
  tickPhoneTimer(app, v);

  const waiting = app.querySelector('.sp-waiting');
  if (waiting) {
    const left = v.players.filter(p => !p.audience && p.connected && !s.submitted.includes(p.id)).length;
    waiting.textContent = left ? `Waiting on ${left} more…` : 'Everyone is in!';
  }

  const mine = s.results.find(r => r.playerId === me.id);
  const res = app.querySelector('.my-result');
  if (res) {
    res.innerHTML = !mine ? ''
      : !mine.text ? '<div class="res bad">No answer</div>'
      : mine.item === null ? '<div class="res bad">Not on the list</div>'
      : `<div class="res good">+${mine.points}</div>${mine.split > 1 ? `<p class="sub">Shared with ${mine.split - 1} other${mine.split > 2 ? 's' : ''}</p>` : ''}`;
  }
  const total = app.querySelector('.my-total');
  if (total) total.textContent = String(s.scores[me.id] ?? 0);

  const place = app.querySelector('.my-place');
  if (place && !me.audience) {
    const mineTotal = s.scores[me.id] ?? 0;
    const rank = 1 + v.players.filter(p => !p.audience && (s.scores[p.id] ?? 0) > mineTotal).length;
    place.innerHTML = `<div class="res ${rank === 1 ? 'good' : ''}">#${rank}</div><p class="sub">${mineTotal} points${rank === 1 ? ' · SMARTIEST PANTS!' : ''}</p>`;
  }
}

export function tickPhoneTimer(app: HTMLElement, v: RoomView | undefined) {
  const el = app.querySelector('.sp-secs');
  const g = v?.smarty ?? v?.meld ?? v?.odd ?? v?.fake;
  if (!el || !g || v?.paused || !['answer', 'clue', 'vote', 'guess', 'write', 'pick'].includes(g.phase)) return;
  const secs = phoneClock.secondsLeft(g.deadline);
  el.textContent = String(secs ?? '');
  el.parentElement?.classList.toggle('urgent', (secs ?? 99) <= 5);
}

/** Hook up the buttons and the answer box. */
export function smartyPhoneWire(app: HTMLElement, act: (a: PlayerAction) => void) {
  const game = (move: SmartyMove) => act({ type: 'game', move });
  quitArmed = false;

  const form = app.querySelector<HTMLFormElement>('.answer-form');
  const input = form?.querySelector<HTMLInputElement>('input');
  if (form && input) {
    input.focus();
    form.addEventListener('submit', e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      myAnswer = text.toUpperCase();
      game({ type: 'submit', text });
    });
  }

  app.querySelectorAll<HTMLButtonElement>('button[data-move]').forEach(btn => {
    if (btn.dataset.move === 'submit') return; // the answer form handles SEND
    btn.addEventListener('click', () => {
      const m = btn.dataset.move!;
      if (m === 'bet') {
        myBet = btn.dataset.target!;
        app.querySelectorAll('.bet-btn').forEach(b => b.classList.toggle('selected', b === btn));
        game({ type: 'bet', target: myBet });
      } else if (m === 'quit') {
        // Two taps, so nobody quits by accident.
        if (!quitArmed) { quitArmed = true; btn.textContent = 'Tap again to quit'; return; }
        act({ type: 'back' });
      } else if (m === 'back') act({ type: 'back' });
      else game({ type: m as 'next' | 'again' });
    });
  });
}
