/**
 * V4 D2 — Locked jump metrics.
 *
 * Mirrors PlayerController's jump integrator exactly (same constants, same
 * gravity multipliers, held jump) so the course validator can answer "is this
 * hop reachable?" with the real physics instead of guesses. If the player's
 * jump constants change, `tests/v4Parkour.test.ts` fails until the bands below
 * are re-checked.
 *
 * Research: lock jump metrics first, design gaps from them (Double Fine "Raz's
 * jump"; Defold platformer jumping guide).
 */

export const JUMP_VELOCITY = 12.0;
export const GRAVITY = 37.8;
export const FALL_GRAVITY_MULT = 1.42;
export const PLAYER_RADIUS = 0.42;

/** Horizontal air speed cap inside parkour course volumes (m/s). */
export const COURSE_AIR_SPEED_CAP = 7.0;
/** Base run speed (PlayerController.PLAYER_BASE_SPEED). */
export const BASE_RUN_SPEED = 6.0;
/** Auto-mantle: a ledge can be grabbed this far above the jump apex. */
export const MANTLE_REACH = 0.6;
/** Max height the capsule steps up without jumping (Physics.DEFAULT_STEP_UP). */
export const STEP_UP = 0.4;

/** Gap bands (edge-to-edge, metres). Anything above `reject` fails validation. */
export const GAP_BANDS = { easy: 2.4, medium: 3.0, hard: 3.5, reject: 3.7 } as const;
export type Band = 'easy' | 'medium' | 'hard';
/** Max rise per hop without a mantle ledge, and max drop. */
export const MAX_RISE = 1.5;
export const MAX_DROP = 4.0;
/** Required physics margin on top of the band (metres of reach to spare). */
export const REACH_MARGIN = 0.3;

const DT = 1 / 240;

export interface ArcSample {
  t: number;
  y: number;
}

/** Height-over-time of a held jump with launch velocity `vy0` (default: normal jump). */
export function jumpArc(vy0 = JUMP_VELOCITY): ArcSample[] {
  const out: ArcSample[] = [{ t: 0, y: 0 }];
  let y = 0;
  let vy = vy0;
  let t = 0;
  while (t < 4) {
    const g = vy < 0 ? FALL_GRAVITY_MULT : 1;
    vy -= GRAVITY * g * DT;
    y += vy * DT;
    t += DT;
    out.push({ t, y });
    if (y < -MAX_DROP - 1) break;
  }
  return out;
}

const ARC = jumpArc();
export const PEAK_HEIGHT = ARC.reduce((m, s) => Math.max(m, s.y), 0);
/** Air time back to the take-off height. */
export const AIR_TIME = (() => {
  for (let i = 1; i < ARC.length; i++) if (ARC[i]!.y <= 0 && ARC[i - 1]!.y > 0) return ARC[i]!.t;
  return 0;
})();

/**
 * Longest time the player can stay airborne and still land on a surface `dy`
 * above the take-off point (descending through it). 0 if unreachable.
 */
export function airTimeTo(dy: number, vy0 = JUMP_VELOCITY): number {
  const arc = vy0 === JUMP_VELOCITY ? ARC : jumpArc(vy0);
  let peak = 0;
  for (const s of arc) peak = Math.max(peak, s.y);
  if (dy > peak) return 0;
  // Last sample at or above dy (on the way down).
  let last = 0;
  for (const s of arc) if (s.y >= dy) last = s.t;
  return last;
}

/** Max horizontal travel (centre to centre) for a hop that rises `dy` at speed `v`. */
export function horizontalReach(dy: number, v: number, vy0 = JUMP_VELOCITY): number {
  return airTimeTo(dy, vy0) * v;
}

/**
 * Can the player clear an edge-to-edge `gap` rising `dy`?
 * The capsule can stand with its centre up to one radius past an edge, and
 * lands once its circle overlaps the far top: centre travel = gap − 2r.
 * `generous` counts both radii (used to look for *unintended* shortcuts);
 * otherwise only one radius is credited (fairness margin for designed hops).
 */
export function canClear(gap: number, dy: number, v: number, opts: { mantle?: boolean; generous?: boolean; vy0?: number } = {}): boolean {
  const effDy = opts.mantle ? Math.max(0, dy - MANTLE_REACH) : dy;
  const reach = horizontalReach(effDy, v, opts.vy0);
  if (reach <= 0) return false;
  const credit = opts.generous ? 2 * PLAYER_RADIUS : PLAYER_RADIUS;
  return Math.max(0, gap - credit) <= reach;
}
