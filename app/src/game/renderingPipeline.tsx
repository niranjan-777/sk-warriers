import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { StageId } from '../types';

/**
 * 1) PROCEDURAL IMAGE-BASED LIGHTING (IBL)
 * Synthesizes an offline HDR-range environment cubemap via PMREMGenerator tailored
 * per SKUCET arena (daylight courtyard, cool industrial EEE lab, golden-hour sunset)
 * so metallic wrenches, oscilloscope shields, hair, and polished floors catch crisp reflections.
 */
export const SceneIBL: React.FC<{ stageId: StageId; enabled: boolean; blackout: number }> = ({
  stageId,
  enabled,
  blackout,
}) => {
  const { gl, scene } = useThree();

  const envRT = useMemo(() => {
    if (!enabled) return null;
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();

    const skyColor =
      stageId === 'eee_power_lab'
        ? '#0e223d'
        : stageId === 'campus_ground'
          ? '#f29f58'
          : '#cfe4fb';
    const groundColor =
      stageId === 'eee_power_lab'
        ? '#1a2332'
        : stageId === 'campus_ground'
          ? '#52341c'
          : '#7d6c5a';

    // Sky/ground hemisphere shell
    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color(skyColor) },
        uBottom: { value: new THREE.Color(groundColor) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop;
        uniform vec3 uBottom;
        varying vec3 vWorld;
        void main() {
          float h = clamp(normalize(vWorld).y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottom, uTop, smoothstep(0.32, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // High-energy studio reflection panels (create crisp specular highlights on steel/copper/clearcoat!)
    const panelSpecs =
      stageId === 'eee_power_lab'
        ? [
            { pos: [0, 8, 2], scale: [12, 2.5, 1], color: '#dbeafe', mult: 3.4 },
            { pos: [-9, 4, 3], scale: [3, 6, 1], color: '#38bdf8', mult: 4.0 },
            { pos: [9, 4, 3], scale: [3, 6, 1], color: '#fbbf24', mult: 3.2 },
          ]
        : stageId === 'campus_ground'
          ? [
              { pos: [-11, 5, 2], scale: [6, 6, 1], color: '#fde68a', mult: 4.6 },
              { pos: [8, 7, 6], scale: [8, 4, 1], color: '#fed7aa', mult: 2.2 },
            ]
          : [
              { pos: [7, 9, 8], scale: [9, 5, 1], color: '#fff7e6', mult: 3.6 },
              { pos: [-8, 5, 5], scale: [6, 4, 1], color: '#bae6fd', mult: 2.4 },
            ];

    const panelGeo = new THREE.PlaneGeometry(1, 1);
    const panelMats: THREE.Material[] = [];
    for (const p of panelSpecs) {
      const m = new THREE.MeshBasicMaterial({
        color: new THREE.Color(p.color).multiplyScalar(p.mult),
        side: THREE.DoubleSide,
      });
      panelMats.push(m);
      const mesh = new THREE.Mesh(panelGeo, m);
      mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      mesh.scale.set(p.scale[0], p.scale[1], p.scale[2]);
      mesh.lookAt(0, 0, 0);
      envScene.add(mesh);
    }

    const rt = pmrem.fromScene(envScene, 0.04);

    // Dispose temporary envScene resources immediately
    domeGeo.dispose();
    domeMat.dispose();
    panelGeo.dispose();
    panelMats.forEach((m) => m.dispose());
    pmrem.dispose();
    return rt;
  }, [gl, stageId, enabled]);

  useEffect(() => {
    if (!enabled || !envRT) {
      scene.environment = null;
      return;
    }
    scene.environment = envRT.texture;
    return () => {
      if (scene.environment === envRT.texture) scene.environment = null;
      envRT.dispose();
    };
  }, [scene, envRT, enabled]);

  useEffect(() => {
    const s = scene as THREE.Scene & { environmentIntensity?: number };
    if ('environmentIntensity' in s) {
      const base =
        stageId === 'eee_power_lab' ? 0.62 : stageId === 'campus_ground' ? 0.58 : 0.48;
      s.environmentIntensity = Math.max(0.05, base * (1 - blackout * 0.9));
    }
  }, [scene, stageId, blackout]);

  return null;
};

/**
 * 2) FLOOR-ONLY PLANAR REFLECTIONS (HIGH tier only, Academic Corridor & EEE Lab ONLY)
 * Renders a half-resolution real-time mirror exclusively on the polished terrazzo/epoxy
 * fighting lane so lightning bolts, glowing weapons, and fighters reflect crisply on the floor.
 */
export const FloorPlanarReflector: React.FC<{
  enabled: boolean;
  stageId: StageId;
  blackout: number;
}> = ({ enabled, stageId, blackout }) => {
  const active = enabled && stageId !== 'campus_ground';

  const reflector = useMemo(() => {
    if (!active) return null;
    const geo = new THREE.PlaneGeometry(24, 9.5);
    const ref = new Reflector(geo, {
      clipBias: 0.004,
      textureWidth: 512,
      textureHeight: 512,
      color: stageId === 'eee_power_lab' ? 0x627792 : 0x8d8980,
    });
    ref.rotation.x = -Math.PI / 2;
    ref.position.set(0, 0.002, -0.4);
    return ref;
  }, [active, stageId]);

  useEffect(() => {
    if (!reflector) return;
    return () => {
      reflector.geometry.dispose();
      const rt = reflector.getRenderTarget();
      rt.dispose();
      const mat = reflector.material as THREE.Material;
      mat.dispose();
    };
  }, [reflector]);

  if (!reflector || blackout > 0.95) return null;
  return <primitive object={reflector} />;
};

/**
 * 3) VOLUMETRIC GOD-RAY LIGHT SHAFTS (HIGH tier only)
 * Custom Fresnel + vertical soft-fade additive ShaderMaterial cones streaming through
 * SKUCET arches, EEE Lab overhead skylights, and golden-hour campus trees.
 */
export const VolumetricLightShafts: React.FC<{
  enabled: boolean;
  stageId: StageId;
  blackout: number;
}> = ({ enabled, stageId, blackout }) => {
  const shafts = useMemo(() => {
    if (stageId === 'eee_power_lab') {
      return [
        { pos: [-4.8, 3.6, -1.6] as [number, number, number], rot: [0.16, 0, -0.18] as [number, number, number], color: '#38bdf8', topR: 0.55, botR: 1.9, h: 7.4, alpha: 0.1 },
        { pos: [0.0, 3.7, -2.0] as [number, number, number], rot: [0.18, 0, 0.05] as [number, number, number], color: '#fde68a', topR: 0.65, botR: 2.25, h: 7.6, alpha: 0.12 },
        { pos: [4.8, 3.6, -1.6] as [number, number, number], rot: [0.16, 0, 0.18] as [number, number, number], color: '#38bdf8', topR: 0.55, botR: 1.9, h: 7.4, alpha: 0.1 },
      ];
    }
    if (stageId === 'campus_ground') {
      return [
        { pos: [-4.2, 4.1, -3.2] as [number, number, number], rot: [0.18, 0, -0.52] as [number, number, number], color: '#fde047', topR: 0.9, botR: 3.1, h: 10.5, alpha: 0.11 },
        { pos: [1.6, 4.3, -3.6] as [number, number, number], rot: [0.16, 0, -0.48] as [number, number, number], color: '#fdba74', topR: 0.85, botR: 2.8, h: 10.5, alpha: 0.09 },
      ];
    }
    // Academic Block Corridor arches
    return [
      { pos: [-4.8, 3.3, -1.7] as [number, number, number], rot: [0.24, 0, -0.34] as [number, number, number], color: '#fff3cf', topR: 0.72, botR: 2.3, h: 7.6, alpha: 0.1 },
      { pos: [-1.6, 3.3, -1.7] as [number, number, number], rot: [0.24, 0, -0.34] as [number, number, number], color: '#fff3cf', topR: 0.72, botR: 2.3, h: 7.6, alpha: 0.09 },
      { pos: [1.6, 3.3, -1.7] as [number, number, number], rot: [0.24, 0, -0.34] as [number, number, number], color: '#fff3cf', topR: 0.72, botR: 2.3, h: 7.6, alpha: 0.09 },
      { pos: [4.8, 3.3, -1.7] as [number, number, number], rot: [0.24, 0, -0.34] as [number, number, number], color: '#fff3cf', topR: 0.72, botR: 2.3, h: 7.6, alpha: 0.1 },
    ];
  }, [stageId]);

  const shaderMatList = useMemo(() => {
    return shafts.map(
      (s) =>
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uColor: { value: new THREE.Color(s.color) },
            uAlpha: { value: s.alpha },
            uTime: { value: 0 },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewDir;
            void main() {
              vUv = uv;
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vNormalV = normalize(normalMatrix * normal);
              vViewDir = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            uniform float uAlpha;
            uniform float uTime;
            varying vec2 vUv;
            varying vec3 vNormalV;
            varying vec3 vViewDir;
            void main() {
              float fresnel = pow(abs(dot(normalize(vNormalV), normalize(vViewDir))), 1.65);
              float vFade = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
              float shimmer = 0.88 + 0.12 * sin(uTime * 1.4 + vUv.y * 8.0);
              float a = fresnel * vFade * uAlpha * shimmer;
              gl_FragColor = vec4(uColor * a * 1.6, a);
            }
          `,
        })
    );
  }, [shafts]);

  useEffect(() => {
    return () => {
      shaderMatList.forEach((m) => m.dispose());
    };
  }, [shaderMatList]);

  useFrame(({ clock }) => {
    if (!enabled) return;
    const t = clock.elapsedTime;
    const scale = Math.max(0, 1 - blackout * 0.96);
    for (let i = 0; i < shaderMatList.length; i++) {
      shaderMatList[i].uniforms.uTime.value = t + i * 1.1;
      shaderMatList[i].uniforms.uAlpha.value = shafts[i].alpha * scale;
    }
  });

  if (!enabled) return null;

  return (
    <group>
      {shafts.map((s, i) => (
        <mesh
          key={`${stageId}-ray-${i}`}
          position={s.pos}
          rotation={s.rot}
          material={shaderMatList[i]}
          renderOrder={3}
        >
          <cylinderGeometry args={[s.topR, s.botR, s.h, 18, 1, true]} />
        </mesh>
      ))}
    </group>
  );
};

/**
 * 4) VELOCITY-BASED CINEMATIC MOTION BLUR SHADER
 * Continuous subtle directional + radial blur driven by live camera pan/zoom/shake delta
 * and combat velocity spikes (dashes, combos, thunder strikes). Zero smear when idle!
 */
const VelocityMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVelocity: { value: new THREE.Vector2(0, 0) },
    uRadial: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uVelocity;
    uniform float uRadial;
    varying vec2 vUv;
    void main() {
      vec2 toCenter = vUv - vec2(0.5);
      vec2 dir = uVelocity + toCenter * uRadial;
      float mag = length(dir);
      if (mag < 0.0005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      // Clamp maximum blur stretch so UI framing & silhouettes stay razor sharp
      dir = normalize(dir) * min(mag, 0.016);
      vec4 sum = texture2D(tDiffuse, vUv) * 0.24;
      sum += texture2D(tDiffuse, clamp(vUv + dir * 0.25, 0.0, 1.0)) * 0.16;
      sum += texture2D(tDiffuse, clamp(vUv - dir * 0.25, 0.0, 1.0)) * 0.16;
      sum += texture2D(tDiffuse, clamp(vUv + dir * 0.55, 0.0, 1.0)) * 0.12;
      sum += texture2D(tDiffuse, clamp(vUv - dir * 0.55, 0.0, 1.0)) * 0.12;
      sum += texture2D(tDiffuse, clamp(vUv + dir * 0.9, 0.0, 1.0)) * 0.1;
      sum += texture2D(tDiffuse, clamp(vUv - dir * 0.9, 0.0, 1.0)) * 0.1;
      gl_FragColor = sum;
    }
  `,
};

const ComposerDriver: React.FC<{
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  motionBlurEnabled: boolean;
  shakeRef: React.MutableRefObject<number>;
  specialFocusRef: React.MutableRefObject<number>;
}> = ({
  bloomEnabled,
  bloomStrength,
  bloomThreshold,
  bloomRadius,
  motionBlurEnabled,
  shakeRef,
  specialFocusRef,
}) => {
  const { gl, scene, camera, size } = useThree();
  const prevCamPos = useRef(new THREE.Vector3());
  const smoothVel = useRef(new THREE.Vector2());
  const initializedRef = useRef(false);

  const stack = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(
      Math.max(1, size.width),
      Math.max(1, size.height),
      {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        samples: 0,
      }
    );
    const composer = new EffectComposer(gl, rt);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    let bloomPass: UnrealBloomPass | null = null;
    if (bloomEnabled) {
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, size.width), Math.max(1, size.height)),
        bloomStrength,
        bloomRadius,
        bloomThreshold
      );
      composer.addPass(bloomPass);
    }

    let blurPass: ShaderPass | null = null;
    if (motionBlurEnabled) {
      blurPass = new ShaderPass(VelocityMotionBlurShader);
      composer.addPass(blurPass);
    }

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    return { composer, rt, bloomPass, blurPass };
    // Recreate cleanly only when toggles/renderer change; size updates handled below
  }, [gl, scene, camera, bloomEnabled, motionBlurEnabled]);

  useEffect(() => {
    if (!stack.bloomPass) return;
    stack.bloomPass.strength = bloomStrength;
    stack.bloomPass.radius = bloomRadius;
    stack.bloomPass.threshold = bloomThreshold;
  }, [stack, bloomStrength, bloomRadius, bloomThreshold]);

  useEffect(() => {
    stack.composer.setSize(size.width, size.height);
    stack.composer.setPixelRatio(gl.getPixelRatio());
    stack.bloomPass?.resolution.set(size.width, size.height);
  }, [stack, gl, size.width, size.height]);

  useEffect(() => {
    return () => {
      stack.bloomPass?.dispose();
      stack.rt.dispose();
      stack.composer.dispose();
    };
  }, [stack]);

  // Priority 1 runs ONLY while <ComposerDriver> is mounted (HIGH / MEDIUM).
  // On LOW, <ComposerDriver> unmounts so R3F resumes direct rendering with zero overhead!
  useFrame((_state, delta) => {
    const dt = Math.max(0.008, Math.min(0.05, delta));

    if (stack.blurPass) {
      if (!initializedRef.current) {
        prevCamPos.current.copy(camera.position);
        initializedRef.current = true;
      }
      const dx = camera.position.x - prevCamPos.current.x;
      const dy = camera.position.y - prevCamPos.current.y;
      const dz = camera.position.z - prevCamPos.current.z;
      prevCamPos.current.copy(camera.position);

      const targetVx = THREE.MathUtils.clamp((dx / dt) * 0.0014, -0.012, 0.012);
      const targetVy = THREE.MathUtils.clamp((dy / dt) * 0.0014, -0.008, 0.008);
      smoothVel.current.x = THREE.MathUtils.lerp(smoothVel.current.x, targetVx, 1 - Math.exp(-16 * dt));
      smoothVel.current.y = THREE.MathUtils.lerp(smoothVel.current.y, targetVy, 1 - Math.exp(-16 * dt));

      const zoomBurst = Math.abs(dz / dt) * 0.0016;
      const impactRadial = Math.min(
        0.022,
        zoomBurst + shakeRef.current * 0.0045 + (specialFocusRef.current > 0 ? 0.009 : 0)
      );

      stack.blurPass.uniforms.uVelocity.value.copy(smoothVel.current);
      stack.blurPass.uniforms.uRadial.value = impactRadial;
    }

    stack.composer.render();
  }, 1);

  return null;
};

/**
 * 5) NATIVE THREE.JS EFFECTCOMPOSER: HalfFloatType HDR Bloom + Velocity Motion Blur + OutputPass
 * Automatically unmounts ComposerDriver on LOW quality so R3F renders directly (never blank!).
 */
export const PostProcessingStack: React.FC<{
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  motionBlurEnabled: boolean;
  shakeRef: React.MutableRefObject<number>;
  specialFocusRef: React.MutableRefObject<number>;
}> = (props) => {
  if (!props.bloomEnabled && !props.motionBlurEnabled) return null;
  return <ComposerDriver {...props} />;
};
