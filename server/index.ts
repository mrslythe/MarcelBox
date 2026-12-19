// WHAMJAM server: serves the TV page (/) and phone page (/play), runs rooms over Socket.IO.
// Dev:  npm run dev   (Vite middleware, live reload)
// Prod: npm run build && npm start

import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { platform } from 'node:os';
import QRCode from 'qrcode';
import { Server, type Socket } from 'socket.io';
import type { ActionReply, JoinReply, JoinRequest, PlayerAction, TvRoomInfo } from '../shared/protocol.ts';
import { PIRATE } from './pirate.ts';
import { CALLBACKS, WHAMMY_DURATIONS, cleanName, createRoom, reduce, toView, type RoomAction, type RoomState } from './room.ts';
import { DURATIONS, setSmartyPack } from './games/smarty.ts';
import { MELD_DURATIONS, setMeldPack } from './games/meld.ts';
import { ODD_DURATIONS, ODD_TIMED, setOddPack } from './games/odd.ts';
import { FAKE_DURATIONS, FAKE_TIMED, setFakePack } from './games/fake.ts';
import { loadAboutPack, loadFakePack, loadMeldPack, loadOddPack, loadSmartyPack } from './content.ts';
import { setAboutPack } from './personal.ts';
import { lanAddress } from './network.ts';
import { NightLog, deviceOf, logEvents } from './nightlog.ts';

const PORT = Number(process.env.PORT ?? 3000);
const PROD = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
const HOST_GRACE_MS = Number(process.env.HOST_GRACE_MS ?? 20_000);
const ROOM_IDLE_MS = 60 * 60_000;
// No vowels, so a random code can't spell a word.
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';

interface Room {
  state: RoomState;
  tokens: Map<string, string>; // reconnect token -> playerId
  sockets: Map<string, string>; // socket.id -> playerId
  hostTimer?: NodeJS.Timeout;
  gameTimer?: NodeJS.Timeout;
  lastActive: number;
  log: NightLog;
}

const rooms = new Map<string, Room>();

// Game content and timing.
const smartyPack = loadSmartyPack(process.env.SMARTY_PACK ?? 'content/smarty-pants.json');
setSmartyPack(smartyPack);
const SPEED = Number(process.env.SMARTY_SPEED ?? 1); // 0.1 = 10x faster, for bot playtests
if (SPEED !== 1) {
  for (const k of Object.keys(DURATIONS) as (keyof typeof DURATIONS)[]) DURATIONS[k] *= SPEED;
  for (const k of Object.keys(MELD_DURATIONS) as (keyof typeof MELD_DURATIONS)[]) MELD_DURATIONS[k] *= SPEED;
  for (const k of Object.keys(ODD_DURATIONS) as (keyof typeof ODD_DURATIONS)[]) ODD_DURATIONS[k] *= SPEED;
  for (const k of Object.keys(FAKE_DURATIONS) as (keyof typeof FAKE_DURATIONS)[]) FAKE_DURATIONS[k] *= SPEED;
  for (const k of Object.keys(WHAMMY_DURATIONS) as (keyof typeof WHAMMY_DURATIONS)[]) WHAMMY_DURATIONS[k] *= SPEED;
}
// Playtests only: how often Mr. Zam tries a callback at a round intro (0..1).
if (process.env.CALLBACK_CHANCE) CALLBACKS.chance = Number(process.env.CALLBACK_CHANCE);
if (process.env.PIRATE_CHANCE) PIRATE.chance = Number(process.env.PIRATE_CHANCE); // playtests: 1 = every game
const meldPack = loadMeldPack(process.env.MELD_PACK ?? 'content/mind-meld.json');
setMeldPack(meldPack);
console.log(`  Smarty Pants: ${smartyPack.length} categories loaded`);
const oddPack = loadOddPack(process.env.ODD_PACK ?? 'content/odd-one-out.json');
setOddPack(oddPack);
console.log(`  Mind Meld: ${meldPack.length} prompts loaded`);
const fakePack = loadFakePack(process.env.FAKE_PACK ?? 'content/fake-facts.json');
setFakePack(fakePack);
console.log(`  Odd One Out: ${oddPack.length} cases loaded`);
console.log(`  Fake Facts: ${fakePack.length} facts loaded`);
const aboutPack = loadAboutPack(process.env.ABOUT_PACK ?? 'content/about-you.json');
setAboutPack(aboutPack);
console.log(`  About you: ${aboutPack.length} questions loaded`);

function newCode(): string {
  for (;;) {
    const bytes = randomBytes(4);
    const code = Array.from(bytes, b => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
    if (!rooms.has(code)) return code;
  }
}

// The night log (logs/ next to the game). NIGHT_LOG=off turns it off.
const LOG_DIR = process.env.NIGHT_LOG === 'off' ? null : (process.env.LOG_DIR ?? 'logs');
const VERSION = process.env.npm_package_version ?? '?';

const PUBLIC_URL = (process.env.PUBLIC_URL ?? `http://${lanAddress()}:${PORT}`).replace(/\/$/, '');

// One handler for pages. Socket.IO answers its own /socket.io/ requests.
let pages: (req: IncomingMessage, res: ServerResponse) => void;
const http = createServer((req, res) => {
  if (req.url?.startsWith('/socket.io/')) return;
  // "/play?code=X" (what the QR points at) -> "/play/?code=X", the real page.
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/play' || url.pathname === '/soundcheck') {
    res.writeHead(302, { Location: url.pathname + '/' + url.search });
    res.end();
    return;
  }
  pages(req, res);
});
const io = new Server(http, { pingInterval: 5000, pingTimeout: 8000 });

if (PROD) {
  const sirv = (await import('sirv')).default;
  const serve = sirv('dist', { etag: true });
  pages = (req, res) => serve(req, res, () => { res.statusCode = 404; res.end('Not found'); });
} else {
  const { createServer: createVite } = await import('vite');
  const vite = await createVite({ server: { middlewareMode: true, hmr: { server: http } }, appType: 'mpa' });
  pages = (req, res) => vite.middlewares(req, res);
}

/** Every screen gets its own copy: phones may hold a secret (Odd One Out), the TV never does. */
function broadcast(room: Room) {
  const now = Date.now();
  const tvView = toView(room.state, now);
  for (const sid of io.sockets.adapter.rooms.get(room.state.code) ?? []) {
    const viewer = room.sockets.get(sid);
    io.sockets.sockets.get(sid)?.emit('state', viewer ? toView(room.state, now, viewer) : tvView);
  }
}

function dispatch(room: Room, action: RoomAction): string | undefined {
  let result;
  try {
    result = reduce(room.state, action);
  } catch (e) {
    // A bug must not end the night: refuse this one action, keep the room, write it down.
    console.error(e);
    room.log.write({ ev: 'server-error', action: action.type, error: String((e as Error)?.stack ?? e).slice(0, 2000) });
    return 'Oops, that didn\'t work. Try again.';
  }
  const { state, error } = result;
  for (const ev of logEvents(room.state, state, action, error)) room.log.write(ev);
  room.lastActive = Date.now();
  if (state !== room.state) {
    room.state = state;
    broadcast(room);
    scheduleGameClock(room);
  }
  return error;
}

/** The server owns the clock: wake up at the next game deadline and advance. */
function scheduleGameClock(room: Room) {
  clearTimeout(room.gameTimer);
  if (room.state.paused !== null) return; // the clock stands still
  const { smarty, meld, odd, fake, whammys } = room.state;
  if (room.state.phase === 'awards') {
    if (whammys?.deadline == null) return;
    room.gameTimer = setTimeout(() => dispatch(room, { type: 'tick', now: Date.now() }), Math.max(0, whammys.deadline - Date.now()) + 5);
    return;
  }
  const deadline = (smarty ?? meld ?? odd ?? fake)?.deadline;
  if (room.state.phase !== 'playing' || deadline == null) return;
  const grace = smarty?.phase === 'answer' ? DURATIONS.grace
    : meld?.phase === 'answer' ? MELD_DURATIONS.grace
    : odd && ODD_TIMED.includes(odd.phase) ? ODD_DURATIONS.grace
    : fake && FAKE_TIMED.includes(fake.phase) ? FAKE_DURATIONS.grace : 0;
  const wait = Math.max(0, deadline + grace - Date.now()) + 5;
  room.gameTimer = setTimeout(() => dispatch(room, { type: 'tick', now: Date.now() }), wait);
}

/** If the host drops, give them a grace period to come back before handing host to someone else. */
function scheduleHostCheck(room: Room) {
  clearTimeout(room.hostTimer);
  room.hostTimer = setTimeout(() => dispatch(room, { type: 'reassignHost' }), HOST_GRACE_MS);
}

io.on('connection', (socket: Socket) => {
  let room: Room | undefined;
  let playerId: string | undefined;

  socket.on('tv:open', async (wanted: unknown, reply: (info: TvRoomInfo) => void) => {
    if (typeof reply !== 'function') return;
    const code = typeof wanted === 'string' ? wanted.toUpperCase() : '';
    room = rooms.get(code);
    if (!room) {
      const fresh = newCode();
      const log = new NightLog(LOG_DIR, fresh, { version: VERSION, node: process.version, system: platform(), speed: SPEED === 1 ? undefined : SPEED, tv: deviceOf(String(socket.handshake.headers['user-agent'] ?? '')) });
      room = { state: createRoom(fresh), tokens: new Map(), sockets: new Map(), lastActive: Date.now(), log };
      rooms.set(fresh, room);
      if (log.file) console.log(`  Room ${fresh}: night log in ${log.file}`);
    }
    socket.join(room.state.code);
    const joinUrl = `${PUBLIC_URL}/play?code=${room.state.code}`;
    const qrSvg = await QRCode.toString(joinUrl, { type: 'svg', margin: 1, color: { dark: '#1b1230', light: '#ffffff' } });
    reply({ code: room.state.code, joinUrl, qrSvg });
    socket.emit('state', toView(room.state, Date.now()));
  });

  socket.on('player:join', (req: JoinRequest, reply: (r: JoinReply) => void) => {
    if (typeof reply !== 'function') return;
    const code = String(req?.code ?? '').trim().toUpperCase();
    const target = rooms.get(code);
    if (!target) return reply({ ok: false, error: `No room called ${code || '????'}. Check the TV.` });

    // Reconnect: same seat, same score.
    const known = typeof req.token === 'string' ? target.tokens.get(req.token) : undefined;
    if (known) {
      room = target;
      playerId = known;
      room.sockets.set(socket.id, known);
      socket.join(code);
      dispatch(room, { type: 'setConnected', playerId: known, connected: true });
      room.log.write({ ev: 'device', who: room.state.players.find(p => p.id === known)?.name, device: deviceOf(String(socket.handshake.headers['user-agent'] ?? '')) });
      reply({ ok: true, playerId: known, token: req.token!, code });
      socket.emit('state', toView(room.state, Date.now(), known));
      return;
    }

    // Same name as a seat whose phone is gone (other browser, private tab, cleared data): take it back.
    const name = cleanName(req?.name);
    const away = target.state.players.find(p => p.name === name && !p.connected);
    if (away && ![...target.sockets.values()].includes(away.id)) {
      const token = randomUUID();
      room = target;
      playerId = away.id;
      room.tokens.set(token, away.id);
      room.sockets.set(socket.id, away.id);
      socket.join(code);
      dispatch(room, { type: 'setConnected', playerId: away.id, connected: true });
      room.log.write({ ev: 'seat-by-name', who: name, device: deviceOf(String(socket.handshake.headers['user-agent'] ?? '')) });
      reply({ ok: true, playerId: away.id, token, code });
      socket.emit('state', toView(room.state, Date.now(), away.id));
      return;
    }

    const id = randomUUID();
    const error = dispatch(target, { type: 'join', playerId: id, name: String(req?.name ?? '') });
    if (error) return reply({ ok: false, error });
    const token = randomUUID();
    room = target;
    playerId = id;
    room.tokens.set(token, id);
    room.sockets.set(socket.id, id);
    socket.join(code);
    room.log.write({ ev: 'device', who: room.state.players.find(p => p.id === id)?.name, device: deviceOf(String(socket.handshake.headers['user-agent'] ?? '')) });
    reply({ ok: true, playerId: id, token, code });
    socket.emit('state', toView(room.state, Date.now(), id));
  });

  socket.on('player:action', (action: PlayerAction, reply: (r: ActionReply) => void) => {
    const send = typeof reply === 'function' ? reply : () => {};
    if (!room || !playerId) return send({ ok: false, error: 'Join a room first.' });
    if (!action || typeof action !== 'object') return send({ ok: false, error: 'Bad action.' });
    let error: string | undefined;
    switch (action.type) {
      case 'move':
        error = dispatch(room, { type: 'move', playerId, delta: action.delta === -1 ? -1 : 1 });
        break;
      case 'pick':
        error = dispatch(room, { type: 'pick', playerId, index: Number(action.index) });
        break;
      case 'select': case 'back':
        error = dispatch(room, { type: action.type, playerId });
        break;
      case 'mute':
        error = dispatch(room, { type: 'mute', playerId, muted: action.muted === true });
        break;
      case 'pirate':
        error = dispatch(room, { type: 'pirate', playerId, on: action.on === true });
        break;
      case 'about':
        error = dispatch(room, {
          type: 'about', playerId, id: String(action.id ?? ''),
          text: action.text === null ? null : String(action.text ?? ''),
        });
        break;
      case 'feedback':
        error = dispatch(room, { type: 'feedback', playerId, ratings: action.ratings, best: action.best, change: action.change });
        break;
      case 'remove': {
        const target = String(action.target ?? '');
        error = dispatch(room, { type: 'remove', playerId, target });
        // Their old phone can't come back into a seat that's gone.
        if (!error) for (const [token, id] of room.tokens) if (id === target) room.tokens.delete(token);
        break;
      }
      case 'pause':
        error = dispatch(room, { type: 'pause', playerId, on: action.on === true, now: Date.now() });
        break;
      case 'endNight': case 'awardNext':
        error = dispatch(room, { type: action.type, playerId, now: Date.now() });
        break;
      case 'start':
        error = dispatch(room, { type: 'start', playerId, now: Date.now(), seed: randomBytes(4).readUInt32LE() });
        break;
      case 'game':
        error = dispatch(room, {
          type: 'game', playerId, move: action.move, now: Date.now(), seed: randomBytes(4).readUInt32LE(),
        });
        break;
      default:
        error = 'Unknown action.';
    }
    send(error ? { ok: false, error } : { ok: true });
  });

  // Errors on a screen (TV or phone) go into the night log too. A few per screen is plenty.
  let reported = 0;
  socket.on('client:error', (e: unknown) => {
    if (!room || ++reported > 20 || !e || typeof e !== 'object') return;
    const { page, message, where } = e as Record<string, unknown>;
    room.log.write({
      ev: 'screen-error', page: String(page ?? '?').slice(0, 10), who: playerId ? room.state.players.find(p => p.id === playerId)?.name : 'TV',
      device: deviceOf(String(socket.handshake.headers['user-agent'] ?? '')), message: String(message ?? '').slice(0, 500), where: String(where ?? '').slice(0, 200),
    });
  });

  socket.on('disconnect', () => {
    if (!room || !playerId) return;
    room.sockets.delete(socket.id);
    // Another tab of the same player may still be connected.
    if ([...room.sockets.values()].includes(playerId)) return;
    dispatch(room, { type: 'setConnected', playerId, connected: false });
    if (room.state.hostId === playerId) scheduleHostCheck(room);
  });
});

// Forget rooms nobody has touched for an hour.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const connected = io.sockets.adapter.rooms.get(code)?.size ?? 0;
    if (now - room.lastActive > ROOM_IDLE_MS && connected === 0) {
      clearTimeout(room.hostTimer);
      clearTimeout(room.gameTimer);
      rooms.delete(code);
    }
  }
}, 60_000).unref();

// If the server itself crashes, say so in every open night log before it goes.
process.on('uncaughtException', e => {
  console.error(e);
  for (const r of rooms.values()) r.log.write({ ev: 'crash', error: String(e?.stack ?? e).slice(0, 2000) });
  process.exit(1);
});

http.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} is already in use. Is WHAMJAM already running in another window? Close it and try again.\n`);
    process.exit(1);
  }
  throw e;
});

http.listen(PORT, () => {
  console.log(`\n  WHAMJAM is on!`);
  console.log(`  TV screen:  http://localhost:${PORT}`);
  console.log(`  Phones:     ${PUBLIC_URL}/play\n`);
});
