/**
 * V4 D2 — Course validator (contract K2). Pure: no Three.js, no DOM.
 *
 * A. Every consecutive hop is reachable with the real jump integrator at base
 *    run speed AND under the course air-speed cap, with a fairness margin, and
 *    its edge gap fits the course's difficulty band.
 * B. No walk-only path reaches the cage: starting at the start pad and only
 *    stepping (no jumps) between touching pieces, the cage must stay out of
 *    reach. (This is the "walk sideways to the relic" bug, as a test.)
 * C. No unintended shortcut: no jump (even with generous credit at the air
 *    cap) can skip two or more route pieces.
 * D. Shell: every piece (except the exit bridge) is inside the shell, walls
 *    are taller than anything reachable, and there are checkpoints.
 */
import type { CourseDef, CoursePiece } from '../../data/courseConfig';
import {
  BASE_RUN_SPEED,
  COURSE_AIR_SPEED_CAP,
  GAP_BANDS,
  MAX_DROP,
  MAX_RISE,
  MANTLE_REACH,
  PEAK_HEIGHT,
  STEP_UP,
  canClear,
} from './JumpMetrics';

export interface CourseIssue {
  check: 'A' | 'B' | 'C' | 'D';
  piece?: string;
  message: string;
}

export interface CourseReport {
  id: string;
  ok: boolean;
  issues: CourseIssue[];
  hops: { from: string; to: string; gap: number; dy: number }[];
}

/** Axis-aligned XZ footprint of a piece at a moving offset `t` (0..1 along its travel). */
function rect(p: CoursePiece, t = 0): { minX: number; maxX: number; minZ: number; maxZ: number; y: number } {
  let x = p.x;
  let z = p.z;
  let y = p.y;
  if (p.move) {
    const o = p.move.dist * t;
    if (p.move.axis === 'x') x += o;
    else if (p.move.axis === 'z') z += o;
    else y += o;
  }
  return { minX: x - p.w / 2, maxX: x + p.w / 2, minZ: z - p.d / 2, maxZ: z + p.d / 2, y };
}

function rectGap(a: ReturnType<typeof rect>, b: ReturnType<typeof rect>): number {
  const dx = Math.max(0, Math.max(a.minX, b.minX) - Math.min(a.maxX, b.maxX));
  const dz = Math.max(0, Math.max(a.minZ, b.minZ) - Math.min(a.maxZ, b.maxZ));
  return Math.hypot(dx, dz);
}

/** Closest approach between two pieces over their motion (both moving pieces sampled). */
export function pieceGap(a: CoursePiece, b: CoursePiece): { gap: number; dy: number } {
  const ts = [0, 0.25, 0.5, 0.75, 1];
  let best = { gap: Infinity, dy: 0 };
  for (const ta of a.move ? ts : [0]) {
    for (const tb of b.move ? ts : [0]) {
      const ra = rect(a, ta);
      const rb = rect(b, tb);
      const g = rectGap(ra, rb);
      if (g < best.gap) best = { gap: g, dy: rb.y - ra.y };
    }
  }
  return best;
}

export function validateCourse(c: CourseDef): CourseReport {
  const issues: CourseIssue[] = [];
  const hops: CourseReport['hops'] = [];
  const P = c.pieces;
  const band = GAP_BANDS[c.band];

  // ---- A: consecutive hops
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1]!;
    const b = P[i]!;
    if (b.kind === 'exit') continue; // the exit bridge is walked onto
    const { gap, dy } = pieceGap(a, b);
    hops.push({ from: a.id, to: b.id, gap: round(gap), dy: round(dy) });
    if (gap <= 0.05 && Math.abs(dy) <= STEP_UP) continue; // touching walk step
    const mantle = b.kind === 'ledge';
    const vy0 = a.kind === 'bounce' ? a.launch : undefined;
    if (gap > GAP_BANDS.reject) issues.push({ check: 'A', piece: b.id, message: `gap ${gap.toFixed(2)} m exceeds the hard limit ${GAP_BANDS.reject} m` });
    else if (gap > band && a.kind !== 'bounce') issues.push({ check: 'A', piece: b.id, message: `gap ${gap.toFixed(2)} m is above the ${c.band} band (${band} m)` });
    if (dy > (mantle ? PEAK_HEIGHT + MANTLE_REACH - 0.05 : MAX_RISE) && a.kind !== 'bounce') {
      issues.push({ check: 'A', piece: b.id, message: `rise ${dy.toFixed(2)} m too high${mantle ? ' even with a mantle' : ' (use a ledge)'}` });
    }
    if (dy < -MAX_DROP) issues.push({ check: 'A', piece: b.id, message: `drop ${(-dy).toFixed(2)} m too deep` });
    for (const v of [BASE_RUN_SPEED, COURSE_AIR_SPEED_CAP]) {
      if (!canClear(gap + REACH_MARGIN_A, dy, v, { mantle, vy0 })) {
        issues.push({ check: 'A', piece: b.id, message: `unreachable at ${v} m/s: gap ${gap.toFixed(2)} m, rise ${dy.toFixed(2)} m` });
        break;
      }
    }
  }

  // ---- B: walk-only reachability (start → cage without jumping)
  const walkAdj = (a: CoursePiece, b: CoursePiece) => {
    const { gap, dy } = pieceGap(a, b);
    return gap <= 0.3 && Math.abs(dy) <= STEP_UP;
  };
  const cageIdx = P.findIndex((p) => p.kind === 'cage');
  if (cageIdx < 0) issues.push({ check: 'B', message: 'no cage piece' });
  else {
    const seen = new Set<number>([0]);
    const stack = [0];
    while (stack.length) {
      const i = stack.pop()!;
      for (let j = 0; j < P.length; j++) {
        if (seen.has(j) || P[j]!.kind === 'exit') continue;
        if (walkAdj(P[i]!, P[j]!)) {
          seen.add(j);
          stack.push(j);
        }
      }
    }
    if (seen.has(cageIdx)) issues.push({ check: 'B', piece: P[cageIdx]!.id, message: 'the cage can be reached without a single jump' });
  }

  // ---- C: shortcuts skipping ≥ 2 pieces
  for (let i = 0; i < P.length; i++) {
    for (let j = i + 3; j < P.length; j++) {
      if (P[j]!.kind === 'exit' || P[i]!.kind === 'exit') continue;
      const { gap, dy } = pieceGap(P[i]!, P[j]!);
      const mantle = P[j]!.kind === 'ledge' || dy > PEAK_HEIGHT;
      if (canClear(gap, dy, COURSE_AIR_SPEED_CAP, { mantle, generous: true })) {
        issues.push({ check: 'C', piece: P[j]!.id, message: `shortcut: ${P[i]!.id} → ${P[j]!.id} skips ${j - i - 1} pieces (gap ${gap.toFixed(2)} m, rise ${dy.toFixed(2)} m)` });
      }
    }
  }

  // ---- D: shell, checkpoints
  const s = c.shell;
  let topY = 0;
  for (const p of P) {
    if (p.kind === 'exit') continue;
    const r = rect(p, p.move ? 1 : 0);
    const r0 = rect(p, 0);
    for (const q of [r, r0]) {
      if (q.minX < s.minX - 0.01 || q.maxX > s.maxX + 0.01 || q.minZ < s.minZ - 0.01 || q.maxZ > s.maxZ + 0.01) {
        // The start pad may poke through the door into the zone.
        if (p.kind !== 'start') issues.push({ check: 'D', piece: p.id, message: 'outside the vault shell' });
      }
    }
    topY = Math.max(topY, r.y, r0.y);
  }
  if (s.top < topY + PEAK_HEIGHT + MANTLE_REACH + 1) issues.push({ check: 'D', message: `walls (${s.top} m) are too low for the highest piece (${topY.toFixed(1)} m)` });
  const cps = P.filter((p) => p.checkpoint).length;
  if (cps < 3) issues.push({ check: 'D', message: `${cps} checkpoints (need ≥ 3)` });
  if (P[0]?.kind !== 'start') issues.push({ check: 'D', message: 'first piece must be the start pad' });
  if (P[P.length - 1]?.kind !== 'exit') issues.push({ check: 'D', message: 'last piece must be the exit bridge' });

  return { id: c.id, ok: issues.length === 0, issues, hops };
}

/** Extra edge distance the physics check demands on designed hops. */
const REACH_MARGIN_A = 0.3;

const round = (v: number) => Math.round(v * 100) / 100;

export function formatReport(r: CourseReport): string {
  const head = `${r.ok ? 'PASS' : 'FAIL'} ${r.id} (${r.hops.length} hops)`;
  return [head, ...r.issues.map((i) => `  [${i.check}] ${i.piece ? `${i.piece}: ` : ''}${i.message}`)].join('\n');
}
