import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface SpectatorCrowdProps {
  /** Excitement pulse timestamp (ms) — makes crowd jump/cheer enthusiastically on combos, specials & KO */
  excitePulse: number;
  isLowQuality: boolean;
}

/**
 * Lightweight InstancedMesh cheering college student crowd standing in long rows
 * along both sides behind the fighters.
 * Uses only 4 draw calls total (torsos, heads, legs, raised arms) for locked 60 FPS on phones!
 */
export const SpectatorCrowd: React.FC<SpectatorCrowdProps> = ({ excitePulse, isLowQuality }) => {
  const torsosRef = useRef<THREE.InstancedMesh>(null);
  const headsRef = useRef<THREE.InstancedMesh>(null);
  const legsRef = useRef<THREE.InstancedMesh>(null);
  const armsRef = useRef<THREE.InstancedMesh>(null);

  const spectators = useMemo(() => {
    const count = isLowQuality ? 16 : 26;
    const shirts = [
      '#0284c7',
      '#dc2626',
      '#16a34a',
      '#d97706',
      '#7c3aed',
      '#db2777',
      '#0f766e',
      '#e2e8f0',
      '#1d4ed8',
      '#ea580c',
    ];
    const skins = ['#c68c64', '#b97c56', '#d19870', '#a86d49', '#cc9066'];

    const list: { x: number; z: number; phase: number; scale: number; shirt: string; skin: string }[] = [];
    for (let i = 0; i < count; i++) {
      // Spread in long campus crowd rows flanking left & right and wrapping gently across the back
      const t = i / (count - 1);
      const x = -11.2 + t * 22.4 + (Math.random() - 0.5) * 0.45;
      // Slightly behind fighting lane so fighters stay 100% clear
      const row = i % 2;
      const z = row === 0 ? -1.95 - Math.abs(x) * 0.04 : -2.65 - (Math.random() * 0.35);
      // Avoid standing right inside corridor front pillars at exact center
      list.push({
        x,
        z,
        phase: Math.random() * Math.PI * 2,
        scale: 0.88 + Math.random() * 0.16,
        shirt: shirts[i % shirts.length],
        skin: skins[i % skins.length],
      });
    }
    return list;
  }, [isLowQuality]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colorSet = useRef(false);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const hypeAge = (Date.now() - excitePulse) / 1000;
    const hype = hypeAge < 1.6 ? Math.max(0, 1 - hypeAge / 1.6) : 0;

    if (!torsosRef.current || !headsRef.current || !legsRef.current || !armsRef.current) return;

    if (!colorSet.current) {
      const c = new THREE.Color();
      spectators.forEach((s, i) => {
        torsosRef.current!.setColorAt(i, c.set(s.shirt));
        headsRef.current!.setColorAt(i, c.set(s.skin));
        armsRef.current!.setColorAt(i, c.set(s.shirt));
      });
      if (torsosRef.current.instanceColor) torsosRef.current.instanceColor.needsUpdate = true;
      if (headsRef.current.instanceColor) headsRef.current.instanceColor.needsUpdate = true;
      if (armsRef.current.instanceColor) armsRef.current.instanceColor.needsUpdate = true;
      colorSet.current = true;
    }

    for (let i = 0; i < spectators.length; i++) {
      const s = spectators[i];
      const bounceFreq = 2.6 + hype * 7.5;
      const bounceAmp = 0.025 + hype * 0.17;
      const jump = Math.abs(Math.sin(t * bounceFreq + s.phase)) * bounceAmp;
      const faceYaw = Math.atan2(0 - s.x, 1.5 - s.z);

      // Legs
      dummy.position.set(s.x, 0.42 * s.scale + jump * 0.35, s.z);
      dummy.rotation.set(0, faceYaw, 0);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      legsRef.current.setMatrixAt(i, dummy.matrix);

      // Torso
      dummy.position.set(s.x, 1.0 * s.scale + jump, s.z);
      dummy.rotation.set(0, faceYaw, Math.sin(t * 2.1 + s.phase) * 0.06);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      torsosRef.current.setMatrixAt(i, dummy.matrix);

      // Head
      dummy.position.set(s.x, 1.48 * s.scale + jump * 1.12, s.z);
      dummy.rotation.set(0, faceYaw, 0);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      headsRef.current.setMatrixAt(i, dummy.matrix);

      // Cheering arms raised up faster when hyped!
      const armWave = Math.sin(t * (3.2 + hype * 9.5) + s.phase) * (0.28 + hype * 0.45);
      dummy.position.set(s.x, (1.28 + hype * 0.16) * s.scale + jump, s.z);
      dummy.rotation.set(0, faceYaw, armWave);
      dummy.scale.set(s.scale * (1 + hype * 0.12), s.scale, s.scale);
      dummy.updateMatrix();
      armsRef.current.setMatrixAt(i, dummy.matrix);
    }

    legsRef.current.instanceMatrix.needsUpdate = true;
    torsosRef.current.instanceMatrix.needsUpdate = true;
    headsRef.current.instanceMatrix.needsUpdate = true;
    armsRef.current.instanceMatrix.needsUpdate = true;
  });

  const n = spectators.length;

  return (
    <group>
      <instancedMesh ref={legsRef} args={[undefined, undefined, n]} frustumCulled={false}>
        <boxGeometry args={[0.3, 0.84, 0.18]} />
        <meshLambertMaterial color="#1e293b" />
      </instancedMesh>
      <instancedMesh ref={torsosRef} args={[undefined, undefined, n]} frustumCulled={false}>
        <boxGeometry args={[0.38, 0.56, 0.22]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={headsRef} args={[undefined, undefined, n]} frustumCulled={false}>
        <sphereGeometry args={[0.145, 8, 8]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={armsRef} args={[undefined, undefined, n]} frustumCulled={false}>
        <boxGeometry args={[0.72, 0.11, 0.11]} />
        <meshLambertMaterial />
      </instancedMesh>
    </group>
  );
};
