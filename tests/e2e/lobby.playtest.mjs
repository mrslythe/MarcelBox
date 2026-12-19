// Multi-phone lobby playtest: 1 TV + up to 9 phones in separate browser contexts.
// Builds nothing itself: run `npm run build` first. Starts the production server on a spare port.
// Usage: node tests/e2e/lobby.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
// require() so a globally installed Playwright is found too (npm i -D playwright otherwise).
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3123;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/lobby-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const errors = [];
const steps = [];
const check = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  steps.push('✓ ' + msg);
  console.log('✓ ' + msg);
};

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), HOST_GRACE_MS: '1500', PUBLIC_URL: BASE, PIRATE_CHANCE: '0' },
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
const tvSeatNames = tv => tv.$$eval('.seat:not(.empty) span', els => els.map(e => e.textContent));
const tvHost = tv => tv.$eval('.seat:has(.crown) span', e => e.textContent).catch(() => null);

try {
  // --- TV turns on and opens a room
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  await tv.goto(BASE);
  await shot(tv, '01-splash');
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();
  check(/^[B-DF-HJ-NP-TV-XZ]{4}$/.test(code), `TV shows a 4-letter vowel-free room code (${code})`);
  check(await tv.isVisible('.qr svg'), 'TV shows a QR code');
  await tv.waitForTimeout(600);
  await shot(tv, '02-lobby-empty');

  // --- 4 players join
  const phones = [];
  for (const name of ['MARCEL', 'Jess', 'tony', 'Bri']) {
    const p = await newPhone(name);
    await joinPhone(p, code);
    phones.push(p);
  }
  await tv.waitForFunction(() => document.querySelectorAll('.seat:not(.empty)').length === 4);
  check((await tvSeatNames(tv)).join(',') === 'MARCEL,JESS,TONY,BRI', 'TV shows 4 seats with cleaned names in join order');
  check((await tvHost(tv)) === 'MARCEL', 'First player is the host');
  const [host, p2, p3, p4] = phones;
  check(await host.page.isVisible('text=You\'re the host!'), 'Host phone shows the game picker');
  check(await p2.page.isVisible('text=is picking a game'), 'Other phones show a waiting screen');
  check(await p2.page.$('button[data-act]') === null, 'Non-host phones have no picker buttons');

  // duplicate name is rejected
  const dup = await newPhone('jess');
  await dup.page.goto(`${BASE}/play?code=${code}`);
  await dup.page.fill('input[name="name"]', 'jess');
  await dup.page.click('button.join-btn');
  await dup.page.waitForFunction(() => document.querySelector('.error')?.textContent?.includes('taken'));
  check(true, 'Duplicate name shows "That name is taken"');
  await dup.ctx.close();

  // --- host steers the picker
  await host.page.tap('button[data-delta="1"]');
  await tv.waitForSelector('.card.selected[data-index="1"]');
  await host.page.tap('button[data-delta="1"]');
  await tv.waitForSelector('.card.selected[data-index="2"]');
  check(true, 'Arrow taps move the TV highlight (CH 2 → CH 3)');
  check(await tv.$eval('.zam-img', i => i.dataset.pose) === 'point', 'Mr. Zam points at the picker when the host changes channel');
  check(await tv.isVisible('.tvfx canvas.noise'), 'Static TV background is running');
  await host.page.tap('button[data-delta="-1"]');
  await host.page.tap('.game-btn[data-index="3"]').catch(() => {}); // may be blocked while busy
  await tv.waitForTimeout(300);
  await host.page.tap('.game-btn[data-index="0"]');
  await tv.waitForSelector('.card.selected[data-index="0"]');
  check(true, 'Tapping a game in the list moves the TV highlight to it');
  await tv.waitForTimeout(500);
  await shot(tv, '03-lobby-4-players');
  await shot(host.page, '04-phone-host-picker');
  await shot(p2.page, '05-phone-waiting');

  // --- choose Smarty Pants (double tap must count once)
  await host.page.evaluate(() => {
    const b = document.querySelector('button[data-act="select"]');
    b.click(); b.click();
  });
  await tv.waitForSelector('.overview');
  check((await tv.textContent('.ov-title')).includes('Smarty Pants'), 'CHOOSE opens the Smarty Pants overview on TV');
  await host.page.waitForSelector('button[data-act="start"]');
  await host.page.waitForTimeout(300);
  check(!(await host.page.$eval('#toast', t => t.classList.contains('show'))), 'Double-tapping CHOOSE caused no error (counted once)');
  await tv.waitForTimeout(1800);
  await shot(tv, '06-overview-smarty');
  await shot(host.page, '07-phone-host-overview');
  await shot(p3.page, '08-phone-overview-waiting');

  // --- back, then Odd One Out (needs 4)
  await host.page.tap('button[data-act="back"]');
  await tv.waitForSelector('.lobby');
  check(true, 'Back returns everyone to the game picker');
  await host.page.waitForSelector('.game-btn');
  await host.page.tap('.game-btn[data-index="2"]');
  await tv.waitForSelector('.card.selected[data-index="2"]');
  await host.page.tap('.game-btn[data-index="2"]'); // second tap on highlighted game = choose
  await tv.waitForSelector('.overview');
  check((await tv.textContent('.ov-title')).includes('Odd One Out'), 'Tapping the highlighted game again chooses it');

  // --- a player drops: start blocked, TV says need 1 more
  await p4.ctx.close();
  await tv.waitForSelector('.seat.away');
  check(true, 'A player whose phone drops shows as away (zzz) on TV');
  await tv.waitForFunction(() => document.querySelector('[data-testid="host-hint"]')?.textContent?.includes('Need 1 more'));
  check(true, 'TV says "Need 1 more player" for Odd One Out');
  await host.page.tap('button[data-act="start"]');
  await host.page.waitForFunction(() => document.querySelector('#toast.show')?.textContent?.includes('at least 4'));
  check(true, 'Host START shows "needs at least 4 players" toast');
  await host.page.waitForTimeout(400);
  await shot(host.page, '09-phone-start-blocked');

  // --- reconnect: p2 reloads and keeps their seat
  await p2.page.reload();
  await p2.page.waitForSelector('.me-name');
  check((await p2.page.textContent('.me-name')) === 'JESS', 'Reloaded phone rejoins as the same player');
  check((await tvSeatNames(tv)).length === 4, 'Reconnect did not create a duplicate seat');

  // --- BRI's phone is gone for good; she opens the game in another browser and types her name again
  const bri2 = await newPhone('bri');
  await joinPhone(bri2, code);
  check((await bri2.page.textContent('.me-name')) === 'BRI', 'Same name on a new phone takes back the away seat');
  await tv.waitForFunction(() => !document.querySelector('.seat.away'));
  check((await tvSeatNames(tv)).length === 4, 'No duplicate seat, and BRI is no longer away');

  // --- TV refresh keeps the room
  await tv.reload();
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('.overview');
  check((await tv.textContent('.code-corner b')) === code, 'TV refresh reopens the same room and screen');

  // --- Mind Meld (3 players) can start → coming-soon screen
  await host.page.tap('button[data-act="back"]');
  await host.page.waitForSelector('.game-btn');
  await host.page.tap('.game-btn[data-index="1"]');
  await tv.waitForSelector('.card.selected[data-index="1"]');
  await host.page.tap('button[data-act="select"]');
  await host.page.waitForSelector('button[data-act="start"]');
  await host.page.tap('button[data-act="start"]');
  await tv.waitForSelector('[data-testid="meld-intro"]');
  check(true, 'START with enough players starts the game (Mind Meld intro)');
  await tv.waitForTimeout(500);
  await shot(tv, '10-playing-mind-meld');
  await host.page.tap('button[data-move="quit"]');
  await host.page.tap('button[data-move="quit"]');
  await tv.waitForSelector('.lobby');

  // --- audience: 6 more join. BRI is away but keeps her seat, so 8 seats + 2 audience
  const extra = [];
  for (const name of ['KAI', 'LEO', 'MIA', 'NOOR', 'OMAR', 'PIA']) {
    const p = await newPhone(name);
    await joinPhone(p, code);
    extra.push(p);
  }
  await tv.waitForFunction(() => document.querySelector('.audience-count')?.textContent?.includes('2 in the audience'));
  check((await tv.$$('.seat:not(.empty)')).length === 8, 'TV shows 8 seats max');
  const faces = await tv.$$eval('.seat:not(.empty) svg.avatar', els => new Set(els.map(e => e.classList[1])).size);
  check(faces === 8, `All 8 seated players have different expressions (${faces})`);
  check(await extra.at(-1).page.isVisible('.badge.aud'), 'Players past 8 seats join as audience (away players keep their seat)');
  await tv.waitForTimeout(700);
  await shot(tv, '11-lobby-full');
  for (const p of extra) await p.ctx.close();

  // --- host leaves: host passes on after the grace period
  await host.ctx.close();
  await tv.waitForFunction(() => document.querySelector('.seat:has(.crown) span')?.textContent === 'JESS', null, { timeout: 8000 });
  check(true, 'When the host disappears, the next connected player becomes host');
  await p2.page.waitForSelector('text=You\'re the host!');
  check(true, 'New host phone switches to the picker');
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
