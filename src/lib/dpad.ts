/**
 * Enables Android TV D-Pad (Arrow keys + Enter) spatial focus navigation
 * across visible `[data-tv-focus]` elements, scoped to `[data-tv-focus-scope="active"]`
 * whenever a modal overlay is open.
 */
export function installTVDpadNavigation(onBack?: () => void): () => void {
  const handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement
    ) {
      return;
    }

    if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') {
      if (onBack) {
        e.preventDefault();
        onBack();
      }
      return;
    }

    if (
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowDown' &&
      e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowRight'
    ) {
      return;
    }

    const activeScopes = document.querySelectorAll<HTMLElement>(
      '[data-tv-focus-scope="active"]'
    );
    const root: ParentNode =
      activeScopes.length > 0
        ? activeScopes[activeScopes.length - 1]
        : document;

    const candidates = Array.from(
      root.querySelectorAll<HTMLElement>('[data-tv-focus]')
    ).filter((el) => {
      const disabled =
        el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true';
      const rect = el.getBoundingClientRect();
      return !disabled && rect.width > 0 && rect.height > 0;
    });

    if (candidates.length === 0) return;

    e.preventDefault();
    const active = document.activeElement as HTMLElement | null;
    if (!active || !candidates.includes(active)) {
      candidates[0].focus();
      return;
    }

    const currentRect = active.getBoundingClientRect();
    const cx = currentRect.left + currentRect.width / 2;
    const cy = currentRect.top + currentRect.height / 2;

    let best: HTMLElement | null = null;
    let bestScore = Infinity;

    for (const el of candidates) {
      if (el === active) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2;
      const ey = r.top + r.height / 2;
      const dx = ex - cx;
      const dy = ey - cy;

      const inDirection =
        (e.key === 'ArrowRight' && dx > 12) ||
        (e.key === 'ArrowLeft' && dx < -12) ||
        (e.key === 'ArrowDown' && dy > 12) ||
        (e.key === 'ArrowUp' && dy < -12);

      if (!inDirection) continue;

      const primary =
        e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? Math.abs(dx) : Math.abs(dy);
      const cross =
        e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx);
      const score = primary + cross * 2.2;

      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best) {
      best.focus();
      best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  };

  window.addEventListener('keydown', handleKeyDown);
  return () => window.removeEventListener('keydown', handleKeyDown);
}
