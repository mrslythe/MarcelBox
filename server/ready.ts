// `npm run ready`: checks the laptop before friends arrive and says in plain words what to fix.
// It changes nothing (except building the pages, like `npm start` does).

import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { platform } from 'node:os';
import { lanCandidates } from './network.ts';
import { loadAboutPack, loadFakePack, loadMeldPack, loadOddPack, loadSmartyPack } from './content.ts';

const PORT = Number(process.env.PORT ?? 3000);
const WIN = platform() === 'win32';
let problems = 0;
let warnings = 0;

const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const warn = (msg: string, fix: string) => { warnings++; console.log(`  ! ${msg}\n      → ${fix}`); };
const bad = (msg: string, fix: string) => { problems++; console.log(`  ✗ ${msg}\n      → ${fix}`); };

console.log('\n  WHAMJAM ready check\n');

// 1. Node
const major = Number(process.versions.node.split('.')[0]);
if (major >= 22) ok(`Node.js ${process.versions.node}`);
else bad(`Node.js ${process.versions.node} is too old`, 'Install Node.js 22 or newer from nodejs.org (the LTS button), then open a new terminal.');

// 2. Installed packages
const missing = ['socket.io', 'qrcode', 'sirv', 'vite'].filter(m => !existsSync(`node_modules/${m}`));
if (!missing.length) ok('Game files installed');
else bad(`Missing: ${missing.join(', ')}`, 'Run  npm install  in this folder (needs internet once).');

// 3. Prompt packs
const packs: [string, string, (p: string) => unknown[]][] = [
  ['Smarty Pants', 'content/smarty-pants.json', loadSmartyPack],
  ['Mind Meld', 'content/mind-meld.json', loadMeldPack],
  ['Odd One Out', 'content/odd-one-out.json', loadOddPack],
  ['Fake Facts', 'content/fake-facts.json', loadFakePack],
  ['About you', 'content/about-you.json', loadAboutPack],
];
const counts: string[] = [];
for (const [name, path, load] of packs) {
  try { counts.push(`${name} ${load(path).length}`); }
  catch (e) { bad(`${name} prompts don't load: ${(e as Error).message}`, `Undo your last change to ${path}, or send me that error.`); }
}
if (counts.length === packs.length) ok(`Prompts load (${counts.join(', ')})`);

// 4. Build the TV and phone pages (same as npm start does)
if (!missing.length) {
  const build = spawnSync(WIN ? 'npx.cmd' : 'npx', ['vite', 'build', '--logLevel', 'error'], { stdio: 'pipe', encoding: 'utf8', shell: WIN });
  if (build.status === 0 && existsSync('dist/index.html') && existsSync('dist/play/index.html')) ok('TV and phone pages built');
  else bad('The pages did not build', `Send me this: ${(build.stderr || build.stdout || 'no output').trim().split('\n').slice(-3).join(' | ')}`);
}

// 5. Night log folder
try {
  mkdirSync('logs', { recursive: true });
  accessSync('logs', constants.W_OK);
  ok('Night log folder: logs');
} catch {
  warn('Can\'t write the night log folder (logs)', 'Move the WHAMJAM folder somewhere you own, like Documents. The game still works without the log.');
}

// 6. Port
const free = await new Promise<boolean>(res => {
  const s = createServer();
  s.once('error', () => res(false));
  s.listen(PORT, () => s.close(() => res(true)));
});
if (free) ok(`Port ${PORT} is free`);
else bad(`Something is already using port ${PORT}`, 'WHAMJAM is probably already running in another window. Close that window (or press Ctrl+C in it), then run this again.');

// 7. Network: which address phones will use
const list = lanCandidates();
const best = list[0];
if (!best || best.score <= -10) {
  bad('The laptop is not on a network', 'Connect the laptop to your home Wi-Fi (not a guest network), then run this again.');
} else {
  ok(`Phones will use  http://${best.address}:${PORT}/play  (${best.iface}, ${best.why})`);
  if (best.score < 10) warn(`That address doesn't look like a home Wi-Fi (${best.why})`, 'Turn off any VPN, make sure the laptop is on your home Wi-Fi, then run this again.');
  const others = list.slice(1).filter(c => c.score > -10);
  if (others.length) {
    console.log(`      (also found: ${others.map(c => `${c.address} on ${c.iface}`).join(', ')}; that's fine if the first one is your Wi-Fi)`);
  }
}

// 8. Things only you can check
console.log('\n  Before friends arrive:');
if (WIN) {
  console.log('    • First time only: when Windows asks if Node.js may use the network, tick "Private networks" and click Allow.');
  console.log('      Your home Wi-Fi must be set to "Private" (Settings → Network & internet → Wi-Fi → your network).');
  console.log('    • Plugged in, and sleep off for tonight: Settings → System → Power → Screen and sleep → "Never" (plugged in).');
  console.log('    • HDMI sound: click the speaker icon in the taskbar and pick the TV.');
} else {
  console.log('    • Plugged in, sleep off for tonight, sound output set to the TV.');
}
console.log('    • Join from your own phone once, on the same Wi-Fi, to see it work.');

console.log(problems ? `\n  ✗ ${problems} thing${problems > 1 ? 's' : ''} to fix (see → above), then run  npm run ready  again.\n`
  : warnings ? `\n  Almost ready: check the ! above. Then run  npm start\n`
  : '\n  ✓ Ready! Run  npm start  and open http://localhost:' + PORT + ' in Chrome.\n');
process.exit(problems ? 1 : 0);
