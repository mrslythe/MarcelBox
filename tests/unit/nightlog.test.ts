// Test night tools: the night log, end-of-night feedback, and picking the address phones use.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { setSmartyPack } from '../../server/games/smarty.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from '../../server/room.ts';
import { NightLog, deviceOf, logEvents, type LogEvent } from '../../server/nightlog.ts';
import { lanAddress, lanCandidates } from '../../server/network.ts';
import { setAboutPack } from '../../server/personal.ts';

const COLORS = ['Red', 'Blue', 'Green', 'Teal', 'Mauve', 'Puce'];
beforeEach(() => {
  setSmartyPack(Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, prompt: `Name a color ${i}`, items: COLORS.map(answer => ({ answer })) })));
  setAboutPack([{ id: 'q0', ask: 'Q?', about: 'thing', fact: "{name}'s thing is ____.", left: 'A', right: 'B' }]);
});

let t = 0;
/** Run an action and collect its log events. */
function run(s: RoomState, a: RoomAction, log: LogEvent[]): RoomState {
  const r = reduce(s, a);
  log.push(...logEvents(s, r.state, a, r.error));
  return r.state;
}
const tick = (s: RoomState, log: LogEvent[]) => run(s, { type: 'tick', now: (t += 1_000_000) }, log);

function smartyNight(log: LogEvent[]): RoomState {
  let s = createRoom('LOGS');
  for (const id of ['a', 'b', 'c']) s = run(s, { type: 'join', playerId: id, name: id.toUpperCase() }, log);
  s = run(s, { type: 'about', playerId: 'a', id: toView(s, 0, 'a').about!.id, text: 'my big secret' }, log);
  s = run(s, { type: 'select', playerId: 'a' }, log);
  s = run(s, { type: 'start', playerId: 'a', now: t, seed: 3 }, log);
  for (let i = 0; i < 300 && s.smarty!.phase !== 'final'; i++) {
    if (s.smarty!.phase === 'answer' && !s.smarty!.answers.a) {
      s = run(s, { type: 'game', playerId: 'a', move: { type: 'submit', text: 'Red' }, now: t }, log);
      s = run(s, { type: 'game', playerId: 'b', move: { type: 'submit', text: 'Puce' }, now: t }, log);
    }
    s = tick(s, log);
  }
  return run(s, { type: 'back', playerId: 'a' }, log);
}
const toPoster = (s: RoomState, log: LogEvent[]) => {
  s = run(s, { type: 'endNight', playerId: 'a', now: t }, log);
  for (let i = 0; i < 20 && !toView(s, t).whammys!.poster; i++) s = run(s, { type: 'awardNext', playerId: 'a', now: t }, log);
  return s;
};

describe('night log events', () => {
  it('a game: joins, start, every phase, the end with scores', () => {
    const log: LogEvent[] = [];
    smartyNight(log);
    expect(log.filter(e => e.ev === 'join').map(e => e.who)).toEqual(['A', 'B', 'C']);
    expect(log.find(e => e.ev === 'game-start')).toMatchObject({ game: 'Smarty Pants', players: 3, rounds: 3 });
    const phases = log.filter(e => e.ev === 'phase');
    expect(phases[0]).toMatchObject({ game: 'Smarty Pants', round: 1, phase: 'intro' });
    expect(phases.some(e => e.phase === 'answer' && e.round === 3)).toBe(true);
    const end = log.find(e => e.ev === 'game-end')!;
    expect(Object.keys(end.scores as object).sort()).toEqual(['A', 'B', 'C']);
    expect((end.winners as string[]).length).toBeGreaterThan(0);
  });

  it('never logs what players typed', () => {
    const log: LogEvent[] = [];
    smartyNight(log);
    const text = JSON.stringify(log);
    expect(log).toContainEqual({ ev: 'about', who: 'A', skipped: undefined });
    expect(text).not.toContain('my big secret');
    expect(text).not.toContain('Puce');
  });

  it('refused actions, drops, host changes, a quit mid-game', () => {
    const log: LogEvent[] = [];
    let s = createRoom('LOGS');
    for (const id of ['a', 'b', 'c']) s = run(s, { type: 'join', playerId: id, name: id.toUpperCase() }, log);
    s = run(s, { type: 'start', playerId: 'b', now: t }, log); // not the host
    expect(log.at(-1)).toMatchObject({ ev: 'refused', who: 'B', action: 'start' });
    s = run(s, { type: 'setConnected', playerId: 'a', connected: false }, log);
    s = run(s, { type: 'reassignHost' }, log);
    expect(log.slice(-2)).toEqual([{ ev: 'drop', who: 'A' }, { ev: 'host', who: 'B' }]);
    s = run(s, { type: 'setConnected', playerId: 'a', connected: true }, log);
    expect(log.at(-1)).toEqual({ ev: 'back', who: 'A' });
    s = run(s, { type: 'select', playerId: 'b' }, log);
    s = run(s, { type: 'start', playerId: 'b', now: t, seed: 1 }, log);
    s = run(s, { type: 'back', playerId: 'b' }, log);
    expect(log.find(e => e.ev === 'quit')).toMatchObject({ game: 'Smarty Pants', round: 1, by: 'B' });
    // Ticks that change nothing log nothing.
    const n = log.length;
    tick(createRoom('X'), log);
    expect(log.length).toBe(n);
  });

  it('the WHAMMYs, the poster and feedback', () => {
    const log: LogEvent[] = [];
    const s = toPoster(smartyNight(log), log);
    expect(log.find(e => e.ev === 'whammys')!.awards).toContain('Player of the Night: ' + (log.find(e => e.ev === 'game-end')!.winners as string[]).join(' & '));
    expect(log.find(e => e.ev === 'poster')).toMatchObject({ title: s.whammys!.poster.title });
    run(s, { type: 'feedback', playerId: 'b', ratings: { 'smarty-pants': 4 }, best: 'The Puce thing', change: '' }, log);
    expect(log.at(-1)).toEqual({ ev: 'feedback', who: 'B', ratings: { 'Smarty Pants': 4 }, best: 'The Puce thing', change: undefined });
  });
});

describe('end-of-night feedback', () => {
  it('opens with the poster, only for games played tonight', () => {
    const log: LogEvent[] = [];
    let s = smartyNight(log);
    expect(reduce(s, { type: 'feedback', playerId: 'a', ratings: { 'smarty-pants': 5 }, best: '', change: '' }).error).toMatch(/poster/);
    expect(toView(s, t, 'a').feedback).toBeNull();
    s = toPoster(s, log);
    expect(toView(s, t).feedback).toEqual({ games: ['smarty-pants'], sent: 0, of: 3, mine: null });
    s = run(s, { type: 'feedback', playerId: 'a', ratings: { 'smarty-pants': 5, 'mind-meld': 3, bogus: 2 }, best: '  so   good ', change: 'x'.repeat(500) }, log);
    const mine = toView(s, t, 'a').feedback!.mine!;
    expect(mine.ratings).toEqual({ 'smarty-pants': 5 }); // not played tonight = dropped
    expect(mine.best).toBe('so good');
    expect(mine.change).toHaveLength(140);
    expect(toView(s, t).feedback).toMatchObject({ sent: 1, of: 3, mine: null }); // the TV only counts
    expect(toView(s, t, 'b').feedback!.mine).toBeNull();
  });

  it('refuses bad stars and empty forms; sending again replaces it', () => {
    const log: LogEvent[] = [];
    let s = toPoster(smartyNight(log), log);
    for (const n of [0, 6, 2.5, '5']) {
      expect(reduce(s, { type: 'feedback', playerId: 'a', ratings: { 'smarty-pants': n }, best: '', change: '' }).error).toBe('Tap some stars first.');
    }
    expect(reduce(s, { type: 'feedback', playerId: 'zz', ratings: {}, best: 'hi', change: '' }).error).toBe('Join first.');
    s = run(s, { type: 'feedback', playerId: 'a', ratings: {}, best: 'Only words', change: '' }, log);
    s = run(s, { type: 'feedback', playerId: 'a', ratings: { 'smarty-pants': 2 }, best: '', change: 'Shorter' }, log);
    expect(toView(s, t, 'a').feedback!.mine).toEqual({ ratings: { 'smarty-pants': 2 }, best: '', change: 'Shorter' });
    expect(toView(s, t).feedback!.sent).toBe(1);
  });

  it('disconnected players who never sent are not counted', () => {
    const log: LogEvent[] = [];
    let s = toPoster(smartyNight(log), log);
    s = run(s, { type: 'setConnected', playerId: 'c', connected: false }, log);
    expect(toView(s, t).feedback).toMatchObject({ sent: 0, of: 2 });
  });
});

describe('the log file', () => {
  it('one line per event, with the time and how long the last screen stayed up', () => {
    const dir = mkdtempSync(join(tmpdir(), 'whamjam-log-'));
    try {
      const log = new NightLog(dir, 'BCDF', { version: '0.1.0' });
      expect(log.file).toMatch(/whamjam-\d{4}-\d\d-\d\d-\d{4}-BCDF\.jsonl$/);
      log.write({ ev: 'phase', game: 'Mind Meld', round: 1, phase: 'intro' });
      log.write({ ev: 'phase', game: 'Mind Meld', round: 1, phase: 'answer', personal: undefined });
      const lines = readFileSync(log.file!, 'utf8').trim().split('\n').map(l => JSON.parse(l));
      expect(lines[0]).toMatchObject({ ev: 'open', code: 'BCDF', version: '0.1.0' });
      expect(lines[0].t).toMatch(/^\d\d:\d\d:\d\d$/);
      expect(lines[1].prevSecs).toBeUndefined();
      expect(lines[2]).toMatchObject({ ev: 'phase', phase: 'answer' });
      expect(typeof lines[2].prevSecs).toBe('number');
      expect('personal' in lines[2]).toBe(false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('off = no file', () => {
    expect(new NightLog(null, 'BCDF', {}).file).toBeNull();
  });
});

describe('devices and the laptop address', () => {
  it('short device names', () => {
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1')).toBe('iPhone Safari');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe('Android Chrome');
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36')).toBe('Android Samsung Internet');
    expect(deviceOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toBe('Windows Chrome');
  });

  const net = (address: string) => [{ address, family: 'IPv4' as const, internal: false, netmask: '255.255.255.0', mac: '', cidr: null }];
  it('a Windows laptop with WSL and a VPN listed first still picks the Wi-Fi', () => {
    const list = {
      'vEthernet (WSL (Hyper-V firewall))': net('172.24.48.1'),
      'NordLynx': net('10.5.0.2'),
      'Wi-Fi': net('192.168.1.23'),
      'Loopback Pseudo-Interface 1': [{ ...net('127.0.0.1')[0], internal: true }],
    };
    expect(lanAddress(list)).toBe('192.168.1.23');
    expect(lanCandidates(list).map(c => c.iface)[0]).toBe('Wi-Fi');
  });
  it('a cable beats a virtual adapter; no router address is not usable', () => {
    expect(lanAddress({ 'VirtualBox Host-Only Network': net('192.168.56.1'), Ethernet: net('192.168.0.40') })).toBe('192.168.0.40');
    expect(lanAddress({ 'Wi-Fi': net('169.254.10.2') })).toBe('localhost');
    expect(lanAddress({})).toBe('localhost');
  });
});
