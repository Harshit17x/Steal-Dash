export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  enabled?: boolean;
  /** Solid to characters, with a visual cutaway where it crosses the camera. */
  cameraCutaway?: boolean;
}

export interface CapsuleCollider {
  x: number;
  y: number; // Bottom feet Y
  z: number;
  radius: number;
  height: number; // Total capsule height
}

export interface CollisionResult {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  hitCeiling: boolean;
  hitWall: boolean;
}

/**
 * Resolves a vertical capsule (feet at y, top at y + height) against static AABBs.
 * Supports smooth step-up onto low ledges/stairs and separate vertical/horizontal sliding.
 */
export interface ResolveOptions {
  /** Feet Y before this tick's integration. Lets a fast fall land on a ledge instead of being shoved sideways off it. */
  prevY?: number;
  /** Extra distance below the feet that still counts as ground (keeps the player glued to stairs/ramps when walking down). */
  snapDown?: number;
}

export const DEFAULT_STEP_UP = 0.4;

export function resolveCapsuleAABBs(
  capsule: CapsuleCollider,
  velY: number,
  colliders: readonly AABB[],
  stepUpHeight = DEFAULT_STEP_UP,
  opts: ResolveOptions = {}
): CollisionResult {
  const prevY = opts.prevY ?? capsule.y;
  const snapDown = Math.max(0.04, opts.snapDown ?? 0.04);
  let x = capsule.x;
  let y = capsule.y;
  let z = capsule.z;
  const r = capsule.radius;
  const h = capsule.height;
  let grounded = false;
  let hitCeiling = false;
  let hitWall = false;

  // 1. Horizontal resolution (XZ) against active colliders
  for (const box of colliders) {
    if (box.enabled === false) continue;

    // Vertical overlap check (skip boxes completely above head or below feet)
    if (y + h <= box.minY + 0.01 || y >= box.maxY - 0.01) continue;

    // Falling onto this box from above: treat it as a landing (vertical pass), not a wall.
    if (velY <= 0 && prevY >= box.maxY - 0.02) continue;

    // Step-up check: if top of box is within stepUpHeight of feet and player isn't rising steeply
    const stepDelta = box.maxY - y;
    if (stepDelta > 0 && stepDelta <= stepUpHeight && velY <= 2.5) {
      // Check XZ overlap before stepping up
      const closestX = Math.max(box.minX, Math.min(x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
      const dx = x - closestX;
      const dz = z - closestZ;
      if (dx * dx + dz * dz < r * r) {
        y = box.maxY;
        grounded = true;
        continue;
      }
    }

    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < r * r) {
      hitWall = true;
      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = r - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        // Center inside AABB: push out along shallowest axis
        const penLeft = Math.abs(x - box.minX);
        const penRight = Math.abs(box.maxX - x);
        const penBack = Math.abs(z - box.minZ);
        const penFront = Math.abs(box.maxZ - z);
        const minPen = Math.min(penLeft, penRight, penBack, penFront);
        if (minPen === penLeft) x = box.minX - r;
        else if (minPen === penRight) x = box.maxX + r;
        else if (minPen === penBack) z = box.minZ - r;
        else z = box.maxZ + r;
      }
    }
  }

  // 2. Vertical resolution (ground & ceiling)
  for (const box of colliders) {
    if (box.enabled === false) continue;

    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    if (dx * dx + dz * dz >= (r * 0.92) * (r * 0.92)) continue;

    // Ground landing
    const cameFromAbove = prevY >= box.maxY - 0.02;
    if (velY <= 0 && y <= box.maxY + snapDown && (y >= box.maxY - 0.65 || cameFromAbove)) {
      // Pick the highest supporting surface when several overlap.
      if (!grounded || box.maxY > y) y = box.maxY;
      grounded = true;
    } else if (velY > 0 && y + h >= box.minY && y < box.minY) {
      y = box.minY - h;
      hitCeiling = true;
    }
  }

  return { x, y, z, grounded, hitCeiling, hitWall };
}

export function capsuleIntersectsAABB(capsule: CapsuleCollider, box: AABB): boolean {
  if (box.enabled === false) return false;
  if (capsule.y + capsule.height < box.minY || capsule.y > box.maxY) {
    return false;
  }
  const closestX = Math.max(box.minX, Math.min(capsule.x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(capsule.z, box.maxZ));
  const dx = capsule.x - closestX;
  const dz = capsule.z - closestZ;
  return dx * dx + dz * dz <= capsule.radius * capsule.radius;
}

export function pointInsideAABB(x: number, y: number, z: number, box: AABB): boolean {
  if (box.enabled === false) return false;
  return (
    x >= box.minX &&
    x <= box.maxX &&
    y >= box.minY &&
    y <= box.maxY &&
    z >= box.minZ &&
    z <= box.maxZ
  );
}
