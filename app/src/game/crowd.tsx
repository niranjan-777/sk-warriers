import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface SpectatorCrowdProps {
  /** Excitement pulse timestamp (ms) — makes crowd jump/cheer enthusiastically on combos, specials & KO */
  excitePulse: number;
  isLowQuality: boolean;
}

/**
 * Lightweight InstancedMesh cheering humanoid college student crowd lined up
 * behind the fighting lane. Uses smooth CapsuleGeometry torsos/legs/arms
 * (no blocky box figures!) with only 4 draw calls total for locked 60 FPS on phones.
 */
export const SpectatorCrowd: React.FC<SpectatorCrowdProps> = ({ excitePulse, isLowQuality }) => {
  const torsosRef = useRef<THREE.InstancedMesh>(null);
  const headsRef = useRef<THREE.InstancedMesh>(null);
  const legsRef = useRef<THREE.InstancedMesh>(null);
  const armsRef = useRef<THREE.InstancedMesh>(null);

  const spectators = useMemo(() => {
    const count = isLowQuality ? 16 : 24;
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
      const t = i / (count - 1);
      const x = -11.0 + t * 22.0 + (Math.random() - 0.5) * 0.4;
      const row = i % 2;
      const z = row === 0 ? -1.95 - Math.abs(x) * 0.04 : -2.65 - Math.random() * 0.3;
      list.push({
        x,
        z,
        phase: Math.random() * Math.PI * 2,
        scale: 0.9 + Math.random() * 0.14,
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
      const bounceAmp = 0.02 + hype * 0.16;
      const jump = Math.abs(Math.sin(t * bounceFreq + s.phase)) * bounceAmp;
      const faceYaw = Math.atan2(0 - s.x, 1.5 - s.z);

      // Sculpted jeans lower body
      dummy.position.set(s.x, 0.44 * s.scale + jump * 0.35, s.z);
      dummy.rotation.set(0, faceYaw, 0);
      dummy.scale.set(s.scale, s.scale, s.scale * 0.8);
      dummy.updateMatrix();
      legsRef.current.setMatrixAt(i, dummy.matrix);

      // Contoured hoodie/tee upper body
      dummy.position.set(s.x, 1.02 * s.scale + jump, s.z);
      dummy.rotation.set(0, faceYaw, Math.sin(t * 2.1 + s.phase) * 0.055);
      dummy.scale.set(s.scale * 1.15, s.scale, s.scale * 0.78);
      dummy.updateMatrix();
      torsosRef.current.setMatrixAt(i, dummy.matrix);

      // Head
      dummy.position.set(s.x, 1.5 * s.scale + jump * 1.12, s.z);
      dummy.rotation.set(0, faceYaw, 0);
      dummy.scale.set(s.scale * 0.92, s.scale * 1.05, s.scale * 0.95);
      dummy.updateMatrix();
      headsRef.current.setMatrixAt(i, dummy.matrix);

      // Cheering rounded arms raised gently up/down
      const armTilt = -0.35 + hype * -0.45 + Math.sin(t * (3.2 + hype * 8.5) + s.phase) * (0.18 + hype * 0.25);
      dummy.position.set(s.x, (1.2 + hype * 0.14) * s.scale + jump, s.z);
      dummy.rotation.set(armTilt, faceYaw, Math.sin(t * 2.5 + s.phase) * 0.15);
      dummy.scale.set(s.scale, s.scale, s.scale);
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
        <capsuleGeometry args={[0.14, 0.56, 4, 8]} />
        <meshLambertMaterial color="#1e293b" />
      </instancedMesh>
      <instancedMesh ref={torsosRef} args={[undefined, undefined, n]} frustumCulled={false}>
        <capsuleGeometry args={[0.175, 0.34, 4, 10]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={headsRef} args={[undefined, undefined, n]} frustumCulled={false}>
        <sphereGeometry args={[0.14, 8, 8]} />
        <meshLambertMaterial />
      </instancedMesh>
      <instancedMesh ref={armsRef} args={[undefined, undefined, n]} frustumCulled={false}>
        <capsuleGeometry args={[0.055, 0.44, 3, 6]} />
        <meshLambertMaterial />
      </instancedMesh>
    </group>
  );
};
