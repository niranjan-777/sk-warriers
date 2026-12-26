export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  level: QualityLevel;
  label: string;
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  antialias: boolean;
  loadCustomModels: boolean;
  sparkMultiplier: number;
  dustCount: number;
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  low: {
    level: 'low',
    label: 'LOW (FAST)',
    dpr: [1, 1],
    shadows: false,
    shadowMapSize: 256,
    antialias: false,
    // Always keep uploaded custom 3D avatars loaded on EVERY quality level (never swap to default mid-match!)
    loadCustomModels: true,
    sparkMultiplier: 0.45,
    dustCount: 45,
  },
  medium: {
    level: 'medium',
    label: 'BALANCED',
    dpr: [1, 1.25],
    shadows: true,
    shadowMapSize: 512,
    antialias: true,
    loadCustomModels: true,
    sparkMultiplier: 0.75,
    dustCount: 100,
  },
  high: {
    level: 'high',
    label: 'HIGH',
    // Strictly cap DPR at 1.5 across all devices for consistent 60 FPS & thermal safety
    dpr: [1, Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1.5, 1.5)],
    shadows: true,
    shadowMapSize: 512,
    antialias: true,
    loadCustomModels: true,
    sparkMultiplier: 1.0,
    dustCount: 160,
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
