import type { EventBus } from './EventBus';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private userMuted = false;
  private adMuted = false;
  private sfxVolume = 1.0;
  private musicVolume = 0.75;
  private unlocked = false;
  private cashCombo = 0;
  private lastCashTime = 0;
  private wardenState: 'PATROL' | 'ALERT' | 'CHASE' | 'RETURN' = 'PATROL';
  private alarmCooldown = 0;
  private laserHumCooldown = 0;
  private ambientCooldown = 1.2;
  private ambientStep = 0;

  private boundUnlock = () => this.unlock();

  constructor(private bus?: EventBus) {
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.boundUnlock, { passive: true });
      window.addEventListener('touchstart', this.boundUnlock, { passive: true });
      window.addEventListener('keydown', this.boundUnlock, { passive: true });
    }
    this.wireEvents();
  }

  dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.boundUnlock);
      window.removeEventListener('touchstart', this.boundUnlock);
      window.removeEventListener('keydown', this.boundUnlock);
    }
    void this.ctx?.close();
    this.ctx = null;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.unlocked) {
      // Silent 1-sample buffer unlock for iOS Safari
      const buf = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
      this.unlocked = true;
    }
  }

  setUserMuted(muted: boolean): void {
    this.userMuted = muted;
  }

  isUserMuted(): boolean {
    return this.userMuted;
  }

  setAdMute(muted: boolean): void {
    this.adMuted = muted;
  }

  isAdMuted(): boolean {
    return this.adMuted;
  }

  isEffectiveMuted(): boolean {
    return this.userMuted || this.adMuted;
  }

  setSfxVolume(volume: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, volume));
  }

  setMusicVolume(volume: number): void {
    this.musicVolume = Math.max(0, Math.min(1, volume));
  }

  playTone(freq: number, endFreq: number, duration: number, type: OscillatorType = 'triangle', gainPeak = 0.14): void {
    if (this.isEffectiveMuted() || !this.ctx || this.ctx.state !== 'running') return;
    const scaledPeak = gainPeak * this.sfxVolume;
    if (scaledPeak <= 0.0002) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playErrorBuzz(): void {
    this.playTone(170, 120, 0.14, 'sawtooth', 0.11);
  }

  playJump(): void {
    this.playTone(240, 580, 0.13, 'sine', 0.11);
  }

  playFootstep(): void {
    this.playTone(125, 65, 0.045, 'triangle', 0.045);
  }

  playLand(): void {
    this.playTone(140, 55, 0.09, 'sine', 0.09);
  }

  update(dt: number, inTitleScreen: boolean, playerZ: number): void {
    if (this.isEffectiveMuted() || !this.ctx || this.ctx.state !== 'running') {
      return;
    }

    if (this.wardenState === 'CHASE') {
      this.alarmCooldown -= dt;
      if (this.alarmCooldown <= 0) {
        this.alarmCooldown = 0.78;
        this.playTone(480, 360, 0.14, 'sawtooth', 0.075);
      }
      return;
    }

    if (inTitleScreen) return;

    this.ambientCooldown -= dt;
    if (this.ambientCooldown <= 0) {
      if (playerZ >= 10) {
        // Home Plaza: soft warm major triad shimmer
        const notes = [261.63, 329.63, 392.0, 523.25];
        const f = notes[this.ambientStep % notes.length]!;
        this.ambientStep += 1;
        this.ambientCooldown = 2.6;
        this.playTone(f, f * 1.01, 0.35, 'sine', 0.025 * this.musicVolume);
      } else {
        // Vault / Laser zones: deeper stealth pulse
        const root = playerZ < -12 ? 110 : 146.83;
        const f = this.ambientStep % 2 === 0 ? root : root * 1.189;
        this.ambientStep += 1;
        this.ambientCooldown = 2.1;
        this.playTone(f, f * 0.96, 0.28, 'triangle', 0.03 * this.musicVolume);
      }
    }
  }

  playPickup(isHighRarity = false): void {
    if (isHighRarity) {
      this.playTone(523.25, 1046.5, 0.18, 'triangle', 0.16);
      setTimeout(() => this.playTone(784, 1568, 0.22, 'sine', 0.14), 70);
    } else {
      this.playTone(440, 660, 0.11, 'triangle', 0.12);
    }
  }

  playCashChime(): void {
    const now = performance.now();
    if (now - this.lastCashTime < 1500) {
      this.cashCombo = Math.min(8, this.cashCombo + 1);
    } else {
      this.cashCombo = 0;
    }
    this.lastCashTime = now;
    const base = 587.33 * Math.pow(1.06, this.cashCombo);
    this.playTone(base, base * 1.25, 0.14, 'sine', 0.12);
  }

  playPadBuy(): void {
    this.playTone(392, 587.33, 0.12, 'triangle', 0.14);
    setTimeout(() => this.playTone(587.33, 783.99, 0.16, 'triangle', 0.14), 65);
  }

  playAlertHorn(): void {
    this.playTone(220, 175, 0.26, 'sawtooth', 0.14);
  }

  playCaught(): void {
    this.playTone(300, 95, 0.28, 'sawtooth', 0.15);
  }

  playLaserSizzle(): void {
    this.playTone(920, 210, 0.22, 'sawtooth', 0.14);
    this.playTone(460, 140, 0.24, 'square', 0.08);
  }

  playCoinStreakChime(streak: 1 | 2 | 3): void {
    const base = streak >= 3 ? 880 : streak === 2 ? 740 : 622.25;
    this.playTone(base, base * 1.32, 0.11, 'sine', 0.11);
  }

  playDiamondChime(): void {
    this.playTone(1046.5, 1567.98, 0.22, 'triangle', 0.15);
    setTimeout(() => this.playTone(1567.98, 2093, 0.24, 'sine', 0.13), 75);
  }

  playRaidAlert(): void {
    this.playTone(540, 380, 0.16, 'sawtooth', 0.14);
    setTimeout(() => this.playTone(580, 420, 0.18, 'sawtooth', 0.14), 190);
  }

  updateLaserHum(dt: number, nearestLaserDist: number, anyWarmup: boolean): void {
    if (this.isEffectiveMuted() || !this.ctx || this.ctx.state !== 'running') return;
    if (nearestLaserDist >= 14) {
      this.laserHumCooldown = 0;
      return;
    }
    this.laserHumCooldown -= dt;
    if (this.laserHumCooldown > 0) return;
    this.laserHumCooldown = anyWarmup ? 0.18 : 0.35;
    const proximity = Math.max(0.1, 1 - nearestLaserDist / 14);
    const freq = anyWarmup ? 190 : 120;
    this.playTone(freq, anyWarmup ? 260 : 115, 0.14, 'sawtooth', 0.032 * proximity);
  }

  playGadget(): void {
    this.playTone(340, 880, 0.15, 'sine', 0.12);
  }

  playSpeedWhoosh(): void {
    this.playTone(220, 780, 0.22, 'sine', 0.14);
    setTimeout(() => this.playTone(360, 1040, 0.16, 'triangle', 0.09), 35);
  }

  playStealPop(): void {
    this.playTone(460, 920, 0.1, 'sine', 0.14);
    setTimeout(() => this.playTone(880, 1320, 0.08, 'triangle', 0.1), 45);
  }

  playGuardAlert(): void {
    if (this.alarmCooldown > 0) return;
    this.alarmCooldown = 0.6;
    this.playTone(520, 780, 0.11, 'sawtooth', 0.12);
    setTimeout(() => this.playTone(660, 920, 0.14, 'triangle', 0.11), 65);
  }

  playNightChime(isNight: boolean): void {
    const notes = isNight ? [659.25, 523.25, 392] : [392, 523.25, 659.25];
    notes.forEach((f, idx) => {
      setTimeout(() => this.playTone(f, f * 1.01, 0.24, 'sine', 0.11), idx * 90);
    });
  }

  playFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.02, 0.22, 'triangle', 0.15), idx * 80);
    });
  }

  private wireEvents(): void {
    if (!this.bus) return;
    this.bus.on('LOOT_PICKED_UP', ({ loot }) => {
      this.playStealPop();
      if (loot.rarity === 'legendary' || loot.rarity === 'mythic') {
        this.playPickup(true);
      }
    });
    this.bus.on('LOOT_PLACED', ({ isFirstMythic }) => {
      if (isFirstMythic) this.playFanfare();
      else this.playCashChime();
    });
    this.bus.on('PAD_PURCHASED', () => this.playPadBuy());
    this.bus.on('PLAYER_CAUGHT', () => this.playCaught());
    this.bus.on('GADGET_USED', () => this.playGadget());
    this.bus.on('WARDEN_STATE_CHANGED', ({ state }) => {
      this.wardenState = state;
      if (state === 'ALERT') this.playAlertHorn();
    });
    this.bus.on('GUARD_ALERT', () => this.playGuardAlert());
    this.bus.on('NIGHT_STARTED', () => this.playNightChime(true));
    this.bus.on('NIGHT_ENDED', () => this.playNightChime(false));
    this.bus.on('EGG_HATCHED', ({ isFirstHighRarity }) => {
      if (isFirstHighRarity) this.playFanfare();
      else this.playPadBuy();
    });
    this.bus.on('REBIRTH_TRIGGERED', () => this.playFanfare());
  }
}
