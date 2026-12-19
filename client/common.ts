// Bits shared by the TV and phone pages.
import type { MarkId, Marks } from '../shared/marks.ts';

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const FACE_NAMES = [
  'ecstatic', 'shocked', 'furious', 'lovestruck', 'dizzy', 'sobbing', 'smug', 'terrified',
] as const;

const INK = 'stroke="#111" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"';
const MOUTH = '#4a0d1a';
const TONGUE = '#ff6b8a';
const TEAR = '#7fe0ff';
const heart = (x: number, y: number, s: number, fill = '#ff2e63') =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 4 C-6 -4 -14 2 -8 9 L0 16 L8 9 C14 2 6 -4 0 4 Z" fill="${fill}" ${INK}/>`;
const drop = (x: number, y: number, s = 1) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -8 C4 -2 6 2 6 5 A6 6 0 0 1 -6 5 C-6 2 -4 -2 0 -8 Z" fill="${TEAR}" ${INK}/>`;
const spiral = (x: number, y: number) =>
  `<g class="spin"><circle cx="${x}" cy="${y}" r="11" fill="#fff" ${INK}/><path d="M${x} ${y} m-1 0 a1.5 1.5 0 1 1 3 0 a3.5 3.5 0 1 1 -7 0 a5.5 5.5 0 1 1 11 0 a7.5 7.5 0 1 1 -15 0" fill="none" stroke="#111" stroke-width="2.2"/></g>`;

/** Eight zany expressions. Each seat gets its own; the CSS gives each one its own idle twitch. */
const FACES: string[] = [
  // 0 ecstatic: squeezed-shut eyes, giant open grin, blush, sparkle
  `<path d="M26 44 Q35 31 44 44 M56 44 Q65 31 74 44" fill="none" ${INK} stroke-width="5"/>
   <ellipse cx="22" cy="56" rx="7" ry="4" fill="${TONGUE}" opacity=".7"/><ellipse cx="78" cy="56" rx="7" ry="4" fill="${TONGUE}" opacity=".7"/>
   <path d="M24 54 Q50 58 76 54 Q74 90 50 90 Q26 90 24 54 Z" fill="${MOUTH}" ${INK}/>
   <path d="M28 56 L72 56 L70 63 L30 63 Z" fill="#fff"/><ellipse cx="50" cy="80" rx="13" ry="7" fill="${TONGUE}"/>
   <path class="twinkle" d="M92 4 L95 12 L103 15 L95 18 L92 26 L89 18 L81 15 L89 12 Z" fill="#fff" ${INK} stroke-width="2.5"/>`,
  // 1 shocked: mismatched bulging eyes, hair on end, tall O mouth, sweat
  `<path d="M38 8 L32 -6 M50 6 L50 -9 M62 8 L68 -6" ${INK} stroke-width="4"/>
   <path d="M20 22 Q32 14 44 22 M58 24 Q68 18 78 26" fill="none" ${INK}/>
   <circle cx="33" cy="40" r="14" fill="#fff" ${INK}/><circle cx="68" cy="42" r="10" fill="#fff" ${INK}/>
   <circle cx="34" cy="41" r="2.5"/><circle cx="67" cy="43" r="2"/>
   <ellipse cx="50" cy="74" rx="9" ry="14" fill="${MOUTH}" ${INK}/>${drop(90, 24, 0.9)}`,
  // 2 furious: crashing brows, gritted teeth, anger mark
  `<path d="M18 26 L46 40 M82 26 L54 40" ${INK} stroke-width="7"/>
   <circle cx="36" cy="46" r="6" fill="#fff" ${INK}/><circle cx="64" cy="46" r="6" fill="#fff" ${INK}/>
   <circle cx="38" cy="45" r="2.5"/><circle cx="62" cy="45" r="2.5"/>
   <rect x="28" y="60" width="44" height="18" rx="4" fill="#fff" ${INK}/>
   <path d="M28 69 L72 69 M39 60 L39 78 M50 60 L50 78 M61 60 L61 78" stroke="#111" stroke-width="2.5"/>
   <path class="vein" d="M84 4 Q88 12 96 12 M104 12 Q96 16 96 24 M96 34 Q92 26 84 26 M76 26 Q84 22 84 14" fill="none" stroke="#d0103a" stroke-width="4" stroke-linecap="round"/>`,
  // 3 lovestruck: heart eyes, wobbly grin, floating heart
  `${heart(34, 36, 1.15)}${heart(66, 36, 1.15)}
   <path d="M32 64 Q41 76 50 66 Q59 76 68 64" fill="none" ${INK} stroke-width="4.5"/>
   <path d="M60 70 Q63 80 60 84" fill="none" stroke="${TEAR}" stroke-width="3" stroke-linecap="round"/>
   <g class="float">${heart(92, 2, 0.7)}</g>`,
  // 4 dizzy: spinning spiral eyes, tongue flopped out, orbiting stars
  `${spiral(34, 42)}${spiral(66, 42)}
   <path d="M30 64 Q50 74 70 62" fill="none" ${INK} stroke-width="4"/>
   <path d="M56 67 Q58 86 68 84 Q74 78 66 65" fill="${TONGUE}" ${INK}/>
   <g class="orbit"><path d="M50 -6 L52 0 L58 0 L53 4 L55 10 L50 6 L45 10 L47 4 L42 0 L48 0 Z" fill="#ffe14d" ${INK} stroke-width="2"/></g>`,
  // 5 sobbing: shut eyes, waterfall tears, wobbly wail
  `<path d="M20 36 L42 28 M80 36 L58 28" ${INK} stroke-width="4"/>
   <path d="M24 46 Q34 38 44 46 M56 46 Q66 38 76 46" fill="none" ${INK} stroke-width="4.5"/>
   <path class="tears" d="M28 48 Q24 70 30 96 L38 96 Q34 70 38 48 Z M62 48 Q66 70 62 96 L70 96 Q76 70 72 48 Z" fill="${TEAR}" ${INK} stroke-width="2.5"/>
   <path d="M36 76 Q42 64 50 68 Q58 64 64 76 Q50 70 36 76 Z" fill="${MOUTH}" ${INK}/>`,
  // 6 smug: half-lidded eyes, one eyebrow up, sideways smirk, ting!
  `<path d="M26 38 L44 40" ${INK} stroke-width="4.5"/><path class="brow" d="M56 30 Q65 20 76 30" fill="none" ${INK} stroke-width="4.5"/>
   <path d="M26 48 A9 9 0 0 0 44 48 Z M56 48 A9 9 0 0 0 74 48 Z" fill="#fff" ${INK}/>
   <path d="M25 48 L45 48 M55 48 L75 48" stroke="#111" stroke-width="5" stroke-linecap="round"/>
   <circle cx="39" cy="52" r="2.5"/><circle cx="69" cy="52" r="2.5"/>
   <path d="M36 70 Q54 76 68 60" fill="none" ${INK} stroke-width="4.5"/><path d="M68 60 L72 62" ${INK}/>
   <path class="twinkle" d="M90 50 L94 46 M92 58 L98 58 M90 66 L94 70" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
  // 7 terrified: one huge eye one tiny, chattering zigzag teeth, cold sweat
  `<path d="M30 10 L26 -2 M44 6 L46 -8 M58 6 L56 -8 M72 10 L78 0" ${INK} stroke-width="3.5"/>
   <circle cx="34" cy="40" r="15" fill="#fff" ${INK}/><circle cx="36" cy="44" r="3"/>
   <circle cx="68" cy="44" r="5" fill="#fff" ${INK}/><circle cx="68" cy="44" r="1.5"/>
   <g class="chatter"><path d="M24 64 L76 64 L76 80 L24 80 Z" fill="${MOUTH}" ${INK}/>
   <path d="M24 64 L30 72 L36 64 L42 72 L48 64 L54 72 L60 64 L66 72 L72 64 L76 68 L76 80 L70 72 L64 80 L58 72 L52 80 L46 72 L40 80 L34 72 L28 80 L24 76 Z" fill="#fff" ${INK} stroke-width="2"/></g>
   ${drop(8, 30, 0.8)}${drop(94, 36, 0.8)}`,
];

/** What each mark looks like, drawn over the face. Order = drawing order (later ones on top). */
const MARK_ART: Record<MarkId, (count: number, marks: Marks) => string> = {
  sweat: () => `<g class="mk-slide">${drop(4, 26, 1.3)}</g>`,
  glasses: () => `<g fill="rgba(255,255,255,.3)" ${INK} stroke-width="5">
    <circle cx="33" cy="44" r="13"/><circle cx="67" cy="44" r="13"/></g>
    <path d="M46 42 Q50 38 54 42 M20 42 L8 38 M80 42 L92 38" fill="none" ${INK} stroke-width="5"/>`,
  mask: () => `<path d="M8 38 Q50 28 92 38 L90 52 Q70 58 58 48 Q50 43 42 48 Q30 58 10 52 Z" fill="#111"/>
    <ellipse cx="32" cy="44" rx="8" ry="5" fill="#fff"/><ellipse cx="68" cy="44" rx="8" ry="5" fill="#fff"/>
    <circle cx="34" cy="44" r="2.5"/><circle cx="70" cy="44" r="2.5"/>
    <path d="M90 40 Q100 34 104 42 M90 48 Q100 52 102 60" fill="none" stroke="#111" stroke-width="4" stroke-linecap="round"/>`,
  // (no rotate() here: the avatar CSS gives every <g> its own transform origin)
  bandage: () => `<path d="M66 12 L88 32 M88 12 L66 32" fill="none" stroke="#111" stroke-width="15" stroke-linecap="round"/>
    <path d="M66 12 L88 32 M88 12 L66 32" fill="none" stroke="#f6c79a" stroke-width="8" stroke-linecap="round"/>
    <rect x="73.5" y="18.5" width="7" height="7" fill="#e3a272"/>`,
  antennae: () => `<path d="M38 9 Q34 -4 24 -10 M62 9 Q66 -4 76 -10" fill="none" ${INK} stroke-width="4"/>
    <g class="mk-blink"><circle cx="23" cy="-11" r="6" fill="#5ff2c8" ${INK} stroke-width="3"/><circle cx="77" cy="-11" r="6" fill="#5ff2c8" ${INK} stroke-width="3"/></g>`,
  dunce: () => `<path d="M30 12 L60 -32 L70 10 Q50 16 30 12 Z" fill="#fff" ${INK}/>
    <path d="M45 -10 L64 -8 M37 1 L67 0" stroke="#ff5fa2" stroke-width="4"/>
    <circle cx="60" cy="-33" r="5" fill="#ff5fa2" ${INK} stroke-width="2.5"/>`,
  crown: n => `<g class="mk-shine"><path d="M28 12 L24 -12 L38 -1 L50 -18 L62 -1 L76 -12 L72 12 Z" fill="#ffd23f" ${INK}/>
    <circle cx="50" cy="3" r="4" fill="#ff5fa2" ${INK} stroke-width="2"/><circle cx="36" cy="5" r="3" fill="#5ff2c8" ${INK} stroke-width="2"/><circle cx="64" cy="5" r="3" fill="#5ff2c8" ${INK} stroke-width="2"/></g>
    ${n > 1 ? `<circle cx="84" cy="-8" r="10" fill="#fff" ${INK} stroke-width="3"/><text x="84" y="-3.5" text-anchor="middle" font-family="Bungee, sans-serif" font-size="13" fill="#111">${n}</text>` : ''}`,
  halo: (_n, m) => {
    const y = m.crown || m.dunce || m.antennae ? -24 : -8;
    return `<g class="mk-float"><ellipse cx="50" cy="${y}" rx="24" ry="6" fill="none" stroke="#111" stroke-width="9"/>
      <ellipse cx="50" cy="${y}" rx="24" ry="6" fill="none" stroke="#ffe14d" stroke-width="4.5"/></g>`;
  },
};
const MARK_ORDER: MarkId[] = ['sweat', 'glasses', 'mask', 'bandage', 'antennae', 'dunce', 'crown', 'halo'];

/**
 * Code-drawn doodle avatar: a wobbly blob in the player's color with one of eight zany faces, plus
 * the marks it has picked up tonight. `fresh` marks play a pop-in; `freshAge` (ms) keeps that
 * animation in step when the seat is redrawn mid-pop.
 */
export function avatarSvg(color: string, face: number, marks: Marks = {}, fresh: readonly string[] = [], freshAge = 0): string {
  const n = ((face % FACES.length) + FACES.length) % FACES.length;
  const extras = MARK_ORDER.filter(id => marks[id]).map(id =>
    `<g class="mk mk-${id}${fresh.includes(id) ? ' fresh' : ''}" style="--age:-${freshAge}ms">${MARK_ART[id](marks[id] ?? 1, marks)}</g>`).join('');
  return `<svg viewBox="-12 -12 124 124" class="avatar face-${n} ${FACE_NAMES[n]}" aria-hidden="true">
    <g class="face-body">
      <path d="M50 6 C78 6 94 26 92 52 C90 80 74 95 50 94 C24 93 8 78 8 52 C8 24 24 6 50 6 Z"
        fill="${color}" stroke="#111" stroke-width="5" stroke-linejoin="round"/>
      ${FACES[n]}${extras}
    </g>
  </svg>`;
}

/** Marks that went up between two snapshots of one player. */
export function newMarks(before: Marks | undefined, after: Marks | undefined): MarkId[] {
  if (!after) return [];
  return (Object.keys(after) as MarkId[]).filter(id => (after[id] ?? 0) > (before?.[id] ?? 0));
}

/** The "line boil" filter: outlines jitter a few times a second like hand-drawn animation. */
/** Which show's identity the page wears (themes.css); no attribute at all in the lobby. */
export function setBodyGame(gameId: string | null | undefined) {
  if (gameId) document.body.dataset.game = gameId;
  else delete document.body.dataset.game;
}

export function installBoil() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="boil"><feTurbulence id="boil-noise" type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="1"/>
    <feDisplacementMap in="SourceGraphic" scale="4"/></filter>`;
  document.body.prepend(svg);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const noise = svg.querySelector('#boil-noise')!;
  let seed = 1;
  setInterval(() => noise.setAttribute('seed', String((seed = (seed % 3) + 1))), 125);
}

/** Every sound file in client/public/sfx (CC0, see CREDITS.md). */
export const SFX_NAMES = [
  'tap', 'cursor', 'select', 'back', 'boop', 'buzzer', 'tock', 'tock-last', 'ding', 'whoosh', 'flash', 'fanfare',
  'sting-smarty-pants', 'fanfare-smarty-pants', 'sting-mind-meld', 'fanfare-mind-meld',
  'sting-odd-one-out', 'fanfare-odd-one-out', 'sting-fake-facts', 'fanfare-fake-facts',
] as const;
type SfxName = (typeof SFX_NAMES)[number];

/** One music loop per show plus the lobby (client/public/music, CC BY 4.0, see CREDITS.md). */
export const MUSIC_TRACKS = ['lobby', 'smarty-pants', 'mind-meld', 'odd-one-out', 'fake-facts'] as const;

const MUSIC_LEVEL = 0.32; // music sits under the sound effects and people talking
const DUCK_LEVEL = 0.35; // share of the music level left while a sting or fanfare plays

/**
 * The TV's sound: sample-based effects plus a music loop per show, through one volume control.
 * Each effect varies its pitch a little so repeats stay fresh. Stings and fanfares duck the music.
 */
export class Sfx {
  private ctx?: AudioContext;
  private master?: GainNode;
  private fx?: GainNode;
  private buffers = new Map<string, AudioBuffer>();
  private music?: Music;
  /** Which show's stings and fanfares to use (the selected game id, or '' for the lobby). */
  show = '';
  private _volume = 1;
  private _muted = false;
  private _musicOn = true;

  get muted() { return this._muted; }
  set muted(m: boolean) { this._muted = m; this.applyVolume(); }
  get volume() { return this._volume; }
  set volume(v: number) { this._volume = Math.max(0, Math.min(1, v)); this.applyVolume(); }
  get musicOn() { return this._musicOn; }
  set musicOn(on: boolean) { this._musicOn = on; this.music?.enable(on); }
  /** Paused: the music drops to a murmur. */
  hush(on: boolean) { this.music?.hush(on); }

  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.fx = this.ctx.createGain();
      this.fx.connect(this.master);
      this.applyVolume();
      this.music = new Music(this.ctx, this.master);
      this.music.enable(this._musicOn);
      for (const n of SFX_NAMES) void this.load(n);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Switch the music to this show's loop ('' = lobby). Crossfades; a no-op if it's already playing. */
  track(gameId: string) {
    this.music?.play((MUSIC_TRACKS as readonly string[]).includes(gameId) ? gameId : 'lobby');
  }

  /** Read-only snapshot for the bot playtests. */
  debug() {
    return {
      context: this.ctx?.state ?? 'none',
      loaded: this.buffers.size,
      gain: this.master?.gain.value ?? 0,
      muted: this._muted,
      volume: this._volume,
      ...(this.music?.debug() ?? { track: '', playing: false, musicOn: this._musicOn }),
    };
  }

  private applyVolume() {
    if (!this.ctx || !this.master) return;
    const v = this._muted ? 0 : this._volume ** 2; // squared so the steps sound even
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  private async load(name: string) {
    try {
      const res = await fetch(`/sfx/${name}.mp3`);
      if (!res.ok) return;
      this.buffers.set(name, await this.ctx!.decodeAudioData(await res.arrayBuffer()));
    } catch { /* a missing sound is never fatal */ }
  }

  /** Play a sample. Returns its length in seconds (0 if it couldn't play). */
  play(name: SfxName, opts: { rate?: number; gain?: number; delay?: number; vary?: boolean } = {}) {
    const buf = this.buffers.get(name);
    if (!buf || !this.ctx || !this.fx || this.ctx.state !== 'running') return 0;
    const src = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    src.buffer = buf;
    src.playbackRate.value = (opts.rate ?? 1) * (opts.vary === false ? 1 : 1 + (Math.random() - 0.5) * 0.08);
    amp.gain.value = opts.gain ?? 0.8;
    src.connect(amp).connect(this.fx);
    src.start(this.ctx.currentTime + (opts.delay ?? 0));
    return buf.duration / src.playbackRate.value;
  }

  private big(name: SfxName) {
    const dur = this.play(name, { gain: 1, vary: false });
    if (dur) this.music?.duck(dur + 0.3);
  }

  /** TV static: a burst of filtered noise (the pirate broadcast). */
  staticNoise(seconds = 1) {
    if (!this.ctx || !this.fx || this.ctx.state !== 'running') return;
    const n = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / 900));
    const src = this.ctx.createBufferSource();
    const band = this.ctx.createBiquadFilter();
    const amp = this.ctx.createGain();
    src.buffer = buf;
    band.type = 'bandpass';
    band.frequency.value = 2400;
    band.Q.value = 0.7;
    const t = this.ctx.currentTime;
    amp.gain.setValueAtTime(0.5, t);
    amp.gain.linearRampToValueAtTime(0.35, t + seconds * 0.7);
    amp.gain.linearRampToValueAtTime(0, t + seconds);
    src.connect(band).connect(amp).connect(this.fx);
    src.start(t);
    this.music?.duck(seconds + 0.2);
  }

  pop() { this.play('tap', { gain: 0.7 }); }
  tick() { this.play('cursor', { gain: 0.7 }); }
  select() { this.play('select'); }
  back() { this.play('back'); }
  boop() { this.play('boop'); }
  buzzer() { this.play('buzzer'); }
  whoosh() { this.play('whoosh', { gain: 0.6 }); }
  /** A quick camera flash (Fake Facts stamps). */
  flash() { this.play('flash'); }
  /** Countdown tick for the last seconds. */
  tock(last = false) { this.play(last ? 'tock-last' : 'tock', { vary: false }); }
  /** Higher and more of them the more points. */
  ding(points: number) {
    const n = points >= 150 ? 4 : points >= 70 ? 3 : 2;
    for (let i = 0; i < n; i++) this.play('ding', { rate: 2 ** (i / 4), delay: i * 0.08, gain: 0.7 });
  }
  /** The current show's big-moment jingle (game start, winners, perfect rounds). */
  fanfare() {
    this.big((SFX_NAMES as readonly string[]).includes(`fanfare-${this.show}`) ? (`fanfare-${this.show}` as SfxName) : 'fanfare');
  }
  /** Each game's signature sound, played on its overview and round intros. */
  sting(gameId: string) {
    const name = `sting-${gameId}`;
    if ((SFX_NAMES as readonly string[]).includes(name)) this.big(name as SfxName);
  }
}

/** Looping music through Web Audio, so it can crossfade between shows and duck under stings. */
class Music {
  private current?: { name: string; el: HTMLAudioElement; gain: GainNode };
  private on = true;
  private duckUntil = 0;

  constructor(private ctx: AudioContext, private out: AudioNode) {}

  enable(on: boolean) {
    this.on = on;
    if (!this.current) return;
    if (on) void this.current.el.play().catch(() => {});
    this.level(this.current.gain, on ? this.target() : 0, 0.4);
    if (!on) window.setTimeout(() => !this.on && this.current?.el.pause(), 1200);
  }

  play(name: string) {
    if (this.current?.name === name) return;
    const old = this.current;
    if (old) {
      this.level(old.gain, 0, 0.5);
      window.setTimeout(() => { old.el.pause(); old.gain.disconnect(); }, 2500);
    }
    const el = new Audio(`/music/${name}.mp3`);
    el.loop = true;
    el.preload = 'auto';
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    this.ctx.createMediaElementSource(el).connect(gain).connect(this.out);
    this.current = { name, el, gain };
    if (!this.on) return;
    void el.play().catch(() => {});
    this.level(gain, this.target(), 0.6);
  }

  /** Turn the music right down while the game is paused (and back up after). */
  hush(on: boolean) {
    if (!this.current || !this.on) return;
    this.level(this.current.gain, on ? MUSIC_LEVEL * 0.25 : this.target(), 0.5);
  }

  /** Dip the music for a few seconds, then bring it back. */
  duck(seconds: number) {
    if (!this.current || !this.on) return;
    const until = this.ctx.currentTime + seconds;
    this.duckUntil = Math.max(this.duckUntil, until);
    const g = this.current.gain.gain;
    g.cancelScheduledValues(this.ctx.currentTime);
    g.setTargetAtTime(MUSIC_LEVEL * DUCK_LEVEL, this.ctx.currentTime, 0.06);
    g.setTargetAtTime(MUSIC_LEVEL, this.duckUntil, 0.4);
  }

  debug() {
    return { track: this.current?.name ?? '', playing: !!this.current && !this.current.el.paused, musicOn: this.on };
  }

  private target() { return this.ctx.currentTime < this.duckUntil ? MUSIC_LEVEL * DUCK_LEVEL : MUSIC_LEVEL; }

  private level(gain: GainNode, to: number, timeConstant: number) {
    gain.gain.cancelScheduledValues(this.ctx.currentTime);
    gain.gain.setTargetAtTime(to, this.ctx.currentTime, timeConstant);
  }
}

/** Server clock as seen from this screen: views carry serverNow, deadlines are server times. */
export class Clock {
  private offset = 0;
  sync(serverNow: number) { this.offset = serverNow - Date.now(); }
  now() { return Date.now() + this.offset; }
  /** Whole seconds left (rounded up), or null when there is no deadline. */
  secondsLeft(deadline: number | null) {
    return deadline === null ? null : Math.max(0, Math.ceil((deadline - this.now()) / 1000));
  }
}

/** Send this screen's JavaScript errors to the server's night log (a handful at most). */
export function reportErrors(socket: { connected: boolean; emit: (ev: string, data: unknown) => unknown }, page: 'tv' | 'phone') {
  let sent = 0;
  const send = (message: string, where: string) => {
    if (sent++ >= 10 || !socket.connected) return;
    socket.emit('client:error', { page, message: message.slice(0, 500), where: where.slice(0, 200) });
  };
  window.addEventListener('error', e => send(String(e.message), `${String(e.filename ?? '').split('/').pop()}:${e.lineno}:${e.colno}`));
  window.addEventListener('unhandledrejection', e => send(String((e.reason as Error)?.message ?? e.reason), 'promise'));
}
