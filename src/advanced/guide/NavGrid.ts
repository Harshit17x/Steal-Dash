/**
 * Walkable height-field grid built from the level's AABB colliders, plus A*
 * path finding. Used by the guide arrows so they follow real walkways and
 * bridges instead of pointing through walls.
 *
 * Each cell stores the lowest standable surface that has head clearance
 * (so arches/overpasses don't hide the floor beneath them). Cells with no
 * surface (voids between islands) are blocked. Moving between cells is allowed
 * for small step-ups and moderate drops only — no jumping over fences.
 */
import type { AABB } from '../../core/Physics';

export interface NavOptions {
  cell?: number;
  clearance?: number;
  maxClimb?: number;
  maxDrop?: number;
  /** Ignore colliders whose top is above this (sky boxes, ceilings). */
  maxSurfaceY?: number;
  /** Circles that cost extra to walk through (hazards). */
  avoid?: { x: number; z: number; r: number }[];
}

export interface NavPoint {
  x: number;
  y: number;
  z: number;
}

// A separation impulse or a turn taken just before a waypoint can push a
// walker off its planned lane. Check the final step, sliding along the
// obstacle when possible. Never use the top of that obstacle as the floor.
export function groundedStep(grid: { heightAt?(x: number, z: number): number | null },
  from: NavPoint, x: number, z: number): NavPoint | null {
  if (!grid.heightAt) return null;
  const usable = (h: number | null): h is number => h !== null && Math.abs(h - from.y) <= 0.8;
  const y = grid.heightAt(x, z);
  if (usable(y)) return { x, y, z };
  const alongX = grid.heightAt(x, from.z);
  if (usable(alongX) && Math.abs(x - from.x) > 0.0001) return { x, y: alongX, z: from.z };
  const alongZ = grid.heightAt(from.x, z);
  if (usable(alongZ) && Math.abs(z - from.z) > 0.0001) return { x: from.x, y: alongZ, z };
  return null;
}

const BLOCKED = -1e9;
const SQRT2 = Math.SQRT2;
const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

export class NavGrid {
  readonly cell: number;
  readonly minX: number;
  readonly minZ: number;
  readonly w: number;
  readonly h: number;
  /** Surface height per cell, BLOCKED if not walkable. */
  readonly height: Float32Array;
  /** Extra traversal cost per cell (wall hugging, hazards). */
  readonly penalty: Float32Array;
  private readonly maxClimb: number;
  private readonly maxDrop: number;

  // A* scratch buffers (reused between searches).
  private g: Float32Array;
  private parent: Int32Array;
  private stamp: Uint32Array;
  private closed: Uint32Array;
  private search = 0;
  private heap: Int32Array;
  private heapF: Float32Array;
  private heapSize = 0;

  private readonly surfaces: AABB[];
  revision = 0;

  constructor(colliders: readonly AABB[], private readonly opts: NavOptions = {}) {
    this.cell = opts.cell ?? 1;
    const clearance = opts.clearance ?? 1.7;
    this.maxClimb = opts.maxClimb ?? 0.65;
    this.maxDrop = opts.maxDrop ?? 3.2;
    const maxSurfaceY = opts.maxSurfaceY ?? 40;

    const usable = colliders.filter((c) => c.maxY <= maxSurfaceY + clearance && c.maxX - c.minX < 600 && c.maxZ - c.minZ < 600);
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    this.surfaces = usable;
    for (const c of usable) {
      if (c.maxY > maxSurfaceY) continue;
      minX = Math.min(minX, c.minX); minZ = Math.min(minZ, c.minZ);
      maxX = Math.max(maxX, c.maxX); maxZ = Math.max(maxZ, c.maxZ);
    }
    if (!isFinite(minX)) { minX = minZ = 0; maxX = maxZ = 1; }
    this.minX = Math.floor(minX) - 1;
    this.minZ = Math.floor(minZ) - 1;
    this.w = Math.max(1, Math.ceil((maxX - this.minX) / this.cell) + 2);
    this.h = Math.max(1, Math.ceil((maxZ - this.minZ) / this.cell) + 2);
    const n = this.w * this.h;
    this.height = new Float32Array(n);
    this.penalty = new Float32Array(n);
    this.g = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    // Lazy-deletion A* can push a cell several times.
    this.heap = new Int32Array(n * 4);
    this.heapF = new Float32Array(n * 4);
    this.refresh();
  }

  /** Rebuild on layout changes without invalidating guide, guard and rival references. */
  refresh(): void {
    this.revision++;
    const usable = this.surfaces;
    const opts = this.opts;
    const n = this.height.length;
    const maxSurfaceY = opts.maxSurfaceY ?? 40;
    const clearance = opts.clearance ?? 1.7;
    this.height.fill(BLOCKED);
    this.penalty.fill(0);

    // Rasterise collider indices into cells (sampled at cell centres).
    const lists: number[][] = new Array(n);
    usable.forEach((c, idx) => {
      if (c.enabled === false || c.maxY > maxSurfaceY + clearance) return;
      const x0 = Math.max(0, Math.ceil((c.minX - this.minX) / this.cell - 0.5));
      const x1 = Math.min(this.w - 1, Math.floor((c.maxX - this.minX) / this.cell - 0.5));
      const z0 = Math.max(0, Math.ceil((c.minZ - this.minZ) / this.cell - 0.5));
      const z1 = Math.min(this.h - 1, Math.floor((c.maxZ - this.minZ) / this.cell - 0.5));
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const k = z * this.w + x;
          (lists[k] ??= []).push(idx);
        }
      }
    });

    for (let k = 0; k < n; k++) {
      const list = lists[k];
      if (!list) continue;
      let best = BLOCKED;
      for (const i of list) {
        const s = usable[i]!.maxY;
        if (s > maxSurfaceY) continue;
        if (best !== BLOCKED && s >= best) continue;
        let clear = true;
        for (const j of list) {
          if (j === i) continue;
          const o = usable[j]!;
          if (o.minY < s + clearance && o.maxY > s + 0.05) { clear = false; break; }
        }
        if (clear) best = s;
      }
      this.height[k] = best;
    }

    // Prefer the middle of walkways: cost near drops/walls.
    for (let z = 0; z < this.h; z++) {
      for (let x = 0; x < this.w; x++) {
        const k = z * this.w + x;
        if (this.height[k] === BLOCKED) continue;
        let edge = 0;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz) continue;
            const nk = this.idx(x + dx, z + dz);
            if (nk < 0 || this.height[nk] === BLOCKED || Math.abs(this.height[nk]! - this.height[k]!) > this.maxClimb) edge++;
          }
        }
        this.penalty[k] = edge > 0 ? 1.5 + edge * 0.25 : 0;
      }
    }
    for (const a of opts.avoid ?? []) {
      const r = a.r;
      const [cx, cz] = this.toCell(a.x, a.z);
      const rc = Math.ceil(r / this.cell);
      for (let z = cz - rc; z <= cz + rc; z++) {
        for (let x = cx - rc; x <= cx + rc; x++) {
          const k = this.idx(x, z);
          if (k < 0) continue;
          const wx = this.minX + (x + 0.5) * this.cell;
          const wz = this.minZ + (z + 0.5) * this.cell;
          if (Math.hypot(wx - a.x, wz - a.z) <= r) this.penalty[k] = this.penalty[k]! + 6;
        }
      }
    }
  }

  get walkableCount(): number {
    let n = 0;
    for (let k = 0; k < this.height.length; k++) if (this.height[k] !== BLOCKED) n++;
    return n;
  }

  idx(x: number, z: number): number {
    return x < 0 || z < 0 || x >= this.w || z >= this.h ? -1 : z * this.w + x;
  }

  toCell(wx: number, wz: number): [number, number] {
    return [Math.floor((wx - this.minX) / this.cell), Math.floor((wz - this.minZ) / this.cell)];
  }

  isWalkable(wx: number, wz: number): boolean {
    const [x, z] = this.toCell(wx, wz);
    const k = this.idx(x, z);
    return k >= 0 && this.height[k] !== BLOCKED;
  }

  /**
   * Run `fn` with extra traversal cost inside `circles` (e.g. around a chaser),
   * then restore the penalty field. Cost falls off linearly to the rim.
   */
  withTempAvoid<T>(circles: readonly { x: number; z: number; r: number; cost?: number }[], fn: () => T): T {
    if (circles.length === 0) return fn();
    const touched: number[] = [];
    const old: number[] = [];
    for (const c of circles) {
      const [cx, cz] = this.toCell(c.x, c.z);
      const rc = Math.ceil(c.r / this.cell);
      const cost = c.cost ?? 14;
      for (let z = cz - rc; z <= cz + rc; z++) {
        for (let x = cx - rc; x <= cx + rc; x++) {
          const k = this.idx(x, z);
          if (k < 0) continue;
          const d = Math.hypot(x - cx, z - cz) * this.cell;
          if (d > c.r) continue;
          touched.push(k);
          old.push(this.penalty[k]!);
          this.penalty[k] = this.penalty[k]! + cost * (1 - d / c.r);
        }
      }
    }
    try {
      return fn();
    } finally {
      for (let i = touched.length - 1; i >= 0; i--) this.penalty[touched[i]!] = old[i]!;
    }
  }

  /** Surface height at a world point, or null if not walkable. */
  heightAt(wx: number, wz: number): number | null {
    const [x, z] = this.toCell(wx, wz);
    const k = this.idx(x, z);
    return k >= 0 && this.height[k] !== BLOCKED ? this.height[k]! : null;
  }

  /** Nearest walkable cell to a world point within `radius` cells (prefers similar height). */
  nearestWalkable(wx: number, wz: number, wy: number | null, radius = 4): number {
    const [cx, cz] = this.toCell(wx, wz);
    let best = -1;
    let bestScore = Infinity;
    for (let z = cz - radius; z <= cz + radius; z++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        const k = this.idx(x, z);
        if (k < 0 || this.height[k] === BLOCKED) continue;
        const d = Math.hypot(x - cx, z - cz) + (wy === null ? 0 : Math.abs(this.height[k]! - wy) * 0.8);
        if (d < bestScore) { bestScore = d; best = k; }
      }
    }
    return best;
  }

  /**
   * A* from world start to world goal. If the goal is unreachable, returns the
   * path to the explored cell closest to it (`reached` = false).
   */
  findPath(sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, maxExpand = 40000): { points: NavPoint[]; reached: boolean } {
    const start = this.nearestWalkable(sx, sz, sy, 3);
    const goal = this.nearestWalkable(tx, tz, ty, 5);
    if (start < 0 || goal < 0) return { points: [], reached: false };

    const s = ++this.search;
    const gx = goal % this.w;
    const gz = (goal / this.w) | 0;
    const hfn = (k: number) => {
      const dx = Math.abs((k % this.w) - gx);
      const dz = Math.abs(((k / this.w) | 0) - gz);
      // Slightly inflated heuristic (weighted A*): far fewer expansions, near-optimal routes.
      return (dx + dz + (SQRT2 - 2) * Math.min(dx, dz)) * this.cell * 1.2;
    };
    this.heapSize = 0;
    this.stamp[start] = s;
    this.g[start] = 0;
    this.parent[start] = -1;
    this.push(start, hfn(start));
    let closest = start;
    let closestH = hfn(start);
    let expanded = 0;
    let found = false;

    while (this.heapSize > 0 && expanded < maxExpand) {
      const k = this.pop();
      if (this.closed[k] === s) continue;
      this.closed[k] = s;
      expanded++;
      if (k === goal) { found = true; break; }
      const hk = hfn(k);
      if (hk < closestH) { closestH = hk; closest = k; }
      const x = k % this.w;
      const z = (k / this.w) | 0;
      const hy = this.height[k]!;
      for (const [dx, dz, cost] of DIRS) {
        const nk = this.idx(x + dx, z + dz);
        if (nk < 0 || this.closed[nk] === s) continue;
        const ny = this.height[nk]!;
        if (ny === BLOCKED || !this.canStep(hy, ny)) continue;
        if (dx !== 0 && dz !== 0) {
          // No corner cutting.
          const a = this.idx(x + dx, z);
          const b = this.idx(x, z + dz);
          if (a < 0 || b < 0 || !this.canStep(hy, this.height[a]!) || !this.canStep(hy, this.height[b]!)) continue;
        }
        const ng = this.g[k]! + cost * this.cell + this.penalty[nk]! * cost;
        if (this.stamp[nk] !== s || ng < this.g[nk]!) {
          this.stamp[nk] = s;
          this.g[nk] = ng;
          this.parent[nk] = k;
          this.push(nk, ng + hfn(nk));
        }
      }
    }

    const end = found ? goal : closest;
    const cells: number[] = [];
    for (let k = end; k !== -1; k = this.parent[k]!) {
      cells.push(k);
      if (cells.length > 4000) break;
    }
    cells.reverse();
    return { points: this.smooth(cells), reached: found };
  }

  private canStep(from: number, to: number): boolean {
    const d = to - from;
    return d <= this.maxClimb && -d <= this.maxDrop;
  }

  /** String-pull: keep a waypoint only where line of sight breaks. */
  private smooth(cells: number[]): NavPoint[] {
    if (cells.length === 0) return [];
    const out: number[] = [cells[0]!];
    let anchor = 0;
    for (let i = 2; i < cells.length; i++) {
      if (!this.lineWalkable(cells[anchor]!, cells[i]!)) {
        out.push(cells[i - 1]!);
        anchor = i - 1;
      }
    }
    if (cells.length > 1) out.push(cells[cells.length - 1]!);
    return out.map((k) => ({
      x: this.minX + ((k % this.w) + 0.5) * this.cell,
      y: this.height[k]!,
      z: this.minZ + (((k / this.w) | 0) + 0.5) * this.cell,
    }));
  }

  private lineWalkable(a: number, b: number): boolean {
    const ax = a % this.w, az = (a / this.w) | 0;
    const bx = b % this.w, bz = (b / this.w) | 0;
    const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2;
    let prevH = this.height[a]!;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const fx = ax + (bx - ax) * t;
      const fz = az + (bz - az) * t;
      // Check the cell and its neighbours across the line's width (agent radius).
      for (const [ox, oz] of [[0, 0], [0.35, 0.35], [-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35]] as const) {
        const k = this.idx(Math.floor(fx + 0.5 + ox), Math.floor(fz + 0.5 + oz));
        if (k < 0) return false;
        const hk = this.height[k]!;
        if (hk === BLOCKED || this.penalty[k]! >= 6 || !this.canStep(prevH, hk)) return false;
        if (ox === 0 && oz === 0) {
          prevH = hk;
        }
      }
    }
    return true;
  }

  private push(k: number, f: number): void {
    if (this.heapSize >= this.heap.length) return;
    let i = this.heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.heapF[p]! <= f) break;
      this.heap[i] = this.heap[p]!;
      this.heapF[i] = this.heapF[p]!;
      i = p;
    }
    this.heap[i] = k;
    this.heapF[i] = f;
  }

  private pop(): number {
    const top = this.heap[0]!;
    const lastK = this.heap[--this.heapSize]!;
    const lastF = this.heapF[this.heapSize]!;
    let i = 0;
    for (;;) {
      const l = i * 2 + 1;
      if (l >= this.heapSize) break;
      const r = l + 1;
      const c = r < this.heapSize && this.heapF[r]! < this.heapF[l]! ? r : l;
      if (this.heapF[c]! >= lastF) break;
      this.heap[i] = this.heap[c]!;
      this.heapF[i] = this.heapF[c]!;
      i = c;
    }
    this.heap[i] = lastK;
    this.heapF[i] = lastF;
    return top;
  }
}
