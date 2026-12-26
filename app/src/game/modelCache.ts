import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface CachedModelEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  url: string;
}

const modelCache = new Map<string, CachedModelEntry>();
const inflightLoads = new Map<string, Promise<CachedModelEntry>>();

/**
 * Loads a custom .glb/.gltf/.fbx avatar ONCE, normalizes its height to 1.85m,
 * and pins the template in memory for the entire match session so fighters
 * NEVER disappear, flicker, or re-download between rounds, hits, dashes, or KOs.
 */
export function loadAndPinModel(url: string): Promise<CachedModelEntry> {
  const cached = modelCache.get(url);
  if (cached) return Promise.resolve(cached);

  const pending = inflightLoads.get(url);
  if (pending) return pending;

  const isFbx = url.toLowerCase().split('?')[0].endsWith('.fbx');

  const promise = new Promise<CachedModelEntry>((resolve, reject) => {
    const finalize = (rawScene: THREE.Group, animations: THREE.AnimationClip[]) => {
      const box = new THREE.Box3().setFromObject(rawScene);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.01) {
        const s = 1.85 / size.y;
        rawScene.scale.setScalar(s);
        box.setFromObject(rawScene);
      }
      rawScene.position.y -= box.min.y;
      rawScene.userData.baseRootY = rawScene.position.y;
      rawScene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      const entry: CachedModelEntry = { scene: rawScene, animations: animations || [], url };
      modelCache.set(url, entry);
      inflightLoads.delete(url);
      resolve(entry);
    };

    const onError = (err: unknown) => {
      inflightLoads.delete(url);
      reject(err);
    };

    if (isFbx) {
      new FBXLoader().load(url, (fbx) => finalize(fbx, fbx.animations || []), undefined, onError);
    } else {
      new GLTFLoader().load(
        url,
        (gltf) => finalize(gltf.scene, gltf.animations || []),
        undefined,
        onError
      );
    }
  });

  inflightLoads.set(url, promise);
  return promise;
}

/**
 * Returns an independent skeleton clone of a pinned model so two slots
 * or CMS preview never fight over the same bones/transforms.
 */
export function instantiateCachedModel(entry: CachedModelEntry): THREE.Group {
  const cloned = cloneSkinned(entry.scene) as THREE.Group;
  cloned.userData.baseRootY = entry.scene.userData.baseRootY ?? 0;
  return cloned;
}

export function getCachedModel(url: string): CachedModelEntry | undefined {
  return modelCache.get(url);
}

/**
 * Disposes all pinned custom models — call ONLY when explicitly leaving a room
 * or resetting CMS previews, NEVER mid-fight.
 */
export function clearModelCacheExcept(keepUrls: string[] = []) {
  const keep = new Set(keepUrls);
  for (const [url, entry] of modelCache.entries()) {
    if (keep.has(url)) continue;
    entry.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) mat.dispose();
      }
    });
    modelCache.delete(url);
  }
}
