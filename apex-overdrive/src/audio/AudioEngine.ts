import { VehicleState } from '../types/game';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private streetOscA: OscillatorNode | null = null;
  private streetOscB: OscillatorNode | null = null;
  private streetGain: GainNode | null = null;
  private streetFilter: BiquadFilterNode | null = null;

  private maglevOscA: OscillatorNode | null = null;
  private maglevOscB: OscillatorNode | null = null;
  private maglevGain: GainNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private driftGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;

  private muted = false;
  private musicEnabled = true;
  private unlocked = false;
  private musicStepAccum = 0;
  private musicStep = 0;

  isMuted(): boolean {
    return this.muted;
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.34;
    this.masterGain.connect(this.ctx.destination);

    // Street cyber hypercar dual-oscillator synth
    this.streetFilter = this.ctx.createBiquadFilter();
    this.streetFilter.type = 'lowpass';
    this.streetFilter.frequency.value = 500;

    this.streetGain = this.ctx.createGain();
    this.streetGain.gain.value = 0;

    this.streetOscA = this.ctx.createOscillator();
    this.streetOscA.type = 'sawtooth';
    this.streetOscA.frequency.value = 72;

    this.streetOscB = this.ctx.createOscillator();
    this.streetOscB.type = 'triangle';
    this.streetOscB.frequency.value = 144;

    this.streetOscA.connect(this.streetFilter);
    this.streetOscB.connect(this.streetFilter);
    this.streetFilter.connect(this.streetGain);
    this.streetGain.connect(this.masterGain);
    this.streetOscA.start();
    this.streetOscB.start();

    // Maglev plasma turbine hum
    this.maglevGain = this.ctx.createGain();
    this.maglevGain.gain.value = 0;

    this.maglevOscA = this.ctx.createOscillator();
    this.maglevOscA.type = 'sine';
    this.maglevOscA.frequency.value = 130;

    this.maglevOscB = this.ctx.createOscillator();
    this.maglevOscB.type = 'sawtooth';
    this.maglevOscB.frequency.value = 262;

    const magFilter = this.ctx.createBiquadFilter();
    magFilter.type = 'bandpass';
    magFilter.frequency.value = 480;
    magFilter.Q.value = 2.4;

    this.maglevOscA.connect(this.maglevGain);
    this.maglevOscB.connect(magFilter);
    magFilter.connect(this.maglevGain);
    this.maglevGain.connect(this.masterGain);
    this.maglevOscA.start();
    this.maglevOscB.start();

    // Reusable white noise buffer for wind rush & drift arc screech
    const bufferLen = this.ctx.sampleRate * 1.5;
    const noiseBuf = this.ctx.createBuffer(1, bufferLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferLen; i++) data[i] = Math.random() * 2 - 1;

    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.7;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();

    const driftSrc = this.ctx.createBufferSource();
    driftSrc.buffer = noiseBuf;
    driftSrc.loop = true;
    this.driftFilter = this.ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass';
    this.driftFilter.frequency.value = 1450;
    this.driftFilter.Q.value = 3.2;
    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;
    driftSrc.connect(this.driftFilter);
    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.masterGain);
    driftSrc.start();

    this.unlocked = true;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.34, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  toggleMusic(): boolean {
    this.musicEnabled = !this.musicEnabled;
    return this.musicEnabled;
  }

  silenceEngine(): void {
    if (!this.ctx || !this.unlocked) return;
    const now = this.ctx.currentTime;
    this.streetGain?.gain.setTargetAtTime(0, now, 0.08);
    this.maglevGain?.gain.setTargetAtTime(0, now, 0.08);
    this.windGain?.gain.setTargetAtTime(0, now, 0.08);
    this.driftGain?.gain.setTargetAtTime(0, now, 0.08);
  }

  update(player: VehicleState, active: boolean, dt: number): void {
    if (!this.ctx || !this.unlocked || this.muted || !active) {
      if (!active) this.silenceEngine();
      return;
    }

    const now = this.ctx.currentTime;
    const speedNorm = Math.min(Math.max(player.speed / 100, 0), 1.45);
    const morph = player.morphFactor;

    // Simulate crisp 6-gear pitch cycle in street mode
    const gearPos = (speedNorm * 5.2) % 1;
    const streetBaseFreq = 68 + gearPos * 105 + speedNorm * 45 + (player.isBoosting ? 24 : 0);

    this.streetOscA?.frequency.setTargetAtTime(streetBaseFreq, now, 0.04);
    this.streetOscB?.frequency.setTargetAtTime(streetBaseFreq * 2.01, now, 0.04);
    this.streetFilter?.frequency.setTargetAtTime(
      420 + speedNorm * 1400 + (player.isBoosting ? 600 : 0),
      now,
      0.06
    );
    this.streetGain?.gain.setTargetAtTime((0.12 + speedNorm * 0.08) * (1 - morph * 0.72), now, 0.05);

    // Maglev resonant plasma turbine hum
    const magFreq = 115 + speedNorm * 220 + (player.isOverdrive ? 80 : 0);
    this.maglevOscA?.frequency.setTargetAtTime(magFreq, now, 0.05);
    this.maglevOscB?.frequency.setTargetAtTime(magFreq * 1.5, now, 0.05);
    this.maglevGain?.gain.setTargetAtTime((0.06 + speedNorm * 0.14) * morph + (player.isBoosting ? 0.04 : 0), now, 0.05);

    // Dynamic high-speed wind rush
    this.windFilter?.frequency.setTargetAtTime(320 + speedNorm * 2400, now, 0.06);
    this.windGain?.gain.setTargetAtTime(Math.max(0, (speedNorm - 0.18) * 0.16) + (player.isBoosting ? 0.08 : 0), now, 0.05);

    // Drift screech / electric arc
    const driftAmt = player.isDrifting ? 0.08 + player.driftTier * 0.025 : 0;
    this.driftFilter?.frequency.setTargetAtTime(1150 + player.driftTier * 360 + morph * 500, now, 0.04);
    this.driftGain?.gain.setTargetAtTime(driftAmt, now, 0.04);

    // Subtle 128 BPM Synthwave bass pulse
    if (this.musicEnabled) {
      const stepDur = 60 / 128 / 2; // eighth notes
      this.musicStepAccum += dt;
      if (this.musicStepAccum >= stepDur) {
        this.musicStepAccum -= stepDur;
        this.playSynthBassNote(this.musicStep);
        this.musicStep = (this.musicStep + 1) % 16;
      }
    }
  }

  private playSynthBassNote(step: number): void {
    if (!this.ctx || !this.masterGain) return;
    const seq = [55, 55, 55, 55, 65.4, 65.4, 73.4, 73.4, 49, 49, 49, 49, 61.7, 61.7, 55, 82.4];
    const freq = seq[step];
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(step % 2 === 0 ? 520 : 320, now);
    filt.frequency.exponentialRampToValueAtTime(110, now + 0.16);
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.2
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTransform(toMaglev: boolean): void {
    if (toMaglev) {
      this.playTone(180, 740, 0.36, 'sawtooth', 0.14);
      this.playTone(360, 1080, 0.42, 'sine', 0.12);
    } else {
      this.playTone(580, 150, 0.28, 'triangle', 0.14);
    }
  }

  playBoostPad(): void {
    this.playTone(260, 920, 0.24, 'sawtooth', 0.16);
    this.playTone(520, 1280, 0.28, 'sine', 0.14);
  }

  playNitroBurst(overdrive: boolean): void {
    this.playTone(overdrive ? 120 : 160, overdrive ? 680 : 480, 0.38, 'sawtooth', overdrive ? 0.24 : 0.16);
  }

  playWallScrape(): void {
    this.playTone(210, 85, 0.16, 'square', 0.12);
  }

  playObstacleHit(): void {
    this.playTone(150, 48, 0.24, 'sawtooth', 0.24);
    this.playTone(320, 110, 0.18, 'square', 0.14);
  }

  playObstacleSmash(): void {
    this.playTone(190, 520, 0.22, 'sawtooth', 0.2);
    this.playTone(620, 1180, 0.28, 'triangle', 0.18);
  }

  playNearMiss(): void {
    this.playTone(440, 880, 0.18, 'triangle', 0.15);
  }

  playCountdown(isGo: boolean): void {
    if (isGo) {
      this.playTone(880, 1320, 0.42, 'triangle', 0.26);
    } else {
      this.playTone(440, 420, 0.16, 'sine', 0.2);
    }
  }

  playLapComplete(isFinal: boolean): void {
    this.playTone(523.25, 523.25, 0.14, 'triangle', 0.2);
    setTimeout(() => {
      this.playTone(isFinal ? 1046.5 : 783.99, isFinal ? 1318.5 : 1046.5, 0.34, 'triangle', 0.22);
    }, 110);
  }

  playEngineRev(): void {
    this.playTone(88, 340, 0.42, 'sawtooth', 0.18);
    setTimeout(() => {
      this.playTone(340, 125, 0.35, 'sawtooth', 0.12);
    }, 360);
  }

  playEliminationBeep(isKnockout: boolean): void {
    if (isKnockout) {
      this.playTone(220, 75, 0.48, 'sawtooth', 0.24);
    } else {
      this.playTone(760, 720, 0.1, 'square', 0.12);
    }
  }

  dispose(): void {
    this.ctx?.close();
    this.ctx = null;
  }
}
