import type { SfxCue } from '../../shared/protocol.ts';

class HostAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.muted = window.localStorage.getItem('ph_muted') === '1';
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    return this.ctx;
  }

  isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    return ctx.state === 'running';
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean) {
    this.muted = next;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('ph_muted', next ? '1' : '0');
    }
  }

  play(cue: SfxCue) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    switch (cue) {
      case 'join':
        this.tone(ctx, 523.25, 'sine', now, 0.09, 0.14);
        this.tone(ctx, 659.25, 'sine', now + 0.07, 0.12, 0.14);
        break;
      case 'leave':
        this.tone(ctx, 392, 'sine', now, 0.08, 0.12);
        this.tone(ctx, 293.66, 'sine', now + 0.07, 0.12, 0.1);
        break;
      case 'start':
        this.tone(ctx, 440, 'triangle', now, 0.1, 0.18);
        this.tone(ctx, 554.37, 'triangle', now + 0.09, 0.1, 0.18);
        this.tone(ctx, 659.25, 'triangle', now + 0.18, 0.18, 0.2);
        break;
      case 'dice':
        for (let i = 0; i < 4; i++) {
          this.tone(ctx, 180 + i * 65, 'square', now + i * 0.045, 0.035, 0.07);
        }
        break;
      case 'hop':
        this.sweep(ctx, 340, 560, 'sine', now, 0.08, 0.15);
        break;
      case 'capture':
        this.sweep(ctx, 520, 110, 'sawtooth', now, 0.22, 0.2);
        this.tone(ctx, 880, 'triangle', now + 0.05, 0.12, 0.12);
        break;
      case 'ladder':
        [392, 493.88, 587.33, 783.99].forEach((f, idx) =>
          this.tone(ctx, f, 'triangle', now + idx * 0.06, 0.1, 0.14)
        );
        break;
      case 'chute':
        this.sweep(ctx, 740, 180, 'sawtooth', now, 0.35, 0.14);
        break;
      case 'card_play':
        this.sweep(ctx, 280, 440, 'triangle', now, 0.07, 0.14);
        break;
      case 'card_draw':
        this.tone(ctx, 620, 'sine', now, 0.05, 0.1);
        break;
      case 'nope':
      case 'error':
        this.tone(ctx, 185, 'sawtooth', now, 0.11, 0.16);
        this.tone(ctx, 155, 'sawtooth', now + 0.11, 0.16, 0.16);
        break;
      case 'bomb_tick':
        this.tone(ctx, 980, 'square', now, 0.04, 0.12);
        break;
      case 'explosion':
        this.noise(ctx, now, 0.45, 0.28);
        this.sweep(ctx, 160, 45, 'sawtooth', now, 0.45, 0.24);
        break;
      case 'defuse':
        this.tone(ctx, 587.33, 'sine', now, 0.1, 0.16);
        this.tone(ctx, 880, 'sine', now + 0.09, 0.18, 0.16);
        break;
      case 'cash':
        this.tone(ctx, 1174.66, 'sine', now, 0.07, 0.16);
        this.tone(ctx, 1567.98, 'sine', now + 0.07, 0.2, 0.18);
        break;
      case 'turn':
        this.tone(ctx, 523.25, 'sine', now, 0.09, 0.12);
        break;
      case 'reveal':
        this.tone(ctx, 329.63, 'triangle', now, 0.14, 0.15);
        this.tone(ctx, 493.88, 'triangle', now + 0.08, 0.22, 0.16);
        break;
      case 'vote':
        this.tone(ctx, 698.46, 'sine', now, 0.06, 0.1);
        break;
      case 'tick':
        this.tone(ctx, 840, 'sine', now, 0.03, 0.08);
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
          this.tone(ctx, f, 'triangle', now + idx * 0.09, 0.24, 0.18)
        );
        break;
    }
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    type: OscillatorType,
    start: number,
    duration: number,
    gainVal: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainVal, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private sweep(
    ctx: AudioContext,
    fromFreq: number,
    toFreq: number,
    type: OscillatorType,
    start: number,
    duration: number,
    gainVal: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromFreq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, toFreq), start + duration);
    gain.gain.setValueAtTime(gainVal, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private noise(ctx: AudioContext, start: number, duration: number, gainVal: number) {
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(start);
  }
}

export const hostAudio = new HostAudioEngine();
