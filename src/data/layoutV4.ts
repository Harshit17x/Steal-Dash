/**
 * V4 D7 — Layout blueprint (contract K1). See md/V4_LAYOUT.md for the diagram.
 *
 * V4 keeps the V3 zone frame (hub + 3 zones, all tests/coordinates stay valid)
 * and fills the dead space *between* zones with the three parkour vaults, each
 * topped by a landmark visible from the hub. Vault exits drop over the hub wall
 * into the safe zone, so the map reads as hub-and-spoke with short loops.
 *
 * Everything here is derived from `courseConfig` where possible so the art
 * (AG-4/5/6) and the runtime can't drift apart.
 */
import { COURSES, type CourseDef, type CourseOpening } from './courseConfig';

/** Vault-House tower behind the player's pedestal yard (AG-3 builds floors here). */
export const HOUSE_TOWER = {
  /** Centre of the footprint at ground level. */
  x: 0,
  z: 52.5,
  width: 14,
  depth: 8,
  floorHeight: 4,
  /** The house terminal (open the House shop) in front of the tower. */
  terminal: { x: 0, y: 0, z: 47.6 },
} as const;

/** A door cut into an existing V3 zone wall (build_assets.py `col_wall_*`). */
export interface WallDoor {
  courseId: string;
  wall: string;
  /** Opening along the wall axis (X for n/s walls). */
  from: number;
  to: number;
}

/** Which V3 wall segment each vault door is cut into. */
const DOOR_WALLS: Record<string, string> = {
  z1v1: 'col_wall_z1_south',
  z1v2: 'col_wall_z1_east_s',
  z2v1: 'col_wall_z2_south_e',
  z2v2: 'col_wall_z2_south_w',
  z3v1: 'col_wall_z3_south_e',
  z3v2: 'col_wall_z3_east',
};

export const WALL_DOORS: readonly WallDoor[] = COURSES.map((c) => ({
  courseId: c.id,
  wall: DOOR_WALLS[c.id] ?? '',
  from: c.door.center - c.door.width / 2,
  to: c.door.center + c.door.width / 2,
}));

/** Exits drop over these hub walls into the safe zone. */
export const EXIT_WALLS: Record<string, string> = {
  z1v1: 'col_wall_hub_west_s',
  z1v2: 'col_wall_hub_west_s',
  z2v1: 'col_wall_hub_west_n',
  z2v2: 'col_wall_z1_north_w',
  z3v1: 'col_wall_hub_north_e',
  z3v2: 'col_wall_z3_east',
};

export const LANDMARKS = COURSES.map((c) => ({ courseId: c.id, zone: c.zone, ...c.landmark }));

/** Box (min/max) helper used by the vault runtime and tests. */
export interface Box3 {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

const WALL_T = 0.5;

/**
 * Wall + roof boxes for a vault shell, with the door and exit openings cut out.
 * Walls sit just outside the shell rectangle.
 */
export function shellBoxes(c: CourseDef): Box3[] {
  const s = c.shell;
  const out: Box3[] = [];
  const sides: { side: CourseOpening['side']; fixed: number; from: number; to: number; alongX: boolean }[] = [
    { side: 'n', fixed: s.minZ - WALL_T / 2, from: s.minX - WALL_T, to: s.maxX + WALL_T, alongX: true },
    { side: 's', fixed: s.maxZ + WALL_T / 2, from: s.minX - WALL_T, to: s.maxX + WALL_T, alongX: true },
    { side: 'w', fixed: s.minX - WALL_T / 2, from: s.minZ, to: s.maxZ, alongX: false },
    { side: 'e', fixed: s.maxX + WALL_T / 2, from: s.minZ, to: s.maxZ, alongX: false },
  ];
  // 'n' = the −Z wall, 's' = the +Z wall (screen-up north on the minimap).
  for (const w of sides) {
    const holes = [c.door, c.exit].filter((o) => o.side === w.side);
    // Split the wall around each opening; above an opening the wall continues.
    let cursor = w.from;
    const sorted = holes.map((o) => ({ a: o.center - o.width / 2, b: o.center + o.width / 2, o })).sort((p, q) => p.a - q.a);
    const seg = (a: number, b: number, y0: number, y1: number) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      out.push(
        w.alongX
          ? { minX: a, maxX: b, minY: y0, maxY: y1, minZ: w.fixed - WALL_T / 2, maxZ: w.fixed + WALL_T / 2 }
          : { minZ: a, maxZ: b, minY: y0, maxY: y1, minX: w.fixed - WALL_T / 2, maxX: w.fixed + WALL_T / 2 }
      );
    };
    const base = s.voidY - 6;
    for (const h of sorted) {
      seg(cursor, h.a, base, s.top);
      seg(h.a, h.b, h.o.bottom + h.o.height, s.top); // lintel
      if (h.o.bottom > base) seg(h.a, h.b, base, h.o.bottom - 0.05); // sill below an elevated exit
      cursor = h.b;
    }
    seg(cursor, w.to, base, s.top);
  }
  // Roof
  out.push({ minX: s.minX - WALL_T, maxX: s.maxX + WALL_T, minZ: s.minZ - WALL_T, maxZ: s.maxZ + WALL_T, minY: s.top, maxY: s.top + 0.4 });
  return out;
}
