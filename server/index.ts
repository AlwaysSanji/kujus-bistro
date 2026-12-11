import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { ClientMessage, ServerMessage } from '../shared/types.js';
import { GameRoom } from './GameRoom.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClientSession {
  ws: WebSocket;
  playerId: string;
  roomCode: string | null;
}

export function generateRoomCode(existing: Set<string>): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += letters[Math.floor(Math.random() * letters.length)];
    }
    if (!existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

export function createBistroServer(options?: {
  port?: number;
  shiftDuration?: number;
  serveStatic?: boolean;
}) {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const rooms = new Map<string, GameRoom>();
  const sessions = new Map<WebSocket, ClientSession>();
  const roomClients = new Map<string, Set<WebSocket>>();
  let playerSeq = 1;

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  if (options?.serveStatic !== false) {
    const clientDist = path.resolve(__dirname, '../client');
    app.use(express.static(clientDist));
    app.get('/{*splat}', (_req, res, next) => {
      res.sendFile(path.join(clientDist, 'index.html'), (err) => {
        if (err) next();
      });
    });
  }

  function send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  function broadcastRoom(code: string): void {
    const room = rooms.get(code);
    const clients = roomClients.get(code);
    if (!room || !clients || clients.size === 0) return;

    const snapshot = room.drainState();
    const payload = JSON.stringify({
      type: 'STATE_SNAPSHOT',
      room: snapshot
    } satisfies ServerMessage);

    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }

  function leaveCurrentRoom(session: ClientSession): void {
    if (!session.roomCode) return;
    const code = session.roomCode;
    const room = rooms.get(code);
    if (room) {
      room.removePlayer(session.playerId);
      const clients = roomClients.get(code);
      if (clients) {
        clients.delete(session.ws);
        if (clients.size === 0) {
          roomClients.delete(code);
          rooms.delete(code);
        } else {
          broadcastRoom(code);
        }
      }
    }
    session.roomCode = null;
  }

  wss.on('connection', (ws) => {
    const playerId = `p_${playerSeq++}`;
    const session: ClientSession = { ws, playerId, roomCode: null };
    sessions.set(ws, session);

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientMessage;
      } catch {
        send(ws, { type: 'ERROR', message: 'Invalid message payload.' });
        return;
      }

      if (msg.type === 'HEARTBEAT') return;

      if (msg.type === 'CREATE_ROOM') {
        leaveCurrentRoom(session);
        const code = generateRoomCode(new Set(rooms.keys()));
        const room = new GameRoom(code, msg.difficulty ?? 'normal', options?.shiftDuration);
        room.addPlayer(playerId, msg.name, msg.color, msg.hat);
        rooms.set(code, room);

        const set = new Set<WebSocket>([ws]);
        roomClients.set(code, set);
        session.roomCode = code;

        send(ws, { type: 'WELCOME', playerId, room: room.drainState() });
        return;
      }

      if (msg.type === 'JOIN_ROOM') {
        const code = msg.code.trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'ERROR', message: `Room "${code}" not found.` });
          return;
        }
        if (room.players.length >= 4) {
          send(ws, { type: 'ERROR', message: 'Room is full (max 4 chefs).' });
          return;
        }

        leaveCurrentRoom(session);
        room.addPlayer(playerId, msg.name, msg.color, msg.hat);
        session.roomCode = code;
        let set = roomClients.get(code);
        if (!set) {
          set = new Set<WebSocket>();
          roomClients.set(code, set);
        }
        set.add(ws);

        send(ws, { type: 'WELCOME', playerId, room: room.drainState() });
        broadcastRoom(code);
        return;
      }

      if (!session.roomCode) {
        send(ws, { type: 'ERROR', message: 'Join or create a room first.' });
        return;
      }

      const room = rooms.get(session.roomCode);
      if (!room) return;

      switch (msg.type) {
        case 'UPDATE_PROFILE':
          room.updateProfile(playerId, msg.name, msg.color, msg.hat);
          broadcastRoom(room.code);
          break;
        case 'SET_DIFFICULTY':
          room.setDifficulty(playerId, msg.difficulty);
          broadcastRoom(room.code);
          break;
        case 'START_SHIFT':
        case 'NEXT_SHIFT':
          if (room.startShift(playerId)) {
            broadcastRoom(room.code);
          }
          break;
        case 'OPEN_SHOP':
          if (room.openShop(playerId)) {
            broadcastRoom(room.code);
          }
          break;
        case 'BUY_UPGRADE':
          if (room.buyUpgrade(playerId, msg.upgradeId)) {
            broadcastRoom(room.code);
          }
          break;
        case 'HIRE_STAFF':
          if (room.hireStaff(playerId, msg.role)) {
            broadcastRoom(room.code);
          }
          break;
        case 'UPGRADE_STAFF':
          if (room.upgradeStaff(playerId, msg.staffId)) {
            broadcastRoom(room.code);
          }
          break;
        case 'BONUS_STAFF':
          if (room.bonusStaff(playerId, msg.staffId)) {
            broadcastRoom(room.code);
          }
          break;
        case 'FIRE_STAFF':
          if (room.fireStaff(playerId, msg.staffId)) {
            broadcastRoom(room.code);
          }
          break;
        case 'BUY_STOCK':
          if (room.buyStock(playerId, msg.item)) {
            broadcastRoom(room.code);
          }
          break;
        case 'CLICK_TILE':
          room.clickTile(playerId, msg.tx, msg.ty, msg.customerId);
          break;
        case 'PING':
          room.handlePing(playerId, msg.text);
          broadcastRoom(room.code);
          break;
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(session);
      sessions.delete(ws);
    });
  });

  // 20Hz authoritative simulation tick
  const tickHandle = setInterval(() => {
    for (const [code, room] of rooms) {
      if (room.phase === 'playing') {
        room.tick(0.05);
        broadcastRoom(code);
      }
    }
  }, 50);

  return {
    app,
    server,
    wss,
    rooms,
    close: () => {
      clearInterval(tickHandle);
      wss.close();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}

// Start server directly when executed as entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT ?? 3000);
  const { server } = createBistroServer({ port });
  server.listen(port, '0.0.0.0', () => {
    console.log(`Kuju's Bistro server running at http://localhost:${port}`);
  });
}
