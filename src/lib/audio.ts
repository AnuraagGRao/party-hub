import type { SfxCue } from '../../shared/protocol.ts';

const WOOD_GAMES = new Set(['chess', 'checkers', 'nine-mens-morris', 'peg-solitaire', 'backgammon']);
const CARD_GAMES = new Set(['uno', 'monopoly-deal', 'exploding-babes']);

function jitter(base: number, pct = 0.05): number {
  return base * (1 + (Math.random() * 2 - 1) * pct);
}

class BaseAudioBus {
  protected ctx: AudioContext | null = null;
  protected master: GainNode | null = null;
  protected reverbSend: GainNode | null = null;
  protected noiseBuffer: AudioBuffer | null = null;
  protected muted = false;
  protected volume = 0.8;

  constructor(private readonly muteKey: string, private readonly volKey: string, defaultVol: number) {
    this.volume = defaultVol;
    if (typeof window !== 'undefined') {
      this.muted = window.localStorage.getItem(muteKey) === '1';
      const savedVol = Number(window.localStorage.getItem(volKey));
      if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
        this.volume = savedVol;
      }
    }
  }

  protected ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      const ctx = new Ctx();
      this.ctx = ctx;

      // Dynamics limiter keeps layered impacts crisp without harsh clipping
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.master = master;

      // Subtle living-room impulse reverb
      const reverb = ctx.createConvolver();
      reverb.buffer = this.createRoomImpulse(ctx, 0.72, 3.2);
      const revFilter = ctx.createBiquadFilter();
      revFilter.type = 'lowpass';
      revFilter.frequency.value = 2800;
      const revSend = ctx.createGain();
      revSend.gain.value = 0.2;
      revSend.connect(reverb);
      reverb.connect(revFilter);
      revFilter.connect(master);
      this.reverbSend = revSend;

      this.noiseBuffer = this.createNoiseBuffer(ctx, 1.0);
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createRoomImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const out = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        out[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return impulse;
  }

  protected route(ctx: AudioContext, node: AudioNode, wet = 0.15) {
    if (!this.master) return;
    node.connect(this.master);
    if (wet > 0 && this.reverbSend) {
      const s = ctx.createGain();
      s.gain.value = wet;
      node.connect(s);
      s.connect(this.reverbSend);
    }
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
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(next ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(this.muteKey, next ? '1' : '0');
    }
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(next: number) {
    const clamped = Math.max(0, Math.min(1, next));
    this.volume = clamped;
    if (this.master && this.ctx && !this.muted) {
      this.master.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.015);
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(this.volKey, String(clamped));
    }
  }

  protected tone(
    ctx: AudioContext,
    freq: number,
    type: OscillatorType,
    start: number,
    duration: number,
    gainVal: number,
    wet = 0.18,
    filterHz?: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    let last: AudioNode = osc;
    if (filterHz) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterHz, start);
      last.connect(f);
      last = f;
    }
    last.connect(gain);
    this.route(ctx, gain, wet);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  protected sweep(
    ctx: AudioContext,
    fromFreq: number,
    toFreq: number,
    type: OscillatorType,
    start: number,
    duration: number,
    gainVal: number,
    wet = 0.16,
    filterHz?: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, fromFreq), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, toFreq), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    let last: AudioNode = osc;
    if (filterHz) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterHz, start);
      last.connect(f);
      last = f;
    }
    last.connect(gain);
    this.route(ctx, gain, wet);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  protected noiseBurst(
    ctx: AudioContext,
    start: number,
    duration: number,
    gainVal: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q = 1.0,
    wet = 0.16
  ) {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, freqEnd), start + duration);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    this.route(ctx, gain, wet);
    src.start(start, Math.random() * 0.4, duration + 0.03);
  }

  /** Tactile sculpted wooden piece clack */
  protected woodClack(ctx: AudioContext, start: number, pitch = 1.0, vol = 0.24) {
    this.tone(ctx, jitter(255 * pitch, 0.04), 'triangle', start, 0.055, vol, 0.12, 950);
    this.tone(ctx, jitter(690 * pitch, 0.05), 'sine', start, 0.028, vol * 0.45, 0.1);
    this.noiseBurst(ctx, start, 0.022, vol * 0.65, 'bandpass', 1800 * pitch, 900 * pitch, 2.2, 0.08);
  }

  /** Crisp paper/card snap or slide */
  protected cardSnap(ctx: AudioContext, start: number, vol = 0.22) {
    this.noiseBurst(ctx, start, 0.045, vol, 'bandpass', 2400, 1100, 1.4, 0.12);
    this.sweep(ctx, jitter(420, 0.06), 190, 'triangle', start, 0.04, vol * 0.4, 0.08);
  }

  protected cardSlide(ctx: AudioContext, start: number, vol = 0.14) {
    this.noiseBurst(ctx, start, 0.085, vol, 'bandpass', 1500, 3200, 1.8, 0.1);
  }

  /** Realistic tumbling dice rattle */
  protected diceRattle(ctx: AudioContext, start: number) {
    const hits = 5;
    for (let i = 0; i < hits; i++) {
      const t = start + i * 0.042 + Math.random() * 0.015;
      this.woodClack(ctx, t, 1.35 + Math.random() * 0.45, 0.14 + (i === hits - 1 ? 0.06 : 0));
    }
  }

  /** Classic metallic cash register cha-ching */
  protected cashChing(ctx: AudioContext, start: number, vol = 0.2) {
    // Mechanical key click
    this.noiseBurst(ctx, start, 0.025, vol * 0.55, 'highpass', 3000, 3000, 1.0, 0.06);
    // Twin bright bell partials
    this.tone(ctx, 1318.5, 'sine', start + 0.025, 0.36, vol, 0.35);
    this.tone(ctx, 2637.0, 'sine', start + 0.025, 0.24, vol * 0.35, 0.3);
    this.tone(ctx, 1760.0, 'sine', start + 0.095, 0.42, vol * 0.95, 0.4);
    this.tone(ctx, 3520.0, 'sine', start + 0.095, 0.26, vol * 0.3, 0.35);
  }

  /** Sharp mechanical metallic click/clack */
  protected metalClick(ctx: AudioContext, start: number, pitch = 1.0, vol = 0.22) {
    this.noiseBurst(ctx, start, 0.028, vol * 0.9, 'bandpass', 3400 * pitch, 1600 * pitch, 3.0, 0.12);
    this.tone(ctx, jitter(1260 * pitch, 0.04), 'triangle', start, 0.035, vol * 0.4, 0.14);
    this.tone(ctx, jitter(2420 * pitch, 0.05), 'sine', start, 0.02, vol * 0.25, 0.12);
  }

  /** Tiny brass casing bounce ping */
  protected shellClink(ctx: AudioContext, start: number, pitch = 1.0, vol = 0.16) {
    this.tone(ctx, jitter(3180 * pitch, 0.05), 'sine', start, 0.09, vol, 0.32);
    this.tone(ctx, jitter(4720 * pitch, 0.06), 'sine', start + 0.004, 0.06, vol * 0.5, 0.28);
    this.noiseBurst(ctx, start, 0.02, vol * 0.4, 'highpass', 5200, 5200, 1.2, 0.12);
  }

  /** Layered metallic shimmer partials */
  protected metalRing(
    ctx: AudioContext,
    start: number,
    partials: number[],
    baseVol = 0.12,
    decay = 0.3,
    wet = 0.4
  ) {
    partials.forEach((f, i) => {
      const vol = baseVol * (1 - i * 0.16);
      const dur = Math.max(0.06, decay * (1 - i * 0.12));
      this.tone(ctx, jitter(f, 0.02), i % 2 === 0 ? 'sine' : 'triangle', start + i * 0.004, dur, Math.max(0.01, vol), wet);
    });
  }

  /** Crossfire suppressed tactical pistol crack */
  protected suppressedShot(ctx: AudioContext, start: number, vol = 0.3) {
    this.noiseBurst(ctx, start, 0.075, vol * 0.95, 'bandpass', 2000, 650, 0.9, 0.18);
    this.noiseBurst(ctx, start, 0.045, vol * 0.55, 'highpass', 4200, 1600, 1.2, 0.1);
    this.sweep(ctx, jitter(190, 0.05), 48, 'triangle', start, 0.12, vol * 0.95, 0.2, 460);
    this.tone(ctx, jitter(110, 0.05), 'sine', start, 0.075, vol * 0.55, 0.08);
  }

  /** Heavy elimination hit-marker chime */
  protected hitMarker(ctx: AudioContext, start: number, vol = 0.2) {
    this.sweep(ctx, 150, 45, 'sine', start, 0.2, vol * 1.1, 0.2);
    this.noiseBurst(ctx, start, 0.05, vol * 0.55, 'bandpass', 1700, 900, 1.4, 0.12);
    this.tone(ctx, 1318.5, 'sine', start, 0.3, vol * 0.85, 0.36);
    this.tone(ctx, 1975.5, 'sine', start + 0.02, 0.24, vol * 0.55, 0.34);
    this.tone(ctx, 2637.0, 'sine', start + 0.02, 0.14, vol * 0.28, 0.3);
  }

  /** Tactical magazine reload double clack */
  protected reloadClack(ctx: AudioContext, start: number, vol = 0.24) {
    this.metalClick(ctx, start, 0.85, vol);
    this.noiseBurst(ctx, start + 0.02, 0.06, vol * 0.65, 'bandpass', 1200, 600, 1.8, 0.12);
    this.metalClick(ctx, start + 0.13, 1.15, vol * 1.05);
    this.tone(ctx, 196, 'triangle', start + 0.13, 0.05, vol * 0.32, 0.14, 900);
  }

  /** Neon plasma hum + electric whoosh */
  protected plasmaWhoosh(ctx: AudioContext, start: number, vol = 0.18) {
    this.tone(ctx, 92, 'sawtooth', start, 0.3, vol * 0.4, 0.1, 520);
    this.sweep(ctx, 180, 720, 'sawtooth', start, 0.32, vol * 0.75, 0.2, 1400);
    this.noiseBurst(ctx, start, 0.34, vol * 0.9, 'bandpass', 600, 3200, 1.6, 0.22);
    this.tone(ctx, 1240, 'sine', start + 0.04, 0.18, vol * 0.28, 0.26);
  }

  /** Deep metallic bumper bash + harmonic spark ring */
  protected bumperBash(ctx: AudioContext, start: number, vol = 0.26) {
    this.sweep(ctx, 170, 42, 'sawtooth', start, 0.22, vol * 1.15, 0.18, 520);
    this.noiseBurst(ctx, start, 0.14, vol * 0.9, 'bandpass', 900, 280, 1.2, 0.18);
    this.noiseBurst(ctx, start, 0.04, vol * 0.45, 'highpass', 3200, 3200, 1.2, 0.12);
    this.metalRing(ctx, start + 0.01, [2093, 3136, 4186], vol * 0.42, 0.3, 0.36);
  }

  /** Buzzing electric ring-out zap */
  protected plasmaZap(ctx: AudioContext, start: number, vol = 0.2) {
    this.tone(ctx, 60, 'sawtooth', start, 0.25, vol * 0.32, 0.08, 300);
    this.sweep(ctx, 1600, 180, 'square', start, 0.34, vol * 0.62, 0.18, 2400);
    this.sweep(ctx, 900, 120, 'sawtooth', start, 0.3, vol * 0.42, 0.14, 1400);
    this.noiseBurst(ctx, start, 0.3, vol * 0.72, 'bandpass', 3600, 900, 2.4, 0.2);
  }

  /** Crisp high-tech countdown synth beep */
  protected synthBeep(ctx: AudioContext, start: number, vol = 0.14, freq = 988) {
    this.tone(ctx, freq, 'square', start, 0.07, vol * 0.65, 0.14, 2600);
    this.tone(ctx, freq * 2, 'sine', start, 0.05, vol * 0.24, 0.12);
  }

  /** Accelerating tense plasma core pulse */
  protected plasmaPulse(ctx: AudioContext, start: number, vol = 0.16) {
    this.sweep(ctx, 420, 170, 'sawtooth', start, 0.16, vol * 0.85, 0.16, 900);
    this.sweep(ctx, 520, 200, 'sawtooth', start + 0.075, 0.12, vol * 0.65, 0.14, 1100);
    this.tone(ctx, 70, 'sine', start, 0.2, vol * 0.65, 0.1);
    this.tone(ctx, 620, 'square', start, 0.05, vol * 0.38, 0.1, 1600);
  }

  /** Snappy electric arc tag-transfer swipe */
  protected electricArc(ctx: AudioContext, start: number, vol = 0.2) {
    this.noiseBurst(ctx, start, 0.1, vol * 0.95, 'bandpass', 4200, 1100, 1.8, 0.16);
    this.sweep(ctx, 1900, 340, 'square', start, 0.12, vol * 0.6, 0.14, 2400);
    this.tone(ctx, 2960, 'sine', start + 0.02, 0.06, vol * 0.3, 0.16);
    this.noiseBurst(ctx, start, 0.03, vol * 0.4, 'highpass', 5200, 5200, 1.2, 0.1);
  }

  /** Pneumatic dash air burst */
  protected pneumaticDash(ctx: AudioContext, start: number, vol = 0.22) {
    this.noiseBurst(ctx, start, 0.26, vol, 'bandpass', 900, 3600, 1.1, 0.24);
    this.noiseBurst(ctx, start, 0.18, vol * 0.7, 'lowpass', 500, 120, 0.9, 0.14);
    this.sweep(ctx, 140, 460, 'sawtooth', start, 0.2, vol * 0.55, 0.16, 1000);
    this.metalClick(ctx, start + 0.01, 1.2, vol * 0.7);
  }

  /** Crisp katana air whoosh */
  protected katanaWhoosh(ctx: AudioContext, start: number, vol = 0.2) {
    this.noiseBurst(ctx, start, 0.16, vol, 'bandpass', 700, 4200, 2.2, 0.2);
    this.noiseBurst(ctx, start, 0.1, vol * 0.45, 'highpass', 2800, 1500, 1.5, 0.14);
    this.sweep(ctx, 620, 1900, 'sine', start, 0.12, vol * 0.25, 0.18);
  }

  /** Ringing steel-on-steel parry clang */
  protected parryClang(ctx: AudioContext, start: number, vol = 0.2) {
    this.noiseBurst(ctx, start, 0.05, vol, 'bandpass', 4200, 2200, 2.6, 0.2);
    this.tone(ctx, 620, 'triangle', start, 0.16, vol * 0.5, 0.2, 2200);
    this.metalRing(ctx, start, [1860, 2790, 3950, 5230], vol * 0.7, 0.42, 0.42);
  }

  /** Crushing guard-break anvil impact */
  protected anvilHit(ctx: AudioContext, start: number, vol = 0.28) {
    this.sweep(ctx, 150, 38, 'triangle', start, 0.3, vol * 1.15, 0.2, 480);
    this.tone(ctx, 90, 'sine', start, 0.25, vol * 0.7, 0.16);
    this.noiseBurst(ctx, start, 0.26, vol, 'lowpass', 1800, 220, 0.8, 0.24);
    this.noiseBurst(ctx, start, 0.04, vol * 0.5, 'highpass', 3400, 3400, 1.2, 0.12);
    this.metalRing(ctx, start, [840, 1330, 2140], vol * 0.42, 0.22, 0.38);
  }

  /** Dramatic KO gong */
  protected koGong(ctx: AudioContext, start: number, vol = 0.22, base = 146.8) {
    this.noiseBurst(ctx, start, 0.06, vol * 0.65, 'lowpass', 1200, 300, 0.9, 0.14);
    const partials = [1, 1.5, 2, 3, 4];
    partials.forEach((m, i) => {
      const type: OscillatorType = i % 2 === 0 ? 'sine' : 'triangle';
      this.tone(ctx, base * m, type, start + i * 0.006, 1.0 - i * 0.13, vol * (0.85 - i * 0.14), 0.44 - i * 0.03);
    });
  }

  /** Punchy zombie-siege shotgun/rifle boom */
  protected shotgunBoom(ctx: AudioContext, start: number, vol = 0.32) {
    this.noiseBurst(ctx, start, 0.42, vol * 1.05, 'lowpass', 2400, 180, 0.8, 0.4);
    this.noiseBurst(ctx, start, 0.06, vol * 0.7, 'highpass', 3000, 1200, 1.2, 0.16);
    this.sweep(ctx, 160, 36, 'sawtooth', start, 0.4, vol, 0.3, 520);
    this.sweep(ctx, 110, 40, 'sine', start, 0.28, vol * 0.75, 0.2);
  }

  /** Crisp headshot crunch + bell ping */
  protected headshotCrunch(ctx: AudioContext, start: number, vol = 0.24) {
    this.noiseBurst(ctx, start, 0.1, vol, 'bandpass', 1600, 420, 0.9, 0.16);
    this.noiseBurst(ctx, start, 0.03, vol * 0.5, 'highpass', 4200, 4200, 1.2, 0.1);
    this.sweep(ctx, 240, 80, 'triangle', start, 0.08, vol * 0.75, 0.12);
    this.tone(ctx, 1568, 'sine', start, 0.32, vol * 0.55, 0.34);
    this.tone(ctx, 2349, 'sine', start + 0.02, 0.24, vol * 0.25, 0.32);
    this.tone(ctx, 3136, 'sine', start, 0.22, vol * 0.22, 0.3);
  }

  /** Low guttural zombie groan */
  protected zombieGroan(ctx: AudioContext, start: number, vol = 0.18) {
    this.sweep(ctx, 118, 74, 'sawtooth', start, 0.55, vol, 0.28, 480);
    this.sweep(ctx, 92, 58, 'sawtooth', start + 0.16, 0.5, vol * 0.85, 0.26, 380);
    this.tone(ctx, 64, 'triangle', start, 0.5, vol * 0.7, 0.2, 260);
    this.noiseBurst(ctx, start, 0.5, vol * 0.55, 'lowpass', 420, 180, 1.1, 0.2);
  }

  /** Dull barricade impact thud */
  protected barrierThud(ctx: AudioContext, start: number, vol = 0.24) {
    this.sweep(ctx, 130, 42, 'sine', start, 0.26, vol, 0.16);
    this.noiseBurst(ctx, start, 0.2, vol * 0.95, 'lowpass', 900, 160, 0.8, 0.18);
    this.woodClack(ctx, start, 0.6, vol * 0.8);
  }

  /** Hammer strike + weld sizzle for barricade repair */
  protected repairHammer(ctx: AudioContext, start: number, vol = 0.22) {
    this.metalClick(ctx, start, 0.9, vol * 1.1);
    this.noiseBurst(ctx, start, 0.05, vol * 0.8, 'bandpass', 1800, 700, 1.6, 0.14);
    this.tone(ctx, 540, 'triangle', start, 0.08, vol * 0.5, 0.16, 1400);
    const weldStart = start + 0.11;
    this.noiseBurst(ctx, weldStart, 0.34, vol * 0.42, 'highpass', 5200, 3200, 1.4, 0.16);
    for (let i = 0; i < 3; i++) {
      this.noiseBurst(ctx, weldStart + i * 0.09, 0.025, vol * 0.22, 'highpass', 6400, 6400, 1.0, 0.1);
    }
  }

  /** Mystical Ascension Altar chord */
  protected altarChord(ctx: AudioContext, start: number, vol = 0.16) {
    [293.66, 440, 587.33, 880, 1174.66].forEach((f, i) => {
      this.tone(ctx, f, i % 2 === 0 ? 'sine' : 'triangle', start + i * 0.055, 0.72 - i * 0.06, vol, 0.52);
    });
    this.tone(ctx, 73.42, 'sine', start, 0.62, vol * 0.65, 0.32);
    this.tone(ctx, 2349.32, 'sine', start + 0.16, 0.5, vol * 0.26, 0.58);
    this.noiseBurst(ctx, start, 0.42, vol * 0.28, 'highpass', 1200, 1200, 1.0, 0.5);
  }
}

class HostAudioEngine extends BaseAudioBus {
  constructor() {
    super('ph_muted', 'ph_volume', 0.8);
  }

  testSound(gameId?: string) {
    this.unlock().then((ok) => {
      if (!ok) return;
      if (gameId === 'battleship') {
        this.play('hop', gameId);
        window.setTimeout(() => this.play('capture', gameId), 260);
      } else if (gameId === 'drive-your-car') {
        this.play('dice', gameId);
        window.setTimeout(() => this.play('ladder', gameId), 220);
      } else if (gameId === 'crossfire-protocol') {
        this.play('hop', gameId);
        window.setTimeout(() => this.play('capture', gameId), 230);
      } else if (gameId === 'neon-drift-arena') {
        this.play('dice', gameId);
        window.setTimeout(() => this.play('capture', gameId), 230);
      } else if (gameId === 'bomb-tag') {
        this.play('capture', gameId);
        window.setTimeout(() => this.play('explosion', gameId), 240);
      } else if (gameId === 'blade-clash') {
        this.play('card_play', gameId);
        window.setTimeout(() => this.play('defuse', gameId), 210);
      } else if (gameId === 'zombie-siege') {
        this.play('hop', gameId);
        window.setTimeout(() => this.play('capture', gameId), 240);
      } else if (CARD_GAMES.has(gameId ?? '')) {
        this.play('card_play', gameId);
        window.setTimeout(() => this.play('defuse', gameId), 160);
      } else if (gameId === 'money-game') {
        this.play('cash', gameId);
      } else {
        this.play('start', gameId);
      }
    });
  }

  play(cue: SfxCue, gameId?: string) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const gid = gameId ?? '';

    switch (cue) {
      case 'join':
        this.tone(ctx, 523.25, 'triangle', now, 0.14, 0.14, 0.24, 2400);
        this.tone(ctx, 659.25, 'sine', now + 0.06, 0.18, 0.14, 0.28);
        this.tone(ctx, 1046.5, 'sine', now + 0.12, 0.22, 0.09, 0.32);
        break;

      case 'leave':
        this.tone(ctx, 440, 'sine', now, 0.1, 0.12, 0.2);
        this.sweep(ctx, 360, 220, 'triangle', now + 0.06, 0.16, 0.11, 0.2, 1200);
        break;

      case 'start':
        [392, 493.88, 587.33, 783.99].forEach((f, i) => {
          this.tone(ctx, f, 'triangle', now + i * 0.075, 0.24, 0.16, 0.28, 2800);
          this.tone(ctx, f * 2, 'sine', now + i * 0.075, 0.14, 0.05, 0.32);
        });
        break;

      case 'dice':
        if (gid === 'crossfire-protocol') {
          // Suppressed tactical pistol shot + casing tinkle
          this.suppressedShot(ctx, now, 0.3);
          this.shellClink(ctx, now + 0.09, 1.0, 0.14);
        } else if (gid === 'neon-drift-arena') {
          this.plasmaWhoosh(ctx, now, 0.18);
        } else if (gid === 'drive-your-car') {
          // Punchy engine rev chirp
          this.sweep(ctx, 95, 290, 'sawtooth', now, 0.24, 0.16, 0.1, 680);
          this.noiseBurst(ctx, now, 0.22, 0.12, 'bandpass', 420, 1200, 1.4, 0.1);
        } else {
          this.diceRattle(ctx, now);
        }
        break;

      case 'hop':
        if (gid === 'crossfire-protocol') {
          // Suppressed tactical shot + crisp shell casing clink
          this.suppressedShot(ctx, now, 0.3);
          this.shellClink(ctx, now + 0.09, 1.0, 0.16);
          this.shellClink(ctx, now + 0.15, 1.14, 0.09);
        } else if (gid === 'bomb-tag') {
          this.electricArc(ctx, now, 0.2);
        } else if (gid === 'blade-clash') {
          this.katanaWhoosh(ctx, now, 0.2);
        } else if (gid === 'zombie-siege') {
          this.shotgunBoom(ctx, now, 0.3);
        } else if (WOOD_GAMES.has(gid)) {
          this.woodClack(ctx, now, 0.96, 0.26);
        } else if (gid === 'connect4') {
          // Hollow plastic disc drop with 3 tiny settling bounces
          this.woodClack(ctx, now, 1.5, 0.18);
          this.woodClack(ctx, now + 0.065, 1.65, 0.12);
          this.woodClack(ctx, now + 0.115, 1.8, 0.07);
        } else if (gid === 'battleship') {
          // Clean radar sonar ping
          this.tone(ctx, 1180, 'sine', now, 0.42, 0.14, 0.48);
          this.tone(ctx, 2360, 'sine', now, 0.18, 0.04, 0.42);
        } else if (gid === 'drive-your-car') {
          this.sweep(ctx, 130, 320, 'sawtooth', now, 0.18, 0.14, 0.08, 750);
        } else {
          // Bouncy marimba-wood pawn hop
          this.sweep(ctx, jitter(290, 0.05), jitter(520, 0.05), 'triangle', now, 0.085, 0.16, 0.18, 2200);
          this.woodClack(ctx, now + 0.055, 1.25, 0.12);
        }
        break;

      case 'capture':
        if (gid === 'crossfire-protocol') {
          this.hitMarker(ctx, now, 0.2);
        } else if (gid === 'neon-drift-arena') {
          this.bumperBash(ctx, now, 0.26);
        } else if (gid === 'bomb-tag') {
          this.electricArc(ctx, now, 0.22);
        } else if (gid === 'blade-clash') {
          this.anvilHit(ctx, now, 0.28);
        } else if (gid === 'zombie-siege') {
          this.headshotCrunch(ctx, now, 0.24);
        } else if (WOOD_GAMES.has(gid)) {
          this.woodClack(ctx, now, 0.85, 0.28);
          this.woodClack(ctx, now + 0.055, 1.2, 0.22);
          this.tone(ctx, 520, 'triangle', now + 0.04, 0.12, 0.1, 0.2);
        } else if (gid === 'battleship') {
          // Naval cannon boom + splash
          this.sweep(ctx, 145, 38, 'sawtooth', now, 0.36, 0.28, 0.25, 420);
          this.noiseBurst(ctx, now, 0.42, 0.28, 'lowpass', 1400, 260, 0.8, 0.35);
        } else if (gid === 'drive-your-car') {
          // Metallic bumper thump
          this.sweep(ctx, 220, 55, 'sawtooth', now, 0.18, 0.24, 0.12, 500);
          this.noiseBurst(ctx, now, 0.12, 0.18, 'bandpass', 700, 300, 1.5, 0.14);
        } else {
          this.sweep(ctx, 520, 120, 'triangle', now, 0.18, 0.2, 0.18, 1600);
          this.tone(ctx, 880, 'sine', now + 0.04, 0.16, 0.12, 0.26);
        }
        break;

      case 'ladder':
        if (gid === 'neon-drift-arena') {
          this.plasmaWhoosh(ctx, now, 0.19);
        } else if (gid === 'bomb-tag') {
          this.pneumaticDash(ctx, now, 0.22);
        } else if (gid === 'zombie-siege') {
          this.altarChord(ctx, now, 0.16);
        } else if (gid === 'drive-your-car') {
          // Turbo whoosh
          this.noiseBurst(ctx, now, 0.38, 0.22, 'bandpass', 480, 2800, 1.2, 0.28);
          this.sweep(ctx, 180, 680, 'sawtooth', now, 0.32, 0.16, 0.2, 1100);
        } else if (gid === 'travel-game') {
          // Warm airline boarding chime (E5 -> C5)
          this.tone(ctx, 659.25, 'sine', now, 0.36, 0.18, 0.4);
          this.tone(ctx, 1318.5, 'sine', now, 0.18, 0.05, 0.35);
          this.tone(ctx, 523.25, 'sine', now + 0.22, 0.46, 0.18, 0.45);
        } else {
          // Wooden xylophone climb
          [392, 493.88, 587.33, 783.99, 987.77].forEach((f, idx) =>
            this.tone(ctx, f, 'triangle', now + idx * 0.055, 0.16, 0.14, 0.26, 3000)
          );
        }
        break;

      case 'chute':
        if (gid === 'neon-drift-arena') {
          this.plasmaZap(ctx, now, 0.2);
        } else if (gid === 'blade-clash') {
          this.koGong(ctx, now, 0.2, 116.54);
        } else if (gid === 'zombie-siege') {
          this.zombieGroan(ctx, now, 0.18);
        } else if (gid === 'snakes-ladders') {
          // Sibilant snake hiss + slide
          this.noiseBurst(ctx, now, 0.36, 0.18, 'bandpass', 4600, 1400, 2.6, 0.22);
          this.sweep(ctx, 640, 150, 'triangle', now, 0.34, 0.14, 0.2, 1100);
        } else if (gid === 'drive-your-car') {
          // Tire skid screech
          this.noiseBurst(ctx, now, 0.32, 0.18, 'bandpass', 2600, 1500, 4.5, 0.2);
          this.sweep(ctx, 900, 320, 'sawtooth', now, 0.28, 0.08, 0.12, 1400);
        } else {
          this.sweep(ctx, 720, 180, 'triangle', now, 0.3, 0.14, 0.2, 1400);
        }
        break;

      case 'card_play':
        if (gid === 'crossfire-protocol') {
          this.suppressedShot(ctx, now, 0.3);
          this.shellClink(ctx, now + 0.1, 1.0, 0.14);
        } else if (gid === 'blade-clash') {
          this.katanaWhoosh(ctx, now, 0.22);
        } else if (gid === 'zombie-siege') {
          this.shotgunBoom(ctx, now, 0.3);
        } else {
          this.cardSnap(ctx, now, 0.22);
          if (CARD_GAMES.has(gid)) {
            this.sweep(ctx, jitter(360, 0.05), 540, 'triangle', now + 0.01, 0.06, 0.08, 0.14);
          }
        }
        break;

      case 'card_draw':
        this.cardSlide(ctx, now, 0.16);
        break;

      case 'nope':
        // Punchy brassy buzzer double-hit
        this.tone(ctx, 195, 'sawtooth', now, 0.12, 0.18, 0.16, 900);
        this.tone(ctx, 146.8, 'sawtooth', now + 0.11, 0.22, 0.2, 0.2, 760);
        this.noiseBurst(ctx, now, 0.06, 0.12, 'bandpass', 1200, 500, 2.0, 0.1);
        break;

      case 'error':
        this.tone(ctx, 210, 'triangle', now, 0.09, 0.14, 0.1, 800);
        this.tone(ctx, 160, 'triangle', now + 0.08, 0.14, 0.14, 0.1, 650);
        break;

      case 'bomb_tick':
        if (gid === 'crossfire-protocol') {
          // Crisp countdown ping
          this.tone(ctx, 1480, 'sine', now, 0.16, 0.14, 0.3);
          this.tone(ctx, 2960, 'sine', now, 0.09, 0.05, 0.26);
          this.noiseBurst(ctx, now, 0.02, 0.05, 'highpass', 4500, 4500, 1.0, 0.1);
        } else if (gid === 'neon-drift-arena') {
          this.synthBeep(ctx, now, 0.14, 988);
        } else if (gid === 'bomb-tag') {
          this.plasmaPulse(ctx, now, 0.16);
        } else if (gid === 'zombie-siege') {
          this.barrierThud(ctx, now, 0.24);
        } else if (gid === 'chess') {
          // Sharp check bell ping
          this.tone(ctx, 1046.5, 'triangle', now, 0.22, 0.15, 0.32);
          this.tone(ctx, 1567.98, 'sine', now + 0.04, 0.18, 0.09, 0.3);
        } else {
          // Rising fuse beep + crackle
          this.tone(ctx, 1120, 'square', now, 0.045, 0.09, 0.12, 2200);
          this.noiseBurst(ctx, now, 0.05, 0.06, 'highpass', 3800, 3800, 1.0, 0.08);
        }
        break;

      case 'explosion':
        if (gid === 'crossfire-protocol') {
          // Grenade / killstreak blast with debris crackle
          this.sweep(ctx, 150, 24, 'sine', now, 0.72, 0.4, 0.4);
          this.sweep(ctx, 210, 36, 'sawtooth', now, 0.5, 0.24, 0.32, 500);
          this.noiseBurst(ctx, now, 0.7, 0.38, 'lowpass', 2800, 160, 0.7, 0.5);
          this.noiseBurst(ctx, now, 0.08, 0.3, 'highpass', 2400, 900, 1.2, 0.18);
          this.noiseBurst(ctx, now + 0.18, 0.06, 0.12, 'bandpass', 1800, 900, 1.4, 0.2);
          this.noiseBurst(ctx, now + 0.27, 0.05, 0.09, 'bandpass', 2200, 1200, 1.6, 0.2);
          this.noiseBurst(ctx, now + 0.37, 0.05, 0.07, 'bandpass', 1500, 800, 1.6, 0.2);
        } else if (gid === 'neon-drift-arena') {
          this.plasmaZap(ctx, now, 0.22);
        } else if (gid === 'bomb-tag') {
          // Massive plasma detonation
          this.sweep(ctx, 190, 22, 'sine', now, 0.85, 0.42, 0.42);
          this.sweep(ctx, 260, 40, 'sawtooth', now, 0.65, 0.24, 0.34, 480);
          this.noiseBurst(ctx, now, 0.85, 0.4, 'lowpass', 3400, 140, 0.7, 0.5);
          this.noiseBurst(ctx, now, 0.3, 0.16, 'bandpass', 1800, 5200, 2.2, 0.28);
          this.tone(ctx, 1568, 'sine', now + 0.05, 0.4, 0.05, 0.4);
        } else if (gid === 'blade-clash') {
          this.anvilHit(ctx, now, 0.32);
        } else if (gid === 'zombie-siege') {
          // Heavy brute slam
          this.sweep(ctx, 120, 26, 'sine', now, 0.8, 0.42, 0.4);
          this.sweep(ctx, 170, 32, 'sawtooth', now, 0.6, 0.28, 0.32, 440);
          this.noiseBurst(ctx, now, 0.65, 0.38, 'lowpass', 1600, 130, 0.7, 0.45);
          this.tone(ctx, 58, 'triangle', now, 0.55, 0.2, 0.25, 300);
          this.noiseBurst(ctx, now + 0.04, 0.2, 0.16, 'bandpass', 600, 200, 1.0, 0.22);
        } else {
          // Layered sub-bass boom + filtered rumble + crackle + reverb tail
          this.sweep(ctx, 140, 28, 'sine', now, 0.58, 0.34, 0.35);
          this.sweep(ctx, 190, 42, 'sawtooth', now, 0.48, 0.2, 0.3, 460);
          this.noiseBurst(ctx, now, 0.62, 0.34, 'lowpass', 2200, 180, 0.7, 0.45);
          this.noiseBurst(ctx, now, 0.09, 0.28, 'highpass', 1800, 900, 1.2, 0.18);
        }
        break;

      case 'defuse':
        if (gid === 'crossfire-protocol') {
          this.reloadClack(ctx, now, 0.24);
        } else if (gid === 'blade-clash') {
          this.parryClang(ctx, now, 0.2);
        } else if (gid === 'zombie-siege') {
          this.repairHammer(ctx, now, 0.22);
        } else {
          // Shimmering heroic shield disarm chord
          [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
            this.tone(ctx, f, 'sine', now + idx * 0.045, 0.36, 0.13, 0.38)
          );
        }
        break;

      case 'cash':
        if (gid === 'zombie-siege') {
          this.altarChord(ctx, now, 0.16);
        } else {
          this.cashChing(ctx, now, 0.2);
        }
        break;

      case 'turn':
        if (gid === 'crossfire-protocol') {
          this.reloadClack(ctx, now, 0.2);
        } else if (gid === 'blade-clash') {
          // Low dodge swoosh
          this.noiseBurst(ctx, now, 0.18, 0.16, 'bandpass', 280, 900, 1.1, 0.16);
          this.sweep(ctx, 130, 70, 'sine', now, 0.16, 0.08, 0.1);
        } else {
          this.tone(ctx, 523.25, 'sine', now, 0.12, 0.1, 0.25);
          this.tone(ctx, 783.99, 'sine', now + 0.04, 0.14, 0.07, 0.28);
        }
        break;

      case 'reveal':
        if (gid === 'battleship') {
          this.tone(ctx, 1180, 'sine', now, 0.38, 0.12, 0.45);
        } else if (gid === 'zombie-siege') {
          this.repairHammer(ctx, now, 0.22);
        } else {
          this.tone(ctx, 392, 'triangle', now, 0.18, 0.14, 0.28, 1800);
          this.tone(ctx, 587.33, 'sine', now + 0.08, 0.26, 0.14, 0.34);
        }
        break;

      case 'vote':
        this.woodClack(ctx, now, 1.4, 0.16);
        this.tone(ctx, 740, 'sine', now + 0.02, 0.08, 0.08, 0.18);
        break;

      case 'tick':
        if (gid === 'neon-drift-arena') {
          this.synthBeep(ctx, now, 0.12, 1175);
        } else if (gid === 'bomb-tag') {
          this.plasmaPulse(ctx, now, 0.14);
        } else {
          this.tone(ctx, 880, 'sine', now, 0.028, 0.07, 0.06);
        }
        break;

      case 'win':
        if (gid === 'blade-clash') {
          this.koGong(ctx, now, 0.22, 146.8);
        } else {
          // Rich triumphant fanfare chord arpeggio
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
            this.tone(ctx, f, 'triangle', now + idx * 0.085, 0.42, 0.16, 0.36, 3600);
            this.tone(ctx, f * 1.5, 'sine', now + idx * 0.085 + 0.02, 0.28, 0.06, 0.4);
          });
        }
        break;
    }
  }
}

class PhoneAudioEngine extends BaseAudioBus {
  constructor() {
    super('ph_phone_muted', 'ph_phone_volume', 0.32);
  }

  playFeedback(pattern: 'tap' | 'turn' | 'alert' | 'win') {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      return;
    }
    const now = ctx.currentTime;
    switch (pattern) {
      case 'tap':
        this.tone(ctx, jitter(620, 0.06), 'sine', now, 0.04, 0.14, 0.04);
        break;
      case 'turn':
        this.tone(ctx, 587.33, 'sine', now, 0.1, 0.18, 0.18);
        this.tone(ctx, 880, 'sine', now + 0.07, 0.16, 0.18, 0.22);
        break;
      case 'alert':
        this.woodClack(ctx, now, 1.3, 0.22);
        break;
      case 'win':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
          this.tone(ctx, f, 'sine', now + idx * 0.08, 0.28, 0.18, 0.25)
        );
        break;
    }
  }
}

export const hostAudio = new HostAudioEngine();
export const phoneAudio = new PhoneAudioEngine();
