import { phoneAudio } from './audio.ts';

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
