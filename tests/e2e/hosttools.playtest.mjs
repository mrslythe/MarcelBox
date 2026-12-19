// Smoothness bot playtest, with the internet blocked: fonts from the game folder, the phone demo on
// every overview, open seats only in the lobby, "Get ready 3-2-1" on phones, the host's PAUSE (clock
// stands still, typing survives, time given back), and removing someone who went home.
// Run `npm run build` first. Usage: node tests/e2e/hosttools.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3137;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/hosttools-${Date.now()}`;
mkdirSync(OUT, { recursive: true });
const errors = [];
let checks = 0;
const ok = (cond, msg) => { if (!cond) throw new Error('FAILED: ' + msg); checks++; console.log('✓ ' + msg); };

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', CALLBACK_CHANCE: '0', NIGHT_LOG: 'off' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', d => errors.push('server: ' + d));
await new Promise((res, fail) => {
  server.stdout.on('data', d => String(d).includes('WHAMJAM is on') && res());
  server.on('exit', c => fail(new Error('server exited ' + c)));
  setTimeout(() => fail(new Error('server start timeout')), 15000);
});
const browser = await chromium.launch();
const offline = ctx => ctx.route(u => !u.href.startsWith(BASE), r => r.abort()); // no internet tonight
const watch = (page, label) => {
  page.on('pageerror', e => errors.push(`${label} page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !/net::ERR_FAILED|ERR_INTERNET/.test(m.text()) && errors.push(`${label} console: ${m.text()}`));
};
const shot = (page, label) => page.screenshot({ path: `${OUT}/${label}.png` });

try {
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  await offline(tvCtx);
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  await tv.goto(BASE);
  await tv.mouse.click(200, 200);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();
  const fonts = await tv.evaluate(async () => {
    const missing = [];
    for (const f of ['Bungee', 'Nunito', 'Permanent Marker', 'Monoton', 'Abril Fatface', 'Special Elite', 'Audiowide']) {
      const got = await document.fonts.load(`40px "${f}"`, 'WHAMJAM').catch(() => []);
      if (!got.length || got.some(x => x.status !== 'loaded')) missing.push(f);
    }
    return missing;
  });
  if (fonts.length) console.log('  missing fonts:', fonts);
  ok(fonts.length === 0, 'All 7 fonts load from the laptop with the internet blocked');

  const phones = [];
  for (const name of ['MARCEL', 'JESS', 'TONY', 'BRI']) {
    const ctx = await browser.newContext({ viewport: sizeOf('PHONE_SIZE', 390, 844), hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await offline(ctx);
    const page = await ctx.newPage();
    watch(page, name);
    await page.goto(`${BASE}/play?code=${code}`);
    await page.fill('input[name="name"]', name);
    await page.click('button.join-btn');
    await page.waitForSelector('.me-name');
    phones.push({ ctx, page, name });
  }
  const [marcel, jess, , bri] = phones;
  const host = marcel.page;
  ok(await tv.$$eval('.seat.empty', e => e.length) === 4, 'Lobby: 4 open seats invite more players');

  // ===== every overview has the phone demo =====
  for (let i = 0; i < 4; i++) {
    await host.tap(`.game-btn[data-index="${i}"]`);
    await host.waitForTimeout(400);
    if (!(await tv.$('.overview'))) await host.tap('button[data-act="select"]');
    await tv.waitForSelector('.overview');
    const frames = await tv.$$eval('[data-testid="phone-demo"] .pd-frame', e => e.length);
    const name = (await tv.textContent('.ov-title .wordmark')).trim();
    ok(frames === 3, `${name}: the overview shows "On your phone" in 3 steps`);
    if (i < 3) { await host.tap('button[data-act="back"]'); await host.waitForSelector('.game-btn'); }
  }
  await tv.waitForTimeout(2200);
  await shot(tv, '01-tv-overview-phone-demo');

  // ===== Fake Facts: get ready, then pause =====
  await host.tap('button[data-act="start"]');
  await tv.waitForSelector('[data-testid="fake-intro"]');
  ok(await tv.$$eval('.seat.empty', e => e.length) === 0, 'During a game the open seats are hidden');
  await jess.page.waitForSelector('[data-testid="phone-ready"]', { timeout: 15000 });
  const n = Number(await jess.page.textContent('#ready-ph .ready-n'));
  ok(n >= 1 && n <= 3, `Phones count down "GET READY ${n}" at the end of the intro`);
  await shot(jess.page, '02-phone-get-ready');
  await tv.waitForSelector('[data-testid="fake-write"]', { timeout: 15000 });
  await jess.page.waitForFunction(() => !document.getElementById('ready-ph'));
  ok(true, 'The bar goes away when writing starts');
  await jess.page.fill('.answer-form input', 'half a lie');

  ok(await jess.page.$('[data-testid="host-pause"]') === null, 'Only the host has a pause button');
  await host.tap('[data-testid="host-pause"]');
  await tv.waitForSelector('[data-testid="tv-paused"]');
  ok((await tv.textContent('[data-testid="tv-paused"]')).includes('MARCEL'), 'TV: PAUSED, and who can resume');
  await jess.page.waitForSelector('[data-testid="phone-paused"]');
  ok(true, 'Every phone shows PAUSED');
  await host.waitForSelector('[data-testid="host-resume"]');
  ok(true, 'The host\'s phone has a big RESUME');
  const before = await tv.textContent('.sp-secs');
  await tv.waitForTimeout(3200);
  ok(await tv.textContent('.sp-secs') === before, `The TV clock stands still while paused (${before}s)`);
  await tv.waitForTimeout(300);
  await shot(tv, '03-tv-paused');
  await shot(jess.page, '03-phone-paused');
  await shot(host, '03-host-paused');
  await host.tap('[data-testid="host-resume"]');
  await tv.waitForFunction(() => !document.querySelector('[data-testid="tv-paused"]'));
  await jess.page.waitForFunction(() => !document.getElementById('pause-ph'));
  ok(true, 'RESUME: TV and phones carry on');
  const after = Number(await tv.textContent('.sp-secs'));
  ok(after >= Number(before) - 2, `The clock got its time back (${before}s → ${after}s)`);
  ok(await jess.page.inputValue('.answer-form input') === 'half a lie', 'What JESS was typing is still there');

  // ===== BRI goes home; the host removes her =====
  await host.waitForSelector('button[data-move="quit"]', { timeout: 120000 });
  await host.tap('button[data-move="quit"]');
  await host.waitForTimeout(500);
  await host.tap('button[data-move="quit"]');
  await tv.waitForSelector('.lobby');
  await bri.ctx.close();
  await host.waitForSelector('[data-testid="away-panel"]', { timeout: 15000 });
  ok((await host.textContent('[data-testid="away-panel"]')).includes('Remove BRI'), 'Host phone: "Gone home? Remove BRI"');
  ok(await jess.page.$('[data-testid="away-panel"]') === null, 'Only the host sees it');
  await host.locator('[data-testid="away-panel"]').scrollIntoViewIfNeeded();
  await host.tap('[data-testid="remove-player"]');
  ok(await tv.$$eval('.seat:not(.empty)', e => e.length) === 4, 'One tap only arms it');
  await shot(host, '04-host-remove');
  await host.tap('[data-testid="remove-player"]');
  await tv.waitForFunction(() => document.querySelectorAll('.seat:not(.empty)').length === 3);
  ok(true, 'Second tap: BRI\'s seat is gone from the TV');
  await host.waitForFunction(() => !document.querySelector('[data-testid="away-panel"]'));
  ok(true, 'The panel goes away when nobody is away');

  if (errors.length) throw new Error('Browser/server errors:\n' + errors.join('\n'));
  console.log(`\nPASSED: ${checks} checks, 0 errors → ${OUT}`);
} catch (e) {
  console.error(e.message);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
