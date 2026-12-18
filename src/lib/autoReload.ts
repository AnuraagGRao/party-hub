declare const __APP_BUILD_ID__: string;

const RELOAD_GUARD_KEY = 'ph_last_auto_reload';
const MIN_RELOAD_INTERVAL_MS = 15_000;

export function getCurrentBuildId(): string {
  return typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : 'dev';
}

export function isChunkLoadError(err: unknown): boolean {
  const msg =
    typeof err === 'string'
      ? err
      : err instanceof Error
      ? err.message
      : String(err ?? '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('ChunkLoadError') ||
    msg.includes('Loading chunk')
  );
}

/**
 * Safely reloads the page with a sessionStorage cooldown guard so a persistent
 * outage can never trap the TV in an infinite reload loop.
 */
export function triggerSafeReload(reason: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? '0');
    const now = Date.now();
    if (now - last < MIN_RELOAD_INTERVAL_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
  } catch {
    // Ignore storage errors (private mode / TV sandbox)
  }
  console.info(`[PartyHub] Auto-refreshing (${reason})`);
  window.location.reload();
  return true;
}

export function installAutoReloadListeners(): () => void {
  if (typeof window === 'undefined') return () => {};

  const onPreloadError = (ev: Event) => {
    ev.preventDefault();
    triggerSafeReload('vite_preload_error');
  };

  const onUnhandledRejection = (ev: PromiseRejectionEvent) => {
    if (isChunkLoadError(ev.reason)) {
      ev.preventDefault();
      triggerSafeReload('dynamic_import_error');
    }
  };

  window.addEventListener('vite:preloadError', onPreloadError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  return () => {
    window.removeEventListener('vite:preloadError', onPreloadError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  };
}

/**
 * Polls /version.json periodically (and on tab wake/online) to detect fresh
 * deployments. Calls `onUpdateAvailable` when a new buildId is live.
 */
export function startVersionWatch(
  onUpdateAvailable: (latestBuildId: string) => void,
  intervalMs = 45_000
): () => void {
  if (typeof window === 'undefined' || (import.meta as any).env?.DEV) return () => {};

  let stopped = false;
  const current = getCurrentBuildId();

  const check = async () => {
    if (stopped || document.visibilityState === 'hidden') return;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store'
      });
      if (!res.ok) return;
      const data = (await res.json()) as { buildId?: string };
      if (data.buildId && data.buildId !== current) {
        onUpdateAvailable(data.buildId);
      }
    } catch {
      // Transient offline / network blip — ignore cleanly
    }
  };

  const timer = window.setInterval(check, intervalMs);
  const onWake = () => {
    if (document.visibilityState === 'visible') void check();
  };
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('online', onWake);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onWake);
    window.removeEventListener('online', onWake);
  };
}
