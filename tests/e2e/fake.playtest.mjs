// Fake Facts bot playtest: 1 TV + 8 seated phones + 1 audience phone play a whole game.
// Round 1 checks the rules in detail (truth refused as a lie, a shared lie, own lie locked,
// audience half-points, exact scores). Rounds 2–4 run fast. Round 5 is double. Then play again + quit.
// Uses a small test pack. Run `npm run build` first. Usage: node tests/e2e/fake.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3128;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/fake-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const PACK = { facts: Array.from({ length: 7 }, (_, i) => ({ fact: `In test number ${i + 1}, scientists discovered ____ on the moon.`, answer: `Real answer ${i + 1}` })) };
const packPath = resolve(OUT, 'test-pack.json');
writeFileSync(packPath, JSON.stringify(PACK, null, 2));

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

const browser = await chromium.launch();
const watch = (page, label) => {
  page.on('pageerror', e => errors.push(`${label} page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().includes('fonts.g') && errors.push(`${label} console: ${m.text()}`));
};
async function newPhone(name) {
  const ctx = await browser.newContext({ viewport: sizeOf('PHONE_SIZE', 390, 844), hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watch(page, name);
  return { ctx, page, name };
}
async function joinPhone(phone, code) {
  await phone.page.goto(`${BASE}/play?code=${code}`);
  await phone.page.fill('input[name="name"]', phone.name);
  await phone.page.click('button.join-btn');
  await phone.page.waitForSelector('.me-name');
}
const shot = (page, label) => page.screenshot({ path: `${OUT}/${label}.png` });
const tvPhase = (tv, phase, timeout = 30000) => tv.waitForSelector(`[data-testid="fake-${phase}"]`, { timeout });
async function next(phone) {
  await phone.page.tap('button[data-move="next"]', { timeout: 1500 }).catch(() => {});
}
async function writeLie(phone, text) {
  await phone.page.waitForSelector('input[name="lie"]');
  await phone.page.fill('input[name="lie"]', text);
  await phone.page.tap('button[data-move="lie"]');
}
/** Tap the clipping whose text contains `text` (the last pick of a round ends it, so don't wait for PICKED). */
async function pickClip(phone, text) {
  await phone.page.locator('button[data-move="pick"]', { hasText: text.toUpperCase() }).first().tap();
  await phone.page.waitForFunction(() => document.querySelector('[data-testid="picked"]') || !document.querySelector('button[data-move="pick"]'));
}
const roundAnswer = async tv => {
  const n = (await tv.textContent('[data-testid="fake-fact"]')).match(/test number (\d+)/)[1];
  return `Real answer ${n}`;
};

try {
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  await tv.goto(BASE);
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();

  const names = ['MARCEL', 'JESS', 'TONY', 'BRI', 'KAT', 'DEV', 'LOU', 'SAM', 'POPCORN'];
  const phones = [];
  for (const n of names) { const p = await newPhone(n); await joinPhone(p, code); phones.push(p); }
  const players = phones.slice(0, 8);
  const [p0, p1, p2, p3, p4, p5, p6, p7] = players;
  const audience = phones[8];
  const host = p0;
  check(await audience.page.isVisible('.badge.aud'), '9th phone joins as audience');

  await host.page.tap('.game-btn[data-index="3"]');
  await host.page.tap('button[data-act="select"]');
  await host.page.waitForSelector('button[data-act="start"]');
  await shot(tv, '00-tv-overview');
  await host.page.tap('button[data-act="start"]');

  // ===== ROUND 1: the rules in detail =====
  await tvPhase(tv, 'intro');
  check((await tv.textContent('.sp-round')).includes('1/5'), 'Round 1 intro: the front page');
  await tv.waitForTimeout(1200);
  await shot(tv, '01-tv-intro');
  const answer1 = await roundAnswer(tv);
  await next(host);
  await tvPhase(tv, 'write');

  await writeLie(p0, answer1.toLowerCase());
  await p0.page.waitForFunction(() => document.querySelector('#toast.show')?.textContent?.includes('Too close to the truth'));
  check(true, 'A lie that is really the truth is refused ("Too close to the truth!")');
  await shot(p0.page, '02-phone-write');
  await p0.page.fill('input[name="lie"]', '');
  await writeLie(p0, 'Lie zero');
  await writeLie(p1, 'Chewing gum');
  await writeLie(p2, 'chewing  GUM.');
  await p1.page.waitForSelector('[data-testid="lie-printed"]');
  check(true, 'Phones show PRINTED! after sending a lie');
  await shot(p1.page, '02-phone-printed');
  await shot(tv, '02-tv-write');
  for (const [i, p] of players.entries()) if (i >= 3) await writeLie(p, `Lie number ${i}`);

  await tvPhase(tv, 'pick');
  check(await tv.$$eval('.ff-clip', e => e.length) === 8, 'Same lie twice = one clipping: 7 lies + the truth on the TV');
  const tvText = await tv.textContent('.ff-clips');
  check(tvText.includes(answer1.toUpperCase()), 'The truth is mixed in with the lies');
  check(await p1.page.isDisabled('button[data-move="pick"].mine'), 'Your own lie is locked on your phone');
  check(await p2.page.isDisabled('button[data-move="pick"].mine'), 'A shared lie is locked for both writers');
  await tv.waitForTimeout(900);
  await shot(tv, '03-tv-pick');
  await shot(p3.page, '03-phone-pick');

  await pickClip(audience, 'Lie zero');
  await pickClip(p0, answer1);
  await pickClip(p1, answer1);
  await pickClip(p2, 'Lie zero');
  await pickClip(p3, 'Chewing gum');
  await pickClip(p4, 'Chewing gum');
  await pickClip(p5, answer1);
  await pickClip(p6, 'Lie zero');
  await pickClip(p7, answer1);

  await tvPhase(tv, 'reveal');
  const seatBefore = await tv.$$eval('.seat .seat-score', e => e.map(x => x.textContent));
  check(seatBefore.every(x => x === '0'), 'Seat scores stay put during the reveal (no spoilers)');
  await tv.waitForTimeout(5200);
  await shot(tv, '04-tv-reveal-mid');
  await tv.waitForTimeout(6500);
  await shot(tv, '04-tv-reveal-end');
  check((await tv.textContent('[data-testid="fake-truth"]')).includes(answer1.toUpperCase()), 'The reveal stamps the truth TRUE!');
  check((await tv.$$eval('[data-testid="fake-lie"]', e => e.length)) === 2, 'The two lies people fell for get their own moment');
  check((await tv.$$eval('.ff-clip.dud', e => e.length)) === 5, 'Lies nobody bought are dimmed');
  check((await tv.textContent('.ff-clips')).includes('JESS & TONY'), 'The shared lie names both writers');
  await next(host);
  await tvPhase(tv, 'scores');
  const res = p => p.page.textContent('.my-result .res').then(t => t.trim());
  check(await res(p0) === '+225', 'MARCEL: truth 100 + fooled 2 players (100) + 1 audience (25) = +225');
  check(await res(p1) === '+200', 'JESS: truth 100 + shared lie fooled 2 (100) = +200');
  check(await res(p2) === '+100', 'TONY: shared lie fooled 2 = +100 (picked a lie)');
  check(await res(p3) === '0', 'BRI fell for a lie and fooled nobody: 0');
  await tv.waitForTimeout(1500);
  await shot(tv, '05-tv-scores');
  await shot(p0.page, '05-phone-result');
  check((await tv.textContent('[data-testid="fake-scores"]')).includes('225'), 'The scoreboard shows the new totals');
  await next(host);

  // ===== ROUNDS 2–4: quick =====
  for (let round = 2; round <= 4; round++) {
    await tvPhase(tv, 'intro');
    check((await tv.textContent('.sp-round')).includes(`${round}/5`), `Round ${round} intro`);
    const ans = await roundAnswer(tv);
    await next(host);
    await tvPhase(tv, 'write');
    for (const [i, p] of players.entries()) await writeLie(p, `Round ${round} lie ${i}`);
    await tvPhase(tv, 'pick');
    await pickClip(audience, ans);
    for (const p of players) await pickClip(p, ans);
    await tvPhase(tv, 'reveal');
    await next(host);
    await tvPhase(tv, 'scores');
    check(await res(p5) === '+100', `Round ${round}: everyone found the truth (+100)`);
    await next(host);
  }

  // ===== ROUND 5: double =====
  await tvPhase(tv, 'intro');
  check(await tv.isVisible('.sp-double'), 'Round 5 says DOUBLE POINTS');
  const ans5 = await roundAnswer(tv);
  await next(host);
  await tvPhase(tv, 'write');
  for (const [i, p] of players.entries()) await writeLie(p, `Final lie ${i}`);
  await tvPhase(tv, 'pick');
  await pickClip(p1, 'Final lie 0');
  for (const p of players) if (p !== p1) await pickClip(p, ans5);
  await tvPhase(tv, 'reveal');
  await next(host);
  await tvPhase(tv, 'scores');
  check(await res(p0) === '+300', 'Last round pays double: truth 200 + fooled 1 (100) = +300');
  await next(host);

  await tvPhase(tv, 'final');
  check(await tv.isVisible('[data-testid="fake-winner"]'), 'Final screen: TOP STORY with a winner');
  await tv.waitForTimeout(1200);
  await shot(tv, '06-tv-final');
  check(!(await p1.page.$('button[data-move="again"]')), 'Only the host can PLAY AGAIN');
  await host.page.tap('button[data-move="again"]');
  await tvPhase(tv, 'intro');
  check((await tv.textContent('.sp-round')).includes('1/5'), 'PLAY AGAIN starts over at round 1');
  await host.page.tap('button[data-move="quit"]');
  await host.page.tap('button[data-move="quit"]');
  await tv.waitForSelector('.lobby');
  check(true, 'Quit (two taps) goes back to the lobby');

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
