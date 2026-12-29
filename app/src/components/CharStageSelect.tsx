import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FastForward,
  LogOut,
  Share2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { INTRO_ANIM_PRESETS } from '../game/introAnims';
import {
  AiDifficulty,
  FighterAnimState,
  FighterConfig,
  GameConfig,
  RoomStateSnapshot,
  StageId,
} from '../types';

interface CharStageSelectProps {
  config: GameConfig;
  fighters: FighterConfig[];
  roomState: RoomStateSnapshot;
  mySlot: 0 | 1;
  pingMs: number;
  muted: boolean;
  onToggleMute: () => void;
  onSelectFighter: (fighterId: string) => void;
  onSelectStage: (stageId: StageId) => void;
  onSetAiConfig?: (opts: { difficulty?: AiDifficulty; aiFighterId?: string }) => void;
  onSpotlightChange?: (fighterId: string, anim: FighterAnimState, slideDir?: -1 | 0 | 1) => void;
  onToggleReady: (ready: boolean) => void;
  onLeaveRoom: () => void;
}

/**
 * Swipeable Slide-In 3D Character Select Lobby:
 * - Hero 3D fighter stands on a dramatic spotlight pedestal on the left/center
 * - Swiping or tapping arrows slides between fighters, triggering each fighter's
 *   signature dance/aura-walk animation AND up to 5-second intro song (.mp3)
 * - Includes an instant "Skip Intro" button to stop song & preview straight away
 */
export const CharStageSelect: React.FC<CharStageSelectProps> = ({
  config,
  fighters,
  roomState,
  mySlot,
  pingMs,
  muted,
  onToggleMute,
  onSelectFighter,
  onSelectStage,
  onSetAiConfig,
  onSpotlightChange,
  onToggleReady,
  onLeaveRoom,
}) => {
  const [copied, setCopied] = useState(false);
  const [pickTarget, setPickTarget] = useState<'player' | 'cpu'>('player');
  const [introPlaying, setIntroPlaying] = useState(false);
  const [activeAnim, setActiveAnim] = useState<FighterAnimState>('aura_walk');
  const touchStartX = useRef<number | null>(null);
  const introTimerRef = useRef<number | null>(null);

  const me = roomState.players[mySlot];
  const opp = roomState.players[(1 - mySlot) as 0 | 1];
  const activeSlotFighterId =
    roomState.isAiMode && pickTarget === 'cpu' ? opp?.fighterId : me?.fighterId;
  const activeIdx = Math.max(
    0,
    fighters.findIndex((f) => f.id === activeSlotFighterId)
  );
  const activeFighter = fighters[activeIdx] || fighters[0];

  const triggerShowcase = (
    fighter: FighterConfig,
    overrideAnim?: FighterAnimState,
    slideDir: -1 | 0 | 1 = 0
  ) => {
    const anim = overrideAnim || fighter.introAnimId || 'aura_walk';
    setActiveAnim(anim);
    onSpotlightChange?.(fighter.id, anim, slideDir);
    if (introTimerRef.current) window.clearTimeout(introTimerRef.current);

    const dur = fighter.introSongUrl
      ? Math.max(2, Math.min(10, fighter.introSongDurationSec ?? 2))
      : 2.0;
    setIntroPlaying(true);
    audioEngine.playFighterEntryTrack(fighter, dur);
    introTimerRef.current = window.setTimeout(() => {
      setIntroPlaying(false);
    }, dur * 1000);
  };

  const skipIntro = () => {
    audioEngine.stopIntroSong();
    if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
    setIntroPlaying(false);
    setActiveAnim('idle');
    if (activeFighter) onSpotlightChange?.(activeFighter.id, 'idle', 0);
  };

  const didInitialShowcase = useRef(false);
  useEffect(() => {
    if (activeFighter) {
      if (!didInitialShowcase.current) {
        didInitialShowcase.current = true;
        triggerShowcase(activeFighter, activeFighter.introAnimId || 'aura_walk', 1);
      } else {
        onSpotlightChange?.(activeFighter.id, activeFighter.introAnimId || 'aura_walk', 0);
      }
    }
    return () => {
      audioEngine.stopIntroSong();
      if (introTimerRef.current) window.clearTimeout(introTimerRef.current);
    };
  }, [activeFighter?.id]);

  const selectByFighter = (chosen: FighterConfig, slideDir: -1 | 0 | 1 = 1) => {
    const lockedId = roomState.isAiMode && pickTarget === 'cpu' ? me?.fighterId : opp?.fighterId;
    if (!chosen || chosen.id === lockedId) return;
    if (roomState.isAiMode && pickTarget === 'cpu') {
      onSetAiConfig?.({ aiFighterId: chosen.id });
    } else {
      onSelectFighter(chosen.id);
    }
    triggerShowcase(chosen, undefined, slideDir);
  };

  const stepCarousel = (delta: number) => {
    if (fighters.length <= 1) return;
    const lockedId = roomState.isAiMode && pickTarget === 'cpu' ? me?.fighterId : opp?.fighterId;
    let nextIdx = (activeIdx + delta + fighters.length) % fighters.length;
    let safety = 0;
    while (fighters[nextIdx]?.id === lockedId && safety < fighters.length) {
      nextIdx = (nextIdx + delta + fighters.length) % fighters.length;
      safety++;
    }
    const chosen = fighters[nextIdx];
    if (!chosen || chosen.id === lockedId) return;
    selectByFighter(chosen, delta >= 0 ? 1 : -1);
  };

  const inviteUrl = `${window.location.origin}/?room=${roomState.roomCode}`;
  const copyInvite = async () => {
    const msg = `⚡ Challenge me on ${config.gameTitle} (${config.collegeName})! Room: ${roomState.roomCode} — ${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
    } catch {
      // Fallback for HTTP / older mobile WebViews without navigator.clipboard
      try {
        const ta = document.createElement('textarea');
        ta.value = msg;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        setCopied(true);
      } catch {
        setCopied(false);
      }
    }
    window.setTimeout(() => setCopied(false), 1800);
  };
  const shareWhatsapp = () => {
    const msg = encodeURIComponent(
      `Orey! ${config.gameTitle} (${config.collegeName}) 1v1 ki ra! Room Code: *${roomState.roomCode}*\nJoin: ${inviteUrl}`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  const weapon = config.weapons.find((w) => w.id === activeFighter?.weaponId);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between bg-gradient-to-r from-transparent via-[#050b14]/25 to-[#050b14]/92 px-2.5 pb-9 pt-2.5 sm:px-4 sm:pb-10 sm:pt-3"
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
        touchStartX.current = null;
        if (Math.abs(dx) > 48) stepCarousel(dx < 0 ? 1 : -1);
      }}
    >
      {/* Top Bar */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-1.5">
        {roomState.isAiMode ? (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-purple-400/50 bg-slate-950/85 px-2.5 py-1 backdrop-blur-md">
            <Bot className="h-3.5 w-3.5 text-fuchsia-300" />
            <span className="font-display text-xs font-bold uppercase text-fuchsia-200 sm:text-sm">
              VS CPU
            </span>
            {(['easy', 'medium', 'hard'] as AiDifficulty[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onSetAiConfig?.({ difficulty: d })}
                className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                  roomState.aiDifficulty === d
                    ? 'bg-fuchsia-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPickTarget(pickTarget === 'player' ? 'cpu' : 'player')}
              className={`ml-1 rounded px-2 py-0.5 text-[9px] font-bold uppercase ${
                pickTarget === 'player' ? 'bg-cyan-400 text-slate-950' : 'bg-amber-400 text-slate-950'
              }`}
            >
              {pickTarget === 'player' ? 'Picking: YOU' : 'Picking: CPU'}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-slate-950/82 px-2.5 py-1 backdrop-blur-md">
            <span className="font-hud text-[9px] uppercase text-slate-400">Room</span>
            <span className="font-display text-base font-bold tracking-[0.2em] text-amber-300 sm:text-lg">
              {roomState.roomCode}
            </span>
            <button
              type="button"
              onClick={copyInvite}
              className="flex items-center gap-1 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={shareWhatsapp}
              className="flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
            >
              <Share2 className="h-3 w-3" />
              WA
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          {introPlaying && (
            <button
              type="button"
              onClick={skipIntro}
              className="flex items-center gap-1 rounded-full border border-amber-300 bg-amber-400/25 px-2.5 py-1 text-[10px] font-bold uppercase text-amber-200 backdrop-blur-md hover:bg-amber-400/40"
            >
              <FastForward className="h-3 w-3" />
              Skip Intro
            </button>
          )}
          <div className="flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950/80 px-2 py-0.5 text-[10px]">
            <span
              className={`h-2 w-2 rounded-full ${
                pingMs <= 75 ? 'bg-emerald-400' : pingMs <= 160 ? 'bg-amber-400' : 'bg-red-500'
              }`}
            />
            {pingMs}ms
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-700 bg-slate-950/80 text-slate-200"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              audioEngine.stopIntroSong();
              onLeaveRoom();
            }}
            className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/20 px-2 py-1 text-[10px] font-bold text-red-200"
          >
            <LogOut className="h-3 w-3" />
            Exit
          </button>
        </div>
      </div>

      {/* Middle: Left Hero 3D Spotlight Controls + Right Side Fighter Showcase Card */}
      <div className="flex flex-1 items-center justify-between gap-2 py-1">
        {/* Left/Center Swipe Arrows hugging the 3D spotlight hero */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => stepCarousel(-1)}
            aria-label="Previous Fighter"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-cyan-400/50 bg-slate-950/75 text-cyan-200 backdrop-blur-md active:scale-90"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => stepCarousel(1)}
            aria-label="Next Fighter"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-cyan-400/50 bg-slate-950/75 text-cyan-200 backdrop-blur-md active:scale-90"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>

        {/* Right Side Fighter Info Card */}
        {activeFighter && (
          <div className="pointer-events-auto flex w-[52%] max-w-[330px] flex-col gap-2 rounded-2xl border border-cyan-400/35 bg-slate-950/82 p-2.5 shadow-2xl backdrop-blur-xl sm:p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {roomState.isAiMode && (
                  <span
                    className={`mb-0.5 inline-block rounded px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${
                      pickTarget === 'cpu'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-cyan-400 text-slate-950'
                    }`}
                  >
                    {pickTarget === 'cpu' ? 'CPU Pick' : 'Your Pick'}
                  </span>
                )}
                <div className="truncate font-display text-xl font-bold uppercase leading-tight text-white sm:text-3xl">
                  {activeFighter.name}
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  {activeFighter.dept} • {weapon?.shortLabel || activeFighter.weaponId}
                </div>
              </div>
              <span
                className="mt-1 h-4 w-4 shrink-0 rounded-full border border-white/70"
                style={{ backgroundColor: activeFighter.arcColor }}
              />
            </div>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-1.5 text-[9px] font-bold uppercase text-slate-300">
              {[
                ['SPD', activeFighter.stats.speed, 'bg-cyan-400'],
                ['PWR', activeFighter.stats.power, 'bg-orange-400'],
                ['VLT', activeFighter.stats.voltage, 'bg-yellow-300'],
              ].map(([lbl, val, cls]) => (
                <div key={String(lbl)}>
                  <div className="flex justify-between">
                    <span>{lbl}</span>
                    <span>{val}</span>
                  </div>
                  <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full ${String(cls)}`}
                      style={{ width: `${Number(val)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* All 7 Dance / Aura Walk Live Preview Pills (clean wrap, zero scrollbar clip) */}
            <div className="flex flex-wrap gap-1">
              {INTRO_ANIM_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => triggerShowcase(activeFighter, p.id)}
                  className={`rounded-md px-1.5 py-0.5 text-[8.5px] font-bold uppercase transition ${
                    activeAnim === p.id
                      ? 'bg-cyan-400 text-slate-950'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-400'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>

            {/* Ready / Fight Trigger */}
            <button
              type="button"
              disabled={!opp}
              onClick={() => {
                audioEngine.stopIntroSong();
                onToggleReady(!me?.ready);
              }}
              className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-display text-lg font-bold uppercase tracking-wider transition active:scale-95 disabled:opacity-45 ${
                me?.ready
                  ? 'border-2 border-emerald-300 bg-emerald-500/30 text-emerald-200'
                  : 'volt-ready-glow bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-300 text-slate-950'
              }`}
            >
              <Zap className="h-5 w-5" />
              {!opp ? 'Waiting for P2...' : me?.ready ? 'READY!' : 'FIGHT!'}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Quick-Pick Roster Strip, Stage Strip & Opponent Badge */}
      <div className="pointer-events-auto flex flex-col gap-1.5">
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {fighters.map((f, idx) => {
            const lockedId =
              roomState.isAiMode && pickTarget === 'cpu' ? me?.fighterId : opp?.fighterId;
            const isSelected = f.id === activeFighter?.id;
            const isLocked = f.id === lockedId;
            return (
              <button
                key={f.id}
                type="button"
                disabled={isLocked}
                onClick={() => selectByFighter(f, idx >= activeIdx ? 1 : -1)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 font-hud text-[10px] font-bold uppercase tracking-wider backdrop-blur-md transition active:scale-95 disabled:opacity-40 ${
                  isSelected
                    ? 'border-cyan-300 bg-cyan-400/25 text-white shadow-[0_0_12px_rgba(34,211,238,0.4)]'
                    : 'border-slate-700 bg-slate-950/75 text-slate-300 hover:border-cyan-400/60'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: f.arcColor }}
                />
                <span>{f.name}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex gap-1 overflow-x-auto">
            {config.stages.map((st) => {
              const active = roomState.stageId === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onSelectStage(st.id)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1 font-hud text-[10px] font-bold uppercase tracking-wider backdrop-blur-md ${
                    active
                      ? 'border-amber-300 bg-amber-400/25 text-amber-200'
                      : 'border-slate-700 bg-slate-950/75 text-slate-300'
                  }`}
                >
                  {st.name}
                </button>
              );
            })}
          </div>
          <div className="rounded-full border border-slate-700 bg-slate-950/80 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
            VS:{' '}
            <span className="text-amber-300">
              {fighters.find((f) => f.id === opp?.fighterId)?.name || 'Waiting...'}
            </span>
            <span className="ml-2 text-slate-500">
              ({activeIdx + 1}/{fighters.length} • Swipe)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
