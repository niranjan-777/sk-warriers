export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  level: QualityLevel;
  label: string;
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  antialias: boolean;
  loadCustomModels: boolean;
  normalAlphaMaps: boolean;
  ibl: boolean;
  clearcoat: boolean;
  planarReflections: boolean;
  gpuParticles: boolean;
  volumetricLight: boolean;
  bloom: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  motionBlur: boolean;
  sparkMultiplier: number;
  dustCount: number;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    level: 'low',
    label: 'LOW (FAST)',
    dpr: [1, 1],
    shadows: true,
    shadowMapSize: 512,
    antialias: false,
    // Always keep uploaded custom 3D avatars & full audio active across EVERY tier!
    loadCustomModels: true,
    normalAlphaMaps: true,
    ibl: false,
    clearcoat: false,
    planarReflections: false,
    gpuParticles: true,
    volumetricLight: false,
    bloom: false,
    bloomStrength: 0,
    bloomThreshold: 1.0,
    bloomRadius: 0,
    motionBlur: false,
    sparkMultiplier: 0.45,
    dustCount: 48,
  },
  medium: {
    level: 'medium',
    label: 'BALANCED',
    dpr: [1, 1.25],
    shadows: true,
    shadowMapSize: 1024,
    antialias: true,
    loadCustomModels: true,
    normalAlphaMaps: true,
    ibl: true,
    clearcoat: true,
    planarReflections: false,
    gpuParticles: true,
    volumetricLight: false,
    bloom: true,
    bloomStrength: 0.4,
    bloomThreshold: 0.96,
    bloomRadius: 0.34,
    motionBlur: false,
    sparkMultiplier: 0.78,
    dustCount: 110,
  },
  high: {
    level: 'high',
    label: 'HIGH',
    // Cap DPR at 1.5 across all devices for crisp 60 FPS & thermal safety
    dpr: [1, Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1.5, 1.5)],
    shadows: true,
    shadowMapSize: 1024,
    antialias: true,
    loadCustomModels: true,
    normalAlphaMaps: true,
    ibl: true,
    clearcoat: true,
    planarReflections: true,
    gpuParticles: true,
    volumetricLight: true,
    bloom: true,
    bloomStrength: 0.72,
    bloomThreshold: 0.9,
    bloomRadius: 0.46,
    motionBlur: true,
    sparkMultiplier: 1.0,
    dustCount: 180,
  },
};

const STORAGE_KEY = 'volt_quality_level';

export function detectDefaultQuality(): QualityLevel {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as QualityLevel | null;
    if (saved && saved in QUALITY_PRESETS) return saved;
  } catch {
    // ignore storage errors
  }

  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const smallScreen = Math.min(window.innerWidth, window.innerHeight) <= 560;
  const lowMem =
    typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory === 'number' &&
    ((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) <= 4;
  const lowCpu = (navigator.hardwareConcurrency || 8) <= 4;

  if ((isTouch && smallScreen) || lowMem) return 'low';
  if (isTouch || lowCpu) return 'medium';
  return 'high';
}

export function saveQualityLevel(level: QualityLevel) {
  try {
    localStorage.setItem(STORAGE_KEY, level);
  } catch {
    // ignore
  }
}

export function nextQualityLevel(curr: QualityLevel): QualityLevel {
  if (curr === 'low') return 'medium';
  if (curr === 'medium') return 'high';
  return 'low';
}
