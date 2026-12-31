import React from 'react';
import { Save } from 'lucide-react';
import { GameConfig } from '../types';

interface BrandingTabProps {
  config: GameConfig;
  onChange: (next: GameConfig) => void;
  onSave: () => void;
  saving: boolean;
}

export const BrandingTab: React.FC<BrandingTabProps> = ({
  config,
  onChange,
  onSave,
  saving,
}) => {
  const updateField = <K extends keyof GameConfig>(key: K, value: GameConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const updateSlang = (key: keyof GameConfig['announcerSlang'], raw: string) => {
    const list = raw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    onChange({
      ...config,
      announcerSlang: { ...config.announcerSlang, [key]: list },
    });
  };

  const inputCls =
    'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold uppercase text-white">
            Global Branding & Live Copy
          </h2>
          <p className="text-xs text-slate-400">
            Changes broadcast instantly to all live 1v1 lobbies and arenas.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-amber-400 px-5 py-2.5 font-hud text-sm font-bold uppercase text-slate-950 shadow-lg hover:brightness-110 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Publishing...' : 'Publish Live'}
        </button>
      </div>

      {/* Core Branding */}
      <div className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Game Title</span>
          <input
            className={inputCls}
            value={config.gameTitle}
            onChange={(e) => updateField('gameTitle', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">College Name</span>
          <input
            className={inputCls}
            value={config.collegeName}
            onChange={(e) => updateField('collegeName', e.target.value)}
          />
        </label>
        <label className="space-y-1 sm:col-span-2 lg:col-span-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Tagline</span>
          <input
            className={inputCls}
            value={config.tagline}
            onChange={(e) => updateField('tagline', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Round Banner Prefix</span>
          <input
            className={inputCls}
            value={config.roundBannerPrefix}
            onChange={(e) => updateField('roundBannerPrefix', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Fight Start Text</span>
          <input
            className={inputCls}
            value={config.fightBannerText}
            onChange={(e) => updateField('fightBannerText', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">KO Banner Text</span>
          <input
            className={inputCls}
            value={config.koBannerText}
            onChange={(e) => updateField('koBannerText', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Short Circuit KO Text</span>
          <input
            className={inputCls}
            value={config.shortCircuitBannerText}
            onChange={(e) => updateField('shortCircuitBannerText', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Special Move Name</span>
          <input
            className={inputCls}
            value={config.specialMoveName}
            onChange={(e) => updateField('specialMoveName', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Special Meter Label</span>
          <input
            className={inputCls}
            value={config.specialMeterLabel}
            onChange={(e) => updateField('specialMeterLabel', e.target.value)}
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold uppercase text-slate-400">Between-Round KO Delay (ms)</span>
          <input
            type="number"
            min={2000}
            max={8000}
            step={200}
            className={inputCls}
            value={config.rematchDelayMs}
            onChange={(e) => updateField('rematchDelayMs', Number(e.target.value) || 3600)}
          />
        </label>
      </div>

      {/* Winner Celebration Duration (Global Auto-Sync + Manual 2-15s Override) */}
      <div className="space-y-3 rounded-2xl border border-amber-400/35 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-hud text-sm font-bold uppercase tracking-wider text-amber-300">
              Winner Celebration Duration (Best-of-3 Final Dance)
            </h3>
            <p className="text-xs text-slate-400">
              Priority when Auto-Sync is ON: Victory Voice MP3 → Intro Song MP3 → built-in 2s synth beat (clamped 2s–15s).
            </p>
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-cyan-400/45 bg-cyan-500/10 px-3 py-2 text-xs font-bold uppercase text-cyan-200">
            <input
              type="checkbox"
              className="h-4 w-4 accent-cyan-400"
              checked={config.winnerAutoSyncAudio !== false}
              onChange={(e) => updateField('winnerAutoSyncAudio', e.target.checked)}
            />
            Auto-Sync to Audio Length
          </label>
        </div>

        <div className={`space-y-1.5 ${config.winnerAutoSyncAudio !== false ? 'opacity-55' : ''}`}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase text-slate-300">
              Manual Override Slider (used when Auto-Sync is OFF)
            </span>
            <span className="font-hud text-sm font-bold text-amber-300">
              {(config.winnerDurationSec ?? 4).toFixed(1)}s
            </span>
          </div>
          <input
            type="range"
            min={2}
            max={15}
            step={0.5}
            value={config.winnerDurationSec ?? 4}
            onChange={(e) => updateField('winnerDurationSec', Number(e.target.value))}
            className="w-full accent-amber-400"
          />
          <div className="flex justify-between text-[10px] text-slate-500">
            <span>2s</span>
            <span>6s</span>
            <span>10s</span>
            <span>15s</span>
          </div>
        </div>
      </div>

      {/* Stage Names */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="font-hud text-sm font-bold uppercase tracking-wider text-amber-300">
          Arena Stage Names
        </h3>
        <div className="grid gap-3 md:grid-cols-3">
          {config.stages.map((st, idx) => (
            <div key={st.id} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-bold uppercase text-cyan-400">{st.id}</div>
              <input
                className={inputCls}
                value={st.name}
                onChange={(e) => {
                  const next = config.stages.slice();
                  next[idx] = { ...st, name: e.target.value };
                  updateField('stages', next);
                }}
              />
              <input
                className={inputCls}
                value={st.subtitle}
                onChange={(e) => {
                  const next = config.stages.slice();
                  next[idx] = { ...st, subtitle: e.target.value };
                  updateField('stages', next);
                }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Weapon Names */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="font-hud text-sm font-bold uppercase tracking-wider text-amber-300">
          Electrical Lab Weapon Names
        </h3>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {config.weapons.map((w, idx) => (
            <div key={w.id} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="text-[10px] font-bold uppercase text-cyan-400">{w.id}</div>
              <input
                className={inputCls}
                value={w.name}
                onChange={(e) => {
                  const next = config.weapons.slice();
                  next[idx] = { ...w, name: e.target.value };
                  updateField('weapons', next);
                }}
              />
              <input
                className={inputCls}
                placeholder="Short label"
                value={w.shortLabel}
                onChange={(e) => {
                  const next = config.weapons.slice();
                  next[idx] = { ...w, shortLabel: e.target.value };
                  updateField('weapons', next);
                }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Rayalaseema Announcer Slang */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="font-hud text-sm font-bold uppercase tracking-wider text-amber-300">
          Rayalaseema Announcer Slang (one line per phrase)
        </h3>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {(['intro', 'combo', 'heavy', 'block', 'special', 'ko'] as const).map((k) => (
            <label key={k} className="space-y-1">
              <span className="text-xs font-semibold uppercase text-cyan-300">{k}</span>
              <textarea
                rows={4}
                className={inputCls}
                value={(config.announcerSlang[k] || []).join('\n')}
                onChange={(e) => updateSlang(k, e.target.value)}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Emote Wheel Phrases */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="font-hud text-sm font-bold uppercase tracking-wider text-amber-300">
          In-Match Emote / Slang Wheel
        </h3>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {config.emotes.map((em, idx) => (
            <div key={em.id} className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <input
                className={inputCls}
                value={em.label}
                placeholder="Button label"
                onChange={(e) => {
                  const next = config.emotes.slice();
                  next[idx] = { ...em, label: e.target.value };
                  updateField('emotes', next);
                }}
              />
              <input
                className={inputCls}
                value={em.text}
                placeholder="Speech bubble slang"
                onChange={(e) => {
                  const next = config.emotes.slice();
                  next[idx] = { ...em, text: e.target.value };
                  updateField('emotes', next);
                }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
