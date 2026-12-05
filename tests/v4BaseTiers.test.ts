import { describe, expect, it } from 'vitest';
import {
  availablePurchases,
  floorDef,
  houseBonuses,
  isFloorUnlocked,
  MAX_TIER,
  NAMED_FLOORS,
  roomKey,
  roomTierCost,
  roomTierEffect,
  ROOMS_PER_FLOOR,
  type HouseTiers,
} from '../src/data/baseTierConfig';
import { sanitizeSaveData, CURRENT_SAVE_VERSION } from '../src/state/SaveManager';
import { computeGoals } from '../src/systems/GoalDirector';
import { houseMeshFor } from '../src/world/HouseTower';
import { maxGapBetween, runEconomySim } from '../src/advanced/sim/EconomySim';
import { buildSecurityDef, SecurityDirector, ALARM_LOCK_SEC } from '../src/advanced/security/SecurityDirector';
import { COURSES } from '../src/data/courseConfig';

const fullFloor = (h: Record<string, number>, f: number, tier = 1) => {
  for (let r = 0; r < ROOMS_PER_FLOOR; r++) h[roomKey(f, r)] = tier;
  return h;
};

describe('V4 D1 base tiers (K3)', () => {
  it('every room tier has a positive effect and a rising cost', () => {
    for (let f = 1; f <= NAMED_FLOORS + 3; f++) {
      for (let r = 0; r < ROOMS_PER_FLOOR; r++) {
        expect(roomTierEffect(f, r).amount).toBeGreaterThan(0);
        for (let t = 2; t <= MAX_TIER; t++) expect(roomTierCost(f, r, t)).toBeGreaterThan(roomTierCost(f, r, t - 1));
      }
    }
  });

  it('floors unlock by rooms below + rebirth gates; wings are endless at R4+', () => {
    const h = fullFloor({}, 1);
    expect(isFloorUnlocked(h, 2, 0)).toBe(true);
    fullFloor(h, 2);
    expect(isFloorUnlocked(h, 3, 0)).toBe(false);
    expect(isFloorUnlocked(h, 3, 1)).toBe(true);
    expect(floorDef(NAMED_FLOORS + 7).isWing).toBe(true);
    expect(floorDef(NAMED_FLOORS + 7).rebirthReq).toBe(4);
  });

  it('house bonuses are capped and grow with tiers', () => {
    const empty = houseBonuses({}, 0);
    expect(empty.incomeMult).toBe(1);
    const h: Record<string, number> = {};
    for (let f = 1; f <= NAMED_FLOORS; f++) fullFloor(h, f, MAX_TIER);
    const b = houseBonuses(h, 3);
    expect(b.incomeMult).toBeGreaterThan(1.5);
    expect(b.resist).toBeLessThanOrEqual(0.75);
    expect(b.lockSec).toBeLessThanOrEqual(30 + 5 * 3);
  });

  it('save migration keeps valid house keys and drops junk', () => {
    const s = sanitizeSaveData({ version: 6, cash: 10, house: { f1_r0: 3, f1_r9: 2, bad: 4, f2_r1: 99, f3_r2: -1 } });
    expect(s.house).toEqual({ f1_r0: 3, f2_r1: 5 });
    expect(CURRENT_SAVE_VERSION).toBe(7);
    expect(sanitizeSaveData({ version: 5 }).house).toEqual({});
  });

  it('wing meshes reuse the 3 AG-3 variants and stack upward', () => {
    expect(houseMeshFor(3, 1, 2)).toEqual({ name: 'build_group_v4_base_f3_r1_t2', lift: 0 });
    expect(houseMeshFor(8, 0, 1).lift).toBe(0);
    const w4 = houseMeshFor(NAMED_FLOORS + 4, 2, 5);
    expect(w4.name).toBe('build_group_v4_base_f6_r2_t5');
    expect(w4.lift).toBe(4);
  });
});

describe('V4 D1 GoalDirector', () => {
  const base = { cash: 0, rebirths: 0, house: {} as HouseTiers, unlockedPads: [] as string[], plotStage: 0 };

  it('always offers short + long goals, short is the cheapest purchase', () => {
    const g = computeGoals(base);
    expect(g[0]!.tier).toBe('short');
    expect(g[g.length - 1]!.tier).toBe('long');
    expect(g[0]!.cost).toBe(180); // Pedestal #2
    expect(g[g.length - 1]!.target).toEqual({ kind: 'rebirth' });
  });

  it('mid goal = finish the current floor; names the gated floor on the rebirth goal', () => {
    const h = fullFloor(fullFloor({}, 1), 2);
    const g = computeGoals({ ...base, cash: 1e6, house: h });
    const long = g.find((x) => x.tier === 'long')!;
    expect(long.label).toContain('Grand Gallery');
    const mid = computeGoals({ ...base, house: { f1_r0: 1 } }).find((x) => x.tier === 'mid')!;
    expect(mid.label).toContain('(1/4)');
    expect(mid.cost).toBe(roomTierCost(1, 1, 1) + roomTierCost(1, 2, 1) + roomTierCost(1, 3, 1));
  });

  it('progress is clamped and affordable flags follow cash', () => {
    const g = computeGoals({ ...base, cash: 1e12 });
    for (const x of g) {
      expect(x.progress).toBe(1);
      expect(x.affordable).toBe(true);
    }
  });

  it('there is always something to buy before R1 (house fills the pad gap)', () => {
    const h = fullFloor({}, 1, 2);
    expect(availablePurchases(h, 0).length).toBeGreaterThan(0);
  });
});

describe('V4 D1 economy gates (EconomySim, seeded)', () => {
  it('the house gives purchases across 10 h and keeps the first rebirth under ~75 min', () => {
    const r = runEconomySim({ seed: 7, durationSec: 10 * 3600, buyHouse: true });
    expect(r.firstRebirthAt).not.toBeNull();
    expect(r.firstRebirthAt!).toBeLessThan(75 * 60);
    expect(r.vaultLevel).toBeGreaterThan(10);
    // Measured (md/V4_CLAUDE_PLAN.md progress log): p90 ≈ 7 min before 2 h, ≈ 16 min at 2–10 h.
    expect(maxGapBetween(r, 0, 2 * 3600)).toBeLessThan(20 * 60);
    expect(maxGapBetween(r, 2 * 3600, 10 * 3600)).toBeLessThan(45 * 60);
  });
});

describe('V4 D3 SecurityDirector', () => {
  const course = COURSES[0]!;
  const def = buildSecurityDef(course);
  const outside = { x: 0, y: 0, z: 0, insideCourseId: null, hidden: false, carrying: () => false };

  it('derives a shutter in the exit hole and an outlet outside the door', () => {
    for (const c of COURSES) {
      const d = buildSecurityDef(c);
      expect(d.shutter.enabled).toBe(false);
      expect(d.shutter.maxY - d.shutter.minY).toBeCloseTo(c.exit.height);
      const s = c.shell;
      const inShell = d.outlet.x > s.minX && d.outlet.x < s.maxX && d.outlet.z > s.minZ && d.outlet.z < s.maxZ;
      expect(inShell).toBe(false);
      expect(d.lockSec).toBe(ALARM_LOCK_SEC[c.zone]);
    }
  });

  it('calm crack = timed alarm; the shutter reopens after lockSec', () => {
    const sec = new SecurityDirector([def]);
    expect(sec.onCrack(course.id)).toBe(2);
    expect(sec.isSealed(course.id)).toBe(true);
    for (let t = 0; t < def.lockSec + 0.5; t += 0.1) sec.update(0.1, outside);
    expect(sec.isSealed(course.id)).toBe(false);
    expect(sec.level(course.id)).toBe(1);
  });

  it('suspicious crack = lockdown until the vent; vent drops you at the outlet', () => {
    const sec = new SecurityDirector([def]);
    // Stand on the spotlight path start inside the vault → suspicious.
    const p = { x: def.spot.a.x, y: def.spot.a.y, z: def.spot.a.z, insideCourseId: course.id, hidden: false, carrying: () => true };
    sec.update(0.016, p);
    expect(sec.level(course.id)).toBe(1);
    expect(sec.onCrack(course.id)).toBe(3);
    for (let i = 0; i < 2000; i++) sec.update(0.05, p);
    expect(sec.isSealed(course.id)).toBe(true);
    const o = sec.useVent(course.id)!;
    expect(o).toEqual(def.outlet);
    expect(sec.isSealed(course.id)).toBe(false);
  });

  it('vent is shut while calm; returning the loot relaxes the alarm', () => {
    const sec = new SecurityDirector([def]);
    expect(sec.useVent(course.id)).toBeNull();
    sec.onCrack(course.id);
    sec.onLootReturned(course.id);
    expect(sec.level(course.id)).toBe(1);
    expect(sec.isSealed(course.id)).toBe(false);
  });

  it('suspicion decays when unseen', () => {
    const sec = new SecurityDirector([def]);
    sec.update(0.016, { x: def.spot.a.x, y: def.spot.a.y, z: def.spot.a.z, insideCourseId: course.id, hidden: false, carrying: () => false });
    expect(sec.level(course.id)).toBe(1);
    for (let t = 0; t < 21; t += 0.1) sec.update(0.1, outside);
    expect(sec.level(course.id)).toBe(0);
  });
});

describe('V4 D4 speed curve, Heat & Dash', async () => {
  const { getRealSpeedMultiplier, MAX_SPEED_LEVEL, getDashChargeCost, MAX_DASH_CHARGES } = await import('../src/data/speedConfig');
  const { activeMutators, heatTier } = await import('../src/data/heatConfig');
  const { raidSecondsPerSuccess } = await import('../src/advanced/sim/EconomySim');
  const { DashSystem } = await import('../src/systems/DashSystem');
  const { GameStore } = await import('../src/state/GameStore');
  const { EventBus } = await import('../src/core/EventBus');

  it('diminishing curve: +4 %/lv to 10, then +1.5 %/lv → ×1.625', () => {
    expect(getRealSpeedMultiplier(10)).toBeCloseTo(1.4);
    expect(getRealSpeedMultiplier(11)).toBeCloseTo(1.415);
    expect(getRealSpeedMultiplier(MAX_SPEED_LEVEL)).toBeCloseTo(1.625);
  });

  it('Heat ladder adds one mutator per rebirth, R5+ rotates 3 of 4 daily', () => {
    expect(activeMutators(0)).toEqual([]);
    expect(activeMutators(1)).toEqual(['motion_sensors']);
    expect(activeMutators(4)).toHaveLength(4);
    const a = activeMutators(6, 100);
    const b = activeMutators(6, 101);
    expect(a).toHaveLength(3);
    expect(a).not.toEqual(b);
    expect(heatTier(9)).toBe(5);
  });

  it('sim gate: time per successful raid stays ≥ 70 % of R0 through R6 (and the old curve failed it)', () => {
    for (const zone of [1, 2, 3] as const) {
      const r0 = raidSecondsPerSuccess(zone, { speedMult: getRealSpeedMultiplier(0), mutators: 0 });
      for (let r = 0; r <= 6; r++) {
        // Worst case: fully upgraded shoes from R1 on.
        const t = raidSecondsPerSuccess(zone, { speedMult: getRealSpeedMultiplier(r === 0 ? 10 : MAX_SPEED_LEVEL), mutators: activeMutators(r).length });
        expect(t / r0, `zone ${zone} R${r}`).toBeGreaterThanOrEqual(0.7);
      }
      // V3 curve (×2.0, no Heat) dropped Zone 3 well under the gate.
      if (zone === 3) expect(raidSecondsPerSuccess(3, { speedMult: 2, mutators: 0 }) / r0).toBeLessThan(0.7);
    }
  });

  it('Dash charges: only past the speed cap, capped at 3, refill over time', () => {
    const store = new GameStore(new EventBus());
    store.addCash(1e9);
    expect(store.buyDashCharge().ok).toBe(false);
    for (let i = 0; i < MAX_SPEED_LEVEL; i++) store.buySpeedUpgrade();
    for (let i = 0; i < MAX_DASH_CHARGES; i++) expect(store.buyDashCharge().ok).toBe(true);
    expect(store.buyDashCharge().ok).toBe(false);
    expect(getDashChargeCost(MAX_DASH_CHARGES)).toBe(0);

    let boost = 1;
    const p = { getDashBoost: () => boost, setDashBoost: (m: number) => (boost = m), applyDashImpulse: () => {} };
    const dash = new DashSystem(() => 2);
    expect(dash.update(0.016, true, false, p)).toBe(false); // not allowed in courses
    expect(dash.update(0.016, true, true, p)).toBe(true);
    for (let i = 0; i < 30; i++) dash.update(0.016, false, true, p);
    expect(boost).toBe(1);
    expect(dash.update(0.016, true, true, p)).toBe(true);
    expect(dash.update(0.016, true, true, p)).toBe(false); // empty
    for (let t = 0; t < 16; t += 0.1) dash.update(0.1, false, true, p);
    expect(dash.ready()).toBe(1);
  });
});

describe('V4 D4 Heat on security', () => {
  const c = COURSES[0]!;
  it('timed doors cycle but never shut on a player in the doorway; decoy cages force lockdown', () => {
    const d = buildSecurityDef(c);
    const sec = new SecurityDirector([d]);
    sec.doorCycle = { openSec: 20, closedSec: 10 };
    const away = { x: 0, y: 0, z: 0, insideCourseId: null, hidden: false, carrying: () => false };
    for (let t = 0; t < 21; t += 0.1) sec.update(0.1, away);
    expect(sec.doorOpen(c.id)).toBe(false);
    for (let t = 0; t < 10; t += 0.1) sec.update(0.1, away);
    expect(sec.doorOpen(c.id)).toBe(true);
    const inDoor = { ...away, x: (d.door.minX + d.door.maxX) / 2, z: (d.door.minZ + d.door.maxZ) / 2 };
    for (let t = 0; t < 21; t += 0.1) sec.update(0.1, inDoor);
    expect(sec.doorOpen(c.id)).toBe(true);
    const sec2 = new SecurityDirector([buildSecurityDef(c)]);
    sec2.decoyChance = 1;
    expect(sec2.onCrack(c.id, () => 0)).toBe(3);
  });
});
