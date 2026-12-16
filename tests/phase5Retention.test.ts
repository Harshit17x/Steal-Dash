import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EventBus, type HeldLoot } from '../src/core/EventBus';
import { MUTATIONS, rollMutation } from '../src/data/lootConfig';
import { QUEST_CATALOG } from '../src/data/questConfig';
import { LobbyBotManager } from '../src/entities/LobbyBotManager';
import { GameStore } from '../src/state/GameStore';
import { CURRENT_SAVE_VERSION, sanitizeSaveData } from '../src/state/SaveManager';
import { claimDailyChest, getDailyChestStatus } from '../src/systems/DailyChestSystem';
import { EconomySystem, GOLDEN_HOUR_INTERVAL_SECONDS } from '../src/systems/EconomySystem';
import { QuestSystem } from '../src/systems/QuestSystem';
import { TutorialSystem } from '../src/systems/TutorialSystem';

function makeHeldLoot(overrides: Partial<HeldLoot> = {}): HeldLoot {
  return {
    relicId: 'gold_bar',
    name: 'Gold Bar',
    rarity: 'common',
    mutation: 'normal',
    weight: 0.1,
    effectiveCashPerSec: 12,
    meshName: 'relic_gold_bar',
    ...overrides,
  };
}

describe('Phase 5 FTUE, Quests, Daily Chest, Golden Hour & Leaderboard', () => {
  it('progresses FTUE tutorial cleanly through all steps and persists tutorialDone', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const tutorial = new TutorialSystem(store, bus);
    tutorial.init({
      getGoldBarPosition: () => new THREE.Vector3(-13.5, 0.5, 11.5),
      getPedestal1Position: () => new THREE.Vector3(0, 0.5, 22),
      getPad2Position: () => new THREE.Vector3(-4, 0.2, 22),
      getUpgradePosition: id => new THREE.Vector3(id === 'pad_ped3' ? 3 : 4, 1, 9.5),
    });

    expect(tutorial.getStep()).toBe('swoop');
    tutorial.skipSwoop();
    expect(tutorial.getStep()).toBe('grab_gold_bar');

    bus.emit('LOOT_PICKED_UP', {
      loot: makeHeldLoot(),
      zone: 1,
      position: { x: -13.5, y: 0.5, z: 11.5 },
    });
    expect(tutorial.getStep()).toBe('return_home');
    tutorial.update(0.1, new THREE.Vector3());
    expect(tutorial.getStep()).toBe('grab_gold_bar');
    expect(tutorial.getActiveTarget()?.x).toBe(-13.5);

    bus.emit('LOOT_PLACED', {
      slotIndex: 0,
      loot: makeHeldLoot(),
      swappedBonus: 0,
      isFirstMythic: false,
      position: { x: 0, y: 0.5, z: 22 },
    });
    expect(tutorial.getStep()).toBe('buy_pad_2');
    store.cashPerSec = 12;
    expect(tutorial.getObjectiveDisplay()?.label).toContain('15s');
    store.addCash(180);
    expect(tutorial.getObjectiveDisplay()?.label).toContain('Stand on');

    store.unlockPad('pad_ped2');
    bus.emit('PAD_PURCHASED', {
      padId: 'pad_ped2',
      cost: 180,
      position: { x: -4, y: 0.2, z: 22 },
    });
    expect(tutorial.getStep()).toBe('laser_hall_hint');
    tutorial.update(0.1, new THREE.Vector3());
    expect(tutorial.getActiveTarget()?.x).toBe(3);
    store.unlockPad('pad_ped3');
    tutorial.update(0.1, new THREE.Vector3());
    expect(tutorial.getActiveTarget()?.x).toBe(4);

    // Entering Laser Hall / Crossing bridge completes tutorial
    tutorial.update(0.1, new THREE.Vector3(-78, 0.5, -16));
    expect(tutorial.getStep()).toBe('done');
    expect(store.state.tutorialDone).toBe(true);
  });

  it('tracks quest progress, rotates claimed quest cyclically, and awards cash', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const quests = new QuestSystem(store, bus);
    quests.wireEvents();

    const initial = quests.getActiveQuests();
    expect(initial).toHaveLength(3);
    expect(initial[0]!.config.id).toBe('q_place_1');

    bus.emit('LOOT_PLACED', {
      slotIndex: 0,
      loot: makeHeldLoot({ rarity: 'rare' }),
      swappedBonus: 0,
      isFirstMythic: false,
      position: { x: 0, y: 0.5, z: 22 },
    });

    expect(quests.getClaimableCount()).toBe(1);
    const claimRes = quests.claimQuest('q_place_1');
    expect(claimRes.claimed).toBe(true);
    expect(store.state.cash).toBe(QUEST_CATALOG[0]!.rewardCash);
    expect(store.state.quests.completedCount).toBe(1);
    expect(store.state.quests.activeIds).not.toContain('q_place_1');
    expect(store.state.quests.activeIds).toHaveLength(3);
  });

  it('handles Daily Chest streaks across UTC day transitions and missed days', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);

    const day1 = Date.UTC(2026, 5, 10, 12, 0, 0);
    const day2 = Date.UTC(2026, 5, 11, 8, 0, 0);
    const day5 = Date.UTC(2026, 5, 14, 9, 0, 0);

    const first = claimDailyChest(store, bus, day1);
    expect(first.claimed).toBe(true);
    expect(first.streak).toBe(1);
    expect(first.rewardCash).toBe(100);

    // Same day blocked
    expect(getDailyChestStatus(store, day1 + 3600_000).canClaim).toBe(false);

    // Consecutive day advances streak to 2 ($250)
    const second = claimDailyChest(store, bus, day2);
    expect(second.claimed).toBe(true);
    expect(second.streak).toBe(2);
    expect(second.rewardCash).toBe(250);

    // Skipping days resets streak back to 1 ($100)
    const reset = claimDailyChest(store, bus, day5);
    expect(reset.claimed).toBe(true);
    expect(reset.streak).toBe(1);
    expect(reset.rewardCash).toBe(100);
  });

  it('activates Golden Hour on schedule and doubles special mutation odds', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const economy = new EconomySystem(store, bus);

    let events = 0;
    bus.on('GOLDEN_HOUR_CHANGED', () => {
      events += 1;
    });

    economy.update(GOLDEN_HOUR_INTERVAL_SECONDS);
    expect(economy.isGoldenHourActive()).toBe(true);
    expect(events).toBe(1);

    // Verify doubled mutation window with deterministic boundary roll:
    // Normal weights: normal=86.5, golden=10, diamond=3, rainbow=0.5 (total 100)
    // With 2x special odds: normal=86.5, golden=20, diamond=6, rainbow=1 (total 113.5)
    // Roll 0.80 -> 1x gives 80 <= 86.5 ('normal'), 2x gives 90.8 > 86.5 ('golden')
    expect(rollMutation(() => 0.8, 1.0)).toBe('normal');
    expect(rollMutation(() => 0.8, 2.0)).toBe('golden');
    expect(MUTATIONS.rainbow.multiplier).toBe(10);
  });

  it('tracks Collection Book discoveries and sorts Live Leaderboard rankings', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    store.setPedestal(0, 'gold_bar', 'golden');
    store.recordDiscoveredRelic('gold_bar', 'golden'); // idempotent
    expect(store.state.discoveredRelics).toEqual(['gold_bar:golden']);

    const bots = new LobbyBotManager();
    bots.init(new Map(), new Map(), new Map(), new Map(), [], new THREE.MeshStandardMaterial());
    const board = bots.getLeaderboardEntries(9999, 'YOU');
    expect(board[0]!.isPlayer).toBe(true);
    expect(board[0]!.cashPerSec).toBe(9999);
    for (let i = 1; i < board.length; i += 1) {
      expect(board[i - 1]!.cashPerSec).toBeGreaterThanOrEqual(board[i]!.cashPerSec);
    }
  });

  it('migrates v1 and v2 save payloads cleanly to v3 retaining progress and initializing quests/collection', () => {
    const v2 = {
      version: 2,
      lastSavedTimestamp: 1000,
      cash: 500,
      totalCashEarned: 1200,
      rebirths: 1,
      unlockedPads: ['pad_ped2'],
      pedestals: [{ slotIndex: 0, relicId: 'gold_bar', mutation: 'normal' as const }],
      pets: [],
      unlockedGadgets: [],
      equippedGadget: null,
      cosmetics: {
        shirtId: 'shirt_crimson',
        pantsId: 'pants_navy',
        hatId: 'hat_beanie',
        trailId: 'trail_none',
        unlockedIds: ['shirt_blue', 'shirt_crimson'],
      },
      settings: { muted: true, quality: 'low' as const },
    };

    const migrated = sanitizeSaveData(v2);
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.cash).toBe(500);
    expect(migrated.tutorialDone).toBe(true);
    expect(migrated.discoveredRelics).toContain('gold_bar:normal');
    expect(migrated.quests.activeIds).toHaveLength(3);
    expect(migrated.cosmetics.shirtId).toBe('shirt_crimson');
  });
});
