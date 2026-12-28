import React, { useEffect, useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';
import {
  enterTrueFullscreenLandscape,
  isMobileDevice,
  isStandalonePwa,
} from '../utils/fullscreen';

export const RotateOverlay: React.FC = () => {
  const [isPortrait, setIsPortrait] = useState(false);
  const [needsFullscreenPrompt, setNeedsFullscreenPrompt] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
    setIsIos(ios);

    const check = () => {
      const mobile = isMobileDevice();
      const portrait = mobile && window.innerHeight > window.innerWidth;
      setIsPortrait(portrait);

      const inFullscreen = Boolean(document.fullscreenElement) || isStandalonePwa();
      setNeedsFullscreenPrompt(mobile && !portrait && !inFullscreen);
    };

    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    document.addEventListener('fullscreenchange', check);

    // Auto-attempt fullscreen ONCE on first touch gesture in landscape (never nag every punch!)
    let attemptedAutoFs = false;
    const onFirstTap = () => {
      if (attemptedAutoFs) return;
      if (isMobileDevice() && window.innerWidth > window.innerHeight && !document.fullscreenElement) {
        attemptedAutoFs = true;
        enterTrueFullscreenLandscape().finally(check);
      }
    };
    window.addEventListener('pointerdown', onFirstTap, { passive: true });

    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
      document.removeEventListener('fullscreenchange', check);
      window.removeEventListener('pointerdown', onFirstTap);
    };
  }, []);

  if (isPortrait) {
    return (
      <div
        onClick={() => {
          enterTrueFullscreenLandscape();
        }}
        className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#050b14]/98 px-6 text-center backdrop-blur-md"
      >
        <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-cyan-400/40 bg-cyan-500/10 shadow-[0_0_40px_rgba(34,211,238,0.28)]">
          <Smartphone className="animate-rotate-phone h-12 w-12 text-cyan-300" />
        </div>
        <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-amber-300">
          Rotate your phone horizontally to fight!
        </h2>
        <p className="mt-2 max-w-xs text-sm text-slate-300">
          Locks full-screen landscape with zero browser bars so only the 3D arena fills your screen.
        </p>
        <button
          type="button"
          onClick={() => enterTrueFullscreenLandscape()}
          className="mt-6 rounded-xl bg-gradient-to-r from-cyan-500 to-amber-400 px-6 py-3 font-hud text-sm font-bold uppercase tracking-wider text-slate-950 shadow-lg"
        >
          Tap for Fullscreen
        </button>
      </div>
    );
  }

  // Subtle auto re-prompt pill positioned cleanly at bottom-center (between D-pad & attacks — ZERO HUD overlap!)
  if (needsFullscreenPrompt) {
    return (
      <button
        type="button"
        onClick={() => {
          enterTrueFullscreenLandscape();
          setNeedsFullscreenPrompt(false);
        }}
        className="fixed bottom-1.5 left-1/2 z-[95] flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-cyan-300/65 bg-slate-950/90 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cyan-200 shadow-lg backdrop-blur-md active:scale-95"
      >
        <Maximize2 className="h-2.5 w-2.5 text-amber-300" />
        {isIos ? 'Add to Home Screen' : 'Fullscreen'}
      </button>
    );
  }

  return null;
};
