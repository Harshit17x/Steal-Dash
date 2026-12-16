import type { EventBus } from '../core/EventBus';
import { getEffectiveCashPerSec } from '../data/lootConfig';
import { getNextRebirthCost, getRebirthMultiplier } from '../data/tycoonConfig';
import type { GameStore } from '../state/GameStore';

const MIN_OFFLINE_SECONDS = 60;
const OFFLINE_RATE_FACTOR = 0.5;
export const GOLDEN_HOUR_INTERVAL_SECONDS = 600;
export const GOLDEN_HOUR_DURATION_SECONDS = 60;

export function computeCashPerSec(
  pedestals: ReadonlyArray<{ relicId: string; mutation: 'normal' | 'golden' | 'diamond' | 'rainbow' }>,
  petIncomeBonus: number,
  rebirths: number,
  tempBoostMultiplier: number,
  collectionMultiplier = 1.0,
  /** V4 D1: Vault-House income multiplier. */
  houseMultiplier = 1.0
): number {
  let baseSum = 0;
  for (const p of pedestals) {
    baseSum += getEffectiveCashPerSec(p.relicId, p.mutation);
  }
  const rebirthMult = getRebirthMultiplier(rebirths);
  return baseSum * (1 + petIncomeBonus) * rebirthMult * tempBoostMultiplier * collectionMultiplier * houseMultiplier;
}

export function calculateOfflineEarnings(
  lastSavedTimestamp: number,
  nowTimestamp: number,
  cashPerSec: number,
  maxHours = 8
): { amount: number; elapsedSeconds: number } {
  if (cashPerSec <= 0 || lastSavedTimestamp <= 0) {
    return { amount: 0, elapsedSeconds: 0 };
  }
  const elapsedSeconds = Math.max(0, Math.floor((nowTimestamp - lastSavedTimestamp) / 1000));
  if (elapsedSeconds < MIN_OFFLINE_SECONDS) {
    return { amount: 0, elapsedSeconds };
  }
  const capSec = Math.max(3600, maxHours * 3600);
  const cappedSeconds = Math.min(elapsedSeconds, capSec);
  const amount = Math.floor(cashPerSec * cappedSeconds * OFFLINE_RATE_FACTOR);
  return { amount, elapsedSeconds: cappedSeconds };
}

export function formatVaultRemainingText(capHours: number, elapsedOfflineSec = 0): string {
  const capSec = Math.max(3600, capHours * 3600);
  const remSec = Math.max(0, capSec - Math.max(0, elapsedOfflineSec));
  const h = Math.floor(remSec / 3600);
  const m = Math.floor((remSec % 3600) / 60);
  return `Vault full in ${h} h ${m} m`;
}

export class EconomySystem {
  private tickAccumulator = 0;
  private goldenHourElapsed = 0;
  private petIncomeBonusProvider: () => number = () => 0;

  constructor(private store: GameStore, private bus: EventBus) {}

  setPetIncomeBonusProvider(fn: () => number): void {
    this.petIncomeBonusProvider = fn;
  }

  triggerGoldenHour(durationSeconds = GOLDEN_HOUR_DURATION_SECONDS): void {
    this.goldenHourElapsed = 0;
    const wasActive = this.store.goldenHourRemaining > 0;
    this.store.goldenHourRemaining = Math.max(this.store.goldenHourRemaining, durationSeconds);
    if (!wasActive) {
      this.bus.emit('GOLDEN_HOUR_CHANGED', {
        active: true,
        remainingSeconds: Math.ceil(this.store.goldenHourRemaining),
      });
    }
    this.store.notify();
  }

  isGoldenHourActive(): boolean {
    return this.store.goldenHourRemaining > 0;
  }

  getActiveTempMultiplier(): number {
    return this.store.tempBoost.cashBoostRemaining > 0 ? 2.0 : 1.0;
  }

  recalculateRate(): number {
    const bookMult = this.store.getCollectionStats().bookMultiplier;
    const rate = computeCashPerSec(
      this.store.state.pedestals,
      this.petIncomeBonusProvider(),
      this.store.state.rebirths,
      this.getActiveTempMultiplier(),
      bookMult,
      this.store.getHouseBonuses().incomeMult
    );
    this.store.cashPerSec = rate;
    return rate;
  }

  checkOfflineEarnings(now = Date.now()): { amount: number; elapsedSeconds: number } {
    const rate = this.recalculateRate();
    const result = calculateOfflineEarnings(
      this.store.state.offlineSince ?? this.store.state.lastSavedTimestamp,
      now,
      rate,
      this.store.getVaultCapHours()
    );
    if (result.amount > 0) {
      this.bus.emit('OFFLINE_EARNINGS_READY', result);
    }
    return result;
  }

  activate2xCashBoost(durationSeconds = 180): void {
    // A repeat purchase extends the session timer without multiplying the rate again.
    this.store.tempBoost.cashBoostRemaining += Math.max(0, durationSeconds);
    this.recalculateRate();
    this.store.notify();
  }

  canRebirth(): boolean {
    const cost = getNextRebirthCost(this.store.state.rebirths);
    return this.store.state.cash >= cost;
  }

  performRebirth(): boolean {
    if (!this.canRebirth()) return false;
    this.store.applyRebirth();
    const newRebirths = this.store.state.rebirths;
    const newMultiplier = getRebirthMultiplier(newRebirths);
    this.recalculateRate();
    this.bus.emit('REBIRTH_TRIGGERED', { newRebirths, newMultiplier });
    return true;
  }

  update(dt: number): void {
    let boostChanged = false;
    if (this.store.tempBoost.cashBoostRemaining > 0) {
      this.store.tempBoost.cashBoostRemaining = Math.max(0, this.store.tempBoost.cashBoostRemaining - dt);
      boostChanged = true;
    }
    if (this.store.tempBoost.vipTrialRemaining > 0) {
      this.store.tempBoost.vipTrialRemaining = Math.max(0, this.store.tempBoost.vipTrialRemaining - dt);
      if (this.store.tempBoost.vipTrialRemaining <= 0) {
        this.store.tempBoost.vipTrialGadget = null;
      }
      boostChanged = true;
    }

    if (this.store.goldenHourRemaining > 0) {
      const prevCeil = Math.ceil(this.store.goldenHourRemaining);
      this.store.goldenHourRemaining = Math.max(0, this.store.goldenHourRemaining - dt);
      if (this.store.goldenHourRemaining <= 0) {
        this.bus.emit('GOLDEN_HOUR_CHANGED', { active: false, remainingSeconds: 0 });
        boostChanged = true;
      } else if (Math.ceil(this.store.goldenHourRemaining) !== prevCeil) {
        boostChanged = true;
      }
    } else {
      this.goldenHourElapsed += dt;
      if (this.goldenHourElapsed >= GOLDEN_HOUR_INTERVAL_SECONDS) {
        this.triggerGoldenHour(GOLDEN_HOUR_DURATION_SECONDS);
      }
    }

    const rate = this.recalculateRate();
    this.tickAccumulator += dt;
    if (this.tickAccumulator >= 1.0) {
      const wholeSeconds = Math.floor(this.tickAccumulator);
      this.tickAccumulator -= wholeSeconds;
      if (rate > 0) {
        this.store.addCash(rate * wholeSeconds);
      } else if (boostChanged) {
        this.store.notify();
      }
    } else if (boostChanged) {
      this.store.notify();
    }
  }
}
