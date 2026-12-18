// Mr. Zam: pose art + a little puppet controller.
// He "moves" like limited 90s TV animation: snappy pose swaps with a squash, a mouth that
// flaps while he talks, idle fidgets, and outlines that boil (see installBoil in common.ts).

export type Pose = 'wave' | 'talk' | 'point' | 'excited' | 'laugh' | 'think' | 'shocked' | 'costume';

export const ZAM_POSES: Record<Pose, string> = {
  wave: '/art/zam/wave.webp',
  talk: '/art/zam/talk.webp', // same pose as wave, mouth closed: used for lip flap and blinks
  point: '/art/zam/point.webp',
  excited: '/art/zam/excited.webp',
  laugh: '/art/zam/laugh.webp',
  think: '/art/zam/think.webp',
  shocked: '/art/zam/shocked.webp',
  costume: '/art/zam/wave.webp', // swapped per game by setCostume()
};

const GAMES = ['smarty-pants', 'mind-meld', 'odd-one-out', 'fake-facts'];
/** Reactions that have a costume version for every game. */
export const REACTIONS = ['excited', 'laugh', 'shocked'] as const;

/** Each game dresses Mr. Zam up: its intro pose, and his cheering, laughing and shocked faces. */
export function setCostume(gameId: string | null) {
  const dressed = gameId && GAMES.includes(gameId) ? gameId : null;
  ZAM_POSES.costume = dressed ? `/art/zam/costume-${dressed}.webp` : '/art/zam/wave.webp';
  for (const r of REACTIONS) ZAM_POSES[r] = dressed ? `/art/zam/${dressed}-${r}.webp` : `/art/zam/${r}.webp`;
}

const COSTUMES = GAMES.flatMap(id => [`/art/zam/costume-${id}.webp`, ...REACTIONS.map(r => `/art/zam/${id}-${r}.webp`)]);

export const ZAM_LOBBY_LINES = [
  'Hello, neighbor. Grab your phone and come on in.',
  'Scan the square thing. It does not bite. Usually.',
  'Everyone is welcome here. Even Kevin.',
  'Take your time. I have nowhere to be. Ever.',
];

export const ZAM_IDLE_LINES = [
  'I alphabetized my cardigans today. All one of them.',
  'Is it hot in here, or is it the static?',
  'Somebody pick a game before I start singing.',
  'I can see you through the TV. Just kidding. Mostly.',
  'Remember: there are no wrong answers. Except most of yours.',
];

export const ZAM_JOIN_LINES = [
  'Welcome, {name}! Wipe your feet.',
  'Oh good, {name} is here. Now it is a party.',
  '{name}! I have heard things about you.',
  'Hello, {name}. Please do not touch anything.',
];

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

export function preloadZam() {
  for (const src of [...Object.values(ZAM_POSES), ...COSTUMES]) { const i = new Image(); i.src = src; }
}

/** Drives whichever .zam element is on screen right now. */
export class Zam {
  private idleTimer?: number;
  private poseTimer?: number;
  private typeTimer?: number;
  private flapTimer?: number;
  private resting: Pose = 'wave';
  private busyUntil = 0;
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private root: HTMLElement) {}

  private get el() { return this.root.querySelector<HTMLElement>('.zam'); }
  private get img() { return this.root.querySelector<HTMLImageElement>('.zam-img'); }
  private get line() { return this.root.querySelector<HTMLElement>('.zam-line'); }

  /** Call after the screen is redrawn. */
  attach(restPose: Pose = 'wave', idle = true) {
    this.resting = restPose;
    this.setPose(restPose, false);
    clearInterval(this.idleTimer);
    if (idle) this.idleTimer = window.setInterval(() => this.fidget(), 3200);
  }

  setPose(pose: Pose, squash = true) {
    const img = this.img;
    if (!img) return;
    if (!img.src.endsWith(ZAM_POSES[pose])) img.src = ZAM_POSES[pose];
    img.dataset.pose = pose;
    if (squash && !this.still) {
      const el = this.el!;
      el.classList.remove('squash');
      void el.offsetWidth; // restart the animation
      el.classList.add('squash');
    }
  }

  /** Strike a pose for a while, then go back to resting. */
  react(pose: Pose, ms = 1400) {
    clearTimeout(this.poseTimer);
    this.setPose(pose);
    this.busyUntil = Date.now() + ms;
    this.poseTimer = window.setTimeout(() => this.setPose(this.resting), ms);
  }

  /** Type a line into the speech bubble with the mouth flapping, then hold a pose. */
  say(text: string, then: Pose = this.resting, holdMs = 1600) {
    const line = this.line;
    if (!line) return;
    clearTimeout(this.typeTimer);
    clearInterval(this.flapTimer);
    clearTimeout(this.poseTimer);
    const bubble = line.closest<HTMLElement>('.bubble');
    bubble?.classList.remove('bubble-pop');
    void bubble?.offsetWidth;
    bubble?.classList.add('bubble-pop');

    if (this.still) { line.textContent = text; this.setPose(then, false); return; }
    let i = 0;
    let open = true;
    this.busyUntil = Date.now() + text.length * 32 + holdMs;
    // Talking poses flap between open grin (wave) and closed mouth (talk).
    const talking = then === 'wave' || then === 'talk';
    this.flapTimer = window.setInterval(() => {
      open = !open;
      if (talking) this.setPose(open ? 'wave' : 'talk', false);
    }, 130);
    if (!talking) this.setPose(then);
    const step = () => {
      line.textContent = text.slice(0, ++i);
      if (i < text.length) this.typeTimer = window.setTimeout(step, 32);
      else {
        clearInterval(this.flapTimer);
        this.setPose(then, false);
        this.poseTimer = window.setTimeout(() => this.setPose(this.resting), holdMs);
      }
    };
    step();
  }

  welcome(name: string) {
    this.react('excited', 1100);
    window.setTimeout(() => this.say(pick(ZAM_JOIN_LINES).replace('{name}', name)), 250);
  }

  /** Small idle life: blinks, a look around, a hop, the odd random thought. */
  private idleCount = 0;
  private fidget() {
    if (this.still || Date.now() < this.busyUntil || !this.el) return;
    this.idleCount++;
    const roll = Math.random();
    if (this.resting === 'costume') { // stay in costume: only hop now and then
      if (roll < 0.3) { this.el.classList.remove('hop'); void this.el.offsetWidth; this.el.classList.add('hop'); }
      return;
    }
    if (this.idleCount % 6 === 0 && this.line) {
      this.say(pick(ZAM_IDLE_LINES), Math.random() < 0.5 ? 'think' : 'laugh', 1800);
    } else if (roll < 0.45) {
      this.react('talk', 140); // blink
    } else if (roll < 0.65) {
      this.react('think', 1600);
    } else if (roll < 0.8) {
      this.el.classList.remove('hop');
      void this.el.offsetWidth;
      this.el.classList.add('hop');
    }
  }

  stop() {
    clearInterval(this.idleTimer);
    clearTimeout(this.poseTimer);
    clearTimeout(this.typeTimer);
    clearInterval(this.flapTimer);
  }
}
