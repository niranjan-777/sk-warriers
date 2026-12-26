import React from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Shield, Zap } from 'lucide-react';
import { PlayerInput } from '../types';

interface TouchControlsProps {
  surgeReady: boolean;
  specialLabel: string;
  onInputChange: (key: keyof PlayerInput, active: boolean) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  surgeReady,
  specialLabel,
  onInputChange,
}) => {
  const bindHold = (key: keyof PlayerInput) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onInputChange(key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onInputChange(key, false);
    },
    onPointerLeave: () => onInputChange(key, false),
    onPointerCancel: () => onInputChange(key, false),
  });

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between pb-3 pt-2">
      {/* Bottom-Left Movement Pad (safe-area aware) */}
      <div className="safe-left safe-bottom pointer-events-auto relative ml-3 flex items-end gap-2 sm:ml-5">
        <div className="grid grid-cols-3 gap-1.5">
          <div />
          <button
            type="button"
            {...bindHold('jump')}
            className="flex h-[12vh] min-h-[44px] max-h-[60px] w-[12vh] min-w-[44px] max-w-[60px] flex-col items-center justify-center rounded-2xl border border-cyan-400/45 bg-slate-950/60 text-cyan-200 backdrop-blur-sm active:scale-95 active:bg-cyan-500/35"
          >
            <ArrowUp className="h-5 w-5" />
            <span className="text-[8px] font-bold uppercase opacity-75">W</span>
          </button>
          <div />

          <button
            type="button"
            {...bindHold('left')}
            className="flex h-[12vh] min-h-[44px] max-h-[60px] w-[12vh] min-w-[44px] max-w-[60px] flex-col items-center justify-center rounded-2xl border border-cyan-400/45 bg-slate-950/60 text-white backdrop-blur-sm active:scale-95 active:bg-cyan-500/35"
          >
            <ArrowLeft className="h-5 w-5" />
            <span className="text-[8px] font-bold uppercase opacity-75">A</span>
          </button>

          <button
            type="button"
            {...bindHold('block')}
            className="flex h-[12vh] min-h-[44px] max-h-[60px] w-[12vh] min-w-[44px] max-w-[60px] flex-col items-center justify-center rounded-2xl border border-amber-400/45 bg-slate-950/60 text-amber-200 backdrop-blur-sm active:scale-95 active:bg-amber-500/35"
          >
            <Shield className="h-5 w-5" />
            <span className="text-[8px] font-bold uppercase opacity-75">S</span>
          </button>

          <button
            type="button"
            {...bindHold('right')}
            className="flex h-[12vh] min-h-[44px] max-h-[60px] w-[12vh] min-w-[44px] max-w-[60px] flex-col items-center justify-center rounded-2xl border border-cyan-400/45 bg-slate-950/60 text-white backdrop-blur-sm active:scale-95 active:bg-cyan-500/35"
          >
            <ArrowRight className="h-5 w-5" />
            <span className="text-[8px] font-bold uppercase opacity-75">D</span>
          </button>
        </div>
      </div>

      {/* Bottom-Right Attack Cluster (safe-area aware) */}
      <div className="safe-right safe-bottom pointer-events-auto relative mr-3 flex flex-col items-end gap-2 sm:mr-5">
        <div className="flex items-end gap-2">
          <button
            type="button"
            {...bindHold('dash')}
            className="flex h-[11vh] min-h-[44px] max-h-[58px] w-[11vh] min-w-[44px] max-w-[58px] flex-col items-center justify-center rounded-full border border-sky-400/55 bg-sky-950/65 font-hud text-[10px] font-bold uppercase text-sky-200 backdrop-blur-sm active:scale-95 active:bg-sky-400/40"
          >
            DASH
            <span className="text-[8px] opacity-65">SHIFT</span>
          </button>

          <button
            type="button"
            {...bindHold('special')}
            className={`flex h-[15vh] min-h-[58px] max-h-[78px] w-[15vh] min-w-[58px] max-w-[78px] flex-col items-center justify-center rounded-full border-2 font-display text-[11px] font-bold uppercase leading-tight backdrop-blur-sm transition active:scale-95 ${
              surgeReady
                ? 'volt-ready-glow border-yellow-200 bg-gradient-to-br from-cyan-400 via-sky-400 to-yellow-300 text-slate-950'
                : 'border-slate-600 bg-slate-950/60 text-slate-400'
            }`}
          >
            <Zap className="h-5 w-5" />
            <span className="text-center text-[9px]">{specialLabel}</span>
            <span className="text-[8px] opacity-75">L</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            {...bindHold('light')}
            className="flex h-[13vh] min-h-[50px] max-h-[68px] w-[13vh] min-w-[50px] max-w-[68px] flex-col items-center justify-center rounded-full border-2 border-cyan-300/70 bg-cyan-500/25 font-display text-xs font-bold uppercase text-cyan-100 backdrop-blur-sm active:scale-95 active:bg-cyan-400/50"
          >
            LIGHT
            <span className="text-[9px] opacity-80">J</span>
          </button>
          <button
            type="button"
            {...bindHold('heavy')}
            className="flex h-[14vh] min-h-[54px] max-h-[72px] w-[14vh] min-w-[54px] max-w-[72px] flex-col items-center justify-center rounded-full border-2 border-amber-300/80 bg-amber-500/30 font-display text-xs font-bold uppercase text-amber-100 backdrop-blur-sm active:scale-95 active:bg-amber-400/55"
          >
            HEAVY
            <span className="text-[9px] opacity-80">K</span>
          </button>
        </div>
      </div>
    </div>
  );
};
