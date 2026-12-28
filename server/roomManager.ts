import { clearAiMemory, updateAiOpponent } from './aiController';
import { createFighterRuntime, emptyInput, RoomInternal, startNewRound, stepRoom } from './gameEngine';
import { store } from './store';
import { AiDifficulty, StageId } from './types';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

const RECONNECT_GRACE_MS = 15_000;

interface PendingDisconnect {
  code: string;
  slot: 0 | 1;
  token: string;
  expiresAt: number;
  timer: NodeJS.Timeout;
}

export class RoomManager {
  private rooms = new Map<string, RoomInternal>();
  private socketToRoom = new Map<string, { code: string; slot: 0 | 1 }>();
  private pendingDisconnects = new Map<string, PendingDisconnect>();
  private socketToToken = new Map<string, string>();
  private onGraceExpired: ((room: RoomInternal) => void) | null = null;

  public setOnGraceExpired(cb: (room: RoomInternal) => void) {
    this.onGraceExpired = cb;
  }

  public getReconnectToken(socketId: string): string | undefined {
    return this.socketToToken.get(socketId);
  }

  public assignReconnectToken(socketId: string, token: string) {
    this.socketToToken.set(socketId, token);
  }

  public reconnectPlayer(
    newSocketId: string,
    roomCode: string,
    token: string
  ): { room?: RoomInternal; slot?: 0 | 1; error?: string } {
    const pending = this.pendingDisconnects.get(token);
    if (!pending || pending.code !== roomCode.trim().toUpperCase()) {
      return { error: 'Reconnect session expired.' };
    }
    const room = this.rooms.get(pending.code);
    if (!room || !room.players[pending.slot]) {
      this.pendingDisconnects.delete(token);
      return { error: 'Room no longer exists.' };
    }
    clearTimeout(pending.timer);
    this.pendingDisconnects.delete(token);
    room.players[pending.slot]!.socketId = newSocketId;
    room.lastActivityAt = Date.now();
    this.socketToRoom.set(newSocketId, { code: pending.code, slot: pending.slot });
    this.socketToToken.set(newSocketId, token);
    return { room, slot: pending.slot };
  }

  public handleSocketDisconnect(socketId: string): RoomInternal | undefined {
    const ref = this.socketToRoom.get(socketId);
    const token = this.socketToToken.get(socketId);
    this.socketToToken.delete(socketId);
    if (!ref) return undefined;
    const room = this.rooms.get(ref.code);
    if (!room || room.isAiMode || !token) {
      return this.leaveRoom(socketId);
    }
    // Hold slot for 15s during 4G/Wi-Fi mobile blips before kicking!
    this.socketToRoom.delete(socketId);
    room.inputs[ref.slot] = emptyInput();
    const timer = setTimeout(() => {
      const p = this.pendingDisconnects.get(token);
      if (!p) return;
      this.pendingDisconnects.delete(token);
      const r = this.rooms.get(p.code);
      if (!r) return;
      const updated = this.evictSlot(r, p.slot);
      if (updated) this.onGraceExpired?.(updated);
    }, RECONNECT_GRACE_MS);
    this.pendingDisconnects.set(token, {
      code: ref.code,
      slot: ref.slot,
      token,
      expiresAt: Date.now() + RECONNECT_GRACE_MS,
      timer,
    });
    return undefined;
  }

  public reassignDeletedFighter(deletedId: string) {
    const fighters = store.getFighters();
    if (fighters.length === 0) return;
    for (const room of this.rooms.values()) {
      for (const slot of [0, 1] as const) {
        const p = room.players[slot];
        if (!p || p.fighterId !== deletedId) continue;
        const otherId = room.players[1 - slot]?.fighterId;
        const replacement = fighters.find((f) => f.id !== otherId) || fighters[0];
        p.fighterId = replacement.id;
      }
    }
  }

  public getAllRooms(): RoomInternal[] {
    return Array.from(this.rooms.values());
  }

  public getRoom(code: string): RoomInternal | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  public getBySocket(socketId: string): { room: RoomInternal; slot: 0 | 1 } | undefined {
    const ref = this.socketToRoom.get(socketId);
    if (!ref) return undefined;
    const room = this.rooms.get(ref.code);
    if (!room) return undefined;
    return { room, slot: ref.slot };
  }

  public createRoom(socketId: string, nickname: string, fighterId?: string): { room: RoomInternal; slot: 0 | 1 } {
    this.leaveRoom(socketId);
    let code = generateCode();
    while (this.rooms.has(code)) {
      code = generateCode();
    }

    const defaultFighter = fighterId || store.getFighters()[0].id;
    const room: RoomInternal = {
      code,
      isAiMode: false,
      aiDifficulty: 'medium',
      phase: 'lobby',
      roundPhase: 'intro',
      roundNumber: 1,
      matchNumber: 1,
      isFinalRound: false,
      matchWinnerSlot: null,
      rematchVotes: [false, false],
      roundTimer: 99,
      phaseTimer: 0,
      stageId: store.getConfig().stages[0]?.id || 'academic_corridor',
      timeScale: 1,
      hitstopTimer: 0,
      blackout: 0,
      winnerSlot: null,
      bannerText: '',
      bannerSubtext: '',
      players: [createFighterRuntime(0, socketId, nickname || 'Player 1', defaultFighter, 0), null],
      inputs: [emptyInput(), emptyInput()],
      events: [],
      nextEventId: 1,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, { code, slot: 0 });
    return { room, slot: 0 };
  }

  public createAiRoom(
    socketId: string,
    nickname: string,
    difficulty: AiDifficulty = 'medium',
    playerFighterId?: string,
    aiFighterId?: string
  ): { room: RoomInternal; slot: 0 } {
    this.leaveRoom(socketId);
    let code = generateCode();
    while (this.rooms.has(code)) {
      code = generateCode();
    }

    const fighters = store.getFighters();
    const pFighter = playerFighterId || fighters[0].id;
    const cpuFighter =
      aiFighterId || fighters.find((f) => f.id !== pFighter)?.id || fighters[0].id;

    const room: RoomInternal = {
      code,
      isAiMode: true,
      aiDifficulty: difficulty,
      phase: 'lobby',
      roundPhase: 'intro',
      roundNumber: 1,
      matchNumber: 1,
      isFinalRound: false,
      matchWinnerSlot: null,
      rematchVotes: [false, false],
      roundTimer: 99,
      phaseTimer: 0,
      stageId: store.getConfig().stages[0]?.id || 'academic_corridor',
      timeScale: 1,
      hitstopTimer: 0,
      blackout: 0,
      winnerSlot: null,
      bannerText: '',
      bannerSubtext: '',
      players: [
        createFighterRuntime(0, socketId, nickname || 'Player', pFighter, 0),
        createFighterRuntime(1, 'AI_BOT', 'CPU', cpuFighter, 0),
      ],
      inputs: [emptyInput(), emptyInput()],
      events: [],
      nextEventId: 1,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
    };
    if (room.players[1]) {
      room.players[1].ready = true;
    }

    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, { code, slot: 0 });
    return { room, slot: 0 };
  }

  public setAiConfig(
    socketId: string,
    opts: { difficulty?: AiDifficulty; aiFighterId?: string }
  ): RoomInternal | undefined {
    const ref = this.getBySocket(socketId);
    if (!ref || !ref.room.isAiMode) return undefined;
    if (opts.difficulty) ref.room.aiDifficulty = opts.difficulty;
    if (opts.aiFighterId && ref.room.players[1]) {
      const exists = store.getFighters().some((f) => f.id === opts.aiFighterId);
      const takenByPlayer = ref.room.players[0]?.fighterId === opts.aiFighterId;
      if (exists && !takenByPlayer) ref.room.players[1].fighterId = opts.aiFighterId;
    }
    ref.room.lastActivityAt = Date.now();
    return ref.room;
  }

  public joinRoom(
    socketId: string,
    rawCode: string,
    nickname: string,
    fighterId?: string
  ): { room?: RoomInternal; slot?: 0 | 1; error?: string } {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { error: `Room "${code}" not found. Check the 6-character code.` };

    // Guard against same socket trying to join the room it's already seated in
    const existing = this.socketToRoom.get(socketId);
    if (existing && existing.code === code) {
      return { error: 'You are already in this room.' };
    }

    const freeSlot: 0 | 1 | -1 = room.players[0] === null ? 0 : room.players[1] === null ? 1 : -1;
    if (freeSlot === -1) return { error: 'Room is full (1v1 match in progress).' };

    this.leaveRoom(socketId);

    const fighters = store.getFighters();
    const takenId = room.players[1 - freeSlot]?.fighterId;
    const preferred =
      fighterId || fighters.find((f) => f.id !== takenId)?.id || fighters[0].id;

    room.players[freeSlot] = createFighterRuntime(
      freeSlot,
      socketId,
      nickname || `Player ${freeSlot + 1}`,
      preferred,
      0
    );
    room.lastActivityAt = Date.now();
    this.socketToRoom.set(socketId, { code, slot: freeSlot });
    return { room, slot: freeSlot };
  }

  public selectFighter(socketId: string, fighterId: string): RoomInternal | undefined {
    const ref = this.getBySocket(socketId);
    if (!ref) return undefined;
    const exists = store.getFighters().some((f) => f.id === fighterId);
    if (!exists) return ref.room;
    // Prevent both players (or player & CPU) from picking the exact same character
    const opponent = ref.room.players[1 - ref.slot];
    if (opponent && opponent.fighterId === fighterId) return ref.room;
    const player = ref.room.players[ref.slot];
    if (player) {
      player.fighterId = fighterId;
      ref.room.lastActivityAt = Date.now();
    }
    return ref.room;
  }

  public selectStage(socketId: string, stageId: StageId): RoomInternal | undefined {
    const ref = this.getBySocket(socketId);
    if (!ref) return undefined;
    const valid = store.getConfig().stages.some((s) => s.id === stageId);
    if (valid) {
      ref.room.stageId = stageId;
      ref.room.lastActivityAt = Date.now();
    }
    return ref.room;
  }

  public setReady(socketId: string, ready: boolean): RoomInternal | undefined {
    const ref = this.getBySocket(socketId);
    if (!ref) return undefined;
    const p = ref.room.players[ref.slot];
    if (!p) return ref.room;
    p.ready = ready;
    ref.room.lastActivityAt = Date.now();

    if (ref.room.phase === 'lobby' && ref.room.players[0]?.ready && ref.room.players[1]?.ready) {
      startNewRound(ref.room, false);
    }
    return ref.room;
  }

  public voteRematch(socketId: string): RoomInternal | undefined {
    const ref = this.getBySocket(socketId);
    if (!ref) return undefined;
    const room = ref.room;
    if (room.phase !== 'fighting' || room.roundPhase !== 'match_over') return room;
    room.rematchVotes[ref.slot] = true;
    if (room.isAiMode) room.rematchVotes[1] = true;
    room.lastActivityAt = Date.now();
    if (room.rematchVotes[0] && room.rematchVotes[1]) {
      startNewRound(room, false, true);
    }
    return room;
  }

  public switchFighter(socketId: string): RoomInternal | undefined {
    const ref = this.getBySocket(socketId);
    if (!ref) return undefined;
    ref.room.phase = 'lobby';
    ref.room.roundPhase = 'intro';
    ref.room.timeScale = 1;
    ref.room.blackout = 0;
    ref.room.bannerText = '';
    ref.room.bannerSubtext = '';
    ref.room.roundNumber = 1;
    ref.room.isFinalRound = false;
    ref.room.matchWinnerSlot = null;
    ref.room.winnerSlot = null;
    ref.room.rematchVotes = [false, ref.room.isAiMode];
    if (ref.room.players[0]) {
      ref.room.players[0].ready = false;
      ref.room.players[0].roundWins = 0;
    }
    if (ref.room.players[1]) {
      ref.room.players[1].ready = ref.room.isAiMode;
      ref.room.players[1].roundWins = 0;
    }
    ref.room.lastActivityAt = Date.now();
    return ref.room;
  }

  public triggerEmote(socketId: string, text: string): RoomInternal | undefined {
    const ref = this.getBySocket(socketId);
    if (!ref) return undefined;
    const p = ref.room.players[ref.slot];
    if (!p) return ref.room;
    const clean = text.trim().slice(0, 64);
    if (!clean) return ref.room;
    p.emoteText = clean;
    p.emoteTimer = 2.8;
    ref.room.events.push({
      id: ref.room.nextEventId++,
      type: 'emote',
      attackerSlot: ref.slot,
      x: p.x,
      y: p.y + 2.2,
      text: clean,
      timestamp: Date.now(),
    });
    ref.room.lastActivityAt = Date.now();
    return ref.room;
  }

  private evictSlot(room: RoomInternal, slot: 0 | 1): RoomInternal | undefined {
    room.players[slot] = null;
    room.inputs[slot] = emptyInput();
    room.phase = 'lobby';
    room.roundPhase = 'intro';
    room.roundNumber = 1;
    room.matchNumber = 1;
    room.winnerSlot = null;
    room.matchWinnerSlot = null;
    room.isFinalRound = false;
    room.rematchVotes = [false, false];
    room.roundTimer = 99;
    room.timeScale = 1;
    room.blackout = 0;
    room.bannerText = '';
    room.bannerSubtext = '';
    const other = room.players[1 - slot];
    if (other) {
      other.ready = false;
      other.state = 'idle';
      other.vx = 0;
      other.vy = 0;
      other.hp = other.maxHp;
      other.surge = 0;
      other.roundWins = 0;
      other.setsWon = 0;
      other.score = 0;
    }

    if (room.isAiMode || (!room.players[0] && !room.players[1])) {
      clearAiMemory(room.code);
      this.rooms.delete(room.code);
      return undefined;
    }
    return room;
  }

  public leaveRoom(socketId: string): RoomInternal | undefined {
    const token = this.socketToToken.get(socketId);
    if (token) {
      const pending = this.pendingDisconnects.get(token);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingDisconnects.delete(token);
      }
      this.socketToToken.delete(socketId);
    }
    const ref = this.socketToRoom.get(socketId);
    if (!ref) return undefined;
    this.socketToRoom.delete(socketId);
    const room = this.rooms.get(ref.code);
    if (!room) return undefined;
    return this.evictSlot(room, ref.slot);
  }

  public tick(dt: number) {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const playerCount = (room.players[0] ? 1 : 0) + (room.players[1] ? 1 : 0);
      const staleEmpty = playerCount === 0 && now - room.lastActivityAt > 1000 * 60 * 10;
      const staleAbandoned = playerCount <= 1 && now - room.lastActivityAt > 1000 * 60 * 30;
      const staleAncient = now - room.lastActivityAt > 1000 * 60 * 60 * 4;
      if (staleEmpty || staleAbandoned || staleAncient) {
        clearAiMemory(code);
        this.rooms.delete(code);
        continue;
      }
      if (room.isAiMode) {
        updateAiOpponent(room, dt);
      }
      stepRoom(room, dt);
    }
  }
}

export const roomManager = new RoomManager();
