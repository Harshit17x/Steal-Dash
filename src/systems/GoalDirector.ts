/**
 * V4 D1 GoalDirector: always show the player three things to save for.
 *
 *   short — the cheapest thing you can buy next (pad, plot expansion or house room)
 *   mid   — finish the current house floor (unlocks the next one)
 *   long  — the next rebirth (names the floor it unlocks when one is gated)
 *
 * Pure: give it a snapshot, get goals back. main.ts maps them onto
 * HudController.setGoalStack (AG-2 skin) and the guide target.
 */
import {
  availablePurchases,
  floorComplete,
  floorDef,
  isFloorUnlocked,
  nextLockedFloor,
  roomTierCost,
  ROOMS_PER_FLOOR,
  tierOf,
  topFloor,
  type HouseTiers,
} from '../data/baseTierConfig';
import { PLOT_EXPANSIONS, TYCOON_PADS, getNextRebirthCost, isPadAvailable } from '../data/tycoonConfig';

export type GoalTier = 'short' | 'mid' | 'long';

export type GoalTarget =
  | { kind: 'pad'; padId: string }
  | { kind: 'house'; floor: number; room: number }
  | { kind: 'floor'; floor: number }
  | { kind: 'rebirth' };

export interface Goal {
  id: string;
  tier: GoalTier;
  label: string;
  cost: number;
  /** cash / cost, clamped 0..1. */
  progress: number;
  affordable: boolean;
  target: GoalTarget;
}

export interface GoalSnapshot {
  cash: number;
  rebirths: number;
  house: HouseTiers;
  unlockedPads: readonly string[];
  plotStage: number;
}

const goal = (tier: GoalTier, id: string, label: string, cost: number, cash: number, target: GoalTarget): Goal => ({
  id,
  tier,
  label,
  cost,
  progress: cost <= 0 ? 1 : Math.max(0, Math.min(1, cash / cost)),
  affordable: cash >= cost,
  target,
});

/** Cheapest next purchase of any kind. */
function shortGoal(s: GoalSnapshot): Goal | null {
  let best: { cost: number; label: string; id: string; target: GoalTarget } | null = null;
  const consider = (cost: number, label: string, id: string, target: GoalTarget) => {
    if (!best || cost < best.cost) best = { cost, label, id, target };
  };
  for (const pad of TYCOON_PADS) {
    if (isPadAvailable(pad.id, s.unlockedPads)) consider(pad.cost, pad.label, `pad:${pad.id}`, { kind: 'pad', padId: pad.id });
  }
  const plot = PLOT_EXPANSIONS.find((p) => p.stage === s.plotStage + 1);
  if (plot) consider(plot.cost, plot.label, `pad:${plot.padId}`, { kind: 'pad', padId: plot.padId });
  for (const p of availablePurchases(s.house, s.rebirths)) {
    consider(p.cost, p.tier === 1 ? `Build ${p.name}` : `${p.name} → T${p.tier}`, `house:${p.floor}:${p.room}`, { kind: 'house', floor: p.floor, room: p.room });
  }
  if (!best) return null;
  const b = best as { cost: number; label: string; id: string; target: GoalTarget };
  return goal('short', b.id, b.label, b.cost, s.cash, b.target);
}

/** Lowest unlocked floor that still has unbuilt rooms: cost of the missing T1 rooms. */
function midGoal(s: GoalSnapshot): Goal | null {
  const maxF = Math.max(1, topFloor(s.house) + 1);
  for (let f = 1; f <= maxF; f++) {
    if (!isFloorUnlocked(s.house, f, s.rebirths)) break;
    if (floorComplete(s.house, f, 1)) continue;
    let cost = 0;
    for (let r = 0; r < ROOMS_PER_FLOOR; r++) if (tierOf(s.house, f, r) === 0) cost += roomTierCost(f, r, 1);
    const built = Array.from({ length: ROOMS_PER_FLOOR }, (_, r) => tierOf(s.house, f, r) > 0).filter(Boolean).length;
    return goal('mid', `floor:${f}`, `Build ${floorDef(f).name} (${built}/${ROOMS_PER_FLOOR})`, cost, s.cash, { kind: 'floor', floor: f });
  }
  // Every open floor is built: push the cheapest tier upgrade instead.
  const up = availablePurchases(s.house, s.rebirths).filter((p) => p.tier > 1).sort((a, b) => a.cost - b.cost)[0];
  if (up) return goal('mid', `house:${up.floor}:${up.room}`, `${up.name} → T${up.tier}`, up.cost, s.cash, { kind: 'house', floor: up.floor, room: up.room });
  return null;
}

function longGoal(s: GoalSnapshot): Goal {
  const cost = getNextRebirthCost(s.rebirths);
  const locked = nextLockedFloor(s.house, s.rebirths);
  const unlock = locked && locked.needRebirth === s.rebirths + 1 ? ` → unlock ${locked.name}` : '';
  return goal('long', 'rebirth', `Rebirth ${s.rebirths + 1}${unlock}`, cost, s.cash, { kind: 'rebirth' });
}

export function computeGoals(s: GoalSnapshot): Goal[] {
  const out: Goal[] = [];
  const sg = shortGoal(s);
  const mg = midGoal(s);
  if (sg) out.push(sg);
  if (mg && mg.id !== sg?.id) out.push(mg);
  out.push(longGoal(s));
  return out;
}
