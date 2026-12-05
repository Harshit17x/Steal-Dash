import type { MutationType, Rarity } from '../data/lootConfig';
import type { EggTierId } from '../data/petConfig';
import type { GadgetId } from '../data/gadgetConfig';

export interface HeldLoot {
  relicId: string;
  name: string;
  rarity: Rarity;
  mutation: MutationType;
  weight: number;
  effectiveCashPerSec: number;
  meshName: string;
  /** V4 D2: set when the relic came out of a parkour vault cage. */
  vaultId?: string;
}

export interface WorldPoint {
  x: number;
  y: number;
  z: number;
}

export interface GameEventMap {
  LOOT_PICKED_UP: { loot: HeldLoot; zone: 1 | 2 | 3; position: WorldPoint };
  RARE_LOOT_SPAWNED: { relicName: string; rarity: Rarity; zone: 1 | 2 | 3 };
  LOOT_PLACED: {
    slotIndex: number;
    loot: HeldLoot;
    swappedBonus: number;
    isFirstMythic: boolean;
    position: WorldPoint;
  };
  PLAYER_CAUGHT: {
    reason: 'laser' | 'saw' | 'warden' | 'fall';
    droppedLoot: HeldLoot | null;
    position: WorldPoint;
  };
  PLAYER_RESPAWNED: { savedLoot: boolean };
  PAD_PURCHASED: { padId: string; cost: number; position: WorldPoint };
  /** V4 D1: a Vault-House room tier was bought. */
  HOUSE_TIER_PURCHASED: { floor: number; room: number; tier: number; cost: number; vaultLevel: number; newFloor: boolean };
  REBIRTH_TRIGGERED: { newRebirths: number; newMultiplier: number };
  GOLDEN_HOUR_CHANGED: { active: boolean; remainingSeconds: number };
  QUEST_UPDATED: { claimableCount: number };
  TUTORIAL_STEP_CHANGED: { step: string; done: boolean };
  EGG_HATCHED: { tier: EggTierId; petId: string; rarity: Rarity; isFirstHighRarity: boolean };
  PET_FUSED: { petId: string };
  GADGET_USED: { gadgetId: GadgetId; position: WorldPoint };
  WARDEN_STATE_CHANGED: { state: 'PATROL' | 'ALERT' | 'CHASE' | 'RETURN'; position: WorldPoint };
  OFFLINE_EARNINGS_READY: { amount: number; elapsedSeconds: number };
  COIN_COLLECTED: { amount: number; totalCoins: number; streak: number; isDiamond: boolean };
  RAID_STARTED: { raiderName: string; relicName: string; slotIndex: number };
  RAID_RESOLVED: { defended: boolean; raiderName: string; stolenBack: boolean; coinBonus: number };
  FLOATING_TEXT_REQUEST: {
    text: string;
    color: string;
    position: WorldPoint;
    scale?: number;
  };
  PARTICLE_BURST: {
    color: number;
    count: number;
    position: WorldPoint;
  };
  MODAL_OPENED: { modalId: string };
  MODAL_CLOSED: { modalId: string };
  AD_STARTED: { placement: string; adType: 'rewarded' | 'midgame' };
  AD_ENDED: { placement: string; adType: 'rewarded' | 'midgame'; success: boolean; error?: string };
  QUALITY_CHANGED: { quality: 'low' | 'high' };
  REDUCE_FLASHING_CHANGED: { enabled: boolean };
  SAVE_REQUESTED: { immediate: boolean };
  GUARD_ALERT: { guardId?: string; position?: WorldPoint };
  NIGHT_STARTED: { remainingSeconds?: number };
  NIGHT_ENDED: { remainingSeconds?: number };
}

export type EventHandler<K extends keyof GameEventMap> = (payload: GameEventMap[K]) => void;

export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<EventHandler<never>>>();

  on<K extends keyof GameEventMap>(event: K, handler: EventHandler<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<never>);
    return () => this.off(event, handler);
  }

  off<K extends keyof GameEventMap>(event: K, handler: EventHandler<K>): void {
    this.listeners.get(event)?.delete(handler as EventHandler<never>);
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of [...set]) {
      (handler as EventHandler<K>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
