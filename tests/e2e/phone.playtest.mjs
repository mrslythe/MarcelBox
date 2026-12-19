// Phone hardening playtest: real-phone situations around a Fake Facts round.
// Phones open the game over the Wi-Fi address (plain http, like game night), so the Wake Lock API is
// off and the keep-awake video has to do it. Vibrations are recorded, not felt. Checks: keep-awake,
// tap / your-turn / error buzzes, the iPhone tick fallback, a reload mid-answer keeps the draft and
// the seat, a lock-and-unlock reconnects at once, going offline and back, the sideways hint, and
// input sizes iPhones won't zoom into. Run `npm run build` first.
// Usage: node tests/e2e/phone.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3130;
const LAN_IP = Object.values(networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal)?.address;
const TV_BASE = `http://127.0.0.1:${PORT}`;
const BASE = `http://${LAN_IP ?? '127.0.0.1'}:${PORT}`; // what phones use on game night
const OUT = process.argv[2] ?? `playtest-output/phone-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const PACK = { facts: Array.from({ length: 6 }, (_, i) => ({ fact: `Fact ${i + 1}: people once used ____ as money.`, answer: `Answer ${i + 1}` })) };
const packPath = resolve(OUT, 'test-pack.json');
writeFileSync(packPath, JSON.stringify(PACK));

const errors = [];
const steps = [];
const check = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  steps.push('✓ ' + msg);
  console.log('✓ ' + msg);
};

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', FAKE_PACK: packPath },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', d => errors.push('server: ' + d));
await new Promise((ok, fail) => {
  server.stdout.on('data', d => String(d).includes('WHAMJAM is on') && ok());
  server.on('exit', c => fail(new Error('server exited ' + c)));
  setTimeout(() => fail(new Error('server start timeout')), 15000);
});

// Talk to the Wi-Fi address directly, as a phone on the home network would (no proxy in between).
const browser = await chromium.launch({ args: ['--no-proxy-server'] });
const watch = (page, label) => {
  page.on('pageerror', e => errors.push(`${label} page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().includes('fonts.g') && errors.push(`${label} console: ${m.text()}`));
};
// Record vibrations. `iphone: true` removes navigator.vibrate, like Safari.
const RECORD = `window.__vib = []; Navigator.prototype.vibrate = function (p) { window.__vib.push(p); return true; };`;
const IPHONE = `delete Navigator.prototype.vibrate;`;
async function newPhone(name, { iphone = false, landscape = false } = {}) {
  const size = landscape ? { width: 844, height: 390 } : sizeOf('PHONE_SIZE', 390, 844);
  const ctx = await browser.newContext({ viewport: size, screen: size, hasTouch: true, isMobile: true });
  await ctx.addInitScript(iphone ? IPHONE : RECORD);
  const page = await ctx.newPage();
  watch(page, name);
  return { ctx, page, name };
}
async function joinPhone(phone, code) {
  await phone.page.goto(`${BASE}/play?code=${code}`);
  await phone.page.fill('input[name="name"]', phone.name);
  await phone.page.tap('button.join-btn');
  await phone.page.waitForSelector('.me-name');
}
const vib = phone => phone.page.evaluate(() => window.__vib.map(p => JSON.stringify(p)));
const dbg = phone => phone.page.evaluate(() => window.whamjamPhone());
const tvPhase = (tv, phase, timeout = 30000) => tv.waitForSelector(`[data-testid="fake-${phase}"]`, { timeout });
const next = phone => phone.page.tap('button[data-move="next"]', { timeout: 1500 }).catch(() => {});
async function setHidden(page, hidden) {
  await page.evaluate(h => {
    Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

try {
  check(!!LAN_IP, `Phones use the Wi-Fi address (${BASE}), not localhost`);
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  await tv.goto(TV_BASE);
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();

  const host = await newPhone('MARCEL');
  const jess = await newPhone('JESS', { iphone: true });
  const tony = await newPhone('TONY');
  for (const p of [host, jess, tony]) await joinPhone(p, code);

  // ---- keep-awake ----
  const d0 = await dbg(host);
  check(!(await host.page.evaluate(() => window.isSecureContext)), 'Over the Wi-Fi address the page is plain http (no Wake Lock API)');
  check(d0.awake === 'video', `Joining (a tap) turns on keep-awake with the silent video fallback (${d0.awake})`);
  check(await host.page.evaluate(() => { const v = document.querySelector('video'); return !!v && !v.paused && v.muted; }), 'The keep-awake video is playing, muted');

  // ---- haptics ----
  check((await vib(host)).includes('12'), 'Android: a tap gives a short tick');
  await host.page.tap('.game-btn[data-index="3"]');
  await host.page.tap('button[data-act="select"]');
  await jess.page.waitForSelector('.me-name');
  check(await jess.page.evaluate(() => !('vibrate' in navigator) && !!document.querySelector('input[switch]')), 'iPhone (no vibrate API): the switch-tick fallback is installed');
  await host.page.waitForSelector('button[data-act="start"]');
  await host.page.tap('button[data-act="start"]');
  await tvPhase(tv, 'intro');
  await next(host);
  await tvPhase(tv, 'write');
  await host.page.waitForSelector('input[name="lie"]');
  await host.page.waitForFunction(() => window.__vib.some(p => JSON.stringify(p) === '[70,50,70]'));
  check(true, 'Your turn to write: the phone buzzes (long-short-long)');
  check(await host.page.evaluate(() => document.body.classList.contains('your-turn')), 'Your turn: the screen edge flashes yellow');
  await host.page.screenshot({ path: `${OUT}/01-phone-your-turn.png` });
  const answer = (await tv.textContent('[data-testid="fake-fact"]')).match(/Fact (\d+)/)[1];
  await host.page.fill('input[name="lie"]', `answer ${answer}`);
  await host.page.tap('button[data-move="lie"]');
  await host.page.waitForFunction(() => window.__vib.some(p => JSON.stringify(p) === '[30,40,30]'));
  check(true, 'A refused answer buzzes differently (short-short-short)');

  // ---- sizes iPhones won't zoom into ----
  const small = await host.page.$$eval('input[name]', els => els.filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.name));
  check(small.length === 0, 'Every text box is 16px or more (iPhones zoom in on smaller ones)');

  // ---- reload mid-answer keeps the draft and the seat ----
  await tony.page.fill('input[name="lie"]', 'Half a lie');
  await tony.page.waitForTimeout(200);
  const seatBefore = await tony.page.textContent('.me-name');
  await tony.page.reload();
  await tony.page.waitForSelector('input[name="lie"]');
  check((await tony.page.inputValue('input[name="lie"]')) === 'Half a lie', 'A reload mid-answer keeps what you were typing');
  check((await tony.page.textContent('.me-name')) === seatBefore, 'A reload keeps your seat (no new player)');
  check(await tv.$$eval('.seat:not(.empty)', e => e.length) === 3, 'The TV still shows 3 players');

  // ---- lock and unlock: a fresh connection right away ----
  const id1 = (await dbg(tony)).socketId;
  await setHidden(tony.page, true);
  await tony.page.waitForTimeout(4500);
  await setHidden(tony.page, false);
  await tony.page.waitForFunction(id => window.whamjamPhone().connected && window.whamjamPhone().socketId !== id, id1, { timeout: 5000 });
  check(true, 'Unlocking after a few seconds reconnects at once (fresh connection)');
  await tony.page.tap('button[data-move="lie"]');
  await tony.page.waitForSelector('[data-testid="lie-printed"]');
  check(true, 'After unlocking, the answer still goes through');
  await tony.page.evaluate(() => { window.__vib = []; });

  // ---- offline and back (Wi-Fi blip) ----
  await jess.ctx.setOffline(true);
  await jess.page.waitForSelector('#conn:not(.hidden)', { timeout: 20000 });
  check(true, 'Losing Wi-Fi shows "Reconnecting…"');
  await jess.page.screenshot({ path: `${OUT}/02-phone-reconnecting.png` });
  await jess.ctx.setOffline(false);
  await jess.page.waitForSelector('#conn.hidden', { state: 'attached', timeout: 15000 });
  await jess.page.waitForSelector('input[name="lie"]');
  check(true, 'Wi-Fi back: the phone reconnects to the same round');
  await jess.page.fill('input[name="lie"]', 'Seashells');
  const before = await jess.page.evaluate(() => document.querySelector('input[switch]')?.checked);
  await jess.page.tap('button[data-move="lie"]');
  check(await jess.page.evaluate(b => document.querySelector('input[switch]')?.checked !== b, before),
    'iPhone: tapping a button flips the hidden switch (Safari 18+ gives a light tick)');
  await host.page.fill('input[name="lie"]', 'Teeth');
  await host.page.tap('button[data-move="lie"]');
  await tvPhase(tv, 'pick');
  check(true, 'Everyone got their lie in: on to picking');
  check(await tony.page.evaluate(() => window.__vib.some(p => JSON.stringify(p) === '[70,50,70]')), 'Picking time buzzes again');

  // ---- sideways ----
  const side = await newPhone('LOU', { landscape: true });
  await side.page.goto(`${BASE}/play?code=${code}`);
  await side.page.waitForFunction(() => document.body.classList.contains('sideways'));
  check(true, 'A phone held sideways is asked to turn upright');
  await side.page.screenshot({ path: `${OUT}/03-phone-sideways.png` });
  check(!(await host.page.evaluate(() => document.body.classList.contains('sideways'))), 'An upright phone is left alone');

  const real = errors.filter(e => !/fonts\.g|ERR_NAME|net::|ERR_INTERNET_DISCONNECTED|websocket/i.test(e));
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
