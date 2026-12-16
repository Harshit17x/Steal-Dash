import type { EventBus } from '../core/EventBus';
import { ALL_COSMETICS } from '../data/cosmeticConfig';
import { isLegendaryOrHigher, RELICS } from '../data/lootConfig';
import type { BlackMarketSaveState, BlackMarketSlot, GameStore } from '../state/GameStore';

export const BLACK_MARKET_ROTATION_MS = 5 * 60 * 1000;
export const BLACK_MARKET_REROLL_COINS = 35;

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function generateBlackMarketSlots(
  rotationIndex: number,
  rng: () => number = Math.random
): { slots: BlackMarketSlot[]; hasLegendary: boolean } {
  const rollLegendary = rotationIndex % 6 === 5 || rng() < 1 / 6;

  // Slot 0: Egg
  const eggIsLegendary = rollLegendary;
  const eggSlot: BlackMarketSlot = eggIsLegendary
    ? {
        slotIndex: 0,
        kind: 'egg',
        label: 'Mythic Egg',
        currency: 'diamonds',
        cost: 8,
        payloadId: 'mythic',
        isLegendary: true,
      }
    : {
        slotIndex: 0,
        kind: 'egg',
        label: 'Cyber Egg',
        currency: 'cash',
        cost: 6500,
        payloadId: 'rare',
        isLegendary: false,
      };

  // Slot 1: Cosmetic (rotates non-free cosmetics, purchasable with Coins)
  const paidCosmetics = ALL_COSMETICS.filter((c) => c.cost > 0);
  const pickedCos = paidCosmetics[(rotationIndex * 3 + Math.floor(rng() * paidCosmetics.length)) % paidCosmetics.length]!;
  const cosmeticSlot: BlackMarketSlot = {
    slotIndex: 1,
    kind: 'cosmetic',
    label: pickedCos.name,
    currency: 'coins',
    cost: Math.max(20, Math.round(pickedCos.cost / 25)),
    payloadId: pickedCos.id,
    isLegendary: pickedCos.id === 'trail_rainbow' || pickedCos.id === 'hat_crown',
  };

  // Slot 2: Relic Voucher
  const poolRelics = rollLegendary
    ? RELICS.filter((r) => isLegendaryOrHigher(r.rarity))
    : RELICS.filter((r) => r.rarity === 'rare' || r.rarity === 'epic');
  const pickedRelic = poolRelics[rotationIndex % poolRelics.length] ?? RELICS[2]!;
  const voucherSlot: BlackMarketSlot = {
    slotIndex: 2,
    kind: 'voucher',
    label: `${pickedRelic.name} Crate`,
    currency: rollLegendary ? 'diamonds' : 'coins',
    cost: rollLegendary ? 6 : 55,
    payloadId: pickedRelic.id,
    isLegendary: rollLegendary || isLegendaryOrHigher(pickedRelic.rarity),
  };

  // Slot 3: Mystery Deal
  const mysteryDeals: Array<Omit<BlackMarketSlot, 'slotIndex'>> = [
    {
      kind: 'mystery',
      label: 'Mystery Boost (2× 3m)',
      currency: 'coins',
      cost: 30,
      payloadId: 'boost_2x',
      isLegendary: false,
    },
    {
      kind: 'mystery',
      label: 'Mystery Coin Vault (+120)',
      currency: 'cash',
      cost: 4200,
      payloadId: 'coin_bundle',
      isLegendary: false,
    },
    {
      kind: 'mystery',
      label: 'Mystery Diamond Drop (+3)',
      currency: 'coins',
      cost: 75,
      payloadId: 'diamond_pouch',
      isLegendary: true,
    },
  ];
  const chosenMystery = mysteryDeals[(rotationIndex + Math.floor(rng() * mysteryDeals.length)) % mysteryDeals.length]!;
  const mysterySlot: BlackMarketSlot = { slotIndex: 3, ...chosenMystery };

  const slots = [eggSlot, cosmeticSlot, voucherSlot, mysterySlot];
  const hasLegendary = slots.some((s) => s.isLegendary);
  return { slots, hasLegendary };
}

export class BlackMarketSystem {
  private onLegendaryCallback?: (countdownLabel: string) => void;

  constructor(private store: GameStore, private bus: EventBus) {}

  setOnLegendaryStocked(cb: (countdownLabel: string) => void): void {
    this.onLegendaryCallback = cb;
  }

  ensureInitialized(now = Date.now()): BlackMarketSaveState {
    const bm = this.store.state.blackMarket;
    if (bm.slots.length === 4 && bm.nextRefreshAt > now) {
      return bm;
    }
    return this.rotateStock(now, false);
  }

  update(now = Date.now()): boolean {
    const bm = this.store.state.blackMarket;
    if (bm.slots.length < 4 || now >= bm.nextRefreshAt) {
      this.rotateStock(now, true);
      return true;
    }
    return false;
  }

  getRemainingMs(now = Date.now()): number {
    const bm = this.ensureInitialized(now);
    return Math.max(0, bm.nextRefreshAt - now);
  }

  rotateStock(now = Date.now(), emitLegendaryToast = true): BlackMarketSaveState {
    const prevIdx = this.store.state.blackMarket.rotationIndex;
    const nextIdx = prevIdx + 1;
    const { slots, hasLegendary } = generateBlackMarketSlots(nextIdx);
    const nextState: BlackMarketSaveState = {
      rotationIndex: nextIdx,
      nextRefreshAt: now + BLACK_MARKET_ROTATION_MS,
      purchasedIndices: [],
      slots,
    };
    this.store.setBlackMarketState(nextState);
    if (emitLegendaryToast && hasLegendary) {
      this.onLegendaryCallback?.(formatCountdownMmSs(BLACK_MARKET_ROTATION_MS));
    }
    return nextState;
  }

  rerollWithCoins(now = Date.now()): boolean {
    if (!this.store.spendCoins(BLACK_MARKET_REROLL_COINS)) return false;
    this.rotateStock(now, true);
    this.bus.emit('SAVE_REQUESTED', { immediate: true });
    return true;
  }

  buySlot(
    slotIndex: number,
    handlers: {
      onEggPurchased?: (tier: 'common' | 'rare' | 'mythic') => void;
      onVoucherPurchased?: (relicId: string) => void;
      onBoostPurchased?: () => void;
    },
    rotation?: number
  ): { ok: boolean; error?: string; label?: string } {
    const bm = this.ensureInitialized();
    const slot = bm.slots.find((s) => s.slotIndex === slotIndex);
    if (rotation !== undefined && rotation !== bm.rotationIndex) return {ok:false,error:'Stock changed. Reopen the market.'};
    if (slot?.kind === 'cosmetic' && this.store.state.cosmetics.unlockedIds.includes(slot.payloadId)) return {ok:false,error:'Already owned'};
    if (!slot) return { ok: false, error: 'Unavailable' };
    if (bm.purchasedIndices.includes(slotIndex)) return { ok: false, error: 'Already bought' };

    let paid = false;
    if (slot.currency === 'coins') paid = this.store.spendCoins(slot.cost);
    else if (slot.currency === 'diamonds') paid = this.store.spendDiamonds(slot.cost);
    else paid = this.store.spendCash(slot.cost);

    if (!paid) {
      return { ok: false, error: `Need ${slot.cost} ${slot.currency}` };
    }

    if (slot.kind === 'egg') {
      this.store.incubate(slot.payloadId as 'rare'|'mythic');
      handlers.onEggPurchased?.(slot.payloadId as 'common' | 'rare' | 'mythic');
    } else if (slot.kind === 'cosmetic') {
      this.store.unlockCosmetic(slot.payloadId);
    } else if (slot.kind === 'voucher') {
      handlers.onVoucherPurchased?.(slot.payloadId);
    } else if (slot.kind === 'mystery') {
      if (slot.payloadId === 'boost_2x') handlers.onBoostPurchased?.();
      else if (slot.payloadId === 'coin_bundle') this.store.addCoins(120);
      else if (slot.payloadId === 'diamond_pouch') this.store.addDiamonds(3);
    }

    this.store.setBlackMarketState({
      ...bm,
      purchasedIndices: [...bm.purchasedIndices, slotIndex],
    });
    this.bus.emit('SAVE_REQUESTED', { immediate: true });
    return { ok: true, label: slot.label };
  }
}
