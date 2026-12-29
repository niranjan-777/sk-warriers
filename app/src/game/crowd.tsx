import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FighterAnimState, FighterConfig } from '../types';
import { QualityLevel } from '../utils/quality';
import { buildStylizedFighterRig, FighterRigHandles, updateRigAnimation } from './fighterRig';
import {
  buildHumanoidRigMap,
  HumanoidRigMap,
  updateHumanoidAnimation,
} from './humanoidAnimator';
import { instantiateCachedModel, loadAndPinModel } from './modelCache';

interface SpectatorCrowdProps {
  fighters: FighterConfig[];
  excitePulse: number;
  qualityLevel: QualityLevel;
}

interface CrowdMember {
  id: string;
  x: number;
  z: number;
  phase: number;
  scale: number;
  anim: FighterAnimState;
  customScene?: THREE.Group;
  rigMap?: HumanoidRigMap | null;
  fallbackRig?: FighterRigHandles;
}

// 6 well-spaced sideline positions positioned cleanly behind the fighting plane
// and framed inside open arch bays (zero pillar clipping!)
const SIDELINE_SLOTS = [
  { x: -5.1, z: -1.92 },
  { x: -2.4, z: -2.02 },
  { x: -0.75, z: -1.88 },
  { x: 0.85, z: -1.88 },
  { x: 2.55, z: -2.02 },
  { x: 5.1, z: -1.92 },
];

/**
 * Replaces ALL stick-figure crowds with 4–6 lightweight cloned instances
 * (4 on LOW, 5 on MEDIUM, 6 on HIGH) of random uploaded 3D fighter avatars
 * cheering & clapping on the sidelines with soft atmospheric depth tint/blur.
 */
export const SpectatorCrowd: React.FC<SpectatorCrowdProps> = ({
  fighters,
  excitePulse,
  qualityLevel,
}) => {
  const [members, setMembers] = useState<CrowdMember[]>([]);
  const timeRef = useRef(0);

  const fightersRef = useRef(fighters);
  fightersRef.current = fighters;

  const fighterSig = useMemo(
    () => fighters.map((f) => `${f.id}:${f.customModelUrl || ''}:${f.outfit.primaryColor}`).join('|'),
    [fighters]
  );

  useEffect(() => {
    let cancelled = false;
    const activeFighters = fightersRef.current;
    if (activeFighters.length === 0) return;

    const customUrls = Array.from(
      new Set(activeFighters.map((f) => f.customModelUrl).filter(Boolean) as string[])
    );
    // Shuffle pick order deterministically per roster load for varied cheering crowd
    const shuffledUrls = [...customUrls].sort(() => Math.random() - 0.5);

    const slots =
      qualityLevel === 'low'
        ? [SIDELINE_SLOTS[0], SIDELINE_SLOTS[1], SIDELINE_SLOTS[4], SIDELINE_SLOTS[5]]
        : qualityLevel === 'medium'
          ? [SIDELINE_SLOTS[0], SIDELINE_SLOTS[1], SIDELINE_SLOTS[2], SIDELINE_SLOTS[4], SIDELINE_SLOTS[5]]
          : SIDELINE_SLOTS;

    const animPool: FighterAnimState[] = [
      'dappu_groove',
      'victory',
      'mass_step_dance',
      'hero_salute',
      'dappu_groove',
      'victory',
    ];
    const outfitColors = ['#0369a1', '#7c2d12', '#4c1d95', '#0f766e', '#991b1b', '#1d4ed8'];
    const createdFallbackRigs: FighterRigHandles[] = [];
    const createdClonedMaterials: THREE.Material[] = [];

    const setup = async () => {
      // Load at most 4–6 unique models (already pinned in modelCache!)
      const urlsToUse = shuffledUrls.slice(0, slots.length);
      const loadedEntries = await Promise.all(
        urlsToUse.map((u) => loadAndPinModel(u).catch(() => null))
      );
      const validEntries = loadedEntries.filter((e): e is NonNullable<typeof e> => Boolean(e));
      if (cancelled) return;

      const built: CrowdMember[] = slots.map((slot, i) => {
        const baseCfg = activeFighters[i % activeFighters.length];
        const entry = validEntries.length > 0 ? validEntries[i % validEntries.length] : null;
        if (entry) {
          const cloned = instantiateCachedModel(entry);
          // Soft depth-of-field separation: disable shadows & softly dim/cool background materials
          // so foreground combatants pop crisply while GPU cost stays ultra-low!
          cloned.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (m.isMesh) {
              m.castShadow = false;
              m.receiveShadow = false;
              if (m.material) {
                const soften = (mat: THREE.Material) => {
                  const copy = mat.clone();
                  createdClonedMaterials.push(copy);
                  if ('color' in copy && (copy as THREE.MeshStandardMaterial).color) {
                    (copy as THREE.MeshStandardMaterial).color.multiplyScalar(0.72);
                  }
                  if ('roughness' in copy) {
                    (copy as THREE.MeshStandardMaterial).roughness = Math.max(
                      0.82,
                      (copy as THREE.MeshStandardMaterial).roughness || 0.85
                    );
                  }
                  copy.transparent = true;
                  copy.opacity = 0.84;
                  return copy;
                };
                m.material = Array.isArray(m.material)
                  ? m.material.map(soften)
                  : soften(m.material);
              }
            }
          });
          const rigMap = buildHumanoidRigMap(cloned);
          return {
            id: `spec_custom_${i}`,
            x: slot.x,
            z: slot.z,
            phase: i * 1.37,
            scale: 0.88,
            anim: animPool[i % animPool.length],
            customScene: cloned,
            rigMap,
          };
        }

        // Sculpted humanoid college student fallback (NO stick figures!)
        const synthetic: FighterConfig = {
          ...baseCfg,
          id: `spec_rig_${i}`,
          outfit: {
            ...baseCfg.outfit,
            primaryColor: outfitColors[i % outfitColors.length],
          },
          weaponId: 'tesla_gauntlets',
        };
        const rig = buildStylizedFighterRig(synthetic);
        createdFallbackRigs.push(rig);
        rig.weapon.rightHandGroup.visible = false;
        rig.weapon.leftHandGroup.visible = false;
        rig.auraRing.visible = false;
        rig.auraRing2.visible = false;
        rig.root.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = false;
            m.receiveShadow = false;
          }
        });

        return {
          id: `spec_rig_${i}`,
          x: slot.x,
          z: slot.z,
          phase: i * 1.25,
          scale: 0.88,
          anim: animPool[i % animPool.length],
          fallbackRig: rig,
        };
      });

      setMembers(built);
    };

    setup();
    return () => {
      cancelled = true;
      for (const mat of createdClonedMaterials) mat.dispose();
      for (const rig of createdFallbackRigs) {
        rig.root.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          if (m.material) {
            if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
            else m.material.dispose();
          }
        });
      }
    };
  }, [fighterSig, qualityLevel]);

  useFrame((_s, delta) => {
    const dt = Math.min(0.05, delta);
    timeRef.current += dt;
    const hypeAge = (Date.now() - excitePulse) / 1000;
    const hyped = hypeAge < 1.8;

    for (const m of members) {
      const anim: FighterAnimState = hyped ? 'victory' : m.anim;
      const t = timeRef.current + m.phase;
      if (m.customScene && m.rigMap) {
        updateHumanoidAnimation(m.rigMap, m.customScene, anim, t, dt);
      } else if (m.fallbackRig) {
        updateRigAnimation(m.fallbackRig, anim, t, dt, false, 0);
      }
    }
  });

  return (
    <group>
      {/* Subtle atmospheric depth veil separating sideline crowd from foreground combatants */}
      <mesh position={[0, 1.8, -1.52]} renderOrder={1}>
        <planeGeometry args={[18, 5]} />
        <meshBasicMaterial color="#071222" transparent opacity={0.14} depthWrite={false} />
      </mesh>
      {members.map((m) => (
        <group
          key={m.id}
          position={[m.x, 0, m.z]}
          scale={[m.scale, m.scale, m.scale]}
          rotation={[0, Math.atan2(-m.x, 2 - m.z), 0]}
        >
          {m.customScene && <primitive object={m.customScene} />}
          {m.fallbackRig && <primitive object={m.fallbackRig.root} />}
        </group>
      ))}
    </group>
  );
};
