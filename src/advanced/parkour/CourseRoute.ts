/**
 * V4 D6 traversal links through parkour courses: the guide follows the piece
 * sequence (the designed route) and marks every hop that needs a jump, so the
 * arrows never point across a gap the player can't clear.
 */
import type { CourseDef } from '../../data/courseConfig';
import { pieceGap } from './CourseValidator';

export interface RoutePoint {
  x: number;
  y: number;
  z: number;
  /** The segment ending at this point is a jump (draw a parabola, not ground chevrons). */
  jump?: boolean;
}

/** Index of the piece the point stands on (or the nearest piece centre). */
export function pieceIndexAt(c: CourseDef, x: number, y: number, z: number): number {
  let best = 0;
  let bd = Infinity;
  c.pieces.forEach((p, i) => {
    const onTop = Math.abs(x - p.x) <= p.w / 2 + 0.3 && Math.abs(z - p.z) <= p.d / 2 + 0.3 && Math.abs(y - p.y) < 1.2;
    const d = onTop ? -1 : Math.hypot(x - p.x, z - p.z) + Math.abs(y - p.y) * 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/** Piece-by-piece route from piece `from` to the cage (or to the exit after the cage). */
export function courseRoute(c: CourseDef, from: number, to: 'cage' | 'exit' = 'cage'): RoutePoint[] {
  const cageI = c.pieces.findIndex((p) => p.kind === 'cage');
  const endI = to === 'exit' ? c.pieces.length - 1 : cageI >= 0 ? cageI : c.pieces.length - 1;
  const out: RoutePoint[] = [];
  const step = from <= endI ? 1 : -1;
  for (let i = from; step > 0 ? i <= endI : i >= endI; i += step) {
    const p = c.pieces[i]!;
    let jump = false;
    if (i !== from) {
      const prev = c.pieces[i - step]!;
      const g = pieceGap(prev, p);
      jump = g.gap > 0.25 || Math.abs(g.dy) > 0.4;
    }
    out.push({ x: p.x, y: p.y, z: p.z, jump });
  }
  return out;
}

/** Point just outside the course door (where street routes hand over to the course). */
export function doorApproach(c: CourseDef, out = 2.5): { x: number; z: number } {
  const s = c.shell;
  const d = c.door;
  if (d.side === 'n') return { x: d.center, z: s.minZ - out };
  if (d.side === 's') return { x: d.center, z: s.maxZ + out };
  if (d.side === 'w') return { x: s.minX - out, z: d.center };
  return { x: s.maxX + out, z: d.center };
}
