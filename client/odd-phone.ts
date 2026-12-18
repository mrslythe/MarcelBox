// Odd One Out on the phone: your secret case file (tap to peek), your clue, your vote,
// and, if you're the faker and got caught, one guess at the word.
import { CLUE_MAX, type OddMove } from '../shared/odd.ts';
import type { PlayerAction, RoomView } from '../shared/protocol.ts';
import { avatarSvg, esc } from './common.ts';
import { phoneClock, tickPhoneTimer } from './smarty-phone.ts';

type Player = RoomView['players'][number];

let peekRound = ''; // the case file stays open across redraws once you peeked
let myVote: { round: string; target: string } | null = null;
let myClue = '';
let quitArmed = false;

const roundId = (v: RoomView) => `${v.odd!.round}:${v.odd!.totalRounds}:${v.odd!.category}`;
const voted = (v: RoomView, me: Player) =>
  v.odd!.phase === 'vote' && (v.odd!.submitted.includes(me.id) || myVote?.round === roundId(v));

export function oddPhoneKey(v: RoomView, me: Player) {
  const o = v.odd!;
  return `${o.phase}:${o.round}:${o.submitted.includes(me.id)}:${voted(v, me)}:${o.me ? (o.me.faker ? 'f' : 'w') : '-'}`;
}

/** The secret card. Same size and cover for everyone, so a glance at a neighbour's phone tells you nothing. */
function caseFile(v: RoomView) {
  const o = v.odd!;
  const open = peekRound === roundId(v);
  const inside = o.me?.faker
    ? `<div class="oo-secret faker" data-testid="odd-secret"><small>YOU ARE THE</small><b>FAKER</b>
         <p>Category: <b>${esc(o.category)}</b><br>Nobody knows. Blend in.</p></div>`
    : `<div class="oo-secret" data-testid="odd-secret"><small>THE SECRET WORD</small><b>${esc(o.me?.word ?? '')}</b>
         <p>Category: <b>${esc(o.category)}</b><br>One of you doesn't know it.</p></div>`;
  return `<button class="oo-file ${open ? 'open' : ''}" data-move="peek" type="button">
    <div class="oo-cover"><b>CASE FILE</b><small>TAP TO PEEK · keep it secret</small></div>
    ${inside}
  </button>`;
}

export function oddPhoneHtml(v: RoomView, me: Player, isHost: boolean): string {
  const o = v.odd!;
  const head = `<div class="sp-chip">CASE ${o.round}/${o.totalRounds}${o.double ? ' · <b>DOUBLE POINTS</b>' : ''}</div>`;
  const next = isHost ? '<button class="big-btn" data-move="next">NEXT ▶</button>' : '';
  const quit = isHost ? '<button class="small-btn quit" data-move="quit">◀ Quit to games</button>' : '';
  const inCase = o.cast.includes(me.id);
  if (o.phase === 'intro') { myClue = ''; myVote = null; }
  const benched = !inCase && !me.audience
    ? `<section class="panel center sp-phone">${head}<h2>You're in the next case!</h2><p class="sub">Watch the TV.</p>${next}${quit}</section>`
    : '';

  switch (o.phase) {
    case 'intro':
      if (benched) return benched;
      return `<section class="panel center sp-phone">${head}
        ${caseFile(v)}
        <p class="sub">${me.audience ? 'You\'re in the audience: you know the word, and you vote too.' : 'Get ready to write a clue.'}</p>
        ${next}${quit}</section>`;

    case 'clue':
      if (benched) return benched;
      if (me.audience) {
        return `<section class="panel center sp-phone">${head}${caseFile(v)}
          <p class="sub">The suspects are writing clues. Who looks nervous?</p></section>`;
      }
      if (o.submitted.includes(me.id)) {
        return `<section class="panel center sp-phone" data-testid="clue-filed">${head}
          <div class="got-big">CLUE FILED</div>
          <p class="sub">You wrote <b>${esc(myClue || '…')}</b></p>
          <p class="sub sp-waiting"></p>
        </section>`;
      }
      return `<section class="panel sp-phone">${head}
        ${caseFile(v)}
        <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
        <form class="answer-form" autocomplete="off">
          <input name="clue" maxlength="${CLUE_MAX}" placeholder="Your clue…" enterkeyhint="send" autocapitalize="words" required />
          <button class="big-btn go" type="submit" data-move="clue">SEND</button>
        </form>
        <p class="sub small">${o.me?.faker ? 'Fake it. Make it fit the category.' : 'One word is best. Don\'t say the word!'}</p>
      </section>`;

    case 'evidence':
      return `<section class="panel center sp-phone">${head}
        <h2>Eyes on the TV!</h2><p class="sub">Who sounds fishy?</p>${next}</section>`;

    case 'vote': {
      if (benched) return benched;
      if (voted(v, me)) {
        const target = v.players.find(p => p.id === (myVote?.target ?? ''));
        return `<section class="panel center sp-phone" data-testid="voted">${head}
          <div class="got-big">VOTE LOCKED</div>
          ${target ? `<p class="sub">You accused <b>${esc(target.name)}</b></p>` : ''}
          <p class="sub sp-waiting"></p>
        </section>`;
      }
      const suspects = o.cast.filter(id => id !== me.id).map(id => v.players.find(p => p.id === id)).filter(Boolean) as Player[];
      return `<section class="panel sp-phone">${head}
        <h2>Who's the faker?</h2>
        <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
        <div class="bet-list oo-suspects">${suspects.map(p => {
          const clue = o.clues.find(c => c.playerId === p.id)?.text;
          return `<button class="bet-btn" data-move="vote" data-target="${p.id}" style="--pc:${p.color}">
            <span class="bet-face">${avatarSvg(p.color, p.face, p.marks)}</span>${esc(p.name)}<small>${clue ? esc(clue) : 'no clue'}</small></button>`;
        }).join('')}</div>
        ${o.me?.faker ? '<p class="sub small">Vote like you\'re innocent.</p>' : ''}
      </section>`;
    }

    case 'verdict':
      return `<section class="panel center sp-phone">${head}<h2>Eyes on the TV!</h2>
        <p class="sub">The jury has decided…</p>${next}</section>`;

    case 'guess': {
      if (o.fakerId === me.id) {
        return `<section class="panel sp-phone">${head}
          <h2>Busted!</h2>
          <p class="sub">Guess the secret word to steal points back. Category: <b>${esc(o.category)}</b></p>
          <div class="sp-timer-ph"><span class="sp-secs"></span>s</div>
          <form class="answer-form" autocomplete="off">
            <input name="guess" maxlength="40" placeholder="The secret word is…" enterkeyhint="send" autocapitalize="words" required />
            <button class="big-btn go" type="submit" data-move="guess">GUESS</button>
          </form>
          ${next}
        </section>`;
      }
      const f = v.players.find(p => p.id === o.fakerId);
      return `<section class="panel center sp-phone">${head}
        <h2>${esc(f?.name ?? 'The faker')} is guessing the word…</h2><p class="sub">Don't help them!</p>${next}</section>`;
    }

    case 'reveal':
      return `<section class="panel center sp-phone">${head}
        <h2>Eyes on the TV!</h2>
        <div class="my-result"></div>
        ${next}</section>`;

    case 'scores':
      return `<section class="panel center sp-phone">${head}
        <div class="my-result"></div>
        <p class="sub">Total: <b class="my-total"></b></p>
        ${next}${quit}</section>`;

    case 'final':
      return `<section class="panel center sp-phone">
        <h2>Case closed!</h2>
        <div class="my-place"></div>
        ${isHost
          ? `<button class="big-btn go" data-move="again">PLAY AGAIN</button>
             <button class="small-btn" data-move="back">◀ Back to games</button>`
          : '<p class="sub">The host picks what\'s next.</p>'}
      </section>`;
  }
}

export function oddPhoneUpdate(app: HTMLElement, v: RoomView, me: Player) {
  const o = v.odd!;
  phoneClock.sync(o.serverNow);
  tickPhoneTimer(app, v);

  const waiting = app.querySelector('.sp-waiting');
  if (waiting) {
    const left = o.cast.filter(id => v.players.find(p => p.id === id)?.connected && !o.submitted.includes(id)).length;
    waiting.textContent = left ? `Waiting on ${left} more…` : 'Everyone is in!';
  }
  const res = app.querySelector('.my-result');
  if (res && !me.audience && o.cast.includes(me.id)) {
    const pts = o.roundGain[me.id] ?? 0;
    const line = o.fakerId === me.id
      ? (!o.caught ? 'You got away with it!' : o.guessRight ? 'Caught, but you stole the word!' : 'Caught red-handed.')
      : o.votes[me.id] === o.fakerId ? 'You caught the faker!' : 'The faker fooled you.';
    res.innerHTML = `<div class="res ${pts ? 'good' : 'bad'}">${pts ? '+' + pts : '0'}</div><p class="sub">${line}</p>`;
  }
  const total = app.querySelector('.my-total');
  if (total) total.textContent = String(o.scores[me.id] ?? 0);
  const place = app.querySelector('.my-place');
  if (place && !me.audience) {
    const mine = o.scores[me.id] ?? 0;
    const rank = 1 + v.players.filter(p => !p.audience && (o.scores[p.id] ?? 0) > mine).length;
    place.innerHTML = `<div class="res ${rank === 1 ? 'good' : ''}">#${rank}</div><p class="sub">${mine} points${rank === 1 ? ' · TOP DETECTIVE!' : ''}</p>`;
  }
}

export function oddPhoneWire(app: HTMLElement, v: RoomView, me: Player, act: (a: PlayerAction) => void) {
  const game = (move: OddMove) => act({ type: 'game', move });
  quitArmed = false;

  const form = app.querySelector<HTMLFormElement>('.answer-form');
  const input = form?.querySelector<HTMLInputElement>('input');
  if (form && input) {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      if (input.name === 'guess') game({ type: 'guess', text });
      else { myClue = text.toUpperCase(); game({ type: 'clue', text }); }
    });
  }

  app.querySelectorAll<HTMLButtonElement>('button[data-move]').forEach(btn => {
    const m = btn.dataset.move!;
    if (m === 'clue' || m === 'guess') return; // the form handles these
    btn.addEventListener('click', () => {
      if (m === 'peek') {
        const open = !btn.classList.contains('open');
        btn.classList.toggle('open', open);
        peekRound = open ? roundId(v) : '';
      } else if (m === 'vote') {
        myVote = { round: roundId(v), target: btn.dataset.target! };
        game({ type: 'vote', target: btn.dataset.target! });
      } else if (m === 'quit') {
        if (!quitArmed) { quitArmed = true; btn.textContent = 'Tap again to quit'; return; }
        act({ type: 'back' });
      } else if (m === 'back') act({ type: 'back' });
      else game({ type: m as 'next' | 'again' });
    });
  });
}
