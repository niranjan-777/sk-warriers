import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { CombatEvent, FighterConfig, GameConfig, RoomStateSnapshot, StageId } from '../types';
import { ArenaEnvironment } from './arenas';
import { Fighter3D } from './Fighter3D';
import { FightCamera } from './FightCamera';
import { ActiveBurst, ElectricalVfxLayer } from './vfx';

interface ArenaCanvasProps {
  config: GameConfig;
  fighters: FighterConfig[];
  roomState: RoomStateSnapshot | null;
  mySlot: 0 | 1 | null;
  stageIdOverride?: StageId;
  lobbyShowcase?: boolean;
  onSceneReady?: () => void;
  incomingEvents?: CombatEvent[];
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  config,
  fighters,
  roomState,
  mySlot,
  stageIdOverride,
  lobbyShowcase = false,
  onSceneReady,
  incomingEvents = [],
}) => {
  const shakeRef = useRef(0);
  const tiltRef = useRef(0);
  const [bursts, setBursts] = useState<ActiveBurst[]>([]);
  const [dangerPulse, setDangerPulse] = useState(0);
  const seenEvents = useRef<Set<number>>(new Set());

  // Process combat events into 3D electrical VFX bursts, camera shake, tilt, and danger sparks
  useEffect(() => {
    const newBursts: ActiveBurst[] = [];
    for (const evt of incomingEvents) {
      if (seenEvents.current.has(evt.id)) continue;
      seenEvents.current.add(evt.id);
      if (seenEvents.current.size > 200) {
        seenEvents.current = new Set(Array.from(seenEvents.current).slice(-60));
      }

      if (evt.type === 'hit' || evt.type === 'counter_shock') {
        shakeRef.current = Math.max(shakeRef.current, evt.heavy ? 1.15 : 0.45);
        if (evt.heavy) {
          tiltRef.current = (evt.attackerSlot === 0 ? 1 : -1) * 0.048;
          setDangerPulse(Date.now());
        }
        newBursts.push({
          id: evt.id,
          x: evt.x,
          y: evt.y,
          color: evt.color || '#22d3ee',
          heavy: Boolean(evt.heavy),
          age: 0,
          maxAge: evt.heavy ? 0.56 : 0.34,
        });
      } else if (evt.type === 'block') {
        shakeRef.current = Math.max(shakeRef.current, 0.25);
        newBursts.push({
          id: evt.id,
          x: evt.x,
          y: evt.y,
          color: '#fde047',
          heavy: false,
          age: 0,
          maxAge: 0.28,
        });
      } else if (evt.type === 'dash' || evt.type === 'special_start') {
        newBursts.push({
          id: evt.id,
          x: evt.x,
          y: evt.y,
          targetX: evt.targetX,
          color: evt.color || '#22d3ee',
          heavy: evt.type === 'special_start',
          specialEffectId: evt.type === 'special_start' ? evt.specialEffectId : undefined,
          age: 0,
          maxAge: evt.type === 'special_start' ? 1.15 : 0.26,
        });
        if (evt.type === 'special_start') {
          shakeRef.current = 1.45;
          setDangerPulse(Date.now());
        }
      } else if (evt.type === 'ko') {
        shakeRef.current = 1.9;
        tiltRef.current = 0.065;
        setDangerPulse(Date.now());
        newBursts.push({
          id: evt.id,
          x: evt.x,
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
      setBursts((prev) => [...prev.slice(-14), ...newBursts]);
    }
  }, [incomingEvents]);

  useEffect(() => {
    if (!dangerPulse) return;
    const t = window.setTimeout(() => setDangerPulse(0), 550);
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
    () => fighters.find((f) => f.id === p1?.fighterId) || fighters[1] || fighters[0],
    [fighters, p1?.fighterId]
  );

  const koFocusSlot =
    roomState?.roundPhase === 'ko_slowmo' && roomState.winnerSlot !== null
      ? ((1 - roomState.winnerSlot) as 0 | 1)
      : null;

  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [0, 2.35, 9.5], fov: 42, near: 0.1, far: 90 }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.08,
      }}
      onCreated={() => {
        if (onSceneReady) onSceneReady();
      }}
      className="h-full w-full"
    >
      <ArenaEnvironment
        stageId={stageId}
        collegeName={config.collegeName}
        blackout={blackout}
        heavyPulse={dangerPulse}
      />

      <FightCamera
        p0x={p0?.x ?? -2.7}
        p0y={p0?.y ?? 0}
        p1x={p1?.x ?? 2.7}
        p1y={p1?.y ?? 0}
        shakeRef={shakeRef}
        tiltRef={tiltRef}
        koFocusSlot={koFocusSlot}
        lobbyShowcase={lobbyShowcase}
      />

      {/* Fighter 1 */}
      {f0 && (lobbyShowcase || p0) && (
        <Fighter3D
          config={f0}
          runtime={p0}
          positionOverride={[-2.4, 0, 0]}
          facingOverride={1}
          previewPose={lobbyShowcase ? 'idle' : undefined}
          isSelf={!lobbyShowcase && mySlot === 0}
        />
      )}

      {/* Fighter 2 */}
      {f1 && (lobbyShowcase || p1) && (
        <Fighter3D
          config={f1}
          runtime={p1}
          positionOverride={[2.4, 0, 0]}
          facingOverride={-1}
          previewPose={lobbyShowcase ? 'idle' : undefined}
          isSelf={!lobbyShowcase && mySlot === 1}
        />
      )}

      <ElectricalVfxLayer
        bursts={bursts}
        onPrune={handlePrune}
        dangerSparkPulse={dangerPulse}
        stageId={stageId}
      />
    </Canvas>
  );
};
