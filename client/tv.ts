// TV screen: splash → lobby (join + game picker) → overview → playing (Smarty Pants; others are placeholders).
import { io } from 'socket.io-client';
import { GAMES, gameById, type GameInfo } from '../shared/games.ts';
import { MAX_PLAYERS, type RoomView, type TvRoomInfo } from '../shared/protocol.ts';
import { Sfx, avatarSvg, esc, installBoil, newMarks, reportErrors, setBodyGame } from './common.ts';
import { MARK_INFO, type MarkId, type Marks } from '../shared/marks.ts';
import type { Moment } from '../shared/callbacks.ts';
import { ZAM_LOBBY_LINES, ZAM_POSES, Zam, preloadZam, setCostume, type Pose } from './mascot.ts';
import { installStatic } from './tvfx.ts';
import { meldEnter, meldHtml, meldKey, meldUpdate } from './meld-tv.ts';
import { oddEnter, oddHtml, oddKey, oddUpdate } from './odd-tv.ts';
import { fakeEnter, fakeHtml, fakeKey, fakeUpdate } from './fake-tv.ts';
import { smartyEnter, smartyHtml, smartyKey, smartyUpdate } from './smarty-tv.ts';
import { whammysEnter, whammysHtml, whammysKey } from './whammys-tv.ts';
import { pauseUpdate } from './pause-tv.ts';
import { pirateUpdate } from './pirate-tv.ts';
import { activeGame, answering, seatExtras, tickTimer } from './tv-parts.ts';

const stage = document.getElementById('stage')!;
const sfx = new Sfx();
installBoil();
const tvfx = installStatic();
const zam = new Zam(stage);
preloadZam();

// Design at 1920x1080 and scale to whatever TV/laptop we're on.
function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `translate(-50%, -50%) scale(${s})`;
  // Overlays that live outside the stage get the same scale.
  for (const id of ['pirate-layer', 'pause-layer']) {
    const el = document.getElementById(id);
    if (el) el.style.transform = stage.style.transform;
  }
}
addEventListener('resize', fit);
fit();

let info: TvRoomInfo | undefined;
let view: RoomView | undefined;
let shownScreen = '';
const seenPlayers = new Set<string>();
/** Each player's marks as last drawn, and marks that just arrived (they pop in with a caption). */
const knownMarks = new Map<string, Marks>();
const freshMarks = new Map<string, { ids: MarkId[]; at: number }>();
const FRESH_MS = 3600;
document.addEventListener('animationend', e => {
  if (e.target instanceof HTMLElement && e.target.classList.contains('mark-pop')) e.target.remove();
});

// ---------- splash (needed so the browser lets us play sound) ----------
stage.innerHTML = `
  <div class="splash">
    <h1 class="logo"><img class="logo-img" src="/art/logo.webp" alt="WHAMJAM" /></h1>
    <p class="splash-hint">Click or press any key to turn on <b>WHAMJAM-TV</b></p>
  </div>`;

let turnedOn = false;
function turnOn() {
  if (turnedOn) return;
  turnedOn = true;
  sfx.unlock();
  stage.classList.add('crt-on');
  soundBox.classList.remove('hidden');
  applySound();
  sfx.track('');
  connect();
}
addEventListener('pointerdown', turnOn);
addEventListener('keydown', e => {
  if (turnedOn && soundKey(e.key)) return;
  if (e.key === 'f') { void document.documentElement.requestFullscreen?.(); }
  turnOn();
});

// ---------- sound controls (bottom-left corner of the TV; keys M, N, +, -) ----------
const VOLUME_STEPS = [1, 0.66, 0.33, 0];
const soundPrefs = { volume: 1, music: true, ...JSON.parse(localStorage.getItem('whamjam:sound') ?? '{}') } as { volume: number; music: boolean };
const soundBox = document.createElement('div');
soundBox.className = 'sound-box hidden';
soundBox.innerHTML = `
  <button class="sound-vol" data-testid="sound-volume" title="Volume (M to mute, + and - to change)"></button>
  <button class="sound-music" data-testid="sound-music" title="Music on/off (N)">♪</button>
  <span class="sound-host">Muted by the host</span>`;
document.body.append(soundBox);
(window as unknown as { whamjamSound: () => unknown }).whamjamSound = () => sfx.debug();
soundBox.querySelector('.sound-vol')!.addEventListener('click', () => {
  // Each click goes one step quieter; from silent it goes back to full.
  setVolume(soundPrefs.volume === 0 ? 1 : VOLUME_STEPS.find(x => x < soundPrefs.volume - 0.05) ?? 0);
});
soundBox.querySelector('.sound-music')!.addEventListener('click', () => setMusic(!soundPrefs.music));

let lastVolume = 1;
function soundKey(key: string) {
  if (key === 'm') setVolume(soundPrefs.volume > 0 ? 0 : lastVolume || 1);
  else if (key === 'n') setMusic(!soundPrefs.music);
  else if (key === '+' || key === '=') setVolume(Math.min(1, soundPrefs.volume + 0.1));
  else if (key === '-') setVolume(Math.max(0, soundPrefs.volume - 0.1));
  else return false;
  return true;
}
function setVolume(v: number) {
  if (soundPrefs.volume > 0) lastVolume = soundPrefs.volume;
  soundPrefs.volume = Math.round(v * 100) / 100;
  saveSound();
}
function setMusic(on: boolean) {
  soundPrefs.music = on;
  saveSound();
}
function saveSound() {
  localStorage.setItem('whamjam:sound', JSON.stringify(soundPrefs));
  applySound();
}
/** Push the TV's own settings plus the host's mute into the sound engine and the corner widget. */
function applySound(v = view) {
  const hostMuted = v?.muted ?? false;
  sfx.volume = soundPrefs.volume;
  sfx.muted = hostMuted || soundPrefs.volume === 0;
  sfx.musicOn = soundPrefs.music;
  const level = sfx.muted ? 0 : Math.ceil(soundPrefs.volume * 3);
  soundBox.querySelector('.sound-vol')!.innerHTML =
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/></svg>` +
    (level ? [1, 2, 3].map(n => `<i class="${n <= level ? 'on' : ''}"></i>`).join('') : '<b>✕</b>');
  soundBox.classList.toggle('muted', sfx.muted);
  soundBox.classList.toggle('host-muted', hostMuted);
  soundBox.classList.toggle('no-music', !soundPrefs.music);
}

// ---------- connection ----------
function connect() {
  const socket = io();
  reportErrors(socket, 'tv');
  socket.on('connect', () => {
    const previous = sessionStorage.getItem('whamjam:tv-code');
    socket.emit('tv:open', previous, (r: TvRoomInfo) => {
      info = r;
      sessionStorage.setItem('whamjam:tv-code', r.code);
      if (view) render(view, true);
    });
  });
  socket.on('state', (v: RoomView) => {
    const prev = view;
    view = v;
    sfx.show = v.selectedGame ?? '';
    sfx.track(v.selectedGame ?? '');
    applySound(v);
    playSounds(prev, v);
    render(v);
    react(prev, v);
  });
  socket.on('disconnect', () => stage.classList.add('offline'));
  socket.on('connect', () => stage.classList.remove('offline'));
}

function playSounds(prev: RoomView | undefined, v: RoomView) {
  if (!prev) return;
  if (v.players.length > prev.players.length) sfx.pop();
  if (v.cursor !== prev.cursor) sfx.tick();
  if (prev.phase === 'lobby' && v.phase === 'overview') sfx.select();
  if (prev.phase !== 'lobby' && v.phase === 'lobby') sfx.back();
  if (prev.phase === 'overview' && v.phase === 'playing') sfx.fanfare();
}

/** Mr. Zam, the static and the seats react to what just happened (same screen only). */
function react(prev: RoomView | undefined, v: RoomView) {
  if (!prev || prev.phase !== v.phase) return;
  const joined = v.players.filter(p => !prev.players.some(q => q.id === p.id));
  const dropped = v.players.filter(p => !p.connected && prev.players.find(q => q.id === p.id)?.connected);
  const back = v.players.filter(p => p.connected && prev.players.find(q => q.id === p.id)?.connected === false);
  if (joined.length) {
    zam.welcome(joined.at(-1)!.name);
    hopSeats();
  } else if (dropped.length) {
    zam.say(`Oh no. ${dropped[0].name} fell asleep.`, 'shocked', 1400);
  } else if (back.length) {
    zam.say(`${back[0].name} is back! Hooray.`, 'excited', 1200);
  }
  if (v.phase === 'lobby' && v.cursor !== prev.cursor) {
    const g = GAMES[v.cursor];
    tvfx.burst(160);
    flickCard(v.cursor);
    zam.say(g.zamPick[Math.floor(Math.random() * g.zamPick.length)], 'point', 1800);
    lookAtCards();
  }
}

function hopSeats() {
  stage.querySelectorAll('.seat:not(.empty)').forEach((el, i) => {
    el.classList.remove('hop');
    void (el as HTMLElement).offsetWidth;
    (el as HTMLElement).style.animationDelay = `${i * 60}ms`;
    el.classList.add('hop');
  });
}

function lookAtCards() {
  stage.querySelectorAll('.seat:not(.empty)').forEach(el => {
    el.classList.remove('look');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('look');
  });
}

function flickCard(index: number) {
  const card = stage.querySelector<HTMLElement>(`.card[data-index="${index}"]`);
  if (!card) return;
  card.classList.remove('flick');
  void card.offsetWidth;
  card.classList.add('flick');
}

// ---------- rendering ----------
function render(v: RoomView, force = false) {
  if (!info) return;
  const key = v.phase + ':' + (v.selectedGame ?? '') + (v.smarty ? ':' + smartyKey(v.smarty) : '') + (v.meld ? ':' + meldKey(v.meld) : '') + (v.odd ? ':' + oddKey(v.odd) : '') + (v.fake ? ':' + fakeKey(v.fake) : '') + (v.whammys ? ':' + whammysKey(v) : '');
  if (force || key !== shownScreen) {
    shownScreen = key;
    stage.dataset.screen = v.phase;
    // Each game is its own show: theme the whole page (background, fonts, boxes) and dress Mr. Zam.
    const themed = v.phase === 'lobby' ? '' : v.selectedGame ?? '';
    setBodyGame(themed);
    document.body.dataset.screen = v.phase;
    setCostume(themed || null);
    if (v.phase === 'lobby') stage.innerHTML = lobbyHtml(info);
    else if (v.phase === 'overview') stage.innerHTML = overviewHtml(info, gameById(v.selectedGame)!);
    else if (v.phase === 'awards' && v.whammys) stage.innerHTML = whammysHtml(v, zamHtml, codeCorner(info));
    else if (v.smarty) stage.innerHTML = smartyHtml(v, zamHtml, codeCorner(info));
    else if (v.meld) stage.innerHTML = meldHtml(v, zamHtml, codeCorner(info));
    else if (v.odd) stage.innerHTML = oddHtml(v, zamHtml, codeCorner(info));
    else if (v.fake) stage.innerHTML = fakeHtml(v, zamHtml, codeCorner(info));
    else stage.innerHTML = playingHtml(info, gameById(v.selectedGame)!);
    seenPlayers.clear();
    tvfx.burst(380); // channel change
    const g = gameById(v.selectedGame);
    if (v.phase === 'lobby') {
      zam.attach('wave');
      if (!startRecap(v)) zam.say(ZAM_LOBBY_LINES[Math.min(v.players.length, ZAM_LOBBY_LINES.length - 1)]);
    } else if (v.phase === 'overview' && g) {
      zam.attach('costume');
      window.setTimeout(() => sfx.sting(g.id), 250);
      window.setTimeout(() => zam.say(g.zamSays, 'costume', 2000), 650);
    } else if (v.phase === 'awards' && v.whammys) {
      whammysEnter(v, zam, sfx);
    } else if (v.smarty) {
      smartyEnter(v, zam, sfx);
    } else if (v.meld) {
      meldEnter(v, zam, sfx);
    } else if (v.odd) {
      oddEnter(v, zam, sfx);
    } else if (v.fake) {
      fakeEnter(v, zam, sfx);
    } else {
      zam.attach('think');
      zam.say('This game is still being built in my basement. Very soon, neighbor.', 'think');
    }
  }
  update(v);
  pirateUpdate(v, zam, sfx, ms => tvfx.burst(ms));
  pauseUpdate(v, sfx);
}

const host = (v: RoomView) => v.players.find(p => p.id === v.hostId);
const seated = (v: RoomView) => v.players.filter(p => !p.audience);

// The countdown keeps moving between server updates.
window.setInterval(() => { const g = view && !view.paused && activeGame(view); if (g && (answering(g) || g.phase === 'guess')) tickTimer(stage, sfx); }, 200);

function zamHtml(cls = '', pose: Pose = 'wave') {
  return `<div class="zam ${cls}">
    <div class="bubble ink-box"><span class="zam-line"></span></div>
    <div class="zam-body"><img class="zam-img boil" src="${ZAM_POSES[pose]}" alt="Mr. Zam" /></div>
  </div>`;
}

function codeCorner(i: TvRoomInfo) {
  return `<div class="code-corner ink-box">Room <b>${i.code}</b></div>`;
}

function lobbyHtml(i: TvRoomInfo): string {
  const cards = GAMES.map((g, n) => `
    <article class="card ink-box" data-index="${n}" data-game="${g.id}" style="--c:${g.color};--a:${g.accent};--art:url(/art/titles/${g.id}-card.webp)">
      <div class="channel">CH ${n + 1}</div>
      <div class="card-show">${esc(g.show)}</div>
      <h2 class="wordmark">${esc(g.name)}</h2>
      <img class="card-zam" src="/art/zam/costume-${g.id}.webp" alt="" />
      <p>${esc(g.tagline)}</p>
      <footer>${g.minPlayers}–${g.maxPlayers} players · ${g.minutes} min</footer>
    </article>`).join('');
  const host = new URL(i.joinUrl);
  return `
    <section class="lobby">
      <aside class="join-panel">
        <h1 class="logo small"><img class="logo-img" src="/art/logo.webp" alt="WHAMJAM" /></h1>
        <div class="join-box ink-box">
          <div class="qr">${i.qrSvg}</div>
          <div class="join-text">
            <div class="label">Scan or go to</div>
            <div class="url">${esc(host.host)}/play</div>
            <div class="label">Room code</div>
            <div class="code" data-testid="room-code">${i.code}</div>
          </div>
        </div>
        ${zamHtml('lobby-zam')}
      </aside>
      <main class="picker">
        <h2 class="picker-title">Pick a channel</h2>
        <div class="cards">${cards}</div>
        <p class="host-hint" data-testid="host-hint"></p>
      </main>
      <footer class="seats"></footer>
      <div class="music-credit">♪ Music: Kevin MacLeod (incompetech.com) · CC BY 4.0 · Sounds: Kenney (kenney.nl)</div>
    </section>`;
}

function overviewHtml(i: TvRoomInfo, g: GameInfo): string {
  return `
    <section class="overview" data-game="${g.id}" style="--c:${g.color};--a:${g.accent}">
      ${codeCorner(i)}
      <header class="ov-title"><span class="ov-channel">CH ${GAMES.indexOf(g) + 1} · ${esc(g.show)}</span><span class="wordmark">${esc(g.name)}</span></header>
      <div class="ov-body">
        ${zamHtml('ov-zam', 'costume')}
        <div class="ov-right">
          <ol class="rules">${g.rules.map(r => `<li class="ink-box">${esc(r)}</li>`).join('')}</ol>
          <div class="example ink-box"><div class="ex-main">${exampleHtml(g)}</div>${phoneDemoHtml(g)}</div>
          <div class="chips">
            <span class="chip">👥 ${g.minPlayers}–${g.maxPlayers} players</span>
            <span class="chip">⏱ ${g.minutes} min</span>
            <span class="chip">🍿 Audience: ${esc(g.audience)}</span>
          </div>
        </div>
      </div>
      <p class="host-hint" data-testid="host-hint"></p>
      <footer class="seats"></footer>
    </section>`;
}

function playingHtml(i: TvRoomInfo, g: GameInfo): string {
  return `
    <section class="playing" style="--c:${g.color};--a:${g.accent}">
      ${codeCorner(i)}
      <header class="ov-title boil">${esc(g.name)}</header>
      ${zamHtml('play-zam', 'think')}
      <p class="host-hint" data-testid="host-hint"></p>
      <footer class="seats"></footer>
    </section>`;
}

/** A tiny looping demo round for each game on the overview screen. */
function exampleHtml(g: GameInfo): string {
  switch (g.id) {
    case 'smarty-pants':
      return `<div class="ex-title">Example: <b>Name a Pixar movie</b></div>
        <div class="ex-row ex-smarty">
          <span class="ex-chip" style="--d:0s">Toy Story <b>+10</b></span>
          <span class="ex-chip" style="--d:.8s">Luca <b>+60</b></span>
          <span class="ex-chip" style="--d:1.6s">Elio <b>+100</b></span>
          <span class="ex-chip bad" style="--d:2.4s">Shrek <b>✗</b></span>
        </div>`;
    case 'mind-meld':
      return `<div class="ex-title">Example: <b>Pineapple on pizza</b></div>
        <div class="ex-scale"><span>Mild</span><div class="ex-track">
          <i style="--from:10%;--to:58%"></i><i style="--from:90%;--to:63%"></i>
          <i style="--from:30%;--to:61%"></i><i style="--from:70%;--to:66%"></i>
          <b class="ex-meld">MIND MELD!</b></div><span>A Crime</span></div>`;
    case 'odd-one-out':
      return `<div class="ex-title">Secret word: <b>Pedialyte</b> (category: Hangover cures)</div>
        <div class="ex-row ex-odd">
          <span class="ex-chip" style="--d:0s">Electrolytes</span>
          <span class="ex-chip" style="--d:.6s">Grape</span>
          <span class="ex-chip faker" style="--d:1.2s">Bacon <em>FAKER!</em></span>
          <span class="ex-chip" style="--d:1.8s">Baby</span>
        </div>`;
    case 'fake-facts':
      return `<div class="ex-title">The first vending machine sold <b>_____</b>.</div>
        <div class="ex-row ex-fake">
          <span class="ex-chip" style="--d:0s">Gum <small>fooled 2</small></span>
          <span class="ex-chip truth" style="--d:.8s">Holy water <em>TRUE!</em></span>
          <span class="ex-chip" style="--d:1.6s">Snuff <small>fooled 1</small></span>
        </div>`;
  }
}

/** What you do on your phone, as a tiny looping phone: three steps, two seconds each. */
function phoneDemoHtml(g: GameInfo): string {
  const frames: Record<string, string[]> = {
    'smarty-pants': [
      '<p class="pd-q">Name a Pixar movie</p><div class="pd-input">Lu<i class="pd-caret"></i></div>',
      '<p class="pd-q">Name a Pixar movie</p><div class="pd-input">Luca</div><div class="pd-btn pd-tap">SEND</div>',
      '<div class="pd-done">✓</div><p class="pd-q">Got it! Watch the TV</p>',
    ],
    'mind-meld': [
      '<p class="pd-q">Pineapple on pizza</p><div class="pd-slider"><i style="left:20%"></i></div><div class="pd-ends"><span>Mild</span><span>Crime</span></div>',
      '<p class="pd-q">Pineapple on pizza</p><div class="pd-slider"><i class="pd-slide"></i></div><div class="pd-btn pd-tap">LOCK IN</div>',
      '<div class="pd-done">✓</div><p class="pd-q">Locked in! Watch the TV</p>',
    ],
    'odd-one-out': [
      '<p class="pd-small">Secret word</p><div class="pd-card">PEDIALYTE</div><p class="pd-small">(one of you sees FAKER)</p>',
      '<p class="pd-small">One word about it</p><div class="pd-input">Grape</div><div class="pd-btn pd-tap">SEND</div>',
      '<p class="pd-small">Who is faking?</p><div class="pd-pick">TONY</div><div class="pd-pick pd-tap">BRI</div>',
    ],
    'fake-facts': [
      '<p class="pd-small">The first vending machine sold ___</p><div class="pd-input">Gum<i class="pd-caret"></i></div>',
      '<p class="pd-small">Fool your friends</p><div class="pd-btn pd-tap">PRINT IT</div>',
      '<p class="pd-small">Which one is TRUE?</p><div class="pd-pick">Gum</div><div class="pd-pick pd-tap">Holy water</div>',
    ],
  };
  const list = frames[g.id];
  if (!list) return '';
  return `<div class="pd" data-testid="phone-demo">
    <span class="pd-label">On your phone</span>
    <div class="pd-phone">${list.map((f, i) => `<div class="pd-frame" style="--i:${i}"><b class="pd-step">${i + 1}</b>${f}</div>`).join('')}</div>
  </div>`;
}

// ---------- "Previously on WHAMJAM..." ----------
// Back in the lobby after a game, the last game's best moments play over the channel picker, one
// card at a time. Each game's recap plays once; the host moving the picker cuts it short.
const RECAP_MS = 4200;
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
let recapSeen = 0;
let recapCursor = -1;
let recapTimers: number[] = [];

function startRecap(v: RoomView): boolean {
  const r = v.recap;
  const picker = stage.querySelector<HTMLElement>('.picker');
  if (!r || !r.moments.length || r.gameNo <= recapSeen || !picker) return false;
  recapSeen = r.gameNo;
  recapCursor = v.cursor;
  const players = v.players.map(p => ({ ...p }));
  const box = document.createElement('div');
  box.className = 'recap';
  box.dataset.testid = 'recap';
  box.innerHTML = `<div class="recap-title">Previously on <img src="/art/logo.webp" alt="WHAMJAM" /></div>
    <div class="recap-card ink-box"></div>
    <div class="recap-dots">${r.moments.map(() => '<i></i>').join('')}</div>`;
  picker.append(box);
  zam.say('Previously on WHAMJAM...', 'point', 1200);
  const show = (m: Moment, i: number) => {
    if (!box.isConnected) return;
    tvfx.burst(200);
    sfx.play('whoosh', { gain: 0.6 });
    const faces = m.players.map(id => players.find(p => p.id === id)).filter(p => !!p)
      .map(p => `<span class="recap-face">${avatarSvg(p!.color, p!.face, p!.marks)}</span>`).join('');
    box.querySelector('.recap-card')!.innerHTML = `<div class="recap-kicker">${esc(m.title)}</div>
      <div class="recap-faces">${faces}</div><p class="recap-line" data-testid="recap-line">${esc(m.line)}</p>`;
    box.querySelectorAll('.recap-dots i').forEach((d, n) => d.classList.toggle('on', n === i));
    if (i > 0) zam.say(pick(['Classic.', 'I was there.', 'Unforgettable.', 'We will never forget.', 'Iconic.']), 'laugh', 900);
  };
  r.moments.forEach((m, i) => recapTimers.push(window.setTimeout(() => show(m, i), 700 + i * RECAP_MS)));
  recapTimers.push(window.setTimeout(stopRecap, 700 + r.moments.length * RECAP_MS));
  return true;
}

function stopRecap() {
  recapTimers.forEach(clearTimeout);
  recapTimers = [];
  const box = stage.querySelector<HTMLElement>('.recap');
  if (!box) return;
  box.classList.add('out');
  window.setTimeout(() => box.remove(), 450);
}

function update(v: RoomView) {
  if (recapTimers.length && (v.phase !== 'lobby' || v.cursor !== recapCursor)) stopRecap();
  if (v.smarty) smartyUpdate(v, stage, zam, sfx);
  if (v.meld) meldUpdate(v, stage, sfx);
  if (v.odd) oddUpdate(v, stage, sfx);
  if (v.fake) fakeUpdate(v, stage, sfx);
  // Picker highlight
  stage.querySelectorAll<HTMLElement>('.card').forEach(card => {
    card.classList.toggle('selected', Number(card.dataset.index) === v.cursor);
  });

  // Host hint
  const h = host(v);
  const hint = stage.querySelector<HTMLElement>('.host-hint');
  if (hint) {
    const name = h ? `<b>${esc(h.name)}</b>` : 'The first player';
    if (v.phase === 'lobby') {
      hint.innerHTML = !v.players.length ? 'Waiting for players to join…'
        : v.recap ? `${name} picks the next game, or ends the night for the <b>WHAMMYs</b>`
        : `${name} picks the game on their phone`;
    } else if (v.phase === 'overview') {
      const g = gameById(v.selectedGame)!;
      const ready = seated(v).filter(p => p.connected).length;
      hint.innerHTML = ready < g.minPlayers
        ? `Need <b>${g.minPlayers - ready}</b> more player${g.minPlayers - ready > 1 ? 's' : ''} to start`
        : `${name}: press <b>START</b> on your phone`;
    } else if (v.phase === 'awards' && v.whammys) {
      hint.innerHTML = v.whammys.poster ? `${name} can go back to the lobby to keep playing`
        : v.whammys.done ? `${name}: <b>NEXT</b> for the movie poster of the night` : `${name} can skip ahead ▶`;
    } else if (v.smarty || v.meld || v.odd || v.fake) {
      const sp = (v.smarty ?? v.meld ?? v.odd ?? v.fake)!.phase;
      const skippable = v.smarty ? ['intro', 'board', 'scores']
        : v.odd ? ['intro', 'evidence', 'verdict', 'guess', 'reveal', 'scores'] : ['intro', 'reveal', 'scores'];
      hint.innerHTML = sp === 'final' ? `${name}: <b>PLAY AGAIN</b> or go back to the games`
        : skippable.includes(sp) ? `${name} can skip ahead ▶` : '';
    } else {
      hint.innerHTML = `${name} can go back to the games`;
    }
  }


  // End-of-night feedback count, under the poster
  const fb = stage.querySelector<HTMLElement>('[data-testid="tv-feedback"]');
  if (fb && v.feedback) {
    const f = v.feedback;
    fb.innerHTML = f.sent >= f.of && f.of > 0 ? '⭐ Everyone sent their feedback. Thank you!'
      : `⭐ Rate tonight on your phone: <b>${f.sent}</b> of <b>${f.of}</b> done`;
  }

  // Seats along the bottom
  const seats = stage.querySelector<HTMLElement>('.seats');
  if (!seats) return;
  const players = seated(v);
  const audience = v.players.filter(p => p.audience).length;
  let html = '';
  for (let n = 0; n < MAX_PLAYERS; n++) {
    const p = players[n];
    // Open seats invite people in the lobby; during a game they're just clutter.
    if (!p) { if (v.phase === 'lobby' || v.phase === 'overview') html += `<div class="seat empty"><div class="seat-face"></div><span>open</span></div>`; continue; }
    const isNew = !seenPlayers.has(p.id);
    const extra = seatExtras(v, p.id);
    const now = performance.now();
    const gained = knownMarks.has(p.id) ? newMarks(knownMarks.get(p.id), p.marks) : [];
    knownMarks.set(p.id, { ...p.marks });
    if (gained.length) {
      freshMarks.set(p.id, { ids: gained, at: now });
      sfx.play('ding', { delay: 0.2 });
    }
    const fresh = freshMarks.get(p.id);
    const age = fresh ? Math.round(now - fresh.at) : 0;
    const popping = fresh && age < FRESH_MS ? fresh : null;
    const pop = popping
      ? `<div class="mark-pop" style="--age:-${age}ms" data-testid="mark-pop">${popping.ids.map(id => esc(MARK_INFO[id].name)).join(' + ')}!</div>`
      : '';
    html += `<div class="seat ${isNew ? 'new' : ''} ${p.connected ? '' : 'away'} ${extra.cls}" data-player="${esc(p.name)}">
      <div class="seat-face">${avatarSvg(p.color, p.face, p.marks, popping?.ids, age)}</div>${pop}
      ${p.id === v.hostId ? '<div class="crown">HOST</div>' : ''}
      <span style="--pc:${p.color}">${esc(p.name)}</span>
      ${p.connected ? '' : '<div class="zzz">z z z</div>'}
      ${extra.html}
    </div>`;
  }
  html += `<div class="audience-count ${audience ? '' : 'hidden'}">🍿 ${audience} in the audience</div>`;
  seats.innerHTML = html;
  players.forEach(p => seenPlayers.add(p.id));
}
