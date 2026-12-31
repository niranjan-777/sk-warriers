import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SpecialEffectId } from '../types';

/**
 * Strictly module-level pooled geometries — ZERO per-hit BufferGeometry/TubeGeometry
 * allocations and ZERO GC spikes inside useFrame on low-end Android phones!
 */
const SHARED_GEO = {
  sphere: new THREE.SphereGeometry(1, 10, 8),
  plane: new THREE.PlaneGeometry(1, 1),
  ring: new THREE.RingGeometry(0.52, 0.78, 24),
  thinRing: new THREE.RingGeometry(0.9, 1.0, 28),
  octa: new THREE.OctahedronGeometry(1, 0),
  dodeca: new THREE.DodecahedronGeometry(0.22, 0),
  cone: new THREE.ConeGeometry(0.28, 1.4, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 8),
  boltSeg: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cylOpen: new THREE.CylinderGeometry(0.38, 0.62, 4.4, 12, 1, true),
  torus: new THREE.TorusGeometry(0.92, 0.055, 6, 18, Math.PI * 0.72),
  torusFull: new THREE.TorusGeometry(1, 0.055, 6, 24),
  dome: new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
};

const UP_AXIS = new THREE.Vector3(0, 1, 0);

interface BoltSegmentTransform {
  pos: [number, number, number];
  quat: [number, number, number, number];
  len: number;
  radius: number;
  bright: boolean;
}

export interface ActiveBurst {
  id: number;
  x: number;
  y: number;
  targetX?: number;
  color: string;
  heavy: boolean;
  isKO?: boolean;
  specialEffectId?: SpecialEffectId;
  age: number;
  maxAge: number;
}

interface ElectricalVfxProps {
  bursts: ActiveBurst[];
  onPrune: (ids: number[]) => void;
  dangerSparkPulse: number;
  stageId: string;
  sparkMultiplier?: number;
  useGpuParticles?: boolean;
}

/**
 * Generates pooled cylinder segment transforms for jagged multi-branch 3D lightning bolts
 * (zero BufferGeometry allocations per burst!).
 */
function buildJaggedBoltSegments(
  start: THREE.Vector3,
  end: THREE.Vector3,
  segments: number,
  jitter: number,
  radius: number,
  bright: boolean,
  withForks = false
): BoltSegmentTransform[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const p = start.clone().lerp(end, f);
    if (i > 0 && i < segments) {
      p.x += (Math.random() - 0.5) * jitter * 2;
      p.y += (Math.random() - 0.5) * jitter * 1.1;
      p.z += (Math.random() - 0.5) * jitter * 1.3;
    }
    pts.push(p);
  }

  const out: BoltSegmentTransform[] = [];
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const q = new THREE.Quaternion();

  const pushChain = (chain: THREE.Vector3[], rad: number, isBright: boolean) => {
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      dir.subVectors(b, a);
      const len = dir.length();
      if (len < 0.001) continue;
      mid.addVectors(a, b).multiplyScalar(0.5);
      q.setFromUnitVectors(UP_AXIS, dir.normalize());
      out.push({
        pos: [mid.x, mid.y, mid.z],
        quat: [q.x, q.y, q.z, q.w],
        len: len * 1.04,
        radius: rad,
        bright: isBright,
      });
    }
  };

  pushChain(pts, radius, bright);

  // Add jagged side-branch forks crashing off the main thunderbolt!
  if (withForks) {
    const forkIndices = [2, Math.floor(segments * 0.5), Math.max(2, segments - 2)];
    for (const fi of forkIndices) {
      const root = pts[Math.min(fi, pts.length - 2)];
      const sideSign = Math.random() < 0.5 ? -1 : 1;
      const forkEnd = root
        .clone()
        .add(new THREE.Vector3(sideSign * (0.9 + Math.random() * 1.1), -1.1 - Math.random() * 1.3, (Math.random() - 0.5) * 0.7));
      const forkPts: THREE.Vector3[] = [];
      for (let j = 0; j <= 3; j++) {
        const fp = root.clone().lerp(forkEnd, j / 3);
        if (j > 0 && j < 3) {
          fp.x += (Math.random() - 0.5) * 0.45;
          fp.z += (Math.random() - 0.5) * 0.35;
        }
        forkPts.push(fp);
      }
      pushChain(forkPts, radius * 0.58, false);
    }
  }

  return out;
}

/**
 * Pooled true-3D Thunder Shot & Hit VFX renderer:
 * - Jagged multi-branch sky-to-ground 3D lightning bolts on 440V Specials & KOs
 * - Blinding cyan/white flashes + volumetric shockwave torus rings
 * - Crisp realistic white-gold punch hit-flares, slash arcs & spark particles
 * - 100% pooled shared geometries (zero allocations in the render loop!)
 */
export const SpecialEffectBurst: React.FC<{
  burst: ActiveBurst;
  sparkMultiplier?: number;
  useGpuParticles?: boolean;
}> = ({ burst, sparkMultiplier = 1, useGpuParticles = true }) => {
  const groupRef = useRef<THREE.Group>(null);
  const eff = burst.specialEffectId;
  const tx = burst.targetX !== undefined ? burst.targetX - burst.x : 2.6;

  const data = useMemo(() => {
    const segs: BoltSegmentTransform[] = [];
    const baseSparks = burst.isKO ? 22 : eff ? 18 : burst.heavy ? 14 : 8;
    const sparkCount = Math.max(4, Math.round(baseSparks * sparkMultiplier));

    if (eff || burst.isKO) {
      // Multi-branch 3D sky-to-ground thunderbolts crashing onto the fighters!
      const mainCount = burst.isKO ? 3 : eff === 'lightning_storm' ? 4 : 2;
      for (let i = 0; i < mainCount; i++) {
        const ox = (i - (mainCount - 1) * 0.5) * 1.15;
        segs.push(
          ...buildJaggedBoltSegments(
            new THREE.Vector3(ox + (Math.random() - 0.5) * 0.7, 6.8, (Math.random() - 0.5) * 0.4),
            new THREE.Vector3(ox, -burst.y + 0.05, (Math.random() - 0.5) * 0.35),
            7,
            0.44,
            i === 0 ? 0.085 : 0.058,
            i === 0,
            true
          )
        );
      }

      if (eff === 'chain_arcs') {
        for (let i = 0; i < 3; i++) {
          segs.push(
            ...buildJaggedBoltSegments(
              new THREE.Vector3(0, (i - 1) * 0.3, 0),
              new THREE.Vector3(tx, (Math.random() - 0.5) * 0.7, 0),
              7,
              0.42,
              0.055,
              i === 1,
              false
            )
          );
        }
      }
    } else {
      // Fast radial electric arcs on heavy/light impacts
      const count = burst.heavy ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.6;
        const len = burst.heavy ? 1.15 : 0.72;
        segs.push(
          ...buildJaggedBoltSegments(
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(Math.cos(ang) * len, Math.sin(ang) * len, (Math.random() - 0.5) * 0.45),
            4,
            burst.heavy ? 0.18 : 0.11,
            burst.heavy ? 0.024 : 0.016,
            i % 2 === 0,
            false
          )
        );
      }
    }

    const sparks = Array.from({ length: sparkCount }, () => ({
      vx: (Math.random() - 0.5) * (burst.isKO ? 10.5 : 7.2),
      vy: 1.5 + Math.random() * (burst.isKO ? 7.8 : 5.2),
      vz: (Math.random() - 0.5) * 3.4,
      s: 0.055 + Math.random() * 0.07,
    }));

    return { segs, sparks };
  }, [burst.id, burst.heavy, burst.isKO, burst.y, eff, tx, sparkMultiplier]);

  const progress = Math.min(1, burst.age / burst.maxAge);
  const fade = 1 - progress;

  useFrame((_s, delta) => {
    if (!groupRef.current) return;
    if (eff === 'plasma_vortex' || eff === 'twin_tornado') {
      groupRef.current.rotation.y += delta * 6.5;
    }
  });

  const color = burst.color || '#22d3ee';
  const hdrBoltColor = useMemo(() => new THREE.Color(color).multiplyScalar(2.05), [color]);
  const hdrCoreColor = useMemo(() => new THREE.Color('#e0f2fe').multiplyScalar(2.35), []);

  return (
    <group ref={groupRef} position={[burst.x, burst.y, 0.25]}>
      {/* Special-specific signature 3D pooled geometry */}
      {eff === 'fire_volt_meteor' &&
        [-1.1, 0, 1.1].map((ox, i) => {
          const drop = Math.max(-burst.y + 0.35, 5.2 - progress * 7.8 + i * 0.8);
          return (
            <group key={i} position={[ox + (1 - progress) * 1.6, drop, (i - 1) * 0.35]}>
              <mesh geometry={SHARED_GEO.sphere} scale={0.42 - i * 0.06}>
                <meshBasicMaterial
                  color={i === 1 ? '#fde047' : '#f97316'}
                  transparent
                  opacity={fade * 0.95}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
              <mesh geometry={SHARED_GEO.cone} position={[0.4, 0.65, 0]} rotation={[0, 0, -0.45]}>
                <meshBasicMaterial
                  color="#ef4444"
                  transparent
                  opacity={fade * 0.65}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            </group>
          );
        })}

      {eff === 'ground_quake' && (
        <group position={[0, -burst.y + 0.08, 0]}>
          {[0.4, 0.85, 1.3].map((mult, i) => (
            <mesh
              key={i}
              geometry={SHARED_GEO.ring}
              rotation={[-Math.PI / 2, 0, 0]}
              scale={0.4 + progress * 5.2 * mult}
            >
              <meshBasicMaterial
                color={i === 1 ? '#ffffff' : color}
                side={THREE.DoubleSide}
                transparent
                opacity={fade * 0.85}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          ))}
          {[-2.2, -1.3, -0.4, 0.5, 1.4, 2.3].map((rx, i) => (
            <mesh
              key={i}
              geometry={SHARED_GEO.dodeca}
              position={[
                rx * (0.6 + progress * 0.6),
                Math.sin(progress * Math.PI) * (0.9 + (i % 3) * 0.55),
                i % 2 === 0 ? 0.3 : -0.3,
              ]}
              rotation={[progress * 4, progress * 3 + i, i]}
            >
              <meshStandardMaterial
                color="#78716c"
                emissive={color}
                emissiveIntensity={fade * 1.4}
                roughness={0.85}
              />
            </mesh>
          ))}
        </group>
      )}

      {eff === 'blackout_tesla_cage' && (
        <group position={[tx * 0.6, -burst.y + 1.5, 0]}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const ang = (i / 6) * Math.PI * 2;
            return (
              <mesh
                key={i}
                geometry={SHARED_GEO.cyl}
                position={[Math.cos(ang) * 1.15, 0, Math.sin(ang) * 1.15]}
                scale={[0.045, 3.6, 0.045]}
              >
                <meshBasicMaterial
                  color={i % 2 === 0 ? color : '#ffffff'}
                  transparent
                  opacity={fade * 0.95}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            );
          })}
          <mesh geometry={SHARED_GEO.torusFull} rotation={[Math.PI / 2, 0, 0]} position={[0, 1.55, 0]} scale={1.18}>
            <meshBasicMaterial color={color} transparent opacity={fade} blending={THREE.AdditiveBlending} />
          </mesh>
          <mesh geometry={SHARED_GEO.torusFull} rotation={[Math.PI / 2, 0, 0]} position={[0, -1.2, 0]} scale={1.18}>
            <meshBasicMaterial color={color} transparent opacity={fade} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      )}

      {(eff === 'plasma_vortex' || eff === 'twin_tornado') &&
        (eff === 'twin_tornado' ? [-0.95, 0.95] : [0]).map((ox, ti) => (
          <group key={ti} position={[ox, -burst.y + 0.3, 0]}>
            {[0, 1, 2, 3].map((ri) => (
              <mesh
                key={ri}
                geometry={SHARED_GEO.torusFull}
                rotation={[Math.PI / 2 + 0.16, 0, ri * 0.7]}
                position={[0, ri * 0.85 + progress * 0.7, 0]}
                scale={0.45 + ri * 0.28 + progress * 0.65}
              >
                <meshBasicMaterial
                  color={ri % 2 === 0 ? color : '#ffffff'}
                  transparent
                  opacity={fade * 0.88}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </group>
        ))}

      {eff === 'shockwave_pillars' &&
        [0.4, 1.7, 3.0].map((px, i) => {
          const active = Math.max(0, Math.min(1, (progress - i * 0.12) * 1.6));
          return (
            <mesh
              key={i}
              geometry={SHARED_GEO.cylOpen}
              position={[px * (tx >= 0 ? 1 : -1), -burst.y + active * 2.1, 0]}
              scale={[1 - progress * 0.3, active * 1.4, 1 - progress * 0.3]}
            >
              <meshBasicMaterial
                color={i === 1 ? '#ffffff' : color}
                side={THREE.DoubleSide}
                transparent
                opacity={fade * 0.78}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          );
        })}

      {eff === 'laser_beam' && (
        <mesh
          geometry={SHARED_GEO.cyl}
          position={[(tx + 1.8) * 0.5, 0, 0]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[0.32 * (1 - progress * 0.45), Math.abs(tx) + 2.4, 0.32 * (1 - progress * 0.45)]}
        >
          <meshBasicMaterial
            color={color}
            transparent
            opacity={fade * 0.92}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {eff === 'ice_volt_shatter' &&
        Array.from({ length: 12 }).map((_, i) => {
          const ang = (i / 12) * Math.PI * 2;
          const dist = progress * 3.6;
          return (
            <mesh
              key={i}
              geometry={SHARED_GEO.octa}
              scale={0.26}
              position={[Math.cos(ang) * dist, Math.sin(ang) * dist * 0.75, Math.sin(i * 2) * dist * 0.4]}
              rotation={[i, progress * 5, ang]}
            >
              <meshBasicMaterial
                color={i % 2 === 0 ? '#a5f3fc' : '#ffffff'}
                transparent
                opacity={fade * 0.9}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          );
        })}

      {eff === 'emp_dome' && (
        <group position={[0, -burst.y + 0.1, 0]}>
          <mesh geometry={SHARED_GEO.dome} scale={0.4 + progress * 4.8}>
            <meshBasicMaterial
              color={color}
              wireframe
              transparent
              opacity={fade * 0.85}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh geometry={SHARED_GEO.thinRing} rotation={[-Math.PI / 2, 0, 0]} scale={0.5 + progress * 5.2}>
            <meshBasicMaterial
              color="#ffffff"
              side={THREE.DoubleSide}
              transparent
              opacity={fade}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      )}

      {eff === 'supernova_burst' && (
        <group>
          <mesh geometry={SHARED_GEO.sphere} scale={(0.5 + progress * 4.2) * 0.55}>
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={fade * 0.95}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          {[0, Math.PI / 3, (Math.PI * 2) / 3].map((rot, i) => (
            <mesh
              key={i}
              geometry={SHARED_GEO.torusFull}
              rotation={[rot, rot * 0.7, 0]}
              scale={(0.6 + progress * 5.5) * 0.85}
            >
              <meshBasicMaterial
                color={i === 0 ? '#fde047' : color}
                transparent
                opacity={fade * 0.9}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* Full-Lightning Thunder Shot Core Flash + Volumetric Shockwave Rings on 440V Specials & KOs */}
      {(eff || burst.isKO) && (
        <group position={[eff === 'blackout_tesla_cage' ? tx * 0.5 : 0, -burst.y, 0]}>
          {/* Blinding cyan/white sky-to-ground plasma flash column */}
          <mesh
            position={[0, 4.2, 0]}
            geometry={SHARED_GEO.cyl}
            scale={[0.2 * fade + 0.04, 8.8, 0.2 * fade + 0.04]}
          >
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={Math.min(1, fade * 1.45)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh
            position={[0, 4.2, 0]}
            geometry={SHARED_GEO.cyl}
            scale={[0.58 * fade + 0.09, 8.8, 0.58 * fade + 0.09]}
          >
            <meshBasicMaterial
              color="#22d3ee"
              transparent
              opacity={fade * 0.65}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          {/* Dual expanding volumetric 3D torus shockwave rings */}
          <mesh
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, 0.25 + progress * 0.8, 0]}
            geometry={SHARED_GEO.torusFull}
            scale={0.6 + progress * 5.4}
          >
            <meshBasicMaterial
              color="#e0f2fe"
              transparent
              opacity={fade * 0.95}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.09, 0]}
            geometry={SHARED_GEO.ring}
            scale={0.85 + progress * 6.8}
          >
            <meshBasicMaterial
              color={color}
              side={THREE.DoubleSide}
              transparent
              opacity={fade * 0.9}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>
      )}

      {/* Bright white-gold hit-flare & razor-sharp crossed streaks (pooled geometries) */}
      <mesh
        geometry={SHARED_GEO.sphere}
        scale={(0.24 + progress * (burst.isKO ? 1.6 : burst.heavy ? 0.95 : 0.55)) * 0.22}
      >
        <meshBasicMaterial
          color="#fffbeb"
          transparent
          opacity={fade * 0.76}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh
        geometry={SHARED_GEO.plane}
        rotation={[0, 0, Math.PI * 0.22 + progress * 0.6]}
        scale={[0.85 + progress * (burst.heavy ? 1.4 : 0.85), 0.036 * fade + 0.014, 0.1]}
      >
        <meshBasicMaterial
          color="#fef08a"
          side={THREE.DoubleSide}
          transparent
          opacity={fade * 0.84}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh
        geometry={SHARED_GEO.plane}
        rotation={[0, 0, -Math.PI * 0.28 - progress * 0.4]}
        scale={[0.75 + progress * (burst.heavy ? 1.2 : 0.75), 0.03 * fade + 0.012, 0.1]}
      >
        <meshBasicMaterial
          color="#ffffff"
          side={THREE.DoubleSide}
          transparent
          opacity={fade * 0.8}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Curved slash arc on punches */}
      {!eff && (
        <mesh
          geometry={SHARED_GEO.torus}
          rotation={[0, 0, burst.heavy ? -0.45 + progress * 1.4 : -0.15 + progress * 0.9]}
          scale={0.48 + progress * (burst.heavy ? 1.05 : 0.72)}
        >
          <meshBasicMaterial
            color={burst.heavy ? '#fde047' : '#e0f2fe'}
            transparent
            opacity={fade * 0.88}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Ground shockwave ring */}
      <mesh
        geometry={SHARED_GEO.ring}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -burst.y + 0.08, 0]}
        scale={0.35 + progress * (burst.isKO ? 6.5 : burst.heavy ? 3.6 : 1.9)}
      >
        <meshBasicMaterial
          color={color}
          side={THREE.DoubleSide}
          transparent
          opacity={fade * 0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Pooled Multi-Branch Jagged 3D Lightning Segments (HDR emissive punch for Bloom!) */}
      {data.segs.map((seg, bi) => (
        <mesh
          key={bi}
          geometry={SHARED_GEO.boltSeg}
          position={seg.pos}
          quaternion={seg.quat}
          scale={[seg.radius * (0.65 + fade * 0.65), seg.len, seg.radius * (0.65 + fade * 0.65)]}
        >
          <meshBasicMaterial
            color={seg.bright ? hdrCoreColor : bi % 2 === 0 ? '#67e8f9' : hdrBoltColor}
            transparent
            opacity={Math.min(1, fade * 1.2)}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Legacy CPU spark meshes skipped whenever GPU ShaderMaterial particle emitter is active! */}
      {!useGpuParticles &&
        data.sparks.map((sp, si) => {
          const t = burst.age;
          return (
            <mesh
              key={si}
              geometry={SHARED_GEO.octa}
              position={[sp.vx * t, sp.vy * t - 4.8 * t * t, sp.vz * t]}
              scale={[sp.s, sp.s * 2.2, sp.s]}
            >
              <meshBasicMaterial
                color={si % 3 === 0 ? '#ffffff' : color}
                transparent
                opacity={fade}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          );
        })}
    </group>
  );
};

export const ElectricalVfxLayer: React.FC<ElectricalVfxProps> = ({
  bursts,
  onPrune,
  dangerSparkPulse,
  stageId,
  sparkMultiplier = 1,
  useGpuParticles = true,
}) => {
  const prunedRef = useRef<number[]>([]);
  const dangerBurst = useMemo<ActiveBurst | null>(
    () =>
      stageId === 'eee_power_lab' && dangerSparkPulse > 0
        ? {
            id: dangerSparkPulse,
            x: (dangerSparkPulse % 26) / 10 - 1.3,
            y: 3.1,
            color: '#facc15',
            heavy: true,
            age: 0.08,
            maxAge: 0.45,
          }
        : null,
    [stageId, dangerSparkPulse]
  );

  useFrame((_state, delta) => {
    const expired: number[] = [];
    for (const b of bursts) {
      b.age += delta;
      if (b.age >= b.maxAge) expired.push(b.id);
    }
    if (expired.length > 0 && expired.join(',') !== prunedRef.current.join(',')) {
      prunedRef.current = expired;
      onPrune(expired);
    }
  });

  return (
    <group>
      {bursts.map((b) => (
        <SpecialEffectBurst
          key={b.id}
          burst={b}
          sparkMultiplier={sparkMultiplier}
          useGpuParticles={useGpuParticles}
        />
      ))}

      {dangerBurst && (
        <SpecialEffectBurst
          burst={dangerBurst}
          sparkMultiplier={sparkMultiplier}
          useGpuParticles={useGpuParticles}
        />
      )}
    </group>
  );
};
