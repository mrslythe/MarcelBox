// Callbacks bot playtest: 1 TV + 3 phones play Smarty Pants, go back to the lobby for the
// "Previously on WHAMJAM..." recap, then play again: Mr. Zam quotes the first game at round intros.
// CALLBACK_CHANCE=1 so every eligible intro has one. Run `npm run build` first.
// Usage: node tests/e2e/callbacks.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3133;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/callbacks-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const PACK = {
  categories: [
    { prompt: 'Name a color of the rainbow', items: ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Indigo', 'Violet'] },
    { prompt: 'Name a planet', items: ['Earth', 'Mars', 'Jupiter', 'Saturn', 'Venus', 'Mercury', 'Uranus', 'Neptune'] },
    { prompt: 'Name one of the seven dwarfs', items: ['Dopey', 'Grumpy', 'Sleepy', 'Sneezy', 'Happy', 'Bashful', 'Doc'] },
  ].map(c => ({ ...c, items: c.items.map(answer => ({ answer })) })),
};
const WEIRD = { 'Name a color of the rainbow': 'Beige', 'Name a planet': 'Pluto', 'Name one of the seven dwarfs': 'Gandalf' };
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
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', SMARTY_PACK: packPath, SMARTY_SPEED: '0.4', CALLBACK_CHANCE: '1' },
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
  const ctx = await browser.newContext({ viewport: sizeOf('PHONE_SIZE', 390, 844), hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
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
try {
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  await tv.goto(BASE);
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();
  // Log every line Mr. Zam says (the full text, once the bubble has finished typing).
  await tv.evaluate(() => {
    window.__zam = [];
    setInterval(() => {
      const t = document.querySelector('.zam-line')?.textContent ?? '';
      if (t && t !== window.__zamTyping) { window.__zamTyping = t; return; }
      if (t && window.__zam.at(-1) !== t && !window.__zam.some(x => x.startsWith(t) && x !== t)) window.__zam.push(t);
    }, 150);
  });

  const phones = [];
  for (const n of ['MARCEL', 'JESS', 'TONY']) { const p = await newPhone(n); await joinPhone(p, code); phones.push(p); }
  const [marcel, jess, tony] = phones;
  ok(await tv.$('[data-testid="recap"]') === null, 'No recap before any game');

  let gameCount = 0;
  /** One Smarty game. Returns every line Mr. Zam said. */
  async function playGame(start) {
    await tv.evaluate(() => { window.__zam = []; });
    await marcel.page.tap(start);
    for (let round = 1; round <= 3; round++) {
      await tvPhase(tv, 'intro');
      if (round <= 2) await tv.waitForTimeout(round === 2 ? 3800 : 1500);
      if (round === 2) await shot(tv, `03-tv-intro-game${++gameCount}-round-${round}`);
      await tvPhase(tv, 'answer');
      const prompt = (await tv.textContent('.sp-prompt')).trim();
      await answer(marcel, TOP[prompt]);
      await answer(jess, DEEP[prompt]);
      await answer(tony, WEIRD[prompt]);
      await tvPhase(tv, 'scores', 60000);
      await next(marcel);
    }
    await tvPhase(tv, 'final');
    return tv.evaluate(() => window.__zam);
  }

  // ===== game 1: nothing to call back to yet =====
  await marcel.page.tap('button[data-act="select"]');
  await marcel.page.waitForSelector('button[data-act="start"]');
  const first = await playGame('button[data-act="start"]');
  ok(first.every(l => !/ago, /.test(l)), 'Game 1: no callbacks (nothing typed yet tonight)');

  // ===== back to the lobby: Previously on WHAMJAM =====
  await marcel.page.tap('button[data-move="back"]');
  await tv.waitForSelector('[data-testid="recap"]');
  ok(true, 'Back in the lobby, "Previously on WHAMJAM..." starts');
  await tv.waitForSelector('[data-testid="recap-line"]');
  ok((await tv.textContent('[data-testid="recap-line"]')).includes('JESS won Smarty Pants'), 'Card 1: the champion (JESS won Smarty Pants)');
  await tv.waitForTimeout(1200);
  await shot(tv, '01-tv-recap-champion');
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    const title = (await tv.textContent('.recap-kicker').catch(() => '')).trim();
    if (title) seen.add(title.toUpperCase());
    if (i === 1) await shot(tv, '02-tv-recap-moment');
    await tv.waitForTimeout(4200);
  }
  ok(seen.has('THE DEEP CUT') && seen.has('NOT ON THE LIST'), `The recap shows the night's moments (${[...seen].join(', ')})`);
  await tv.waitForSelector('[data-testid="recap"]', { state: 'detached', timeout: 8000 });
  ok(true, 'The recap ends by itself and the channels are back');
  await marcel.page.waitForTimeout(500);
  ok(await tv.$('[data-testid="recap"]') === null, 'It plays once');

  // ===== game 2: callbacks =====
  await marcel.page.tap('button[data-act="select"]');
  await marcel.page.waitForSelector('button[data-act="start"]');
  const second = await playGame('button[data-act="start"]');
  const calls = second.filter(l => /ago, (MARCEL|JESS|TONY) answered "/.test(l));
  ok(calls.length === 2, `Game 2: Mr. Zam quotes earlier answers at rounds 1 and 2 (${calls.length})`);
  console.log('    ' + calls.join('\n    '));
  ok(new Set(calls).size === calls.length, 'Never the same quote twice');
  ok(calls.every(l => /^(A few minutes ago|About .+ ago), /.test(l)), 'Each one says when it happened');

  // The recap for game 2 plays when they go back; switching channel cuts it short.
  await marcel.page.tap('button[data-move="back"]');
  await tv.waitForSelector('[data-testid="recap"]');
  await marcel.page.tap('button[data-act="move"][data-delta="1"]');
  await tv.waitForSelector('[data-testid="recap"]', { state: 'detached', timeout: 3000 });
  ok(true, 'The host moving the picker cuts the recap short');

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
