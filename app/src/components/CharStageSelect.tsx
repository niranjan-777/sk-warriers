import React, { useState } from 'react';
import { Bot, Check, Copy, LogOut, Share2, Swords, Volume2, VolumeX, Zap } from 'lucide-react';
import { AiDifficulty, FighterConfig, GameConfig, RoomStateSnapshot, StageId } from '../types';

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
  onToggleReady: (ready: boolean) => void;
  onLeaveRoom: () => void;
}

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
  onToggleReady,
  onLeaveRoom,
}) => {
  const [copied, setCopied] = useState(false);
  const [pickTarget, setPickTarget] = useState<'player' | 'cpu'>('player');

  const me = roomState.players[mySlot];
  const opp = roomState.players[(1 - mySlot) as 0 | 1];
  const inviteUrl = `${window.location.origin}/?room=${roomState.roomCode}`;

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(
        `⚡ Challenge me on ${config.gameTitle} (${config.collegeName})! Room Code: ${roomState.roomCode} — ${inviteUrl}`
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const shareWhatsapp = () => {
    const msg = encodeURIComponent(
      `Orey! ${config.gameTitle} (${config.collegeName}) 1v1 ki ra! Room Code: *${roomState.roomCode}*\nJoin here: ${inviteUrl}`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between bg-gradient-to-b from-[#050b14]/82 via-transparent to-[#050b14]/92 p-3 sm:p-4">
      {/* Top Room Code & Actions */}
      <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
        {roomState.isAiMode ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-purple-400/50 bg-slate-950/85 px-3 py-1.5 backdrop-blur-md">
            <Bot className="h-4 w-4 text-fuchsia-300" />
            <span className="font-display text-sm font-bold uppercase tracking-wider text-fuchsia-200">
              VS Computer
            </span>
            <div className="ml-1 flex gap-1">
              {(['easy', 'medium', 'hard'] as AiDifficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSetAiConfig?.({ difficulty: d })}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase transition ${
                    roomState.aiDifficulty === d
                      ? 'bg-fuchsia-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            <div className="ml-2 flex gap-1 border-l border-slate-700 pl-2">
              <button
                type="button"
                onClick={() => setPickTarget('player')}
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                  pickTarget === 'player'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Pick You
              </button>
              <button
                type="button"
                onClick={() => setPickTarget('cpu')}
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                  pickTarget === 'cpu'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Pick CPU
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-slate-950/80 px-3 py-1.5 backdrop-blur-md">
            <span className="font-hud text-[10px] uppercase tracking-widest text-slate-400">
              Room
            </span>
            <span className="font-display text-xl font-bold tracking-[0.22em] text-amber-300">
              {roomState.roomCode}
            </span>
            <button
              type="button"
              onClick={copyInvite}
              className="ml-1 flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/35"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Invite Link'}
            </button>
            <button
              type="button"
              onClick={shareWhatsapp}
              className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/35"
            >
              <Share2 className="h-3.5 w-3.5" />
              WhatsApp
            </button>
          </div>
        )}

        {/* Live Matchup Score */}
        <div className="hidden items-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/80 px-4 py-1.5 font-hud text-sm font-bold backdrop-blur-md md:flex">
          <span className="text-cyan-300">
            {roomState.players[0]?.nickname || 'P1'}: {roomState.players[0]?.score ?? 0}
          </span>
          <span className="text-slate-500">—</span>
          <span className="text-amber-300">
            {roomState.players[1]?.nickname || 'Waiting...'}: {roomState.players[1]?.score ?? 0}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950/80 px-2.5 py-1 text-[11px] font-semibold">
            <span
              className={`h-2 w-2 rounded-full ${
                pingMs <= 75 ? 'bg-emerald-400' : pingMs <= 160 ? 'bg-amber-400' : 'bg-red-500'
              }`}
            />
            {pingMs} ms
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-950/80 text-slate-200 hover:border-cyan-400"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onLeaveRoom}
            className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            Exit Room
          </button>
        </div>
      </div>

      {/* Opponent Connection Status Badge */}
      <div className="flex items-center justify-center">
        {!opp ? (
          <div className="rounded-full border border-amber-400/50 bg-slate-950/80 px-5 py-1.5 font-hud text-xs font-bold uppercase tracking-widest text-amber-300 shadow-lg backdrop-blur-md">
            Waiting for opponent to join room {roomState.roomCode}...
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-full border border-emerald-400/40 bg-slate-950/75 px-4 py-1 font-hud text-xs font-bold uppercase tracking-wider backdrop-blur-md">
            <span className={me?.ready ? 'text-emerald-300' : 'text-cyan-200'}>
              You: {me?.ready ? 'READY' : 'SELECTING'}
            </span>
            <Swords className="h-3.5 w-3.5 text-amber-400" />
            <span className={opp.ready ? 'text-emerald-300' : 'text-amber-200'}>
              {opp.nickname}: {opp.ready ? 'READY' : 'SELECTING'}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Compact Character + Stage Picker */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-5xl flex-col gap-2">
        {/* Stage Switcher */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {config.stages.map((st) => {
            const active = roomState.stageId === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectStage(st.id)}
                className={`rounded-lg border px-3 py-1 font-hud text-[11px] font-bold uppercase tracking-wider transition backdrop-blur-md ${
                  active
                    ? 'border-amber-300 bg-amber-400/25 text-amber-200 shadow-[0_0_14px_rgba(250,204,21,0.3)]'
                    : 'border-slate-700 bg-slate-950/75 text-slate-300 hover:border-cyan-400/60'
                }`}
              >
                {st.name}
              </button>
            );
          })}
        </div>

        {/* Fighters + Ready Trigger */}
        <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
          <div className="flex flex-1 gap-2">
            {fighters.map((f) => {
              const selected = me?.fighterId === f.id;
              const oppSelected = opp?.fighterId === f.id;
              const lockedForPick =
                roomState.isAiMode && pickTarget === 'cpu' ? selected : oppSelected;
              const weapon = config.weapons.find((w) => w.id === f.weaponId);
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={lockedForPick}
                  onClick={() => {
                    if (lockedForPick) return;
                    if (roomState.isAiMode && pickTarget === 'cpu') {
                      onSetAiConfig?.({ aiFighterId: f.id });
                    } else {
                      onSelectFighter(f.id);
                    }
                  }}
                  className={`flex min-w-[116px] flex-1 flex-col rounded-xl border p-1.5 text-left transition backdrop-blur-md sm:min-w-[140px] sm:p-2 ${
                    selected
                      ? 'border-cyan-300 bg-cyan-500/20 shadow-[0_0_20px_rgba(34,211,238,0.35)]'
                      : oppSelected
                        ? 'border-amber-300/60 bg-amber-500/15'
                        : 'border-slate-700/90 bg-slate-950/75 hover:border-slate-500'
                  } ${lockedForPick ? 'cursor-not-allowed opacity-55' : ''}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-display text-sm font-bold uppercase text-white">
                      {f.name}
                    </span>
                    <span
                      className="h-3 w-3 shrink-0 rounded-full border border-white/50"
                      style={{ backgroundColor: f.arcColor }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-300">
                    <span className="truncate">{f.dept}</span>
                    <span className="uppercase text-amber-300">{f.gender === 'female' ? 'F' : 'M'}</span>
                  </div>
                  <div className="mt-1 truncate text-[10px] font-semibold text-cyan-200">
                    {weapon?.shortLabel || f.weaponId}
                  </div>
                  {/* Stat mini-bars */}
                  <div className="mt-1.5 grid grid-cols-3 gap-1">
                    {[
                      ['SPD', f.stats.speed, 'bg-cyan-400'],
                      ['PWR', f.stats.power, 'bg-orange-400'],
                      ['VLT', f.stats.voltage, 'bg-yellow-300'],
                    ].map(([lbl, val, cls]) => (
                      <div key={String(lbl)}>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full ${String(cls)}`}
                            style={{ width: `${Number(val)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  {oppSelected && (
                    <span className="mt-1 inline-block w-fit rounded bg-amber-400 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-slate-950">
                      {roomState.isAiMode ? 'CPU • LOCKED' : 'P2 • LOCKED'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!opp}
            onClick={() => onToggleReady(!me?.ready)}
            className={`flex min-w-[130px] shrink-0 flex-col items-center justify-center rounded-xl px-4 py-2 font-display text-lg font-bold uppercase tracking-wider transition active:scale-95 disabled:opacity-40 ${
              me?.ready
                ? 'border-2 border-emerald-300 bg-emerald-500/30 text-emerald-200'
                : 'volt-ready-glow bg-gradient-to-br from-cyan-400 via-sky-400 to-amber-400 text-slate-950'
            }`}
          >
            <Zap className="mb-0.5 h-5 w-5" />
            {me?.ready ? 'READY!' : 'FIGHT!'}
          </button>
        </div>
      </div>
    </div>
  );
};
