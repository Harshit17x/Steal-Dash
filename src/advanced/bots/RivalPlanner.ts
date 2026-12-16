/**
 * C2 — NavGrid rival thieves.
 *
 * Gives the lobby bots (LobbyBotManager) real routes and real choices:
 *  - `pickTarget` scores the active relic slots a bot is willing to raid by
 *    expected value ÷ risk (guard leashes, Warden zone, distance), with a little
 *    per-bot noise so bots don't all queue at the same relic.
 *  - `nextPoint` follows a cached NavGrid path to any goal (relic, home, a raid
 *    target), re-planning when the goal moves, the bot leaves the route, or every
 *    few seconds. Paths carry extra cost around guard posts so bots skirt them
 *    when there's another way.
 *
 * Bots never consume the player's relic slots; this only changes where they walk.
 */
import type { NavGrid, NavPoint } from '../guide/NavGrid';

export interface RivalSlot {
  zone: 1 | 2 | 3;
  x: number;
  y: number;
  z: number;
  active: boolean;
  /** 0 = common … 5 = mythic. */
  rarityRank: number;
}

export interface RivalPlannerOptions {
  getSlots: () => readonly RivalSlot[];
  /** Guard posts with their leash radius. */
  getGuards?: () => readonly { x: number; z: number; r: number }[];
  seed?: number;
}

interface BotPath {
  points: NavPoint[];
  i: number;
  goalX: number;
  goalZ: number;
  revision: number;
  reached: boolean;
  age: number;
}

const REPATH_SEC = 4;
const MAX_EXPAND = 24000;

export class RivalPlanner {
  private paths = new Map<number, BotPath>();
  private rand: () => number;
  /** Search budget used in the last frame (tests / perf). */
  searches = 0;

  constructor(private nav: NavGrid, private opts: RivalPlannerOptions) {
    let s = (opts.seed ?? 4242) >>> 0;
    this.rand = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Risk of raiding a slot: guards whose leash covers it, the Warden's zone, travel. */
  riskOf(slot: RivalSlot, from: { x: number; z: number }): number {
    let risk = 1 + Math.hypot(slot.x - from.x, slot.z - from.z) / 60;
    for (const g of this.opts.getGuards?.() ?? []) {
      if (Math.hypot(slot.x - g.x, slot.z - g.z) <= g.r) risk += 2.5;
    }
    if (slot.zone === 3) risk += 1;
    return risk;
  }

  valueOf(slot: RivalSlot): number {
    return 2 ** slot.rarityRank;
  }

  /** Best relic for a bot that raids zones ≤ maxZone, or null if none is active. */
  pickTarget(maxZone: 1 | 2 | 3, from: { x: number; z: number }): RivalSlot | null {
    let best: RivalSlot | null = null;
    let bestScore = -Infinity;
    for (const s of this.opts.getSlots()) {
      if (!s.active || s.zone > maxZone) continue;
      const ground = this.nav.heightAt(s.x, s.z);
      if (ground === null || Math.abs(ground - s.y) > 1.5) continue;
      let competitors = 0;
      for (const route of this.paths.values()) {
        if (Math.hypot(route.goalX - s.x, route.goalZ - s.z) < 1) competitors++;
      }
      const score = (this.valueOf(s) / this.riskOf(s, from)) * (0.8 + this.rand() * 0.4) / (1 + competitors * 2);
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  /** Where bot `id` should steer next on its way to `goal`. */
  nextPoint(id: number, from: { x: number; y: number; z: number }, goal: { x: number; y: number; z: number }, dt: number): NavPoint {
    let p = this.paths.get(id);
    const goalMoved = !p || Math.hypot(goal.x - p.goalX, goal.z - p.goalZ) > 1.5;
    if (p) p.age += dt;
    if (!p || goalMoved || p.revision !== this.nav.revision || p.age > REPATH_SEC || this.offRoute(p, from)) {
      p = this.plan(from, goal, p?.age === undefined ? 0 : this.rand() * 1.5);
      this.paths.set(id, p);
    }
    while (p.i < p.points.length - 1 && Math.hypot(p.points[p.i]!.x - from.x, p.points[p.i]!.z - from.z) < 0.3) p.i++; // tight: early switching cuts corners through walls
    return p.points[p.i] ?? from;
  }

  isStranded(id: number): boolean {
    return this.paths.get(id)?.reached === false;
  }

  /** Surface height for keeping bots glued to floors / bridges. */
  heightAt(x: number, z: number): number | null {
    return this.nav.heightAt(x, z);
  }

  forget(id: number): void {
    this.paths.delete(id);
  }

  private plan(from: { x: number; y: number; z: number }, goal: { x: number; y: number; z: number }, age0: number): BotPath {
    this.searches++;
    const guards = (this.opts.getGuards?.() ?? []).map((g) => ({ x: g.x, z: g.z, r: g.r * 0.7, cost: 5 }));
    const res = this.nav.withTempAvoid(guards, () => this.nav.findPath(from.x, from.y, from.z, goal.x, goal.y, goal.z, MAX_EXPAND));
    // Never append a straight line across water or a locked gate to a partial route.
    const points = res.points;
    const last = points.at(-1);
    const reached = !!last && res.reached && Math.hypot(last.x - goal.x, last.z - goal.z) <= 1.25;
    if (reached && last && Math.hypot(last.x - goal.x, last.z - goal.z) > 0.4) {
      points.push({ x: goal.x, y: last.y, z: goal.z });
    }
    // Skip the start-cell centre on replans to avoid a visible backwards step.
    return { points, reached, revision: this.nav.revision, i: points.length > 1 ? 1 : 0,
      goalX: goal.x, goalZ: goal.z, age: age0 };
  }

  private offRoute(p: BotPath, from: { x: number; z: number }): boolean {
    const wp = p.points[p.i];
    if (!wp) return true;
    const prev = p.points[Math.max(0, p.i - 1)]!;
    // Distance to the current segment.
    const ax = prev.x, az = prev.z, bx = wp.x, bz = wp.z;
    const vx = bx - ax, vz = bz - az;
    const L = vx * vx + vz * vz;
    const t = L > 1e-6 ? Math.max(0, Math.min(1, ((from.x - ax) * vx + (from.z - az) * vz) / L)) : 0;
    return Math.hypot(from.x - (ax + vx * t), from.z - (az + vz * t)) > 4;
  }
}
