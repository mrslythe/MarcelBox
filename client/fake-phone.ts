// Fake Facts on the phone: write a lie, then pick the truth (not your own lie), then your points.
import { BLANK, LIE_MAX, type FakeMove } from '../shared/fake.ts';
import type { PlayerAction, RoomView } from '../shared/protocol.ts';
import { esc } from './common.ts';
import { phoneClock, tickPhoneTimer } from './smarty-phone.ts';

type Player = RoomView['players'][number];

let quitArmed = false;

const fact = (text: string) => `<p class="sp-prompt-ph ff-fact">${esc(text).split(BLANK).join('<span class="ff-blank-ph"></span>')}</p>`;

export function fakePhoneKey(v: RoomView, me: Player) {
  const f = v.fake!;
  return `${f.phase}:${f.round}:${f.me?.lie ?? ''}:${f.me?.pick ?? ''}`;
}

export function fakePhoneHtml(v: RoomView, me: Player, isHost: boolean): string {
  const f = v.fake!;
  const head = `<div class="sp-chip">ROUND ${f.round}/${f.totalRounds}${f.double ? ' · <b>DOUBLE POINTS</b>' : ''}</div>`;
  const next = isHost ? '<button class="big-btn" data-move="next">NEXT ▶</button>' : '';
  const quit = isHost ? '<button class="small-btn quit" data-move="quit">◀ Quit to games</button>' : '';
  const inRound = f.cast.includes(me.id);
  const aboutMe = f.subject === me.id;
  const benched = !inRound && !me.audience
    ? aboutMe
      ? `<section class="panel center sp-phone" data-testid="about-me">${head}<h2>This one's about you!</h2><p class="sub">Sit back and watch them lie about you.</p>${next}${quit}</section>`
      : `<section class="panel center sp-phone">${head}<h2>You're in the next round!</h2><p class="sub">Watch the TV.</p>${next}${quit}</section>`
    : '';

  switch (f.phase) {
    case 'intro':
      if (benched) return benched;
      return `<section class="panel center sp-phone">${head}${fact(f.fact)}
        <p class="sub">${me.audience ? 'You\'re in the audience: you\'ll pick the truth too.' : 'Get ready to lie.'}</p>
        ${next}${quit}</section>`;

    case 'write':
      if (benched) return benched;
      if (me.audience) {
        return `<section class="panel center sp-phone">${head}${fact(f.fact)}
          <p class="sub">The players are writing lies. Get ready to spot the truth.</p></section>`;
      }
      if (f.me?.lie) {
        return `<section class="panel center sp-phone" data-testid="lie-printed">${head}
          <div class="got-big">PRINTED!</div>
          <p class="sub">Your lie: <b>${esc(f.me.lie)}</b></p>
          <p class="sub sp-waiting"></p>
        </section>`;
      }
      return `<section class="panel sp-phone">${head}${fact(f.fact)}
        <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
        <form class="answer-form" autocomplete="off">
          <input name="lie" maxlength="${LIE_MAX}" placeholder="A believable fake answer…" enterkeyhint="send" autocapitalize="words" required />
          <button class="big-btn go" type="submit" data-move="lie">PRINT IT</button>
        </form>
        <p class="sub small">Fill the blank with a lie good enough to fool your friends.</p>
      </section>`;

    case 'pick': {
      if (benched) return benched;
      if (f.me?.pick) {
        const c = f.choices.find(x => x.id === f.me!.pick);
        return `<section class="panel center sp-phone" data-testid="picked">${head}
          <div class="got-big">PICKED!</div>
          <p class="sub">You believe <b>${esc(c?.text ?? '…')}</b></p>
          <p class="sub sp-waiting"></p>
        </section>`;
      }
      return `<section class="panel sp-phone">${head}${fact(f.fact)}
        <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
        <h2>Which one is TRUE?</h2>
        <div class="ff-choices">${f.choices.map((c, i) => {
          const mine = c.id === f.me?.choice;
          return `<button class="ff-choice ${mine ? 'mine' : ''}" data-move="pick" data-choice="${c.id}" ${mine ? 'disabled' : ''}>
            <span>${i + 1}</span>${esc(c.text)}${mine ? '<small>YOUR LIE</small>' : ''}</button>`;
        }).join('')}</div>
      </section>`;
    }

    case 'reveal':
      return `<section class="panel center sp-phone">${head}<h2>Eyes on the TV!</h2>
        <p class="sub">Checking the facts…</p>${next}</section>`;

    case 'scores':
      return `<section class="panel center sp-phone">${head}
        <div class="my-result"></div>
        <p class="sub">Total: <b class="my-total"></b></p>
        ${next}${quit}</section>`;

    case 'final':
      return `<section class="panel center sp-phone">
        <h2>Stop the presses!</h2>
        <div class="my-place"></div>
        ${isHost
          ? `<button class="big-btn go" data-move="again">PLAY AGAIN</button>
             <button class="small-btn" data-move="back">◀ Back to games</button>`
          : '<p class="sub">The host picks what\'s next.</p>'}
      </section>`;
  }
}

export function fakePhoneUpdate(app: HTMLElement, v: RoomView, me: Player) {
  const f = v.fake!;
  phoneClock.sync(f.serverNow);
  tickPhoneTimer(app, v);

  const waiting = app.querySelector('.sp-waiting');
  if (waiting) {
    const left = f.cast.filter(id => v.players.find(p => p.id === id)?.connected && !f.submitted.includes(id)).length;
    waiting.textContent = f.phase === 'pick' && me.audience ? 'The crowd has spoken (you).' : left ? `Waiting on ${left} more…` : 'Everyone is in!';
  }
  const res = app.querySelector('.my-result');
  if (res && !me.audience && f.cast.includes(me.id)) {
    const pts = f.roundGain[me.id] ?? 0;
    const truth = f.results.find(r => r.truth);
    const foundIt = truth?.pickers.includes(me.id);
    const mine = [...f.results, ...f.duds].find(r => r.authors.includes(me.id));
    const fooled = mine ? mine.pickers.length : 0;
    const crowd = mine?.crowd ?? 0;
    const who = [fooled && `${fooled} ${fooled === 1 ? 'player' : 'players'}`, crowd && `${crowd} in the crowd`].filter(Boolean).join(' + ');
    const line = [foundIt ? 'You spotted the truth.' : 'You got fooled.',
      mine ? (who ? `Your lie fooled ${who}.` : 'Nobody bought your lie.') : ''].join(' ');
    res.innerHTML = `<div class="res ${pts ? 'good' : 'bad'}">${pts ? '+' + pts : '0'}</div><p class="sub">${line}</p>`;
  }
  const total = app.querySelector('.my-total');
  if (total) total.textContent = String(f.scores[me.id] ?? 0);
  const place = app.querySelector('.my-place');
  if (place && !me.audience) {
    const mine = f.scores[me.id] ?? 0;
    const rank = 1 + v.players.filter(p => !p.audience && (f.scores[p.id] ?? 0) > mine).length;
    place.innerHTML = `<div class="res ${rank === 1 ? 'good' : ''}">#${rank}</div><p class="sub">${mine} points${rank === 1 ? ' · FRONT PAGE!' : ''}</p>`;
  }
}

export function fakePhoneWire(app: HTMLElement, act: (a: PlayerAction) => void) {
  const game = (move: FakeMove) => act({ type: 'game', move });
  quitArmed = false;

  const form = app.querySelector<HTMLFormElement>('.answer-form');
  const input = form?.querySelector<HTMLInputElement>('input');
  if (form && input) {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const text = input.value.trim();
      if (text) game({ type: 'lie', text });
    });
  }

  app.querySelectorAll<HTMLButtonElement>('button[data-move]').forEach(btn => {
    const m = btn.dataset.move!;
    if (m === 'lie') return; // the form handles it
    btn.addEventListener('click', () => {
      if (m === 'pick') game({ type: 'pick', choice: btn.dataset.choice! });
      else if (m === 'quit') {
        if (!quitArmed) { quitArmed = true; btn.textContent = 'Tap again to quit'; return; }
        act({ type: 'back' });
      } else if (m === 'back') act({ type: 'back' });
      else game({ type: m as 'next' | 'again' });
    });
  });
}
