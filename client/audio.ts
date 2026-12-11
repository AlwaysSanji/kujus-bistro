import { GameEvent } from '../shared/types.js';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.08, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  public playEvent(kind: GameEvent['kind']): void {
    switch (kind) {
      case 'ding':
        this.playTone(720, 0.09, 'triangle', 0.07);
        break;
      case 'sizzle':
        this.playTone(260, 0.08, 'sawtooth', 0.04);
        break;
      case 'coin':
      case 'serve':
        this.playTone(660, 0.09, 'triangle', 0.08, 0);
        this.playTone(880, 0.14, 'triangle', 0.08, 0.07);
        break;
      case 'ping':
        this.playTone(540, 0.07, 'sine', 0.08, 0);
        this.playTone(720, 0.1, 'sine', 0.08, 0.06);
        break;
      case 'trash':
        this.playTone(190, 0.12, 'square', 0.04);
        break;
      case 'angry':
        this.playTone(220, 0.15, 'sawtooth', 0.06, 0);
        this.playTone(170, 0.18, 'sawtooth', 0.06, 0.1);
        break;
      case 'upgrade':
        this.playTone(523, 0.08, 'triangle', 0.08, 0);
        this.playTone(659, 0.08, 'triangle', 0.08, 0.07);
        this.playTone(784, 0.16, 'triangle', 0.09, 0.14);
        break;
      case 'shift_end':
        this.playTone(523, 0.1, 'triangle', 0.09, 0);
        this.playTone(659, 0.1, 'triangle', 0.09, 0.1);
        this.playTone(1046, 0.25, 'triangle', 0.1, 0.2);
        break;
    }
  }
}
