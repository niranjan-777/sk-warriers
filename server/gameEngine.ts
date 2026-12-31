import { store } from './store';
import {
  AiDifficulty,
  CombatEvent,
  FighterConfig,
  FighterRuntimeState,
  PlayerInput,
  RoomStateSnapshot,
  StageId,
  WeaponConfig,
} from './types';

export const ARENA_HALF_WIDTH = 7.4;
const GRAVITY = -28;
const JUMP_VEL = 12.6;
const MIN_FIGHTER_DIST = 1.05;
const ROUND_TIME_SEC = 99;

export interface RoomInternal {
  code: string;
  isAiMode: boolean;
  aiDifficulty: AiDifficulty;
  phase: 'lobby' | 'fighting';
  roundPhase: 'intro' | 'active' | 'ko_slowmo' | 'ko_banner' | 'match_winner' | 'match_over';
  roundNumber: number;
  matchNumber: number;
  isFinalRound: boolean;
  matchWinnerSlot: 0 | 1 | null;
  winnerDurationLocked?: boolean;
  pendingWinnerDurationSec?: number;
  rematchVotes: [boolean, boolean];
  roundTimer: number;
  phaseTimer: number;
  stageId: StageId;
  timeScale: number;
  hitstopTimer: number;
  blackout: number;
  winnerSlot: 0 | 1 | null;
  bannerText: string;
  bannerSubtext: string;
  players: [FighterRuntimeState | null, FighterRuntimeState | null];
  inputs: [PlayerInput, PlayerInput];
  events: CombatEvent[];
  nextEventId: number;
  createdAt: number;
  lastActivityAt: number;
}

export function emptyInput(): PlayerInput {
  return {
    left: false,
    right: false,
    jump: false,
    block: false,
    light: false,
    heavy: false,
    dash: false,
    special: false,
  };
}

function pickRandom<T>(arr: T[], fallback: T): T {
  if (!arr || arr.length === 0) return fallback;
  return arr[Math.floor(Math.random() * arr.length)];
}

export function createFighterRuntime(
  slot: 0 | 1,
  socketId: string,
  nickname: string,
  fighterId: string,
  score = 0
): FighterRuntimeState {
  return {
    slot,
    socketId,
    nickname,
    fighterId,
    x: slot === 0 ? -2.9 : 2.9,
    y: 0,
    vx: 0,
    vy: 0,
    facing: slot === 0 ? 1 : -1,
    hp: 100,
    maxHp: 100,
    surge: 0,
    maxSurge: 100,
    state: 'idle',
    stateTimer: 0,
    comboCount: 0,
    comboTimer: 0,
    hitFlash: 0,
    auraActive: false,
    dashCooldown: 0,
    attackCooldown: 0,
    attackHitApplied: false,
    attackVariant: 'none',
    specialPhase: 0,
    roundWins: 0,
    setsWon: score,
    score,
    ready: false,
    emoteText: null,
    emoteTimer: 0,
    lastSeq: 0,
  };
}

function getFighterAndWeapon(fighterId: string): { fighter: FighterConfig; weapon: WeaponConfig } {
  const fighters = store.getFighters();
  const cfg = store.getConfig();
  const fighter = fighters.find((f) => f.id === fighterId) || fighters[0];
  const weapon =
    cfg.weapons.find((w) => w.id === fighter.weaponId) ||
    cfg.weapons[0] || {
      id: 'tesla_gauntlets',
      name: 'Tesla Coil Gauntlets',
      shortLabel: 'Gauntlets',
      damageBonus: 3,
      range: 2.1,
      blockBonus: 0.08,
      description: '',
    };
  return { fighter, weapon };
}

function emitEvent(room: RoomInternal, evt: Omit<CombatEvent, 'id' | 'timestamp'>) {
  room.events.push({
    ...evt,
    id: room.nextEventId++,
    timestamp: Date.now(),
  });
  if (room.events.length > 32) {
    room.events.splice(0, room.events.length - 32);
  }
}

export function startNewRound(room: RoomInternal, incrementRound: boolean, newMatch = false) {
  const cfg = store.getConfig();
  const p0 = room.players[0];
  const p1 = room.players[1];
  if (!p0 || !p1) return;

  if (newMatch) {
    room.matchNumber += 1;
    room.roundNumber = 1;
    p0.roundWins = 0;
    p1.roundWins = 0;
  } else if (incrementRound) {
    room.roundNumber += 1;
  }

  // Detect Best-of-3 tie-breaker (1–1 going into Round 3)
  const isFinal = p0.roundWins === 1 && p1.roundWins === 1;
  room.isFinalRound = isFinal;
  room.matchWinnerSlot = null;
  room.winnerDurationLocked = false;
  room.pendingWinnerDurationSec = undefined;
  room.rematchVotes = [false, false];

  const isMatchStart = room.roundNumber === 1;
  const prevWinner = room.winnerSlot;
  room.phase = 'fighting';
  room.roundPhase = 'intro';
  // Round 1: full 2.0s side-by-side signature dance + mass beat, then 0.45s "FIGHT!" flash
  // Rounds 2-3: snappy transition before "FIGHT!"
  room.phaseTimer = isMatchStart ? 2.45 : isFinal ? 1.5 : 1.15;
  room.roundTimer = ROUND_TIME_SEC;
  room.timeScale = 1;
  room.hitstopTimer = 0;
  room.blackout = 0;
  room.winnerSlot = null;
  room.bannerText = isFinal
    ? 'FINAL ROUND!'
    : `${cfg.roundBannerPrefix} ${room.roundNumber}`;
  room.bannerSubtext = isFinal
    ? '1 — 1 Tie-Breaker • +30% 440V Surge!'
    : isMatchStart
      ? '440V MASS ENTRY!'
      : pickRandom(cfg.announcerSlang.intro, 'Mass Entrance!');

  for (const [idx, p] of ([p0, p1] as const).entries()) {
    const slot = idx as 0 | 1;
    const { fighter: fCfg } = getFighterAndWeapon(p.fighterId);
    p.x = slot === 0 ? -2.15 : 2.15;
    p.y = 0;
    p.vx = 0;
    p.vy = 0;
    p.facing = slot === 0 ? 1 : -1;
    p.hp = p.maxHp;
    // Final Round tie-breaker: both start at 30% 440V Surge!
    // Otherwise slight comeback surge (18%) if player lost previous round.
    p.surge = isFinal
      ? 30
      : !newMatch && prevWinner !== null && prevWinner !== slot && incrementRound
        ? 18
        : 0;
    p.state = isMatchStart ? fCfg.introAnimId || 'aura_walk' : 'idle';
    p.stateTimer = isMatchStart ? 2.0 : 0;
    p.comboCount = 0;
    p.comboTimer = 0;
    p.hitFlash = 0;
    p.auraActive = isMatchStart;
    p.dashCooldown = 0;
    p.attackCooldown = 0;
    p.attackHitApplied = false;
    p.attackVariant = 'none';
    p.specialPhase = 0;
    room.inputs[slot] = emptyInput();
  }

  emitEvent(room, {
    type: 'round_intro',
    x: 0,
    y: 1.4,
    isMatchStart,
    text: room.bannerSubtext,
  });
}

function triggerKO(room: RoomInternal, loserSlot: 0 | 1, shortCircuit: boolean) {
  const cfg = store.getConfig();
  const winnerSlot: 0 | 1 = loserSlot === 0 ? 1 : 0;
  const winner = room.players[winnerSlot];
  const loser = room.players[loserSlot];
  if (!winner || !loser) return;

  const { fighter: wCfg } = getFighterAndWeapon(winner.fighterId);

  winner.roundWins += 1;
  let wonMatch = false;
  if (winner.roundWins >= 2) {
    wonMatch = true;
    winner.setsWon += 1;
    winner.score = winner.setsWon;
    room.matchWinnerSlot = winnerSlot;
  }

  winner.state = 'victory';
  winner.stateTimer = wonMatch ? 4.4 : 3.4;
  winner.auraActive = true;
  winner.vx = 0;
  winner.attackVariant = 'none';

  loser.hp = 0;
  loser.state = 'ko';
  loser.stateTimer = wonMatch ? 4.4 : 3.4;
  loser.vx = -loser.facing * (shortCircuit ? 7.2 : 5.4);
  loser.vy = shortCircuit ? 6.5 : 4.8;
  loser.hitFlash = 0.6;
  loser.attackVariant = 'none';

  room.winnerSlot = winnerSlot;
  room.roundPhase = 'ko_slowmo';
  room.phaseTimer = wonMatch ? 0.95 : 1.3;
  room.winnerDurationLocked = false;
  room.pendingWinnerDurationSec = undefined;
  room.timeScale = 0.25;
  room.hitstopTimer = 0.09;
  room.blackout = shortCircuit ? 0.92 : 0.48;
  room.bannerText = shortCircuit ? cfg.shortCircuitBannerText : cfg.koBannerText;
  room.bannerSubtext = wonMatch
    ? `${winner.nickname} leads ${winner.roundWins}–${loser.roundWins} • BEST OF 3!`
    : `${winner.nickname} wins Round ${room.roundNumber} (${winner.roundWins}–${loser.roundWins})`;

  emitEvent(room, {
    type: 'ko',
    attackerSlot: winnerSlot,
    targetSlot: loserSlot,
    x: loser.x,
    y: loser.y + 1.15,
    color: wCfg.arcColor,
    specialEffectId: wCfg.specialEffectId || 'lightning_storm',
    heavy: true,
    shortCircuit,
    text: room.bannerText,
  });

  if (shortCircuit) {
    emitEvent(room, {
      type: 'blackout',
      attackerSlot: winnerSlot,
      x: loser.x,
      y: loser.y + 1.2,
      color: wCfg.arcColor,
      specialEffectId: wCfg.specialEffectId || 'blackout_tesla_cage',
    });
  }
}

export function stepRoom(room: RoomInternal, rawDt: number) {
  if (room.phase !== 'fighting') return;
  const p0 = room.players[0];
  const p1 = room.players[1];
  if (!p0 || !p1) return;

  const cfg = store.getConfig();

  // Decay blackout smoothly
  room.blackout = Math.max(0, room.blackout - rawDt * 0.52);

  // Smoothly recover slow-motion back to 1.0x after Thunder Shot / 440V special impact
  if (room.roundPhase === 'active' && room.timeScale < 1.0) {
    room.timeScale = Math.min(1.0, room.timeScale + rawDt * 0.88);
  }

  // Tick emote timers using real time
  for (const p of [p0, p1]) {
    if (p.emoteTimer > 0) {
      p.emoteTimer = Math.max(0, p.emoteTimer - rawDt);
      if (p.emoteTimer === 0) p.emoteText = null;
    }
    if (p.hitFlash > 0) {
      p.hitFlash = Math.max(0, p.hitFlash - rawDt);
    }
  }

  // Hitstop freeze frames for juicy heavy impact
  if (room.hitstopTimer > 0) {
    room.hitstopTimer = Math.max(0, room.hitstopTimer - rawDt);
    return;
  }

  // Round phase transitions
  if (room.roundPhase === 'intro') {
    room.phaseTimer -= rawDt;
    if (room.phaseTimer <= 0.45 && room.bannerText !== cfg.fightBannerText) {
      room.bannerText = cfg.fightBannerText;
      room.bannerSubtext = '';
      p0.state = 'idle';
      p1.state = 'idle';
      p0.auraActive = p0.surge >= p0.maxSurge;
      p1.auraActive = p1.surge >= p1.maxSurge;
      emitEvent(room, { type: 'fight_start', x: 0, y: 1.4, text: cfg.fightBannerText });
    }
    if (room.phaseTimer <= 0) {
      room.roundPhase = 'active';
      room.bannerText = '';
      room.bannerSubtext = '';
    }
    return;
  }

  if (room.roundPhase === 'ko_slowmo') {
    room.phaseTimer -= rawDt;
    if (room.phaseTimer <= 0) {
      room.timeScale = 1.0;
      if (room.matchWinnerSlot !== null) {
        const mw = room.players[room.matchWinnerSlot];
        const wCfg = mw ? getFighterAndWeapon(mw.fighterId).fighter : undefined;
        const autoSync = wCfg?.winnerAutoSyncAudio ?? cfg.winnerAutoSyncAudio ?? true;
        const manualSec = Math.max(
          2,
          Math.min(15, Number(wCfg?.winnerDurationSec ?? cfg.winnerDurationSec ?? 4) || 4)
        );
        const hasWinnerAudio = Boolean(wCfg?.voices?.ko?.audioUrl || wCfg?.introSongUrl);
        room.roundPhase = 'match_winner';
        if (autoSync && room.winnerDurationLocked && room.pendingWinnerDurationSec) {
          room.phaseTimer = room.pendingWinnerDurationSec;
        } else {
          room.phaseTimer = autoSync ? (hasWinnerAudio ? 4.5 : 2.0) : manualSec;
          room.winnerDurationLocked = false;
        }
        room.pendingWinnerDurationSec = undefined;
        if (mw) mw.stateTimer = room.phaseTimer + 2;
        room.bannerText = `${mw?.nickname || 'CHAMPION'} WINS!`;
        room.bannerSubtext = `${cfg.winnerBannerText} • SETS: ${p0.setsWon} — ${p1.setsWon}`;
      } else {
        room.roundPhase = 'ko_banner';
        room.phaseTimer = Math.max(1.2, cfg.rematchDelayMs / 1000 - 1.5);
      }
    }
  } else if (room.roundPhase === 'ko_banner') {
    room.phaseTimer -= rawDt;
    if (room.phaseTimer <= 0) {
      startNewRound(room, true, false);
      return;
    }
  } else if (room.roundPhase === 'match_winner') {
    room.phaseTimer -= rawDt;
    if (room.phaseTimer <= 0) {
      // STOP auto-restarting! Pause cleanly and let players pick Play Next Best of 3 or Exit Room.
      room.roundPhase = 'match_over';
      room.phaseTimer = 0;
      room.timeScale = 1.0;
      room.blackout = 0;
      room.rematchVotes = [false, room.isAiMode];
      return;
    }
  } else if (room.roundPhase === 'match_over') {
    // Stay cleanly paused on winner/loser poses awaiting user choice
    return;
  }

  const dt = rawDt * room.timeScale;

  // Active combat clock scales with timeScale so slow-mo Thunder Specials never cause unfair Time-Out KOs
  if (room.roundPhase === 'active') {
    room.roundTimer = Math.max(0, room.roundTimer - dt);
    if (room.roundTimer <= 0) {
      const loser: 0 | 1 = p0.hp >= p1.hp ? 1 : 0;
      triggerKO(room, loser, false);
      return;
    }
  }

  // Update each fighter's physics & actions
  const fighterArr: [FighterRuntimeState, FighterRuntimeState] = [p0, p1];
  for (let i = 0; i < 2; i++) {
    const slot = i as 0 | 1;
    const p = fighterArr[slot];
    const opp = fighterArr[(1 - slot) as 0 | 1];
    const input = room.inputs[slot];
    const { fighter: fCfg, weapon: wCfg } = getFighterAndWeapon(p.fighterId);

    const speedStat = 5.4 + (fCfg.stats.speed / 100) * 2.4;
    const voltageGain = 0.8 + (fCfg.stats.voltage / 100) * 0.65;

    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    if (p.comboTimer > 0) {
      p.comboTimer = Math.max(0, p.comboTimer - rawDt);
      if (p.comboTimer === 0) p.comboCount = 0;
    }

    p.auraActive = p.surge >= p.maxSurge || p.state === 'victory';

    if (p.stateTimer > 0) {
      p.stateTimer = Math.max(0, p.stateTimer - dt);
    }

    // Only accept combat commands during active round
    const canAct =
      room.roundPhase === 'active' &&
      !['hit', 'ko', 'victory', 'light_attack', 'heavy_attack', 'special', 'dash'].includes(p.state);

    // Update facing toward opponent when idle/walking/blocking
    if (
      room.roundPhase === 'active' &&
      ['idle', 'walk', 'block', 'jump'].includes(p.state) &&
      Math.abs(opp.x - p.x) > 0.12
    ) {
      p.facing = opp.x >= p.x ? 1 : -1;
    }

    if (canAct) {
      if (input.special && p.surge >= p.maxSurge) {
        p.surge = 0;
        p.auraActive = false;
        p.state = 'special';
        p.stateTimer = 1.08;
        p.attackVariant = 'special';
        p.attackHitApplied = false;
        p.specialPhase = 0;
        p.vx = p.facing * 5.8;
        const effId = fCfg.specialEffectId || 'lightning_storm';
        const bigBlackout = ['blackout_tesla_cage', 'emp_dome', 'supernova_burst'].includes(effId);
        room.blackout = bigBlackout ? 0.94 : 0.72;
        // Dramatic cinematic slow-motion Thunder Shot (0.25x recovering smoothly over ~0.85s!)
        room.timeScale = 0.25;
        room.hitstopTimer = 0.095;
        emitEvent(room, {
          type: 'special_start',
          attackerSlot: slot,
          targetSlot: opp.slot,
          x: p.x,
          y: p.y + 1.3,
          targetX: opp.x,
          color: fCfg.arcColor,
          specialEffectId: effId,
          text: `${cfg.specialMoveName}!`,
        });
        emitEvent(room, {
          type: 'slang',
          attackerSlot: slot,
          x: p.x,
          y: p.y + 2.1,
          text: pickRandom(cfg.announcerSlang.special, cfg.specialMoveName),
          color: fCfg.arcColor,
        });
        input.special = false;
      } else if (input.heavy && p.attackCooldown <= 0) {
        p.state = 'heavy_attack';
        p.stateTimer = 0.48;
        p.attackCooldown = 0.56;
        p.attackVariant = 'heavy';
        p.attackHitApplied = false;
        p.vx = p.facing * 2.8;
        input.heavy = false;
      } else if (input.light && p.attackCooldown <= 0) {
        p.state = 'light_attack';
        p.stateTimer = 0.28;
        p.attackCooldown = 0.31;
        p.attackVariant = 'light';
        p.attackHitApplied = false;
        p.vx = p.facing * 1.6;
        input.light = false;
      } else if (input.dash && p.dashCooldown <= 0) {
        p.state = 'dash';
        p.stateTimer = 0.22;
        p.dashCooldown = 0.75;
        const dir = input.left ? -1 : input.right ? 1 : p.facing;
        p.vx = dir * 13.8;
        emitEvent(room, {
          type: 'dash',
          attackerSlot: slot,
          x: p.x,
          y: p.y + 0.9,
          color: fCfg.arcColor,
        });
        input.dash = false;
      } else if (input.block && p.y <= 0.02) {
        p.state = 'block';
        p.vx *= 0.72;
      } else {
        const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        if (move !== 0) {
          p.vx = move * speedStat;
          if (p.y <= 0.02) p.state = 'walk';
        } else {
          p.vx *= 0.65;
          if (Math.abs(p.vx) < 0.08) p.vx = 0;
          if (p.y <= 0.02) p.state = 'idle';
        }

        if (input.jump && p.y <= 0.02) {
          p.vy = JUMP_VEL;
          p.y = 0.03;
          p.state = 'jump';
          input.jump = false;
        }
      }
    } else if (p.state === 'block' && (!input.block || room.roundPhase !== 'active')) {
      p.state = 'idle';
    } else if (p.state === 'dash') {
      p.vx *= 0.92;
    } else if (['light_attack', 'heavy_attack', 'special', 'hit'].includes(p.state)) {
      p.vx *= 0.85;
    } else if (p.state === 'ko') {
      p.vx *= p.y > 0 ? 0.97 : 0.82;
    }

    // Consume one-shot button edges so they never fire late unexpectedly
    if (!canAct) {
      input.light = false;
      input.heavy = false;
      input.dash = false;
      input.special = false;
      if (p.y > 0.02) input.jump = false;
    }

    // Return to idle/jump when timed states finish
    if (
      p.stateTimer <= 0 &&
      ['light_attack', 'heavy_attack', 'special', 'dash', 'hit'].includes(p.state)
    ) {
      p.state = p.y > 0.02 ? 'jump' : 'idle';
      p.attackVariant = 'none';
    }

    // Physics integration
    p.x += p.vx * dt;
    if (p.y > 0 || p.vy > 0) {
      p.vy += GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.y <= 0) {
        p.y = 0;
        p.vy = 0;
        if (p.state === 'jump') p.state = 'idle';
      }
    }

    // Clamp to arena walls
    p.x = Math.max(-ARENA_HALF_WIDTH, Math.min(ARENA_HALF_WIDTH, p.x));

    // Passive voltage drip when fighting (rewards active combat)
    if (room.roundPhase === 'active') {
      p.surge = Math.min(p.maxSurge, p.surge + dt * 2.2 * voltageGain);
    }

    // Hit detection during active attacks
    if (room.roundPhase === 'active' && ['light_attack', 'heavy_attack', 'special'].includes(p.state)) {
      const dx = opp.x - p.x;
      const inFront = dx * p.facing > -0.35;
      const dist = Math.abs(dx);
      const dy = Math.abs(opp.y - p.y);

      const triggerHit = (damage: number, reach: number, heavy: boolean, isSpecial: boolean) => {
        if (!inFront || dist > reach || dy > 1.85) return false;
        if (opp.state === 'dash' && opp.stateTimer > 0.09) return false; // dash i-frames

        const { fighter: oCfg, weapon: oWep } = getFighterAndWeapon(opp.fighterId);
        const oppBlocking = opp.state === 'block' && !isSpecial;
        const impactX = (p.x + opp.x) / 2;
        const impactY = Math.max(p.y, opp.y) + 1.15;

        if (oppBlocking) {
          const mitigation = Math.min(0.92, 0.72 + oWep.blockBonus);
          const chip = Math.max(1, Math.round(damage * (1 - mitigation)));
          opp.hp = Math.max(1, opp.hp - chip);
          opp.vx = p.facing * (heavy ? 3.4 : 1.9);
          opp.surge = Math.min(opp.maxSurge, opp.surge + 11);
          opp.hitFlash = 0.1;

          emitEvent(room, {
            type: 'block',
            attackerSlot: slot,
            targetSlot: opp.slot,
            x: impactX,
            y: impactY,
            damage: chip,
            color: oCfg.arcColor,
            text: Math.random() < 0.35 ? pickRandom(cfg.announcerSlang.block, 'Full Insulation!') : undefined,
          });

          // Oscilloscope / Transformer Shield counter-shock!
          if (oWep.id === 'oscilloscope_shield' && heavy) {
            const reflect = 6;
            p.hp = Math.max(1, p.hp - reflect);
            p.state = 'hit';
            p.stateTimer = 0.28;
            p.vx = -p.facing * 4.2;
            p.hitFlash = 0.22;
            emitEvent(room, {
              type: 'counter_shock',
              attackerSlot: opp.slot,
              targetSlot: slot,
              x: impactX,
              y: impactY,
              damage: reflect,
              color: oCfg.arcColor,
              text: 'COUNTER SHOCK!',
            });
          }
          return true;
        }

        const finalDamage = Math.round(damage * (0.85 + (fCfg.stats.power / 100) * 0.35));
        opp.hp = Math.max(0, opp.hp - finalDamage);
        opp.state = 'hit';
        opp.stateTimer = isSpecial ? 0.45 : heavy ? 0.38 : 0.24;
        opp.attackVariant = 'none';
        opp.hitFlash = heavy || isSpecial ? 0.26 : 0.14;
        opp.vx = p.facing * (isSpecial ? 7.4 : heavy ? 5.6 : 3.2);
        if (heavy || isSpecial) opp.vy = isSpecial ? 4.4 : 2.6;

        p.comboCount += 1;
        p.comboTimer = 2.6;
        p.surge = Math.min(p.maxSurge, p.surge + (heavy ? 18 : 11) * voltageGain);
        opp.surge = Math.min(opp.maxSurge, opp.surge + finalDamage * 0.55);

        room.hitstopTimer = isSpecial ? 0.095 : heavy ? 0.075 : 0.036;
        if (isSpecial) {
          room.timeScale = 0.25;
        }

        const slangText = isSpecial
          ? cfg.specialMoveName
          : p.comboCount >= 3
            ? pickRandom(cfg.announcerSlang.combo, 'Super Mama!')
            : heavy
              ? pickRandom(cfg.announcerSlang.heavy, 'Em Cheppav Ra!')
              : undefined;

        emitEvent(room, {
          type: 'hit',
          attackerSlot: slot,
          targetSlot: opp.slot,
          x: impactX,
          y: impactY,
          damage: finalDamage,
          combo: p.comboCount,
          color: fCfg.arcColor,
          heavy: heavy || isSpecial,
          text: slangText,
        });

        if (opp.hp <= 0) {
          triggerKO(room, opp.slot, isSpecial);
        }
        return true;
      };

      if (p.state === 'light_attack' && !p.attackHitApplied && p.stateTimer <= 0.19) {
        p.attackHitApplied = true;
        triggerHit(7 + wCfg.damageBonus, wCfg.range, false, false);
      } else if (p.state === 'heavy_attack' && !p.attackHitApplied && p.stateTimer <= 0.28) {
        p.attackHitApplied = true;
        triggerHit(14 + wCfg.damageBonus, wCfg.range + 0.2, true, false);
      } else if (p.state === 'special') {
        // Multi-hit "Lab Viva Panic" flurry ending in Short Circuit finisher
        const elapsed = 1.08 - p.stateTimer;
        if (elapsed >= 0.2 && p.specialPhase === 0) {
          p.specialPhase = 1;
          triggerHit(9, wCfg.range + 0.75, false, true);
        } else if (elapsed >= 0.44 && p.specialPhase === 1) {
          p.specialPhase = 2;
          triggerHit(10, wCfg.range + 0.85, false, true);
        } else if (elapsed >= 0.72 && p.specialPhase === 2) {
          p.specialPhase = 3;
          triggerHit(18 + wCfg.damageBonus, wCfg.range + 1.15, true, true);
        }
      }
      // Guarantee no double-KO inside the same simulation tick
      if (room.roundPhase !== 'active') break;
    }
  }

  // Soft body push-apart so fighters never clip inside each other
  const dx = p1.x - p0.x;
  const absDx = Math.abs(dx);
  if (absDx < MIN_FIGHTER_DIST && Math.abs(p1.y - p0.y) < 1.2) {
    const push = (MIN_FIGHTER_DIST - absDx) * 0.5;
    const sign = dx >= 0 ? 1 : -1;
    p0.x = Math.max(-ARENA_HALF_WIDTH, p0.x - sign * push);
    p1.x = Math.min(ARENA_HALF_WIDTH, p1.x + sign * push);
  }
}

export function applyWinnerDuration(room: RoomInternal, durationSec: number): boolean {
  if (room.matchWinnerSlot === null) return false;
  if (room.roundPhase !== 'match_winner' && room.roundPhase !== 'ko_slowmo') return false;
  if (room.winnerDurationLocked) return false;

  const cfg = store.getConfig();
  const mw = room.players[room.matchWinnerSlot];
  const wCfg = mw ? getFighterAndWeapon(mw.fighterId).fighter : undefined;
  const autoSync = wCfg?.winnerAutoSyncAudio ?? cfg.winnerAutoSyncAudio ?? true;
  // Manual override in CMS always takes authoritative precedence over client-reported audio duration
  const manualSec = Math.max(
    2,
    Math.min(15, Number(wCfg?.winnerDurationSec ?? cfg.winnerDurationSec ?? 4) || 4)
  );
  const safeClient = Number.isFinite(durationSec) ? Math.max(2, Math.min(15, durationSec)) : 2.0;
  const finalSec = autoSync ? safeClient : manualSec;

  room.winnerDurationLocked = true;
  if (room.roundPhase === 'ko_slowmo') {
    room.pendingWinnerDurationSec = finalSec;
  } else {
    room.phaseTimer = finalSec;
    if (mw) mw.stateTimer = finalSec + 2;
  }
  return true;
}

export function serializeRoom(room: RoomInternal, flushEvents = false): RoomStateSnapshot {
  const events = room.events.slice();
  if (flushEvents) {
    room.events = [];
  }
  return {
    roomCode: room.code,
    isAiMode: room.isAiMode,
    aiDifficulty: room.aiDifficulty,
    phase: room.phase,
    roundPhase: room.roundPhase,
    roundNumber: room.roundNumber,
    matchNumber: room.matchNumber,
    isFinalRound: room.isFinalRound,
    matchWinnerSlot: room.matchWinnerSlot,
    rematchVotes: room.rematchVotes,
    roundTimer: Math.ceil(room.roundTimer),
    phaseTimer: room.phaseTimer,
    stageId: room.stageId,
    timeScale: room.timeScale,
    blackout: room.blackout,
    winnerSlot: room.winnerSlot,
    bannerText: room.bannerText,
    bannerSubtext: room.bannerSubtext,
    players: [
      room.players[0] ? { ...room.players[0], socketId: 'P0' } : null,
      room.players[1] ? { ...room.players[1], socketId: 'P1' } : null,
    ],
    events,
    serverTime: Date.now(),
  };
}
