// Test-night tools bot playtest: 1 TV + 3 phones play a Smarty game, the host skips to the movie
// poster, everyone rates the night on their phone (TV counts), and the night log on the "laptop"
// has the whole story (devices, phases, a phone error, feedback) and none of the typed answers.
// Run `npm run build` first. Usage: node tests/e2e/feedback.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3136;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/feedback-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const PACK = {
  categories: [
    { prompt: 'Name a color of the rainbow', items: ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Indigo', 'Violet'] },
    { prompt: 'Name a planet', items: ['Earth', 'Mars', 'Jupiter', 'Saturn', 'Venus', 'Mercury', 'Uranus', 'Neptune'] },
    { prompt: 'Name one of the seven dwarfs', items: ['Dopey', 'Grumpy', 'Sleepy', 'Sneezy', 'Happy', 'Bashful', 'Doc'] },
  ].map(c => ({ ...c, items: c.items.map(answer => ({ answer })) })),
};
const TOP = { 'Name a color of the rainbow': 'Red', 'Name a planet': 'Earth', 'Name one of the seven dwarfs': 'Dopey' };
const DEEP = { 'Name a color of the rainbow': 'Violet', 'Name a planet': 'Neptune', 'Name one of the seven dwarfs': 'Doc' };
const packPath = resolve(OUT, 'test-pack.json');
writeFileSync(packPath, JSON.stringify(PACK, null, 2));

const errors = [];
let checks = 0;
const ok = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  checks++;
  console.log('✓ ' + msg);
};

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', SMARTY_PACK: packPath, SMARTY_SPEED: '0.4', LOG_DIR: resolve(OUT, 'logs') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', d => errors.push('server: ' + d));
await new Promise((res, fail) => {
  server.stdout.on('data', d => String(d).includes('WHAMJAM is on') && res());
  server.on('exit', c => fail(new Error('server exited ' + c)));
  setTimeout(() => fail(new Error('server start timeout')), 15000);
});

const browser = await chromium.launch();
const watch = (page, label) => {
  page.on('pageerror', e => !e.message.includes('playtest boom') && errors.push(`${label} page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().includes('fonts.g') && !m.text().includes('playtest boom') && errors.push(`${label} console: ${m.text()}`));
};
async function newPhone(name) {
  const ctx = await browser.newContext({ viewport: sizeOf('PHONE_SIZE', 390, 844), hasTouch: true, isMobile: true, deviceScaleFactor: 2, acceptDownloads: true });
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
const tvPhase = (tv, phase, timeout = 30000) => tv.waitForSelector(`[data-testid="smarty-${phase}"]`, { timeout });
async function answer(phone, text) {
  await phone.page.waitForSelector('.answer-form input');
  await phone.page.fill('.answer-form input', text);
  await phone.page.tap('.answer-form button');
}
async function next(phone) {
  await phone.page.tap('button[data-move="next"]', { timeout: 1500 }).catch(() => {});
}
const tvShow = (tv, step, timeout = 20000) => tv.waitForSelector(`[data-testid="whammys-${step}"]`, { timeout });

try {
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  await tv.goto(BASE);
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();
  const phones = [];
  for (const n of ['MARCEL', 'JESS', 'TONY']) { const p = await newPhone(n); await joinPhone(p, code); phones.push(p); }
  const [marcel, jess, tony] = phones;

  // ===== one Smarty game (JESS types deep cuts) =====
  await marcel.page.tap('button[data-act="select"]');
  await marcel.page.waitForSelector('button[data-act="start"]');
  await marcel.page.tap('button[data-act="start"]');
  for (let round = 1; round <= 3; round++) {
    await tvPhase(tv, 'intro');
    await next(marcel);
    await tvPhase(tv, 'answer');
    const prompt = (await tv.textContent('.sp-prompt')).trim();
    await answer(marcel, TOP[prompt]);
    await answer(jess, DEEP[prompt]);
    await tvPhase(tv, 'scores', 60000);
    await next(marcel);
  }
  await tvPhase(tv, 'final');
  // A phone hits a JavaScript error: it should land in the night log.
  await tony.page.evaluate(() => setTimeout(() => { throw new Error('playtest boom'); }));
  await marcel.page.tap('button[data-move="back"]');
  await tv.waitForSelector('.lobby');

  // ===== straight to the poster =====
  await marcel.page.waitForSelector('[data-testid="end-night"]');
  await marcel.page.tap('[data-testid="end-night"]');
  await marcel.page.waitForTimeout(300);
  await marcel.page.tap('[data-testid="end-night"]');
  await tv.waitForSelector('.whammys');
  ok(await jess.page.$('[data-testid="feedback-card"]') === null, 'No feedback form during the awards');
  for (let i = 0; i < 12 && !(await tv.$('[data-testid="whammys-poster"]')); i++) {
    await marcel.page.tap('button[data-act="awardNext"]', { timeout: 3000 }).catch(() => {});
    await marcel.page.waitForTimeout(500);
  }
  await tv.waitForSelector('[data-testid="whammys-poster"]');
  await tv.waitForSelector('[data-testid="poster"][data-drawn="1"]', { timeout: 15000 });

  // ===== feedback on the phones =====
  await jess.page.waitForSelector('[data-testid="feedback-card"]');
  ok(true, 'The feedback form comes up under the poster on the phones');
  await jess.page.tap('[data-testid="feedback-jump"]');
  await jess.page.waitForFunction(() => { const r = document.querySelector('[data-testid="feedback-card"]').getBoundingClientRect(); return r.top >= -5 && r.top < innerHeight / 2; });
  ok(true, '"Rate tonight below" at the top scrolls down to the form');
  const games = await jess.page.$$eval('.fb-game span', els => els.map(e => e.textContent.trim()));
  ok(games.length === 1 && games[0] === 'Smarty Pants', `It asks about tonight's games only (${games.join(', ')})`);
  await tv.waitForFunction(() => document.querySelector('[data-testid="tv-feedback"]')?.textContent.includes('0 of 3'));
  ok(true, 'The TV says "Rate tonight on your phone: 0 of 3 done"');

  // Sending nothing is refused
  await tony.page.tap('[data-testid="feedback-send"]');
  await tony.page.waitForFunction(() => document.getElementById('toast')?.textContent.includes('Tap some stars'));
  ok(true, 'An empty form is refused ("Tap some stars first.")');

  // JESS: 5 stars and a best moment
  await jess.page.tap('.fb-game .fb-star[data-star="5"]');
  ok(await jess.page.$$eval('.fb-star.on', e => e.length) === 5, 'Tapping the 5th star lights all 5');
  await jess.page.fill('input[name="fb-best"]', 'Nobody else knew Neptune');
  await jess.page.locator('[data-testid="feedback-card"]').scrollIntoViewIfNeeded();
  await shot(jess.page, '01-phone-feedback');
  await jess.page.tap('[data-testid="feedback-send"]');
  await jess.page.waitForSelector('[data-testid="feedback-thanks"]');
  ok(true, 'JESS sends it: "Thanks! Feedback sent"');
  ok(await jess.page.$('[data-testid="feedback-jump"]') === null, 'The "Rate tonight" button goes away once sent');
  await tv.waitForFunction(() => document.querySelector('[data-testid="tv-feedback"]')?.textContent.includes('1 of 3'));
  ok(true, 'The TV counts it: 1 of 3');
  await jess.page.locator('[data-testid="feedback-thanks"]').scrollIntoViewIfNeeded();
  await shot(jess.page, '02-phone-thanks');
  ok(!(await tv.textContent('body')).includes('Neptune'), 'What she wrote is not on the TV');

  // She changes her mind
  await jess.page.tap('[data-fb-edit]');
  await jess.page.waitForSelector('[data-testid="feedback-card"]');
  ok(await jess.page.$$eval('.fb-star.on', e => e.length) === 5 && (await jess.page.inputValue('input[name="fb-best"]')) === 'Nobody else knew Neptune', 'Change my answers: her stars and words are still there');
  await jess.page.tap('.fb-game .fb-star[data-star="4"]');
  await jess.page.tap('[data-testid="feedback-send"]');
  await jess.page.waitForSelector('[data-testid="feedback-thanks"]');

  // The others
  await marcel.page.tap('.fb-game .fb-star[data-star="3"]');
  await marcel.page.fill('input[name="fb-change"]', 'Longer answer timer');
  await marcel.page.tap('[data-testid="feedback-send"]');
  await tony.page.tap('.fb-game .fb-star[data-star="2"]');
  await tony.page.tap('[data-testid="feedback-send"]');
  await tv.waitForFunction(() => document.querySelector('[data-testid="tv-feedback"]')?.textContent.includes('Everyone sent'));
  ok(true, 'Everyone sent: the TV says thank you');
  await tv.waitForTimeout(600);
  await shot(tv, '03-tv-poster-feedback');

  // ===== the night log =====
  await marcel.page.tap('button[data-act="back"]');
  await tv.waitForSelector('.lobby');
  await tv.waitForTimeout(300);
  const files = readdirSync(resolve(OUT, 'logs'));
  ok(files.length === 1 && /^whamjam-\d{4}-\d\d-\d\d-\d{4}-[A-Z]{4}\.jsonl$/.test(files[0]), `One night log file: ${files[0]}`);
  const text = readFileSync(resolve(OUT, 'logs', files[0]), 'utf8');
  const log = text.trim().split('\n').map(l => JSON.parse(l));
  const evs = name => log.filter(e => e.ev === name);
  ok(log[0].ev === 'open' && log[0].code === code, 'It starts with the room code');
  ok(evs('device').length === 3 && evs('device').every(e => /Chrome|Safari/.test(e.device)), 'Each phone\'s device is noted');
  ok(evs('phase').length >= 9 && evs('phase').slice(1).every(e => typeof e.prevSecs === 'number'), 'Every screen change, with how long the last one took');
  ok(evs('game-end')[0]?.winners.includes('JESS'), 'The game\'s end, scores and winner');
  ok(evs('screen-error').some(e => e.who === 'TONY' && e.message.includes('playtest boom')), 'TONY\'s phone error was written down');
  ok(evs('poster').length === 1 && evs('whammys').length === 1, 'The WHAMMYs and the poster');
  const fb = evs('feedback');
  ok(fb.length === 4 && fb.at(-1).who === 'TONY', 'All feedback sent (JESS twice)');
  ok(fb.some(e => e.who === 'JESS' && e.ratings['Smarty Pants'] === 4 && e.best === 'Nobody else knew Neptune'), 'JESS\'s final answer: 4 stars and her best moment');
  ok(fb.some(e => e.who === 'MARCEL' && e.change === 'Longer answer timer'), 'MARCEL\'s "one thing to change"');
  ok(!text.includes('Violet') && !text.includes('Dopey'), 'No typed game answers in the log');
  writeFileSync(resolve(OUT, 'night-log-sample.jsonl'), text);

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
