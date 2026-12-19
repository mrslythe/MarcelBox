// Odd One Out bot playtest: 1 TV + 8 seated phones + 1 audience phone play a whole game.
// Round 1: faker caught, guesses the word (steal). Round 2: wrong arrest (faker escapes).
// Round 3: tie = hung jury. Round 4 (double): caught, wrong guess. Then play again + quit.
// Uses a small test pack. Run `npm run build` first. Usage: node tests/e2e/odd.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3127;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/odd-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const WORDS = ['Handcuffs', 'Pedialyte', 'Waffles', 'Air fryer', 'Flip cup', 'Hot tub'];
const PACK = { cases: WORDS.map((word, i) => ({ category: `Test category ${i + 1}`, word })) };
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
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', ODD_PACK: packPath },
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
const tvPhase = (tv, phase, timeout = 30000) => tv.waitForSelector(`[data-testid="odd-${phase}"]`, { timeout });
/** Host taps NEXT if it's still there (the timer may have moved on by itself). */
async function next(phone) {
  await phone.page.tap('button[data-move="next"]', { timeout: 1500 }).catch(() => {});
}
async function sendClue(phone, text) {
  await phone.page.waitForSelector('input[name="clue"]');
  await phone.page.fill('input[name="clue"]', text);
  await phone.page.tap('button[data-move="clue"]');
}
async function voteFor(phone, target) {
  await phone.page.locator('button[data-move="vote"]', { hasText: target.name }).tap();
  // The last vote ends the round at once, so that phone may skip straight past VOTE LOCKED.
  await phone.page.waitForFunction(() => document.querySelector('[data-testid="voted"]') || !document.querySelector('button[data-move="vote"]'));
}
/** Each phone's case file: the faker, and the word everyone else got. */
async function readCase(phones) {
  const cards = await Promise.all(phones.map(p => p.page.waitForSelector('[data-testid="odd-secret"]', { state: 'attached' })
    .then(() => p.page.$eval('[data-testid="odd-secret"]', e => ({ faker: e.classList.contains('faker'), text: e.querySelector('b').textContent })))));
  const fakers = phones.filter((_, i) => cards[i].faker);
  const words = new Set(cards.filter(c => !c.faker).map(c => c.text));
  return { faker: fakers.length === 1 ? fakers[0] : null, fakers, words };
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
  const players = phones.slice(0, 8);
  const audience = phones[8];
  const host = players[0];
  check(await audience.page.isVisible('.badge.aud'), '9th phone joins as audience');

  await host.page.tap('.game-btn[data-index="2"]');
  await host.page.tap('button[data-act="select"]');
  await host.page.waitForSelector('button[data-act="start"]');
  await shot(tv, '00-tv-overview');
  await host.page.tap('button[data-act="start"]');

  /** Play one round. plan(faker, innocents) returns who each player votes for. */
  async function round(n, { plan, guess, expectStamp, shots = false }) {
    await tvPhase(tv, 'intro');
    check((await tv.textContent('.sp-round')).includes(`${n}/4`), `Case ${n} intro on TV`);
    const { faker, fakers, words } = await readCase(players);
    check(fakers.length === 1, `Case ${n}: exactly one phone is the faker`);
    check(words.size === 1, `Case ${n}: every other phone has the same secret word`);
    const word = [...words][0];
    const tvHtml = await tv.content();
    check(!WORDS.some(w => tvHtml.includes(w)), `Case ${n}: the TV doesn't know the secret word`);
    check(!(await faker.page.content()).includes(word), `Case ${n}: the faker's phone doesn't have the word`);
    const audWord = await audience.page.$eval('[data-testid="odd-secret"] b', e => e.textContent);
    check(audWord === word, `Case ${n}: the audience knows the word`);
    const innocents = players.filter(p => p !== faker);
    if (shots) {
      await faker.page.tap('button[data-move="peek"]');
      await innocents[0].page.tap('button[data-move="peek"]');
      await faker.page.waitForTimeout(500);
      await shot(faker.page, '01-phone-faker-card');
      await shot(innocents[0].page, '01-phone-word-card');
      await innocents[1].page.waitForTimeout(100);
      await shot(innocents[1].page, '01-phone-covered');
      await tv.waitForTimeout(800);
      await shot(tv, '01-tv-intro');
    }
    await next(host);
    await tvPhase(tv, 'clue');

    // Someone who knows the word can't use it.
    if (shots) {
      await sendClue(innocents[0], word.toLowerCase());
      await innocents[0].page.waitForFunction(() => document.querySelector('#toast.show')?.textContent?.includes('Too close'));
      check(true, 'A clue that says the word is refused ("Too close to the secret word")');
      await innocents[0].page.fill('input[name="clue"]', '');
    }
    for (const [i, p] of players.entries()) {
      if (shots && i === 7) {
        check(await players[0].page.isVisible('[data-testid="clue-filed"]'), 'Phones show CLUE FILED after sending');
        await tv.waitForTimeout(300);
        await shot(tv, '02-tv-clue');
        await shot(players[0].page, '02-phone-clue-filed');
      }
      await sendClue(p, p === faker ? 'Suspicious' : `Clue ${i + 1}`);
    }
    await tvPhase(tv, 'evidence');
    check(await tv.$$eval('.oo-note', e => e.length) === 8, `Case ${n}: 8 clues pinned to the evidence board`);
    if (shots) { await tv.waitForTimeout(8 * 2200 + 300); await shot(tv, '03-tv-evidence'); }
    await next(host);
    await tvPhase(tv, 'vote');
    check(await tv.isVisible('[data-testid="odd-board"]'), `Case ${n}: the board stays up during the vote`);

    const votes = plan(faker, innocents);
    const crowd = 'crowd' in votes ? votes.crowd : faker;
    if (crowd) await voteFor(audience, crowd);
    if (shots) {
      await players[1].page.waitForTimeout(200);
      await shot(players[1].page, '04-phone-vote');
    }
    for (const p of players) await voteFor(p, votes.of(p));
    await tvPhase(tv, 'verdict');
    if (shots) await shot(tv, '05-tv-verdict-start');
    if (expectStamp) {
      await tv.waitForSelector(`[data-testid="odd-stamp"]`);
      check((await tv.textContent('[data-testid="odd-stamp"]')) === expectStamp, `Case ${n}: stamped ${expectStamp}`);
    } else {
      await tv.waitForSelector('[data-testid="odd-hung"]');
      check(true, `Case ${n}: a tie is a HUNG JURY`);
    }
    await tv.waitForTimeout(6200);
    await shot(tv, `05-tv-verdict-${n}`);
    await next(host);

    if (expectStamp === 'GUILTY') {
      await tvPhase(tv, 'guess');
      await faker.page.waitForSelector('input[name="guess"]');
      check(!(await innocents[0].page.$('input[name="guess"]')), `Case ${n}: only the faker gets the guess box`);
      if (shots) await shot(faker.page, '06-phone-guess');
      await faker.page.fill('input[name="guess"]', guess === 'right' ? word.toLowerCase() + 'x' : 'Banana hammock');
      await faker.page.tap('button[data-move="guess"]');
    }
    await tvPhase(tv, 'reveal');
    check((await tv.textContent('[data-testid="odd-word"]')) === word, `Case ${n}: the reveal shows the secret word`);
    await tv.waitForTimeout(1800);
    await shot(tv, `07-tv-reveal-${n}`);
    return { faker, innocents, word };
  }

  // ===== CASE 1: caught, guesses right =====
  const r1 = await round(1, {
    shots: true, guess: 'right', expectStamp: 'GUILTY',
    plan: (f, inn) => ({ of: p => (p === f ? inn[0] : f) }),
  });
  const gain1 = await r1.innocents[0].page.textContent('.my-result .res');
  check(gain1.trim() === '+100', 'A detective who voted the faker gets +100 on their phone');
  check((await r1.faker.page.textContent('.my-result .res')).trim() === '+150', 'The caught faker who guessed the word steals +150');
  await next(host);
  await tvPhase(tv, 'scores');
  await shot(tv, '08-tv-scores');
  await next(host);

  // ===== CASE 2: wrong arrest, faker escapes =====
  const r2 = await round(2, {
    expectStamp: 'INNOCENT',
    plan: (f, inn) => ({ crowd: inn[1], of: p => (p === inn[1] ? inn[2] : inn[1]) }),
  });
  check((await r2.faker.page.textContent('.my-result .res')).trim() === '+250', 'An escaped faker gets +250');
  await next(host); await tvPhase(tv, 'scores'); await next(host);

  // ===== CASE 3: tie at the top = hung jury =====
  await round(3, {
    plan: (f, inn) => {
      // 4 votes each for inn[0] and inn[1]; the audience sits this one out.
      const rest = players.filter(p => p !== inn[0] && p !== inn[1]);
      return { crowd: null, of: p => (p === inn[0] ? inn[1] : p === inn[1] ? inn[0] : rest.indexOf(p) < 3 ? inn[0] : inn[1]) };
    },
  });
  await next(host); await tvPhase(tv, 'scores'); await next(host);

  // ===== CASE 4: double, caught, wrong guess =====
  await tvPhase(tv, 'intro');
  check(await tv.isVisible('.sp-double'), 'Case 4 says DOUBLE POINTS');
  const r4 = await round(4, {
    guess: 'wrong', expectStamp: 'GUILTY',
    plan: (f, inn) => ({ of: p => (p === f ? inn[0] : f) }),
  });
  check((await r4.innocents[0].page.textContent('.my-result .res')).trim() === '+200', 'Last case pays double (+200)');
  check((await r4.faker.page.textContent('.my-result .res')).trim() === '0', 'A wrong guess steals nothing');
  await next(host); await tvPhase(tv, 'scores'); await next(host);

  await tvPhase(tv, 'final');
  check(await tv.isVisible('[data-testid="odd-winner"]'), 'Final screen: CASE CLOSED with a winner');
  await tv.waitForTimeout(1200);
  await shot(tv, '09-tv-final');
  await shot(host.page, '09-phone-host-final');
  check(!(await players[1].page.$('button[data-move="again"]')), 'Only the host can PLAY AGAIN');
  await host.page.tap('button[data-move="again"]');
  await tvPhase(tv, 'intro');
  check((await tv.textContent('.sp-round')).includes('1/4'), 'PLAY AGAIN starts a new game at case 1');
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
