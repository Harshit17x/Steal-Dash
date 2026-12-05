/**
 * V4 D4 Dash charges — the late speed sink. Past Shoe Shop Lv 25 the player
 * buys Dash capacity (1 → 3). Q spends a charge for a short burst; charges
 * refill one at a time. Disabled inside parkour courses (escapes, not gaps).
 */
import { DASH_RECHARGE_SEC } from '../data/speedConfig';

export const DASH_BOOST = 1.9;
export const DASH_IMPULSE = 15;
export const DASH_SEC = 0.35;

export interface DashPlayer {
  getDashBoost(): number;
  setDashBoost(m: number): void;
  applyDashImpulse(speed: number): void;
}

export class DashSystem {
  /** Current (fractional) charges, 0..capacity. */
  charges = 0;
  private active = 0;

  constructor(private capacity: () => number) {
    this.charges = capacity();
  }

  /** Returns true when a dash fired. */
  update(dt: number, pressed: boolean, allowed: boolean, player: DashPlayer): boolean {
    const cap = this.capacity();
    this.charges = Math.min(cap, this.charges + dt / DASH_RECHARGE_SEC);
    if (this.active > 0) {
      this.active -= dt;
      if (this.active <= 0 && Math.abs(player.getDashBoost() - DASH_BOOST) < 1e-6) player.setDashBoost(1);
    }
    if (!pressed || !allowed || cap <= 0 || this.charges < 1 || this.active > 0) return false;
    this.charges -= 1;
    this.active = DASH_SEC;
    player.setDashBoost(DASH_BOOST);
    player.applyDashImpulse(DASH_IMPULSE);
    return true;
  }

  /** Whole charges ready (for HUD). */
  ready(): number {
    return Math.floor(this.charges + 1e-6);
  }
}
