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
import { getSocket } from './net/socket';
import {
  AiDifficulty,
  CombatEvent,
  FighterConfig,
  GameConfig,
  PlayerInput,
  RoomStateSnapshot,
  StageId,
} from './types';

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
  const [pingMs, setPingMs] = useState(24);
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [roomState, setRoomState] = useState<RoomStateSnapshot | null>(null);
  const [mySlot, setMySlot] = useState<0 | 1 | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [preloadPct, setPreloadPct] = useState(18);
  const [preloadLabel, setPreloadLabel] = useState('Connecting to SKUCET Arena...');
  const [preloaderDone, setPreloaderDone] = useState(false);

  const [popups, setPopups] = useState<SlangPopup[]>([]);
  const [incomingEvents, setIncomingEvents] = useState<CombatEvent[]>([]);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);

  const inputRef = useRef<PlayerInput>({ ...EMPTY_INPUT });
  const seqRef = useRef(0);
  const seenAudioEventIds = useRef<Set<number>>(new Set());
  const fightersRef = useRef<FighterConfig[]>([]);
  const roomRef = useRef<RoomStateSnapshot | null>(null);
  const mySlotRef = useRef<0 | 1 | null>(null);

  fightersRef.current = fighters;
  roomRef.current = roomState;
  mySlotRef.current = mySlot;

  // Fetch initial bootstrap config & fighters
  useEffect(() => {
    fetch('/api/bootstrap')
      .then((r) => r.json())
      .then(async (data: { config: GameConfig; fighters: FighterConfig[] }) => {
        setConfig(data.config);
        setFighters(data.fighters);
        setPreloadPct(55);
        setPreloadLabel('Caching fighters & audio clips...');
        // Preload any custom audio clips
        const urls = data.fighters.flatMap((f) =>
          Object.values(f.voices || {})
            .map((v) => v?.audioUrl)
            .filter(Boolean)
        ) as string[];
        await Promise.allSettled(urls.slice(0, 12).map((u) => audioEngine.preloadClip(u)));
        setPreloadPct(88);
        setPreloadLabel('Warming WebGL shaders...');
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
      const t = window.setTimeout(() => setPreloaderDone(true), 420);
      return () => window.clearTimeout(t);
    }
  }, [config, fighters.length, sceneReady]);

  // Process combat events for sound effects, bass-boosted voices, and slang popups
  const handleEvents = useCallback((events: CombatEvent[], state: RoomStateSnapshot) => {
    if (!events || events.length === 0) return;
    setIncomingEvents(events);

    const newPopups: SlangPopup[] = [];
    for (const evt of events) {
      if (seenAudioEventIds.current.has(evt.id)) continue;
      seenAudioEventIds.current.add(evt.id);
      if (seenAudioEventIds.current.size > 200) {
        seenAudioEventIds.current = new Set(Array.from(seenAudioEventIds.current).slice(-60));
      }

      const attacker =
        evt.attackerSlot !== undefined ? state.players[evt.attackerSlot] : undefined;
      const attackerCfg = attacker
        ? fightersRef.current.find((f) => f.id === attacker.fighterId)
        : undefined;

      if (evt.type === 'hit' || evt.type === 'counter_shock') {
        audioEngine.playHit(Boolean(evt.heavy));
        if (evt.heavy && Math.random() < 0.55) {
          audioEngine.playFighterVoice(attackerCfg, 'attack');
        }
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
        audioEngine.playSpecialEffectSfx(attackerCfg);
        audioEngine.playFighterVoice(attackerCfg, 'special');
        if (evt.text) {
          newPopups.push({ id: evt.id, text: evt.text, color: evt.color || '#facc15' });
        }
      } else if (evt.type === 'round_intro') {
        const myP = mySlotRef.current !== null ? state.players[mySlotRef.current] : state.players[0];
        const myCfg = myP ? fightersRef.current.find((f) => f.id === myP.fighterId) : undefined;
        audioEngine.playFighterVoice(myCfg, 'intro');
      } else if (evt.type === 'ko') {
        audioEngine.playKO();
        audioEngine.playFighterVoice(attackerCfg, 'ko');
      } else if (evt.type === 'emote' && evt.text) {
        audioEngine.speakFallback(evt.text, attackerCfg?.gender || 'male', attackerCfg?.voicePitch);
      }
    }

    if (newPopups.length > 0) {
      setPopups((prev) => [...prev.slice(-3), ...newPopups]);
      window.setTimeout(() => {
        const dropIds = new Set(newPopups.map((p) => p.id));
        setPopups((prev) => prev.filter((p) => !dropIds.has(p.id)));
      }, 1400);
    }
  }, []);

  // Socket.io connection, live hot-reload CMS updates & ping monitor
  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onConfigUpdated = (payload: { config: GameConfig; fighters: FighterConfig[] }) => {
      if (payload?.config) setConfig(payload.config);
      if (payload?.fighters) setFighters(payload.fighters);
    };
    const onRoomState = (snap: RoomStateSnapshot) => {
      setRoomState(snap);
      if (snap.events?.length) {
        handleEvents(snap.events, snap);
      }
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
    }, 2500);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('config:updated', onConfigUpdated);
      socket.off('room:state', onRoomState);
      window.clearInterval(pingTimer);
    };
  }, [handleEvents]);

  // Send player inputs reliably during active fight
  const sendInput = useCallback(() => {
    const socket = getSocket();
    if (!socket.connected || roomRef.current?.phase !== 'fighting') return;
    seqRef.current += 1;
    socket.emit('room:input', {
      seq: seqRef.current,
      input: inputRef.current,
    });
    // Reset edge triggers immediately after transmitting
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

  // Periodic movement sync while keys held
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (roomRef.current?.phase === 'fighting') {
        const { left, right, block } = inputRef.current;
        if (left || right || block) sendInput();
      }
    }, 45);
    return () => window.clearInterval(interval);
  }, [sendInput]);

  // Desktop keyboard controls (WASD / Arrows + J/K/L + Shift + E emote wheel)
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

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [updateInputKey]);

  const toggleMute = () => {
    audioEngine.ensureUnlocked();
    const next = !muted;
    setMuted(next);
    audioEngine.setMuted(next);
  };

  const handleCreateRoom = (nickname: string) => {
    setErrorMsg(null);
    audioEngine.ensureUnlocked();
    audioEngine.startBgm();
    getSocket().emit(
      'room:create',
      { nickname, fighterId: fighters[0]?.id },
      (res: { ok?: boolean; slot?: 0 | 1; state?: RoomStateSnapshot; error?: string }) => {
        if (!res?.ok || !res.state) {
          setErrorMsg(res?.error || 'Could not create room.');
          return;
        }
        setMySlot(res.slot ?? 0);
        setRoomState(res.state);
      }
    );
  };

  const handleStartVsComputer = (nickname: string) => {
    setErrorMsg(null);
    audioEngine.ensureUnlocked();
    audioEngine.startBgm();
    getSocket().emit(
      'room:create_ai',
      { nickname, difficulty: 'medium', fighterId: fighters[0]?.id },
      (res: { ok?: boolean; slot?: 0 | 1; state?: RoomStateSnapshot; error?: string }) => {
        if (!res?.ok || !res.state) {
          setErrorMsg(res?.error || 'Could not start VS Computer mode.');
          return;
        }
        setMySlot(res.slot ?? 0);
        setRoomState(res.state);
      }
    );
  };

  const handleSetAiConfig = (opts: { difficulty?: AiDifficulty; aiFighterId?: string }) => {
    getSocket().emit('room:ai_config', opts);
  };

  const handleJoinRoom = (roomCode: string, nickname: string) => {
    setErrorMsg(null);
    audioEngine.ensureUnlocked();
    audioEngine.startBgm();
    getSocket().emit(
      'room:join',
      { roomCode, nickname },
      (res: { ok?: boolean; slot?: 0 | 1; state?: RoomStateSnapshot; error?: string }) => {
        if (!res?.ok || !res.state) {
          setErrorMsg(res?.error || 'Could not join room.');
          return;
        }
        setMySlot(res.slot ?? 1);
        setRoomState(res.state);
      }
    );
  };

  const handleSelectFighter = (fighterId: string) => {
    audioEngine.ensureUnlocked();
    getSocket().emit('room:select_fighter', { fighterId });
    const f = fighters.find((x) => x.id === fighterId);
    audioEngine.playFighterVoice(f, 'select');
  };

  const handleSelectStage = (stageId: StageId) => {
    getSocket().emit('room:select_stage', { stageId });
  };

  const handleToggleReady = (ready: boolean) => {
    audioEngine.ensureUnlocked();
    getSocket().emit('room:ready', { ready });
  };

  const handleSwitchFighter = () => {
    setEmoteWheelOpen(false);
    getSocket().emit('room:switch_fighter');
  };

  const handleExitRoom = () => {
    setEmoteWheelOpen(false);
    getSocket().emit('room:leave');
    setRoomState(null);
    setMySlot(null);
  };

  const handleSendEmote = (text: string) => {
    getSocket().emit('room:emote', { text });
  };

  const myPlayer = roomState && mySlot !== null ? roomState.players[mySlot] : null;
  const surgeReady = Boolean(myPlayer && myPlayer.surge >= myPlayer.maxSurge);

  return (
    <div className="relative h-[100dvh] w-[100dvw] overflow-hidden bg-[#050b14]">
      {/* Live 3D WebGL Arena always rendered underneath for instant transitions */}
      {config && fighters.length > 0 && (
        <ArenaCanvas
          config={config}
          fighters={fighters}
          roomState={roomState}
          mySlot={mySlot}
          lobbyShowcase={!roomState || roomState.phase === 'lobby'}
          stageIdOverride={roomState?.stageId}
          incomingEvents={incomingEvents}
          onSceneReady={() => setSceneReady(true)}
        />
      )}

      {/* Lobby Screen (No Room Joined) */}
      {config && !roomState && (
        <LobbyScreen
          config={config}
          pingMs={pingMs}
          connected={connected}
          muted={muted}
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
          pingMs={pingMs}
          muted={muted}
          onToggleMute={toggleMute}
          onSelectFighter={handleSelectFighter}
          onSelectStage={handleSelectStage}
          onSetAiConfig={handleSetAiConfig}
          onToggleReady={handleToggleReady}
          onLeaveRoom={handleExitRoom}
        />
      )}

      {/* Active Endless 1v1 Combat HUD & Safe-Area Touch Controls */}
      {config && roomState && roomState.phase === 'fighting' && mySlot !== null && (
        <>
          <FightHUD
            config={config}
            fighters={fighters}
            roomState={roomState}
            mySlot={mySlot}
            pingMs={pingMs}
            muted={muted}
            popups={popups}
            onToggleMute={toggleMute}
            onSwitchFighter={handleSwitchFighter}
            onExitRoom={handleExitRoom}
            onSendEmote={handleSendEmote}
            emoteWheelOpen={emoteWheelOpen}
            onToggleEmoteWheel={() => setEmoteWheelOpen((v) => !v)}
          />
          <TouchControls
            surgeReady={surgeReady}
            specialLabel={config.specialMeterLabel}
            onInputChange={updateInputKey}
          />
        </>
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
