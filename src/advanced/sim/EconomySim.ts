/**
 * C4 — headless economy simulator ("average player").
 *
 * Uses the game's real config and formulas (relic values, mutation odds,
 * pad costs/prerequisites, rebirth cost/multiplier, carry slowdown) so a config
 * change that creates dead time or a too-fast/too-slow curve fails the tests.
 *
 * Player policy:
 *  - buys the cheapest available pad as soon as it is affordable;
 *  - rebirths once it can afford it and the next pad costs more than a rebirth;
 *    while saving for that rebirth it only makes small (≤ 25 % of it) buys;
 *  - V4: also buys Vault-House room tiers (cheapest first; they persist);
 *  - each trip picks the zone with the best expected income gain per second,
 *    discounted by catch risk; sees a few relics there and steals the best;
 *  - walks out at full speed, back at carry speed; can be caught (relic lost).
 */
import { MUTATIONS, RELICS, getEffectiveCashPerSec, type MutationType, type RelicConfig } from '../../data/lootConfig';
import {
  TYCOON_PADS,
  getCarryUpgradeFromPads,
  getNextRebirthCost,
  getRebirthMultiplier,
  getUnlockedPedestalIndices,
  isPadAvailable,
} from '../../data/tycoonConfig';
import { getRealSpeedMultiplier, getSpeedUpgradeCost, MAX_SPEED_LEVEL } from '../../data/speedConfig';
import { canEnterZone } from '../../data/zoneAccessConfig';
import { HOLD_TIME_BY_RARITY } from '../interact/Interactions';
import { availablePurchases, houseBonuses, roomKey, type HouseTiers } from '../../data/baseTierConfig';

export type Zone = 1 | 2 | 3;

export interface SimParams {
  /** One-way walking distance home → relic area, metres (measured on the NavGrid). */
  tripMeters: Record<Zone, number>;
  /** Probability a trip ends in a catch (relic lost + respawn delay). */
  catchChance: Record<Zone, number>;
  baseSpeed: number;
  /** Time looking for / choosing a relic + placing it, seconds. */
  overheadSec: number;
  respawnPenaltySec: number;
  /** Relics visible to choose from per trip. */
  choices: number;
  /** How long an income gain is "worth" when choosing a zone (s). */
  valueHorizonSec: number;
  durationSec: number;
  seed: number;
  /** Zone access rule. Default: the shipped gates in data/zoneAccessConfig. */
  canEnter?: (zone: Zone, state: { pads: readonly string[]; rebirths: number; speedLevel: number }) => boolean;
  /** Balance-experiment overrides (default: shipped config). */
  rebirthCost?: (rebirths: number) => number;
  padCost?: (padId: string, shippedCost: number) => number;
  speedCost?: (level: number) => number;
  /** Whether the player buys Shoe Shop speed levels. */
  buySpeed?: boolean;
  /** V4 D1: whether the player buys Vault-House room tiers (persist through rebirth). */
  buyHouse?: boolean;
  /** While saving for a rebirth, the biggest buy allowed as a fraction of its cost. */
  saveSpendFrac?: number;
}

export const DEFAULT_SIM: SimParams = {
  // Measured on the V2 hub-and-spokes map (median path from home, 2026-12-05).
  tripMeters: { 1: 82, 2: 114, 3: 202 },
  catchChance: { 1: 0.04, 2: 0.15, 3: 0.3 },
  baseSpeed: 6.0,
  overheadSec: 4,
  respawnPenaltySec: 4,
  choices: 3,
  valueHorizonSec: 150,
  durationSec: 120 * 60,
  seed: 1,
};

export interface SimEvent {
  t: number;
  kind: 'pad' | 'rebirth' | 'trip' | 'house';
  id: string;
  zone?: Zone;
  cash: number;
  cps: number;
}

export interface SimResult {
  firstPadAt: number | null;
  firstZone2TripAt: number | null;
  firstZone3TripAt: number | null;
  firstRebirthAt: number | null;
  /** Longest stretch (before the first rebirth) between two purchases. */
  maxUpgradeGapSec: number;
  allPedestalsAt: number | null;
  events: SimEvent[];
  finalCps: number;
  /** Times (s) of every rebirth. */
  rebirthTimes: number[];
  /** Times (s) of every purchase of any kind (pads, speed, house, rebirth). */
  purchaseTimes: number[];
  /** Final Vault Level (house tiers owned). */
  vaultLevel: number;
  house: Record<string, number>;
}

/** Longest stretch without any purchase inside [from, to) seconds of a run. */
export function maxGapBetween(r: SimResult, from: number, to: number): number {
  let prev = from;
  let gap = 0;
  for (const t of r.purchaseTimes) {
    if (t < from) continue;
    gap = Math.max(gap, Math.min(t, to) - prev);
    if (t >= to) return gap;
    prev = t;
  }
  return Math.max(gap, to - prev);
}

interface Placed {
  relicId: string;
  mutation: MutationType;
  rate: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MUT_LIST = Object.values(MUTATIONS);
const MUT_TOTAL = MUT_LIST.reduce((s, m) => s + m.oddsWeight, 0);
const MUT_EV = MUT_LIST.reduce((s, m) => s + (m.oddsWeight / MUT_TOTAL) * m.multiplier, 0);

function zoneRelics(zone: Zone): { relic: RelicConfig; w: number }[] {
  return RELICS.filter((r) => r.zones.includes(zone)).map((relic) => ({ relic, w: relic.zoneWeights[zone] ?? 0 }));
}
const ZONE_RELICS: Record<Zone, { relic: RelicConfig; w: number }[]> = { 1: zoneRelics(1), 2: zoneRelics(2), 3: zoneRelics(3) };

function rollRelic(zone: Zone, rnd: () => number): { relic: RelicConfig; mutation: MutationType } {
  const list = ZONE_RELICS[zone];
  const total = list.reduce((s, x) => s + x.w, 0);
  let r = rnd() * total;
  let relic = list[0]!.relic;
  for (const x of list) {
    r -= x.w;
    if (r <= 0) {
      relic = x.relic;
      break;
    }
  }
  let m = rnd() * MUT_TOTAL;
  let mutation: MutationType = 'normal';
  for (const mu of MUT_LIST) {
    m -= mu.oddsWeight;
    if (m <= 0) {
      mutation = mu.id;
      break;
    }
  }
  return { relic, mutation };
}

/** Carry slowdown — mirrors PlayerController.computeEffectiveSpeed (kept dependency-free). */
function carrySpeed(base: number, weight: number, carryUpgrade: number): number {
  return base * Math.max(0.45, 1 - weight * (1 - carryUpgrade));
}

export function runEconomySim(over: Partial<SimParams> = {}): SimResult {
  const p: SimParams = { ...DEFAULT_SIM, ...over, tripMeters: { ...DEFAULT_SIM.tripMeters, ...over.tripMeters }, catchChance: { ...DEFAULT_SIM.catchChance, ...over.catchChance } };
  const rnd = mulberry32(p.seed);
  let t = 0;
  let cash = 0;
  let rebirths = 0;
  let speedLevel = 0;
  let pads: string[] = [];
  let placed: Placed[] = [];
  const events: SimEvent[] = [];
  const res: SimResult = {
    firstPadAt: null, firstZone2TripAt: null, firstZone3TripAt: null, firstRebirthAt: null,
    maxUpgradeGapSec: 0, allPedestalsAt: null, events, finalCps: 0,
    rebirthTimes: [], purchaseTimes: [], vaultLevel: 0, house: {},
  };
  const house: Record<string, number> = {};
  const hb = () => houseBonuses(house as HouseTiers, rebirths);
  let lastPurchase = 0;
  let tutorialDone = false;

  const cps = () => placed.reduce((s, x) => s + x.rate, 0) * getRebirthMultiplier(rebirths) * (p.buyHouse === false ? 1 : hb().incomeMult);
  const slots = () => getUnlockedPedestalIndices(pads).size;
  const advance = (dt: number) => {
    cash += cps() * dt;
    t += dt;
  };

  const padCost = (id: string, c: number) => (p.padCost ? p.padCost(id, c) : c);
  const speedCost = (lv: number) => (p.speedCost ? p.speedCost(lv) : getSpeedUpgradeCost(lv));
  const speedMult = () => getRealSpeedMultiplier(speedLevel);
  const canEnter = (z: Zone) =>
    p.canEnter ? p.canEnter(z, { pads, rebirths, speedLevel }) : canEnterZone(z, { unlockedPads: pads, rebirths, speedLevel });

  const shop = () => {
    for (;;) {
      const nextPad = TYCOON_PADS.filter((x) => isPadAvailable(x.id, pads))
        .map((x) => ({ id: x.id, cost: padCost(x.id, x.cost) }))
        .sort((a, b) => a.cost - b.cost)[0];
      const nextSpeed =
        p.buySpeed !== false && speedLevel < MAX_SPEED_LEVEL ? { id: `speed_${speedLevel + 1}`, cost: speedCost(speedLevel) } : undefined;
      const nextHouse =
        p.buyHouse === false
          ? undefined
          : availablePurchases(house as HouseTiers, rebirths)
              .map((h) => ({ id: `house_${roomKey(h.floor, h.room)}`, cost: h.cost }))
              .sort((a, b) => a.cost - b.cost)[0];
      const next = [nextPad, nextSpeed, nextHouse].filter((x): x is { id: string; cost: number } => !!x).sort((a, b) => a.cost - b.cost)[0];
      const rebirthCost = (p.rebirthCost ?? getNextRebirthCost)(rebirths);
      const padsLeft = nextPad !== undefined;
      if (cash >= rebirthCost && (!padsLeft || nextPad!.cost > rebirthCost)) {
        cash = 0;
        pads = [];
        placed = [];
        rebirths++;
        res.rebirthTimes.push(t);
        res.purchaseTimes.push(t);
        events.push({ t, kind: 'rebirth', id: `rebirth_${rebirths}`, cash, cps: cps() });
        if (res.firstRebirthAt === null) {
          res.firstRebirthAt = t;
          res.maxUpgradeGapSec = Math.max(res.maxUpgradeGapSec, t - lastPurchase);
        }
        lastPurchase = t;
        continue;
      }
      if (!next || cash < next.cost) return;
      // Saving for rebirth (pads done or the next pad costs more than rebirthing):
      // only small "fun" buys, like a real player would.
      const saving = !padsLeft || nextPad!.cost > rebirthCost;
      if (saving && next.cost > (p.saveSpendFrac ?? 0.25) * rebirthCost) return;
      cash -= next.cost;
      res.purchaseTimes.push(t);
      if (next.id.startsWith('house_')) {
        const k = next.id.slice(6);
        house[k] = (house[k] ?? 0) + 1;
        events.push({ t, kind: 'house', id: next.id, cash, cps: cps() });
        continue;
      }
      if (next.id.startsWith('speed_')) speedLevel++;
      else pads.push(next.id);
      events.push({ t, kind: 'pad', id: next.id, cash, cps: cps() });
      if (res.firstPadAt === null) res.firstPadAt = t;
      if (res.firstRebirthAt === null) res.maxUpgradeGapSec = Math.max(res.maxUpgradeGapSec, t - lastPurchase);
      lastPurchase = t;
      if (res.allPedestalsAt === null && slots() >= 8) res.allPedestalsAt = t;
    }
  };

  /** Expected value of stealing one relic from `zone`, given current pedestals. */
  const zoneScore = (zone: Zone): number => {
    const carry = getCarryUpgradeFromPads(pads);
    const list = ZONE_RELICS[zone];
    const total = list.reduce((s, x) => s + x.w, 0);
    const minRate = placed.length < slots() ? 0 : Math.min(...placed.map((x) => x.rate));
    const free = placed.length < slots();
    let gain = 0;
    let time = 0;
    for (const { relic, w } of list) {
      const v = relic.baseCashPerSec * MUT_EV;
      const g = free ? v : Math.max(0, v - minRate);
      const instant = !free && v > minRate ? minRate * 10 : 0;
      gain += (w / total) * (g * p.valueHorizonSec + instant);
      time += (w / total) * (p.tripMeters[zone] / carrySpeed(p.baseSpeed * speedMult(), relic.weight, carry));
    }
    const trip = p.tripMeters[zone] / (p.baseSpeed * speedMult()) + time + p.overheadSec;
    const risk = p.catchChance[zone];
    return (gain * (1 - risk) * getRebirthMultiplier(rebirths)) / (trip + risk * p.respawnPenaltySec);
  };

  while (t < p.durationSec) {
    shop();
    let zone: Zone;
    if (!tutorialDone) {
      zone = 1; // tutorial: the glowing Gold Bar in Zone 1
    } else {
      const open = ([1, 2, 3] as Zone[]).filter((z) => canEnter(z));
      zone = open.reduce((best, z) => (zoneScore(z) > zoneScore(best) ? z : best), 1 as Zone);
    }
    if (zone === 2 && res.firstZone2TripAt === null) res.firstZone2TripAt = t;
    if (zone === 3 && res.firstZone3TripAt === null) res.firstZone3TripAt = t;

    // Choose the best of a few visible relics.
    let pick = tutorialDone ? rollRelic(zone, rnd) : { relic: RELICS.find((r) => r.id === 'gold_bar')!, mutation: 'normal' as MutationType };
    if (tutorialDone) {
      for (let i = 1; i < p.choices; i++) {
        const c = rollRelic(zone, rnd);
        if (getEffectiveCashPerSec(c.relic.id, c.mutation) > getEffectiveCashPerSec(pick.relic.id, pick.mutation)) pick = c;
      }
    }
    const rate = getEffectiveCashPerSec(pick.relic.id, pick.mutation);
    const carry = getCarryUpgradeFromPads(pads);
    const out = p.tripMeters[zone] / (p.baseSpeed * speedMult());
    const back = p.tripMeters[zone] / carrySpeed(p.baseSpeed * speedMult(), pick.relic.weight, carry);
    const hold = HOLD_TIME_BY_RARITY[pick.relic.rarity];
    const caught = tutorialDone && rnd() < p.catchChance[zone];
    events.push({ t, kind: 'trip', id: pick.relic.id, zone, cash, cps: cps() });

    if (caught) {
      // Caught somewhere on the way back on average.
      advance(out + hold + back * 0.5 + p.respawnPenaltySec + p.overheadSec * 0.5);
      continue;
    }
    advance(out + hold + back + p.overheadSec);
    const wasTutorial = !tutorialDone;
    tutorialDone = true;

    if (p.buyHouse !== false) cash += rate * getRebirthMultiplier(rebirths) * hb().depositSec;
    if (placed.length < slots()) {
      placed.push({ relicId: pick.relic.id, mutation: pick.mutation, rate });
    } else {
      let minIdx = 0;
      placed.forEach((x, i) => {
        if (x.rate < placed[minIdx]!.rate) minIdx = i;
      });
      if (rate > placed[minIdx]!.rate) {
        cash += placed[minIdx]!.rate * 10; // swap bonus (TycoonSystem.evaluatePedestalPlacement)
        placed[minIdx] = { relicId: pick.relic.id, mutation: pick.mutation, rate };
      }
    }
    if (wasTutorial) {
      // Tutorial step "Buy Pedestal #2": the player waits at home until it's affordable.
      const ped2 = TYCOON_PADS.find((x) => x.id === 'pad_ped2');
      const need = ped2 ? padCost(ped2.id, ped2.cost) - cash : 0;
      if (need > 0 && cps() > 0) advance(Math.min(45, need / cps()) + 0.5);
    }
  }
  if (res.firstRebirthAt === null) res.maxUpgradeGapSec = Math.max(res.maxUpgradeGapSec, t - lastPurchase);
  res.finalCps = cps();
  res.vaultLevel = Object.values(house).reduce((a, b) => a + b, 0);
  res.house = house;
  return res;
}

export interface SimSummary {
  runs: number;
  firstPadAt: number;
  firstZone2TripAt: number;
  firstZone3TripAt: number;
  firstRebirthAt: number;
  allPedestalsAt: number;
  /** 90th percentile across runs. */
  maxUpgradeGapP90: number;
}

/** Median milestones over many seeds (Infinity = never reached in the run). */
export function summarizeEconomy(runs = 40, over: Partial<SimParams> = {}): SimSummary {
  const all = Array.from({ length: runs }, (_, i) => runEconomySim({ ...over, seed: (over.seed ?? 1) * 1000 + i }));
  const med = (f: (r: SimResult) => number | null) => {
    const v = all.map((r) => f(r) ?? Infinity).sort((a, b) => a - b);
    return v[v.length >> 1]!;
  };
  const gaps = all.map((r) => r.maxUpgradeGapSec).sort((a, b) => a - b);
  return {
    runs,
    firstPadAt: med((r) => r.firstPadAt),
    firstZone2TripAt: med((r) => r.firstZone2TripAt),
    firstZone3TripAt: med((r) => r.firstZone3TripAt),
    firstRebirthAt: med((r) => r.firstRebirthAt),
    allPedestalsAt: med((r) => r.allPedestalsAt),
    maxUpgradeGapP90: gaps[Math.floor(gaps.length * 0.9)]!,
  };
}

// ---------------------------------------------------------------- V4 D4 raid-time gate

/**
 * Modelled cost of each Heat mutator on one raid (assumptions, documented in
 * md/V4_CLAUDE_PLAN.md): timed doors / sensor avoidance add waiting time;
 * sensors and drones raise the catch chance.
 */
export const HEAT_RAID_OVERHEAD_SEC = 3;
export const HEAT_RAID_CATCH_ADD = 0.02;

/**
 * Expected seconds per *successful* raid in `zone` (geometric retries: every
 * attempt costs a round trip; a catch adds the respawn penalty).
 */
export function raidSecondsPerSuccess(
  zone: Zone,
  opts: { speedMult: number; mutators: number },
  p: SimParams = DEFAULT_SIM
): number {
  const trip = (2 * p.tripMeters[zone]) / (p.baseSpeed * opts.speedMult) + p.overheadSec + opts.mutators * HEAT_RAID_OVERHEAD_SEC;
  const catchP = Math.min(0.9, p.catchChance[zone] + opts.mutators * HEAT_RAID_CATCH_ADD);
  return (trip + catchP * p.respawnPenaltySec) / (1 - catchP);
}
