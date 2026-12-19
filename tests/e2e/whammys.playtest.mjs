// WHAMMYs bot playtest: 1 TV + 3 phones play a Smarty game, then the host ends the night and the
// awards show runs: announce with nominees, reveal, host skips ahead, Player of the Night.
// JESS gives deep cuts and wins; TONY never answers. Run `npm run build` first.
// Usage: node tests/e2e/whammys.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3134;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/whammys-${Date.now()}`;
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
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', SMARTY_PACK: packPath, SMARTY_SPEED: '0.4' },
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
  page.on('pageerror', e => errors.push(`${label} page error: ${e.message}`));
  page.on('console', m => m.type() === 'error' && !m.text().includes('fonts.g') && errors.push(`${label} console: ${m.text()}`));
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
  ok(await marcel.page.$('[data-testid="end-night"]') === null, 'No END THE NIGHT before any game');

  // ===== one Smarty game =====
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
  await marcel.page.tap('button[data-move="back"]');
  await tv.waitForSelector('.lobby');

  // ===== end the night =====
  await marcel.page.waitForSelector('[data-testid="end-night"]');
  ok(await jess.page.$('[data-testid="end-night"]') === null, 'Only the host gets END THE NIGHT');
  await marcel.page.tap('[data-testid="end-night"]');
  await marcel.page.waitForTimeout(400);
  ok(await tv.$('.whammys') === null, 'One tap only arms it ("Tap again...")');
  await shot(marcel.page, '01-phone-end-night');
  await marcel.page.tap('[data-testid="end-night"]');


  // Award 1: announce
  await tvShow(tv, 'announce');
  const title1 = (await tv.textContent('[data-testid="whammy-title"]')).trim();
  ok(title1 === 'Deepest Cuts', `Award 1 is announced: "${title1}"`);
  ok(await tv.$$eval('.wh-nominee', e => e.length) >= 2, 'The nominees are shown');
  ok(await tv.$('[data-testid="whammy-winner"]') === null, 'No winner shown yet');
  await jess.page.waitForFunction(() => document.body.textContent.includes('You are nominated'));
  ok(true, 'Nominees\' phones say "You are nominated!"');
  await tv.waitForTimeout(900);
  await shot(tv, '02-tv-announce');

  // Award 1: reveal (by the clock)
  await tvShow(tv, 'reveal');
  ok((await tv.textContent('[data-testid="whammy-winner"]')).includes('JESS'), 'Revealed: JESS wins Deepest Cuts');
  ok((await tv.textContent('.wh-plaque')).includes('found 3 answers nobody else knew'), 'The plaque says why ("found 3 answers nobody else knew")');
  await jess.page.waitForSelector('[data-testid="whammy-me"]');
  ok(true, 'JESS\'s phone says THAT\'S YOU!');
  await tv.waitForTimeout(1200);
  await shot(tv, '03-tv-reveal');
  await shot(jess.page, '03-phone-thats-you');

  // Host skips ahead through the rest
  // (At test speed a reveal is short: the clock may get to award 2 just before the tap lands.)
  await marcel.page.tap('button[data-act="awardNext"]');
  await tv.waitForFunction(() => document.querySelector('.whammys')?.textContent.includes('The Blank Stare'));
  ok(true, 'The host taps NEXT: award 2 (The Blank Stare)');
  if (await tv.$('[data-testid="whammys-announce"]')) await marcel.page.tap('button[data-act="awardNext"]');
  await tvShow(tv, 'reveal');
  ok((await tv.textContent('[data-testid="whammy-winner"]')).includes('TONY'), 'TONY wins The Blank Stare');

  // Player of the Night
  await tvShow(tv, 'done', 30000);
  ok((await tv.textContent('[data-testid="whammy-champion"]')).includes('JESS'), 'Player of the Night: JESS');
  const list = await tv.textContent('[data-testid="whammy-list"]');
  ok(list.includes('Deepest Cuts') && list.includes('The Blank Stare'), 'The TV lists every WHAMMY of the night');
  ok(await tv.$$eval('.wh-trophy', e => e.length) === 4, 'All four trophies come out');
  await tv.waitForTimeout(2500);
  await shot(tv, '04-tv-player-of-the-night');
  await jess.page.waitForSelector('[data-testid="my-whammys"]');
  ok((await jess.page.textContent('[data-testid="my-whammys"]')).includes('Player of the Night'), 'JESS\'s phone lists her WHAMMYs');
  ok((await marcel.page.textContent('[data-testid="phone-awards"]')).includes('No WHAMMY tonight'), 'MARCEL got none and is told so');
  await shot(jess.page, '04-phone-my-whammys');

  // The movie poster of the night (the host jumps to it; it also comes by itself)
  if (await marcel.page.$('button[data-act="awardNext"]')) {
    ok((await marcel.page.textContent('button[data-act="awardNext"]')).includes('MOVIE POSTER'), 'The host\'s NEXT button now says MOVIE POSTER');
    await marcel.page.tap('button[data-act="awardNext"]');
  }
  await tv.waitForSelector('[data-testid="whammys-poster"]');
  await tv.waitForSelector('[data-testid="poster"][data-drawn="1"]', { timeout: 15000 });
  ok(true, 'The TV draws the movie poster');
  const blank = await tv.$eval('[data-testid="poster"]', c => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
    return lit < 200;
  });
  ok(!blank, 'The poster has the backdrop art and words on it (not blank)');
  const png = await tv.$eval('[data-testid="poster"]', c => c.toDataURL('image/png'));
  writeFileSync(resolve(OUT, '05-poster.png'), Buffer.from(png.split(',')[1], 'base64'));
  await tv.waitForTimeout(1500);
  await shot(tv, '05-tv-poster');
  await jess.page.waitForFunction(() => document.querySelector('[data-testid="poster-img"]')?.naturalWidth === 1080, null, { timeout: 15000 });
  ok(true, 'JESS\'s phone shows the poster as a picture (1080 wide, press and hold saves it)');
  const [dl] = await Promise.all([jess.page.waitForEvent('download'), jess.page.tap('[data-testid="save-poster"]')]);
  ok(/^whamjam-\d{4}-\d\d-\d\d\.png$/.test(dl.suggestedFilename()), `Save poster downloads ${dl.suggestedFilename()}`);
  ok((await jess.page.textContent('[data-testid="my-whammys"]')).includes('Player of the Night'), 'Her WHAMMYs are still listed under the poster');
  await jess.page.waitForTimeout(700);
  await shot(jess.page, '05-phone-poster');

  // Keep playing
  await marcel.page.tap('button[data-act="back"]');
  await tv.waitForSelector('.lobby');
  ok(true, 'The host can go back to the lobby and keep playing');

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
