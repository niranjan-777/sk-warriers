import crypto from 'crypto';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { serializeRoom } from './gameEngine';
import { roomManager } from './roomManager';
import { AUDIO_DIR, ensureDirs, MODELS_DIR, store, TEXTURES_DIR, UPLOADS_DIR } from './store';
import { DEFAULT_AUDIO_FX, SPECIAL_EFFECTS } from './defaultData';
import { synthesizeVoice } from './tts';
import { AiDifficulty, FighterConfig, GameConfig, Gender, PlayerInput, StageId } from './types';

dotenv.config();
ensureDirs();

const PORT = Number(process.env.PORT || 3001);
const ADMIN_PIN = process.env.ADMIN_PIN || '4400';

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: true, credentials: true },
  pingInterval: 5000,
  pingTimeout: 10000,
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1h' }));

// Simple in-memory admin session token store
const adminTokens = new Set<string>();

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const token =
    req.header('x-admin-token') ||
    (req.header('authorization')?.startsWith('Bearer ')
      ? req.header('authorization')?.slice(7)
      : '');
  if (!token || !adminTokens.has(token)) {
    res.status(401).json({ error: 'Unauthorized: invalid or expired developer PIN session.' });
    return;
  }
  next();
}

// Broadcast live config/fighter updates to every connected lobby & arena
function broadcastLiveData() {
  io.emit('config:updated', {
    config: store.getConfig(),
    fighters: store.getFighters(),
  });
}

// Upload storage routing by field/extension
const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.glb' || ext === '.gltf' || ext === '.fbx') return cb(null, MODELS_DIR);
    if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return cb(null, TEXTURES_DIR);
    if (['.mp3', '.wav', '.ogg', '.m4a'].includes(ext)) return cb(null, AUDIO_DIR);
    cb(new Error(`Unsupported file format: ${ext}`), UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 32);
    cb(null, `${base}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 35 * 1024 * 1024 },
});

// ---- Public API ----
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    rooms: roomManager.getAllRooms().length,
    uptime: process.uptime(),
    ttsProviders: {
      elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
      google: Boolean(process.env.GOOGLE_TTS_API_KEY),
    },
  });
});

app.get('/api/bootstrap', (_req, res) => {
  res.json({
    config: store.getConfig(),
    fighters: store.getFighters(),
    specialEffects: SPECIAL_EFFECTS,
    defaultAudioFx: DEFAULT_AUDIO_FX,
  });
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, gender } = req.body as { text?: string; gender?: Gender };
    const result = await synthesizeVoice(text || '', gender === 'female' ? 'female' : 'male');
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: (err as Error).message });
  }
});

// ---- Developer CMS Auth & Endpoints ----
app.post('/api/admin/auth', (req, res) => {
  const { pin } = req.body as { pin?: string };
  if (String(pin || '').trim() !== ADMIN_PIN) {
    res.status(403).json({ ok: false, error: 'Incorrect Developer PIN.' });
    return;
  }
  const token = crypto.randomBytes(24).toString('hex');
  adminTokens.add(token);
  res.json({ ok: true, token });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = req.header('x-admin-token') || '';
  adminTokens.delete(token);
  res.json({ ok: true });
});

app.put('/api/admin/config', requireAdmin, (req, res) => {
  try {
    const saved = store.saveConfig(req.body as GameConfig);
    broadcastLiveData();
    res.json({ ok: true, config: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: (err as Error).message });
  }
});

app.post('/api/admin/fighters', requireAdmin, (req, res) => {
  try {
    const fighter = req.body as FighterConfig;
    if (!fighter?.name?.trim()) {
      res.status(400).json({ ok: false, error: 'Fighter name is required.' });
      return;
    }
    if (!fighter.id?.trim()) {
      fighter.id = `${fighter.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
    }
    const list = store.upsertFighter(fighter);
    broadcastLiveData();
    res.json({ ok: true, fighters: list, fighter });
  } catch (err) {
    res.status(400).json({ ok: false, error: (err as Error).message });
  }
});

app.delete('/api/admin/fighters/:id', requireAdmin, (req, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const list = store.deleteFighter(id);
    broadcastLiveData();
    res.json({ ok: true, fighters: list });
  } catch (err) {
    res.status(400).json({ ok: false, error: (err as Error).message });
  }
});

app.post('/api/admin/upload', requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ ok: false, error: 'No file received.' });
    return;
  }
  const rel = path.relative(UPLOADS_DIR, req.file.path).replace(/\\/g, '/');
  res.json({
    ok: true,
    url: `/uploads/${rel}`,
    originalName: req.file.originalname,
    size: req.file.size,
  });
});

app.post('/api/admin/tts-preview', requireAdmin, async (req, res) => {
  const { text, gender } = req.body as { text?: string; gender?: Gender };
  const result = await synthesizeVoice(text || '', gender === 'female' ? 'female' : 'male');
  res.json(result);
});

app.post('/api/admin/reset', requireAdmin, (_req, res) => {
  const data = store.resetDefaults();
  broadcastLiveData();
  res.json({ ok: true, ...data });
});

// ---- Socket.io Online 1v1 Multiplayer ----
io.on('connection', (socket) => {
  socket.emit('config:updated', {
    config: store.getConfig(),
    fighters: store.getFighters(),
  });

  socket.on('ping:check', (sentAt: number, ack?: (serverAt: number) => void) => {
    if (typeof ack === 'function') ack(sentAt);
  });

  socket.on(
    'room:create',
    (payload: { nickname?: string; fighterId?: string }, ack?: (res: unknown) => void) => {
      const { room, slot } = roomManager.createRoom(
        socket.id,
        (payload?.nickname || 'Player 1').slice(0, 18),
        payload?.fighterId
      );
      socket.join(room.code);
      const snap = serializeRoom(room, false);
      if (typeof ack === 'function') ack({ ok: true, roomCode: room.code, slot, state: snap });
      io.to(room.code).emit('room:state', snap);
    }
  );

  socket.on(
    'room:join',
    (
      payload: { roomCode: string; nickname?: string; fighterId?: string },
      ack?: (res: unknown) => void
    ) => {
      const result = roomManager.joinRoom(
        socket.id,
        payload?.roomCode || '',
        (payload?.nickname || 'Player 2').slice(0, 18),
        payload?.fighterId
      );
      if (result.error || !result.room) {
        if (typeof ack === 'function') ack({ ok: false, error: result.error });
        return;
      }
      socket.join(result.room.code);
      const snap = serializeRoom(result.room, false);
      if (typeof ack === 'function') {
        ack({ ok: true, roomCode: result.room.code, slot: result.slot, state: snap });
      }
      io.to(result.room.code).emit('room:state', snap);
    }
  );

  socket.on(
    'room:create_ai',
    (
      payload: {
        nickname?: string;
        difficulty?: AiDifficulty;
        fighterId?: string;
        aiFighterId?: string;
      },
      ack?: (res: unknown) => void
    ) => {
      const { room, slot } = roomManager.createAiRoom(
        socket.id,
        (payload?.nickname || 'Player').slice(0, 18),
        payload?.difficulty || 'medium',
        payload?.fighterId,
        payload?.aiFighterId
      );
      socket.join(room.code);
      const snap = serializeRoom(room, false);
      if (typeof ack === 'function') ack({ ok: true, roomCode: room.code, slot, state: snap });
      io.to(room.code).emit('room:state', snap);
    }
  );

  socket.on(
    'room:ai_config',
    (payload: { difficulty?: AiDifficulty; aiFighterId?: string }) => {
      const room = roomManager.setAiConfig(socket.id, payload || {});
      if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
    }
  );

  socket.on('room:select_fighter', (payload: { fighterId: string }) => {
    const room = roomManager.selectFighter(socket.id, payload?.fighterId);
    if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
  });

  socket.on('room:select_stage', (payload: { stageId: StageId }) => {
    const room = roomManager.selectStage(socket.id, payload?.stageId);
    if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
  });

  socket.on('room:ready', (payload: { ready: boolean }) => {
    const room = roomManager.setReady(socket.id, Boolean(payload?.ready));
    if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
  });

  socket.on('room:input', (payload: { seq?: number; input: Partial<PlayerInput> }) => {
    const ref = roomManager.getBySocket(socket.id);
    if (!ref) return;
    const target = ref.room.inputs[ref.slot];
    const src = payload?.input || {};
    target.left = Boolean(src.left);
    target.right = Boolean(src.right);
    target.block = Boolean(src.block);
    // Latch one-shot action presses so they aren't dropped between server ticks
    if (src.jump) target.jump = true;
    if (src.light) target.light = true;
    if (src.heavy) target.heavy = true;
    if (src.dash) target.dash = true;
    if (src.special) target.special = true;

    const p = ref.room.players[ref.slot];
    if (p && typeof payload?.seq === 'number') {
      p.lastSeq = payload.seq;
    }
    ref.room.lastActivityAt = Date.now();
  });

  socket.on('room:emote', (payload: { text: string }) => {
    const room = roomManager.triggerEmote(socket.id, payload?.text || '');
    if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
  });

  socket.on('room:switch_fighter', () => {
    const room = roomManager.switchFighter(socket.id);
    if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
  });

  socket.on('room:leave', () => {
    const ref = roomManager.getBySocket(socket.id);
    const code = ref?.room.code;
    const remaining = roomManager.leaveRoom(socket.id);
    if (code) socket.leave(code);
    if (remaining) {
      io.to(remaining.code).emit('room:state', serializeRoom(remaining, false));
    }
  });

  socket.on('disconnect', () => {
    const remaining = roomManager.leaveRoom(socket.id);
    if (remaining) {
      io.to(remaining.code).emit('room:state', serializeRoom(remaining, false));
    }
  });
});

// Authoritative 60Hz simulation loop, emitting snapshots at 20Hz (cuts mobile bandwidth/CPU while 60fps lerp stays silky)
const SIM_TICK_MS = 1000 / 60;
let tickCounter = 0;
setInterval(() => {
  roomManager.tick(1 / 60);
  tickCounter += 1;
  if (tickCounter % 3 === 0) {
    for (const room of roomManager.getAllRooms()) {
      if (room.phase === 'fighting' || room.events.length > 0) {
        io.to(room.code).emit('room:state', serializeRoom(room, true));
      }
    }
  }
}, SIM_TICK_MS);

// Serve built frontend app in production
const appDist = path.join(process.cwd(), '..', 'app', 'dist');
if (fs.existsSync(appDist)) {
  app.use(express.static(appDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(appDist, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n⚡ SKUCET Volt Clash 3D server running on http://localhost:${PORT}`);
  console.log(`   Admin CMS PIN: ${ADMIN_PIN} (route: /dev-admin)`);
});
