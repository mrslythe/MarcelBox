// Smarty Pants bot playtest: 1 TV + 8 seated phones + 1 audience phone play a whole game.
// Uses a small test pack (written to the output folder) so the bots know the answers, and
// SMARTY_SPEED so timers run faster. Run `npm run build` first.
// Usage: node tests/e2e/smarty.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3125;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/smarty-${Date.now()}`;
const SPEED = 0.5; // intro 2.5 s, answer 17.5 s, reveal step 1.2 s, board 4.5 s
mkdirSync(OUT, { recursive: true });

// Each category: [answer per player 0..7] for round answers. Index 7 only answers in rounds 2+.
const PACK = {
  categories: [
    { prompt: 'Name a color of the rainbow', items: ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Indigo', { answer: 'Violet', aliases: ['Purple'] }] },
    { prompt: 'Name a planet', items: ['Earth', 'Mars', 'Jupiter', 'Saturn', 'Venus', 'Mercury', 'Uranus', 'Neptune'] },
    { prompt: 'Name one of the seven dwarfs', items: ['Dopey', 'Grumpy', 'Sleepy', 'Sneezy', 'Happy', 'Bashful', 'Doc'] },
  ].map(c => ({ ...c, items: c.items.map(i => typeof i === 'string' ? { answer: i } : i) })),
};
const BOT_ANSWERS = {
  'Name a color of the rainbow': ['Red', 'Orange', 'yellow', 'Gren', 'Blue', 'red', 'Banana', 'purple'],
  'Name a planet': ['Earth', 'Mars', 'Jupiter', 'Saturnn', 'Venus', 'earth', 'Pluto', 'Neptune'],
  'Name one of the seven dwarfs': ['Dopey', 'Grumpy', 'Sleepy', 'Sneezey', 'Happy', 'dopey', 'Gandalf', 'Doc'],
};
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
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', SMARTY_PACK: packPath, SMARTY_SPEED: String(SPEED) },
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
const tvPhase = (tv, phase, timeout = 20000) => tv.waitForSelector(`[data-testid="smarty-${phase}"]`, { timeout });

async function answer(phone, text) {
  await phone.page.waitForSelector('.answer-form input');
  await phone.page.fill('.answer-form input', text);
  await phone.page.tap('.answer-form button');
}
/** Host taps NEXT if it's still there (the timer may have moved on by itself). */
async function next(phone) {
  await phone.page.tap('button[data-move="next"]', { timeout: 1500 }).catch(() => {});
}
const promptOf = tv => tv.textContent('.sp-prompt').then(t => t.trim());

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
  const [host] = phones;
  const players = phones.slice(0, 8);
  const audience = phones[8];
  await tv.waitForFunction(() => document.querySelector('.audience-count')?.textContent?.includes('1 in the audience'));
  check(true, '8 players seated + 1 in the audience');

  // --- pick Smarty Pants (channel 1) and start
  await tv.waitForSelector('.card.selected[data-index="0"]'); // the picker starts on channel 1
  await host.page.tap('button[data-act="select"]');
  await host.page.waitForSelector('button[data-act="start"]');
  await host.page.tap('button[data-act="start"]');

  // ===== ROUND 1 =====
  await tvPhase(tv, 'intro');
  check(true, 'START shows the Round 1 intro on the TV');
  await tv.waitForTimeout(900);
  await shot(tv, '01-tv-intro');
  await host.page.waitForSelector('button[data-move="next"]');
  await shot(host.page, '01-phone-host-intro');
  check(await phones[1].page.$('button[data-move="next"]') === null, 'Only the host phone has NEXT');
  await host.page.tap('button[data-move="next"]');

  await tvPhase(tv, 'answer');
  check(true, 'Host NEXT skips the intro to the answer phase');
  const p1 = await promptOf(tv);
  check(p1 in BOT_ANSWERS, `TV shows the prompt: "${p1}"`);
  const secs = Number(await tv.textContent('.sp-secs'));
  check(secs > 5 && secs <= 18, `TV countdown is running (${secs}s)`);
  await shot(players[0].page, '02-phone-answer');
  await audience.page.waitForSelector('.bet-btn');
  await shot(audience.page, '02-phone-audience-bet');
  // The audience bets on DEV (who will say the least known answer in round 1? no: LOU says a wrong one)
  await audience.page.tap('.bet-btn:nth-child(5)'); // KAT
  check(await audience.page.$('.answer-form') === null, 'Audience phone gets bets, not an answer box');

  // 7 of 8 answer; SAM stays quiet (and reloads the page mid-round to test reconnect)
  for (let i = 0; i < 7; i++) await answer(players[i], BOT_ANSWERS[p1][i]);
  await players[0].page.waitForSelector('[data-testid="got-it"]');
  check(true, 'Phone shows GOT IT! right after sending');
  await tv.waitForFunction(() => document.querySelectorAll('.seat .got-it').length === 7);
  check(true, 'TV seats show a check mark for the 7 players who answered');
  await players[7].page.reload();
  await players[7].page.waitForSelector('.answer-form input');
  check(true, 'A phone that reloads mid-round gets its answer box back');
  await shot(tv, '03-tv-answering');
  await shot(players[0].page, '03-phone-got-it');
  await tv.waitForFunction(() => document.querySelector('.sp-bets')?.textContent?.includes('KAT'));
  check(true, 'TV shows who the audience is betting on');

  // timer runs out → reveal
  await tvPhase(tv, 'reveal', 20000);
  check(true, 'When the timer runs out the reveal starts');
  await tv.waitForFunction(() => document.querySelectorAll('.sp-results li').length >= 4);
  await shot(tv, '04-tv-reveal-mid');
  await tvPhase(tv, 'board', 20000);
  const rows = await tv.$$eval('.sp-list li', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  check(rows.length === PACK.categories.find(c => c.prompt === p1).items.length, `Board shows the whole secret list (${rows.length} answers)`);
  await tv.waitForTimeout(1200);
  await shot(tv, '05-tv-board');
  await shot(players[4].page, '05-phone-board');
  // scores after round 1: BLUE / VENUS / HAPPY is item 4 for KAT; LOU (wrong) and SAM (silent) get 0.
  const scores1 = await tv.$$eval('.seat:not(.empty)', els => Object.fromEntries(els.map(e => [e.dataset.player, Number(e.querySelector('.seat-score')?.textContent)])));
  check(scores1.LOU === 0 && scores1.SAM === 0, 'Wrong answer and no answer score 0');
  check(scores1.MARCEL === scores1.DEV && scores1.MARCEL > 0, `Same answer (with different case) splits the points (MARCEL ${scores1.MARCEL} = DEV ${scores1.DEV})`);
  check(scores1.BRI > 0, `A typo still counts (BRI ${scores1.BRI})`);
  check(scores1.KAT > scores1.TONY && scores1.TONY > scores1.JESS, 'Less known answers score more');
  const called = await tv.textContent('.sp-called').catch(() => '');
  check(/audience/i.test(called), `Board says how the audience bet did ("${called.trim()}")`);

  await next(host);
  await tvPhase(tv, 'scores');
  await tv.waitForTimeout(1500);
  await shot(tv, '06-tv-scores');
  check(true, 'Host NEXT goes from the list to the scores');
  await next(host);

  // ===== ROUND 2: everyone answers → ends early =====
  await tvPhase(tv, 'intro');
  check((await tv.textContent('.sp-round')).includes('2/3'), 'Round 2 intro');
  await next(host);
  await tvPhase(tv, 'answer');
  const p2 = await promptOf(tv);
  check(p2 !== p1, `Round 2 has a new prompt ("${p2}")`);
  const t0 = Date.now();
  await Promise.all(players.map((p, i) => answer(p, BOT_ANSWERS[p2][i])));
  await tvPhase(tv, 'reveal', 5000);
  check(Date.now() - t0 < 6000, 'When everyone has answered the round ends early');
  await tvPhase(tv, 'board', 20000);
  await next(host);
  await tvPhase(tv, 'scores');
  await next(host);

  // ===== ROUND 3: double points =====
  await tvPhase(tv, 'intro');
  check(await tv.isVisible('.sp-double'), 'Round 3 intro says DOUBLE POINTS');
  await tv.waitForTimeout(900);
  await shot(tv, '07-tv-intro-double');
  await next(host);
  await tvPhase(tv, 'answer');
  const p3 = await promptOf(tv);
  await Promise.all(players.map((p, i) => answer(p, BOT_ANSWERS[p3][i])));
  await tvPhase(tv, 'board', 20000);
  const top = await tv.$eval('.sp-list li:last-child .sp-pts', e => Number(e.textContent));
  check(top === 200, `Round 3 points are doubled (top answer worth ${top})`);
  await next(host);
  await tvPhase(tv, 'scores');
  await next(host);

  // ===== FINAL =====
  await tvPhase(tv, 'final');
  const winner = (await tv.textContent('[data-testid="smarty-winner"] .sp-name')).trim();
  check(winner === 'SAM', `Final screen crowns the winner (${winner})`);
  await tv.waitForTimeout(1500);
  const trophy = await tv.$eval('[data-testid="trophy"]', i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 }));
  check(trophy.ok && trophy.src.endsWith('/smarty-pants.webp'), `Final screen shows the Smarty Pants trophy (${trophy.src})`);
  const zamSrc = await tv.$eval('.zam-img', i => i.getAttribute('src'));
  check(/\/art\/zam\/(smarty-pants-|costume-smarty)/.test(zamSrc), `Mr. Zam stays in costume on the final screen (${zamSrc})`);
  await shot(tv, '08-tv-final');
  await players[7].page.waitForSelector('.my-place .res');
  await shot(players[7].page, '08-phone-winner');
  await shot(host.page, '08-phone-host-final');
  check(await players[1].page.$('button[data-move="again"]') === null, 'Only the host can PLAY AGAIN');

  await host.page.tap('button[data-move="again"]');
  await tvPhase(tv, 'intro');
  check((await tv.textContent('.sp-round')).includes('1/3'), 'PLAY AGAIN starts a fresh game at round 1');
  const scoresAgain = await tv.$$eval('.seat .seat-score', els => els.map(e => Number(e.textContent)));
  check(scoresAgain.every(s => s === 0), 'Scores reset for the new game');

  // Quit needs two taps
  await host.page.tap('button[data-move="quit"]');
  await host.page.waitForTimeout(300);
  check(await tv.$('.smarty') !== null, 'One tap on Quit does nothing yet');
  await host.page.tap('button[data-move="quit"]');
  await tv.waitForSelector('.lobby');
  check(true, 'Second tap on Quit goes back to the lobby');
} catch (e) {
  errors.push(e.message);
  console.error(e.message);
} finally {
  await browser.close();
  server.kill();
}

const passed = errors.length === 0;
writeFileSync(`${OUT}/report.json`, JSON.stringify({ passed, steps, errors }, null, 2));
console.log(`\n${passed ? 'PASSED' : 'FAILED'}: ${steps.length} checks, ${errors.length} errors → ${OUT}`);
if (errors.length) console.log(errors.join('\n'));
process.exit(passed ? 0 : 1);
