import * as THREE from 'three';
import { FighterAnimState } from '../types';

export interface BoneEntry {
  bone: THREE.Object3D;
  restLocalQuat: THREE.Quaternion;
  restWorld: THREE.Quaternion;
  restWorldInv: THREE.Quaternion;
}

export interface HumanoidRigMap {
  hips?: BoneEntry;
  hipsRestY: number;
  spine?: BoneEntry;
  chest?: BoneEntry;
  neck?: BoneEntry;
  head?: BoneEntry;
  leftShoulder?: BoneEntry;
  leftArm?: BoneEntry;
  leftForeArm?: BoneEntry;
  leftHand?: BoneEntry;
  rightShoulder?: BoneEntry;
  rightArm?: BoneEntry;
  rightForeArm?: BoneEntry;
  rightHand?: BoneEntry;
  leftUpLeg?: BoneEntry;
  leftLeg?: BoneEntry;
  leftFoot?: BoneEntry;
  rightUpLeg?: BoneEntry;
  rightLeg?: BoneEntry;
  rightFoot?: BoneEntry;
  leftArmRestDrop: number;
  rightArmRestDrop: number;
  boneCount: number;
}

function normalizeBoneName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^mixamorig[:_]?/, '')
    .replace(/^armature[:_./|]?/, '')
    .replace(/^cc_base_/, '')
    .replace(/[^a-z0-9]/g, '');
}

function makeEntry(bone: THREE.Object3D): BoneEntry {
  const restWorld = new THREE.Quaternion();
  bone.getWorldQuaternion(restWorld);
  return {
    bone,
    restLocalQuat: bone.quaternion.clone(),
    restWorld,
    restWorldInv: restWorld.clone().invert(),
  };
}

function measureArmDrop(arm?: THREE.Object3D, foreArm?: THREE.Object3D): number {
  if (!arm || !foreArm) return 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  arm.getWorldPosition(a);
  foreArm.getWorldPosition(b);
  const dir = b.sub(a).normalize();
  return Math.max(0, Math.atan2(-dir.y, Math.abs(dir.x)));
}

export function buildHumanoidRigMap(root: THREE.Object3D): HumanoidRigMap | null {
  root.updateMatrixWorld(true);
  const bones: THREE.Object3D[] = [];
  root.traverse((obj) => {
    const isBone =
      (obj as THREE.Bone).isBone ||
      obj.type === 'Bone' ||
      /hips|spine|neck|head|arm|forearm|hand|upleg|thigh|leg|calf|foot/i.test(obj.name);
    if (isBone && obj.name) bones.push(obj);
  });

  const find = (...candidates: string[]): THREE.Object3D | undefined => {
    for (const c of candidates) {
      const target = normalizeBoneName(c);
      const exact = bones.find((b) => normalizeBoneName(b.name) === target);
      if (exact) return exact;
    }
    for (const c of candidates) {
      const target = normalizeBoneName(c);
      const partial = bones.find((b) => {
        const n = normalizeBoneName(b.name);
        return n.endsWith(target) && !/twist|roll|end|thumb|index|middle|ring|pinky/.test(n);
      });
      if (partial) return partial;
    }
    return undefined;
  };

  const hipsObj = find('Hips', 'Pelvis', 'Hip', 'Root_Hips');
  const spineObj = find('Spine', 'Spine1', 'LowerBack');
  const chestObj = find('Spine2', 'Spine1', 'Chest', 'UpperChest');
  const neckObj = find('Neck', 'Neck1');
  const headObj = find('Head');

  const lShObj = find('LeftShoulder', 'ClavicleL', 'L_Shoulder');
  const lArmObj = find('LeftArm', 'LeftUpperArm', 'UpperArmL', 'L_UpperArm');
  const lForeObj = find('LeftForeArm', 'LeftLowerArm', 'LowerArmL', 'L_Forearm');
  const lHandObj = find('LeftHand', 'HandL', 'L_Hand');

  const rShObj = find('RightShoulder', 'ClavicleR', 'R_Shoulder');
  const rArmObj = find('RightArm', 'RightUpperArm', 'UpperArmR', 'R_UpperArm');
  const rForeObj = find('RightForeArm', 'RightLowerArm', 'LowerArmR', 'R_Forearm');
  const rHandObj = find('RightHand', 'HandR', 'R_Hand');

  const lUpLegObj = find('LeftUpLeg', 'LeftThigh', 'ThighL', 'L_Thigh');
  const lLegObj = find('LeftLeg', 'LeftCalf', 'LeftShin', 'CalfL', 'L_Calf');
  const lFootObj = find('LeftFoot', 'FootL', 'L_Foot');

  const rUpLegObj = find('RightUpLeg', 'RightThigh', 'ThighR', 'R_Thigh');
  const rLegObj = find('RightLeg', 'RightCalf', 'RightShin', 'CalfR', 'R_Calf');
  const rFootObj = find('RightFoot', 'FootR', 'R_Foot');

  const entries = [
    hipsObj,
    spineObj,
    chestObj,
    neckObj,
    headObj,
    lArmObj,
    lForeObj,
    rArmObj,
    rForeObj,
    lUpLegObj,
    lLegObj,
    rUpLegObj,
    rLegObj,
  ].filter(Boolean);

  if (entries.length < 4) return null;

  return {
    hips: hipsObj ? makeEntry(hipsObj) : undefined,
    hipsRestY: hipsObj ? hipsObj.position.y : 0,
    spine: spineObj ? makeEntry(spineObj) : undefined,
    chest: chestObj && chestObj !== spineObj ? makeEntry(chestObj) : undefined,
    neck: neckObj ? makeEntry(neckObj) : undefined,
    head: headObj ? makeEntry(headObj) : undefined,
    leftShoulder: lShObj ? makeEntry(lShObj) : undefined,
    leftArm: lArmObj ? makeEntry(lArmObj) : undefined,
    leftForeArm: lForeObj ? makeEntry(lForeObj) : undefined,
    leftHand: lHandObj ? makeEntry(lHandObj) : undefined,
    rightShoulder: rShObj ? makeEntry(rShObj) : undefined,
    rightArm: rArmObj ? makeEntry(rArmObj) : undefined,
    rightForeArm: rForeObj ? makeEntry(rForeObj) : undefined,
    rightHand: rHandObj ? makeEntry(rHandObj) : undefined,
    leftUpLeg: lUpLegObj ? makeEntry(lUpLegObj) : undefined,
    leftLeg: lLegObj ? makeEntry(lLegObj) : undefined,
    leftFoot: lFootObj ? makeEntry(lFootObj) : undefined,
    rightUpLeg: rUpLegObj ? makeEntry(rUpLegObj) : undefined,
    rightLeg: rLegObj ? makeEntry(rLegObj) : undefined,
    rightFoot: rFootObj ? makeEntry(rFootObj) : undefined,
    leftArmRestDrop: measureArmDrop(lArmObj, lForeObj),
    rightArmRestDrop: measureArmDrop(rArmObj, rForeObj),
    boneCount: entries.length,
  };
}

const _tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tmpCharQ = new THREE.Quaternion();
const _tmpLocalQ = new THREE.Quaternion();

function rotateChar(
  entry: BoneEntry | undefined,
  rx: number,
  ry: number,
  rz: number,
  alpha: number
) {
  if (!entry) return;
  _tmpEuler.set(rx, ry, rz, 'YXZ');
  _tmpCharQ.setFromEuler(_tmpEuler);
  _tmpLocalQ
    .copy(entry.restLocalQuat)
    .multiply(entry.restWorldInv)
    .multiply(_tmpCharQ)
    .multiply(entry.restWorld);
  entry.bone.quaternion.slerp(_tmpLocalQ, alpha);
}

/**
 * Energetic, full-body articulated skeletal animation driver covering all
 * 11 combat states + 7 signature intro dances/aura walks (zero statue sliding!).
 */
export function updateHumanoidAnimation(
  map: HumanoidRigMap,
  sceneRoot: THREE.Object3D,
  state: FighterAnimState,
  t: number,
  dt: number
) {
  const lambda =
    state === 'hit' || state === 'light_attack' || state === 'dash' || state === 'special'
      ? 20
      : 12;
  const alpha = 1 - Math.exp(-lambda * Math.min(0.05, dt));

  const lBaseDrop = Math.max(0.15, 1.32 - map.leftArmRestDrop);
  const rBaseDrop = Math.max(0.15, 1.32 - map.rightArmRestDrop);
  // Upward sky-cheer angles around Z (works for both T-pose and A-pose skeletons!)
  const lRaiseZ = Math.min(1.85, 0.78 + map.leftArmRestDrop);
  const rRaiseZ = -Math.min(1.85, 0.78 + map.rightArmRestDrop);

  let rootYOffset = 0;
  let rootRx = 0;

  let hipsRx = 0;
  let hipsRy = 0.25;
  let hipsRz = 0;
  let spineRx = 0.08;
  let spineRy = -0.15;
  let headRx = -0.04;
  let headRy = -0.1;

  let lArmX = -0.6;
  let lArmZ = -lBaseDrop + 0.14;
  let lForeX = -1.25;
  let lForeY = 0;

  let rArmX = -0.48;
  let rArmZ = rBaseDrop - 0.14;
  let rForeX = -1.15;
  let rForeY = 0;

  let lUpX = -0.18;
  let lKneeX = 0.28;
  let lFootX = 0;
  let rUpX = 0.18;
  let rKneeX = 0.24;
  let rFootX = 0;

  if (state === 'idle') {
    // Active bouncing boxer stance — NEVER a stiff statue!
    const b = Math.sin(t * 5.2);
    const sway = Math.sin(t * 2.6);
    rootYOffset = Math.abs(b) * 0.042;
    hipsRy = 0.26 + sway * 0.09;
    hipsRz = sway * 0.04;
    spineRx = 0.08 + b * 0.05;
    spineRy = -0.18 - sway * 0.08;
    headRx = -0.05 - b * 0.04;
    headRy = -0.08 + sway * 0.08;
    lArmX = -0.78 + b * 0.14;
    rArmX = -0.62 - b * 0.14;
    lForeX = -1.42 + b * 0.09;
    rForeX = -1.32 - b * 0.09;
    lUpX = -0.26 - b * 0.06;
    lKneeX = 0.42 + b * 0.09;
    rUpX = 0.22 + b * 0.05;
    rKneeX = 0.34 - b * 0.07;
  } else if (state === 'walk') {
    const w = Math.sin(t * 11.5);
    rootYOffset = Math.abs(w) * 0.055;
    hipsRy = w * 0.22;
    spineRx = 0.16;
    spineRy = -w * 0.28;
    headRx = -0.1;
    lUpX = -w * 0.68;
    lKneeX = Math.max(0.08, w * 0.72 + 0.22);
    lFootX = w * 0.2;
    rUpX = w * 0.68;
    rKneeX = Math.max(0.08, -w * 0.72 + 0.22);
    rFootX = -w * 0.2;
    lArmX = w * 0.58 - 0.5;
    lForeX = -1.18;
    rArmX = -w * 0.58 - 0.5;
    rForeX = -1.18;
  } else if (state === 'dash') {
    const s = Math.sin(t * 20);
    rootYOffset = -0.05 + Math.abs(s) * 0.04;
    hipsRy = 0;
    spineRx = 0.52;
    headRx = -0.38;
    headRy = 0;
    lArmX = 0.68;
    lArmZ = -lBaseDrop + 0.08;
    lForeX = -0.4;
    rArmX = 0.56;
    rArmZ = rBaseDrop - 0.08;
    rForeX = -0.4;
    lUpX = -0.78;
    lKneeX = 0.85;
    rUpX = 0.65;
    rKneeX = 0.28;
  } else if (state === 'jump') {
    rootYOffset = 0.06;
    hipsRy = 0.12;
    spineRx = 0.14;
    lArmX = -1.15;
    rArmX = -1.0;
    lForeX = -0.9;
    rForeX = -0.85;
    lUpX = -0.85;
    lKneeX = 1.12;
    rUpX = -0.38;
    rKneeX = 0.75;
  } else if (state === 'block') {
    rootYOffset = -0.08;
    hipsRy = 0.12;
    spineRx = 0.22;
    headRx = 0.12;
    lArmX = -1.32;
    lArmZ = -lBaseDrop + 0.42;
    lForeX = -1.52;
    lForeY = -0.5;
    rArmX = -1.28;
    rArmZ = rBaseDrop - 0.42;
    rForeX = -1.55;
    rForeY = 0.5;
    lUpX = -0.38;
    lKneeX = 0.58;
    rUpX = 0.28;
    rKneeX = 0.42;
  } else if (state === 'light_attack') {
    const p = 0.5 + 0.5 * Math.sin(t * 24);
    rootYOffset = -0.02 + p * 0.02;
    hipsRy = -0.35 + p * 0.62;
    spineRx = 0.2;
    spineRy = 0.42 + p * 0.42;
    headRy = -0.38;
    rArmX = -1.55 - p * 0.18;
    rArmZ = rBaseDrop - 0.15;
    rForeX = -0.08;
    lArmX = -0.55;
    lForeX = -1.52;
    lUpX = -0.4;
    lKneeX = 0.48;
    rUpX = 0.36;
    rKneeX = 0.2;
  } else if (state === 'heavy_attack') {
    const s = Math.sin(t * 15);
    rootYOffset = -0.06;
    hipsRy = s * 0.52;
    spineRx = 0.28;
    spineRy = s > 0 ? 0.85 : -0.68;
    headRy = -spineRy * 0.45;
    rArmX = -1.72 + s * 0.48;
    rArmZ = rBaseDrop * 0.28;
    rForeX = -0.18;
    lArmX = -1.25;
    lForeX = -0.8;
    lUpX = -0.54;
    lKneeX = 0.68;
    rUpX = 0.48;
    rKneeX = 0.28;
  } else if (state === 'special') {
    const f = t * 24;
    rootYOffset = 0.12 + Math.sin(f * 0.45) * 0.08;
    hipsRy = Math.sin(f * 0.5) * 0.72;
    spineRx = 0.22;
    spineRy = Math.cos(f * 0.5) * 0.48;
    rArmX = -1.62 + Math.sin(f) * 0.48;
    rArmZ = rBaseDrop * 0.45;
    rForeX = -0.2 + Math.cos(f) * 0.2;
    lArmX = -1.62 + Math.cos(f) * 0.48;
    lArmZ = -lBaseDrop * 0.45;
    lForeX = -0.2 + Math.sin(f) * 0.2;
    lUpX = -0.52;
    lKneeX = 0.66;
    rUpX = -0.28;
    rKneeX = 0.58;
  } else if (state === 'hit') {
    rootYOffset = -0.04;
    spineRx = -0.52;
    spineRy = -0.28;
    headRx = -0.45;
    lArmX = -0.3;
    lArmZ = -lBaseDrop + 0.65;
    lForeX = -0.42;
    rArmX = -0.22;
    rArmZ = rBaseDrop - 0.65;
    rForeX = -0.42;
    lUpX = -0.18;
    rUpX = 0.32;
    rKneeX = 0.38;
  } else if (state === 'ko') {
    rootYOffset = -0.78;
    rootRx = -Math.PI * 0.48;
    hipsRy = 0;
    spineRx = 0.08;
    spineRy = 0;
    headRx = 0.18;
    headRy = 0.25;
    lArmX = -0.15;
    lArmZ = -lBaseDrop + 0.85;
    lForeX = -0.2;
    rArmX = -0.1;
    rArmZ = rBaseDrop - 0.9;
    rForeX = -0.28;
    lUpX = 0.08;
    lKneeX = 0.28;
    rUpX = -0.15;
    rKneeX = 0.4;
  } else if (state === 'victory') {
    // High-energy 2-second South Indian Mass Victory Dance (bouncy footwork, hip groove & sky-high fist pumps!)
    const beat = t * 10.4;
    const bounce = Math.abs(Math.sin(beat));
    const sway = Math.sin(beat * 0.5);
    rootYOffset = bounce * 0.11;
    hipsRy = sway * 0.34;
    hipsRz = sway * 0.12;
    spineRx = -0.08 + bounce * 0.08;
    spineRy = -sway * 0.28;
    headRx = -0.14 + Math.sin(beat) * 0.1;
    headRy = sway * 0.16;
    rArmX = -0.26;
    rArmZ = rRaiseZ + Math.sin(beat) * 0.22;
    rForeX = -0.2;
    rForeY = 0.78 + sway * 0.24;
    lArmX = -0.26;
    lArmZ = lRaiseZ - Math.sin(beat) * 0.22;
    lForeX = -0.2;
    lForeY = -0.78 + sway * 0.24;
    lUpX = -0.22 - Math.max(0, sway) * 0.34;
    lKneeX = 0.32 + bounce * 0.3;
    rUpX = -0.22 - Math.max(0, -sway) * 0.34;
    rKneeX = 0.32 + bounce * 0.3;
  } else if (state === 'aura_walk') {
    // Slow swagger hero walk with shoulder roll & power surge
    const w = Math.sin(t * 6.5);
    rootYOffset = Math.abs(w) * 0.045;
    hipsRy = w * 0.26;
    hipsRz = w * 0.06;
    spineRx = -0.04;
    spineRy = -w * 0.22;
    headRx = 0.05;
    headRy = -w * 0.1;
    lUpX = -w * 0.48;
    lKneeX = Math.max(0.08, w * 0.52 + 0.16);
    rUpX = w * 0.48;
    rKneeX = Math.max(0.08, -w * 0.52 + 0.16);
    lArmX = w * 0.35 - 0.18;
    lArmZ = -lBaseDrop + 0.28;
    lForeX = -0.55;
    rArmX = -w * 0.35 - 0.18;
    rArmZ = rBaseDrop - 0.28;
    rForeX = -0.55;
  } else if (state === 'whip_spin') {
    // Rapid overhead & side electric whip flourish with agile side-step bounce
    const spin = t * 13.5;
    const step = Math.sin(t * 6.8);
    rootYOffset = Math.abs(step) * 0.065;
    hipsRy = 0.35 + Math.sin(spin * 0.5) * 0.28;
    hipsRz = step * 0.08;
    spineRx = 0.1;
    spineRy = -0.25 + Math.cos(spin * 0.5) * 0.32;
    headRx = -0.06;
    headRy = -step * 0.18;
    rArmX = -1.25 + Math.sin(spin) * 0.65;
    rArmZ = rRaiseZ * 0.55 + Math.cos(spin) * 0.42;
    rForeX = -0.35 + Math.sin(spin + 0.8) * 0.3;
    rForeY = 0.55;
    lArmX = -0.82;
    lArmZ = -lBaseDrop + 0.34;
    lForeX = -1.28;
    lUpX = -0.28 - Math.max(0, step) * 0.3;
    lKneeX = 0.42 + Math.abs(step) * 0.2;
    rUpX = 0.24 - Math.max(0, -step) * 0.3;
    rKneeX = 0.38 + Math.abs(step) * 0.2;
  } else if (state === 'boss_stance') {
    // Heavy towering boss stance: wide planted legs, shield brace slam & chest roar
    const breath = Math.sin(t * 4.2);
    const pulse = Math.sin(t * 8.4);
    rootYOffset = -0.08 + Math.abs(breath) * 0.035;
    hipsRy = 0.18 + breath * 0.08;
    spineRx = 0.12 - breath * 0.08;
    spineRy = -0.14;
    headRx = 0.06 - breath * 0.08;
    lArmX = -1.12 + pulse * 0.08;
    lArmZ = -lBaseDrop + 0.48;
    lForeX = -1.35;
    lForeY = -0.58;
    rArmX = -0.55 + breath * 0.18;
    rArmZ = rBaseDrop - 0.38;
    rForeX = -1.05;
    rForeY = 0.42;
    lUpX = -0.34;
    lKneeX = 0.54;
    rUpX = 0.3;
    rKneeX = 0.48;
  } else if (state === 'mass_step_dance') {
    // Energetic Tollywood mass hook step with bent Y-axis elbows (no sideways T-pose!)
    const beat = t * 9.8;
    const bounce = Math.abs(Math.sin(beat));
    const side = Math.sin(beat * 0.5);
    rootYOffset = bounce * 0.11;
    hipsRy = side * 0.35;
    hipsRz = side * 0.12;
    spineRx = 0.12 + bounce * 0.08;
    spineRy = -side * 0.38;
    headRx = Math.sin(beat) * 0.14;
    headRy = side * 0.2;
    lArmX = -0.35;
    lArmZ = side > 0 ? lRaiseZ * 0.72 : -lBaseDrop + 0.3;
    lForeX = -0.15;
    lForeY = -1.15 - Math.cos(beat) * 0.25;
    rArmX = -0.35;
    rArmZ = side < 0 ? rRaiseZ * 0.72 : rBaseDrop - 0.3;
    rForeX = -0.15;
    rForeY = 1.15 + Math.cos(beat) * 0.25;
    lUpX = -0.35 - Math.max(0, side) * 0.48;
    lKneeX = 0.48 + bounce * 0.35;
    rUpX = -0.35 - Math.max(0, -side) * 0.48;
    rKneeX = 0.48 + bounce * 0.35;
  } else if (state === 'electric_power_up') {
    // Power crouch -> explosive chest-out sky charge!
    const phase = (t % 2.4) / 2.4;
    const charge = phase < 0.55 ? 1 : 0;
    const shake = charge ? Math.sin(t * 42) * 0.04 : 0;
    rootYOffset = charge ? -0.14 + shake : 0.06;
    spineRx = charge ? 0.32 : -0.28;
    headRx = charge ? 0.2 : -0.4;
    lArmX = charge ? -1.1 : -0.35;
    lArmZ = charge ? -lBaseDrop + 0.35 : lRaiseZ * 0.92;
    lForeX = charge ? -1.35 : -0.32;
    rArmX = charge ? -1.1 : -0.35;
    rArmZ = charge ? rBaseDrop - 0.35 : rRaiseZ * 0.92;
    rForeX = charge ? -1.35 : -0.32;
    lUpX = charge ? -0.58 : -0.12;
    lKneeX = charge ? 0.82 : 0.16;
    rUpX = charge ? -0.58 : 0.12;
    rKneeX = charge ? 0.82 : 0.16;
  } else if (state === 'thunder_drop') {
    // Dramatic aerial drop crouch slam into superhero stand!
    const cyc = (t % 2.6) / 2.6;
    const slam = cyc > 0.35 && cyc < 0.72;
    rootYOffset = cyc < 0.35 ? 0.38 * Math.sin((cyc / 0.35) * Math.PI) : slam ? -0.22 : 0;
    spineRx = slam ? 0.48 : -0.05;
    rArmX = slam ? -1.45 : -0.7;
    rArmZ = rBaseDrop * 0.25;
    rForeX = slam ? -0.15 : -1.15;
    lArmX = slam ? 0.45 : -0.8;
    lArmZ = -lBaseDrop + 0.35;
    lForeX = slam ? -0.45 : -1.3;
    lUpX = slam ? -0.75 : -0.22;
    lKneeX = slam ? 1.1 : 0.34;
    rUpX = slam ? 0.35 : 0.22;
    rKneeX = slam ? 0.5 : 0.3;
  } else if (state === 'shadow_boxing') {
    // Crisp jab-cross-uppercut-slip combination
    const step = Math.floor(t * 3.8) % 4;
    const f = (t * 3.8) % 1;
    const punch = Math.sin(f * Math.PI);
    rootYOffset = Math.abs(Math.sin(t * 7.6)) * 0.04;
    hipsRy = step % 2 === 0 ? -0.35 * punch : 0.35 * punch;
    spineRy = step % 2 === 0 ? 0.55 * punch : -0.55 * punch;
    spineRx = 0.16;
    lArmX = step === 0 || step === 2 ? -1.58 * punch - 0.55 * (1 - punch) : -0.75;
    lForeX = step === 0 ? -0.15 : step === 2 ? -0.85 : -1.4;
    rArmX = step === 1 || step === 3 ? -1.62 * punch - 0.55 * (1 - punch) : -0.7;
    rForeX = step === 1 ? -0.15 : step === 3 ? -0.85 : -1.35;
    lUpX = -0.32;
    lKneeX = 0.44;
    rUpX = 0.24;
    rKneeX = 0.36;
  } else if (state === 'dappu_groove') {
    // Telugu dappu beat shoulder pop + bent clapping elbows (NO T-pose!)
    const beat = t * 11.2;
    const pop = Math.sin(beat);
    rootYOffset = Math.abs(pop) * 0.075;
    hipsRz = Math.sin(beat * 0.5) * 0.14;
    spineRy = pop * 0.32;
    spineRx = 0.14;
    headRx = pop * 0.18;
    lArmX = -0.3;
    lArmZ = -lBaseDrop + 0.22 + Math.max(0, pop) * 0.45;
    lForeX = -0.2;
    lForeY = -1.35 - Math.abs(pop) * 0.2;
    rArmX = -0.3;
    rArmZ = rBaseDrop - 0.22 - Math.max(0, -pop) * 0.45;
    rForeX = -0.2;
    rForeY = 1.35 + Math.abs(pop) * 0.2;
    lUpX = -0.24;
    lKneeX = 0.36 + Math.abs(pop) * 0.24;
    rUpX = 0.24;
    rKneeX = 0.36 + Math.abs(pop) * 0.24;
  } else if (state === 'hero_salute') {
    const p = Math.sin(t * 2.4);
    rootYOffset = Math.abs(Math.sin(t * 3.0)) * 0.025;
    hipsRy = p * 0.22;
    spineRx = -0.06;
    headRy = -p * 0.25;
    headRx = -0.08 + Math.sin(t * 4.8) * 0.08;
    rArmX = -0.28;
    rArmZ = rRaiseZ * 0.85;
    rForeX = -0.4;
    lArmX = -0.35;
    lArmZ = -lBaseDrop + 0.12;
    lForeX = -0.2;
    lForeY = -0.85;
    rForeY = 0.6;
  }

  sceneRoot.rotation.x = THREE.MathUtils.lerp(sceneRoot.rotation.x, rootRx, alpha);
  const baseRootY = sceneRoot.userData.baseRootY ?? 0;
  sceneRoot.position.y = THREE.MathUtils.lerp(sceneRoot.position.y, baseRootY + rootYOffset, alpha);

  rotateChar(map.hips, hipsRx, hipsRy, hipsRz, alpha);
  rotateChar(map.spine, spineRx * 0.55, spineRy * 0.5, 0, alpha);
  rotateChar(map.chest, spineRx * 0.55, spineRy * 0.6, 0, alpha);
  rotateChar(map.neck, headRx * 0.4, headRy * 0.4, 0, alpha);
  rotateChar(map.head, headRx * 0.6, headRy * 0.6, 0, alpha);

  rotateChar(map.leftArm, lArmX, state === 'dappu_groove' || state === 'mass_step_dance' ? -0.45 : 0, lArmZ, alpha);
  rotateChar(map.leftForeArm, lForeX, lForeY, 0, alpha);
  rotateChar(map.rightArm, rArmX, state === 'dappu_groove' || state === 'mass_step_dance' ? 0.45 : 0, rArmZ, alpha);
  rotateChar(map.rightForeArm, rForeX, rForeY, 0, alpha);

  rotateChar(map.leftUpLeg, lUpX, 0, 0, alpha);
  rotateChar(map.leftLeg, lKneeX, 0, 0, alpha);
  rotateChar(map.leftFoot, lFootX, 0, 0, alpha);
  rotateChar(map.rightUpLeg, rUpX, 0, 0, alpha);
  rotateChar(map.rightLeg, rKneeX, 0, 0, alpha);
  rotateChar(map.rightFoot, rFootX, 0, 0, alpha);
}
