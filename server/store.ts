import fs from 'fs';
import path from 'path';
import { DEFAULT_CONFIG, DEFAULT_FIGHTERS, LEGACY_STARTER_IDS } from './defaultData';
import { FighterConfig, GameConfig } from './types';

export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), 'data');
export const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(process.cwd(), 'uploads');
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
    // Permanently purge legacy starter fighters (Arjun, Surya, Kavya, Divya) across restarts
    // and ensure the 8 custom SKUCET GLB fighters are the sole default roster!
    if (fs.existsSync(FIGHTERS_PATH)) {
      const loaded = this.loadJson<FighterConfig[]>(FIGHTERS_PATH, DEFAULT_FIGHTERS);
      const cleaned = loaded.filter((f) => !LEGACY_STARTER_IDS.has(f.id));
      this.fighters = cleaned.length > 0 ? cleaned : structuredClone(DEFAULT_FIGHTERS);
      if (this.meta.defaultsReplaced) {
        const customOnly = this.fighters.filter(
          (f) => !DEFAULT_FIGHTER_IDS.has(f.id) || Boolean(f.customModelUrl)
        );
        if (customOnly.length > 0) this.fighters = customOnly;
      }
    } else {
      this.fighters = structuredClone(DEFAULT_FIGHTERS);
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
    const cleanTitle = String(next.gameTitle || '').trim() || DEFAULT_CONFIG.gameTitle;
    const cleanCollege = String(next.collegeName || '').trim() || DEFAULT_CONFIG.collegeName;
    this.config = {
      ...DEFAULT_CONFIG,
      ...next,
      gameTitle: cleanTitle,
      collegeName: cleanCollege,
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

  private collectFighterUrls(f: FighterConfig): string[] {
    return [
      f.customModelUrl,
      f.customHeadModelUrl,
      f.customFaceTextureUrl,
      f.customIntroAnimUrl,
      f.customSpecialAnimUrl,
      f.specialSfxUrl,
      f.introSongUrl,
      ...Object.values(f.voices || {}).map((v) => v?.audioUrl),
    ].filter((u): u is string => Boolean(u && u.startsWith('/uploads/')));
  }

  private removeOrphanUploads(candidateUrls: string[]) {
    const stillUsed = new Set(this.fighters.flatMap((f) => this.collectFighterUrls(f)));
    for (const url of candidateUrls) {
      if (stillUsed.has(url)) continue;
      try {
        const rel = url.replace(/^\/uploads\//, '');
        const resolved = path.resolve(UPLOADS_DIR, rel);
        if (resolved.startsWith(UPLOADS_DIR) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
      } catch {
        // ignore cleanup errors
      }
    }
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
    const prevUrls = this.fighters.flatMap((f) => this.collectFighterUrls(f));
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
    const saved = this.saveFighters(this.fighters);
    this.removeOrphanUploads(prevUrls);
    return saved;
  }

  public deleteFighter(id: string): FighterConfig[] {
    if (this.fighters.length <= 1) {
      throw new Error('At least 1 fighter must remain in the roster.');
    }
    const removed = this.fighters.find((f) => f.id === id);
    const removedUrls = removed ? this.collectFighterUrls(removed) : [];
    const next = this.fighters.filter((f) => f.id !== id);
    const saved = this.saveFighters(next);
    this.removeOrphanUploads(removedUrls);
    return saved;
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
