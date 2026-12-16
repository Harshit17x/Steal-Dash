/**
 * C1 — Local relic guards.
 *
 * A few guards stand watch next to the relic slots in each zone. They ignore
 * players with empty hands (a "?" glance at most), but once you carry a relic
 * inside their vision cone they need a short reaction time, shout "!" and chase
 * you along the NavGrid. They give up when you leave their leash or break line
 * of sight for a few seconds, then walk back to their post. A catch knocks the
 * relic loose (same stun + drop as lasers) instead of sending you home.
 *
 * Pure game logic: no rendering here (see GuardVisuals). Deterministic for a
 * seed, so tests can soak it.
 */
import type { EventBus } from '../../core/EventBus';
import type { NavGrid, NavPoint } from '../guide/NavGrid';

export type GuardKind = 'bot' | 'dog' | 'drone';
export type GuardState = 'idle' | 'suspicious' | 'spotting' | 'chase' | 'search' | 'return' | 'distracted';
export type ZoneId = 1 | 2 | 3;

export interface GuardTier {
  /** Chase speed = player's current top speed × ratio, clamped to [min, max]. minSpeed stays below the slowest carry speed (6 × 0.45 = 2.7), so a running thief can always escape. */
  speedRatio: number;
  minSpeed: number;
  maxSpeed: number;
  walkSpeed: number;
  vision: number;
  fovDeg: number;
  /** Seconds of continuous sight before the chase starts. */
  react: number;
  /** Max distance of the player from the post before the guard gives up. */
  leash: number;
  /** Hears a carrier this close regardless of facing / walls. */
  hear: number;
  /** A steal within this distance of the post alerts the guard. */
  alertRadius: number;
  /** Seconds without sight/hearing before giving up. */
  lostSight: number;
}

export const GUARD_TIERS: Record<ZoneId, GuardTier> = {
  1: { speedRatio: 0.8, minSpeed: 2.2, maxSpeed: 5.2, walkSpeed: 1.5, vision: 10, fovDeg: 110, react: 0.8, leash: 14, hear: 2.2, alertRadius: 12, lostSight: 2.0 },
  2: { speedRatio: 0.9, minSpeed: 2.4, maxSpeed: 7.0, walkSpeed: 1.7, vision: 12, fovDeg: 100, react: 0.6, leash: 16, hear: 2.8, alertRadius: 13, lostSight: 2.5 },
  3: { speedRatio: 0.96, minSpeed: 2.6, maxSpeed: 9.0, walkSpeed: 1.9, vision: 14, fovDeg: 100, react: 0.45, leash: 20, hear: 3.2, alertRadius: 14, lostSight: 3.0 },
};

/** Guard kinds per zone (count = length). 6 guards total; instancing keeps it ≤ 4 draw calls. */
export const GUARD_KINDS: Record<ZoneId, GuardKind[]> = {
  1: ['dog'],
  2: ['bot', 'dog'],
  3: ['drone', 'bot', 'drone'],
};

/** Hub centre (LevelLoader default bounds); deeper slots are guarded first. */
export const DEFAULT_HUB = { x: 0, z: 23 };

export const CATCH_RADIUS = 1.25;
export const CATCH_COOLDOWN = 3.5;
/** No tagging in the first moments of a chase: the thief always gets a head start. */
export const CATCH_GRACE = 0.7;
/** Posts stand this far from the slot they watch. */
export const POST_OFFSET = 3.5;

export interface GuardSlot {
  zone: ZoneId;
  x: number;
  y: number;
  z: number;
}

export interface GuardPlayerView {
  x: number;
  y: number;
  z: number;
  /** A ringing vault or console calls its own zone's patrol, even without loot. */
  alarmZone?: ZoneId;
  carrying: boolean;
  wanted?: number;
  /** Not respawning / stunned / invulnerable. */
  catchable: boolean;
  /** Cloaked. */
  hidden: boolean;
  /** Current top run speed (m/s). */
  topSpeed: number;
}

export interface GuardContext {
  player: GuardPlayerView;
  /** False during title screen / tutorial: guards idle and never detect. */
  enabled: boolean;
  decoy?: { x: number; y: number; z: number } | null;
}

export interface Guard {
  readonly id: string;
  readonly zone: ZoneId;
  readonly kind: GuardKind;
  readonly tier: GuardTier;
  readonly postX: number;
  readonly postY: number;
  readonly postZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  state: GuardState;
  stateT: number;
  /** 0..1 reaction meter while spotting. */
  spot: number;
  lostT: number;
  cooldown: number;
  /** Walk-cycle phase (radians, wrapped) and amplitude for the visuals. */
  gait: number;
  gaitAmp: number;
  path: NavPoint[];
  pathI: number;
  repathT: number;
  pathGoalX: number;
  pathGoalZ: number;
  wanderT: number;
  goalX: number;
  goalZ: number;
  hasGoal: boolean;
  questionT: number;
}

export interface GuardSystemOptions {
  bus?: EventBus;
  seed?: number;
  /** Called once per catch. The guard is already on cooldown. */
  onCatch?: (guard: Guard) => void;
  kinds?: Record<ZoneId, GuardKind[]>;
  tiers?: Record<ZoneId, GuardTier>;
  hub?: { x: number; z: number };
}

const TAU = Math.PI * 2;
const MAX_CLIMB = 0.7;
const MAX_DROP = 1.1;
const ACCEL = 11;
const TURN_RATE = 9;

export class GuardSystem {
  readonly guards: Guard[] = [];
  /** Night / difficulty multiplier on vision and chase speed (C3 hook). */
  alertness = 1;
  private enabled = false;
  private rand: () => number;
  private unsub: (() => void) | null = null;

  constructor(private nav: NavGrid, slots: readonly GuardSlot[], private opts: GuardSystemOptions = {}) {
    this.rand = mulberry32(opts.seed ?? 20261205);
    const kinds = opts.kinds ?? GUARD_KINDS;
    const tiers = opts.tiers ?? GUARD_TIERS;
    for (const zone of [1, 2, 3] as const) {
      const zs = slots.filter((s) => s.zone === zone);
      if (zs.length === 0) continue;
      const list = kinds[zone];
      const posts = computePosts(zs, Math.min(list.length, zs.length), nav, tiers[zone].alertRadius, opts.hub ?? DEFAULT_HUB);
      posts.forEach((p, i) => {
        this.guards.push({
          id: `guard_z${zone}_${i}`,
          zone,
          kind: list[i]!,
          tier: tiers[zone],
          postX: p.x,
          postY: p.y,
          postZ: p.z,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: this.rand() * TAU,
          vx: 0,
          vz: 0,
          state: 'idle',
          stateT: 0,
          spot: 0,
          lostT: 0,
          cooldown: 0,
          gait: 0,
          gaitAmp: 0,
          path: [],
          pathI: 0,
          repathT: 0,
          pathGoalX: Infinity,
          pathGoalZ: Infinity,
          wanderT: 1 + this.rand() * 3,
          goalX: p.x,
          goalZ: p.z,
          hasGoal: false,
          questionT: 0,
        });
      });
    }
    if (opts.bus) {
      this.unsub = opts.bus.on('LOOT_PICKED_UP', ({ zone, position }) => this.onSteal(zone, position.x, position.z));
    }
  }

  /** A relic was stolen at (x, z): guards of that zone whose post is close turn and get ready. */
  onSteal(zone: ZoneId, x: number, z: number): void {
    if (!this.enabled) return;
    for (const g of this.guards) {
      if (g.zone !== zone || g.cooldown > 0) continue;
      if (Math.hypot(x - g.postX, z - g.postZ) > g.tier.alertRadius + 2) continue;
      if (g.state === 'chase') continue;
      g.yaw = Math.atan2(-(x - g.x), -(z - g.z));
      this.setState(g, 'spotting');
    }
  }

  update(dt: number, ctx: GuardContext): void {
    if (dt <= 0) return;
    this.enabled = ctx.enabled;
    const p = ctx.player;
    const heat = p.wanted ?? 0;
    for (const g of this.guards) {
      g.stateT += dt;
      g.cooldown = Math.max(0, g.cooldown - dt);
      g.questionT = Math.max(0, g.questionT - dt);
      const t = g.tier;
      const dx = p.x - g.x;
      const dz = p.z - g.z;
      const dist = Math.hypot(dx, dz);
      const dy = Math.abs(p.y - g.y);
      const fromPost = Math.hypot(p.x - g.postX, p.z - g.postZ);
      const vision = t.vision * this.alertness;
      const alarm = p.alarmZone === g.zone;
      const leash = alarm ? 46 : t.leash + 1.8 * heat;
      const hearing = t.hear + .6 * heat;
      const visible = ctx.enabled && !p.hidden && dy < 3.5;
      const sees = visible && dist <= vision && this.inFov(g, dx, dz) && this.lineOfSight(g.x, g.y, g.z, p.x, p.y, p.z);
      const hears = visible && (alarm || dist <= hearing) && dy < 2;
      const threat = ctx.enabled && (p.carrying || alarm) && p.catchable && !p.hidden && g.cooldown <= 0 && fromPost <= leash;
      const decoy = ctx.enabled ? ctx.decoy ?? null : null;

      switch (g.state) {
        case 'idle': {
          if (decoy && Math.hypot(decoy.x - g.x, decoy.z - g.z) <= vision) {
            this.setState(g, 'distracted');
            break;
          }
          if (threat && (sees || hears)) {
            this.setState(g, 'spotting');
            break;
          }
          if (!p.carrying && sees && dist < vision * 0.7) {
            this.setState(g, 'suspicious');
            if (g.questionT <= 0) {
              this.say(g, '?', '#ffd34d');
              g.questionT = 8;
            }
            break;
          }
          this.wander(g, dt);
          break;
        }
        case 'suspicious': {
          this.brake(g, dt);
          if (threat && (sees || hears)) {
            this.setState(g, 'spotting');
            break;
          }
          if (sees) {
            g.lostT = 0;
            this.face(g, dx, dz, dt);
          } else {
            g.lostT += dt;
          }
          if (g.lostT > 1.5 || g.stateT > 6) this.setState(g, 'idle');
          break;
        }
        case 'spotting': {
          this.brake(g, dt);
          if (!threat) {
            this.setState(g, p.carrying ? 'return' : 'idle');
            break;
          }
          this.face(g, dx, dz, dt);
          g.spot += (sees || hears ? 1 : -0.7) * (dt / (t.react / Math.max(0.5, this.alertness)));
          if (g.spot >= 1) {
            this.setState(g, 'chase');
            this.say(g, '!', '#ff4d4d');
            this.opts.bus?.emit('GUARD_ALERT', { guardId: g.id, position: { x: g.x, y: g.y, z: g.z } });
          } else if (g.spot <= 0) {
            this.setState(g, 'idle');
          }
          break;
        }
        case 'chase': {
          if (!threat) {
            this.setState(g, 'search');
            break;
          }
          if (sees || hears) g.lostT = 0;
          else g.lostT += dt;
          if (g.lostT > t.lostSight + .35 * heat) {
            this.setState(g, 'search');
            break;
          }
          if (dist < CATCH_RADIUS && dy < 1.6 && g.stateT > CATCH_GRACE) {
            g.cooldown = CATCH_COOLDOWN;
            this.setState(g, 'return');
            this.opts.onCatch?.(g);
            break;
          }
          // Never chase beyond the leash: aim at the player clamped to the leash circle.
          let tx = p.x;
          let tz = p.z;
          const lim = leash - 0.5;
          if (fromPost > lim) {
            tx = g.postX + ((p.x - g.postX) / fromPost) * lim;
            tz = g.postZ + ((p.z - g.postZ) / fromPost) * lim;
          }
          // A dispatched dog has a long run from the treasury. Leave room to outrun it on foot.
          const speed = alarm ? Math.min(5.7, p.topSpeed * .94) :
            clamp(p.topSpeed * t.speedRatio * this.alertness, t.minSpeed, t.maxSpeed + .32 * heat);
          this.moveTo(g, tx, p.y, tz, speed, dt, dist < 7);
          break;
        }
        case 'search': {
          this.brake(g, dt);
          g.yaw += dt * 2.2 * Math.sin(g.stateT * 3);
          if (g.stateT > 1.1) this.setState(g, 'return');
          break;
        }
        case 'return': {
          if (threat && (sees || (alarm && hears)) && g.cooldown <= 0) {
            this.setState(g, 'spotting');
            g.spot = 0.4;
            break;
          }
          const d = Math.hypot(g.postX - g.x, g.postZ - g.z);
          if (d < 0.8) {
            this.setState(g, 'idle');
            break;
          }
          this.moveTo(g, g.postX, g.postY, g.postZ, t.walkSpeed * 1.8, dt, false);
          break;
        }
        case 'distracted': {
          if (!decoy) {
            this.setState(g, 'return');
            break;
          }
          if (threat && dist < hearing) {
            this.setState(g, 'spotting');
            break;
          }
          const d = Math.hypot(decoy.x - g.x, decoy.z - g.z);
          if (d > 1.6 && Math.hypot(decoy.x - g.postX, decoy.z - g.postZ) < t.leash) {
            this.moveTo(g, decoy.x, decoy.y, decoy.z, t.walkSpeed * 2, dt, d < 6);
          } else {
            this.brake(g, dt);
            this.face(g, decoy.x - g.x, decoy.z - g.z, dt);
          }
          break;
        }
      }

      // Walk cycle for the visuals.
      const sp = Math.hypot(g.vx, g.vz);
      g.gait = (g.gait + dt * sp * 2.6) % TAU;
      g.gaitAmp += (Math.min(1, sp / 4) * 0.7 - g.gaitAmp) * Math.min(1, dt * 8);
    }
    this.separate();
  }

  /** Is `g` currently a danger (for HUD / audio)? */
  isHunting(g: Guard): boolean {
    return g.state === 'chase' || g.state === 'spotting';
  }

  lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / 0.5);
    const eyeA = ay + 1.3;
    const eyeB = by + 1.0;
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const h = this.nav.heightAt(ax + (bx - ax) * f, az + (bz - az) * f);
      if (h !== null && h > eyeA + (eyeB - eyeA) * f - 0.15) return false;
    }
    return true;
  }

  dispose(): void {
    this.unsub?.();
    this.unsub = null;
  }

  // ---------------------------------------------------------------------

  private setState(g: Guard, s: GuardState): void {
    if (g.state === s) return;
    g.state = s;
    g.stateT = 0;
    g.lostT = 0;
    if (s !== 'spotting') g.spot = s === 'chase' ? 1 : 0;
    g.hasGoal = false;
    g.repathT = 0;
    g.path = [];
  }

  private say(g: Guard, text: string, color: string): void {
    this.opts.bus?.emit('FLOATING_TEXT_REQUEST', {
      text,
      color,
      position: { x: g.x, y: g.y + (g.kind === 'dog' ? 1.6 : 2.6), z: g.z },
      scale: 1.4,
    });
  }

  private inFov(g: Guard, dx: number, dz: number): boolean {
    const d = Math.hypot(dx, dz);
    if (d < 0.001) return true;
    const fx = -Math.sin(g.yaw);
    const fz = -Math.cos(g.yaw);
    return (dx * fx + dz * fz) / d >= Math.cos(((g.tier.fovDeg / 2) * Math.PI) / 180);
  }

  private face(g: Guard, dx: number, dz: number, dt: number): void {
    if (dx * dx + dz * dz < 1e-4) return;
    const target = Math.atan2(-dx, -dz);
    g.yaw += wrapAngle(target - g.yaw) * Math.min(1, dt * TURN_RATE);
  }

  private brake(g: Guard, dt: number): void {
    const k = Math.max(0, 1 - dt * ACCEL * 0.6);
    g.vx *= k;
    g.vz *= k;
    if (Math.abs(g.vx) + Math.abs(g.vz) > 0.01) this.step(g, dt);
  }

  private wander(g: Guard, dt: number): void {
    if (!g.hasGoal) {
      g.wanderT -= dt;
      this.brake(g, dt);
      if (g.wanderT > 0) return;
      for (let tries = 0; tries < 6; tries++) {
        const a = this.rand() * TAU;
        const r = 1 + this.rand() * 2.2;
        const x = g.postX + Math.cos(a) * r;
        const z = g.postZ + Math.sin(a) * r;
        const h = this.nav.heightAt(x, z);
        if (h !== null && Math.abs(h - g.postY) < 0.5) {
          g.goalX = x;
          g.goalZ = z;
          g.hasGoal = true;
          break;
        }
      }
      g.wanderT = 2.5 + this.rand() * 3;
      return;
    }
    if (Math.hypot(g.goalX - g.x, g.goalZ - g.z) < 0.4 || g.stateT > 40) {
      g.hasGoal = false;
      g.stateT = 0;
      return;
    }
    this.moveTo(g, g.goalX, g.postY, g.goalZ, g.tier.walkSpeed, dt, true);
  }

  /** Steer toward (tx, tz): straight line when `direct` and walkable, else NavGrid path. */
  private moveTo(g: Guard, tx: number, ty: number, tz: number, speed: number, dt: number, direct: boolean): void {
    let wx = tx;
    let wz = tz;
    if (!(direct && this.straightWalkable(g.x, g.y, g.z, tx, tz))) {
      g.repathT -= dt;
      if (g.repathT <= 0 || g.path.length === 0 || Math.hypot(tx - g.pathGoalX, tz - g.pathGoalZ) > 1.5) {
        g.path = this.nav.findPath(g.x, g.y, g.z, tx, ty, tz, 4000).points;
        g.pathI = 0;
        g.pathGoalX = tx;
        g.pathGoalZ = tz;
        g.repathT = 0.4 + this.rand() * 0.15;
      }
      while (g.pathI < g.path.length - 1 && Math.hypot(g.path[g.pathI]!.x - g.x, g.path[g.pathI]!.z - g.z) < 0.6) g.pathI++;
      const wp = g.path[g.pathI];
      if (wp) {
        wx = wp.x;
        wz = wp.z;
      }
    }
    const ddx = wx - g.x;
    const ddz = wz - g.z;
    const d = Math.hypot(ddx, ddz);
    const want = d > 0.05 ? Math.min(speed, d / Math.max(dt, 1e-3)) : 0;
    const dvx = (d > 0.05 ? (ddx / d) * want : 0) - g.vx;
    const dvz = (d > 0.05 ? (ddz / d) * want : 0) - g.vz;
    const dv = Math.hypot(dvx, dvz);
    const maxDv = ACCEL * dt;
    const k = dv > maxDv ? maxDv / dv : 1;
    g.vx += dvx * k;
    g.vz += dvz * k;
    this.step(g, dt);
    const sp = Math.hypot(g.vx, g.vz);
    if (sp > 0.3) this.face(g, g.vx, g.vz, dt);
  }

  /** Integrate velocity, refusing moves onto voids, walls or big drops (slides along them). */
  private step(g: Guard, dt: number): void {
    const nx = g.x + g.vx * dt;
    const nz = g.z + g.vz * dt;
    if (this.canStand(g.y, nx, nz)) {
      g.x = nx;
      g.z = nz;
    } else if (this.canStand(g.y, nx, g.z)) {
      g.x = nx;
      g.vz = 0;
    } else if (this.canStand(g.y, g.x, nz)) {
      g.z = nz;
      g.vx = 0;
    } else {
      g.vx = 0;
      g.vz = 0;
    }
    const h = this.nav.heightAt(g.x, g.z);
    if (h !== null) g.y += (h - g.y) * Math.min(1, dt * 12);
  }

  private canStand(y: number, x: number, z: number): boolean {
    const h = this.nav.heightAt(x, z);
    return h !== null && h - y <= MAX_CLIMB && y - h <= MAX_DROP;
  }

  private straightWalkable(x0: number, y0: number, z0: number, x1: number, z1: number): boolean {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(d / 0.5));
    let y = y0;
    for (let i = 1; i <= steps; i++) {
      const f = i / steps;
      const h = this.nav.heightAt(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f);
      if (h === null || h - y > MAX_CLIMB || y - h > MAX_DROP) return false;
      y = h;
    }
    return true;
  }

  private separate(): void {
    const gs = this.guards;
    for (let i = 0; i < gs.length; i++) {
      for (let j = i + 1; j < gs.length; j++) {
        const a = gs[i]!;
        const b = gs[j]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.1 || d < 1e-4) continue;
        const push = (1.1 - d) * 0.5;
        const ux = (dx / d) * push;
        const uz = (dz / d) * push;
        if (this.canStand(a.y, a.x - ux, a.z - uz)) { a.x -= ux; a.z -= uz; }
        if (this.canStand(b.y, b.x + ux, b.z + uz)) { b.x += ux; b.z += uz; }
      }
    }
  }
}

/**
 * Pick `k` guard posts for a zone's relic slots: greedy max-coverage (a post
 * next to the slot that covers the most still-unguarded slots within
 * `radius`), spreading guards apart and preferring slots deep away from the
 * hub. The post stands POST_OFFSET m off the slot toward the slots it covers (or
 * toward the hub), snapped to the nearest walkable cell.
 */
export function computePosts(
  slots: readonly GuardSlot[],
  k: number,
  nav: NavGrid,
  radius = 12,
  hub: { x: number; z: number } = DEFAULT_HUB,
): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  const covered = new Set<GuardSlot>();
  const seeds: GuardSlot[] = [];
  const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  for (let n = 0; n < Math.min(k, slots.length); n++) {
    let best: GuardSlot | null = null;
    let bestScore = -Infinity;
    for (const s of slots) {
      if (seeds.includes(s)) continue;
      const cover = slots.filter((o) => !covered.has(o) && dist(o, s) <= radius).length;
      const spread = seeds.length ? Math.min(...seeds.map((q) => dist(s, q))) : 0;
      const score = cover * 10 + spread / 10 + dist(s, hub) / 100;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    if (!best) break;
    seeds.push(best);
    const mine = slots.filter((o) => !covered.has(o) && dist(o, best!) <= radius);
    mine.forEach((o) => covered.add(o));
    let cx = mine.reduce((a, o) => a + o.x, 0) / Math.max(1, mine.length) - best.x;
    let cz = mine.reduce((a, o) => a + o.z, 0) / Math.max(1, mine.length) - best.z;
    if (Math.hypot(cx, cz) < 0.5) { cx = hub.x - best.x; cz = hub.z - best.z; }
    const len = Math.hypot(cx, cz) || 1;
    const px = best.x + (cx / len) * POST_OFFSET;
    const pz = best.z + (cz / len) * POST_OFFSET;
    const kk = nav.nearestWalkable(px, pz, best.y, 6);
    if (kk < 0) { out.push({ x: best.x, y: best.y, z: best.z }); continue; }
    out.push({
      x: nav.minX + ((kk % nav.w) + 0.5) * nav.cell,
      y: nav.height[kk]!,
      z: nav.minZ + (((kk / nav.w) | 0) + 0.5) * nav.cell,
    });
  }
  return out;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
