import React from 'react';
import { Zap } from 'lucide-react';

interface PreloaderProps {
  title: string;
  collegeName: string;
  progress: number;
  label: string;
  visible: boolean;
}

export const Preloader: React.FC<PreloaderProps> = ({
  title,
  collegeName,
  progress,
  label,
  visible,
}) => {
  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#040912]/95 px-6 text-center backdrop-blur-sm">
      <div className="mb-3 flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-amber-300">
        <Zap className="h-3.5 w-3.5 fill-amber-300" />
        {collegeName}
      </div>
      <h1 className="font-display text-4xl font-bold uppercase tracking-wider text-white drop-shadow-[0_0_24px_rgba(34,211,238,0.45)] sm:text-5xl">
        {title}
      </h1>
      <p className="mt-2 font-hud text-sm uppercase tracking-[0.25em] text-cyan-300">
        Loading 3D Arena...
      </p>

      <div className="mt-6 h-2.5 w-64 overflow-hidden rounded-full border border-slate-700 bg-slate-900 sm:w-80">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-400 transition-all duration-300"
          style={{ width: `${Math.max(8, Math.min(100, progress))}%` }}
        />
      </div>
      <div className="mt-2 text-xs text-slate-400">{label}</div>
    </div>
  );
};
