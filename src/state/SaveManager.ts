import {readCollection} from '../data/vaultCollection';
import type { EventBus } from '../core/EventBus';
import { restoreKeys } from '../data/sunKeys';
import { readWeek } from '../systems/HeistBoard';
import { COSMETIC_BY_ID, DEFAULT_UNLOCKED_COSMETICS } from '../data/cosmeticConfig';
import { QUEST_BY_ID, QUEST_CATALOG } from '../data/questConfig';
import {
  createDefaultSaveData,
  type CosmeticSaveState,
  type DailyChestSaveState,
  type GameStore,
  type PlayerSaveData,
  type QuestSaveState,
} from './GameStore';

import { MAX_SPEED_LEVEL } from '../data/speedConfig';

export interface CloudStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const SAVE_STORAGE_KEY = 'steal_dash_vault_tycoon_save_v1';
const AUTO_SAVE_INTERVAL_MS = 30_000;

export const CURRENT_SAVE_VERSION = 7;

function migrateQuests(rawQuests: unknown): QuestSaveState {
  const defaults = createDefaultSaveData().quests;
  if (!rawQuests || typeof rawQuests !== 'object') return defaults;
  const q = rawQuests as Partial<QuestSaveState>;
  const activeIds = Array.isArray(q.activeIds)
    ? q.activeIds.filter((id): id is string => typeof id === 'string' && Boolean(QUEST_BY_ID[id])).slice(0, 3)
    : [];
  while (activeIds.length < 3) {
    const next = QUEST_CATALOG.find((cfg) => !activeIds.includes(cfg.id));
    if (!next) break;
    activeIds.push(next.id);
  }
  const progress: Record<string, number> = {};
  if (q.progress && typeof q.progress === 'object') {
    for (const [k, v] of Object.entries(q.progress)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        progress[k] = v;
      }
    }
  }
  return {
    activeIds,
    progress,
    completedCount: typeof q.completedCount === 'number' && q.completedCount >= 0 ? Math.floor(q.completedCount) : 0,
  };
}

function migrateDailyChest(rawDaily: unknown): DailyChestSaveState {
  const defaults = createDefaultSaveData().dailyChest;
  if (!rawDaily || typeof rawDaily !== 'object') return defaults;
  const d = rawDaily as Partial<DailyChestSaveState>;
  return {
    lastClaimDay: typeof d.lastClaimDay === 'string' ? d.lastClaimDay : '',
    streak: typeof d.streak === 'number' && d.streak >= 0 ? Math.floor(d.streak) : 0,
  };
}

function migrateCosmetics(rawCosmetics: unknown): CosmeticSaveState {
  const defaults = createDefaultSaveData().cosmetics;
  if (!rawCosmetics || typeof rawCosmetics !== 'object') {
    return defaults;
  }
  const c = rawCosmetics as Partial<CosmeticSaveState>;
  const unlockedSet = new Set<string>(DEFAULT_UNLOCKED_COSMETICS);
  if (Array.isArray(c.unlockedIds)) {
    for (const id of c.unlockedIds) {
      if (typeof id === 'string' && COSMETIC_BY_ID[id]) {
        unlockedSet.add(id);
      }
    }
  }

  const pickValid = (id: unknown, category: 'shirt' | 'pants' | 'hat' | 'trail' | 'aura', fallback: string): string =>
    typeof id === 'string' && COSMETIC_BY_ID[id]?.category === category && unlockedSet.has(id)
      ? id
      : fallback;

  return {
    shirtId: pickValid(c.shirtId, 'shirt', defaults.shirtId),
    pantsId: pickValid(c.pantsId, 'pants', defaults.pantsId),
    hatId: pickValid(c.hatId, 'hat', defaults.hatId),
    trailId: pickValid(c.trailId, 'trail', defaults.trailId),
    auraId: pickValid(c.auraId, 'aura', defaults.auraId ?? 'aura_none'),
    unlockedIds: Array.from(unlockedSet),
  };
}

function sanitizeHouse(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^f\d+_r[0-3]$/.test(k) || typeof v !== 'number' || !Number.isFinite(v)) continue;
    const tier = Math.max(0, Math.min(5, Math.floor(v)));
    if (tier > 0) out[k] = tier;
  }
  return out;
}

export function sanitizeSaveData(raw: unknown): PlayerSaveData {
  const defaults = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Partial<PlayerSaveData>;

  const safeMutation = (m: unknown): 'normal' | 'golden' | 'diamond' | 'rainbow' =>
    m === 'golden' || m === 'diamond' || m === 'rainbow' ? m : 'normal';

  const rawVersion = typeof obj.version === 'number' ? obj.version : 1;
  // Migrate v1/v2 -> v3 cleanly while preserving all prior progress
  const migratedVersion = Math.max(CURRENT_SAVE_VERSION, rawVersion);

  const cleanPedestals = Array.isArray(obj.pedestals)
    ? obj.pedestals
        .filter((p): p is NonNullable<typeof p> => Boolean(p && typeof p.slotIndex === 'number' && typeof p.relicId === 'string'))
        .map((p) => ({
          slotIndex: p.slotIndex,
          relicId: p.relicId,
          mutation: safeMutation(p.mutation),
        }))
    : [];

  const cleanPads = Array.isArray(obj.unlockedPads)
    ? obj.unlockedPads.filter((p): p is string => typeof p === 'string')
    : [];

  const discoveredSet = new Set<string>(
    Array.isArray(obj.discoveredRelics)
      ? obj.discoveredRelics.filter((k): k is string => typeof k === 'string')
      : []
  );
  for (const p of cleanPedestals) {
    discoveredSet.add(`${p.relicId}:${p.mutation}`);
  }

  const weekly = readWeek(obj.weekly);
  const collection = readCollection(obj.collection);
  // Give returning players credit for heists already on this save.
  collection.rubies = Math.max(collection.rubies,weekly.escapes);
  collection.crowns = Math.max(collection.crowns,weekly.bossWins);
  if (!Array.isArray(obj.pets) || !obj.pets.some(p=>p?.uid===collection.pet && typeof p.petId==='string')) collection.pet = '';

  const inferredTutorialDone =
    typeof obj.tutorialDone === 'boolean'
      ? obj.tutorialDone
      : cleanPedestals.length > 0 || cleanPads.length > 0;

  return {
    version: migratedVersion,
    lastSavedTimestamp: typeof obj.lastSavedTimestamp === 'number' ? obj.lastSavedTimestamp : Date.now(),
    offlineSince: typeof obj.offlineSince === 'number' && Number.isFinite(obj.offlineSince) &&
      obj.offlineSince > 0 && obj.offlineSince <= (obj.lastSavedTimestamp ?? 0) ? obj.offlineSince : undefined,
    cash: typeof obj.cash === 'number' && Number.isFinite(obj.cash) ? Math.max(0, obj.cash) : 0,
    totalCashEarned:
      typeof obj.totalCashEarned === 'number' && Number.isFinite(obj.totalCashEarned)
        ? Math.max(0, obj.totalCashEarned)
        : 0,
    coins: typeof obj.coins === 'number' && Number.isFinite(obj.coins) ? Math.max(0, Math.floor(obj.coins)) : 0,
    diamonds:
      typeof obj.diamonds === 'number' && Number.isFinite(obj.diamonds)
        ? Math.max(0, Math.floor(obj.diamonds))
        : 0,
    vaultCapLevel:
      typeof obj.vaultCapLevel === 'number' && Number.isFinite(obj.vaultCapLevel)
        ? Math.max(0, Math.floor(obj.vaultCapLevel))
        : 0,
    speedLevel:
      typeof obj.speedLevel === 'number' && Number.isFinite(obj.speedLevel)
        ? Math.max(0, Math.min(MAX_SPEED_LEVEL, Math.floor(obj.speedLevel)))
        : 0,
    dashCharges:
      typeof obj.dashCharges === 'number' && Number.isFinite(obj.dashCharges) ? Math.max(0, Math.min(3, Math.floor(obj.dashCharges))) : 0,
    plotStage:
      typeof obj.plotStage === 'number' && Number.isFinite(obj.plotStage)
        ? Math.max(0, Math.min(3, Math.floor(obj.plotStage)))
        : 0,
    rebirths: typeof obj.rebirths === 'number' ? Math.max(0, Math.floor(obj.rebirths)) : 0,
    unlockedPads: cleanPads,
    pedestals: cleanPedestals,
    pets: Array.isArray(obj.pets)
      ? obj.pets
          .filter((p): p is NonNullable<typeof p> => Boolean(p && typeof p.uid === 'string' && typeof p.petId === 'string'))
          .map((p) => {
            const v =
              p.variant === 'golden' || p.variant === 'diamond' || p.variant === 'rainbow'
                ? p.variant
                : p.isGolden
                  ? ('golden' as const)
                  : ('normal' as const);
            return {
              uid: p.uid,
              petId: p.petId,
              isGolden: Boolean(p.isGolden) || v !== 'normal',
              variant: v,
              equipped: Boolean(p.equipped),
            };
          })
      : [],
    unlockedGadgets: Array.isArray(obj.unlockedGadgets)
      ? obj.unlockedGadgets.filter((g): g is string => typeof g === 'string')
      : [],
    equippedGadget: typeof obj.equippedGadget === 'string' ? obj.equippedGadget : null,
    cosmetics: rawVersion < 2 ? defaults.cosmetics : migrateCosmetics(obj.cosmetics),
    tutorialDone: inferredTutorialDone,
    quests: migrateQuests(obj.quests),
    dailyChest: migrateDailyChest(obj.dailyChest),
    discoveredRelics: Array.from(discoveredSet),
    sunKeys: restoreKeys(obj.sunKeys),
    weekly,
    collection,
    blackMarket:
      obj.blackMarket && typeof obj.blackMarket === 'object' && Array.isArray(obj.blackMarket.slots)
        ? {
            rotationIndex: Math.max(0, Math.floor(Number(obj.blackMarket.rotationIndex ?? 0))),
            nextRefreshAt: Number(obj.blackMarket.nextRefreshAt ?? defaults.blackMarket.nextRefreshAt),
            purchasedIndices: Array.isArray(obj.blackMarket.purchasedIndices)
              ? obj.blackMarket.purchasedIndices.filter((n): n is number => typeof n === 'number')
              : [],
            slots: obj.blackMarket.slots.filter((s) => Boolean(s && typeof s.label === 'string')),
          }
        : defaults.blackMarket,
    // V4 D1 (v7): permanent Vault-House tiers. Older saves start with an empty house.
    house: sanitizeHouse(obj.house),
    incubators: Array.isArray(obj.incubators)
      ? obj.incubators.filter((i) => Boolean(i && typeof i.uid === 'string' && typeof i.readyAt === 'number'))
      : [],
    settings: {
      muted: Boolean(obj.settings?.muted),
      sfxVolume:
        typeof obj.settings?.sfxVolume === 'number' && Number.isFinite(obj.settings.sfxVolume)
          ? Math.max(0, Math.min(1, obj.settings.sfxVolume))
          : 1.0,
      musicVolume:
        typeof obj.settings?.musicVolume === 'number' && Number.isFinite(obj.settings.musicVolume)
          ? Math.max(0, Math.min(1, obj.settings.musicVolume))
          : 0.75,
      quality: obj.settings?.quality === 'low' || obj.settings?.quality === 'high' ? obj.settings.quality : defaults.settings.quality,
      reduceFlashing: Boolean(obj.settings?.reduceFlashing),
      cameraSensitivity:
        typeof obj.settings?.cameraSensitivity === 'number' && Number.isFinite(obj.settings.cameraSensitivity)
          ? Math.max(0.5, Math.min(2.0, obj.settings.cameraSensitivity))
          : 1.0,
      invertX: Boolean(obj.settings?.invertX),
      invertY: Boolean(obj.settings?.invertY),
    },
  };
}

export function pickNewerSave(local: PlayerSaveData | null, cloud: PlayerSaveData | null): PlayerSaveData {
  if (!local && !cloud) return createDefaultSaveData();
  if (!local) return cloud!;
  if (!cloud) return local;
  if (cloud.lastSavedTimestamp > local.lastSavedTimestamp) return cloud;
  if (cloud.lastSavedTimestamp === local.lastSavedTimestamp && cloud.totalCashEarned > local.totalCashEarned) {
    return cloud;
  }
  return local;
}

export class SaveManager {
  private onTitle = false;

  setTitleMode(onTitle: boolean): void {
    this.onTitle = onTitle;
  }

  private cloudAdapter: CloudStorageAdapter | null = null;
  private autoSaveTimer: ReturnType<typeof setInterval> | null = null;

  constructor(private store: GameStore, private bus?: EventBus, private persistent = true) {
    this.bus?.on('PAD_PURCHASED', () => void this.save());
    this.bus?.on('EGG_HATCHED', () => void this.save());
    this.bus?.on('REBIRTH_TRIGGERED', () => void this.save());
    this.bus?.on('SAVE_REQUESTED', () => void this.save());
  }

  setCloudAdapter(adapter: CloudStorageAdapter | null): void {
    this.cloudAdapter = adapter;
  }

  startAutoSave(): void {
    if (this.autoSaveTimer) return;
    this.autoSaveTimer = setInterval(() => {
      void this.save();
    }, AUTO_SAVE_INTERVAL_MS);
  }

  stopAutoSave(): void {
    if (this.autoSaveTimer) {
      clearInterval(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
  }

  async load(): Promise<PlayerSaveData> {
    if (!this.persistent) return this.store.state;
    let localParsed: PlayerSaveData | null = null;
    let cloudParsed: PlayerSaveData | null = null;

    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(SAVE_STORAGE_KEY);
        if (raw) localParsed = sanitizeSaveData(JSON.parse(raw));
      } catch {
        localParsed = null;
      }
    }

    if (this.cloudAdapter) {
      try {
        const rawCloud = await this.cloudAdapter.getItem(SAVE_STORAGE_KEY);
        if (rawCloud) cloudParsed = sanitizeSaveData(JSON.parse(rawCloud));
      } catch {
        cloudParsed = null;
      }
    }

    const chosen = pickNewerSave(localParsed, cloudParsed);
    this.store.replaceSaveData(chosen);
    return chosen;
  }

  async save(now = Date.now()): Promise<void> {
    if (!this.persistent) return;
    const snapshot = this.store.exportSnapshot(now, this.onTitle);
    const json = JSON.stringify(snapshot);

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(SAVE_STORAGE_KEY, json);
      } catch {
        // Ignore storage quota issues gracefully
      }
    }

    if (this.cloudAdapter) {
      try {
        await this.cloudAdapter.setItem(SAVE_STORAGE_KEY, json);
      } catch {
        // Cloud fallback handled silently; localStorage already persisted
      }
    }
  }
}
