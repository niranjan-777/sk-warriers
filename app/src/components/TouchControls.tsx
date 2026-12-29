import React, { useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Shield, Zap } from 'lucide-react';
import { PlayerInput } from '../types';

interface TouchControlsProps {
  surgeReady: boolean;
  specialLabel: string;
  onInputChange: (key: keyof PlayerInput, active: boolean) => void;
}

const DEADZONE = 0.18;
const JUMP_THRESHOLD = -0.45;
const BLOCK_THRESHOLD = 0.42;
const FLICK_DASH_THRESHOLD = 0.92;
const FLICK_WINDOW_MS = 160;

/**
 * Mobile-Landscape Fighting Controls:
 * - Bottom-Left: Smooth floating virtual analog joystick (safe-area aware)
 *   - Drag Left/Right -> Walk / Run (rapid edge snap triggers quick Dash!)
 *   - Push Up         -> Jump (supports diagonal forward/back jumps!)
 *   - Pull Down       -> Block / Crouch
 * - Bottom-Right: Multi-touch Light Attack, Heavy Attack, Dash & glowing 440V Special
 * Uses independent pointerId tracking + setPointerCapture so thumbs NEVER drop or stick.
 */
export const TouchControls: React.FC<TouchControlsProps> = ({
  surgeReady,
  specialLabel,
  onInputChange,
}) => {
  const activePointers = useRef<Record<string, Set<number>>>({});

  // Virtual Joystick state
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef<{ x: number; y: number; radius: number }>({ x: 0, y: 0, radius: 46 });
  const joyState = useRef({ left: false, right: false, jump: false, block: false });
  const lastDirTap = useRef<{ dir: -1 | 0 | 1; at: number }>({ dir: 0, at: 0 });
  const dashFiredOnFlick = useRef(false);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const [activeDir, setActiveDir] = useState<{
    left: boolean;
    right: boolean;
    up: boolean;
    down: boolean;
  }>({ left: false, right: false, up: false, down: false });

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

  const applyJoystickVector = (clientX: number, clientY: number) => {
    const { x: cx, y: cy, radius } = joyCenter.current;
    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(dist, radius);
    const angle = Math.atan2(rawDy, rawDx);
    const kx = dist > 0.5 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0.5 ? Math.sin(angle) * clampedDist : 0;

    setKnobOffset({ x: kx, y: ky, active: true });

    const nx = radius > 0 ? kx / radius : 0;
    const ny = radius > 0 ? ky / radius : 0;

    const nextLeft = nx < -DEADZONE;
    const nextRight = nx > DEADZONE;
    const nextJump = ny < JUMP_THRESHOLD;
    const nextBlock = !nextJump && ny > BLOCK_THRESHOLD;

    setActiveDir({ left: nextLeft, right: nextRight, up: nextJump, down: nextBlock });

    const prev = joyState.current;
    if (prev.left !== nextLeft) {
      prev.left = nextLeft;
      onInputChange('left', nextLeft);
    }
    if (prev.right !== nextRight) {
      prev.right = nextRight;
      onInputChange('right', nextRight);
    }
    if (prev.block !== nextBlock) {
      prev.block = nextBlock;
      onInputChange('block', nextBlock);
    }
    if (!prev.jump && nextJump) {
      prev.jump = true;
      onInputChange('jump', true);
    } else if (prev.jump && !nextJump) {
      prev.jump = false;
    }

    // Double-flick edge dash: rapid snap to extreme left/right triggers Dash smoothly
    const edgeDir: -1 | 0 | 1 =
      nx <= -FLICK_DASH_THRESHOLD ? -1 : nx >= FLICK_DASH_THRESHOLD ? 1 : 0;
    if (edgeDir !== 0 && !dashFiredOnFlick.current) {
      const now = performance.now();
      if (lastDirTap.current.dir === edgeDir && now - lastDirTap.current.at <= FLICK_WINDOW_MS) {
        dashFiredOnFlick.current = true;
        onInputChange('dash', true);
      }
      lastDirTap.current = { dir: edgeDir, at: now };
    } else if (Math.abs(nx) < 0.45) {
      dashFiredOnFlick.current = false;
    }
  };

  const releaseJoystick = () => {
    joyPointerId.current = null;
    dashFiredOnFlick.current = false;
    setKnobOffset({ x: 0, y: 0, active: false });
    setActiveDir({ left: false, right: false, up: false, down: false });
    const prev = joyState.current;
    if (prev.left) {
      prev.left = false;
      onInputChange('left', false);
    }
    if (prev.right) {
      prev.right = false;
      onInputChange('right', false);
    }
    if (prev.block) {
      prev.block = false;
      onInputChange('block', false);
    }
    prev.jump = false;
  };

  const bindJoystick = {
    onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => e.preventDefault(),
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (joyPointerId.current !== null) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = joyBaseRef.current?.getBoundingClientRect();
      if (!rect) return;
      joyPointerId.current = e.pointerId;
      joyCenter.current = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        radius: Math.max(36, rect.width * 0.4),
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported capture
      }
      applyJoystickVector(e.clientX, e.clientY);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== joyPointerId.current) return;
      e.preventDefault();
      applyJoystickVector(e.clientX, e.clientY);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== joyPointerId.current) return;
      e.preventDefault();
      releaseJoystick();
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== joyPointerId.current) return;
      releaseJoystick();
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== joyPointerId.current) return;
      releaseJoystick();
    },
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
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between pb-2 sm:pb-3.5">
      {/* Bottom-Left Floating Virtual Analog Joystick (safe-area aware) */}
      <div className="safe-left safe-bottom pointer-events-auto relative ml-3 flex items-end sm:ml-6">
        <div
          ref={joyBaseRef}
          role="application"
          aria-label="Virtual Movement Joystick (Drag Left/Right to Walk, Up to Jump, Down to Block)"
          data-testid="virtual-joystick"
          {...bindJoystick}
          className={`touch-none relative flex h-[30vh] min-h-[112px] max-h-[140px] w-[30vh] min-w-[112px] max-w-[140px] items-center justify-center rounded-full border-2 backdrop-blur-md transition-colors ${
            knobOffset.active
              ? 'border-cyan-300/80 bg-slate-950/60 shadow-[0_0_28px_rgba(34,211,238,0.38)]'
              : 'border-cyan-400/45 bg-slate-950/50 shadow-[0_0_16px_rgba(15,23,42,0.75)]'
          }`}
        >
          {/* Inner Guide Ring */}
          <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-cyan-400/25" />

          {/* Subtle Directional Labels */}
          <div
            className={`pointer-events-none absolute top-1.5 flex flex-col items-center text-[8px] font-bold uppercase ${
              activeDir.up ? 'text-cyan-300 scale-110' : 'text-slate-400/80'
            }`}
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </div>
          <div
            className={`pointer-events-none absolute bottom-1.5 flex flex-col items-center text-[8px] font-bold uppercase ${
              activeDir.down ? 'text-amber-300 scale-110' : 'text-slate-400/80'
            }`}
          >
            {activeDir.down ? <Shield className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </div>
          <div
            className={`pointer-events-none absolute left-1.5 ${
              activeDir.left ? 'text-cyan-300 scale-110' : 'text-slate-400/80'
            }`}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </div>
          <div
            className={`pointer-events-none absolute right-1.5 ${
              activeDir.right ? 'text-cyan-300 scale-110' : 'text-slate-400/80'
            }`}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </div>

          {/* Floating Analog Thumbstick Knob */}
          <div
            className={`pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border-2 shadow-xl transition-transform duration-75 sm:h-14 sm:w-14 ${
              activeDir.down
                ? 'border-amber-200 bg-gradient-to-br from-amber-400/85 to-orange-500/80 text-slate-950'
                : knobOffset.active
                  ? 'border-cyan-200 bg-gradient-to-br from-cyan-400/90 to-sky-500/80 text-slate-950'
                  : 'border-cyan-300/65 bg-slate-900/85 text-cyan-200'
            }`}
            style={{
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
          >
            <div className="h-4 w-4 rounded-full border border-white/50 bg-white/25" />
          </div>
        </div>
      </div>

      {/* Bottom-Right Attack Cluster (Light, Heavy, Dash & glowing 440V Special) */}
      <div className="safe-right safe-bottom pointer-events-auto relative mr-3 flex flex-col items-end gap-1.5 sm:mr-6 sm:gap-2">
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
            className="touch-none flex h-[13.5vh] min-h-[48px] max-h-[68px] w-[13.5vh] min-w-[48px] max-h-[68px] max-w-[68px] flex-col items-center justify-center rounded-full border-2 border-cyan-300/75 bg-cyan-500/30 font-display text-[11px] font-bold uppercase text-cyan-100 backdrop-blur-sm active:scale-95 active:bg-cyan-400/55"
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
