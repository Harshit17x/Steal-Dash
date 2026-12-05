/**
 * Lightweight rigid-body world for decorative/interactive props.
 *
 * - Bodies are spheres (cheap, stable) that collide with the game's static
 *   AABB colliders, with each other, and with kinematic "pusher" capsules
 *   (the player, bots). Boxes/cones are rendered as boxes but simulated as
 *   their inscribed sphere; the render layer decides how they rotate.
 * - Fixed substeps (default 120 Hz) with an accumulator → deterministic.
 * - Spatial hash broadphase over static colliders; sleeping bodies cost 0.
 * - No allocations inside step().
 *
 * Pure TypeScript (no three.js) so it can be unit-tested headless.
 */
import type { AABB } from '../../core/Physics';

export type BodyKind = 'ball' | 'box' | 'cone' | 'debris';

export interface RigidBody {
  id: number;
  kind: BodyKind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Angular velocity (rad/s) in world space. */
  wx: number; wy: number; wz: number;
  radius: number;
  invMass: number;
  restitution: number;
  friction: number;
  /** Linear air drag per second (0 = none). */
  drag: number;
  gravityScale: number;
  sleeping: boolean;
  sleepTimer: number;
  grounded: boolean;
  /** Seconds left before auto-removal; Infinity for permanent props. */
  ttl: number;
  /** Last impact speed (for wobble / sfx); decays in render layer. */
  impact: number;
  alive: boolean;
}

export interface Pusher {
  x: number; y: number; z: number; // feet position
  vx: number; vy: number; vz: number;
  radius: number;
  height: number;
}

export interface BodyOptions {
  kind: BodyKind;
  radius: number;
  mass?: number;
  restitution?: number;
  friction?: number;
  drag?: number;
  gravityScale?: number;
  ttl?: number;
  sleeping?: boolean;
}

export const GRAVITY = -24;
const SLEEP_SPEED = 0.08;
const SLEEP_TIME = 0.6;
const CELL = 4;
const MAX_SPEED = 30;

export class RigidWorld {
  readonly bodies: RigidBody[] = [];
  readonly pushers: Pusher[] = [];
  readonly substep: number;
  private accumulator = 0;
  private nextId = 1;
  private colliders: readonly AABB[] = [];
  private grid = new Map<number, number[]>();
  private queryStamp: Uint32Array = new Uint32Array(0);
  private stamp = 0;
  /** Lowest floor; bodies below this are removed (fell off the map). */
  killY = -30;

  constructor(substepHz = 120) {
    this.substep = 1 / substepHz;
  }

  setColliders(colliders: readonly AABB[]): void {
    this.colliders = colliders;
    this.grid.clear();
    this.queryStamp = new Uint32Array(colliders.length);
    colliders.forEach((c, idx) => {
      const x0 = Math.floor(c.minX / CELL), x1 = Math.floor(c.maxX / CELL);
      const z0 = Math.floor(c.minZ / CELL), z1 = Math.floor(c.maxZ / CELL);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const key = cellKey(gx, gz);
          let list = this.grid.get(key);
          if (!list) {
            list = [];
            this.grid.set(key, list);
          }
          list.push(idx);
        }
      }
    });
  }

  add(x: number, y: number, z: number, opts: BodyOptions): RigidBody {
    // Reuse a dead slot to avoid growing arrays for transient debris.
    let body = this.bodies.find((b) => !b.alive);
    if (!body) {
      body = {} as RigidBody;
      this.bodies.push(body);
    }
    const mass = opts.mass ?? 1;
    Object.assign(body, {
      id: this.nextId++,
      kind: opts.kind,
      x, y, z,
      vx: 0, vy: 0, vz: 0,
      wx: 0, wy: 0, wz: 0,
      radius: opts.radius,
      invMass: mass > 0 ? 1 / mass : 0,
      restitution: opts.restitution ?? 0.3,
      friction: opts.friction ?? 0.6,
      drag: opts.drag ?? 0.05,
      gravityScale: opts.gravityScale ?? 1,
      sleeping: opts.sleeping ?? false,
      sleepTimer: 0,
      grounded: false,
      ttl: opts.ttl ?? Infinity,
      impact: 0,
      alive: true,
    } satisfies RigidBody);
    return body;
  }

  remove(body: RigidBody): void {
    body.alive = false;
    body.sleeping = true;
  }

  wake(body: RigidBody): void {
    body.sleeping = false;
    body.sleepTimer = 0;
  }

  applyImpulse(body: RigidBody, ix: number, iy: number, iz: number): void {
    if (!body.alive || body.invMass === 0) return;
    body.vx += ix * body.invMass;
    body.vy += iy * body.invMass;
    body.vz += iz * body.invMass;
    this.wake(body);
  }

  /** Radial blast: wakes and pushes every body within radius. */
  explode(x: number, y: number, z: number, radius: number, strength: number): void {
    for (const b of this.bodies) {
      if (!b.alive) continue;
      const dx = b.x - x, dy = b.y - y, dz = b.z - z;
      const d = Math.hypot(dx, dy, dz);
      if (d > radius || d < 1e-4) continue;
      const f = strength * (1 - d / radius);
      this.applyImpulse(b, (dx / d) * f, (Math.max(0.3, dy / d) * f), (dz / d) * f);
    }
  }

  activeCount(): number {
    let n = 0;
    for (const b of this.bodies) if (b.alive && !b.sleeping) n++;
    return n;
  }

  aliveCount(): number {
    let n = 0;
    for (const b of this.bodies) if (b.alive) n++;
    return n;
  }

  /** Advance by real dt; runs as many fixed substeps as needed (max 8). */
  update(dt: number): void {
    this.accumulator += Math.min(dt, 0.1);
    let steps = 0;
    while (this.accumulator >= this.substep && steps < 8) {
      this.step(this.substep);
      this.accumulator -= this.substep;
      steps++;
    }
    if (steps === 8) this.accumulator = 0;
  }

  step(h: number): void {
    const bodies = this.bodies;
    // 1. Pushers wake & shove bodies (before integration so the push is felt this tick).
    for (const p of this.pushers) {
      for (const b of bodies) {
        if (b.alive) this.resolvePusher(b, p);
      }
    }

    // 2. Integrate.
    for (const b of bodies) {
      if (!b.alive || b.sleeping) continue;
      if (b.ttl !== Infinity) {
        b.ttl -= h;
        if (b.ttl <= 0) {
          this.remove(b);
          continue;
        }
      }
      b.vy += GRAVITY * b.gravityScale * h;
      if (b.drag > 0) {
        const k = Math.max(0, 1 - b.drag * h);
        b.vx *= k; b.vy *= k; b.vz *= k;
      }
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      if (sp > MAX_SPEED) {
        const s = MAX_SPEED / sp;
        b.vx *= s; b.vy *= s; b.vz *= s;
      }
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
      b.grounded = false;
      if (b.y < this.killY) this.remove(b);
    }

    // 3. Body vs static colliders.
    for (const b of bodies) {
      if (!b.alive || b.sleeping) continue;
      this.collideStatic(b, h);
    }

    // 4. Body vs body (O(n²) on awake bodies; n is small, ~40).
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!;
      if (!a.alive || a.kind === 'debris') continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (!b.alive || b.kind === 'debris') continue;
        if (a.sleeping && b.sleeping) continue;
        this.collidePair(a, b);
      }
    }

    // 5. Rolling spin + sleep.
    for (const b of bodies) {
      if (!b.alive || b.sleeping) continue;
      if (b.grounded) {
        // Rolling without slipping: ω = up × v / r
        b.wx = b.vz / b.radius;
        b.wz = -b.vx / b.radius;
        b.wy *= Math.max(0, 1 - 4 * h);
      } else {
        const k = Math.max(0, 1 - 0.5 * h);
        b.wx *= k; b.wy *= k; b.wz *= k;
      }
      const speed = Math.hypot(b.vx, b.vy, b.vz);
      if (b.grounded && speed < SLEEP_SPEED) {
        b.sleepTimer += h;
        if (b.sleepTimer > SLEEP_TIME) {
          b.sleeping = true;
          b.vx = b.vy = b.vz = 0;
          b.wx = b.wy = b.wz = 0;
        }
      } else {
        b.sleepTimer = 0;
      }
    }
  }

  private collideStatic(b: RigidBody, h: number): void {
    const r = b.radius;
    const x0 = Math.floor((b.x - r) / CELL), x1 = Math.floor((b.x + r) / CELL);
    const z0 = Math.floor((b.z - r) / CELL), z1 = Math.floor((b.z + r) / CELL);
    this.stamp = (this.stamp + 1) >>> 0;
    if (this.stamp === 0) {
      this.queryStamp.fill(0);
      this.stamp = 1;
    }
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const list = this.grid.get(cellKey(gx, gz));
        if (!list) continue;
        for (const idx of list) {
          if (this.queryStamp[idx] === this.stamp) continue;
          this.queryStamp[idx] = this.stamp;
          const c = this.colliders[idx]!;
          if (c.enabled === false) continue;
          this.sphereVsBox(b, c, h);
        }
      }
    }
  }

  private sphereVsBox(b: RigidBody, c: AABB, h: number): void {
    const cx = clamp(b.x, c.minX, c.maxX);
    const cy = clamp(b.y, c.minY, c.maxY);
    const cz = clamp(b.z, c.minZ, c.maxZ);
    let nx = b.x - cx, ny = b.y - cy, nz = b.z - cz;
    let distSq = nx * nx + ny * ny + nz * nz;
    const r = b.radius;
    if (distSq >= r * r) return;

    let pen: number;
    if (distSq > 1e-10) {
      const d = Math.sqrt(distSq);
      nx /= d; ny /= d; nz /= d;
      pen = r - d;
    } else {
      // Centre inside the box: push out along the axis of least penetration.
      const px0 = b.x - c.minX, px1 = c.maxX - b.x;
      const py0 = b.y - c.minY, py1 = c.maxY - b.y;
      const pz0 = b.z - c.minZ, pz1 = c.maxZ - b.z;
      const m = Math.min(px0, px1, py0, py1, pz0, pz1);
      nx = ny = nz = 0;
      if (m === py1) ny = 1;
      else if (m === py0) ny = -1;
      else if (m === px0) nx = -1;
      else if (m === px1) nx = 1;
      else if (m === pz0) nz = -1;
      else nz = 1;
      pen = m + r;
      distSq = 0;
    }

    b.x += nx * pen;
    b.y += ny * pen;
    b.z += nz * pen;

    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    if (vn < 0) {
      const impactSpeed = -vn;
      // Kill tiny bounces so things settle instead of jittering.
      const e = impactSpeed < 1.2 ? 0 : b.restitution;
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
      b.vz -= (1 + e) * vn * nz;
      if (impactSpeed > b.impact) b.impact = impactSpeed;
    }
    if (ny > 0.6) {
      b.grounded = true;
      // Coulomb-ish tangential friction on the ground.
      const tx = b.vx, tz = b.vz;
      const tSpeed = Math.hypot(tx, tz);
      if (tSpeed > 1e-5) {
        const rollFactor = b.kind === 'ball' ? 0.12 : 1.0; // balls roll, crates scrape
        const decel = b.friction * -GRAVITY * rollFactor * h;
        const k = Math.max(0, tSpeed - decel) / tSpeed;
        b.vx = tx * k;
        b.vz = tz * k;
      }
    }
  }

  private collidePair(a: RigidBody, b: RigidBody): void {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const rs = a.radius + b.radius;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq >= rs * rs || dSq < 1e-10) return;
    const d = Math.sqrt(dSq);
    const nx = dx / d, ny = dy / d, nz = dz / d;
    const pen = rs - d;
    const wSum = a.invMass + b.invMass;
    if (wSum === 0) return;
    a.x -= nx * pen * (a.invMass / wSum);
    a.y -= ny * pen * (a.invMass / wSum);
    a.z -= nz * pen * (a.invMass / wSum);
    b.x += nx * pen * (b.invMass / wSum);
    b.y += ny * pen * (b.invMass / wSum);
    b.z += nz * pen * (b.invMass / wSum);

    const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
    if (rvn >= 0) return;
    const e = Math.min(a.restitution, b.restitution);
    const j = (-(1 + e) * rvn) / wSum;
    a.vx -= j * nx * a.invMass; a.vy -= j * ny * a.invMass; a.vz -= j * nz * a.invMass;
    b.vx += j * nx * b.invMass; b.vy += j * ny * b.invMass; b.vz += j * nz * b.invMass;
    if (-rvn > 0.4) {
      if (a.sleeping) this.wake(a);
      if (b.sleeping) this.wake(b);
      a.impact = Math.max(a.impact, -rvn);
      b.impact = Math.max(b.impact, -rvn);
    }
  }

  /** Kinematic vertical capsule shoves bodies out and transfers its velocity. */
  private resolvePusher(b: RigidBody, p: Pusher): void {
    const top = p.y + p.height;
    if (b.y + b.radius < p.y || b.y - b.radius > top) return;
    const dx = b.x - p.x, dz = b.z - p.z;
    const rs = b.radius + p.radius;
    const dSq = dx * dx + dz * dz;
    if (dSq >= rs * rs) return;
    const d = Math.sqrt(dSq) || 1e-4;
    const nx = dSq > 1e-8 ? dx / d : 1;
    const nz = dSq > 1e-8 ? dz / d : 0;
    const pen = rs - d;
    if (b.sleeping) this.wake(b);
    b.x += nx * pen;
    b.z += nz * pen;

    const pSpeedAlong = p.vx * nx + p.vz * nz;
    const bSpeedAlong = b.vx * nx + b.vz * nz;
    if (pSpeedAlong > bSpeedAlong) {
      // Light bodies get kicked faster than the pusher (balls fly).
      const kick = b.kind === 'ball' ? 1.6 : b.kind === 'cone' ? 1.25 : 1.05;
      const target = pSpeedAlong * kick;
      const add = target - bSpeedAlong;
      b.vx += nx * add;
      b.vz += nz * add;
      if (b.kind === 'ball') b.vy = Math.max(b.vy, Math.min(6, pSpeedAlong * 0.55));
      b.impact = Math.max(b.impact, add);
    }
    // Landing on top of a body from above (e.g. jumping onto a ball).
    if (p.vy < -2 && b.y < p.y + 0.2) {
      b.vy = Math.min(b.vy, p.vy * 0.3);
    }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function cellKey(gx: number, gz: number): number {
  return (gx + 4096) * 8192 + (gz + 4096);
}
