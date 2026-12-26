import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomStateSnapshot } from '../types';

interface FightCameraProps {
  roomStateRef?: React.MutableRefObject<RoomStateSnapshot | null>;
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
 * - Reads live positions from `roomStateRef` with zero React re-renders
 * - Tracks midpoint & zooms smoothly based on fighter distance
 * - Tilts on heavy impacts, shakes on hits, zooms into KO slow-motion
 */
export const FightCamera: React.FC<FightCameraProps> = ({
  roomStateRef,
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
      const sway = Math.sin(clock.elapsedTime * 0.35) * 1.25;
      targetPos.current.set(sway, 2.25, 8.2);
      camera.position.lerp(targetPos.current, 1 - Math.exp(-3 * dt));
      lookAtVec.current.lerp(new THREE.Vector3(0, 1.25, 0), 1 - Math.exp(-3 * dt));
      camera.lookAt(lookAtVec.current);
      return;
    }

    const snap = roomStateRef?.current;
    const x0 = snap?.players[0]?.x ?? p0x;
    const y0 = snap?.players[0]?.y ?? p0y;
    const x1 = snap?.players[1]?.x ?? p1x;
    const y1 = snap?.players[1]?.y ?? p1y;
    const liveKo =
      snap?.roundPhase === 'ko_slowmo' && snap.winnerSlot !== null
        ? ((1 - snap.winnerSlot) as 0 | 1)
        : koFocusSlot;

    const dist = Math.abs(x1 - x0);
    let midX = (x0 + x1) * 0.5;
    let midY = Math.max(1.25, (y0 + y1) * 0.35 + 1.25);
    let desiredZ = THREE.MathUtils.clamp(6.8 + dist * 0.62, 7.6, 13.4);
    let desiredY = THREE.MathUtils.clamp(2.15 + dist * 0.08, 2.15, 2.95);

    if (liveKo !== null) {
      midX = liveKo === 0 ? x0 : x1;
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
