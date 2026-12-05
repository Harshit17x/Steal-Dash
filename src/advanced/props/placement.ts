/**
 * Finds free floor spots for physics props by reading the level's colliders.
 * Layout-agnostic: works on any map as long as floors are wide, thin AABBs.
 */
import type { AABB } from '../../core/Physics';

export interface AvoidPoint {
  x: number;
  z: number;
  r: number;
}

export interface FloorSpot {
  x: number;
  y: number; // floor top
  z: number;
}

export interface PlacementOptions {
  count: number;
  seed?: number;
  /** Min distance between props. */
  spacing?: number;
  /** Clearance from walls/other solids. */
  clearance?: number;
  /** Distance kept from floor edges. */
  edgeMargin?: number;
  /** Max attempts per prop. */
  attempts?: number;
}

/** Floors: wide (≥ 30 m² top) and thin (≤ 1.5 m tall) colliders. */
export function findFloors(colliders: readonly AABB[]): AABB[] {
  return colliders.filter((c) => {
    if (c.enabled === false) return false;
    const w = c.maxX - c.minX;
    const d = c.maxZ - c.minZ;
    const h = c.maxY - c.minY;
    return w * d >= 30 && h <= 1.5 && Math.min(w, d) >= 4;
  });
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function findFreeFloorSpots(
  colliders: readonly AABB[],
  avoid: readonly AvoidPoint[],
  opts: PlacementOptions
): FloorSpot[] {
  const floors = findFloors(colliders);
  if (floors.length === 0) return [];
  const rand = mulberry32(opts.seed ?? 1337);
  const spacing = opts.spacing ?? 2.4;
  const clearance = opts.clearance ?? 1.1;
  const edge = opts.edgeMargin ?? 1.6;
  const attempts = opts.attempts ?? 40;

  // Weight floors by area so big plazas get more props.
  const areas = floors.map((f) => Math.max(0, f.maxX - f.minX - edge * 2) * Math.max(0, f.maxZ - f.minZ - edge * 2));
  const total = areas.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];

  const out: FloorSpot[] = [];
  for (let n = 0; n < opts.count; n++) {
    for (let tries = 0; tries < attempts; tries++) {
      let pick = rand() * total;
      let fi = 0;
      while (fi < floors.length - 1 && pick > areas[fi]!) {
        pick -= areas[fi]!;
        fi++;
      }
      const f = floors[fi]!;
      const x = f.minX + edge + rand() * (f.maxX - f.minX - edge * 2);
      const z = f.minZ + edge + rand() * (f.maxZ - f.minZ - edge * 2);
      const y = f.maxY;
      if (!isClear(x, y, z, f, colliders, clearance)) continue;
      if (avoid.some((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < a.r * a.r)) continue;
      if (out.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < spacing * spacing)) continue;
      out.push({ x, y, z });
      break;
    }
  }
  return out;
}

function isClear(x: number, y: number, z: number, floor: AABB, colliders: readonly AABB[], clearance: number): boolean {
  for (const c of colliders) {
    if (c === floor || c.enabled === false) continue;
    // Only solids that rise above this floor within head height matter.
    if (c.maxY <= y + 0.05 || c.minY > y + 2.5) continue;
    if (x > c.minX - clearance && x < c.maxX + clearance && z > c.minZ - clearance && z < c.maxZ + clearance) {
      return false;
    }
  }
  return true;
}
