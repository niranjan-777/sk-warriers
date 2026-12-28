export async function enterTrueFullscreenLandscape(): Promise<boolean> {
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  try {
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
      }
    }
  } catch {
    // Browser may require direct user gesture
  }

  try {
    const orient = screen.orientation as unknown as { lock?: (o: string) => Promise<void> };
    if (orient?.lock) {
      await orient.lock('landscape');
    }
  } catch {
    // Orientation lock not supported on all browsers (e.g., iOS Safari)
  }

  return Boolean(document.fullscreenElement);
}

export function isStandalonePwa(): boolean {
  return (
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as unknown as { standalone?: boolean }).standalone)
  );
}

export function isMobileDevice(): boolean {
  const hasTouch =
    'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return mobileUa || (hasTouch && Math.min(window.innerWidth, window.innerHeight) <= 720);
}
