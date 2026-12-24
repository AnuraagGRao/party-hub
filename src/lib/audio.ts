import type { SfxCue } from '../../shared/protocol.ts';

const WOOD_GAMES = new Set(['chess', 'checkers', 'nine-mens-morris', 'peg-solitaire', 'backgammon']);
const RACE_GAMES = new Set(['ludo', 'snakes-ladders', 'travel-game', 'money-game', 'drive-your-car']);
const CARD_GAMES = new Set(['uno', 'monopoly-deal', 'exploding-babes', 'codenames', 'chameleon', 'fake-artist']);
const SOCIAL_GAMES = new Set(['codenames', 'chameleon', 'fake-artist']);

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

  /* ───────────── Wave 2 board / card / social foley helpers ───────────── */

  /** Brushed wooden game-piece slide across a board */
  protected woodSlide(ctx: AudioContext, start: number, dur = 0.14, vol = 0.12, pitch = 1.0) {
    this.noiseBurst(ctx, start, dur, vol, 'bandpass', jitter(820 * pitch, 0.08), jitter(480 * pitch, 0.08), 1.1, 0.08);
    this.tone(ctx, jitter(190 * pitch, 0.05), 'triangle', start, dur * 0.8, vol * 0.22, 0.08, 620);
  }

  /** Hollow wooden board thud for captures / kills */
  protected hollowThud(ctx: AudioContext, start: number, pitch = 1.0, vol = 0.24) {
    this.sweep(ctx, jitter(170 * pitch, 0.05), jitter(64 * pitch, 0.05), 'sine', start, 0.16, vol, 0.14);
    this.tone(ctx, jitter(118 * pitch, 0.05), 'triangle', start, 0.1, vol * 0.5, 0.1, 520);
    this.noiseBurst(ctx, start, 0.06, vol * 0.5, 'lowpass', 700 * pitch, 240, 0.9, 0.12);
  }

  /** Warm rounded royal chime arpeggio */
  protected royalChime(
    ctx: AudioContext,
    start: number,
    notes: number[],
    vol = 0.14,
    step = 0.085,
    damp = 0.42,
    wet = 0.36
  ) {
    notes.forEach((f, i) => {
      this.tone(ctx, f, 'triangle', start + i * step, damp, vol, wet, 3200);
      this.tone(ctx, f * 1.5, 'sine', start + i * step + 0.012, damp * 0.6, vol * 0.3, wet + 0.04);
    });
  }

  /** Glassy marble / peg click with tiny hole-pop body */
  protected marbleClack(ctx: AudioContext, start: number, pitch = 1.0, vol = 0.18) {
    this.tone(ctx, jitter(880 * pitch, 0.04), 'sine', start, 0.05, vol * 0.55, 0.16);
    this.tone(ctx, jitter(1480 * pitch, 0.04), 'sine', start + 0.003, 0.035, vol * 0.3, 0.14);
    this.noiseBurst(ctx, start, 0.018, vol * 0.45, 'bandpass', 2200 * pitch, 1400 * pitch, 2.0, 0.1);
    this.tone(ctx, jitter(300 * pitch, 0.05), 'triangle', start, 0.045, vol * 0.35, 0.1, 900);
  }

  /** Hollow plastic disc drop with soft inner resonance (Connect 4) */
  protected plasticDiscDrop(ctx: AudioContext, start: number, vol = 0.2) {
    this.tone(ctx, jitter(240, 0.04), 'sine', start, 0.07, vol * 0.6, 0.12, 800);
    this.tone(ctx, jitter(430, 0.05), 'triangle', start + 0.006, 0.045, vol * 0.35, 0.12, 1400);
    this.noiseBurst(ctx, start, 0.025, vol * 0.4, 'bandpass', 1200, 700, 2.4, 0.1);
  }

  protected plasticDiscBounce(ctx: AudioContext, start: number, count = 3, vol = 0.16) {
    for (let i = 0; i < count; i++) {
      const t = start + i * (0.068 - i * 0.012);
      this.tone(ctx, jitter(260 + i * 40, 0.05), 'sine', t, 0.055 - i * 0.008, vol * (1 - i * 0.26), 0.1, 1200);
      this.noiseBurst(ctx, t, 0.016, vol * 0.3 * (1 - i * 0.2), 'bandpass', 1100, 650, 2.2, 0.08);
    }
  }

  /** Crisp brass ladder riser */
  protected brassLadder(ctx: AudioContext, start: number, vol = 0.13, steps = 5) {
    const scale = [392, 493.88, 587.33, 783.99, 987.77, 1174.66];
    for (let i = 0; i < steps; i++) {
      const t = start + i * 0.058;
      const f = scale[Math.min(i, scale.length - 1)];
      this.tone(ctx, f, 'triangle', t, 0.16, vol * (0.85 + i * 0.05), 0.3, 2600);
      this.tone(ctx, f * 2, 'sine', t + 0.006, 0.09, vol * 0.28, 0.26);
      this.noiseBurst(ctx, t, 0.014, vol * 0.22, 'bandpass', 1900, 1300, 1.8, 0.08);
    }
  }

  /** Slippery chute / slide-down */
  protected chuteSlide(ctx: AudioContext, start: number, vol = 0.16, dur = 0.38) {
    this.sweep(ctx, 660, 170, 'triangle', start, dur, vol * 0.75, 0.24, 1200);
    this.noiseBurst(ctx, start, dur, vol * 0.85, 'bandpass', 1300, 420, 1.0, 0.18);
    this.tone(ctx, 96, 'sine', start + dur * 0.75, 0.14, vol * 0.5, 0.16);
  }

  /** Coin clink with warm metallic partials */
  protected coinClink(ctx: AudioContext, start: number, pitch = 1.0, vol = 0.14) {
    this.tone(ctx, jitter(1720 * pitch, 0.04), 'triangle', start, 0.11, vol, 0.24, 3200);
    this.tone(ctx, jitter(2480 * pitch, 0.05), 'sine', start + 0.004, 0.08, vol * 0.45, 0.22);
    this.tone(ctx, jitter(860 * pitch, 0.04), 'sine', start, 0.07, vol * 0.35, 0.18);
    this.noiseBurst(ctx, start, 0.014, vol * 0.25, 'bandpass', 2600, 1900, 1.6, 0.08);
  }

  protected coinCascade(ctx: AudioContext, start: number, vol = 0.12, count = 5) {
    for (let i = 0; i < count; i++) {
      this.coinClink(ctx, start + i * 0.052 + Math.random() * 0.012, 0.86 + Math.random() * 0.36, vol * (0.85 + i * 0.04));
    }
  }

  /** Punchy tire chirp + short skid */
  protected tireChirp(ctx: AudioContext, start: number, vol = 0.16) {
    this.noiseBurst(ctx, start, 0.09, vol, 'bandpass', 1900, 2400, 3.2, 0.14);
    this.sweep(ctx, 760, 420, 'sawtooth', start, 0.12, vol * 0.38, 0.12, 1300);
  }

  protected tireSkid(ctx: AudioContext, start: number, vol = 0.18) {
    this.tireChirp(ctx, start, vol * 0.85);
    this.noiseBurst(ctx, start + 0.06, 0.3, vol * 0.85, 'bandpass', 1700, 620, 2.6, 0.2);
    this.sweep(ctx, 720, 210, 'triangle', start + 0.05, 0.3, vol * 0.42, 0.16, 1200);
  }

  /** Punchy small engine rev */
  protected engineRev(ctx: AudioContext, start: number, vol = 0.16, low = 88, high = 300, dur = 0.26) {
    this.sweep(ctx, low, high, 'sawtooth', start, dur, vol, 0.12, 680);
    this.sweep(ctx, low * 0.5, high * 0.5, 'square', start, dur, vol * 0.28, 0.08, 320);
    this.noiseBurst(ctx, start, dur * 0.85, vol * 0.55, 'bandpass', 420, 1100, 1.4, 0.1);
    this.tone(ctx, 74, 'sine', start, dur, vol * 0.45, 0.08);
  }

  /** Clean radar sonar ping */
  protected sonarPing(ctx: AudioContext, start: number, vol = 0.14, pitch = 1180) {
    this.tone(ctx, pitch, 'sine', start, 0.42, vol, 0.48);
    this.tone(ctx, pitch * 2, 'sine', start, 0.18, vol * 0.28, 0.42);
  }

  /** Water splash for battleship misses */
  protected waterSplash(ctx: AudioContext, start: number, vol = 0.2) {
    this.noiseBurst(ctx, start, 0.36, vol, 'bandpass', 1500, 420, 0.9, 0.3);
    this.noiseBurst(ctx, start + 0.04, 0.24, vol * 0.55, 'lowpass', 900, 260, 0.8, 0.2);
    this.sweep(ctx, 190, 70, 'sine', start, 0.2, vol * 0.6, 0.18);
    for (let i = 0; i < 3; i++) {
      this.tone(ctx, jitter(620 + i * 90, 0.08), 'sine', start + 0.12 + i * 0.055, 0.05, vol * 0.22, 0.24);
    }
  }

  /** Deep torpedo explosion hit */
  protected torpedoHit(ctx: AudioContext, start: number, vol = 0.3) {
    this.sweep(ctx, 130, 26, 'sine', start, 0.6, vol * 1.05, 0.36);
    this.sweep(ctx, 180, 38, 'sawtooth', start, 0.42, vol * 0.5, 0.26, 420);
    this.noiseBurst(ctx, start, 0.55, vol * 0.95, 'lowpass', 1600, 140, 0.7, 0.4);
    this.noiseBurst(ctx, start, 0.07, vol * 0.45, 'bandpass', 1200, 700, 1.4, 0.16);
    this.tone(ctx, 62, 'triangle', start, 0.42, vol * 0.5, 0.22, 300);
  }

  /** Card flick with pitch / snap */
  protected cardFlick(ctx: AudioContext, start: number, pitch = 1.0, vol = 0.2) {
    this.noiseBurst(ctx, start, 0.04, vol, 'bandpass', 2300 * pitch, 1150 * pitch, 1.3, 0.12);
    this.sweep(ctx, jitter(430 * pitch, 0.05), jitter(190 * pitch, 0.05), 'triangle', start, 0.04, vol * 0.35, 0.08);
    this.noiseBurst(ctx, start + 0.012, 0.07, vol * 0.32, 'bandpass', 1500, 2600, 1.6, 0.1);
  }

  /** Shuffle riffle of several cards */
  protected cardShuffle(ctx: AudioContext, start: number, vol = 0.16, cards = 6) {
    for (let i = 0; i < cards; i++) {
      const t = start + i * 0.045 + Math.random() * 0.012;
      this.noiseBurst(ctx, t, 0.035, vol * (0.7 + Math.random() * 0.3), 'bandpass', jitter(2000 - i * 90, 0.06), 1100, 1.5, 0.1);
    }
    this.noiseBurst(ctx, start, cards * 0.045, vol * 0.4, 'bandpass', 900, 1600, 0.8, 0.1);
  }

  /** Mechanical fuse tick (hot adds a dry low pulse) */
  protected fuseTick(ctx: AudioContext, start: number, vol = 0.12, hot = false) {
    this.tone(ctx, hot ? 1260 : 1040, 'square', start, 0.03, vol * 0.55, 0.08, 2200);
    this.noiseBurst(ctx, start, 0.028, vol * 0.5, 'bandpass', 2400, 1400, 2.0, 0.08);
    if (hot) {
      this.tone(ctx, 74, 'sine', start, 0.12, vol * 0.4, 0.08);
      this.noiseBurst(ctx, start + 0.01, 0.1, vol * 0.3, 'bandpass', 900, 500, 1.2, 0.06);
    }
  }

  /** Defuse snip + relieved chime */
  protected defuseSnip(ctx: AudioContext, start: number, vol = 0.2) {
    this.metalClick(ctx, start, 1.05, vol * 0.85);
    this.noiseBurst(ctx, start + 0.03, 0.06, vol * 0.35, 'bandpass', 1400, 700, 1.4, 0.08);
    [523.25, 659.25, 783.99].forEach((f, i) =>
      this.tone(ctx, f, 'sine', start + 0.08 + i * 0.05, 0.26, vol * 0.62, 0.34)
    );
  }

  /** Noir / spy reveal sting */
  protected noirSting(ctx: AudioContext, start: number, vol = 0.16) {
    this.sweep(ctx, 160, 110, 'sawtooth', start, 0.34, vol * 0.55, 0.24, 700);
    [220, 261.63, 329.63, 392].forEach((f, i) =>
      this.tone(ctx, f, i % 2 ? 'triangle' : 'sine', start + i * 0.02, 0.42 - i * 0.04, vol * (0.55 - i * 0.08), 0.4, 1800)
    );
    this.tone(ctx, 1046.5, 'sine', start + 0.16, 0.28, vol * 0.32, 0.44);
    this.noiseBurst(ctx, start + 0.02, 0.06, vol * 0.2, 'bandpass', 1800, 900, 1.4, 0.16);
  }

  /** Playful two-note bluff / vote chime */
  protected bluffChime(ctx: AudioContext, start: number, vol = 0.13, variant = 0) {
    const sets = [
      [659.25, 880],
      [783.99, 587.33],
      [698.46, 932.33],
      [587.33, 783.99],
    ];
    const [a, b] = sets[variant % sets.length];
    this.tone(ctx, a, 'triangle', start, 0.12, vol, 0.24, 2800);
    this.tone(ctx, b, 'sine', start + 0.055, 0.18, vol * 0.85, 0.3);
    this.tone(ctx, b * 1.5, 'sine', start + 0.06, 0.1, vol * 0.22, 0.26);
    this.noiseBurst(ctx, start, 0.025, vol * 0.28, 'bandpass', 1700, 1100, 1.6, 0.08);
  }

  /** Soft paintbrush stroke */
  protected brushStroke(ctx: AudioContext, start: number, vol = 0.14, dur = 0.2, reverse = false) {
    this.noiseBurst(ctx, start, dur, vol, 'bandpass', reverse ? 1900 : 700, reverse ? 750 : 2000, 0.8, 0.14);
    this.noiseBurst(ctx, start + 0.01, dur * 0.8, vol * 0.45, 'lowpass', 1200, 500, 0.7, 0.1);
    this.tone(ctx, 210, 'sine', start, dur * 0.7, vol * 0.16, 0.1, 600);
  }

  /** Comedic fuse boom */
  protected fuseBoom(ctx: AudioContext, start: number, vol = 0.3) {
    this.sweep(ctx, 150, 26, 'sine', start, 0.66, vol * 1.1, 0.38);
    this.sweep(ctx, 210, 44, 'sawtooth', start, 0.46, vol * 0.55, 0.3, 460);
    this.noiseBurst(ctx, start, 0.64, vol, 'lowpass', 2300, 170, 0.7, 0.46);
    this.noiseBurst(ctx, start, 0.08, vol * 0.5, 'bandpass', 1500, 800, 1.2, 0.18);
    this.noiseBurst(ctx, start + 0.16, 0.06, vol * 0.22, 'bandpass', 1800, 900, 1.4, 0.2);
    this.noiseBurst(ctx, start + 0.26, 0.05, vol * 0.16, 'bandpass', 1300, 700, 1.4, 0.2);
  }

  /** Spy radio blip */
  protected radioBlip(ctx: AudioContext, start: number, vol = 0.1, freq = 720) {
    this.tone(ctx, freq, 'sine', start, 0.05, vol, 0.18, 2200);
    this.noiseBurst(ctx, start, 0.03, vol * 0.4, 'bandpass', 2400, 1800, 2.2, 0.1);
  }

  /** Rich triumphant fanfare chord arpeggio */
  protected victoryFanfare(ctx: AudioContext, start: number, vol = 0.16, wet = 0.36) {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
      this.tone(ctx, f, 'triangle', start + idx * 0.085, 0.42, vol, wet, 3400);
      this.tone(ctx, f * 1.5, 'sine', start + idx * 0.085 + 0.02, 0.28, vol * 0.36, wet + 0.04);
    });
  }
}

class HostAudioEngine extends BaseAudioBus {
  constructor() {
    super('ph_muted', 'ph_volume', 0.8);
  }

  testSound(gameId?: string) {
    this.unlock().then((ok) => {
      if (!ok) return;
      const gid = gameId ?? '';
      const seq = (steps: Array<[SfxCue, number]>) => {
        for (const [cue, delay] of steps) {
          window.setTimeout(() => this.play(cue, gid), delay);
        }
      };

      if (gid === 'crossfire-protocol') {
        seq([['hop', 0], ['capture', 230]]);
      } else if (gid === 'neon-drift-arena') {
        seq([['dice', 0], ['capture', 230]]);
      } else if (gid === 'bomb-tag') {
        seq([['capture', 0], ['explosion', 240]]);
      } else if (gid === 'blade-clash') {
        seq([['card_play', 0], ['defuse', 210]]);
      } else if (gid === 'zombie-siege') {
        seq([['hop', 0], ['capture', 240]]);
      } else if (WOOD_GAMES.has(gid)) {
        seq([['hop', 0], ['capture', 250], ['ladder', 480], ['win', 830]]);
      } else if (gid === 'ludo' || gid === 'snakes-ladders') {
        seq([['dice', 0], ['ladder', 320], ['chute', 720], ['win', 1120]]);
      } else if (gid === 'travel-game') {
        seq([['dice', 0], ['hop', 300], ['ladder', 520], ['win', 1000]]);
      } else if (gid === 'money-game') {
        seq([['dice', 0], ['cash', 340], ['win', 900]]);
      } else if (gid === 'drive-your-car') {
        seq([['dice', 0], ['ladder', 260], ['chute', 700], ['win', 1080]]);
      } else if (gid === 'connect4') {
        seq([['hop', 0], ['ladder', 360], ['win', 760]]);
      } else if (gid === 'battleship') {
        seq([['hop', 0], ['chute', 380], ['capture', 820], ['win', 1300]]);
      } else if (gid === 'exploding-babes') {
        seq([['card_play', 0], ['bomb_tick', 200], ['bomb_tick', 360], ['explosion', 520], ['defuse', 1060]]);
      } else if (gid === 'uno') {
        seq([['card_draw', 0], ['card_play', 180], ['nope', 360], ['win', 720]]);
      } else if (gid === 'monopoly-deal') {
        seq([['card_play', 0], ['cash', 220], ['win', 720]]);
      } else if (gid === 'codenames' || gid === 'chameleon') {
        seq([['card_play', 0], ['vote', 220], ['reveal', 480], ['win', 820]]);
      } else if (gid === 'fake-artist') {
        seq([['card_play', 0], ['turn', 260], ['reveal', 460], ['vote', 740], ['win', 980]]);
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
        if (WOOD_GAMES.has(gid)) {
          // Pieces set down + warm royal title flourish
          this.woodClack(ctx, now, 0.95, 0.22);
          this.woodClack(ctx, now + 0.11, 1.12, 0.18);
          this.royalChime(ctx, now + 0.2, [392, 493.88, 587.33, 783.99], 0.13, 0.075, 0.3, 0.32);
        } else if (gid === 'drive-your-car') {
          this.engineRev(ctx, now, 0.18, 78, 360, 0.36);
          this.tireChirp(ctx, now + 0.24, 0.13);
          this.tone(ctx, 392, 'triangle', now + 0.3, 0.2, 0.1, 0.22, 2000);
        } else if (gid === 'connect4') {
          this.plasticDiscDrop(ctx, now, 0.2);
          this.plasticDiscBounce(ctx, now + 0.07, 3, 0.15);
          this.royalChime(ctx, now + 0.22, [440, 554.37, 659.25], 0.1, 0.06, 0.22, 0.3);
        } else if (gid === 'battleship') {
          this.sonarPing(ctx, now, 0.15, 1040);
          this.sonarPing(ctx, now + 0.26, 0.1, 1040);
          this.tone(ctx, 196, 'triangle', now + 0.1, 0.3, 0.08, 0.3, 900);
        } else if (gid === 'money-game' || gid === 'monopoly-deal') {
          this.cardShuffle(ctx, now, 0.15, 5);
          this.cashChing(ctx, now + 0.22, 0.16);
        } else if (gid === 'exploding-babes') {
          this.cardShuffle(ctx, now, 0.16, 5);
          this.fuseTick(ctx, now + 0.26, 0.1, false);
        } else if (gid === 'uno') {
          this.cardShuffle(ctx, now, 0.17, 6);
          this.bluffChime(ctx, now + 0.3, 0.12, 0);
        } else if (gid === 'codenames' || gid === 'chameleon') {
          this.cardShuffle(ctx, now, 0.14, 4);
          this.radioBlip(ctx, now + 0.22, 0.11, 700);
          this.bluffChime(ctx, now + 0.32, 0.1, gid === 'chameleon' ? 2 : 1);
        } else if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.16, 0.22);
          this.brushStroke(ctx, now + 0.2, 0.13, 0.2, true);
          this.bluffChime(ctx, now + 0.34, 0.11, 0);
        } else if (gid === 'ludo' || gid === 'snakes-ladders' || gid === 'travel-game') {
          this.diceRattle(ctx, now);
          this.brassLadder(ctx, now + 0.26, 0.11, 4);
        } else {
          [392, 493.88, 587.33, 783.99].forEach((f, i) => {
            this.tone(ctx, f, 'triangle', now + i * 0.075, 0.24, 0.16, 0.28, 2800);
            this.tone(ctx, f * 2, 'sine', now + i * 0.075, 0.14, 0.05, 0.32);
          });
        }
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
          this.engineRev(ctx, now, 0.17, 95, 310, 0.24);
          this.tireChirp(ctx, now + 0.15, 0.09);
        } else if (gid === 'backgammon') {
          // Leather dice cup rattle + cup set-down
          this.noiseBurst(ctx, now, 0.05, 0.09, 'lowpass', 520, 220, 0.9, 0.08);
          this.diceRattle(ctx, now + 0.02);
          this.tone(ctx, 128, 'triangle', now + 0.24, 0.08, 0.1, 0.08, 480);
        } else if (gid === 'ludo') {
          // Dice rattle + moulded plastic die tap
          this.diceRattle(ctx, now);
          this.plasticDiscDrop(ctx, now + 0.25, 0.1);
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
        } else if (gid === 'chess') {
          // Hardwood piece placed + micro slide
          this.woodClack(ctx, now, 0.92, 0.26);
          this.woodSlide(ctx, now + 0.01, 0.08, 0.08, 0.85);
        } else if (gid === 'checkers') {
          // Crisp turned-wood disc click-slide
          this.woodClack(ctx, now, 1.12, 0.24);
          this.woodSlide(ctx, now + 0.02, 0.11, 0.09, 1.15);
        } else if (gid === 'nine-mens-morris') {
          // Small peg tapped into a drilled hole
          this.woodClack(ctx, now, 1.32, 0.22);
          this.tone(ctx, 520, 'triangle', now + 0.01, 0.05, 0.07, 0.1, 1500);
          this.woodSlide(ctx, now + 0.015, 0.07, 0.07, 1.2);
        } else if (gid === 'peg-solitaire') {
          // Glassy marble peg hops into next hole
          this.marbleClack(ctx, now, 1.0, 0.2);
          this.tone(ctx, 340, 'sine', now + 0.045, 0.05, 0.09, 0.12, 800);
        } else if (gid === 'backgammon') {
          // Heavy checker lands on a point
          this.woodClack(ctx, now, 0.88, 0.27);
          this.woodSlide(ctx, now + 0.015, 0.12, 0.09, 0.8);
        } else if (gid === 'connect4') {
          // Hollow plastic disc drop with 3 settling bounces
          this.plasticDiscDrop(ctx, now, 0.2);
          this.plasticDiscBounce(ctx, now + 0.07, 3, 0.15);
        } else if (gid === 'battleship') {
          // Clean radar sonar ping
          this.sonarPing(ctx, now, 0.15);
        } else if (gid === 'drive-your-car') {
          this.engineRev(ctx, now, 0.15, 110, 330, 0.18);
        } else if (gid === 'ludo') {
          // Light plastic pawn hop
          this.plasticDiscDrop(ctx, now, 0.14);
          this.tone(ctx, jitter(320, 0.05), 'triangle', now + 0.02, 0.07, 0.1, 0.14, 1600);
        } else if (gid === 'snakes-ladders') {
          // Wooden token hop on a printed board
          this.woodClack(ctx, now, 1.2, 0.21);
          this.woodSlide(ctx, now + 0.01, 0.08, 0.07, 1.1);
        } else if (gid === 'travel-game') {
          // Passport stamp / plane token tick
          this.woodClack(ctx, now, 1.45, 0.18);
          this.radioBlip(ctx, now + 0.01, 0.06, 900);
        } else if (gid === 'money-game') {
          // Coin token nudged forward
          this.coinClink(ctx, now, 1.0, 0.13);
          this.sweep(ctx, 300, 520, 'triangle', now, 0.07, 0.09, 0.14, 1800);
        } else if (gid === 'uno') {
          // Card flicked into the pile
          this.cardFlick(ctx, now, 1.15, 0.19);
          this.bluffChime(ctx, now + 0.02, 0.08, 0);
        } else if (gid === 'monopoly-deal') {
          // Property card tapped on the table
          this.cardFlick(ctx, now, 0.95, 0.18);
          this.coinClink(ctx, now + 0.03, 1.1, 0.09);
        } else if (gid === 'exploding-babes') {
          this.cardFlick(ctx, now, 1.0, 0.19);
          this.fuseTick(ctx, now + 0.04, 0.07, false);
        } else if (gid === 'codenames') {
          this.cardFlick(ctx, now, 0.88, 0.17);
          this.radioBlip(ctx, now + 0.02, 0.08, 680);
        } else if (gid === 'chameleon') {
          this.cardFlick(ctx, now, 1.05, 0.18);
          this.bluffChime(ctx, now + 0.02, 0.08, 2);
        } else if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.13, 0.18);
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
        } else if (gid === 'chess') {
          // Hardwood piece struck off + hollow board thud
          this.woodClack(ctx, now, 0.8, 0.28);
          this.hollowThud(ctx, now + 0.03, 0.95, 0.26);
          this.tone(ctx, 220, 'triangle', now + 0.02, 0.2, 0.1, 0.22, 900);
        } else if (gid === 'checkers') {
          // Double-jump chip clack + board thump
          this.woodClack(ctx, now, 0.95, 0.26);
          this.woodClack(ctx, now + 0.06, 1.18, 0.22);
          this.hollowThud(ctx, now + 0.07, 1.15, 0.2);
        } else if (gid === 'nine-mens-morris') {
          // Peg lifted out of its hole
          this.woodClack(ctx, now, 1.0, 0.24);
          this.hollowThud(ctx, now + 0.025, 1.2, 0.22);
          this.tone(ctx, 392, 'triangle', now + 0.04, 0.14, 0.1, 0.2, 1400);
        } else if (gid === 'peg-solitaire') {
          // Marble jumps and pops the captured peg
          this.marbleClack(ctx, now, 1.1, 0.22);
          this.sweep(ctx, 520, 260, 'sine', now + 0.02, 0.08, 0.11, 0.14);
          this.hollowThud(ctx, now + 0.04, 1.2, 0.16);
        } else if (gid === 'backgammon') {
          // Heavy checker hit + bar thud
          this.woodClack(ctx, now, 0.75, 0.3);
          this.hollowThud(ctx, now + 0.035, 0.85, 0.3);
          this.tone(ctx, 196, 'triangle', now + 0.03, 0.2, 0.09, 0.2, 800);
        } else if (gid === 'battleship') {
          // Deep torpedo explosion hit
          this.torpedoHit(ctx, now, 0.3);
        } else if (gid === 'connect4') {
          // Disc stack bumped by opponent
          this.plasticDiscDrop(ctx, now, 0.19);
          this.plasticDiscBounce(ctx, now + 0.06, 2, 0.13);
        } else if (gid === 'drive-your-car') {
          // Metallic bumper thump
          this.sweep(ctx, 220, 55, 'sawtooth', now, 0.18, 0.24, 0.12, 500);
          this.noiseBurst(ctx, now, 0.12, 0.18, 'bandpass', 700, 300, 1.5, 0.14);
          this.tireChirp(ctx, now + 0.05, 0.1);
        } else if (gid === 'ludo') {
          // Rival pawn sent back home
          this.woodClack(ctx, now, 1.3, 0.22);
          this.chuteSlide(ctx, now + 0.02, 0.13, 0.26);
          this.tone(ctx, 440, 'triangle', now + 0.25, 0.1, 0.1, 0.2, 1600);
        } else if (gid === 'money-game') {
          // Rent paid in coins
          this.coinClink(ctx, now, 1.0, 0.14);
          this.coinClink(ctx, now + 0.065, 1.2, 0.12);
          this.cardSnap(ctx, now + 0.02, 0.12);
        } else if (gid === 'monopoly-deal') {
          // Rent / property steal: card slap + coin clink
          this.cardSnap(ctx, now, 0.17);
          this.coinClink(ctx, now + 0.03, 1.05, 0.12);
          this.coinClink(ctx, now + 0.09, 0.9, 0.09);
        } else if (gid === 'uno') {
          // Draw-two riffle
          this.cardShuffle(ctx, now, 0.17, 3);
          this.sweep(ctx, 340, 660, 'triangle', now + 0.04, 0.1, 0.09, 0.16, 2000);
        } else if (gid === 'fake-artist') {
          // Canvas slap / bold brush swipe
          this.brushStroke(ctx, now, 0.16, 0.22);
          this.cardSnap(ctx, now + 0.02, 0.1);
        } else if (gid === 'exploding-babes') {
          this.cardSnap(ctx, now, 0.18);
          this.fuseTick(ctx, now + 0.03, 0.1, false);
        } else if (gid === 'codenames' || gid === 'chameleon') {
          this.cardSnap(ctx, now, 0.16);
          this.bluffChime(ctx, now + 0.03, 0.1, gid === 'chameleon' ? 2 : 1);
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
          // Turbo whoosh + turbo flutter
          this.noiseBurst(ctx, now, 0.38, 0.22, 'bandpass', 480, 2400, 1.2, 0.28);
          this.sweep(ctx, 180, 620, 'sawtooth', now, 0.32, 0.16, 0.2, 1000);
          this.tireChirp(ctx, now + 0.02, 0.1);
        } else if (gid === 'travel-game') {
          // Warm airline boarding chime (E5 -> C5)
          this.tone(ctx, 659.25, 'sine', now, 0.36, 0.18, 0.4);
          this.tone(ctx, 1318.5, 'sine', now, 0.18, 0.05, 0.35);
          this.tone(ctx, 523.25, 'sine', now + 0.22, 0.46, 0.18, 0.45);
        } else if (gid === 'chess') {
          // Castling: quick wood steps + royal sparkle
          this.woodClack(ctx, now, 0.96, 0.2);
          this.woodClack(ctx, now + 0.075, 1.08, 0.2);
          this.woodClack(ctx, now + 0.15, 1.22, 0.19);
          this.royalChime(ctx, now + 0.18, [587.33, 783.99], 0.11, 0.07, 0.26, 0.32);
        } else if (gid === 'checkers') {
          // King promotion fanfare
          this.woodClack(ctx, now + 0.02, 1.12, 0.22);
          this.royalChime(ctx, now, [523.25, 659.25, 783.99, 1046.5], 0.12, 0.06, 0.3, 0.34);
        } else if (gid === 'nine-mens-morris') {
          // Mill formed: triple peg tap + resonant chime
          this.woodClack(ctx, now, 1.15, 0.2);
          this.woodClack(ctx, now + 0.05, 1.28, 0.18);
          this.woodClack(ctx, now + 0.1, 1.4, 0.17);
          this.royalChime(ctx, now + 0.1, [587.33, 880], 0.11, 0.065, 0.3, 0.32);
        } else if (gid === 'peg-solitaire') {
          // Chain of marble jumps climbing in pitch
          this.marbleClack(ctx, now, 0.92, 0.18);
          this.marbleClack(ctx, now + 0.075, 1.05, 0.17);
          this.marbleClack(ctx, now + 0.15, 1.2, 0.16);
          this.marbleClack(ctx, now + 0.225, 1.38, 0.15);
        } else if (gid === 'backgammon') {
          // Checkers stacked up the board
          this.woodClack(ctx, now, 0.85, 0.22);
          this.woodClack(ctx, now + 0.06, 0.95, 0.21);
          this.woodClack(ctx, now + 0.12, 1.08, 0.2);
          this.woodClack(ctx, now + 0.18, 1.22, 0.19);
        } else if (gid === 'ludo' || gid === 'snakes-ladders') {
          // Brass ladder climb
          this.brassLadder(ctx, now, 0.13, 5);
        } else if (gid === 'money-game') {
          // Jackpot coin cascade
          this.coinCascade(ctx, now, 0.12, 5);
          this.royalChime(ctx, now + 0.16, [659.25, 880], 0.1, 0.06, 0.26, 0.32);
        } else if (gid === 'connect4') {
          // Rapid-fire discs dropping down a column
          this.plasticDiscDrop(ctx, now, 0.16);
          this.plasticDiscDrop(ctx, now + 0.07, 0.15);
          this.plasticDiscDrop(ctx, now + 0.14, 0.14);
        } else if (gid === 'chameleon' || gid === 'codenames') {
          this.radioBlip(ctx, now, 0.09, 760);
          this.bluffChime(ctx, now + 0.04, 0.09, 2);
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
          this.noiseBurst(ctx, now, 0.36, 0.16, 'bandpass', 3800, 1300, 2.6, 0.22);
          this.sweep(ctx, 640, 150, 'triangle', now, 0.34, 0.14, 0.2, 1100);
          this.chuteSlide(ctx, now + 0.04, 0.1, 0.3);
        } else if (gid === 'drive-your-car') {
          // Tire skid chirp
          this.tireSkid(ctx, now, 0.18);
        } else if (gid === 'battleship') {
          // Shell splashes into the water (miss)
          this.waterSplash(ctx, now, 0.2);
        } else if (gid === 'chess' || gid === 'checkers' || gid === 'nine-mens-morris' || gid === 'peg-solitaire' || gid === 'backgammon') {
          // Piece knocked off the board
          this.woodSlide(ctx, now, 0.12, 0.11, 0.9);
          this.hollowThud(ctx, now + 0.09, 0.9, 0.2);
        } else if (gid === 'ludo') {
          // Slippery chute drop
          this.chuteSlide(ctx, now, 0.16, 0.38);
        } else if (gid === 'money-game') {
          // Coins tumbling down
          this.sweep(ctx, 620, 200, 'triangle', now, 0.28, 0.13, 0.2, 1200);
          this.coinClink(ctx, now + 0.26, 0.9, 0.13);
        } else if (gid === 'travel-game') {
          // Delay chime descending
          this.tone(ctx, 659.25, 'sine', now, 0.24, 0.15, 0.34);
          this.tone(ctx, 493.88, 'sine', now + 0.16, 0.34, 0.15, 0.4);
          this.chuteSlide(ctx, now, 0.1, 0.2);
        } else if (gid === 'connect4') {
          // Discs rattle loose
          this.plasticDiscBounce(ctx, now, 3, 0.15);
        } else if (gid === 'exploding-babes' || gid === 'uno' || gid === 'monopoly-deal' || SOCIAL_GAMES.has(gid)) {
          this.cardSlide(ctx, now, 0.14);
          this.chuteSlide(ctx, now, 0.1, 0.24);
        } else {
          this.chuteSlide(ctx, now, 0.14, 0.3);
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
        } else if (gid === 'fake-artist') {
          // Soft brush stroke cue
          this.brushStroke(ctx, now, 0.15, 0.2);
          this.tone(ctx, 523.25, 'sine', now + 0.05, 0.12, 0.06, 0.22, 1800);
        } else if (gid === 'exploding-babes') {
          this.cardFlick(ctx, now, 1.05, 0.21);
          this.tone(ctx, jitter(460, 0.05), 'triangle', now + 0.02, 0.08, 0.08, 0.16, 1600);
        } else if (gid === 'monopoly-deal') {
          this.cardFlick(ctx, now, 0.92, 0.2);
          this.coinClink(ctx, now + 0.03, 1.2, 0.08);
        } else if (gid === 'uno') {
          this.cardFlick(ctx, now, 1.15, 0.21);
          this.bluffChime(ctx, now + 0.015, 0.09, 0);
        } else if (gid === 'codenames') {
          this.cardFlick(ctx, now, 0.88, 0.19);
          this.radioBlip(ctx, now + 0.02, 0.07, 720);
        } else if (gid === 'chameleon') {
          this.cardFlick(ctx, now, 1.02, 0.2);
          this.bluffChime(ctx, now + 0.02, 0.09, 2);
        } else {
          this.cardSnap(ctx, now, 0.22);
          if (CARD_GAMES.has(gid)) {
            this.sweep(ctx, jitter(360, 0.05), 540, 'triangle', now + 0.01, 0.06, 0.08, 0.14);
          }
        }
        break;

      case 'card_draw':
        if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.14, 0.2, true);
        } else if (gid === 'exploding-babes') {
          this.cardSlide(ctx, now, 0.16);
          this.tone(ctx, 1100, 'triangle', now + 0.03, 0.04, 0.07, 0.1, 2000);
        } else if (gid === 'uno') {
          this.cardSlide(ctx, now, 0.17);
          this.cardFlick(ctx, now + 0.08, 1.1, 0.12);
        } else if (gid === 'monopoly-deal') {
          this.cardSlide(ctx, now, 0.16);
          this.coinClink(ctx, now + 0.07, 1.1, 0.08);
        } else if (gid === 'codenames' || gid === 'chameleon') {
          this.cardSlide(ctx, now, 0.15);
          this.radioBlip(ctx, now + 0.06, 0.06, 680);
        } else {
          this.cardSlide(ctx, now, 0.16);
        }
        break;

      case 'nope':
        if (gid === 'exploding-babes') {
          // Nope! card slap + brassy double buzzer
          this.cardFlick(ctx, now, 0.9, 0.17);
          this.tone(ctx, 195, 'sawtooth', now + 0.02, 0.12, 0.16, 0.16, 900);
          this.tone(ctx, 146.8, 'sawtooth', now + 0.12, 0.22, 0.18, 0.2, 760);
        } else if (gid === 'uno') {
          // Reverse/skip buzzer with playful lilt
          this.cardSnap(ctx, now, 0.16);
          this.tone(ctx, 220, 'square', now + 0.02, 0.1, 0.12, 0.14, 1000);
          this.tone(ctx, 293.66, 'square', now + 0.11, 0.16, 0.13, 0.18, 1000);
        } else if (gid === 'codenames' || gid === 'chameleon') {
          this.bluffChime(ctx, now, 0.14, 1);
          this.tone(ctx, 174.61, 'triangle', now + 0.12, 0.16, 0.14, 0.14, 700);
          this.noiseBurst(ctx, now, 0.04, 0.08, 'bandpass', 1200, 600, 1.8, 0.08);
        } else if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.14, 0.16, true);
          this.tone(ctx, 174.61, 'triangle', now + 0.06, 0.16, 0.13, 0.14, 700);
        } else {
          // Punchy brassy buzzer double-hit
          this.tone(ctx, 195, 'sawtooth', now, 0.12, 0.18, 0.16, 900);
          this.tone(ctx, 146.8, 'sawtooth', now + 0.11, 0.22, 0.2, 0.2, 760);
          this.noiseBurst(ctx, now, 0.06, 0.12, 'bandpass', 1200, 500, 2.0, 0.1);
        }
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
        } else if (gid === 'exploding-babes') {
          // Dramatic fuse tick
          this.fuseTick(ctx, now, 0.14, true);
        } else if (gid === 'codenames') {
          this.radioBlip(ctx, now, 0.08, 700);
          this.fuseTick(ctx, now + 0.02, 0.09, false);
        } else if (gid === 'chameleon') {
          this.fuseTick(ctx, now, 0.11, false);
          this.bluffChime(ctx, now + 0.01, 0.06, 2);
        } else if (gid === 'fake-artist') {
          this.fuseTick(ctx, now, 0.1, false);
          this.brushStroke(ctx, now + 0.01, 0.08, 0.1);
        } else if (gid === 'monopoly-deal') {
          this.fuseTick(ctx, now, 0.1, false);
          this.coinClink(ctx, now + 0.02, 1.3, 0.07);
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
        } else if (gid === 'battleship') {
          // Ship sunk: torpedo detonation + wash
          this.torpedoHit(ctx, now, 0.32);
          this.waterSplash(ctx, now + 0.18, 0.16);
        } else if (gid === 'exploding-babes') {
          // Cartoon fuse boom with debris crackles
          this.fuseBoom(ctx, now, 0.31);
          this.tone(ctx, 880, 'triangle', now + 0.02, 0.07, 0.06, 0.16);
        } else if (gid === 'codenames') {
          // Assassin card: dark glove-gun style sting + boom
          this.fuseBoom(ctx, now, 0.26);
          this.noirSting(ctx, now + 0.12, 0.12);
        } else if (gid === 'chameleon') {
          this.fuseBoom(ctx, now, 0.22);
          this.bluffChime(ctx, now + 0.18, 0.1, 2);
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
        } else if (gid === 'exploding-babes') {
          // Snip wire + relieved chime
          this.defuseSnip(ctx, now, 0.2);
        } else if (gid === 'monopoly-deal') {
          this.cardFlick(ctx, now, 0.95, 0.16);
          this.coinClink(ctx, now + 0.03, 1.05, 0.12);
          this.bluffChime(ctx, now + 0.08, 0.11, 3);
        } else if (gid === 'uno') {
          this.bluffChime(ctx, now, 0.13, 0);
        } else if (gid === 'codenames') {
          this.radioBlip(ctx, now, 0.09, 760);
          this.bluffChime(ctx, now + 0.05, 0.11, 1);
        } else if (gid === 'chameleon') {
          this.bluffChime(ctx, now, 0.13, 2);
        } else if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.13, 0.18);
          this.bluffChime(ctx, now + 0.06, 0.11, 0);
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
        } else if (gid === 'money-game') {
          this.coinCascade(ctx, now, 0.11, 4);
          this.cashChing(ctx, now + 0.1, 0.19);
        } else if (gid === 'monopoly-deal') {
          this.coinClink(ctx, now, 1.0, 0.13);
          this.cashChing(ctx, now + 0.03, 0.19);
        } else if (gid === 'drive-your-car') {
          this.coinClink(ctx, now, 0.95, 0.11);
          this.cashChing(ctx, now + 0.02, 0.18);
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
        } else if (gid === 'codenames' || gid === 'chameleon') {
          this.radioBlip(ctx, now, 0.1, gid === 'codenames' ? 700 : 820);
          this.bluffChime(ctx, now + 0.05, 0.08, gid === 'chameleon' ? 2 : 1);
        } else if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.11, 0.16);
          this.tone(ctx, 659.25, 'sine', now + 0.1, 0.1, 0.07, 0.2);
        } else if (WOOD_GAMES.has(gid)) {
          this.woodClack(ctx, now, 1.08, 0.17);
          this.tone(ctx, 659.25, 'sine', now + 0.02, 0.12, 0.08, 0.24);
        } else if (gid === 'connect4') {
          this.plasticDiscDrop(ctx, now, 0.13);
          this.tone(ctx, 587.33, 'sine', now + 0.03, 0.12, 0.08, 0.22);
        } else if (gid === 'battleship') {
          this.sonarPing(ctx, now, 0.09, 1320);
        } else if (CARD_GAMES.has(gid)) {
          this.cardSlide(ctx, now, 0.1);
          this.tone(ctx, 587.33, 'sine', now + 0.03, 0.12, 0.09, 0.24);
        } else if (RACE_GAMES.has(gid)) {
          this.woodClack(ctx, now, 1.35, 0.15);
          this.tone(ctx, 587.33, 'sine', now + 0.02, 0.11, 0.08, 0.22);
        } else {
          this.tone(ctx, 523.25, 'sine', now, 0.12, 0.1, 0.25);
          this.tone(ctx, 783.99, 'sine', now + 0.04, 0.14, 0.07, 0.28);
        }
        break;

      case 'reveal':
        if (gid === 'battleship') {
          // Long-range sonar sweep
          this.sonarPing(ctx, now, 0.13, 1180);
          this.tone(ctx, 590, 'sine', now + 0.16, 0.26, 0.06, 0.36);
        } else if (gid === 'zombie-siege') {
          this.repairHammer(ctx, now, 0.22);
        } else if (gid === 'codenames') {
          // Noir spy reveal sting
          this.noirSting(ctx, now, 0.16);
        } else if (gid === 'chameleon') {
          // Shifty chromatic reveal
          this.sweep(ctx, 440, 587.33, 'triangle', now, 0.16, 0.11, 0.26, 2000);
          this.bluffChime(ctx, now + 0.1, 0.12, 2);
        } else if (gid === 'fake-artist') {
          // Canvas unveiled: brush swish + gallery chime
          this.brushStroke(ctx, now, 0.15, 0.2, true);
          this.royalChime(ctx, now + 0.08, [523.25, 659.25, 783.99], 0.11, 0.06, 0.3, 0.36);
        } else if (gid === 'exploding-babes') {
          this.cardFlick(ctx, now, 0.95, 0.18);
          this.tone(ctx, 440, 'triangle', now + 0.04, 0.2, 0.12, 0.3, 1600);
          this.tone(ctx, 659.25, 'sine', now + 0.1, 0.22, 0.1, 0.32);
        } else if (CARD_GAMES.has(gid)) {
          this.cardFlick(ctx, now, 0.9, 0.17);
          this.tone(ctx, 392, 'triangle', now, 0.18, 0.13, 0.28, 1800);
          this.tone(ctx, 587.33, 'sine', now + 0.08, 0.26, 0.13, 0.34);
        } else {
          this.tone(ctx, 392, 'triangle', now, 0.18, 0.14, 0.28, 1800);
          this.tone(ctx, 587.33, 'sine', now + 0.08, 0.26, 0.14, 0.34);
        }
        break;

      case 'vote':
        if (gid === 'codenames') {
          this.cardFlick(ctx, now, 0.9, 0.15);
          this.bluffChime(ctx, now + 0.02, 0.13, 1);
        } else if (gid === 'chameleon') {
          this.bluffChime(ctx, now, 0.14, 2);
        } else if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.12, 0.14);
          this.bluffChime(ctx, now + 0.04, 0.12, 0);
        } else if (CARD_GAMES.has(gid)) {
          this.cardFlick(ctx, now, 1.0, 0.15);
          this.bluffChime(ctx, now + 0.02, 0.11, 0);
        } else {
          this.woodClack(ctx, now, 1.4, 0.16);
          this.tone(ctx, 740, 'sine', now + 0.02, 0.08, 0.08, 0.18);
        }
        break;

      case 'tick':
        if (gid === 'neon-drift-arena') {
          this.synthBeep(ctx, now, 0.12, 1175);
        } else if (gid === 'bomb-tag') {
          this.plasmaPulse(ctx, now, 0.14);
        } else if (gid === 'codenames') {
          this.radioBlip(ctx, now, 0.08, 760);
        } else if (gid === 'chameleon' || gid === 'fake-artist') {
          this.tone(ctx, 760, 'sine', now, 0.03, 0.07, 0.1, 1800);
          this.noiseBurst(ctx, now, 0.02, 0.04, 'bandpass', 1600, 1000, 1.6, 0.06);
        } else {
          this.tone(ctx, 880, 'sine', now, 0.028, 0.07, 0.06);
        }
        break;

      case 'win':
        if (gid === 'blade-clash') {
          this.koGong(ctx, now, 0.22, 146.8);
        } else if (gid === 'chess') {
          // Royal victory chime + final board clack
          this.royalChime(ctx, now, [523.25, 659.25, 783.99, 1046.5, 1318.5], 0.14, 0.085, 0.42, 0.38);
          this.woodClack(ctx, now + 0.42, 0.95, 0.2);
        } else if (gid === 'checkers') {
          this.royalChime(ctx, now, [587.33, 739.99, 880, 1174.66], 0.14, 0.08, 0.38, 0.36);
          this.woodClack(ctx, now + 0.36, 1.1, 0.19);
        } else if (gid === 'nine-mens-morris') {
          this.royalChime(ctx, now, [440, 587.33, 739.99, 880], 0.14, 0.08, 0.38, 0.36);
          this.woodClack(ctx, now + 0.36, 1.25, 0.18);
        } else if (gid === 'peg-solitaire') {
          this.royalChime(ctx, now, [659.25, 830.61, 987.77, 1318.5], 0.12, 0.075, 0.36, 0.38);
          this.marbleClack(ctx, now + 0.34, 1.15, 0.17);
          this.marbleClack(ctx, now + 0.4, 1.35, 0.14);
        } else if (gid === 'backgammon') {
          this.royalChime(ctx, now, [440, 523.25, 659.25, 880, 1108.73], 0.14, 0.085, 0.42, 0.38);
          this.woodClack(ctx, now + 0.42, 0.85, 0.21);
        } else if (gid === 'ludo' || gid === 'snakes-ladders') {
          this.brassLadder(ctx, now, 0.13, 4);
          this.victoryFanfare(ctx, now + 0.22, 0.14, 0.36);
        } else if (gid === 'travel-game') {
          this.tone(ctx, 659.25, 'sine', now, 0.36, 0.15, 0.4);
          this.tone(ctx, 523.25, 'sine', now + 0.18, 0.42, 0.15, 0.42);
          this.victoryFanfare(ctx, now + 0.28, 0.13, 0.36);
        } else if (gid === 'money-game') {
          this.cashChing(ctx, now, 0.18);
          this.coinCascade(ctx, now + 0.08, 0.11, 4);
          this.victoryFanfare(ctx, now + 0.2, 0.13, 0.36);
        } else if (gid === 'drive-your-car') {
          this.engineRev(ctx, now, 0.17, 92, 420, 0.34);
          this.tireChirp(ctx, now + 0.2, 0.12);
          this.victoryFanfare(ctx, now + 0.28, 0.13, 0.36);
        } else if (gid === 'connect4') {
          this.plasticDiscDrop(ctx, now, 0.17);
          this.plasticDiscBounce(ctx, now + 0.06, 3, 0.13);
          this.victoryFanfare(ctx, now + 0.16, 0.14, 0.36);
        } else if (gid === 'battleship') {
          this.sonarPing(ctx, now, 0.13, 1180);
          this.victoryFanfare(ctx, now + 0.12, 0.14, 0.38);
        } else if (gid === 'exploding-babes') {
          this.victoryFanfare(ctx, now, 0.14, 0.36);
          this.fuseTick(ctx, now + 0.36, 0.08, false);
        } else if (gid === 'monopoly-deal') {
          this.cashChing(ctx, now, 0.16);
          this.victoryFanfare(ctx, now + 0.12, 0.14, 0.36);
        } else if (gid === 'uno') {
          this.bluffChime(ctx, now, 0.14, 0);
          this.victoryFanfare(ctx, now + 0.08, 0.14, 0.36);
        } else if (gid === 'codenames' || gid === 'chameleon') {
          this.noirSting(ctx, now, 0.13);
          this.victoryFanfare(ctx, now + 0.18, 0.12, 0.38);
        } else if (gid === 'fake-artist') {
          this.brushStroke(ctx, now, 0.14, 0.2);
          this.victoryFanfare(ctx, now + 0.1, 0.14, 0.38);
        } else {
          this.victoryFanfare(ctx, now, 0.16, 0.36);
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
