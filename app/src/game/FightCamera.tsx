import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

interface FightCameraProps {
  p0x: number;
  p0y: number;
  p1x: number;
  p1y: number;
  shakeRef: React.MutableRefObject<number>;
  tiltRef: React.MutableRefObject<number>;
  koFocusSlot: 0 | 1 | null;
  lobbyShowcase?: boolean;
}

/**
 * Dynamic cinematic 3D side-view fighting camera:
 * - Tracks midpoint & smoothly zooms based on fighter distance
 * - Tilts slightly on heavy impacts & shakes subtly on hits
 * - Zooms dramatically into loser/center during slow-motion KO cinematics
 */
export const FightCamera: React.FC<FightCameraProps> = ({
  p0x,
  p0y,
  p1x,
  p1y,
  shakeRef,
  tiltRef,
  koFocusSlot,
  lobbyShowcase = false,
}) => {
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(0, 2.35, 9.6));
  const lookAtVec = useRef(new THREE.Vector3(0, 1.4, 0));

  useFrame(({ clock }, delta) => {
    const dt = Math.min(0.05, delta);

    if (lobbyShowcase) {
      const sway = Math.sin(clock.elapsedTime * 0.35) * 1.4;
      targetPos.current.set(sway, 2.25, 8.2);
      camera.position.lerp(targetPos.current, 1 - Math.exp(-3 * dt));
      lookAtVec.current.lerp(new THREE.Vector3(0, 1.25, 0), 1 - Math.exp(-3 * dt));
      camera.lookAt(lookAtVec.current);
      return;
    }

    const dist = Math.abs(p1x - p0x);
    let midX = (p0x + p1x) * 0.5;
    let midY = Math.max(1.25, (p0y + p1y) * 0.35 + 1.25);
    let desiredZ = THREE.MathUtils.clamp(6.8 + dist * 0.62, 7.6, 13.4);
    let desiredY = THREE.MathUtils.clamp(2.15 + dist * 0.08, 2.15, 2.95);

    if (koFocusSlot !== null) {
      midX = koFocusSlot === 0 ? p0x : p1x;
      midY = 1.05;
      desiredZ = 5.3;
      desiredY = 1.85;
    }

    // Decay impact shake & roll tilt
    shakeRef.current = Math.max(0, shakeRef.current - dt * 3.8);
    tiltRef.current = THREE.MathUtils.lerp(tiltRef.current, 0, 1 - Math.exp(-8 * dt));

    const sx = (Math.random() - 0.5) * shakeRef.current * 0.45;
    const sy = (Math.random() - 0.5) * shakeRef.current * 0.35;

    targetPos.current.set(midX + sx, desiredY + sy, desiredZ);
    camera.position.lerp(targetPos.current, 1 - Math.exp(-8.5 * dt));

    const desiredLook = new THREE.Vector3(midX, midY, 0);
    lookAtVec.current.lerp(desiredLook, 1 - Math.exp(-10 * dt));
    camera.lookAt(lookAtVec.current);
    camera.rotation.z += tiltRef.current;
  });

  return null;
};
