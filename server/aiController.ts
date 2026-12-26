import { AiDifficulty, FighterRuntimeState, PlayerInput } from './types';
import { emptyInput, RoomInternal } from './gameEngine';

interface AiMemory {
  decisionTimer: number;
  desiredInput: PlayerInput;
  emoteCooldown: number;
}

const aiMemories = new Map<string, AiMemory>();

const DIFFICULTY_TUNING: Record<
  AiDifficulty,
  { reactionMin: number; reactionMax: number; blockChance: number; attackChance: number; specialChance: number; dashChance: number }
> = {
  easy: {
    reactionMin: 0.28,
    reactionMax: 0.48,
    blockChance: 0.14,
    attackChance: 0.34,
    specialChance: 0.25,
    dashChance: 0.1,
  },
  medium: {
    reactionMin: 0.16,
    reactionMax: 0.3,
    blockChance: 0.38,
    attackChance: 0.56,
    specialChance: 0.65,
    dashChance: 0.22,
  },
  hard: {
    reactionMin: 0.08,
    reactionMax: 0.18,
    blockChance: 0.62,
    attackChance: 0.78,
    specialChance: 0.92,
    dashChance: 0.38,
  },
};

const AI_EMOTES = [
  'Orey! Current Shock Istha!',
  'AI Voltage Ekkuvaindi!',
  'Lab Viva Ready Aa?',
  'Stop Cheyyaleni Combo!',
  'Fuse Out Chesesta!',
];

export function clearAiMemory(roomCode: string) {
  aiMemories.delete(roomCode);
}

/**
 * Generates server-side inputs for Computer fighter (slot 1) inside VS Computer rooms.
 * Runs directly on the authoritative 60Hz loop so combat physics, hitboxes, 440V specials,
 * and endless rematches behave identically to Online 1v1.
 */
export function updateAiOpponent(room: RoomInternal, dt: number) {
  if (!room.isAiMode || room.phase !== 'fighting' || room.roundPhase !== 'active') return;
  const me: FighterRuntimeState | null = room.players[1];
  const opp: FighterRuntimeState | null = room.players[0];
  if (!me || !opp) return;

  let mem = aiMemories.get(room.code);
  if (!mem) {
    mem = { decisionTimer: 0.1, desiredInput: emptyInput(), emoteCooldown: 5 };
    aiMemories.set(room.code, mem);
  }

  mem.emoteCooldown = Math.max(0, mem.emoteCooldown - dt);
  if (mem.emoteCooldown <= 0 && Math.random() < 0.008) {
    mem.emoteCooldown = 8 + Math.random() * 6;
    const text = AI_EMOTES[Math.floor(Math.random() * AI_EMOTES.length)];
    me.emoteText = text;
    me.emoteTimer = 2.4;
    room.events.push({
      id: room.nextEventId++,
      type: 'emote',
      attackerSlot: 1,
      x: me.x,
      y: me.y + 2.2,
      text,
      timestamp: Date.now(),
    });
  }

  mem.decisionTimer -= dt;
  if (mem.decisionTimer > 0) {
    return;
  }

  const tune = DIFFICULTY_TUNING[room.aiDifficulty] || DIFFICULTY_TUNING.medium;
  mem.decisionTimer =
    tune.reactionMin + Math.random() * (tune.reactionMax - tune.reactionMin);

  const inp = emptyInput();
  const dx = opp.x - me.x;
  const absDx = Math.abs(dx);
  const towardRight = dx > 0;
  const oppAttacking = ['light_attack', 'heavy_attack', 'special'].includes(opp.state);

  // 1) Fire 440V special when full and in reach
  if (me.surge >= me.maxSurge && absDx < 3.6 && Math.random() < tune.specialChance) {
    inp.special = true;
    room.inputs[1] = inp;
    return;
  }

  // 2) Reactive block against opponent attacks
  if (oppAttacking && absDx < 3.0 && Math.random() < tune.blockChance) {
    inp.block = true;
    room.inputs[1] = inp;
    return;
  }

  // 3) Close distance or space out
  if (absDx > 2.25) {
    if (towardRight) inp.right = true;
    else inp.left = true;
    if (absDx > 4.2 && me.dashCooldown <= 0 && Math.random() < tune.dashChance) {
      inp.dash = true;
    } else if (Math.random() < 0.08 && me.y <= 0.02) {
      inp.jump = true;
    }
  } else {
    // In combat striking range!
    if (Math.random() < tune.attackChance) {
      if (Math.random() < 0.42) inp.heavy = true;
      else inp.light = true;
    } else if (Math.random() < 0.35) {
      // Footsie step back slightly
      if (towardRight) inp.left = true;
      else inp.right = true;
    } else if (Math.random() < 0.25) {
      inp.block = true;
    }
  }

  mem.desiredInput = inp;
  room.inputs[1] = { ...inp };
}
