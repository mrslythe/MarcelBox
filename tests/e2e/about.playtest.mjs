// Personal prompts bot playtest: 1 TV + 4 phones. Phones answer "about you" questions in the lobby,
// then Fake Facts round 2 is about one of them. Uses the real about-you pack and SMARTY_SPEED.
// Run `npm run build` first. Usage: node tests/e2e/about.playtest.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
// TV_SIZE=1366x768 / PHONE_SIZE=360x740 run the same playtest at other screen sizes.
const sizeOf = (env, w, h) => { const m = /^(\d+)x(\d+)$/.exec(process.env[env] ?? ''); return m ? { width: +m[1], height: +m[2] } : { width: w, height: h }; };

const PORT = 3131;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/about-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const PACK = { facts: Array.from({ length: 7 }, (_, i) => ({ fact: `In test number ${i + 1}, scientists discovered ____ on the moon.`, answer: `Real answer ${i + 1}` })) };
const packPath = resolve(OUT, 'test-pack.json');
writeFileSync(packPath, JSON.stringify(PACK, null, 2));

const errors = [];
const check = (cond, msg) => {
  if (!cond) throw new Error('FAILED: ' + msg);
  console.log('✓ ' + msg);
};
let checks = 0;
const ok = (cond, msg) => { checks++; check(cond, msg); };

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0', FAKE_PACK: packPath, SMARTY_SPEED: '0.5' },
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
  return { ctx, page, name, answers: [] };
}
async function joinPhone(phone, code) {
  await phone.page.goto(`${BASE}/play?code=${code}`);
  await phone.page.fill('input[name="name"]', phone.name);
  await phone.page.click('button.join-btn');
  await phone.page.waitForSelector('.me-name');
}
const shot = (page, label) => page.screenshot({ path: `${OUT}/${label}.png` });
const tvPhase = (tv, phase, timeout = 30000) => tv.waitForSelector(`[data-testid="fake-${phase}"]`, { timeout });
const ofText = phone => phone.page.textContent('.about-of').then(t => t.trim()).catch(() => null);

/** Answer (or skip, with null) the question on screen and wait for the next one. */
async function answer(phone, text) {
  const before = await ofText(phone);
  if (text === null) await phone.page.tap('[data-testid="about-skip"]');
  else {
    await phone.page.fill('.about-card input', text);
    await phone.page.tap('[data-testid="about-save"]');
    phone.answers.push(text);
  }
  await phone.page.waitForFunction(b => document.querySelector('.about-of')?.textContent?.trim() !== b, before);
}
async function next(phone) {
  await phone.page.tap('button[data-move="next"]', { timeout: 1500 }).catch(() => {});
}
async function writeLie(phone, text) {
  await phone.page.waitForSelector('input[name="lie"]');
  await phone.page.fill('input[name="lie"]', text);
  await phone.page.tap('button[data-move="lie"]');
}
/** Pick any clipping you're allowed to. */
async function pickAny(phone) {
  await phone.page.waitForSelector('button[data-move="pick"]:not(:disabled)');
  await phone.page.locator('button[data-move="pick"]:not(:disabled)').first().tap();
}

try {
  const tvCtx = await browser.newContext({ viewport: sizeOf('TV_SIZE', 1920, 1080) });
  const tv = await tvCtx.newPage();
  watch(tv, 'TV');
  await tv.goto(BASE);
  await tv.mouse.click(960, 540);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();

  const phones = [];
  for (const n of ['MARCEL', 'JESS', 'TONY', 'BRI']) { const p = await newPhone(n); await joinPhone(p, code); phones.push(p); }
  const [marcel, jess, tony, bri] = phones;

  // ===== the question card =====
  for (const p of phones) await p.page.waitForSelector('[data-testid="about-card"]');
  ok(true, 'Every phone gets an ABOUT YOU card in the lobby');
  ok(await ofText(jess) === '1 of 3', 'The card says "1 of 3"');
  const asks = await Promise.all(phones.map(p => p.page.textContent('.about-ask')));
  ok(new Set(asks).size === 4, 'Each player gets a different first question');
  ok(!(await tv.content()).includes('about-card'), 'The TV never shows the questions');
  await shot(jess.page, '01-phone-question');
  await shot(marcel.page, '01-phone-host-question');

  await jess.page.tap('[data-testid="about-save"]');
  await jess.page.waitForFunction(() => document.querySelector('#toast.show')?.textContent?.includes('Type an answer'));
  ok(true, 'An empty answer is refused ("Type an answer, or skip it")');

  await answer(marcel, 'Karaoke at 3am');
  ok(await ofText(marcel) === '2 of 3', 'Saving moves to the next question');
  await answer(marcel, 'Cold pizza');
  await answer(marcel, 'My ex');
  await marcel.page.waitForSelector('[data-testid="about-card"]', { state: 'detached' });
  ok(true, 'After 3 answers the card goes away');
  ok(await marcel.page.isVisible('button[data-act="select"]'), 'The host can still pick a game');
  await shot(marcel.page, '02-phone-host-done');

  await answer(jess, 'Dancing on tables');
  await answer(jess, null);
  await answer(jess, 'Ranch on everything');
  await answer(tony, 'Crying at ads');
  await answer(tony, 'A fake mustache');
  await answer(tony, 'Texting my mom');
  for (let i = 0; i < 3; i++) await answer(bri, null);
  await bri.page.waitForSelector('[data-testid="about-card"]', { state: 'detached' });
  ok(true, 'Skipping is fine too (BRI skipped all 3)');

  // ===== Fake Facts: round 1 is from the pack =====
  await marcel.page.tap('.game-btn[data-index="3"]');
  await marcel.page.tap('button[data-act="select"]');
  await marcel.page.waitForSelector('button[data-act="start"]');
  await marcel.page.tap('button[data-act="start"]');
  await tvPhase(tv, 'intro');
  ok(!(await tv.isVisible('[data-testid="about-badge"]')), 'Round 1 is a normal round (no ABOUT YOU badge)');
  await next(marcel);
  await tvPhase(tv, 'write');
  for (const [i, p] of phones.entries()) await writeLie(p, `Round one lie ${i}`);
  await tvPhase(tv, 'pick');
  for (const p of phones) await pickAny(p);
  await tvPhase(tv, 'reveal');
  await next(marcel);
  await tvPhase(tv, 'scores');
  await next(marcel);

  // ===== round 2 is about one of them =====
  await tvPhase(tv, 'intro');
  await tv.waitForSelector('[data-testid="about-badge"]');
  ok(true, 'Round 2 intro: the TV stamps ABOUT YOU');
  const fact = (await tv.textContent('[data-testid="fake-fact"]')).trim();
  const subject = phones.find(p => fact.includes(p.name));
  ok(!!subject, `The fact names a player: "${fact}"`);
  ok(subject !== bri, 'BRI skipped everything, so it is never about BRI');
  await tv.waitForTimeout(1500);
  await shot(tv, '03-tv-about-intro');
  await subject.page.waitForSelector('[data-testid="about-me"]');
  ok(true, `${subject.name}'s phone says "This one's about you!"`);
  await shot(subject.page, '03-phone-about-me');

  await next(marcel);
  await tvPhase(tv, 'write');
  const liars = phones.filter(p => p !== subject);
  ok(!(await subject.page.isVisible('input[name="lie"]')), `${subject.name} has nothing to write`);
  for (const [i, p] of liars.entries()) await writeLie(p, ['Glitter glue', 'A tiny horse', 'Taxes'][i]);
  await tvPhase(tv, 'pick');
  const clips = (await tv.textContent('.ff-clips')).toUpperCase();
  const truth = subject.answers.find(a => clips.includes(a.toUpperCase()));
  ok(!!truth, `The truth is ${subject.name}'s own answer ("${truth}")`);
  ok(await tv.$$eval('.ff-clip', e => e.length) === 4, '3 lies + the truth (the subject wrote nothing)');
  await tv.waitForTimeout(900);
  await shot(tv, '04-tv-about-pick');
  for (const p of liars) await pickAny(p);
  await tvPhase(tv, 'reveal');
  await tv.waitForSelector('[data-testid="fake-truth"]');
  ok((await tv.textContent('[data-testid="fake-truth"]')).toUpperCase().includes(truth.toUpperCase()), 'The reveal stamps their answer TRUE!');
  await tv.waitForTimeout(2500);
  await shot(tv, '05-tv-about-reveal');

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
