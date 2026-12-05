/**
 * C3 — Day/night cycle.
 *
 * 6-minute loop: 4.5 min day, 1.5 min night. `nightFactor` (0 = day, 1 = night)
 * eases in/out over `blend` seconds at each boundary with a smoothstep, so
 * lighting driven from it never pops. Emits NIGHT_STARTED / NIGHT_ENDED when
 * the phase flips. Pure logic; the engine / loot / guards read `nightFactor`.
 */
import type { EventBus } from '../../core/EventBus';

export type CyclePhase = 'day' | 'night';

export interface CycleOptions {
  daySec?: number;
  nightSec?: number;
  /** Seconds of the light transition, centred on each phase boundary. */
  blend?: number;
  /** Start this many seconds into the day. */
  startAt?: number;
}

export class DayNightCycle {
  readonly daySec: number;
  readonly nightSec: number;
  readonly blend: number;
  private t: number;
  private phase: CyclePhase;

  constructor(private bus?: EventBus, opts: CycleOptions = {}) {
    this.daySec = opts.daySec ?? 270;
    this.nightSec = opts.nightSec ?? 90;
    this.blend = opts.blend ?? 8;
    this.t = (opts.startAt ?? 0) % this.period;
    this.phase = this.phaseAt(this.t);
  }

  get period(): number {
    return this.daySec + this.nightSec;
  }

  /** Seconds into the current loop (0 = start of day). */
  get time(): number {
    return this.t;
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.t = (this.t + dt) % this.period;
    const p = this.phaseAt(this.t);
    if (p !== this.phase) {
      this.phase = p;
      const remainingSeconds = this.remaining();
      if (p === 'night') this.bus?.emit('NIGHT_STARTED', { remainingSeconds });
      else this.bus?.emit('NIGHT_ENDED', { remainingSeconds });
    }
  }

  /** QA / debug: jump to `t` seconds into the loop (emits the flip event if the phase changes). */
  setTime(t: number): void {
    this.t = ((t % this.period) + this.period) % this.period - 1e-3;
    this.update(1e-3);
  }

  getCycle(): { phase: CyclePhase; remaining: number } {
    return { phase: this.phase, remaining: this.remaining() };
  }

  /** 0 = full day, 1 = full night; continuous (C¹) across the loop. */
  get nightFactor(): number {
    return this.factorAt(this.t);
  }

  get isNight(): boolean {
    return this.phase === 'night';
  }

  factorAt(t: number): number {
    const h = this.blend / 2;
    const dusk = this.daySec; // day → night boundary
    const dawn = this.period; // night → day boundary (== 0)
    const tt = ((t % this.period) + this.period) % this.period;
    if (tt >= dusk - h && tt <= dusk + h) return smoothstep((tt - (dusk - h)) / this.blend);
    if (tt > dusk + h && tt < dawn - h) return 1;
    if (tt >= dawn - h) return 1 - smoothstep((tt - (dawn - h)) / this.blend);
    if (tt <= h) return 1 - smoothstep((tt + h) / this.blend);
    return 0;
  }

  private phaseAt(t: number): CyclePhase {
    return t >= this.daySec ? 'night' : 'day';
  }

  private remaining(): number {
    return this.phase === 'night' ? this.period - this.t : this.daySec - this.t;
  }
}

function smoothstep(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}
