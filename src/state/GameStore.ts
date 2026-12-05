import type { EventBus, HeldLoot } from '../core/EventBus';
import { COSMETIC_BY_ID, DEFAULT_UNLOCKED_COSMETICS } from '../data/cosmeticConfig';
import type { MutationType } from '../data/lootConfig';
import type { GadgetId } from '../data/gadgetConfig';
import { MAX_EQUIPPED_PETS } from '../data/petConfig';

export interface CosmeticSaveState {
  shirtId: string;
  pantsId: string;
  hatId: string;
  trailId: string;
  unlockedIds: string[];
}

export interface QuestSaveState {
  activeIds: string[];
  progress: Record<string, number>;
  completedCount: number;
}

export interface DailyChestSaveState {
  lastClaimDay: string;
  streak: number;
}

export interface PlayerSaveData {
  version: number;
  lastSavedTimestamp: number;
  cash: number;
  totalCashEarned: number;
  rebirths: number;
  unlockedPads: string[];
  pedestals: Array<{
    slotIndex: number;
    relicId: string;
    mutation: 'normal' | 'golden' | 'diamond' | 'rainbow';
  }>;
  pets: Array<{
    uid: string;
    petId: string;
    isGolden: boolean;
    equipped: boolean;
  }>;
  unlockedGadgets: string[];
  equippedGadget: string | null;
  cosmetics: CosmeticSaveState;
  tutorialDone: boolean;
  quests: QuestSaveState;
  dailyChest: DailyChestSaveState;
  discoveredRelics: string[];
  settings: {
    muted: boolean;
    quality: 'low' | 'high';
    reduceFlashing: boolean;
  };
}

export interface TempBoostState {
  cashBoostRemaining: number;
  vipTrialRemaining: number;
  vipTrialGadget: GadgetId | null;
}

export type StoreListener = (store: GameStore) => void;

export function createDefaultSaveData(now = Date.now()): PlayerSaveData {
  const isMobile =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4);

  return {
    version: 4,
    lastSavedTimestamp: now,
    cash: 0,
    totalCashEarned: 0,
    rebirths: 0,
    unlockedPads: [],
    pedestals: [],
    pets: [],
    unlockedGadgets: [],
    equippedGadget: null,
    cosmetics: {
      shirtId: 'shirt_blue',
      pantsId: 'pants_navy',
      hatId: 'hat_beanie',
      trailId: 'trail_none',
      unlockedIds: [...DEFAULT_UNLOCKED_COSMETICS],
    },
    tutorialDone: false,
    quests: {
      activeIds: ['q_place_1', 'q_buy_pad_1', 'q_z1_2'],
      progress: {},
      completedCount: 0,
    },
    dailyChest: {
      lastClaimDay: '',
      streak: 0,
    },
    discoveredRelics: [],
    settings: {
      muted: false,
      quality: isMobile ? 'low' : 'high',
      reduceFlashing: false,
    },
  };
}

export class GameStore {
  private data: PlayerSaveData;
  private listeners = new Set<StoreListener>();

  // Ephemeral gameplay state
  heldLoot: HeldLoot | null = null;
  cashPerSec = 0;
  gadgetCooldownRemaining = 0;
  gadgetCooldownDuration = 0;
  gadgetActiveRemaining = 0;
  wardenState: 'PATROL' | 'ALERT' | 'CHASE' | 'RETURN' = 'PATROL';
  firstMythicPlacedCelebrated = false;
  firstHighPetCelebrated = false;

  goldenHourRemaining = 0;

  tempBoost: TempBoostState = {
    cashBoostRemaining: 0,
    vipTrialRemaining: 0,
    vipTrialGadget: null,
  };

  constructor(private bus?: EventBus, initial?: PlayerSaveData) {
    this.data = initial ?? createDefaultSaveData();
  }

  get state(): Readonly<PlayerSaveData> {
    return this.data;
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    listener(this);
    return () => this.listeners.delete(listener);
  }

  notify(): void {
    for (const listener of [...this.listeners]) {
      listener(this);
    }
  }

  replaceSaveData(next: PlayerSaveData): void {
    this.data = next;
    this.notify();
  }

  addCash(amount: number): void {
    if (amount <= 0) return;
    this.data.cash += amount;
    this.data.totalCashEarned += amount;
    this.notify();
  }

  spendCash(amount: number): boolean {
    if (amount < 0 || this.data.cash < amount) return false;
    this.data.cash -= amount;
    this.notify();
    return true;
  }

  unlockPad(padId: string): void {
    if (!this.data.unlockedPads.includes(padId)) {
      this.data.unlockedPads.push(padId);
      this.notify();
    }
  }

  setPedestal(slotIndex: number, relicId: string, mutation: MutationType): void {
    const existing = this.data.pedestals.find((p) => p.slotIndex === slotIndex);
    if (existing) {
      existing.relicId = relicId;
      existing.mutation = mutation;
    } else {
      this.data.pedestals.push({ slotIndex, relicId, mutation });
    }
    this.recordDiscoveredRelic(relicId, mutation);
    this.notify();
  }

  recordDiscoveredRelic(relicId: string, mutation: MutationType): void {
    const key = `${relicId}:${mutation}`;
    if (!this.data.discoveredRelics.includes(key)) {
      this.data.discoveredRelics.push(key);
    }
  }

  setTutorialDone(done: boolean): void {
    if (this.data.tutorialDone === done) return;
    this.data.tutorialDone = done;
    this.notify();
  }

  setDailyChestClaimed(dayKey: string, streak: number): void {
    this.data.dailyChest = { lastClaimDay: dayKey, streak };
    this.notify();
  }

  setQuestState(next: QuestSaveState): void {
    this.data.quests = next;
    this.notify();
  }

  addPet(petId: string, isGolden = false): { uid: string; equipped: boolean } {
    const equippedCount = this.data.pets.filter((p) => p.equipped).length;
    const equipped = equippedCount < MAX_EQUIPPED_PETS;
    const uid = `pet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    this.data.pets.push({ uid, petId, isGolden, equipped });
    this.notify();
    return { uid, equipped };
  }

  togglePetEquipped(uid: string): boolean {
    const pet = this.data.pets.find((p) => p.uid === uid);
    if (!pet) return false;
    if (pet.equipped) {
      pet.equipped = false;
      this.notify();
      return true;
    }
    const equippedCount = this.data.pets.filter((p) => p.equipped).length;
    if (equippedCount >= MAX_EQUIPPED_PETS) return false;
    pet.equipped = true;
    this.notify();
    return true;
  }

  fuseGoldenPet(petId: string): boolean {
    const candidates = this.data.pets.filter((p) => p.petId === petId && !p.isGolden);
    if (candidates.length < 3) return false;
    const toRemove = new Set(candidates.slice(0, 3).map((p) => p.uid));
    const wasEquipped = candidates.slice(0, 3).some((p) => p.equipped);
    this.data.pets = this.data.pets.filter((p) => !toRemove.has(p.uid));

    const equippedCount = this.data.pets.filter((p) => p.equipped).length;
    const shouldEquip = wasEquipped && equippedCount < MAX_EQUIPPED_PETS;
    this.data.pets.push({
      uid: `pet_gold_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      petId,
      isGolden: true,
      equipped: shouldEquip,
    });
    this.bus?.emit('PET_FUSED', { petId });
    this.bus?.emit('SAVE_REQUESTED', { immediate: true });
    this.notify();
    return true;
  }

  unlockGadget(gadgetId: GadgetId): void {
    if (!this.data.unlockedGadgets.includes(gadgetId)) {
      this.data.unlockedGadgets.push(gadgetId);
    }
    this.data.equippedGadget = gadgetId;
    this.notify();
  }

  equipGadget(gadgetId: GadgetId): boolean {
    const hasTrial = this.tempBoost.vipTrialRemaining > 0 && this.tempBoost.vipTrialGadget === gadgetId;
    if (!this.data.unlockedGadgets.includes(gadgetId) && !hasTrial) return false;
    this.data.equippedGadget = gadgetId;
    this.notify();
    return true;
  }

  getActiveGadget(): GadgetId | null {
    if (this.tempBoost.vipTrialRemaining > 0 && this.tempBoost.vipTrialGadget) {
      return this.tempBoost.vipTrialGadget;
    }
    return (this.data.equippedGadget as GadgetId | null) ?? null;
  }

  unlockCosmetic(cosmeticId: string): void {
    const cfg = COSMETIC_BY_ID[cosmeticId];
    if (!cfg) return;
    if (!this.data.cosmetics.unlockedIds.includes(cosmeticId)) {
      this.data.cosmetics.unlockedIds.push(cosmeticId);
    }
    this.equipCosmetic(cosmeticId);
  }

  equipCosmetic(cosmeticId: string): boolean {
    const cfg = COSMETIC_BY_ID[cosmeticId];
    if (!cfg) return false;
    if (!this.data.cosmetics.unlockedIds.includes(cosmeticId)) return false;
    if (cfg.category === 'shirt') this.data.cosmetics.shirtId = cosmeticId;
    else if (cfg.category === 'pants') this.data.cosmetics.pantsId = cosmeticId;
    else if (cfg.category === 'hat') this.data.cosmetics.hatId = cosmeticId;
    else this.data.cosmetics.trailId = cosmeticId;
    this.notify();
    return true;
  }

  applyRebirth(): void {
    this.data.rebirths += 1;
    this.data.cash = 0;
    this.data.unlockedPads = [];
    this.data.pedestals = [];
    this.heldLoot = null;
    this.notify();
  }

  setMuted(muted: boolean): void {
    this.data.settings.muted = muted;
    this.notify();
  }

  setQuality(quality: 'low' | 'high'): void {
    this.data.settings.quality = quality;
    this.bus?.emit('QUALITY_CHANGED', { quality });
    this.notify();
  }

  setReduceFlashing(enabled: boolean): void {
    this.data.settings.reduceFlashing = enabled;
    this.bus?.emit('REDUCE_FLASHING_CHANGED', { enabled });
    this.notify();
  }

  exportSnapshot(now = Date.now()): PlayerSaveData {
    return {
      ...this.data,
      lastSavedTimestamp: now,
      unlockedPads: [...this.data.unlockedPads],
      pedestals: this.data.pedestals.map((p) => ({ ...p })),
      pets: this.data.pets.map((p) => ({ ...p })),
      unlockedGadgets: [...this.data.unlockedGadgets],
      cosmetics: {
        ...this.data.cosmetics,
        unlockedIds: [...this.data.cosmetics.unlockedIds],
      },
      quests: {
        activeIds: [...this.data.quests.activeIds],
        progress: { ...this.data.quests.progress },
        completedCount: this.data.quests.completedCount,
      },
      dailyChest: { ...this.data.dailyChest },
      discoveredRelics: [...this.data.discoveredRelics],
      settings: { ...this.data.settings },
    };
  }
}
