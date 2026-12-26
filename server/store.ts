import fs from 'fs';
import path from 'path';
import { DEFAULT_CONFIG, DEFAULT_FIGHTERS } from './defaultData';
import { FighterConfig, GameConfig } from './types';

export const DATA_DIR = path.join(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(process.cwd(), 'uploads');
export const MODELS_DIR = path.join(UPLOADS_DIR, 'models');
export const TEXTURES_DIR = path.join(UPLOADS_DIR, 'textures');
export const AUDIO_DIR = path.join(UPLOADS_DIR, 'audio');

const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const FIGHTERS_PATH = path.join(DATA_DIR, 'fighters.json');
const META_PATH = path.join(DATA_DIR, 'meta.json');

export const DEFAULT_FIGHTER_IDS = new Set(DEFAULT_FIGHTERS.map((f) => f.id));

interface StoreMeta {
  defaultsReplaced: boolean;
}

export function ensureDirs() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, MODELS_DIR, TEXTURES_DIR, AUDIO_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

class Store {
  private config: GameConfig;
  private fighters: FighterConfig[];
  private meta: StoreMeta;

  constructor() {
    ensureDirs();
    this.meta = this.loadJson<StoreMeta>(META_PATH, { defaultsReplaced: false });
    this.config = this.loadJson<GameConfig>(CONFIG_PATH, DEFAULT_CONFIG);
    // Respect permanent default replacement across server restarts!
    if (fs.existsSync(FIGHTERS_PATH)) {
      this.fighters = this.loadJson<FighterConfig[]>(FIGHTERS_PATH, this.meta.defaultsReplaced ? [] : DEFAULT_FIGHTERS);
      if (this.meta.defaultsReplaced) {
        this.fighters = this.fighters.filter(
          (f) => !DEFAULT_FIGHTER_IDS.has(f.id) || Boolean(f.customModelUrl)
        );
      }
    } else {
      this.fighters = this.meta.defaultsReplaced ? [] : structuredClone(DEFAULT_FIGHTERS);
    }
    this.saveConfig(this.config);
    this.saveFighters(this.fighters);
    this.saveMeta();
  }

  private saveMeta() {
    fs.writeFileSync(META_PATH, JSON.stringify(this.meta, null, 2), 'utf-8');
  }

  public getMeta(): StoreMeta {
    return this.meta;
  }

  private loadJson<T>(filePath: string, fallback: T): T {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        return JSON.parse(raw) as T;
      }
    } catch (err) {
      console.warn(`[store] Failed reading ${filePath}, using defaults`, err);
    }
    return structuredClone(fallback);
  }

  public getConfig(): GameConfig {
    return this.config;
  }

  public saveConfig(next: GameConfig): GameConfig {
    this.config = {
      ...DEFAULT_CONFIG,
      ...next,
      announcerSlang: {
        ...DEFAULT_CONFIG.announcerSlang,
        ...(next.announcerSlang || {}),
      },
      stages: next.stages?.length ? next.stages : DEFAULT_CONFIG.stages,
      weapons: next.weapons?.length ? next.weapons : DEFAULT_CONFIG.weapons,
      emotes: next.emotes?.length ? next.emotes : DEFAULT_CONFIG.emotes,
    };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(this.config, null, 2), 'utf-8');
    return this.config;
  }

  public getFighters(): FighterConfig[] {
    return this.fighters;
  }

  public getFighterById(id: string): FighterConfig | undefined {
    return this.fighters.find((f) => f.id === id);
  }

  public saveFighters(next: FighterConfig[]): FighterConfig[] {
    this.fighters = next;
    fs.writeFileSync(FIGHTERS_PATH, JSON.stringify(this.fighters, null, 2), 'utf-8');
    return this.fighters;
  }

  public upsertFighter(fighter: FighterConfig, replaceDefaults = false): FighterConfig[] {
    if (replaceDefaults && fighter.customModelUrl) {
      // Permanently purge built-in starter fighters that have no custom model uploaded
      this.fighters = this.fighters.filter(
        (f) => f.id === fighter.id || !DEFAULT_FIGHTER_IDS.has(f.id) || Boolean(f.customModelUrl)
      );
      this.meta.defaultsReplaced = true;
      this.saveMeta();
    }
    const idx = this.fighters.findIndex((f) => f.id === fighter.id);
    if (idx >= 0) {
      this.fighters[idx] = fighter;
    } else {
      this.fighters.push(fighter);
    }
    return this.saveFighters(this.fighters);
  }

  public deleteFighter(id: string): FighterConfig[] {
    if (this.fighters.length <= 1) {
      throw new Error('At least 1 fighter must remain in the roster.');
    }
    const next = this.fighters.filter((f) => f.id !== id);
    return this.saveFighters(next);
  }

  public resetDefaults(): { config: GameConfig; fighters: FighterConfig[] } {
    this.meta.defaultsReplaced = false;
    this.saveMeta();
    this.saveConfig(structuredClone(DEFAULT_CONFIG));
    this.saveFighters(structuredClone(DEFAULT_FIGHTERS));
    return { config: this.config, fighters: this.fighters };
  }
}

export const store = new Store();
