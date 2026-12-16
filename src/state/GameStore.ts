import {readCollection, type Collection} from '../data/vaultCollection';
import { availablePurchases, houseBonuses, roomKey, tierOf, topFloor, vaultLevel, type HouseBonuses } from '../data/baseTierConfig';
import type { EventBus, HeldLoot } from '../core/EventBus';
import { SUN_KEYS, type KeyId } from '../data/sunKeys';
import { emptyWeek, type WeeklyState } from '../systems/HeistBoard';
import { COSMETIC_BY_ID, DEFAULT_UNLOCKED_COSMETICS } from '../data/cosmeticConfig';
import { RELICS, type MutationType } from '../data/lootConfig';
import type { GadgetId } from '../data/gadgetConfig';
import { MAX_EQUIPPED_PETS, type EggTierId, type PetVariant } from '../data/petConfig';
import { getDashChargeCost, getSpeedUpgradeCost, MAX_DASH_CHARGES, MAX_SPEED_LEVEL } from '../data/speedConfig';
import { getNextPlotExpansion } from '../data/tycoonConfig';

export interface CosmeticSaveState {
  shirtId: string;
  pantsId: string;
  hatId: string;
  trailId: string;
  auraId?: string;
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

export interface BlackMarketSlot {
  slotIndex: number;
  kind: 'egg' | 'cosmetic' | 'voucher' | 'mystery';
  label: string;
  currency: 'coins' | 'cash' | 'diamonds';
  cost: number;
  payloadId: string;
  isLegendary: boolean;
}

export interface BlackMarketSaveState {
  rotationIndex: number;
  nextRefreshAt: number;
  purchasedIndices: number[];
  slots: BlackMarketSlot[];
}

export interface IncubatorEggState {
  uid: string;
  tier: EggTierId;
  startedAt: number;
  readyAt: number;
  durationMs: number;
}

export interface CollectionPageStats {
  id: string;
  title: string;
  found: number;
  total: number;
  complete: boolean;
}

export interface CollectionBookStats {
  totalFound: number;
  totalCombos: number;
  completedPages: number;
  bookMultiplier: number;
  pages: CollectionPageStats[];
}

export interface PlayerSaveData {
  version: number;
  lastSavedTimestamp: number;
  /** Title settings can be saved before the offline bonus is claimed. */
  offlineSince?: number;
  cash: number;
  totalCashEarned: number;
  coins: number;
  diamonds: number;
  vaultCapLevel: number;
  speedLevel: number;
  /** V4 D4: Dash charge capacity bought past the speed cap (0..3). */
  dashCharges?: number;
  plotStage: number;
  rebirths: number;
  /** V4 D1: permanent Vault-House room tiers (`f<floor>_r<room>` → 0..5). Survives rebirth. */
  house: Record<string, number>;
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
    variant?: PetVariant;
    equipped: boolean;
  }>;
  unlockedGadgets: string[];
  equippedGadget: string | null;
  cosmetics: CosmeticSaveState;
  tutorialDone: boolean;
  quests: QuestSaveState;
  dailyChest: DailyChestSaveState;
  discoveredRelics: string[];
  sunKeys: KeyId[];
  weekly: WeeklyState;
  collection: Collection;
  blackMarket: BlackMarketSaveState;
  incubators: IncubatorEggState[];
  settings: {
    muted: boolean;
    sfxVolume: number;
    musicVolume: number;
    quality: 'low' | 'high';
    reduceFlashing: boolean;
    cameraSensitivity: number;
    invertX: boolean;
    invertY: boolean;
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
    version: 7,
    lastSavedTimestamp: now,
    cash: 0,
    totalCashEarned: 0,
    coins: 0,
    diamonds: 0,
    vaultCapLevel: 0,
    speedLevel: 0,
    dashCharges: 0,
    plotStage: 0,
    rebirths: 0,
    house: {},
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
      auraId: 'aura_none',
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
    sunKeys: [],
    weekly: emptyWeek(),
    collection: readCollection(),
    blackMarket: {
      rotationIndex: 0,
      nextRefreshAt: now + 300_000,
      purchasedIndices: [],
      slots: [],
    },
    incubators: [],
    settings: {
      muted: false,
      sfxVolume: 1.0,
      musicVolume: 0.75,
      quality: isMobile ? 'low' : 'high',
      reduceFlashing: false,
      cameraSensitivity: 1.0,
      invertX: false,
      invertY: false,
    },
  };
}

export class GameStore {
  private data: PlayerSaveData;
  private listeners = new Set<StoreListener>();

  // Ephemeral gameplay state
  heldLoot: HeldLoot | null = null;
  /**
   * C5 multi-carry: relics carried *under* `heldLoot` (bottom → top). Session-only,
   * like heldLoot. `heldLoot` stays the top relic so every existing caller still works.
   */
  carryStack: HeldLoot[] = [];
  /** How many relics can be carried at once (1 + carry upgrades). */
  carryCapacity = 1;
  /** V4 D1: seconds left on the base lock (rival raids bounce off). Set on deposit. */
  baseLockRemaining = 0;

  /** Room for another relic? */
  canCarryMore(): boolean {
    return this.heldLoot === null || 1 + this.carryStack.length < this.carryCapacity;
  }

  /** Put a newly stolen relic on top of the stack. */
  takeHeld(loot: HeldLoot): void {
    if (this.heldLoot) this.carryStack.push(this.heldLoot);
    this.heldLoot = loot;
  }

  /** Top relic was placed / lost: the next one moves up (or hands become empty). */
  popHeld(): void {
    this.heldLoot = this.carryStack.pop() ?? null;
  }

  /** V4 D2: remove every carried relic that came from vault `courseId` (fell in the vault). */
  takeVaultLoot(courseId: string): HeldLoot[] {
    const out: HeldLoot[] = [];
    const keep: HeldLoot[] = [];
    for (const l of [...this.carryStack, ...(this.heldLoot ? [this.heldLoot] : [])]) (l.vaultId === courseId ? out : keep).push(l);
    if (out.length === 0) return out;
    this.heldLoot = keep.pop() ?? null;
    this.carryStack = keep;
    this.notify();
    return out;
  }

  /** Remove and return every relic under the top one (scatter on hit). */
  takeStack(): HeldLoot[] {
    const s = this.carryStack;
    this.carryStack = [];
    return s;
  }

  /** Total carried weight (slows the player). */
  carryWeight(): number {
    let w = this.heldLoot?.weight ?? 0;
    for (const l of this.carryStack) w += l.weight;
    return w;
  }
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

  get raidTarget() {
    if (this.data.pedestals.length < 2) return undefined;
    for (let i=this.data.pedestals.length-1;i>=0;i--) {
      const slot=this.data.pedestals[i]!;
      if (slot.slotIndex !== 0) return slot;
    }
    return undefined;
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

  addCoins(amount: number): void {
    if (amount <= 0) return;
    this.data.coins += Math.round(amount);
    this.notify();
  }

  spendCoins(amount: number): boolean {
    if (amount < 0 || this.data.coins < amount) return false;
    this.data.coins -= Math.round(amount);
    this.notify();
    return true;
  }

  addDiamonds(amount: number): void {
    if (amount <= 0) return;
    this.data.diamonds += Math.round(amount);
    this.notify();
  }

  spendDiamonds(amount: number): boolean {
    if (amount < 0 || this.data.diamonds < amount) return false;
    this.data.diamonds -= Math.round(amount);
    this.notify();
    return true;
  }

  getVaultCapHours(): number {
    return 8 + Math.max(0, this.data.vaultCapLevel) * 2;
  }

  upgradeVaultCap(diamondCost = 5): boolean {
    if (!this.spendDiamonds(diamondCost)) return false;
    this.data.vaultCapLevel += 1;
    this.notify();
    return true;
  }

  /** V4 D4: after Lv 25 speed purchases become Dash charges (capacity 1 → 3). */
  buyDashCharge(): { ok: boolean; charges: number; cost: number } {
    const owned = this.data.dashCharges ?? 0;
    if (this.data.speedLevel < MAX_SPEED_LEVEL || owned >= MAX_DASH_CHARGES) return { ok: false, charges: owned, cost: 0 };
    const cost = getDashChargeCost(owned);
    if (!this.spendCash(cost)) return { ok: false, charges: owned, cost };
    this.data.dashCharges = owned + 1;
    this.notify();
    return { ok: true, charges: owned + 1, cost };
  }

  buySpeedUpgrade(): { ok: boolean; newLevel: number; cost: number } {
    if (this.data.speedLevel >= MAX_SPEED_LEVEL) {
      return { ok: false, newLevel: this.data.speedLevel, cost: 0 };
    }
    const cost = getSpeedUpgradeCost(this.data.speedLevel);
    if (!this.spendCash(cost)) {
      return { ok: false, newLevel: this.data.speedLevel, cost };
    }
    this.data.speedLevel += 1;
    this.notify();
    return { ok: true, newLevel: this.data.speedLevel, cost };
  }

  /** V4 D1: house bonuses (income ×, deposit seconds, base lock, raid resist). */
  getHouseBonuses(): HouseBonuses {
    return houseBonuses(this.data.house ?? {}, this.data.rebirths);
  }

  /** V4 D1: buy the next tier of a house room. */
  buyHouseTier(floor: number, room: number): { ok: boolean; cost: number; tier: number; newFloor: boolean } {
    const house = (this.data.house ??= {});
    const offer = availablePurchases(house, this.data.rebirths).find((p) => p.floor === floor && p.room === room);
    if (!offer) return { ok: false, cost: 0, tier: tierOf(house, floor, room), newFloor: false };
    if (!this.spendCash(offer.cost)) return { ok: false, cost: offer.cost, tier: offer.tier - 1, newFloor: false };
    const newFloor = topFloor(house) < floor;
    house[roomKey(floor, room)] = offer.tier;
    this.bus?.emit('HOUSE_TIER_PURCHASED', { floor, room, tier: offer.tier, cost: offer.cost, vaultLevel: vaultLevel(house), newFloor });
    this.notify();
    return { ok: true, cost: offer.cost, tier: offer.tier, newFloor };
  }

  buyPlotExpansion(): { ok: boolean; newStage: number; cost: number } {
    const next = getNextPlotExpansion(this.data.plotStage ?? 0);
    if (!next) {
      return { ok: false, newStage: this.data.plotStage ?? 0, cost: 0 };
    }
    if (!this.spendCash(next.cost)) {
      return { ok: false, newStage: this.data.plotStage ?? 0, cost: next.cost };
    }
    this.data.plotStage = next.stage;
    this.notify();
    return { ok: true, newStage: this.data.plotStage, cost: next.cost };
  }

  removePedestalRelic(slotIndex: number): { slotIndex: number; relicId: string; mutation: MutationType } | null {
    const idx = this.data.pedestals.findIndex((p) => p.slotIndex === slotIndex);
    if (idx === -1) return null;
    const [removed] = this.data.pedestals.splice(idx, 1);
    this.notify();
    return removed ?? null;
  }

  setBlackMarketState(next: BlackMarketSaveState): void {
    this.data.blackMarket = {
      ...next,
      purchasedIndices: [...next.purchasedIndices],
      slots: next.slots.map((s) => ({ ...s })),
    };
    this.notify();
  }

  incubate(tier: EggTierId, now = Date.now()): IncubatorEggState {
    const durationMs = (tier === 'rare' ? 10 : tier === 'mythic' ? 30 : 0) * 60000;
    const egg = {
      uid: 'inc_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 8),
      tier, startedAt: now, readyAt: now + durationMs, durationMs,
    };
    this.addIncubatorEgg(egg);
    return egg;
  }

  addIncubatorEgg(egg: IncubatorEggState): void {
    this.data.incubators.push({ ...egg });
    this.notify();
  }

  removeIncubatorEgg(uid: string): IncubatorEggState | null {
    const idx = this.data.incubators.findIndex((i) => i.uid === uid);
    if (idx === -1) return null;
    const [removed] = this.data.incubators.splice(idx, 1);
    this.notify();
    return removed ?? null;
  }

  getCollectionStats(): CollectionBookStats {
    const muts: MutationType[] = ['normal', 'golden', 'diamond', 'rainbow'];
    const discovered = new Set(this.data.discoveredRelics);
    const groups = [
      { id: 'page_1', title: 'Gold Bank Relics', relics: RELICS.slice(0, 3) },
      { id: 'page_2', title: 'Laser Hall Relics', relics: RELICS.slice(3, 6) },
      { id: 'page_3', title: 'Deep Vault Relics', relics: RELICS.slice(6, 9) },
    ];
    let completedPages = 0;
    const pages: CollectionPageStats[] = groups.map((g) => {
      let found = 0;
      const total = g.relics.length * muts.length;
      for (const r of g.relics) {
        for (const m of muts) {
          if (discovered.has(`${r.id}:${m}`)) found += 1;
        }
      }
      const complete = found >= total && total > 0;
      if (complete) completedPages += 1;
      return { id: g.id, title: g.title, found, total, complete };
    });
    return {
      totalFound: discovered.size,
      totalCombos: RELICS.length * muts.length,
      completedPages,
      bookMultiplier: 1 + completedPages * 0.05,
      pages,
    };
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

  collectSunKey(id: KeyId): string | null {
    const keys = this.data.sunKeys;
    if (keys.includes(id) || !SUN_KEYS.some(key => key.id === id)) return null;
    keys.push(id);
    if (keys.length === 1) {
      const pet = this.addPet('blocky_pup');
      return pet.equipped ? 'Blocky Pup joined you!' : 'Blocky Pup added to Pets';
    }
    if (keys.length === SUN_KEYS.length) {
      const pet = this.addPet('cyber_falcon', 'golden');
      return pet.equipped ? 'Golden Cyber Falcon joined you!' : 'Golden Cyber Falcon added to Pets';
    }
    this.addDiamonds(3);
    return '+3 diamonds';
  }

  addPet(petId: string, variantOrGolden: boolean | PetVariant = false): { uid: string; equipped: boolean } {
    const equippedCount = this.data.pets.filter((p) => p.equipped).length;
    const equipped = equippedCount < MAX_EQUIPPED_PETS;
    const variant: PetVariant =
      typeof variantOrGolden === 'string' ? variantOrGolden : variantOrGolden ? 'golden' : 'normal';
    const isGolden = variant !== 'normal';
    const uid = `pet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    this.data.pets.push({ uid, petId, isGolden, variant, equipped });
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
    if (toRemove.has(this.data.collection.pet)) this.data.collection.pet = '';

    const equippedCount = this.data.pets.filter((p) => p.equipped).length;
    const shouldEquip = wasEquipped && equippedCount < MAX_EQUIPPED_PETS;
    this.data.pets.push({
      uid: `pet_gold_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      petId,
      isGolden: true,
      variant: 'golden',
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

  grantCosmetic(cosmeticId:string): boolean {
    if (!COSMETIC_BY_ID[cosmeticId] || this.data.cosmetics.unlockedIds.includes(cosmeticId)) return false;
    this.data.cosmetics.unlockedIds.push(cosmeticId);
    this.notify();
    return true;
  }

  unlockCosmetic(cosmeticId: string): void {
    const cfg = COSMETIC_BY_ID[cosmeticId];
    if (!cfg) return;
    if (!this.data.cosmetics.unlockedIds.includes(cosmeticId)) {
      this.data.cosmetics.unlockedIds.push(cosmeticId);
    }
    this.equipCosmetic(cosmeticId);
  }

  buyCosmeticWithCoins(cosmeticId: string): boolean {
    const cfg = COSMETIC_BY_ID[cosmeticId];
    if (!cfg) return false;
    if (cfg.category !== 'aura' || cfg.coinsCost == null) return false;
    const cost = cfg.coinsCost;
    if (!this.data.cosmetics.unlockedIds.includes(cosmeticId)) {
      if (!this.spendCoins(cost)) return false;
      this.data.cosmetics.unlockedIds.push(cosmeticId);
    }
    return this.equipCosmetic(cosmeticId);
  }

  equipCosmetic(cosmeticId: string): boolean {
    const cfg = COSMETIC_BY_ID[cosmeticId];
    if (!cfg) return false;
    if (!this.data.cosmetics.unlockedIds.includes(cosmeticId)) return false;
    if (cfg.category === 'shirt') this.data.cosmetics.shirtId = cosmeticId;
    else if (cfg.category === 'pants') this.data.cosmetics.pantsId = cosmeticId;
    else if (cfg.category === 'hat') this.data.cosmetics.hatId = cosmeticId;
    else if (cfg.category === 'aura') this.data.cosmetics.auraId = cosmeticId;
    else this.data.cosmetics.trailId = cosmeticId;
    this.notify();
    return true;
  }

  applyRebirth(): void {
    this.data.rebirths += 1;
    this.data.diamonds += 5;
    this.data.cash = 0;
    this.data.plotStage = 0;
    this.data.unlockedPads = [];
    this.data.pedestals = [];
    this.heldLoot = null;
    this.carryStack = [];
    if (!this.data.cosmetics.unlockedIds.includes('hat_crown')) {
      this.data.cosmetics.unlockedIds.push('hat_crown');
    }
    this.notify();
  }

  setMuted(muted: boolean): void {
    this.data.settings.muted = muted;
    this.notify();
  }

  setSfxVolume(volume: number): void {
    this.data.settings.sfxVolume = Math.max(0, Math.min(1, volume));
    this.notify();
  }

  setMusicVolume(volume: number): void {
    this.data.settings.musicVolume = Math.max(0, Math.min(1, volume));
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

  setCameraSensitivity(sensitivity: number): void {
    const clamped = Number.isFinite(sensitivity) ? Math.max(0.5, Math.min(2.0, sensitivity)) : 1.0;
    this.data.settings.cameraSensitivity = Math.round(clamped * 100) / 100;
    this.notify();
  }

  setInvertX(enabled: boolean): void {
    this.data.settings.invertX = Boolean(enabled);
    this.notify();
  }

  setInvertY(enabled: boolean): void {
    this.data.settings.invertY = Boolean(enabled);
    this.notify();
  }

  exportSnapshot(now = Date.now(), preserveOffline = false): PlayerSaveData {
    return {
      ...this.data,
      lastSavedTimestamp: now,
      offlineSince: preserveOffline ? this.data.offlineSince ?? this.data.lastSavedTimestamp : undefined,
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
      sunKeys: [...this.data.sunKeys],
      collection: readCollection(this.data.collection),
      weekly: { ...this.data.weekly, opened: [...this.data.weekly.opened] },
      blackMarket: {
        ...this.data.blackMarket,
        purchasedIndices: [...this.data.blackMarket.purchasedIndices],
        slots: this.data.blackMarket.slots.map((s) => ({ ...s })),
      },
      incubators: this.data.incubators.map((i) => ({ ...i })),
      settings: { ...this.data.settings },
    };
  }
}
