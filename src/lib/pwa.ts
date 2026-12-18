import { phoneAudio } from './audio.ts';

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      (document as any).webkitFullscreenElement
  );
}

export async function toggleFullscreen(lockLandscape = false): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  try {
    if (isFullscreenActive()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if ((document as any).webkitExitFullscreen) await (document as any).webkitExitFullscreen();
      try {
        (screen.orientation as any)?.unlock?.();
      } catch {
        // ignore unsupported orientation unlock
      }
      return false;
    }

    const el = document.documentElement as any;
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();

    if (lockLandscape) {
      try {
        await (screen.orientation as any)?.lock?.('landscape');
      } catch {
        // iOS Safari & desktop browsers reject orientation.lock gracefully
      }
    }
    return true;
  } catch {
    return isFullscreenActive();
  }
}

export async function requestLandscapeFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (!isFullscreenActive()) {
    return toggleFullscreen(true);
  }
  try {
    await (screen.orientation as any)?.lock?.('landscape');
  } catch {
    // graceful fallback on iOS Safari
  }
  return true;
}

export async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      return await (navigator as any).wakeLock.request('screen');
    }
  } catch {
    // Low battery mode or unsupported browser
  }
  return null;
}

export type HapticPattern = 'tap' | 'turn' | 'alert' | 'win';

export function triggerHaptic(pattern: HapticPattern = 'tap') {
  phoneAudio.playFeedback(pattern);
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    switch (pattern) {
      case 'tap':
        navigator.vibrate(14);
        break;
      case 'turn':
        navigator.vibrate([25, 40, 35]);
        break;
      case 'alert':
        navigator.vibrate([60, 40, 60]);
        break;
      case 'win':
        navigator.vibrate([30, 30, 30, 30, 80]);
        break;
    }
  } catch {
    // ignore unsupported contexts
  }
}
