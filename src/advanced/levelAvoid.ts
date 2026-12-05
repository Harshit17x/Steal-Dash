/**
 * Turns level nodes into "keep props away" circles so physics props never
 * spawn on pads, pedestals, loot spawns, hazards, launch pads or bot paths.
 * Reads optional fields defensively so V2 level changes don't break it.
 */
import type { LoadedLevel } from '../world/LevelLoader';
import type { AvoidPoint } from './props/placement';

export function buildAdvancedAvoidPoints(level: LoadedLevel): AvoidPoint[] {
  const out: AvoidPoint[] = [];
  const add = (p: { x: number; z: number } | undefined, r: number) => {
    if (p) out.push({ x: p.x, z: p.z, r });
  };

  add(level.playerSpawn, 3.5);
  level.pads?.forEach((pad) => add(pad.position, Math.max(pad.size.x, pad.size.z) / 2 + 1.4));
  level.builds?.forEach((b) =>
    b.colliders.forEach((c) =>
      out.push({ x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, r: Math.hypot(c.maxX - c.minX, c.maxZ - c.minZ) / 2 + 1 })
    )
  );
  level.pedestals?.forEach((p) => add(p.position, 1.8));
  for (const list of [level.spawnsZ1, level.spawnsZ2, level.spawnsZ3]) list?.forEach((p) => add(p, 1.8));
  level.hazards?.forEach((h) => {
    const reach = Math.max(h.size.x, h.size.z) / 2 + (h.axis === 'y' ? 0 : h.range ?? 0) + 1.6;
    add(h.basePosition, reach);
  });
  level.launchPads?.forEach((l) => add(l.position, 2.8));
  level.grappleNodes?.forEach((g) => add(g.position, 1.6));
  level.hubInteractables?.forEach((n) => add(n.position, (n.radius ?? 1.5) + 1.2));
  level.rivalBases?.forEach((b) => add(b.position, 4.5));
  level.botWaypoints?.forEach((p) => add(p, 1.2));
  level.wardenWaypoints?.forEach((p) => add(p, 1.2));
  return out;
}

/** Hazard danger circles only (guide arrows route around these when they can). */
export function buildHazardAvoidPoints(level: LoadedLevel): AvoidPoint[] {
  const out: AvoidPoint[] = [];
  level.hazards?.forEach((h) => {
    if (h.kind === 'platform' || h.kind === 'crumble') return;
    const reach = Math.max(h.size.x, h.size.z) / 2 + (h.axis === 'y' ? 0 : h.range ?? 0) + 0.8;
    out.push({ x: h.basePosition.x, z: h.basePosition.z, r: Math.min(reach, 6) });
  });
  return out;
}
