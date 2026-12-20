// Show-off tour: 5 friends play with real prompts and believable answers; saves screenshots for showing people.
// Run `npm run build` first. Usage: node tests/e2e/tour.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(resolve('package.json'))('playwright');

const PORT = 3150;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/tour-${Date.now()}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const shot = (page, label) => page.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${label}.png` });

// --- packs made from the real prompts ---
const smartyAll = JSON.parse(readFileSync('content/smarty-pants.json', 'utf8')).categories;
const SMARTY = ['Name one of the seven deadly sins', 'Name a main Sex and the City girl', "Name one of Santa's reindeer"];
const ANSWERS = {
  [SMARTY[0]]: ['Lust', 'Sloth', 'Greed', 'lust', 'Wrath'],
  [SMARTY[1]]: ['Carrie', 'Miranda', 'Samantha', 'Charlotte', 'Mr. Big'],
  [SMARTY[2]]: ['Rudolph', 'Blitzen', 'Cupid', 'Donner', 'Vixen'],
};
const oddCase = JSON.parse(readFileSync('content/odd-one-out.json', 'utf8')).cases[0]; // bedroom drawer / handcuffs
const fakeAll = JSON.parse(readFileSync('content/fake-facts.json', 'utf8')).facts;
const fakeFact = fakeAll[1]; // Romans / mouthwash
const packs = {
  SMARTY_PACK: { categories: smartyAll.filter(c => SMARTY.includes(c.prompt)) },
  ODD_PACK: { cases: [oddCase] },
  FAKE_PACK: { facts: [fakeFact] },
};
const env = { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', CALLBACK_CHANCE: '0', NIGHT_LOG: 'off' };
for (const [k, v] of Object.entries(packs)) { const p = resolve(OUT, `${k}.json`); writeFileSync(p, JSON.stringify(v)); env[k] = p; }

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', d => console.error('server: ' + d));
await new Promise((ok, fail) => {
  server.stdout.on('data', d => String(d).includes('WHAMJAM is on') && ok());
  setTimeout(() => fail(new Error('server start timeout')), 15000);
});

const browser = await chromium.launch();
const wait = ms => new Promise(r => setTimeout(r, ms));
const next = p => p.page.tap('button[data-move="next"]', { timeout: 2500 }).catch(() => {});
try {
  const tv = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  await tv.goto(BASE);
  await wait(1500);
  await shot(tv, 'tv-splash');
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();
  await wait(800);
  await shot(tv, 'tv-lobby-empty');

  const players = [];
  for (const name of ['MARCEL', 'JESS', 'TONY', 'BRI', 'KAT']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/play?code=${code}`);
    if (name === 'MARCEL') { await page.fill('input[name="name"]', name); await wait(300); await shot(page, 'phone-join'); }
    await page.fill('input[name="name"]', name);
    await page.click('button.join-btn');
    await page.waitForSelector('.me-name');
    players.push({ page, name });
  }
  const [host, jess, tony, bri, kat] = players;
  await wait(1200);
  await shot(tv, 'tv-lobby-friends');
  await shot(host.page, 'phone-host-picks-game');

  // ===== SMARTY PANTS: a whole game =====
  await host.page.tap('.game-btn[data-index="0"]');
  await wait(400);
  if (!(await tv.$('.overview'))) await host.page.tap('button[data-act="select"]');
  await tv.waitForSelector('.overview');
  await wait(2500);
  await shot(tv, 'smarty-tv-overview');
  await host.page.tap('button[data-act="start"]');
  for (let round = 1; round <= 3; round++) {
    await tv.waitForSelector('[data-testid="smarty-intro"], .sp-intro', { timeout: 30000 }).catch(() => {});
    if (round === 1) { await wait(1500); await shot(tv, 'smarty-tv-intro'); }
    await next(host);
    await host.page.waitForSelector('.answer-form input', { timeout: 30000 });
    const prompt = (await tv.textContent('.sp-prompt')).trim();
    const ans = ANSWERS[prompt];
    for (const [i, p] of players.entries()) {
      await p.page.waitForSelector('.answer-form input');
      await p.page.fill('.answer-form input', ans[i]);
      if (round === 1 && i === 1) await shot(p.page, 'smarty-phone-typing');
      if (i < 4) await p.page.tap('.answer-form button');
      if (round === 1 && i === 2) { await wait(600); await shot(tv, 'smarty-tv-answering'); }
    }
    await kat.page.tap('.answer-form button');
    // the reveal
    await tv.waitForSelector('[data-testid="smarty-board"], .sp-board', { timeout: 90000 }).catch(() => {});
    if (round === 1) { await wait(2500); await shot(tv, 'smarty-tv-secret-list'); await shot(jess.page, 'smarty-phone-result'); }
    await tv.waitForSelector('[data-testid="smarty-scores"]', { timeout: 90000 }).catch(() => {});
    if (round === 1) { await wait(1500); await shot(tv, 'smarty-tv-scores'); }
    await next(host);
  }
  await tv.waitForSelector('[data-testid="smarty-final"]', { timeout: 60000 });
  await wait(3000);
  await shot(tv, 'smarty-tv-winner');
  await shot(players[0].page, 'smarty-phone-final');
  await host.page.tap('button[data-move="back"]');
  await tv.waitForSelector('.lobby');

  const startGame = async (i, label) => {
    await host.page.tap(`.game-btn[data-index="${i}"]`);
    await wait(400);
    if (!(await tv.$('.overview'))) await host.page.tap('button[data-act="select"]');
    await tv.waitForSelector('.overview');
    await wait(2500);
    await shot(tv, `${label}-tv-overview`);
    await host.page.tap('button[data-act="start"]');
  };
  const quit = async () => {
    for (let i = 0; i < 40; i++) {
      if (await tv.$('.lobby')) return;
      if (await host.page.$('button[data-move="quit"]')) {
        await host.page.tap('button[data-move="quit"]').catch(() => {});
        await wait(300);
        await host.page.tap('button[data-move="quit"]').catch(() => {});
        await wait(1500);
      } else { await next(host); await wait(1500); }
    }
    await tv.waitForSelector('.lobby', { timeout: 15000 });
  };

  // ===== MIND MELD: one round =====
  await startGame(1, 'meld');
  await tv.waitForSelector('[data-testid="meld-intro"]', { timeout: 30000 });
  await wait(1500);
  await shot(tv, 'meld-tv-intro');
  await next(host);
  const spots = [72, 60, 88, 65, 30];
  for (const [i, p] of players.entries()) {
    await p.page.waitForSelector('.mm-slider input');
    await p.page.$eval('.mm-slider input', (e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, spots[i]);
    if (i === 0) { await wait(400); await shot(p.page, 'meld-phone-slider'); }
    await p.page.tap('button[data-move="lock"]');
  }
  await tv.waitForSelector('[data-testid="meld-reveal"]', { timeout: 30000 });
  await wait(6000);
  await shot(tv, 'meld-tv-reveal');
  await quit();

  // ===== ODD ONE OUT: one case =====
  await startGame(2, 'odd');
  await tv.waitForSelector('[data-testid="odd-intro"]', { timeout: 30000 });
  const cards = await Promise.all(players.map(p => p.page.waitForSelector('[data-testid="odd-secret"]', { state: 'attached' })
    .then(() => p.page.$eval('[data-testid="odd-secret"]', e => e.classList.contains('faker')))));
  const faker = players[cards.indexOf(true)];
  const innocents = players.filter(p => p !== faker);
  await faker.page.tap('button[data-move="peek"]');
  await innocents[0].page.tap('button[data-move="peek"]');
  await wait(600);
  await shot(innocents[0].page, 'odd-phone-secret-word');
  await shot(faker.page, 'odd-phone-faker');
  await wait(800);
  await shot(tv, 'odd-tv-intro');
  await next(host);
  const clues = ['Kinky', 'Police', 'Click', 'Fuzzy pink'];
  for (const [i, p] of innocents.entries()) { await p.page.waitForSelector('input[name="clue"]'); await p.page.fill('input[name="clue"]', clues[i]); await p.page.tap('button[data-move="clue"]'); }
  await faker.page.waitForSelector('input[name="clue"]'); await faker.page.fill('input[name="clue"]', 'Private'); await faker.page.tap('button[data-move="clue"]');
  await tv.waitForSelector('[data-testid="odd-evidence"]', { timeout: 30000 }).catch(() => {});
  await wait(5 * 2200 + 800);
  await shot(tv, 'odd-tv-evidence');
  await next(host);
  await jess.page.waitForSelector('button[data-move="vote"]', { timeout: 30000 });
  await wait(300);
  await shot(jess.page === faker.page ? tony.page : jess.page, 'odd-phone-vote');
  for (const p of players) {
    const target = p === faker ? innocents[0] : (p === innocents[1] ? innocents[2] : faker);
    await p.page.locator('button[data-move="vote"]', { hasText: target.name }).tap();
    await p.page.waitForFunction(() => document.querySelector('[data-testid="voted"]') || !document.querySelector('button[data-move="vote"]'));
  }
  await tv.waitForSelector('[data-testid="odd-stamp"]', { timeout: 30000 }).catch(() => {});
  await wait(2500);
  await shot(tv, 'odd-tv-verdict');
  await quit();

  // ===== FAKE FACTS: one round =====
  await startGame(3, 'fake');
  await tv.waitForSelector('[data-testid="fake-intro"]', { timeout: 30000 });
  await wait(1500);
  await shot(tv, 'fake-tv-intro');
  await next(host);
  const lies = ['Olive oil', 'Wine', 'Goat milk', 'Vinegar', 'Sea water'];
  for (const [i, p] of players.entries()) {
    await p.page.waitForSelector('input[name="lie"]');
    await p.page.fill('input[name="lie"]', lies[i]);
    if (i === 0) await shot(p.page, 'fake-phone-writing');
    await p.page.tap('button[data-move="lie"]');
  }
  await tv.waitForSelector('[data-testid="fake-pick"]', { timeout: 30000 });
  await wait(1200);
  await shot(tv, 'fake-tv-pick');
  await shot(tony.page, 'fake-phone-pick');
  const picks = ['Urine', 'Olive oil', 'Wine', 'Urine', 'Wine'];
  for (const [i, p] of players.entries()) {
    await p.page.locator('button[data-move="pick"]', { hasText: picks[i].toUpperCase() }).first().tap();
    await p.page.waitForFunction(() => document.querySelector('[data-testid="picked"]') || !document.querySelector('button[data-move="pick"]'));
  }
  await tv.waitForSelector('[data-testid="fake-reveal"]', { timeout: 30000 });
  await wait(9000);
  await shot(tv, 'fake-tv-reveal');
  await quit();

  // ===== THE WHAMMYs and the poster =====
  await host.page.waitForSelector('[data-testid="end-night"]');
  await host.page.tap('[data-testid="end-night"]');
  await wait(400);
  await host.page.tap('[data-testid="end-night"]');
  await tv.waitForSelector('[data-testid="whammy-winner"]', { timeout: 60000 });
  await wait(1500);
  await shot(tv, 'whammys-tv-award');
  for (const p of players) if (await p.page.$('[data-testid="whammy-me"]')) { await shot(p.page, 'whammys-phone-thats-you'); break; }
  for (let i = 0; i < 8 && !(await tv.$('[data-testid="whammys-done"], [data-testid="whammy-champion"]')); i++) {
    await host.page.tap('button[data-act="awardNext"]').catch(() => {});
    await wait(2500);
  }
  await tv.waitForSelector('[data-testid="whammy-champion"]', { timeout: 60000 });
  await wait(3000);
  await shot(tv, 'whammys-tv-player-of-the-night');
  if (await host.page.$('button[data-act="awardNext"]')) await host.page.tap('button[data-act="awardNext"]');
  await tv.waitForSelector('[data-testid="poster"][data-drawn="1"]', { timeout: 30000 });
  await wait(2000);
  await shot(tv, 'poster-tv');
  const png = await tv.$eval('[data-testid="poster"]', c => c.toDataURL('image/png'));
  writeFileSync(`${OUT}/${String(++n).padStart(2, '0')}-poster.png`, Buffer.from(png.split(',')[1], 'base64'));
  await jess.page.waitForSelector('[data-testid="poster-img"]', { timeout: 15000 });
  await wait(1000);
  await shot(jess.page, 'poster-phone');
  console.log('TOUR DONE →', OUT);
} catch (e) {
  console.error('TOUR FAILED at shot', n, e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
