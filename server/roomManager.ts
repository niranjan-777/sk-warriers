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

export class RoomManager {
  private rooms = new Map<string, RoomInternal>();
  private socketToRoom = new Map<string, { code: string; slot: 0 | 1 }>();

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
    if (ref.room.players[0]) ref.room.players[0].ready = false;
    if (ref.room.players[1]) ref.room.players[1].ready = ref.room.isAiMode;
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

  public leaveRoom(socketId: string): RoomInternal | undefined {
    const ref = this.socketToRoom.get(socketId);
    if (!ref) return undefined;
    this.socketToRoom.delete(socketId);
    const room = this.rooms.get(ref.code);
    if (!room) return undefined;

    room.players[ref.slot] = null;
    room.inputs[ref.slot] = emptyInput();
    room.phase = 'lobby';
    room.roundPhase = 'intro';
    room.winnerSlot = null;
    room.matchWinnerSlot = null;
    room.isFinalRound = false;
    room.roundTimer = 99;
    room.timeScale = 1;
    room.blackout = 0;
    room.bannerText = '';
    room.bannerSubtext = '';
    const other = room.players[1 - ref.slot];
    if (other) {
      other.ready = false;
      other.state = 'idle';
      other.vx = 0;
      other.vy = 0;
      other.hp = other.maxHp;
      other.surge = 0;
    }

    if (room.isAiMode || (!room.players[0] && !room.players[1])) {
      clearAiMemory(room.code);
      this.rooms.delete(ref.code);
      return undefined;
    }
    return room;
  }

  public tick(dt: number) {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.lastActivityAt > 1000 * 60 * 60 * 3 && !room.players[0] && !room.players[1]) {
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
