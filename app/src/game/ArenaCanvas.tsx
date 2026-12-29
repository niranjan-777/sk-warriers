import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CombatEvent, FighterConfig, GameConfig, RoomStateSnapshot, StageId } from '../types';
import { QualityPreset } from '../utils/quality';
import { ArenaEnvironment } from './arenas';
import { SpectatorCrowd } from './crowd';
import { Fighter3D } from './Fighter3D';
import { FightCamera } from './FightCamera';
import { ActiveBurst, ElectricalVfxLayer } from './vfx';

/** Updates renderer pixelRatio & shadows dynamically WITHOUT destroying the WebGL context or models! */
const QualityApplier: React.FC<{ quality: QualityPreset }> = ({ quality }) => {
  const { gl } = useThree();
  useEffect(() => {
    const targetDpr = Math.min(window.devicePixelRatio || 1, quality.dpr[1]);
    gl.setPixelRatio(targetDpr);
    gl.shadowMap.enabled = quality.shadows;
  }, [gl, quality.dpr, quality.shadows]);
  return null;
};

/** Monitors live frame times and auto-downgrades quality if FPS drops below 38 for ~2.5s */
const FpsAutoScaler: React.FC<{ active: boolean; onDowngrade?: () => void }> = ({
  active,
  onDowngrade,
}) => {
  const accRef = useRef({ frames: 0, elapsed: 0, badStrikes: 0 });
  useFrame((_s, delta) => {
    if (!active || !onDowngrade) return;
    const d = Math.min(0.25, delta);
    accRef.current.frames += 1;
    accRef.current.elapsed += d;
    if (accRef.current.elapsed >= 2.5) {
      const fps = accRef.current.frames / accRef.current.elapsed;
      accRef.current.frames = 0;
      accRef.current.elapsed = 0;
      if (fps < 38) {
        accRef.current.badStrikes += 1;
        if (accRef.current.badStrikes >= 1) {
          accRef.current.badStrikes = 0;
          onDowngrade();
        }
      } else {
        accRef.current.badStrikes = 0;
      }
    }
  });
  return null;
};

interface ArenaCanvasProps {
  config: GameConfig;
  fighters: FighterConfig[];
  roomState: RoomStateSnapshot | null;
  roomStateRef: React.MutableRefObject<RoomStateSnapshot | null>;
  mySlot: 0 | 1 | null;
  quality: QualityPreset;
  stageIdOverride?: StageId;
  lobbyShowcase?: boolean;
  spotlightHero?: boolean;
  spotlightFighterId?: string;
  spotlightAnim?: import('../types').FighterAnimState;
  spotlightSlideDir?: -1 | 0 | 1;
  onSceneReady?: () => void;
  onImpactFlash?: (heavy: boolean) => void;
  onAutoDowngrade?: () => void;
  sessionNonce?: number;
  incomingEvents?: CombatEvent[];
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  config,
  fighters,
  roomState,
  roomStateRef,
  mySlot,
  quality,
  stageIdOverride,
  lobbyShowcase = false,
  spotlightHero = false,
  spotlightFighterId,
  spotlightAnim,
  spotlightSlideDir = 0,
  onSceneReady,
  onImpactFlash,
  onAutoDowngrade,
  sessionNonce = 0,
  incomingEvents = [],
}) => {
  const shakeRef = useRef(0);
  const tiltRef = useRef(0);
  const specialFocusRef = useRef(0);
  const [bursts, setBursts] = useState<ActiveBurst[]>([]);
  const [dangerPulse, setDangerPulse] = useState(0);
  const seenEvents = useRef<Set<number>>(new Set());

  useEffect(() => {
    seenEvents.current.clear();
    setBursts([]);
    setDangerPulse(0);
  }, [sessionNonce]);

  const mirrorX = !lobbyShowcase && !spotlightHero && mySlot === 1;
  const xSign = mirrorX ? -1 : 1;

  useEffect(() => {
    const newBursts: ActiveBurst[] = [];
    for (const evt of incomingEvents) {
      if (seenEvents.current.has(evt.id)) continue;
      seenEvents.current.add(evt.id);
      if (seenEvents.current.size > 160) {
        seenEvents.current = new Set(Array.from(seenEvents.current).slice(-50));
      }

      if (evt.type === 'round_intro' && evt.isMatchStart) {
        // Side-by-side match-start electrical power-up spark bursts on BOTH fighters!
        const p0Color = fighters.find((f) => f.id === roomStateRef.current?.players[0]?.fighterId)?.arcColor || '#22d3ee';
        const p1Color = fighters.find((f) => f.id === roomStateRef.current?.players[1]?.fighterId)?.arcColor || '#facc15';
        const px0 = (roomStateRef.current?.players[0]?.x ?? -2.15) * xSign;
        const px1 = (roomStateRef.current?.players[1]?.x ?? 2.15) * xSign;
        newBursts.push(
          { id: evt.id * 10 + 1, x: px0, y: 1.05, color: p0Color, heavy: true, age: 0, maxAge: 0.75 },
          { id: evt.id * 10 + 2, x: px1, y: 1.05, color: p1Color, heavy: true, age: 0, maxAge: 0.75 }
        );
        shakeRef.current = Math.max(shakeRef.current, 0.55);
      } else if (evt.type === 'hit' || evt.type === 'counter_shock') {
        shakeRef.current = Math.max(shakeRef.current, evt.heavy ? 1.15 : 0.48);
        if (evt.heavy) {
          tiltRef.current = (evt.attackerSlot === 0 ? 1 : -1) * xSign * 0.048;
          setDangerPulse(Date.now());
          onImpactFlash?.(true);
        } else {
          onImpactFlash?.(false);
        }
        newBursts.push({
          id: evt.id,
          x: evt.x * xSign,
          y: evt.y,
          color: evt.color || '#22d3ee',
          heavy: Boolean(evt.heavy),
          age: 0,
          maxAge: evt.heavy ? 0.56 : 0.34,
        });
      } else if (evt.type === 'block') {
        shakeRef.current = Math.max(shakeRef.current, 0.28);
        newBursts.push({
          id: evt.id,
          x: evt.x * xSign,
          y: evt.y,
          color: '#fde047',
          heavy: false,
          age: 0,
          maxAge: 0.28,
        });
      } else if (evt.type === 'dash' || evt.type === 'special_start') {
        newBursts.push({
          id: evt.id,
          x: evt.x * xSign,
          y: evt.y,
          targetX: evt.targetX !== undefined ? evt.targetX * xSign : undefined,
          color: evt.color || '#22d3ee',
          heavy: evt.type === 'special_start',
          specialEffectId: evt.type === 'special_start' ? evt.specialEffectId : undefined,
          age: 0,
          maxAge: evt.type === 'special_start' ? 1.15 : 0.26,
        });
        if (evt.type === 'special_start') {
          shakeRef.current = 1.6;
          specialFocusRef.current = 1.15;
          setDangerPulse(Date.now());
          onImpactFlash?.(true);
        }
      } else if (evt.type === 'ko') {
        shakeRef.current = 1.9;
        tiltRef.current = 0.065 * xSign;
        setDangerPulse(Date.now());
        onImpactFlash?.(true);
        newBursts.push({
          id: evt.id,
          x: evt.x * xSign,
          y: evt.y,
          color: evt.color || '#22d3ee',
          heavy: true,
          isKO: true,
          specialEffectId: evt.specialEffectId,
          age: 0,
          maxAge: 1.45,
        });
      }
    }

    if (newBursts.length > 0) {
      const cap = quality.level === 'low' ? 6 : 12;
      setBursts((prev) => [...prev.slice(-cap), ...newBursts]);
    }
  }, [incomingEvents, onImpactFlash, quality.level, xSign, fighters, roomStateRef]);

  useEffect(() => {
    if (!dangerPulse) return;
    const t = window.setTimeout(() => setDangerPulse(0), 600);
    return () => window.clearTimeout(t);
  }, [dangerPulse]);

  const handlePrune = useCallback((ids: number[]) => {
    const idSet = new Set(ids);
    setBursts((prev) => prev.filter((b) => !idSet.has(b.id)));
  }, []);

  const stageId: StageId = stageIdOverride ?? roomState?.stageId ?? 'academic_corridor';
  const blackout = roomState?.blackout ?? 0;

  const p0 = roomState?.players[0] ?? null;
  const p1 = roomState?.players[1] ?? null;

  const f0 = useMemo(
    () => fighters.find((f) => f.id === p0?.fighterId) || fighters[0],
    [fighters, p0?.fighterId]
  );
  const f1 = useMemo(
    () =>
      fighters.find((f) => f.id === p1?.fighterId) ||
      fighters.find((f) => f.id !== f0?.id) ||
      fighters[1] ||
      fighters[0],
    [fighters, p1?.fighterId, f0?.id]
  );

  const koFocusSlot =
    roomState?.roundPhase === 'ko_slowmo' && roomState.winnerSlot !== null
      ? ((1 - roomState.winnerSlot) as 0 | 1)
      : null;

  const heroFighter = useMemo(
    () => fighters.find((f) => f.id === spotlightFighterId) || f0 || fighters[0],
    [fighters, spotlightFighterId, f0]
  );

  return (
    <Canvas
      shadows={quality.shadows}
      dpr={quality.dpr}
      camera={{ position: [0, 1.45, 5.4], fov: 40, near: 0.1, far: 80 }}
      gl={{
        antialias: quality.level !== 'low',
        powerPreference: quality.level === 'low' ? 'default' : 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
        });
        if (onSceneReady) onSceneReady();
      }}
      className="h-full w-full"
    >
      <QualityApplier quality={quality} />
      <ArenaEnvironment
        stageId={stageId}
        collegeName={config.collegeName}
        blackout={blackout}
        heavyPulse={dangerPulse}
        shadowMapSize={quality.shadowMapSize}
        dustCount={quality.dustCount}
      />

      {/* Cloned real 3D student avatar cheering crowd (4-6 instances, ZERO stick figures!) */}
      {!spotlightHero && (
        <SpectatorCrowd
          fighters={fighters}
          excitePulse={dangerPulse}
          qualityLevel={quality.level}
        />
      )}

      {/* Dramatic 3D Spotlight Pedestal inside Swipeable Character Select Lobby */}
      {spotlightHero && heroFighter && (
        <group position={[-1.0, 0, 0]}>
          <spotLight
            position={[0.8, 5.2, 2.6]}
            angle={0.48}
            penumbra={0.65}
            intensity={8.5}
            color="#ffffff"
          />
          <pointLight position={[-1.8, 1.8, -1.6]} intensity={3.2} color={heroFighter.arcColor} />
          <mesh position={[0, 0.08, 0]} receiveShadow>
            <cylinderGeometry args={[1.15, 1.32, 0.16, 36]} />
            <meshStandardMaterial color="#0f172a" metalness={0.78} roughness={0.28} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.165, 0]}>
            <ringGeometry args={[1.0, 1.12, 36]} />
            <meshBasicMaterial color={heroFighter.arcColor} />
          </mesh>
        </group>
      )}

      <FightCamera
        roomStateRef={roomStateRef}
        p0x={p0?.x ?? -2.15}
        p0y={p0?.y ?? 0}
        p1x={p1?.x ?? 2.15}
        p1y={p1?.y ?? 0}
        mirrorX={mirrorX}
        shakeRef={shakeRef}
        tiltRef={tiltRef}
        specialFocusRef={specialFocusRef}
        koFocusSlot={koFocusSlot}
        lobbyShowcase={lobbyShowcase && !spotlightHero}
        spotlightHero={spotlightHero}
      />

      {/* Spotlight Hero Fighter sliding onto pedestal inside Character Select */}
      {spotlightHero && heroFighter && (
        <Fighter3D
          key={`hero-${heroFighter.id}`}
          config={heroFighter}
          positionOverride={[-1.0, 0.16, 0]}
          facingOverride={1}
          slideInDir={spotlightSlideDir}
          previewPose={spotlightAnim || heroFighter.introAnimId || 'aura_walk'}
          showSpeechBubble={false}
          allowCustomModel={true}
        />
      )}

      {/* Fighter 1 (slot-keyed permanently — never remounts when quality changes!) */}
      {!spotlightHero && f0 && (lobbyShowcase || p0) && (
        <Fighter3D
          key={`slot0-${f0.id}`}
          config={f0}
          runtime={p0}
          roomStateRef={roomStateRef}
          slot={0}
          positionOverride={[-1.55, 0, 0]}
          facingOverride={1}
          mirrorX={mirrorX}
          previewPose={lobbyShowcase ? 'idle' : undefined}
          isSelf={!lobbyShowcase && mySlot === 0}
          allowCustomModel={true}
        />
      )}

      {/* Fighter 2 (slot-keyed permanently — never remounts when quality changes!) */}
      {!spotlightHero && f1 && (lobbyShowcase || p1) && (
        <Fighter3D
          key={`slot1-${f1.id}`}
          config={f1}
          runtime={p1}
          roomStateRef={roomStateRef}
          slot={1}
          positionOverride={[1.55, 0, 0]}
          facingOverride={-1}
          mirrorX={mirrorX}
          previewPose={lobbyShowcase ? 'idle' : undefined}
          isSelf={!lobbyShowcase && mySlot === 1}
          allowCustomModel={true}
        />
      )}

      <FpsAutoScaler
        active={quality.level !== 'low' && !lobbyShowcase}
        onDowngrade={onAutoDowngrade}
      />

      <ElectricalVfxLayer
        bursts={bursts}
        onPrune={handlePrune}
        dangerSparkPulse={dangerPulse}
        stageId={stageId}
        sparkMultiplier={quality.sparkMultiplier}
      />
    </Canvas>
  );
};
