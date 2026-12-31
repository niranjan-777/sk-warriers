import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { FighterAnimState, FighterConfig, FighterRuntimeState, RoomStateSnapshot } from '../types';
import { buildStylizedFighterRig, updateRigAnimation } from './fighterRig';
import {
  buildHumanoidRigMap,
  HumanoidRigMap,
  updateHumanoidAnimation,
} from './humanoidAnimator';
import { instantiateCachedModel, loadAndPinModel } from './modelCache';
import { getAuraFadeAlphaTexture, getFabricNormalMap } from './textures';
import { buildWeaponMeshes } from './weapons';

interface Fighter3DProps {
  config: FighterConfig;
  runtime?: FighterRuntimeState | null;
  roomStateRef?: React.MutableRefObject<RoomStateSnapshot | null>;
  slot?: 0 | 1;
  previewPose?: FighterAnimState;
  positionOverride?: [number, number, number];
  facingOverride?: 1 | -1;
  showSpeechBubble?: boolean;
  isSelf?: boolean;
  mirrorX?: boolean;
  slideInDir?: -1 | 0 | 1;
  disableLerp?: boolean;
  allowCustomModel?: boolean;
  clearcoatEnabled?: boolean;
  normalMapsEnabled?: boolean;
}

/**
 * Supports:
 * 1) Full custom rigged `.glb`/`.gltf`/`.fbx` model (auto-skipped on Low mobile mode to prevent crashes!)
 * 2) Fast stylized-real Male/Female rigged body with custom head `.glb` OR custom face texture
 * 3) Zero-Re-Render ref-driven updates via `roomStateRef` at locked 60 FPS!
 */
export const Fighter3D: React.FC<Fighter3DProps> = ({
  config,
  runtime,
  roomStateRef,
  slot,
  previewPose,
  positionOverride,
  facingOverride,
  showSpeechBubble = true,
  isSelf = false,
  mirrorX = false,
  slideInDir = 0,
  disableLerp = false,
  allowCustomModel = true,
  clearcoatEnabled = true,
  normalMapsEnabled = true,
}) => {
  const containerRef = useRef<THREE.Group>(null);
  const shadowDiscRef = useRef<THREE.Mesh>(null);
  const selfRingRef = useRef<THREE.Mesh>(null);
  const initXSign = mirrorX ? -1 : 1;
  const smoothedPos = useRef({
    x: (runtime?.x ?? positionOverride?.[0] ?? 0) * initXSign + slideInDir * 2.35,
    y: runtime?.y ?? positionOverride?.[1] ?? 0,
  });
  const animTimeRef = useRef(0);

  const disposeObject3D = (root: THREE.Object3D) => {
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((x) => mats.add(x));
        else mats.add(m.material);
      }
    });
    mats.forEach((mat) => mat.dispose());
  };

  // Build stylized-real procedural articulated rig
  const rig = useMemo(
    () => buildStylizedFighterRig(config),
    [
      config.id,
      config.gender,
      config.weaponId,
      config.arcColor,
      config.outfit.primaryColor,
      config.outfit.secondaryColor,
      config.outfit.accentColor,
      config.outfit.skinColor,
      config.outfit.hairColor,
      config.outfit.pantColor,
      config.outfit.shoeColor,
    ]
  );

  // Dispose procedural rig geometries/materials cleanly when switching fighters or unmounting
  useEffect(() => {
    return () => {
      disposeObject3D(rig.root);
    };
  }, [rig]);

  // Custom full GLB/FBX model override (when uploaded via /dev-admin)
  const [customGltf, setCustomGltf] = useState<{
    scene: THREE.Group;
    mixer: THREE.AnimationMixer;
    actions: Record<string, THREE.AnimationAction>;
    rigMap: HumanoidRigMap | null;
    auraRing: THREE.Mesh;
    auraRing2: THREE.Mesh;
  } | null>(null);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  // Load & PIN custom .glb/.gltf/.fbx model in global match cache so it NEVER disappears mid-fight!
  const customLoadedRef = useRef<THREE.Object3D[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (!config.customModelUrl || !allowCustomModel) {
      setCustomGltf(null);
      return;
    }
    const url = config.customModelUrl;

    loadAndPinModel(url)
      .then((entry) => {
        if (cancelled) return;
        const scene = instantiateCachedModel(entry);
        const rigMap = buildHumanoidRigMap(scene);
        const auraAlpha = getAuraFadeAlphaTexture();

        // Calibrate avatar PBR values (roughness/metalness/IBL reflections + subtle fabric normal map)
        const fabricNrm = normalMapsEnabled ? getFabricNormalMap() : null;
        scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh || !m.material) return;
          const calibrate = (mat: THREE.Material) => {
            const std = mat as THREE.MeshStandardMaterial;
            if (!('roughness' in std)) return;
            const n = (std.name || m.name || '').toLowerCase();
            if (/eye|glass|visor|shoe|boot|leather|belt/.test(n)) {
              std.roughness = Math.min(std.roughness ?? 0.35, 0.28);
              std.metalness = Math.max(std.metalness ?? 0.1, 0.18);
            } else if (/hair/.test(n)) {
              std.roughness = 0.44;
              std.metalness = 0.22;
            } else if (/skin|head|face|body/.test(n)) {
              std.roughness = clearcoatEnabled ? 0.52 : 0.62;
              std.metalness = 0.04;
            } else {
              std.roughness = Math.max(0.45, Math.min(0.84, std.roughness ?? 0.72));
              if (fabricNrm && !std.normalMap) {
                std.normalMap = fabricNrm;
                std.normalScale = new THREE.Vector2(0.28, 0.28);
              }
            }
            if ('envMapIntensity' in std) std.envMapIntensity = 0.95;
            std.needsUpdate = true;
          };
          if (Array.isArray(m.material)) m.material.forEach(calibrate);
          else calibrate(m.material);
        });

        const auraMat = new THREE.MeshStandardMaterial({
          color: config.arcColor,
          emissive: new THREE.Color(config.arcColor),
          emissiveIntensity: 3.4,
          alphaMap: auraAlpha,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        const auraRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.018, 8, 28), auraMat);
        auraRing.rotation.x = Math.PI / 2;
        auraRing.position.y = 0.08;
        const auraRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.014, 6, 24), auraMat);
        auraRing2.position.y = 1.05;

        const mixer = new THREE.AnimationMixer(scene);
        const actions: Record<string, THREE.AnimationAction> = {};
        for (const clip of entry.animations) {
          actions[clip.name.toLowerCase()] = mixer.clipAction(clip);
        }

        customLoadedRef.current = [auraRing, auraRing2];
        setCustomGltf({ scene, mixer, actions, rigMap, auraRing, auraRing2 });
      })
      .catch((err) => {
        console.warn('[Fighter3D] Failed loading custom model:', url, err);
        if (!cancelled) setCustomGltf(null);
      });

    return () => {
      cancelled = true;
      // Only dispose transient aura rings — NEVER dispose the pinned model cache mid-match!
      for (const obj of customLoadedRef.current) {
        disposeObject3D(obj);
      }
      customLoadedRef.current = [];
    };
  }, [config.customModelUrl, allowCustomModel]);

  // Attach/update & cleanly dispose hand-bone weapon whenever weaponId or arcColor changes!
  useEffect(() => {
    if (!customGltf?.rigMap) return;
    const { rigMap, scene } = customGltf;
    if (!rigMap.rightHand && !rigMap.leftHand) return;

    scene.updateMatrixWorld(true);
    const w = buildWeaponMeshes(config.weaponId, config.arcColor);

    // Invert the TRUE world scale of each hand bone (handles AvatarRoot scale=100 in Avaturn FBX->GLB!)
    // and apply 0.62 stylized-real handheld proportion scale so wrenches/whips/irons fit real hands cleanly.
    const WEAPON_HAND_SCALE = 0.62;
    const applyBoneInvScale = (bone: THREE.Object3D, group: THREE.Group): number => {
      const ws = new THREE.Vector3();
      bone.getWorldScale(ws);
      const sx = WEAPON_HAND_SCALE / Math.max(0.0001, Math.abs(ws.x));
      const sy = WEAPON_HAND_SCALE / Math.max(0.0001, Math.abs(ws.y));
      const sz = WEAPON_HAND_SCALE / Math.max(0.0001, Math.abs(ws.z));
      group.scale.set(sx, sy, sz);
      return (sx + sy + sz) / 3;
    };

    const rInv = rigMap.rightHand ? applyBoneInvScale(rigMap.rightHand.bone, w.rightHandGroup) : 1;
    const lInv = rigMap.leftHand ? applyBoneInvScale(rigMap.leftHand.bone, w.leftHandGroup) : 1;

    // Offset Mixamo/Avaturn hand bone axis so shields & batons sit cleanly outside forearm (zero torso clip!)
    if (config.weaponId === 'oscilloscope_shield') {
      w.leftHandGroup.rotation.set(-Math.PI * 0.4, 0, Math.PI * 0.15);
      w.leftHandGroup.position.set(0.06 * lInv, 0.08 * lInv, 0.12 * lInv);
      w.rightHandGroup.rotation.set(-Math.PI * 0.5, 0, 0);
      w.rightHandGroup.position.set(0, 0.04 * rInv, 0);
    }

    if (rigMap.rightHand) rigMap.rightHand.bone.add(w.rightHandGroup);
    if (rigMap.leftHand) rigMap.leftHand.bone.add(w.leftHandGroup);

    return () => {
      if (rigMap.rightHand) rigMap.rightHand.bone.remove(w.rightHandGroup);
      if (rigMap.leftHand) rigMap.leftHand.bone.remove(w.leftHandGroup);
      disposeObject3D(w.rightHandGroup);
      disposeObject3D(w.leftHandGroup);
    };
  }, [customGltf, config.weaponId, config.arcColor]);

  // Load optional custom Intro / Special .glb/.fbx animation clips and cross-fade into AnimationMixer
  useEffect(() => {
    if (!customGltf) return;
    let cancelled = false;
    const urls: { key: string; url: string }[] = [];
    if (config.customIntroAnimUrl) urls.push({ key: 'custom_intro', url: config.customIntroAnimUrl });
    if (config.customSpecialAnimUrl) urls.push({ key: 'custom_special', url: config.customSpecialAnimUrl });
    if (urls.length === 0) return;

    Promise.all(
      urls.map((item) =>
        loadAndPinModel(item.url)
          .then((entry) => ({ key: item.key, clip: entry.animations[0] }))
          .catch(() => null)
      )
    ).then((loaded) => {
      if (cancelled) return;
      for (const item of loaded) {
        if (item?.clip) {
          customGltf.actions[item.key] = customGltf.mixer.clipAction(item.clip);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [customGltf, config.customIntroAnimUrl, config.customSpecialAnimUrl]);
  useEffect(() => {
    if (!config.customFaceTextureUrl) return;
    let cancelled = false;
    let loadedTex: THREE.Texture | null = null;
    const prevMap = rig.faceMaterial.map;
    const loader = new THREE.TextureLoader();
    loader.load(
      config.customFaceTextureUrl,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        loadedTex = tex;
        rig.faceMaterial.map = tex;
        rig.faceMaterial.needsUpdate = true;
      },
      undefined,
      (err) => console.warn('[Fighter3D] Face texture failed:', err)
    );
    return () => {
      cancelled = true;
      rig.faceMaterial.map = prevMap;
      rig.faceMaterial.needsUpdate = true;
      loadedTex?.dispose();
    };
  }, [config.customFaceTextureUrl, rig]);

  // Custom 3D head .glb mounted to neck/head bone (disposed cleanly on change/unmount)
  useEffect(() => {
    if (!config.customHeadModelUrl) return;
    let cancelled = false;
    let addedHead: THREE.Group | null = null;
    const loader = new GLTFLoader();
    if (MeshoptDecoder) {
      loader.setMeshoptDecoder(MeshoptDecoder as unknown as Parameters<GLTFLoader['setMeshoptDecoder']>[0]);
    }
    loader.load(
      config.customHeadModelUrl,
      (gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        const headScene = gltf.scene;
        const box = new THREE.Box3().setFromObject(headScene);
        const size = new THREE.Vector3();
        box.getSize(size);
        if (size.y > 0.01) {
          headScene.scale.setScalar(0.32 / size.y);
        }
        rig.headMesh.visible = false;
        rig.head.add(headScene);
        addedHead = headScene;
      },
      undefined,
      (err) => console.warn('[Fighter3D] Custom head GLB failed:', err)
    );
    return () => {
      cancelled = true;
      if (addedHead) {
        rig.head.remove(addedHead);
        disposeObject3D(addedHead);
      }
      rig.headMesh.visible = true;
    };
  }, [config.customHeadModelUrl, rig]);

  useFrame((_state, delta) => {
    const dt = Math.min(0.05, delta);
    animTimeRef.current += dt;

    // Prefer live ref read (ZERO React re-renders at 60 FPS!)
    const live =
      roomStateRef?.current && slot !== undefined
        ? roomStateRef.current.players[slot]
        : runtime;

    const xSign = mirrorX ? -1 : 1;
    const targetX = (live?.x ?? positionOverride?.[0] ?? 0) * xSign;
    const targetY = live?.y ?? positionOverride?.[1] ?? 0;
    const facing = ((live?.facing ?? facingOverride ?? 1) * xSign) as 1 | -1;
    const state: FighterAnimState = previewPose ?? live?.state ?? 'idle';
    const isIntroPose =
      state === 'aura_walk' ||
      state === 'whip_spin' ||
      state === 'mass_step_dance' ||
      state === 'electric_power_up' ||
      state === 'thunder_drop' ||
      state === 'boss_stance' ||
      state === 'shadow_boxing' ||
      state === 'dappu_groove' ||
      state === 'hero_salute';
    const auraActive = Boolean(
      live?.auraActive || previewPose === 'special' || (previewPose && isIntroPose)
    );
    const hitFlash = live?.hitFlash ?? 0;

    if (disableLerp) {
      smoothedPos.current.x = targetX;
      smoothedPos.current.y = targetY;
    } else {
      smoothedPos.current.x = THREE.MathUtils.lerp(
        smoothedPos.current.x,
        targetX,
        1 - Math.exp(-22 * dt)
      );
      smoothedPos.current.y = THREE.MathUtils.lerp(
        smoothedPos.current.y,
        targetY,
        1 - Math.exp(-24 * dt)
      );
    }

    if (containerRef.current) {
      containerRef.current.position.set(smoothedPos.current.x, smoothedPos.current.y, 0);
      const targetYaw = facing === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
      containerRef.current.rotation.y = THREE.MathUtils.lerp(
        containerRef.current.rotation.y,
        targetYaw,
        1 - Math.exp(-18 * dt)
      );
    }

    // Keep ground contact shadow & self-ring locked firmly to the floor during jumps!
    if (shadowDiscRef.current) {
      shadowDiscRef.current.position.y = -smoothedPos.current.y + 0.02;
      const sc = Math.max(0.45, 1 - smoothedPos.current.y * 0.14);
      shadowDiscRef.current.scale.setScalar(sc);
    }
    if (selfRingRef.current) {
      selfRingRef.current.position.y = -smoothedPos.current.y + 0.03;
    }

    if (customGltf) {
      customGltf.mixer.update(dt);
      const keyList = Object.keys(customGltf.actions);
      const isIntroState = isIntroPose;
      const desired =
        (isIntroState && customGltf.actions['custom_intro'] ? 'custom_intro' : undefined) ||
        (state === 'special' && customGltf.actions['custom_special'] ? 'custom_special' : undefined) ||
        keyList.find((k) => k.includes(state.replace('_', ' '))) ||
        keyList.find((k) =>
          state === 'light_attack' || state === 'heavy_attack' || state === 'special'
            ? k.includes('attack') || k.includes('punch') || k.includes('slash')
            : state === 'ko'
              ? k.includes('death') || k.includes('die') || k.includes('ko')
              : k.includes(state)
        ) ||
        (isIntroState ? undefined : keyList.find((k) => k.includes('idle')) || keyList[0]);

      const nextAction = desired ? customGltf.actions[desired] : null;
      if (nextAction) {
        if (nextAction !== activeActionRef.current) {
          if (activeActionRef.current) activeActionRef.current.fadeOut(0.18);
          nextAction.reset().fadeIn(0.18).play();
          activeActionRef.current = nextAction;
        }
        customGltf.scene.rotation.x = 0;
        customGltf.scene.rotation.z = 0;
      } else if (customGltf.rigMap) {
        if (activeActionRef.current) {
          activeActionRef.current.fadeOut(0.18);
          activeActionRef.current = null;
        }
        // Real full-body articulated skeletal animation for ALL combat moves + 7 dances/aura walks!
        updateHumanoidAnimation(
          customGltf.rigMap,
          customGltf.scene,
          state,
          animTimeRef.current,
          dt
        );
      } else {
        // Whole-mesh fallback only if model has no recognizable humanoid skeleton
        const t = animTimeRef.current;
        const scene = customGltf.scene;
        let rx = 0;
        let rz = 0;
        let bob = 0;
        if (state === 'idle') bob = Math.sin(t * 3.5) * 0.025;
        else if (state === 'walk') {
          bob = Math.abs(Math.sin(t * 10)) * 0.06;
          rx = 0.1;
        } else if (state === 'dash') rx = 0.38;
        else if (state === 'light_attack') rx = 0.32;
        else if (state === 'heavy_attack') rx = 0.45;
        else if (state === 'special') {
          rz = Math.sin(t * 24) * 0.18;
          bob = 0.12 + Math.sin(t * 16) * 0.06;
        } else if (state === 'hit') rx = -0.35;
        else if (state === 'ko') rx = -Math.PI * 0.46;
        else if (state === 'victory') bob = Math.abs(Math.sin(t * 6)) * 0.12;
        scene.rotation.x = THREE.MathUtils.lerp(scene.rotation.x, rx, 1 - Math.exp(-14 * dt));
        scene.rotation.z = THREE.MathUtils.lerp(scene.rotation.z, rz, 1 - Math.exp(-14 * dt));
        if (containerRef.current) {
          containerRef.current.position.y = smoothedPos.current.y + bob;
        }
      }

      // Update glowing 440V surge aura rings on custom avatar
      const auraMat = customGltf.auraRing.material as THREE.MeshStandardMaterial;
      const targetAuraOp = state === 'special' ? 0.92 : auraActive ? 0.62 : 0;
      auraMat.opacity = THREE.MathUtils.lerp(auraMat.opacity, targetAuraOp, 1 - Math.exp(-9 * dt));
      customGltf.auraRing.rotation.z += dt * 4.5;
      customGltf.auraRing2.rotation.y += dt * 5.2;
      customGltf.auraRing2.rotation.x = Math.sin(animTimeRef.current * 5) * 0.6;
    } else {
      updateRigAnimation(rig, state, animTimeRef.current, dt, auraActive, hitFlash);
    }
  });

  return (
    <group ref={containerRef}>
      {customGltf ? (
        <>
          <primitive object={customGltf.scene} />
          <primitive object={customGltf.auraRing} />
          <primitive object={customGltf.auraRing2} />
        </>
      ) : (
        <primitive object={rig.root} />
      )}

      {/* Grounding contact shadow disc locked to floor in useFrame */}
      <mesh
        ref={shadowDiscRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.02, 0]}
      >
        <circleGeometry args={[0.58, 20]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.42} depthWrite={false} />
      </mesh>

      {/* Self-indicator electric ring beneath feet */}
      {isSelf && (
        <mesh
          ref={selfRingRef}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.03, 0]}
        >
          <ringGeometry args={[0.62, 0.72, 24]} />
          <meshBasicMaterial color={config.arcColor} transparent opacity={0.55} depthWrite={false} />
        </mesh>
      )}

      {/* Floating 3D-tracked Rayalaseema emote/slang speech bubble (fixed pixel scale so tight camera never blows it up over HUD!) */}
      {showSpeechBubble && runtime?.emoteText && (
        <Html position={[0, 1.92, 0]} center>
          <div
            className="animate-speech-bob pointer-events-none max-w-[165px] truncate whitespace-nowrap rounded-lg border px-2 py-0.5 font-hud text-[10px] font-bold uppercase tracking-wide text-slate-950 shadow-lg"
            style={{
              background: '#fefce8',
              borderColor: config.arcColor,
              boxShadow: `0 0 10px ${config.arcColor}66`,
            }}
          >
            {runtime.emoteText}
          </div>
        </Html>
      )}
    </group>
  );
};
