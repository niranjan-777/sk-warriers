import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Zap, Users, ArrowRight, PlusCircle, Bot, Gauge } from 'lucide-react';
import { GameConfig } from '../types';
import { QualityPreset } from '../utils/quality';

interface LobbyScreenProps {
  config: GameConfig;
  pingMs: number;
  connected: boolean;
  muted: boolean;
  quality: QualityPreset;
  onCycleQuality: () => void;
  onToggleMute: () => void;
  onCreateRoom: (nickname: string) => void;
  onJoinRoom: (roomCode: string, nickname: string) => void;
  onStartVsComputer: (nickname: string) => void;
  errorMsg: string | null;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  config,
  pingMs,
  connected,
  muted,
  quality,
  onCycleQuality,
  onToggleMute,
  onCreateRoom,
  onJoinRoom,
  onStartVsComputer,
  errorMsg,
}) => {
  const [nickname, setNickname] = useState(
    () => localStorage.getItem('volt_nick') || 'SKUCET Fighter'
  );
  const [roomInput, setRoomInput] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) setRoomInput(code.toUpperCase().slice(0, 6));
  }, []);

  const pingColor = !connected
    ? 'bg-red-500'
    : pingMs <= 75
      ? 'bg-emerald-400'
      : pingMs <= 160
        ? 'bg-amber-400'
        : 'bg-red-500';

  const saveAndRun = (cb: () => void) => {
    localStorage.setItem('volt_nick', nickname.trim() || 'Player');
    cb();
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between bg-gradient-to-t from-[#050b14]/88 via-[#050b14]/35 to-[#050b14]/70 p-4 sm:p-6">
      {/* Top Status Strip */}
      <div className="pointer-events-auto flex items-center justify-between">
        <div className="flex items-center gap-2 rounded-full border border-amber-400/35 bg-slate-950/75 px-3 py-1 backdrop-blur-md">
          <Zap className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
          <span className="font-hud text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200">
            {config.collegeName}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCycleQuality}
            className="flex items-center gap-1 rounded-full border border-cyan-400/45 bg-slate-950/75 px-2.5 py-1 text-[10px] font-bold uppercase text-cyan-200 backdrop-blur-md hover:border-amber-300"
            title="Switch Graphics Quality (Low is fastest on phones)"
          >
            <Gauge className="h-3 w-3 text-amber-300" />
            {quality.label}
          </button>
          <div className="flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-slate-200 backdrop-blur-md">
            <span className={`h-2 w-2 rounded-full ${pingColor}`} />
            <span>{connected ? (pingMs > 0 ? `${pingMs} ms` : '-- ms') : 'Offline (AI Ready)'}</span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700/80 bg-slate-950/75 text-slate-200 backdrop-blur-md hover:border-cyan-400"
            title={muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Main Title + Exclusive Online 1v1 & VS Computer Room Panel */}
      <div className="flex flex-1 flex-col items-center justify-center gap-2 sm:gap-5">
        <div className="text-center">
          <div className="inline-flex items-center gap-1 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 font-hud text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200">
            <Users className="h-3 w-3" />
            Online 1v1 & VS Computer
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold uppercase leading-none tracking-wider text-white drop-shadow-[0_4px_26px_rgba(34,211,238,0.55)] sm:text-5xl">
            {config.gameTitle}
          </h1>
          <p className="mt-1 font-hud text-[11px] uppercase tracking-[0.16em] text-amber-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] sm:text-sm">
            {config.tagline}
          </p>
        </div>

        <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-cyan-400/30 bg-slate-950/82 p-2.5 shadow-[0_0_50px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-5">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="font-hud text-xs font-bold uppercase tracking-wider text-slate-400 sm:w-28">
              Fighter Tag
            </label>
            <input
              type="text"
              maxLength={16}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Your name..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-sm font-semibold text-white outline-none focus:border-cyan-400"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* Create 6-char online room */}
            <button
              type="button"
              disabled={!connected}
              onClick={() => saveAndRun(() => onCreateRoom(nickname.trim() || 'Player 1'))}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 px-3 py-3 font-display text-base font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.45)] transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
            >
              <PlusCircle className="h-5 w-5" />
              Create 1v1
            </button>

            {/* Play vs Computer (Instant Local Zero-Lag AI — works even offline!) */}
            <button
              type="button"
              onClick={() => saveAndRun(() => onStartVsComputer(nickname.trim() || 'Player'))}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-500 to-fuchsia-400 px-3 py-3 font-display text-base font-bold uppercase tracking-wider text-white shadow-[0_0_24px_rgba(168,85,247,0.45)] transition hover:brightness-110 active:scale-[0.98]"
            >
              <Bot className="h-5 w-5" />
              VS Computer
            </button>

            {/* Join 6-char room */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (roomInput.trim().length === 6) {
                  saveAndRun(() =>
                    onJoinRoom(roomInput.trim().toUpperCase(), nickname.trim() || 'Player 2')
                  );
                }
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                maxLength={6}
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="CODE"
                className="w-full rounded-xl border border-amber-400/40 bg-slate-900/90 px-2.5 py-2.5 text-center font-hud text-sm font-bold uppercase tracking-[0.2em] text-amber-300 outline-none placeholder:text-xs placeholder:tracking-wider placeholder:text-slate-500 focus:border-amber-300"
              />
              <button
                type="submit"
                disabled={!connected || roomInput.trim().length !== 6}
                className="flex shrink-0 items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-3.5 py-2.5 font-display text-base font-bold uppercase tracking-wider text-slate-950 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
              >
                Join
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>

          {errorMsg && (
            <div className="mt-2.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-center text-xs font-semibold text-red-200">
              {errorMsg}
            </div>
          )}
        </div>
      </div>

      {/* Subtle Controls Legend (hidden on compact mobile screens to keep 3D arena unobstructed) */}
      <div className="hidden items-center justify-center md:flex">
        <div className="rounded-full border border-slate-700/70 bg-slate-950/75 px-4 py-1 text-[10px] font-semibold uppercase tracking-widest text-slate-200 backdrop-blur-md">
          Desktop: A/D Move • W/Space Jump • S Block • J Light • K Heavy • L Special • Shift Dash • E Emotes
        </div>
      </div>
    </div>
  );
};
