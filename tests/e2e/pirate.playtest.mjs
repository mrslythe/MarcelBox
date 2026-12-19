// Pirate broadcast bot playtest: 1 TV + 3 phones play Smarty Pants with the hijack forced on
// (PIRATE_CHANCE=1). MARCEL leads after round 1; Evil Zam hijacks round 2; JESS wins it with a deep
// answer and steals from MARCEL; Mr. Zam chases him off. Also: the host's on/off switch.
// Usage: node tests/e2e/pirate.playtest.mjs [outDir]   (run `npm run build` first)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3135;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/pirate-${Date.now()}`;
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
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '1', SMARTY_PACK: packPath, SMARTY_SPEED: '0.4' },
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

  // The host's switch
  const toggle = '[data-testid="pirate-toggle"]';
  await marcel.page.waitForSelector(toggle);
  ok((await marcel.page.textContent(toggle)).includes('ON'), 'The host sees "Evil Zam hijacks: ON" (on by default)');
  ok(await jess.page.$(toggle) === null, 'Only the host gets the switch');
  await marcel.page.tap(toggle);
  await marcel.page.waitForFunction(s => document.querySelector(s).textContent.includes('OFF'), toggle);
  ok(true, 'One tap turns it OFF');
  await marcel.page.tap(toggle);
  await marcel.page.waitForFunction(s => document.querySelector(s).textContent.includes('ON'), toggle);
  ok(true, 'Another tap turns it back ON');

  // ===== Smarty: round 1, MARCEL takes the lead =====
  await marcel.page.tap('button[data-act="select"]');
  await marcel.page.waitForSelector('button[data-act="start"]');
  await marcel.page.tap('button[data-act="start"]');
  await tvPhase(tv, 'intro');
  ok(await tv.$('[data-testid="pirate-intro"]') === null, 'Round 1 is a normal round');
  await next(marcel);
  await tvPhase(tv, 'answer');
  let prompt = (await tv.textContent('.sp-prompt')).trim();
  await answer(marcel, TOP[prompt]);
  await tvPhase(tv, 'scores', 60000);
  await next(marcel);

  // ===== round 2: the hijack =====
  await tv.waitForSelector('[data-testid="pirate-intro"]', { timeout: 30000 });
  ok(true, 'Static, then Evil Zam takes over the TV at round 2');
  ok((await tv.textContent('[data-testid="pirate-leader"]')).trim() === 'MARCEL', 'He names the leader: MARCEL');
  await marcel.page.waitForSelector('[data-testid="pirate-phone"]');
  ok((await marcel.page.textContent('[data-testid="pirate-phone"]')).includes('after YOUR points'), 'MARCEL\'s phone: "Evil Zam is after YOUR points!"');
  ok((await jess.page.textContent('[data-testid="pirate-phone"]')).includes('steal points from MARCEL'), 'JESS\'s phone: win it to steal from MARCEL');
  await tv.waitForTimeout(2600);
  await shot(tv, '01-tv-takeover');
  await shot(marcel.page, '01-phone-leader');

  await tvPhase(tv, 'answer', 30000);
  await tv.waitForSelector('[data-testid="pirate-badge"]');
  ok(true, 'During the round the TV keeps a PIRATE ROUND badge up');
  prompt = (await tv.textContent('.sp-prompt')).trim();
  await answer(marcel, TOP[prompt]);
  await answer(jess, DEEP[prompt]);
  await shot(tv, '02-tv-pirate-round');

  // The steal
  await tv.waitForSelector('[data-testid="pirate-result"]', { timeout: 60000 });
  const res = await tv.textContent('[data-testid="pirate-result"]');
  const m = res.match(/JESS stole (\d+) points from MARCEL/);
  ok(!!m && Number(m[1]) > 0, `The TV: "JESS stole ${m?.[1]} points from MARCEL!"`);
  await jess.page.waitForFunction(() => document.querySelector('[data-testid="pirate-phone"]')?.textContent.includes('You stole'));
  ok(true, 'JESS\'s phone: "You stole … points from MARCEL!"');
  await marcel.page.waitForFunction(() => document.querySelector('[data-testid="pirate-phone"]')?.textContent.includes('of your points'));
  ok(true, 'MARCEL\'s phone: "JESS stole … of your points!"');
  await tv.waitForTimeout(900);
  await shot(tv, '03-tv-steal');
  await shot(jess.page, '03-phone-thief');
  await tv.waitForFunction(() => document.querySelector('.pirate-evil-small')?.src.includes('chased'), null, { timeout: 6000 });
  ok(true, 'Then Mr. Zam chases him off the channel');
  await tv.waitForTimeout(350);
  await shot(tv, '04-tv-chased-off');

  // Back to normal
  await next(marcel);
  await tvPhase(tv, 'intro', 30000);
  await tv.waitForFunction(() => !document.querySelector('#pirate-layer [data-testid]'), null, { timeout: 5000 });
  ok(true, 'Round 3 is Mr. Zam\'s again (the pirate layer is gone)');
  ok(await jess.page.$('[data-testid="pirate-phone"]') === null, 'And the phones drop the pirate banner');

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
