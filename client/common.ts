// Bits shared by the TV and phone pages.

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Code-drawn doodle avatar: a wobbly blob in the player's color with one of four faces. */
export function avatarSvg(color: string, face: number): string {
  const faces = [
    // round eyes + smile
    '<circle cx="38" cy="44" r="7" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="62" cy="44" r="7" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="39" cy="45" r="3"/><circle cx="61" cy="45" r="3"/><path d="M38 64 Q50 74 62 64" fill="none" stroke="#111" stroke-width="4" stroke-linecap="round"/>',
    // sleepy eyes + o mouth
    '<path d="M30 46 Q38 40 46 46 M54 46 Q62 40 70 46" fill="none" stroke="#111" stroke-width="4" stroke-linecap="round"/><ellipse cx="50" cy="66" rx="6" ry="8" fill="#111"/>',
    // big uneven eyes + grin
    '<circle cx="36" cy="42" r="10" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="64" cy="45" r="7" fill="#fff" stroke="#111" stroke-width="3"/><circle cx="38" cy="44" r="3.5"/><circle cx="63" cy="46" r="2.5"/><path d="M34 62 L66 62 Q60 76 40 72 Z" fill="#fff" stroke="#111" stroke-width="3" stroke-linejoin="round"/>',
    // angry brows + flat mouth
    '<path d="M28 34 L44 40 M72 34 L56 40" stroke="#111" stroke-width="4" stroke-linecap="round"/><circle cx="38" cy="47" r="4"/><circle cx="62" cy="47" r="4"/><path d="M40 66 L60 64" stroke="#111" stroke-width="4" stroke-linecap="round"/>',
  ];
  return `<svg viewBox="0 0 100 100" class="avatar" aria-hidden="true">
    <path d="M50 6 C78 6 94 26 92 52 C90 80 74 95 50 94 C24 93 8 78 8 52 C8 24 24 6 50 6 Z"
      fill="${color}" stroke="#111" stroke-width="5" stroke-linejoin="round"/>
    ${faces[face % faces.length]}
  </svg>`;
}

/** The "line boil" filter: outlines jitter a few times a second like hand-drawn animation. */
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

/** Tiny synth sound effects, no files needed. Each play varies pitch a little so repeats stay fresh. */
export class Sfx {
  private ctx?: AudioContext;
  muted = false;

  unlock() {
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, slideTo?: number, gain = 0.18, delay = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    const vary = 1 + (Math.random() - 0.5) * 0.08;
    osc.type = type;
    osc.frequency.setValueAtTime(freq * vary, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo * vary, t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(amp).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  pop() { this.tone(520, 0.12, 'square', 880, 0.12); }
  tick() { this.tone(900, 0.05, 'triangle', undefined, 0.1); }
  select() { this.tone(300, 0.25, 'sawtooth', 1200, 0.1); this.tone(1200, 0.15, 'triangle', 1600, 0.08, 0.18); }
  back() { this.tone(700, 0.2, 'triangle', 250, 0.12); }
  boop() { this.tone(200, 0.18, 'square', 140, 0.1); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'square', undefined, 0.09, i * 0.11)); }
}
