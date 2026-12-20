import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

interface PlayerRecord {
  id: string;
  name: string;
  color: string;
  score: number;
  combo: number;
  maxCombo: number;
  moves: number;
  connected: boolean;
  ready: boolean;
  ws: WebSocket;
}

interface RoomRecord {
  roomId: string;
  seed: number;
  durationSec: number;
  timeLeft: number;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  countdown: number;
  boardSize: number;
  numColors: number;
  players: Map<string, PlayerRecord>;
  winnerId: string | null;
  interval: ReturnType<typeof setInterval> | null;
  createdAt: number;
}

const rooms = new Map<string, RoomRecord>();
const lobbySubscribers = new Set<WebSocket>();

const PLAYER_COLORS = ['#f43f5e', '#3b82f6', '#10b981', '#a855f7'];

function generateRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(id) ? generateRoomId() : id;
}

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore closed socket error
    }
  }
}

function serializeRoom(room: RoomRecord) {
  return {
    roomId: room.roomId,
    seed: room.seed,
    durationSec: room.durationSec,
    timeLeft: room.timeLeft,
    status: room.status,
    countdown: room.countdown,
    boardSize: room.boardSize,
    numColors: room.numColors,
    winnerId: room.winnerId,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      score: p.score,
      combo: p.combo,
      maxCombo: p.maxCombo,
      moves: p.moves,
      connected: p.connected,
      ready: p.ready,
    })),
  };
}

function broadcastRoom(room: RoomRecord, extraEvent?: Record<string, unknown>): void {
  const msg = extraEvent || { type: 'room:state', room: serializeRoom(room) };
  for (const player of room.players.values()) {
    safeSend(player.ws, msg);
  }
}

function serializeLobby() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.status === 'waiting' && room.players.size > 0 && room.players.size < 2) {
      const first = room.players.values().next().value;
      list.push({
        roomId: room.roomId,
        hostName: first?.name || 'Host',
        playerCount: room.players.size,
        mode: 'sprint' as const,
        durationSec: room.durationSec,
        status: room.status,
      });
    }
  }
  return list.slice(0, 20);
}

function broadcastLobby(): void {
  const msg = { type: 'lobby:update', rooms: serializeLobby() };
  for (const ws of lobbySubscribers) {
    safeSend(ws, msg);
  }
}

function stopRoomTimer(room: RoomRecord): void {
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = null;
  }
}

function startCountdown(room: RoomRecord): void {
  if (room.status !== 'waiting') return;
  room.status = 'countdown';
  room.countdown = 3;
  room.timeLeft = room.durationSec;
  broadcastRoom(room);
  broadcastLobby();

  stopRoomTimer(room);
  room.interval = setInterval(() => {
    if (room.status === 'countdown') {
      room.countdown -= 1;
      if (room.countdown <= 0) {
        room.status = 'playing';
        room.timeLeft = room.durationSec;
      }
      broadcastRoom(room);
    } else if (room.status === 'playing') {
      room.timeLeft = Math.max(0, room.timeLeft - 1);
      if (room.timeLeft <= 0) {
        room.status = 'finished';
        const sorted = Array.from(room.players.values()).sort((a, b) => b.score - a.score);
        room.winnerId =
          sorted.length >= 2 && sorted[0].score === sorted[1].score
            ? 'draw'
            : sorted[0]?.id || null;
        stopRoomTimer(room);
      }
      broadcastRoom(room);
    } else {
      stopRoomTimer(room);
    }
  }, 1000);
}

async function bootstrap() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: serializeLobby() });
  });

  const server = http.createServer(app);

  // Attach WebSocket multiplayer server to same HTTP port
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let currentRoomId: string | null = null;
    let currentPlayerId: string | null = null;

    lobbySubscribers.add(ws);
    safeSend(ws, { type: 'lobby:update', rooms: serializeLobby() });

    const leaveCurrentRoom = () => {
      if (!currentRoomId || !currentPlayerId) return;
      const room = rooms.get(currentRoomId);
      if (!room) return;
      const p = room.players.get(currentPlayerId);
      if (p) {
        if (room.status === 'waiting') {
          room.players.delete(currentPlayerId);
        } else {
          p.connected = false;
        }
      }
      if (room.players.size === 0 || Array.from(room.players.values()).every((x) => !x.connected)) {
        stopRoomTimer(room);
        rooms.delete(currentRoomId);
      } else {
        broadcastRoom(room);
      }
      currentRoomId = null;
      currentPlayerId = null;
      broadcastLobby();
    };

    ws.on('message', (raw) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(raw));
      } catch {
        return;
      }
      const type = String(data.type || '');

      if (type === 'lobby:subscribe') {
        lobbySubscribers.add(ws);
        safeSend(ws, { type: 'lobby:update', rooms: serializeLobby() });
        return;
      }

      if (type === 'room:create') {
        leaveCurrentRoom();
        const playerName = String(data.name || 'Sugar Host').trim().slice(0, 28) || 'Sugar Host';
        const playerId = String(data.playerId || `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        const durationSec = Math.max(45, Math.min(180, Number(data.durationSec || 90)));
        const roomId = generateRoomId();
        const room: RoomRecord = {
          roomId,
          seed: Math.floor(Math.random() * 2147483640),
          durationSec,
          timeLeft: durationSec,
          status: 'waiting',
          countdown: 3,
          boardSize: 8,
          numColors: 5,
          players: new Map(),
          winnerId: null,
          interval: null,
          createdAt: Date.now(),
        };
        room.players.set(playerId, {
          id: playerId,
          name: playerName,
          color: PLAYER_COLORS[0],
          score: 0,
          combo: 0,
          maxCombo: 0,
          moves: 0,
          connected: true,
          ready: true,
          ws,
        });
        rooms.set(roomId, room);
        currentRoomId = roomId;
        currentPlayerId = playerId;
        safeSend(ws, { type: 'room:joined', roomId, playerId, room: serializeRoom(room) });
        broadcastLobby();
        return;
      }

      if (type === 'room:join') {
        const roomId = String(data.roomId || '').trim().toUpperCase().slice(0, 8);
        const room = rooms.get(roomId);
        if (!room) {
          safeSend(ws, { type: 'room:error', message: `Room ${roomId} not found.` });
          return;
        }
        const playerName = String(data.name || 'Sugar Rival').trim().slice(0, 28) || 'Sugar Rival';
        const playerId = String(data.playerId || `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);

        // Reconnect existing player slot if ID matches
        if (room.players.has(playerId)) {
          const existing = room.players.get(playerId)!;
          existing.ws = ws;
          existing.connected = true;
          currentRoomId = roomId;
          currentPlayerId = playerId;
          safeSend(ws, { type: 'room:joined', roomId, playerId, room: serializeRoom(room) });
          broadcastRoom(room);
          return;
        }

        if (room.players.size >= 2) {
          safeSend(ws, { type: 'room:error', message: 'This room is already full (2/2 players).' });
          return;
        }

        leaveCurrentRoom();
        room.players.set(playerId, {
          id: playerId,
          name: playerName,
          color: PLAYER_COLORS[room.players.size % PLAYER_COLORS.length],
          score: 0,
          combo: 0,
          maxCombo: 0,
          moves: 0,
          connected: true,
          ready: true,
          ws,
        });
        currentRoomId = roomId;
        currentPlayerId = playerId;
        safeSend(ws, { type: 'room:joined', roomId, playerId, room: serializeRoom(room) });
        broadcastRoom(room);
        broadcastLobby();

        // Auto-start countdown when 2nd player joins
        if (room.players.size === 2 && room.status === 'waiting') {
          startCountdown(room);
        }
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom();
        return;
      }

      if (type === 'room:rematch' && currentRoomId) {
        const room = rooms.get(currentRoomId);
        if (!room || room.players.size < 2) return;
        stopRoomTimer(room);
        room.seed = Math.floor(Math.random() * 2147483640);
        room.status = 'waiting';
        room.winnerId = null;
        room.timeLeft = room.durationSec;
        for (const p of room.players.values()) {
          p.score = 0;
          p.combo = 0;
          p.maxCombo = 0;
          p.moves = 0;
        }
        startCountdown(room);
        return;
      }

      if (type === 'game:score' && currentRoomId && currentPlayerId) {
        const room = rooms.get(currentRoomId);
        if (!room || room.status !== 'playing') return;
        const player = room.players.get(currentPlayerId);
        if (!player) return;

        const deltaScore = Math.max(0, Math.min(25000, Math.round(Number(data.deltaScore || 0))));
        const combo = Math.max(0, Math.min(99, Math.round(Number(data.combo || 1))));
        const clearedCount = Math.max(0, Math.min(64, Math.round(Number(data.clearedCount || 0))));

        player.score += deltaScore;
        player.combo = combo;
        player.maxCombo = Math.max(player.maxCombo, combo);
        player.moves += 1;

        broadcastRoom(room);

        // Send frosting attack to rival on big matches / cascades!
        const attackAmount = combo >= 3 ? 2 : clearedCount >= 5 ? 1 : 0;
        if (attackAmount > 0) {
          for (const other of room.players.values()) {
            if (other.id !== currentPlayerId) {
              safeSend(other.ws, {
                type: 'game:attack',
                fromName: player.name,
                frostCount: attackAmount,
              });
            }
          }
        }
        return;
      }
    });

    ws.on('close', () => {
      lobbySubscribers.delete(ws);
      leaveCurrentRoom();
    });
  });

  // Periodically sweep stale finished rooms (>10 min)
  setInterval(() => {
    const now = Date.now();
    for (const [id, room] of rooms.entries()) {
      if (now - room.createdAt > 10 * 60 * 1000 && room.status !== 'playing') {
        stopRoomTimer(room);
        rooms.delete(id);
      }
    }
  }, 60_000);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, '..', 'dist');
    const fallbackDist = path.resolve(__dirname, 'dist');
    const staticDir = fs.existsSync(distDir) ? distDir : fallbackDist;
    app.use(express.static(staticDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SugarPop 3D server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start SugarPop 3D server:', err);
  process.exit(1);
});
