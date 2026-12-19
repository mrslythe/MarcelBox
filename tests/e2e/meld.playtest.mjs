// Mind Meld bot playtest: 1 TV + 8 seated phones + 1 audience phone play a whole game.
// Uses a small test pack and SMARTY_SPEED (scales every game's timers). Run `npm run build` first.
// Usage: node tests/e2e/meld.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3126;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/meld-${Date.now()}`;
const SPEED = 0.6; // intro 2.4 s, answer 15 s, reveal 6 s, scores 3.6 s
mkdirSync(OUT, { recursive: true });

const PACK = { prompts: Array.from({ length: 8 }, (_, i) => ({ left: 'Mild', right: 'A crime', clue: `Test clue number ${i + 1}` })) };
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
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', MELD_PACK: packPath, SMARTY_SPEED: String(SPEED) },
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
const tvPhase = (tv, phase, timeout = 25000) => tv.waitForSelector(`[data-testid="meld-${phase}"]`, { timeout });

/** Set the slider (like a drag) and tap LOCK IN. */
async function lockIn(phone, pos) {
  await phone.page.waitForSelector('.mm-slider input');
  await phone.page.$eval('.mm-slider input', (e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, pos);
  await phone.page.tap('button[data-move="lock"]');
}
/** Host taps NEXT if it's still there (the timer may have moved on by itself). */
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

  const names = ['MARCEL', 'JESS', 'TONY', 'BRI', 'KAT', 'DEV', 'LOU', 'SAM', 'POPCORN'];
  const phones = [];
  for (const n of names) { const p = await newPhone(n); await joinPhone(p, code); phones.push(p); }
  const [host] = phones;
  const players = phones.slice(0, 8);
  const audience = phones[8];
  await tv.waitForFunction(() => document.querySelector('.audience-count')?.textContent?.includes('1 in the audience'));

  // --- pick Mind Meld (channel 2) and start
  await host.page.tap('.game-btn[data-index="1"]');
  await tv.waitForSelector('.card.selected[data-index="1"]');
  await host.page.tap('button[data-act="select"]');
  await host.page.waitForSelector('button[data-act="start"]');
  await host.page.tap('button[data-act="start"]');

  // ===== ROUND 1: timer runs out, one silent player, audience nudges =====
  await tvPhase(tv, 'intro');
  check(true, 'START shows the Mind Meld round 1 intro');
  await tv.waitForTimeout(800);
  await shot(tv, '01-tv-intro');
  await host.page.waitForSelector('button[data-move="next"]');
  await host.page.tap('button[data-move="next"]');
  await tvPhase(tv, 'answer');
  check(true, 'Host NEXT skips to the answer phase');
  const secs = Number(await tv.textContent('.sp-secs'));
  check(secs > 5 && secs <= 16, `TV countdown is running (${secs}s)`);

  // A real drag: tap at 80% of the slider's width.
  await players[0].page.waitForSelector('.mm-slider input');
  await shot(players[0].page, '02-phone-slider');
  const box = await players[0].page.locator('.mm-slider input').boundingBox();
  await players[0].page.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height / 2);
  const dragged = Number(await players[0].page.$eval('.mm-slider input', e => e.value));
  check(dragged > 65 && dragged < 95, `Tapping the slider moves it (${dragged})`);
  await players[0].page.tap('button[data-move="lock"]');
  await players[0].page.waitForSelector('[data-testid="locked-in"]');
  check(true, 'Phone shows LOCKED IN! right after locking');

  const r1 = [null, 52, 48, 60, 45, 50, 10, undefined]; // MARCEL already locked; SAM stays silent
  for (let i = 1; i < 7; i++) await lockIn(players[i], r1[i]);
  await lockIn(audience, 100);
  await audience.page.waitForSelector('[data-testid="locked-in"]');
  check(true, 'Audience phone gets a slider too and locks in');
  await tv.waitForFunction(() => document.querySelectorAll('.seat .got-it').length === 7);
  check(true, 'TV seats show ✓ for the 7 players who locked in');
  await tv.waitForFunction(() => document.querySelector('.sp-bets')?.textContent?.includes('nudging'));
  check(true, 'TV says the audience is nudging');
  await shot(tv, '02-tv-answering');

  await tvPhase(tv, 'reveal', 25000);
  check(true, 'Timer runs out → reveal');
  const dots = await tv.$$eval('.mm-dot', els => els.length);
  check(dots === 7, `TV drops 7 faces on the scale (${dots})`);
  check(await tv.$('.mm-crowd') !== null, 'TV shows where the audience landed');
  check(await tv.$('.mm-meld') === null, 'No MIND MELD when people are spread out');
  await tv.waitForTimeout(4300);
  await shot(tv, '03-tv-reveal');
  await shot(players[1].page, '03-phone-reveal');
  const s1 = await tv.$$eval('.seat:not(.empty)', els => Object.fromEntries(els.map(e => [e.dataset.player, Number(e.querySelector('.seat-score')?.textContent)])));
  check(s1.SAM === 0, 'Silent player scores 0');
  check(s1.DEV > s1.LOU, `Closer to the group scores more (DEV ${s1.DEV} > LOU ${s1.LOU})`);

  await next(host);
  await tvPhase(tv, 'scores');
  await tv.waitForTimeout(1400);
  await shot(tv, '04-tv-scores');
  await next(host);

  // ===== ROUND 2: everyone close → MIND MELD, ends early =====
  await tvPhase(tv, 'intro');
  await next(host);
  await tvPhase(tv, 'answer');
  const t0 = Date.now();
  await Promise.all(players.map((p, i) => lockIn(p, 60 + i)));
  await tvPhase(tv, 'reveal', 5000);
  check(Date.now() - t0 < 6000, 'Everyone locked in → round ends early');
  check(await tv.$('.mm-meld') !== null, 'MIND MELD! banner when everyone is within 20');
  await tv.waitForTimeout(2500); // the reveal auto-ends at 6 s at this speed: screenshot well before that
  await shot(tv, '05-tv-mind-meld');

  // ===== ROUNDS 3–6 =====
  for (let round = 3; round <= 6; round++) {
    // Reveal, scores and the intro all end on their own here, and the sped-up intro is only 2.4 s:
    // a slow headless TV can miss it. So check the round number on whichever screen is up.
    // Don't tap through: a tap that lands as the TV auto-advances skips a screen (rounds 1–2 cover skipping).
    const onRound = await tv.waitForFunction(r => document.querySelector('.sp-round')?.textContent.includes(`${r}/6`), round, { timeout: 30000 }).then(() => true, () => false);
    check(onRound, `Round ${round} starts`);
    if (round === 6) {
      check((await tv.textContent('.sp-round')).includes('×2'), 'Round 6 is marked ×2 (double points)');
      if (await tv.$('[data-testid="meld-intro"]')) {
        check(await tv.isVisible('.sp-double'), 'Round 6 intro says DOUBLE POINTS');
        await tv.waitForTimeout(700);
        await shot(tv, '06-tv-intro-double');
      }
    }
    // No NEXT tap here: wait for the answer screen of this round (intro may carry a 3 s callback line).
    await tv.waitForFunction(r => document.querySelector('[data-testid="meld-answer"]') && document.querySelector('.sp-round')?.textContent.includes(`${r}/6`), round, { timeout: 30000 });
    // KAT always nails the middle; the rest wobble around it.
    await Promise.all(players.map((p, i) => lockIn(p, i === 4 ? 50 : 50 + (i % 2 ? 1 : -1) * (8 + i * 3))));
    await tvPhase(tv, 'reveal', 5000);
  }
  const doubled = await tv.$$eval('.mm-band span', els => Math.max(...els.map(e => Number(e.textContent))));
  check(doubled === 200, `Round 6 rings are worth double (bullseye ${doubled})`);
  await tvPhase(tv, 'scores', 30000); // reveal and scores end on their own (see rounds 3–6)

  // ===== FINAL =====
  await tvPhase(tv, 'final');
  const winner = (await tv.textContent('[data-testid="meld-winner"] .sp-name')).trim();
  check(winner === 'KAT', `Final crowns the mind reader (${winner})`);
  await tv.waitForTimeout(1500);
  await shot(tv, '07-tv-final');
  await players[4].page.waitForSelector('.my-place .res');
  await shot(players[4].page, '07-phone-winner');
  check(await players[1].page.$('button[data-move="again"]') === null, 'Only the host can PLAY AGAIN');
  await host.page.tap('button[data-move="again"]');
  await tvPhase(tv, 'intro');
  check((await tv.textContent('.sp-round')).includes('1/6'), 'PLAY AGAIN starts over at round 1');
  await host.page.tap('button[data-move="quit"]');
  await host.page.waitForTimeout(300);
  await host.page.tap('button[data-move="quit"]');
  await tv.waitForSelector('.lobby');
  check(true, 'Quit (two taps) goes back to the lobby');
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
