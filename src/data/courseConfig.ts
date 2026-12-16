/**
 * V4 D2 — Parkour vault courses (contract K2).
 *
 * Each vault is a closed building in the empty space next to a zone: one door
 * in the zone wall, a void floor (falling = respawn at the last checkpoint),
 * a route of platforms that climbs to a relic cage, and a one-way exit that
 * drops over the hub wall into the safe zone.
 *
 * Coordinates: world metres, Y up. Piece `y` is the TOP surface height.
 * Pieces are axis-aligned boxes (w along X, d along Z). Route order matters:
 * `CourseValidator` checks every consecutive hop with the real jump physics,
 * that no walk-only path reaches the cage, and that no hop skips ≥ 2 pieces.
 *
 * Authoring: use `CourseBuilder` (hop direction, edge gap, rise) so gaps are
 * exact; run `npm run courses:check` (AG-8 adds the second vault per zone).
 *
 * Blender naming for AG-5: `v4_course_<courseId>_p<index>` (+ `_col`).
 */
import type { Band } from '../advanced/parkour/JumpMetrics';

export type PieceKind = 'start' | 'platform' | 'beam' | 'ledge' | 'moving' | 'crumble' | 'bounce' | 'cage' | 'exit';

export interface PieceMove {
  axis: 'x' | 'y' | 'z';
  /** Travel distance from the authored position (one-way, metres). */
  dist: number;
  /** Seconds for a full back-and-forth. */
  period: number;
}

export interface CoursePiece {
  id: string;
  kind: PieceKind;
  /** Centre X/Z and TOP surface Y. */
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  /** Slab thickness below the top (visual + collider). */
  h: number;
  checkpoint?: boolean;
  move?: PieceMove;
  /** Bounce pads: launch velocity (m/s). */
  launch?: number;
  /** Crumble tiles: seconds before falling after being stepped on. */
  crumbleSec?: number;
}

export interface CourseHazard {
  kind: 'laser';
  /** Beam centre. */
  x: number;
  y: number;
  z: number;
  /** Beam runs along this axis for `len` metres. */
  axis: 'x' | 'z';
  len: number;
  onSec: number;
  offSec: number;
  /** Phase offset (s). */
  phase: number;
}

export interface CourseShell {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Wall top / roof height. */
  top: number;
  /** Falling below this (inside the shell) respawns at the last checkpoint. */
  voidY: number;
}

export interface CourseOpening {
  /** Wall of the shell: n = −Z (minZ), s = +Z (maxZ), w = −X, e = +X (minimap: −Z is up). */
  side: 'n' | 's' | 'e' | 'w';
  /** Centre along the wall (X for n/s walls, Z for e/w walls). */
  center: number;
  width: number;
  bottom: number;
  height: number;
}

export interface CourseDef {
  id: string;
  zone: 1 | 2 | 3;
  name: string;
  band: Band;
  shell: CourseShell;
  door: CourseOpening;
  exit: CourseOpening;
  /** Route order: start → … → cage → exit. */
  pieces: CoursePiece[];
  hazards: CourseHazard[];
  /** Landmark on the roof, visible from the hub (AG-4 replaces the blockout). */
  landmark: { kind: 'clock_tower' | 'crane_mast' | 'beacon_spire'; x: number; z: number; height: number };
  /** Rarities the cage can hold (rare+ live in vaults, commons on the street). */
  cageRarities: readonly ('rare' | 'epic' | 'legendary' | 'mythic')[];
}

// ---------------------------------------------------------------- builder

type Dir = '+x' | '-x' | '+z' | '-z';

export class CourseBuilder {
  readonly pieces: CoursePiece[] = [];
  private n = 0;

  constructor(private courseId: string, start: Omit<CoursePiece, 'id' | 'kind' | 'h'> & { h?: number }) {
    this.pieces.push({ id: this.nextId(), kind: 'start', h: 1, checkpoint: true, ...start });
  }

  private nextId(): string {
    return `${this.courseId}_p${this.n++}`;
  }

  get last(): CoursePiece {
    return this.pieces[this.pieces.length - 1]!;
  }

  /**
   * Place the next piece `gap` metres (edge to edge) from the last one in
   * direction `dir`, `dy` higher. `offset` shifts it sideways (perpendicular).
   */
  hop(dir: Dir, gap: number, dy: number, opts: Partial<Omit<CoursePiece, 'id' | 'x' | 'y' | 'z'>> & { offset?: number } = {}): this {
    const p = this.last;
    const w = opts.w ?? 2.4;
    const d = opts.d ?? 2.4;
    let x = p.x;
    let z = p.z;
    const off = opts.offset ?? 0;
    if (dir === '+x') { x = p.x + p.w / 2 + gap + w / 2; z += off; }
    if (dir === '-x') { x = p.x - p.w / 2 - gap - w / 2; z += off; }
    if (dir === '+z') { z = p.z + p.d / 2 + gap + d / 2; x += off; }
    if (dir === '-z') { z = p.z - p.d / 2 - gap - d / 2; x += off; }
    const { offset: _o, ...rest } = opts;
    void _o;
    this.pieces.push({ id: this.nextId(), kind: 'platform', h: 0.6, ...rest, w, d, x: round(x), y: round(p.y + dy), z: round(z) });
    return this;
  }
}

const round = (v: number) => Math.round(v * 1000) / 1000;

// ---------------------------------------------------------------- courses

/**
 * Z1 — "Clocktower Vault" (easy, 9 hops). Teaches: hop → longer hop → first
 * mantle, then combines them. Door: Z1 south wall at x −100. Exit: over the
 * hub west wall at z ≈ 46.
 */
function z1Vault(): CourseDef {
  const b = new CourseBuilder('z1v1', { x: -100, y: 0, z: 40.5, w: 6, d: 5 });
  b.hop('+z', 1.8, 0.4, { w: 2.6, d: 2.6 })
    .hop('+x', 2.0, 0.4)
    .hop('+x', 2.2, 0.3, { offset: 1.0 })
    .hop('+x', 2.0, 0.3, { w: 3.4, d: 3.4, checkpoint: true, offset: -1.0 })
    // teach the mantle: short gap, tall ledge
    .hop('+x', 1.0, 1.9, { kind: 'ledge', w: 2.6, d: 3.0 })
    .hop('+x', 2.3, 0)
    .hop('+x', 2.2, -0.3, { offset: -1.2 })
    .hop('+x', 2.0, 0.3, { w: 3.4, d: 3.4, checkpoint: true, offset: 1.2 })
    // combine: a gap straight into a mantle
    .hop('+x', 2.2, 0.2)
    .hop('+x', 1.4, 1.6, { kind: 'ledge', w: 3.0 })
    .hop('+x', 1.8, 0, { kind: 'cage', w: 4, d: 4 });
  const cage = b.last;
  b.hop('+x', 0, 0, { kind: 'exit', w: -43.5 - (cage.x + cage.w / 2), d: 3, h: 0.5 });
  return {
    id: 'z1v1',
    zone: 1,
    name: 'Clocktower Vault',
    band: 'easy',
    shell: { minX: -106, maxX: -46, minZ: 38, maxZ: 55, top: 10, voidY: -1.5 },
    door: { side: 'n', center: -100, width: 4, bottom: 0, height: 3.2 },
    exit: { side: 'e', center: b.last.z, width: 3, bottom: b.last.y, height: 3 },
    pieces: b.pieces,
    hazards: [],
    landmark: { kind: 'clock_tower', x: -50, z: 52, height: 26 },
    cageRarities: ['rare', 'epic'],
  };
}

/**
 * Z2 — "Crane Yard Vault" (medium, 9 hops). Adds crumble tiles and moving
 * platforms; the second lane runs higher so it can't be reached from the first.
 * Door: Z2 south wall at x −62. Exit: over the hub west wall at z ≈ −3.
 */
function z2Vault(): CourseDef {
  const b = new CourseBuilder('z2v1', { x: -62, y: 0, z: -14.5, w: 6, d: 3 });
  b.hop('+z', 1.6, 0.4, { w: 2.4, d: 2.4 })
    .hop('-x', 2.4, 0.4)
    .hop('-x', 2.2, 0.3, { kind: 'crumble', crumbleSec: 0.9 })
    .hop('+z', 1.4, 0.4, { w: 3.0, d: 2.6, checkpoint: true })
    .hop('+z', 1.2, 1.8, { kind: 'ledge', w: 2.6, d: 2.2 })
    .hop('+x', 2.4, 0.3, { kind: 'moving', move: { axis: 'z', dist: 1.6, period: 3.6 } })
    .hop('+x', 2.4, 0.2, { kind: 'crumble', crumbleSec: 0.8 })
    .hop('+x', 2.4, 0.3, { w: 3.0, d: 3.0, checkpoint: true })
    .hop('+x', 2.2, 0.3, { kind: 'cage', w: 3.2, d: 3.2 });
  const cage = b.last;
  b.hop('+x', 0, 0, { kind: 'exit', w: Math.max(2, -43.5 - (cage.x + cage.w / 2)), d: 3, h: 0.5 });
  return {
    id: 'z2v1',
    zone: 2,
    name: 'Crane Yard Vault',
    band: 'medium',
    shell: { minX: -73, maxX: -46, minZ: -16, maxZ: 1.5, top: 11, voidY: -1.5 },
    door: { side: 'n', center: -62, width: 4, bottom: 0, height: 3.2 },
    exit: { side: 'e', center: b.last.z, width: 3, bottom: b.last.y, height: 3 },
    pieces: b.pieces,
    hazards: [],
    landmark: { kind: 'crane_mast', x: -50, z: -12, height: 30 },
    cageRarities: ['epic', 'legendary'],
  };
}

/**
 * Z3 — "Beacon Vault" (hard, 13 hops). Adds narrow beams under timed laser
 * gates. Door: Z3 south wall at x 20. Exit: over the hub north wall at x ≈ 10.
 */
function z3Vault(): CourseDef {
  const b = new CourseBuilder('z3v1', { x: 20, y: 0, z: -28.5, w: 6, d: 3 });
  b.hop('+z', 1.2, 0.4, { w: 2.2, d: 2.2 })
    .hop('+x', 2.8, 0.4)
    .hop('+x', 1.0, 0, { kind: 'beam', w: 4.0, d: 0.6 })
    .hop('+x', 1.0, 0.3, { w: 3.0, d: 3.0, checkpoint: true })
    .hop('+x', 3.2, 0.3)
    .hop('+z', 2.6, 0.5, { kind: 'moving', move: { axis: 'x', dist: -2.5, period: 3.4 } })
    .hop('+z', 1.5, 1.8, { kind: 'ledge', w: 2.6, d: 2.2 })
    .hop('-x', 1.0, 0, { kind: 'beam', w: 4.5, d: 0.55 })
    .hop('-x', 1.0, 0, { w: 3.0, d: 3.0, checkpoint: true })
    .hop('-x', 3.3, 0.3, { kind: 'crumble', crumbleSec: 0.7 })
    .hop('-x', 3.2, 0.3, { kind: 'moving', move: { axis: 'z', dist: 1.5, period: 3.0 } })
    .hop('-x', 1.0, 0, { kind: 'beam', w: 3.6, d: 0.5 })
    .hop('-x', 1.2, 0.2, { kind: 'cage', w: 3.4, d: 3.4 });
  const cage = b.last;
  b.hop('+z', 0, 0, { kind: 'exit', w: 3, d: Math.max(2, -9.5 - (cage.z + cage.d / 2)), h: 0.5 });
  const beams = b.pieces.filter((p) => p.kind === 'beam');
  const beam1 = beams[0]!;
  const beam3 = beams[beams.length - 1]!;
  return {
    id: 'z3v1',
    zone: 3,
    name: 'Beacon Vault',
    band: 'hard',
    shell: { minX: 6, maxX: 45, minZ: -30, maxZ: -12, top: 12, voidY: -1.5 },
    door: { side: 'n', center: 20, width: 4, bottom: 0, height: 3.2 },
    exit: { side: 's', center: b.last.x, width: 3, bottom: b.last.y, height: 3 },
    pieces: b.pieces,
    hazards: [
      { kind: 'laser', x: beam1.x, y: beam1.y + 0.9, z: beam1.z, axis: 'z', len: 2.4, onSec: 1.2, offSec: 1.4, phase: 0 },
      { kind: 'laser', x: beam3.x, y: beam3.y + 0.9, z: beam3.z, axis: 'z', len: 2.4, onSec: 1.0, offSec: 1.5, phase: 0.7 },
    ],
    landmark: { kind: 'beacon_spire', x: 41, z: -14, height: 34 },
    cageRarities: ['legendary', 'mythic'],
  };
}

/**
 * Z1 #2 — "Foundry Climb" (easy, 9 hops). Vertical switchback climbing over the
 * entrance tier so speed or sideways shortcuts stay impossible.
 * Door: Z1 east-south wall at z = 28. Exit: over the hub west wall at z ≈ 32.
 */
function z1Vault2(): CourseDef {
  const b = new CourseBuilder('z1v2', { x: -58.5, y: 0, z: 28.0, w: 3.6, d: 3.2 });
  b.hop('+x', 1.8, 0.4, { w: 2.2, d: 2.2 })
    .hop('+x', 2.0, 0.4, { w: 2.2, d: 2.2 })
    .hop('+z', 1.8, 0.5, { w: 2.6, d: 2.6, checkpoint: true })
    .hop('+z', 1.0, 1.9, { kind: 'ledge', w: 2.4, d: 2.2 })
    .hop('-x', 2.0, 0.3, { w: 2.2, d: 2.2 })
    .hop('-x', 2.0, 0.4, { w: 2.4, d: 2.4, checkpoint: true })
    .hop('-z', 1.0, 2.1, { kind: 'ledge', w: 2.4, d: 2.2 })
    .hop('+x', 2.0, 0.3, { w: 2.2, d: 2.2 })
    .hop('+x', 1.8, 0.3, { kind: 'cage', w: 3.2, d: 3.2 });
  const cage = b.last;
  b.hop('+x', 0, 0, { kind: 'exit', w: Math.max(2, -43.5 - (cage.x + cage.w / 2)), d: 3.0, h: 0.5 });
  return {
    id: 'z1v2',
    zone: 1,
    name: 'Foundry Climb',
    band: 'easy',
    shell: { minX: -60, maxX: -46, minZ: 24.5, maxZ: 36.9, top: 11.5, voidY: -1.5 },
    door: { side: 'w', center: 28.0, width: 4, bottom: 0, height: 3.2 },
    exit: { side: 'e', center: b.last.z, width: 3, bottom: b.last.y, height: 3 },
    pieces: b.pieces,
    hazards: [],
    landmark: { kind: 'clock_tower', x: -52, z: 31, height: 22 },
    cageRarities: ['rare', 'epic'],
  };
}

/**
 * Z2 #2 — "Pendulum Vault" (medium, 9 hops). Combines crumbles, moving sweep and
 * a narrow beam drop into Z1 north court.
 * Door: Z2 south-west wall at x = -86.5. Exit: South over Z1 north wall at z ≈ 4.
 */
function z2Vault2(): CourseDef {
  const b = new CourseBuilder('z2v2', { x: -86.5, y: 0, z: -14.0, w: 5.0, d: 3.0 });
  b.hop('-x', 2.0, 0.4, { w: 2.4, d: 2.4 })
    .hop('-x', 2.5, 0.3, { kind: 'crumble', crumbleSec: 0.85, w: 2.4, d: 2.4 })
    .hop('-x', 2.4, 0.4, { kind: 'moving', move: { axis: 'z', dist: 1.6, period: 3.4 }, w: 2.4, d: 2.4 })
    .hop('+z', 1.8, 0.3, { w: 3.0, d: 3.0, checkpoint: true })
    .hop('+z', 1.2, 1.8, { kind: 'ledge', w: 2.6, d: 2.4 })
    .hop('+z', 1.0, 0.0, { kind: 'beam', w: 0.6, d: 3.6 })
    .hop('+x', 2.2, 0.3, { w: 3.0, d: 3.0, checkpoint: true })
    .hop('+x', 2.6, 0.4, { kind: 'crumble', crumbleSec: 0.75, w: 2.4, d: 2.4 })
    .hop('+x', 2.5, 0.4, { kind: 'cage', w: 3.2, d: 3.2 });
  const cage = b.last;
  b.hop('+z', 0, 0, { kind: 'exit', w: 3.0, d: Math.max(2, 4.0 - (cage.z + cage.d / 2)), h: 0.5 });
  return {
    id: 'z2v2',
    zone: 2,
    name: 'Pendulum Vault',
    band: 'medium',
    shell: { minX: -108, maxX: -82.5, minZ: -16, maxZ: 1.5, top: 11.5, voidY: -1.5 },
    door: { side: 'n', center: -86.5, width: 4, bottom: 0, height: 3.2 },
    exit: { side: 's', center: b.last.x, width: 3, bottom: b.last.y, height: 3 },
    pieces: b.pieces,
    hazards: b.pieces.filter(piece => piece.kind === 'beam').map(piece => ({
      kind:'laser', x:piece.x, y:piece.y+.9, z:piece.z, axis:'x', len:2.6, onSec:1, offSec:2.1, phase:0,
    })),
    landmark: { kind: 'crane_mast', x: -98, z: -8, height: 25 },
    cageRarities: ['epic', 'legendary'],
  };
}

/**
 * Z3 #2 — "Citadel Spire Vault" (hard, 11 hops). Full combine vault with narrow
 * beams under timed laser gates, moving decks and crisp crumbles.
 * Door: Z3 east wall at z = -46. Exit: West back into Z3 south-east at x ≈ 27.5.
 */
function z3Vault2(): CourseDef {
  const b = new CourseBuilder('z3v2', { x: 32.0, y: 0, z: -46.0, w: 4.0, d: 3.6 });
  b.hop('+x', 2.6, 0.4, { w: 2.2, d: 2.2 })
    .hop('+x', 1.2, 0.0, { kind: 'beam', w: 4.2, d: 0.55 })
    .hop('+x', 1.4, 0.4, { w: 3.0, d: 3.0, checkpoint: true })
    .hop('-z', 1.4, 1.8, { kind: 'ledge', w: 2.6, d: 2.4 })
    .hop('+x', 2.4, 0.4, { kind: 'moving', move: { axis: 'z', dist: 1.6, period: 3.2 }, w: 2.4, d: 2.4 })
    .hop('+z', 2.8, 0.4, { kind: 'crumble', crumbleSec: 0.7, w: 2.4, d: 2.4 })
    .hop('+z', 2.6, 0.4, { w: 3.0, d: 3.0, checkpoint: true })
    .hop('+z', 1.4, 1.6, { kind: 'ledge', w: 2.6, d: 2.6 })
    .hop('-x', 1.2, 0.0, { kind: 'beam', w: 4.4, d: 0.5 })
    .hop('-x', 2.8, 0.2, { kind: 'crumble', crumbleSec: 0.65, w: 2.4, d: 2.4 })
    .hop('-x', 2.8, 0.2, { kind: 'cage', w: 3.4, d: 3.4 });
  const cage = b.last;
  b.hop('-x', 0, 0, { kind: 'exit', w: Math.max(2, cage.x - cage.w / 2 - 27.5), d: 3.0, h: 0.5 });
  const beams = b.pieces.filter((p) => p.kind === 'beam');
  const beam1 = beams[0]!;
  const beam2 = beams[1]!;
  return {
    id: 'z3v2',
    zone: 3,
    name: 'Citadel Spire Vault',
    band: 'hard',
    shell: { minX: 30, maxX: 56, minZ: -55, maxZ: -31.1, top: 12.5, voidY: -1.5 },
    door: { side: 'w', center: -46.0, width: 4, bottom: 0, height: 3.2 },
    exit: { side: 'w', center: b.last.z, width: 3, bottom: b.last.y, height: 3 },
    pieces: b.pieces,
    hazards: [
      { kind: 'laser', x: beam1.x, y: beam1.y + 0.9, z: beam1.z, axis: 'z', len: 2.4, onSec: 1.35, offSec: 1.25, phase: 0.2 },
      { kind: 'laser', x: beam2.x, y: beam2.y + 0.9, z: beam2.z, axis: 'z', len: 2.4, onSec: 1.3, offSec: 1.25, phase: 0.8 },
    ],
    landmark: { kind: 'beacon_spire', x: 50, z: -36, height: 30 },
    cageRarities: ['legendary', 'mythic'],
  };
}

export const COURSES: readonly CourseDef[] = [
  z1Vault(),
  z2Vault(),
  z3Vault(),
  z1Vault2(),
  z2Vault2(),
  z3Vault2(),
];
export const COURSE_BY_ID: Record<string, CourseDef> = Object.fromEntries(COURSES.map((c) => [c.id, c]));
