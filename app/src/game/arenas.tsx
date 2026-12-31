import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { StageId } from '../types';
import {
  getBarkNormalMap,
  getBarkTexture,
  getCampusGroundNormalMap,
  getCampusGroundTexture,
  getCollegeBannerTexture,
  getCopperCoilNormalMap,
  getCopperCoilTexture,
  getDanger440VTexture,
  getElectricalGrateAlphaTexture,
  getLabFloorNormalMap,
  getLabFloorTexture,
  getMetalPanelNormalMap,
  getNeemLeafClusterTexture,
  getNoticeBoardTexture,
  getRedBrickNormalMap,
  getRedBrickTexture,
  getTerrazzoFloorTexture,
  getTerrazzoNormalMap,
} from './textures';
import { GpuAmbientMotes } from './gpuParticles';

interface ArenaProps {
  stageId: StageId;
  collegeName: string;
  blackout: number;
  heavyPulse: number;
  shadowMapSize?: number;
  dustCount?: number;
  normalAlphaMaps?: boolean;
  clearcoat?: boolean;
  planarReflections?: boolean;
}

const CeilingFan: React.FC<{ position: [number, number, number]; speed: number }> = ({
  position,
  speed,
}) => {
  const bladesRef = useRef<THREE.Group>(null);
  useFrame((_s, delta) => {
    if (bladesRef.current) bladesRef.current.rotation.y += delta * speed;
  });
  return (
    <group position={position}>
      {/* Downrod */}
      <mesh position={[0, 0.75, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 1.5, 8]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
      </mesh>
      <group ref={bladesRef}>
        <mesh>
          <cylinderGeometry args={[0.18, 0.16, 0.1, 14]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.3} metalness={0.3} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <group key={i} rotation={[0, (i * Math.PI * 2) / 3, 0]}>
            <mesh position={[0.68, 0, 0]}>
              <boxGeometry args={[1.2, 0.025, 0.18]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.35} metalness={0.4} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
};

const AcademicCorridorArena: React.FC<{
  collegeName: string;
  blackout: number;
  shadowMapSize: number;
  normalAlphaMaps: boolean;
  planarReflections: boolean;
  dustCount: number;
}> = ({ collegeName, blackout, shadowMapSize, normalAlphaMaps, planarReflections, dustCount }) => {
  const brickTex = useMemo(() => getRedBrickTexture(6, 2.5), []);
  const brickNrm = useMemo(() => (normalAlphaMaps ? getRedBrickNormalMap(6, 2.5) : null), [normalAlphaMaps]);
  const floorTex = useMemo(() => getTerrazzoFloorTexture(14, 5), []);
  const floorNrm = useMemo(() => (normalAlphaMaps ? getTerrazzoNormalMap(14, 5) : null), [normalAlphaMaps]);
  const noticeTex = useMemo(() => getNoticeBoardTexture(collegeName), [collegeName]);
  const bannerTex = useMemo(() => getCollegeBannerTexture(collegeName), [collegeName]);

  const lightScale = Math.max(0.06, 1 - blackout * 0.92);

  return (
    <group>
      {/* Daylight sky + warm campus bounce */}
      <color attach="background" args={[blackout > 0.4 ? '#040914' : '#c9d9ec']} />
      <fog
        attach="fog"
        args={[blackout > 0.4 ? '#040914' : '#b8c8db', 16, 48]}
      />
      <hemisphereLight args={['#e0f2fe', '#92400e', 0.95 * lightScale]} />
      <directionalLight
        position={[9, 14, 11]}
        intensity={2.15 * lightScale}
        color="#fff6e0"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={7}
        shadow-camera-bottom={-3}
      />
      <directionalLight position={[-10, 6, 4]} intensity={0.55 * lightScale} color="#bae6fd" />

      {/* Polished terrazzo corridor floor (semi-transparent mask reveals FloorPlanarReflector on HIGH!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
        <planeGeometry args={[28, 12]} />
        <meshStandardMaterial
          map={floorTex}
          normalMap={floorNrm}
          normalScale={new THREE.Vector2(0.55, 0.55)}
          roughness={0.28}
          metalness={0.14}
          transparent={planarReflections}
          opacity={planarReflections ? 0.7 : 1}
        />
      </mesh>
      <GpuAmbientMotes stageId="academic_corridor" count={dustCount} blackout={blackout} />

      {/* Fighting lane curb strips */}
      <mesh position={[0, 0.015, -2.5]} receiveShadow>
        <boxGeometry args={[18, 0.03, 0.25]} />
        <meshStandardMaterial color="#b45309" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.015, 2.2]} receiveShadow>
        <boxGeometry args={[18, 0.03, 0.25]} />
        <meshStandardMaterial color="#b45309" roughness={0.6} />
      </mesh>

      {/* Back academic red-brick wall with normal relief */}
      <mesh position={[0, 3.6, -4.6]} receiveShadow>
        <boxGeometry args={[28, 7.2, 0.5]} />
        <meshStandardMaterial
          map={brickTex}
          normalMap={brickNrm}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughness={0.86}
          metalness={0.03}
        />
      </mesh>

      {/* Concrete plinth skirting */}
      <mesh position={[0, 0.55, -4.25]}>
        <boxGeometry args={[28, 1.1, 0.26]} />
        <meshStandardMaterial color="#d6d3d1" roughness={0.78} />
      </mesh>

      {/* Arched walkway colonnade pillars & beams */}
      {[-9.6, -6.4, -3.2, 0, 3.2, 6.4, 9.6].map((x, idx) => (
        <group key={idx} position={[x, 0, -2.7]}>
          <mesh position={[0, 2.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.58, 5.0, 0.58]} />
            <meshStandardMaterial color="#e7e5e4" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.28, 0]}>
            <boxGeometry args={[0.74, 0.56, 0.74]} />
            <meshStandardMaterial color="#7f1d1d" roughness={0.8} />
          </mesh>
          {/* Decorative arch curve */}
          {idx < 6 && (
            <mesh position={[1.6, 4.35, 0]} rotation={[0, 0, 0]}>
              <torusGeometry args={[1.32, 0.2, 8, 22, Math.PI]} />
              <meshStandardMaterial color="#d6d3d1" roughness={0.75} />
            </mesh>
          )}
        </group>
      ))}

      {/* Upper roof slab & balcony cornice */}
      <mesh position={[0, 5.7, -3.2]} castShadow>
        <boxGeometry args={[28, 0.9, 4.4]} />
        <meshStandardMaterial color="#e7e5e4" roughness={0.75} />
      </mesh>
      <mesh position={[0, 6.4, -1.2]}>
        <boxGeometry args={[28, 0.65, 0.3]} />
        <meshStandardMaterial color="#991b1b" roughness={0.8} />
      </mesh>

      {/* SKUCET College Main Banner */}
      <mesh position={[0, 4.32, -2.35]}>
        <planeGeometry args={[6.8, 1.1]} />
        <meshStandardMaterial map={bannerTex} roughness={0.45} />
      </mesh>

      {/* Campus Notice Boards */}
      {[-4.8, 4.8].map((x) => (
        <mesh key={x} position={[x, 2.35, -4.3]}>
          <planeGeometry args={[2.5, 1.55]} />
          <meshStandardMaterial map={noticeTex} roughness={0.75} />
        </mesh>
      ))}

      {/* Wooden Classroom Doors */}
      {[-1.6, 1.6, -8.0, 8.0].map((x) => (
        <group key={x} position={[x, 1.45, -4.32]}>
          <mesh>
            <boxGeometry args={[1.35, 2.7, 0.08]} />
            <meshStandardMaterial color="#5c3317" roughness={0.68} />
          </mesh>
          <mesh position={[0.45, -0.05, 0.07]}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
          </mesh>
        </group>
      ))}

      {/* Spinning 3D Ceiling Fans */}
      {[-6, -2, 2, 6].map((x, idx) => (
        <CeilingFan key={idx} position={[x, 4.35, -1.8]} speed={4.2 + idx * 0.4} />
      ))}

      {/* Distant red-brick campus wing across sunlit courtyard */}
      <mesh position={[0, 4.2, -16]} receiveShadow>
        <boxGeometry args={[36, 9, 4]} />
        <meshStandardMaterial map={brickTex} roughness={0.9} color="#d4a796" />
      </mesh>
    </group>
  );
};

const EeePowerLabArena: React.FC<{
  blackout: number;
  heavyPulse: number;
  shadowMapSize: number;
  normalAlphaMaps: boolean;
  clearcoat: boolean;
  planarReflections: boolean;
  dustCount: number;
}> = ({ blackout, heavyPulse, shadowMapSize, normalAlphaMaps, clearcoat, planarReflections, dustCount }) => {
  const floorTex = useMemo(() => getLabFloorTexture(10, 5), []);
  const floorNrm = useMemo(() => (normalAlphaMaps ? getLabFloorNormalMap(10, 5) : null), [normalAlphaMaps]);
  const panelNrm = useMemo(() => (normalAlphaMaps ? getMetalPanelNormalMap() : null), [normalAlphaMaps]);
  const grateAlpha = useMemo(() => getElectricalGrateAlphaTexture(3, 2), []);
  const dangerTex = useMemo(() => getDanger440VTexture(), []);
  const copperTex = useMemo(() => getCopperCoilTexture(), []);
  const copperNrm = useMemo(() => (normalAlphaMaps ? getCopperCoilNormalMap() : null), [normalAlphaMaps]);
  const ledRefs = useRef<THREE.MeshStandardMaterial[]>([]);
  const sparkLightRef = useRef<THREE.PointLight>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    ledRefs.current.forEach((mat, i) => {
      if (!mat) return;
      const blink = Math.sin(t * (3.5 + (i % 4) * 1.4) + i * 1.7) > 0.15;
      mat.emissiveIntensity = blink ? 3.8 : 0.2;
    });
    if (sparkLightRef.current) {
      sparkLightRef.current.intensity = heavyPulse > 0 ? 5 + Math.random() * 8 : 0.8 + Math.sin(t * 9) * 0.4;
    }
  });

  const lightScale = Math.max(0.05, 1 - blackout * 0.94);

  return (
    <group>
      <color attach="background" args={[blackout > 0.3 ? '#020612' : '#0f172a']} />
      <fog attach="fog" args={[blackout > 0.3 ? '#020612' : '#0f172a', 14, 34]} />

      <hemisphereLight args={['#38bdf8', '#1e293b', 0.72 * lightScale]} />
      <directionalLight
        position={[6, 12, 9]}
        intensity={1.7 * lightScale}
        color="#f8fafc"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
      {/* Warm industrial sodium overhead lights */}
      {[-5, 0, 5].map((x) => (
        <pointLight
          key={x}
          position={[x, 5.2, -0.5]}
          intensity={1.4 * lightScale}
          distance={12}
          color="#fef3c7"
        />
      ))}
      <pointLight
        ref={sparkLightRef}
        position={[0, 3.1, -3.4]}
        color="#38bdf8"
        distance={11}
        intensity={1.1}
      />

      {/* Epoxy Lab Floor (transparent mask reveals crisp FloorPlanarReflector on HIGH!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
        <planeGeometry args={[26, 12]} />
        <meshStandardMaterial
          map={floorTex}
          normalMap={floorNrm}
          normalScale={new THREE.Vector2(0.7, 0.7)}
          roughness={0.22}
          metalness={0.28}
          transparent={planarReflections}
          opacity={planarReflections ? 0.62 : 1}
        />
      </mesh>
      <GpuAmbientMotes stageId="eee_power_lab" count={dustCount} blackout={blackout} />

      {/* Alpha-Cutout Chain-Link Electrical Safety Grates */}
      {normalAlphaMaps &&
        [-4.1, 4.1].map((gx) => (
          <mesh key={gx} position={[gx, 1.35, -2.55]}>
            <planeGeometry args={[2.1, 2.7]} />
            <meshStandardMaterial
              color="#94a3b8"
              alphaMap={grateAlpha}
              alphaTest={0.45}
              metalness={0.85}
              roughness={0.32}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}

      {/* Industrial Concrete Back Wall */}
      <mesh position={[0, 3.8, -4.6]} receiveShadow>
        <boxGeometry args={[26, 7.6, 0.5]} />
        <meshStandardMaterial color="#1e293b" roughness={0.82} metalness={0.18} />
      </mesh>
      {/* Overhead steel girders & busbar trays */}
      <mesh position={[0, 5.8, -2.5]}>
        <boxGeometry args={[26, 0.35, 0.6]} />
        <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.35} />
      </mesh>

      {/* Giant Yellow "DANGER 440V" Signboard (sparks on heavy combos!) */}
      <mesh position={[0, 3.35, -4.3]}>
        <planeGeometry args={[4.4, 2.55]} />
        <meshStandardMaterial
          map={dangerTex}
          roughness={0.4}
          emissive={new THREE.Color('#facc15')}
          emissiveIntensity={heavyPulse > 0 ? 0.55 : 0.14}
        />
      </mesh>

      {/* 3D Oil-Cooled Transformers flanking the stage */}
      {[-5.6, 5.6].map((tx, idx) => (
        <group key={idx} position={[tx, 0, -3.35]}>
          {/* Main tank (clearcoat industrial enamel + normal panel seams & rivets!) */}
          <mesh position={[0, 1.35, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.1, 2.7, 1.5]} />
            <meshPhysicalMaterial
              color="#334155"
              normalMap={panelNrm}
              normalScale={new THREE.Vector2(0.9, 0.9)}
              metalness={0.78}
              roughness={0.32}
              clearcoat={clearcoat ? 0.65 : 0}
              clearcoatRoughness={0.22}
            />
          </mesh>
          {/* Cooling radiator fins */}
          {[-0.85, -0.55, -0.25, 0.25, 0.55, 0.85].map((fx) => (
            <mesh key={fx} position={[fx, 1.35, 0.8]}>
              <boxGeometry args={[0.08, 2.1, 0.22]} />
              <meshStandardMaterial color="#1f2937" metalness={0.82} roughness={0.32} />
            </mesh>
          ))}
          {/* Porcelain HV bushings + copper terminals */}
          {[-0.6, 0, 0.6].map((bx) => (
            <group key={bx} position={[bx, 2.95, 0]}>
              <mesh>
                <cylinderGeometry args={[0.09, 0.13, 0.65, 12]} />
                <meshStandardMaterial color="#9a3412" roughness={0.28} metalness={0.18} />
              </mesh>
              <mesh position={[0, 0.42, 0]}>
                <sphereGeometry args={[0.08, 10, 10]} />
                <meshStandardMaterial color="#d97706" metalness={0.9} roughness={0.25} />
              </mesh>
            </group>
          ))}
          {/* Smaller DANGER sign on tank */}
          <mesh position={[0, 1.5, 0.92]}>
            <planeGeometry args={[1.0, 0.6]} />
            <meshStandardMaterial map={dangerTex} roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* Control Panels with Blinking Emissive LEDs */}
      {[-2.9, 2.9].map((px, pIdx) => (
        <group key={pIdx} position={[px, 0, -3.7]}>
          <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.45, 2.3, 0.85]} />
            <meshStandardMaterial color="#475569" metalness={0.62} roughness={0.45} />
          </mesh>
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2].map((col) => {
              const li = pIdx * 12 + row * 3 + col;
              const colHex =
                (row + col) % 3 === 0 ? '#22c55e' : (row + col) % 3 === 1 ? '#ef4444' : '#f59e0b';
              return (
                <mesh
                  key={li}
                  position={[-0.38 + col * 0.36, 1.75 - row * 0.28, 0.44]}
                >
                  <sphereGeometry args={[0.055, 8, 8]} />
                  <meshStandardMaterial
                    ref={(el) => {
                      if (el) ledRefs.current[li] = el;
                    }}
                    color={colHex}
                    emissive={colHex}
                    emissiveIntensity={2.8}
                    toneMapped={false}
                  />
                </mesh>
              );
            })
          )}
        </group>
      ))}

      {/* Coiled Copper Cable Drums */}
      {[-7.4, 7.6].map((dx, i) => (
        <group key={i} position={[dx, 0.45, -1.8]} rotation={[0, i === 0 ? 0.4 : -0.5, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.38, 0.38, 0.56, 18]} />
            <meshStandardMaterial
              map={copperTex}
              normalMap={copperNrm}
              normalScale={new THREE.Vector2(1.0, 1.0)}
              metalness={0.9}
              roughness={0.24}
            />
          </mesh>
          {[-0.29, 0.29].map((z) => (
            <mesh key={z} position={[0, 0, z]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.52, 0.52, 0.05, 18]} />
              <meshStandardMaterial color="#78350f" roughness={0.8} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
};

const NeemTree: React.FC<{
  position: [number, number, number];
  scale?: number;
  phase?: number;
  normalAlphaMaps?: boolean;
}> = ({ position, scale = 1, phase = 0, normalAlphaMaps = true }) => {
  const barkTex = useMemo(() => getBarkTexture(), []);
  const barkNrm = useMemo(() => (normalAlphaMaps ? getBarkNormalMap() : null), [normalAlphaMaps]);
  const leafTex = useMemo(() => getNeemLeafClusterTexture(), []);
  const canopyRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (canopyRef.current) {
      const t = clock.elapsedTime + phase;
      canopyRef.current.rotation.z = Math.sin(t * 1.15) * 0.032;
      canopyRef.current.rotation.x = Math.cos(t * 0.9) * 0.022;
    }
  });

  return (
    <group position={position} scale={scale}>
      {/* Trunk with bark normal relief */}
      <mesh position={[0, 1.8, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.24, 0.38, 3.6, 12]} />
        <meshStandardMaterial
          map={barkTex}
          normalMap={barkNrm}
          normalScale={new THREE.Vector2(1.0, 1.0)}
          roughness={0.92}
        />
      </mesh>
      {/* Spreading neem canopy + crisp alpha-cutout compound leaf cards */}
      <group ref={canopyRef} position={[0, 3.7, 0]}>
        {[
          [0, 0.55, 0, 1.75],
          [-1.25, 0.1, 0.4, 1.2],
          [1.3, 0.2, -0.2, 1.28],
          [0.2, 0.15, -1.15, 1.15],
        ].map(([x, y, z, r], i) => (
          <mesh key={i} position={[x, y, z]} castShadow>
            <icosahedronGeometry args={[r, 1]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? '#2f5d32' : '#3e733b'}
              roughness={0.86}
              metalness={0.02}
            />
          </mesh>
        ))}
        {normalAlphaMaps &&
          [
            [-1.7, -0.25, 1.25, 0.35],
            [1.65, -0.15, 1.15, -0.4],
            [0.0, 1.45, 1.25, 0.12],
            [-0.9, 0.9, 1.55, -0.28],
            [0.95, 0.75, 1.45, 0.42],
          ].map(([x, y, z, rz], i) => (
            <mesh key={`leaf-${i}`} position={[x, y, z]} rotation={[0.1, rz * 0.6, rz]}>
              <planeGeometry args={[1.65, 1.65]} />
              <meshStandardMaterial
                map={leafTex}
                alphaTest={0.45}
                side={THREE.DoubleSide}
                roughness={0.72}
              />
            </mesh>
          ))}
      </group>
    </group>
  );
};

const CampusGroundArena: React.FC<{
  blackout: number;
  shadowMapSize: number;
  dustCount: number;
  normalAlphaMaps: boolean;
}> = ({ blackout, shadowMapSize, dustCount, normalAlphaMaps }) => {
  const groundTex = useMemo(() => getCampusGroundTexture(16, 10), []);
  const groundNrm = useMemo(() => (normalAlphaMaps ? getCampusGroundNormalMap(16, 10) : null), [normalAlphaMaps]);
  const brickTex = useMemo(() => getRedBrickTexture(10, 2), []);
  const lightScale = Math.max(0.05, 1 - blackout * 0.93);

  return (
    <group>
      {/* Golden-hour Anantapur sunset sky */}
      <color attach="background" args={[blackout > 0.35 ? '#060711' : '#ea9e5d']} />
      <fog
        attach="fog"
        args={[blackout > 0.35 ? '#060711' : '#df985e', 18, 52]}
      />
      <hemisphereLight args={['#fed7aa', '#5b3c1e', 0.85 * lightScale]} />
      <directionalLight
        position={[-12, 8.5, 6]}
        intensity={2.4 * lightScale}
        color="#ffcb8a"
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={8}
        shadow-camera-bottom={-4}
      />

      {/* Glowing Sunset Disc (HDR emissive glow) */}
      <mesh position={[-12, 5.8, -28]}>
        <circleGeometry args={[3.4, 32]} />
        <meshBasicMaterial
          color={blackout > 0.4 ? '#0f172a' : new THREE.Color('#fef08a').multiplyScalar(1.85)}
          toneMapped={false}
        />
      </mesh>

      {/* Open red-earth & dry-grass ground with normal map */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[52, 40]} />
        <meshStandardMaterial
          map={groundTex}
          normalMap={groundNrm}
          normalScale={new THREE.Vector2(1.0, 1.0)}
          roughness={0.94}
          metalness={0.02}
        />
      </mesh>

      {/* Subtle chalk combat ring lines */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[5.9, 6.08, 48]} />
        <meshBasicMaterial color="#fde68a" transparent opacity={0.45} />
      </mesh>

      {/* Swaying 3D Neem Trees */}
      <NeemTree position={[-7.8, 0, -4.8]} scale={1.15} phase={0} normalAlphaMaps={normalAlphaMaps} />
      <NeemTree position={[7.4, 0, -4.6]} scale={1.25} phase={1.7} normalAlphaMaps={normalAlphaMaps} />
      <NeemTree position={[-1.2, 0, -7.8]} scale={1.38} phase={3.1} normalAlphaMaps={normalAlphaMaps} />
      <NeemTree position={[13.5, 0, -9.5]} scale={1.4} phase={2.2} normalAlphaMaps={normalAlphaMaps} />

      {/* Distant SKUCET Academic Block */}
      <group position={[0, 0, -19]}>
        <mesh position={[0, 3.8, 0]} receiveShadow>
          <boxGeometry args={[26, 7.6, 4.5]} />
          <meshStandardMaterial map={brickTex} roughness={0.86} color="#c98f7a" />
        </mesh>
        {[-9, -5, -1, 3, 7].map((wx) => (
          <mesh key={wx} position={[wx, 4.1, 2.3]}>
            <planeGeometry args={[2.0, 2.1]} />
            <meshStandardMaterial color="#fef3c7" emissive="#f59e0b" emissiveIntensity={1.6} toneMapped={false} />
          </mesh>
        ))}
      </group>

      {/* GPU Shader Floating Golden Dust Motes */}
      <GpuAmbientMotes stageId="campus_ground" count={dustCount} blackout={blackout} />
    </group>
  );
};

export const ArenaEnvironment: React.FC<ArenaProps> = ({
  stageId,
  collegeName,
  blackout,
  heavyPulse,
  shadowMapSize = 512,
  dustCount = 100,
  normalAlphaMaps = true,
  clearcoat = false,
  planarReflections = false,
}) => {
  if (stageId === 'eee_power_lab') {
    return (
      <EeePowerLabArena
        blackout={blackout}
        heavyPulse={heavyPulse}
        shadowMapSize={shadowMapSize}
        normalAlphaMaps={normalAlphaMaps}
        clearcoat={clearcoat}
        planarReflections={planarReflections}
        dustCount={dustCount}
      />
    );
  }
  if (stageId === 'campus_ground') {
    return (
      <CampusGroundArena
        blackout={blackout}
        shadowMapSize={shadowMapSize}
        dustCount={dustCount}
        normalAlphaMaps={normalAlphaMaps}
      />
    );
  }
  return (
    <AcademicCorridorArena
      collegeName={collegeName}
      blackout={blackout}
      shadowMapSize={shadowMapSize}
      normalAlphaMaps={normalAlphaMaps}
      planarReflections={planarReflections}
      dustCount={dustCount}
    />
  );
};
