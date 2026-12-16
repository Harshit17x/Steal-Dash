/**
 * V4 D1 — Endless Vault-House (contract K3).
 *
 * The house is the player's *permanent* progression layer: it survives rebirth
 * (pads, plot stages and pedestal contents are the per-run layer). It grows
 * upward in floors, each floor has 4 rooms, each room 5 material tiers
 * (wood → brick → marble → gold → neon). After floor 5 come endless Wings.
 *
 * Rules (research: tycoon "every upgrade improves earning or defense",
 * rebirth-gated floors, short/mid/long goals):
 *  - every tier has an effect (unit-tested);
 *  - 2 rooms per floor earn, 2 defend;
 *  - higher floors are gated by rebirths and need every room of the floor
 *    below at tier ≥ 1.
 *
 * Mesh naming for AG-3: `build_group_v4_base_f<floor>_r<room>_t<tier>`.
 */

export type RoomRole = 'earn' | 'defend';
/** income: +% to all cash/sec · deposit: instant cash = N s of the placed relic's income · lock: base-lock seconds after a deposit · resist: % chance a rival raid is repelled. */
export type RoomEffectKind = 'income' | 'deposit' | 'lock' | 'resist';

export interface RoomDef {
  /** 0..3 inside its floor. */
  index: number;
  name: string;
  role: RoomRole;
  effect: RoomEffectKind;
}

export interface FloorDef {
  /** 1-based. Floors 6+ are Wings. */
  id: number;
  name: string;
  rebirthReq: number;
  /** Cost of tier 1 in room 0. */
  baseCost: number;
  rooms: readonly RoomDef[];
  isWing: boolean;
}

export const MAX_TIER = 5;
export const TIER_NAMES = ['Wood', 'Brick', 'Marble', 'Gold', 'Neon'] as const;
export const ROOMS_PER_FLOOR = 4;
/** Cost growth per tier and per room (room 0 is cheapest). */
export const TIER_COST_GROWTH = 1.55;
export const ROOM_COST_GROWTH = 1.18;
/** Wings: each new wing costs this much more than the previous one. */
export const WING_COST_GROWTH = 1.45;
/** Cap on the base-lock duration: 30 s + 5 s per rebirth, max 60 s. */
export const LOCK_CAP_BASE = 30;
export const LOCK_CAP_PER_REBIRTH = 5;
export const LOCK_CAP_MAX = 60;
export const RESIST_CAP = 0.75;
/** Every five vault levels add five percentage points to the income multiplier. */
export const MILESTONE_EVERY = 5;
export const MILESTONE_INCOME = 0.05;

interface FloorSeed {
  name: string;
  rebirthReq: number;
  baseCost: number;
  rooms: [string, string, string, string];
}

/**
 * Room order is always [income, deposit, lock, resist] so the per-floor effect
 * table below lines up. Costs tuned with EconomySim (tests/v4BaseTiers.test.ts).
 */
const FLOOR_SEEDS: readonly FloorSeed[] = [
  { name: 'Ground Vault', rebirthReq: 0, baseCost: 12_000, rooms: ['Display Hall', 'Treasury', 'Front Door', 'Guard Post'] },
  { name: 'Upper Deck', rebirthReq: 0, baseCost: 80_000, rooms: ['Gallery Wing', 'Counting Room', 'Laser Hallway', 'Kennel'] },
  { name: 'Grand Gallery', rebirthReq: 1, baseCost: 260_000, rooms: ['Grand Gallery', 'Gold Exchange', 'Vault Lock', 'Watch Tower'] },
  { name: 'Vault Loft', rebirthReq: 2, baseCost: 3_200_000, rooms: ['Trophy Loft', 'Diamond Bank', 'Laser Grid', 'Drone Bay'] },
  { name: 'Rooftop Strongroom', rebirthReq: 3, baseCost: 40_000_000, rooms: ['Sky Showcase', 'Crown Treasury', 'Titan Door', 'Sentry Roof'] },
];
export const WING_REBIRTH_REQ = 4;
const ROOM_EFFECTS: readonly RoomEffectKind[] = ['income', 'deposit', 'lock', 'resist'];

/** Per-tier effect size by floor (index 0 = F1 … 4 = F5, 5 = every Wing). */
const EFFECT_PER_TIER: Record<RoomEffectKind, readonly number[]> = {
  income: [0.03, 0.04, 0.06, 0.08, 0.1, 0.15],
  deposit: [6, 8, 10, 12, 15, 15],
  lock: [2, 2, 2, 2, 2, 1],
  resist: [0.03, 0.03, 0.03, 0.03, 0.03, 0.02],
};

export function floorDef(id: number): FloorDef {
  if (id < 1) throw new Error(`floor ${id}`);
  if (id <= FLOOR_SEEDS.length) {
    const s = FLOOR_SEEDS[id - 1]!;
    return {
      id,
      name: s.name,
      rebirthReq: s.rebirthReq,
      baseCost: s.baseCost,
      isWing: false,
      rooms: s.rooms.map((name, index) => ({ index, name, role: index < 2 ? 'earn' : 'defend', effect: ROOM_EFFECTS[index]! })),
    };
  }
  const w = id - FLOOR_SEEDS.length; // 1, 2, 3 …
  const last = FLOOR_SEEDS[FLOOR_SEEDS.length - 1]!;
  return {
    id,
    name: `Wing ${w}`,
    rebirthReq: WING_REBIRTH_REQ,
    baseCost: Math.round(last.baseCost * WING_COST_GROWTH ** w),
    isWing: true,
    rooms: ['Showcase', 'Exchange', 'Shutters', 'Patrol'].map((n, index) => ({
      index,
      name: `Wing ${w} ${n}`,
      role: index < 2 ? 'earn' : 'defend',
      effect: ROOM_EFFECTS[index]!,
    })),
  };
}

export const NAMED_FLOORS = FLOOR_SEEDS.length;

/** Cost of buying `tier` (1..5) of `room` on `floor`. */
export function roomTierCost(floor: number, room: number, tier: number): number {
  const f = floorDef(floor);
  return Math.round(f.baseCost * TIER_COST_GROWTH ** (tier - 1) * ROOM_COST_GROWTH ** room);
}

/** Effect added by one tier of this room. */
export function roomTierEffect(floor: number, room: number): { kind: RoomEffectKind; amount: number } {
  const kind = ROOM_EFFECTS[room]!;
  const table = EFFECT_PER_TIER[kind];
  return { kind, amount: table[Math.min(floor, table.length) - 1]! };
}

export const roomKey = (floor: number, room: number): string => `f${floor}_r${room}`;

export function meshName(floor: number, room: number, tier: number): string {
  return `build_group_v4_base_f${floor}_r${room}_t${tier}`;
}

// ---------------------------------------------------------------- state helpers

/** Persistent house state: room key → owned tier (0..5). */
export type HouseTiers = Readonly<Record<string, number>>;

export function tierOf(h: HouseTiers, floor: number, room: number): number {
  return h[roomKey(floor, room)] ?? 0;
}

export function floorComplete(h: HouseTiers, floor: number, minTier = 1): boolean {
  for (let r = 0; r < ROOMS_PER_FLOOR; r++) if (tierOf(h, floor, r) < minTier) return false;
  return true;
}

export function isFloorUnlocked(h: HouseTiers, floor: number, rebirths: number): boolean {
  const f = floorDef(floor);
  if (rebirths < f.rebirthReq) return false;
  return floor === 1 || floorComplete(h, floor - 1, 1);
}

/** Highest floor with at least one purchased room. */
export function topFloor(h: HouseTiers): number {
  let top = 0;
  for (const k of Object.keys(h)) {
    const m = /^f(\d+)_r\d+$/.exec(k);
    if (m && (h[k] ?? 0) > 0) top = Math.max(top, Number(m[1]));
  }
  return top;
}

export function vaultLevel(h: HouseTiers): number {
  let n = 0;
  for (const v of Object.values(h)) n += v;
  return n;
}

export interface HousePurchase {
  floor: number;
  room: number;
  /** Tier being bought (1..5). */
  tier: number;
  cost: number;
  name: string;
  role: RoomRole;
  effect: RoomEffectKind;
  amount: number;
}

/** Every purchase available right now (one per room: its next tier). */
export function availablePurchases(h: HouseTiers, rebirths: number): HousePurchase[] {
  const out: HousePurchase[] = [];
  const maxFloor = Math.max(1, topFloor(h) + 1);
  for (let f = 1; f <= maxFloor; f++) {
    if (!isFloorUnlocked(h, f, rebirths)) break;
    const def = floorDef(f);
    for (const room of def.rooms) {
      const cur = tierOf(h, f, room.index);
      if (cur >= MAX_TIER) continue;
      const e = roomTierEffect(f, room.index);
      out.push({ floor: f, room: room.index, tier: cur + 1, cost: roomTierCost(f, room.index, cur + 1), name: room.name, role: room.role, effect: e.kind, amount: e.amount });
    }
  }
  return out;
}

/** The next floor the player can't open yet, with the reason (for goals/UI). */
export function nextLockedFloor(h: HouseTiers, rebirths: number): { floor: number; name: string; needRebirth: number | null; needRoomsBelow: boolean } | null {
  for (let f = 1; f <= topFloor(h) + 2; f++) {
    if (isFloorUnlocked(h, f, rebirths)) continue;
    const def = floorDef(f);
    return {
      floor: f,
      name: def.name,
      needRebirth: rebirths < def.rebirthReq ? def.rebirthReq : null,
      needRoomsBelow: f > 1 && !floorComplete(h, f - 1, 1),
    };
  }
  return null;
}

export interface HouseBonuses {
  /** Multiplier on cash/sec (≥ 1). */
  incomeMult: number;
  /** Seconds of a relic's income paid instantly when it is placed. */
  depositSec: number;
  /** Base-lock seconds after a deposit (capped by rebirths). */
  lockSec: number;
  /** Chance (0..RESIST_CAP) that a rival raid is repelled. */
  resist: number;
  vaultLevel: number;
  milestones: number;
}

export function houseBonuses(h: HouseTiers, rebirths: number): HouseBonuses {
  let income = 0;
  let deposit = 0;
  let lock = 0;
  let resist = 0;
  for (const [k, tier] of Object.entries(h)) {
    const m = /^f(\d+)_r(\d+)$/.exec(k);
    if (!m || tier <= 0) continue;
    const e = roomTierEffect(Number(m[1]), Number(m[2]));
    const total = e.amount * Math.min(MAX_TIER, tier);
    if (e.kind === 'income') income += total;
    else if (e.kind === 'deposit') deposit += total;
    else if (e.kind === 'lock') lock += total;
    else resist += total;
  }
  const lvl = vaultLevel(h);
  const milestones = Math.floor(lvl / MILESTONE_EVERY);
  const lockCap = Math.min(LOCK_CAP_MAX, LOCK_CAP_BASE + LOCK_CAP_PER_REBIRTH * rebirths);
  return {
    incomeMult: 1 + income + milestones * MILESTONE_INCOME,
    depositSec: deposit,
    lockSec: Math.min(lockCap, lock),
    resist: Math.min(RESIST_CAP, resist),
    vaultLevel: lvl,
    milestones,
  };
}
