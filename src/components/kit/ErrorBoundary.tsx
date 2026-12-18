import React from 'react';
import { RefreshCw } from 'lucide-react';
import { isChunkLoadError, triggerSafeReload } from '../../lib/autoReload.ts';

interface ErrorBoundaryState {
  hasError: boolean;
  secondsLeft: number;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; label?: string },
  ErrorBoundaryState
> {
  private timer: number | null = null;

  constructor(props: { children: React.ReactNode; label?: string }) {
    super(props);
    this.state = { hasError: false, secondsLeft: 5, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      secondsLeft: 5,
      message: error?.message || 'Screen failed to render.'
    };
  }

  componentDidCatch(error: Error) {
    if (isChunkLoadError(error)) {
      triggerSafeReload('error_boundary_chunk');
      return;
    }
    this.startCountdown();
  }

  componentWillUnmount() {
    if (this.timer) window.clearInterval(this.timer);
  }

  private startCountdown() {
    if (this.timer) return;
    this.timer = window.setInterval(() => {
      this.setState((prev) => {
        if (prev.secondsLeft <= 1) {
          if (this.timer) {
            window.clearInterval(this.timer);
            this.timer = null;
          }
          triggerSafeReload('error_boundary_auto');
          return { ...prev, secondsLeft: 0 };
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="stage-bg flex min-h-[360px] h-full w-full flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-3xl border border-amber-500/40 bg-slate-900/95 p-7 shadow-card">
          <div className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">
            Recovering {this.props.label ?? 'Party Hub'}
          </div>
          <h2 className="mt-2 font-display text-2xl font-extrabold text-white">
            Refreshing screen in {this.state.secondsLeft}s…
          </h2>
          <p className="mt-2 text-xs text-slate-400">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="tactile-btn mt-5 inline-flex items-center gap-2 rounded-2xl bg-cyan-400 px-6 py-3 font-display text-sm font-black text-slate-950"
          >
            <RefreshCw className="h-4 w-4" />
            Reload Now
          </button>
        </div>
      </div>
    );
  }
}
