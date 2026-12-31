import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CombatEvent, FighterConfig, GameConfig, RoomStateSnapshot, StageId } from '../types';
import { QualityPreset } from '../utils/quality';
import { ArenaEnvironment } from './arenas';
import { SpectatorCrowd } from './crowd';
import { Fighter3D } from './Fighter3D';
import { FightCamera } from './FightCamera';
import { GpuBurstRequest, GpuParticleSystem } from './gpuParticles';
import {
  FloorPlanarReflector,
  PostProcessingStack,
  SceneIBL,
  VolumetricLightShafts,
} from './renderingPipeline';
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
  const gpuSeqRef = useRef(1);
  const [bursts, setBursts] = useState<ActiveBurst[]>([]);
  const [gpuRequests, setGpuRequests] = useState<GpuBurstRequest[]>([]);
  const [dangerPulse, setDangerPulse] = useState(0);
  const seenEvents = useRef<Set<number>>(new Set());

  useEffect(() => {
    seenEvents.current.clear();
    setBursts([]);
    setGpuRequests([]);
    setDangerPulse(0);
  }, [sessionNonce]);

  const mirrorX = !lobbyShowcase && !spotlightHero && mySlot === 1;
  const xSign = mirrorX ? -1 : 1;

  useEffect(() => {
    const newBursts: ActiveBurst[] = [];
    const newGpu: GpuBurstRequest[] = [];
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
        newGpu.push(
          { seq: gpuSeqRef.current++, x: px0, y: 1.05, color: p0Color, count: 44, speed: 4.5, size: 0.24, life: 0.85, gravity: 4.2 },
          { seq: gpuSeqRef.current++, x: px1, y: 1.05, color: p1Color, count: 44, speed: 4.5, size: 0.24, life: 0.85, gravity: 4.2 }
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
        newGpu.push({
          seq: gpuSeqRef.current++,
          x: evt.x * xSign,
          y: evt.y,
          color: evt.color || '#22d3ee',
          count: evt.heavy ? 48 : 22,
          speed: evt.heavy ? 6.5 : 4.2,
          size: evt.heavy ? 0.26 : 0.18,
          life: evt.heavy ? 0.65 : 0.42,
          gravity: 8.5,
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
        newGpu.push({
          seq: gpuSeqRef.current++,
          x: evt.x * xSign,
          y: evt.y,
          color: '#fde047',
          count: 18,
          speed: 3.8,
          size: 0.17,
          life: 0.36,
          gravity: 7.5,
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
        newGpu.push({
          seq: gpuSeqRef.current++,
          x: evt.x * xSign,
          y: evt.type === 'dash' ? 0.18 : evt.y,
          color: evt.type === 'dash' ? '#e2e8f0' : evt.color || '#22d3ee',
          count: evt.type === 'special_start' ? 78 : 16,
          speed: evt.type === 'special_start' ? 8.2 : 2.8,
          size: evt.type === 'special_start' ? 0.32 : 0.2,
          life: evt.type === 'special_start' ? 1.1 : 0.45,
          gravity: evt.type === 'dash' ? -1.5 : 6.5,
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
        newGpu.push({
          seq: gpuSeqRef.current++,
          x: evt.x * xSign,
          y: evt.y,
          color: evt.color || '#22d3ee',
          count: 110,
          speed: 9.2,
          size: 0.34,
          life: 1.35,
          gravity: 7.2,
        });
      }
    }

    if (newBursts.length > 0) {
      const cap = quality.level === 'low' ? 6 : 12;
      setBursts((prev) => [...prev.slice(-cap), ...newBursts]);
    }
    if (newGpu.length > 0) {
      setGpuRequests((prev) => [...prev.slice(-16), ...newGpu]);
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
        toneMappingExposure: 0.98,
      }}
      onCreated={({ gl }) => {
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
        });
        if (onSceneReady) onSceneReady();
      }}
      className="h-full w-full"
    >
      <QualityApplier quality={quality} />
      {/* Procedural HDR Image-Based Lighting (IBL) — zero download, offline-safe */}
      <SceneIBL stageId={stageId} enabled={quality.ibl} blackout={blackout} />
      {/* Floor-Only Planar Reflections on polished Academic Corridor & EEE Lab floors (HIGH tier) */}
      <FloorPlanarReflector
        enabled={quality.planarReflections && !spotlightHero}
        stageId={stageId}
        blackout={blackout}
      />
      <ArenaEnvironment
        stageId={stageId}
        collegeName={config.collegeName}
        blackout={blackout}
        heavyPulse={dangerPulse}
        shadowMapSize={quality.shadowMapSize}
        dustCount={quality.dustCount}
        normalAlphaMaps={quality.normalAlphaMaps}
        clearcoat={quality.clearcoat}
        planarReflections={quality.planarReflections && !spotlightHero}
      />
      {/* Volumetric God-Ray Light Shafts (HIGH tier) */}
      <VolumetricLightShafts
        enabled={quality.volumetricLight}
        stageId={stageId}
        blackout={blackout}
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
          clearcoatEnabled={quality.clearcoat}
          normalMapsEnabled={quality.normalAlphaMaps}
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
          clearcoatEnabled={quality.clearcoat}
          normalMapsEnabled={quality.normalAlphaMaps}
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
          clearcoatEnabled={quality.clearcoat}
          normalMapsEnabled={quality.normalAlphaMaps}
        />
      )}

      <FpsAutoScaler
        active={quality.level !== 'low' && !lobbyShowcase}
        onDowngrade={onAutoDowngrade}
      />

      {/* GPU-Accelerated ShaderMaterial Particle Emitters */}
      {quality.gpuParticles && (
        <GpuParticleSystem
          requests={gpuRequests}
          sparkMultiplier={quality.sparkMultiplier}
        />
      )}

      <ElectricalVfxLayer
        bursts={bursts}
        onPrune={handlePrune}
        dangerSparkPulse={dangerPulse}
        stageId={stageId}
        sparkMultiplier={quality.sparkMultiplier}
        useGpuParticles={quality.gpuParticles}
      />

      {/* Post-Processing Composer: HalfFloatType HDR Bloom (HIGH/MED) + Velocity Motion Blur (HIGH) */}
      <PostProcessingStack
        bloomEnabled={quality.bloom}
        bloomStrength={quality.bloomStrength}
        bloomThreshold={quality.bloomThreshold}
        bloomRadius={quality.bloomRadius}
        motionBlurEnabled={quality.motionBlur}
        shakeRef={shakeRef}
        specialFocusRef={specialFocusRef}
      />
    </Canvas>
  );
};
