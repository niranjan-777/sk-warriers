import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Music, Square, Zap } from 'lucide-react';
import * as THREE from 'three';
import { FighterAnimState, FighterConfig } from '../types';
import { Fighter3D } from '../game/Fighter3D';
import { INTRO_ANIM_PRESETS } from '../game/introAnims';
import { ActiveBurst, ElectricalVfxLayer } from '../game/vfx';
import { audioEngine } from '../audio/audioEngine';

const PREVIEW_STATES: { id: FighterAnimState; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'dash', label: 'Dash' },
  { id: 'block', label: 'Block' },
  { id: 'light_attack', label: 'Light' },
  { id: 'heavy_attack', label: 'Heavy' },
  { id: 'special', label: '440V Special' },
  { id: 'hit', label: 'Hit' },
  { id: 'ko', label: 'KO' },
  { id: 'victory', label: 'Victory' },
];

export const AdminPreview3D: React.FC<{ fighter: FighterConfig }> = ({ fighter }) => {
  const [pose, setPose] = useState<FighterAnimState>(fighter.introAnimId || 'idle');
  const [bursts, setBursts] = useState<ActiveBurst[]>([]);
  const [songPlaying, setSongPlaying] = useState(false);
  const songTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (songTimerRef.current !== null) window.clearTimeout(songTimerRef.current);
      audioEngine.stopIntroSong();
      audioEngine.stopSpecialSfx();
      audioEngine.stopActiveVoice();
    };
  }, []);

  const handlePrune = useCallback((ids: number[]) => {
    const idSet = new Set(ids);
    setBursts((prev) => prev.filter((b) => !idSet.has(b.id)));
  }, []);

  const triggerSpecialPreview = () => {
    setPose('special');
    audioEngine.ensureUnlocked();
    // playSpecialEffectSfx already triggers playThunderclap() internally
    audioEngine.playSpecialEffectSfx(fighter);
    setBursts((prev) => [
      ...prev.slice(-3),
      {
        id: Date.now(),
        x: 0,
        y: 1.15,
        targetX: 0,
        color: fighter.arcColor,
        heavy: true,
        isKO: false,
        specialEffectId: fighter.specialEffectId || 'lightning_storm',
        age: 0,
        maxAge: 1.45,
      },
    ]);
  };

  const toggleIntroSongPreview = async () => {
    if (songTimerRef.current !== null) {
      window.clearTimeout(songTimerRef.current);
      songTimerRef.current = null;
    }
    if (songPlaying) {
      audioEngine.stopIntroSong();
      setSongPlaying(false);
      return;
    }
    audioEngine.ensureUnlocked();
    setPose(fighter.introAnimId || 'aura_walk');
    setSongPlaying(true);
    const dur = Math.max(2, Math.min(10, fighter.introSongDurationSec ?? 5));
    let started = true;
    if (fighter.introSongUrl) {
      started = await audioEngine.playIntroSong(fighter.introSongUrl, dur, fighter.audioFx);
    } else {
      await audioEngine.playFighterVoice(fighter, 'select');
    }
    if (!started) {
      setSongPlaying(false);
      return;
    }
    songTimerRef.current = window.setTimeout(() => {
      setSongPlaying(false);
      songTimerRef.current = null;
    }, dur * 1000);
  };

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#070f1d] lg:sticky lg:top-20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
        <span className="font-hud text-xs font-bold uppercase tracking-wider text-cyan-300">
          Live 3D Preview — {fighter.name}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleIntroSongPreview}
            className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold uppercase transition ${
              songPlaying
                ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            }`}
          >
            {songPlaying ? <Square className="h-3 w-3" /> : <Music className="h-3 w-3" />}
            {songPlaying ? 'Stop' : `Intro Song (${fighter.introSongDurationSec ?? 5}s)`}
          </button>
          <button
            type="button"
            onClick={triggerSpecialPreview}
            className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-cyan-400 to-amber-400 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-950 hover:brightness-110"
          >
            <Zap className="h-3 w-3" />
            Test Thunder Shot
          </button>
        </div>
      </div>

      <div className="relative h-72 w-full sm:h-80">
        <Canvas
          shadows
          camera={{ position: [2.4, 1.75, 3.6], fov: 38 }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.15,
          }}
        >
          <color attach="background" args={['#091426']} />
          <hemisphereLight args={['#e0f2fe', '#1e293b', 0.95]} />
          <directionalLight position={[4, 7, 5]} intensity={2.1} castShadow />
          <pointLight position={[-3, 2, -2]} intensity={1.8} color={fighter.arcColor} />

          {/* Studio stage floor + glowing ring */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <circleGeometry args={[3.4, 48]} />
            <meshStandardMaterial color="#0f1f36" roughness={0.5} metalness={0.3} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
            <ringGeometry args={[1.05, 1.16, 40]} />
            <meshBasicMaterial color={fighter.arcColor} transparent opacity={0.7} />
          </mesh>
          <gridHelper args={[7, 14, '#1e40af', '#1e293b']} position={[0, 0.01, 0]} />

          <Fighter3D
            config={fighter}
            previewPose={pose}
            positionOverride={[0, 0, 0]}
            facingOverride={1}
            showSpeechBubble={false}
            disableLerp
          />

          <ElectricalVfxLayer
            bursts={bursts}
            onPrune={handlePrune}
            dangerSparkPulse={0}
            stageId="eee_power_lab"
          />

          <OrbitControls target={[0, 0.95, 0]} enablePan={false} minDistance={2} maxDistance={7} />
        </Canvas>
      </div>

      {/* Combat Poses */}
      <div className="space-y-1.5 border-t border-slate-800 bg-slate-950/70 p-2.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Combat Motions
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PREVIEW_STATES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setPose(s.id)}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                pose === s.id
                  ? 'bg-cyan-400 text-slate-950'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* 7 Intro Dances & Aura Walks */}
        <div className="pt-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
          Intro Dances & Aura Walks ({INTRO_ANIM_PRESETS.length})
        </div>
        <div className="flex flex-wrap gap-1.5">
          {INTRO_ANIM_PRESETS.map((anim) => (
            <button
              key={anim.id}
              type="button"
              onClick={() => setPose(anim.id)}
              title={anim.description}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition ${
                pose === anim.id
                  ? 'bg-amber-400 text-slate-950'
                  : 'border border-amber-500/35 bg-amber-950/35 text-amber-200 hover:border-amber-300'
              }`}
            >
              {anim.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
