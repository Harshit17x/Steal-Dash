import { describe, expect, it } from 'vitest';
import { COURSES, CourseBuilder, type CourseDef } from '../src/data/courseConfig';
import { formatReport, validateCourse } from '../src/advanced/parkour/CourseValidator';
import {
  AIR_TIME,
  COURSE_AIR_SPEED_CAP,
  FALL_GRAVITY_MULT,
  GRAVITY,
  JUMP_VELOCITY,
  PEAK_HEIGHT,
  canClear,
  horizontalReach,
} from '../src/advanced/parkour/JumpMetrics';
import { simulateJumpArc } from '../src/entities/PlayerController';

function course(build: (b: CourseBuilder) => void, over: Partial<CourseDef> = {}): CourseDef {
  const b = new CourseBuilder('t', { x: 0, y: 0, z: 0, w: 4, d: 4 });
  build(b);
  return {
    id: 't',
    zone: 1,
    name: 'test',
    band: 'hard',
    shell: { minX: -50, maxX: 50, minZ: -50, maxZ: 50, top: 20, voidY: -1.5 },
    door: { side: 'n', center: 0, width: 4, bottom: 0, height: 3 },
    exit: { side: 'e', center: 0, width: 3, bottom: 0, height: 3 },
    pieces: b.pieces,
    hazards: [],
    landmark: { kind: 'clock_tower', x: 0, z: 0, height: 20 },
    cageRarities: ['rare'],
    ...over,
  };
}

describe('V4 D2 jump metrics (locked)', () => {
  it('matches the PlayerController integrator', () => {
    const real = simulateJumpArc(true, 1 / 240);
    expect(Math.abs(real.peakHeight - PEAK_HEIGHT)).toBeLessThan(0.03);
    expect(Math.abs(real.airTime - AIR_TIME)).toBeLessThan(0.02);
    expect(JUMP_VELOCITY).toBe(12);
    expect(GRAVITY).toBe(37.8);
    expect(FALL_GRAVITY_MULT).toBe(1.42);
  });

  it('peak ≈ 1.9 m, air ≈ 0.58 s, reach 3.5 m at base and ≈ 4 m at the course cap', () => {
    expect(PEAK_HEIGHT).toBeGreaterThan(1.8);
    expect(PEAK_HEIGHT).toBeLessThan(1.95);
    expect(AIR_TIME).toBeCloseTo(0.58, 1);
    expect(horizontalReach(0, 6)).toBeCloseTo(3.5, 0);
    expect(horizontalReach(0, COURSE_AIR_SPEED_CAP)).toBeLessThan(4.2);
    // rising hops shorten the reach
    expect(horizontalReach(1, 6)).toBeLessThan(horizontalReach(0, 6));
    expect(horizontalReach(2.2, 12)).toBe(0); // above the apex without a mantle
    expect(canClear(1.0, 2.2, 6, { mantle: true })).toBe(true);
  });
});

describe('V4 D2 course validator', () => {
  it.each(COURSES.map((c) => [c.id, c] as const))('%s passes all checks', (_id, c) => {
    const r = validateCourse(c);
    expect(r.ok, formatReport(r)).toBe(true);
  });

  it('every vault has a cage, an exit, ≥ 3 checkpoints and rare+ cage rarities', () => {
    for (const c of COURSES) {
      expect(c.pieces.some((p) => p.kind === 'cage')).toBe(true);
      expect(c.pieces[c.pieces.length - 1]!.kind).toBe('exit');
      expect(c.pieces.filter((p) => p.checkpoint).length).toBeGreaterThanOrEqual(3);
      expect(c.cageRarities.length).toBeGreaterThan(0);
    }
    expect(COURSES.length).toBe(6);
    expect(COURSES.filter((c) => c.zone === 1).length).toBe(2);
    expect(COURSES.filter((c) => c.zone === 2).length).toBe(2);
    expect(COURSES.filter((c) => c.zone === 3).length).toBe(2);
  });

  it('A: flags gaps above the band and unreachable rises', () => {
    const r = validateCourse(
      course((b) => {
        b.hop('+x', 3.9, 0).hop('+x', 1.0, 2.4).hop('+x', 1, 0, { kind: 'cage' }).hop('+x', 0, 0, { kind: 'exit' });
      }, { band: 'easy' })
    );
    expect(r.ok).toBe(false);
    expect(r.issues.some((i) => i.check === 'A' && /hard limit/.test(i.message))).toBe(true);
    expect(r.issues.some((i) => i.check === 'A' && /rise/.test(i.message))).toBe(true);
  });

  it('B: flags a cage you can walk to', () => {
    const r = validateCourse(
      course((b) => {
        b.hop('+x', 0, 0.2).hop('+x', 0, 0.2).hop('+x', 0, 0.2, { kind: 'cage' }).hop('+x', 0, 0, { kind: 'exit' });
      })
    );
    expect(r.issues.some((i) => i.check === 'B')).toBe(true);
  });

  it('C: flags a jump that skips two pieces', () => {
    const r = validateCourse(
      course((b) => {
        // a U-turn that comes back right next to the start
        b.hop('+x', 2, 0).hop('+z', 2, 0).hop('-x', 2, 0).hop('-x', 2, 0, { kind: 'cage' }).hop('+x', 0, 0, { kind: 'exit' });
      })
    );
    expect(r.issues.some((i) => i.check === 'C')).toBe(true);
  });

  it('D: flags low walls and missing checkpoints', () => {
    const r = validateCourse(
      course((b) => {
        b.hop('+x', 2, 1.4).hop('+x', 2, 1.4, { kind: 'cage' }).hop('+x', 0, 0, { kind: 'exit' });
      }, { shell: { minX: -50, maxX: 50, minZ: -50, maxZ: 50, top: 4, voidY: -1.5 } })
    );
    expect(r.issues.some((i) => i.check === 'D' && /walls/.test(i.message))).toBe(true);
    expect(r.issues.some((i) => i.check === 'D' && /checkpoints/.test(i.message))).toBe(true);
  });
});
