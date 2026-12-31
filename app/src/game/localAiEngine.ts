import {
  AiDifficulty,
  CombatEvent,
  FighterConfig,
  FighterRuntimeState,
  GameConfig,
  PlayerInput,
  RoomStateSnapshot,
  StageId,
  WeaponConfig,
} from '../types';

const ARENA_HALF_WIDTH = 7.4;
const GRAVITY = -28;
const JUMP_VEL = 12.6;
const MIN_FIGHTER_DIST = 1.05;
const ROUND_TIME_SEC = 99;

const DIFF_TUNE: Record<
  AiDifficulty,
  { reactMin: number; reactMax: number; block: number; attack: number; special: number; dash: number }
> = {
  easy: { reactMin: 0.28, reactMax: 0.48, block: 0.14, attack: 0.34, special: 0.25, dash: 0.1 },
  medium: { reactMin: 0.16, reactMax: 0.3, block: 0.38, attack: 0.56, special: 0.65, dash: 0.22 },
  hard: { reactMin: 0.08, reactMax: 0.18, block: 0.62, attack: 0.78, special: 0.92, dash: 0.38 },
};

const AI_EMOTES = [
  'Orey! Current Shock Istha!',
  'Voltage Ekkuvaindi!',
  'Lab Viva Ready Aa?',
  'Stop Cheyyaleni Combo!',
  'Fuse Out Chesesta!',
];

function emptyInput(): PlayerInput {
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

function pick<T>(arr: T[] | undefined, fallback: T): T {
  if (!arr || arr.length === 0) return fallback;
  return arr[Math.floor(Math.random() * arr.length)];
}

function makeFighter(
  slot: 0 | 1,
  nickname: string,
  fighterId: string
): FighterRuntimeState {
  return {
    slot,
    socketId: slot === 0 ? 'LOCAL_P0' : 'LOCAL_CPU',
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
    setsWon: 0,
    score: 0,
    ready: slot === 1,
    emoteText: null,
    emoteTimer: 0,
    lastSeq: 0,
  };
}

/**
 * Zero-latency local client-side VS Computer combat engine.
 * Mirrors the authoritative server Best-of-3 rules, Final Round +30% surge,
 * 12 signature 440V special effects, hitboxes, block/counter-shock, and AI difficulty
 * completely inside the browser — zero network lag, works even when offline!
 */
export class LocalAiEngine {
  public snapshot: RoomStateSnapshot;
  private inputs: [PlayerInput, PlayerInput] = [emptyInput(), emptyInput()];
  private nextEventId = 1;
  private hitstopTimer = 0;
  private aiTimer = 0.2;
  private emoteCooldown = 6;
  private config: GameConfig;
  private fighters: FighterConfig[];
  private winnerDurationLocked = false;
  private pendingWinnerDurationSec: number | null = null;

  constructor(
    config: GameConfig,
    fighters: FighterConfig[],
    nickname: string,
    difficulty: AiDifficulty = 'medium',
    stageId?: StageId
  ) {
    this.config = config;
    this.fighters = fighters;
    const f0 = fighters[0]?.id || 'rajesh';
    const f1 = fighters.find((f) => f.id !== f0)?.id || f0;
    this.snapshot = {
      roomCode: 'CPU',
      isAiMode: true,
      aiDifficulty: difficulty,
      phase: 'lobby',
      roundPhase: 'intro',
      roundNumber: 1,
      matchNumber: 1,
      isFinalRound: false,
      matchWinnerSlot: null,
      rematchVotes: [false, false],
      roundTimer: ROUND_TIME_SEC,
      phaseTimer: 0,
      stageId: stageId || config.stages[0]?.id || 'academic_corridor',
      timeScale: 1,
      blackout: 0,
      winnerSlot: null,
      bannerText: '',
      bannerSubtext: '',
      players: [makeFighter(0, nickname || 'Player', f0), makeFighter(1, 'CPU', f1)],
      events: [],
      serverTime: Date.now(),
    };
  }

  public updateCatalog(config: GameConfig, fighters: FighterConfig[]) {
    this.config = config;
    this.fighters = fighters;
    if (fighters.length > 0) {
      for (const slot of [0, 1] as const) {
        const p = this.snapshot.players[slot];
        if (!p) continue;
        if (!fighters.some((f) => f.id === p.fighterId)) {
          const otherId = this.snapshot.players[1 - slot]?.fighterId;
          p.fighterId = (fighters.find((f) => f.id !== otherId) || fighters[0]).id;
        }
      }
    }
  }

  public clearInputs() {
    this.inputs[0] = emptyInput();
  }

  private getFW(id: string): { fighter: FighterConfig; weapon: WeaponConfig } {
    const fighter = this.fighters.find((f) => f.id === id) || this.fighters[0];
    const weapon =
      this.config.weapons.find((w) => w.id === fighter.weaponId) ||
      this.config.weapons[0] || {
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

  private emit(evt: Omit<CombatEvent, 'id' | 'timestamp'>) {
    this.snapshot.events.push({ ...evt, id: this.nextEventId++, timestamp: Date.now() });
    if (this.snapshot.events.length > 24) this.snapshot.events.splice(0, this.snapshot.events.length - 24);
  }

  public flushEvents(): CombatEvent[] {
    if (this.snapshot.events.length === 0) return [];
    const copy = this.snapshot.events.slice();
    this.snapshot.events = [];
    return copy;
  }

  public setInput(key: keyof PlayerInput, active: boolean) {
    if (active) this.inputs[0][key] = true;
    else if (key === 'left' || key === 'right' || key === 'block') this.inputs[0][key] = false;
  }

  public selectFighter(fighterId: string) {
    if (this.snapshot.players[1]?.fighterId === fighterId) return;
    if (this.snapshot.players[0]) this.snapshot.players[0].fighterId = fighterId;
  }

  public setAiConfig(opts: { difficulty?: AiDifficulty; aiFighterId?: string }) {
    if (opts.difficulty) this.snapshot.aiDifficulty = opts.difficulty;
    if (opts.aiFighterId && this.snapshot.players[1]) {
      if (this.snapshot.players[0]?.fighterId === opts.aiFighterId) return;
      this.snapshot.players[1].fighterId = opts.aiFighterId;
    }
  }

  public selectStage(stageId: StageId) {
    this.snapshot.stageId = stageId;
  }

  public triggerEmote(text: string) {
    const p = this.snapshot.players[0];
    if (!p) return;
    p.emoteText = text;
    p.emoteTimer = 2.6;
    this.emit({ type: 'emote', attackerSlot: 0, x: p.x, y: p.y + 2.2, text });
  }

  public switchFighter() {
    this.snapshot.phase = 'lobby';
    this.snapshot.roundPhase = 'intro';
    this.snapshot.roundNumber = 1;
    this.snapshot.isFinalRound = false;
    this.snapshot.matchWinnerSlot = null;
    this.winnerDurationLocked = false;
    this.pendingWinnerDurationSec = null;
    this.snapshot.winnerSlot = null;
    this.snapshot.timeScale = 1;
    this.snapshot.blackout = 0;
    this.snapshot.bannerText = '';
    this.snapshot.bannerSubtext = '';
    this.snapshot.rematchVotes = [false, true];
    this.inputs[0] = emptyInput();
    this.inputs[1] = emptyInput();
    if (this.snapshot.players[0]) {
      this.snapshot.players[0].ready = false;
      this.snapshot.players[0].roundWins = 0;
    }
    if (this.snapshot.players[1]) {
      this.snapshot.players[1].ready = true;
      this.snapshot.players[1].roundWins = 0;
    }
  }

  public requestRematch() {
    if (this.snapshot.roundPhase !== 'match_over') return;
    this.startNewRound(false, true);
  }

  public startMatch() {
    if (this.snapshot.players[0]) this.snapshot.players[0].ready = true;
    this.startNewRound(false, false);
  }

  private startNewRound(incrementRound: boolean, newMatch: boolean) {
    const p0 = this.snapshot.players[0];
    const p1 = this.snapshot.players[1];
    if (!p0 || !p1) return;

    if (newMatch) {
      this.snapshot.matchNumber += 1;
      this.snapshot.roundNumber = 1;
      p0.roundWins = 0;
      p1.roundWins = 0;
    } else if (incrementRound) {
      this.snapshot.roundNumber += 1;
    }

    const isFinal = p0.roundWins === 1 && p1.roundWins === 1;
    this.snapshot.isFinalRound = isFinal;
    this.snapshot.matchWinnerSlot = null;
    this.winnerDurationLocked = false;
    this.pendingWinnerDurationSec = null;
    this.snapshot.rematchVotes = [false, false];

    const isMatchStart = this.snapshot.roundNumber === 1;
    const prevWinner = this.snapshot.winnerSlot;
    this.snapshot.phase = 'fighting';
    this.snapshot.roundPhase = 'intro';
    // Round 1: full 2.0s side-by-side dance + mass entry beat, then 0.45s "FIGHT!" flash
    this.snapshot.phaseTimer = isMatchStart ? 2.45 : isFinal ? 1.5 : 1.15;
    this.snapshot.roundTimer = ROUND_TIME_SEC;
    this.snapshot.timeScale = 1;
    this.hitstopTimer = 0;
    this.snapshot.blackout = 0;
    this.snapshot.winnerSlot = null;
    this.snapshot.bannerText = isFinal
      ? 'FINAL ROUND!'
      : `${this.config.roundBannerPrefix} ${this.snapshot.roundNumber}`;
    this.snapshot.bannerSubtext = isFinal
      ? '1 — 1 Tie-Breaker • +30% 440V Surge!'
      : isMatchStart
        ? '440V MASS ENTRY!'
        : pick(this.config.announcerSlang.intro, 'Mass Entrance!');

    for (const [idx, p] of ([p0, p1] as const).entries()) {
      const slot = idx as 0 | 1;
      const { fighter: fCfg } = this.getFW(p.fighterId);
      p.x = slot === 0 ? -2.15 : 2.15;
      p.y = 0;
      p.vx = 0;
      p.vy = 0;
      p.facing = slot === 0 ? 1 : -1;
      p.hp = p.maxHp;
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
      this.inputs[slot] = emptyInput();
    }

    this.emit({
      type: 'round_intro',
      x: 0,
      y: 1.4,
      isMatchStart,
      text: this.snapshot.bannerSubtext,
    });
  }

  private triggerKO(loserSlot: 0 | 1, shortCircuit: boolean) {
    const wSlot: 0 | 1 = loserSlot === 0 ? 1 : 0;
    const winner = this.snapshot.players[wSlot];
    const loser = this.snapshot.players[loserSlot];
    if (!winner || !loser) return;
    const { fighter: wCfg } = this.getFW(winner.fighterId);

    winner.roundWins += 1;
    let wonMatch = false;
    if (winner.roundWins >= 2) {
      wonMatch = true;
      winner.setsWon += 1;
      winner.score = winner.setsWon;
      this.snapshot.matchWinnerSlot = wSlot;
    }

    winner.state = 'victory';
    winner.stateTimer = wonMatch ? 4.2 : 3.2;
    winner.auraActive = true;
    winner.vx = 0;
    winner.attackVariant = 'none';

    loser.hp = 0;
    loser.state = 'ko';
    loser.stateTimer = wonMatch ? 4.2 : 3.2;
    loser.vx = -loser.facing * (shortCircuit ? 7.2 : 5.4);
    loser.vy = shortCircuit ? 6.5 : 4.8;
    loser.hitFlash = 0.6;
    loser.attackVariant = 'none';

    this.snapshot.winnerSlot = wSlot;
    this.snapshot.roundPhase = 'ko_slowmo';
    this.snapshot.phaseTimer = wonMatch ? 0.95 : 1.3;
    this.winnerDurationLocked = false;
    this.pendingWinnerDurationSec = null;
    this.snapshot.timeScale = 0.25;
    this.hitstopTimer = 0.09;
    this.snapshot.blackout = shortCircuit ? 0.92 : 0.48;
    this.snapshot.bannerText = shortCircuit
      ? this.config.shortCircuitBannerText
      : this.config.koBannerText;
    this.snapshot.bannerSubtext = wonMatch
      ? `${winner.nickname} leads ${winner.roundWins}–${loser.roundWins} • BEST OF 3!`
      : `${winner.nickname} wins Round ${this.snapshot.roundNumber} (${winner.roundWins}–${loser.roundWins})`;

    this.emit({
      type: 'ko',
      attackerSlot: wSlot,
      targetSlot: loserSlot,
      x: loser.x,
      y: loser.y + 1.15,
      color: wCfg.arcColor,
      specialEffectId: wCfg.specialEffectId || 'lightning_storm',
      heavy: true,
      shortCircuit,
      text: this.snapshot.bannerText,
    });
    if (shortCircuit) {
      this.emit({
        type: 'blackout',
        attackerSlot: wSlot,
        x: loser.x,
        y: loser.y + 1.2,
        color: wCfg.arcColor,
        specialEffectId: wCfg.specialEffectId || 'blackout_tesla_cage',
      });
    }
  }

  public setWinnerCelebrationDuration(durationSec: number) {
    const r = this.snapshot;
    if (r.matchWinnerSlot === null) return;
    if (r.roundPhase !== 'match_winner' && r.roundPhase !== 'ko_slowmo') return;
    if (this.winnerDurationLocked) return;

    const mw = r.players[r.matchWinnerSlot];
    const wCfg = mw ? this.getFW(mw.fighterId).fighter : undefined;
    const autoSync = wCfg?.winnerAutoSyncAudio ?? this.config.winnerAutoSyncAudio ?? true;
    const manualSec = Math.max(
      2,
      Math.min(15, Number(wCfg?.winnerDurationSec ?? this.config.winnerDurationSec ?? 4) || 4)
    );
    const safeClient = Number.isFinite(durationSec) ? Math.max(2, Math.min(15, durationSec)) : 2.0;
    const finalSec = autoSync ? safeClient : manualSec;

    this.winnerDurationLocked = true;
    if (r.roundPhase === 'ko_slowmo') {
      this.pendingWinnerDurationSec = finalSec;
    } else {
      r.phaseTimer = finalSec;
      if (mw) mw.stateTimer = finalSec + 2;
    }
  }

  private stepAi(dt: number) {
    const me = this.snapshot.players[1];
    const opp = this.snapshot.players[0];
    if (!me || !opp || this.snapshot.roundPhase !== 'active') return;

    this.emoteCooldown = Math.max(0, this.emoteCooldown - dt);
    if (this.emoteCooldown <= 0 && Math.random() < 0.008) {
      this.emoteCooldown = 8 + Math.random() * 6;
      const text = AI_EMOTES[Math.floor(Math.random() * AI_EMOTES.length)];
      me.emoteText = text;
      me.emoteTimer = 2.4;
      this.emit({ type: 'emote', attackerSlot: 1, x: me.x, y: me.y + 2.2, text });
    }

    this.aiTimer -= dt;
    if (this.aiTimer > 0) return;
    const t = DIFF_TUNE[this.snapshot.aiDifficulty];
    this.aiTimer = t.reactMin + Math.random() * (t.reactMax - t.reactMin);

    const inp = emptyInput();
    const dx = opp.x - me.x;
    const absDx = Math.abs(dx);
    const towardRight = dx > 0;
    const oppAtk = ['light_attack', 'heavy_attack', 'special'].includes(opp.state);

    if (me.surge >= me.maxSurge && absDx < 3.6 && Math.random() < t.special) {
      inp.special = true;
    } else if (oppAtk && absDx < 3.0 && Math.random() < t.block) {
      inp.block = true;
    } else if (absDx > 2.25) {
      if (towardRight) inp.right = true;
      else inp.left = true;
      if (absDx > 4.2 && me.dashCooldown <= 0 && Math.random() < t.dash) inp.dash = true;
      else if (Math.random() < 0.08 && me.y <= 0.02) inp.jump = true;
    } else if (Math.random() < t.attack) {
      if (Math.random() < 0.42) inp.heavy = true;
      else inp.light = true;
    } else if (Math.random() < 0.35) {
      if (towardRight) inp.left = true;
      else inp.right = true;
    } else if (Math.random() < 0.25) {
      inp.block = true;
    }
    this.inputs[1] = inp;
  }

  public step(rawDt: number) {
    if (this.snapshot.phase !== 'fighting') return;
    const p0 = this.snapshot.players[0];
    const p1 = this.snapshot.players[1];
    if (!p0 || !p1) return;

    const r = this.snapshot;
    r.blackout = Math.max(0, r.blackout - rawDt * 0.52);
    if (r.roundPhase === 'active' && r.timeScale < 1.0) {
      r.timeScale = Math.min(1.0, r.timeScale + rawDt * 0.88);
    }

    for (const p of [p0, p1]) {
      if (p.emoteTimer > 0) {
        p.emoteTimer = Math.max(0, p.emoteTimer - rawDt);
        if (p.emoteTimer === 0) p.emoteText = null;
      }
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - rawDt);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      return;
    }

    if (r.roundPhase === 'intro') {
      r.phaseTimer -= rawDt;
      if (r.phaseTimer <= 0.45 && r.bannerText !== this.config.fightBannerText) {
        r.bannerText = this.config.fightBannerText;
        r.bannerSubtext = '';
        p0.state = 'idle';
        p1.state = 'idle';
        p0.auraActive = p0.surge >= p0.maxSurge;
        p1.auraActive = p1.surge >= p1.maxSurge;
        this.emit({ type: 'fight_start', x: 0, y: 1.4, text: this.config.fightBannerText });
      }
      if (r.phaseTimer <= 0) {
        r.roundPhase = 'active';
        r.bannerText = '';
        r.bannerSubtext = '';
      }
      return;
    }

    if (r.roundPhase === 'ko_slowmo') {
      r.phaseTimer -= rawDt;
      if (r.phaseTimer <= 0) {
        r.timeScale = 1.0;
        if (r.matchWinnerSlot !== null) {
          const mw = r.players[r.matchWinnerSlot];
          const wCfg = mw ? this.getFW(mw.fighterId).fighter : undefined;
          const autoSync = wCfg?.winnerAutoSyncAudio ?? this.config.winnerAutoSyncAudio ?? true;
          const manualSec = Math.max(
            2,
            Math.min(15, Number(wCfg?.winnerDurationSec ?? this.config.winnerDurationSec ?? 4) || 4)
          );
          const hasWinnerAudio = Boolean(wCfg?.voices?.ko?.audioUrl || wCfg?.introSongUrl);
          r.roundPhase = 'match_winner';
          if (autoSync && this.winnerDurationLocked && this.pendingWinnerDurationSec !== null) {
            r.phaseTimer = this.pendingWinnerDurationSec;
          } else {
            r.phaseTimer = autoSync ? (hasWinnerAudio ? 4.5 : 2.0) : manualSec;
            this.winnerDurationLocked = false;
          }
          this.pendingWinnerDurationSec = null;
          if (mw) mw.stateTimer = r.phaseTimer + 2;
          r.bannerText = `${mw?.nickname || 'CHAMPION'} WINS!`;
          r.bannerSubtext = `${this.config.winnerBannerText} • SETS: ${p0.setsWon} — ${p1.setsWon}`;
        } else {
          r.roundPhase = 'ko_banner';
          r.phaseTimer = Math.max(1.2, this.config.rematchDelayMs / 1000 - 1.5);
        }
      }
    } else if (r.roundPhase === 'ko_banner') {
      r.phaseTimer -= rawDt;
      if (r.phaseTimer <= 0) {
        this.startNewRound(true, false);
        return;
      }
    } else if (r.roundPhase === 'match_winner') {
      r.phaseTimer -= rawDt;
      if (r.phaseTimer <= 0) {
        // STOP auto-restarting! Pause cleanly until user clicks Play Next Best of 3 or Exit Room
        r.roundPhase = 'match_over';
        r.phaseTimer = 0;
        r.timeScale = 1.0;
        r.blackout = 0;
        r.rematchVotes = [false, true];
        return;
      }
    } else if (r.roundPhase === 'match_over') {
      return;
    }

    this.stepAi(rawDt);

    const dt = rawDt * r.timeScale;
    if (r.roundPhase === 'active') {
      r.roundTimer = Math.max(0, r.roundTimer - dt);
      if (r.roundTimer <= 0) {
        this.triggerKO(p0.hp >= p1.hp ? 1 : 0, false);
        return;
      }
    }

    const pair: [FighterRuntimeState, FighterRuntimeState] = [p0, p1];
    for (let i = 0; i < 2; i++) {
      const slot = i as 0 | 1;
      const p = pair[slot];
      const opp = pair[(1 - slot) as 0 | 1];
      const input = this.inputs[slot];
      const { fighter: fCfg, weapon: wCfg } = this.getFW(p.fighterId);

      const speedStat = 5.4 + (fCfg.stats.speed / 100) * 2.4;
      const voltGain = 0.8 + (fCfg.stats.voltage / 100) * 0.65;

      if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
      if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
      if (p.comboTimer > 0) {
        p.comboTimer = Math.max(0, p.comboTimer - rawDt);
        if (p.comboTimer === 0) p.comboCount = 0;
      }
      p.auraActive = p.surge >= p.maxSurge || p.state === 'victory';
      if (p.stateTimer > 0) p.stateTimer = Math.max(0, p.stateTimer - dt);

      const canAct =
        r.roundPhase === 'active' &&
        !['hit', 'ko', 'victory', 'light_attack', 'heavy_attack', 'special', 'dash'].includes(p.state);

      if (r.roundPhase === 'active' && ['idle', 'walk', 'block', 'jump'].includes(p.state) && Math.abs(opp.x - p.x) > 0.12) {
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
          r.blackout = ['blackout_tesla_cage', 'emp_dome', 'supernova_burst'].includes(effId) ? 0.94 : 0.72;
          r.timeScale = 0.25;
          this.hitstopTimer = 0.095;
          this.emit({
            type: 'special_start',
            attackerSlot: slot,
            targetSlot: opp.slot,
            x: p.x,
            y: p.y + 1.3,
            targetX: opp.x,
            color: fCfg.arcColor,
            specialEffectId: effId,
            text: `${this.config.specialMoveName}!`,
          });
          this.emit({
            type: 'slang',
            attackerSlot: slot,
            x: p.x,
            y: p.y + 2.1,
            text: pick(this.config.announcerSlang.special, this.config.specialMoveName),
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
          p.vx = (input.left ? -1 : input.right ? 1 : p.facing) * 13.8;
          this.emit({ type: 'dash', attackerSlot: slot, x: p.x, y: p.y + 0.9, color: fCfg.arcColor });
          input.dash = false;
        } else if (input.block && p.y <= 0.02) {
          p.state = 'block';
          p.vx *= 0.72;
        } else {
          const mv = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          if (mv !== 0) {
            p.vx = mv * speedStat;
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
      } else if (p.state === 'block' && (!input.block || r.roundPhase !== 'active')) {
        p.state = 'idle';
      } else if (p.state === 'dash') {
        p.vx *= 0.92;
      } else if (['light_attack', 'heavy_attack', 'special', 'hit'].includes(p.state)) {
        p.vx *= 0.85;
      } else if (p.state === 'ko') {
        p.vx *= p.y > 0 ? 0.97 : 0.82;
      }

      if (!canAct) {
        input.light = false;
        input.heavy = false;
        input.dash = false;
        input.special = false;
        if (p.y > 0.02) input.jump = false;
      }

      if (p.stateTimer <= 0 && ['light_attack', 'heavy_attack', 'special', 'dash', 'hit'].includes(p.state)) {
        p.state = p.y > 0.02 ? 'jump' : 'idle';
        p.attackVariant = 'none';
      }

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
      p.x = Math.max(-ARENA_HALF_WIDTH, Math.min(ARENA_HALF_WIDTH, p.x));
      if (r.roundPhase === 'active') p.surge = Math.min(p.maxSurge, p.surge + dt * 2.2 * voltGain);

      if (r.roundPhase === 'active' && ['light_attack', 'heavy_attack', 'special'].includes(p.state)) {
        const dx = opp.x - p.x;
        const inFront = dx * p.facing > -0.35;
        const dist = Math.abs(dx);
        const dy = Math.abs(opp.y - p.y);

        const tryHit = (damage: number, reach: number, heavy: boolean, isSpecial: boolean) => {
          if (!inFront || dist > reach || dy > 1.85) return;
          if (opp.state === 'dash' && opp.stateTimer > 0.09) return;
          const { fighter: oCfg, weapon: oWep } = this.getFW(opp.fighterId);
          const impactX = (p.x + opp.x) / 2;
          const impactY = Math.max(p.y, opp.y) + 1.15;

          if (opp.state === 'block' && !isSpecial) {
            const chip = Math.max(1, Math.round(damage * (1 - Math.min(0.92, 0.72 + oWep.blockBonus))));
            opp.hp = Math.max(1, opp.hp - chip);
            opp.vx = p.facing * (heavy ? 3.4 : 1.9);
            opp.surge = Math.min(opp.maxSurge, opp.surge + 11);
            opp.hitFlash = 0.1;
            this.emit({ type: 'block', attackerSlot: slot, targetSlot: opp.slot, x: impactX, y: impactY, damage: chip, color: oCfg.arcColor });
            if (oWep.id === 'oscilloscope_shield' && heavy) {
              p.hp = Math.max(1, p.hp - 6);
              p.state = 'hit';
              p.stateTimer = 0.28;
              p.vx = -p.facing * 4.2;
              p.hitFlash = 0.22;
              this.emit({ type: 'counter_shock', attackerSlot: opp.slot, targetSlot: slot, x: impactX, y: impactY, damage: 6, color: oCfg.arcColor, text: 'COUNTER SHOCK!' });
            }
            return;
          }

          const dmg = Math.round(damage * (0.85 + (fCfg.stats.power / 100) * 0.35));
          opp.hp = Math.max(0, opp.hp - dmg);
          opp.state = 'hit';
          opp.stateTimer = isSpecial ? 0.45 : heavy ? 0.38 : 0.24;
          opp.attackVariant = 'none';
          opp.hitFlash = heavy || isSpecial ? 0.26 : 0.14;
          opp.vx = p.facing * (isSpecial ? 7.4 : heavy ? 5.6 : 3.2);
          if (heavy || isSpecial) opp.vy = isSpecial ? 4.4 : 2.6;

          p.comboCount += 1;
          p.comboTimer = 2.6;
          p.surge = Math.min(p.maxSurge, p.surge + (heavy ? 18 : 11) * voltGain);
          opp.surge = Math.min(opp.maxSurge, opp.surge + dmg * 0.55);
          this.hitstopTimer = isSpecial ? 0.095 : heavy ? 0.075 : 0.036;
          if (isSpecial) r.timeScale = 0.25;

          this.emit({
            type: 'hit',
            attackerSlot: slot,
            targetSlot: opp.slot,
            x: impactX,
            y: impactY,
            damage: dmg,
            combo: p.comboCount,
            color: fCfg.arcColor,
            heavy: heavy || isSpecial,
            text: isSpecial
              ? this.config.specialMoveName
              : p.comboCount >= 3
                ? pick(this.config.announcerSlang.combo, 'Super Mama!')
                : heavy
                  ? pick(this.config.announcerSlang.heavy, 'Em Cheppav Ra!')
                  : undefined,
          });
          if (opp.hp <= 0) this.triggerKO(opp.slot, isSpecial);
        };

        if (p.state === 'light_attack' && !p.attackHitApplied && p.stateTimer <= 0.19) {
          p.attackHitApplied = true;
          tryHit(7 + wCfg.damageBonus, wCfg.range, false, false);
        } else if (p.state === 'heavy_attack' && !p.attackHitApplied && p.stateTimer <= 0.28) {
          p.attackHitApplied = true;
          tryHit(14 + wCfg.damageBonus, wCfg.range + 0.2, true, false);
        } else if (p.state === 'special') {
          const el = 1.08 - p.stateTimer;
          if (el >= 0.2 && p.specialPhase === 0) { p.specialPhase = 1; tryHit(9, wCfg.range + 0.75, false, true); }
          else if (el >= 0.44 && p.specialPhase === 1) { p.specialPhase = 2; tryHit(10, wCfg.range + 0.85, false, true); }
          else if (el >= 0.72 && p.specialPhase === 2) { p.specialPhase = 3; tryHit(18 + wCfg.damageBonus, wCfg.range + 1.15, true, true); }
        }
        // Prevent double-KO inside the same simulation tick (matches authoritative server)
        if (r.roundPhase !== 'active') break;
      }
    }

    const dx = p1.x - p0.x;
    const absDx = Math.abs(dx);
    if (absDx < MIN_FIGHTER_DIST && Math.abs(p1.y - p0.y) < 1.2) {
      const push = (MIN_FIGHTER_DIST - absDx) * 0.5;
      const sign = dx >= 0 ? 1 : -1;
      p0.x = Math.max(-ARENA_HALF_WIDTH, p0.x - sign * push);
      p1.x = Math.min(ARENA_HALF_WIDTH, p1.x + sign * push);
    }
    r.serverTime = Date.now();
  }
}
