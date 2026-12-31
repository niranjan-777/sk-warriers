import crypto from 'crypto';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { applyWinnerDuration, serializeRoom } from './gameEngine';
import { roomManager } from './roomManager';
import { AUDIO_DIR, DATA_DIR, ensureDirs, MODELS_DIR, store, TEXTURES_DIR, UPLOADS_DIR } from './store';
import { DEFAULT_AUDIO_FX, SPECIAL_EFFECTS } from './defaultData';
import { synthesizeVoice } from './tts';
import { AiDifficulty, FighterConfig, GameConfig, Gender, PlayerInput, StageId } from './types';

dotenv.config();
ensureDirs();

const PORT = Number(process.env.PORT || 3001);
const ADMIN_PIN = (process.env.ADMIN_PIN || '').trim() || '4400';
const CORS_ORIGINS = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const corsOption =
  CORS_ORIGINS.length > 0
    ? CORS_ORIGINS
    : process.env.NODE_ENV === 'production'
      ? false
      : true;

if (process.env.NODE_ENV === 'production' && !process.env.ADMIN_PIN) {
  console.warn('[SECURITY] ADMIN_PIN env var not set in production! Set ADMIN_PIN in Railway Variables.');
}

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: corsOption, credentials: Boolean(CORS_ORIGINS.length > 0) },
  pingInterval: 5000,
  pingTimeout: 10000,
});

app.use(cors({ origin: corsOption, credentials: Boolean(CORS_ORIGINS.length > 0) }));
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1h' }));

// Signed HMAC admin tokens + file-backed revoked list survive server restarts!
const SECRET_PATH = path.join(DATA_DIR, '.session_secret');
const loadSessionSecret = () => {
  if (process.env.SESSION_SECRET?.trim()) return process.env.SESSION_SECRET.trim();
  try {
    if (fs.existsSync(SECRET_PATH)) return fs.readFileSync(SECRET_PATH, 'utf-8').trim();
    const s = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_PATH, s, 'utf-8');
    return s;
  } catch {
    return crypto.createHash('sha256').update(`volt-${ADMIN_PIN}`).digest('hex');
  }
};
const SESSION_SECRET = loadSessionSecret();
const revokedTokens = new Set<string>();
const pinAttempts = new Map<string, { count: number; resetAt: number }>();

function issueAdminToken(): string {
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${exp}.${nonce}`;
  const sig = crypto
    .createHmac('sha256', `${SESSION_SECRET}:${ADMIN_PIN}`)
    .update(payload)
    .digest('hex');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  if (!token || revokedTokens.has(token)) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;
  const expected = crypto
    .createHmac('sha256', `${SESSION_SECRET}:${ADMIN_PIN}`)
    .update(`${expStr}.${nonce}`)
    .digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

function cleanupAdminTokens() {
  const now = Date.now();
  for (const [ip, rec] of pinAttempts.entries()) {
    if (rec.resetAt <= now) pinAttempts.delete(ip);
  }
  if (revokedTokens.size > 500) revokedTokens.clear();
}
setInterval(cleanupAdminTokens, 60_000 * 10);

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const token =
    req.header('x-admin-token') ||
    (req.header('authorization')?.startsWith('Bearer ')
      ? req.header('authorization')?.slice(7)
      : '');
  if (!verifyAdminToken(token || '')) {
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

const ALLOWED_MODEL_EXT = new Set(['.glb', '.gltf', '.fbx']);
const ALLOWED_IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const ALLOWED_AUDIO_EXT = new Set(['.mp3', '.wav', '.ogg', '.m4a']);

// Upload storage routing by field/extension with strict validation
const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MODEL_EXT.has(ext)) return cb(null, MODELS_DIR);
    if (ALLOWED_IMG_EXT.has(ext)) return cb(null, TEXTURES_DIR);
    if (ALLOWED_AUDIO_EXT.has(ext)) return cb(null, AUDIO_DIR);
    cb(new Error(`Unsupported file format: ${ext || 'unknown'}`), UPLOADS_DIR);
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
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MODEL_EXT.has(ext) || ALLOWED_IMG_EXT.has(ext) || ALLOWED_AUDIO_EXT.has(ext)) {
      cb(null, true);
      return;
    }
    cb(new Error(`Unsupported file format: ${ext || 'unknown'}. Allowed: .glb, .gltf, .fbx, .png, .jpg, .webp, .mp3, .wav, .ogg`));
  },
});

// ---- Public API & Railway Healthchecks ----
const healthPayload = () => ({
  ok: true,
  rooms: roomManager.getAllRooms().length,
  uptime: process.uptime(),
  ttsProviders: {
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
    google: Boolean(process.env.GOOGLE_TTS_API_KEY),
  },
});

app.get('/health', (_req, res) => {
  res.status(200).json(healthPayload());
});

app.get('/api/health', (_req, res) => {
  res.status(200).json(healthPayload());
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
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const rec = pinAttempts.get(ip);
  if (rec && rec.resetAt > now && rec.count >= 8) {
    res.status(429).json({ ok: false, error: 'Too many failed PIN attempts. Wait 1 minute.' });
    return;
  }

  const { pin } = req.body as { pin?: string };
  if (String(pin || '').trim() !== ADMIN_PIN) {
    const nextCount = rec && rec.resetAt > now ? rec.count + 1 : 1;
    pinAttempts.set(ip, { count: nextCount, resetAt: now + 60_000 });
    res.status(403).json({ ok: false, error: 'Incorrect Developer PIN.' });
    return;
  }
  pinAttempts.delete(ip);
  const token = issueAdminToken();
  res.json({ ok: true, token });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  const token = req.header('x-admin-token') || '';
  if (token) revokedTokens.add(token);
  res.json({ ok: true });
});

const sanitizeAssetUrl = (u: unknown): string | null => {
  if (typeof u !== 'string') return null;
  const trimmed = u.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/models/') ||
    /^https?:\/\//i.test(trimmed)
  ) {
    return trimmed.slice(0, 300);
  }
  return null;
};

app.put('/api/admin/config', requireAdmin, (req, res) => {
  try {
    const body = req.body as Partial<GameConfig>;
    if (!body?.gameTitle?.trim() || !body?.collegeName?.trim()) {
      res.status(400).json({ ok: false, error: 'Game Title and College Name cannot be empty.' });
      return;
    }
    const base = store.getConfig();
    const safeStages = Array.isArray(body.stages) && body.stages.length > 0
      ? body.stages.slice(0, 6).map((s, i) => ({
          ...base.stages[i],
          ...s,
          name: String(s?.name || base.stages[i]?.name || 'Arena').trim().slice(0, 48),
          subtitle: String(s?.subtitle || '').trim().slice(0, 100),
        }))
      : base.stages;
    const safeWeapons = Array.isArray(body.weapons) && body.weapons.length > 0
      ? body.weapons.slice(0, 10).map((w, i) => ({
          ...base.weapons[i],
          ...w,
          name: String(w?.name || base.weapons[i]?.name || 'Weapon').trim().slice(0, 48),
          shortLabel: String(w?.shortLabel || base.weapons[i]?.shortLabel || 'Gear').trim().slice(0, 16),
        }))
      : base.weapons;
    const safeEmotes = Array.isArray(body.emotes) && body.emotes.length > 0
      ? body.emotes
          .slice(0, 12)
          .filter((e) => e?.label?.trim() && e?.text?.trim())
          .map((e, i) => ({
            id: String(e.id || `em_${i}`).slice(0, 24),
            label: String(e.label).trim().slice(0, 24),
            text: String(e.text).trim().slice(0, 64),
          }))
      : base.emotes;
    const sanitizeList = (arr: unknown, fb: string[]) =>
      Array.isArray(arr)
        ? arr.map((x) => String(x || '').trim().slice(0, 60)).filter(Boolean).slice(0, 20)
        : fb;
    const clean: GameConfig = {
      ...base,
      ...body,
      gameTitle: body.gameTitle.trim().slice(0, 48),
      collegeName: body.collegeName.trim().slice(0, 48),
      tagline: String(body.tagline || '').trim().slice(0, 100),
      roundBannerPrefix: String(body.roundBannerPrefix || base.roundBannerPrefix).trim().slice(0, 16),
      fightBannerText: String(body.fightBannerText || base.fightBannerText).trim().slice(0, 28),
      koBannerText: String(body.koBannerText || base.koBannerText).trim().slice(0, 28),
      shortCircuitBannerText: String(body.shortCircuitBannerText || base.shortCircuitBannerText).trim().slice(0, 36),
      specialMoveName: String(body.specialMoveName || base.specialMoveName).trim().slice(0, 28),
      specialMeterLabel: String(body.specialMeterLabel || base.specialMeterLabel).trim().slice(0, 20),
      winnerAutoSyncAudio:
        typeof body.winnerAutoSyncAudio === 'boolean'
          ? body.winnerAutoSyncAudio
          : (base.winnerAutoSyncAudio ?? true),
      winnerDurationSec: clampNum(
        body.winnerDurationSec,
        2,
        15,
        base.winnerDurationSec ?? 4
      ),
      rematchDelayMs: Math.max(2000, Math.min(8000, Number(body.rematchDelayMs) || 3600)),
      stages: safeStages,
      weapons: safeWeapons,
      emotes: safeEmotes.length > 0 ? safeEmotes : base.emotes,
      announcerSlang: {
        intro: sanitizeList(body.announcerSlang?.intro, base.announcerSlang.intro),
        combo: sanitizeList(body.announcerSlang?.combo, base.announcerSlang.combo),
        heavy: sanitizeList(body.announcerSlang?.heavy, base.announcerSlang.heavy),
        block: sanitizeList(body.announcerSlang?.block, base.announcerSlang.block),
        special: sanitizeList(body.announcerSlang?.special, base.announcerSlang.special),
        ko: sanitizeList(body.announcerSlang?.ko, base.announcerSlang.ko),
      },
    };
    const saved = store.saveConfig(clean);
    broadcastLiveData();
    res.json({ ok: true, config: saved });
  } catch (err) {
    res.status(400).json({ ok: false, error: (err as Error).message });
  }
});

const clampNum = (v: unknown, min: number, max: number, fb: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
};
const isHexColor = (c: unknown, fb: string) =>
  typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.trim()) ? c.trim() : fb;

app.post('/api/admin/fighters', requireAdmin, (req, res) => {
  try {
    const payload = req.body as FighterConfig & { replaceDefaults?: boolean };
    const replaceDefaults = Boolean(payload?.replaceDefaults);
    const f = { ...payload } as FighterConfig;
    delete (f as unknown as { replaceDefaults?: boolean }).replaceDefaults;
    if (!f?.name?.trim()) {
      res.status(400).json({ ok: false, error: 'Fighter name is required.' });
      return;
    }
    if (!f.id?.trim()) {
      f.id = `${f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
    }
    const validWeapons = new Set(['pipe_wrench', 'soldering_iron', 'multimeter_whip', 'tesla_gauntlets', 'oscilloscope_shield']);
    const validEffects = new Set(SPECIAL_EFFECTS.map((e) => e.id));
    const validIntroAnims = new Set([
      'aura_walk',
      'whip_spin',
      'mass_step_dance',
      'electric_power_up',
      'thunder_drop',
      'boss_stance',
      'shadow_boxing',
      'dappu_groove',
      'hero_salute',
    ]);
    f.name = f.name.trim().slice(0, 28);
    f.shortName = (f.shortName?.trim() || f.name.split(/\s+/)[0]).toUpperCase().slice(0, 12);
    f.dept = (f.dept?.trim() || 'SKUCET').slice(0, 24);
    f.gender = f.gender === 'female' ? 'female' : 'male';
    f.weaponId = validWeapons.has(f.weaponId) ? f.weaponId : 'tesla_gauntlets';
    f.specialEffectId = f.specialEffectId && validEffects.has(f.specialEffectId) ? f.specialEffectId : 'lightning_storm';
    f.introAnimId = f.introAnimId && validIntroAnims.has(f.introAnimId) ? f.introAnimId : 'aura_walk';
    f.introSongDurationSec = clampNum(f.introSongDurationSec, 2, 10, 2);
    f.winnerAutoSyncAudio =
      typeof f.winnerAutoSyncAudio === 'boolean' ? f.winnerAutoSyncAudio : null;
    f.winnerDurationSec =
      typeof f.winnerDurationSec === 'number' && Number.isFinite(f.winnerDurationSec)
        ? clampNum(f.winnerDurationSec, 2, 15, 4)
        : null;
    f.customModelUrl = sanitizeAssetUrl(f.customModelUrl);
    f.customHeadModelUrl = sanitizeAssetUrl(f.customHeadModelUrl);
    f.customFaceTextureUrl = sanitizeAssetUrl(f.customFaceTextureUrl);
    f.customIntroAnimUrl = sanitizeAssetUrl(f.customIntroAnimUrl);
    f.customSpecialAnimUrl = sanitizeAssetUrl(f.customSpecialAnimUrl);
    f.specialSfxUrl = sanitizeAssetUrl(f.specialSfxUrl);
    f.introSongUrl = sanitizeAssetUrl(f.introSongUrl);
    if (f.voices) {
      for (const k of ['select', 'intro', 'attack', 'special', 'ko'] as const) {
        if (f.voices[k]) {
          f.voices[k] = {
            text: String(f.voices[k]?.text || '').trim().slice(0, 200),
            audioUrl: sanitizeAssetUrl(f.voices[k]?.audioUrl) || undefined,
          };
        }
      }
    }
    f.arcColor = isHexColor(f.arcColor, '#22d3ee');
    f.stats = {
      speed: clampNum(f.stats?.speed, 30, 100, 80),
      power: clampNum(f.stats?.power, 30, 100, 80),
      voltage: clampNum(f.stats?.voltage, 30, 100, 80),
    };
    if (f.audioFx) {
      f.audioFx = {
        bassBoostDb: clampNum(f.audioFx.bassBoostDb, -6, 20, 10),
        pitchRate: clampNum(f.audioFx.pitchRate, 0.65, 1.45, 1.0),
        echoAmount: clampNum(f.audioFx.echoAmount, 0, 0.85, 0.14),
        reverbAmount: clampNum(f.audioFx.reverbAmount, 0, 0.85, 0.12),
        distortion: clampNum(f.audioFx.distortion, 0, 1, 0.08),
        volume: clampNum(f.audioFx.volume, 0.2, 1.5, 1.0),
      };
    }
    const list = store.upsertFighter(f, replaceDefaults);
    broadcastLiveData();
    res.json({ ok: true, fighters: list, fighter: f, defaultsReplaced: store.getMeta().defaultsReplaced });
  } catch (err) {
    res.status(400).json({ ok: false, error: (err as Error).message });
  }
});

app.delete('/api/admin/fighters/:id', requireAdmin, (req, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const list = store.deleteFighter(id);
    roomManager.reassignDeletedFighter(id);
    broadcastLiveData();
    res.json({ ok: true, fighters: list });
  } catch (err) {
    res.status(400).json({ ok: false, error: (err as Error).message });
  }
});

app.post('/api/admin/upload', requireAdmin, (req, res) => {
  const declaredLen = Number(req.header('content-length') || 0);
  if (declaredLen > 21 * 1024 * 1024) {
    res.status(413).json({ ok: false, error: 'Upload exceeds 20 MB maximum size.' });
    return;
  }
  upload.single('file')(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Upload rejected.';
      const status = /file too large/i.test(msg) ? 413 : 400;
      res.status(status).json({ ok: false, error: msg });
      return;
    }
    if (!req.file) {
      res.status(400).json({ ok: false, error: 'No file received.' });
      return;
    }
    const ext = path.extname(req.file.originalname).toLowerCase();
    const maxBytes = ALLOWED_IMG_EXT.has(ext)
      ? 5 * 1024 * 1024
      : ALLOWED_AUDIO_EXT.has(ext)
        ? 8 * 1024 * 1024
        : 20 * 1024 * 1024;
    if (req.file.size > maxBytes) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
      res.status(413).json({
        ok: false,
        error: `File too large for mobile (${(req.file.size / (1024 * 1024)).toFixed(1)} MB). Max allowed: ${maxBytes / (1024 * 1024)} MB.`,
      });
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

// Per-socket rate limiting to stop spam / flood / speed-hack abuse
const socketRates = new Map<string, { inputWindow: number; inputCount: number; lastEmote: number; joinWindow: number; joinCount: number }>();

function getRate(id: string) {
  let r = socketRates.get(id);
  if (!r) {
    r = { inputWindow: Date.now(), inputCount: 0, lastEmote: 0, joinWindow: Date.now(), joinCount: 0 };
    socketRates.set(id, r);
  }
  return r;
}

function allowRoomAction(socketId: string): boolean {
  const rate = getRate(socketId);
  const now = Date.now();
  if (now - rate.joinWindow >= 60_000) {
    rate.joinWindow = now;
    rate.joinCount = 0;
  }
  rate.joinCount += 1;
  return rate.joinCount <= 20;
}

roomManager.setOnGraceExpired((remaining) => {
  io.to(remaining.code).emit('room:state', serializeRoom(remaining, false));
});

// ---- Socket.io Online 1v1 Multiplayer ----
io.on('connection', (socket) => {
  socket.emit('config:updated', {
    config: store.getConfig(),
    fighters: store.getFighters(),
  });

  socket.on('ping:check', (sentAt: unknown, ack?: (serverAt: number) => void) => {
    if (typeof ack === 'function' && typeof sentAt === 'number' && Number.isFinite(sentAt)) {
      ack(sentAt);
    }
  });

  socket.on(
    'room:create',
    (payload: { nickname?: string; fighterId?: string }, ack?: (res: unknown) => void) => {
      if (!allowRoomAction(socket.id)) {
        ack?.({ ok: false, error: 'Too many room requests. Wait a moment.' });
        return;
      }
      const { room, slot } = roomManager.createRoom(
        socket.id,
        (payload?.nickname || 'Player 1').slice(0, 18),
        payload?.fighterId
      );
      const reconnectToken = crypto.randomBytes(16).toString('hex');
      roomManager.assignReconnectToken(socket.id, reconnectToken);
      socket.join(room.code);
      const snap = serializeRoom(room, false);
      if (typeof ack === 'function') {
        ack({ ok: true, roomCode: room.code, slot, reconnectToken, state: snap });
      }
      io.to(room.code).emit('room:state', snap);
    }
  );

  socket.on(
    'room:join',
    (
      payload: { roomCode: string; nickname?: string; fighterId?: string },
      ack?: (res: unknown) => void
    ) => {
      if (!allowRoomAction(socket.id)) {
        ack?.({ ok: false, error: 'Too many room requests. Wait a moment.' });
        return;
      }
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
      const reconnectToken = crypto.randomBytes(16).toString('hex');
      roomManager.assignReconnectToken(socket.id, reconnectToken);
      socket.join(result.room.code);
      const snap = serializeRoom(result.room, false);
      if (typeof ack === 'function') {
        ack({
          ok: true,
          roomCode: result.room.code,
          slot: result.slot,
          reconnectToken,
          state: snap,
        });
      }
      io.to(result.room.code).emit('room:state', snap);
    }
  );

  socket.on(
    'room:reconnect',
    (payload: { roomCode: string; reconnectToken: string }, ack?: (res: unknown) => void) => {
      const res = roomManager.reconnectPlayer(
        socket.id,
        payload?.roomCode || '',
        payload?.reconnectToken || ''
      );
      if (res.error || !res.room) {
        ack?.({ ok: false, error: res.error || 'Reconnect failed.' });
        return;
      }
      socket.join(res.room.code);
      const snap = serializeRoom(res.room, false);
      ack?.({ ok: true, slot: res.slot, state: snap });
      io.to(res.room.code).emit('room:state', snap);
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
      if (!allowRoomAction(socket.id)) {
        ack?.({ ok: false, error: 'Too many room requests. Wait a moment.' });
        return;
      }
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
    const rate = getRate(socket.id);
    const now = Date.now();
    if (now - rate.inputWindow >= 1000) {
      rate.inputWindow = now;
      rate.inputCount = 0;
    }
    rate.inputCount += 1;
    // Allow up to 35 inputs/sec cleanly; drop excessive floods
    if (rate.inputCount > 35) return;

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
    ref.room.lastActivityAt = now;
  });

  socket.on('room:emote', (payload: { text: string }) => {
    const rate = getRate(socket.id);
    const now = Date.now();
    // Strict cooldown: max 1 emote every 1.4s per player (stops emote spam storms)
    if (now - rate.lastEmote < 1400) return;
    rate.lastEmote = now;
    const room = roomManager.triggerEmote(socket.id, payload?.text || '');
    if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
  });

  socket.on('room:rematch', () => {
    const room = roomManager.voteRematch(socket.id);
    if (room) io.to(room.code).emit('room:state', serializeRoom(room, false));
  });

  socket.on('room:winner_duration', (payload: { durationSec?: number }) => {
    const ref = roomManager.getBySocket(socket.id);
    if (!ref) return;
    const sec = Number(payload?.durationSec);
    if (!Number.isFinite(sec)) return;
    if (applyWinnerDuration(ref.room, sec)) {
      io.to(ref.room.code).emit('room:state', serializeRoom(ref.room, false));
    }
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
    socketRates.delete(socket.id);
    const remaining = roomManager.handleSocketDisconnect(socket.id);
    if (remaining) {
      io.to(remaining.code).emit('room:state', serializeRoom(remaining, false));
    }
  });
});

// Authoritative 60Hz simulation loop using real elapsed delta time (prevents OS timer drift!)
// Emits snapshots at ~20Hz to keep mobile bandwidth/CPU light while 60fps client lerp stays silky.
const SIM_TICK_MS = 1000 / 60;
let lastTickMs = Date.now();
let emitAccumulator = 0;
setInterval(() => {
  const now = Date.now();
  const realDt = Math.min(0.05, Math.max(0.004, (now - lastTickMs) / 1000));
  lastTickMs = now;
  roomManager.tick(realDt);
  emitAccumulator += realDt;
  if (emitAccumulator >= 0.05) {
    emitAccumulator = 0;
    for (const room of roomManager.getAllRooms()) {
      if (room.phase === 'fighting' || room.events.length > 0) {
        io.to(room.code).emit('room:state', serializeRoom(room, true));
      }
    }
  }
}, SIM_TICK_MS);

// Serve built frontend app in production (with long-lived cache + clean MIME for compressed GLB models)
const appDist = path.join(process.cwd(), '..', 'app', 'dist');
if (fs.existsSync(appDist)) {
  app.use(
    '/models',
    express.static(path.join(appDist, 'models'), {
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.glb')) res.type('model/gltf-binary');
      },
    })
  );
  app.use(express.static(appDist));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api/') ||
      req.path.startsWith('/uploads/') ||
      req.path.startsWith('/models/') ||
      req.path.startsWith('/socket.io')
    ) {
      return next();
    }
    res.sendFile(path.join(appDist, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n⚡ SKUCET Volt Clash 3D server running on http://0.0.0.0:${PORT}`);
  console.log(`   Admin CMS route: /dev-admin (PIN configured via ADMIN_PIN env var)`);
});
