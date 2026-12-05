import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { getEffectiveCashPerSec, rollMutation, rollRelicForZone } from '../src/data/lootConfig';
import { getNextRebirthCost, getRebirthMultiplier, isPadAvailable, TYCOON_PAD_BY_ID } from '../src/data/tycoonConfig';
import { GADGET_BY_ID } from '../src/data/gadgetConfig';
import { EGG_TIERS } from '../src/data/petConfig';
import { GameStore } from '../src/state/GameStore';
import { calculateOfflineEarnings, computeCashPerSec, EconomySystem } from '../src/systems/EconomySystem';
import { evaluatePedestalPlacement } from '../src/systems/TycoonSystem';

describe('Economy, Mutations & Smart Pedestal Swap', () => {
  it('computes CashPerSec with pet, rebirth, and temp boosts', () => {
    // gold_bar normal = 12, mythic_egg rainbow = 6500 * 10 = 65000
    const pedestals = [
      { relicId: 'gold_bar', mutation: 'normal' as const },
      { relicId: 'mythic_egg', mutation: 'rainbow' as const },
    ];
    // (12 + 65000) * (1 + 0.5 pet) * (1 + 2*0.75 rebirth = 2.5) * 2 tempBoost
    const rate = computeCashPerSec(pedestals, 0.5, 2, 2.0);
    expect(rate).toBeCloseTo(65012 * 1.5 * getRebirthMultiplier(2) * 2);
  });

  it('rolls mutation tiers matching configured odds', () => {
    expect(rollMutation(() => 0.1)).toBe('normal');
    expect(rollMutation(() => 0.9)).toBe('golden');
    expect(rollMutation(() => 0.97)).toBe('diamond');
    expect(rollMutation(() => 0.999)).toBe('rainbow');
  });

  it('rolls relics belonging to the target zone', () => {
    const z1 = rollRelicForZone(1, () => 0.25);
    expect(z1.zones).toContain(1);
    const z3 = rollRelicForZone(3, () => 0.99);
    expect(z3.zones).toContain(3);
  });

  it('evaluates smart pedestal swap and awards 10x replaced rate', () => {
    const existing = { relicId: 'gold_bar', mutation: 'normal' as const }; // 12/s
    const strongerHeld = {
      relicId: 'jade_idol',
      name: 'Jade Idol',
      rarity: 'uncommon' as const,
      mutation: 'golden' as const,
      weight: 0.22,
      effectiveCashPerSec: getEffectiveCashPerSec('jade_idol', 'golden'), // 64/s
      meshName: 'relic_jade_idol',
    };

    const res = evaluatePedestalPlacement(existing, strongerHeld);
    expect(res.canPlace).toBe(true);
    expect(res.isSwap).toBe(true);
    expect(res.instantBonus).toBe(120);

    const weakerHeld = { ...strongerHeld, effectiveCashPerSec: 10 };
    const rejected = evaluatePedestalPlacement(existing, weakerHeld);
    expect(rejected.canPlace).toBe(false);
  });

  it('enforces tycoon pad prerequisite DAG', () => {
    expect(isPadAvailable('pad_ped2', [])).toBe(true);
    expect(isPadAvailable('pad_ped3', [])).toBe(false);
    expect(isPadAvailable('pad_ped3', ['pad_ped2'])).toBe(true);
    expect(isPadAvailable('pad_ped2', ['pad_ped2'])).toBe(false);
  });

  it('caps offline earnings at 8 hours at 50% rate and ignores < 60s', () => {
    const t0 = 1_000_000;
    expect(calculateOfflineEarnings(t0, t0 + 30_000, 100).amount).toBe(0);

    const tenHoursMs = 10 * 3600 * 1000;
    const capped = calculateOfflineEarnings(t0, t0 + tenHoursMs, 100);
    expect(capped.elapsedSeconds).toBe(8 * 3600);
    expect(capped.amount).toBe(8 * 3600 * 100 * 0.5);
  });
});

describe('Pets 3-to-1 Golden Fusion & Rebirth', () => {
  it('fuses 3 non-golden identical pets into 1 Golden pet', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    store.addPet('blocky_pup', false);
    store.addPet('blocky_pup', false);
    store.addPet('blocky_pup', false);

    expect(store.state.pets.length).toBe(3);
    expect(store.fuseGoldenPet('blocky_pup')).toBe(true);
    expect(store.state.pets.length).toBe(1);
    expect(store.state.pets[0]!.isGolden).toBe(true);
    expect(store.state.pets[0]!.equipped).toBe(true);
  });

  it('resets pads and pedestals on Rebirth while preserving pets and gadgets', () => {
    const bus = new EventBus();
    const store = new GameStore(bus);
    const econ = new EconomySystem(store, bus);

    store.addCash(200_000);
    store.unlockPad('pad_ped2');
    store.setPedestal(0, 'gold_bar', 'normal');
    store.addPet('spark_drone', false);
    store.unlockGadget('dash');

    expect(econ.performRebirth()).toBe(true);
    expect(store.state.rebirths).toBe(1);
    expect(store.state.cash).toBe(0);
    expect(store.state.unlockedPads).toEqual([]);
    expect(store.state.pedestals).toEqual([]);
    expect(store.state.pets.length).toBe(1);
    expect(store.state.unlockedGadgets).toEqual(['dash']);
  });

  it('hits target session pacing milestones (1m Pad2, 5m Egg/Dash, Rebirth 1 at 1.5x)', () => {
    const ped2Cost = TYCOON_PAD_BY_ID['pad_ped2']!.cost;
    expect(ped2Cost).toBe(180);

    // 1 minute: player places Z1 Gold Bar ($12/s) for 45s -> $540 >= $180 (plus swap/pickup)
    const rateZ1 = computeCashPerSec([{ relicId: 'gold_bar', mutation: 'normal' }], 0, 0, 1);
    expect(rateZ1 * 45).toBeGreaterThanOrEqual(ped2Cost);

    // 5 minutes: player fills 3 pedestals with Z1/Z2 relics -> earns $500 common egg & $450 Sonic Dash easily
    const rate5m = computeCashPerSec(
      [
        { relicId: 'jade_idol', mutation: 'normal' }, // 32
        { relicId: 'silver_crown', mutation: 'normal' }, // 75
        { relicId: 'jade_idol', mutation: 'normal' }, // 32
      ],
      0.1,
      0,
      1
    );
    expect(rate5m * 60).toBeGreaterThan(EGG_TIERS.common.cost + GADGET_BY_ID.dash.cost);

    // Rebirth 1 gate ($50,000) grants +50% permanent multiplier (1.5x)
    expect(getNextRebirthCost(0)).toBe(50_000);
    expect(getRebirthMultiplier(1)).toBeCloseTo(1.5);
  });
});
