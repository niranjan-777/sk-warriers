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
  specialFocusRef?: React.MutableRefObject<number>;
  koFocusSlot: 0 | 1 | null;
  lobbyShowcase?: boolean;
  spotlightHero?: boolean;
}

/**
 * Dynamic tight fighting camera (60–70% vertical fighter framing at FOV 40):
 * - Spotlight hero framing inside the slide-in 3D Character Select Lobby
 * - Tight melee framing (Z = 4.35–7.4m) with live midpoint tracking
 * - Subtle tilt/angle shift + crisp shake on heavy impacts
 * - Dramatic close-up zoom/orbit during 440V Thunder Specials & KOs!
 */
export const FightCamera: React.FC<FightCameraProps> = ({
  roomStateRef,
  p0x,
  p0y,
  p1x,
  p1y,
  shakeRef,
  tiltRef,
  specialFocusRef,
  koFocusSlot,
  lobbyShowcase = false,
  spotlightHero = false,
}) => {
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(0, 1.45, 5.2));
  const lookAtVec = useRef(new THREE.Vector3(0, 1.0, 0));

  useFrame(({ clock }, delta) => {
    const dt = Math.min(0.05, delta);

    // 1) Dramatic 3D Spotlight Pedestal framing for Swipeable Character Select Lobby
    if (spotlightHero) {
      shakeRef.current = 0;
      tiltRef.current = 0;
      const sway = Math.sin(clock.elapsedTime * 0.6) * 0.42;
      targetPos.current.set(-0.35 + sway, 1.38, 3.65);
      camera.position.lerp(targetPos.current, 1 - Math.exp(-5 * dt));
      lookAtVec.current.lerp(new THREE.Vector3(-0.62, 0.98, 0), 1 - Math.exp(-6 * dt));
      camera.lookAt(lookAtVec.current);
      return;
    }

    // 2) Main lobby hero framing showing both fighters closely
    if (lobbyShowcase) {
      shakeRef.current = 0;
      tiltRef.current = 0;
      const sway = Math.sin(clock.elapsedTime * 0.42) * 0.85;
      targetPos.current.set(sway, 1.5, 5.85);
      camera.position.lerp(targetPos.current, 1 - Math.exp(-3.5 * dt));
      lookAtVec.current.lerp(new THREE.Vector3(0, 1.0, 0), 1 - Math.exp(-3.5 * dt));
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
    const liveSpecial = (specialFocusRef?.current ?? 0) > 0;
    if (specialFocusRef && specialFocusRef.current > 0) {
      specialFocusRef.current = Math.max(0, specialFocusRef.current - dt);
    }

    const dist = Math.abs(x1 - x0);
    let midX = (x0 + x1) * 0.5;
    let midY = Math.max(0.95, (y0 + y1) * 0.35 + 0.96);
    // Tight 60–70% vertical framing for 1.85m fighters at FOV 40°
    let desiredZ = THREE.MathUtils.clamp(4.15 + dist * 0.56, 4.35, 7.6);
    let desiredY = THREE.MathUtils.clamp(1.28 + dist * 0.055, 1.25, 1.82);

    if (liveSpecial && liveKo === null) {
      desiredZ = Math.max(3.65, desiredZ - 1.15);
      desiredY = 1.42;
      midX += Math.sin(clock.elapsedTime * 5) * 0.28;
    }

    if (liveKo !== null) {
      midX = liveKo === 0 ? x0 : x1;
      midY = 0.85;
      desiredZ = 3.55;
      desiredY = 1.38;
    } else if (snap?.roundPhase === 'match_winner' && snap.matchWinnerSlot !== null) {
      midX = snap.matchWinnerSlot === 0 ? x0 : x1;
      midY = 1.02;
      desiredZ = 3.45;
      desiredY = 1.32;
    }

    shakeRef.current = Math.max(0, shakeRef.current - dt * 3.6);
    tiltRef.current = THREE.MathUtils.lerp(tiltRef.current, 0, 1 - Math.exp(-8 * dt));

    const sx = (Math.random() - 0.5) * shakeRef.current * 0.42;
    const sy = (Math.random() - 0.5) * shakeRef.current * 0.32;

    targetPos.current.set(midX + sx, desiredY + sy, desiredZ);
    camera.position.lerp(targetPos.current, 1 - Math.exp(-9 * dt));

    const desiredLook = new THREE.Vector3(midX, midY, 0);
    lookAtVec.current.lerp(desiredLook, 1 - Math.exp(-10 * dt));
    camera.lookAt(lookAtVec.current);
    camera.rotation.z += tiltRef.current;
  });

  return null;
};
