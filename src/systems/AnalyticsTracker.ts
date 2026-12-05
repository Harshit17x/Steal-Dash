import type { EventBus } from '../core/EventBus';
import type { CrazyGamesService } from '../sdk/CrazyGamesService';

export type AnalyticsMilestone =
  | 'gameplay_start'
  | 'first_relic_placed'
  | 'first_pad_bought'
  | 'first_pet_hatched'
  | 'laser_hall_unlocked'
  | 'first_raid_defended'
  | 'deep_vault_unlocked'
  | 'first_rebirth';

export class AnalyticsTracker {
  private startTimeMs = 0;
  private recorded = new Map<AnalyticsMilestone, number>();
  private unsubs: Array<() => void> = [];

  constructor(private bus: EventBus, private sdk?: CrazyGamesService) {}

  startSession(now = Date.now()): void {
    this.startTimeMs = now;
    this.record('gameplay_start', now);
    this.unwire();
    this.unsubs.push(
      this.bus.on('LOOT_PLACED', () => this.record('first_relic_placed')),
      this.bus.on('PAD_PURCHASED', () => this.record('first_pad_bought')),
      this.bus.on('EGG_HATCHED', () => this.record('first_pet_hatched')),
      this.bus.on('RAID_RESOLVED', ({ defended }) => {
        if (defended) this.record('first_raid_defended');
      }),
      this.bus.on('REBIRTH_TRIGGERED', () => this.record('first_rebirth'))
    );
  }

  trackZoneEntered(zone: 'hub' | 'z1' | 'z2' | 'z3'): void {
    if (zone === 'z2') this.record('laser_hall_unlocked');
    if (zone === 'z3') this.record('deep_vault_unlocked');
  }

  record(milestone: AnalyticsMilestone, now = Date.now()): boolean {
    if (this.recorded.has(milestone)) return false;
    const elapsedSec = this.startTimeMs > 0 ? Math.max(0, Math.round((now - this.startTimeMs) / 1000)) : 0;
    this.recorded.set(milestone, elapsedSec);

    if (typeof console !== 'undefined' && typeof console.debug === 'function') {
      console.debug(`[KPI] ${milestone} at ${elapsedSec}s`);
    }
    void this.sdk;
    return true;
  }

  getRecorded(): ReadonlyMap<AnalyticsMilestone, number> {
    return this.recorded;
  }

  dispose(): void {
    this.unwire();
  }

  private unwire(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
  }
}
