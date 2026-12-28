import React, { useRef } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Shield, Zap } from 'lucide-react';
import { PlayerInput } from '../types';

interface TouchControlsProps {
  surgeReady: boolean;
  specialLabel: string;
  onInputChange: (key: keyof PlayerInput, active: boolean) => void;
}

/**
 * Ergonomic multi-touch mobile controls tuned for compact horizontal viewports
 * (640x360, 740x360, 844x390) with notch safe-area support.
 * Uses setPointerCapture + pointerId tracking so simultaneous holds
 * (e.g. Move Right + Jump + Light Attack) never drop or stick when thumbs slide.
 */
export const TouchControls: React.FC<TouchControlsProps> = ({
  surgeReady,
  specialLabel,
  onInputChange,
}) => {
  const activePointers = useRef<Record<string, Set<number>>>({});

  const setActive = (key: keyof PlayerInput, pointerId: number, down: boolean) => {
    let set = activePointers.current[key];
    if (!set) {
      set = new Set<number>();
      activePointers.current[key] = set;
    }
    const hadAny = set.size > 0;
    if (down) set.add(pointerId);
    else set.delete(pointerId);
    const hasAny = set.size > 0;
    if (down || hadAny !== hasAny) {
      onInputChange(key, down ? true : hasAny);
    }
  };

  const bindHold = (key: keyof PlayerInput) => ({
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
      setActive(key, e.pointerId, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setActive(key, e.pointerId, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      setActive(key, e.pointerId, false);
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      setActive(key, e.pointerId, false);
    },
  });

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between pb-1.5 sm:pb-3">
      {/* Bottom-Left Movement Pad (safe-area aware, thumb-friendly 46px+ targets on 640x360) */}
      <div className="safe-left safe-bottom pointer-events-auto relative ml-2 flex items-end sm:ml-5">
        <div className="grid grid-cols-3 gap-1.5">
          <div />
          <button
            type="button"
            aria-label="Jump"
            {...bindHold('jump')}
            className="touch-none flex h-[13.5vh] min-h-[46px] max-h-[62px] w-[13.5vh] min-w-[46px] max-w-[62px] flex-col items-center justify-center rounded-2xl border border-cyan-400/50 bg-slate-950/65 text-cyan-200 backdrop-blur-sm active:scale-95 active:bg-cyan-500/40"
          >
            <ArrowUp className="h-5 w-5" />
            <span className="hidden text-[8px] font-bold uppercase opacity-75 sm:block">W</span>
          </button>
          <div />

          <button
            type="button"
            aria-label="Move Left"
            {...bindHold('left')}
            className="touch-none flex h-[13.5vh] min-h-[46px] max-h-[62px] w-[13.5vh] min-w-[46px] max-w-[62px] flex-col items-center justify-center rounded-2xl border border-cyan-400/50 bg-slate-950/65 text-white backdrop-blur-sm active:scale-95 active:bg-cyan-500/40"
          >
            <ArrowLeft className="h-5 w-5" />
            <span className="hidden text-[8px] font-bold uppercase opacity-75 sm:block">A</span>
          </button>

          <button
            type="button"
            aria-label="Block"
            {...bindHold('block')}
            className="touch-none flex h-[13.5vh] min-h-[46px] max-h-[62px] w-[13.5vh] min-w-[46px] max-w-[62px] flex-col items-center justify-center rounded-2xl border border-amber-400/50 bg-slate-950/65 text-amber-200 backdrop-blur-sm active:scale-95 active:bg-amber-500/40"
          >
            <Shield className="h-5 w-5" />
            <span className="hidden text-[8px] font-bold uppercase opacity-75 sm:block">S</span>
          </button>

          <button
            type="button"
            aria-label="Move Right"
            {...bindHold('right')}
            className="touch-none flex h-[13.5vh] min-h-[46px] max-h-[62px] w-[13.5vh] min-w-[46px] max-w-[62px] flex-col items-center justify-center rounded-2xl border border-cyan-400/50 bg-slate-950/65 text-white backdrop-blur-sm active:scale-95 active:bg-cyan-500/40"
          >
            <ArrowRight className="h-5 w-5" />
            <span className="hidden text-[8px] font-bold uppercase opacity-75 sm:block">D</span>
          </button>
        </div>
      </div>

      {/* Bottom-Right Attack Cluster (safe-area aware, wide thumb hitboxes) */}
      <div className="safe-right safe-bottom pointer-events-auto relative mr-2 flex flex-col items-end gap-1.5 sm:mr-5 sm:gap-2">
        <div className="flex items-end gap-2">
          <button
            type="button"
            aria-label="Dash"
            {...bindHold('dash')}
            className="touch-none flex h-[12vh] min-h-[46px] max-h-[58px] w-[12vh] min-w-[46px] max-w-[58px] flex-col items-center justify-center rounded-full border border-sky-400/60 bg-sky-950/70 font-hud text-[9px] font-bold uppercase text-sky-200 backdrop-blur-sm active:scale-95 active:bg-sky-400/45"
          >
            DASH
            <span className="hidden text-[7px] opacity-65 sm:block">SHIFT</span>
          </button>

          <button
            type="button"
            aria-label="440V Special"
            {...bindHold('special')}
            className={`touch-none flex h-[15vh] min-h-[54px] max-h-[76px] w-[15vh] min-w-[54px] max-w-[76px] flex-col items-center justify-center rounded-full border-2 font-display text-[10px] font-bold uppercase leading-tight backdrop-blur-sm transition active:scale-95 ${
              surgeReady
                ? 'volt-ready-glow border-yellow-200 bg-gradient-to-br from-cyan-400 via-sky-400 to-yellow-300 text-slate-950'
                : 'border-slate-600 bg-slate-950/65 text-slate-400'
            }`}
          >
            <Zap className="h-4 w-4 sm:h-5 sm:w-5" />
            <span className="max-w-[52px] truncate text-center text-[8px] sm:text-[9px]">
              {specialLabel}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Light Attack"
            {...bindHold('light')}
            className="touch-none flex h-[13.5vh] min-h-[48px] max-h-[68px] w-[13.5vh] min-w-[48px] max-w-[68px] flex-col items-center justify-center rounded-full border-2 border-cyan-300/75 bg-cyan-500/30 font-display text-[11px] font-bold uppercase text-cyan-100 backdrop-blur-sm active:scale-95 active:bg-cyan-400/55"
          >
            LIGHT
            <span className="hidden text-[8px] opacity-80 sm:block">J</span>
          </button>
          <button
            type="button"
            aria-label="Heavy Attack"
            {...bindHold('heavy')}
            className="touch-none flex h-[14.5vh] min-h-[52px] max-h-[72px] w-[14.5vh] min-w-[52px] max-w-[72px] flex-col items-center justify-center rounded-full border-2 border-amber-300/85 bg-amber-500/35 font-display text-[11px] font-bold uppercase text-amber-100 backdrop-blur-sm active:scale-95 active:bg-amber-400/60"
          >
            HEAVY
            <span className="hidden text-[8px] opacity-80 sm:block">K</span>
          </button>
        </div>
      </div>
    </div>
  );
};
