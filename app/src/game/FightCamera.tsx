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
  mirrorX?: boolean;
  shakeRef: React.MutableRefObject<number>;
  tiltRef: React.MutableRefObject<number>;
  specialFocusRef?: React.MutableRefObject<number>;
  koFocusSlot: 0 | 1 | null;
  lobbyShowcase?: boolean;
  spotlightHero?: boolean;
}

// Reusable scratch vector (zero per-frame heap allocations inside useFrame!)
const _desiredLook = new THREE.Vector3();

/**
 * Dynamic tight fighting camera tuned for 60–70% vertical fighter framing at FOV 40°:
 * - Spotlight hero framing inside the swipeable 3D Character Select Lobby
 * - Tight side-by-side 2-second match start intro zoom framing BOTH fighters
 * - Dynamic combat midpoint tracking (Z = 3.65–5.45m -> 60–70% screen height!)
 * - Closer combo zoom + subtle tilt & impact shake on heavy hits
 * - Dramatic close-up zoom on 440V Thunder Specials, KOs, and 2-second Winner Dance!
 * - Supports full P2 X-axis perspective mirroring so MY fighter is ALWAYS on the left.
 */
export const FightCamera: React.FC<FightCameraProps> = ({
  roomStateRef,
  p0x,
  p0y,
  p1x,
  p1y,
  mirrorX = false,
  shakeRef,
  tiltRef,
  specialFocusRef,
  koFocusSlot,
  lobbyShowcase = false,
  spotlightHero = false,
}) => {
  const { camera } = useThree();
  const targetPos = useRef(new THREE.Vector3(0, 1.32, 4.1));
  const lookAtVec = useRef(new THREE.Vector3(0, 0.96, 0));

  useFrame(({ clock }, delta) => {
    const dt = Math.min(0.05, delta);

    // 1) Dramatic 3D Spotlight Pedestal framing for Swipeable Character Select Lobby
    if (spotlightHero) {
      shakeRef.current = 0;
      tiltRef.current = 0;
      const sway = Math.sin(clock.elapsedTime * 0.65) * 0.36;
      targetPos.current.set(-0.32 + sway, 1.32, 3.45);
      camera.position.lerp(targetPos.current, 1 - Math.exp(-5.5 * dt));
      _desiredLook.set(-0.62, 0.96, 0);
      lookAtVec.current.lerp(_desiredLook, 1 - Math.exp(-6.5 * dt));
      camera.lookAt(lookAtVec.current);
      return;
    }

    // 2) Main lobby hero framing showing both fighters closely
    if (lobbyShowcase) {
      shakeRef.current = 0;
      tiltRef.current = 0;
      const sway = Math.sin(clock.elapsedTime * 0.42) * 0.72;
      targetPos.current.set(sway, 1.36, 4.85);
      camera.position.lerp(targetPos.current, 1 - Math.exp(-3.5 * dt));
      _desiredLook.set(0, 0.96, 0);
      lookAtVec.current.lerp(_desiredLook, 1 - Math.exp(-3.5 * dt));
      camera.lookAt(lookAtVec.current);
      return;
    }

    const snap = roomStateRef?.current;
    const xSign = mirrorX ? -1 : 1;
    const x0 = (snap?.players[0]?.x ?? p0x) * xSign;
    const y0 = snap?.players[0]?.y ?? p0y;
    const x1 = (snap?.players[1]?.x ?? p1x) * xSign;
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
    let midY = Math.max(0.92, (y0 + y1) * 0.34 + 0.95);

    // Exact 60–70% screen height framing for 1.85m fighters at FOV 40°:
    // At Z=3.85m -> ~66% screen height; at Z=4.25m -> ~60% screen height!
    let desiredZ = THREE.MathUtils.clamp(3.32 + dist * 0.32, 3.65, 5.45);
    let desiredY = THREE.MathUtils.clamp(1.18 + dist * 0.04, 1.15, 1.56);

    // Dynamic combo zoom-in during active multi-hit pressure
    const maxCombo = Math.max(
      snap?.players[0]?.comboCount ?? 0,
      snap?.players[1]?.comboCount ?? 0
    );
    if (snap?.roundPhase === 'active' && maxCombo >= 2 && !liveSpecial) {
      desiredZ = Math.max(3.48, desiredZ - Math.min(0.45, maxCombo * 0.12));
    }

    // Tight side-by-side 2-second match start intro zoom framing BOTH full fighters cleanly
    if (snap?.roundPhase === 'intro' && snap.roundNumber === 1) {
      midX = (x0 + x1) * 0.5 + Math.sin(clock.elapsedTime * 1.8) * 0.14;
      midY = 0.96;
      desiredZ = 4.58;
      desiredY = 1.28;
    }

    // Dramatic 440V Thunder Special zoom
    if (liveSpecial && liveKo === null) {
      desiredZ = Math.max(3.35, desiredZ - 0.85);
      desiredY = 1.32;
      midX += Math.sin(clock.elapsedTime * 5) * 0.22;
    }

    // Slow-mo KO zoom onto defeated rival
    if (liveKo !== null) {
      midX = liveKo === 0 ? x0 : x1;
      midY = 0.86;
      desiredZ = 3.35;
      desiredY = 1.28;
    } else if (
      (snap?.roundPhase === 'match_winner' || snap?.roundPhase === 'match_over') &&
      snap.matchWinnerSlot !== null
    ) {
      // Zoom tightly onto the Best-of-3 Champion during 2-second Victory Dance!
      midX = snap.matchWinnerSlot === 0 ? x0 : x1;
      midY = 1.02;
      desiredZ = 3.2;
      desiredY = 1.24;
    }

    shakeRef.current = Math.max(0, shakeRef.current - dt * 3.8);
    tiltRef.current = THREE.MathUtils.lerp(tiltRef.current, 0, 1 - Math.exp(-8.5 * dt));

    const sx = (Math.random() - 0.5) * shakeRef.current * 0.36;
    const sy = (Math.random() - 0.5) * shakeRef.current * 0.26;

    targetPos.current.set(midX + sx, desiredY + sy, desiredZ);
    camera.position.lerp(targetPos.current, 1 - Math.exp(-9.5 * dt));

    _desiredLook.set(midX, midY, 0);
    lookAtVec.current.lerp(_desiredLook, 1 - Math.exp(-10.5 * dt));
    camera.lookAt(lookAtVec.current);
    camera.rotation.z += tiltRef.current;
  });

  return null;
};
