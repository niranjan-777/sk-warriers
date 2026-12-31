import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalize(
  key: string,
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

export function getRedBrickTexture(repeatX = 4, repeatY = 2): THREE.CanvasTexture {
  const key = `red_brick_${repeatX}_${repeatY}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#c8bfb0';
  ctx.fillRect(0, 0, 512, 512);

  const rows = 16;
  const cols = 8;
  const brickH = 512 / rows;
  const brickW = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : brickW * 0.5;
    for (let col = -1; col <= cols; col++) {
      const shade = Math.random();
      const red = 135 + Math.floor(shade * 38);
      const green = 52 + Math.floor(shade * 22);
      const blue = 40 + Math.floor(shade * 16);
      ctx.fillStyle = `rgb(${red},${green},${blue})`;
      ctx.fillRect(col * brickW + offset + 3, r * brickH + 3, brickW - 6, brickH - 6);

      // subtle surface speckle for PBR richness
      for (let s = 0; s < 14; s++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.09)' : 'rgba(255,220,190,0.07)';
        ctx.fillRect(
          col * brickW + offset + 4 + Math.random() * (brickW - 10),
          r * brickH + 4 + Math.random() * (brickH - 8),
          4 + Math.random() * 8,
          2 + Math.random() * 4
        );
      }
    }
  }
  return finalize(key, c, repeatX, repeatY);
}

export function getTerrazzoFloorTexture(repeatX = 10, repeatY = 4): THREE.CanvasTexture {
  const key = `terrazzo_${repeatX}_${repeatY}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#c4c0b6';
  ctx.fillRect(0, 0, 512, 512);

  // Tile grid lines
  ctx.strokeStyle = '#7c786e';
  ctx.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    const pos = i * 128;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(512, pos);
    ctx.stroke();
  }

  // Granite / marble chips
  const colors = ['#78716c', '#57534e', '#e7e5e4', '#a8a29e', '#92400e'];
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = colors[i % colors.length];
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 3.2;
    ctx.fillRect(x, y, r, r * 0.8);
  }

  return finalize(key, c, repeatX, repeatY);
}

export function getLabFloorTexture(repeatX = 8, repeatY = 4): THREE.CanvasTexture {
  const key = `lab_floor_${repeatX}_${repeatY}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 512, 512);

  // Concrete aggregate variation
  for (let i = 0; i < 2500; i++) {
    const v = 40 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${v},${v + 8},${v + 18},0.38)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 4, 4);
  }

  // Subtle epoxy expansion joints
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 508, 508);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  // Yellow hazard floor edge trim
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 488, 512, 16);
  ctx.fillStyle = '#111827';
  for (let x = -32; x < 544; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 488);
    ctx.lineTo(x + 20, 488);
    ctx.lineTo(x + 6, 504);
    ctx.lineTo(x - 14, 504);
    ctx.closePath();
    ctx.fill();
  }

  return finalize(key, c, repeatX, repeatY);
}

export function getCampusGroundTexture(repeatX = 12, repeatY = 8): THREE.CanvasTexture {
  const key = `campus_ground_${repeatX}_${repeatY}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(512, 512);
  // Warm Anantapur red-earth + dry grass blend
  ctx.fillStyle = '#9a714a';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3800; i++) {
    const pick = Math.random();
    if (pick < 0.42) {
      ctx.fillStyle = 'rgba(130, 88, 50, 0.35)';
    } else if (pick < 0.72) {
      ctx.fillStyle = 'rgba(92, 118, 58, 0.28)';
    } else {
      ctx.fillStyle = 'rgba(195, 162, 118, 0.24)';
    }
    const w = 2 + Math.random() * 10;
    const h = 2 + Math.random() * 8;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, w, h);
  }
  return finalize(key, c, repeatX, repeatY);
}

export function getDanger440VTexture(): THREE.CanvasTexture {
  const key = 'danger_440v_sign';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(512, 320);
  // Border frame
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 320);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(14, 14, 484, 292);

  // Diagonal hazard top stripe
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(28, 28, 456, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DANGER', 256, 92);

  // Lightning bolt
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.moveTo(86, 134);
  ctx.lineTo(116, 134);
  ctx.lineTo(96, 180);
  ctx.lineTo(122, 180);
  ctx.lineTo(78, 246);
  ctx.lineTo(90, 196);
  ctx.lineTo(66, 196);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 80px sans-serif';
  ctx.fillText('440V', 304, 212);
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('HIGH VOLTAGE • EEE LAB', 298, 276);

  return finalize(key, c, 1, 1);
}

export function getNoticeBoardTexture(collegeName = 'SKUCET'): THREE.CanvasTexture {
  const key = `notice_board_${collegeName}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(512, 320);
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(0, 0, 512, 320);
  ctx.fillStyle = '#b48252';
  ctx.fillRect(16, 16, 480, 288);

  // Header strip
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(16, 16, 480, 44);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${collegeName.toUpperCase()} • NOTICE BOARD`, 256, 46);

  // Pinned circulars
  const notices = [
    { x: 36, y: 78, w: 132, h: 175, bg: '#fefce8', head: 'MID EXAMS' },
    { x: 190, y: 84, w: 136, h: 145, bg: '#ecfeff', head: '440V LAB' },
    { x: 348, y: 78, w: 128, h: 185, bg: '#fff1f2', head: 'TECH FEST' },
  ];
  for (const n of notices) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(n.x + 5, n.y + 6, n.w, n.h);
    ctx.fillStyle = n.bg;
    ctx.fillRect(n.x, n.y, n.w, n.h);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(n.x + n.w / 2, n.y + 10, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(n.head, n.x + n.w / 2, n.y + 38);
    ctx.fillStyle = '#64748b';
    for (let l = 0; l < 6; l++) {
      ctx.fillRect(n.x + 12, n.y + 56 + l * 16, n.w - 24 - (l % 2) * 18, 5);
    }
  }

  return finalize(key, c, 1, 1);
}

export function getOscilloscopeScreenTexture(): THREE.CanvasTexture {
  const key = 'oscilloscope_screen';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(256, 192);
  ctx.fillStyle = '#041f18';
  ctx.fillRect(0, 0, 256, 192);

  // Graticule grid
  ctx.strokeStyle = 'rgba(34, 197, 94, 0.25)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 192);
    ctx.stroke();
  }
  for (let y = 0; y <= 192; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  // Sine wave trace
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#22c55e';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  for (let x = 0; x <= 256; x += 4) {
    const y = 96 + Math.sin((x / 256) * Math.PI * 4) * 58;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  return finalize(key, c, 1, 1);
}

export function getFabricBumpTexture(): THREE.CanvasTexture {
  const key = 'fabric_bump';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      ctx.fillStyle = (x + y) % 8 === 0 ? '#989898' : '#6c6c6c';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return finalize(key, c, 6, 6, false);
}

export function getBarkTexture(): THREE.CanvasTexture {
  const key = 'neem_bark';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4e3928';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const dark = Math.random() > 0.5;
    ctx.fillStyle = dark ? 'rgba(35,22,12,0.45)' : 'rgba(110,84,58,0.3)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 6, 20 + Math.random() * 44);
  }
  return finalize(key, c, 2, 3);
}

export function getCollegeBannerTexture(collegeName = 'SKUCET ANANTAPUR'): THREE.CanvasTexture {
  const key = `college_banner_${collegeName}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(1024, 192);
  ctx.fillStyle = '#0f2947';
  ctx.fillRect(0, 0, 1024, 192);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillRect(0, 180, 1024, 12);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(collegeName.toUpperCase(), 512, 96);

  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('COLLEGE OF ENGINEERING & TECHNOLOGY • MAIN BLOCK', 512, 146);

  return finalize(key, c, 1, 1);
}

export function getCopperCoilTexture(): THREE.CanvasTexture {
  const key = 'copper_coil';
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(128, 256);
  for (let y = 0; y < 256; y += 8) {
    const g = ctx.createLinearGradient(0, y, 0, y + 8);
    g.addColorStop(0, '#5a2a0c');
    g.addColorStop(0.5, '#d97736');
    g.addColorStop(1, '#431a05');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 128, 8);
  }
  return finalize(key, c, 2, 2);
}

export function getFaceTexture(skinColor: string): THREE.CanvasTexture {
  const key = `default_face_${skinColor}`;
  if (textureCache.has(key)) return textureCache.get(key)!;

  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = skinColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cheekbone / forehead shading
  const rad = ctx.createRadialGradient(128, 120, 20, 128, 130, 120);
  rad.addColorStop(0, 'rgba(255,235,215,0.18)');
  rad.addColorStop(1, 'rgba(50,25,10,0.22)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 256);

  // Eyebrows (determined fighter look)
  ctx.strokeStyle = '#181210';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(74, 102);
  ctx.lineTo(112, 110);
  ctx.moveTo(182, 102);
  ctx.lineTo(144, 110);
  ctx.stroke();

  // Eyes (stylized-real sclera + dark iris + catchlight)
  for (const ex of [94, 162]) {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(ex, 122, 15, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f1612';
    ctx.beginPath();
    ctx.arc(ex, 122, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 2.5, 119, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle nose bridge shadow & mouth
  ctx.strokeStyle = 'rgba(65,30,15,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 124);
  ctx.lineTo(124, 152);
  ctx.lineTo(133, 154);
  ctx.stroke();

  ctx.strokeStyle = '#6b3328';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(106, 178);
  ctx.quadraticCurveTo(128, 186, 150, 175);
  ctx.stroke();

  return finalize(key, c, 1, 1);
}

/**
 * Generates a linear tangent-space Sobel normal map directly from an existing
 * albedo CanvasTexture so brick walls, floors, bark, fabrics, and copper coils
 * gain crisp micro-surface relief with zero extra geometry or network download.
 */
function buildNormalFromTexture(
  key: string,
  src: THREE.CanvasTexture,
  strength = 2.4
): THREE.CanvasTexture {
  if (textureCache.has(key)) return textureCache.get(key)!;
  const srcImg = src.image as HTMLCanvasElement;
  const w = Math.min(256, srcImg.width || 256);
  const h = Math.min(256, srcImg.height || 256);

  const [sc, sctx] = makeCanvas(w, h);
  sctx.drawImage(srcImg, 0, 0, w, h);
  const pixels = sctx.getImageData(0, 0, w, h).data;

  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    height[i] = (pixels[o] * 0.299 + pixels[o + 1] * 0.587 + pixels[o + 2] * 0.114) / 255;
  }

  const [nc, nctx] = makeCanvas(w, h);
  const out = nctx.createImageData(w, h);
  const od = out.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return height[wy * w + wx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const inv = 1.0 / Math.hypot(dx, dy, dz);

      const o = (y * w + x) * 4;
      od[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      od[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      od[o + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      od[o + 3] = 255;
    }
  }
  nctx.putImageData(out, 0, 0);
  return finalize(key, nc, src.repeat.x, src.repeat.y, false);
}

export function getRedBrickNormalMap(repeatX = 4, repeatY = 2): THREE.CanvasTexture {
  const base = getRedBrickTexture(repeatX, repeatY);
  return buildNormalFromTexture(`nrm_brick_${repeatX}_${repeatY}`, base, 3.2);
}

export function getTerrazzoNormalMap(repeatX = 10, repeatY = 4): THREE.CanvasTexture {
  const base = getTerrazzoFloorTexture(repeatX, repeatY);
  return buildNormalFromTexture(`nrm_terrazzo_${repeatX}_${repeatY}`, base, 1.5);
}

export function getLabFloorNormalMap(repeatX = 8, repeatY = 4): THREE.CanvasTexture {
  const base = getLabFloorTexture(repeatX, repeatY);
  return buildNormalFromTexture(`nrm_lab_${repeatX}_${repeatY}`, base, 2.0);
}

export function getCampusGroundNormalMap(repeatX = 16, repeatY = 10): THREE.CanvasTexture {
  const base = getCampusGroundTexture(repeatX, repeatY);
  return buildNormalFromTexture(`nrm_ground_${repeatX}_${repeatY}`, base, 3.4);
}

export function getCopperCoilNormalMap(): THREE.CanvasTexture {
  const base = getCopperCoilTexture();
  return buildNormalFromTexture('nrm_copper_coil', base, 3.8);
}

export function getBarkNormalMap(): THREE.CanvasTexture {
  const base = getBarkTexture();
  return buildNormalFromTexture('nrm_bark', base, 3.6);
}

export function getFabricNormalMap(): THREE.CanvasTexture {
  const key = 'nrm_fabric_weave';
  if (textureCache.has(key)) return textureCache.get(key)!;
  const [c, ctx] = makeCanvas(128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const warp = ((x + y) & 2) === 0;
      const nx = warp ? 156 : 102;
      const ny = warp ? 108 : 152;
      ctx.fillStyle = `rgb(${nx},${ny},240)`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return finalize(key, c, 4, 4, false);
}

export function getMetalPanelNormalMap(): THREE.CanvasTexture {
  const key = 'nrm_metal_panel';
  if (textureCache.has(key)) return textureCache.get(key)!;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle recessed border seam + corner rivets
  ctx.strokeStyle = 'rgb(80,80,220)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 236, 236);
  for (const [rx, ry] of [
    [22, 22],
    [234, 22],
    [22, 234],
    [234, 234],
    [128, 22],
    [128, 234],
  ]) {
    const g = ctx.createRadialGradient(rx - 2, ry - 2, 1, rx, ry, 7);
    g.addColorStop(0, 'rgb(190,190,255)');
    g.addColorStop(1, 'rgb(95,95,230)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalize(key, c, 1, 1, false);
}

/** Alpha-cutout chain-link / electrical safety grate texture (alphaTest >= 0.45) */
export function getElectricalGrateAlphaTexture(repeatX = 3, repeatY = 2): THREE.CanvasTexture {
  const key = `grate_alpha_${repeatX}_${repeatY}`;
  if (textureCache.has(key)) return textureCache.get(key)!;
  const [c, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  for (let i = -128; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  // Thin border frame bars
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, 128, 128);
  return finalize(key, c, repeatX, repeatY, false);
}

/** Alpha-cutout neem foliage branch cluster for crisp campus canopy cards */
export function getNeemLeafClusterTexture(): THREE.CanvasTexture {
  const key = 'neem_leaf_cluster';
  if (textureCache.has(key)) return textureCache.get(key)!;
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  // Central woody stem
  ctx.strokeStyle = '#4b3621';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(128, 240);
  ctx.quadraticCurveTo(120, 140, 130, 32);
  ctx.stroke();

  // Compound curved neem leaflets radiating cleanly
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const side = i % 2 === 0 ? -1 : 1;
    const sx = 126 + side * 4;
    const sy = 212 - t * 165;
    const ang = side * (0.65 + (1 - t) * 0.45) - 0.15;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ang);
    const len = 62 * (0.55 + Math.sin(t * Math.PI) * 0.55);
    const g = ctx.createLinearGradient(0, -14, len, 14);
    g.addColorStop(0, '#27592a');
    g.addColorStop(0.55, '#3e7f3a');
    g.addColorStop(1, '#68a647');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.42, -16, len, -2);
    ctx.quadraticCurveTo(len * 0.48, 16, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  return finalize(key, c, 1, 1, true);
}

/** Soft radial alpha mask for energy aura rings & dust motes */
export function getAuraFadeAlphaTexture(): THREE.CanvasTexture {
  const key = 'aura_fade_alpha';
  if (textureCache.has(key)) return textureCache.get(key)!;
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.85, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finalize(key, c, 1, 1, false);
}
