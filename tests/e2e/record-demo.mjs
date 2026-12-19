// Records a short video of the TV lobby with bot phones, to see Mr. Zam and the screen in motion.
// Usage: npm run build && node tests/e2e/record-demo.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 3124;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = process.argv[2] ?? `playtest-output/demo-${Date.now()}`;
mkdirSync(OUT, { recursive: true });

const server = spawn('node_modules/.bin/tsx', ['server/index.ts'], {
  env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT), PUBLIC_URL: BASE, PIRATE_CHANCE: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise(ok => server.stdout.on('data', d => String(d).includes('WHAMJAM is on') && ok()));

const browser = await chromium.launch();
const wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
  const tv = await tvCtx.newPage();
  await tv.goto(BASE);
  await wait(1200);
  await tv.mouse.click(640, 360);
  await tv.waitForSelector('[data-testid="room-code"]');
  const code = (await tv.textContent('[data-testid="room-code"]')).trim();
  await wait(2500);

  const phones = [];
  for (const name of ['MARCEL', 'JESS', 'TONY', 'BRI', 'KAI']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/play?code=${code}`);
    await page.fill('input[name="name"]', name);
    await page.click('button.join-btn');
    await page.waitForSelector('.me-name');
    phones.push(page);
    await wait(2600);
  }
  const host = phones[0];
  for (const d of ['1', '1', '1', '-1']) {
    await host.tap(`button[data-delta="${d}"]`);
    await wait(2600);
  }
  await host.tap('button[data-act="select"]');
  await wait(6000);
  await host.tap('button[data-act="back"]');
  await wait(3000);
  await tvCtx.close();
  const video = await tv.video().path();
  renameSync(video, `${OUT}/lobby-demo.webm`);
  console.log(`${OUT}/lobby-demo.webm`);
} finally {
  await browser.close();
  server.kill();
}
