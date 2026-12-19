// Avatar marks bot playtest: 1 TV + 3 phones play Smarty Pants; faces pick up marks as it goes.
// JESS gives deep cuts (glasses, then a crown), TONY never answers (dunce cap, then cold sweat).
// Run `npm run build` first. Usage: node tests/e2e/avatars.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3132;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/avatars-${Date.now()}`;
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
/** Mark classes on a TV seat's face. */
const seatMarks = (tv, name) => tv.$$eval(`.seat[data-player="${name}"] .seat-face .mk`, els => els.map(e => [...e.classList].find(c => c.startsWith('mk-')).slice(3)).sort());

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
  ok((await seatMarks(tv, 'JESS')).length === 0, 'Faces start the night with no marks');

  await marcel.page.tap('button[data-act="select"]'); // Smarty Pants is highlighted first
  await marcel.page.waitForSelector('button[data-act="start"]');
  await marcel.page.tap('button[data-act="start"]');

  for (let round = 1; round <= 3; round++) {
    await tvPhase(tv, 'intro');
    await next(marcel);
    await tvPhase(tv, 'answer');
    const prompt = (await tv.textContent('.sp-prompt')).trim();
    await answer(marcel, TOP[prompt]);
    await answer(jess, DEEP[prompt]);
    // TONY never answers: the timer runs out.
    if (round < 3) {
      await tvPhase(tv, 'scores', 60000);
      ok((await seatMarks(tv, 'TONY')).length === 0, `Round ${round}: no marks yet`);
      await next(marcel);
    }
  }

  // Round 3 scores: TONY's third zero, JESS's third deep cut.
  await tvPhase(tv, 'scores', 60000);
  await tv.waitForSelector('.seat[data-player="TONY"] [data-testid="mark-pop"]');
  ok((await tv.textContent('.seat[data-player="TONY"] .mark-pop')).includes('Dunce cap'), 'Round 3 scores: TONY gets a DUNCE CAP pop-up on the TV');
  ok((await seatMarks(tv, 'TONY')).includes('dunce'), 'The dunce cap is drawn on TONY\'s face');
  ok((await seatMarks(tv, 'JESS')).includes('glasses'), 'JESS gets nerd glasses for 3 deep cuts');
  await tony.page.waitForFunction(() => document.querySelector('#toast.show')?.textContent?.includes('Dunce cap'));
  ok(true, 'TONY\'s phone says why: "Dunce cap (3 rounds with zero points)"');
  ok(await tony.page.$('.me-face .mk-dunce') !== null, 'TONY\'s phone header face wears it too');
  await tv.waitForTimeout(600);
  await shot(tv, '01-tv-marks-pop');
  await shot(tony.page, '01-phone-new-mark');
  await next(marcel);

  // Final: JESS wins, TONY came last.
  await tvPhase(tv, 'final');
  await tv.waitForSelector('.seat[data-player="JESS"] .mk-crown');
  ok(true, 'The winner gets a CROWN');
  ok((await seatMarks(tv, 'TONY')).includes('sweat'), 'Last place gets a COLD SWEAT');
  ok((await seatMarks(tv, 'MARCEL')).length === 0, 'MARCEL (middle, scored every round) has no marks');
  ok(await tv.$('.sp-winners .mk-crown') !== null, 'The crown shows on the final screen face too');
  await tv.waitForTimeout(1200);
  await shot(tv, '02-tv-final');
  await jess.page.waitForSelector('.me-face .mk-crown');
  ok(true, 'JESS\'s phone face has the crown');
  await shot(jess.page, '02-phone-crown');

  // Marks stay for the rest of the night.
  await marcel.page.tap('button[data-move="back"]');
  await tv.waitForSelector('.lobby');
  await tv.waitForTimeout(800);
  ok((await seatMarks(tv, 'JESS')).join() === 'crown,glasses', 'Back in the lobby, JESS still has crown + glasses');
  ok((await seatMarks(tv, 'TONY')).join() === 'dunce,sweat', 'and TONY still has dunce cap + sweat');
  await tv.waitForTimeout(3500);
  ok((await tv.$('[data-testid="mark-pop"]')) === null, 'No pop-ups replay later');
  await shot(tv, '03-tv-lobby-marks');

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
