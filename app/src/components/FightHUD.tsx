import React, { useState } from 'react';
import {
  LogOut,
  MessageCircle,
  RefreshCw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { FighterConfig, GameConfig, RoomStateSnapshot } from '../types';

export interface SlangPopup {
  id: number;
  text: string;
  color: string;
  combo?: number;
}

interface FightHUDProps {
  config: GameConfig;
  fighters: FighterConfig[];
  roomState: RoomStateSnapshot;
  mySlot: 0 | 1;
  pingMs: number;
  muted: boolean;
  volume?: number;
  onVolumeChange?: (v: number) => void;
  popups: SlangPopup[];
  onToggleMute: () => void;
  onSwitchFighter: () => void;
  onExitRoom: () => void;
  onRematch: () => void;
  onSendEmote: (text: string) => void;
  emoteWheelOpen: boolean;
  onToggleEmoteWheel: () => void;
}

export const FightHUD: React.FC<FightHUDProps> = ({
  config,
  fighters,
  roomState,
  mySlot,
  pingMs,
  muted,
  volume = 0.85,
  onVolumeChange,
  popups,
  onToggleMute,
  onSwitchFighter,
  onExitRoom,
  onRematch,
  onSendEmote,
  emoteWheelOpen,
  onToggleEmoteWheel,
}) => {
  const [showVol, setShowVol] = useState(false);

  // Perspective-mirrored HUD: MY fighter is ALWAYS on the LEFT, opponent is ALWAYS on the RIGHT!
  const leftSlot: 0 | 1 = mySlot;
  const rightSlot: 0 | 1 = (1 - mySlot) as 0 | 1;
  const leftP = roomState.players[leftSlot];
  const rightP = roomState.players[rightSlot];
  const leftF = fighters.find((f) => f.id === leftP?.fighterId) || fighters[0];
  const rightF = fighters.find((f) => f.id === rightP?.fighterId) || fighters[1] || fighters[0];

  const hpLeftPct = leftP ? Math.max(0, Math.min(100, (leftP.hp / leftP.maxHp) * 100)) : 100;
  const hpRightPct = rightP ? Math.max(0, Math.min(100, (rightP.hp / rightP.maxHp) * 100)) : 100;
  const surgeLeftPct = leftP ? Math.max(0, Math.min(100, (leftP.surge / leftP.maxSurge) * 100)) : 0;
  const surgeRightPct = rightP ? Math.max(0, Math.min(100, (rightP.surge / rightP.maxSurge) * 100)) : 0;

  const pingDot =
    pingMs <= 75 ? 'bg-emerald-400' : pingMs <= 160 ? 'bg-amber-400' : 'bg-red-500';

  const isKO =
    roomState.roundPhase === 'ko_slowmo' ||
    roomState.roundPhase === 'ko_banner' ||
    roomState.roundPhase === 'match_winner';

  const renderRoundDots = (wins: number, activeClass: string, reverse = false) => {
    const dots = [0, 1];
    return (
      <div className={`flex items-center gap-1 ${reverse ? 'flex-row-reverse' : ''}`}>
        {dots.map((d) => (
          <span
            key={d}
            className={`h-2.5 w-2.5 rounded-full border transition-all duration-300 sm:h-3 sm:w-3 ${
              wins > d
                ? `${activeClass} scale-110`
                : 'border-slate-500 bg-slate-900/80'
            }`}
          />
        ))}
      </div>
    );
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Top Fighting Game HUD Bar (tuned for compact 640x360 phones with zero fighter overlap) */}
      <div className="safe-top relative flex w-full flex-col gap-0.5 px-2 pt-1 sm:gap-1 sm:px-5 sm:pt-2">
        {/* Persistent Live Score & Utility Bar */}
        <div className="flex flex-nowrap items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider sm:gap-2 sm:text-[10px]">
          <div className="flex shrink-0 items-center gap-1 rounded-full border border-cyan-400/30 bg-slate-950/80 px-2 py-0.5 text-cyan-200 backdrop-blur-sm">
            <Zap className="h-2.5 w-2.5 text-amber-300 sm:h-3 sm:w-3" />
            <span>M{roomState.matchNumber || 1}</span>
            <span className="text-slate-500">•</span>
            <span className={roomState.isFinalRound ? 'text-yellow-300' : 'text-amber-300'}>
              {roomState.isFinalRound ? 'FINAL' : `R${roomState.roundNumber}`}
            </span>
          </div>

          {/* Persistent Best-of-3 Match/Sets Score Counter (MY score on LEFT, rival on RIGHT) */}
          <div className="flex min-w-0 shrink items-center gap-1 truncate rounded-full border border-amber-400/70 bg-slate-950/95 px-2.5 py-0.5 font-display text-[11px] tracking-wider text-white shadow-xl backdrop-blur-md sm:px-4 sm:text-sm">
            <span className="hidden text-[10px] text-slate-400 sm:inline">SETS:</span>
            <span className="max-w-[68px] truncate text-cyan-300 sm:max-w-[120px]">
              {leftP?.nickname || 'YOU'}
            </span>
            <span className="text-cyan-200">{leftP?.setsWon ?? 0}</span>
            <span className="text-slate-500">—</span>
            <span className="text-amber-200">{rightP?.setsWon ?? 0}</span>
            <span className="max-w-[68px] truncate text-amber-300 sm:max-w-[120px]">
              {rightP?.nickname || 'RIVAL'}
            </span>
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1">
            <div className="flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950/80 px-1.5 py-0.5 text-[9px] sm:px-2 sm:text-[10px]">
              <span className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2 ${pingDot}`} />
              <span>{pingMs}ms</span>
            </div>
            <button
              type="button"
              onClick={onToggleEmoteWheel}
              className="flex h-6 w-6 items-center justify-center rounded-full border border-cyan-400/40 bg-slate-950/80 text-cyan-200 hover:bg-cyan-500/20"
              title="Rayalaseema Emote / Slang Wheel (E)"
            >
              <MessageCircle className="h-3 w-3" />
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  onToggleMute();
                  setShowVol((v) => !v);
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-700 bg-slate-950/80 text-slate-200 hover:border-cyan-400"
                title="Mute / Volume"
              >
                {muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
              </button>
              {showVol && onVolumeChange && (
                <div className="absolute right-0 top-8 z-30 flex items-center gap-1.5 rounded-full border border-cyan-400/50 bg-slate-950/95 px-2.5 py-1 shadow-xl">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    className="h-1 w-16 accent-cyan-400"
                  />
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onSwitchFighter}
              className="flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950/85 px-1.5 py-0.5 text-[9px] text-slate-200 hover:border-amber-300 sm:px-2"
              title="Switch Fighter"
            >
              <RefreshCw className="h-2.5 w-2.5" />
              <span className="hidden md:inline">Switch</span>
            </button>
            <button
              type="button"
              onClick={onExitRoom}
              className="flex items-center gap-1 rounded-full border border-red-500/40 bg-red-950/75 px-1.5 py-0.5 text-[9px] text-red-200 hover:bg-red-500/30 sm:px-2"
              title="Exit Room"
            >
              <LogOut className="h-2.5 w-2.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>

        {/* Health + 440V Surge Bars (MY bar ALWAYS on LEFT, Opponent ALWAYS on RIGHT) */}
        <div className="mt-0.5 grid grid-cols-[1fr_auto_1fr] items-start gap-1.5 sm:gap-4">
          {/* MY Fighter Bar (Left) */}
          <div className="flex flex-col gap-0.5 sm:gap-1" data-testid="hud-left-fighter">
            <div className="flex items-center justify-between px-0.5 sm:px-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="max-w-[82px] truncate font-display text-[11px] font-bold uppercase tracking-wider text-white sm:max-w-none sm:text-base">
                  {leftF?.shortName} <span className="hidden text-[10px] text-cyan-300 sm:inline">(YOU)</span>
                </span>
                {renderRoundDots(
                  leftP?.roundWins ?? 0,
                  'border-cyan-200 bg-cyan-300 shadow-[0_0_10px_#22d3ee]'
                )}
              </div>
              {leftP && leftP.comboCount >= 2 && (
                <span className="font-hud text-[10px] font-bold text-amber-300 sm:text-xs">
                  {leftP.comboCount} HIT!
                </span>
              )}
            </div>
            <div className="hud-skew h-3 w-full overflow-hidden rounded-sm border border-cyan-300/60 bg-slate-950/85 p-0.5 sm:h-5">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 via-sky-400 to-emerald-300 transition-all duration-100"
                style={{ width: `${hpLeftPct}%` }}
              />
            </div>
            {/* 440V Surge Bar */}
            <div className="flex items-center gap-1">
              <div
                className={`hud-skew h-1.5 flex-1 overflow-hidden rounded-sm border border-slate-600 bg-slate-950/90 sm:h-2 ${
                  surgeLeftPct >= 100 ? 'volt-ready-glow border-yellow-300' : ''
                }`}
              >
                <div
                  className="h-full bg-gradient-to-r from-blue-500 via-cyan-300 to-yellow-300 transition-all duration-150"
                  style={{ width: `${surgeLeftPct}%` }}
                />
              </div>
              <span
                className={`font-hud text-[8px] font-bold uppercase tracking-wider sm:text-[9px] ${
                  surgeLeftPct >= 100 ? 'text-yellow-300' : 'text-cyan-200/80'
                }`}
              >
                {Math.floor(surgeLeftPct)}%
              </span>
            </div>
          </div>

          {/* Center Round Timer (strictly integer so floats never overflow box!) */}
          <div className="flex h-9 w-10 flex-col items-center justify-center rounded-xl border-2 border-amber-400/70 bg-slate-950/90 shadow-[0_0_20px_rgba(250,204,21,0.3)] sm:h-12 sm:w-14">
            <span className="font-display text-xl font-bold leading-none tabular-nums text-amber-300 sm:text-3xl">
              {Math.max(0, Math.ceil(roomState.roundTimer))}
            </span>
          </div>

          {/* Opponent Bar (Right) */}
          <div className="flex flex-col gap-0.5 sm:gap-1" data-testid="hud-right-fighter">
            <div className="flex items-center justify-between px-0.5 sm:px-1">
              {rightP && rightP.comboCount >= 2 ? (
                <span className="font-hud text-[10px] font-bold text-amber-300 sm:text-xs">
                  {rightP.comboCount} HIT!
                </span>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-1.5 sm:gap-2">
                {renderRoundDots(
                  rightP?.roundWins ?? 0,
                  'border-amber-200 bg-amber-300 shadow-[0_0_10px_#facc15]',
                  true
                )}
                <span className="max-w-[82px] truncate font-display text-[11px] font-bold uppercase tracking-wider text-white sm:max-w-none sm:text-base">
                  {rightF?.shortName}
                </span>
              </div>
            </div>
            <div className="hud-skew h-3 w-full overflow-hidden rounded-sm border border-amber-300/60 bg-slate-950/85 p-0.5 sm:h-5">
              <div
                className="ml-auto h-full bg-gradient-to-l from-amber-500 via-orange-400 to-rose-400 transition-all duration-100"
                style={{ width: `${hpRightPct}%` }}
              />
            </div>
            {/* 440V Surge Bar */}
            <div className="flex items-center gap-1">
              <span
                className={`font-hud text-[8px] font-bold uppercase tracking-wider sm:text-[9px] ${
                  surgeRightPct >= 100 ? 'text-yellow-300' : 'text-amber-200/80'
                }`}
              >
                {Math.floor(surgeRightPct)}%
              </span>
              <div
                className={`hud-skew h-1.5 flex-1 overflow-hidden rounded-sm border border-slate-600 bg-slate-950/90 sm:h-2 ${
                  surgeRightPct >= 100 ? 'volt-ready-glow border-yellow-300' : ''
                }`}
              >
                <div
                  className="ml-auto h-full bg-gradient-to-l from-amber-500 via-yellow-300 to-cyan-200 transition-all duration-150"
                  style={{ width: `${surgeRightPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Rayalaseema Slang & Combo Popup (single crisp non-overlapping callout below top HUD) */}
      <div className="pointer-events-none absolute inset-x-0 top-[29%] flex flex-col items-center">
        {popups.slice(-1).map((p) => (
          <div
            key={p.id}
            className="animate-float-pop absolute left-1/2 max-w-[78vw] truncate whitespace-nowrap font-display text-lg font-bold uppercase italic tracking-wider sm:text-2xl"
            style={{
              color: p.color,
              textShadow: '0 2px 14px rgba(0,0,0,0.95), 0 0 14px rgba(34,211,238,0.5)',
            }}
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* Dramatic Round / KO / 2s Celebration Banner */}
      {roomState.bannerText && roomState.roundPhase !== 'match_over' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div
            className={`animate-banner-slam rounded-2xl border-2 px-6 py-2.5 text-center shadow-[0_0_60px_rgba(0,0,0,0.85)] backdrop-blur-sm sm:px-8 sm:py-3 ${
              isKO
                ? 'border-yellow-300 bg-gradient-to-r from-red-700/90 via-amber-600/90 to-red-700/90'
                : 'border-cyan-300 bg-slate-950/85'
            }`}
          >
            <div className="font-display text-3xl font-bold uppercase tracking-widest text-white drop-shadow-[0_0_24px_rgba(250,204,21,0.8)] sm:text-6xl">
              {roomState.bannerText}
            </div>
            {roomState.bannerSubtext && (
              <div className="mt-1 font-hud text-xs font-bold uppercase tracking-[0.2em] text-yellow-200 sm:text-lg">
                {roomState.bannerSubtext}
              </div>
            )}
            {roomState.roundPhase === 'ko_banner' && (
              <div className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-white/90 sm:text-[11px]">
                Auto-starting Round {roomState.roundNumber + 1}...
              </div>
            )}
          </div>
        </div>
      )}

      {/* Best-of-3 Post-Match Choice Overlay (appears cleanly after 2s celebration!) */}
      {roomState.roundPhase === 'match_over' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
          <div className="animate-banner-slam flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border-2 border-amber-300 bg-slate-950/92 p-5 text-center shadow-[0_0_60px_rgba(250,204,21,0.3)]">
            <div className="rounded-full border border-amber-400/50 bg-amber-400/15 px-3 py-0.5 font-hud text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300">
              Best of 3 Complete
            </div>
            <div className="font-display text-3xl font-bold uppercase tracking-wider text-white sm:text-4xl">
              {roomState.matchWinnerSlot !== null
                ? `${roomState.players[roomState.matchWinnerSlot]?.nickname || 'WINNER'} WINS!`
                : 'MATCH OVER!'}
            </div>
            <div className="font-hud text-sm font-bold text-cyan-200">
              SETS: {leftP?.nickname || 'YOU'} {leftP?.setsWon ?? 0} — {rightP?.setsWon ?? 0} {rightP?.nickname || 'RIVAL'}
            </div>

            {roomState.rematchVotes?.[mySlot] && !roomState.isAiMode ? (
              <div className="w-full rounded-xl border border-cyan-400/40 bg-cyan-500/15 py-2.5 font-hud text-xs font-bold uppercase tracking-wider text-cyan-200">
                Waiting for opponent...
              </div>
            ) : (
              <button
                type="button"
                onClick={onRematch}
                className="volt-ready-glow flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-300 py-3 font-display text-lg font-bold uppercase tracking-wider text-slate-950 transition hover:brightness-110 active:scale-[0.98]"
              >
                <Zap className="h-5 w-5" />
                Play Next Best of 3
              </button>
            )}

            <button
              type="button"
              onClick={onExitRoom}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-500/45 bg-red-500/15 py-2.5 font-hud text-xs font-bold uppercase tracking-wider text-red-200 transition hover:bg-red-500/30 active:scale-[0.98]"
            >
              <LogOut className="h-4 w-4" />
              Exit Room
            </button>
          </div>
        </div>
      )}

      {/* Emote / Slang Wheel Overlay */}
      {emoteWheelOpen && (
        <div className="pointer-events-auto fixed bottom-24 left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-cyan-400/50 bg-slate-950/90 p-2.5 shadow-2xl backdrop-blur-xl">
          <div className="mb-1.5 text-center font-hud text-[10px] font-bold uppercase tracking-widest text-amber-300">
            Rayalaseema Quick Slang
          </div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {config.emotes.map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => {
                  onSendEmote(em.text);
                  onToggleEmoteWheel();
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition hover:border-amber-300 hover:bg-amber-400/20"
              >
                {em.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div />
    </div>
  );
};
