// Cozy Web Audio pentatonic marimba/kalimba synth. Safely no-ops in headless Node.

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private tone(
    freq: number,
    duration = 0.14,
    gainPeak = 0.12,
    type: OscillatorType = 'sine',
    delay = 0,
    slideToFreq?: number
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideToFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCombo(step = 0): void {
    const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, Math.floor(step)));
    const f = PENTATONIC_HZ[idx];
    this.tone(f, 0.16, 0.09, 'triangle');
    this.tone(f * 2, 0.09, 0.03, 'sine');
  }

  playHit(intensity = 0.6): void {
    const amp = Math.max(0.03, Math.min(0.14, intensity * 0.1));
    this.tone(220 + intensity * 110, 0.09, amp, 'triangle', 0, 120);
  }

  playPop(combo = 0): void {
    const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, combo));
    const base = PENTATONIC_HZ[idx];
    this.tone(base, 0.18, 0.11, 'sine', 0, base * 1.15);
    this.tone(base * 1.5, 0.12, 0.04, 'triangle', 0.015);
  }

  playBounce(): void {
    this.tone(330, 0.06, 0.045, 'sine', 0, 260);
  }

  playDash(): void {
    this.tone(260, 0.12, 0.07, 'sine', 0, 520);
  }

  playHurt(): void {
    this.tone(185, 0.2, 0.13, 'sawtooth', 0, 92);
    this.tone(140, 0.22, 0.08, 'triangle', 0.02, 70);
  }

  playUpgrade(): void {
    this.tone(392.0, 0.2, 0.09, 'triangle', 0);
    this.tone(523.25, 0.22, 0.09, 'triangle', 0.07);
    this.tone(659.25, 0.28, 0.1, 'sine', 0.14);
  }

  playRoomClear(): void {
    const notes = [329.63, 392.0, 523.25, 659.25];
    notes.forEach((n, i) => {
      this.tone(n, 0.25, 0.08, 'triangle', i * 0.065);
    });
  }

  playVictory(): void {
    const notes = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    notes.forEach((n, i) => {
      this.tone(n, 0.36, 0.09, 'triangle', i * 0.075);
    });
  }

  playGameOver(): void {
    this.tone(329.63, 0.24, 0.08, 'triangle', 0, 293.66);
    this.tone(261.63, 0.38, 0.08, 'triangle', 0.18, 196.0);
  }
}

export const sound = new SoundEngine();
