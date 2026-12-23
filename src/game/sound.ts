class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore audio unlock issues
    }
  }

  public suspend(): void {
    try {
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } catch {
      // Ignore
    }
  }

  public resume(): void {
    try {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + durationSec);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public slash(comboIndex: number): void {
    const pitch = 380 + comboIndex * 95;
    this.playTone(pitch, 120, 0.1, 'sawtooth', 0.08);
    this.playTone(pitch * 1.5, 240, 0.06, 'triangle', 0.05);
  }

  public hit(isHeavy: boolean): void {
    if (isHeavy) {
      this.playTone(190, 48, 0.18, 'square', 0.13);
      this.playTone(740, 320, 0.11, 'triangle', 0.09);
    } else {
      this.playTone(165, 62, 0.09, 'triangle', 0.1);
    }
  }

  public guardBlock(): void {
    this.playTone(320, 140, 0.08, 'square', 0.08);
  }

  public parry(): void {
    this.playTone(980, 1480, 0.16, 'triangle', 0.13, 0);
    this.playTone(1320, 880, 0.22, 'sine', 0.1, 0.04);
  }

  public jump(): void {
    this.playTone(220, 480, 0.1, 'sine', 0.06);
  }

  public dash(): void {
    this.playTone(520, 140, 0.13, 'sine', 0.08);
  }

  public special(): void {
    this.playTone(180, 560, 0.16, 'sawtooth', 0.1);
    this.playTone(360, 95, 0.26, 'triangle', 0.09, 0.06);
  }

  public ultimate(): void {
    this.playTone(110, 44, 0.45, 'sawtooth', 0.14, 0);
    this.playTone(440, 880, 0.35, 'triangle', 0.1, 0.06);
    this.playTone(880, 1320, 0.28, 'sine', 0.09, 0.14);
  }

  public levelUp(): void {
    this.playTone(523.25, 523.25, 0.11, 'triangle', 0.1, 0);
    this.playTone(659.25, 659.25, 0.11, 'triangle', 0.1, 0.07);
    this.playTone(783.99, 783.99, 0.13, 'triangle', 0.1, 0.14);
    this.playTone(1046.5, 1046.5, 0.26, 'sine', 0.12, 0.22);
  }

  public foeLevelUp(): void {
    this.playTone(155, 420, 0.24, 'sawtooth', 0.11, 0);
    this.playTone(220, 540, 0.24, 'square', 0.08, 0.08);
  }

  public ko(): void {
    this.playTone(130, 35, 0.55, 'sawtooth', 0.15, 0);
    this.playTone(310, 80, 0.45, 'square', 0.09, 0.05);
  }

  public click(): void {
    this.playTone(700, 920, 0.05, 'sine', 0.06);
  }
}

export const sound = new SoundEngine();
