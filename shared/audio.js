// Warm pentatonic marimba/kalimba Web Audio synthesizer.
// Safe in headless environments and muted gracefully until first user gesture.

const PENTATONIC = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.00, // G4
  440.00, // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.00, // A5
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this._noiseBuffer = null;
  }

  _ensureContext() {
    if (this.muted) return null;
    try {
      const AudioCtx =
        typeof window !== 'undefined'
          ? window.AudioContext || window.webkitAudioContext
          : null;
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

  unlock() {
    this._ensureContext();
  }

  setMuted(bool) {
    this.muted = Boolean(bool);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('rl-lab-muted', this.muted ? '1' : '0');
      }
    } catch {
      // ignore storage errors
    }
  }

  loadMutePreference() {
    try {
      if (typeof localStorage !== 'undefined') {
        const val = localStorage.getItem('rl-lab-muted');
        if (val === '1') this.muted = true;
      }
    } catch {
      // ignore
    }
    return this.muted;
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _tone({
    freq = 440,
    endFreq = null,
    duration = 0.14,
    gain = 0.1,
    type = 'triangle',
    attack = 0.005,
    delay = 0,
    harmonic = 0,
  } = {}) {
    const ctx = this._ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freq), now);
      if (endFreq && endFreq > 40) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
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

  _woodClick(freq = 320, gain = 0.07, duration = 0.06, delay = 0) {
    this._tone({
      freq,
      endFreq: freq * 0.55,
      duration,
      gain,
      type: 'sine',
      attack: 0.002,
      delay,
      harmonic: 0.25,
    });
  }

  tap() {
    this._woodClick(520, 0.055, 0.05);
  }

  step() {
    this._woodClick(260, 0.065, 0.065);
  }

  bounce(idx = 0) {
    const note = PENTATONIC[Math.min(Math.max(0, idx), PENTATONIC.length - 1)];
    this._tone({
      freq: note * 0.75,
      endFreq: note * 0.85,
      duration: 0.09,
      gain: 0.075,
      type: 'sine',
      attack: 0.002,
      harmonic: 0.18,
    });
  }

  impact(strength = 1) {
    const clamped = Math.min(2.2, Math.max(0.4, strength));
    this._tone({
      freq: 145 + clamped * 45,
      endFreq: 72,
      duration: 0.11,
      gain: 0.08 * Math.min(1.4, clamped),
      type: 'triangle',
      attack: 0.003,
    });
    this._woodClick(380 + clamped * 90, 0.045 * Math.min(1.3, clamped), 0.045);
  }

  chain(stepIdx = 0) {
    const idx = Math.min(Math.max(0, stepIdx), PENTATONIC.length - 1);
    const freq = PENTATONIC[idx];
    this._tone({
      freq,
      duration: 0.22,
      gain: 0.09,
      type: 'sine',
      attack: 0.004,
      harmonic: 0.3,
    });
  }

  modTrigger() {
    this._tone({
      freq: PENTATONIC[5],
      duration: 0.14,
      gain: 0.06,
      type: 'triangle',
      attack: 0.003,
    });
    this._tone({
      freq: PENTATONIC[7],
      duration: 0.18,
      gain: 0.055,
      type: 'sine',
      attack: 0.003,
      delay: 0.045,
    });
  }

  shatter() {
    this._tone({
      freq: 620,
      endFreq: 210,
      duration: 0.14,
      gain: 0.07,
      type: 'triangle',
      attack: 0.002,
    });
    this._tone({
      freq: 920,
      endFreq: 480,
      duration: 0.09,
      gain: 0.045,
      type: 'sine',
      attack: 0.002,
      delay: 0.025,
    });
  }

  hurt() {
    this._tone({
      freq: 190,
      endFreq: 98,
      duration: 0.24,
      gain: 0.12,
      type: 'sawtooth',
      attack: 0.005,
    });
    this._tone({
      freq: 142,
      endFreq: 80,
      duration: 0.26,
      gain: 0.09,
      type: 'triangle',
      attack: 0.005,
      delay: 0.03,
    });
  }

  stageClear() {
    const notes = [PENTATONIC[2], PENTATONIC[3], PENTATONIC[5], PENTATONIC[7]];
    notes.forEach((n, i) => {
      this._tone({
        freq: n,
        duration: 0.28,
        gain: 0.075,
        type: 'sine',
        attack: 0.006,
        delay: i * 0.075,
        harmonic: 0.22,
      });
    });
  }

  victory() {
    const notes = [
      PENTATONIC[0],
      PENTATONIC[2],
      PENTATONIC[3],
      PENTATONIC[5],
      PENTATONIC[7],
      PENTATONIC[9],
    ];
    notes.forEach((n, i) => {
      this._tone({
        freq: n,
        duration: i === notes.length - 1 ? 0.65 : 0.28,
        gain: 0.085,
        type: 'sine',
        attack: 0.008,
        delay: i * 0.09,
        harmonic: 0.28,
      });
    });
  }

  gameOver() {
    const notes = [PENTATONIC[4], PENTATONIC[2], PENTATONIC[1], PENTATONIC[0] * 0.5];
    notes.forEach((n, i) => {
      this._tone({
        freq: n,
        duration: 0.36,
        gain: 0.075,
        type: 'triangle',
        attack: 0.01,
        delay: i * 0.12,
      });
    });
  }
}

export const sharedAudio = new SoundEngine();
