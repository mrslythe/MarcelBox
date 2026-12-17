// WHAMJAM server: serves the TV page (/) and phone page (/play), runs rooms over Socket.IO.
// Dev:  npm run dev   (Vite middleware, live reload)
// Prod: npm run build && npm start

import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';
import { Server, type Socket } from 'socket.io';
import type { ActionReply, JoinReply, JoinRequest, PlayerAction, TvRoomInfo } from '../shared/protocol.ts';
import { createRoom, reduce, toView, type RoomAction, type RoomState } from './room.ts';

const PORT = Number(process.env.PORT ?? 3000);
const PROD = process.env.NODE_ENV === 'production';
const HOST_GRACE_MS = Number(process.env.HOST_GRACE_MS ?? 20_000);
const ROOM_IDLE_MS = 60 * 60_000;
// No vowels, so a random code can't spell a word.
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';

interface Room {
  state: RoomState;
  tokens: Map<string, string>; // reconnect token -> playerId
  sockets: Map<string, string>; // socket.id -> playerId
  hostTimer?: NodeJS.Timeout;
  lastActive: number;
}

const rooms = new Map<string, Room>();

function newCode(): string {
  for (;;) {
    const bytes = randomBytes(4);
    const code = Array.from(bytes, b => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
    if (!rooms.has(code)) return code;
  }
}

function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return 'localhost';
}

const PUBLIC_URL = (process.env.PUBLIC_URL ?? `http://${lanAddress()}:${PORT}`).replace(/\/$/, '');

// One handler for pages. Socket.IO answers its own /socket.io/ requests.
let pages: (req: IncomingMessage, res: ServerResponse) => void;
const http = createServer((req, res) => {
  if (req.url?.startsWith('/socket.io/')) return;
  // "/play?code=X" (what the QR points at) -> "/play/?code=X", the real page.
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/play') {
    res.writeHead(302, { Location: '/play/' + url.search });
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

function broadcast(room: Room) {
  io.to(room.state.code).emit('state', toView(room.state));
}

function dispatch(room: Room, action: RoomAction): string | undefined {
  const { state, error } = reduce(room.state, action);
  room.lastActive = Date.now();
  if (state !== room.state) {
    room.state = state;
    broadcast(room);
  }
  return error;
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
      room = { state: createRoom(fresh), tokens: new Map(), sockets: new Map(), lastActive: Date.now() };
      rooms.set(fresh, room);
    }
    socket.join(room.state.code);
    const joinUrl = `${PUBLIC_URL}/play?code=${room.state.code}`;
    const qrSvg = await QRCode.toString(joinUrl, { type: 'svg', margin: 1, color: { dark: '#1b1230', light: '#ffffff' } });
    reply({ code: room.state.code, joinUrl, qrSvg });
    socket.emit('state', toView(room.state));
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
      reply({ ok: true, playerId: known, token: req.token!, code });
      socket.emit('state', toView(room.state));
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
    reply({ ok: true, playerId: id, token, code });
    socket.emit('state', toView(room.state));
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
      case 'select': case 'back': case 'start':
        error = dispatch(room, { type: action.type, playerId });
        break;
      default:
        error = 'Unknown action.';
    }
    send(error ? { ok: false, error } : { ok: true });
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
      rooms.delete(code);
    }
  }
}, 60_000).unref();

http.listen(PORT, () => {
  console.log(`\n  WHAMJAM is on!`);
  console.log(`  TV screen:  http://localhost:${PORT}`);
  console.log(`  Phones:     ${PUBLIC_URL}/play\n`);
});
