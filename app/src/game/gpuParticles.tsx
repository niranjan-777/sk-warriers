import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { StageId } from '../types';
import { getAuraFadeAlphaTexture } from './textures';

export interface GpuBurstRequest {
  seq: number;
  x: number;
  y: number;
  color: string;
  count: number;
  speed: number;
  size: number;
  life: number;
  gravity: number;
}

const MAX_SPARKS = 900;

/**
 * Zero-allocation GPU-accelerated Spark / Plasma / Dust Burst Emitter.
 * All kinematics (gravity, drag, fade, size attenuation) execute inside the
 * vertex & fragment GLSL shaders — zero CPU per-particle loops in useFrame!
 */
export const GpuParticleSystem: React.FC<{
  requests: GpuBurstRequest[];
  sparkMultiplier: number;
}> = ({ requests, sparkMultiplier }) => {
  const cursorRef = useRef(0);
  const lastSeqRef = useRef(0);
  const timeRef = useRef(0);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  const { geometry, material } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(MAX_SPARKS * 3);
    const origins = new Float32Array(MAX_SPARKS * 3);
    const velocities = new Float32Array(MAX_SPARKS * 3);
    const colors = new Float32Array(MAX_SPARKS * 3);
    const metas = new Float32Array(MAX_SPARKS * 4); // birthTime, life, size, gravity

    // Default all particles dead (-100) so nothing flashes on spawn
    for (let i = 0; i < MAX_SPARKS; i++) {
      metas[i * 4] = -100;
      metas[i * 4 + 1] = 0.01;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3));
    geo.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(metas, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 22);

    const alphaTex = getAuraFadeAlphaTexture();
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uAlphaMap: { value: alphaTex },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aOrigin;
        attribute vec3 aVelocity;
        attribute vec3 aColor;
        attribute vec4 aMeta; // x=birth, y=life, z=size, w=gravity
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          float age = uTime - aMeta.x;
          float tNorm = age / max(0.01, aMeta.y);
          if (age < 0.0 || tNorm > 1.0) {
            vAlpha = 0.0;
            vColor = vec3(0.0);
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            return;
          }
          // Exponential drag + gravity purely on GPU
          float dragAge = (1.0 - exp(-2.4 * age)) / 2.4;
          vec3 p = aOrigin + aVelocity * dragAge + vec3(0.0, -0.5 * aMeta.w * age * age, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float fade = 1.0 - smoothstep(0.35, 1.0, tNorm);
          vAlpha = fade;
          vColor = aColor * (1.25 + 1.45 * (1.0 - tNorm)); // hot emissive HDR punch for bloom!
          gl_PointSize = clamp((aMeta.z * fade * uPixelRatio * 220.0) / max(0.6, -mv.z), 0.0, 42.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAlphaMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          float mask = texture2D(uAlphaMap, gl_PointCoord).r;
          float a = mask * vAlpha;
          if (a <= 0.01) discard;
          gl_FragColor = vec4(vColor * a, a);
        }
      `,
    });

    return { geometry: geo, material: mat };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Write new burst requests directly into ring-buffer GPU attributes
  useEffect(() => {
    if (!requests.length) return;
    const origAttr = geometry.getAttribute('aOrigin') as THREE.BufferAttribute;
    const velAttr = geometry.getAttribute('aVelocity') as THREE.BufferAttribute;
    const colAttr = geometry.getAttribute('aColor') as THREE.BufferAttribute;
    const metaAttr = geometry.getAttribute('aMeta') as THREE.BufferAttribute;

    let dirty = false;
    for (const req of requests) {
      if (req.seq <= lastSeqRef.current) continue;
      lastSeqRef.current = req.seq;
      tmpColor.set(req.color || '#22d3ee');
      const count = Math.max(4, Math.round(req.count * sparkMultiplier));

      for (let i = 0; i < count; i++) {
        const idx = cursorRef.current;
        cursorRef.current = (cursorRef.current + 1) % MAX_SPARKS;

        const theta = Math.random() * Math.PI * 2;
        const elev = (Math.random() - 0.15) * Math.PI * 0.72;
        const spd = req.speed * (0.45 + Math.random() * 0.85);

        origAttr.setXYZ(
          idx,
          req.x + (Math.random() - 0.5) * 0.25,
          req.y + (Math.random() - 0.5) * 0.25,
          0.18 + (Math.random() - 0.5) * 0.25
        );
        velAttr.setXYZ(
          idx,
          Math.cos(theta) * Math.cos(elev) * spd,
          Math.abs(Math.sin(elev)) * spd + 1.2,
          Math.sin(theta) * Math.cos(elev) * spd * 0.45
        );
        // Mix pure white hot core sparks with signature fighter arc color
        if (i % 3 === 0) {
          colAttr.setXYZ(idx, 1.0, 0.98, 0.88);
        } else {
          colAttr.setXYZ(idx, tmpColor.r, tmpColor.g, tmpColor.b);
        }
        metaAttr.setXYZW(
          idx,
          timeRef.current,
          req.life * (0.65 + Math.random() * 0.55),
          req.size * (0.7 + Math.random() * 0.65),
          req.gravity
        );
        dirty = true;
      }
    }

    if (dirty) {
      origAttr.needsUpdate = true;
      velAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      metaAttr.needsUpdate = true;
    }
  }, [requests, geometry, sparkMultiplier, tmpColor]);

  useFrame((_s, delta) => {
    timeRef.current += Math.min(0.05, delta);
    material.uniforms.uTime.value = timeRef.current;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />;
};

/**
 * GPU-driven Ambient Floating Dust Motes / Lab Ions (zero per-frame CPU coordinate writes!)
 */
export const GpuAmbientMotes: React.FC<{
  stageId: StageId;
  count: number;
  blackout: number;
}> = ({ stageId, count, blackout }) => {
  const { geometry, material } = useMemo(() => {
    const n = Math.max(20, Math.min(220, count));
    const positions = new Float32Array(n * 3);
    const phases = new Float32Array(n * 2);

    for (let i = 0; i < n; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = 0.25 + Math.random() * 4.8;
      positions[i * 3 + 2] = -3.8 + Math.random() * 5.8;
      phases[i * 2] = Math.random() * Math.PI * 2;
      phases[i * 2 + 1] = 0.4 + Math.random() * 0.9;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 2));

    const moteColor =
      stageId === 'eee_power_lab'
        ? '#38bdf8'
        : stageId === 'campus_ground'
          ? '#fde047'
          : '#fef3c7';

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(moteColor) },
        uOpacity: { value: stageId === 'campus_ground' ? 0.65 : 0.35 },
        uAlphaMap: { value: getAuraFadeAlphaTexture() },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          float t = uTime * aPhase.y + aPhase.x;
          p.x += sin(t * 0.7) * 0.35;
          p.y += sin(t * 0.45) * 0.28;
          p.z += cos(t * 0.5) * 0.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vTwinkle = 0.55 + 0.45 * sin(t * 2.1);
          gl_PointSize = clamp((16.0 * uPixelRatio) / max(1.0, -mv.z), 1.5, 11.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform sampler2D uAlphaMap;
        varying float vTwinkle;
        void main() {
          float m = texture2D(uAlphaMap, gl_PointCoord).r;
          float a = m * uOpacity * vTwinkle;
          if (a < 0.02) discard;
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });

    return { geometry: geo, material: mat };
  }, [stageId, count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = clock.elapsedTime;
    const baseOp = stageId === 'campus_ground' ? 0.65 : stageId === 'eee_power_lab' ? 0.42 : 0.28;
    material.uniforms.uOpacity.value = baseOp * Math.max(0.18, 1 - blackout * 0.75);
  });

  return <points geometry={geometry} material={material} />;
};
