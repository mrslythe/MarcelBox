// Sound check: hear every sound effect and music loop WHAMJAM uses, with where each one plays.
// Open /soundcheck on the TV laptop. Nothing here talks to the game server.
import { MUSIC_TRACKS, SFX_NAMES } from '../common.ts';

const WHERE: Record<string, string> = {
  tap: 'Someone joins; clues, picks and faces land on the board',
  cursor: 'Host moves between games; vote chips drop',
  select: 'Host chooses a game; the full Smarty Pants list; the Mind Meld target lands; an arrest',
  back: 'Back to the games',
  boop: 'Odd One Out: hung jury',
  buzzer: 'Wrong or empty answer; innocent suspect',
  tock: 'Last 5 seconds of a timer',
  'tock-last': 'The final second',
  ding: 'Points scored (higher and more notes for bigger points)',
  whoosh: 'A reveal slides in',
  flash: 'Fake Facts: FAKE!/TRUE! stamp',
  fanfare: 'Game start (fallback when a show has no fanfare)',
  'sting-smarty-pants': 'Smarty Pants: overview and round intros',
  'fanfare-smarty-pants': 'Smarty Pants: game start, winner',
  'sting-mind-meld': 'Mind Meld: overview and round intros',
  'fanfare-mind-meld': 'Mind Meld: game start, MIND MELD!, winner',
  'sting-odd-one-out': 'Odd One Out: overview and case intros',
  'fanfare-odd-one-out': 'Odd One Out: game start, faker caught, winner',
  'sting-fake-facts': 'Fake Facts: overview and round intros',
  'fanfare-fake-facts': 'Fake Facts: game start, the truth stamped, winner',
};
const MUSIC_WHERE: Record<string, string> = {
  lobby: 'Lobby and game picker',
  'smarty-pants': 'Smarty Pants',
  'mind-meld': 'Mind Meld',
  'odd-one-out': 'Odd One Out',
  'fake-facts': 'Fake Facts',
};

const app = document.getElementById('app')!;
app.innerHTML = `
  <h1>WHAMJAM sound check</h1>
  <p class="note">Tap play to hear each sound. To swap one, tell Claude its name and what you'd like instead.
  Music plays quieter during a game than it does here.</p>
  <h2>Sound effects</h2>
  ${SFX_NAMES.map(n => `<div class="row"><code>${n}</code><span>${WHERE[n] ?? ''}</span><button data-sfx="${n}">▶ Play</button></div>`).join('')}
  <h2>Music</h2>
  ${MUSIC_TRACKS.map(n => `<div class="row"><code>${n}</code><span>${MUSIC_WHERE[n] ?? ''}</span><button data-music="${n}">▶ Play</button></div>`).join('')}
  <p class="note credits">Music by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0.
  Sound effects by Kenney (kenney.nl), CC0. Full list in CREDITS.md.</p>`;

let playing: { el: HTMLAudioElement; btn: HTMLButtonElement } | undefined;
function stop() {
  if (!playing) return;
  playing.el.pause();
  playing.btn.textContent = '▶ Play';
  playing.btn.classList.remove('playing');
  playing = undefined;
}
app.addEventListener('click', e => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  const sfx = btn.dataset.sfx;
  if (sfx) { void new Audio(`/sfx/${sfx}.mp3`).play(); return; }
  const track = btn.dataset.music!;
  const same = playing?.btn === btn;
  stop();
  if (same) return;
  const el = new Audio(`/music/${track}.mp3`);
  el.loop = true;
  void el.play();
  btn.textContent = '■ Stop';
  btn.classList.add('playing');
  playing = { el, btn };
});
