// Phone care: keep the screen awake, buzz when it's your turn, survive locks, reloads and the keyboard.
// Everything here is best effort: a phone that can't do one of these still plays normally.

/** Moves that mean "the game is waiting on you" (not next/quit/peek). */
const ACTION_MOVES = ['bet', 'clue', 'guess', 'lie', 'lock', 'pick', 'submit', 'vote'];
const ACTION_SEL = ACTION_MOVES.map(m => `button[data-move="${m}"]:not(:disabled)`).join(', ');

/** True when the screen shows something this player still has to do. */
export const isMyTurn = (app: HTMLElement) => !!app.querySelector(ACTION_SEL);

// ---------- haptics ----------
// Android vibrates through navigator.vibrate. iPhones have no vibrate API, but Safari (18+) gives a
// light tick when a switch-style checkbox flips; that only works inside a tap, so it's for taps only.
let iosTick: HTMLLabelElement | undefined;
function installIosTick() {
  if ('vibrate' in navigator) return;
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  label.innerHTML = '<input type="checkbox" switch tabindex="-1" />';
  document.body.append(label);
  iosTick = label;
}

/** Vibrate (Android). Browsers only allow it once the person has tapped the page. */
export function vibrate(pattern: number | number[]) {
  if (!navigator.userActivation?.hasBeenActive) return false;
  return navigator.vibrate?.(pattern) ?? false;
}

/** A tiny tick for a button tap: vibration on Android, the switch tick on iPhone. Call it inside a tap. */
export function tapTick() {
  if ('vibrate' in navigator) vibrate(12);
  else iosTick?.click();
}

// ---------- keep the screen awake ----------
// The Wake Lock API needs HTTPS, and on game night phones open the laptop over plain http on the
// home Wi-Fi. So when it isn't there, a tiny silent looping video keeps the screen on instead.
type AwakeMode = 'wakelock' | 'video' | 'none';
class KeepAwake {
  mode: AwakeMode = 'none';
  private lock?: { released: boolean; release(): Promise<void>; addEventListener(t: 'release', f: () => void): void };
  private video?: HTMLVideoElement;

  async start() {
    if (this.mode === 'wakelock' && this.lock && !this.lock.released) return;
    const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<KeepAwake['lock']> } }).wakeLock;
    if (wl && window.isSecureContext && document.visibilityState === 'visible') {
      try {
        this.lock = await wl.request('screen');
        this.mode = 'wakelock';
        this.lock!.addEventListener('release', () => { if (this.mode === 'wakelock') this.mode = 'none'; });
        this.video?.pause();
        return;
      } catch { /* fall through to the video */ }
    }
    if (!this.video) {
      const v = document.createElement('video');
      v.src = '/keepawake.mp4';
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('aria-hidden', 'true');
      v.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none';
      document.body.append(v);
      this.video = v;
    }
    try {
      await this.video.play();
      this.mode = 'video';
    } catch {
      this.mode = 'none';
    }
  }
}
export const keepAwake = new KeepAwake();

// ---------- install ----------
interface CareOptions {
  /** Called when the phone comes back after being locked or in the background. */
  onWake: (awayMs: number) => void;
}

export function installPhoneCare({ onWake }: CareOptions) {
  installIosTick();

  // The first tap anywhere (joining counts) turns on keep-awake; browsers need a tap for the video.
  addEventListener('pointerdown', () => void keepAwake.start(), { capture: true });

  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    void keepAwake.start(); // the wake lock is dropped whenever the page hides
    onWake(hiddenAt ? Date.now() - hiddenAt : 0);
    hiddenAt = 0;
  });
  addEventListener('online', () => onWake(0));
  addEventListener('pageshow', e => { if (e.persisted) onWake(0); });

  // Keep the box you're typing in above the on-screen keyboard.
  const keepInputVisible = () => {
    const el = document.activeElement;
    if (el instanceof HTMLInputElement && el.type !== 'range') el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  window.visualViewport?.addEventListener('resize', keepInputVisible);
  addEventListener('focusin', () => window.setTimeout(keepInputVisible, 300));

  // "Turn your phone upright": by the device's orientation, not the viewport (the keyboard shrinks that).
  const checkOrientation = () => {
    const type = screen.orientation?.type ?? (Math.abs(Number((window as { orientation?: number }).orientation ?? 0)) === 90 ? 'landscape-primary' : 'portrait-primary');
    const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
    document.body.classList.toggle('sideways', phone && type.startsWith('landscape'));
  };
  screen.orientation?.addEventListener('change', checkOrientation);
  addEventListener('orientationchange', checkOrientation);
  checkOrientation();
}

// ---------- drafts ----------
// iPhones sometimes reload a tab that sat in the background. Keep what you were typing for this
// exact screen, so a reload or reconnect doesn't wipe a half-written answer.
const DRAFT_KEY = 'whamjam:draft';

export function saveDraft(screenKey: string, input: HTMLInputElement) {
  if (!input.name || input.type === 'range') return;
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ screenKey, name: input.name, value: input.value }));
}

export function restoreDraft(screenKey: string, app: HTMLElement) {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null') as { screenKey: string; name: string; value: string } | null;
    if (!d || d.screenKey !== screenKey) return;
    const input = app.querySelector<HTMLInputElement>(`input[name="${CSS.escape(d.name)}"]`);
    if (input && !input.value) input.value = d.value;
  } catch { /* ignore a bad draft */ }
}

export function clearDraft() {
  sessionStorage.removeItem(DRAFT_KEY);
}

/** Read-only snapshot for the bot playtests. */
export const careDebug = () => ({ awake: keepAwake.mode, hasVibrate: 'vibrate' in navigator, sideways: document.body.classList.contains('sideways') });
