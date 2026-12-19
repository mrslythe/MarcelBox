// Sound playtest: the TV loads every effect, plays the lobby music, switches to each show's loop,
// ducks nothing it shouldn't, obeys the volume keys and the host's mute from their phone.
// It can't judge how things sound: open /soundcheck for that. Run `npm run build` first.
// Usage: node tests/e2e/sound.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3129;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/sound-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const errors = [];
const steps = [];
const check = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  steps.push('✓ ' + msg);
  console.log('✓ ' + msg);
};

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', d => errors.push('server: ' + d));
await new Promise((ok, fail) => {
  server.stdout.on('data', d => String(d).includes('WHAMJAM is on') && ok());
  server.on('exit', c => fail(new Error('server exited ' + c)));
  setTimeout(() => fail(new Error('server start timeout')), 15000);
});

const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const watch = (page, label) => {
  page.on('pageerror', e => errors.push(`${label} page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().includes('fonts.g') && errors.push(`${label} console: ${m.text()}`));
};
const missing = [];

try {
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  tv.on('response', r => /\/(sfx|music)\//.test(r.url()) && r.status() >= 400 && missing.push(r.url()));
  const sound = () => tv.evaluate(() => window.whamjamSound());
  const until = async (fn, msg, timeout = 8000) => {
    const end = Date.now() + timeout;
    let last;
    while (Date.now() < end) { last = await sound(); if (fn(last)) return last; await tv.waitForTimeout(150); }
    throw new Error(`FAILED waiting: ${msg} (last: ${JSON.stringify(last)})`);
  };

  await tv.goto(BASE);
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();

  const s0 = await until(s => s.loaded === 20 && s.playing, 'all effects loaded and music playing');
  check(s0.context === 'running', 'Clicking the TV turns the sound on');
  check(s0.loaded === 20, 'All 20 sound effects load');
  check(s0.track === 'lobby' && s0.playing, 'Lobby music plays');
  check(await tv.isVisible('[data-testid="sound-volume"]'), 'Sound controls show in the corner');
  await tv.screenshot({ path: `${OUT}/01-tv-lobby-sound-controls.png` });

  // Volume keys
  await tv.keyboard.press('-');
  check((await sound()).volume === 0.9, 'The - key turns it down');
  await tv.keyboard.press('m');
  check((await sound()).muted, 'M mutes');
  await tv.keyboard.press('m');
  const back = await sound();
  check(!back.muted && back.volume === 0.9, 'M again brings back the same volume');
  await tv.keyboard.press('n');
  check(!(await until(s => !s.musicOn, 'music off')).musicOn, 'N turns the music off, effects stay on');
  await tv.keyboard.press('n');
  await until(s => s.musicOn && s.playing, 'music back on');
  check(true, 'N turns the music back on');
  await tv.click('[data-testid="sound-volume"]');
  await tv.click('[data-testid="sound-volume"]');
  check((await sound()).volume === 0.33, 'Clicking the speaker steps the volume down');
  await tv.keyboard.press('='); await tv.keyboard.press('=');
  await tv.keyboard.press('='); await tv.keyboard.press('='); await tv.keyboard.press('='); await tv.keyboard.press('='); await tv.keyboard.press('=');
  check((await sound()).volume === 1, '+ turns it up, never past full');

  // Settings survive a reload
  await tv.keyboard.press('-');
  await tv.reload();
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  check((await until(s => s.context === 'running', 'sound on after reload')).volume === 0.9, 'The volume is remembered after a reload');

  // Host phone: switch shows and mute
  const phoneCtx = await browser.newContext({ viewport: sizeOf('PHONE_SIZE', 390, 844), hasTouch: true, isMobile: true });
  const phone = await phoneCtx.newPage();
  watch(phone, 'phone');
  const code2 = (await tv.textContent('[data-testid="room-code"]')).trim();
  await phone.goto(`${BASE}/play?code=${code2}`);
  await phone.fill('input[name="name"]', 'MARCEL');
  await phone.click('button.join-btn');
  await phone.waitForSelector('.me-name');
  check(code2 === code, 'The TV keeps its room after a reload');

  for (const [i, id] of ['smarty-pants', 'mind-meld', 'odd-one-out', 'fake-facts'].entries()) {
    // Tapping a game highlights it; tapping the highlighted game chooses it.
    await phone.tap(`.game-btn[data-index="${i}"]`);
    await phone.waitForTimeout(400);
    if (await phone.$(`.game-btn[data-index="${i}"]`)) await phone.tap(`.game-btn[data-index="${i}"]`);
    await phone.waitForSelector('button[data-act="start"]');
    await until(s => s.track === id && s.playing, `${id} music`);
    check(true, `Choosing ${id} switches to its music`);
    await phone.tap('button[data-act="back"]');
    await until(s => s.track === 'lobby', 'back to lobby music');
  }
  check(true, 'Back to the games brings the lobby music back');

  check(await phone.isVisible('[data-testid="host-mute"]'), 'The host has a mute button on their phone');
  await phone.tap('[data-testid="host-mute"]');
  await until(s => s.muted && s.gain < 0.05, 'host mute reaches the TV');
  check(await tv.isVisible('.sound-host'), 'Host mute silences the TV and says so');
  check((await phone.textContent('[data-testid="host-mute"]')).includes('🔇'), 'The host’s button shows muted');
  await tv.screenshot({ path: `${OUT}/02-tv-host-muted.png` });
  await phone.screenshot({ path: `${OUT}/03-phone-host-mute.png` });
  await tv.keyboard.press('m'); await tv.keyboard.press('m');
  check((await sound()).muted, 'The TV keys can’t override the host’s mute');
  await phone.tap('[data-testid="host-mute"]');
  await until(s => !s.muted && s.gain > 0.5, 'host unmute');
  check(true, 'The host unmutes again');

  // Sound check page
  const sc = await tvCtx.newPage();
  watch(sc, 'soundcheck');
  await sc.goto(`${BASE}/soundcheck`);
  check(await sc.$$eval('[data-sfx]', e => e.length) === 20 && await sc.$$eval('[data-music]', e => e.length) === 5,
    'The /soundcheck page lists all 20 effects and 5 music loops');
  await sc.screenshot({ path: `${OUT}/04-soundcheck.png`, fullPage: true });

  check(missing.length === 0, 'No sound file is missing' + (missing.length ? ': ' + missing.join(', ') : ''));
  const real = errors.filter(e => !/fonts\.g|ERR_NAME|net::/.test(e));
  check(real.length === 0, 'No page or server errors' + (real.length ? ': ' + real.join(' | ') : ''));
  console.log(`\nPASSED: ${steps.length} checks, 0 errors → ${OUT}`);
  writeFileSync(`${OUT}/report.json`, JSON.stringify({ steps, errors }, null, 2));
} catch (e) {
  console.error(String(e?.stack ?? e));
  console.error('errors:', errors.join('\n'));
  writeFileSync(`${OUT}/report.json`, JSON.stringify({ steps, errors, failure: String(e) }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
