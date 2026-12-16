import type { AABB } from '../../core/Physics';
import { CREAM, GOLD, paving, railing, Scenery, shore, solid, TAU, WHITE } from './Scenery';

const palettes = {
  z1: { wall: 0xffe0ab, base: 0xd69860, trim: GOLD, accent: 0x11af69, tile: 0xffe5bc },
  z2: { wall: 0x68b5bc, base: 0x216e83, trim: 0x8dfdfa, accent: 0xffab13, tile: 0x97b8c6 },
  z3: { wall: 0xa985dc, base: 0x5e3581, trim: GOLD, accent: 0xe297ff, tile: 0xd8b8f2 },
};

// Match the baked collision boxes precisely, including gaps for course doors.
export function architecture(s: Scenery, name: string, b: AABB, blocks: AABB[]): void {
  const x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ, h = b.maxY - b.minY;
  const zone = name.includes('_z1_') ? 'z1' : name.includes('_z2_') ? 'z2' : 'z3';
  const p = palettes[zone];
  if (name.includes('_bridge_')) {
    const horizontal = w > d;
    const bridge = s.at(x, 0, z, horizontal ? 0 : Math.PI / 2);
    const length = Math.max(w, d);
    const tint = zone === 'z3' ? 0xb662f9 : p.trim;
    paving(bridge, 0, 0, length, 8, p.base, p.tile, 2);
    for (const side of [-1, 1]) {
      if (zone === 'z3' && !horizontal && side === -1) {
        // Only the central eight metres meet the cross-bridge from Laser Hall.
        const span = (length - 8) / 2;
        for (const end of [-1, 1]) {
          const offset = end * (4 + span / 2);
          railing(bridge.at(offset, 0, -3.85), span, tint, CREAM);
          blocks.push(solid(x - 3.85, z - offset, 0.52, span, 0.94));
        }
        continue;
      }
      railing(bridge.at(0, 0, side * 3.85), length, tint, zone === 'z2' ? p.wall : CREAM);
      blocks.push(horizontal ? solid(x, z + side * 3.85, length, 0.52, 0.94)
        : solid(x + side * 3.85, z, 0.52, length, 0.94));
    }
    return;
  }
  if (name.endsWith('_floor')) {
    paving(s, x, z, Math.round(w), Math.round(d), p.base, p.tile, 2.5);
    return;
  }
  if (name.includes('pillar') || name.includes('ramp') || name.includes('catwalk') || name.endsWith('dais')) {
    s.box(p.wall, x, (b.maxY + b.minY) / 2, z, w, h, d);
    s.box(p.trim, x, b.maxY - 0.075, z, w + 0.1, 0.14, d + 0.1);
    if (name.includes('pillar')) {
      s.box(p.base, x, 0.23, z, w + 0.21, 0.46, d + 0.21);
      s.box(p.accent, x, b.maxY - 0.45, z, w + 0.04, 0.25, d + 0.04);
    } else if (name.endsWith('dais') || name.includes('catwalk')) {
      s.box(p.base, x, b.maxY, z, w - 0.4, 0.04, d - 0.4);
    }
    return;
  }
  const len = Math.max(w, d), depth = Math.min(w, d);
  const wall = s.at(x, 0, z, w > d ? 0 : Math.PI / 2);
  wall.box(p.wall, 0, (b.maxY + b.minY) / 2, 0, len, h, depth);
  wall.box(p.base, 0, 0.48, 0, len, 0.96, depth + 0.2);
  wall.box(p.trim, 0, b.maxY - 0.17, 0, len, 0.34, depth + 0.26);
  wall.box(p.accent, 0, b.maxY - 0.72, 0, len, 0.28, depth + 0.06);
  for(let y=1.35;y<b.maxY-.92;y+=1.2) wall.box(p.base,0,y,0,len,.04,depth+.016);
  const n = Math.floor(len / 5);
  for (let i = 0; i < n; i++) {
    const dx = len * ((i + 0.5) / n - 0.5);
    wall.box(p.base, dx, b.maxY * 0.5, 0, 0.72, b.maxY, depth + 0.21);
    wall.box(p.trim, dx, b.maxY, 0, 0.86, 0.44, depth + 0.45);
  }
  if (name.includes('west') || name.includes('north') || name.endsWith('south')) shore(wall, len);
}

export const TUNNELS = [
  { id: 'bank', x: -108.5, z: 30, yaw: Math.PI / 2, exitX: -63, exitZ: 14, facing: -Math.PI / 2 },
  { id: 'laser', x: -65, z: -54.5, yaw: 0, exitX: -39, exitZ: -28, facing: Math.PI },
  { id: 'citadel', x: -10, z: -72.5, yaw: 0, exitX: -7, exitZ: -33, facing: Math.PI },
] as const;

function tunnelArch(s: Scenery): void {
  s.box(0x084434, 0, 1.53, 0, 3.76, 3.06, 0.26);
  s.disc(0x084434, 0, 3, 0, 1.88, 0.26);
  for (const side of [-1, 1]) {
    s.box(0x40fd93, side * 1.79, 1.45, 0, 0.24, 2.9, 0.43);
    s.box(GOLD, side * 2.16, 1.45, 0, 0.5, 2.9, 0.61);
    s.box(WHITE, 0, 2.07 + side * 0.35, 0.18, 0.29, 1.26, 0.14, 0, 0, side * Math.PI / 3);
  }
  for (let i = 0; i <= 10; i++) {
    const a = (i - 5) * TAU / 20;
    s.box(0x40fd93, 1.8 * Math.sin(a), 2.9 + 1.8 * Math.cos(a), 0, 0.63, 0.23, 0.46, 0, 0, -a);
    s.box(GOLD, 2.17 * Math.sin(a), 2.9 + 2.17 * Math.cos(a), 0, 0.69, 0.53, 0.61, 0, 0, -a);
  }
}

export function entryArch(s: Scenery, trim: number, base: number, top: number): void {
  for (const sign of [-1, 1]) {
    s.box(base, sign * 4.39, top / 2, 0, 0.88, top, 1.1);
    s.box(trim, sign * 4.39, top / 2, 0, 0.32, top, 1.3);
    s.box(trim, sign * 4.39, top + 0.76, 0, 1.4, 0.58, 1.55);
  }
  s.box(base, 0, top, 0, 9.6, 1.51, 1.16);
  s.box(trim, 0, top + 0.84, 0, 9.95, 0.22, 1.41);
  s.box(trim, 0, top - 0.84, 0, 9.58, 0.22, 1.41);
}

export function escapeTunnels(s: Scenery): void {
  for (const t of TUNNELS) {
    tunnelArch(s.at(t.x, 0, t.z, t.yaw));
    const alongX = t.id === 'bank';
    const out = s.at(t.exitX + (alongX ? 1.54 : 0), 0, t.exitZ + (alongX ? 0 : 1.44), alongX ? -Math.PI / 2 : Math.PI);
    tunnelArch(out);
  }
}
