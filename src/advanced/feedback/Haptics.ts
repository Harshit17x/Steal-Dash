/**
 * Phone vibration + gamepad rumble on key moments. Listens to EventBus only.
 * Toggle: localStorage 'sd_haptics' = '0' disables (default on).
 */
import type { EventBus } from '../../core/EventBus';

type Rumble = (durationMs: number, strong: number, weak: number) => void;

const KEY = 'sd_haptics';

export function hapticsEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* storage blocked in some iframes */
  }
}

export class Haptics {
  private unsubs: Array<() => void> = [];
  private lastMs = 0;

  constructor(bus: EventBus, private rumble?: Rumble) {
    this.unsubs.push(
      bus.on('PLAYER_CAUGHT', () => this.play([60, 40, 90], 220, 1.0, 0.6)),
      bus.on('LOOT_PICKED_UP', ({ loot }) => {
        const rare = ['epic', 'legendary', 'mythic'].includes(loot.rarity);
        this.play(rare ? [30, 30, 30, 30, 60] : [25], rare ? 260 : 90, rare ? 0.7 : 0.3, 0.5);
      }),
      bus.on('LOOT_PLACED', () => this.play([18, 30, 18], 120, 0.25, 0.6)),
      bus.on('PAD_PURCHASED', () => this.play([35], 140, 0.5, 0.4)),
      bus.on('REBIRTH_TRIGGERED', () => this.play([80, 50, 80, 50, 160], 600, 1, 1)),
      bus.on('EGG_HATCHED', ({ rarity }) => {
        if (['legendary', 'mythic'].includes(rarity)) this.play([50, 40, 120], 400, 0.8, 0.8);
      })
    );
  }

  private play(pattern: number[], rumbleMs: number, strong: number, weak: number): void {
    if (!hapticsEnabled()) return;
    const now = performance.now();
    if (now - this.lastMs < 60) return; // coalesce bursts
    this.lastMs = now;
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
    } catch {
      /* not allowed before user gesture */
    }
    this.rumble?.(rumbleMs, strong, weak);
  }

  dispose(): void {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
  }
}
