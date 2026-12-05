import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import { LobbyBotManager, selectActiveBotsInZoneCap } from '../src/entities/LobbyBotManager';
import { GameStore } from '../src/state/GameStore';
import { CURRENT_SAVE_VERSION, sanitizeSaveData } from '../src/state/SaveManager';
import { BlackMarketSystem } from '../src/systems/BlackMarketSystem';
import { claimDailyChest } from '../src/systems/DailyChestSystem';
import { formatVaultRemainingText } from '../src/systems/EconomySystem';
import type { ZoneBounds } from '../src/world/LevelLoader';
import { CoinPool } from '../src/world/CoinPool';
import { LootSpawner } from '../src/world/LootSpawner';

const TEST_BOUNDS: ZoneBounds = {
  hub: { minX: -45, minZ: -12, maxX: 45, maxZ: 58 },
  z1: { minX: -110, minZ: 2, maxX: -60, maxZ: 38 },
  z2: { minX: -92, minZ: -56, maxX: -36, maxZ: -16 },
  z3: { minX: -30, minZ: -74, maxX: 30, maxZ: -30 },
};

describe('Phase 6: Coins, Streaks, Diamonds, Dynamic Bots, Base Raids & Black Market', () => {
  it('pools <= 300 coins, builds 1.5s streak x1->x2->x3, resets on hit, and awards diamonds', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const pool = new CoinPool(store, bus);
    pool.initBreadcrumbs();

    expect(pool.getActiveCoinCount()).toBeLessThanOrEqual(300);

    let floatTexts: string[] = [];
    bus.on('FLOATING_TEXT_REQUEST', ({ text }) => floatTexts.push(text));

    // Spawn a tight coin burst right at player position & collect over frames
    pool.spawnBurst({ x: 0, y: 0.5, z: 0 }, 4, 1, 0);
    pool.update(0.05, { x: 0, y: 0, z: 0 }, 0);
    expect(pool.getStreak()).toBe(3);
    expect(store.state.coins).toBeGreaterThanOrEqual(6); // x1 + x2 + x3 + x3 = 9!

    // Flush batched floating text after 0.45s
    pool.update(0.5, { x: 0, y: 0, z: 0 }, 0);
    expect(floatTexts.some((t) => t.includes('COINS') || t.startsWith('+'))).toBe(true);

    // Hit resets streak back to 0
    bus.emit('PLAYER_CAUGHT', { reason: 'laser', droppedLoot: null, position: { x: 0, y: 0, z: 0 } });
    expect(pool.getStreak()).toBe(0);

    // Diamond pickup awards rare diamond currency
    let diamondNotified = false;
    pool.setOnDiamondFound(() => {
      diamondNotified = true;
    });
    pool.spawnDiamond({ x: 5, y: 0.5, z: 5 });
    pool.update(0.05, { x: 5, y: 0, z: 5 }, 0);
    expect(store.state.diamonds).toBe(1);
    expect(diamondNotified).toBe(true);
  });

  it('rotates 4-slot Black Market every 5 min, supports coin reroll, and emits Legendary toast ~1/6', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const bm = new BlackMarketSystem(store, bus);

    let legendaryBanner = '';
    bm.setOnLegendaryStocked((timer) => {
      legendaryBanner = timer;
    });

    const t0 = 1_000_000;
    const init = bm.ensureInitialized(t0);
    expect(init.slots).toHaveLength(4);

    // Force rotationIndex to 4 -> next rotation (5) triggers deterministic 1-in-6 Legendary stock
    store.setBlackMarketState({ ...init, rotationIndex: 4 });
    bm.rotateStock(t0 + 300_001, true);
    expect(legendaryBanner).toBe('5:00');
    expect(store.state.blackMarket.slots.some((s) => s.isLegendary)).toBe(true);

    // Reroll deducts 35 coins
    store.addCoins(50);
    expect(bm.rerollWithCoins(t0 + 301_000)).toBe(true);
    expect(store.state.coins).toBe(15);
  });

  it('scales bots 3->5 dynamically, caps max 1 bot in player zone, defends raids & allows steal-back', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    store.setPedestal(0, 'gold_bar', 'normal');

    const bots = new LobbyBotManager();
    bots.init(new Map(), new Map(), new Map(), new Map(), [], new THREE.MeshStandardMaterial());
    expect(bots.getActiveBotCount()).toBe(3);

    bots.setTargetBotCount(5);
    expect(bots.getActiveBotCount()).toBe(5);

    // Max 1 bot allowed in player's non-hub zone at once
    const allowed = selectActiveBotsInZoneCap(
      [
        { x: -75, z: 18 },
        { x: -80, z: 22 },
        { x: 0, z: 25 },
      ],
      'z1',
      TEST_BOUNDS
    );
    expect(allowed).toEqual([true, false, true]);

    // Trigger raid, let bot reach pedestal, steal relic, then intercept to recover +25 coins!
    const playerPos = new THREE.Vector3(30, 0, 30);
    const pedestalPos = new THREE.Vector3(0, 0.5, 33);
    const stolenEvents: string[] = [];
    const resolvedEvents: Array<{ defended: boolean; coinBonus: number }> = [];

    const hooks = {
      playerPos,
      playerZone: 'hub' as const,
      zoneBounds: TEST_BOUNDS,
      playerPedestalPos: pedestalPos,
      hasPlayerRelics: () => store.state.pedestals.length > 0,
      stealFromPlayerPedestal: () => {
        const top = store.state.pedestals[0];
        return top ? store.removePedestalRelic(top.slotIndex) : null;
      },
      restoreToPlayerPedestal: (stolen: { slotIndex: number; relicId: string; mutation: 'normal' | 'golden' | 'diamond' | 'rainbow' }) => {
        store.setPedestal(stolen.slotIndex, stolen.relicId, stolen.mutation);
      },
      awardRaidCoins: (c: number) => store.addCoins(c),
      onRaidStarted: (name: string, stolen: unknown) => {
        if (stolen) stolenEvents.push(name);
      },
      onRaidResolved: (defended: boolean, _name: string, _sb: boolean, coinBonus: number) => {
        resolvedEvents.push({ defended, coinBonus });
      },
    };

    expect(bots.triggerRaidOnPlayer(hooks)).toBe(true);
    // Simulate ticks until bot reaches pedestal (0,0,33) and switches to raid_escape
    for (let i = 0; i < 600; i++) {
      bots.update(0.05, hooks);
      if (stolenEvents.length > 0) break;
    }
    expect(stolenEvents.length).toBe(1);
    expect(store.state.pedestals.length).toBe(0);

    // Move player to touch escaping raider -> defends raid, returns relic, awards +25 coins
    const target = bots.getActiveRaidTarget()!;
    expect(target.escaping).toBe(true);
    playerPos.copy(target.position);
    bots.update(0.05, hooks);
    expect(store.state.pedestals.length).toBe(1);
    expect(store.state.coins).toBe(25);
    expect(resolvedEvents[0]).toEqual({ defended: true, coinBonus: 25 });
  });

  it('lights up 5s vertical beams on mutated spawns, grants Day-7 Diamond Egg, and preserves v4->v5 saves', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);

    // Daily Chest Day 7 streak grants a Diamond Pet Egg + 5 Diamonds
    const day6 = Date.UTC(2026, 6, 6, 12, 0, 0);
    const day7 = Date.UTC(2026, 6, 7, 12, 0, 0);
    store.setDailyChestClaimed('2026-07-06', 6);
    const res7 = claimDailyChest(store, bus, day7);
    expect(res7.claimed).toBe(true);
    expect(res7.streak).toBe(7);
    expect(res7.diamondPetId).toBeDefined();
    expect(store.state.diamonds).toBeGreaterThanOrEqual(5);
    expect(store.state.pets[0]!.variant).toBe('diamond');

    // Vault cap display
    expect(formatVaultRemainingText(8, 8 * 60)).toBe('Vault full in 7 h 52 m');

    // Mutated relic spawn activates 5s tall light beam
    const spawner = new LootSpawner(store, bus);
    spawner.init(
      [new THREE.Vector3(-66, 0.5, 20)],
      [],
      [],
      new Map([['relic_gold_bar', new THREE.BoxGeometry(0.4, 0.3, 0.3)]]),
      new THREE.MeshStandardMaterial()
    );
    spawner.forceSlotMutationForTest(0, 'rainbow');
    expect(spawner.getActiveSpawnBeamCount()).toBe(1);
    spawner.update(5.1, { position: new THREE.Vector3(0, 0, 0), isRespawning: () => false, isStunned: () => false } as never);
    expect(spawner.getActiveSpawnBeamCount()).toBe(0);

    // Save v4 -> v5 migration retains progress and adds v5 defaults
    const migrated = sanitizeSaveData({ version: 4, cash: 4200, totalCashEarned: 8000 });
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.cash).toBe(4200);
    expect(migrated.coins).toBe(0);
    expect(migrated.diamonds).toBe(0);
    expect(migrated.vaultCapLevel).toBe(0);
    expect(day6).toBeLessThan(day7);
  });
});
