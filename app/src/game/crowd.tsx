import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FighterAnimState, FighterConfig } from '../types';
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
  isLowQuality: boolean;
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

// Positioned cleanly in front of the corridor colonnade plinths (plinth ends at z = -2.33)
// and centered inside the wide open arch bays (between pillars at x = ±3.2, ±6.4, 0).
const SIDELINE_SLOTS = [
  { x: -4.8, z: -1.72 },
  { x: -1.65, z: -1.78 },
  { x: 0.0, z: -1.68 },
  { x: 1.65, z: -1.78 },
  { x: 4.8, z: -1.72 },
];

/**
 * Replaces ALL stick-figure/primitive background NPCs with 4–5 lightweight
 * cloned instances of the developer's random uploaded 3D student avatars
 * (falling back cleanly to sculpted humanoid student rigs dressed in varied
 * campus outfits if a fighter has no custom upload yet!).
 * Softly scaled & toned behind the fighters so foreground combatants stay sharp.
 */
export const SpectatorCrowd: React.FC<SpectatorCrowdProps> = ({
  fighters,
  excitePulse,
  isLowQuality,
}) => {
  const [members, setMembers] = useState<CrowdMember[]>([]);
  const timeRef = useRef(0);

  const fightersRef = useRef(fighters);
  fightersRef.current = fighters;

  // Stable signature so array reference churn never flickers or re-clones the crowd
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
    const count = isLowQuality ? 4 : 5;
    const slots =
      count === 4
        ? [SIDELINE_SLOTS[0], SIDELINE_SLOTS[1], SIDELINE_SLOTS[3], SIDELINE_SLOTS[4]]
        : SIDELINE_SLOTS;
    const animPool: FighterAnimState[] = [
      'dappu_groove',
      'mass_step_dance',
      'victory',
      'hero_salute',
      'aura_walk',
    ];
    const outfitColors = ['#0369a1', '#7c2d12', '#4c1d95', '#0f766e', '#991b1b'];
    const createdFallbackRigs: FighterRigHandles[] = [];

    const setup = async () => {
      const loadedEntries = await Promise.all(
        customUrls.map((u) => loadAndPinModel(u).catch(() => null))
      );
      const validEntries = loadedEntries.filter((e): e is NonNullable<typeof e> => Boolean(e));
      if (cancelled) return;

      const built: CrowdMember[] = slots.map((slot, i) => {
        const baseCfg = activeFighters[i % activeFighters.length];
        const entry = validEntries.length > 0 ? validEntries[i % validEntries.length] : null;
        if (entry) {
          const cloned = instantiateCachedModel(entry);
          // Slightly smaller & softer behind the foreground fighters
          cloned.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (m.isMesh) {
              m.castShadow = false;
              m.receiveShadow = false;
            }
          });
          const rigMap = buildHumanoidRigMap(cloned);
          return {
            id: `spec_custom_${i}`,
            x: slot.x,
            z: slot.z,
            phase: i * 1.37,
            scale: 0.92,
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
        // Hide glowing weapon rings on cheering background spectators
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
          scale: 0.91,
          anim: animPool[i % animPool.length],
          fallbackRig: rig,
        };
      });

      setMembers(built);
    };

    setup();
    return () => {
      cancelled = true;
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
  }, [fighterSig, isLowQuality]);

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
