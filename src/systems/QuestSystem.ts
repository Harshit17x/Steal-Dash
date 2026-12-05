import type { EventBus } from '../core/EventBus';
import { QUEST_BY_ID, QUEST_CATALOG, type QuestConfig, type QuestKind } from '../data/questConfig';
import type { GameStore } from '../state/GameStore';

export interface ActiveQuestView {
  config: QuestConfig;
  progress: number;
  complete: boolean;
}

const MAX_ACTIVE_QUESTS = 3;

export class QuestSystem {
  private wasChased = false;
  private caughtRecently = false;
  private unsubscribers: Array<() => void> = [];

  constructor(private store: GameStore, private bus: EventBus) {}

  wireEvents(): void {
    this.unwireEvents();
    this.ensureActiveSlots();

    this.unsubscribers.push(
      this.bus.on('LOOT_PICKED_UP', ({ zone }) => {
        if (zone === 1) this.advanceKind('pickup_z1', 1);
        else if (zone === 2) this.advanceKind('pickup_z2', 1);
        else if (zone === 3) this.advanceKind('pickup_z3', 1);
      }),
      this.bus.on('LOOT_PLACED', ({ loot }) => {
        this.advanceKind('place_relic', 1);
        if (
          loot.rarity === 'rare' ||
          loot.rarity === 'epic' ||
          loot.rarity === 'legendary' ||
          loot.rarity === 'mythic'
        ) {
          this.advanceKind('place_rare', 1);
        }
        if (loot.rarity === 'epic' || loot.rarity === 'legendary' || loot.rarity === 'mythic') {
          this.advanceKind('place_epic', 1);
        }
      }),
      this.bus.on('PAD_PURCHASED', () => {
        this.advanceKind('buy_pad', 1);
      }),
      this.bus.on('EGG_HATCHED', () => {
        this.advanceKind('hatch_egg', 1);
      }),
      this.bus.on('PET_FUSED', () => {
        this.advanceKind('fuse_pet', 1);
      }),
      this.bus.on('GADGET_USED', () => {
        this.advanceKind('use_gadget', 1);
      }),
      this.bus.on('REBIRTH_TRIGGERED', () => {
        this.advanceKind('rebirth', 1);
      }),
      this.bus.on('PLAYER_CAUGHT', () => {
        this.caughtRecently = true;
        this.wasChased = false;
      }),
      this.bus.on('PLAYER_RESPAWNED', () => {
        this.caughtRecently = false;
      }),
      this.bus.on('WARDEN_STATE_CHANGED', ({ state }) => {
        if (state === 'CHASE') {
          this.wasChased = true;
          this.caughtRecently = false;
        } else if (state === 'RETURN' && this.wasChased && !this.caughtRecently) {
          this.wasChased = false;
          this.advanceKind('escape_warden', 1);
        }
      })
    );
  }

  getActiveQuests(): ActiveQuestView[] {
    this.ensureActiveSlots();
    const qState = this.store.state.quests;
    const views: ActiveQuestView[] = [];
    for (const id of qState.activeIds) {
      const cfg = QUEST_BY_ID[id];
      if (!cfg) continue;
      const raw = qState.progress[id] ?? 0;
      const clamped = Math.min(cfg.target, raw);
      views.push({
        config: cfg,
        progress: clamped,
        complete: clamped >= cfg.target,
      });
    }
    return views;
  }

  getClaimableCount(): number {
    return this.getActiveQuests().filter((q) => q.complete).length;
  }

  claimQuest(questId: string): { claimed: boolean; rewardCash: number } {
    const cfg = QUEST_BY_ID[questId];
    if (!cfg) return { claimed: false, rewardCash: 0 };

    const qState = this.store.state.quests;
    const idx = qState.activeIds.indexOf(questId);
    if (idx === -1) return { claimed: false, rewardCash: 0 };

    const currentProgress = qState.progress[questId] ?? 0;
    if (currentProgress < cfg.target) return { claimed: false, rewardCash: 0 };

    this.store.addCash(cfg.rewardCash);
    this.store.addDiamonds(1);

    const nextIds = [...qState.activeIds];
    const nextProgress = { ...qState.progress };
    delete nextProgress[questId];

    // Pick next sequential quest not already in activeIds, cycling through catalog
    const catalogIdx = QUEST_CATALOG.findIndex((q) => q.id === questId);
    const total = QUEST_CATALOG.length;
    let replacement = QUEST_CATALOG[(catalogIdx + 1) % total]!.id;
    for (let offset = 1; offset <= total; offset += 1) {
      const candidate = QUEST_CATALOG[(catalogIdx + offset) % total]!.id;
      if (!nextIds.includes(candidate)) {
        replacement = candidate;
        break;
      }
    }
    nextIds[idx] = replacement;
    nextProgress[replacement] = 0;

    this.store.setQuestState({
      activeIds: nextIds,
      progress: nextProgress,
      completedCount: qState.completedCount + 1,
    });

    this.bus.emit('QUEST_UPDATED', { claimableCount: this.getClaimableCount() });
    this.bus.emit('SAVE_REQUESTED', { immediate: true });
    return { claimed: true, rewardCash: cfg.rewardCash };
  }

  dispose(): void {
    this.unwireEvents();
  }

  private advanceKind(kind: QuestKind, delta: number): void {
    this.ensureActiveSlots();
    const qState = this.store.state.quests;
    let changed = false;
    const nextProgress = { ...qState.progress };

    for (const id of qState.activeIds) {
      const cfg = QUEST_BY_ID[id];
      if (!cfg || cfg.kind !== kind) continue;
      const prev = nextProgress[id] ?? 0;
      if (prev < cfg.target) {
        nextProgress[id] = Math.min(cfg.target, prev + delta);
        changed = true;
      }
    }

    if (changed) {
      this.store.setQuestState({
        activeIds: [...qState.activeIds],
        progress: nextProgress,
        completedCount: qState.completedCount,
      });
      this.bus.emit('QUEST_UPDATED', { claimableCount: this.getClaimableCount() });
    }
  }

  private ensureActiveSlots(): void {
    const qState = this.store.state.quests;
    const valid = qState.activeIds.filter((id) => Boolean(QUEST_BY_ID[id]));
    if (valid.length >= MAX_ACTIVE_QUESTS && valid.length === qState.activeIds.length) return;

    const filled = [...valid];
    for (const q of QUEST_CATALOG) {
      if (filled.length >= MAX_ACTIVE_QUESTS) break;
      if (!filled.includes(q.id)) filled.push(q.id);
    }
    this.store.setQuestState({
      activeIds: filled.slice(0, MAX_ACTIVE_QUESTS),
      progress: { ...qState.progress },
      completedCount: qState.completedCount,
    });
  }

  private unwireEvents(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];
  }
}
