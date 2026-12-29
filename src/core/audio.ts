// Unified pentatonic marimba/kalimba Web Audio synthesizer.
// Merges warm wooden clicks & harmonic overtones with punchy action cues + localStorage mute persistence.

const PENTATONIC_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
];

const MUTE_KEY = 'rl-lab-muted';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    this.loadMutePreference();
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  unlock(): void {
    this.ensureContext();
  }

  loadMutePreference(): boolean {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        this.muted = window.localStorage.getItem(MUTE_KEY) === '1';
      }
    } catch {
      // ignore storage errors
    }
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      }
    } catch {
      // ignore storage errors
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private tone(opts: {
    freq?: number;
    endFreq?: number;
    duration?: number;
    gain?: number;
    type?: OscillatorType;
    attack?: number;
    delay?: number;
    harmonic?: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const {
      freq = 440,
      endFreq,
      duration = 0.14,
      gain = 0.09,
      type = 'triangle',
      attack = 0.005,
      delay = 0,
      harmonic = 0,
    } = opts;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freq), now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      amp.gain.setValueAtTime(0.0001, now);
      amp.gain.linearRampToValueAtTime(gain, now + attack);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);

      if (harmonic > 0) {
        const ov = ctx.createOscillator();
        const ovAmp = ctx.createGain();
        ov.type = 'sine';
        ov.frequency.setValueAtTime(Math.max(40, freq * 2), now);
        ovAmp.gain.setValueAtTime(0.0001, now);
        ovAmp.gain.linearRampToValueAtTime(gain * harmonic, now + attack);
        ovAmp.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.55);
        ov.connect(ovAmp);
        ovAmp.connect(ctx.destination);
        ov.start(now);
        ov.stop(now + duration * 0.6 + 0.02);
      }
    } catch {
      // safe no-op
    }
  }

  private woodClick(freq = 320, gain = 0.065, duration = 0.06, delay = 0): void {
    this.tone({
      freq,
      endFreq: freq * 0.55,
      duration,
      gain,
      type: 'sine',
      attack: 0.002,
      delay,
      harmonic: 0.24,
    });
  }

  tap(): void {
    this.woodClick(520, 0.055, 0.05);
  }

  step(): void {
    this.woodClick(260, 0.065, 0.065);
  }

  bounce(idx = 0): void {
    const i = Math.min(Math.max(0, Math.floor(idx)), PENTATONIC_HZ.length - 1);
    const note = PENTATONIC_HZ[i];
    this.tone({
      freq: note * 0.78,
      endFreq: note * 0.88,
      duration: 0.09,
      gain: 0.07,
      type: 'sine',
      attack: 0.002,
      harmonic: 0.18,
    });
  }

  impact(strength = 1): void {
    const clamped = Math.min(2.2, Math.max(0.4, strength));
    this.tone({
      freq: 145 + clamped * 45,
      endFreq: 72,
      duration: 0.11,
      gain: 0.08 * Math.min(1.4, clamped),
      type: 'triangle',
      attack: 0.003,
    });
    this.woodClick(380 + clamped * 90, 0.045 * Math.min(1.3, clamped), 0.045);
  }

  chain(stepIdx = 0): void {
    const i = Math.min(Math.max(0, Math.floor(stepIdx)), PENTATONIC_HZ.length - 1);
    this.tone({
      freq: PENTATONIC_HZ[i],
      duration: 0.22,
      gain: 0.09,
      type: 'sine',
      attack: 0.004,
      harmonic: 0.3,
    });
  }

  modTrigger(): void {
    this.tone({ freq: PENTATONIC_HZ[5], duration: 0.13, gain: 0.055, type: 'triangle', attack: 0.003 });
    this.tone({ freq: PENTATONIC_HZ[7], duration: 0.17, gain: 0.055, type: 'sine', attack: 0.004, delay: 0.03 });
  }

  shatter(): void {
    this.tone({ freq: 659.25, duration: 0.14, gain: 0.085, type: 'triangle', attack: 0.003, harmonic: 0.3 });
    this.tone({ freq: 783.99, duration: 0.18, gain: 0.07, type: 'sine', attack: 0.004, delay: 0.045 });
  }

  pop(combo = 0): void {
    const i = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, Math.floor(combo)));
    const base = PENTATONIC_HZ[i];
    this.tone({ freq: base, endFreq: base * 1.15, duration: 0.18, gain: 0.1, type: 'sine', attack: 0.005 });
    this.tone({ freq: base * 1.5, duration: 0.12, gain: 0.04, type: 'triangle', delay: 0.015 });
  }

  dash(): void {
    this.tone({ freq: 260, endFreq: 520, duration: 0.12, gain: 0.068, type: 'sine', attack: 0.006 });
  }

  upgrade(): void {
    this.tone({ freq: 392.0, duration: 0.2, gain: 0.085, type: 'triangle', delay: 0 });
    this.tone({ freq: 523.25, duration: 0.22, gain: 0.085, type: 'triangle', delay: 0.065 });
    this.tone({ freq: 659.25, duration: 0.28, gain: 0.095, type: 'sine', delay: 0.13 });
  }

  hurt(): void {
    this.tone({ freq: 185, endFreq: 92, duration: 0.2, gain: 0.12, type: 'sawtooth', attack: 0.005 });
    this.tone({ freq: 140, endFreq: 70, duration: 0.22, gain: 0.08, type: 'triangle', delay: 0.02 });
  }

  stageClear(): void {
    const notes = [329.63, 392.0, 523.25, 659.25];
    notes.forEach((n, i) => {
      this.tone({ freq: n, duration: 0.25, gain: 0.08, type: 'triangle', delay: i * 0.065, harmonic: 0.22 });
    });
  }

  victory(): void {
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    notes.forEach((n, i) => {
      this.tone({ freq: n, duration: 0.36, gain: 0.09, type: 'triangle', delay: i * 0.075, harmonic: 0.25 });
    });
  }

  gameOver(): void {
    this.tone({ freq: 329.63, endFreq: 293.66, duration: 0.24, gain: 0.08, type: 'triangle', delay: 0 });
    this.tone({ freq: 261.63, endFreq: 196.0, duration: 0.38, gain: 0.08, type: 'triangle', delay: 0.18 });
  }

  // Backward-compatible method aliases
  playCombo(step = 0): void { this.chain(step); }
  playHit(intensity = 0.6): void { this.impact(intensity); }
  playPop(combo = 0): void { this.pop(combo); }
  playBounce(idx = 0): void { this.bounce(idx); }
  playDash(): void { this.dash(); }
  playHurt(): void { this.hurt(); }
  playUpgrade(): void { this.upgrade(); }
  playRoomClear(): void { this.stageClear(); }
  playVictory(): void { this.victory(); }
  playGameOver(): void { this.gameOver(); }
}

export const sound = new SoundEngine();
