// Phone controller: join → lobby (host steers the picker) → overview (host starts) → playing (Smarty Pants, Mind Meld, Odd One Out, Fake Facts).
import { io } from 'socket.io-client';
import { GAMES, gameById } from '../shared/games.ts';
import { ABOUT_MAX } from '../shared/about.ts';
import { FEEDBACK_TEXT_MAX } from '../shared/feedback.ts';
import { NAME_MAX, type ActionReply, type JoinReply, type PlayerAction, type RoomView } from '../shared/protocol.ts';
import { avatarSvg, esc, installBoil, newMarks, reportErrors, setBodyGame } from './common.ts';
import { MARK_INFO, type Marks } from '../shared/marks.ts';
import { drawPoster, savePoster } from './poster.ts';
import { meldPhoneHtml, meldPhoneKey, meldPhoneUpdate, meldPhoneWire } from './meld-phone.ts';
import { oddPhoneHtml, oddPhoneKey, oddPhoneUpdate, oddPhoneWire } from './odd-phone.ts';
import { fakePhoneHtml, fakePhoneKey, fakePhoneUpdate, fakePhoneWire } from './fake-phone.ts';
import { careDebug, installPhoneCare, isMyTurn, restoreDraft, saveDraft, tapTick, vibrate } from './phone-care.ts';
import { phoneClock, smartyPhoneHtml, smartyPhoneKey, smartyPhoneUpdate, smartyPhoneWire, tickPhoneTimer } from './smarty-phone.ts';

const app = document.getElementById('app')!;
const conn = document.getElementById('conn')!;
const toastEl = document.getElementById('toast')!;
installBoil();

const params = new URLSearchParams(location.search);
let code = (params.get('code') ?? localStorage.getItem('whamjam:last-code') ?? '').toUpperCase();
let me: { playerId: string; token: string } | undefined;
let view: RoomView | undefined;
let shown = '';
let busy = false;

const tokenKey = (c: string) => `whamjam:token:${c}`;
const socket = io();
reportErrors(socket, 'phone');

// Screen awake, haptics, keyboard, orientation. After the phone was locked or in the background the
// old connection may be dead without knowing it yet, so start a fresh one (the token gets the seat back).
installPhoneCare({
  onWake(awayMs) {
    if (!socket.connected) socket.connect();
    else if (awayMs > 4000) { socket.disconnect(); socket.connect(); }
  },
});
(window as unknown as { whamjamPhone: () => unknown }).whamjamPhone = () => ({ ...careDebug(), socketId: socket.id, connected: socket.connected });
let myTurn = false;
let nudged = '';
app.addEventListener('input', e => {
  if (e.target instanceof HTMLInputElement && shown !== 'join') saveDraft(shown, e.target);
});

// ---------- connection + reconnect ----------
socket.on('connect', () => {
  conn.classList.add('hidden');
  const token = code ? localStorage.getItem(tokenKey(code)) : null;
  if (token) join(code, '', token);
  else if (!me) renderJoin();
});
socket.on('disconnect', () => conn.classList.remove('hidden'));
socket.on('state', (v: RoomView) => { view = v; render(); });

function join(c: string, name: string, token?: string) {
  socket.emit('player:join', { code: c, name, token }, (r: JoinReply) => {
    busy = false;
    if (!r.ok) {
      if (token) { localStorage.removeItem(tokenKey(c)); renderJoin(); return; } // room is gone
      showError(r.error);
      setBusy(false);
      return;
    }
    code = r.code;
    me = { playerId: r.playerId, token: r.token };
    localStorage.setItem(tokenKey(r.code), r.token);
    localStorage.setItem('whamjam:last-code', r.code);
    if (name) localStorage.setItem('whamjam:last-name', name);
    history.replaceState(null, '', `?code=${r.code}`);
    buzz();
    render();
  });
}

function act(action: PlayerAction) {
  if (busy) return; // one tap = one action
  setBusy(true);
  buzz();
  socket.timeout(5000).emit('player:action', action, (err: Error | null, r?: ActionReply) => {
    setBusy(false);
    if (err) return toast('No answer from the TV. Try again.');
    if (r && !r.ok) toast(r.error);
  });
}

function setBusy(b: boolean) {
  busy = b;
  app.querySelectorAll<HTMLButtonElement>('button[data-act], button[data-move], button.join-btn, .about-card button, .fb-send').forEach(btn => { btn.disabled = b; });
}

function buzz() {
  tapTick();
}

let toastTimer: number | undefined;
function toast(msg: string) {
  vibrate([30, 40, 30]);
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// ---------- screens ----------
function renderJoin() {
  shown = 'join';
  setBodyGame('');
  const lastName = localStorage.getItem('whamjam:last-name') ?? '';
  app.innerHTML = `
    <section class="join">
      <h1 class="logo"><img class="logo-img" src="/art/logo.webp" alt="WHAMJAM" /></h1>
      <form class="ink-box join-form" autocomplete="off">
        <label>Room code
          <input name="code" maxlength="4" value="${esc(code)}" autocapitalize="characters" inputmode="text" required />
        </label>
        <label>Your name
          <input name="name" maxlength="${NAME_MAX}" value="${esc(lastName)}" placeholder="MAX ${NAME_MAX} LETTERS" required />
        </label>
        <p class="error" role="alert"></p>
        <button class="join-btn" type="submit">JOIN</button>
      </form>
    </section>`;
  const form = app.querySelector('form')!;
  const nameInput = form.elements.namedItem('name') as HTMLInputElement;
  const codeInput = form.elements.namedItem('code') as HTMLInputElement;
  (code ? nameInput : codeInput).focus();
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    busy = true;
    showError('');
    join(codeInput.value.trim().toUpperCase(), nameInput.value);
  });
}

function showError(msg: string) {
  const el = app.querySelector('.error');
  if (el) el.textContent = msg;
}

let myMarks: Marks | null = null;

function render() {
  if (!me || !view) return;
  const self = view.players.find(p => p.id === me!.playerId);
  if (!self) return;
  const isHost = view.hostId === self.id;
  // Your face just picked up a mark (not on the first view after joining or a reload).
  const gained = myMarks ? newMarks(myMarks, self.marks) : [];
  myMarks = { ...self.marks };
  const w = view.whammys;
  const key = `${view.phase}:${view.selectedGame}:${isHost}:${self.audience}:${view.about?.id ?? ''}:${!!view.recap}` +
    (w ? `:${w.index}:${w.revealed}:${w.done}:${!!w.poster}` : '') +
    (view.feedback ? `:fb-${!!view.feedback.mine && !fbEditing}` : '') +
    (view.pirate ? `:pirate-${view.pirate.stage}` : '') +
    (isHost && view.phase === 'lobby' ? `:away-${awayPlayers().map(p => p.id).join(',')}` : '') +
    (view.smarty ? ':' + smartyPhoneKey(view, self) : '') + (view.meld ? ':' + meldPhoneKey(view, self) : '') + (view.odd ? ':' + oddPhoneKey(view, self) : '') + (view.fake ? ':' + fakePhoneKey(view, self) : '');

  if (key !== shown) {
    shown = key;
    setBodyGame(view.phase === 'lobby' ? '' : view.selectedGame);
    document.body.dataset.screen = view.phase;
    const head = `<header class="me">
        <div class="me-face">${avatarSvg(self.color, self.face, self.marks)}</div>
        <div class="me-name" style="--pc:${self.color}">${esc(self.name)}</div>
        ${isHost ? '<div class="badge">HOST</div><button class="mute-btn" data-act="mute" data-testid="host-mute" aria-label="Mute the TV"></button>' : ''}
        ${isHost && (view.phase === 'playing' || view.phase === 'awards') ? '<button class="pause-btn" data-act="pause" data-testid="host-pause" aria-label="Pause the game">⏸</button>' : ''}
        ${self.audience ? '<div class="badge aud">AUDIENCE</div>' : ''}
      </header>`;
    if (view.phase === 'awards' && view.whammys) app.innerHTML = head + awardsPhone(self.id, isHost);
    else if (view.phase === 'lobby') app.innerHTML = head + (isHost ? hostLobby() + aboutCard() + awayPanel() + endNightBtn() : aboutCard() + waitLobby());
    else if (view.phase === 'overview') app.innerHTML = head + (isHost ? overview(isHost) + aboutCard() : aboutCard() + overview(isHost));
    else if (view.smarty) app.innerHTML = head + smartyPhoneHtml(view, self, isHost);
    else if (view.meld) app.innerHTML = head + meldPhoneHtml(view, self, isHost);
    else if (view.odd) app.innerHTML = head + oddPhoneHtml(view, self, isHost);
    else if (view.fake) app.innerHTML = head + fakePhoneHtml(view, self, isHost);
    else app.innerHTML = head + playing(isHost);
    wire();
    wireAbout();
    if (app.querySelector('[data-testid="whammy-me"]')) vibrate([80, 60, 80, 60, 220]);
    if (view.whammys?.poster) wirePoster(view);
    if (view.feedback) wireFeedback();
    if (view.pirate) pirateBanner(view, self.id);
    if (view.smarty) smartyPhoneWire(app, act);
    if (view.meld) meldPhoneWire(app, view, self, act);
    if (view.odd) oddPhoneWire(app, view, self, act);
    if (view.fake) fakePhoneWire(app, act);
    restoreDraft(shown, app);
  }
  if (gained.length) {
    const face = app.querySelector<HTMLElement>('.me-face');
    if (face) face.innerHTML = avatarSvg(self.color, self.face, self.marks, gained);
    toast(`New on your face: ${gained.map(id => `${MARK_INFO[id].name} (${MARK_INFO[id].why})`).join(', ')}`);
  }
  if (view.smarty) smartyPhoneUpdate(app, view, self);
  if (view.meld) meldPhoneUpdate(app, view, self);
  if (view.odd) oddPhoneUpdate(app, view, self);
  if (view.fake) fakePhoneUpdate(app, view, self);
  // Live bits that don't need a full redraw
  app.querySelectorAll<HTMLElement>('.game-btn').forEach(b => b.classList.toggle('selected', Number(b.dataset.index) === view!.cursor));
  const pirateBtn = app.querySelector<HTMLElement>('.pirate-toggle');
  if (pirateBtn) pirateBtn.textContent = `😈 Evil Zam hijacks: ${view.pirateOn ? 'ON' : 'OFF'}`;
  const choose = app.querySelector<HTMLElement>('.choose-name');
  if (choose) choose.textContent = GAMES[view.cursor].name;
  const mute = app.querySelector<HTMLElement>('.mute-btn');
  if (mute) {
    mute.textContent = view.muted ? '🔇' : '🔊';
    mute.classList.toggle('on', view.muted);
    mute.setAttribute('aria-label', view.muted ? 'Unmute the TV' : 'Mute the TV');
  }
  const hostName = app.querySelector<HTMLElement>('.host-name');
  if (hostName) hostName.textContent = view.players.find(p => p.id === view!.hostId)?.name ?? 'the host';

  pauseCover(isHost);

  // Buzz when the game starts waiting on you (your turn to write, vote, pick…).
  const turn = isMyTurn(app);
  if (turn && !myTurn) yourTurn();
  myTurn = turn;
}

/** "Get ready... 3, 2, 1" over the last seconds of a round intro, so nobody loses the start of the clock. */
let readyShown = 0;
function readyCount() {
  const g = view?.smarty ?? view?.meld ?? view?.odd ?? view?.fake;
  const secs = g && g.phase === 'intro' && !view!.paused ? phoneClock.secondsLeft(g.deadline) : null;
  const n = secs !== null && secs >= 1 && secs <= 3 ? secs : 0;
  if (n === readyShown) return;
  readyShown = n;
  let el = document.getElementById('ready-ph');
  if (!n) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'ready-ph';
    el.dataset.testid = 'phone-ready';
    el.innerHTML = '<div class="ready-label">GET READY</div><div class="ready-n"></div>';
    document.body.append(el);
  }
  const num = el.querySelector<HTMLElement>('.ready-n')!;
  num.textContent = String(n);
  num.classList.remove('pop');
  void num.offsetWidth;
  num.classList.add('pop');
  vibrate(n === 1 ? 60 : 25);
}

/** PAUSED over the whole phone (the screen underneath, and anything typed, stays as it was). */
let pausedShown = false;
function pauseCover(isHost: boolean) {
  const on = !!view?.paused;
  let el = document.getElementById('pause-ph');
  if (!on) { if (el) el.remove(); pausedShown = false; return; }
  const key = `${isHost}`;
  if (el && el.dataset.key === key) return;
  if (!pausedShown) vibrate([40, 60, 40]);
  pausedShown = true;
  el?.remove();
  (document.activeElement as HTMLElement | null)?.blur();
  el = document.createElement('div');
  el.id = 'pause-ph';
  el.dataset.key = key;
  el.dataset.testid = 'phone-paused';
  const host = esc(view!.players.find(p => p.id === view!.hostId)?.name ?? 'The host');
  el.innerHTML = `<div class="pause-ph-card">
    <div class="pause-ph-title">PAUSED</div>
    <p>The clock is stopped.</p>
    ${isHost ? '<button class="big-btn go" data-testid="host-resume">▶ RESUME</button>' : `<p class="sub">${host} will start it again.</p>`}
  </div>`;
  el.querySelector('button')?.addEventListener('click', () => act({ type: 'pause', on: false }));
  document.body.append(el);
}

function yourTurn() {
  vibrate([70, 50, 70]);
  document.body.classList.remove('your-turn');
  void document.body.offsetWidth;
  document.body.classList.add('your-turn');
}

// Countdown moves between server updates.
window.setInterval(() => {
  tickPhoneTimer(app, view);
  readyCount();
  // One nudge at 5 seconds left if you still haven't done your part.
  if (myTurn && nudged !== shown && app.querySelector('.sp-secs')?.textContent === '5') {
    nudged = shown;
    vibrate([40, 60, 40]);
  }
}, 250);

function hostLobby() {
  return `<section class="panel">
    <h2>You're the host!</h2>
    <p class="sub">Pick a game for the TV.</p>
    <div class="arrows">
      <button data-act="move" data-delta="-1" aria-label="Previous game">◀</button>
      <button data-act="move" data-delta="1" aria-label="Next game">▶</button>
    </div>
    <div class="game-list">
      ${GAMES.map((g, n) => `<button class="game-btn" data-act="pick" data-index="${n}" style="--c:${g.color}">
        <b>${esc(g.name)}</b><small>${esc(g.tagline)}</small></button>`).join('')}
    </div>
    <button class="big-btn" data-act="select">CHOOSE <span class="choose-name"></span></button>
    <button class="small-btn pirate-toggle" data-act="pirate" data-testid="pirate-toggle"></button>
  </section>`;
}

/** Evil Zam's hijacked round, on top of the game's own screen. */
function pirateBanner(v: RoomView, me: string) {
  const p = v.pirate!;
  const name = (id: string) => esc(v.players.find(x => x.id === id)?.name ?? 'Someone');
  const mine = p.result?.thieves.find(t => t.id === me);
  let html: string;
  if (p.stage === 'result' && p.result) {
    const r = p.result;
    html = mine ? `You stole <b>${mine.amount}</b> points from ${name(r.victim)}! 😈`
      : r.outcome === 'stolen' && r.victim === me ? `${r.thieves.map(t => name(t.id)).join(' & ')} stole <b>${r.thieves.reduce((n, t) => n + t.amount, 0)}</b> of your points! 😱`
      : r.outcome === 'stolen' ? `${r.thieves.map(t => `${name(t.id)} stole ${t.amount}`).join(', ')} from ${name(r.victim)}!`
      : r.outcome === 'leader-won' ? `${name(r.victim)} won it anyway. Nothing stolen.` : 'Nobody won it. Nothing stolen.';
    if (mine || (r.outcome === 'stolen' && r.victim === me)) vibrate([200, 80, 200]);
  } else {
    html = p.leader === me ? '<b>Evil Zam is after YOUR points!</b> Win this round to keep them.'
      : `<b>PIRATE ROUND!</b> Win it to steal points from ${name(p.leader)}.`;
  }
  const el = document.createElement('div');
  el.className = `pirate-ph pirate-ph-${p.stage}${p.leader === me ? ' me' : ''}`;
  el.dataset.testid = 'pirate-phone';
  el.innerHTML = `<img src="/art/evil/${p.stage === 'result' ? 'laugh' : 'taunt'}.webp" alt="" /><span>${html}</span>`;
  app.querySelector('header.me')?.after(el);
}

function waitLobby() {
  return `<section class="panel center">
    <h2>You're in!</h2>
    <p class="sub">Look at the TV. <b class="host-name"></b> is picking a game.</p>
  </section>`;
}

function overview(isHost: boolean) {
  const g = gameById(view!.selectedGame)!;
  return `<section class="panel" style="--c:${g.color}">
    <h2 class="game-title">${esc(g.name)}</h2>
    <ol class="mini-rules">${g.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ol>
    ${isHost
      ? `<button class="big-btn go" data-act="start">START</button>
         <button class="small-btn" data-act="back">◀ Back to games</button>`
      : `<p class="sub center">Get ready! <b class="host-name"></b> will start the game.</p>`}
  </section>`;
}

const awayPlayers = () => (view?.players ?? []).filter(p => !p.connected && p.id !== view?.hostId);

/** Someone went home: the host can clear their seat (two taps), so the awards are about who's here. */
function awayPanel() {
  const away = awayPlayers();
  if (!away.length) return '';
  return `<section class="panel away-panel" data-testid="away-panel">
    <h3>Gone home?</h3>
    <p class="sub small">Their phone is off. Remove anyone who left, so the games and the WHAMMYs are about who's here.</p>
    ${away.map(p => `<button class="small-btn remove-btn" data-remove="${esc(p.id)}" data-name="${esc(p.name)}" data-testid="remove-player">✕ Remove ${esc(p.name)}</button>`).join('')}
  </section>`;
}

/** After a game or more, the host can end the night: two taps, so it can't happen by accident. */
function endNightBtn() {
  if (!view?.recap) return '';
  return `<button class="small-btn end-night" data-end-night data-testid="end-night">🏆 End the night: the WHAMMYs</button>`;
}

function awardsPhone(me: string, isHost: boolean) {
  const w = view!.whammys!;
  const a = w.awards[w.index];
  const mine = w.awards.filter(x => x.winners?.includes(me));
  const isMe = w.revealed && a.winners?.includes(me);
  const names = (ids: string[] | null) => (ids ?? []).map(id => view!.players.find(p => p.id === id)?.name ?? '?').join(' & ');
  const myList = mine.length
    ? `<p class="sub">Your WHAMMY${mine.length > 1 ? 's' : ''}:</p><ul class="my-whammys" data-testid="my-whammys">${mine.map(x => `<li>🏆 <b>${esc(x.title)}</b></li>`).join('')}</ul>`
    : '<p class="sub">No WHAMMY tonight. There is always next time.</p>';
  const body = w.poster
    ? `${view!.feedback && !view!.feedback.mine ? '<button type="button" class="small-btn fb-jump" data-fb-jump data-testid="feedback-jump">⭐ Rate tonight below (30 seconds) ↓</button>' : ''}
       <h2>Tonight: the movie</h2>
       <div class="wh-ph-poster-wrap"><img class="wh-ph-poster" data-testid="poster-img" alt="The movie poster of the night" /><span class="wh-ph-printing">Printing your poster…</span></div>
       <button class="big-btn" data-testid="save-poster" data-save-poster>⬇ Save poster</button>
       <p class="sub small">Or press and hold the picture to save it.</p>
       ${feedbackCard()}
       ${myList}`
    : w.done
    ? `<h2>What a night!</h2>
       ${myList}`
    : w.revealed
      ? `<p class="sub">The WHAMMY for</p><h2 class="wh-ph-title">${esc(a.title)}</h2>
         ${isMe ? '<div class="wh-ph-me" data-testid="whammy-me">THAT\'S YOU! 🏆</div>' : `<p class="sub">goes to <b>${esc(names(a.winners))}</b></p>`}`
      : `<p class="sub">The WHAMMY for</p><h2 class="wh-ph-title">${esc(a.title)}</h2>
         <p class="sub">${a.nominees.includes(me) ? 'You are nominated! 😬' : 'Watch the TV…'}</p>`;
  const buttons = isHost
    ? (w.poster ? '' : `<button class="big-btn" data-act="awardNext">${w.done ? 'MOVIE POSTER ▶' : 'NEXT ▶'}</button>`) +
      '<button class="small-btn" data-act="back">◀ Back to the lobby (keep playing)</button>'
    : '';
  return `<section class="panel center wh-phone" data-testid="phone-awards">
    <div class="sp-chip">THE WHAMMYS${a.id === 'champion' ? '' : ` · ${w.index + 1}/${w.total - 1}`}</div>
    ${body}${buttons}
  </section>`;
}

/** Draw the poster once per screen, show it as a picture (press and hold saves it on iPhone). */
function wirePoster(v: RoomView) {
  const img = app.querySelector<HTMLImageElement>('[data-testid="poster-img"]');
  const btn = app.querySelector<HTMLButtonElement>('[data-save-poster]');
  if (!img || !btn) return;
  const canvas = document.createElement('canvas');
  btn.disabled = true;
  drawPoster(canvas, v.whammys!.poster!, v.players).then(() => {
    img.src = canvas.toDataURL('image/png');
    img.closest('.wh-ph-poster-wrap')?.classList.add('ready');
    btn.disabled = false;
  }).catch(() => { btn.textContent = 'The poster is on the TV'; });
  btn.addEventListener('click', () => { tapTick(); void savePoster(canvas); });
}

// ---------- end-of-night feedback (goes to the night log on the laptop) ----------
let fbEditing = false;
let fbStars: Record<string, number> = {};

function feedbackCard() {
  const f = view?.feedback;
  if (!f) return '';
  if (f.mine && !fbEditing) {
    return `<div class="fb-card fb-done ink-box" data-testid="feedback-thanks">
      <b>Thanks! Feedback sent ✓</b>
      <button type="button" class="small-btn" data-fb-edit>Change my answers</button>
    </div>`;
  }
  if (f.mine) fbStars = { ...f.mine.ratings };
  const g = (id: string) => gameById(id)?.name ?? id;
  return `<form class="fb-card ink-box" autocomplete="off" data-testid="feedback-card">
    <div class="about-top"><span class="about-tag fb-tag">QUICK FEEDBACK</span><span class="about-of">30 seconds</span></div>
    <p class="fb-ask">How fun was each game tonight?</p>
    ${f.games.map(id => `<div class="fb-game" data-game="${esc(id)}"><span>${esc(g(id))}</span>
      <div class="fb-stars" role="radiogroup" aria-label="${esc(g(id))}">${[1, 2, 3, 4, 5].map(n =>
        `<button type="button" class="fb-star${(fbStars[id] ?? 0) >= n ? ' on' : ''}" data-star="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}</div></div>`).join('')}
    <label class="fb-label">Best moment of the night
      <input name="fb-best" maxlength="${FEEDBACK_TEXT_MAX}" placeholder="Optional" value="${esc(f.mine?.best ?? '')}" enterkeyhint="next" /></label>
    <label class="fb-label">One thing you'd change
      <input name="fb-change" maxlength="${FEEDBACK_TEXT_MAX}" placeholder="Optional" value="${esc(f.mine?.change ?? '')}" enterkeyhint="send" /></label>
    <button type="submit" class="big-btn fb-send" data-testid="feedback-send">SEND</button>
    <p class="about-note">Saved on the host's laptop for the people who made this. Not shown on the TV.</p>
  </form>`;
}

function wireFeedback() {
  app.querySelector('[data-fb-jump]')?.addEventListener('click', () => { tapTick(); app.querySelector('.fb-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  app.querySelector('[data-fb-edit]')?.addEventListener('click', () => { fbEditing = true; shown = ''; render(); });
  const form = app.querySelector<HTMLFormElement>('.fb-card form, form.fb-card');
  if (!form) return;
  form.querySelectorAll<HTMLElement>('.fb-game').forEach(row => {
    const id = row.dataset.game!;
    row.querySelectorAll<HTMLButtonElement>('.fb-star').forEach(star => star.addEventListener('click', () => {
      tapTick();
      fbStars[id] = Number(star.dataset.star);
      row.querySelectorAll<HTMLElement>('.fb-star').forEach(x => x.classList.toggle('on', Number(x.dataset.star) <= fbStars[id]));
    }));
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const best = (form.elements.namedItem('fb-best') as HTMLInputElement).value.trim();
    const change = (form.elements.namedItem('fb-change') as HTMLInputElement).value.trim();
    if (!Object.keys(fbStars).length && !best && !change) return toast('Tap some stars first.');
    fbEditing = false;
    (document.activeElement as HTMLElement | null)?.blur();
    act({ type: 'feedback', ratings: fbStars, best, change });
  });
}

/** One "about you" question at a time while the room waits. The answers feed personal rounds. */
function aboutCard() {
  const q = view?.about;
  if (!q) return '';
  return `<form class="about-card ink-box" autocomplete="off" data-testid="about-card">
    <div class="about-top"><span class="about-tag">ABOUT YOU</span><span class="about-of">${q.index} of ${q.of}</span></div>
    <p class="about-ask">${esc(q.ask)}</p>
    <input name="about-${esc(q.id)}" maxlength="${ABOUT_MAX}" placeholder="Type your answer" enterkeyhint="done" />
    <div class="about-btns">
      <button type="submit" class="about-save" data-testid="about-save">SAVE</button>
      <button type="button" class="about-skip" data-testid="about-skip">Skip</button>
    </div>
    <p class="about-note">It might show up in a game tonight.</p>
  </form>`;
}

function wireAbout() {
  const form = app.querySelector<HTMLFormElement>('.about-card');
  const q = view?.about;
  if (!form || !q) return;
  const input = form.querySelector('input')!;
  form.addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return toast('Type an answer, or skip it.');
    act({ type: 'about', id: q.id, text });
  });
  form.querySelector('.about-skip')!.addEventListener('click', () => act({ type: 'about', id: q.id, text: null }));
}

function playing(isHost: boolean) {
  const g = gameById(view!.selectedGame)!;
  return `<section class="panel center" style="--c:${g.color}">
    <h2 class="game-title">${esc(g.name)}</h2>
    <p class="sub">This game is coming soon!</p>
    ${isHost ? '<button class="big-btn" data-act="back">◀ Back to games</button>' : ''}
  </section>`;
}

function wire() {
  app.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach(btn => btn.addEventListener('click', () => {
    if (btn.dataset.armed) return act({ type: 'remove', target: btn.dataset.remove! });
    btn.dataset.armed = '1';
    btn.classList.add('armed');
    btn.textContent = `Tap again to remove ${btn.dataset.name}`;
    window.setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.classList.remove('armed'); btn.textContent = `✕ Remove ${btn.dataset.name}`; } }, 4000);
  }));
  const end = app.querySelector<HTMLButtonElement>('[data-end-night]');
  end?.addEventListener('click', () => {
    if (end.dataset.armed) return act({ type: 'endNight' });
    end.dataset.armed = '1';
    end.classList.add('armed');
    end.textContent = 'Tap again to start the WHAMMYs';
    window.setTimeout(() => { if (end.isConnected) { delete end.dataset.armed; end.classList.remove('armed'); end.textContent = '🏆 End the night: the WHAMMYs'; } }, 4000);
  });
  app.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.act as PlayerAction['type'];
      if (type === 'move') act({ type, delta: btn.dataset.delta === '-1' ? -1 : 1 });
      else if (type === 'pick') {
        // Tapping the highlighted game again chooses it.
        const index = Number(btn.dataset.index);
        act(index === view?.cursor ? { type: 'select' } : { type, index });
      } else if (type === 'mute') act({ type, muted: !view?.muted });
      else if (type === 'pirate') act({ type, on: !view?.pirateOn });
      else if (type === 'pause') act({ type, on: !view?.paused });
      else act({ type } as PlayerAction);
    });
  });
}
