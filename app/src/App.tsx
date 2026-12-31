import React, { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from './audio/audioEngine';
import { DevAdminPage } from './admin/DevAdminPage';
import { CharStageSelect } from './components/CharStageSelect';
import { FightHUD, SlangPopup } from './components/FightHUD';
import { LobbyScreen } from './components/LobbyScreen';
import { Preloader } from './components/Preloader';
import { RotateOverlay } from './components/RotateOverlay';
import { TouchControls } from './components/TouchControls';
import { ArenaCanvas } from './game/ArenaCanvas';
import { LocalAiEngine } from './game/localAiEngine';
import { clearModelCacheExcept, loadAndPinModel } from './game/modelCache';
import { getSocket } from './net/socket';
import {
  AiDifficulty,
  CombatEvent,
  FighterAnimState,
  FighterConfig,
  GameConfig,
  PlayerInput,
  RoomStateSnapshot,
  StageId,
} from './types';
import {
  detectDefaultQuality,
  nextQualityLevel,
  QUALITY_PRESETS,
  QualityLevel,
  saveQualityLevel,
} from './utils/quality';

const EMPTY_INPUT: PlayerInput = {
  left: false,
  right: false,
  jump: false,
  block: false,
  light: false,
  heavy: false,
  dash: false,
  special: false,
};

function GameShell() {
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [fighters, setFighters] = useState<FighterConfig[]>([]);
  const [connected, setConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [sessionNonce, setSessionNonce] = useState(0);
  const [tabPausedNotice, setTabPausedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [qualityLevel, setQualityLevel] = useState<QualityLevel>(() => detectDefaultQuality());
  const quality = QUALITY_PRESETS[qualityLevel];

  const [roomState, setRoomState] = useState<RoomStateSnapshot | null>(null);
  const [mySlot, setMySlot] = useState<0 | 1 | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [preloadPct, setPreloadPct] = useState(18);
  const [preloadLabel, setPreloadLabel] = useState('Connecting to SKUCET Arena...');
  const [preloaderDone, setPreloaderDone] = useState(false);

  const [popups, setPopups] = useState<SlangPopup[]>([]);
  const [incomingEvents, setIncomingEvents] = useState<CombatEvent[]>([]);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  const [impactFlash, setImpactFlash] = useState<0 | 1 | 2>(0); // 0 none, 1 light, 2 heavy
  const [spotlightFighterId, setSpotlightFighterId] = useState<string | undefined>(undefined);
  const [spotlightAnim, setSpotlightAnim] = useState<FighterAnimState>('aura_walk');
  const [spotlightSlideDir, setSpotlightSlideDir] = useState<-1 | 0 | 1>(0);

  const inputRef = useRef<PlayerInput>({ ...EMPTY_INPUT });
  const seqRef = useRef(0);
  const seenAudioEventIds = useRef<Set<number>>(new Set());
  const fightersRef = useRef<FighterConfig[]>([]);
  const configRef = useRef<GameConfig | null>(null);
  const roomRef = useRef<RoomStateSnapshot | null>(null);
  const mySlotRef = useRef<0 | 1 | null>(null);
  const localAiRef = useRef<LocalAiEngine | null>(null);
  const lastHudPushRef = useRef(0);
  const lastMatchWinnerRef = useRef<number>(-1);
  const lastRoundKeyRef = useRef<string>('');
  const flashTimerRef = useRef<number | null>(null);
  const reconnectInfoRef = useRef<{ roomCode: string; token: string } | null>(null);

  fightersRef.current = fighters;
  configRef.current = config;
  mySlotRef.current = mySlot;

  const triggerImpactFlash = useCallback((heavy: boolean) => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setImpactFlash(heavy ? 2 : 1);
    flashTimerRef.current = window.setTimeout(() => {
      setImpactFlash(0);
      flashTimerRef.current = null;
    }, heavy ? 115 : 65);
  }, []);

  const resetSessionTracking = useCallback(() => {
    seenAudioEventIds.current.clear();
    lastMatchWinnerRef.current = -1;
    lastRoundKeyRef.current = '';
    setIncomingEvents([]);
    setPopups([]);
    inputRef.current = { ...EMPTY_INPUT };
    setSessionNonce((n) => n + 1);
  }, []);

  const cycleQuality = () => {
    const next = nextQualityLevel(qualityLevel);
    setQualityLevel(next);
    saveQualityLevel(next);
  };

  const handleAutoDowngrade = useCallback(() => {
    setQualityLevel((curr) => {
      const next: QualityLevel = curr === 'high' ? 'medium' : 'low';
      saveQualityLevel(next);
      return next;
    });
  }, []);

  // Fetch initial bootstrap config & fighters
  useEffect(() => {
    fetch('/api/bootstrap')
      .then((r) => r.json())
      .then(async (data: { config: GameConfig; fighters: FighterConfig[] }) => {
        setConfig(data.config);
        setFighters(data.fighters);
        setPreloadPct(62);
        setPreloadLabel('Caching fighters & audio...');
        // ALWAYS preload ALL audio clips (decoupled from graphics quality!)
        // plus initial 2 fighter GLBs for instant zero-lag startup (active match models pin on load)
        const audioUrls = data.fighters.flatMap((f) =>
          Object.values(f.voices || {})
            .map((v) => v?.audioUrl)
            .filter(Boolean)
        ) as string[];
        const sfxUrls = data.fighters.map((f) => f.specialSfxUrl).filter(Boolean) as string[];
        const introUrls = data.fighters.map((f) => f.introSongUrl).filter(Boolean) as string[];
        const initialModels = Array.from(
          new Set(
            data.fighters
              .slice(0, 2)
              .map((f) => f.customModelUrl)
              .filter(Boolean) as string[]
          )
        );
        await Promise.allSettled([
          ...[...audioUrls, ...sfxUrls, ...introUrls].map((u) => audioEngine.preloadClip(u)),
          ...initialModels.map((u) => loadAndPinModel(u)),
        ]);
        setPreloadPct(90);
        setPreloadLabel('Warming 3D arena...');
      })
      .catch(() => {
        setPreloadLabel('Waiting for server connection...');
      });
  }, []);

  // Dismiss preloader smoothly once scene is created & data loaded
  useEffect(() => {
    if (config && fighters.length > 0 && sceneReady) {
      setPreloadPct(100);
      setPreloadLabel('440V Ready!');
      const t = window.setTimeout(() => setPreloaderDone(true), 320);
      return () => window.clearTimeout(t);
    }
  }, [config, fighters.length, sceneReady]);

  // Exact Voice Rule enforced here:
  // - Light & Heavy Punches: STRICTLY punch/clang SFX ONLY (NO voice grunts!)
  // - Voice lines ONLY on: (1) Round Intro, (2) 440V Special Attack, (3) Final Match Winner (Best-of-3 win)
  const handleEvents = useCallback((events: CombatEvent[], state: RoomStateSnapshot) => {
    if (!events || events.length === 0) return;
    setIncomingEvents(events);

    const newPopups: SlangPopup[] = [];
    for (const evt of events) {
      if (seenAudioEventIds.current.has(evt.id)) continue;
      seenAudioEventIds.current.add(evt.id);
      if (seenAudioEventIds.current.size > 160) {
        seenAudioEventIds.current = new Set(Array.from(seenAudioEventIds.current).slice(-50));
      }

      const attacker =
        evt.attackerSlot !== undefined ? state.players[evt.attackerSlot] : undefined;
      const attackerCfg = attacker
        ? fightersRef.current.find((f) => f.id === attacker.fighterId)
        : undefined;

      if (evt.type === 'hit' || evt.type === 'counter_shock') {
        // Strictly punch/impact SFX only — NO voice grunt!
        audioEngine.playHit(Boolean(evt.heavy));
        if (evt.text) {
          newPopups.push({
            id: evt.id,
            text: evt.text,
            color: evt.color || '#22d3ee',
            combo: evt.combo,
          });
        }
      } else if (evt.type === 'block') {
        audioEngine.playBlock();
        if (evt.text) {
          newPopups.push({ id: evt.id, text: evt.text, color: '#fde047' });
        }
      } else if (evt.type === 'dash') {
        audioEngine.playDash();
      } else if (evt.type === 'special_start') {
        // (2) 440V Special Attack voice + custom special SFX
        audioEngine.playSpecialEffectSfx(attackerCfg);
        audioEngine.playFighterVoice(attackerCfg, 'special');
        if (evt.text) {
          newPopups.push({ id: evt.id, text: evt.text, color: evt.color || '#facc15' });
        }
      } else if (evt.type === 'round_intro') {
        // (1) Side-by-side 2-second match start intro: mass entry beat + intro voice line!
        const myP = mySlotRef.current !== null ? state.players[mySlotRef.current] : state.players[0];
        const myCfg = myP ? fightersRef.current.find((f) => f.id === myP.fighterId) : undefined;
        if (evt.isMatchStart) {
          audioEngine.playFighterEntryTrack(myCfg, 2.0);
        }
        audioEngine.playFighterVoice(myCfg, 'intro');
      } else if (evt.type === 'ko') {
        // KO bass explosion SFX (final match winner dance beat + voice triggers on match_winner phase)
        audioEngine.playKO();
      }
    }

    if (newPopups.length > 0) {
      setPopups((prev) => [...prev.slice(-3), ...newPopups]);
      window.setTimeout(() => {
        const dropIds = new Set(newPopups.map((p) => p.id));
        setPopups((prev) => prev.filter((p) => !dropIds.has(p.id)));
      }, 1350);
    }
  }, []);

  // (3) Audio-Synced Winner Victory Dance: resolves exact duration of Victory Voice MP3
  // -> Intro Song MP3 -> built-in 2s synth beat (or CMS manual override 2–15s) & locks timer ONCE!
  const checkMatchWinnerVoice = useCallback((snap: RoomStateSnapshot) => {
    if (snap.roundPhase === 'match_winner' && snap.matchWinnerSlot !== null) {
      const marker = snap.matchNumber * 10 + snap.matchWinnerSlot;
      if (lastMatchWinnerRef.current !== marker) {
        lastMatchWinnerRef.current = marker;
        const expectedCode = snap.roomCode;
        const expectedMatch = snap.matchNumber;
        const winner = snap.players[snap.matchWinnerSlot];
        const wCfg = winner ? fightersRef.current.find((f) => f.id === winner.fighterId) : undefined;
        void (async () => {
          const dur = await audioEngine.resolveWinnerDurationSec(wCfg, configRef.current);
          const curr = roomRef.current;
          if (
            !curr ||
            curr.roomCode !== expectedCode ||
            curr.matchNumber !== expectedMatch ||
            (curr.roundPhase !== 'match_winner' && curr.roundPhase !== 'ko_slowmo')
          ) {
            return;
          }
          if (localAiRef.current) {
            localAiRef.current.setWinnerCelebrationDuration(dur);
          } else {
            getSocket().emit('room:winner_duration', { durationSec: dur });
          }
          await audioEngine.playWinnerCelebrationAudio(wCfg, dur);
        })();
      }
    }
  }, []);

  // Throttled HUD snapshot setter: keeps 3D running at 60 FPS via roomRef with ZERO 30Hz React spam!
  const applySnapshot = useCallback(
    (snap: RoomStateSnapshot, forceHud = false) => {
      const prev = roomRef.current;
      roomRef.current = snap;
      const roundKey = `${snap.roomCode}:${snap.matchNumber}:${snap.roundNumber}:${snap.roundPhase}`;
      if (snap.roundPhase === 'intro' && lastRoundKeyRef.current !== roundKey) {
        lastRoundKeyRef.current = roundKey;
        inputRef.current = { ...EMPTY_INPUT };
        localAiRef.current?.clearInputs();
      }
      checkMatchWinnerVoice(snap);
      if (snap.events?.length) {
        handleEvents(snap.events, snap);
      }
      const now = performance.now();
      const majorChange =
        forceHud ||
        !prev ||
        prev.phase !== snap.phase ||
        prev.roundPhase !== snap.roundPhase ||
        prev.roundNumber !== snap.roundNumber ||
        prev.matchNumber !== snap.matchNumber ||
        prev.bannerText !== snap.bannerText ||
        prev.stageId !== snap.stageId ||
        prev.players[0]?.fighterId !== snap.players[0]?.fighterId ||
        prev.players[1]?.fighterId !== snap.players[1]?.fighterId ||
        prev.players[0]?.ready !== snap.players[0]?.ready ||
        prev.players[1]?.ready !== snap.players[1]?.ready ||
        Math.round(prev.players[0]?.hp || 0) !== Math.round(snap.players[0]?.hp || 0) ||
        Math.round(prev.players[1]?.hp || 0) !== Math.round(snap.players[1]?.hp || 0);

      if (majorChange || now - lastHudPushRef.current >= 100) {
        lastHudPushRef.current = now;
        setRoomState({ ...snap, players: [snap.players[0] ? { ...snap.players[0] } : null, snap.players[1] ? { ...snap.players[1] } : null] });
      }
    },
    [checkMatchWinnerVoice, handleEvents]
  );

  // Zero-lag local VS Computer 60Hz loop (runs ONLY when localAiRef is active)
  useEffect(() => {
    let raf = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;
      const ai = localAiRef.current;
      if (ai && ai.snapshot.phase === 'fighting') {
        ai.step(dt);
        const events = ai.flushEvents();
        if (events.length > 0) {
          ai.snapshot.events = events;
          applySnapshot(ai.snapshot, false);
          ai.snapshot.events = [];
        } else {
          roomRef.current = ai.snapshot;
          checkMatchWinnerVoice(ai.snapshot);
          if (now - lastHudPushRef.current >= 100) {
            lastHudPushRef.current = now;
            setRoomState({
              ...ai.snapshot,
              players: [
                ai.snapshot.players[0] ? { ...ai.snapshot.players[0] } : null,
                ai.snapshot.players[1] ? { ...ai.snapshot.players[1] } : null,
              ],
            });
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [applySnapshot, checkMatchWinnerVoice]);

  // Keep local AI catalog fresh on live CMS updates
  useEffect(() => {
    if (localAiRef.current && config && fighters.length > 0) {
      localAiRef.current.updateCatalog(config, fighters);
    }
  }, [config, fighters]);

  // Socket.io connection, live hot-reload CMS updates & ping monitor
  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => {
      setConnected(true);
      const rc = reconnectInfoRef.current;
      if (rc && !localAiRef.current) {
        socket.emit(
          'room:reconnect',
          { roomCode: rc.roomCode, reconnectToken: rc.token },
          (res: { ok?: boolean; slot?: 0 | 1; state?: RoomStateSnapshot }) => {
            if (res?.ok && res.state) {
              setMySlot(res.slot ?? 0);
              applySnapshot(res.state, true);
            } else {
              reconnectInfoRef.current = null;
            }
          }
        );
      }
    };
    const onDisconnect = () => setConnected(false);
    const onConfigUpdated = (payload: { config: GameConfig; fighters: FighterConfig[] }) => {
      if (payload?.config) setConfig(payload.config);
      if (payload?.fighters) {
        setFighters(payload.fighters);
        for (const f of payload.fighters) {
          if (f.voices?.ko?.audioUrl) void audioEngine.preloadClip(f.voices.ko.audioUrl);
          if (f.introSongUrl) void audioEngine.preloadClip(f.introSongUrl);
        }
      }
    };
    const onRoomState = (snap: RoomStateSnapshot) => {
      if (localAiRef.current) return; // ignore socket rooms during local AI mode
      applySnapshot(snap, false);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('config:updated', onConfigUpdated);
    socket.on('room:state', onRoomState);
    if (socket.connected) setConnected(true);

    const pingTimer = window.setInterval(() => {
      if (!socket.connected) return;
      const start = performance.now();
      socket.emit('ping:check', start, () => {
        setPingMs(Math.max(1, Math.round(performance.now() - start)));
      });
    }, 3000);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('config:updated', onConfigUpdated);
      socket.off('room:state', onRoomState);
      window.clearInterval(pingTimer);
    };
  }, [applySnapshot]);

  // Send player inputs (local AI = 0ms instant, online = Socket.io)
  const sendInput = useCallback(() => {
    if (localAiRef.current) {
      const inp = inputRef.current;
      (Object.keys(inp) as (keyof PlayerInput)[]).forEach((k) => {
        if (k === 'left' || k === 'right' || k === 'block') {
          localAiRef.current!.setInput(k, inp[k]);
        } else if (inp[k]) {
          localAiRef.current!.setInput(k, true);
        }
      });
      inputRef.current.jump = false;
      inputRef.current.light = false;
      inputRef.current.heavy = false;
      inputRef.current.dash = false;
      inputRef.current.special = false;
      return;
    }

    const socket = getSocket();
    if (!socket.connected || roomRef.current?.phase !== 'fighting') return;
    seqRef.current += 1;
    // Mirror horizontal inputs for Guest (Player 2, slot 1) so MY fighter stays on the LEFT
    // and dragging joystick RIGHT always moves MY fighter right toward the opponent!
    const raw = inputRef.current;
    const netInput: PlayerInput =
      mySlotRef.current === 1
        ? { ...raw, left: raw.right, right: raw.left }
        : { ...raw };
    socket.emit('room:input', {
      seq: seqRef.current,
      input: netInput,
    });
    inputRef.current.jump = false;
    inputRef.current.light = false;
    inputRef.current.heavy = false;
    inputRef.current.dash = false;
    inputRef.current.special = false;
  }, []);

  const updateInputKey = useCallback(
    (key: keyof PlayerInput, active: boolean) => {
      audioEngine.ensureUnlocked();
      inputRef.current[key] = active;
      sendInput();
    },
    [sendInput]
  );

  // Periodic online movement sync while keys held
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (!localAiRef.current && roomRef.current?.phase === 'fighting') {
        const { left, right, block } = inputRef.current;
        if (left || right || block) sendInput();
      }
    }, 50);
    return () => window.clearInterval(interval);
  }, [sendInput]);

  // Desktop keyboard controls
  useEffect(() => {
    const mapKey = (code: string): keyof PlayerInput | 'emote' | null => {
      if (code === 'KeyA' || code === 'ArrowLeft') return 'left';
      if (code === 'KeyD' || code === 'ArrowRight') return 'right';
      if (code === 'KeyW' || code === 'ArrowUp' || code === 'Space') return 'jump';
      if (code === 'KeyS' || code === 'ArrowDown' || code === 'KeyI') return 'block';
      if (code === 'KeyJ') return 'light';
      if (code === 'KeyK') return 'heavy';
      if (code === 'KeyL') return 'special';
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyU') return 'dash';
      if (code === 'KeyE') return 'emote';
      return null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (roomRef.current?.phase !== 'fighting') return;
      const mapped = mapKey(e.code);
      if (!mapped) return;
      e.preventDefault();
      if (mapped === 'emote') {
        if (!e.repeat) setEmoteWheelOpen((v) => !v);
        return;
      }
      if (e.repeat && ['jump', 'light', 'heavy', 'dash', 'special'].includes(mapped)) return;
      updateInputKey(mapped, true);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = mapKey(e.code);
      if (!mapped || mapped === 'emote') return;
      if (['left', 'right', 'block'].includes(mapped)) {
        updateInputKey(mapped, false);
      }
    };

    const resetAllInputs = () => {
      inputRef.current = { ...EMPTY_INPUT };
      if (localAiRef.current) localAiRef.current.clearInputs();
      else if (roomRef.current?.phase === 'fighting') sendInput();
    };
    const onVisibility = () => {
      if (document.hidden) {
        resetAllInputs();
        if (!localAiRef.current && roomRef.current?.phase === 'fighting') {
          setTabPausedNotice(true);
        }
      } else {
        setTabPausedNotice(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', resetAllInputs);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', resetAllInputs);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [updateInputKey, sendInput]);

  const toggleMute = () => {
    audioEngine.ensureUnlocked();
    const next = !muted;
    setMuted(next);
    audioEngine.setMuted(next);
  };

  const handleVolumeChange = (v: number) => {
    audioEngine.ensureUnlocked();
    setVolume(v);
    audioEngine.setVolume(v);
    if (v > 0 && muted) {
      setMuted(false);
      audioEngine.setMuted(false);
    }
  };

  const handleCreateRoom = (nickname: string) => {
    setErrorMsg(null);
    localAiRef.current = null;
    resetSessionTracking();
    audioEngine.ensureUnlocked();
    audioEngine.startBgm();
    getSocket().emit(
      'room:create',
      { nickname, fighterId: fighters[0]?.id },
      (res: { ok?: boolean; slot?: 0 | 1; roomCode?: string; reconnectToken?: string; state?: RoomStateSnapshot; error?: string }) => {
        if (!res?.ok || !res.state) {
          setErrorMsg(res?.error || 'Could not create room.');
          return;
        }
        if (res.roomCode && res.reconnectToken) {
          reconnectInfoRef.current = { roomCode: res.roomCode, token: res.reconnectToken };
        }
        setMySlot(res.slot ?? 0);
        applySnapshot(res.state, true);
      }
    );
  };

  // Instant 0ms Local Client-Side VS Computer (zero server lag, works offline!)
  const handleStartVsComputer = (nickname: string) => {
    if (!config || fighters.length === 0) return;
    setErrorMsg(null);
    reconnectInfoRef.current = null;
    resetSessionTracking();
    audioEngine.ensureUnlocked();
    audioEngine.startBgm();
    const ai = new LocalAiEngine(config, fighters, nickname, 'medium');
    localAiRef.current = ai;
    setMySlot(0);
    applySnapshot(ai.snapshot, true);
  };

  const handleSetAiConfig = (opts: { difficulty?: AiDifficulty; aiFighterId?: string }) => {
    if (localAiRef.current) {
      localAiRef.current.setAiConfig(opts);
      applySnapshot(localAiRef.current.snapshot, true);
      return;
    }
    getSocket().emit('room:ai_config', opts);
  };

  const handleJoinRoom = (roomCode: string, nickname: string) => {
    setErrorMsg(null);
    localAiRef.current = null;
    resetSessionTracking();
    audioEngine.ensureUnlocked();
    audioEngine.startBgm();
    getSocket().emit(
      'room:join',
      { roomCode, nickname },
      (res: { ok?: boolean; slot?: 0 | 1; roomCode?: string; reconnectToken?: string; state?: RoomStateSnapshot; error?: string }) => {
        if (!res?.ok || !res.state) {
          setErrorMsg(res?.error || 'Could not join room.');
          return;
        }
        if (res.roomCode && res.reconnectToken) {
          reconnectInfoRef.current = { roomCode: res.roomCode, token: res.reconnectToken };
        }
        setMySlot(res.slot ?? 1);
        applySnapshot(res.state, true);
      }
    );
  };

  const handleSelectFighter = (fighterId: string) => {
    audioEngine.ensureUnlocked();
    if (localAiRef.current) {
      localAiRef.current.selectFighter(fighterId);
      applySnapshot(localAiRef.current.snapshot, true);
      return;
    }
    getSocket().emit('room:select_fighter', { fighterId });
  };

  const handleSelectStage = (stageId: StageId) => {
    if (localAiRef.current) {
      localAiRef.current.selectStage(stageId);
      applySnapshot(localAiRef.current.snapshot, true);
      return;
    }
    getSocket().emit('room:select_stage', { stageId });
  };

  const handleToggleReady = (ready: boolean) => {
    audioEngine.ensureUnlocked();
    if (localAiRef.current) {
      if (ready) localAiRef.current.startMatch();
      const events = localAiRef.current.flushEvents();
      localAiRef.current.snapshot.events = events;
      applySnapshot(localAiRef.current.snapshot, true);
      localAiRef.current.snapshot.events = [];
      return;
    }
    getSocket().emit('room:ready', { ready });
  };

  const handleSwitchFighter = () => {
    setEmoteWheelOpen(false);
    if (localAiRef.current) {
      localAiRef.current.switchFighter();
      applySnapshot(localAiRef.current.snapshot, true);
      return;
    }
    getSocket().emit('room:switch_fighter');
  };

  const handleRematch = () => {
    audioEngine.ensureUnlocked();
    audioEngine.stopIntroSong();
    audioEngine.stopActiveVoice();
    if (localAiRef.current) {
      localAiRef.current.requestRematch();
      const events = localAiRef.current.flushEvents();
      localAiRef.current.snapshot.events = events;
      applySnapshot(localAiRef.current.snapshot, true);
      localAiRef.current.snapshot.events = [];
      return;
    }
    getSocket().emit('room:rematch');
  };

  const handleExitRoom = () => {
    setEmoteWheelOpen(false);
    setTabPausedNotice(false);
    reconnectInfoRef.current = null;
    audioEngine.stopBgm();
    audioEngine.stopIntroSong();
    audioEngine.stopActiveVoice();
    audioEngine.stopSpecialSfx();
    resetSessionTracking();
    // Cleanly dispose unused match models after exiting the match (keep only 2 showcase models)
    const keepUrls = fightersRef.current
      .slice(0, 2)
      .map((f) => f.customModelUrl)
      .filter(Boolean) as string[];
    clearModelCacheExcept(keepUrls);
    if (localAiRef.current) {
      localAiRef.current = null;
      roomRef.current = null;
      setRoomState(null);
      setMySlot(null);
      return;
    }
    getSocket().emit('room:leave');
    roomRef.current = null;
    setRoomState(null);
    setMySlot(null);
  };

  const handleSendEmote = (text: string) => {
    if (localAiRef.current) {
      localAiRef.current.triggerEmote(text);
      applySnapshot(localAiRef.current.snapshot, true);
      return;
    }
    getSocket().emit('room:emote', { text });
  };

  const myPlayer = roomState && mySlot !== null ? roomState.players[mySlot] : null;
  const surgeReady = Boolean(myPlayer && myPlayer.surge >= myPlayer.maxSurge);

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#050b14]">
      {/* Live 3D WebGL Arena driven by roomRef (ZERO 30Hz React re-renders!) */}
      {config && fighters.length > 0 && (
        <ArenaCanvas
          config={config}
          fighters={fighters}
          roomState={roomState}
          roomStateRef={roomRef}
          mySlot={mySlot}
          quality={quality}
          lobbyShowcase={!roomState}
          spotlightHero={Boolean(roomState && roomState.phase === 'lobby')}
          spotlightFighterId={spotlightFighterId}
          spotlightAnim={spotlightAnim}
          spotlightSlideDir={spotlightSlideDir}
          stageIdOverride={roomState?.stageId}
          sessionNonce={sessionNonce}
          incomingEvents={incomingEvents}
          onImpactFlash={triggerImpactFlash}
          onAutoDowngrade={handleAutoDowngrade}
          onSceneReady={() => setSceneReady(true)}
        />
      )}

      {/* Subtle realistic white-gold screen impact flash on punches/specials/KO */}
      {impactFlash > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-75"
          style={{
            background:
              impactFlash === 2
                ? 'radial-gradient(circle, rgba(254,240,138,0.45) 0%, rgba(255,255,255,0.18) 60%, transparent 100%)'
                : 'radial-gradient(circle, rgba(255,255,255,0.22) 0%, transparent 70%)',
          }}
        />
      )}

      {/* Lobby Screen */}
      {config && !roomState && (
        <LobbyScreen
          config={config}
          pingMs={pingMs ?? 0}
          connected={connected}
          muted={muted}
          quality={quality}
          onCycleQuality={cycleQuality}
          onToggleMute={toggleMute}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onStartVsComputer={handleStartVsComputer}
          errorMsg={errorMsg}
        />
      )}

      {/* In-Room Live 3D Character & Stage Select */}
      {config && roomState && roomState.phase === 'lobby' && mySlot !== null && (
        <CharStageSelect
          config={config}
          fighters={fighters}
          roomState={roomState}
          mySlot={mySlot}
          pingMs={localAiRef.current ? 0 : (pingMs ?? 0)}
          muted={muted}
          onToggleMute={toggleMute}
          onSelectFighter={handleSelectFighter}
          onSelectStage={handleSelectStage}
          onSetAiConfig={handleSetAiConfig}
          onSpotlightChange={(fid, anim, slideDir = 0) => {
            setSpotlightFighterId(fid);
            setSpotlightAnim(anim);
            setSpotlightSlideDir(slideDir);
          }}
          onToggleReady={handleToggleReady}
          onLeaveRoom={handleExitRoom}
        />
      )}

      {/* Active Best-of-3 Combat HUD & Touch Controls */}
      {config && roomState && roomState.phase === 'fighting' && mySlot !== null && (
        <FightHUD
          config={config}
          fighters={fighters}
          roomState={roomState}
          mySlot={mySlot}
          pingMs={localAiRef.current ? 0 : (pingMs ?? 0)}
          muted={muted}
          volume={volume}
          onVolumeChange={handleVolumeChange}
          popups={popups}
          onToggleMute={toggleMute}
          onSwitchFighter={handleSwitchFighter}
          onExitRoom={handleExitRoom}
          onRematch={handleRematch}
          onSendEmote={handleSendEmote}
          emoteWheelOpen={emoteWheelOpen}
          onToggleEmoteWheel={() => setEmoteWheelOpen((v) => !v)}
        />
      )}

      {tabPausedNotice && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full border border-amber-400/70 bg-slate-950/92 px-4 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-200 shadow-lg">
          Online 1v1 stays live while tab is unfocused!
        </div>
      )}

      {/* Hide touch controls cleanly during post-match overlay */}
      {config && roomState && roomState.phase === 'fighting' && mySlot !== null && roomState.roundPhase !== 'match_over' && (
        <TouchControls
          surgeReady={surgeReady}
          specialLabel={config.specialMeterLabel}
          onInputChange={updateInputKey}
        />
      )}

      {/* Branded 3D Asset Preloader */}
      <Preloader
        title={config?.gameTitle || 'VOLT CLASH 3D'}
        collegeName={config?.collegeName || 'SKUCET Anantapur'}
        progress={preloadPct}
        label={preloadLabel}
        visible={!preloaderDone}
      />

      {/* Portrait Mobile Rotate Lock Overlay */}
      <RotateOverlay />
    </div>
  );
}

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === '/dev-admin') {
    return <DevAdminPage />;
  }
  return <GameShell />;
}
