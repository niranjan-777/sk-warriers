#!/usr/bin/env node
/**
 * Extracts & optimizes all 8 SKUCET fighter FBX avatars into lightweight,
 * mobile-ready Meshopt + WebP (<=1024x1024) .glb files inside app/public/models/.
 *
 * Supports both already-extracted folders (<src>/<folder>/avatar/model.fbx)
 * and .zip archives (<src>/<zip> containing avatar/model.fbx).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import AdmZip from 'adm-zip';
import fbx2gltf from 'fbx2gltf';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'app', 'public', 'models');

const CANDIDATE_SOURCES = [
  process.env.AVATAR_SOURCE_DIR,
  path.join(ROOT, 'raw-avatars'),
  'D:\\avathar',
].filter(Boolean);

const AVATARS = [
  { id: 'rajesh', name: 'Rajesh', folder: 'rajesh', zip: 'rajesh.zip' },
  { id: 'vani', name: 'Vani', folder: 'vani', zip: 'vani.zip' },
  { id: 'dude', name: 'Dude', folder: 'dude', zip: 'dude.zip' },
  { id: 'shahsa', name: 'Shahsa', folder: 'shahsa', zip: 'shahsa.zip' },
  { id: 'babaie', name: 'Babaie', folder: 'babaie', zip: 'babaie.zip' },
  { id: 'ammu', name: 'Ammu', folder: 'ammu', zip: 'ammu.zip' },
  { id: 'chakri', name: 'Chakri', folder: 'chakri', zip: 'chakri.zip' },
  { id: 'babu', name: 'Babu', folder: 'babu', zip: 'avatar (1).zip' },
];

function resolveFbxPath(item, tempDir) {
  for (const srcDir of CANDIDATE_SOURCES) {
    if (!fs.existsSync(srcDir)) continue;

    // 1) Already-extracted folder (<src>/<folder>/avatar/model.fbx or model.fbx)
    const directCandidates = [
      path.join(srcDir, item.folder, 'avatar', 'model.fbx'),
      path.join(srcDir, item.folder, 'model.fbx'),
    ];
    for (const c of directCandidates) {
      if (fs.existsSync(c)) {
        return { fbxPath: c, origin: c };
      }
    }

    // 2) Zip archive (<src>/<zip> containing avatar/model.fbx)
    const zipCandidates = [
      path.join(srcDir, item.zip),
      path.join(srcDir, `${item.id}.zip`),
    ];
    for (const zPath of zipCandidates) {
      if (!fs.existsSync(zPath)) continue;
      const zip = new AdmZip(zPath);
      const entries = zip.getEntries();
      const target =
        entries.find((e) => e.entryName.replace(/\\/g, '/').toLowerCase().endsWith('avatar/model.fbx')) ||
        entries.find((e) => e.entryName.toLowerCase().endsWith('.fbx'));
      if (!target) {
        throw new Error(`No .fbx file found inside ${zPath}`);
      }
      const extractDir = path.join(tempDir, item.id);
      fs.mkdirSync(extractDir, { recursive: true });
      const outFbx = path.join(extractDir, 'model.fbx');
      fs.writeFileSync(outFbx, target.getData());
      return { fbxPath: outFbx, origin: `${zPath}!/${target.entryName}` };
    }
  }
  throw new Error(
    `Could not locate FBX for "${item.name}" in any of: ${CANDIDATE_SOURCES.join(', ')}`
  );
}

function summarizeDocument(doc) {
  const root = doc.getRoot();
  let triangles = 0;
  let vertices = 0;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const idx = prim.getIndices();
      if (pos) vertices += pos.getCount();
      if (idx) triangles += Math.floor(idx.getCount() / 3);
      else if (pos) triangles += Math.floor(pos.getCount() / 3);
    }
  }
  const skins = root.listSkins();
  const jointNames = new Set();
  for (const skin of skins) {
    for (const j of skin.listJoints()) {
      if (j.getName()) jointNames.add(j.getName());
    }
  }
  const textures = root.listTextures().map((t) => ({
    name: t.getName() || 'tex',
    mime: t.getMimeType(),
    size: t.getSize(),
    bytes: t.getImage()?.byteLength || 0,
  }));
  return {
    meshes: root.listMeshes().length,
    vertices,
    triangles,
    skins: skins.length,
    joints: jointNames.size,
    sampleJoints: Array.from(jointNames).slice(0, 12),
    textures,
  };
}

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await MeshoptEncoder.ready;

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
    });

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skucet-avatars-'));
  console.log(`Source search order: ${CANDIDATE_SOURCES.join(' -> ')}`);
  console.log(`Output directory:    ${OUT_DIR}\n`);

  const summary = [];
  try {
    for (const item of AVATARS) {
      const t0 = Date.now();
      const { fbxPath, origin } = resolveFbxPath(item, tempDir);
      const srcBytes = fs.statSync(fbxPath).size;
      const rawGlb = path.join(tempDir, `${item.id}.raw.glb`);
      const outGlb = path.join(OUT_DIR, `${item.id}.glb`);

      console.log(`[${item.name}] Converting ${origin} (${fmtMB(srcBytes)})...`);
      await fbx2gltf(fbxPath, rawGlb, ['--binary', '--pbr-metallic-roughness']);

      const rawBytes = fs.statSync(rawGlb).size;
      const doc = await io.read(rawGlb);
      const before = summarizeDocument(doc);

      await doc.transform(
        dedup(),
        prune(),
        textureCompress({
          encoder: sharp,
          targetFormat: 'webp',
          resize: [1024, 1024],
          quality: 80,
        }),
        meshopt({
          encoder: MeshoptEncoder,
          level: 'medium',
        })
      );

      await io.write(outGlb, doc);
      const finalBytes = fs.statSync(outGlb).size;
      const after = summarizeDocument(doc);
      const sec = ((Date.now() - t0) / 1000).toFixed(1);

      console.log(
        `  -> ${path.relative(ROOT, outGlb)} | ${fmtMB(srcBytes)} FBX -> ${fmtMB(rawBytes)} raw GLB -> ${fmtMB(finalBytes)} optimized (${sec}s)`
      );
      console.log(
        `     tris=${after.triangles} | skins=${after.skins} | joints=${after.joints} | textures=${after.textures.length} (max ${Math.max(0, ...after.textures.flatMap((t) => t.size || [0]))}px)`
      );
      console.log(`     joints sample: ${before.sampleJoints.join(', ')}`);

      summary.push({
        id: item.id,
        name: item.name,
        srcMB: Number((srcBytes / (1024 * 1024)).toFixed(2)),
        outMB: Number((finalBytes / (1024 * 1024)).toFixed(2)),
        triangles: after.triangles,
        joints: after.joints,
        textures: after.textures.length,
      });
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  console.log('\n=== Avatar Optimization Summary ===');
  console.table(summary);
}

main().catch((err) => {
  console.error('\nAvatar optimization failed:', err);
  process.exit(1);
});
