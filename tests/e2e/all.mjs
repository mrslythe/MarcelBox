// Runs every playtest one after another (each starts its own server on its own port) and prints a summary.
// Builds first. Usage: npm run playtest:all  (add names to run only some: npm run playtest:all -- meld odd)
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const ORDER = ['lobby', 'smarty', 'meld', 'odd', 'fake', 'phone', 'sound', 'about', 'avatars', 'callbacks', 'whammys', 'pirate', 'feedback', 'hosttools'];
const found = readdirSync(here).filter(f => f.endsWith('.playtest.mjs')).map(f => f.replace('.playtest.mjs', ''));
const all = [...ORDER.filter(n => found.includes(n)), ...found.filter(n => !ORDER.includes(n))];
const wanted = process.argv.slice(2);
const names = wanted.length ? all.filter(n => wanted.includes(n)) : all;

console.log('Building…');
const build = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const rows = [];
for (const name of names) {
  const t0 = Date.now();
  process.stdout.write(`\n▶ ${name}\n`);
  const r = spawnSync('node', [join(here, `${name}.playtest.mjs`)], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const last = out.trim().split('\n').filter(l => /PASSED|FAILED/.test(l)).pop() ?? out.trim().split('\n').pop() ?? '';
  const ok = r.status === 0 && /PASSED/.test(last);
  if (!ok) process.stdout.write(out.split('\n').filter(l => /✗|FAIL|Error|error/.test(l)).slice(0, 15).join('\n') + '\n');
  rows.push({ name, ok, secs: Math.round((Date.now() - t0) / 1000), last: last.trim() });
  console.log(`${ok ? '✓' : '✗'} ${name} (${rows.at(-1).secs}s) ${last.trim()}`);
}

console.log('\n===== SUMMARY =====');
for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(10)} ${String(r.secs).padStart(4)}s  ${r.last}`);
const failed = rows.filter(r => !r.ok).length;
console.log(failed ? `\n${failed} of ${rows.length} playtests FAILED` : `\nAll ${rows.length} playtests passed`);
process.exit(failed ? 1 : 0);
